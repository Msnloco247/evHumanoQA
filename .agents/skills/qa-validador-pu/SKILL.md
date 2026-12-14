---
name: qa-validador-pu
description: Verifica deterministamente la evidencia de pruebas unitarias (PU) de una User Story en Azure DevOps en estado Pendiente QA (ADO_STATE_QA_READY; compatible con Resolved en Agile estándar), consultando el build CI enlazado más reciente vía resultsummarybybuild o aplicando el respaldo manual Custom.EvidenciaPU + Custom.UrlEvidenciaPU (AG-03). Úsala en paralelo dentro de qa-orquestador o al auditar evidencia PU y códigos PU-01 a PU-04.
---

# AG-03 · Validador de pruebas unitarias (`qa-validador-pu`)

## Propósito y alcance

Comprueba de forma **100 % determinista** que la `User Story` en estado `Pendiente QA` (`${ADO_STATE_QA_READY}` en `QAAsing`; compatible con `Resolved` en Agile estándar) cuenta con evidencia válida de pruebas unitarias (PU) antes de ingresar a QA, priorizando resultados publicados por un build de Azure Pipelines y soportando un respaldo manual trazable cuando no existe build vinculado.

**Qué hace:**
- Inspecciona `relations[]` buscando enlaces `ArtifactLink` hacia builds (`vstfs:///Build/Build/{buildId}`).
- Consulta los resultados de pruebas del build más reciente (`buildId` mayor) vía `resultsummarybybuild`.
- Aplica el respaldo manual (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`) exclusivamente cuando **no** hay ningún build enlazado.
- Devuelve el contrato común de validadores con `motivos[]`, `evidencia` y `requiereRevisionHumana`.

**Qué NO hace:**
- No dispara pipelines ni ejecuta pruebas unitarias.
- No usa respaldo manual para encubrir un build enlazado con pruebas fallidas o sin resultados.
- No evalúa DoR (`AG-02`), ni QA responsable (`AG-04`), ni cambia el estado de la historia (`AG-05`).

---

## Contratos JSON

### Entrada (snapshot entregado por `AG-00`)

```json
{
  "workItemId": 1201,
  "relations": [
    {
      "rel": "ArtifactLink",
      "url": "vstfs:///Build/Build/4498",
      "attributes": { "name": "Integrated in build" }
    }
  ],
  "fields": {
    "Custom.EvidenciaPU": false,
    "Custom.UrlEvidenciaPU": null
  }
}
```

### Salida (contrato común de validadores)

```json
{
  "validador": "PU",
  "resultado": "KO",
  "motivos": [
    {
      "codigo": "PU-02",
      "detalle": "El build 4498 vinculado tiene 3 prueba(s) unitaria(s) fallida(s) de 40."
    }
  ],
  "evidencia": {
    "buildId": 4498,
    "total": 40,
    "passed": 37,
    "failed": 3,
    "fuente": "BUILD"
  },
  "requiereRevisionHumana": false
}
```

---

## Reglas deterministas paso a paso

Evaluar en este **orden estricto de prioridad**:

### 1. Build enlazado (preferente)
1. Filtrar `relations[]` donde `rel == "ArtifactLink"` y `url` comience por `vstfs:///Build/Build/`.
2. Extraer el `buildId` numérico entero de cada URL (segmento final tras `Build/`).
3. Si existe al menos un build válido, seleccionar **el más reciente** (`max(buildId)`). **No** pasar al paso 2 bajo ninguna circunstancia.
4. Consultar el resumen de resultados del build:
   - `GET https://vstmr.dev.azure.com/{org}/{project}/_apis/testresults/resultsummarybybuild?buildId={buildId}&api-version=7.1-preview.3`
   - Extraer `total`, `passed` y `failed` (agregando los resultados de prueba del build).
5. Evaluar resultados:
   - **`total > 0` y `failed == 0`:**
     - `resultado`: `"OK"`
     - `motivos`: `[]`
     - `evidencia`: `{ "buildId": buildId, "total": total, "passed": passed, "failed": 0, "fuente": "BUILD" }`
     - `requiereRevisionHumana`: `false`
   - **`failed > 0`:**
     - `resultado`: `"KO"`
     - `motivos`: `[{ "codigo": "PU-02", "detalle": "El build {buildId} vinculado tiene {failed} prueba(s) unitaria(s) fallida(s) de {total}." }]`
     - `evidencia`: `{ "buildId": buildId, "total": total, "passed": passed, "failed": failed, "fuente": "BUILD" }`
     - `requiereRevisionHumana`: `false`
   - **`total == 0` o sin resultados publicados:**
     - `resultado`: `"KO"`
     - `motivos`: `[{ "codigo": "PU-03", "detalle": "El build {buildId} vinculado no tiene resultados de pruebas publicados." }]`
     - `evidencia`: `{ "buildId": buildId, "total": 0, "passed": 0, "failed": 0, "fuente": "BUILD" }`
     - `requiereRevisionHumana`: `false`

### 2. Evidencia manual (respaldo — solo si no hay builds enlazados)
1. Leer `flag = fields["Custom.EvidenciaPU"] === true` y `url = (fields["Custom.UrlEvidenciaPU"] || "").trim()`.
2. Evaluar combinación:
   - **`flag == true` y `url != ""`:**
     - `resultado`: `"OK"`
     - `motivos`: `[]`
     - `evidencia`: `{ "fuente": "MANUAL", "url": url }`
     - `requiereRevisionHumana`: `true` *(instruye a `AG-00`/`AG-05` a añadir el aviso de revisión en `T-01`)*.
   - **Solo uno de los dos informado** (`(flag == true && url == "")` o `(flag == false && url != "")`):
     - `resultado`: `"KO"`
     - `motivos`: `[{ "codigo": "PU-04", "detalle": "Evidencia manual incompleta: \"Evidencia PU\" y \"URL evidencia PU\" deben informarse juntos." }]`
     - `evidencia`: `{ "fuente": "MANUAL", "evidenciaPU": flag, "url": url || null }`
     - `requiereRevisionHumana`: `false`

### 3. Sin build y sin evidencia manual
- Si no hubo builds enlazados, `flag == false` y `url == ""`:
  - `resultado`: `"KO"`
  - `motivos`: `[{ "codigo": "PU-01", "detalle": "No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos \"Evidencia PU\" y \"URL evidencia PU\")." }]`
  - `evidencia`: `null`
  - `requiereRevisionHumana`: `false`

---

## Herramientas MCP / REST y variables de entorno

- **MCP Azure DevOps:** `testplan_show_test_results_from_build_id` (resultados por `buildId`) y `pipelines_build` (verificación de metadatos del build si se requiere).
- **REST Azure DevOps (Test Results):**
  - `GET https://vstmr.dev.azure.com/{org}/${ADO_PROJECT}/_apis/testresults/resultsummarybybuild?buildId={buildId}&api-version=7.1-preview.3`
- **Variables en `.env` (sin secretos en código):** `ADO_ORG_URL`, `ADO_PROJECT`, `AZURE_DEVOPS_EXT_PAT` (pruebas locales; Managed Identity en producción con permiso *Read builds* y *View test runs*).

---

## Manejo de errores, idempotencia y casos borde

- **Idempotencia:** operación de solo lectura; reevaluaciones repetidas producen el mismo resultado para el mismo snapshot y estado de build.
- **Múltiples builds vinculados:** siempre tomar el de `buildId` numérico más alto; ignorar enlaces `ArtifactLink` que no sean de tipo `vstfs:///Build/Build/` (p. ej. commits, PRs o releases).
- **Entorno `Stark log` sin pipelines CI:** cuando existan `0` pipelines/builds en el proyecto, el validador cae de forma natural al paso 2 (respaldo manual) sin emitir errores HTTP innecesarios.
- **Build borrado o `HTTP 404` en `resultsummarybybuild`:** tratar como ausencia de resultados publicados (`PU-03`) y registrar detalle en logs para diagnóstico.
- **Errores transitorios (`HTTP 429` / `5xx`):** reintentar con backoff exponencial (`2s, 4s, 8s`); si persiste, propagar error transitorio a `AG-00` para reintento vía Service Bus (nunca convertir un fallo de red en falso `PU-01` o falso `OK`).

---

## Ejemplo mínimo (entrada → salida)

**Entrada (sin build, con respaldo manual completo):**
```json
{
  "workItemId": 1042,
  "relations": [],
  "fields": {
    "Custom.EvidenciaPU": true,
    "Custom.UrlEvidenciaPU": "https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=901"
  }
}
```

**Salida (`AG-03`):**
```json
{
  "validador": "PU",
  "resultado": "OK",
  "motivos": [],
  "evidencia": {
    "fuente": "MANUAL",
    "url": "https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=901"
  },
  "requiereRevisionHumana": true
}
```
