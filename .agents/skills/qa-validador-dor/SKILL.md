---
name: qa-validador-dor
description: Evalúa deterministamente los requisitos de entrada Definition of Ready (DOR-01 a DOR-04) de una User Story en Azure DevOps en estado Pendiente QA (ADO_STATE_QA_READY; compatible con Resolved en Agile estándar) y ejecuta opcionalmente el análisis cualitativo consultivo DOR-I1 mediante LLM no bloqueante (AG-02). Úsala en paralelo dentro de qa-orquestador o cuando necesites auditar si una historia cumple criterios de aceptación, Story Points, iteración actual y descripción.
---

# AG-02 · Validador de requisitos de entrada DoR (`qa-validador-dor`)

## Propósito y alcance

Verifica que una `User Story` que ingresa a `Pendiente QA` (`${ADO_STATE_QA_READY}` en el proceso `QAAsing`; compatible con `Resolved` en procesos Agile estándar) cumple el **Definition of Ready (DoR)** mínimo verificable antes de ingresar a pruebas de QA. Las reglas bloqueantes (`DOR-01`–`DOR-04`) son **100 % deterministas**; el análisis cualitativo `DOR-I1` con LLM es estrictamente **consultivo y no bloqueante**.

**Qué hace:**
- Evalúa todas las reglas `DOR-01`, `DOR-02`, `DOR-03` y `DOR-04` sin cortocircuito, acumulando cada incumplimiento en `motivos[]`.
- Ejecuta opcionalmente `DOR-I1` para detectar criterios de aceptación ambiguos o no verificables y reportarlos en `advertenciasLLM[]`.
- Devuelve el contrato común de validadores a `qa-orquestador` (`AG-00`).

**Qué NO hace:**
- No consulta Azure DevOps directamente si `AG-00` ya entregó el snapshot de campos y la iteración actual.
- No valida evidencia de pruebas unitarias (`AG-03`) ni QA responsable (`AG-04`).
- No bloquea ni cambia `resultado` de `OK` a `KO` por hallazgos o fallos del LLM (`DOR-I1`).

---

## Contratos JSON

### Entrada (snapshot entregado por `AG-00`)

```json
{
  "workItemId": 1042,
  "iteracionActual": "Stark log\\Iteration 1",
  "fields": {
    "Microsoft.VSTS.Common.AcceptanceCriteria": "<div>Dado un usuario válido...</div>",
    "Microsoft.VSTS.Scheduling.StoryPoints": 5,
    "System.IterationPath": "Stark log\\Iteration 1",
    "System.Description": "<p>Permitir inicio de sesión con correo corporativo.</p>"
  }
}
```

### Salida (contrato común de validadores)

```json
{
  "validador": "DOR",
  "resultado": "KO",
  "motivos": [
    { "codigo": "DOR-02", "detalle": "Story Points no definidos o igual a 0." }
  ],
  "evidencia": {
    "criteriosAceptacion": true,
    "storyPoints": 0,
    "iteracionHistoria": "Stark log\\Iteration 1",
    "iteracionActual": "Stark log\\Iteration 1",
    "descripcion": true
  },
  "requiereRevisionHumana": false,
  "advertenciasLLM": []
}
```

---

## Reglas deterministas paso a paso

Evaluar **todas** las reglas en orden (nunca hacer cortocircuito):

1. **`DOR-01` — Criterios de aceptación definidos (`Microsoft.VSTS.Common.AcceptanceCriteria`):**
   - Eliminar etiquetas HTML, decodificar entidades comunes (`&nbsp;`, `&amp;`, etc.) y recortar espacios en blanco.
   - Si el texto resultante está vacío o el campo es `null`: añadir motivo:
     - `codigo`: `"DOR-01"`
     - `detalle`: `"Criterios de aceptación vacíos (campo \"Acceptance Criteria\")."`
2. **`DOR-02` — Historia estimada (`Microsoft.VSTS.Scheduling.StoryPoints`):**
   - Convertir a número y verificar que sea finito y `> 0`.
   - Si es `null`, indefinido, `NaN` o `<= 0`: añadir motivo:
     - `codigo`: `"DOR-02"`
     - `detalle`: `"Story Points no definidos o igual a 0."`
3. **`DOR-03` — Pertenece al sprint actual (`System.IterationPath`):**
   - Comparar `System.IterationPath` (exacto, normalizando espacios extremos) contra `iteracionActual` obtenida de `GET _apis/work/teamsettings/iterations?$timeframe=current`.
   - Si no coincide (por ejemplo, quedó en la iteración raíz `Stark log`) o `iteracionActual` no coincide: añadir motivo:
     - `codigo`: `"DOR-03"`
     - `detalle`: `"La historia no pertenece al sprint actual ({iteracionActual}). Iteración registrada: {System.IterationPath}."`
