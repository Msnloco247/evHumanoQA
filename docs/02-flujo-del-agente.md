# 02 · Flujo del agente (Entregable 1)

> Agente de seguimiento de historias de usuario para Azure DevOps. Valida el **ingreso de historias a QA** y **reporta semanalmente** las pruebas ejecutadas en el sprint.
> Organización `stark123`, proyecto de prueba `Stark log`. Proceso heredado verificado: **`QAAsing`** (heredado de *Agile*) con estados personalizados validados **`Desarrollo`** (`ADO_STATE_DEV_RETURN`) ↔ **`Pendiente QA`** (`ADO_STATE_QA_READY`), leídos dinámicamente desde `.env` (compatible con `Active` ↔ `Resolved` en procesos Agile estándar; ver [06-supuestos.md](./06-supuestos.md)).
> Zona horaria de referencia: **America/Santo_Domingo (AST, UTC-4, sin horario de verano)**.

---

## 1. Convenciones del flujo

| Concepto | Valor en este diseño | Supuesto |
|---|---|---|
| Estado "Pendiente QA / Listo para QA" | `Pendiente QA` (`ADO_STATE_QA_READY`; compatible con `Resolved` en Agile estándar) | S-02 |
| Estado de desarrollo al que se devuelve | `Desarrollo` (`ADO_STATE_DEV_RETURN`; compatible con `Active` en Agile estándar) | S-03 |
| Tipo de work item evaluado | `User Story` (`System.WorkItemType`) | S-04 |
| QA responsable | Campo identity `Custom.QAResponsable` | S-06 |
| Desarrollador responsable | `System.AssignedTo`; si está vacío, `Microsoft.VSTS.Common.ResolvedBy` | S-07 |
| "QA del equipo" (a quien se etiqueta si falta QA) | Identidad configurada `qaEquipo` (ficticio: *Laura Méndez, QA Lead*) | S-08 |
| Identidad del agente | `svc-agente-qa` (Managed Identity "Agente QA Stark") | S-20 |
| Enlace de una historia | `https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}` | — |
| Episodio QA | Revisión (`rev`) en la que la historia entró a `Pendiente QA` (`ADO_STATE_QA_READY`) por última vez. Sirve para idempotencia | S-15 |

Estados del proceso `QAAsing` en `Stark log`: `New → Desarrollo ↔ Pendiente QA → Closed` (+ `Removed`). *(Compatible con `New → Active ↔ Resolved → Closed` en procesos Agile estándar configurando `ADO_STATE_DEV_RETURN=Active` y `ADO_STATE_QA_READY=Resolved` en `.env`).*

---

## 2. Eventos que activan la revisión

| ID | Evento | Origen técnico | Condición de disparo | Acción del orquestador |
|---|---|---|---|---|
| **E1** | Historia pasa a Pendiente QA | Service Hook `workitem.updated` (filtro: tipo `User Story`) | `fields["System.State"].oldValue != ADO_STATE_QA_READY` y `newValue == ADO_STATE_QA_READY` (`Pendiente QA`) | Validación completa (DoR + PU + QA) y tabla de decisión. Abre un nuevo episodio QA |
| **E2** | Se asigna, cambia o quita el QA responsable | La misma suscripción `workitem.updated`; el Router clasifica | Existe `fields["Custom.QAResponsable"]` en el delta | Si la historia **sigue en `Pendiente QA`** (`ADO_STATE_QA_READY`, se relee): validación completa. Si no: se ignora y se registra |
| **E3** | Cambia la evidencia de pruebas unitarias | La misma suscripción `workitem.updated`; el Router clasifica | Delta en `Custom.EvidenciaPU` o `Custom.UrlEvidenciaPU`, o `relations.added/removed` con `rel == "ArtifactLink"` hacia un Build | Igual que E2: solo si la historia sigue en `Pendiente QA` (`ADO_STATE_QA_READY`) |
| **E4** | Corte semanal del reporte | Timer (Azure Function, NCRONTAB `0 15 21 * * Fri`, es decir, viernes 17:15 AST) | Viernes a las 17:15 AST, con corte a las 17:00:00 AST | Reportero semanal: genera y envía el reporte al supervisor |
| **E5** | Reconciliación periódica | Timer cada 2 h, de lunes a viernes de 08:00 a 18:00 AST (`0 0 12-22/2 * * Mon-Fri` UTC) | Historias `User Story` en `Pendiente QA` (`ADO_STATE_QA_READY`) sin decisión registrada para su episodio actual | Reprocesa la historia como un E1 sintético. Recupera eventos perdidos o descartados por la DLQ |

