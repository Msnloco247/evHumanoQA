# 03 · Historia de usuario de ejemplo (Entregable 4)

> Historia de usuario modelo elaborada para validar el flujo completo del agente de seguimiento QA en Azure DevOps (`stark123 / Stark log`).
> Work Item de referencia: **`#1042` (`US-1042`)** · Enlace: `https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1042`.
> Dominio: **Aseguramiento Calidad TIC — Humano Seguros** (República Dominicana, zona horaria `America/Santo_Domingo`, UTC-4 / AST).

---

## 1. Definición de la historia de usuario

- **ID:** `#1042` (`US-1042`)
- **Título:** Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados
- **Tipo de Work Item:** `User Story` (Proceso Agile verificado en `Stark log`; pendiente herencia para campos `Custom.*`, ver [06-supuestos.md](./06-supuestos.md))

### Narrativa (Como / Quiero / Para)

- **Como** asegurado titular autenticado en el Portal de Asegurados de Humano Seguros,
- **Quiero** consultar el detalle de vigencia de mis pólizas de salud y descargar en PDF el certificado oficial de cobertura con código de verificación,
- **Para** presentar constancia actualizada de mi cobertura ante centros médicos, empleadores o embajadas sin tener que llamar al centro de atención ni acudir a una sucursal.

### Contexto de negocio

Humano Seguros recibe un alto volumen de solicitudes mensuales de certificados de cobertura vigentes por canales presenciales y telefónicos. Habilitar la autogestión en el Portal de Asegurados reduce la carga operativa, garantiza disponibilidad 24/7 y asegura que los certificados emitidos reflejen en tiempo real el estado de la póliza (vigente, suspendida por mora o cancelada) y los dependientes activos, con sello de fecha y hora en zona horaria **AST (`America/Santo_Domingo`, UTC-4)**.

---

## 2. Criterios de aceptación (Gherkin)

```gherkin
Feature: Consulta y descarga de certificado de cobertura de póliza
  Como asegurado titular en el Portal de Asegurados de Humano Seguros
  Quiero consultar mis pólizas y descargar el certificado oficial en PDF
  Para acreditar mi cobertura vigente de forma inmediata

  Background:
    Given el asegurado titular está autenticado en el Portal de Asegurados
    And accede a la sección "Mis Pólizas > Certificados de Cobertura"

  # --- Escenarios positivos ---

  Scenario: Consulta exitosa de póliza vigente con dependientes activos
    Given el asegurado posee la póliza "POL-2026-88412" en estado "Vigente"
    And la póliza tiene 2 dependientes activos registrados
    When consulta el detalle de la póliza "POL-2026-88412"
    Then el sistema muestra número de póliza, plan contratado, estado "Vigente", fecha de inicio y fecha de vencimiento
    And muestra el listado de los 2 dependientes activos con su parentesco
    And habilita el botón "Descargar certificado (PDF)"

  Scenario: Descarga exitosa de certificado PDF con código QR de verificación
    Given el asegurado visualiza la póliza "POL-2026-88412" en estado "Vigente"
    When hace clic en "Descargar certificado (PDF)"
    Then el sistema genera y descarga un archivo nombrado "Certificado_POL-2026-88412_YYYYMMDD.pdf" en menos de 5 segundos
    And el PDF incluye nombre completo del titular, documento de identidad enmascarado, número de póliza, plan, vigencia, dependientes activos y código QR de verificación
    And registra la fecha y hora de emisión en formato AST (UTC-4)
    And almacena un evento de auditoría con usuario, póliza y marca temporal

  # --- Escenarios negativos ---

  Scenario: Bloqueo de descarga para póliza cancelada o vencida
    Given el asegurado posee la póliza "POL-2024-11005" en estado "Cancelada"
    When consulta el detalle de la póliza "POL-2024-11005"
    Then el sistema muestra el estado "Cancelada" y la fecha de baja
    And el botón "Descargar certificado (PDF)" permanece deshabilitado
    And muestra el mensaje informativo "Solo es posible emitir certificados para pólizas en estado Vigente."

  Scenario: Bloqueo de descarga para póliza suspendida por mora
    Given el asegurado posee la póliza "POL-2025-55210" en estado "Suspendida por mora"
    When intenta descargar el certificado de cobertura
    Then el sistema rechaza la emisión (HTTP 409)
    And muestra el mensaje "Tu póliza presenta pagos pendientes. Regulariza tu balance para emitir el certificado." con enlace a "Pagar en línea"

  Scenario: Error de disponibilidad del servicio emisor de PDF
    Given el servicio core de generación de documentos no responde tras 10 segundos
    When el asegurado solicita descargar el certificado de la póliza "POL-2026-88412"
    Then el sistema no descarga ningún archivo corrupto ni vacío
    And muestra el mensaje "No pudimos generar tu certificado en este momento. Intenta nuevamente en unos minutos."
    And registra el incidente con correlationId en el log de monitoreo

  # --- Escenarios de borde ---

  Scenario: Póliza vigente sin dependientes registrados
    Given el asegurado posee la póliza "POL-2026-90100" en estado "Vigente" sin dependientes
    When descarga el certificado de cobertura
    Then el PDF se genera correctamente indicando "Dependientes cubiertos: Ninguno" en lugar de una tabla vacía

  Scenario: Póliza vigente en su último día de vigencia (23:59 AST)
    Given la póliza "POL-2026-88412" vence hoy a las 23:59:59 AST
    And la hora actual del sistema es 23:30:00 AST
    When el asegurado solicita el certificado
    Then el sistema permite la descarga indicando la fecha de vencimiento vigente del día en curso

  Scenario: Acceso no autorizado a póliza de otro asegurado (IDOR)
    Given el asegurado autenticado intenta invocar el endpoint de descarga con el identificador de una póliza perteneciente a otro titular
    When envía la solicitud
    Then el sistema responde HTTP 403 Forbidden sin exponer datos de la póliza
```

