---
name: qa-gestor-estado
description: Ejecuta la transición de estado Pendiente QA → Desarrollo (configurable vía ADO_STATE_QA_READY / ADO_STATE_DEV_RETURN; compatible con Resolved → Active en Agile estándar) con concurrencia optimista (op:test sobre /rev) y publica comentarios HTML (T-01, T-02, T-03) con menciones nativas data-vss-mention en Azure DevOps (AG-05). Usa esta skill cada vez que el orquestador (AG-00) emita una decisión D1–D8 que requiera actualizar una User Story, asignar desarrollador al devolver o publicar trazabilidad en Azure DevOps, incluso al recuperar una devolución parcial (DEVOLUCION_PARCIAL).
---

# AG-05 · Gestor de Estado y Comentarios (`qa-gestor-estado`)

Agente determinista responsable de materializar en Azure DevOps los efectos decididos por `AG-00`: devolver la historia a desarrollo (`Pendiente QA → Desarrollo`, configurable vía `ADO_STATE_QA_READY` / `ADO_STATE_DEV_RETURN`; compatible con `Resolved → Active` en procesos Agile estándar) cuando corresponde y publicar el comentario estructurado (`T-01`, `T-02` o `T-03`) con mención HTML nativa (`data-vss-mention`) y pie de trazabilidad.

## Propósito y alcance

**Qué hace:**
- En `D1` (`LISTA_PARA_QA`), si `requiereSincronizarAssignedTo == true` (`System.AssignedTo` está vacío o no coincide con `Custom.QAResponsable`), ejecuta un `PATCH` con concurrencia optimista (`op: "test"` sobre `/rev`) asignando `System.AssignedTo = qaResponsable.uniqueName` antes de publicar `T-01`, garantizando que el QA responsable figure también en `System.AssignedTo`.
- Ejecuta el `PATCH` JSON-Patch `Pendiente QA → Desarrollo` (`${ADO_STATE_QA_READY} → ${ADO_STATE_DEV_RETURN}`) en las reglas `D3`–`D8` protegiendo la escritura con concurrencia optimista (`op: "test"` sobre `/rev`).
- Al devolver a desarrollo (`D3`–`D8`), reasigna `System.AssignedTo` al desarrollador identificado (`desarrollador.uniqueName`, obtenido desde `System.AssignedTo` previo o `ResolvedBy`) si está vacío o apuntaba al QA.
- Publica exactamente un comentario HTML (`T-01`, `T-02` o `T-03`) usando `<a href="#" data-vss-mention="version:2.0,{userId}">@{Nombre}</a>` y el pie de trazabilidad obligatorio.
- Aplica el fallback `DEV-NO-IDENTIFICADO` (mencionando a `qaEquipo`) si en `T-03` tanto `AssignedTo` como `ResolvedBy` están vacíos.
- Gestiona la recuperación del orden parcial de efectos (`DEVOLUCION_PARCIAL`) si el `PATCH` tuvo éxito pero el comentario falló.

**Qué NO hace:**
- No decide qué regla `D1`–`D8` aplicar ni ejecuta validaciones de DoR, PU o QA (`AG-00`, `AG-02`–`AG-04`).
- No envía tarjetas de Microsoft Teams ni correos electrónicos externos (`AG-06`).
- No fuerza `System.Reason`: deja que Azure DevOps aplique el valor por defecto de la transición `Pendiente QA → Desarrollo` (o `Resolved → Active` en Agile estándar).
- No mueve historias a `Closed` ni a `Removed`.

## Entradas y salidas esperadas (contrato JSON)

### Entrada (decisión de `AG-00` + datos del Work Item)

```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "rev": 15,
  "episodio": 15,
  "titulo": "Consulta y descarga de certificado de cobertura",
  "regla": "D4",
  "accionEstado": "DEVOLVER_A_ACTIVE",
  "claveIdempotencia": "1201:15:DEVOLUCION",
  "estadoActual": "Pendiente QA",
  "assignedToVacio": false,
  "desarrollador": { "id": "a1b2-dev", "displayName": "José Martínez", "uniqueName": "jose.martinez@humano.com.do" },
  "qaResponsable": null,
  "qaEquipo": { "id": "c3d4-qal", "displayName": "Laura Méndez" },
  "evidenciaPU": null,
  "requiereRevisionHumana": false,
  "comentario": {
    "plantilla": "T-03",
    "menciones": ["José Martínez"],
    "motivos": [
      { "codigo": "PU-01", "detalle": "No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos \"Evidencia PU\" y \"URL evidencia PU\")." }
    ],
    "observaciones": [
      { "codigo": "QA-01", "detalle": "No tiene QA responsable asignado." }
    ]
  }
}
```

### Salida

```json
{
  "estadoFinal": "Desarrollo",
  "revFinal": 16,
  "commentId": 88231,
  "resultado": "OK",
  "devNoIdentificado": false
}
```

Valores posibles de `resultado`: `"OK"`, `"SIN_ACCION_DUPLICADA"`, `"CONFLICTO_REV_412"`, `"DEVOLUCION_PARCIAL"`.

