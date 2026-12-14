# 08 · Acta Oficial de Resultados — Pruebas en Vivo (`stark123 / Stark log`)

> **Proyecto:** Agente QA Stark — Seguimiento de Historias de Usuario en Azure DevOps  
> **Organización / Proyecto ADO:** `https://stark123.visualstudio.com` / `Stark log` (`affb11dd-5117-43dc-b2bc-423dc078a356`)  
> **Proceso heredado activo:** `QAAsing` (`89078b4c-5ad5-4418-953f-f39e4f789aad`, heredado de Agile)  
> **Sprint evaluado (`@CurrentIteration`):** `Stark log\Iteration 1` (`2026-12-08` – `2026-12-20`, `timeFrame: current`)  
> **Fecha de ejecución en vivo:** 14 de diciembre de 2026 (07:41–07:48 UTC · 03:41–03:48 AST, UTC-4)  
> **Resultado global:** **6 / 6 escenarios ejecutados en vivo — 100 % PASS**

---

## 1. Resumen Ejecutivo

Se ejecutó la batería completa de pruebas en vivo contra la instancia real de Azure DevOps (`stark123 / Stark log`) cubriendo el ciclo completo de los **8 agentes especializados** del sistema (`AG-00` a `AG-07`):

- **Fase 1 (Flujo de ingreso a QA — `AG-00` a `AG-06`):** Se validaron de extremo a extremo la clasificación de eventos (`E1`, `E2`), las validaciones paralelas deterministas (`DoR`, `PU` manual, `QA`), la tabla de decisión (`D1`, `D2`, `D3`), las transiciones de estado con concurrencia optimista (`op: test` sobre `/rev`), la publicación de comentarios HTML (`T-01`, `T-02`, `T-03`) con menciones nativas `data-vss-mention` resueltas como `Person` por Azure DevOps, la idempotencia ante re-evaluaciones (`TC-12`) y la generación de payloads Adaptive Card (`T-04`, `T-05`) en modo `SIMULADO_SIN_WEBHOOK` (sin webhook de Teams desplegado en el sandbox).
- **Fase 2 (Reporte Semanal — `AG-07`):** Se ejecutó `qa-reportero-semanal` en vivo sobre `Stark log\Iteration 1`, confirmando la detección automática de `HTTP 403 TF400409` (*MissingLicenseException* en Azure Test Plans), la conmutación determinista al modo degradado **`FALLBACK_WIT`**, la resolución de la relación a **2 saltos** (`User Story #3 → Task #5 → 25 Test Cases #6..#30`), la evaluación del campo `Custom.FechaFinPruebas` (`Sí` en `#31`, `No` en `#33` y `#3`) y la exclusión de historias devueltas a desarrollo (`#32`, estado `Active`).

---

## 2. Verificación de Infraestructura y Campos Custom

### 2.1 Campos personalizados confirmados en `User Story` (Proceso `QAAsing`)