---

## 3. Definition of Ready (DoR) y requisitos de entrada a QA

Esta historia satisface los requisitos de entrada verificados por `AG-02`, `AG-03` y `AG-04` (alineados con [02-flujo-del-agente.md](./02-flujo-del-agente.md)):

| Código | Requisito | Cumplimiento en `#1042` | Validador |
|---|---|---|---|
| **DOR-01** | Criterios de aceptación definidos (no vacíos) | 8 escenarios Gherkin (positivos, negativos y borde) cargados en `AcceptanceCriteria` | `AG-02` (Determinista) |
| **DOR-02** | Historia estimada (`StoryPoints > 0`) | `5` puntos de historia acordados en refinamiento | `AG-02` (Determinista) |
| **DOR-03** | Pertenece al sprint actual (`@CurrentIteration`) | `Stark log\Sprint 14` (iteración vigente) | `AG-02` (Determinista) |
| **DOR-04** | Descripción definida (no vacía) | Narrativa Como/Quiero/Para y contexto de negocio completos | `AG-02` (Determinista) |
| **DOR-I1** | *(Consultivo, LLM)* Criterios verificables y sin ambigüedades | Escenarios con precondiciones, umbrales (5 s, HTTP 403/409) y textos exactos | `AG-02` (LLM consultivo) |
| **PU** | Evidencia de pruebas unitarias aprobadas | Build CI vinculado vía `ArtifactLink` con `total > 0` y `failed == 0` (ver §5) | `AG-03` (Determinista) |
| **QA** | QA responsable asignado y activo | `Custom.QAResponsable = Ana Rodríguez` (usuario activo en `Stark log`) | `AG-04` (Determinista) |

---

## 4. Ficha de campos en Azure DevOps (`Stark log`)

| Campo (etiqueta UI) | Reference Name | Tipo | Valor de ejemplo en `#1042` | Obligatorio para ingreso a QA |
|---|---|---|---|---|
| ID | `System.Id` | Integer | `1042` | Automático |
| Work Item Type | `System.WorkItemType` | String | `User Story` | Sí (filtro del agente, S-04) |
| Title | `System.Title` | String | `Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados` | Sí |
| State | `System.State` | String | `Resolved` *(Pendiente QA / Listo para QA)* | Sí (dispara E1 al pasar desde `Active`) |
| Description | `System.Description` | HTML | Narrativa Como/Quiero/Para + contexto de negocio (§1) | Sí (`DOR-04`) |
| Acceptance Criteria | `Microsoft.VSTS.Common.AcceptanceCriteria` | HTML | Escenarios Gherkin (§2) | Sí (`DOR-01`) |
| Story Points | `Microsoft.VSTS.Scheduling.StoryPoints` | Double | `5` | Sí (`DOR-02`, debe ser `> 0`) |
| Iteration Path | `System.IterationPath` | TreePath | `Stark log\Sprint 14` | Sí (`DOR-03`, igual a iteración actual) |
| Area Path | `System.AreaPath` | TreePath | `Stark log\Portal Asegurados` *(a validar en Stark log)* | Recomendado |
| Assigned To | `System.AssignedTo` | Identity | `José Martínez <jmartinez@humano.com.do>` | Sí (desarrollador responsable, S-07) |
| Resolved By | `Microsoft.VSTS.Common.ResolvedBy` | Identity | `José Martínez <jmartinez@humano.com.do>` | Automático (fallback de desarrollador, S-07) |
| **QA Responsable** | `Custom.QAResponsable` *(a validar en Stark log)* | Identity | `Ana Rodríguez <arodriguez@humano.com.do>` | Sí (`QA-01` / `QA-02`, S-06) |
| **Evidencia PU** | `Custom.EvidenciaPU` *(a validar en Stark log)* | Boolean | `false` *(no necesario si hay build enlazado)* | Solo respaldo si no hay Build (`PU-04`) |
| **URL evidencia PU** | `Custom.UrlEvidenciaPU` *(a validar en Stark log)* | String | *(vacío cuando hay build; URL si respaldo manual)* | Solo respaldo si no hay Build (`PU-04`) |
| **Fecha fin de pruebas** | `Custom.FechaFinPruebas` *(a validar en Stark log)* | DateTime | `null` al entrar a QA; se completa al finalizar pruebas | No al entrar; usado por `AG-07` en reporte semanal (S-18) |
| Relations (`ArtifactLink`) | `relations[]` | Link | `vstfs:///Build/Build/4512` y `vstfs:///Git/PullRequestId/...` | Sí como fuente preferente de PU |
| Relations (`Tested By`) | `Microsoft.VSTS.Common.TestedBy-Forward` | Link | Test Cases `#2101`, `#2102`, `#2103` | Requerido para trazabilidad y reporte semanal (`AG-07`) |