## Reglas paso a paso, concurrencia optimista e idempotencia

1. **Verificación defensiva de idempotencia:**
   - Consultar los comentarios existentes del Work Item buscando un comentario publicado por `ADO_BOT_IDENTITY_ID` que contenga el pie `Regla {regla} · episodio {episodio}`.
   - Si ya existe ese comentario y la clave `claveIdempotencia` está completada, terminar sin escribir devolviendo `resultado: "SIN_ACCION_DUPLICADA"`.
   - **Recuperación `DEVOLUCION_PARCIAL`:** Si `accionEstado == "DEVOLVER_A_ACTIVE"`, la historia ya está en `${ADO_STATE_DEV_RETURN}` (`Desarrollo`; `Active` en Agile estándar) por un `PATCH` previo del bot en el mismo episodio y la clave `DEVOLUCION` aún no tiene comentario registrado, **omitir el `PATCH`** y saltar directamente al Paso 3 para publicar únicamente el comentario `T-03`.
2. **Transición de estado y sincronización de `System.AssignedTo` (`PATCH` con concurrencia optimista):**
   - **En `D1` (`LISTA_PARA_QA`) cuando `requiereSincronizarAssignedTo == true`** (es decir, `System.AssignedTo` está vacío o no coincide con `Custom.QAResponsable`) y `qaResponsable.uniqueName` está informado:
     - Construir el documento JSON-Patch (`Content-Type: application/json-patch+json`) para sincronizar `System.AssignedTo` con el QA asignado sin cambiar el estado:
       ```json
       [
         { "op": "test", "path": "/rev", "value": 15 },
         { "op": "add", "path": "/fields/System.AssignedTo", "value": "<qaResponsable.uniqueName>" }
       ]
       ```
     - Ejecutar `PATCH {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workitems/{workItemId}?api-version=7.1` y usar `revFinal` de la respuesta al publicar `T-01`.
   - **En `D3`–`D8` (`DEVOLVER_A_ACTIVE`):**
     - Construir el documento JSON-Patch (`Content-Type: application/json-patch+json`), usando el valor configurado en `ADO_STATE_DEV_RETURN` (por defecto `"Desarrollo"` en `QAAsing`; compatible con `"Active"` en Agile estándar):
       ```json
       [
         { "op": "test", "path": "/rev", "value": 15 },
         { "op": "add", "path": "/fields/System.State", "value": "Desarrollo" }
       ]
       ```
     - Si `desarrollador.uniqueName` está informado y (`assignedToVacio == true` o `System.AssignedTo` apuntaba al QA), agregar:
       `{ "op": "add", "path": "/fields/System.AssignedTo", "value": "{desarrollador.uniqueName}" }` para devolver la asignación al desarrollador.
     - Nunca incluir `System.Reason` en el patch.
     - Ejecutar `PATCH {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workitems/{workItemId}?api-version=7.1`.
   - **Si responde HTTP `412 Precondition Failed`** (en `D1` o `D3`–`D8`): alguien editó la historia en paralelo. No forzar el `PATCH`; devolver `resultado: "CONFLICTO_REV_412"` para que `AG-00` relea el Work Item y reevalúe toda la decisión (máximo 3 intentos).
   - **Si responde HTTP `200 OK`:** guardar `revFinal` de la respuesta y marcar la operación aplicada en memoria antes de comentar.
3. **Renderizado y publicación del comentario HTML (`T-01`, `T-02` o `T-03`):**
   - Formatear cada mención con el HTML exacto requerido por Azure DevOps:
     `<a href="#" data-vss-mention="version:2.0,{userId}">@{displayName}</a>`
   - Si la plantilla es `T-03` y `desarrollador` es nulo/vacío (`AssignedTo` y `ResolvedBy` vacíos), mencionar a `qaEquipo` y fijar `devNoIdentificado: true` para que `AG-00` registre `DEV-NO-IDENTIFICADO` en auditoría.
   - Incluir siempre el enlace `{ADO_ORG_URL}/{ADO_PROJECT_ENCODED}/_workitems/edit/{workItemId}` y el pie de trazabilidad:
     `— Agente QA Stark · Regla {Dn} · episodio {episodio} · corr {id}:{rev}`
   - Publicar vía `POST {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workItems/{workItemId}/comments?api-version=7.1-preview.4` con cuerpo `{ "text": "<html...>" }`.
   - **Manejo de fallo tras `PATCH`:** si el `POST` del comentario falla tras reintentos (`429`/`5xx`, backoff `2 s, 4 s, 8 s, 16 s, 32 s`), devolver `resultado: "DEVOLUCION_PARCIAL"` con `estadoFinal: "${ADO_STATE_DEV_RETURN}"` (`"Desarrollo"`) y `revFinal` para que el reintento solo publique el comentario sin repetir el `PATCH`.

## Plantillas exactas de comentarios

> Todas las menciones `@{...}` se renderizan en HTML con `<a href="#" data-vss-mention="version:2.0,{userId}">@{Nombre}</a>` y saltos de línea con `<br/>` o `<p>`.

