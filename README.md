# Agente QA Stark — Seguimiento de Historias de Usuario y Reporte Semanal en Azure DevOps

> **Evaluación Técnica · Aseguramiento Calidad TIC — Humano Seguros (República Dominicana)**  
> Agente multi-skill de seguimiento determinista de `User Stories` en ingreso a QA y generación automática de reporte semanal para **Azure DevOps** (`stark123 / Stark log`).  
> Zona horaria de referencia: **America/Santo_Domingo (AST, UTC-4)**.

---

## 1. Propósito del Proyecto

Este repositorio implementa y documenta el diseño funcional, la arquitectura multi-agente (`AG-00` a `AG-07`), las skills ejecutables en `.agents/skills/`, el plan de pruebas (`TC-01`–`TC-24`) y las pruebas ejecutadas en vivo contra la instancia real de Azure DevOps **`stark123 / Stark log`** (proceso heredado **`QAAsing`**).

El sistema automatiza dos responsabilidades críticas de Aseguramiento Calidad TIC:
1. **Validación determinista de ingreso a QA:** cada vez que una `User Story` pasa a estado **`Pendiente QA`** (`ADO_STATE_QA_READY`, compatible con `Resolved` en procesos Agile estándar) o se corrige un campo de QA/PU, el agente verifica **Definition of Ready (DoR)**, **evidencia de Pruebas Unitarias (PU)** y **QA responsable asignado**, devolviendo a **`Desarrollo`** (`ADO_STATE_DEV_RETURN`, compatible con `Active`) si falta DoR o PU, solicitando asignación si solo falta QA, o notificando que está lista para pruebas.
2. **Reporte semanal de pruebas del sprint:** cada viernes (corte `17:00 AST`, disparo `17:15 AST`) genera y envía al Supervisor QA el inventario de historias con pruebas agrupado por **analista ejecutor** (`runBy` en `TEST_PLANS`, o conmutación automática a `FALLBACK_WIT` ante `HTTP 403 TF400409`).

---

## 2. Explicación Clara del Flujo del Agente

### 2.1 Comportamiento en 4 bloques

| Escenario | Condición detectada | Acción del agente |
|---|---|---|
| **1. Historia lista para QA (`D1`)** | `DoR = OK`, `PU = OK` (CI o manual) y `QA = OK` | Mantiene la historia en `Pendiente QA`, sincroniza `System.AssignedTo = Custom.QAResponsable` si difería (`op: test` en `/rev`), publica comentario HTML `T-01` mencionando al QA responsable y envía notificación `T-05` por Teams (fallback correo). |
| **2. Falta de PU o DoR (`D3`–`D8`)** | Falla `PU` (`PU-01`..`PU-04`) y/o `DoR` (`DOR-01`..`DOR-04`), con o sin `QA` | **Prioridad de devolución:** cambia estado `Pendiente QA → Desarrollo` con concurrencia optimista (`op: test` en `/rev`), reasigna `System.AssignedTo` al desarrollador, publica comentario `T-03` con lista numerada de incumplimientos y notifica al desarrollador (`T-04`). |
| **3. Falta de QA + revalidación (`D2` → `E2` → `D1`)** | `DoR = OK`, `PU = OK`, pero `Custom.QAResponsable` vacío (`QA-01`) o inválido (`QA-02`) | Mantiene la historia en `Pendiente QA` y publica comentario `T-02` solicitando asignación al equipo QA. Al asignarse `Custom.QAResponsable` (`E2`), revalida automáticamente, sincroniza `System.AssignedTo` con el QA responsable y emite `D1`. |
| **4. Reporte semanal (`AG-07` / `E4`)** | Timer semanal viernes `17:15 AST` (corte `17:00 AST`) o ejecución bajo demanda | Consulta historias del sprint actual (`@CurrentIteration`), atribuye por analista ejecutor (`runBy` o `FALLBACK_WIT` a 2 saltos), evalúa `Custom.FechaFinPruebas` (`Sí` / `No`) y envía el reporte al Supervisor QA. |

