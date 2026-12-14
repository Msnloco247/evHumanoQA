# 01 · Herramientas y arquitectura

> Análisis comparativo de herramientas, recomendación técnica y arquitectura de referencia para el agente de seguimiento de historias de usuario de QA sobre Azure DevOps.
> Contexto: **Aseguramiento Calidad TIC — Humano Seguros** (República Dominicana, `America/Santo_Domingo`, UTC-4 / AST).
> Organización y proyecto de prueba: `https://stark123.visualstudio.com/Stark%20log` (org `stark123`, proyecto `Stark log`). Calibrado con el diagnóstico en vivo de `Stark log` (proceso Agile nativo con `Active`/`Resolved`, 0 campos `Custom.*`, 0 pipelines y Test Plans con HTTP 403 `TF400409`; ver [06-supuestos.md](./06-supuestos.md)).

---

## 1. Comparativa de herramientas

### 1.1 Disparadores y captura de eventos

| Opción | Mecanismo | Pros | Contras | Uso recomendado |
|---|---|---|---|---|
| **Service Hook → Azure Service Bus** (`workitem.updated`) | Push en tiempo real a cola nativa | Desacopla ingestión y ejecución; absorbe picos; soporta sesiones (`sessionId = workItemId`) para orden estricto por historia; reintentos y Dead-Letter Queue (DLQ); sin exponer endpoint HTTP público | Requiere aprovisionar namespace de Service Bus (coste bajo en tier Standard) | **Recomendado** como canal principal de eventos E1, E2 y E3 |
| **Service Hook → Web Hook HTTPS** | Push directo a endpoint HTTP | Menor infraestructura inicial; filtros por tipo de work item y campo; soporta Basic Auth y cabeceras personalizadas | Sin firma HMAC nativa; si el endpoint falla repetidamente la suscripción entra en *probation* o se deshabilita; sin cola de amortiguación | Alternativa simple para prototipos o detrás de API Management |
| **Logic Apps / Power Automate** | Conector ADO por *polling* | Low-code; conectores listos para Teams y Outlook | Latencia por *polling*; expresiones frágiles para deltas `oldValue`/`newValue`; licenciamiento por conector; difícil de versionar y probar automáticamente | Solo prototipos rápidos o flujos triviales de notificación |
| **Azure Functions (Timer Trigger)** | Cron NCRONTAB (6 campos, UTC) | Económico; código versionado en el mismo repositorio que el orquestador; fácil de probar | Requiere gestionar despliegue y alertas en Azure Monitor | **Recomendado** para corte semanal (**E4**) y reconciliación periódica (**E5**) |
| **Azure Pipelines programado** (`schedules: cron`) | Cron YAML en UTC (`always: true`) | Nativo de ADO; usa `System.AccessToken`; guarda logs y artefactos (HTML/CSV del reporte) | No sirve para eventos en tiempo real; menos flexible para integraciones Graph/Teams | Alternativa válida únicamente para el reporte semanal (**E4**) |

> [!NOTE]
> **Diseño de suscripción única (S-14):** Se configura **una sola suscripción** `workitem.updated` filtrada por proyecto `Stark log` y tipo `User Story` (sin filtro de campo) hacia Service Bus. Con múltiples suscripciones filtradas por campo, una edición simultánea de `System.State` y `Custom.QAResponsable` generaría dos entregas con distintos `notificationId`. La clasificación en E1/E2/E3 la realiza `AG-01 Router de eventos` sobre el delta `resource.fields` y `resource.relations`.

---

### 1.2 Acceso a datos en Azure DevOps

