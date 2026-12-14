# 04 · Casos de prueba (Entregable 2)

> Plan de casos de prueba funcionales, de borde y de reporte semanal para el **Agente QA Stark** (Aseguramiento Calidad TIC — Humano Seguros).
> Organización `stark123`, proyecto `Stark log`. Proceso supuesto: **Agile heredado** `(a validar en Stark log)`.
> Zona horaria de referencia: **America/Santo_Domingo (AST, UTC-4)**.
> Todas las reglas, campos (`System.*`, `Custom.*`), agentes (`AG-00`…`AG-07`), plantillas (`T-01`…`T-05`) y códigos de motivo (`DOR-*`, `PU-*`, `QA-*`, `IGN-*`) corresponden exactamente a [02-flujo-del-agente.md](./02-flujo-del-agente.md).

---

## 1. Datos maestros de prueba (entorno de validación)

| Elemento | Valor de referencia | Nota |
|---|---|---|
| Historia principal | `#1042` (`US-1042`) — *Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados* | URL: `https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1042` |
| Iteración actual | `Stark log\Sprint 24` (lunes 07/12/2026 00:00 AST – viernes 18/12/2026 23:59 AST) | `(a validar en Stark log)` |
| Desarrollador | `José Martínez` (`jose.martinez@humano.com.do`) | `System.AssignedTo` |
| QA responsable A | `Ana Rodríguez` (`ana.rodriguez@humano.com.do`, cuenta activa) | `Custom.QAResponsable` |
| QA responsable B | `Carlos Peña` (`carlos.pena@humano.com.do`, cuenta activa) | Analista ejecutor alterno |
| QA del equipo (`qaEquipo`) | `Laura Méndez` (`laura.mendez@humano.com.do`, QA Lead) | Destinataria de `T-02` (S-08) |
| QA inactivo | `Pedro Gómez` (cuenta deshabilitada en Entra ID / ADO) | Para validar `QA-02` |
| Supervisor QA | `Mariela Santana` (`mariela.santana@humano.com.do`) | Destinataria del reporte semanal (`E4`) |
| Identidad del agente | `svc-agente-qa` (Managed Identity *Agente QA Stark*) | Anti-bucle (`IGN-BOT`, S-20) |
| Canal Teams QA | `QA – Stark log` | Destino de `T-05` |

---

## 2. Tabla resumen de casos de prueba

| ID | Título | Tipo | Prioridad | Evento / Regla | Requisito trazado |
|---|---|---|---|---|---|
| `TC-01` | Historia lista para QA con build de PU aprobado | Positivo | Alta | `E1` → `D1` | RF-01, RF-04 |
| `TC-02` | Falta de pruebas unitarias estando en `Resolved` | Negativo | Alta | `E1` → `D3` (`PU-01`) | RF-02 |
| `TC-03` | Falta de pruebas unitarias cuando la historia aún NO está en `Resolved` | Borde | Media | `E3` → `IGN-NO-RESOLVED` | RF-01, RF-02 |
| `TC-04` | Falta de QA responsable asignado en `Resolved` | Negativo | Alta | `E1` → `D2` (`QA-01`) | RF-03 |
| `TC-05` | Coincidencia de incumplimientos: falta PU + falta QA asignado | Negativo | Alta | `E1` → `D4` (`PU-01` + `QA-01`) | RF-02, RF-03, RF-05 |
| `TC-06` | Coincidencia de incumplimientos: falta DoR + falta PU (y variante con falta QA) | Negativo | Alta | `E1` → `D7` / `D8` | RF-01, RF-02, RF-05 |
| `TC-07` | Coincidencia de incumplimientos: falta DoR + falta QA asignado | Negativo | Media | `E1` → `D6` (`DOR-03` + `QA-01`) | RF-01, RF-03, RF-05 |
| `TC-08` | Revalidación tras asignar QA a historia en `Resolved` | Positivo | Alta | `E2` → `D1` | RF-03, RF-04, RF-06 |
| `TC-09` | Revalidación tras agregar evidencia de PU y volver a `Resolved` | Positivo | Alta | `E1` → `D1` | RF-02, RF-04, RF-06 |
| `TC-10` | Se asigna QA en `Resolved`, pero siguen faltando PU o DoR | Negativo | Alta | `E2` → `D3` / `D5` | RF-02, RF-05, RF-06 |
| `TC-11` | Historia lista para QA con evidencia manual de PU (respaldo) | Positivo | Media | `E1` → `D1` (`MANUAL`) | RF-02, RF-04 |
| `TC-12` | Evento duplicado / reentrega de Service Hook (idempotencia) | Borde | Alta | `E1` → `IGN-DUP` / `SIN_ACCION_DUPLICADA` | RNF-01 |
| `TC-13` | Cambio ejecutado por la propia cuenta del agente (anti-bucle) | Borde | Alta | `workitem.updated` → `IGN-BOT` | RNF-02 |
| `TC-14` | Asignación de QA cuando la historia está en `Active` o `Closed` | Borde | Media | `E2` → `IGN-NO-RESOLVED` | RF-06, RNF-01 |
| `TC-15` | Build vinculado con PU fallidas (`failed > 0`) o `0` pruebas ejecutadas (`total == 0`) | Negativo | Alta | `E1` → `D3` (`PU-02` / `PU-03`) | RF-02 |
| `TC-16` | Work item distinto de `User Story` (`Bug` / `Task`) pasando a `Resolved` | Borde | Media | `workitem.updated` → `IGN-TIPO` | RF-01 |
| `TC-17` | Transición `Resolved → Resolved` sin cambio de QA ni de evidencia PU | Borde | Media | `workitem.updated` → `IGN-SIN-CAMBIO` | RNF-01 |
| `TC-18` | Falla temporal de API ADO (HTTP 429 / 503), reintento y recuperación vía DLQ + `E5` | Borde | Alta | `E1` / `E5` (Resiliencia) | RNF-03, RNF-04 |
| `TC-19` | QA responsable asignado pero inactivo o sin acceso al proyecto | Borde | Media | `E1` → `D2` (`QA-02`) | RF-03 |
| `TC-20` | Reporte semanal: agrupación por analista ejecutor (`runBy`) con mezcla `"Sí"` / `"No"` | Positivo | Alta | `E4` → `AG-07` | RF-07, RF-08 |
| `TC-21` | Reporte semanal: exclusión de ejecuciones posteriores al corte (viernes 17:00 AST) | Borde | Alta | `E4` → `AG-07` | RF-07 |
| `TC-22` | Reporte semanal: ejecución por analista distinto al QA responsable asignado | Positivo | Alta | `E4` → `AG-07` | RF-08 |
| `TC-23` | Reporte semanal: historia con ejecuciones de dos analistas en el mismo sprint | Borde | Media | `E4` → `AG-07` | RF-08 |
| `TC-24` | Reporte semanal: sprint sin pruebas registradas hasta el corte | Borde | Baja | `E4` → `AG-07` | RF-07 |