### 2.2 Diagrama de flujo completo

```mermaid
flowchart TD
    EV["Evento Azure DevOps (E1/E2/E3/E5)"] --> AG01["AG-01 · Router de Eventos (Auth, Dedupe, Anti-bucle IGN-BOT)"]
    AG01 -->|Descarte IGN-*| FIN_IGN["Descartar y auditar"]
    AG01 -->|Evento válido| AG00["AG-00 · Orquestador (Releer User Story + Idempotencia)"]

    AG00 --> AG02["AG-02 · Validador DoR (DOR-01..04)"]
    AG00 --> AG03["AG-03 · Validador PU (CI Nivel 1 / Manual Nivel 2)"]
    AG00 --> AG04["AG-04 · Validador QA (Custom.QAResponsable)"]

    AG02 --> DEC{"Tabla de Decisión (D1-D8)"}
    AG03 --> DEC
    AG04 --> DEC

    DEC -->|"D1: DoR OK, PU OK, QA OK"| D1["Mantener Pendiente QA + T-01 + T-05"]
    DEC -->|"D2: DoR OK, PU OK, QA KO"| D2["Mantener Pendiente QA + T-02 (Solicitar QA)"]
    DEC -->|"D3-D8: Falla PU y/o DoR"| D38["Devolver a Desarrollo (op:test rev) + T-03 + T-04"]

    D1 --> AG05["AG-05 · Gestor de Estado y Comentarios ADO"]
    D2 --> AG05
    D38 --> AG05
    AG05 -->|"D1 / D3-D8"| AG06["AG-06 · Notificador Teams (Fallback Graph sendMail)"]

    E4["Timer Semanal E4 (Viernes 17:15 AST)"] --> AG07["AG-07 · Reportero Semanal (TEST_PLANS o FALLBACK_WIT)"]
    AG07 --> REP["Reporte HTML / Correo al Supervisor QA"]
```

### 2.3 Arquitectura: Orquestador + 7 Agentes Especializados

| Código | Rol | Responsabilidad principal | Skill en `.agents/skills/` |
|---|---|---|---|
| **`AG-00`** | Orquestador | Relee la `User Story`, coordina `AG-02`/`AG-03`/`AG-04` en paralelo, evalúa `D1`–`D8` e idempotencia y despacha `AG-05`/`AG-06`. | [`qa-orquestador`](.agents/skills/qa-orquestador/SKILL.md) |
| **`AG-01`** | Router de Eventos | Autentica webhooks, deduplica, aplica filtro anti-bucle (`IGN-BOT`) y clasifica `E1`, `E2`, `E3`, `E5` o `IGN-*`. | [`qa-router-eventos`](.agents/skills/qa-router-eventos/SKILL.md) |
| **`AG-02`** | Validador DoR | Evalúa deterministamente `DOR-01` a `DOR-04` (criterios de aceptación, Story Points, iteración actual y descripción) + `DOR-I1` consultivo no bloqueante. | [`qa-validador-dor`](.agents/skills/qa-validador-dor/SKILL.md) |
| **`AG-03`** | Validador PU | Verifica evidencia de pruebas unitarias (Nivel 1 CI/CD automático o Nivel 2 respaldo manual) y emite `PU-01`..`PU-04`. | [`qa-validador-pu`](.agents/skills/qa-validador-pu/SKILL.md) |
| **`AG-04`** | Validador QA | Comprueba que `Custom.QAResponsable` exista, esté activo y tenga acceso al proyecto (`QA-01`, `QA-02`). | [`qa-validador-qa`](.agents/skills/qa-validador-qa/SKILL.md) |
| **`AG-05`** | Gestor de Estado | Ejecuta `Pendiente QA → Desarrollo` (configurable vía `ADO_STATE_DEV_RETURN`; compatible con `Resolved → Active`) con concurrencia optimista (`op: test` sobre `/rev`) y publica comentarios HTML `T-01`/`T-02`/`T-03` con menciones `data-vss-mention`. | [`qa-gestor-estado`](.agents/skills/qa-gestor-estado/SKILL.md) |
| **`AG-06`** | Notificador | Envía tarjetas Adaptive Card (`T-04`, `T-05`) a Microsoft Teams Workflows con fallback automático a correo vía Microsoft Graph `sendMail`. | [`qa-notificador`](.agents/skills/qa-notificador/SKILL.md) |
| **`AG-07`** | Reportero Semanal | Genera el reporte semanal de pruebas por analista ejecutor soportando `TEST_PLANS` (`runBy`) y `FALLBACK_WIT` (2 saltos ante `HTTP 403 TF400409`). | [`qa-reportero-semanal`](.agents/skills/qa-reportero-semanal/SKILL.md) |

