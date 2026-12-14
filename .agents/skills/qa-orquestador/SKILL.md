---
name: qa-orquestador
description: Orquesta la validación de ingreso a QA de historias de usuario en Azure DevOps (AG-00). Úsala siempre que llegue un evento válido (E1, E2, E3 o E5) clasificado por qa-router-eventos, al releer una User Story en estado Pendiente QA (ADO_STATE_QA_READY; compatible con Resolved en Agile estándar), al coordinar en paralelo qa-validador-dor, qa-validador-pu y qa-validador-qa, al evaluar la tabla de decisión D1–D8, al verificar idempotencia o al despachar acciones a qa-gestor-estado y qa-notificador.
---

# AG-00 · Orquestador de seguimiento QA (`qa-orquestador`)

## Propósito y alcance

Coordina de forma **100 % determinista** el flujo completo de validación cuando una `User Story` entra o cambia en estado `Pendiente QA` (`${ADO_STATE_QA_READY}`; compatible con `Resolved` en procesos Agile sin estados custom): realiza una única lectura fresca de la historia, ejecuta los tres validadores en paralelo sin cortocircuito, aplica la tabla de decisión `D1`–`D8`, verifica idempotencia y despacha las acciones a `AG-05` y `AG-06`.

**Qué hace:**
- Relee el estado actual de la historia vía REST (`$expand=relations`) e historial (`updates`).
- Verifica si la historia sigue en `Pendiente QA` (`${ADO_STATE_QA_READY}`) o si requiere recuperación de `DEVOLUCION_PARCIAL` en `Desarrollo` (`${ADO_STATE_DEV_RETURN}`).
- Invoca en paralelo `qa-validador-dor` (`AG-02`), `qa-validador-pu` (`AG-03`) y `qa-validador-qa` (`AG-04`).
- Resuelve la regla exacta (`D1`–`D8`), destinatarios, plantilla y `claveIdempotencia`.
- Comprueba idempotencia antes de actuar y registra auditoría estructurada con `correlationId`.

**Qué NO hace:**
- No autentica ni filtra payloads crudos de Service Hook (`qa-router-eventos`, `AG-01`).
- No implementa lógica interna de validación DoR, PU o QA (`AG-02`, `AG-03`, `AG-04`).
- No ejecuta `PATCH` ni publica comentarios directamente (`qa-gestor-estado`, `AG-05`).
- No envía tarjetas Teams ni correos directamente (`qa-notificador`, `AG-06`).
- No genera el reporte semanal de pruebas (`qa-reportero-semanal`, `AG-07`).

---

## Contratos JSON

### Entrada (salida normalizada de `AG-01`)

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

### Salida (objeto de decisión hacia `AG-05` y `AG-06`)

```json
{
  "correlationId": "1201:15",
  "episodio": 15,
  "regla": "D4",
  "accionEstado": "DEVOLVER_A_ACTIVE",
  "comentario": {
    "plantilla": "T-03",
    "menciones": ["José Martínez"],
    "motivos": ["PU-01"],
    "observaciones": ["QA-01"]
  },
  "notificaciones": [
    { "canal": "TEAMS", "plantilla": "T-04", "destinatario": "José Martínez" }
  ],
  "claveIdempotencia": "1201:15:DEVOLUCION"
}
```

Valores permitidos:
- `regla`: `"D1"`..`"D8"`
- `accionEstado`: `"NINGUNA"` | `"DEVOLVER_A_ACTIVE"` *(devuelve al estado `${ADO_STATE_DEV_RETURN}`: `Desarrollo` en `QAAsing`, o `Active` en Agile estándar)*
- `comentario.plantilla`: `"T-01"` | `"T-02"` | `"T-03"`

---

## Reglas deterministas paso a paso

1. **Validar entrada:** si `ignorar == true`, detener inmediatamente y no ejecutar lecturas.
2. **Lectura común única:** consultar la historia actual (`GET .../_apis/wit/workitems/{id}?$expand=relations&api-version=7.1`), su historial (`GET .../_apis/wit/workItems/{id}/updates?api-version=7.1`) y la iteración actual del equipo (`GET .../_apis/work/teamsettings/iterations?$timeframe=current&api-version=7.1`).
3. **Verificar estado actual:**
   - Si `System.State == "${ADO_STATE_DEV_RETURN}"` (`Desarrollo`; compatible con `Active` en Agile estándar) **y** existe un registro en Table Storage en estado `DEVOLUCION_PARCIAL` para el último episodio: saltar el `PATCH` e invocar a `AG-05` solo para publicar el comentario `T-03` pendiente y luego `AG-06`.
   - En cualquier otro caso, si `System.State != "${ADO_STATE_QA_READY}"` (`Pendiente QA`; compatible con `Resolved` en Agile estándar): registrar auditoría con `IGN-NO-RESOLVED` y terminar.
