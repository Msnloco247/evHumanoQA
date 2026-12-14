---
name: qa-reportero-semanal
description: Genera y envía el reporte semanal de pruebas ejecutadas en el sprint actual de Azure DevOps al supervisor de QA (AG-07), agrupando estrictamente por analista ejecutor (runBy), soportando modo TEST_PLANS y modo degradado FALLBACK_WIT con relación a 2 saltos (User Story → Child QA Task → Test Cases). Usa esta skill cuando se dispare el timer semanal E4 (viernes 17:15 AST, corte 17:00 AST), cuando el usuario pida generar, simular o auditar el reporte semanal de QA, o cuando deba reconciliar ejecuciones en entornos sin licencia de Test Plans (HTTP 403 TF400409).
---

# AG-07 · Reportero Semanal de Pruebas (`qa-reportero-semanal`)

Agente determinista que consulta las `User Story` del sprint actual en Azure DevOps, recopila las pruebas efectivamente ejecutadas dentro de la ventana semanal, agrupa por **analista ejecutor real**, calcula si cada historia tiene fecha fin de pruebas (`Sí`/`No`) y envía el reporte HTML + adjunto CSV al supervisor de QA vía Microsoft Graph `sendMail`.

## Propósito y alcance

**Qué hace:**
- Ejecuta el corte semanal (`E4`: viernes `17:15:00 AST` / NCRONTAB `0 15 21 * * Fri` UTC, con corte exacto a las `17:00:00 AST` / `21:00:00 UTC`; margen de 15 min para replicación) o una ejecución bajo demanda.
- Consulta las `User Story` del sprint actual (`System.IterationPath = current`, `System.State <> 'Removed'`), soportando los estados personalizados del proceso `QAAsing` (`Desarrollo`, `Pendiente QA`, configurados vía `ADO_STATE_DEV_RETURN` y `ADO_STATE_QA_READY`) así como los estados Agile estándar (`Active`, `Resolved`).
- Resuelve Test Cases tanto por enlace directo `Tested By` como por **relación indirecta a 2 saltos (`User Story → Child QA Task → Test Cases`)**.
- Opera en modo **`TEST_PLANS`** (principal, agrupando por `TestCaseResult.runBy`) o en modo **`FALLBACK_WIT`** (degradado ante `HTTP 403 TF400409` en Test Plans).
- Calcula `¿Tiene fecha fin de pruebas?` (`Sí`/`No`) usando `Custom.FechaFinPruebas` (o el campo nativo alternativo `Microsoft.VSTS.Scheduling.FinishDate`).
- Genera correo HTML con resumen ejecutivo, detalle por analista, tabla de consistencia de totales (descontando co-ejecuciones) y adjunto CSV; lo envía vía Graph `sendMail` y registra auditoría idempotente.

**Qué NO hace:**
- No agrupa jamás por `System.AssignedTo` (suele ser el desarrollador) ni por `Custom.QAResponsable` (QA planificado, no necesariamente quien ejecutó).
- No incluye Test Cases solo creados (`NotExecuted` / `None`) ni ejecuciones posteriores a `17:00:00 AST` del viernes del corte.
- No mezcla cuentas de servicio o pipelines automatizados (`isAutomated == true`, `Build Service`, `svc-*`) con analistas humanos.
- No modifica estados ni publica comentarios en Work Items (`AG-05`).

## Entradas y salidas esperadas (contrato JSON)

### Entrada (Timer `E4` o ejecución manual)

```json
{
  "runId": "rep-20261211-1715-AST",
  "project": "Stark log",
  "corteAST": "2026-12-11T17:00:00-04:00",
  "modoReporte": "TEST_PLANS",
  "modoAtribucion": "TODOS_EJECUTORES",
  "campoFechaFinPruebas": "Custom.FechaFinPruebas",
  "dryRun": false
}
```

> `modoReporte` ∈ `{ "TEST_PLANS", "FALLBACK_WIT" }`. Si está en `"TEST_PLANS"` y la API devuelve `HTTP 403 TF400409` (*MissingLicenseException*), cambiar explícitamente a `"FALLBACK_WIT"` y registrarlo en la auditoría y en el pie del correo.

### Salida

```json
{
  "runId": "rep-20261211-1715-AST",
  "claveCorte": "Stark log:Stark log\\Sprint 24:2026-12-11",
  "modoEjecutado": "TEST_PLANS",
  "iteracion": "Stark log\\Sprint 24",
  "ventana": {
    "inicioAST": "2026-12-07T00:00:00-04:00",
    "corteAST": "2026-12-11T17:00:00-04:00"
  },
  "resumen": {
    "totalHistoriasUnicas": 5,
    "conFechaFinSi": 3,
    "sinFechaFinNo": 2,
    "analistasConEjecuciones": 2,
    "historiasCoejecutadas": 1,
    "subtotalParticipaciones": 6,
    "ajusteCoejecucion": -1
  },
  "envio": {
    "estado": "ENVIADO",
    "para": "mariela.santana@humano.com.do",
    "cc": ["laura.mendez@humano.com.do"],
    "adjuntoCsv": "reporte-qa-20261211.csv",
    "hashCorte": "sha256:9f86d081..."
  }
}
```

