# 05 · Reporte semanal de pruebas ejecutadas (Entregable 3)

> Diseño operativo, ejemplo de salida, consultas de referencia y procedimiento de verificación del **Reportero Semanal (`AG-07`, `qa-reportero-semanal`)** para Aseguramiento Calidad TIC — Humano Seguros.
> Organización `stark123`, proyecto `Stark log`. Proceso verificado: **Agile** (calibrado con diagnóstico en vivo: Test Plans devuelve `HTTP 403 TF400409` y los `Test Cases` se enlazan vía `Child Task`, ver §4.4 y [06-supuestos.md](./06-supuestos.md)).
> Zona horaria de referencia: **America/Santo_Domingo (AST, UTC-4, sin horario de verano)**.

---

## 1. Definición operativa

| Parámetro | Definición | Referencia / Supuesto |
|---|---|---|
| **Disparador (`E4`)** | Timer Azure Function, NCRONTAB `0 15 21 * * Fri` (viernes **17:15:00 AST** / 21:15:00 UTC) | `02-flujo-del-agente.md §2` |
| **Ventana de corte** | Desde el inicio del sprint actual (`startDate` 00:00:00 AST) hasta el viernes de la semana en curso a las **17:00:00 AST** (21:00:00 UTC). El margen de 15 min (17:00 → 17:15) absorbe la latencia de replicación de Test Results / Analytics | S-14 |
| **Fuentes de datos** | 1) **ADO Work Items** (WIQL + `workitemsbatch` con `$expand=relations`), 2) **ADO Test Management REST API** (Test Plans, Test Points, Test Runs y Test Results) y 3) **Analytics OData** (opcional para grandes volúmenes) | `(a validar en Stark log)` |
| **Definición de "historia con pruebas registradas"** | `User Story` perteneciente a la iteración actual (`System.IterationPath = current`) que tiene al menos un `Test Case` enlazado por `Microsoft.VSTS.Common.TestedBy-Forward` **y** al menos un `Test Result` con `state == "Completed"`, `outcome ∈ {Passed, Failed, Blocked}` y `completedDate` dentro de la ventana de corte. Se excluyen Test Cases solo creados (`NotExecuted` / `None`) o en curso sin resultado | S-16 `(a validar en Stark log)` |
| **Atribución de analista** | Agrupación estricta por **`runBy`** del `Test Result` (identidad que ejecutó la prueba en Test Plans), **no** por `System.AssignedTo` ni por `Custom.QAResponsable` | Requisito clave (§5) |
| **Columna `¿Tiene fecha fin de pruebas?`** | **`Sí`** si el campo `Custom.FechaFinPruebas` contiene una fecha válida no nula; **`No`** si está vacío/nulo | S-17 `(a validar en Stark log)` |
| **Destinatario y canal** | Correo electrónico vía Microsoft Graph `sendMail` al Supervisor QA (*Mariela Santana*, configurable) | `AG-07` |

### Flujo de generación (`AG-07`)

```mermaid
flowchart LR
    A["Timer E4: Viernes 17:15 AST"] --> B["Consultar iteración actual y calcular corte 17:00:00 AST"]
    B --> C["WIQL: User Stories del sprint actual con relaciones Tested By"]
    C --> D["Test Results / Test Points API: resultados Completed en ventana de corte"]
    D --> E["Cruzar TestCaseId → UserStoryId y extraer runBy + Custom.FechaFinPruebas"]
    E --> F["Agrupar por analista ejecutor runBy y calcular totales únicos"]
    F --> G["Renderizar correo HTML y enviar vía Graph sendMail al Supervisor QA"]
    G --> H["Registrar auditoría y hash del corte en Table Storage"]
```

---

## 2. Ejemplo completo del reporte semanal

> Escenario ficticio realista de **Humano Seguros** — Proyecto `Stark log`, **Sprint 24** (`07/12/2026` al `18/12/2026`), corte semanal del viernes **11/12/2026 a las 17:00:00 AST**.
> Incluye 2 analistas ejecutores (**Ana Rodríguez** y **Carlos Peña**) y **5 historias únicas** (incluyendo `#1042`), con mezcla de `"Sí"` y `"No"` en fecha fin de pruebas y un caso de co-ejecución (`#1048`) para evidenciar la consistencia de totales.

