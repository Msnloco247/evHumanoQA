---
name: qa-router-eventos
description: Autentica, deduplica, aplica el filtro anti-bucle (IGN-BOT) y clasifica payloads de Azure DevOps workitem.updated o eventos sintéticos de reconciliación E5 en E1, E2, E3, E5 o códigos de descarte IGN-* (AG-01). Úsala siempre como primer paso al recibir cualquier mensaje de Service Bus, webhook de Service Hook o disparo del job E5 antes de invocar a qa-orquestador.
---

# AG-01 · Router de eventos (`qa-router-eventos`)

## Propósito y alcance

Puerta de entrada **100 % determinista** del agente de seguimiento QA. Normaliza cada evento entrante de Azure DevOps (`workitem.updated` v1.0) o del job de reconciliación (`E5`), descarta ruido, duplicados y actualizaciones del propio bot para prevenir bucles infinitos, y entrega un contrato limpio a `qa-orquestador` (`AG-00`).

**Qué hace:**
- Extrae el ID real de la historia (`resource.workItemId`, **nunca** `resource.id`).
- Aplica el filtro anti-bucle (`IGN-BOT`) contra la identidad del agente (`svc-agente-qa`).
- Filtra tipos distintos de `User Story` (`IGN-TIPO`).
- Deduplica entregas *at-least-once* mediante clave `{workItemId}:{rev}` (o `{workItemId}:{rev}:E5`) con TTL de 30 días (`IGN-DUP`).
- Clasifica el delta en `E1`, `E2`, `E3`, `E5` o `IGN-SIN-CAMBIO`.

**Qué NO hace:**
- No consulta el estado actual de la historia vía REST (eso corresponde a `AG-00`, que emite `IGN-NO-RESOLVED` si la historia ya salió del estado `${ADO_STATE_QA_READY}`, por defecto `Pendiente QA` en `QAAsing` o `Resolved` en Agile estándar).
- No evalúa reglas DoR, PU o QA ni ejecuta acciones sobre Azure DevOps o Teams.

---

## Contratos JSON

### Entrada

Payload estándar de Azure DevOps Service Hook `workitem.updated` (`resourceVersion: "1.0"`) o mensaje sintético de `E5` con `{ "origen": "E5", "workItemId": 1201, "rev": 15 }`.

### Salida

```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "rev": 15,
  "evento": "E1",
  "ignorar": false,
  "codigoIgnorar": null,
  "actor": { "id": "a1b2-...", "nombre": "José Martínez" },
  "camposCambiados": ["System.State"],
  "recibidoEn": "2026-12-08T09:12:44-04:00"
}
```

Valores permitidos:
- `evento`: `"E1"` | `"E2"` | `"E3"` | `"E5"` | `null` (si `ignorar == true`)
- `codigoIgnorar`: `null` | `"IGN-BOT"` | `"IGN-DUP"` | `"IGN-TIPO"` | `"IGN-SIN-CAMBIO"`

---

## Reglas deterministas paso a paso

Evaluar en este orden exacto; detenerse en el primer descarte (`IGN-*`):

1. **Extracción segura de identificadores:**
   - Leer `workItemId = resource.workItemId` (crítico: `resource.id` es el ID del *update* y **no** el ID de la historia).
   - Leer `rev = resource.rev` y construir `correlationId = "{workItemId}:{rev}"`.
   - Leer `actor = { id: resource.revisedBy.id, nombre: resource.revisedBy.displayName }`.
   - Registrar `recibidoEn` en zona horaria **America/Santo_Domingo (AST, UTC-4)**.
2. **Filtro anti-bucle (`IGN-BOT`):**
   - Si `actor.id == "${BOT_IDENTITY_ID}"` (`svc-agente-qa`): devolver `ignorar: true`, `codigoIgnorar: "IGN-BOT"`, `evento: null`.
   - Nota: esto bloquea cualquier eco provocado por el `PATCH Pendiente QA → Desarrollo` (`${ADO_STATE_QA_READY} → ${ADO_STATE_DEV_RETURN}`; `Resolved → Active` en Agile estándar) o comentarios del propio agente.
3. **Filtro de tipo (`IGN-TIPO`):**
   - Verificar `resource.revision.fields["System.WorkItemType"]`.
   - Si no es `"User Story"`: devolver `ignorar: true`, `codigoIgnorar: "IGN-TIPO"`.
4. **Deduplicación de entrega (`IGN-DUP`):**
   - Calcular clave de entrega: `"{workItemId}:{rev}"` para webhooks, o `"{workItemId}:{rev}:E5"` para eventos sintéticos de `E5`.
   - Consultar Azure Table Storage (TTL 30 días). Si la clave ya existe: devolver `ignorar: true`, `codigoIgnorar: "IGN-DUP"`.