---

## 3. Detalle de casos de prueba

### Bloque A · Escenarios funcionales principales (Ingreso a QA)

---

#### `TC-01` — Historia lista para QA con build de PU aprobado (`E1` → `D1`)
- **Tipo:** Positivo | **Prioridad:** Alta | **Requisito:** RF-01, RF-04
- **Precondiciones:**
  1. Historia `#1042` (`System.WorkItemType = User Story`) está en estado `Active` (`rev = 14`).
  2. Suscripción Service Hook `workitem.updated` activa y `AG-00`…`AG-06` operativos.
  3. No existe registro previo para el episodio `15` en el almacén de idempotencia.
- **Datos de prueba:**
  - `System.Title`: `Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados`
  - `System.Description`: `"Permitir al asegurado consultar y descargar en PDF el certificado vigente de su póliza..."` (no vacío)
  - `Microsoft.VSTS.Common.AcceptanceCriteria`: `"Dado un asegurado autenticado con póliza activa..."` (no vacío)
  - `Microsoft.VSTS.Scheduling.StoryPoints`: `5`
  - `System.IterationPath`: `Stark log\Sprint 24` (iteración actual)
  - `System.AssignedTo`: `José Martínez`
  - `Custom.QAResponsable`: `Ana Rodríguez` (cuenta activa con acceso a `Stark log`)
  - Relación `ArtifactLink` → `vstfs:///Build/Build/4510` con resultados publicados: `total = 42`, `passed = 42`, `failed = 0`.
- **Pasos:**
  1. Como *José Martínez*, abrir `#1042` en Azure DevOps.
  2. Cambiar `System.State` de `Active` a `Resolved` y guardar (`rev = 15`).
  3. Esperar el procesamiento del evento `E1` por `AG-00`.
- **Resultados esperados:**
  1. **Estado final en ADO:** `#1042` permanece en `Resolved` (sin transición adicional).
  2. **Comentario en ADO (`AG-05`):** Se publica exactamente 1 comentario con plantilla `T-01` firmado por `svc-agente-qa`:
     - Incluye mención HTML nativa a `@Ana Rodríguez`.
     - Incluye ID `1042`, título completo y enlace `https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1042`.
     - Indica `Requisitos de entrada: OK (4/4)`, `Evidencia de pruebas unitarias: Build 4510: 42/42 pruebas OK`, `QA responsable: Ana Rodríguez`.
     - Pie de trazabilidad: `— Agente QA Stark · Regla D1 · episodio 15 · corr 1042:15`.
  3. **Notificación (`AG-06`):** Se envía tarjeta Teams `T-05` al canal `QA – Stark log` dirigida a *Ana Rodríguez* con ID `#1042`, título, enlace clicable y fuente `BUILD`.
  4. **Idempotencia y auditoría:** Se registra la clave `1042:15:LISTA:{id-ana}` y log con regla `D1`.
  5. **Qué NO debe ocurrir:** NO devuelve la historia a `Active`; NO envía `T-04` al desarrollador; NO menciona a `qaEquipo` (*Laura Méndez*).

---

#### `TC-02` — Falta de pruebas unitarias estando en `Resolved` (`E1` → `D3`, `PU-01`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-02
- **Precondiciones:**
  1. Historia `#1042` en estado `Active` (`rev = 14`), cumpliendo DoR (4/4) y con `Custom.QAResponsable = Ana Rodríguez`.
  2. No tiene builds enlazados (`relations` sin `ArtifactLink` a Build) ni evidencia manual (`Custom.EvidenciaPU = false`, `Custom.UrlEvidenciaPU = ""`).
- **Datos de prueba:**
  - Mismos datos de DoR y QA que `TC-01`.
  - `System.AssignedTo`: `José Martínez`.
  - Sin `ArtifactLink` a Build; `Custom.EvidenciaPU = false`; `Custom.UrlEvidenciaPU = ""`.
- **Pasos:**
  1. Como *José Martínez*, cambiar `System.State` de `Active` a `Resolved` y guardar (`rev = 15`).
  2. Esperar el procesamiento del evento `E1`.
- **Resultados esperados:**
  1. **Estado final en ADO:** `#1042` es devuelta automáticamente a `Active` (`rev = 16`, `revisedBy = svc-agente-qa`).
  2. **Comentario en ADO (`AG-05`):** Se publica 1 comentario con plantilla `T-03`:
     - Menciona con `@José Martínez`.
     - Lista el motivo exacto: `1. [PU-01] No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos "Evidencia PU" y "URL evidencia PU").`
     - NO incluye línea de observaciones de QA.
     - Pie de trazabilidad: `— Agente QA Stark · Regla D3 · episodio 15 · corr 1042:15`.
  3. **Notificación (`AG-06`):** Se envía notificación Teams `T-04` (o email de respaldo si falla Teams) a *José Martínez* con ID `#1042`, título, enlace, motivo `[PU-01]` y regla `D3`.
  4. **Idempotencia:** Se registra la clave `1042:15:DEVOLUCION`.
  5. **Qué NO debe ocurrir:** NO notifica a *Ana Rodríguez* (`T-01`/`T-05`); NO menciona a `qaEquipo`; el `PATCH` del bot NO dispara un nuevo ciclo de validación (`IGN-BOT`).

---

#### `TC-03` — Falta de pruebas unitarias cuando la historia aún NO está en `Resolved` (`IGN-NO-RESOLVED`)
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RF-01, RF-02
- **Precondiciones:**
  1. Historia `#1042` se encuentra en estado `Active` (`rev = 10`, en desarrollo activo).
  2. No posee build enlazado y tiene `Custom.EvidenciaPU = true` temporalmente (o se modifica mientras sigue en `Active`).
- **Datos de prueba:**
  - `System.State`: `Active` (sin cambio de estado).
  - Cambio realizado por *José Martínez*: cambia `Custom.EvidenciaPU` de `true` a `false` y limpia `Custom.UrlEvidenciaPU` (genera delta `E3`).
