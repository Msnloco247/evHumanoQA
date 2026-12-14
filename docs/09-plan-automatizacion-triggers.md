# 09 — Plan de Automatización por Triggers (Tiempo Real y Semanal)

> **Aseguramiento Calidad TIC · Humano Seguros (República Dominicana)**  
> **Proyecto objetivo:** `stark123 / Stark log` (proceso heredado **`QAAsing`**, estados `Desarrollo` ↔ `Pendiente QA`) · Repositorio `evHumanoQA`  
> **Zona horaria de referencia:** `America/Santo_Domingo` (**AST, UTC-4**, sin horario de verano)  
> **Estado del documento:** **Automatización 100 % nativa en Azure DevOps implementada y validada en vivo en `Stark log`** (`azure-pipelines-evaluar.yml`, `azure-pipelines-reporte.yml`, Incoming Webhook `QaPendienteHook` y Service Hooks — ver evidencia E2E sobre `#44` en [08-resultados-pruebas-en-vivo.md §9](./08-resultados-pruebas-en-vivo.md#9-validación-end-to-end-100--automatizada-en-la-nube-azure-pipelines--service-hooks-sobre-44)); la **Opción B** (`.github/workflows/reporte-semanal.yml` + `scripts/webhook-server.mjs`) también se encuentra implementada en el repositorio.

> [!IMPORTANT]
> **Actualización de despliegue:** La automatización **100 % en la nube dentro de Azure DevOps** (`azure-pipelines-evaluar.yml` con `QaPendienteHook`, `azure-pipelines-reporte.yml` lunes 08:00 AST y los 2 Service Hooks de `Stark log`) ya opera en vivo y fue validada de extremo a extremo sobre la User Story [`#44`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/44) (Builds `#1`–`#6`, devoluciones `D7`/`D3`, control anti-bucle `IGN-NO-RESOLVED` y aprobación `D1` con sincronización automática de `System.AssignedTo`; detalle completo en [08-resultados-pruebas-en-vivo.md §9](./08-resultados-pruebas-en-vivo.md#9-validación-end-to-end-100--automatizada-en-la-nube-azure-pipelines--service-hooks-sobre-44)). Adicionalmente, la **Opción B** (GitHub Actions + receptor webhook local/serverless) permanece lista en el repositorio como alternativa portable.

---

## 1. Objetivo y Alcance

### 1.1 Objetivo
Transformar el prototipo actual —operado manualmente mediante CLI (`scripts/generar-reporte-semanal.mjs`) y skills agénticas (`.agents/skills/qa-*`)— en un **servicio desatendido impulsado por eventos y calendario** sobre Azure DevOps (`stark123 / Stark log`, proceso heredado **`QAAsing`**), cubriendo dos disparadores automáticos:

1. **Trigger en tiempo real (`Pendiente QA`):** cuando una `User Story` pasa al estado **`Pendiente QA`** (`ADO_STATE_QA_READY`) o se modifica **`Custom.QAResponsable`** estando en `Pendiente QA`, ejecutar automáticamente el flujo completo `AG-01` → `AG-00` → (`AG-02` / `AG-03` / `AG-04`) → `AG-05` → `AG-06` en cuestión de segundos.
2. **Trigger semanal (cada lunes):** generar automáticamente el reporte HTML del sprint (`scripts/generar-reporte-semanal.mjs` → `docs/reporte-semanal-sprint.html`) todos los **lunes a las 08:00 AST** (`0 12 * * 1` UTC), archivarlo con trazabilidad y distribuirlo al Supervisor QA.
3. **Red de seguridad (`E5`):** añadir un trabajo de reconciliación periódica cada 2 horas para capturar cualquier historia que haya quedado en `Pendiente QA` sin evaluación debido a pérdida de webhook, indisponibilidad temporal o cambios masivos.

### 1.2 Alcance y límites

| Dimensión | Incluido en este plan | Fuera de alcance en esta etapa |
|---|---|---|
| **Flujo de ingreso a QA** | `User Story` en `Stark log` (`Desarrollo` ↔ `Pendiente QA`), reglas `D1`–`D8`, sincronización `System.AssignedTo`, comentarios `T-01`–`T-03` con `@mention`, alertas `T-04`/`T-05`. | Otros tipos de Work Item (`Bug`, `Task`, `Feature`) salvo su lectura como hijos/pruebas. |
| **Reporte semanal** | Ejecución desatendida cada lunes 08:00 AST, modo `AUTO` (`TEST_PLANS` / `FALLBACK_WIT`), archivado HTML y envío por correo/Teams. | Rediseño visual del HTML o licenciamiento de Azure Test Plans. |
| **Runtime** | Node.js v24 nativo (sin dependencias de terceros en el núcleo) + triggers en Azure / GitHub Actions / Azure Pipelines. | Modificación del proceso heredado `QAAsing` o creación de nuevos campos custom (ya existentes en `Stark log`). |
| **Seguridad** | Validación de secreto HMAC/header en webhook, cero secretos en repositorio, migración a Managed Identity + Key Vault en Fase 4. | Aprovisionamiento de red privada VNet/Private Endpoints (dependiente de infraestructura corporativa). |

---

## 2. Arquitectura Objetivo

El siguiente diagrama muestra las **tres ramas de ejecución** compartiendo el mismo núcleo determinista en Node.js y las mismas reglas de negocio de `AG-00`–`AG-07`:

```mermaid
flowchart LR
    subgraph R1["Rama 1: Trigger en Tiempo Real (Pendiente QA)"]
        ADO_H1["ADO Service Hook 1: workitem.updated (State = Pendiente QA)"]
        ADO_H2["ADO Service Hook 2: workitem.updated (QAResponsable cambiado)"]
        RX["Receptor Seguro (Azure Function HTTP / Service Bus Queue + DLQ)"]
        EVAL["Motor scripts/evaluar-historia.mjs (AG-01 a AG-06)"]
        ADO_H1 --> RX
        ADO_H2 --> RX
        RX --> EVAL
    end

    subgraph R2["Rama 2: Trigger Semanal (Lunes 08:00 AST)"]
        CRON_L["Timer Semanal (0 12 * * 1 UTC / Lunes 08:00 AST)"]
        REP_GEN["scripts/generar-reporte-semanal.mjs (AG-07)"]
        HTML_OUT["Artefacto docs/reporte-semanal-sprint.html"]
        PUB["Publicacion (Artifact / Blob Storage / Pages)"]
        CRON_L --> REP_GEN
        REP_GEN --> HTML_OUT
        HTML_OUT --> PUB
    end

    subgraph R3["Rama 3: Respaldo de Reconciliacion (E5)"]
        CRON_E5["Timer E5 cada 2 horas (WIQL Pendiente QA sin comentario agente)"]
        CRON_E5 --> EVAL
    end

    subgraph DEST["Sistemas Destino"]
        ADO_PATCH["Azure DevOps (PATCH estado, System.AssignedTo, comentarios @mention)"]
        NOTIF["Teams Workflows + Fallback Graph sendMail"]
        SUP["Supervisor QA (Correo HTML + Tarjeta resumen Teams)"]
    end

    EVAL --> ADO_PATCH
    EVAL --> NOTIF
    PUB --> SUP
    HTML_OUT --> SUP
```

### Principios arquitectónicos clave
- **Un solo motor reutilizable:** `scripts/evaluar-historia.mjs` concentra la lógica determinista de `AG-01`–`AG-06` y puede invocarse tanto por **CLI** (pruebas locales, reconciliación `E5`, pipelines) como como **módulo ES** (`evaluateWorkItem(payload)`) dentro de una Azure Function o Worker.
- **Desacoplamiento ante picos y fallos:** en producción (Opción A), Service Hooks publica en **Azure Service Bus Queue** (con Dead-Letter Queue automática) para no perder eventos aunque el motor esté reiniciando o Azure DevOps devuelva `429`/`503`.
- **Reconciliación `E5` sin duplicados:** el job cada 2 horas ejecuta la consulta WIQL de historias en `Pendiente QA` y pasa cada ID por el mismo motor; la regla de idempotencia (`Regla Dn · episodio k`) garantiza que las historias ya evaluadas terminen en `SIN_ACCION_DUPLICADA`.

---

## 3. Comparativa de Opciones de Despliegue

| Criterio | **Opción A — Azure Functions + Service Bus** *(Producción corporativa Humano Seguros)* | **Opción B — GitHub Actions (lunes) + Receptor serverless ligero (tiempo real)** *(Arranque inmediato en `evHumanoQA`)* | **Opción C — Azure Pipelines (lunes) + Azure Function HTTP (tiempo real)** *(100 % ecosistema Azure DevOps)* |
|---|---|---|---|
| **Trigger tiempo real** | Service Hooks → Service Bus Queue (DLQ) → Azure Function (`ServiceBusTrigger`). | Service Hooks → Azure Function Consumption HTTP o Cloudflare Worker (`HTTP POST`). | Service Hooks → Azure Function Consumption HTTP (`HTTP POST`). |
| **Trigger semanal (lunes)** | Azure Function `TimerTrigger` (`0 0 12 * * 1` NCRONTAB). | GitHub Actions `schedule: cron: '0 12 * * 1'` en `evHumanoQA`. | Azure Pipelines YAML `schedules: cron: '0 12 * * 1'`. |
| **Reconciliación `E5`** | Azure Function `TimerTrigger` (`0 0 */2 * * *`). | GitHub Actions `schedule` cada 2 h o Timer en Worker/Function. | Azure Pipelines `schedules` cada 2 h o Timer en Function. |
| **Autenticación ADO** | **Managed Identity (Entra ID) + Key Vault — 0 PATs.** | PAT de servicio en GitHub Secrets y Variables de la Function/Worker. | `$(System.AccessToken)` nativo en Pipeline semanal + Managed Identity/PAT en Function. |
| **Pros** | Máxima resiliencia (DLQ, reintentos nativos), cumplimiento de seguridad corporativa, observabilidad unificada en App Insights, sin rotación manual de PAT. | **Tiempo de salida mínimo (horas):** el reporte de los lunes queda activo en minutos dentro del repo actual `evHumanoQA`; costo prácticamente \$0. | Todo permanece dentro de la suscripción Azure/ADO de Humano Seguros; `$(System.AccessToken)` evita gestionar PAT para el reporte semanal. |
| **Contras** | Requiere aprovisionar Subscription/Resource Group, Service Bus, Key Vault y aprobar permisos de Managed Identity en Entra ID y ADO. | Depende de PAT con expiración (rotación obligatoria); GitHub Actions cron puede tener retrasos de 5–15 min en horarios pico; dos plataformas para monitorear. | Requiere configurar el repositorio/pipeline en Azure Repos o conexión GitHub–Azure Pipelines; el receptor HTTP sin Service Bus no tiene DLQ nativa. |
| **Costo estimado mensual** | ~\$10–\$25 USD/mes (Functions Consumption + Service Bus Standard básico + Key Vault + App Insights bajo volumen). | **\$0 USD/mes** (capa gratuita de GitHub Actions + 1M ejecuciones gratis en Azure Functions Consumption o Cloudflare Workers). | **\$0–\$5 USD/mes** (1800 min gratis en Azure Pipelines + Functions Consumption). |
| **Complejidad** | Media–Alta (infraestructura IaC + gobierno Entra ID). | **Baja** (ideal para piloto inmediato y validación en vivo). | Media (alineada si el equipo ya opera Azure Pipelines). |
| **Cuándo elegirla** | **Destino recomendado para producción definitiva** en Humano Seguros. | **Recomendada para arrancar esta semana** en `stark123 / Stark log` y evolucionar luego a Opción A sin reescribir el motor. | Cuando la política interna prohíba GitHub Actions y se desee operar 100 % dentro de Azure DevOps. |

> **Ruta recomendada:** comenzar con **Opción B** (Fases 1–3) para obtener valor inmediato sobre `stark123 / Stark log` usando el repositorio `evHumanoQA`, y promover el mismo código (`scripts/evaluar-historia.mjs` y `scripts/generar-reporte-semanal.mjs`) a **Opción A** en la Fase 4 de hardening corporativo.

---

## 4. Diseño Detallado del Trigger en Tiempo Real (`Pendiente QA`)

### 4.1 Pieza faltante en el repositorio: `scripts/evaluar-historia.mjs`

Actualmente el repositorio cuenta con las skills en `.agents/skills/qa-*` y el generador `scripts/generar-reporte-semanal.mjs`, pero **falta el ejecutor determinista en Node.js** que permita correr `AG-01`–`AG-06` de forma desatendida sin intervención de un operador ni sesión MCP.

**Diseño técnico de `scripts/evaluar-historia.mjs`:**
- **Runtime:** Node.js v24 nativo (`fetch`, `node:crypto`, `node:fs`), **cero dependencias externas** (consistente con `scripts/generar-reporte-semanal.mjs`).
- **Doble interfaz de ejecución:**
  1. **Modo CLI** (para pruebas locales, `E5` y pipelines):
     ```powershell
     node scripts/evaluar-historia.mjs --id 31
     node scripts/evaluar-historia.mjs --payload fixtures/e1-pendiente-qa.json
     node scripts/evaluar-historia.mjs --id 31 --dry-run
     ```
  2. **Modo módulo ES** (importado directamente por una Azure Function o Worker):
     ```js
     import { evaluateWorkItem, routeWebhookEvent } from '../scripts/evaluar-historia.mjs';

     const route = routeWebhookEvent(webhookPayload, headers, config);
     if (route.action === 'PROCESS') {
       const outcome = await evaluateWorkItem({
         workItemId: route.workItemId,
         eventType: route.eventType, // E1 | E2 | E3 | E5
         dryRun: false,
       });
     }
     ```
- **Pipeline interno determinista:**
  1. `AG-01`: valida secreto de webhook, deduplica por `(workItemId, rev, eventType)`, aplica filtro anti-bucle (`revisedBy`) y clasifica `E1`, `E2`, `E3`, `E5` o `IGN-*`.
  2. `AG-00`: relee el Work Item vigente en Azure DevOps (`$expand=relations`), verifica que siga en `ADO_STATE_QA_READY` (`Pendiente QA`) y consulta comentarios recientes para control de idempotencia.
  3. `AG-02` + `AG-03` + `AG-04` en `Promise.all(...)`:
     - `AG-02`: valida `DOR-01` (Criterios de Aceptación), `DOR-02` (Story Points > 0), `DOR-03` (Iteración actual), `DOR-04` (Descripción).
     - `AG-03`: valida PU Nivel 1 (build vinculado vía `resultsSummaryByBuild`, `passed > 0 && failed === 0`) y respaldo Nivel 2 (`Custom.EvidenciaPU === true` + URL válida en `Custom.UrlEvidenciaPU`), emitiendo `PU-01`..`PU-04`.
     - `AG-04`: valida `Custom.QAResponsable` presente y con identidad válida (`QA-01`, `QA-02`).
  4. `AG-00`: evalúa tabla de decisión `D1`–`D8` (prioridad: devolución por DoR/PU > falta QA > lista para QA).
  5. `AG-05`: aplica `PATCH` con concurrencia optimista (`op: "test"` en `/rev`), sincroniza `System.AssignedTo` y publica comentario HTML (`T-01`, `T-02` o `T-03`) con mención nativa `data-vss-mention` y pie de idempotencia.
  6. `AG-06`: si la decisión es `D1` (`T-05`) o `D3`–`D8` (`T-04`), envía Adaptive Card a Teams Workflows y aplica fallback automático a Microsoft Graph `sendMail` si Teams falla.

### 4.2 Configuración exacta de los 2 Service Hooks en `Stark log`

Ruta en Azure DevOps: **`Stark log` → Project Settings → Service hooks → Create subscription** (destino **Web Hooks** para Opción B/C, o **Azure Service Bus** para Opción A).

| Parámetro | **Hook 1 — Ingreso a `Pendiente QA` (`E1`)** | **Hook 2 — Cambio de QA Responsable (`E2`)** |
|---|---|---|
| **Trigger / Event** | `Work item updated` (`workitem.updated`) | `Work item updated` (`workitem.updated`) |
| **Area path** | `[Any]` (o el área del equipo QA) | `[Any]` (o el área del equipo QA) |
| **Work item type** | `User Story` | `User Story` |
| **Field (filtro de campo)** | `State` | `QA Responsable` (`Custom.QAResponsable`) |
| **Filtro de valor (si aplica)** | Filtrado fino en `AG-01`: `resource.fields['System.State'].newValue === 'Pendiente QA'` | Filtrado fino en `AG-01`: estado actual `Pendiente QA` y `Custom.QAResponsable.newValue` distinto de `oldValue` |
| **URL destino (Web Hook)** | `https://<host-receptor>/api/ado-webhook` | `https://<host-receptor>/api/ado-webhook` |
| **HTTP Header de autenticación** | `X-QA-Webhook-Secret: <secreto-en-KeyVault-o-env>` | `X-QA-Webhook-Secret: <secreto-en-KeyVault-o-env>` |
| **Resource details to send** | `All` | `All` |
| **Messages to send** | `All` | `All` |
| **Detailed messages to send** | `None` (reduce tamaño del payload) | `None` |

> **Detalle crítico de payload en `workitem.updated`:**  
> En los eventos `workitem.updated` de Azure DevOps, **`resource.id` es el ID de la actualización (update ID)**, mientras que el ID real de la historia de usuario viene en **`resource.workItemId`** (o en `resource.revision.id`). El router `AG-01` debe resolver siempre:
> ```js
> const workItemId = payload?.resource?.workItemId ?? payload?.resource?.revision?.id;
> ```
> Usar `resource.id` por error provocaría consultas `404` o evaluaciones sobre un Work Item equivocado.

### 4.3 Controles obligatorios de confiabilidad e integridad

| Control | Mecanismo concreto | Comportamiento esperado |
|---|---|---|
| **Autenticación del webhook** | Comparación en tiempo constante (`crypto.timingSafeEqual`) de la cabecera `X-QA-Webhook-Secret` contra `QA_WEBHOOK_SECRET` (o autenticación nativa SAS/MI en Service Bus). | Rechaza con `HTTP 401` cualquier petición sin secreto válido antes de consultar ADO. |
| **Anti-bucle (`IGN-BOT`)** | Compara `resource.revisedBy.uniqueName` / `id` contra `ADO_BOT_IDENTITY` (identidad del agente / Service Principal). | Si el cambio fue hecho por el propio agente, descarta con `IGN-BOT` y no dispara reevaluación. |
| **Idempotencia por episodio** | Todo comentario publicado por `AG-05` incluye un pie visible trazable: `Regla Dn · episodio k` (donde `k` incrementa al ocurrir una nueva devolución/reingreso a `Pendiente QA`). | Si el último comentario del agente para el episodio vigente ya corresponde a la misma regla `Dn`, retorna `SIN_ACCION_DUPLICADA` (no duplica comentario ni notificación). |
| **Concurrencia optimista** | Toda operación `PATCH` sobre el Work Item incluye `{ "op": "test", "path": "/rev", "value": currentRev }` como primera operación del JSON Patch. | Si otro usuario editó la historia en paralelo (`HTTP 412`), relee la revisión actual y reevalúa hasta 2 veces antes de escalar. |
| **Sincronización de `System.AssignedTo`** | Al aprobar **`D1`**, `AG-05` verifica `System.AssignedTo` y lo iguala a `Custom.QAResponsable` si difiere o está vacío. Al devolver (**`D3`–`D8`**), reasigna `System.AssignedTo` al desarrollador responsable (último editor previo a `Pendiente QA` o `System.CreatedBy` como respaldo). | Garantiza consistencia entre tableros de Azure DevOps, menciones y atribución del reporte semanal. |
| **Reintentos y DLQ** | Backoff exponencial con jitter (`1 s → 3 s → 9 s`, máx. 3 intentos) ante `HTTP 429` (respetando cabecera `Retry-After`) y `5xx`. | En Opción A, tras agotar entregas, el mensaje pasa a **Dead-Letter Queue (DLQ)** con alerta en Application Insights; en Opción B/C se registra error estructurado y la rama `E5` recupera el caso en ≤ 2 h. |

### 4.4 Pruebas locales antes de desplegar a la nube

Antes de publicar ningún endpoint en Azure o Cloudflare, el flujo completo debe validarse localmente en tres niveles:

1. **Pruebas unitarias con fixtures JSON (`fixtures/`):** guardar 4 payloads reales de `workitem.updated` (`e1-ok-d1.json`, `e1-sin-pu-d3.json`, `e1-sin-qa-d2.json`, `e2-asigna-qa-d1.json`, más `ign-bot.json`) y ejecutar `node scripts/evaluar-historia.mjs --payload fixtures/e1-ok-d1.json --dry-run` verificando la decisión `D1`–`D8` y el JSON Patch generado sin mutar `Stark log`.
2. **Prueba CLI en vivo sobre historias de prueba (`#31`, `#32`, `#33`):** ejecutar `node scripts/evaluar-historia.mjs --id 32` y confirmar en la UI de `Stark log` la transición `Pendiente QA → Desarrollo`, la reasignación de `System.AssignedTo` y el comentario `T-03`.
3. **Prueba del receptor HTTP con el botón "Test" de Service Hooks:** levantar localmente el receptor (p. ej. `func start` en `localhost:7071` o servidor HTTP local expuesto temporalmente mediante Azure Dev Tunnels / `ngrok`) y pulsar **Test** en la pantalla de Service Hooks de `Stark log` para comprobar `HTTP 200 OK`, validación de `X-QA-Webhook-Secret` y parseo correcto de `resource.workItemId`.

---

## 5. Diseño Detallado del Trigger Semanal (Cada Lunes 08:00 AST)

### 5.1 Expresión Cron y parámetro de corte

República Dominicana (`America/Santo_Domingo`, **AST**) permanece fija en **UTC-4 todo el año** (sin cambio de horario de verano), por lo que **lunes 08:00 AST** equivale siempre a **lunes 12:00 UTC**:

| Plataforma | Formato Cron | Expresión exacta | Ejecución en hora local (AST) |
|---|---|---|---|
| **GitHub Actions** | POSIX 5 campos (UTC) | `0 12 * * 1` | Todos los lunes a las 08:00 AST |
| **Azure Pipelines** | POSIX 5 campos (UTC) | `0 12 * * 1` | Todos los lunes a las 08:00 AST |
| **Azure Functions** | NCRONTAB 6 campos (UTC) | `0 0 12 * * 1` | Todos los lunes a las 08:00 AST |

**Manejo de fecha de corte (`ADO_CUTOFF_ISO` / `--cutoff`):**
- `scripts/generar-reporte-semanal.mjs` ya soporta `ADO_CUTOFF_ISO` por variable de entorno (si se omite, toma la fecha/hora exacta de ejecución en AST).
- En la Fase 2 se añadirá el soporte opcional del argumento CLI **`--cutoff <ISO-8601>`** (con prioridad sobre `ADO_CUTOFF_ISO`) para permitir ejecuciones retroactivas o auditorías manuales desde `workflow_dispatch` o terminal:
  ```powershell
  node scripts/generar-reporte-semanal.mjs --cutoff 2026-05-04T08:00:00-04:00
  ```

### 5.2 Snippets ilustrativos (referencia de diseño — aún sin crear archivos)

#### A. Workflow de GitHub Actions (`.github/workflows/reporte-semanal.yml` — Opción B)

```yaml
name: Reporte Semanal QA (Lunes 08:00 AST)

on:
  schedule:
    - cron: '0 12 * * 1' # Lunes 08:00 AST (UTC-4 fijo, sin DST)
  workflow_dispatch:
    inputs:
      cutoff_iso:
        description: 'Fecha/hora de corte ISO-8601 opcional (ej. 2026-05-04T08:00:00-04:00)'
        required: false
        default: ''

permissions:
  contents: read

jobs:
  generar-y-enviar-reporte:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repositorio
        uses: actions/checkout@v4

      - name: Configurar Node.js 24
        uses: actions/setup-node@v4
        with:
          node-version: '24'

      - name: Generar reporte HTML semanal
        env:
          ADO_ORG_URL: ${{ vars.ADO_ORG_URL }}
          ADO_PROJECT: ${{ vars.ADO_PROJECT }}
          ADO_STATE_QA_READY: ${{ vars.ADO_STATE_QA_READY }}
          ADO_STATE_DEV_RETURN: ${{ vars.ADO_STATE_DEV_RETURN }}
          ADO_CUTOFF_ISO: ${{ inputs.cutoff_iso }}
          AZURE_DEVOPS_EXT_PAT: ${{ secrets.AZURE_DEVOPS_EXT_PAT }}
        run: |
          node scripts/generar-reporte-semanal.mjs

      - name: Archivar reporte HTML como Artifact (retención 90 días)
        uses: actions/upload-artifact@v4
        with:
          name: reporte-semanal-qa-${{ github.run_id }}
          path: docs/reporte-semanal-sprint.html
          retention-days: 90

      - name: Enviar reporte al Supervisor QA (Graph sendMail / Teams)
        env:
          MS_GRAPH_TENANT_ID: ${{ secrets.MS_GRAPH_TENANT_ID }}
          MS_GRAPH_CLIENT_ID: ${{ secrets.MS_GRAPH_CLIENT_ID }}
          MS_GRAPH_CLIENT_SECRET: ${{ secrets.MS_GRAPH_CLIENT_SECRET }}
          QA_SUPERVISOR_EMAIL: ${{ vars.QA_SUPERVISOR_EMAIL }}
          TEAMS_WEBHOOK_QA_URL: ${{ secrets.TEAMS_WEBHOOK_QA_URL }}
        run: |
          node scripts/notificar-reporte-semanal.mjs --file docs/reporte-semanal-sprint.html
```

#### B. Azure Function v4 Timer Trigger (`src/functions/reporteSemanal.mjs` — Opción A)

```js
import { app } from '@azure/functions';
import { generateWeeklyReport } from '../../scripts/generar-reporte-semanal.mjs';
import { distributeWeeklyReport } from '../../scripts/notificar-reporte-semanal.mjs';

app.timer('reporteSemanalLunes', {
  schedule: '0 0 12 * * 1', // Lunes 08:00 AST (12:00 UTC)
  runOnStartup: false,
  handler: async (myTimer, context) => {
    context.log('Inicio trigger semanal QA (lunes 08:00 AST)', {
      isPastDue: myTimer.isPastDue,
    });

    const result = await generateWeeklyReport({
      cutoffIso: process.env.ADO_CUTOFF_ISO || undefined,
    });

    await distributeWeeklyReport({
      htmlPath: result.reportOut,
      summary: result.kpis,
      integrityHash: result.integrityHash,
    });

    context.log('Reporte semanal QA generado y distribuido', {
      sprint: result.iteration.path,
      stories: result.kpis.totalHistoriasUnicas,
      hash: result.integrityHash,
    });
  },
});
```

### 5.3 Distribución automática del HTML generado

Una vez generado `docs/reporte-semanal-sprint.html`, la distribución sigue tres canales complementarios:

1. **Correo electrónico al Supervisor QA (Microsoft Graph `sendMail`):**
   - Envía el correo desde el buzón de servicio (`qa-bot@humanoseguros.com` o buzón autorizado) con asunto `[QA Semanal] Reporte de Pruebas · <Sprint> · <YYYY-MM-DD>`.
   - Cuerpo HTML con tabla ejecutiva de KPIs (historias del sprint, `% Fecha Fin Pruebas`, analistas activos, modo `TEST_PLANS`/`FALLBACK_WIT` y hash SHA-256 de auditoría) + **adjunto `reporte-semanal-sprint-<YYYY-MM-DD>.html`** (imprimible a PDF sin perder estilos).
2. **Archivado histórico (trazabilidad de auditoría):**
   - **Opción B:** Artifact de GitHub Actions con retención de **90 días** (y publicación opcional en GitHub Pages privado si el equipo desea URL fija).
   - **Opción A:** **Azure Blob Storage** en contenedor privado `qa-reportes-semanales/YYYY/MM/reporte-YYYY-MM-DD.html` con política de retención inmutable (365 días) y enlace SAS temporal o URL corporativa.
3. **Tarjeta resumen en Microsoft Teams (canal de Liderazgo QA):**
   - Adaptive Card ligera con KPIs clave, lista de analistas con historias sin `Custom.FechaFinPruebas` y botón directo al reporte archivado.

---

## 6. Plan de Implementación por Fases

### Fase 1 — Construir `scripts/evaluar-historia.mjs` y validarlo por CLI en `Stark log`
- **Entregables:**
  - `scripts/evaluar-historia.mjs` (Node.js v24 sin dependencias, interfaz CLI + módulo `evaluateWorkItem` / `routeWebhookEvent`).
  - Carpeta `fixtures/` con payloads de prueba (`E1` OK `D1`, `E1` sin PU `D3`, `E1` sin QA `D2`, `E2` asigna QA `D1`, `IGN-BOT`).
  - Soporte a `--dry-run`, idempotencia por pie `Regla Dn · episodio k`, `op: test /rev` y sincronización de `System.AssignedTo`.
- **Criterios de aceptación:**
  - Las 8 reglas (`D1`–`D8`) y filtros `IGN-*` pasan en modo `--dry-run` con 100 % determinismo.
  - Ejecución CLI contra historias de prueba en `Stark log` produce el mismo resultado validado en [08-resultados-pruebas-en-vivo.md](./08-resultados-pruebas-en-vivo.md).
- **Pruebas de verificación:**
  - Ejecutar suite de fixtures (`D1`, `D2`, `D3`, `D5`, `D7`, `IGN-BOT`, duplicado `TC-12`).
  - Correr `node scripts/evaluar-historia.mjs --id <ID_PRUEBA>` en vivo y verificar en Azure DevOps estado, `System.AssignedTo` y comentario HTML con `@mention`.

### Fase 2 — Activar el trigger semanal de los lunes (generación + archivo + envío)
- **Entregables:**
  - Soporte opcional de `--cutoff <ISO-8601>` y exportación de función `generateWeeklyReport()` en `scripts/generar-reporte-semanal.mjs`.
  - Script `scripts/notificar-reporte-semanal.mjs` (Graph `sendMail` con adjunto HTML + Adaptive Card resumen a Teams).
  - Workflow `.github/workflows/reporte-semanal.yml` (Opción B) o Pipeline/Function equivalente con cron `0 12 * * 1` UTC y disparo manual `workflow_dispatch`.
- **Criterios de aceptación:**
  - Un disparo manual (`workflow_dispatch`) genera el HTML sin errores, publica el Artifact con retención y entrega el correo al Supervisor QA con el adjunto intacto (mismo SHA-256).
  - El siguiente lunes a las 08:00 AST se ejecuta automáticamente sin intervención humana.
- **Pruebas de verificación:**
  - Disparo manual con `cutoff_iso` vacío y con `cutoff_iso` explícito.
  - Verificación de que `.env` y secretos nunca aparecen en logs del workflow.

### Fase 3 — Desplegar endpoint receptor + configurar los 2 Service Hooks en `Stark log` + prueba E2E
- **Entregables:**
  - Endpoint HTTP serverless (`POST /api/ado-webhook`) desplegado en Azure Functions Consumption (o Cloudflare Worker) invocando `evaluateWorkItem()`.
  - Variables y secreto `QA_WEBHOOK_SECRET` configurados en el entorno serverless (nunca en Git).
  - Los **2 Service Hooks** configurados en `Stark log` (Hook 1 `State`, Hook 2 `Custom.QAResponsable`) enviando `X-QA-Webhook-Secret`.
- **Criterios de aceptación:**
  - Botón **Test** en ambos Service Hooks responde `HTTP 200 OK` en < 3 segundos.
  - Petición sin `X-QA-Webhook-Secret` o con secreto inválido responde `HTTP 401`.
  - Mover una historia real en el tablero de `Stark log` a `Pendiente QA` dispara la evaluación automática en < 10 segundos y sin bucles infinitos (`IGN-BOT`).
- **Pruebas de verificación (E2E en la UI de Azure DevOps):**
  1. Mover historia sin PU a `Pendiente QA` → regresa automáticamente a `Desarrollo` con `System.AssignedTo` en el desarrollador y comentario `T-03`.
  2. Agregar evidencia PU sin `Custom.QAResponsable` y pasar a `Pendiente QA` → permanece en `Pendiente QA` con comentario `T-02`.
  3. Asignar `Custom.QAResponsable` sin cambiar estado → Hook 2 dispara `E2`, sincroniza `System.AssignedTo` al QA y publica `T-01` + tarjeta `T-05`.
  4. Editar un campo irrelevante (ej. título) en `Pendiente QA` → descartado sin duplicar comentario.

### Fase 4 — Hardening productivo (Managed Identity, Key Vault, reconciliación `E5`, observabilidad)
- **Entregables:**
  - Migración del receptor a **Azure Functions + Azure Service Bus Queue (con DLQ)** (Opción A).
  - Reemplazo total de PAT por **Managed Identity (Entra ID)** registrada en `stark123` y secretos de Teams/Graph almacenados en **Azure Key Vault**.
  - Job de reconciliación **`E5`** cada 2 horas (`0 0 */2 * * *`) consultando por WIQL historias en `Pendiente QA` sin comentario del agente.
  - Telemetría estructurada en **Application Insights** con alertas ante: mensajes en DLQ > 0, tasa de error HTTP 5xx > 1 %, fallo de ejecución semanal del lunes y expiración próxima de credenciales (si quedara alguna externa).
- **Criterios de aceptación:**
  - Cero PATs activos en configuración productiva; rotación automática/monitoreada de secretos restantes.
  - Simulación de caída temporal del motor demuestra que Service Bus retiene el evento y lo procesa al recuperarse (o `E5` lo captura en el siguiente ciclo).
- **Pruebas de verificación:**
  - Pausar temporalmente la Function, mover una historia a `Pendiente QA`, reactivar la Function y confirmar procesamiento automático desde la cola sin pérdida de eventos.
  - Verificar aparición de trazas, métricas y alertas de prueba en Application Insights.

---

## 7. Checklist de Prerrequisitos y Decisiones a Confirmar

### 7.1 Prerrequisitos técnicos antes de iniciar la Fase 1–3

- [ ] **Acceso a Azure DevOps (`stark123 / Stark log`):** permisos de *Project Administrator* para crear los 2 Service Hooks (`Project Settings → Service hooks`).
- [ ] **Identidad dedicada del agente (`ADO_BOT_IDENTITY`):** cuenta de servicio o Service Principal diferenciada de los desarrolladores/QA para que el filtro anti-bucle `IGN-BOT` distinga ediciones del bot vs. ediciones humanas.
- [ ] **Credenciales de notificación (`AG-06` y reporte semanal):**
  - [ ] URL de Webhook de **Microsoft Teams Workflows** (canal QA y/o liderazgo QA).
  - [ ] App Registration en Entra ID con permiso `Mail.Send` (restringido por *Application Access Policy* al buzón remitente) para Microsoft Graph `sendMail`.
- [ ] **Entorno de despliegue:**
  - [ ] Si se elige **Opción B:** permisos de administrador en `Msnloco247/evHumanoQA` para configurar GitHub Secrets/Variables + cuenta Azure (Functions Consumption) o Cloudflare para el receptor HTTP.
  - [ ] Si se elige **Opción A / C:** suscripción Azure con Resource Group asignado para Function App, Service Bus, Key Vault y Application Insights.

### 7.2 Decisiones a confirmar por el usuario antes de escribir código/workflows

1. **Opción de despliegue preferida:**
   - ¿Arrancamos con **Opción B** (GitHub Actions para el lunes + Azure Function/Cloudflare Worker para tiempo real) para tenerlo operativo de inmediato, vamos directo a **Opción A** (Azure Functions + Service Bus corporativo), o preferimos **Opción C** (Azure Pipelines + Azure Function)?
2. **Horario exacto del reporte semanal:**
   - ¿Confirmamos **todos los lunes a las 08:00 AST** (`0 12 * * 1` UTC) como horario oficial, o prefieres otra hora (ej. `07:30 AST` o `08:30 AST`)? *(Nota: el diseño original `AG-07` contemplaba viernes 17:15 AST; al pasar a lunes 08:00 AST el corte capturará toda la semana cerrada hasta el lunes a las 08:00 AST).*
3. **Destinatarios de correo y Teams:**
   - ¿Cuál es el correo exacto del **Supervisor QA** (`QA_SUPERVISOR_EMAIL`) y el canal de **Microsoft Teams** donde se enviarán tanto las tarjetas `T-04`/`T-05` como el resumen del lunes?
4. **Identidad anti-bucle del agente:**
   - ¿Se utilizará una cuenta de servicio dedicada en `stark123` para las escrituras del agente o el PAT actual durante el piloto de Fases 1–3?