> [!NOTE]
> Se usa **una sola suscripción** `workitem.updated` (filtros: proyecto `Stark log` y tipo `User Story`, sin filtro de campo) que entrega a una cola de Service Bus. Con varias suscripciones, un mismo update llegaría duplicado con `notificationId` distintos. La clasificación E1/E2/E3 la hace el Router a partir del delta `resource.fields` y `resource.relations`.
>
> Cada evento (E1, E2, E3, E5) dispara **la misma validación completa** sobre el estado **actual** de la historia, que siempre se relee vía REST. El payload del evento solo indica *qué historia* revisar y *por qué*. Así hay un único camino de decisión y los eventos obsoletos o desordenados no afectan el resultado.

**Eventos descartados por el Router** (no generan acción y se registran en auditoría):

| Código | Caso |
|---|---|
| `IGN-BOT` | `resource.revisedBy.id == id de svc-agente-qa` (anti-bucle) |
| `IGN-DUP` | La clave `{workItemId}:{rev}` ya fue procesada (entrega duplicada) |
| `IGN-TIPO` | El work item no es `User Story` |
| `IGN-SIN-CAMBIO` | Delta sin cambios relevantes, p. ej. `Pendiente QA → Pendiente QA` por edición de otro campo |
| `IGN-NO-RESOLVED` | E2 o E3 sobre una historia que, releída, ya no está en `Pendiente QA` (`ADO_STATE_QA_READY`) |

---

## 3. Agentes especializados

Arquitectura **orquestador + agentes especializados**. Cada agente se materializará como una skill en `.agents/skills/` (ver [07-plan-implementacion.md](./07-plan-implementacion.md)).

| ID | Agente (skill) | Tipo | Responsabilidad |
|---|---|---|---|
| AG-00 | **Orquestador** (`qa-orquestador`) | Determinista | Recibe el evento, invoca los agentes en orden, aplica la tabla de decisión y registra la auditoría |
| AG-01 | **Router de eventos** (`qa-router-eventos`) | Determinista | Autentica, deduplica, aplica el anti-bucle y clasifica el evento (E1/E2/E3/IGN-*) |
| AG-02 | **Validador de requisitos de entrada** (`qa-validador-dor`) | Determinista, con LLM opcional consultivo | Evalúa el DoR (DOR-01…DOR-04) |
| AG-03 | **Validador de pruebas unitarias** (`qa-validador-pu`) | Determinista | Evalúa la evidencia de PU (build enlazado o evidencia manual) |
| AG-04 | **Validador de QA responsable** (`qa-validador-qa`) | Determinista | Comprueba que `Custom.QAResponsable` exista y esté activo |
| AG-05 | **Gestor de estado y comentarios** (`qa-gestor-estado`) | Determinista | Ejecuta la transición `Pendiente QA → Desarrollo` (`ADO_STATE_QA_READY → ADO_STATE_DEV_RETURN`; compatible con `Resolved → Active`) y publica los comentarios con @mention |
| AG-06 | **Notificador** (`qa-notificador`) | Determinista (plantillas) | Envía la tarjeta de Teams y el email. Las menciones nativas las publica AG-05 |
| AG-07 | **Reportero semanal** (`qa-reportero-semanal`) | Determinista | Ejecuta las consultas, agrupa por analista ejecutor y envía el reporte (detalle en [05-reporte-semanal.md](./05-reporte-semanal.md)) |

### 3.1 Contratos (entradas y salidas JSON)

**AG-01 Router de eventos**

- **Entrada:** payload `workitem.updated` (resourceVersion 1.0) o un evento sintético de E5.
- **Herramientas:** almacén de idempotencia (Azure Table Storage) y configuración (id del bot).