- **Pasos:**
  1. Como *José Martínez*, editar `#1042` estando en `Active`: desmarcar `Custom.EvidenciaPU` y guardar (`rev = 11`).
  2. Esperar recepción del webhook `workitem.updated`.
- **Resultados esperados:**
  1. **Clasificación y descarte:** `AG-01` detecta delta `E3`; `AG-00` relee `#1042`, verifica `System.State == "Active" != "Resolved"` y finaliza con código `IGN-NO-RESOLVED`.
  2. **Estado final en ADO:** `#1042` permanece en `Active` (`rev = 11`).
  3. **Auditoría:** Se registra el descarte `IGN-NO-RESOLVED` con `correlationId = 1042:11`.
  4. **Qué NO debe ocurrir:** NO publica ningún comentario (`T-03` ni otro); NO envía notificaciones a *José Martínez* ni a QA; NO interrumpe el trabajo en curso mientras la historia no pase a `Resolved`.

> [!NOTE]
> Este comportamiento es intencional por diseño (ver [02-flujo-del-agente.md §2 y §7](./02-flujo-del-agente.md)): mientras la historia está en `New` o `Active`, el desarrollador aún está construyendo y puede no haber ejecutado ni vinculado sus pruebas unitarias. La compuerta de calidad actúa únicamente cuando la historia está en `Resolved`.

---

#### `TC-04` — Falta de QA responsable asignado en `Resolved` (`E1` → `D2`, `QA-01`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-03
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`), cumple DoR (4/4) y tiene build `4510` vinculado con 42/42 PU aprobadas.
  2. Campo `Custom.QAResponsable` está vacío (`null`).
- **Datos de prueba:**
  - DoR: OK (4/4).
  - Build `4510`: `total = 42`, `passed = 42`, `failed = 0`.
  - `Custom.QAResponsable`: vacío.
  - `qaEquipo` configurado: `Laura Méndez`.
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` y guardar (`rev = 15`).
  2. Esperar el procesamiento del evento `E1`.
- **Resultados esperados:**
  1. **Estado final en ADO:** `#1042` **permanece en `Resolved`** (`rev = 15`).
  2. **Comentario en ADO (`AG-05`):** Se publica 1 comentario con plantilla `T-02`:
     - Menciona con `@Laura Méndez` (`qaEquipo`).
     - Indica que `#1042` está en Pendiente QA (`Resolved`) sin QA responsable asignado y motivo `QA-01`.
     - Incluye enlace a `#1042` e indica que al asignar un analista el agente revalidará automáticamente.
     - Pie de trazabilidad: `— Agente QA Stark · Regla D2 · episodio 15 · corr 1042:15`.
  3. **Notificación nativa:** ADO envía el correo de mención nativa a *Laura Méndez* (no se envía tarjeta Teams adicional según tabla §8).
  4. **Idempotencia:** Se registra clave `1042:15:FALTA_QA:0`.
  5. **Qué NO debe ocurrir:** NO devuelve la historia a `Active`; NO envía `T-05` ("lista para pruebas"); NO envía `T-04` al desarrollador.

---

#### `TC-05` — Coincidencia de incumplimientos: falta PU + falta QA asignado (`E1` → `D4`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-02, RF-03, RF-05
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`), cumple DoR (4/4).
  2. Sin build enlazado ni evidencia manual (`PU-01`) **y** `Custom.QAResponsable` vacío (`QA-01`).
- **Datos de prueba:**
  - DoR: OK (4/4).
  - PU: sin build, `Custom.EvidenciaPU = false`, `Custom.UrlEvidenciaPU = ""`.
  - QA: `Custom.QAResponsable = null`.
  - `System.AssignedTo = José Martínez`.
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` y guardar (`rev = 15`).
  2. Esperar el procesamiento del evento `E1`.
- **Resultados esperados:**
  1. **Prioridad aplicada (S-10):** Prevalece la devolución (`D4`) sobre la falta de QA (`D2`).
  2. **Estado final en ADO:** `#1042` es devuelta a `Active` (`rev = 16`).
  3. **Comentario en ADO (`AG-05`):** Se publica **un único comentario** `T-03`:
     - Menciona únicamente a `@José Martínez`.
     - Motivo bloqueante: `1. [PU-01] No hay evidencia de pruebas unitarias...`
     - Línea de observación no bloqueante: `Observaciones (no bloqueantes): [QA-01] No tiene QA responsable asignado.`
     - Pie de trazabilidad: `— Agente QA Stark · Regla D4 · episodio 15 · corr 1042:15`.
  4. **Notificación (`AG-06`):** Teams `T-04` únicamente a *José Martínez*.
  5. **Idempotencia:** Se registra `1042:15:DEVOLUCION`.
  6. **Qué NO debe ocurrir:** NO publica comentario `T-02`; NO etiqueta a `@Laura Méndez` (`qaEquipo`) para evitar ruido mientras la historia vuelve a desarrollo; NO notifica "lista para QA".

---

#### `TC-06` — Coincidencia de incumplimientos: falta DoR + falta PU (`E1` → `D7` y variante `D8`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-01, RF-02, RF-05
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`).
  2. Incumple DoR (`AcceptanceCriteria` vacío → `DOR-01`; `StoryPoints = 0` → `DOR-02`) e incumple PU (sin evidencia → `PU-01`).
  3. **Caso base (`D7`):** `Custom.QAResponsable = Ana Rodríguez`.
  4. **Variante (`D8`):** `Custom.QAResponsable = null`.
- **Datos de prueba:**
  - `Microsoft.VSTS.Common.AcceptanceCriteria = ""`, `Microsoft.VSTS.Scheduling.StoryPoints = 0`, `System.Description` completo, `System.IterationPath = Stark log\Sprint 24`.
  - Sin build y sin evidencia manual PU.
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` (`rev = 15`).
  2. Verificar resultado para `D7` (con QA) y repetir con `Custom.QAResponsable = null` para `D8`.