4. **Calcular `episodio` y `revQA` desde `updates`:**
   - `episodio`: número de `rev` en que `System.State` entró por última vez a `${ADO_STATE_QA_READY}` (`Pendiente QA`).
   - `revQA`: número de `rev` del último cambio en `Custom.QAResponsable` (`0` si nunca se asignó).
5. **Validación paralela sin cortocircuito:** pasar el snapshot común a `AG-02` (DoR), `AG-03` (PU) y `AG-04` (QA) **simultáneamente**. Esperar los tres resultados para reportar todos los motivos en un solo comentario.
6. **Resolver desarrollador responsable (para `D3`–`D8`):**
   - Usar `System.AssignedTo`. Si está vacío, usar `Microsoft.VSTS.Common.ResolvedBy`.
   - Si ambos están vacíos: mencionar a `qaEquipo` (`${QA_EQUIPO_IDENTITY_ID}`) en `T-03` y registrar `DEV-NO-IDENTIFICADO` en auditoría.
7. **Aplicar la tabla de decisión (`D1`–`D8`):** prioridad estricta **Devolución (`D3`–`D8`) > Falta QA (`D2`) > Lista para QA (`D1`)**.

| Regla | DoR | PU | QA | `accionEstado` | Comentario (menciona a) | Notificación (`AG-06`) | `claveIdempotencia` |
|---|---|---|---|---|---|---|---|
| **D1** | OK | OK | OK | `NINGUNA` | `T-01` (QA responsable) | `T-05` Teams al QA | `{id}:{episodio}:LISTA:{qaId}` |
| **D2** | OK | OK | KO | `NINGUNA` | `T-02` (`qaEquipo`) | — | `{id}:{episodio}:FALTA_QA:{revQA}` |
| **D3** | OK | KO | OK | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: PU | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |
| **D4** | OK | KO | KO | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: PU. Obs: QA | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |
| **D5** | KO | OK | OK | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: DoR | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |
| **D6** | KO | OK | KO | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: DoR. Obs: QA | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |
| **D7** | KO | KO | OK | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: DoR + PU | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |
| **D8** | KO | KO | KO | `DEVOLVER_A_ACTIVE` | `T-03` (dev). Motivos: DoR + PU. Obs: QA | `T-04` Teams al dev | `{id}:{episodio}:DEVOLUCION` |

   - **Coincidencia de incumplimientos (`D4`, `D6`, `D8`):** nunca etiquetar a `qaEquipo` al devolver; incluir `QA-01`/`QA-02` únicamente en `observaciones` de `T-03`.
   - **Bandera `accionDoR`:** por defecto `DEVOLVER` (`D5`–`D8` devuelven a `${ADO_STATE_DEV_RETURN}`, es decir `Desarrollo` en `QAAsing` o `Active` en Agile estándar). Si se configura `SOLO_COMENTAR`, mantener en `${ADO_STATE_QA_READY}` (`Pendiente QA` / `Resolved`) cuando solo falle DoR (`D5`/`D6`).
   - **Evidencia manual en `D1`:** si `AG-03` devuelve `requiereRevisionHumana == true`, indicar a `AG-05` añadir en `T-01`: *"Evidencia PU manual: requiere revisión del QA"*.
   - **Sincronización obligatoria de `System.AssignedTo` en `D1`:** si `AG-04` devuelve `requiereSincronizarAssignedTo == true` (porque `Custom.QAResponsable` está poblado pero `System.AssignedTo` está vacío o no coincide), propagar `requiereSincronizarAssignedTo: true` y `qaResponsable` al despachar `D1` a `AG-05` para que ejecute `PATCH` con `op: "test"` sobre `/rev` asignando `System.AssignedTo = Custom.QAResponsable` antes de publicar `T-01`. En devoluciones `D3`–`D8`, `AG-05` reasigna `System.AssignedTo` al desarrollador.
   - **Advertencias LLM (`DOR-I1`):** las `advertenciasLLM` de `AG-02` son consultivas; nunca cambian `DoR` de `OK` a `KO` ni alteran `regla`.