```json
{
  "correlationId": "1201:15",
  "workItemId": 1201,
  "rev": 15,
  "evento": "E1",
  "ignorar": false,
  "codigoIgnorar": null,
  "actor": { "id": "a1b2-…", "nombre": "José Martínez" },
  "camposCambiados": ["System.State"],
  "recibidoEn": "2026-12-08T09:12:44-04:00"
}
```

> `resource.workItemId` es el ID de la historia. `resource.id` es el ID del *update* y **no** debe usarse como ID de la historia.

**Lectura común (la hace el orquestador una vez y la pasa a los validadores).** Usa `GET _apis/wit/workitems/{id}?$expand=relations&api-version=7.1`.

| Dato | Reference name | Lo usa |
|---|---|---|
| Tipo | `System.WorkItemType` | AG-01, AG-00 |
| Estado y revisión | `System.State`, `System.Rev` | AG-00, AG-05 |
| Título | `System.Title` | AG-05, AG-06 |
| Descripción | `System.Description` | AG-02 |
| Criterios de aceptación | `Microsoft.VSTS.Common.AcceptanceCriteria` | AG-02 |
| Story Points | `Microsoft.VSTS.Scheduling.StoryPoints` | AG-02 |
| Iteración | `System.IterationPath` (se compara con la iteración actual del equipo, `GET _apis/work/teamsettings/iterations?$timeframe=current`) | AG-02 |
| Desarrollador | `System.AssignedTo`, `Microsoft.VSTS.Common.ResolvedBy` | AG-05, AG-06 |
| QA responsable | `Custom.QAResponsable` | AG-04, AG-05, AG-06 |
| Evidencia manual de PU | `Custom.EvidenciaPU` (Boolean), `Custom.UrlEvidenciaPU` (String) | AG-03 |
| Builds enlazados | `relations[]` con `rel == "ArtifactLink"` y `url` que empieza por `vstfs:///Build/Build/` | AG-03 |
| Resultados de PU de un build | `GET https://vstmr.dev.azure.com/stark123/Stark%20log/_apis/testresults/resultsummarybybuild?buildId={id}` (total, passed, failed) | AG-03 |
| Estado de un usuario | Identities / User Entitlements API (cuenta activa, con acceso al proyecto) | AG-04 |
| Historial | `GET _apis/wit/workItems/{id}/updates` (episodio y última revisión de `Custom.QAResponsable`) | AG-00 |

**AG-02, AG-03 y AG-04 (validadores): contrato común de salida**

```json
{
  "validador": "PU",
  "resultado": "KO",
  "motivos": [
    { "codigo": "PU-02", "detalle": "El build 4498 vinculado tiene 3 prueba(s) unitaria(s) fallida(s) de 40." }
  ],
  "evidencia": { "buildId": 4498, "total": 40, "passed": 37, "failed": 3, "fuente": "BUILD" },
  "requiereRevisionHumana": false
}
```

`validador` ∈ {`DOR`, `PU`, `QA`}; `resultado` ∈ {`OK`, `KO`}. AG-02 puede añadir `"advertenciasLLM": [...]`, que son **no bloqueantes**.

**AG-00 Orquestador: salida de la decisión**

```json
{
  "correlationId": "1201:15",
  "episodio": 15,
  "regla": "D4",
  "accionEstado": "DEVOLVER_A_ACTIVE",
  "comentario": { "plantilla": "T-03", "menciones": ["José Martínez"], "motivos": ["PU-01"], "observaciones": ["QA-01"] },
  "notificaciones": [ { "canal": "TEAMS", "plantilla": "T-04", "destinatario": "José Martínez" } ],
  "claveIdempotencia": "1201:15:DEVOLUCION"
}
```

**AG-05 Gestor de estado y comentarios**

- **Entrada:** la decisión.
- **Herramientas:**
  - `PATCH _apis/wit/workitems/{id}` (JSON-Patch con `{"op":"test","path":"/rev","value":N}` y `{"op":"add","path":"/fields/System.State","value":"Desarrollo"}` — leído de `ADO_STATE_DEV_RETURN`; `"Active"` en Agile estándar).
  - `POST _apis/wit/workItems/{id}/comments?api-version=7.1-preview.4`, con la mención en HTML `<a href="#" data-vss-mention="version:2.0,{userId}">@Nombre</a>`.