### `T-01` · Historia lista para pruebas (Regla `D1`, menciona a `qaResponsable`)

```text
[Agente QA] Historia lista para pruebas
@{QA responsable} la historia #{id} "{título}" cumple los requisitos de ingreso a QA y está lista para pruebas.
- ID: {id}
- Título: {título}
- Enlace: {ADO_ORG_URL}/{ADO_PROJECT_ENCODED}/_workitems/edit/{id}
- Requisitos de entrada: OK (4/4)
- Evidencia de pruebas unitarias: {Build {buildId}: {passed}/{total} pruebas OK | Evidencia manual ({url})}
- QA responsable: {QA responsable}
{Si requiereRevisionHumana == true: "Evidencia PU manual: requiere revisión del QA"}
— Agente QA Stark · Regla D1 · episodio {episodio} · corr {id}:{rev}
```

### `T-02` · Falta QA responsable (Regla `D2`, menciona a `qaEquipo`)

```text
[Agente QA] Falta QA responsable
@{QA del equipo} la historia #{id} "{título}" está en {ADO_STATE_QA_READY} y no tiene QA responsable asignado (campo "QA Responsable"). Motivo: {QA-01 | QA-02}.
Por favor, asignen un analista. Al asignarlo, el agente volverá a validar los requisitos antes de notificar que está lista.
Enlace: {ADO_ORG_URL}/{ADO_PROJECT_ENCODED}/_workitems/edit/{id}
— Agente QA Stark · Regla D2 · episodio {episodio} · corr {id}:{rev}
```

### `T-03` · Historia devuelta a desarrollo (Reglas `D3`–`D8`, menciona al desarrollador o a `qaEquipo` si `DEV-NO-IDENTIFICADO`)

```text
[Agente QA] Historia devuelta a desarrollo ({ADO_STATE_DEV_RETURN})
@{Desarrollador} la historia #{id} "{título}" fue devuelta de {ADO_STATE_QA_READY} a {ADO_STATE_DEV_RETURN} porque no cumple los requisitos de ingreso a QA:
1. [{código}] {detalle}
2. [{código}] {detalle}
{Solo en D4, D6 y D8: "Observaciones (no bloqueantes): [{codigoQA}] {detalleQA}"}
Acción requerida: corrija los puntos indicados y vuelva a mover la historia a {ADO_STATE_QA_READY}. El agente la revalidará automáticamente.
Enlace: {ADO_ORG_URL}/{ADO_PROJECT_ENCODED}/_workitems/edit/{id}
— Agente QA Stark · Regla {D3..D8} · episodio {episodio} · corr {id}:{rev}
```

## Herramientas MCP / REST y variables de entorno

- **Variables `.env` (sin secretos hardcodeados):**
  - `ADO_ORG_URL`, `ADO_PROJECT`, `AZURE_DEVOPS_EXT_PAT` (local) / Managed Identity `svc-agente-qa` (producción)
  - `ADO_STATE_QA_READY` (`Pendiente QA` por defecto en `QAAsing`; compatible con `Resolved` en Agile estándar), `ADO_STATE_DEV_RETURN` (`Desarrollo` por defecto en `QAAsing`; compatible con `Active` en Agile estándar)
  - `ADO_BOT_IDENTITY_ID`, `QA_EQUIPO_ID`, `QA_EQUIPO_NAME`
- **Endpoints REST de Azure DevOps (preferentes para `op:test` sobre `/rev` y HTML `data-vss-mention`):**
  - `PATCH {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workitems/{id}?api-version=7.1`
  - `POST {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workItems/{id}/comments?api-version=7.1-preview.4`
  - `GET {ADO_ORG_URL}/{ADO_PROJECT}/_apis/wit/workItems/{id}/comments?api-version=7.1-preview.4`
- **Herramientas MCP (`azure-devops`):**
  - `wit_work_item` (lectura de comentarios/estado si se opera vía MCP), `wit_work_item_write`, `wit_work_item_comment_write`.

## Ejemplo mínimo (entrada → salida)

**Entrada (`D2`, sin cambio de estado, comentario `T-02`):**
```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "rev": 15,
  "episodio": 15,
  "titulo": "Consulta y descarga de certificado de cobertura",
  "regla": "D2",
  "accionEstado": "NINGUNA",
  "claveIdempotencia": "1201:15:FALTA_QA:0",
  "estadoActual": "Pendiente QA",
  "qaEquipo": { "id": "c3d4-qal", "displayName": "Laura Méndez" },
  "comentario": {
    "plantilla": "T-02",
    "menciones": ["Laura Méndez"],
    "motivos": [{ "codigo": "QA-01", "detalle": "No tiene QA responsable asignado." }],
    "observaciones": []
  }
}
```

**Salida:**
```json
{
  "estadoFinal": "Pendiente QA",
  "revFinal": 15,
  "commentId": 88230,
  "resultado": "OK",
  "devNoIdentificado": false
}
```