| Herramienta | Alcance y endpoints clave | Pros | Contras | Rol en la arquitectura |
|---|---|---|---|---|
| **Azure DevOps REST API (v7.1)** | Work Items (`GET/PATCH _apis/wit/workitems/{id}?$expand=relations`), WIQL (`POST _apis/wit/wiql`), Updates (`/updates`), Comments (`POST /comments`), Test Plans/Results (`_apis/testplan/.../TestPoint`, `_apis/test/Runs/{runId}/results`, `resultsummarybybuild`) | Determinista, fuertemente tipada, versionada, soporta concurrencia optimista (`op:test` sobre `/rev`) y autenticación *app-only* con Managed Identity | Requiere construir y mantener el cliente HTTP y el mapeo de respuestas | **Camino crítico obligatorio** para lectura, validación, transiciones de estado, comentarios y consultas del reporte |
| **Azure DevOps MCP Server oficial** (`@azure-devops/mcp` local o remoto `https://mcp.dev.azure.com/{org}`) | Herramientas declarativas (`wit_get_work_item`, `wit_update_work_item`, `wit_add_work_item_comment`, `testplan_*`) | Acelera la integración de agentes conversacionales, exploración ad-hoc y depuración asistida por LLM | El servidor remoto usa OAuth delegado (no encaja con un daemon desatendido); el LLM puede invocar herramientas incorrectas | **Uso consultivo / soporte** (depuración, consultas ad-hoc del equipo); **nunca** para transiciones de estado críticas |
| **Analytics OData** (`_odata/v4.0-preview`) | Entidades agregadas (`WorkItems`, `WorkItemRevisions`, `TestPointHistorySnapshot`, `TestResultsDaily`, `TestRuns`) | Consultas analíticas agregadas eficientes para tendencias históricas y tableros Power BI | Latencia de minutos (eventualmente consistente); no apta para validación en tiempo real; requiere filtros estrictos por `DateSK` | Alternativa/complemento para el reporte semanal histórico si crece el volumen del sprint |

---

### 1.3 Verificación de evidencia de pruebas unitarias

