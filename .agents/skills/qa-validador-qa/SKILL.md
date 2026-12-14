---
name: qa-validador-qa
description: Valida de forma determinista el campo Custom.QAResponsable de una User Story en Azure DevOps (AG-04), comprobando que exista un analista QA asignado, que su identidad esté activa y que cuente con acceso al proyecto. Usa esta skill siempre que el orquestador (AG-00) evalúe una historia en estado Pendiente QA (ADO_STATE_QA_READY; compatible con Resolved en Agile estándar) en paralelo con DoR y PU, o cuando se necesite diagnosticar motivos QA-01 / QA-02 antes de decidir entre D1, D2 o devolución D3–D8.
---

# AG-04 · Validador de QA Responsable (`qa-validador-qa`)

Validador 100 % determinista encargado de verificar si una `User Story` que ingresa a QA (`Pendiente QA` vía `ADO_STATE_QA_READY`; compatible con `Resolved` en procesos Agile estándar) tiene un analista QA válido y habilitado en el proyecto de Azure DevOps.

## Propósito y alcance

**Qué hace:**
- Inspecciona los campos `Custom.QAResponsable` y `System.AssignedTo` recibidos desde la lectura común de `AG-00`.
- Determina si falta el analista QA (`QA-01`) cuando `Custom.QAResponsable` está vacío (incluyendo cuando ambos campos están vacíos).
- Verifica contra las APIs de identidades y licencias/permisos de Azure DevOps que la identidad asignada en `Custom.QAResponsable` esté **activa** y tenga **acceso al proyecto** configurado (`ADO_PROJECT`), emitiendo `QA-02` si no cumple.
- Comprueba la coherencia con `System.AssignedTo`: si `Custom.QAResponsable` es válido pero `System.AssignedTo` está vacío o no coincide con el QA responsable, devuelve `requiereSincronizarAssignedTo: true` para que `AG-05` sincronice `System.AssignedTo = Custom.QAResponsable` al aprobar `D1`.
- Devuelve el resultado en el contrato JSON común de validadores para que `AG-00` aplique la tabla de decisión `D1`–`D8`.

**Qué NO hace:**
- No modifica ningún campo ni cambia el estado del Work Item (eso corresponde a `AG-05`).
- No publica comentarios ni menciones `@mention` en Azure DevOps (`AG-05`), ni envía tarjetas Teams/Email (`AG-06`).
- No aplica la tabla `D1`–`D8` ni detiene a los otros validadores (`AG-02`, `AG-03`): los tres corren siempre en paralelo sin cortocircuito.
- No asume que `Custom.QAResponsable` sea obligatorio al pasar a `Pendiente QA` (`${ADO_STATE_QA_READY}`; `Resolved` en Agile estándar) en Azure DevOps; mantenerlo opcional en el proceso heredado es intencional para que las historias sin QA lleguen a la regla `D2`.

## Entradas y salidas esperadas (contrato JSON)

### Entrada (desde `AG-00`)

```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "project": "Stark log",
  "qaResponsable": {
    "id": "e4f5a6b7-1111-2222-3333-444455556666",
    "displayName": "Ana Rodríguez",
    "uniqueName": "ana.rodriguez@humano.com.do"
  },
  "assignedTo": {
    "id": "e4f5a6b7-1111-2222-3333-444455556666",
    "displayName": "Ana Rodríguez",
    "uniqueName": "ana.rodriguez@humano.com.do"
  }
}
```

> `qaResponsable` y `assignedTo` pueden ser `null` o un objeto vacío `{}` si `Custom.QAResponsable` o `System.AssignedTo` no están informados en el Work Item.

### Salida (contrato común de validadores)

```json
{
  "validador": "QA",
  "resultado": "OK",
  "motivos": [],
  "evidencia": {
    "qaId": "e4f5a6b7-1111-2222-3333-444455556666",
    "displayName": "Ana Rodríguez",
    "uniqueName": "ana.rodriguez@humano.com.do",
    "activo": true,
    "accesoProyecto": true,
    "assignedToSincronizado": true
  },
  "requiereSincronizarAssignedTo": false,
  "requiereRevisionHumana": false
}
```

- `validador`: siempre `"QA"`.
- `resultado`: `"OK"` o `"KO"`.
- `motivos`: arreglo vacío si `"OK"`; contiene `{ "codigo": "QA-01" | "QA-02", "detalle": "..." }` si `"KO"`.
- `requiereSincronizarAssignedTo`: `true` cuando `resultado == "OK"` pero `System.AssignedTo` está vacío o no coincide con `Custom.QAResponsable` (indica a `AG-05` que debe sincronizar `System.AssignedTo = Custom.QAResponsable` al aprobar `D1`); `false` en caso contrario.
- `requiereRevisionHumana`: siempre `false`.

## Reglas de evaluación paso a paso