### 2.1 Vista previa del correo enviado al supervisor

```text
De:       Agente QA Stark <svc-agente-qa@humano.com.do>
Para:     Mariela Santana <mariela.santana@humano.com.do> (Supervisor QA)
CC:       Laura Méndez <laura.mendez@humano.com.do> (QA Lead)
Asunto:   [Reporte Semanal QA] Stark log · Sprint 24 · Corte 11/12/2026 17:00 AST
Fecha:    Viernes, 11 de diciembre de 2026, 17:15 AST
```

---

#### Encabezado y resumen ejecutivo

**Reporte semanal de pruebas ejecutadas — Aseguramiento Calidad TIC (Humano Seguros)**

- **Proyecto:** `Stark log` (`stark123`)
- **Sprint evaluado:** `Stark log\Sprint 24` (`07/12/2026` – `18/12/2026`)
- **Ventana de corte:** `07/12/2026 00:00:00 AST` a `11/12/2026 17:00:00 AST`
- **Criterio de agrupación:** Analista ejecutor real de las pruebas (`runBy` en Test Results)

| Métrica del corte | Valor |
|---|---|
| Total de historias únicas con pruebas ejecutadas | **5** |
| Historias con fecha fin de pruebas (`Sí`) | **3** (60%) |
| Historias sin fecha fin de pruebas (`No`) | **2** (40%) |
| Analistas QA con ejecuciones registradas | **2** |
| Historias co-ejecutadas por más de un analista | **1** (`#1048`) |

---

#### Detalle por analista ejecutor

##### 1. Analista ejecutor: **Ana Rodríguez** (`3` historias con ejecuciones)