- **Resultados esperados:**
  1. **Evaluación paralela sin cortocircuito:** `AG-02`, `AG-03` y `AG-04` se ejecutan todos.
  2. **Estado final en ADO:** `#1042` devuelta a `Active` (`rev = 16`).
  3. **Comentario en ADO (`AG-05`):** Un único comentario `T-03` mencionando a `@José Martínez` que enumera **todos** los motivos bloqueantes:
     - `1. [DOR-01] Criterios de aceptación vacíos (campo "Acceptance Criteria").`
     - `2. [DOR-02] Story Points no definidos o igual a 0.`
     - `3. [PU-01] No hay evidencia de pruebas unitarias...`
     - En la variante `D8`, añade además `Observaciones (no bloqueantes): [QA-01] No tiene QA responsable asignado.` y firma con `Regla D8` (en `D7` firma `Regla D7` sin observación QA).
  4. **Notificación (`AG-06`):** Teams `T-04` a *José Martínez* con el listado completo de motivos.
  5. **Qué NO debe ocurrir:** NO corta la evaluación al detectar el primer fallo; NO publica múltiples comentarios separados; NO etiqueta a `qaEquipo` ni a *Ana Rodríguez*.

---

#### `TC-07` — Coincidencia de incumplimientos: falta DoR + falta QA asignado (`E1` → `D6`)
- **Tipo:** Negativo | **Prioridad:** Media | **Requisito:** RF-01, RF-03, RF-05
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`) con build `4510` (42/42 PU OK).
  2. `System.IterationPath = Stark log\Sprint 23` (sprint anterior → `DOR-03`) y `Custom.QAResponsable = null` (`QA-01`).
- **Datos de prueba:**
  - DoR: `DOR-01`, `DOR-02`, `DOR-04` OK; `DOR-03` KO.
  - PU: OK (`Build 4510`).
  - QA: KO (`QA-01`).
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` (`rev = 15`).
- **Resultados esperados:**
  1. **Estado final en ADO:** `#1042` devuelta a `Active` (`rev = 16`).
  2. **Comentario en ADO (`AG-05`):** Comentario `T-03` mencionando a `@José Martínez` con motivo `[DOR-03]` (indicando iteración actual `Stark log\Sprint 24` vs. registrada `Stark log\Sprint 23`) y observación no bloqueante `[QA-01]`. Pie: `Regla D6 · episodio 15 · corr 1042:15`.
  3. **Notificación (`AG-06`):** Teams `T-04` a *José Martínez*.
  4. **Qué NO debe ocurrir:** NO permanece en `Resolved`; NO etiqueta a `qaEquipo`; NO reporta error de PU.

---

### Bloque B · Revisión tras correcciones

---

#### `TC-08` — Revalidación tras asignar QA a una historia en `Resolved` (`E2` → `D1`)
- **Tipo:** Positivo | **Prioridad:** Alta | **Requisito:** RF-03, RF-04, RF-06
- **Precondiciones:**
  1. Resultado previo de `TC-04`: `#1042` permanece en `Resolved` (episodio `15`, `rev = 15`), con DoR OK, build `4510` OK y comentario `T-02` publicado (`clave 1042:15:FALTA_QA:0`).
- **Datos de prueba:**
  - Cambio en `Custom.QAResponsable`: `null` → `Ana Rodríguez`.
- **Pasos:**
  1. Como *Laura Méndez* (`qaEquipo`), asignar `Custom.QAResponsable = Ana Rodríguez` en `#1042` y guardar (`rev = 16`).
  2. Esperar el procesamiento del evento `E2`.
- **Resultados esperados:**
  1. **Clasificación:** `AG-01` clasifica `E2`; `AG-00` relee `#1042` (confirma `System.State == "Resolved"`) y reejecuta `AG-02`, `AG-03` y `AG-04`.
  2. **Estado final en ADO:** `#1042` permanece en `Resolved` (`rev = 16`).
  3. **Comentario en ADO (`AG-05`):** Publica `T-01` mencionando a `@Ana Rodríguez` con ID `#1042`, título, enlace, DoR 4/4, Build `4510: 42/42 pruebas OK` y pie `Regla D1 · episodio 15 · corr 1042:16`.
  4. **Notificación (`AG-06`):** Envía Teams `T-05` al canal `QA – Stark log` para *Ana Rodríguez*.
  5. **Idempotencia:** Registra `1042:15:LISTA:{id-ana}`.
  6. **Qué NO debe ocurrir:** NO devuelve a `Active`; NO vuelve a publicar `T-02`.

---

#### `TC-09` — Desarrollador agrega evidencia de PU y devuelve historia a `Resolved` (`E1` → `D1`)
- **Tipo:** Positivo | **Prioridad:** Alta | **Requisito:** RF-02, RF-04, RF-06
- **Precondiciones:**
  1. Resultado previo de `TC-02`: `#1042` está en `Active` (`rev = 16`), con comentario `T-03` de devolución del episodio `15` y `Custom.QAResponsable = Ana Rodríguez`.
- **Datos de prueba:**
  - Nuevo `ArtifactLink` → `vstfs:///Build/Build/4525` (`total = 45`, `passed = 45`, `failed = 0`).
  - DoR sigue 4/4 OK.
- **Pasos:**
  1. Como *José Martínez*, vincular el build `4525` a `#1042` y guardar (`rev = 17`, en `Active` → descartado con `IGN-NO-RESOLVED`).
  2. Cambiar `System.State` de `Active` a `Resolved` y guardar (`rev = 18`).
  3. Esperar el procesamiento del nuevo evento `E1` (nuevo episodio `18`).
- **Resultados esperados:**
  1. **Nuevo episodio QA:** `AG-00` identifica `episodio = 18` (distinto de `15`), por lo que la clave anterior `1042:15:DEVOLUCION` no bloquea la nueva evaluación.
  2. **Estado final en ADO:** `#1042` permanece en `Resolved` (`rev = 18`).
  3. **Comentario en ADO (`AG-05`):** Publica `T-01` mencionando a `@Ana Rodríguez` con `Build 4525: 45/45 pruebas OK` y pie `Regla D1 · episodio 18 · corr 1042:18`.
  4. **Notificación (`AG-06`):** Envía Teams `T-05` a *Ana Rodríguez* con ID, título y enlace.
  5. **Qué NO debe ocurrir:** NO se confunde con el episodio `15`; NO genera comentarios durante el paso 1 mientras estaba en `Active`.

---

#### `TC-10` — Se asigna QA en `Resolved`, pero siguen faltando PU o DoR (`E2` → `D3` / `D5`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-02, RF-05, RF-06
- **Precondiciones:**
  1. Historia `#1042` se encuentra en `Resolved` (`rev = 15`), sin QA asignado (`Custom.QAResponsable = null`).
  2. Antes de asignar el QA, un usuario desvinculó el build `4510` (o vació `AcceptanceCriteria`, dejando un incumplimiento vigente de PU o DoR; escenario posible si el servicio estuvo en pausa o si se editó un campo en `Resolved`).