---

## 5. Evidencia de pruebas unitarias esperada

El validador `AG-03` evalúa la evidencia de pruebas unitarias de `#1042` en el siguiente orden de precedencia (S-12):

### 5.1 Fuente preferente: Build / PR enlazado (`fuente = BUILD`)

1. El desarrollador vincula el Pull Request / Build de CI a `#1042` (automáticamente mediante *"Automatically link work items"* en Azure Pipelines).
2. `AG-03` detecta en `relations[]` el `ArtifactLink` más reciente: `vstfs:///Build/Build/4512`.
3. Consulta `GET https://vstmr.dev.azure.com/stark123/Stark%20log/_apis/testresults/resultsummarybybuild?buildId=4512`.
4. **Ejemplo de resultado válido esperado:**
   - `buildId`: `4512` (rama `feature/US-1042-certificado-cobertura`, PR `#318` aprobado)
   - `total`: `28` pruebas unitarias (servicios de validación de estado de póliza, generador PDF, formateo AST, control de autorización IDOR)
   - `passed`: `28` · `failed`: `0` · `notExecuted`: `0`
   - Cobertura de referencia (informativa): `87.4 %` en módulo `CertificadosService`
   - Resultado de `AG-03`: **`OK`** (`fuente = BUILD`, `requiereRevisionHumana = false`).

### 5.2 Respaldo controlado: evidencia manual (`fuente = MANUAL`)

Solo aplica cuando el componente aún no cuenta con publicación automática de resultados en Azure Pipelines:

- `Custom.EvidenciaPU = true`
- `Custom.UrlEvidenciaPU = https://stark123.visualstudio.com/Stark%20log/_git/portal-asegurados/pullrequest/318` (o enlace al reporte de pruebas en Wiki/SharePoint)
- Resultado de `AG-03`: **`OK`** (`fuente = MANUAL`, `requiereRevisionHumana = true`), lo que añade en el comentario `T-01` el aviso *"Evidencia PU manual: requiere revisión del QA"*.
- Si solo uno de los dos campos está diligenciado, `AG-03` devuelve **`KO`** con código `PU-04`; si no existe build ni evidencia manual, devuelve **`KO`** con `PU-01` y la historia retorna a `Active`.

---

## 6. Anexo: Historia real de prueba en `Stark log` (`#3`)

Durante la inspección en vivo del proyecto `Stark log` se identificó la única `User Story` existente actualmente, útil como caso real de calibración del agente junto con la historia modelo `#1042`:

- **ID y título:** **`#3`** — *Inicio de sesión de usuarios* ([abrir en Stark log](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/3))
- **Estado / Revisión / Estimación:** `Active` (`Implementation started`) · `rev 3` · **5 Story Points**
- **Iteración / Área:** `Stark log` (iteración raíz, aún fuera de `Stark log\Iteration 1`) · Área `Stark log`
- **Descripción:** *"Como cliente registrado del sistema, quiero iniciar sesión con mi correo electrónico y contraseña, para acceder a mi cuenta y gestionar mis pedidos."*
- **Criterios de aceptación:** 5 criterios definidos (ingreso de correo/contraseña, redirección al panel principal con credenciales válidas, mensaje de error ante credenciales incorrectas, ocultamiento de caracteres en contraseña y acceso a *"¿Olvidaste tu contraseña?"*).
- **Relaciones detectadas:** `Parent` → `Feature #2` (*Flujo de login*); `Child` → `Task #5` (*Test - Inicio de sesión de usuarios*, estado `New`), de la cual cuelgan **25 `Test Cases` (`#6`–`#30`)** en estado `Ready` mediante `Tested By` (0 `Tested By` directos en `#3` y 0 `ArtifactLink` a builds/PRs).
- **Evaluación inicial frente al DoR (`AG-02`):**
  - `DOR-01` (Acceptance Criteria no vacío): **OK** (5 criterios)
  - `DOR-02` (`StoryPoints > 0`): **OK** (`5`)
  - `DOR-03` (`IterationPath == @CurrentIteration`): **KO — Pendiente** (`Stark log` ≠ `Stark log\Iteration 1`; además `Iteration 1` requiere fechas configuradas)
  - `DOR-04` (Description no vacía): **OK**