- **Salida:** `{ "estadoFinal": "Desarrollo", "revFinal": 16, "commentId": 88231, "resultado": "OK" }`.

**AG-06 Notificador**

- **Entrada:** la lista de `notificaciones`.
- **Herramientas:** webhook de Teams Workflows (Adaptive Card) y Microsoft Graph `sendMail`.
- **Salida:** `{ "enviadas": [ {"canal":"TEAMS","estado":"OK"} ], "fallidas": [] }`.

---

## 4. Requisitos de entrada (DoR supuesto del equipo)

El equipo no definió sus requisitos de entrada. Se asume este **DoR mínimo verificable** (S-05), configurable:

| Código | Requisito | Regla determinista | Campo |
|---|---|---|---|
| DOR-01 | Criterios de aceptación definidos | El texto sin HTML ni espacios no está vacío | `Microsoft.VSTS.Common.AcceptanceCriteria` |
| DOR-02 | Historia estimada | `StoryPoints > 0` | `Microsoft.VSTS.Scheduling.StoryPoints` |
| DOR-03 | Pertenece al sprint actual | `IterationPath` igual a la iteración actual del equipo | `System.IterationPath` |
| DOR-04 | Descripción definida | El texto sin HTML no está vacío | `System.Description` |
| DOR-I1 | *(Consultivo, LLM)* Criterios de aceptación verificables | El LLM sugiere mejoras. **Nunca bloquea** ni cambia la decisión | `Microsoft.VSTS.Common.AcceptanceCriteria` |

**Qué pasa si falla el DoR (S-09):** la historia no cumple los requisitos para entrar a QA, igual que si faltaran las PU. Por eso **se devuelve a `Desarrollo`** (`ADO_STATE_DEV_RETURN`; `Active` en Agile estándar) con un comentario que menciona al desarrollador y enumera los requisitos incumplidos. Es configurable (`accionDoR = DEVOLVER | SOLO_COMENTAR`).

## 5. Evidencia de pruebas unitarias (regla de AG-03)

Se evalúa en este orden:

1. **Build enlazado (preferente).** Si hay uno o más `ArtifactLink` a builds, se evalúa **el más reciente** (el `buildId` mayor).
   - Con `total > 0` y `failed == 0`: **OK** (`fuente = BUILD`).
   - Con `failed > 0`: **KO** con `PU-02`.
   - Con `total == 0` o sin resultados publicados: **KO** con `PU-03`.
2. **Evidencia manual (respaldo).** Solo se usa si **no** hay build enlazado.
   - Con `Custom.EvidenciaPU == true` y `Custom.UrlEvidenciaPU` no vacío: **OK** (`fuente = MANUAL`, `requiereRevisionHumana = true`).
   - Si solo uno de los dos campos está informado: **KO** con `PU-04`.
3. **Sin build y sin evidencia manual:** **KO** con `PU-01`.

## 6. QA responsable y sincronización con `System.AssignedTo` (regla de AG-04 / AG-05)

- **Regla de negocio explícita:** cuando se asigna el QA responsable en `Custom.QAResponsable`, también debe quedar asignado en `System.AssignedTo`, ya que `System.AssignedTo` es el campo estándar donde se valida la asignación del usuario en Azure DevOps (y en el reporte semanal `FALLBACK_WIT` para historias en `Pendiente QA` sin Test Cases).
- `Custom.QAResponsable` vacío (incluyendo cuando ambos campos están vacíos): **KO** con `QA-01`.
- Asignado en `Custom.QAResponsable`, pero la identidad está deshabilitada o sin acceso al proyecto: **KO** con `QA-02`.
- Asignado en `Custom.QAResponsable`, activo y con acceso al proyecto: **OK**. Si `System.AssignedTo` está vacío o no coincide con `Custom.QAResponsable`, `AG-04` devuelve `requiereSincronizarAssignedTo = true` para que `AG-05` sincronice `System.AssignedTo = Custom.QAResponsable` al aprobar `D1` (con `op:test` sobre `/rev`).
- Al devolver una historia a `Desarrollo` (`D3`–`D8`), `AG-05` reasigna `System.AssignedTo` al desarrollador responsable.

---

## 7. Orden de evaluación y prioridad de acciones