- **Datos de prueba:**
  - `System.State = Resolved`, sin build ni evidencia manual (`PU-01`).
  - Cambio: *Laura Méndez* asigna `Custom.QAResponsable = Ana Rodríguez` (`rev = 16`).
- **Pasos:**
  1. Como *Laura Méndez*, asignar `Custom.QAResponsable = Ana Rodríguez` en `#1042` y guardar (`rev = 16`).
  2. Esperar el procesamiento del evento `E2`.
- **Resultados esperados:**
  1. **Revalidación completa obligatoria:** `AG-00` NO asume que DoR/PU siguen válidos; ejecuta `AG-02`, `AG-03` y `AG-04`.
  2. **Estado final en ADO:** `#1042` es devuelta a `Active` (`rev = 17`) bajo regla `D3` (o `D5` si el fallo fue de DoR).
  3. **Comentario en ADO (`AG-05`):** Publica `T-03` mencionando a `@José Martínez` con el motivo `[PU-01]` (o `[DOR-01]`) y pie `Regla D3 · episodio 15 · corr 1042:16`.
  4. **Notificación (`AG-06`):** Teams `T-04` a *José Martínez*.
  5. **Qué NO debe ocurrir:** NO publica `T-01`; NO notifica a *Ana Rodríguez* que la historia está lista para pruebas.

---

#### `TC-11` — Historia lista para QA con evidencia manual de PU (`E1` → `D1` respaldo manual)
- **Tipo:** Positivo | **Prioridad:** Media | **Requisito:** RF-02, RF-04
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`), cumple DoR (4/4) y tiene `Custom.QAResponsable = Ana Rodríguez`.
  2. No tiene `ArtifactLink` a ningún Build (pipeline sin publicación automática).
- **Datos de prueba:**
  - `Custom.EvidenciaPU = true`
  - `Custom.UrlEvidenciaPU = "https://stark123.visualstudio.com/Stark%20log/_wiki/wikis/evidencias-pu-1042"`
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` (`rev = 15`).
  2. Verificar variante negativa rápida (`PU-04`): repetir con `Custom.EvidenciaPU = true` y `Custom.UrlEvidenciaPU = ""`.
- **Resultados esperados:**
  1. **Caso válido:** `#1042` permanece en `Resolved`; `AG-03` retorna `resultado = OK`, `fuente = MANUAL`, `requiereRevisionHumana = true`.
  2. **Comentario `T-01`:** Menciona a `@Ana Rodríguez` e incluye explícitamente la línea `"Evidencia PU manual: requiere revisión del QA"` junto con la URL.
  3. **Notificación `T-05`:** Indica fuente `MANUAL`.
  4. **Variante `PU-04` (incompleta):** Devuelve a `Active` (`D3`) con motivo `[PU-04] Evidencia manual incompleta: "Evidencia PU" y "URL evidencia PU" deben informarse juntos.`

---

### Bloque C · Escenarios de borde y resiliencia técnica

---

#### `TC-12` — Evento duplicado / reentrega de Service Hook (Idempotencia)
- **Tipo:** Borde | **Prioridad:** Alta | **Requisito:** RNF-01
- **Precondiciones:**
  1. `TC-01` ya fue ejecutado con éxito para `#1042` (`rev = 15`, episodio `15`).
  2. En Table Storage existen la clave de deduplicación `1042:15` y la clave de acción `1042:15:LISTA:{id-ana}`.
- **Datos de prueba:**
  - Payload idéntico del Service Hook `workitem.updated` con `workItemId = 1042`, `rev = 15` (reentrega *at-least-once*).
  - Adicionalmente, disparo sintético de `E5` sobre `#1042` en el mismo episodio `15`.
- **Pasos:**
  1. Reinyectar en Service Bus el payload `workitem.updated` (`1042:15`).
  2. Ejecutar un ciclo de reconciliación `E5` mientras `#1042` sigue en `Resolved` (episodio `15`).
- **Resultados esperados:**
  1. **Reentrega webhook:** `AG-01` detecta `1042:15` ya procesado y descarta con `IGN-DUP`.
  2. **Reconciliación `E5`:** `AG-00` detecta clave `1042:15:LISTA:{id-ana}` (y comentario previo con `Regla D1 · episodio 15`) y registra `SIN_ACCION_DUPLICADA`.
  3. **Qué NO debe ocurrir:** NO se crea un segundo comentario `T-01`; NO se envía una segunda tarjeta Teams `T-05`; NO se altera el estado de `#1042`.

---

#### `TC-13` — Cambio ejecutado por la propia cuenta del agente (Anti-bucle `IGN-BOT`)
- **Tipo:** Borde | **Prioridad:** Alta | **Requisito:** RNF-02
- **Precondiciones:**
  1. `AG-05` acaba de ejecutar un `PATCH` en `#1042` (`Resolved → Active`, `rev = 16`) usando la identidad `svc-agente-qa`.
- **Datos de prueba:**
  - Payload `workitem.updated` con `resource.workItemId = 1042`, `resource.rev = 16`, `resource.revisedBy.id == {id de svc-agente-qa}`.
- **Pasos:**
  1. Observar el evento `workitem.updated` emitido por ADO tras la devolución ejecutada por `AG-05` en `TC-02`.
  2. Verificar también un evento simulado donde `svc-agente-qa` modifica otro campo en `Resolved`.
- **Resultados esperados:**
  1. **Descarte inmediato:** `AG-01` identifica `revisedBy.id == svc-agente-qa` y retorna `ignorar = true`, `codigoIgnorar = "IGN-BOT"`.
  2. **Auditoría:** Se registra el descarte `IGN-BOT` sin invocar `AG-02`, `AG-03`, `AG-04`, `AG-05` ni `AG-06`.
  3. **Qué NO debe ocurrir:** NO se inicia ningún ciclo de revalidación; NO se producen bucles infinitos de comentarios ni transiciones.

---

#### `TC-14` — Asignación de QA cuando la historia ya no está en `Resolved` (`IGN-NO-RESOLVED`)
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RF-06, RNF-01
- **Precondiciones:**
  1. Historia `#1042` está en estado `Active` (subcaso A) o `Closed` (subcaso B).
