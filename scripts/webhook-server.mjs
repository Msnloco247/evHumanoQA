#!/usr/bin/env node
/**
 * Servidor HTTP nativo Node.js para recibir webhooks de Azure DevOps Service Hooks.
 * Sin dependencias externas (node:http).
 *
 * Endpoints:
 *   - GET  /health           -> 200 {"ok":true,"service":"qa-ado-trigger"}
 *   - POST /api/ado-webhook  -> valida X-QA-Webhook-Secret (si WEBHOOK_SECRET está definida)
 *                               y ejecuta handleWebhookRequest(...)
 */

import http from 'node:http';
import { loadConfig, handleWebhookRequest } from './evaluar-historia.mjs';

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload demasiado grande (> 1 MB).'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        reject(Object.assign(new Error('Cuerpo JSON vacío.'), { statusCode: 400 }));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('JSON malformado en el cuerpo de la petición.'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

const config = loadConfig();
const port = Number(process.env.PORT || config.port || 8787);
const dryRun = String(process.env.DRY_RUN || '').toLowerCase() === 'true';

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true, service: 'qa-ado-trigger' });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ado-webhook') {
    // Validación temprana del secreto antes de procesar el cuerpo
    if (config.webhookSecret) {
      const provided = String(req.headers['x-qa-webhook-secret'] || '').trim();
      if (!provided || provided !== config.webhookSecret) {
        sendJson(res, 401, {
          ok: false,
          error: 'Unauthorized: cabecera X-QA-Webhook-Secret inválida o ausente.',
        });
        return;
      }
    }

    try {
      const payload = await readJsonBody(req);
      const result = await handleWebhookRequest(req.headers, payload, config, { dryRun });
      sendJson(res, result.statusCode, result.body);
    } catch (err) {
      const status = err.statusCode || 500;
      sendJson(res, status, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not Found' });
});

server.listen(port, () => {
  console.log(
    JSON.stringify({
      event: 'server_started',
      service: 'qa-ado-trigger',
      port,
      project: config.project,
      qaReadyState: config.qaReadyState,
      devReturnState: config.devReturnState,
      webhookSecretEnabled: Boolean(config.webhookSecret),
      dryRun,
    })
  );
});