1. **El Router filtra el evento** (IGN-*). Si se ignora, el flujo termina.
2. **Se relee la historia.** Si `System.State != ADO_STATE_QA_READY` (`Pendiente QA`), termina con `IGN-NO-RESOLVED`.
3. **Se ejecutan los tres validadores siempre y en paralelo.** No hay cortocircuito: el comentario debe listar **todos** los motivos.
4. **Se aplica la tabla de decisión (§8)** con esta prioridad:
   1. **Devolución** (DoR KO o PU KO). Gana sobre todo lo demás porque el trabajo pendiente es del desarrollador.
   2. **Falta QA** (DoR y PU OK, QA KO). La historia permanece en `Pendiente QA` esperando asignación.
   3. **Lista para QA** (todo OK).
5. **Se comprueba la idempotencia de la acción (§9).** Si ya se ejecutó, se registra `SIN_ACCION_DUPLICADA`.
6. **AG-05 y AG-06 ejecutan la acción.** Después se registra la auditoría (entradas, regla, salida y `correlationId`).

**Coincidencia de incumplimientos (decisión explícita, S-10):**

- Si falta PU (o DoR) **y** falta QA, la historia **se devuelve a `Desarrollo`** (`ADO_STATE_DEV_RETURN`).
- Se publica **un único comentario** que menciona al desarrollador. Lista los motivos bloqueantes y añade como *observación* que no hay QA responsable.
- **No se etiqueta al QA del equipo** en ese momento: la historia ya no está en Pendiente QA, así que el requisito "falta QA" no aplica y se evita ruido.
- Cuando la historia vuelva a `Pendiente QA` (nuevo E1), se revalida todo. Si sigue sin QA, se aplica D2 y entonces sí se etiqueta al QA del equipo.

## 8. Tabla de decisión completa

| Regla | DoR | PU | QA | Acción sobre el estado | Comentario en la historia (menciona a) | Notificación adicional | Clave de idempotencia |
|---|---|---|---|---|---|---|---|
| **D1** | OK | OK | OK | Ninguna (sigue en `Pendiente QA`) | T-01 (QA responsable) | T-05 Teams al QA (ID, título, enlace) | `{id}:{episodio}:LISTA:{qaId}` |
| **D2** | OK | OK | KO | Ninguna (sigue en `Pendiente QA`) | T-02 (QA del equipo) | — | `{id}:{episodio}:FALTA_QA:{revQA}` |
| **D3** | OK | KO | OK | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: PU | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |
| **D4** | OK | KO | KO | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: PU. Observación: QA-01/QA-02 | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |
| **D5** | KO | OK | OK | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: DoR | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |
| **D6** | KO | OK | KO | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: DoR. Observación: QA | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |
| **D7** | KO | KO | OK | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: DoR + PU | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |
| **D8** | KO | KO | KO | `Pendiente QA → Desarrollo` | T-03 (desarrollador). Motivos: DoR + PU. Observación: QA | T-04 Teams al desarrollador | `{id}:{episodio}:DEVOLUCION` |

Notas:

- **Desarrollador no identificable** (`AssignedTo` y `ResolvedBy` vacíos): el comentario T-03 menciona a `qaEquipo` y la auditoría registra `DEV-NO-IDENTIFICADO` (S-07).
- **`{revQA}`** es la revisión del último cambio de `Custom.QAResponsable` (0 si nunca se asignó). Si se quita el QA después de haberlo asignado, se genera un nuevo D2.
- **D1 con `requiereRevisionHumana = true`** (evidencia manual): T-01 añade la línea "Evidencia PU manual: requiere revisión del QA".
- **System.Reason:** no se fuerza ningún valor. ADO aplica el motivo por defecto de la transición `Pendiente QA → Desarrollo` (`ADO_STATE_QA_READY → ADO_STATE_DEV_RETURN`; `Resolved → Active` en Agile estándar, S-11). El motivo funcional queda en el comentario.
- **Asignación en `D1` y al devolver (`D3`–`D8`):** en `D1`, si `System.AssignedTo` está vacío o no coincide con `Custom.QAResponsable` (`requiereSincronizarAssignedTo = true`), `AG-05` sincroniza `System.AssignedTo = Custom.QAResponsable` con `op:test` sobre `/rev` antes de publicar `T-01`. Al devolver a `Desarrollo` (`D3`–`D8`), `AG-05` reasigna `System.AssignedTo` al desarrollador identificado (`AssignedTo` previo o `ResolvedBy`).