- **Datos de prueba:**
  - Cambio en `Custom.QAResponsable`: `null` → `Ana Rodríguez` mientras `System.State` es `Active` o `Closed`.
- **Pasos:**
  1. Como *Laura Méndez*, asignar `Custom.QAResponsable = Ana Rodríguez` en `#1042` estando en `Active` y guardar.
  2. Repetir sobre una historia en estado `Closed`.
- **Resultados esperados:**
  1. `AG-01` clasifica `E2`, pero `AG-00` al releer la historia vía REST comprueba `System.State != "Resolved"` y termina con `IGN-NO-RESOLVED`.
  2. **Estado final:** Inalterado (`Active` en subcaso A, `Closed` en subcaso B).
  3. **Qué NO debe ocurrir:** NO publica comentarios; NO envía `T-05` ni `T-04`; NO cambia el estado del work item.

---

#### `TC-15` — Build vinculado con pruebas unitarias fallidas (`PU-02`) o con `0` pruebas (`PU-03`)
- **Tipo:** Negativo | **Prioridad:** Alta | **Requisito:** RF-02
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`), DoR 4/4 OK, `Custom.QAResponsable = Ana Rodríguez`.
  2. **Subcaso A (`PU-02`):** Build `4498` vinculado con `total = 40`, `passed = 37`, `failed = 3`.
  3. **Subcaso B (`PU-03`):** Build `4499` vinculado con `total = 0`, `passed = 0`, `failed = 0` (o sin resultados publicados).
  4. **Subcaso C (múltiples builds):** Vinculados build `4498` (`failed = 3`) y build `4510` (`42/42` OK) → el más reciente (`buildId = 4510`) manda.
- **Datos de prueba:**
  - `ArtifactLink` hacia `vstfs:///Build/Build/{buildId}` según cada subcaso.
  - Incluso si `Custom.EvidenciaPU = true` existiera, la presencia de build enlazado tiene precedencia (ver §5 de `02-flujo-del-agente.md`).
- **Pasos:**
  1. Para cada subcaso, mover `#1042` de `Active` a `Resolved`.
  2. Verificar decisión de `AG-03` y acciones de `AG-05`/`AG-06`.
- **Resultados esperados:**
  1. **Subcaso A:** Devuelve a `Active` (`D3`); comentario `T-03` a `@José Martínez` con `[PU-02] El build 4498 vinculado tiene 3 prueba(s) unitaria(s) fallida(s) de 40.`; Teams `T-04`.
  2. **Subcaso B:** Devuelve a `Active` (`D3`); comentario `T-03` a `@José Martínez` con `[PU-03] El build 4499 vinculado no tiene resultados de pruebas publicados.`; Teams `T-04`.
  3. **Subcaso C:** `AG-03` evalúa `buildId = 4510` (el mayor) → `OK`, aplica `D1`, permanece en `Resolved`, publica `T-01` y envía `T-05`.
  4. **Qué NO debe ocurrir:** En Subcasos A y B, NO hace fallback a evidencia manual ni notifica a QA.

---

#### `TC-16` — Work item distinto de `User Story` (`Bug` o `Task`) pasando a `Resolved` (`IGN-TIPO`)
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RF-01
- **Precondiciones:**
  1. Existe un `Bug` (`#1088`) y una `Task` (`#1089`) en estado `Active` en `Stark log`, sin `Custom.QAResponsable` ni build vinculado.
- **Datos de prueba:**
  - `System.WorkItemType = "Bug"` (`#1088`) y `System.WorkItemType = "Task"` (`#1089`).
- **Pasos:**
  1. Mover `#1088` (`Bug`) a `Resolved` (o simular llegada directa del payload a `AG-01` si no fue filtrado en el Service Hook).
  2. Mover `#1089` (`Task`) a `Closed`/`Resolved`.
- **Resultados esperados:**
  1. El filtro del Service Hook (y como segunda barrera `AG-01`) descarta el evento con `IGN-TIPO`.
  2. **Estado final:** `#1088` y `#1089` conservan el estado elegido por el usuario.
  3. **Qué NO debe ocurrir:** NO devuelve el Bug/Task a `Active`; NO publica comentarios ni envía notificaciones.

---

#### `TC-17` — Transición `Resolved → Resolved` sin cambio de QA ni de evidencia PU (`IGN-SIN-CAMBIO`)
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RNF-01
- **Precondiciones:**
  1. Historia `#1042` ya se encuentra en `Resolved` (`rev = 15`, evaluada previamente).
- **Datos de prueba:**
  - Edición de `System.Tags` (agrega tag `portal-asegurados`) o cambio menor en `System.Title` sin modificar `System.State`, `Custom.QAResponsable`, `Custom.EvidenciaPU`, `Custom.UrlEvidenciaPU` ni relaciones a Build.
- **Pasos:**
  1. Como *Ana Rodríguez*, agregar la etiqueta `portal-asegurados` en `#1042` y guardar (`rev = 16`).
- **Resultados esperados:**
  1. `AG-01` inspecciona `resource.fields` y `resource.relations`, no detecta transición a `Resolved` ni delta de `E2`/`E3`, y descarta con `IGN-SIN-CAMBIO`.
  2. **Qué NO debe ocurrir:** NO reevalúa validadores; NO publica comentarios duplicados ni reenvía Teams `T-05`.

---

#### `TC-18` — Falla temporal de API ADO (HTTP 429 / 503), reintento y recuperación vía DLQ + `E5`
- **Tipo:** Borde / Resiliencia | **Prioridad:** Alta | **Requisito:** RNF-03, RNF-04
- **Precondiciones:**
  1. Historia `#1042` pasa de `Active` a `Resolved` (`rev = 15`, caso `D3` sin PU).
  2. En ambiente de pruebas (mock/proxy de fallos), se inyectan respuestas HTTP `429 Too Many Requests` o `503 Service Unavailable`.
- **Datos de prueba:**
  - **Subcaso A (fallo transitorio):** Las 2 primeras llamadas a `GET workitems/1042` devuelven `503`; la 3.ª devuelve `200 OK`.
  - **Subcaso B (fallo sostenido → DLQ → `E5`):** Todas las llamadas fallan con `429` durante los 5 reintentos (backoff `2s, 4s, 8s, 16s, 32s`). Luego se restaura la API y se dispara `E5`.
  - **Subcaso C (fallo parcial post-PATCH):** El `PATCH Resolved → Active` retorna `200 OK`, pero el `POST comments` falla con `503`.
