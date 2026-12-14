---
name: qa-notificador
description: Envía notificaciones externas deterministas (tarjetas Adaptive Card T-04 y T-05) vía webhook de Microsoft Teams Workflows y activa fallback automático a correo electrónico mediante Microsoft Graph sendMail si Teams falla (AG-06). Usa esta skill inmediatamente después del éxito de AG-05 cuando la decisión de AG-00 corresponda a D1 (lista para QA) o D3–D8 (devuelta a desarrollo), o cuando se requiera reintentar una notificación externa fallida sin duplicar comentarios en Azure DevOps.
---

# AG-06 · Notificador (`qa-notificador`)

Agente determinista basado en plantillas que entrega alertas externas en Microsoft Teams (Adaptive Cards `T-04` y `T-05`) y garantiza la entrega mediante fallback automático a email vía Microsoft Graph `sendMail` cuando el canal de Teams no está disponible.

## Propósito y alcance

**Qué hace:**
- Procesa el arreglo `notificaciones[]` generado por `AG-00` tras la ejecución exitosa de `AG-05`.
- Renderiza y envía la tarjeta Adaptive Card **`T-04`** (historia devuelta a `Desarrollo` / `${ADO_STATE_DEV_RETURN}`, reglas `D3`–`D8`; compatible con `Active` en Agile estándar) o **`T-05`** (historia lista para pruebas en `Pendiente QA` / `${ADO_STATE_QA_READY}` en el canal `"QA – Stark log"`, regla `D1`; compatible con `Resolved`).
- Activa automáticamente el **fallback de email** vía Microsoft Graph `sendMail` si el webhook de Teams Workflows falla tras los reintentos, preservando todos los datos y el pie de trazabilidad.
- Reporta por separado las notificaciones `enviadas[]` y `fallidas[]` para la auditoría de `AG-00`.

**Qué NO hace:**
- No publica comentarios ni `@mention` nativos dentro de Azure DevOps (responsabilidad exclusiva de `AG-05`).
- No se dispara en la regla `D2` (falta QA): en `D2` la única notificación es la mención nativa en `T-02` de `AG-05`.
- No modifica el estado del Work Item ni evalúa validadores.
- No genera ni envía el reporte semanal de pruebas al supervisor (responsabilidad de `AG-07`).

## Entradas y salidas esperadas (contrato JSON)

### Entrada (desde `AG-00`, tras éxito de `AG-05`)

```json
{
  "correlationId": "1201:15",
  "claveIdempotencia": "1201:15:DEVOLUCION",
  "episodio": 15,
  "regla": "D4",
  "workItem": {
    "id": 1201,
    "titulo": "Consulta y descarga de certificado de cobertura",
    "url": "https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1201"
  },
  "notificaciones": [
    {
      "canal": "TEAMS",
      "plantilla": "T-04",
      "destinatario": "José Martínez",
      "destinatarioEmail": "jose.martinez@humano.com.do",
      "motivos": [
        { "codigo": "PU-01", "detalle": "No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual." }
      ],
      "observaciones": [
        { "codigo": "QA-01", "detalle": "No tiene QA responsable asignado." }
      ]
    }
  ]
}
```

### Salida

```json
{
  "enviadas": [
    {
      "canal": "TEAMS",
      "plantilla": "T-04",
      "destinatario": "José Martínez",
      "estado": "OK",
      "fallbackUsado": false
    }
  ],
  "fallidas": []
}
```

> Si Teams falla y el fallback de correo tiene éxito, el elemento se registra en `enviadas[]` con `"canal": "EMAIL_FALLBACK"`, `"estado": "OK"`, `"fallbackUsado": true` y `"motivoFallback": "HTTP 503 en Teams Workflows"`. Si ambos fallan, se registra en `fallidas[]` con el detalle de error para reintento/alerta.

## Plantillas exactas (`T-04` y `T-05`)

Todas las notificaciones incluyen el **pie de trazabilidad**:
`— Agente QA Stark · Regla {Dn} · episodio {episodio} · corr {id}:{rev}`

### `T-04` · Notificación al desarrollador (Reglas `D3`–`D8`)

- **Canal primario:** Teams Workflows Adaptive Card (esquema `1.4`).
- **Canal fallback:** Email HTML vía Microsoft Graph `sendMail` al `destinatarioEmail` (o a `QA_EQUIPO_EMAIL` si ocurrió `DEV-NO-IDENTIFICADO`).
- **Campos obligatorios:**
  - **Título:** `Historia #{id} devuelta a Desarrollo` *(estado destino configurado en `${ADO_STATE_DEV_RETURN}`, por defecto `Desarrollo` en `QAAsing` o `Active` en Agile estándar)*
  - **FactSet / cuerpo:** ID (`#{id}`), Título de la historia, Regla aplicada (`D3`..`D8`), lista numerada de motivos bloqueantes (`[código] detalle`), observaciones no bloqueantes (solo `D4`, `D6`, `D8`), acción requerida y botón `Action.OpenUrl` hacia `workItem.url`.
  - **Pie de trazabilidad.**

### `T-05` · Notificación al QA (Regla `D1`, canal `"QA – Stark log"`)