---

## 9. Idempotencia, anti-bucle y concurrencia

| Mecanismo | Implementación |
|---|---|
| Deduplicación de entregas | Clave `{workItemId}:{rev}` en Table Storage (TTL 30 días). El Service Hook entrega *at-least-once*. Los eventos sintéticos de E5 usan `{workItemId}:{rev}:E5` |
| Idempotencia de acciones | Clave por acción (columna de §8) registrada **después** de ejecutarla con éxito. Antes de actuar se consulta la clave; además se buscan comentarios del bot con el pie `Regla Dn · episodio {episodio}` |
| Anti-bucle | El Router descarta todo evento con `revisedBy == svc-agente-qa`. La transición `Pendiente QA → Desarrollo` (`ADO_STATE_QA_READY → ADO_STATE_DEV_RETURN`) del propio bot no es un E1, porque `newValue != ADO_STATE_QA_READY` |
| Serialización por historia | Service Bus con `sessionId = workItemId`: los eventos de una misma historia se procesan en orden y de uno en uno |
| Concurrencia optimista | PATCH con `op:test` sobre `/rev`. Si hay conflicto (HTTP 412), se relee y se reevalúa la decisión completa (máximo 3 veces) |
| Reintentos | Errores 429/5xx: backoff exponencial (2 s, 4 s, 8 s, 16 s, 32 s). Si agota, el mensaje va a la DLQ, se genera una alerta y E5 lo recupera |
| Orden parcial de efectos | Primero el PATCH de estado, luego el comentario y después la notificación. Si el comentario falla tras el PATCH, el reintento detecta que la historia está en `Desarrollo` (`ADO_STATE_DEV_RETURN`) con la clave `DEVOLUCION` pendiente y **solo publica el comentario** (estado `DEVOLUCION_PARCIAL`) |

---

## 10. Plantillas de mensajes y comentarios

Las menciones se envían en HTML (`data-vss-mention`). Abajo se muestran como texto renderizado. Todas las plantillas terminan con el **pie de trazabilidad**:
`— Agente QA Stark · Regla {Dn} · episodio {episodio} · corr {id}:{rev}`

**T-01 · Historia lista para pruebas** (comentario, menciona al QA responsable)

```text
[Agente QA] Historia lista para pruebas
@{QA responsable} la historia #{id} "{título}" cumple los requisitos de ingreso a QA y está lista para pruebas.
- ID: {id}
- Título: {título}
- Enlace: https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}
- Requisitos de entrada: OK (4/4)
- Evidencia de pruebas unitarias: Build {buildId}: {passed}/{total} pruebas OK
- QA responsable: {QA responsable}
— Agente QA Stark · Regla D1 · episodio {episodio} · corr {id}:{rev}
```

**T-02 · Falta QA responsable** (comentario, menciona a `qaEquipo`)

```text
[Agente QA] Falta QA responsable
@{QA del equipo} la historia #{id} "{título}" está en Pendiente QA y no tiene QA responsable asignado (campo "QA Responsable"). Motivo: {QA-01 | QA-02}.
Por favor, asignen un analista. Al asignarlo, el agente volverá a validar los requisitos antes de notificar que está lista.
Enlace: https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}
— Agente QA Stark · Regla D2 · episodio {episodio} · corr {id}:{rev}
```

**T-03 · Historia devuelta a desarrollo** (comentario, menciona al desarrollador)

```text
[Agente QA] Historia devuelta a desarrollo (Desarrollo)
@{Desarrollador} la historia #{id} "{título}" fue devuelta de Pendiente QA a Desarrollo porque no cumple los requisitos de ingreso a QA:
1. [{código}] {detalle}
2. [{código}] {detalle}
Observaciones (no bloqueantes): [QA-01] No tiene QA responsable asignado.   <- solo en D4, D6 y D8
Acción requerida: corrija los puntos indicados y vuelva a mover la historia a Pendiente QA. El agente la revalidará automáticamente.
Enlace: https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}
— Agente QA Stark · Regla {D3..D8} · episodio {episodio} · corr {id}:{rev}
```