| ID | Título de la historia | Estado actual | ¿Tiene fecha fin de pruebas? | Fecha fin (`Custom.FechaFinPruebas`) | Nota |
|---|---|---|---|---|---|
| [#1042](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1042) | Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados | `Closed` | **Sí** | `10/12/2026` | — |
| [#1045](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1045) | Registro de reclamación de reembolso ambulatorio con carga de facturas | `Resolved` | **No** | *Sin fecha* | — |
| [#1048](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1048) | Validación de elegibilidad y copago en red de prestadores (ARS) | `Resolved` | **Sí** | `11/12/2026` | Co-ejecutada con Carlos Peña |

##### 2. Analista ejecutor: **Carlos Peña** (`3` historias con ejecuciones)

| ID | Título de la historia | Estado actual | ¿Tiene fecha fin de pruebas? | Fecha fin (`Custom.FechaFinPruebas`) | Nota |
|---|---|---|---|---|---|
| [#1048](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1048) | Validación de elegibilidad y copago en red de prestadores (ARS) | `Resolved` | **Sí** | `11/12/2026` | Co-ejecutada con Ana Rodríguez |
| [#1051](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1051) | Notificación SMS y correo de renovación próxima de póliza de auto | `Resolved` | **No** | *Sin fecha* | QA asignado: Ana Rodríguez (ejecutada por cobertura) |
| [#1054](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1054) | Exportación de reporte de autorizaciones médicas aprobadas a Excel | `Closed` | **Sí** | `09/12/2026` | — |

---

#### Tabla de consistencia de totales

| Analista ejecutor | Historias en su sección | Con fecha fin (`Sí`) | Sin fecha fin (`No`) |
|---|---|---|---|
| Ana Rodríguez | 3 | 2 | 1 |
| Carlos Peña | 3 | 2 | 1 |
| **Subtotal participaciones** | **6** | **4** | **2** |
| **Ajuste por historias co-ejecutadas** (`#1048`) | **-1** | **-1** | **0** |
| **Total historias únicas del sprint** | **5** | **3** | **2** |

#### Pie de auditoría

```text
— Agente QA Stark (AG-07) · Ejecución semanal E4 · RunId: rep-20261211-1715-AST
  Corte exacto: 2026-12-11T17:00:00-04:00 (2026-12-11T21:00:00Z) · Fuente: ADO Test Results API v7.1
  Proyecto: stark123/Stark log · Iteración: Stark log\Sprint 24
```

---

## 3. Consultas técnicas de referencia

> Las siguientes consultas muestran el camino principal sobre **Azure Test Plans / Test Results** (requiere licencia *Basic + Test Plans*). Para entornos sin dicha licencia —como el estado actual de `Stark log` (`TF400409`)— véase el modo degradado en **§4.4**.

### Paso 1 · Obtener la iteración actual del equipo

```http
GET https://dev.azure.com/stark123/Stark%20log/_apis/work/teamsettings/iterations?$timeframe=current&api-version=7.1
```

De la respuesta se extraen: `path` (ej. `Stark log\Sprint 24`) y `attributes.startDate` (inicio de ventana de corte).

### Paso 2 · WIQL para obtener las `User Story` del sprint actual

```http
POST https://dev.azure.com/stark123/Stark%20log/_apis/wit/wiql?api-version=7.1
Content-Type: application/json

{
  "query": "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = 'Stark log' AND [System.WorkItemType] = 'User Story' AND [System.IterationPath] = 'Stark log\\Sprint 24' AND [System.State] <> 'Removed' ORDER BY [System.Id] ASC"
}
```

### Paso 3 · Leer campos y relaciones `Tested By` en lote

```http
POST https://dev.azure.com/stark123/Stark%20log/_apis/wit/workitemsbatch?api-version=7.1
Content-Type: application/json

{
  "ids": [1042, 1045, 1048, 1051, 1054],
  "$expand": "Relations"
}
```

Por cada historia se lee: `System.Title`, `System.State`, `Custom.FechaFinPruebas`, `Custom.QAResponsable` y los IDs de `Test Case` cuya relación tenga `rel == "Microsoft.VSTS.Common.TestedBy-Forward"`.

### Paso 4 · Consultar ejecuciones (`Test Runs` y `Test Results`) en la ventana de corte

```http
GET https://dev.azure.com/stark123/Stark%20log/_apis/test/runs?minLastUpdatedDate=2026-12-07T04:00:00Z&maxLastUpdatedDate=2026-12-11T21:00:00Z&includeRunDetails=true&api-version=7.1
```

Para cada `runId` (manual o asociado a Test Plans), se consultan los resultados individuales:

```http
GET https://dev.azure.com/stark123/Stark%20log/_apis/test/Runs/{runId}/results?detailsToInclude=WorkItems&api-version=7.1
```

Campos críticos extraídos de cada `TestCaseResult`:
- `testCase.id` → se cruza con el mapa `TestCaseId → UserStoryId` del Paso 3.
- `runBy.id` y `runBy.displayName` → **analista ejecutor real**.
- `outcome` → filtrar por `Passed`, `Failed`, `Blocked`.
- `completedDate` → validar `startDate <= completedDate <= corteUTC (2026-12-11T21:00:00Z)`.

### Alternativa de alto volumen · Analytics OData (si `Stark log` tiene miles de resultados)

```http
GET https://analytics.dev.azure.com/stark123/Stark%20log/_odata/v3.0-preview/TestResults
  ?$filter=CompletedDate ge 2026-12-07T04:00:00Z and CompletedDate le 2026-12-11T21:00:00Z and (Outcome eq 'Passed' or Outcome eq 'Failed' or Outcome eq 'Blocked')
  &$select=TestResultSK,Outcome,CompletedDate,RunByUserSK
  &$expand=Test($select=TestCaseId),RunByUser($select=UserName,UserEmail)
```

> [!NOTE]
> La API de Test Results es preferente en tiempo real porque no depende del retraso de indexación de Analytics; Analytics OData es la alternativa recomendada si el volumen supera 10,000 resultados por sprint `(a validar en Stark log)`.

---

## 4. Cómo verificar que cada historia se atribuye al analista que ejecutó las pruebas

### 4.1 Diferencia crítica entre los tres campos de identidad en Azure DevOps

Un error frecuente en reportes de QA es agrupar por el campo equivocado del work item. En Azure DevOps existen **tres identidades distintas** con significados diferentes:

| Campo / Propiedad | Dónde vive | Qué representa | ¿Usar para agrupar el reporte semanal? |
|---|---|---|---|
| `System.AssignedTo` | Work Item (`User Story`) | Persona actualmente asignada al ítem (usualmente el **desarrollador** en `Active`/`Resolved`) | **NO** — atribuiría pruebas al desarrollador |
| `Custom.QAResponsable` | Work Item (`User Story`) | Analista QA **planificado / responsable** del seguimiento de la historia | **NO** — si otro QA cubrió la ejecución, atribuiría el trabajo a quien no ejecutó |
| `runBy` (en `TestCaseResult`) / `lastResultDetails.runBy` (en `TestPoint`) | `Test Runs / Test Results` y `Test Plans` | Persona que **efectivamente ejecutó** la prueba y registró el resultado (`Passed`/`Failed`/`Blocked`) | **SÍ — Única fuente de verdad para la atribución** |

> [!IMPORTANT]
> Se debe leer **`TestCaseResult.runBy`** (en `Test Runs / Results`) con preferencia sobre `TestPoint.lastResultDetails.runBy`, porque `TestPoint` solo conserva la *última* ejecución de ese punto y ocultaría ejecuciones previas realizadas por otro analista dentro del mismo sprint.

### 4.2 Reglas explícitas para casos borde de atribución

| Caso borde | Regla operativa definida |
|---|---|
| **1. Múltiples analistas ejecutan casos de la misma historia en el mismo sprint** (ej. Ana ejecuta `TC-301` y Carlos ejecuta `TC-302` de `#1048`) | La historia aparece en la sección de **cada analista que ejecutó** al menos un resultado válido dentro de la ventana, con la etiqueta `Co-ejecutada con ...`. La tabla de resumen descuenta los duplicados para mostrar el total exacto de **historias únicas** (ver §2.1). |
| **2. Re-ejecuciones del mismo Test Case** (ej. Ana marca `Failed` el martes; tras corrección, Carlos marca `Passed` el jueves) | Ambos analistas ejecutaron pruebas reales sobre la historia en el sprint, por lo que ambos reciben atribución en sus secciones respectivas (el histórico completo de `TestCaseResult` lo preserva). Si se desea atribuir solo al último ejecutor, debe configurarse explícitamente `modoAtribucion = TODOS_EJECUTORES | ULTIMO_EJECUTOR` (por defecto: `TODOS_EJECUTORES`, `(a validar en Stark log)`). |
| **3. Ejecución automática desde pipeline (cuenta de servicio)** (`isAutomated == true` o `runBy` = `Project Collection Build Service`) | Se excluyen del agrupamiento de analistas humanos para no crear una sección "Build Service". Si una historia solo tiene ejecuciones automatizadas, se lista en una subsección separada *"Ejecuciones automatizadas (Pipeline)"* sin mezclarse con analistas QA `(a validar en Stark log)`. |
| **4. Test Case vinculado a dos User Stories distintas** | El resultado se propaga a ambas historias vinculadas por `Tested By`, siempre que pertenezcan al sprint actual. |
| **5. Ejecución fuera de la ventana de corte** (`completedDate > viernes 17:00:00 AST`) | Excluida estrictamente del reporte actual; entrará en el siguiente corte semanal del sprint. |

### 4.3 Procedimiento de verificación QA paso a paso

Para certificar antes de pasar a producción que `AG-07` atribuye correctamente cada historia al analista ejecutor, el equipo de QA debe ejecutar este protocolo de verificación:

1. **Prueba controlada de divergencia (Analista A asignado vs. Analista B ejecutor):**
   - Seleccionar una historia de prueba en el sprint actual (ej. `#1051`).
   - Configurar `System.AssignedTo = José Martínez` (Dev) y `Custom.QAResponsable = Ana Rodríguez` (QA A).
   - Iniciar sesión como **Carlos Peña** (QA B), abrir el Test Plan del sprint y ejecutar un Test Case vinculado a `#1051` marcándolo `Passed` antes del corte.
   - Ejecutar `AG-07` en modo prueba y verificar que `#1051` aparece bajo **Carlos Peña** y **NO** bajo *Ana Rodríguez* ni *José Martínez*.

2. **Prueba controlada de co-ejecución:**
   - En `#1048`, ejecutar `TC-301` con la sesión de *Ana Rodríguez* y `TC-302` con la sesión de *Carlos Peña*.
   - Verificar que `#1048` aparece en ambas secciones con la nota de co-ejecución y que el contador **"Total historias únicas del sprint"** suma `1` (no `2`).

3. **Verificación cruzada independiente contra la API / Test Plans UI:**
   - Exportar manualmente desde Azure Test Plans (*Runs → Filter by Sprint dates*) el listado de `Test Runs` del sprint hasta las `17:00:00 AST`, o ejecutar el script de auditoría contra `GET /_apis/test/Runs/{runId}/results`.
   - Comparar el conjunto de pares `(UserStoryId, runBy)` extraídos manualmente contra el correo generado por `AG-07`. La discrepancia debe ser **0**.

4. **Checklist de auditoría de consistencia (pre-producción y muestreos mensuales):**
   - [ ] Ningún desarrollador (`System.AssignedTo`) aparece como analista QA salvo que realmente haya ejecutado pruebas en Test Plans.
   - [ ] Ninguna cuenta de servicio (`svc-*`, `Build Service`) aparece mezclada como analista humano.
   - [ ] Todas las historias con `Custom.FechaFinPruebas` poblado muestran `"Sí"` y todas las vacías muestran `"No"`.
   - [ ] Todos los enlaces `https://stark123.visualstudio.com/Stark%20log/_workitems/edit/{id}` abren la historia correcta en `Stark log`.
   - [ ] La suma `Subtotal participaciones - Ajuste co-ejecuciones == Total historias únicas` cuadra exactamente.
   - [ ] Ningún resultado con `completedDate > 17:00:00 AST` del viernes del corte aparece en el reporte.

### 4.4 Modo degradado sin licencia de Azure Test Plans (`HTTP 403 TF400409`)

Durante el diagnóstico en vivo de `Stark log`, la API de Azure Test Plans devolvió **`HTTP 403 MissingLicenseException (TF400409: Web-based Test Execution)`** y se detectó que los 25 `Test Cases` (`#6`–`#30`) están vinculados por `Tested By` a la tarea hija `Task #5` y no directamente a `User Story #3`. Mientras no exista licencia *Basic + Test Plans*, `AG-07` opera en **modo degradado configurable** (`modoReporte = TEST_PLANS | FALLBACK_WIT`):

1. **Soporte a relación indirecta a 2 saltos (`User Story → Child QA Task → Test Cases`):** además de los enlaces `Tested By` directos en la `User Story`, `AG-07` inspecciona sus `Child` de tipo `Task` (ej. `#3 → #5`) para recolectar los `Test Cases` asociados (`#6`–`#30`).
2. **Atribución del analista ejecutor sin `TestCaseResult.runBy`:** se resuelve en este orden de precedencia determinista:
   - **Opción preferente:** campo personalizado **`Custom.QAEjecutor`** (*Identity*) en la `User Story` o en la `Task` de QA, poblado al registrar la ejecución dentro de la ventana de corte.
   - **Respaldo por historial (`updates`/`comments`):** identidad que registró la transición/cierre o comentario de ejecución dentro de la ventana del sprint en la `Task` hija de QA (o en los `Test Cases` vinculados), excluyendo cuentas de servicio y dejando trazabilidad explícita en el pie del correo (`Fuente: FALLBACK_WIT`).
3. **Fecha fin de pruebas:** se consulta `Custom.FechaFinPruebas` (o el campo nativo **`Microsoft.VSTS.Scheduling.FinishDate`**, ya disponible en `Stark log`, si el equipo decide reutilizarlo sin crear campo custom).
