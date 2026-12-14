# Agente QA Stark — Documentación de Diseño y Evaluación Técnica

> **Aseguramiento Calidad TIC · Humano Seguros (República Dominicana)**
> Diseño funcional, arquitectura multi-agente, historia de usuario, plan de pruebas y reporte semanal para el **Agente de seguimiento de historias de usuario en Azure DevOps** (organización `stark123`, proyecto `Stark log`).
> Zona horaria de referencia: **America/Santo_Domingo (AST, UTC-4)**.

---

> [!NOTE]
> **Estado de la documentación:** El diagnóstico en vivo de solo lectura sobre el proyecto real `Stark log` (`stark123`) **ya fue ejecutado y reflejado** en los entregables (ver detalle completo en [06-supuestos.md](./06-supuestos.md)). **Tres hallazgos clave calibrados:**
> 1. **Proceso Agile confirmado, sin campos custom ni fechas de sprint:** `Active` ↔ `Resolved` y `rev` incremental están validados (`S-02`, `S-03`, `S-11`, `S-15`), pero `User Story`/`Task` tienen `0` campos `Custom.*`, `Iteration 1..3` no tienen fechas y la historia real `#3` está en la iteración raíz `Stark log`.
> 2. **Sin licencia de Azure Test Plans (`HTTP 403 TF400409`) ni Pipelines CI (`0` builds):** se documentó el modo fallback controlado en `AG-03` (evidencia manual) y `AG-07` (`Custom.QAEjecutor` / historial de `Task` QA) junto con autenticación dual (`AZURE_DEVOPS_EXT_PAT` local vs. Managed Identity en producción).
> 3. **Relación a 2 saltos en casos de prueba:** los 25 `Test Cases` (`#6`–`#30`) están enlazados por `Tested By` a la hija `Task #5` y no directamente a `User Story #3`, patrón incorporado en `AG-07`.

---

## 1. Índice navegable

| # | Documento | Descripción |
|---|---|---|
| 01 | [01-herramientas-y-arquitectura.md](./01-herramientas-y-arquitectura.md) | Stack tecnológico, integraciones con Azure DevOps, Microsoft Teams/Graph, seguridad y arquitectura de agentes especializados |
| 02 | [02-flujo-del-agente.md](./02-flujo-del-agente.md) | Flujo completo del agente, eventos (`E1`–`E5`), agentes especializados (`AG-00`–`AG-07`), reglas de decisión (`D1`–`D8`), idempotencia, plantillas (`T-01`–`T-05`) y diagramas Mermaid |
| 03 | [03-historia-de-usuario.md](./03-historia-de-usuario.md) | Historia de usuario de referencia (`#1042` — *Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados*) con criterios de aceptación, DoR y evidencia de ejemplo |
| 04 | [04-casos-de-prueba.md](./04-casos-de-prueba.md) | Plan de 24 casos de prueba (`TC-01`–`TC-24`): escenarios positivos, negativos, coincidencias de incumplimientos, revalidación tras corrección, casos de borde/resiliencia, reporte semanal y matriz de trazabilidad |
| 05 | [05-reporte-semanal.md](./05-reporte-semanal.md) | Definición operativa del reporte semanal (`AG-07` / `E4`), ejemplo completo para Humano Seguros, consultas WIQL/REST/OData y procedimiento de verificación de atribución por `runBy` |
| 06 | [06-supuestos.md](./06-supuestos.md) | Registro centralizado de supuestos (`S-01`–`S-20`), impacto y checklist de validación contra el proyecto real `Stark log` |
| 07 | [07-plan-implementacion.md](./07-plan-implementacion.md) | Hoja de ruta por fases, empaquetado de skills en `.agents/skills/`, configuración de Azure DevOps / Azure Functions / Service Bus y criterios de salida a producción |
| 08 | [08-resultados-pruebas-en-vivo.md](./08-resultados-pruebas-en-vivo.md) | Acta oficial de resultados de pruebas en vivo sobre `stark123 / Stark log` (`TC-01`, `TC-02`, `TC-04`, `TC-08`, `TC-12` y `TC-20/AG-07` en modo `FALLBACK_WIT`) y hallazgos reales |
| 09 | [09-plan-automatizacion-triggers.md](./09-plan-automatizacion-triggers.md) | Plan accionable de automatización por triggers: tiempo real (`Pendiente QA` / `QAResponsable`), semanal (cada lunes 08:00 AST), reconciliación `E5`, comparativa de 3 opciones y hoja de ruta en 4 fases |
| HTML | [reporte-semanal-sprint.html](./reporte-semanal-sprint.html) | Reporte semanal en vivo del sprint (`Stark log\Iteration 1`, modo `FALLBACK_WIT`) exportado a HTML5 corporativo autocontenido, responsive e imprimible a PDF |

---

## 2. Mapeo de Entregables de la Evaluación → Documentos

| Entregable de la evaluación técnica | Documento principal | Documentos de soporte |
|---|---|---|
| **Entregable 1 · Flujo del agente** (eventos, validaciones DoR/PU/QA, tabla de decisión, manejo de coincidencias, idempotencia y diagramas) | [02-flujo-del-agente.md](./02-flujo-del-agente.md) | [01-herramientas-y-arquitectura.md](./01-herramientas-y-arquitectura.md), [06-supuestos.md](./06-supuestos.md) |
| **Entregable 2 · Casos de prueba** (escenarios funcionales, incumplimientos múltiples, revalidación, borde técnico y reporte semanal con matriz de trazabilidad) | [04-casos-de-prueba.md](./04-casos-de-prueba.md) | [03-historia-de-usuario.md](./03-historia-de-usuario.md), [02-flujo-del-agente.md](./02-flujo-del-agente.md) |
| **Entregable 3 · Reporte semanal** (estructura, ejemplo realista, consultas técnicas y verificación de atribución al analista ejecutor `runBy`) | [05-reporte-semanal.md](./05-reporte-semanal.md) | [02-flujo-del-agente.md](./02-flujo-del-agente.md), [04-casos-de-prueba.md](./04-casos-de-prueba.md) |
| **Soporte transversal · Arquitectura, supuestos y plan de puesta en marcha** | [01-herramientas-y-arquitectura.md](./01-herramientas-y-arquitectura.md), [06-supuestos.md](./06-supuestos.md), [07-plan-implementacion.md](./07-plan-implementacion.md) | [03-historia-de-usuario.md](./03-historia-de-usuario.md) |

---

## 3. Referencia rápida de convenciones

- **Historia de usuario de referencia:** `#1042` (`US-1042`) — *Consulta y descarga de certificado de cobertura de póliza en Portal de Asegurados* ([abrir en Stark log](https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1042)).
- **Estados clave (Agile verificado en `Stark log`):** `Active` (desarrollo) ↔ `Resolved` (Pendiente QA / Listo para QA) → `Closed`.
- **Prioridad ante incumplimientos simultáneos (`S-10`):** `Devolución a Active (DoR / PU)` > `Falta QA (permanece en Resolved, etiqueta qaEquipo)` > `Lista para QA (D1)`.
- **Corte semanal (`E4`):** Viernes **17:00:00 AST** (disparo del reportero `AG-07` a las **17:15:00 AST**), atribuido estrictamente por **`runBy`** en `Test Results`.