**T-04 · Notificación al desarrollador** (Teams Adaptive Card y, si falla Teams, email)

Título "Historia #{id} devuelta a desarrollo". Contiene: ID, título, enlace, lista de motivos y regla aplicada.

**T-05 · Notificación al QA** (Teams Adaptive Card al canal "QA – Stark log")

Título "Historia #{id} lista para pruebas". Contiene: ID, título, enlace, QA responsable y fuente de la evidencia de PU.

**Catálogo de motivos**

| Código | Texto del motivo |
|---|---|
| DOR-01 | Criterios de aceptación vacíos (campo "Acceptance Criteria"). |
| DOR-02 | Story Points no definidos o igual a 0. |
| DOR-03 | La historia no pertenece al sprint actual ({iteración actual}). Iteración registrada: {iteración}. |
| DOR-04 | Descripción vacía. |
| PU-01 | No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos "Evidencia PU" y "URL evidencia PU"). |
| PU-02 | El build {buildId} vinculado tiene {failed} prueba(s) unitaria(s) fallida(s) de {total}. |
| PU-03 | El build {buildId} vinculado no tiene resultados de pruebas publicados. |
| PU-04 | Evidencia manual incompleta: "Evidencia PU" y "URL evidencia PU" deben informarse juntos. |
| QA-01 | No tiene QA responsable asignado. |
| QA-02 | El QA responsable asignado ({nombre}) está inactivo o no tiene acceso al proyecto. |

---

## 11. Diagramas

### 11.1 Flujo principal (validación de ingreso a QA)

```mermaid
flowchart TD
    A["Evento workitem.updated o E5 sintético"] --> B["AG-01 Router de eventos"]
    B --> C{"¿Duplicado, bot, tipo distinto o sin cambio relevante?"}
    C -- "Sí" --> Z1["Registrar IGN-* y terminar"]
    C -- "No" --> D["AG-00 relee la historia vía REST con relations"]
    D --> E{"¿State actual es Pendiente QA?"}
    E -- "No" --> Z2["Registrar IGN-NO-RESOLVED y terminar"]
    E -- "Sí" --> F["Ejecutar en paralelo AG-02 DoR, AG-03 PU y AG-04 QA"]
    F --> G{"¿DoR KO o PU KO?"}
    G -- "Sí: D3 a D8" --> H{"¿Clave DEVOLUCION ya ejecutada?"}
    H -- "Sí" --> Z3["SIN_ACCION_DUPLICADA"]
    H -- "No" --> I["AG-05: PATCH State = Desarrollo con test de rev"]
    I --> J["AG-05: comentario T-03 con mención al desarrollador, todos los motivos y observación QA si aplica"]
    J --> K["AG-06: Teams T-04 al desarrollador"]
    G -- "No" --> L{"¿QA OK?"}
    L -- "No: D2" --> M{"¿Clave FALTA_QA ya ejecutada?"}
    M -- "Sí" --> Z3
    M -- "No" --> N["AG-05: comentario T-02 con mención al QA del equipo. Sigue en Pendiente QA esperando E2"]
    L -- "Sí: D1" --> O{"¿Clave LISTA para este QA ya ejecutada?"}
    O -- "Sí" --> Z3
    O -- "No" --> P["AG-05: comentario T-01 con mención al QA responsable"]
    P --> Q["AG-06: Teams T-05 con ID, título y enlace"]
    K --> R["Registrar auditoría y clave de idempotencia"]
    N --> R
    Q --> R
```