- **Pasos:**
  1. Ejecutar cada subcaso inyectando los códigos HTTP correspondientes.
  2. Observar trazas de reintentos, cola DLQ, alerta operativa y resultado final tras recuperación.
- **Resultados esperados:**
  1. **Subcaso A:** El agente reintenta con backoff exponencial (`2s`, `4s`), completa `D3` en el 3.º intento y registra `1042:15:DEVOLUCION`.
  2. **Subcaso B:** Tras agotar los 5 reintentos, el mensaje pasa a la **DLQ** y se dispara alerta operativa; en el siguiente ciclo `E5`, la historia `#1042` en `Resolved` sin decisión es recuperada como E1 sintético (`1042:15:E5`), ejecuta `D3` y completa la trazabilidad.
  3. **Subcaso C (`DEVOLUCION_PARCIAL`):** Al reintentar, el agente detecta `#1042` ya en `Active` con la clave `DEVOLUCION` pendiente y **solo publica el comentario `T-03` y la notificación `T-04`**, cerrando la clave sin fallar por estado.
  4. **Qué NO debe ocurrir:** NO se pierde silenciosamente ningún evento; NO se publican comentarios duplicados tras la recuperación.

---

#### `TC-19` — QA responsable asignado pero inactivo o sin acceso al proyecto (`QA-02` → `D2`)
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RF-03
- **Precondiciones:**
  1. Historia `#1042` en `Active` (`rev = 14`), cumple DoR (4/4) y tiene build `4510` (42/42 OK).
  2. `Custom.QAResponsable` apunta a `Pedro Gómez` (usuario deshabilitado o sin licencia/acceso a `Stark log`).
- **Datos de prueba:**
  - `Custom.QAResponsable = Pedro Gómez` (identidad inactiva en User Entitlements API).
- **Pasos:**
  1. Como *José Martínez*, mover `#1042` de `Active` a `Resolved` (`rev = 15`).
- **Resultados esperados:**
  1. `AG-04` retorna `resultado = KO`, motivo `QA-02`.
  2. **Estado final en ADO:** `#1042` permanece en `Resolved`.
  3. **Comentario `T-02`:** Menciona a `@Laura Méndez` (`qaEquipo`) con motivo `[QA-02] El QA responsable asignado (Pedro Gómez) está inactivo o no tiene acceso al proyecto.` Pie: `Regla D2 · episodio 15 · corr 1042:15`.
  4. **Qué NO debe ocurrir:** NO devuelve a `Active`; NO intenta notificar "lista para QA" a la cuenta inactiva.

---

### Bloque D · Escenarios del reporte semanal (`AG-07`, evento `E4`)

---

#### `TC-20` — Agrupación por analista ejecutor (`runBy`) con mezcla `"Sí"` y `"No"` en fecha fin
- **Tipo:** Positivo | **Prioridad:** Alta | **Requisito:** RF-07, RF-08
- **Precondiciones:**
  1. Sprint activo `Stark log\Sprint 24` con historias que tienen Test Cases vinculados por `Tested By` y resultados ejecutados antes del viernes `11/12/2026 17:00:00 AST`.
  2. Existen al menos 2 analistas ejecutores (*Ana Rodríguez* y *Carlos Peña*) y 4 historias: `#1042` (`Custom.FechaFinPruebas = 2026-12-10`), `#1045` (`Custom.FechaFinPruebas = null`), `#1048` (`Custom.FechaFinPruebas = 2026-12-11`), `#1051` (`Custom.FechaFinPruebas = null`).
- **Datos de prueba:**
  - *Ana Rodríguez* ejecutó resultados (`Passed`/`Failed`) en `#1042` y `#1045`.
  - *Carlos Peña* ejecutó resultados (`Passed`/`Blocked`) en `#1048` y `#1051`.
- **Pasos:**
  1. Disparar el evento `E4` (viernes `11/12/2026 17:15:00 AST`, corte `17:00:00 AST`).
  2. Inspeccionar el correo enviado a *Mariela Santana* (Supervisor QA).
- **Resultados esperados:**
  1. El correo contiene secciones separadas por analista ejecutor: **Ana Rodríguez (2 historias)** y **Carlos Peña (2 historias)**.
  2. Cada fila muestra: ID con enlace clicable (`https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}`), Título, Estado actual y columna `¿Tiene fecha fin de pruebas?` (`Sí` para `#1042` y `#1048`; `No` para `#1045` y `#1051`).
  3. El resumen ejecutivo reporta: `4 historias únicas con pruebas`, `2 con fecha fin ("Sí")`, `2 sin fecha fin ("No")`.
  4. El pie del correo incluye fecha/hora exacta de corte (`2026-12-11 17:00:00 AST`) e ID de ejecución de `AG-07`.
  5. **Qué NO debe ocurrir:** NO incluye historias del sprint que solo tienen Test Cases creados pero sin ejecuciones (`outcome = None` / `NotExecuted`).

---

#### `TC-21` — Exclusión de ejecuciones posteriores al corte semanal (viernes 17:00:00 AST)
- **Tipo:** Borde | **Prioridad:** Alta | **Requisito:** RF-07
- **Precondiciones:**
  1. Historia `#1055` en `Stark log\Sprint 24` con 1 resultado ejecutado el viernes `11/12/2026 16:59:59 AST` (`20:59:59 UTC`) por *Ana Rodríguez*.
  2. Historia `#1056` en `Stark log\Sprint 24` con su único resultado ejecutado el viernes `11/12/2026 17:00:01 AST` (`21:00:01 UTC`) por *Ana Rodríguez*.
- **Datos de prueba:**
  - Ventana de corte de `E4`: `[2026-12-07T00:00:00-04:00, 2026-12-11T17:00:00-04:00]`.
- **Pasos:**
  1. Ejecutar `AG-07` a las `17:15:00 AST` del viernes `11/12/2026`.
- **Resultados esperados:**
  1. `#1055` **SÍ aparece** en el reporte bajo *Ana Rodríguez*.
  2. `#1056` **NO aparece** en este reporte (quedará incluida en el corte de la semana siguiente dentro del mismo sprint).
  3. **Qué NO debe ocurrir:** NO usa la hora de ejecución del timer (`17:15 AST`) como límite superior; NO aplica conversión incorrecta de zona horaria (UTC vs. AST).

---