### 2.4 Cómo se verifican las Pruebas Unitarias (`AG-03`)

`qa-validador-pu` aplica una verificación determinista en **dos niveles**:
- **Nivel 1 — Evidencia automática CI/CD (prioritaria):** consulta el build vinculado más reciente vía `resultsSummaryByBuild` en Azure Pipelines y exige **`passed > 0 && failed == 0`** (sin fallos ni ejecuciones vacías).
- **Nivel 2 — Respaldo manual (cuando no hay pipeline CI vinculado):** exige **`Custom.EvidenciaPU == true`** y una URL válida en **`Custom.UrlEvidenciaPU`**. Si cumple, marca la historia como válida con bandera `requiereRevisionHumana = true` para alertar al analista QA en el comentario `T-01` y la tarjeta `T-05`. Si falta evidencia, devuelve `PU-01` (o `PU-02`..`PU-04` según el fallo).

### 2.5 Tabla resumida de decisiones (`D1`–`D8`)

| Regla | DoR | PU | QA | Acción de estado ADO | Comentario ADO | Notificación externa (`AG-06`) |
|---|---|---|---|---|---|---|
| **`D1`** | `OK` | `OK` | `OK` | Mantener `Pendiente QA` | `T-01` (mención al QA) | `T-05` al canal QA / analista |
| **`D2`** | `OK` | `OK` | `KO` | Mantener `Pendiente QA` | `T-02` (solicitar QA) | Ninguna (`[]`) |
| **`D3`** | `OK` | `KO` | `OK` | Devolver a `Desarrollo` | `T-03` (motivos PU) | `T-04` al desarrollador |
| **`D4`** | `OK` | `KO` | `KO` | Devolver a `Desarrollo` | `T-03` (PU + aviso QA) | `T-04` al desarrollador |
| **`D5`** | `KO` | `OK` | `OK` | Devolver a `Desarrollo` | `T-03` (motivos DoR) | `T-04` al desarrollador |
| **`D6`** | `KO` | `OK` | `KO` | Devolver a `Desarrollo` | `T-03` (DoR + aviso QA) | `T-04` al desarrollador |
| **`D7`** | `KO` | `KO` | `OK` | Devolver a `Desarrollo` | `T-03` (DoR + PU) | `T-04` al desarrollador |
| **`D8`** | `KO` | `KO` | `KO` | Devolver a `Desarrollo` | `T-03` (DoR + PU + aviso QA) | `T-04` al desarrollador |

> *Compatibilidad Agile estándar:* los estados se leen dinámicamente desde `.env` (`ADO_STATE_QA_READY="Pendiente QA"`, `ADO_STATE_DEV_RETURN="Desarrollo"`). En proyectos Agile sin estados personalizados basta configurar `Resolved` y `Active`.

---

## 3. Configuración Paso a Paso

### 3.1 Prerrequisitos en Azure DevOps (`stark123 / Stark log`)