| Mecanismo | Cómo se verifica vía API | Fiabilidad | Rol en `AG-03` |
|---|---|---|---|
| **Build enlazado (`ArtifactLink`)** | `$expand=relations`, filtrar `rel == "ArtifactLink"` con prefijo `vstfs:///Build/Build/{buildId}` → consultar `GET https://vstmr.dev.azure.com/stark123/Stark%20log/_apis/testresults/resultsummarybybuild?buildId={id}` (`total > 0` y `failed == 0`) | **Alta** (evidencia objetiva del pipeline CI; enlaza automáticamente si está activo *"Automatically link work items"*) | **Fuente preferente** (`fuente = BUILD`) |
| **Code Coverage del Build** | `GET _apis/test/codecoverage?buildId={id}` con umbral configurable | Alta como control complementario | Extensión futura opcional (no bloqueante en MVP) |
| **Campos custom manuales** (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`) | Lectura directa de campos en la historia (`Boolean` + `String` no vacío) | Media (autodeclarado) | **Respaldo controlado** (`fuente = MANUAL`, marca `requiereRevisionHumana = true`) solo si no hay build enlazado |
| **Adjunto (`AttachedFile`)** | `relations` con `rel == "AttachedFile"` | Baja/Media (difícil verificar contenido de forma determinista) | No recomendado como regla principal |
| **Tag (`UT-OK`)** | `System.Tags` | Baja (completamente manual y propenso a error) | Descartado |

---

### 1.4 Frameworks de orquestación multiagente

| Framework | Fortalezas | Debilidades | Encaje para Humano Seguros / ADO |
|---|---|---|---|
| **Microsoft Agent Framework (MAF)** *(sucesor unificado de Semantic Kernel y AutoGen; .NET y Python)* | Workflows basados en grafo con *executors* tipados deterministas y nodos LLM opcionales; checkpointing; soporte nativo de MCP, OpenTelemetry y Azure AI Foundry | Ecosistema reciente (conviene validar la versión estable al iniciar Fase 1) | **1.ª opción recomendada**: alineación nativa con Azure, Entra ID y telemetría de App Insights |
| **LangGraph** | `StateGraph` explícito con aristas condicionales deterministas, checkpointers persistentes, `interrupt` para revisión humana y observabilidad madura | Ecosistema Python/JS; integración con ADO solo vía REST/MCP | **2.ª opción** (muy sólida si el equipo prefiere stack Python independiente de Azure SDK) |
| **Google ADK** | Agentes de flujo deterministas (`SequentialAgent`, `ParallelAgent`, `LoopAgent`) + `LlmAgent` y evals integradas | Orientado principalmente a GCP y Gemini | Baja prioridad frente a infraestructura Microsoft/Azure |
| **Claude Agent SDK** | Bucle agéntico potente con subagentes, hooks y MCP | Diseñado para autonomía abierta (coding/ops), no para máquinas de estado estrictas | No recomendado como orquestador principal; útil solo en flujos asistidos |
| **CrewAI (Flows)** | Combina *Flows* deterministas (`@start`, `@listen`, `@router`) con *Crews* | Abstracción de roles/personas innecesaria para validaciones deterministas | Aceptable, pero con mayor sobrecarga conceptual |
| **n8n** | Rápido para prototipar webhooks + HTTP + nodos AI | Sin cobertura profunda de ADO REST/Test Plans fuera de nodos HTTP; testing automatizado y CI/CD más débiles | Solo para pruebas de concepto |

---

### 1.5 Canales de notificación

| Canal | Mecanismo técnico | Pros | Contras | Uso asignado |
|---|---|---|---|---|
| **@mention nativo en ADO** | `POST _apis/wit/workItems/{id}/comments` con `<a href="#" data-vss-mention="version:2.0,{userId}">@Nombre</a>` | Deja trazabilidad permanente en la historia y dispara el correo nativo de ADO | Depende de las preferencias de notificación del usuario | **Siempre** en D1 (`T-01`), D2 (`T-02`) y D3–D8 (`T-03`), ejecutado por `AG-05` |
| **Microsoft Teams (Workflows Webhook + Adaptive Card)** | Power Automate Workflows (*"Post to a channel when a webhook request is received"*) | Reemplazo oficial de los antiguos Incoming Webhooks / O365 Connectors (ya retirados); visibilidad inmediata en el canal del equipo | Publica como *Flow bot*; sin botones interactivos sin flujo adicional | **Notificación operativa** `T-04` (devolución al desarrollador) y `T-05` (historia lista en canal `"QA – Stark log"`), ejecutado por `AG-06` |
| **Microsoft Graph `sendMail`** | `POST /users/{sender}/sendMail` con permiso `Mail.Send` acotado por RBAC for Applications | Correo corporativo oficial desde buzón institucional; soporta tabla HTML y adjunto CSV | Requiere configurar política de acceso de aplicación en Exchange Online | **Reporte semanal al supervisor** (`AG-07`) y respaldo de `T-04` si falla Teams (`AG-06`) |
| **Azure Communication Services / SendGrid** | API transaccional de correo | Alta escalabilidad | Remitente fuera de Exchange corporativo o proveedor tercero | Descartado frente a Microsoft Graph |

---

### 1.6 Testing y observabilidad

| Capacidad | Herramientas recomendadas | Propósito |
|---|---|---|
| **Pruebas unitarias y de contrato** | `pytest` / `xUnit` + fixtures JSON de `workitem.updated` + mocks HTTP (`responses` / `WireMock`) | Verificar router, matriz de decisión D1–D8, idempotencia y manejo de errores 412/429/5xx |
| **Pruebas End-to-End (E2E)** | Proyecto sandbox `Stark log` + slot de staging + botón *Test* de Service Hooks | Validar flujo completo real contra APIs de Azure DevOps |
| **Evaluaciones LLM (Evals)** | Azure AI Foundry Evaluation o `promptfoo` sobre dataset dorado | Medir precisión y *recall* del análisis consultivo `DOR-I1` en CI |
| **Observabilidad y auditoría** | OpenTelemetry (semántica GenAI) → **Azure Monitor / Application Insights** + **Azure Table Storage** | Correlación extremo a extremo (`correlationId = workItemId:rev`), métricas de latencia/errores, auditoría inmutable de decisiones y alertas de DLQ |

---

## 2. Recomendación de stack para Humano Seguros

Para el entorno corporativo de **Humano Seguros** sobre Azure DevOps (`stark123 / Stark log`), se recomienda un stack **100 % nativo de Azure** priorizando determinismo, auditabilidad y mínimo mantenimiento operativo:

1. **Ingestión y programación:** Service Hook único `workitem.updated` → **Azure Service Bus** (cola con sesiones por `workItemId` y DLQ) + **Azure Functions** (Service Bus trigger para E1–E3; Timer trigger para E4 semanal y E5 reconciliación).
2. **Orquestación:** **Microsoft Agent Framework (MAF)** sobre Azure Functions (con **LangGraph** como alternativa equivalente si el equipo estandariza Python agnóstico de Azure).
3. **Acceso a datos:** **Azure DevOps REST API v7.1** en todo el camino crítico; **Azure DevOps MCP Server** reservado a consultas interactivas y soporte.
4. **Estado e idempotencia:** **Azure Table Storage** para deduplicación (`{workItemId}:{rev}`), claves de idempotencia de acciones y bitácora de auditoría.
5. **Notificaciones:** Comentarios nativos ADO con `@mention` (`AG-05`) + **Teams Workflows Adaptive Cards** (`AG-06`) + **Microsoft Graph `sendMail`** (`AG-06` fallback y `AG-07` reporte semanal).
6. **Seguridad y observabilidad:** **Managed Identity** de Microsoft Entra ID (`svc-agente-qa`), secretos en **Azure Key Vault** y trazas **OpenTelemetry** hacia **Application Insights**.

---

## 3. Arquitectura Orquestador + Agentes Especializados

El sistema implementa un patrón **Orquestador + Agentes Especializados**, alineado con los contratos definidos en [02-flujo-del-agente.md](./02-flujo-del-agente.md). Cada agente se encapsulará además como una skill modular en `.agents/skills/` (ver [07-plan-implementacion.md](./07-plan-implementacion.md)).

```mermaid
flowchart LR
    subgraph ADO["Azure DevOps (stark123 / Stark log)"]
        WH["Service Hook unico workitem.updated"]
        API["REST API v7.1 (Work Items, Comments, Test Results)"]
    end

    subgraph ING["Ingestión y Programación (Azure)"]
        SB["Azure Service Bus (sessionId = workItemId + DLQ)"]
        TMR["Timer Triggers (E4 viernes 17:15 AST / E5 cada 2h)"]
    end

    subgraph CORE["Orquestador y Agentes Especializados (Azure Functions + MAF)"]
        AG01["AG-01 Router de eventos (dedupe, anti-bucle, E1/E2/E3)"]
        AG00["AG-00 Orquestador (lectura comun + tabla D1..D8)"]
        AG02["AG-02 Validador DoR (determinista + LLM consultivo)"]
        AG03["AG-03 Validador PU (Build / respaldo manual)"]
        AG04["AG-04 Validador QA (Custom.QAResponsable activo)"]
        AG05["AG-05 Gestor de estado y comentarios (PATCH + @mention)"]
        AG06["AG-06 Notificador (Teams Adaptive Card / Email fallback)"]
        AG07["AG-07 Reportero semanal (Test Results runBy + Graph)"]
    end

    subgraph EXT["Datos, Seguridad y Canales"]
        TS["Azure Table Storage (Idempotencia y Auditoria)"]
        KV["Azure Key Vault + Managed Identity (svc-agente-qa)"]
        AI["Application Insights (OpenTelemetry)"]
        TM["Microsoft Teams (Workflows Webhook)"]
        GR["Microsoft Graph (sendMail)"]
    end

    WH --> SB
    SB --> AG01
    TMR -- "E5 reconciliacion" --> AG01
    TMR -- "E4 corte semanal" --> AG07

    AG01 --> TS
    AG01 --> AG00
    AG00 <--> API
    AG00 --> AG02
    AG00 --> AG03
    AG00 --> AG04
    AG02 --> AG00
    AG03 --> AG00
    AG04 --> AG00

    AG00 --> AG05
    AG00 --> AG06
    AG00 --> TS
    AG00 --> AI

    AG05 --> API
    AG06 --> TM
    AG06 -- "Fallback" --> GR
    AG07 <--> API
    AG07 --> GR
    AG07 --> AI

    KV -. "Tokens Entra ID y secretos" .-> CORE
```

---

## 4. Frontera Determinismo vs LLM

Uno de los principios centrales del diseño es mantener entre un **85 % y 90 % de la lógica completamente determinista**, evitando que decisiones operativas críticas (devolver una historia a `Active`, notificar a QA o calcular métricas del reporte semanal) dependan de la variabilidad probabilística de un modelo de lenguaje.

| Componente / Regla | Motor | Justificación |
|---|---|---|
| Clasificación E1/E2/E3, anti-bucle (`IGN-BOT`), deduplicación (`IGN-DUP`) | **100 % Determinista** | Seguridad operativa y cero tolerancia a bucles infinitos o duplicados |
| Validación estructural DoR (`DOR-01`..`DOR-04`) | **100 % Determinista** | Presencia de campos, `StoryPoints > 0`, comparación con `@CurrentIteration` |
| Validación de pruebas unitarias (`PU-01`..`PU-04`) | **100 % Determinista** | Conteo exacto `total > 0` y `failed == 0` desde `resultsummarybybuild` o campos manuales |
| Validación de QA responsable (`QA-01`, `QA-02`) | **100 % Determinista** | Existencia y estado activo de la identidad en ADO |
| Matriz de decisión `D1`..`D8` y transiciones `Resolved → Active` | **100 % Determinista** | Reglas de negocio auditables y reproducibles; el LLM **nunca** cambia el estado de una historia |
| Plantillas base (`T-01`..`T-05`) y cálculo del reporte semanal (`runBy`, `FechaFinPruebas`) | **100 % Determinista** | Trazabilidad exacta, enlaces verificados y cifras sin alucinaciones |
| **Evaluación cualitativa de criterios de aceptación (`DOR-I1`)** | **LLM acotado (10–15 %)** | Analiza claridad, testabilidad y ambigüedad de los criterios Gherkin/texto libre |
| **Resumen ejecutivo opcional del reporte semanal** | **LLM acotado (opcional)** | Redacta observaciones narrativas a partir de las cifras ya agregadas de forma determinista |

**Controles estrictos sobre el LLM (`DOR-I1`):**
- **Carácter consultivo:** sus salidas se registran en `"advertenciasLLM"` y **nunca** bloquean ni alteran la regla `D1`..`D8`.
- **Parámetros acotados:** `temperature = 0`, salida estructurada con JSON Schema validado y *timeout* máximo de 5 segundos (si falla o expira, el flujo continúa sin error degradando elegantemente).
- **Sin acceso de escritura:** el nodo LLM solo recibe texto saneado de `System.Description` y `Microsoft.VSTS.Common.AcceptanceCriteria`; no tiene credenciales ni herramientas de mutación en ADO.

---

## 5. Seguridad, autenticación, anti-bucle e idempotencia

| Dimensión | Diseño adoptado |
|---|---|
| **Autenticación (modo dual, S-20)** | **Producción (Humano Seguros):** **Managed Identity** de Microsoft Entra ID (`svc-agente-qa`, "Agente QA Stark") o Service Principal con licencia Basic y permisos mínimos, sin PATs estáticos. **Pruebas locales en `Stark log`:** dado que `stark123` opera en modo mixto (propietario MSA + usuario AAD), se habilita un modo local vía variable de entorno **`AZURE_DEVOPS_EXT_PAT`** (nunca versionada; apoyada en `.env.example` / `.gitignore`). |
| **Gestión de secretos** | URLs de webhooks de Teams Workflows y configuraciones sensibles almacenadas en **Azure Key Vault**, referenciadas vía Managed Identity. |
| **Mínimo privilegio en correo** | Permiso `Mail.Send` de Microsoft Graph restringido exclusivamente al buzón remitente del agente mediante *RBAC for Applications* en Exchange Online. |
| **Anti-bucle (`IGN-BOT`)** | `AG-01` compara `resource.revisedBy.id` contra el identificador de `svc-agente-qa` y descarta cualquier evento generado por el propio agente. Además, el retorno `Resolved → Active` no satisface la condición de disparo de `E1`. |
| **Deduplicación e idempotencia** | Doble capa en Azure Table Storage: (1) deduplicación de entregas por `{workItemId}:{rev}` (TTL 30 días), y (2) idempotencia de acciones por episodio QA (`{id}:{episodio}:LISTA:{qaId}`, `FALTA_QA:{revQA}`, `DEVOLUCION`) verificada antes de actuar y reforzada por el pie de trazabilidad en comentarios. |
| **Concurrencia y resiliencia** | Sesiones de Service Bus por `workItemId` (procesamiento serializado por historia), concurrencia optimista con `op:test` sobre `/rev` (hasta 3 reintentos ante HTTP 412), *backoff* exponencial ante 429/5xx, DLQ con alertas y reconciliación periódica **E5** cada 2 horas. |

> [!NOTE]
> **Modo fallback comprobado en `Stark log`:** El diagnóstico en vivo confirmó dos brechas operativas que el diseño absorbe mediante configuración sin alterar la arquitectura base:
> 1. **Sin licencia de Azure Test Plans (`HTTP 403 TF400409`):** `AG-07` conmuta al modo degradado (campo `Custom.QAEjecutor` o historial de `Task` QA / `Test Cases` enlazados a 2 saltos; ver [05-reporte-semanal.md](./05-reporte-semanal.md)).
> 2. **Sin pipelines ni builds configurados (`0` definiciones / `0` builds):** `AG-03` opera con el respaldo manual controlado (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`, `requiereRevisionHumana = true`) hasta que se habilite CI con `PublishTestResults`.