5. **Clasificación del evento (si no es `E5` sintético):** evaluar en orden `E1` → `E2` → `E3`:
   - **`E1` (Ingreso a Pendiente QA):** existe `resource.fields["System.State"]` con `oldValue != "${ADO_STATE_QA_READY}"` (`Pendiente QA`) **y** `newValue == "${ADO_STATE_QA_READY}"` (`Pendiente QA`). *(Compatible con `Resolved` en proyectos Agile estándar sin estados custom).*
   - **`E2` (Cambio de QA responsable):** existe `resource.fields["Custom.QAResponsable"]` en el delta (asignación, cambio o retiro).
   - **`E3` (Cambio de evidencia PU):** existe `resource.fields["Custom.EvidenciaPU"]` o `resource.fields["Custom.UrlEvidenciaPU"]` en el delta, **o** existe en `resource.relations.added` / `resource.relations.removed` un elemento con `rel == "ArtifactLink"` cuya `url` inicia con `vstfs:///Build/Build/`.
   - **`IGN-SIN-CAMBIO`:** si no cumple ninguna condición anterior (p. ej. `Pendiente QA → Pendiente QA` editando solo `System.Title` o `System.Tags`), devolver `ignorar: true`, `codigoIgnorar: "IGN-SIN-CAMBIO"`.
   - Si es evento sintético `E5`: asignar `evento = "E5"`, `ignorar = false`.
6. **Persistir clave de deduplicación y emitir contrato:**
   - Guardar la clave de entrega en Table Storage con `correlationId`, `evento` y `recibidoEn`.
   - Registrar `camposCambiados` con la lista de claves relevantes detectadas en el delta.

---

## Herramientas y variables de entorno

- **Almacén de deduplicación y auditoría:** Azure Table Storage (`${AZURE_STORAGE_CONNECTION_STRING}` o Managed Identity).
- **Mensajería de entrada:** Azure Service Bus (cola con sesiones `sessionId = workItemId`) alimentada por una **única suscripción** de Service Hook `workitem.updated` (filtros: proyecto `${ADO_PROJECT}`, tipo `User Story`, sin filtro de campo).
- **Variables en `.env` (sin secretos en código):** `ADO_PROJECT`, `ADO_STATE_QA_READY` (`Pendiente QA` por defecto en `QAAsing`; compatible con `Resolved` en Agile estándar), `ADO_STATE_DEV_RETURN` (`Desarrollo` por defecto; compatible con `Active`), `BOT_IDENTITY_ID` (ID de `svc-agente-qa`), `AZURE_STORAGE_CONNECTION_STRING`.

---

## Manejo de errores, idempotencia y casos borde

- **Payload malformado o sin `resource.workItemId`:** rechazar sin enrutar a `AG-00`, registrar error estructurado y mover a Dead-Letter Queue (DLQ) si no es recuperable.
- **Múltiples campos modificados en la misma revisión:** si un mismo `update` cambia `System.State` a `Pendiente QA` (`${ADO_STATE_QA_READY}`) **y** modifica `Custom.QAResponsable`, clasificar como `E1` e incluir ambos nombres en `camposCambiados` (el comportamiento en `AG-00` es idéntico porque siempre revalida todo).
- **Retiro de `Custom.QAResponsable`:** `newValue` puede venir vacío o ausente mientras `oldValue` existe; sigue clasificando como `E2`.
- **Fallo transitorio en Table Storage:** aplicar backoff exponencial (`2s, 4s, 8s`) antes de abandonar el mensaje para reintento en Service Bus.

---

## Ejemplo mínimo (entrada → salida)

**Entrada (extracto `workitem.updated` v1.0):**
```json
{
  "eventType": "workitem.updated",
  "resource": {
    "id": 9981,
    "workItemId": 1201,
    "rev": 15,
    "revisedBy": { "id": "a1b2-dev", "displayName": "José Martínez" },
    "fields": {
      "System.State": { "oldValue": "Desarrollo", "newValue": "Pendiente QA" }
    },
    "revision": {
      "fields": { "System.WorkItemType": "User Story" }
    }
  }
}
```

**Salida (`AG-01`):**
```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "rev": 15,
  "evento": "E1",
  "ignorar": false,
  "codigoIgnorar": null,
  "actor": { "id": "a1b2-dev", "nombre": "José Martínez" },
  "camposCambiados": ["System.State"],
  "recibidoEn": "2026-12-08T09:12:44-04:00"
}
```