4. **`DOR-04` — Descripción definida (`System.Description`):**
   - Eliminar etiquetas HTML, decodificar entidades y recortar espacios.
   - Si el texto resultante está vacío o es `null`: añadir motivo:
     - `codigo`: `"DOR-04"`
     - `detalle`: `"Descripción vacía."`
5. **Determinar `resultado`:**
   - `"OK"` si `motivos.length == 0`.
   - `"KO"` si `motivos.length > 0`.

---

## Análisis consultivo LLM (`DOR-I1` · opcional y no bloqueante)

Solo se ejecuta si **`DOR-01` pasó** (criterios no vacíos) y el feature flag `${DOR_LLM_ENABLED}` es `"true"`:

- **Parámetros obligatorios:** `temperature = 0`, respuesta validada contra JSON Schema estricto (`{ "advertencias": [{ "codigo": "DOR-I1", "sugerencia": string }] }`), **timeout máximo de 5 segundos**.
- **Criterio de evaluación:** identificar criterios ambiguos, subjetivos (p. ej., "rápido", "intuitivo", "seguro" sin umbral medible) o imposibles de verificar en pruebas QA, proponiendo mejoras concretas.
- **Frontera estricta de seguridad:**
  - Los resultados se escriben **únicamente** en `advertenciasLLM[]`.
  - **Nunca** se agregan a `motivos[]` y **nunca** modifican `resultado` (`OK`/`KO`) ni la regla `D1`–`D8` de `AG-00`.
  - En modo *shadow* (`${DOR_LLM_SHADOW_MODE}=true`), registrar en telemetría sin incluir en comentarios.

---

## Herramientas MCP / REST y variables de entorno

- **Fuente de datos principal:** snapshot de `AG-00`. Si se invoca de forma autónoma:
  - MCP `wit_work_item` o `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/wit/workitems/{id}?api-version=7.1`
  - MCP `work` o `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/work/teamsettings/iterations?$timeframe=current&api-version=7.1`
- **Proveedor LLM (solo `DOR-I1`):** endpoint configurado vía `.env` / Key Vault (`${AZURE_OPENAI_ENDPOINT}`, `${AZURE_OPENAI_DEPLOYMENT}`, `${DOR_LLM_ENABLED}`, `${DOR_LLM_SHADOW_MODE}`). Nunca hardcodear claves API.

---

## Manejo de errores, idempotencia y casos borde

- **Validación pura / idempotente:** no tiene efectos secundarios sobre Azure DevOps; múltiples ejecuciones sobre el mismo snapshot devuelven exactamente el mismo resultado determinista.
- **HTML vacío engañoso:** campos con `<div><br></div>`, `<p>&nbsp;</p>` o solo saltos de línea deben evaluarse como **vacíos** (`DOR-01` / `DOR-04`).
- **Iteración actual sin fechas en `Stark log`:** si el endpoint `$timeframe=current` devuelve lista vacía (p. ej. iteraciones sin `startDate`/`finishDate`), no inventar sprint; retornar error de configuración controlada o registrar alerta operativa y marcar `DOR-03` con detalle explícito de falta de iteración actual configurada.
- **Fallo o timeout del LLM (`DOR-I1`):** capturar excepción/timeout (> 5 s) o JSON inválido, registrar advertencia en Application Insights y devolver `advertenciasLLM: []` sin fallar ni retrasar el flujo principal.

---

## Ejemplo mínimo (entrada → salida)

**Entrada:**
```json
{
  "workItemId": 3,
  "iteracionActual": "Stark log\\Iteration 1",
  "fields": {
    "Microsoft.VSTS.Common.AcceptanceCriteria": "<div><br></div>",
    "Microsoft.VSTS.Scheduling.StoryPoints": 3,
    "System.IterationPath": "Stark log",
    "System.Description": "<p>Inicio de sesión de usuarios</p>"
  }
}
```

**Salida (`AG-02`):**
```json
{
  "validador": "DOR",
  "resultado": "KO",
  "motivos": [
    { "codigo": "DOR-01", "detalle": "Criterios de aceptación vacíos (campo \"Acceptance Criteria\")." },
    { "codigo": "DOR-03", "detalle": "La historia no pertenece al sprint actual (Stark log\\Iteration 1). Iteración registrada: Stark log." }
  ],
  "evidencia": {
    "criteriosAceptacion": false,
    "storyPoints": 3,
    "iteracionHistoria": "Stark log",
    "iteracionActual": "Stark log\\Iteration 1",
    "descripcion": true
  },
  "requiereRevisionHumana": false,
  "advertenciasLLM": []
}
```