---

## 6. Referencias oficiales

- **Service Hooks y eventos ADO:** https://learn.microsoft.com/azure/devops/service-hooks/events
- **Service Bus como consumidor de Service Hooks:** https://learn.microsoft.com/azure/devops/service-hooks/services/azure-service-bus
- **Work Items REST API:** https://learn.microsoft.com/rest/api/azure/devops/wit/work-items
- **Comments API (`@mention`):** https://learn.microsoft.com/rest/api/azure/devops/wit/comments/add-work-item-comment
- **Test Results & Result Summary by Build:** https://learn.microsoft.com/rest/api/azure/devops/testresults/resultsummarybybuild
- **Test Plan Points API (`runBy`):** https://learn.microsoft.com/rest/api/azure/devops/testplan/test-point
- **Analytics OData en Azure DevOps:** https://learn.microsoft.com/azure/devops/report/extend-analytics/data-model-analytics-service
- **Azure DevOps MCP Server:** https://learn.microsoft.com/azure/devops/mcp-server/mcp-server-overview
- **Microsoft Agent Framework:** https://learn.microsoft.com/agent-framework/overview/agent-framework-overview
- **LangGraph:** https://langchain-ai.github.io/langgraph/
- **Service Principals y Managed Identity en ADO:** https://learn.microsoft.com/azure/devops/integrate/get-started/authentication/service-principal-managed-identity
- **Procesos heredados (Inherited Process):** https://learn.microsoft.com/azure/devops/organizations/settings/work/inheritance-process-model
- **Retiro de O365 Connectors y migración a Teams Workflows:** https://devblogs.microsoft.com/microsoft365dev/retirement-of-office-365-connectors-within-microsoft-teams/
- **Microsoft Graph `sendMail`:** https://learn.microsoft.com/graph/api/user-sendmail
- **Azure Monitor OpenTelemetry:** https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-enable
