# 07 · Plan de implementación

> Hoja de ruta incremental, catálogo de skills modulares, estrategia de verificación, configuración requerida en Azure DevOps (`stark123 / Stark log`) y gestión de riesgos para llevar el agente de seguimiento QA desde validación en sandbox hasta producción en **Humano Seguros**.

---

## 1. Fases incrementales

### Fase 1 · Configuración en `Stark log` y MVP determinista (Semanas 1–2)
- **Objetivo:** Poner en marcha el flujo completo de ingreso a QA (`E1`, `E2`, `E3`) 100 % determinista en el proyecto de prueba `Stark log`.
- **Entregables clave:**
  - Validación de supuestos `S-01`..`S-15` y `S-20` en `Stark log` (proceso heredado, campos `Custom.*`, permisos de `svc-agente-qa`).
  - Aprovisionamiento de infraestructura base: Azure Service Bus (cola con sesiones + DLQ), Azure Table Storage, Key Vault y Azure Function App (staging).
  - Suscripción única de Service Hook `workitem.updated` filtrada a `User Story`.
  - Implementación de `AG-00`, `AG-01`, `AG-02` (reglas `DOR-01`..`DOR-04` sin LLM), `AG-03`, `AG-04`, `AG-05` y `AG-06` (Adaptive Cards + fallback email).
  - Batería de pruebas unitarias, de contrato y E2E en `Stark log` usando la historia modelo `#1042` ([03-historia-de-usuario.md](./03-historia-de-usuario.md)).
- **Criterio de salida:** Las 8 reglas de la tabla de decisión (`D1`–`D8`), el anti-bucle (`IGN-BOT`) y la idempotencia pasan al 100 % en `Stark log`.

### Fase 2 · Validación cualitativa DoR con LLM y Evals (Semana 3)
- **Objetivo:** Incorporar el análisis consultivo `DOR-I1` en `AG-02` para detectar criterios de aceptación ambiguos o no verificables, sin afectar el determinismo del flujo.
- **Entregables clave:**
  - Integración del nodo LLM acotado en `AG-02` (`temperature = 0`, JSON Schema estricto, *timeout* 5 s, salida no bloqueante en `advertenciasLLM`).
  - Construcción de dataset dorado (30–50 historias etiquetadas con criterios claros vs. ambiguos) y suite de evaluaciones automatizadas (`promptfoo` / Azure AI Foundry Evaluation) ejecutada en CI.
  - Despliegue en modo *shadow* (solo logs en Application Insights) durante 1 sprint antes de mostrar sugerencias en comentarios.
- **Criterio de salida:** Precisión ≥ 85 % en el dataset dorado, cero impacto en la latencia p95 ni en el resultado `D1`–`D8` si el LLM falla.

### Fase 3 · Reporte semanal al supervisor (Semana 4)
- **Objetivo:** Automatizar la generación y entrega del reporte semanal de pruebas ejecutadas en el sprint (`E4` y `AG-07`).
- **Entregables clave:**
  - Validación en `Stark log` de Test Plans / Test Results (`runBy`, `Tested By`, `S-17`) y del campo `Custom.FechaFinPruebas` (`S-18`).
  - Configuración del Timer Trigger `E4` (`0 15 21 * * Fri` UTC → viernes 17:15 AST, corte 17:00:00 AST).
  - Implementación de `AG-07` con agrupación por `runBy`, cálculo `Sí`/`No` de fecha fin de pruebas, tabla HTML + adjunto CSV y envío vía Microsoft Graph `sendMail`.
  - Validación manual en paralelo con el supervisor de QA durante 2 cortes semanales.
- **Criterio de salida:** Reconciliación 100 % exacta entre el reporte generado por `AG-07` y las ejecuciones registradas en Azure Test Plans.

### Fase 4 · Hardening, observabilidad y paso a producción (Semanas 5–6)
- **Objetivo:** Asegurar operación resiliente, monitoreo proactivo y transferencia operativa al equipo de Aseguramiento Calidad TIC.
- **Entregables clave:**
  - Activación del job de reconciliación periódica `E5` (cada 2 h, lunes a viernes 08:00–18:00 AST).
  - Instrumentación completa OpenTelemetry → Application Insights con `correlationId = workItemId:rev`, panel de métricas y alertas (DLQ > 0, HTTP 429/5xx sostenidos, suscripción de Service Hook en *probation*).
  - Revisión de seguridad (Managed Identity sin PAT, RBAC for Applications en Exchange Online, secretos en Key Vault).
  - Paso a producción en los proyectos objetivo de Humano Seguros con *runbook* de soporte y pruebas de humo.
- **Criterio de salida:** 2 sprints consecutivos en producción sin duplicados, sin bucles y con tiempo de respuesta p95 < 10 s desde el cambio de estado hasta la notificación.

---