## Reglas paso a paso

### 1. Idempotencia del corte semanal
- Calcular `claveCorte = {ADO_PROJECT}:{iteracionPath}:{fechaCorteYYYYMMDD}`.
- Consultar Azure Table Storage: si el corte ya fue enviado con éxito (y no se fuerza reenvío manual), devolver `estado: "SIN_ACCION_DUPLICADA"` sin duplicar el correo al supervisor.

### 2. Iteración actual y ventana de corte
- Consultar `GET {ADO_ORG_URL}/{ADO_PROJECT}/_apis/work/teamsettings/iterations?$timeframe=current&api-version=7.1`.
- Extraer `path` (ej. `Stark log\Sprint 24`) y `attributes.startDate` (inicio `00:00:00 AST`).
- Fijar fin de ventana estricto en el viernes en curso a las `17:00:00 AST` (`21:00:00 UTC`, zona `America/Santo_Domingo`, UTC-4 sin horario de verano).

### 3. Historias del sprint y relación a 2 saltos
- Ejecutar WIQL para obtener todas las `User Story` de la iteración actual con `System.State <> 'Removed'`.
- Leer en lote vía `POST _apis/wit/workitemsbatch?api-version=7.1` con `"$expand": "Relations"`.
- Construir el mapa `TestCaseId → Set<UserStoryId>` soportando **ambos patrones**:
  1. **Enlace directo (1 salto):** relaciones `rel == "Microsoft.VSTS.Common.TestedBy-Forward"` en la `User Story`.
  2. **Enlace indirecto (2 saltos, `User Story → Child QA Task → Test Cases`):** inspeccionar relaciones `rel == "System.LinkTypes.Hierarchy-Forward"` (hijos) de tipo `Task` (ej. `#3 → #5`) y recolectar sus relaciones `Microsoft.VSTS.Common.TestedBy-Forward` hacia `Test Case` (ej. `#6..#30`).

### 4. Extracción de ejecuciones y atribución por modo

#### Modo `TEST_PLANS` (principal)
- Consultar `GET _apis/test/runs?minLastUpdatedDate={inicioUTC}&maxLastUpdatedDate={corteUTC}&includeRunDetails=true&api-version=7.1` y para cada `runId` consultar `GET _apis/test/Runs/{runId}/results?detailsToInclude=WorkItems&api-version=7.1` (o Analytics OData `/_odata/v3.0-preview/TestResults` si el volumen supera 10,000 resultados).
- Filtrar estrictamente:
  - `state == "Completed"`
  - `outcome ∈ { "Passed", "Failed", "Blocked" }`
  - `inicioUTC <= completedDate <= corteUTC`
- **Atribución:** usar **`TestCaseResult.runBy`** (preferente sobre `TestPoint.lastResultDetails.runBy`, porque `TestPoint` sobreescribe ejecuciones previas de otros analistas).
- **Casos borde obligatorios:**
  - *Co-ejecución:* si dos analistas ejecutan distintos Test Cases de la misma historia, la historia aparece en la sección de cada analista con la nota `Co-ejecutada con {otro(s)}` y se descuenta en la tabla de consistencia (`Subtotal participaciones - Ajuste == Total historias únicas`).
  - *Re-ejecuciones:* con `modoAtribucion = TODOS_EJECUTORES` (por defecto), todos los analistas con resultado válido en la ventana reciben atribución; con `ULTIMO_EJECUTOR`, solo el último `completedDate`.
  - *Ejecuciones automatizadas:* si `isAutomated == true` o `runBy` corresponde a `Build Service` / `svc-*`, excluir de analistas humanos y listar aparte en *"Ejecuciones automatizadas (Pipeline)"* si la historia solo tiene ejecuciones automáticas.
  - *Test Case compartido:* propagar el resultado a todas las `User Story` del sprint actual vinculadas.

#### Modo `FALLBACK_WIT` (degradado ante `HTTP 403 TF400409`)
- Se activa por configuración (`MODO_REPORTE=FALLBACK_WIT`) o automáticamente al recibir `HTTP 403 MissingLicenseException (TF400409)` desde Test Plans.
- Resuelve el ejecutor humano en orden determinista:
  1. **Preferente:** campo `Custom.QAEjecutor` (*Identity*) en la `User Story` o en su `Task` hija de QA poblado dentro de la ventana de corte.
  2. **Respaldo por historial (`updates`/`comments`):** identidad que registró la transición/cierre o comentario de ejecución dentro de la ventana en la `Task` hija de QA o en los `Test Cases` vinculados, excluyendo cuentas de servicio.
- Marca explícitamente `Fuente: FALLBACK_WIT` en el pie de auditoría del correo.