- **Canal primario:** Teams Workflows Adaptive Card al canal `"QA – Stark log"`.
- **Canal fallback:** Email HTML vía Microsoft Graph `sendMail` a `destinatarioEmail` (QA responsable).
- **Campos obligatorios:**
  - **Título:** `Historia #{id} lista para pruebas`
  - **FactSet / cuerpo:** ID (`#{id}`), Título de la historia, QA responsable, fuente de la evidencia de PU (`Build {buildId}: {passed}/{total} OK` o `Manual ({url}) — requiere revisión humana`), botón `Action.OpenUrl` hacia `workItem.url`.
  - **Pie de trazabilidad.**

## Reglas paso a paso, idempotencia y manejo de fallos

1. **Verificar lista de entrada:**
   - Si `notificaciones[]` está vacío (ej. regla `D2`), devolver `{ "enviadas": [], "fallidas": [] }` inmediatamente.
2. **Idempotencia por notificación:**
   - Calcular la clave de entrega `{claveIdempotencia}:{plantilla}:{destinatarioEmail}`.
   - Si ya consta como enviada en el almacén de idempotencia (Azure Table Storage), omitir el reenvío y registrarla como ya procesada para evitar spam en reintentos de Service Bus.
3. **Envío primario por Teams Workflows:**
   - Construir el payload Adaptive Card (`type: "message"`, `attachments[].contentType: "application/vnd.microsoft.card.adaptive"`).
   - Ejecutar `POST` al webhook configurado (`TEAMS_WEBHOOK_URL_DEV` / `TEAMS_WEBHOOK_URL_QA` o `TEAMS_WEBHOOK_URL`).
   - Ante HTTP `429` o `5xx`, reintentar con backoff exponencial (`2 s, 4 s, 8 s, 16 s, 32 s`).
4. **Activación de fallback por email (Graph `sendMail`):**
   - Si Teams falla tras agotar reintentos o devuelve error de configuración/límite (4xx/5xx/timeout), renderizar la misma plantilla en HTML limpio (mismo título como `subject`, mismos campos y pie de trazabilidad) y enviarla vía `POST https://graph.microsoft.com/v1.0/users/{GRAPH_SENDER_UPN}/sendMail`.
   - Recordar que la trazabilidad permanente en Azure DevOps ya quedó asegurada previamente por `AG-05`.
5. **Registro y retorno:**
   - Persistir la clave de notificación entregada solo tras confirmar HTTP `200`/`202`.
   - Devolver `{ enviadas, fallidas }` con `correlationId` propagado en telemetría.

## Herramientas REST y variables de entorno

Nunca hardcodear URLs de webhooks, tokens ni credenciales. Referenciar `.env` / Key Vault / Managed Identity:

- **Variables `.env`:**
  - `TEAMS_WEBHOOK_URL` (o específicos `TEAMS_WEBHOOK_URL_QA`, `TEAMS_WEBHOOK_URL_DEV`)
  - `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_SENDER_UPN` (ej. `svc-agente-qa@humano.com.do`)
  - `QA_EQUIPO_EMAIL` (respaldo si `DEV-NO-IDENTIFICADO`)
  - `ADO_ORG_URL`, `ADO_PROJECT` (para construir/validar enlaces)
  - `ADO_STATE_QA_READY` (`Pendiente QA` por defecto en `QAAsing`; compatible con `Resolved` en Agile estándar), `ADO_STATE_DEV_RETURN` (`Desarrollo` por defecto en `QAAsing`; compatible con `Active` en Agile estándar)
- **Endpoints REST:**
  - Teams Workflows: `POST {TEAMS_WEBHOOK_URL}` (`Content-Type: application/json`)
  - Microsoft Graph: `POST https://graph.microsoft.com/v1.0/users/{GRAPH_SENDER_UPN}/sendMail` (autenticación OAuth2 con Managed Identity / RBAC for Applications en Exchange Online)

## Ejemplo mínimo (entrada → salida)

**Entrada (`D1`, lista para QA):**
```json
{
  "correlationId": "1201:16",
  "claveIdempotencia": "1201:16:LISTA:e4f5a6b7",
  "episodio": 15,
  "regla": "D1",
  "workItem": {
    "id": 1201,
    "titulo": "Consulta y descarga de certificado de cobertura",
    "url": "https://stark123.visualstudio.com/Stark%20log/_workitems/edit/1201"
  },
  "notificaciones": [
    {
      "canal": "TEAMS",
      "plantilla": "T-05",
      "destinatario": "Ana Rodríguez",
      "destinatarioEmail": "ana.rodriguez@humano.com.do",
      "qaResponsable": "Ana Rodríguez",
      "evidenciaPU": { "fuente": "BUILD", "buildId": 4512, "passed": 40, "total": 40 },
      "requiereRevisionHumana": false
    }
  ]
}
```

**Salida:**
```json
{
  "enviadas": [
    {
      "canal": "TEAMS",
      "plantilla": "T-05",
      "destinatario": "Ana Rodríguez",
      "estado": "OK",
      "fallbackUsado": false
    }
  ],
  "fallidas": []
}
```