1. **Proceso heredado activo:** `QAAsing` (heredado de *Agile*, con estados personalizados **`Desarrollo`** y **`Pendiente QA`** en `User Story`: `New` → `Desarrollo` ↔ `Pendiente QA` → `Closed`; compatible con `Active` ↔ `Resolved` en procesos Agile estándar).
2. **Campos personalizados en `User Story`:**
   - `Custom.QAResponsable` (`string`, `isIdentity: true`) — analista QA asignado. **Regla de sincronización obligatoria:** cuando se asigna el QA responsable en `Custom.QAResponsable`, también debe quedar asignado en `System.AssignedTo` (donde se valida la asignación del usuario en Azure DevOps y en el reporte semanal). Al aprobar `D1`, `AG-05` sincroniza `System.AssignedTo = Custom.QAResponsable` si difiere o está vacío; al devolver a `Desarrollo` (`D3`–`D8`), `AG-05` reasigna `System.AssignedTo` al desarrollador.
   - `Custom.EvidenciaPU` (`boolean`) — indicador de evidencia manual de pruebas unitarias.
   - `Custom.UrlEvidenciaPU` (`string`) — enlace a resultados de build o evidencia PU.
   - `Custom.FechaFinPruebas` (`dateTime`) — fecha de finalización de pruebas para el reporte semanal (`Sí` / `No`).
3. **Iteración actual con fechas configuradas:** `Stark log\Iteration 1` (`startDate` y `finishDate` vigentes para que `@CurrentIteration` y `$timeframe=current` resuelvan el sprint activo).
4. **Service Hooks (opcionales para ejecución desatendida en nube):** suscripción `workitem.updated` apuntando al endpoint de `AG-01` (Azure Service Bus / Azure Functions).

### 3.2 Variables de entorno locales

Copia la plantilla `.env.example` a `.env` en la raíz del repositorio y completa tu PAT con permisos mínimos (*Work Items Read & Write*, *Build Read*, *Test Management Read*):

```powershell
Copy-Item .env.example .env
```

Contenido de referencia (`.env.example`):

```dotenv
ADO_ORG_URL=https://stark123.visualstudio.com
ADO_PROJECT=Stark log
AZURE_DEVOPS_EXT_PAT=
ADO_STATE_QA_READY="Pendiente QA"
ADO_STATE_DEV_RETURN="Desarrollo"
```

> **Seguridad:** `.env` está excluido en `.gitignore` y **nunca debe versionarse**. En producción (Azure Functions), las credenciales se reemplazan por **Managed Identity + Azure Key Vault** sin secretos en texto plano.

### 3.3 Servidor MCP `azure-devops` y Skills en `.agents/skills/`

- **MCP `azure-devops`:** conecta el entorno agéntico directamente a `https://stark123.visualstudio.com` / `Stark log` para operar sobre work items, iteraciones, builds y test plans.
- **Skills instaladas en `.agents/skills/`:**
  - **8 skills del dominio QA:** `qa-orquestador`, `qa-router-eventos`, `qa-validador-dor`, `qa-validador-pu`, `qa-validador-qa`, `qa-gestor-estado`, `qa-notificador`, `qa-reportero-semanal`.
  - **2 skills utilitarias:** `find-skills` (descubrimiento de skills) y `skill-creator` (creación y evaluación de skills).

---

## 4. Ejecución y Verificación del Flujo

### 4.1 Pruebas en vivo de ingreso a QA (`#31`, `#32`, `#33`)

Cada escenario se ejecuta disparando la secuencia `qa-router-eventos` → `qa-orquestador` → (`qa-validador-dor`, `qa-validador-pu`, `qa-validador-qa`) → `qa-gestor-estado` → `qa-notificador`:

| Caso | Historia en `Stark log` | Escenario validado | Resultado esperado |
|---|---|---|---|
| **`TC-01`** | [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | `E1` con DoR OK, PU manual OK y QA asignado | `D1`: permanece `Pendiente QA`, comentario `T-01` con mención nativa y tarjeta `T-05` |
| **`TC-02`** | [`#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32) | `E1` sin evidencia de PU (`PU-01`) | `D3`: devuelve a `Desarrollo` (`op: test /rev`), comentario `T-03` y tarjeta `T-04` |
| **`TC-04`** | [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | `E1` sin `Custom.QAResponsable` (`QA-01`) | `D2`: permanece `Pendiente QA`, comentario `T-02` solicitando QA, sin tarjeta `AG-06` |
| **`TC-08`** | [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | `E2` al asignar `Custom.QAResponsable` en `Pendiente QA` | Revalida y emite `D1`: comentario `T-01` y tarjeta `T-05` |
| **`TC-12`** | [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | Re-evaluación duplicada del mismo episodio `D1` | `SIN_ACCION_DUPLICADA`: no duplica comentarios ni notificaciones |

Consulta el acta completa con revisiones reales, IDs de comentarios y payloads generados en [**docs/08-resultados-pruebas-en-vivo.md**](docs/08-resultados-pruebas-en-vivo.md) (**6 / 6 escenarios — 100 % PASS**).

### 4.2 Reporte semanal (`AG-07`) y visualización HTML

El generador productivo [`scripts/generar-reporte-semanal.mjs`](scripts/generar-reporte-semanal.mjs) (Node.js nativo, sin dependencias externas) consulta en vivo la iteración actual, las historias del sprint, relaciones de `Test Cases` (directas y a 2 saltos) y detecta automáticamente el modo operativo (`TEST_PLANS` o `FALLBACK_WIT`) leyendo las variables desde `.env`:

```powershell
node scripts/generar-reporte-semanal.mjs
Start-Process docs\reporte-semanal-sprint.html
```

- Script generador en vivo (Node.js): [**scripts/generar-reporte-semanal.mjs**](scripts/generar-reporte-semanal.mjs)
- Vista HTML generada e imprimible a PDF: [**docs/reporte-semanal-sprint.html**](docs/reporte-semanal-sprint.html)
- Especificación técnica y consultas WIQL/REST/OData: [**docs/05-reporte-semanal.md**](docs/05-reporte-semanal.md)

### 4.3 Ejecución 100 % en la nube dentro de Azure DevOps (Azure Pipelines + Service Hooks)

La arquitectura productiva ligera corre **100 % dentro de Azure DevOps** sin PC local, sin túneles y sin gestionar PATs manuales para los pipelines (usa el token efímero nativo `$(System.AccessToken)` con `ADO_AUTH_SCHEME=Bearer`):

```text
Tablero Stark log
  └─▶ Service Hooks (workitem.updated: State / Custom.QAResponsable)
        └─▶ Incoming Webhook nativo (Service Connection: QaPendienteHook)
              └─▶ azure-pipelines-evaluar.yml ($(System.AccessToken))
                    └─▶ scripts/evaluar-historia.mjs (AG-01 a AG-06)
                          └─▶ Actualización automática de estado, AssignedTo y comentario @mention

Cron semanal (Lunes 08:00 AST · 0 12 * * 1 UTC)
  └─▶ azure-pipelines-reporte.yml ($(System.AccessToken))
        └─▶ scripts/generar-reporte-semanal.mjs (AG-07)
              └─▶ PublishPipelineArtifact@1 (reporte-semanal-sprint / HTML autocontenido)
```

#### Checklist paso a paso de configuración en Azure DevOps (`Stark log`)

1. **Crear el pipeline semanal (`azure-pipelines-reporte.yml`):** en *Pipelines → New pipeline → GitHub → Existing Azure Pipelines YAML file*, selecciona [`azure-pipelines-reporte.yml`](azure-pipelines-reporte.yml). Queda programado todos los **lunes a las 08:00 AST** (`cron: '0 12 * * 1'` UTC, `always: true`) y publica `docs/reporte-semanal-sprint.html` como Pipeline Artifact (`reporte-semanal-sprint`).
2. **Crear la Service Connection `Incoming Webhook` (`QaPendienteHook`):** en *Project Settings → Service connections → New service connection → Incoming Webhook*, asigna `Webhook Name = QaPendienteHook`, `Service connection name = QaPendienteHook`, deja el campo **`Secret` vacío** (ver nota técnica abajo) y marca *Grant access permission to all pipelines*.
3. **Crear el pipeline reactivo (`azure-pipelines-evaluar.yml`):** en *Pipelines → New pipeline → Existing Azure Pipelines YAML file*, selecciona [`azure-pipelines-evaluar.yml`](azure-pipelines-evaluar.yml) (escucha `resources.webhooks: QaPendienteHook` y admite también ejecución manual pasando el parámetro `workItemId`).
4. **Configurar los 2 Service Hooks en `Stark log`:** en *Project Settings → Service hooks → Create subscription → Web Hooks*, evento **`Work item updated`**, tipo **`User Story`**:
   - **Hook 1 (`E1`):** filtro de campo **`State`**.
   - **Hook 2 (`E2`):** filtro de campo **`QA Responsable`** (`Custom.QAResponsable`).
   - En ambos, apunta la URL al endpoint nativo del Incoming Webhook de Azure DevOps:
     `https://dev.azure.com/<org>/_apis/public/distributedtask/webhooks/QaPendienteHook?api-version=6.0-preview`
     (con `Resource details to send = All`).
5. **Otorgar permisos de escritura al Build Service:** en *Project Settings → Permissions → Contributors → Members*, añade la identidad **`Project Collection Build Service (Stark123)`** (o **`Stark log Build Service`** según el alcance configurado en *Settings → Job authorization scope*) para que `$(System.AccessToken)` pueda actualizar `System.State`, sincronizar `System.AssignedTo` y publicar comentarios HTML con menciones nativas.

#### Notas técnicas clave (arquitectura y entrevista técnica)

- **¿Por qué se deja vacío `Secret` en Incoming Webhook con Web Hooks nativos de ADO?**  
  Cuando se configura un `Secret` en una Service Connection de tipo *Incoming Webhook* en Azure Pipelines, la plataforma exige que el emisor envíe una **firma HMAC** calculada sobre el cuerpo HTTP en el encabezado configurado. Los *Service Hooks (Web Hooks)* nativos de Azure DevOps admiten cabeceras estáticas o autenticación básica, pero **no calculan firmas HMAC por payload**, lo que provoca rechazos `401/403` si `Secret` está relleno. En este diseño nativo se omite `Secret` para integración directa interna; en entornos corporativos con exposición pública se interpone un proxy ligero o Azure Function + Service Bus que valide cabeceras/Managed Identity.
- **¿Cómo se evita un bucle infinito cuando `Build Service` devuelve una historia a `Desarrollo`?**  
  Al ejecutar una devolución (`D3`–`D8`), `azure-pipelines-evaluar.yml` cambia `System.State` de `Pendiente QA → Desarrollo`. Ese cambio dispara de nuevo el Service Hook filtrado por `State`, pero el motor lo neutraliza de forma determinista en dos capas: (1) valida que el estado vigente/objetivo sea `Pendiente QA`, descartando de inmediato la transición a `Desarrollo` con **`IGN-NO-RESOLVED`** (confirmado en vivo en los Builds `#3` y `#5` sobre `#44`), y (2) incorpora el filtro **`IGN-BOT`** por identidad `revisedBy` más la idempotencia por episodio (`Regla Dn · episodio k`), evitando mutaciones o comentarios duplicados.

> Consulta la evidencia en vivo completa (User Story `#44`, Builds `#1`–`#6` y comentarios de `Project Collection Build Service`) en [**docs/08-resultados-pruebas-en-vivo.md §9**](docs/08-resultados-pruebas-en-vivo.md#9-validación-end-to-end-100--automatizada-en-la-nube-azure-pipelines--service-hooks-sobre-44).

### 4.4 Ejecución automática alternativa (Opción B · GitHub Actions + webhook local/serverless)

La **Opción B** habilita la ejecución desatendida de ambos flujos usando GitHub Actions para el calendario semanal y un receptor HTTP local/serverless para los eventos en tiempo real (ver arquitectura completa en [**docs/09-plan-automatizacion-triggers.md**](docs/09-plan-automatizacion-triggers.md)).

#### Trigger semanal (lunes 08:00 AST)
El workflow [`.github/workflows/reporte-semanal.yml`](.github/workflows/reporte-semanal.yml) corre automáticamente todos los **lunes a las 08:00 AST** (`cron: '0 12 * * 1'`, UTC-4 fijo sin cambio de horario) y publica `docs/reporte-semanal-sprint.html` como artefacto (retención de 90 días) más un resumen en *Step Summary*.

1. Configura los **3 secretos obligatorios** en GitHub (`Settings → Secrets and variables → Actions → New repository secret`):
   - `ADO_ORG_URL` (ej. `https://stark123.visualstudio.com`)
   - `ADO_PROJECT` (ej. `Stark log`)
   - `AZURE_DEVOPS_EXT_PAT` (PAT con permisos mínimos: *Work Items Read & Write*, *Build Read*, *Test Management Read*)
   *(Opcional: define `ADO_STATE_QA_READY` y `ADO_STATE_DEV_RETURN` en **Variables** si tu proceso difiere de `Pendiente QA` / `Desarrollo`.)*
2. **Ejecución manual bajo demanda:** abre la pestaña **Actions** → selecciona **Reporte Semanal QA (Lunes 08:00 AST)** → pulsa **Run workflow** (puedes indicar opcionalmente `cutoff` en formato ISO-8601, p. ej. `2026-12-14T12:00:00Z`).

#### Trigger en tiempo real (`Pendiente QA`)
Antes de conectar los webhooks de Azure DevOps, valida localmente el motor determinista (`AG-01`–`AG-06`) en modo simulación (`--dry-run`) y levanta el receptor HTTP:

```powershell
# 1. Probar evaluación en vivo sobre una User Story sin mutar Azure DevOps
node scripts/evaluar-historia.mjs --id 34 --dry-run

# 2. Probar el enrutamiento y evaluación usando un payload de Service Hook de ejemplo
node scripts/evaluar-historia.mjs --payload fixtures/webhook-pendiente-qa.json --dry-run

# 3. Levantar el receptor HTTP local (usa PORT=8787 y WEBHOOK_SECRET desde .env)
node scripts/webhook-server.mjs
```

Para conectarlo con **`Stark log`**, crea los **2 Service Hooks** (`Project Settings → Service hooks → Web Hooks`, evento `Work item updated`, tipo `User Story`): uno filtrado por el campo **`State`** (ingreso a `Pendiente QA`, `E1`) y otro filtrado por **`Custom.QAResponsable`** (revalidación `E2`), apuntando al endpoint del receptor (`POST /webhook/ado`) con la cabecera de autenticación configurada en `WEBHOOK_SECRET`.

---

## 5. Estructura del Repositorio e Índice de Entregables

```text
evQA/
├── README.md                                 # Guía principal del proyecto (este archivo)
├── .env.example                              # Plantilla de variables de entorno (sin secretos)
├── .gitignore                                # Excluye .env y artefactos locales
├── azure-pipelines-evaluar.yml               # Pipeline reactivo 100 % nube (Incoming Webhook QaPendienteHook)
├── azure-pipelines-reporte.yml               # Pipeline semanal 100 % nube (lunes 08:00 AST + Artifact HTML)
├── skills-lock.json                          # Registro de skills instaladas
├── .agents/
│   └── skills/
│       ├── qa-orquestador/                   # AG-00 · Orquestador
│       ├── qa-router-eventos/                # AG-01 · Router de eventos
│       ├── qa-validador-dor/                 # AG-02 · Validador DoR
│       ├── qa-validador-pu/                  # AG-03 · Validador PU
│       ├── qa-validador-qa/                  # AG-04 · Validador QA
│       ├── qa-gestor-estado/                 # AG-05 · Gestor de estado ADO
│       ├── qa-notificador/                   # AG-06 · Notificador Teams / Graph
│       ├── qa-reportero-semanal/             # AG-07 · Reportero semanal
│       ├── find-skills/                      # Utilidad de descubrimiento de skills
│       └── skill-creator/                    # Utilidad de creación/evaluación de skills
├── .github/
│   └── workflows/
│       └── reporte-semanal.yml               # Trigger semanal en GitHub Actions (lunes 08:00 AST)
├── fixtures/
│   └── webhook-pendiente-qa.json             # Payload de ejemplo workitem.updated para pruebas locales
├── scripts/
│   ├── evaluar-historia.mjs                  # Motor determinista AG-01 a AG-06 (CLI y módulo ES)
│   ├── generar-reporte-semanal.mjs           # Generador productivo del reporte semanal (Node.js)
│   └── webhook-server.mjs                    # Receptor HTTP para Service Hooks de Azure DevOps
└── docs/
    ├── README.md                             # Índice documental y mapeo de entregables
    ├── 01-herramientas-y-arquitectura.md     # Stack, seguridad y arquitectura multi-agente
    ├── 02-flujo-del-agente.md                # Eventos, tabla D1-D8, idempotencia y plantillas
    ├── 03-historia-de-usuario.md             # Historia de usuario de referencia (#1042)
    ├── 04-casos-de-prueba.md                 # Plan de 24 casos de prueba (TC-01 a TC-24)
    ├── 05-reporte-semanal.md                 # Diseño operativo del reporte semanal (AG-07)
    ├── 06-supuestos.md                       # Supuestos (S-01 a S-20) y diagnóstico en vivo
    ├── 07-plan-implementacion.md             # Hoja de ruta de despliegue a producción
    ├── 08-resultados-pruebas-en-vivo.md      # Acta oficial de resultados en vivo (100% PASS)
    ├── 09-plan-automatizacion-triggers.md    # Plan de automatización por triggers (tiempo real y semanal)
    └── reporte-semanal-sprint.html           # Reporte semanal exportado en HTML autocontenido
```

### Índice rápido de entregables

| Documento | Contenido |
|---|---|
| [docs/README.md](docs/README.md) | Índice documental y mapeo de entregables de la evaluación |
| [docs/01-herramientas-y-arquitectura.md](docs/01-herramientas-y-arquitectura.md) | Stack tecnológico, integraciones ADO/Teams/Graph y seguridad |
| [docs/02-flujo-del-agente.md](docs/02-flujo-del-agente.md) | Flujo completo, agentes `AG-00`–`AG-07`, reglas `D1`–`D8` y plantillas `T-01`–`T-05` |
| [docs/03-historia-de-usuario.md](docs/03-historia-de-usuario.md) | Historia de usuario de referencia (`#1042`) con criterios de aceptación y DoR |
| [docs/04-casos-de-prueba.md](docs/04-casos-de-prueba.md) | Matriz de 24 casos de prueba (`TC-01`–`TC-24`) y trazabilidad |
| [docs/05-reporte-semanal.md](docs/05-reporte-semanal.md) | Reporte semanal (`AG-07`), consultas WIQL/REST y verificación de `runBy` |
| [docs/06-supuestos.md](docs/06-supuestos.md) | Registro de supuestos (`S-01`–`S-20`) calibrados contra `Stark log` |
| [docs/07-plan-implementacion.md](docs/07-plan-implementacion.md) | Plan de implementación por fases y criterios de salida a producción |
| [docs/08-resultados-pruebas-en-vivo.md](docs/08-resultados-pruebas-en-vivo.md) | Acta oficial de pruebas en vivo sobre `stark123 / Stark log` |
| [docs/09-plan-automatizacion-triggers.md](docs/09-plan-automatizacion-triggers.md) | Plan accionable de automatización por triggers (tiempo real `Pendiente QA`, semanal cada lunes y reconciliación `E5`) |
| [docs/reporte-semanal-sprint.html](docs/reporte-semanal-sprint.html) | Reporte semanal de sprint en vivo exportado a HTML corporativo imprimible |