8. **Verificar idempotencia antes de actuar:**
   - Consultar `claveIdempotencia` en Azure Table Storage y revisar comentarios existentes buscando el pie `Regla {Dn} · episodio {episodio}`.
   - Si ya fue ejecutada con éxito: registrar `SIN_ACCION_DUPLICADA` en auditoría y terminar.
9. **Ejecutar efectos en orden estricto:**
   - Invocar `AG-05`: en `D1`, si `requiereSincronizarAssignedTo == true`, sincronizar `System.AssignedTo = Custom.QAResponsable` (`PATCH` con `op: test` sobre `/rev`) antes de publicar `T-01`; en `D3`–`D8`, ejecutar `PATCH` de devolución a `${ADO_STATE_DEV_RETURN}` (reasignando `System.AssignedTo` al desarrollador) y luego publicar el comentario HTML `T-03` con `@mention` y pie de trazabilidad.
   - Solo tras éxito de `AG-05`, invocar `AG-06` si `notificaciones[]` no está vacío.
   - Registrar `claveIdempotencia` (estado `OK`) y auditoría completa (entradas, regla, motivos, resultado, `correlationId`, timestamp AST).

---

## Herramientas MCP / REST y variables de entorno

- **MCP Azure DevOps:** `wit_work_item` (lectura de work item y updates), `work` (iteración actual).
- **REST Azure DevOps:**
  - `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/wit/workitems/{id}?$expand=relations&api-version=7.1`
  - `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/wit/workItems/{id}/updates?api-version=7.1`
  - `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/work/teamsettings/iterations?$timeframe=current&api-version=7.1`
  - `GET ${ADO_ORG_URL}/${ADO_PROJECT}/_apis/wit/workItems/{id}/comments?api-version=7.1-preview.4`
- **Almacén de estado/auditoría:** Azure Table Storage (`${AZURE_STORAGE_CONNECTION_STRING}` o Managed Identity).
- **Variables en `.env` (nunca hardcodear secretos):** `ADO_ORG_URL`, `ADO_PROJECT`, `AZURE_DEVOPS_EXT_PAT` (pruebas locales; Managed Identity en producción), `ADO_STATE_QA_READY` (`Pendiente QA` por defecto en `QAAsing`; compatible con `Resolved` en Agile estándar), `ADO_STATE_DEV_RETURN` (`Desarrollo` por defecto en `QAAsing`; compatible con `Active` en Agile estándar), `QA_EQUIPO_IDENTITY_ID`, `DOR_ACTION_MODE` (`DEVOLVER` | `SOLO_COMENTAR`).

---

## Manejo de errores, idempotencia y casos borde

- **Conflicto de revisión (`HTTP 412` desde `AG-05`):** releer la historia desde el paso 2 y reevaluar toda la decisión hasta un máximo de **3 intentos**. Si persiste, enviar a reintento/DLQ.
- **Fallo parcial (`PATCH` OK, comentario falla):** marcar `claveIdempotencia` como `DEVOLUCION_PARCIAL` para que el reintento publique únicamente el comentario sin re-ejecutar el `PATCH`.
- **Throttling / indisponibilidad (`HTTP 429` / `5xx`):** backoff exponencial (`2s, 4s, 8s, 16s, 32s`). Si agota reintentos, dejar en DLQ para recuperación por el job `E5`.
- **Serialización:** consumir desde Service Bus con `sessionId = workItemId` para evitar carreras entre eventos simultáneos de la misma historia.

---

## Ejemplo mínimo (entrada → salida)

**Entrada (`AG-01`):**
```json
{
  "correlationId": "1042:12",
  "workItemId": 1042,
  "rev": 12,
  "evento": "E1",
  "ignorar": false,
  "codigoIgnorar": null,
  "actor": { "id": "u-dev-1", "nombre": "José Martínez" },
  "camposCambiados": ["System.State"],
  "recibidoEn": "2026-12-08T10:05:00-04:00"
}
```

**Resultados paralelos:** `AG-02` = `OK`, `AG-03` = `KO` (`PU-01`), `AG-04` = `KO` (`QA-01`).

**Salida (`AG-00`):**
```json
{
  "correlationId": "1042:12",
  "episodio": 12,
  "regla": "D4",
  "accionEstado": "DEVOLVER_A_ACTIVE",
  "comentario": {
    "plantilla": "T-03",
    "menciones": ["José Martínez"],
    "motivos": ["PU-01"],
    "observaciones": ["QA-01"]
  },
  "notificaciones": [
    { "canal": "TEAMS", "plantilla": "T-04", "destinatario": "José Martínez" }
  ],
  "claveIdempotencia": "1042:12:DEVOLUCION"
}
```