#### `TC-22` — Historia ejecutada por analista distinto al QA responsable asignado
- **Tipo:** Positivo / Control | **Prioridad:** Alta | **Requisito:** RF-08
- **Precondiciones:**
  1. Historia `#1042` tiene `Custom.QAResponsable = Ana Rodríguez` y `System.AssignedTo = José Martínez`.
  2. Por cobertura de vacaciones/carga, *Carlos Peña* ejecuta todos los casos de prueba de `#1042` antes del corte (`runBy = Carlos Peña`, `outcome = Passed`).
- **Datos de prueba:**
  - `Custom.QAResponsable = Ana Rodríguez`; `TestResult.runBy = Carlos Peña`.
- **Pasos:**
  1. Ejecutar `AG-07` en el corte semanal `E4`.
  2. Verificar bajo qué analista figura `#1042`.
- **Resultados esperados:**
  1. `#1042` aparece agrupada bajo **Carlos Peña** (analista ejecutor `runBy`).
  2. `#1042` **NO** aparece bajo *Ana Rodríguez* ni bajo *José Martínez*.
  3. Opcionalmente, la tabla informativa puede mostrar a *Ana Rodríguez* en nota o columna secundaria sin alterar la agrupación principal por `runBy`.

---

#### `TC-23` — Historia con ejecuciones de dos analistas distintos en el mismo sprint
- **Tipo:** Borde | **Prioridad:** Media | **Requisito:** RF-08
- **Precondiciones:**
  1. Historia `#1048` en `Stark log\Sprint 24` tiene dos Test Cases vinculados: `TC-301` y `TC-302`.
  2. *Ana Rodríguez* ejecuta `TC-301` (`Passed`) el miércoles y *Carlos Peña* ejecuta `TC-302` (`Passed`) el jueves, ambos antes del corte.
- **Datos de prueba:**
  - Dos resultados en `#1048` con distintos `runBy` (`Ana Rodríguez` y `Carlos Peña`).
- **Pasos:**
  1. Ejecutar `AG-07` en el corte semanal `E4`.
- **Resultados esperados:**
  1. `#1048` aparece tanto en la tabla de **Ana Rodríguez** como en la de **Carlos Peña**, marcada con indicador de co-ejecución (ej. `*(co-ejecutada)*`), reflejando fielmente el trabajo de ambos ejecutores.
  2. En el **Resumen Ejecutivo**, el conteo de **"Historias únicas con pruebas"** cuenta `#1048` una sola vez (evitando inflar el total del sprint), mientras que el detalle por analista muestra las participaciones de cada ejecutor.

---

#### `TC-24` — Sprint sin pruebas registradas hasta el corte semanal
- **Tipo:** Borde | **Prioridad:** Baja | **Requisito:** RF-07
- **Precondiciones:**
  1. Sprint activo `Stark log\Sprint 25` recién iniciado; existen historias en `Active` y `Resolved`, pero ningún Test Case tiene ejecuciones con `outcome ∈ {Passed, Failed, Blocked}` antes del corte.
- **Datos de prueba:**
  - 0 resultados de prueba en la ventana `[inicio de sprint, viernes 17:00:00 AST]`.
- **Pasos:**
  1. Ejecutar `AG-07` en el corte semanal `E4`.
- **Resultados esperados:**
  1. `AG-07` finaliza con estado `OK` (sin excepción por lista vacía).
  2. Se envía el correo semanal a *Mariela Santana* con el mensaje explícito: *"No se registraron ejecuciones de pruebas para historias del sprint `Stark log\Sprint 25` hasta el corte del {fecha} 17:00 AST (0 historias)."*
  3. **Qué NO debe ocurrir:** NO omite el envío silenciosamente (el supervisor debe saber que el job corrió); NO falla con error `NullReference` / `EmptyResult`.

---

## 4. Matriz de trazabilidad (Requisitos → Casos de prueba)

| Código | Requisito funcional / no funcional | Casos de prueba asociados | Cobertura |
|---|---|---|---|
| **RF-01** | Validar requisitos de entrada (DoR) al pasar `User Story` a `Resolved` (`DOR-01`…`DOR-04`) | `TC-01`, `TC-03`, `TC-06`, `TC-07`, `TC-16` | Completa |
| **RF-02** | Validar evidencia de pruebas unitarias (build o respaldo manual); si falta, notificar al dev, devolver a `Active` y comentar motivo | `TC-02`, `TC-03`, `TC-05`, `TC-06`, `TC-09`, `TC-10`, `TC-11`, `TC-15` | Completa |
| **RF-03** | Validar `Custom.QAResponsable`; si falta o está inactivo, mantener en `Resolved` y comentar etiquetando a `qaEquipo` | `TC-04`, `TC-05`, `TC-07`, `TC-08`, `TC-19` | Completa |
| **RF-04** | Si cumple todo (`D1`), notificar al QA asignado con ID, título y enlace a la historia | `TC-01`, `TC-08`, `TC-09`, `TC-11` | Completa |
| **RF-05** | Resolver coincidencia de incumplimientos según prioridad definida (Devolución > Falta QA > Lista) sin cortocircuito | `TC-05`, `TC-06`, `TC-07`, `TC-10` | Completa |
| **RF-06** | Revalidar automáticamente tras corrección (asignación de QA `E2` o regreso a `Resolved` `E1`) | `TC-08`, `TC-09`, `TC-10`, `TC-14` | Completa |
| **RF-07** | Generar y enviar reporte semanal al supervisor al corte (viernes 17:00 AST) con historias con pruebas e indicador `"Sí"`/`"No"` de fecha fin | `TC-20`, `TC-21`, `TC-24` | Completa |
| **RF-08** | Atribuir cada historia del reporte semanal al analista que ejecutó las pruebas (`runBy`), no al QA asignado | `TC-20`, `TC-22`, `TC-23` | Completa |
| **RNF-01** | Idempotencia ante entregas duplicadas y descarte de cambios irrelevantes | `TC-12`, `TC-14`, `TC-17` | Completa |
| **RNF-02** | Prevención de bucles infinitos ante cambios propios del agente (`svc-agente-qa`) | `TC-13` | Completa |
| **RNF-03** | Resiliencia ante errores transitorios de API (`429`/`503`), backoff y DLQ | `TC-18` | Completa |
| **RNF-04** | Recuperación de eventos perdidos mediante reconciliación periódica (`E5`) y consistencia ante fallos parciales | `TC-12`, `TC-18` | Completa |