## 2. Catálogo de skills del proyecto

Cada agente especializado definido en [02-flujo-del-agente.md](./02-flujo-del-agente.md) se materializará como una skill independiente dentro de `.agents/skills/`.

- **Creación y mejora de skills:** se utilizará la skill `skill-creator` ya instalada en `.agents/skills/skill-creator` para estructurar `SKILL.md`, contratos JSON, ejemplos y pruebas de disparo de cada agente.
- **Descubrimiento de capacidades reutilizables:** antes de crear integraciones auxiliares (p. ej. conectores de observabilidad o plantillas Adaptive Cards), se consultará `find-skills` ya instalada en `.agents/skills/find-skills` para evitar duplicar capacidades existentes.

| ID | Nombre de la skill | Carpeta en el proyecto | Propósito | Entradas / Salidas clave | Cuándo se dispara |
|---|---|---|---|---|---|
| AG-00 | `qa-orquestador` | `.agents/skills/qa-orquestador/` | Coordina la lectura común de la historia, ejecuta validadores en paralelo, aplica la tabla `D1`–`D8`, verifica idempotencia y registra auditoría | **In:** evento clasificado por `AG-01` · **Out:** objeto de decisión (`regla`, `accionEstado`, `comentario`, `notificaciones`, `claveIdempotencia`) | Tras cualquier evento válido (`E1`, `E2`, `E3`, `E5`) no ignorado por `AG-01` |
| AG-01 | `qa-router-eventos` | `.agents/skills/qa-router-eventos/` | Autentica el mensaje, aplica anti-bucle (`IGN-BOT`), deduplica (`{workItemId}:{rev}`) y clasifica el evento (`E1`/`E2`/`E3`/`IGN-*`) | **In:** payload `workitem.updated` o evento sintético `E5` · **Out:** contrato `evento`, `ignorar`, `codigoIgnorar`, `camposCambiados` | En cada mensaje recibido desde Service Bus o trigger `E5` |
| AG-02 | `qa-validador-dor` | `.agents/skills/qa-validador-dor/` | Evalúa deterministamente `DOR-01`..`DOR-04` y ejecuta el análisis cualitativo consultivo `DOR-I1` (LLM no bloqueante) | **In:** snapshot de campos de la historia + iteración actual · **Out:** `{ validador: "DOR", resultado, motivos[], advertenciasLLM[] }` | En paralelo dentro de `AG-00` para toda historia en `Pendiente QA` (`ADO_STATE_QA_READY`; compatible con `Resolved`) |
| AG-03 | `qa-validador-pu` | `.agents/skills/qa-validador-pu/` | Verifica evidencia de PU: build enlazado más reciente vía `resultsummarybybuild` o respaldo manual (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`) | **In:** `relations[]` y campos `Custom.*PU` · **Out:** `{ validador: "PU", resultado, motivos[], evidencia, requiereRevisionHumana }` | En paralelo dentro de `AG-00` para toda historia en `Pendiente QA` (`ADO_STATE_QA_READY`; compatible con `Resolved`) |
| AG-04 | `qa-validador-qa` | `.agents/skills/qa-validador-qa/` | Verifica existencia de `Custom.QAResponsable` y valida que la identidad esté activa con acceso a `Stark log` | **In:** campo `Custom.QAResponsable` · **Out:** `{ validador: "QA", resultado, motivos[] (QA-01/QA-02) }` | En paralelo dentro de `AG-00` para toda historia en `Pendiente QA` (`ADO_STATE_QA_READY`; compatible con `Resolved`) |
| AG-05 | `qa-gestor-estado` | `.agents/skills/qa-gestor-estado/` | Ejecuta `PATCH Pendiente QA → Desarrollo` (`ADO_STATE_QA_READY → ADO_STATE_DEV_RETURN`; compatible con `Resolved → Active`) con concurrencia optimista (`op:test` sobre `/rev`) y publica comentarios `T-01`/`T-02`/`T-03` con `@mention` HTML | **In:** decisión de `AG-00` · **Out:** `{ estadoFinal, revFinal, commentId, resultado }` | Cuando `AG-00` determina una acción no duplicada en `D1`–`D8` |
| AG-06 | `qa-notificador` | `.agents/skills/qa-notificador/` | Envía tarjetas Adaptive Card (`T-04`, `T-05`) vía Teams Workflows webhook y activa fallback de email vía Graph `sendMail` si Teams falla | **In:** lista `notificaciones[]` de `AG-00` · **Out:** `{ enviadas[], fallidas[] }` | Tras el éxito de `AG-05` en reglas con notificación externa (`D1`, `D3`–`D8`) |
| AG-07 | `qa-reportero-semanal` | `.agents/skills/qa-reportero-semanal/` | Consulta historias del sprint actual, extrae resultados ejecutados (`runBy`, `completedDate ≤ corte`), agrupa por analista y envía email al supervisor | **In:** fecha/hora de corte semanal · **Out:** tabla HTML + CSV enviado vía Graph `sendMail` y registro de auditoría | Timer `E4` (viernes 17:15 AST, `0 15 21 * * Fri` UTC) o ejecución manual bajo demanda |

---

## 3. Estrategia de verificación del agente

1. **Pruebas unitarias y de contrato (CI en cada PR):**
   - Fixtures JSON basados en payloads reales `workitem.updated` (resourceVersion 1.0), verificando el uso correcto de `resource.workItemId` (y nunca `resource.id`).
   - Casos del router `AG-01`: `Desarrollo → Pendiente QA` (`E1`, o `Active → Resolved` en Agile estándar), cambio/retiro de `Custom.QAResponsable` (`E2`), cambio de `ArtifactLink` o campos `PU` (`E3`), actualización hecha por `svc-agente-qa` (`IGN-BOT`), entrega repetida (`IGN-DUP`), tipo `Bug` (`IGN-TIPO`) y edición irrelevante (`IGN-SIN-CAMBIO`).
   - Mocks HTTP de Azure DevOps REST API (`resultsummarybybuild`, `workitems`, `comments`, `TestPoint`) para validar respuestas `200`, `412` (conflicto de revisión), `429` (throttling) y `503`.
2. **Pruebas parametrizadas de la matriz de decisión (`D1`–`D8`):**
   - Cubrir las 8 combinaciones exactas de `(DoR OK/KO) × (PU OK/KO) × (QA OK/KO)`, validando la prioridad de devolución sobre falta de QA (`D4`, `D6`, `D8`), la asignación automática de `AssignedTo` desde `ResolvedBy` si está vacío, y el fallback `DEV-NO-IDENTIFICADO`.
3. **Pruebas de idempotencia, concurrencia y recuperación parcial:**
   - Reenviar el mismo evento y comprobar `SIN_ACCION_DUPLICADA`.
   - Simular HTTP `412` en `PATCH` y verificar relectura y reevaluación (máx. 3 intentos).
   - Simular fallo del comentario después de un `PATCH` exitoso y confirmar recuperación en estado `DEVOLUCION_PARCIAL` sin re-ejecutar el `PATCH`.
4. **Pruebas End-to-End (E2E) en `Stark log`:**
   - Ejecutar la suite de escenarios usando el Work Item modelo `#1042` (y clones de prueba) en el proyecto `Stark log` con el botón *Test* del Service Hook y transiciones reales en el tablero, verificando el comentario renderizado con `@mention`, la tarjeta en Teams y el correo del reporte semanal.
5. **Evals del LLM (`DOR-I1`):**
   - Ejecución en CI sobre el dataset dorado midiendo precisión, *recall*, validez del JSON Schema y tiempo de respuesta, con compuerta de calidad antes de promover cambios de *prompt*.
6. **Observabilidad y auditoría (OpenTelemetry + Application Insights):**
   - Propagación de `correlationId = {workItemId}:{rev}` en todos los spans (Service Bus → `AG-01` → `AG-00` → validadores → `AG-05`/`AG-06`).
   - Registro estructurado de cada decisión en Azure Table Storage (entradas, regla aplicada, motivos, resultado y timestamp AST).
   - Alertas operativas: mensajes en DLQ > 0, tasa de error > 5 % en 15 min, suscripción de Service Hook deshabilitada y fallo de ejecución de `E4`/`E5`.

---

## 4. Configuración requerida en Azure DevOps (`Stark log`)

> Checklist calibrado con los prerrequisitos concretos detectados en el diagnóstico en vivo de `https://stark123.visualstudio.com/Stark%20log` (proceso Agile nativo con `0` campos custom, `Iteration 1..3` sin fechas, `#3` en iteración raíz, `0` pipelines/builds y Test Plans con `HTTP 403 TF400409`).

1. **Proceso heredado (*Inherited Process*) `QAAsing` desde Agile:**
   - Proceso activo y validado en `Stark log`: **`QAAsing`** (heredado de *Agile*).
   - **Estados personalizados validados en `User Story`:** **`Desarrollo`** (`ADO_STATE_DEV_RETURN="Desarrollo"`) y **`Pendiente QA`** (`ADO_STATE_QA_READY="Pendiente QA"`), leídos dinámicamente desde `.env` (manteniendo compatibilidad con `Active` y `Resolved` en proyectos Agile estándar).
2. **Campos personalizados en `User Story` (actualmente 0 campos custom):**
   - `Custom.QAResponsable` (Tipo: *Identity*, opcional al crear).
   - `Custom.FechaFinPruebas` (Tipo: *DateTime*; regla recomendada: *"Make required"* al cambiar estado a `Closed`) — *alternativa sin campo custom:* reutilizar el campo nativo **`Microsoft.VSTS.Scheduling.FinishDate`** ya disponible en `Stark log`.
   - `Custom.EvidenciaPU` (Tipo: *Boolean*, valor por defecto `false`).
   - `Custom.UrlEvidenciaPU` (Tipo: *Text (single line)*).
   - `Custom.QAEjecutor` (Tipo: *Identity*, necesario si `AG-07` opera en modo fallback sin licencia de Test Plans).
   - **Nota sobre reglas nativas:** no activar *"Make required"* sobre `Custom.QAResponsable` al pasar a `Pendiente QA` (`ADO_STATE_QA_READY`; `Resolved` en Agile estándar), ya que impediría que la historia llegue al flujo `D2` (comentario etiquetando a `qaEquipo`).
3. **Iteraciones y preparación de la historia `#3`:**
   - Asignar `startDate` y `finishDate` a `Stark log\Iteration 1` (actualmente `null` en `Iteration 1..3`).
   - Mover `User Story #3` (*Inicio de sesión de usuarios*) desde la iteración raíz `Stark log` hacia `Stark log\Iteration 1` para que cumpla `DOR-03`.
4. **Decisión sobre licencia de Test Plans (`TF400409`) y Pipelines CI:**
   - **Test Plans (`AG-07`):** decidir entre activar licencia *Basic + Test Plans* en `stark123` (para consultar `runBy` vía API de Test Results) o habilitar `modoReporte = FALLBACK_WIT` (`Custom.QAEjecutor` / historial de `Task` QA y soporte a enlace a 2 saltos `#3 → #5 → #6..#30`).
   - **Pipelines CI (`AG-03`):** actualmente existen `0` pipelines y `0` builds; crear al menos un pipeline CI de demo con *"Automatically link work items"* + `PublishTestResults@2`, o validar inicialmente con el respaldo manual (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`).
5. **Service Hook único:**
   - Ruta: `Project Settings → Service Hooks → Create subscription`.
   - Servicio consumidor: **Azure Service Bus** (cola con sesiones habilitadas).
   - Evento: **Work item updated** (`workitem.updated`, resourceVersion `1.0`).
   - Filtros: Proyecto = `Stark log`, Work Item Type = `User Story`, Field = *(Any / sin filtro de campo)*.
6. **Autenticación y permisos (modo dual local vs. producción):**
   - **Pruebas locales en `Stark log`:** configurar la variable de entorno **`AZURE_DEVOPS_EXT_PAT`** en entorno local apoyada en `.env.example` y excluida en `.gitignore` (nunca versionar tokens reales).
   - **Producción en Humano Seguros (`svc-agente-qa`):** dar de alta la Managed Identity en `Organization Settings → Users` (licencia **Basic**) con permisos mínimos (*View/Edit work items*, *Read builds*, *View test runs*, sin permisos de Project Admin).

---

## 5. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| **Bucle infinito de actualizaciones** provocado por los `PATCH` o comentarios del propio agente | Media | Alto | Filtro estricto `IGN-BOT` en `AG-01` por `revisedBy.id == svc-agente-qa`; validación adicional de transición `oldValue != ADO_STATE_QA_READY && newValue == ADO_STATE_QA_READY` (`Pendiente QA`); prueba obligatoria en CI y sandbox. |
| **Pérdida de eventos o suscripción en *probation*** por indisponibilidad temporal | Baja | Alto | Desacoplamiento mediante Azure Service Bus + DLQ + alertas de Azure Monitor + job de reconciliación `E5` cada 2 horas que barre historias en `Pendiente QA` (`ADO_STATE_QA_READY`) sin decisión registrada. |
| **Falsos bloqueos por alucinaciones del LLM** en validación DoR | Media | Alto | Frontera estricta: 85–90 % determinista; `DOR-I1` es **siempre consultivo** (`advertenciasLLM`) y nunca bloquea ni modifica la regla `D1`–`D8`. |
| **Equipos sin Test Plans o sin `PublishTestResults` en CI** en `Stark log` | Alta | Medio | Mecanismos de respaldo controlados y explícitos: evidencia manual de PU (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`, marcada para revisión humana) y fallback `Custom.QAEjecutor` en el reporte semanal. |
| **Restricciones de Entra ID en la organización de prueba `stark123`** | Media | Medio | Verificar vínculo con Entra ID al inicio de Fase 1 (`S-20`); usar Service Principal / secreto en Key Vault solo en sandbox si `stark123` no está conectada a Entra ID, manteniendo Managed Identity obligatoria para producción en Humano Seguros. |
| **Fallo de entrega en Teams** (cambio de URL o límites de Power Automate Workflows) | Baja | Medio | Fallback automático de `AG-06` hacia Microsoft Graph `sendMail` y trazabilidad permanente garantizada por el comentario `@mention` de `AG-05` dentro de Azure DevOps. |