1. **Verificar presencia del campo (`QA-01`):**
   - Comprobar si `qaResponsable` es `null`, vacío, o carece tanto de `id` como de `uniqueName` (si tanto `Custom.QAResponsable` como `System.AssignedTo` están vacíos, o falta `Custom.QAResponsable`, aplica `QA-01`).
   - Si falta, devolver inmediatamente `resultado: "KO"` con:
     - `codigo`: `"QA-01"`
     - `detalle`: `"No tiene QA responsable asignado en Custom.QAResponsable / System.AssignedTo."`
     - `evidencia`: `{ "qaId": null, "displayName": null, "uniqueName": null, "activo": false, "accesoProyecto": false, "assignedToSincronizado": false }`
     - `requiereSincronizarAssignedTo`: `false`.
2. **Resolver identidad activa en Azure DevOps:**
   - Consultar la identidad usando `id` (preferente) o `uniqueName` contra la API de Identities / MCP.
   - Validar que la cuenta exista y esté activa (`isActive == true`).
3. **Verificar acceso al proyecto (`ADO_PROJECT`):**
   - Consultar User Entitlements / membresía del proyecto (`projectEntitlements` o equipos del proyecto `ADO_PROJECT`) para confirmar que el usuario tiene acceso efectivo al proyecto.
   - Si la cuenta está deshabilitada, eliminada o sin acceso al proyecto, devolver `resultado: "KO"` con:
     - `codigo`: `"QA-02"`
     - `detalle`: `"El QA responsable asignado ({displayName}) está inactivo o no tiene acceso al proyecto."`
     - `requiereSincronizarAssignedTo`: `false`.
4. **Verificar coherencia con `System.AssignedTo` y emitir resultado `OK`:**
   - Comparar la identidad validada de `Custom.QAResponsable` con `assignedTo` (`System.AssignedTo`) por `uniqueName` (insensible a mayúsculas) o `id`.
   - Si `assignedTo` está vacío o no coincide con `qaResponsable`, fijar `assignedToSincronizado: false` y `requiereSincronizarAssignedTo: true` para que `AG-05` asigne `System.AssignedTo = Custom.QAResponsable` al aprobar `D1`.
   - Si coinciden, fijar `assignedToSincronizado: true` y `requiereSincronizarAssignedTo: false`.
   - Devolver `resultado: "OK"`, `motivos: []` y la `evidencia` completa con `qaId`, `displayName`, `uniqueName`, `activo: true`, `accesoProyecto: true`, `assignedToSincronizado`.

## Concurrencia, idempotencia y resiliencia

- **Idempotencia:** Al ser una validación pura de solo lectura, ejecutar `AG-04` múltiples veces para el mismo `correlationId` (`{workItemId}:{rev}`) no genera efectos secundarios.
- **Concurrencia (`rev`):** No realiza escrituras ni depende de `op:test` sobre `/rev`; simplemente evalúa el snapshot inmutable entregado por `AG-00` y propaga `correlationId` en los logs de observabilidad.
- **Errores transitorios (`429` / `5xx`):** Aplicar reintentos con backoff exponencial (`2 s, 4 s, 8 s, 16 s, 32 s`). Nunca convertir un error transitorio de red o throttling en un falso `QA-02`; si se agotan los reintentos, propagar el error a `AG-00` para reencolado / DLQ y recuperación vía `E5`.
- **Coordinación con `{revQA}`:** `AG-00` calcula `{revQA}` desde el historial (`updates`) para construir las claves de idempotencia `{id}:{episodio}:FALTA_QA:{revQA}` (regla `D2`) y `{id}:{episodio}:LISTA:{qaId}` (regla `D1`); este validador aporta el `qaId` verificado para dicha clave.

## Herramientas MCP / REST y variables de entorno

Nunca hardcodear PATs, secretos ni URLs productivas. Referenciar variables de `.env` (en producción, usar Managed Identity `svc-agente-qa`):

- **Variables `.env`:**
  - `ADO_ORG_URL` (ej. `https://stark123.visualstudio.com`)
  - `ADO_PROJECT` (ej. `Stark log`)
  - `AZURE_DEVOPS_EXT_PAT` (solo pruebas locales; en producción Managed Identity)
- **Herramientas MCP (`azure-devops`):**
  - `core_get_identity_ids` para resolver identificadores de identidad.
  - `core_list_project_teams` si se requiere validar pertenencia a equipos del proyecto.
- **Endpoints REST de Azure DevOps:**
  - `GET https://vssps.dev.azure.com/{org}/_apis/identities?searchFilter=General&filterValue={uniqueName}&api-version=7.1`
  - `GET https://vsaex.dev.azure.com/{org}/_apis/userentitlements/{userId}?api-version=7.1-preview.3`

## Ejemplo mínimo (entrada → salida)

**Entrada (QA faltante):**
```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "project": "Stark log",
  "qaResponsable": null
}
```

**Salida:**
```json
{
  "validador": "QA",
  "resultado": "KO",
  "motivos": [
    {
      "codigo": "QA-01",
      "detalle": "No tiene QA responsable asignado."
    }
  ],
  "evidencia": {
    "qaId": null,
    "displayName": null,
    "uniqueName": null,
    "activo": false,
    "accesoProyecto": false
  },
  "requiereRevisionHumana": false
}
```