| Nombre visible | Reference Name | Tipo ADO | `isIdentity` | Verificación en vivo |
|---|---|---|---|---|
| `QAResponsable` | `Custom.QAResponsable` | `string` (Identity) | `True` | Confirmado y probado en [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31), [`#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32), [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) |
| `EvidenciaPU` | `Custom.EvidenciaPU` | `boolean` | `False` | Confirmado y probado en [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31), [`#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32), [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) |
| `UrlEvidenciaPU` | `Custom.UrlEvidenciaPU` | `string` | `False` | Confirmado y probado en [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31), [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) |
| `FechaFinPruebas` | `Custom.FechaFinPruebas` | `dateTime` | `False` | Confirmado en [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) (`2026-12-14T15:00:00Z` → `Sí`) y nulo en [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) (`No`) |

### 2.2 Iteración actual (`$timeframe=current`)

- **Nombre / Path:** `Iteration 1` / `Stark log\Iteration 1`
- **Identifier:** `4c6aa1f7-6d51-4fa7-b993-67c52b907de9`
- **Vigencia:** `2026-12-08T00:00:00.000Z` → `2026-12-20T00:00:00.000Z` (`timeFrame = 1 / current`)
- **Historias devueltas por WIQL `@CurrentIteration` (`System.State <> 'Removed'`):** `#3`, `#31`, `#32`, `#33`.

### 2.3 Identidad real verificada para menciones nativas

- **Display Name:** `Abner Antonio Aguilar Esquea`
- **Identity ID (GUID):** `50335e2d-6fcb-41a9-a07d-8ec2368abe1d`
- **Unique Name:** `abner.aguilar@babelgroup.com`
- **Mención HTML verificada en comentarios ADO:** `<a href="#" data-vss-mention="version:2.0,50335e2d-6fcb-41a9-a07d-8ec2368abe1d">@Abner Antonio Aguilar Esquea</a>` (Azure DevOps resolvió automáticamente `mentions[].artifactType = "Person"` en los 4 comentarios creados).

---

## 3. Tabla Resumen de Resultados

| Escenario | Caso | Historia | Evento / Disparo | Validadores (`DoR / PU / QA`) | Regla / Modo | Revisiones (`rev`) | Estado final ADO | Comentario ADO (ID) | `AG-06` / Entrega | Enlace directo | Resultado |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Prueba 1** | `TC-01` | `#31` | `E1` (`31:2`) | `OK / OK (Manual) / OK` | **`D1`** (`LISTA_PARA_QA`) | `1 → 2 → 3` | `Resolved` | `8251009` (`T-01`, mención `Person`) | `T-05` (`SIMULADO_SIN_WEBHOOK`) | [Abrir `#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | **PASS** |
| **Prueba 2** | `TC-02` | `#32` | `E1` (`32:2`) | `OK / KO (PU-01) / OK` | **`D3`** (`DEVOLVER_A_ACTIVE`) | `1 → 2 → 3 → 4` | `Active` (`Acceptance tests fail`) | `8251010` (`T-03`, mención `Person`) | `T-04` (`SIMULADO_SIN_WEBHOOK`) | [Abrir `#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32) | **PASS** |
| **Prueba 3A** | `TC-04` | `#33` | `E1` (`33:2`) | `OK / OK (Manual) / KO (QA-01)` | **`D2`** (`SOLICITAR_QA`) | `1 → 2 → 3` | `Resolved` | `8251011` (`T-02`, mención `Person`) | N/A (`[]` en `D2`) | [Abrir `#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | **PASS** |
| **Prueba 3B** | `TC-08` | `#33` | `E2` (`33:4`) | `OK / OK (Manual) / OK` | **`D1`** (`LISTA_PARA_QA`) | `3 → 4 → 5` | `Resolved` | `8251012` (`T-01`, mención `Person`) | `T-05` (`SIMULADO_SIN_WEBHOOK`) | [Abrir `#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | **PASS** |
| **Prueba 4** | `TC-12` | `#31` | Re-eval (`31:2`, `D1`) | Idempotencia detectada | `SIN_ACCION_DUPLICADA` | `3 → 3` (sin cambios) | `Resolved` | Sin duplicado (`CommentCount = 1`) | Omitido | [Abrir `#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | **PASS** |
| **Prueba 5** | `TC-20` / `AG-07` | `#3`, `#31`, `#32`, `#33` | `E4` (ejecución en vivo `dryRun: true`) | `testplan` → `403 TF400409` | **`FALLBACK_WIT`** (2 saltos + `Custom.FechaFinPruebas`) | Solo lectura | Sin mutaciones | N/A (`AG-07` no modifica WIT) | `DRY_RUN_OK` (reporte generado) | [Abrir `#3`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3) | **PASS** |

---

## 4. Detalle por Escenario (Fase 1 · `AG-00` a `AG-06`)

### 4.1 Prueba 1 — `TC-01` en `#31` (`D1 · LISTA_PARA_QA`)
- **Condiciones iniciales (`rev 1 → 2`):**
  - `System.Title`: `[TEST-AGENTE] Consulta y descarga de certificado de cobertura de póliza`
  - `System.State`: `Resolved`, `Microsoft.VSTS.Scheduling.StoryPoints`: `5`, `System.IterationPath`: `Stark log\Iteration 1`
  - `Custom.QAResponsable`: `Abner Antonio Aguilar Esquea` (`abner.aguilar@babelgroup.com`)
  - `Custom.EvidenciaPU`: `true`, `Custom.UrlEvidenciaPU`: `https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=101`
  - `Custom.FechaFinPruebas`: `2026-12-14T15:00:00Z`
- **Evaluación paralela:** `AG-02 (DoR)` = `OK` (4/4), `AG-03 (PU)` = `OK` (respaldo manual válido, `requiereRevisionHumana = true`), `AG-04 (QA)` = `OK`.
- **Decisión `AG-00`:** **`D1`** (`LISTA_PARA_QA`), `accionEstado: NINGUNA`, `claveIdempotencia: 31:2:LISTA:50335e2d-6fcb-41a9-a07d-8ec2368abe1d`.
- **Acciones en ADO (`AG-05`):** Se mantiene `Resolved` y se publica el comentario HTML `T-01` con ID **`8251009`** (`rev 2 → 3`), mención nativa `Person`, nota *"Evidencia PU manual: requiere revisión del QA"* y pie visible `— Agente QA Stark · Regla D1 · episodio 2 · corr 31:2`.
- **Payload `AG-06` simulado (`SIMULADO_SIN_WEBHOOK` · Tarjeta `T-05` al canal `"QA – Stark log"`):**

```json
{
  "estadoSimulacion": "SIMULADO_SIN_WEBHOOK",
  "canal": "TEAMS",
  "plantilla": "T-05",
  "destinatario": "Abner Antonio Aguilar Esquea",
  "destinatarioEmail": "abner.aguilar@babelgroup.com",
  "claveNotificacion": "31:2:LISTA:50335e2d-6fcb-41a9-a07d-8ec2368abe1d:T-05:abner.aguilar@babelgroup.com",
  "payload": {
    "type": "message",
    "attachments": [
      {
        "contentType": "application/vnd.microsoft.card.adaptive",
        "content": {
          "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
          "type": "AdaptiveCard",
          "version": "1.4",
          "body": [
            { "type": "TextBlock", "text": "Historia #31 lista para pruebas", "weight": "Bolder", "size": "Medium" },
            {
              "type": "FactSet",
              "facts": [
                { "title": "ID", "value": "#31" },
                { "title": "Título", "value": "[TEST-AGENTE] Consulta y descarga de certificado de cobertura de póliza" },
                { "title": "QA responsable", "value": "Abner Antonio Aguilar Esquea" },
                { "title": "Evidencia PU", "value": "Manual (https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=101) — requiere revisión humana" }
              ]
            },
            { "type": "TextBlock", "text": "— Agente QA Stark · Regla D1 · episodio 2 · corr 31:2", "isSubtle": true, "size": "Small" }
          ],
          "actions": [
            { "type": "Action.OpenUrl", "title": "Abrir en Azure DevOps", "url": "https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31" }
          ]
        }
      }
    ]
  }
}
```

### 4.2 Prueba 2 — `TC-02` en `#32` (`D3 · DEVOLVER_A_ACTIVE`)
- **Condiciones iniciales (`rev 1 → 2`):**
  - `System.Title`: `[TEST-AGENTE] Notificación de estatus de reclamación (sin evidencia PU)`
  - `System.State`: `Resolved`, `Microsoft.VSTS.Scheduling.StoryPoints`: `3`, `Custom.QAResponsable`: `Abner Antonio Aguilar Esquea`
  - `Custom.EvidenciaPU`: `false`, `Custom.UrlEvidenciaPU`: vacío, sin builds vinculados.
- **Evaluación paralela:** `AG-02 (DoR)` = `OK`, `AG-03 (PU)` = `KO` (**`PU-01`**), `AG-04 (QA)` = `OK`.
- **Decisión `AG-00`:** **`D3`** (`DEVOLVER_A_ACTIVE`), `claveIdempotencia: 32:2:DEVOLUCION`, desarrollador resuelto desde `System.AssignedTo`.
- **Acciones en ADO (`AG-05`, orden estricto):**
  1. `PATCH` con concurrencia optimista (`op: test`, `/rev = 2`) → `System.State = Active` (`rev 2 → 3`), sin forzar `System.Reason` (ADO asignó `"Acceptance tests fail"`).
  2. Publicación del comentario HTML `T-03` con ID **`8251010`** (`rev 3 → 4`), mención nativa `Person` al desarrollador, motivo `[PU-01]` y pie `— Agente QA Stark · Regla D3 · episodio 2 · corr 32:2`.
- **Payload `AG-06` simulado (`SIMULADO_SIN_WEBHOOK` · Tarjeta `T-04` al desarrollador):**

```json
{
  "estadoSimulacion": "SIMULADO_SIN_WEBHOOK",
  "canal": "TEAMS",
  "plantilla": "T-04",
  "destinatario": "Abner Antonio Aguilar Esquea",
  "destinatarioEmail": "abner.aguilar@babelgroup.com",
  "claveNotificacion": "32:2:DEVOLUCION:T-04:abner.aguilar@babelgroup.com",
  "payload": {
    "type": "message",
    "attachments": [
      {
        "contentType": "application/vnd.microsoft.card.adaptive",
        "content": {
          "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
          "type": "AdaptiveCard",
          "version": "1.4",
          "body": [
            { "type": "TextBlock", "text": "Historia #32 devuelta a desarrollo", "weight": "Bolder", "size": "Medium" },
            {
              "type": "FactSet",
              "facts": [
                { "title": "ID", "value": "#32" },
                { "title": "Título", "value": "[TEST-AGENTE] Notificación de estatus de reclamación (sin evidencia PU)" },
                { "title": "Regla", "value": "D3" },
                { "title": "Motivo", "value": "1. [PU-01] No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos \"Evidencia PU\" y \"URL evidencia PU\")." },
                { "title": "Acción requerida", "value": "Corrija los puntos indicados y vuelva a mover la historia a Resolved." }
              ]
            },
            { "type": "TextBlock", "text": "— Agente QA Stark · Regla D3 · episodio 2 · corr 32:2", "isSubtle": true, "size": "Small" }
          ],
          "actions": [
            { "type": "Action.OpenUrl", "title": "Abrir en Azure DevOps", "url": "https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32" }
          ]
        }
      }
    ]
  }
}
```

### 4.3 Prueba 3A — `TC-04` en `#33` (`D2 · SOLICITAR_QA`) y Prueba 3B — `TC-08` en `#33` (`E2 → D1`)
- **Parte A (`TC-04`, `rev 1 → 2`):**
  - `System.Title`: `[TEST-AGENTE] Descarga de carnet digital (sin QA asignado)`
  - `System.State`: `Resolved`, `StoryPoints`: `2`, `Custom.EvidenciaPU`: `true`, `Custom.UrlEvidenciaPU`: `https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=103`, `Custom.QAResponsable`: vacío, `Custom.FechaFinPruebas`: vacío.
  - Evaluación: `AG-02` = `OK`, `AG-03` = `OK` (manual), `AG-04` = `KO` (**`QA-01`**).
  - Decisión `AG-00`: **`D2`** (`SOLICITAR_QA`), `accionEstado: NINGUNA`, `claveIdempotencia: 33:2:FALTA_QA:0`.
  - Acción `AG-05`: mantiene `Resolved` y publica comentario `T-02` ID **`8251011`** (`rev 2 → 3`), pie `— Agente QA Stark · Regla D2 · episodio 2 · corr 33:2`. Sin tarjeta `AG-06` (`notificaciones: []`).
- **Parte B (`TC-08`, `rev 3 → 4`):**
  - Se asigna `Custom.QAResponsable = abner.aguilar@babelgroup.com` manteniendo `Resolved`.
  - `AG-01` clasifica el evento como **`E2`** (`camposCambiados: ["Custom.QAResponsable"]`, `corr: 33:4`).
  - `AG-00` revalida con `episodio = 2`, `revQA = 4`: `AG-02` = `OK`, `AG-03` = `OK`, `AG-04` = `OK` → **`D1`** (`LISTA_PARA_QA`), `claveIdempotencia: 33:2:LISTA:50335e2d-6fcb-41a9-a07d-8ec2368abe1d`.
  - `AG-05` publica comentario `T-01` ID **`8251012`** (`rev 4 → 5`), pie `— Agente QA Stark · Regla D1 · episodio 2 · corr 33:4`. Estado final: `Resolved`, `CommentCount = 2`.
- **Payload `AG-06` simulado (`SIMULADO_SIN_WEBHOOK` · Tarjeta `T-05` al canal `"QA – Stark log"`):**

```json
{
  "estadoSimulacion": "SIMULADO_SIN_WEBHOOK",
  "canal": "TEAMS",
  "plantilla": "T-05",
  "destinatario": "Abner Antonio Aguilar Esquea",
  "destinatarioEmail": "abner.aguilar@babelgroup.com",
  "claveNotificacion": "33:2:LISTA:50335e2d-6fcb-41a9-a07d-8ec2368abe1d:T-05:abner.aguilar@babelgroup.com",
  "payload": {
    "type": "message",
    "attachments": [
      {
        "contentType": "application/vnd.microsoft.card.adaptive",
        "content": {
          "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
          "type": "AdaptiveCard",
          "version": "1.4",
          "body": [
            { "type": "TextBlock", "text": "Historia #33 lista para pruebas", "weight": "Bolder", "size": "Medium" },
            {
              "type": "FactSet",
              "facts": [
                { "title": "ID", "value": "#33" },
                { "title": "Título", "value": "[TEST-AGENTE] Descarga de carnet digital (sin QA asignado)" },
                { "title": "QA responsable", "value": "Abner Antonio Aguilar Esquea" },
                { "title": "Evidencia PU", "value": "Manual (https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=103) — requiere revisión humana" }
              ]
            },
            { "type": "TextBlock", "text": "— Agente QA Stark · Regla D1 · episodio 2 · corr 33:4", "isSubtle": true, "size": "Small" }
          ],
          "actions": [
            { "type": "Action.OpenUrl", "title": "Abrir en Azure DevOps", "url": "https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33" }
          ]
        }
      }
    ]
  }
}
```

### 4.4 Prueba 4 — `TC-12` (Idempotencia) en `#31`
- Al re-evaluar `#31` para `episodio = 2` / `regla = D1` (`claveIdempotencia = 31:2:LISTA:50335e2d-6fcb-41a9-a07d-8ec2368abe1d`), la consulta de comentarios devolvió `totalCount = 1` con el comentario `8251009` conteniendo el marcador visible `Regla D1 · episodio 2`.
- `AG-00` / `AG-05` retornaron **`SIN_ACCION_DUPLICADA`**: no se creó ningún comentario adicional (`CommentCount` se mantuvo en `1`, `rev` se mantuvo en `3`) y se omitió `AG-06`.

---

## 5. Salida Real del Reporte Semanal en Vivo (`AG-07` · Modo `FALLBACK_WIT`)

### 5.1 Verificación de conmutación automática a `FALLBACK_WIT`

Al invocar `testplan` (`list_plans` sobre `Stark log`), Azure DevOps respondió:

```text
HTTP 403 Forbidden
TF400409: You do not have licensing rights to access this feature: Web-based Test Execution
(Microsoft.TeamFoundation.Server.Core.MissingLicenseException)
```

Conforme a la regla de degradación controlada de `qa-reportero-semanal`, `AG-07` activó automáticamente **`modoEjecutado = "FALLBACK_WIT"`** y ejecutó la consulta WIQL sobre `@CurrentIteration` (`Stark log\Iteration 1`) junto con la expansión de relaciones (`$expand=All`).

### 5.2 Inventario real de `User Stories` en `Stark log\Iteration 1` (`asOf: 2026-12-14T07:47:25.817Z`)

| ID | Título | Estado | Relación Test Cases (1 / 2 saltos) | `Custom.FechaFinPruebas` | `¿Tiene fecha fin de pruebas?` | Evaluación `AG-07` (`FALLBACK_WIT`) |
|---|---|---|---|---|---|---|
| [`#3`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3) | Inicio de sesión de usuarios | `Active` (`rev 4`) | **2 saltos resueltos:** `#3 → Task #5 → 25 Test Cases (#6..#30)` (`State: Ready`, `Reason: Completed`, `ChangedBy: Abner Antonio Aguilar Esquea`, `2026-06-02`) | `null` | **No** | Incluida en trazabilidad `FALLBACK_WIT` por relación a 2 saltos (`25` Test Cases en `Reason: Completed`); se advierte que el `StateChangeDate` (`2026-06-02`) es previo al inicio del sprint (`2026-12-08`) y `Task #5` sigue en `New`. |
| [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | [TEST-AGENTE] Consulta y descarga de certificado de cobertura de póliza | `Resolved` (`rev 3`) | `0` Test Cases / Tasks vinculados | `2026-12-14T15:00:00Z` | **Sí** | Lista para QA (`D1`); `Custom.FechaFinPruebas` poblado y verificado (`Sí`). Sin ejecuciones registradas todavía. |
| [`#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32) | [TEST-AGENTE] Notificación de estatus de reclamación (sin evidencia PU) | `Active` (`rev 4`) | `0` Test Cases / Tasks vinculados | `null` | **No** | **Excluida** del reporte de QA (devuelta a desarrollo por `D3` / `PU-01`). |
| [`#33`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | [TEST-AGENTE] Descarga de carnet digital (sin QA asignado) | `Resolved` (`rev 5`) | `0` Test Cases / Tasks vinculados | `null` | **No** | Lista para QA (`D1` tras `E2`); `Custom.FechaFinPruebas` vacío verificado (`No`). Sin ejecuciones registradas todavía. |

### 5.3 Reporte semanal generado en vivo (`dryRun: true`)

> **Asunto:** `[Reporte Semanal QA] Stark log · Iteration 1 · Corte 14/12/2026 03:47 AST (Ejecución bajo demanda)`  
> **Aviso de modo degradado:** `MODO FALLBACK_WIT ACTIVO` — Azure Test Plans devolvió `HTTP 403 TF400409` (*MissingLicenseException*). La atribución se resuelve desde relaciones WIT a 2 saltos e historial (`System.ChangedBy` / `Custom.QAResponsable`), excluyendo cuentas de servicio.

#### Detalle por analista ejecutor

**Analista ejecutor:** `Abner Antonio Aguilar Esquea` (`abner.aguilar@babelgroup.com`)

| ID | Título | Enlace | Estado ADO | ¿Tiene fecha fin de pruebas? | Fecha fin de pruebas | Evidencia / Nota `FALLBACK_WIT` |
|---|---|---|---|---|---|---|
| `#3` | Inicio de sesión de usuarios | [https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3) | `Active` | **No** | — | 2 saltos: `#3 → Task #5 → #6..#30` (25 Test Cases `Ready / Completed` por `Abner Antonio Aguilar Esquea` el `2026-06-02`; nota: anteriores al inicio del sprint `2026-12-08`). |
| `#31` | [TEST-AGENTE] Consulta y descarga de certificado de cobertura de póliza | [https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) | `Resolved` | **Sí** | `2026-12-14T15:00:00Z` | Ingresada a QA (`D1`, rev 3); `Custom.FechaFinPruebas` poblado (`Sí`). Sin Test Cases vinculados aún. |
| `#33` | [TEST-AGENTE] Descarga de carnet digital (sin QA asignado) | [https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/33) | `Resolved` | **No** | — | Ingresada a QA (`D1` tras `E2`, rev 5); `Custom.FechaFinPruebas` vacío (`No`). Sin Test Cases vinculados aún. |

> **Excluidas del reporte de QA (`1`):** [`#32`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/32) (*Notificación de estatus de reclamación (sin evidencia PU)*) — en estado `Active` tras devolución automática `D3` (`PU-01`).

#### Tabla de consistencia de totales

| Métrica | Valor |
|---|---|
| Total historias en `Stark log\Iteration 1` (`State <> Removed`) | **4** (`#3`, `#31`, `#32`, `#33`) |
| Historias excluidas (devueltas a desarrollo / fuera de QA) | **1** (`#32`) |
| Subtotal participaciones por analista (cobertura QA `FALLBACK_WIT`) | **3** (`Abner Antonio Aguilar Esquea`: `#3`, `#31`, `#33`) |
| Ajuste por co-ejecución | **0** |
| **Total historias únicas reportadas** (`Subtotal - Ajuste`) | **3** (`1` con Test Cases a 2 saltos: `#3`; `2` `Resolved` listas para QA: `#31`, `#33`) |
| Historias con fecha fin de pruebas = **Sí** | **1** (`33.3 %` — `#31`) |
| Historias con fecha fin de pruebas = **No** | **2** (`66.7 %` — `#3`, `#33`) |
| Analistas humanos con actividad | **1** (`Abner Antonio Aguilar Esquea`) |

> *— Agente QA Stark (AG-07) · Ejecución en vivo `TC-20` (`dryRun: true`) · RunId: `rep-20261214-0347-AST` · Corte: `2026-12-14T03:47:25-04:00` (`2026-12-14T07:47:25Z`) · Fuente: `FALLBACK_WIT` (HTTP 403 `TF400409` en Test Plans).*

---

## 6. Hallazgos Reales de la Ejecución en Vivo

1. **Sanitización de comentarios HTML ocultos (`<!-- ... -->`) por Azure DevOps:**
   - Al publicar comentarios mediante `POST /comments`, Azure DevOps elimina silenciosamente cualquier marcador HTML oculto (`<!-- qa-agent-key:... -->`) durante su sanitización server-side.
   - Sin embargo, preserva intactos tanto el enlace de mención nativa (`data-vss-mention="version:2.0,{guid}"`, resolviendo automáticamente `mentions[].artifactType = "Person"`) como el **pie visible de trazabilidad** (`— Agente QA Stark · Regla {Dn} · episodio {episodio} · corr {id}:{rev}`).
   - **Impacto validado (`TC-12` PASS):** La estrategia de idempotencia defensiva de `AG-00` y `AG-05` —combinando Azure Table Storage como almacén principal y la inspección del pie visible en los comentarios existentes— funciona de manera determinista en Azure DevOps real.

2. **Restricción de permisos para creación de Tags (`HTTP 403 TF401289`):**
   - La identidad de pruebas no posee permiso para crear nuevas definiciones de tags en el proyecto (`test-agente-qa`, `UT-OK`).
   - **Impacto:** Nulo para el agente. Las reglas deterministas (`AG-02`, `AG-03`, `AG-04`) se apoyan en campos estructurados del proceso `QAAsing` (`Custom.QAResponsable`, `Custom.EvidenciaPU`, `Custom.UrlEvidenciaPU`, `Custom.FechaFinPruebas`) y no dependen de tags libres.

3. **Ausencia de licencia de Azure Test Plans (`HTTP 403 TF400409` — *MissingLicenseException*):**
   - Confirmada en vivo al consultar `testplan` (`list_plans`).
   - **Impacto:** `AG-07` conmutó automáticamente a **`FALLBACK_WIT`** y resolvió exitosamente la jerarquía a **2 saltos** (`#3 → Task #5 → #6..#30`) y el campo `Custom.FechaFinPruebas`. Para operar en modo principal `TEST_PLANS` con atribución nativa `TestCaseResult.runBy` en producción, la cuenta de servicio `svc-agente-qa` deberá contar con acceso de lectura a Test Results / licencia **Basic + Test Plans** (o habilitar el campo `Custom.QAEjecutor` si se mantiene el modo `FALLBACK_WIT`).

---

## 8. Matriz completa de validación en vivo con estados `Desarrollo` y `Pendiente QA` (`#34`–`#43`)

Tras configurar el proceso heredado `QAAsing` con los estados personalizados **`Desarrollo`** (`ADO_STATE_DEV_RETURN`) y **`Pendiente QA`** (`ADO_STATE_QA_READY`), se ejecutó una segunda batería en vivo sobre `stark123 / Stark log` (`Stark log\Iteration 1`, 14 de diciembre de 2026, `08:30–08:33 UTC` / `04:30–04:33 AST`) cubriendo las **10 historias adicionales (`#34`–`#43`)** y todas las reglas de decisión **`D1`–`D8`**, sincronización de `System.AssignedTo`, idempotencia, ciclo de reingreso `D3 → corrección → D1` y el caso borde `IGN-NO-RESOLVED`.

### 8.1 Tabla de resultados en vivo (`#34`–`#43` — 10 / 10 PASS)

| # | Historia | Título | Escenario / Cobertura | Regla / Clasificación | Revisiones (`rev`) | Estado final ADO | `System.AssignedTo` final | `Custom.QAResponsable` final | `commentId` | Enlace directo | Resultado |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **1** | `#34` | Consulta de historial de pagos de prima en Portal de Asegurados | `D1` + Sync `AssignedTo` + Idempotencia (`SIN_ACCION_DUPLICADA`, `FechaFinPruebas=Sí`) | **`D1`** (`LISTA_PARA_QA`) | `3 → 5` | `Pendiente QA` | `abner.aguilar@babelgroup.com` | `abner.aguilar@babelgroup.com` | `8251202` | [Abrir `#34`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/34) | **PASS** |
| **2** | `#35` | Actualización de beneficiarios de póliza de vida | `D2` (Falta QA — `QA-01`) | **`D2`** (`SOLICITAR_QA`) | `3 → 4` | `Pendiente QA` | `(vacío)` | `(vacío)` | `8251203` | [Abrir `#35`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/35) | **PASS** |
| **3** | `#36` | Solicitud de reembolso médico ambulatorio en línea | `D3` (Falta evidencia PU — `PU-01`) | **`D3`** (`DEVOLVER_A_ACTIVE`) | `3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `abner.aguilar@babelgroup.com` | `8251204` | [Abrir `#36`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/36) | **PASS** |
| **4** | `#37` | Notificación push de vencimiento de póliza de vehículo | `D4` (Falta PU + Falta QA — `PU-01` + obs. `QA-01`) | **`D4`** (`DEVOLVER_A_ACTIVE`) | `3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `(vacío)` | `8251205` | [Abrir `#37`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/37) | **PASS** |
| **5** | `#38` | Descarga de estado de cuenta anual en PDF | `D5` (Falta DoR — `DOR-01` + `DOR-02`) | **`D5`** (`DEVOLVER_A_ACTIVE`) | `3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `abner.aguilar@babelgroup.com` | `8251206` | [Abrir `#38`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/38) | **PASS** |
| **6** | `#39` | Consulta de red de centros médicos afiliados por provincia | `D6` (Falta DoR + Falta QA — `DOR-01` + obs. `QA-01`) | **`D6`** (`DEVOLVER_A_ACTIVE`) | `2 → 3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `(vacío)` | `8251207` | [Abrir `#39`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/39) | **PASS** |
| **7** | `#40` | Preautorización de estudios diagnósticos desde app móvil | `D7` + `PU-04` (`DOR-02` + evidencia manual incompleta `PU-04`) | **`D7`** (`DEVOLVER_A_ACTIVE`) | `2 → 3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `abner.aguilar@babelgroup.com` | `8251208` | [Abrir `#40`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/40) | **PASS** |
| **8** | `#41` | Cotizador rápido de seguro de viaje internacional | `D8` (`DOR-01` + `PU-01` + obs. `QA-01`) | **`D8`** (`DEVOLVER_A_ACTIVE`) | `2 → 3 → 5` | `Desarrollo` | `abner.aguilar@babelgroup.com` | `(vacío)` | `8251209` | [Abrir `#41`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/41) | **PASS** |
| **9** | `#42` | Registro de dependiente adicional en póliza de salud | Ciclo `D3 → corrección PU → D1` + Sync `AssignedTo` (`FechaFinPruebas=No`) | **`D3 → D1`** | `2 → 3 → 4 → 6 → 7 → 9` | `Pendiente QA` | `abner.aguilar@babelgroup.com` | `abner.aguilar@babelgroup.com` | `8251210`, `8251211` | [Abrir `#42`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/42) | **PASS** |
| **10** | `#43` | Validación de cobertura dental preventiva en portal web | Caso borde `IGN-NO-RESOLVED` (cambio `Custom.QAResponsable` en estado `Desarrollo`) | **`E2 → IGN-NO-RESOLVED`** | `2 → 3` (sin mutaciones) | `Desarrollo` | `(vacío)` | `abner.aguilar@babelgroup.com` | `—` (`0`) | [Abrir `#43`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/43) | **PASS** |

- **Verificaciones adicionales confirmadas:**
  - En **`#34`** (`D1`), `AG-04` detectó `requiereSincronizarAssignedTo = true`, `AG-05` sincronizó `System.AssignedTo = abner.aguilar@babelgroup.com` con `op: test` sobre `/rev`, y la re-evaluación inmediata retornó `SIN_ACCION_DUPLICADA` (`totalCount = 1`, pie detectado `Regla D1 · episodio 3`).
  - En **`#42`**, tras la devolución inicial `D3` (`PU-01`, `commentId = 8251210`, `rev 3 → 4`), se completó la evidencia PU manual, reingresó a `Pendiente QA` (`rev 7`) y fue aprobada por `D1` (`commentId = 8251211`, sincronizando `System.AssignedTo`), manteniendo `Custom.FechaFinPruebas` vacío (`No`).
  - En **`#43`**, `AG-01` clasificó el cambio de `Custom.QAResponsable` como `E2`, y `AG-00` lo descartó deterministamente con **`IGN-NO-RESOLVED`** al comprobar `System.State = Desarrollo` (`0` comentarios publicados).

### 8.2 Regeneración en vivo del reporte semanal HTML (`node scripts/generar-reporte-semanal.mjs`)

Al finalizar la matriz `#34`–`#43`, se ejecutó en vivo `node scripts/generar-reporte-semanal.mjs` (código de salida `0`), actualizando [`docs/reporte-semanal-sprint.html`](reporte-semanal-sprint.html):

| Parámetro / Métrica | Valor verificado en vivo |
|---|---|
| **Proyecto / Sprint actual** | `Stark log` · `Stark log\Iteration 1` (`08/12/2026 - 20/12/2026`) |
| **Corte (AST)** | `14/12/2026 04:33:07 AST` |
| **Modo operativo** | `FALLBACK_WIT` (API Test Plans respondió `HTTP 200` con `0` planes y `0` ejecuciones manuales en la ventana — conmutación automática a `FALLBACK_WIT`) |
| **Estados del proceso** | `QA = Pendiente QA` \| `Desarrollo = Desarrollo` |
| **Historias evaluadas en el sprint** | **14 totales** · **4 incluidas** · **10 excluidas** |
| **Historias incluidas (`4`)** | `Abner Antonio Aguilar Esquea`: [`#3`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3) (`No`), [`#31`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/31) (`Sí`), [`#34`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/34) (`Sí`), [`#42`](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/42) (`No`) |
| **Historias excluidas (`10`)** | `#32`, `#36`, `#37`, `#38`, `#39`, `#40`, `#41`, `#43` (`Desarrollo` sin Test Cases vinculados); `#33`, `#35` (`Pendiente QA` sin QA asignado en `Custom.QAResponsable` / `System.AssignedTo`) |
| **Fecha fin de pruebas** | `Sí = 2 (50 %)` · `No = 2 (50 %)` |
| **Analistas activos / Co-ejecuciones** | `1` (`Abner Antonio Aguilar Esquea`) · `co-ejecuciones: 0` |
| **Hash `SHA-256` de auditoría** | `554f62edd8caaceaf1b5ba08ca7d09a74cc74cf896c03476f6aff4e362b9ef01` |
| **Control de calidad HTML** | `0` términos prohibidos (`ejemplo`/`entregable`/`ficticio`/`TC-0`/`simulado`) y `0` secretos |

---

## 9. Validación End-to-End 100 % automatizada en la nube (Azure Pipelines + Service Hooks sobre `#44`)

Tras desplegar la automatización **100 % nativa dentro de Azure DevOps** (`azure-pipelines-evaluar.yml` conectado al Incoming Webhook `QaPendienteHook` + Service Hooks en `Stark log`, autenticando con `$(System.AccessToken)` sin PC local ni PAT), se ejecutó una prueba End-to-End completa operando únicamente desde el tablero web de Azure DevOps sobre la User Story **`#44`**.

### 9.1 Datos reales finales de la User Story `#44`

| Campo / Atributo | Valor final verificado en `Stark log` |
|---|---|
| **ID / Enlace directo** | [**`#44`**](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/44) (`https://stark123.visualstudio.com/Stark%20log/_workitems/edit/44`) |
| **Título** | *Exportación de registros de auditoría en formato CSV* |
| **Estado final / Revisión** | **`Pendiente QA`** · **`rev 10`** (`2026-12-14T09:48:53.483Z` / `05:48:53 AST`) |
| **Iteración / Story Points** | `Stark log\Iteration 1` · `3` |
| **`System.AssignedTo` final** | `Abner Antonio Aguilar Esquea` (`abner.aguilar@babelgroup.com`) *(sincronizado automáticamente desde `Abner Aguilar` al aprobar `D1`)* |
| **`Custom.QAResponsable`** | `Abner Antonio Aguilar Esquea` (`abner.aguilar@babelgroup.com`) |
| **`Custom.EvidenciaPU`** | `true` |
| **`Custom.UrlEvidenciaPU`** | `https://stark123.visualstudio.com/Stark%20log/_build/results?buildId=301` |
| **`Custom.FechaFinPruebas`** | *(vacío / `null`)* |
| **Última modificación (`ChangedBy`)** | `Project Collection Build Service (Stark123)` |
| **Total comentarios (`CommentCount`)** | **`3`** (todos publicados automáticamente por el pipeline) |

### 9.2 Builds ejecutados automáticamente en Azure Pipelines (`azure-pipelines-evaluar.yml`)

Pipeline: `Msnloco247.evHumanoQA (2)` (`definitionId: 2`) · Trigger: `IncomingWebHook` (`QaPendienteHook`) · Rama: `refs/heads/main`.

| Build | Número | Ventana UTC (14/12/2026) | Resultado | Disparador (`workitem.updated`) | Acción ejecutada por el motor (`AG-01`–`AG-05`) |
|---|---|---|---|---|---|
| **`#1`** | `20261214.1` | `09:34:33Z` | **Succeeded** | Botón **Test** de Service Hooks (`Bug #5` sintético, `State: Approved`) | Verificó conectividad `Service Hook → QaPendienteHook → Pipeline`; descartado limpiamente sin mutaciones. |
| **`#2`** | `20261214.2` | `09:41:32Z → 09:42:28Z` | **Succeeded** | `#44` (`rev 2`): `New → Pendiente QA` por `Abner Aguilar` (iteración raíz `Stark log`, sin PU) | **`D7`** (`DOR-03` + `PU-01`): devolvió `#44` a **`Desarrollo`** (`rev 2 → 3`) y publicó comentario **`8251240`** (`T-03`). |
| **`#3`** | `20261214.3` | `09:42:23Z → 09:42:55Z` | **Succeeded** | `#44` (`rev 3`): `Pendiente QA → Desarrollo` por `Project Collection Build Service (Stark123)` | **Control anti-bucle (`IGN-NO-RESOLVED`):** descartado sin mutaciones ni comentarios duplicados. |
| **`#4`** | `20261214.4` | `09:43:17Z → 09:47:47Z` | **Succeeded** | `#44` (`rev 5`): `Desarrollo → Pendiente QA` tras corregir iteración a `Iteration 1` (aún sin PU) | **`D3`** (`PU-01`): devolvió `#44` a **`Desarrollo`** (`rev 5 → 6`) y publicó comentario **`8251242`** (`T-03`). |
| **`#5`** | `20261214.5` | `09:47:51Z → 09:48:11Z` | **Succeeded** | `#44` (`rev 6`): `Pendiente QA → Desarrollo` por `Project Collection Build Service (Stark123)` | **Control anti-bucle (`IGN-NO-RESOLVED`):** descartado limpiamente sin bucle infinito. |
| **`#6`** | `20261214.6` | `09:48:37Z → 09:48:57Z` | **Succeeded** | `#44` (`rev 8`): `Desarrollo → Pendiente QA` tras completar `Custom.EvidenciaPU = true` y URL | **`D1`** (`LISTA_PARA_QA`): mantuvo **`Pendiente QA`**, sincronizó **`System.AssignedTo`** a `Abner Antonio Aguilar Esquea` (`rev 8 → 9`) y publicó comentario **`8251243`** (`T-01`, `rev 9 → 10`). |

> *Nota sobre `azure-pipelines-reporte.yml`:* quedó configurado en el repositorio para ejecutarse automáticamente todos los lunes a las `08:00 AST` (`0 12 * * 1` UTC) o bajo demanda publicando el artefacto `reporte-semanal-sprint` (sin corridas registradas todavía a la fecha de este corte).

### 9.3 Evidencia real de comentarios publicados por `Project Collection Build Service (Stark123)`

| `commentId` | Fecha UTC / AST | Autor en ADO | Plantilla / Regla / Trazabilidad | Mención resuelta (`Person`) | Resumen del comentario publicado |
|---|---|---|---|---|---|
| **`8251240`** | `2026-12-14T09:42:16Z` (`05:42:16 AST`) | `Project Collection Build Service (Stark123)` | `T-03` · **`Regla D7 · episodio 2 · corr 44:3`** | `@Abner Aguilar` | Historia `#44` devuelta de `Pendiente QA` a `Desarrollo` por **`[DOR-03]`** (iteración `Stark log` fuera de `Iteration 1`) y **`[PU-01]`** (sin evidencia PU). |
| **`8251242`** | `2026-12-14T09:47:44Z` (`05:47:44 AST`) | `Project Collection Build Service (Stark123)` | `T-03` · **`Regla D3 · episodio 5 · corr 44:6`** | `@Abner Aguilar` | Historia `#44` devuelta de `Pendiente QA` a `Desarrollo` únicamente por **`[PU-01]`** tras haberse corregido la iteración. |
| **`8251243`** | `2026-12-14T09:48:53Z` (`05:48:53 AST`) | `Project Collection Build Service (Stark123)` | `T-01` · **`Regla D1 · episodio 8 · corr 44:9`** | `@Abner Antonio Aguilar Esquea` | Historia `#44` aprobada y lista para pruebas en **`Pendiente QA`** (`DoR 4/4`, evidencia manual `buildId=301`, aviso de revisión humana y `System.AssignedTo` sincronizado al QA responsable). |