### 5. Fecha fin de pruebas, renderizado y envío
- Evaluar `campoFechaFinPruebas` (`Custom.FechaFinPruebas` o `Microsoft.VSTS.Scheduling.FinishDate`): **`Sí`** si contiene fecha válida no nula; **`No`** si está vacío/nulo.
- Renderizar correo HTML con:
  1. **Asunto:** `[Reporte Semanal QA] {ADO_PROJECT} · {sprint} · Corte {DD/MM/YYYY} 17:00 AST`
  2. **Resumen ejecutivo** (totales únicos, `% Sí`, `% No`, analistas, historias co-ejecutadas).
  3. **Detalle por analista ejecutor** (ID con enlace `{ADO_ORG_URL}/{ADO_PROJECT_ENCODED}/_workitems/edit/{id}`, título, estado, `¿Tiene fecha fin de pruebas?`, fecha, nota).
  4. **Tabla de consistencia de totales** (`Subtotal participaciones - Ajuste por co-ejecución == Total historias únicas`).
  5. **Pie de auditoría:**
     `— Agente QA Stark (AG-07) · Ejecución semanal E4 · RunId: {runId} · Corte exacto: {corteAST} ({corteUTC}) · Fuente: {ADO Test Results API v7.1 | FALLBACK_WIT}`
- Generar adjunto CSV con las mismas columnas y enviar vía Microsoft Graph `sendMail` (si `dryRun == false`).
- Guardar registro de auditoría y `hashCorte` en Azure Table Storage tras confirmar envío.

## Herramientas MCP / REST y variables de entorno

- **Variables `.env` (sin secretos hardcodeados):**
  - `ADO_ORG_URL`, `ADO_PROJECT`, `AZURE_DEVOPS_EXT_PAT` (local) / Managed Identity `svc-agente-qa` (producción)
  - `ADO_STATE_QA_READY` (`Pendiente QA` en `QAAsing`; compatible con `Resolved` en Agile estándar), `ADO_STATE_DEV_RETURN` (`Desarrollo` en `QAAsing`; compatible con `Active` en Agile estándar)
  - `MODO_REPORTE` (`TEST_PLANS` | `FALLBACK_WIT`), `MODO_ATRIBUCION` (`TODOS_EJECUTORES` | `ULTIMO_EJECUTOR`)
  - `CAMPO_FECHA_FIN_PRUEBAS` (`Custom.FechaFinPruebas` o `Microsoft.VSTS.Scheduling.FinishDate`)
  - `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_SENDER_UPN`
  - `QA_SUPERVISOR_EMAIL`, `QA_LEAD_EMAIL`
- **Herramientas MCP (`azure-devops`):**
  - `work` (iteraciones), `wit_query` (WIQL), `wit_work_item` (campos y relaciones), `testplan` (planes/ejecuciones cuando haya licencia).
- **Endpoints REST:**
  - ADO Work & WIT: `iterations`, `wit/wiql`, `wit/workitemsbatch`, `wit/workItems/{id}/updates`.
  - ADO Test Management / Analytics: `test/runs`, `test/Runs/{runId}/results`, Analytics OData `TestResults`.
  - Microsoft Graph: `POST https://graph.microsoft.com/v1.0/users/{GRAPH_SENDER_UPN}/sendMail`.

## Ejemplo mínimo (entrada → salida)

**Entrada (`FALLBACK_WIT` en sandbox `Stark log`, `dryRun: true`):**
```json
{
  "runId": "rep-20261211-1715-AST",
  "project": "Stark log",
  "corteAST": "2026-12-11T17:00:00-04:00",
  "modoReporte": "FALLBACK_WIT",
  "modoAtribucion": "TODOS_EJECUTORES",
  "campoFechaFinPruebas": "Microsoft.VSTS.Scheduling.FinishDate",
  "dryRun": true
}
```

**Salida:**
```json
{
  "runId": "rep-20261211-1715-AST",
  "claveCorte": "Stark log:Stark log\\Iteration 1:2026-12-11",
  "modoEjecutado": "FALLBACK_WIT",
  "iteracion": "Stark log\\Iteration 1",
  "ventana": {
    "inicioAST": "2026-12-07T00:00:00-04:00",
    "corteAST": "2026-12-11T17:00:00-04:00"
  },
  "resumen": {
    "totalHistoriasUnicas": 1,
    "conFechaFinSi": 0,
    "sinFechaFinNo": 1,
    "analistasConEjecuciones": 1,
    "historiasCoejecutadas": 0,
    "subtotalParticipaciones": 1,
    "ajusteCoejecucion": 0
  },
  "envio": {
    "estado": "DRY_RUN_OK",
    "para": "mariela.santana@humano.com.do",
    "cc": ["laura.mendez@humano.com.do"],
    "adjuntoCsv": "reporte-qa-20261211.csv",
    "hashCorte": "sha256:3c9e4a12..."
  }
}
```