### 11.2 Secuencia: E1 con falta de QA, luego E2 con asignación de QA

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Desarrollador
    participant ADO as Azure DevOps Stark log
    participant SB as Service Bus
    participant OR as AG-00 Orquestador
    participant RT as AG-01 Router
    participant VAL as AG-02 AG-03 AG-04 Validadores
    participant GE as AG-05 Gestor de estado
    participant NO as AG-06 Notificador
    actor QAL as QA del equipo
    actor QA as QA responsable
    Dev->>ADO: Mueve HU-1201 de Desarrollo a Pendiente QA
    ADO->>SB: Service Hook workitem.updated rev 15
    SB->>OR: Mensaje con sessionId 1201
    OR->>RT: Clasificar evento
    RT-->>OR: E1, ignorar false
    OR->>ADO: GET workitem 1201 con relations
    OR->>VAL: Validar DoR, PU y QA
    VAL-->>OR: DoR OK, PU OK, QA KO con QA-01
    OR->>GE: Regla D2
    GE->>ADO: POST comentario T-02 con mención
    ADO-->>QAL: Email de mención nativa
    OR->>OR: Registrar clave 1201:15:FALTA_QA:0
    QAL->>ADO: Asigna QA Responsable Ana Rodríguez rev 16
    ADO->>SB: Service Hook workitem.updated rev 16
    SB->>OR: Mensaje
    OR->>RT: Clasificar evento
    RT-->>OR: E2
    OR->>ADO: GET workitem 1201, State Pendiente QA
    OR->>VAL: Revalidar DoR, PU y QA
    VAL-->>OR: DoR OK, PU OK, QA OK
    OR->>GE: Regla D1
    GE->>ADO: POST comentario T-01 con mención al QA
    ADO-->>QA: Email de mención nativa
    OR->>NO: Teams T-05
    NO-->>QA: Tarjeta con ID, título y enlace
    OR->>OR: Registrar clave 1201:15:LISTA:id-ana
```

### 11.3 Estados de la historia y acciones del agente

```mermaid
stateDiagram-v2
    [*] --> New
    New --> Desarrollo: Desarrollo inicia
    Desarrollo --> PendienteQA: Desarrollador mueve a Pendiente QA, evento E1
    state "Pendiente QA" as PendienteQA {
        [*] --> EnValidacion
        EnValidacion --> EsperandoQA: D2 falta QA, comentario T-02
        EnValidacion --> ListaParaQA: D1 todo OK, T-01 y T-05
        EsperandoQA --> EnValidacion: E2 se asigna QA
        ListaParaQA --> EnValidacion: E2 cambio o retiro de QA, o E3 cambio de evidencia PU
    }
    PendienteQA --> Desarrollo: D3 a D8, el agente devuelve con comentario T-03
    PendienteQA --> Closed: QA aprueba, fuera del alcance del agente
    Desarrollo --> Removed: Descartada
    Closed --> [*]
```

---

## 12. Flujo del reporte semanal (resumen)

- **E4** dispara AG-07 el viernes a las 17:15 AST, con corte a las **17:00:00 AST** (21:00:00 UTC).
- AG-07 toma las historias del sprint actual con test cases enlazados por *Tested By* y los **resultados de prueba ejecutados** (`outcome` ∈ {Passed, Failed, Blocked}) con `completedDate` entre el inicio del sprint y el corte.
- Agrupa por **`runBy`** (analista ejecutor), calcula "¿Tiene fecha fin de pruebas?" a partir de `Custom.FechaFinPruebas` (o `Microsoft.VSTS.Scheduling.FinishDate` si se adopta el campo nativo) y envía el email al supervisor vía Graph `sendMail`.

> [!NOTE]
> **Calibración operativa con `Stark log`:**
> - **Enlace a 2 saltos (`User Story → Child QA Task → Test Cases`):** en `Stark log` se detectó que los 25 `Test Cases` (`#6`–`#30`) están vinculados por `Tested By` a la tarea hija `Task #5` (*"Test - Inicio de sesión de usuarios"*) y no directamente a `User Story #3`. `AG-07` soporta ambos patrones: enlace directo `Tested By` desde la `User Story` y enlace indirecto a 2 saltos vía `Child Task` de QA.
> - **Modo fallback sin Test Plans ni Pipelines:** dado que `Stark log` actualmente devuelve `HTTP 403 TF400409` en Test Plans y tiene `0` pipelines/builds, `AG-03` opera con respaldo manual (`Custom.EvidenciaPU` + `Custom.UrlEvidenciaPU`) y `AG-07` activa el modo degradado sin Test Plans detallado en [05-reporte-semanal.md](./05-reporte-semanal.md).

El detalle completo, el ejemplo y la verificación de la atribución están en [05-reporte-semanal.md](./05-reporte-semanal.md).
