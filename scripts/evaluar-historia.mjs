#!/usr/bin/env node
/**
 * Motor determinista de evaluación de ingreso a QA en Azure DevOps (AG-00 a AG-06).
 * Node.js v24 nativo (ESM, 0 dependencias externas).
 *
 * Uso CLI:
 *   node scripts/evaluar-historia.mjs --id <WI_ID> [--dry-run]
 *   node scripts/evaluar-historia.mjs --payload <ruta.json> [--dry-run]
 *
 * Variables leídas desde process.env o .env (sin secretos hardcodeados):
 *   - ADO_ORG_URL            (requerida) Ej. https://dev.azure.com/mi-org
 *   - ADO_PROJECT            (requerida) Nombre del proyecto en Azure DevOps
 *   - AZURE_DEVOPS_EXT_PAT   (requerida en modo Basic) Personal Access Token
 *   - SYSTEM_ACCESSTOKEN     (requerida en modo Bearer / Azure Pipelines) Token OAuth $(System.AccessToken)
 *   - ADO_AUTH_SCHEME        (opcional)  Basic (defecto) | Bearer
 *   - ADO_TEAM               (opcional)  Nombre del equipo
 *   - ADO_STATE_QA_READY     (opcional)  Estado de ingreso a QA (por defecto: Pendiente QA)
 *   - ADO_STATE_DEV_RETURN   (opcional)  Estado de devolución a desarrollo (por defecto: Desarrollo)
 *   - ADO_BOT_IDENTITY       (opcional)  ID, uniqueName o displayName del bot para filtro anti-bucle IGN-BOT
 *   - QA_EQUIPO_ID           (opcional)  GUID de identidad del referente QA del equipo
 *   - QA_EQUIPO_NAME         (opcional)  Nombre visible del referente QA del equipo
 *   - DOR_ACTION_MODE        (opcional)  DEVOLVER (defecto) | SOLO_COMENTAR
 *   - TEAMS_WEBHOOK_URL      (opcional)  Webhook de Microsoft Teams Workflows
 *   - TEAMS_WEBHOOK_URL_QA   (opcional)  Webhook específico para canal QA (T-05)
 *   - TEAMS_WEBHOOK_URL_DEV  (opcional)  Webhook específico para devoluciones (T-04)
 *   - WEBHOOK_SECRET         (opcional)  Secreto esperado en cabecera X-QA-Webhook-Secret
 *   - PORT                   (opcional)  Puerto HTTP para webhook-server.mjs (defecto: 8787)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const API_VERSION = '7.1';
const COMMENTS_API_VERSION = '7.1-preview.4';
const TEST_RESULTS_API_VERSION = '7.1-preview.3';
const AST_OFFSET_MS = -4 * 60 * 60 * 1000; // America/Santo_Domingo (UTC-4, sin DST)
const MAX_PATCH_RETRIES = 3;

// ---------------------------------------------------------------------------
// 1. Carga de configuración (.env + process.env) sin exponer secretos
// ---------------------------------------------------------------------------
function loadEnvFile(envPath) {
  const result = {};
  if (!fs.existsSync(envPath)) return result;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) result[key] = val;
  }
  return result;
}

export function loadConfig(overrides = {}) {
  const fileEnv = loadEnvFile(path.join(REPO_ROOT, '.env'));
  const read = (k, fallback = '') => {
    if (overrides[k] !== undefined && overrides[k] !== null) {
      return String(overrides[k]).trim();
    }
    const v = process.env[k] ?? fileEnv[k] ?? fallback;
    return typeof v === 'string' ? v.trim() : fallback;
  };

  const orgUrl = read('ADO_ORG_URL').replace(/\/+$/, '');
  const project = read('ADO_PROJECT');
  const pat = read('AZURE_DEVOPS_EXT_PAT');
  const systemAccessToken = read('SYSTEM_ACCESSTOKEN');
  const authSchemeRaw = read('ADO_AUTH_SCHEME');
  const useBearer = authSchemeRaw.toLowerCase() === 'bearer' || (!pat && Boolean(systemAccessToken));
  const authScheme = useBearer ? 'Bearer' : 'Basic';
  const authToken = useBearer ? (systemAccessToken || pat) : pat;
  const team = read('ADO_TEAM');
  const qaReadyState = read('ADO_STATE_QA_READY', 'Pendiente QA');
  const devReturnState = read('ADO_STATE_DEV_RETURN', 'Desarrollo');
  const botIdentity = read('ADO_BOT_IDENTITY') || read('ADO_BOT_IDENTITY_ID') || read('BOT_IDENTITY_ID');
  const qaEquipoId = read('QA_EQUIPO_ID') || read('QA_EQUIPO_IDENTITY_ID');
  const qaEquipoName = read('QA_EQUIPO_NAME', 'QA del equipo');
  const dorActionMode = read('DOR_ACTION_MODE', 'DEVOLVER').toUpperCase();
  const teamsWebhookUrl = read('TEAMS_WEBHOOK_URL');
  const teamsWebhookUrlQa = read('TEAMS_WEBHOOK_URL_QA') || teamsWebhookUrl;
  const teamsWebhookUrlDev = read('TEAMS_WEBHOOK_URL_DEV') || teamsWebhookUrl;
  const webhookSecret = read('WEBHOOK_SECRET');
  const port = Number(read('PORT', '8787')) || 8787;

  const missing = [];
  if (!orgUrl) missing.push('ADO_ORG_URL');
  if (!project) missing.push('ADO_PROJECT');
  if (!authToken) missing.push(useBearer ? 'SYSTEM_ACCESSTOKEN' : 'AZURE_DEVOPS_EXT_PAT');
  if (missing.length > 0 && !overrides.allowMissingAdo) {
    throw new Error(`Faltan variables requeridas en .env o entorno: ${missing.join(', ')}`);
  }

  return {
    orgUrl,
    project,
    pat,
    authScheme,
    authToken,
    team,
    qaReadyState,
    devReturnState,
    botIdentity,
    qaEquipo: {
      id: qaEquipoId || null,
      displayName: qaEquipoName,
    },
    dorActionMode: dorActionMode === 'SOLO_COMENTAR' ? 'SOLO_COMENTAR' : 'DEVOLVER',
    teamsWebhookUrl,
    teamsWebhookUrlQa,
    teamsWebhookUrlDev,
    webhookSecret,
    port,
  };
}

// ---------------------------------------------------------------------------
// 2. Utilidades (fechas AST, HTML, identidades, URLs)
// ---------------------------------------------------------------------------
function toAstParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const shifted = new Date(d.getTime() + AST_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = shifted.getUTCFullYear();
  const mm = pad(shifted.getUTCMonth() + 1);
  const dd = pad(shifted.getUTCDate());
  const hh = pad(shifted.getUTCHours());
  const mi = pad(shifted.getUTCMinutes());
  const ss = pad(shifted.getUTCSeconds());
  return {
    date: `${dd}/${mm}/${yyyy}`,
    dateTime: `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss} AST`,
    isoAst: `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}-04:00`,
    isoUtc: d.toISOString(),
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractIdentity(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    const match = clean.match(/^(.+?)\s*<([^>]+)>$/);
    if (match) {
      return { id: null, displayName: match[1].trim(), uniqueName: match[2].trim(), inactive: false };
    }
    return { id: null, displayName: clean, uniqueName: clean, inactive: false };
  }
  if (typeof raw === 'object') {
    const id = raw.id ? String(raw.id).trim() : null;
    const displayName = String(raw.displayName || raw.name || raw.uniqueName || '').trim();
    const uniqueName = String(raw.uniqueName || raw.mailAddress || id || displayName).trim();
    if (!id && !displayName && !uniqueName) return null;
    return {
      id,
      displayName: displayName || uniqueName,
      uniqueName: uniqueName || displayName,
      inactive: raw.inactive === true,
    };
  }
  return null;
}

function sameIdentity(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id.toLowerCase() === b.id.toLowerCase()) return true;
  if (a.uniqueName && b.uniqueName && a.uniqueName.toLowerCase() === b.uniqueName.toLowerCase()) return true;
  return false;
}

function matchesIdentityString(identity, target) {
  if (!identity || !target) return false;
  const needle = String(target).trim().toLowerCase();
  if (!needle) return false;
  return [identity.id, identity.uniqueName, identity.displayName]
    .filter(Boolean)
    .some((val) => String(val).trim().toLowerCase() === needle);
}

function isValidHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function extractOrgName(orgUrl) {
  const mDev = orgUrl.match(/^https?:\/\/dev\.azure\.com\/([^/]+)/i);
  if (mDev) return mDev[1];
  const mVs = orgUrl.match(/^https?:\/\/([^.]+)\.visualstudio\.com/i);
  if (mVs) return mVs[1];
  return null;
}

function formatMentionHtml(identity, fallbackLabel = 'QA del equipo') {
  if (!identity) return `@${escapeHtml(fallbackLabel)}`;
  const name = escapeHtml(identity.displayName || identity.uniqueName || fallbackLabel);
  if (identity.id) {
    return `<a href="#" data-vss-mention="version:2.0,${escapeHtml(identity.id)}">@${name}</a>`;
  }
  return `@${name}`;
}

// ---------------------------------------------------------------------------
// 3. Cliente REST Azure DevOps (fetch nativo)
// ---------------------------------------------------------------------------
function createAdoClient(config) {
  const authHeader = config.authScheme === 'Bearer'
    ? `Bearer ${config.authToken}`
    : `Basic ${Buffer.from(`:${config.authToken || config.pat}`).toString('base64')}`;
  const projectEnc = encodeURIComponent(config.project);
  const teamPath = config.team ? `${projectEnc}/${encodeURIComponent(config.team)}` : projectEnc;
  const orgName = extractOrgName(config.orgUrl);

  async function request(method, relativeOrAbsUrl, body = undefined, { contentType = 'application/json', allowStatuses = [] } = {}) {
    const url = relativeOrAbsUrl.startsWith('http')
      ? relativeOrAbsUrl
      : `${config.orgUrl}/${relativeOrAbsUrl.replace(/^\/+/, '')}`;

    const headers = {
      Authorization: authHeader,
      Accept: 'application/json',
    };
    if (body !== undefined) {
      headers['Content-Type'] = contentType;
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    if (!res.ok && !allowStatuses.includes(res.status)) {
      const adoMsg = json?.message || text.slice(0, 300) || res.statusText;
      throw new Error(`Azure DevOps HTTP ${res.status} en ${method} ${url}: ${adoMsg}`);
    }

    return { status: res.status, ok: res.ok, data: json, rawText: text, url };
  }

  return {
    projectEnc,
    teamPath,
    orgName,
    request,
    workItemWebUrl: (id) => `${config.orgUrl}/${projectEnc}/_workitems/edit/${id}`,
    vstmrResultSummaryUrl: (buildId) => {
      if (orgName) {
        return `https://vstmr.dev.azure.com/${encodeURIComponent(orgName)}/${projectEnc}/_apis/testresults/resultsummarybybuild?buildId=${buildId}&api-version=${TEST_RESULTS_API_VERSION}`;
      }
      return `${config.orgUrl}/${projectEnc}/_apis/testresults/resultsummarybybuild?buildId=${buildId}&api-version=${TEST_RESULTS_API_VERSION}`;
    },
  };
}

// ---------------------------------------------------------------------------
// 4. AG-01 · Router de eventos (workitem.updated / E5)
// ---------------------------------------------------------------------------
export function routeWebhookEvent(payload, config = loadConfig({ allowMissingAdo: true })) {
  const recibidoEn = toAstParts(new Date()).isoAst;

  if (!payload || typeof payload !== 'object') {
    return {
      correlationId: null,
      workItemId: null,
      rev: null,
      evento: null,
      ignorar: true,
      codigoIgnorar: 'IGN-PAYLOAD-INVALIDO',
      actor: null,
      camposCambiados: [],
      recibidoEn,
    };
  }

  // Evento sintético de reconciliación E5
  if (payload.origen === 'E5') {
    const wiId = Number(payload.workItemId);
    const rev = Number(payload.rev ?? 0);
    if (!Number.isInteger(wiId) || wiId <= 0) {
      return {
        correlationId: null,
        workItemId: null,
        rev: null,
        evento: null,
        ignorar: true,
        codigoIgnorar: 'IGN-PAYLOAD-INVALIDO',
        actor: null,
        camposCambiados: [],
        recibidoEn,
      };
    }
    return {
      correlationId: `${wiId}:${rev}`,
      workItemId: wiId,
      rev,
      evento: 'E5',
      ignorar: false,
      codigoIgnorar: null,
      actor: null,
      camposCambiados: [],
      recibidoEn,
    };
  }

  const resource = payload.resource || {};
  // Crítico: usar resource.workItemId y NUNCA resource.id (que es el ID del update)
  const workItemId = Number(resource.workItemId);
  const rev = Number(resource.rev ?? resource.revision?.rev ?? 0);

  if (!Number.isInteger(workItemId) || workItemId <= 0) {
    return {
      correlationId: null,
      workItemId: null,
      rev: null,
      evento: null,
      ignorar: true,
      codigoIgnorar: 'IGN-PAYLOAD-INVALIDO',
      actor: null,
      camposCambiados: [],
      recibidoEn,
    };
  }

  const correlationId = `${workItemId}:${rev}`;
  const rawActor = resource.revisedBy || resource.revision?.fields?.['System.ChangedBy'] || null;
  const actorIdentity = extractIdentity(rawActor);
  const actor = actorIdentity
    ? { id: actorIdentity.id, nombre: actorIdentity.displayName, uniqueName: actorIdentity.uniqueName }
    : null;

  // 1. Anti-bucle (IGN-BOT)
  if (config.botIdentity && matchesIdentityString(actorIdentity, config.botIdentity)) {
    return {
      correlationId,
      workItemId,
      rev,
      evento: null,
      ignorar: true,
      codigoIgnorar: 'IGN-BOT',
      actor,
      camposCambiados: [],
      recibidoEn,
    };
  }

  // 2. Filtro de tipo (IGN-TIPO)
  const fieldsDelta = resource.fields || {};
  const revisionFields = resource.revision?.fields || {};
  const workItemType = revisionFields['System.WorkItemType'] ?? fieldsDelta['System.WorkItemType']?.newValue ?? null;
  if (workItemType && workItemType !== 'User Story') {
    return {
      correlationId,
      workItemId,
      rev,
      evento: null,
      ignorar: true,
      codigoIgnorar: 'IGN-TIPO',
      actor,
      camposCambiados: [],
      recibidoEn,
    };
  }

  // 3. Clasificación del delta (E1 -> E2 -> E3 -> IGN-NO-RESOLVED / IGN-SIN-CAMBIO)
  const stateDelta = fieldsDelta['System.State'];
  const qaDelta = fieldsDelta['Custom.QAResponsable'];
  const puFlagDelta = fieldsDelta['Custom.EvidenciaPU'];
  const puUrlDelta = fieldsDelta['Custom.UrlEvidenciaPU'];
  const relsAdded = Array.isArray(resource.relations?.added) ? resource.relations.added : [];
  const relsRemoved = Array.isArray(resource.relations?.removed) ? resource.relations.removed : [];
  const hasBuildRelDelta = [...relsAdded, ...relsRemoved].some(
    (r) => r?.rel === 'ArtifactLink' && /^vstfs:\/\/\/Build\/Build\//i.test(String(r?.url || ''))
  );

  const camposCambiados = [];
  if (stateDelta) camposCambiados.push('System.State');
  if (qaDelta) camposCambiados.push('Custom.QAResponsable');
  if (puFlagDelta) camposCambiados.push('Custom.EvidenciaPU');
  if (puUrlDelta) camposCambiados.push('Custom.UrlEvidenciaPU');
  if (hasBuildRelDelta) camposCambiados.push('relations.ArtifactLink.Build');

  const currentState = revisionFields['System.State'] ?? stateDelta?.newValue ?? null;
  const isEntryToQaReady = Boolean(
    stateDelta &&
      stateDelta.oldValue !== config.qaReadyState &&
      stateDelta.newValue === config.qaReadyState
  );

  if (isEntryToQaReady) {
    return {
      correlationId,
      workItemId,
      rev,
      evento: 'E1',
      ignorar: false,
      codigoIgnorar: null,
      actor,
      camposCambiados,
      recibidoEn,
    };
  }

  // Si conocemos el estado actual en el payload y NO está en ADO_STATE_QA_READY -> IGN-NO-RESOLVED
  if (currentState && currentState !== config.qaReadyState) {
    return {
      correlationId,
      workItemId,
      rev,
      evento: null,
      ignorar: true,
      codigoIgnorar: 'IGN-NO-RESOLVED',
      actor,
      camposCambiados,
      recibidoEn,
    };
  }

  if (qaDelta) {
    return {
      correlationId,
      workItemId,
      rev,
      evento: 'E2',
      ignorar: false,
      codigoIgnorar: null,
      actor,
      camposCambiados,
      recibidoEn,
    };
  }

  if (puFlagDelta || puUrlDelta || hasBuildRelDelta) {
    return {
      correlationId,
      workItemId,
      rev,
      evento: 'E3',
      ignorar: false,
      codigoIgnorar: null,
      actor,
      camposCambiados,
      recibidoEn,
    };
  }

  return {
    correlationId,
    workItemId,
    rev,
    evento: null,
    ignorar: true,
    codigoIgnorar: 'IGN-SIN-CAMBIO',
    actor,
    camposCambiados,
    recibidoEn,
  };
}

// ---------------------------------------------------------------------------
// 5. AG-02 · Validador DoR (DOR-01 a DOR-04)
// ---------------------------------------------------------------------------
function validateDoR(workItem, currentIteration) {
  const fields = workItem.fields || {};
  const motivos = [];

  // DOR-01: Acceptance Criteria
  const acText = stripHtml(fields['Microsoft.VSTS.Common.AcceptanceCriteria']);
  const acOk = acText.length > 0;
  if (!acOk) {
    motivos.push({
      codigo: 'DOR-01',
      detalle: 'Criterios de aceptación vacíos (campo "Acceptance Criteria").',
    });
  }

  // DOR-02: Story Points > 0
  const rawSp = fields['Microsoft.VSTS.Scheduling.StoryPoints'];
  const spNum = rawSp === null || rawSp === undefined || rawSp === '' ? NaN : Number(rawSp);
  const spOk = Number.isFinite(spNum) && spNum > 0;
  if (!spOk) {
    motivos.push({
      codigo: 'DOR-02',
      detalle: 'Story Points no definidos o igual a 0.',
    });
  }

  // DOR-03: IterationPath == iteración actual
  const iterHistoria = String(fields['System.IterationPath'] || '').trim();
  const iterActual = String(currentIteration?.path || '').trim();
  const iterOk = Boolean(iterActual) && iterHistoria === iterActual;
  if (!iterOk) {
    motivos.push({
      codigo: 'DOR-03',
      detalle: iterActual
        ? `La historia no pertenece al sprint actual (${iterActual}). Iteración registrada: ${iterHistoria || '(vacía)'}.`
        : 'No se encontró una iteración actual ($timeframe=current) configurada en el equipo.',
    });
  }

  // DOR-04: Description
  const descText = stripHtml(fields['System.Description']);
  const descOk = descText.length > 0;
  if (!descOk) {
    motivos.push({
      codigo: 'DOR-04',
      detalle: 'Descripción vacía.',
    });
  }

  return {
    validador: 'DOR',
    resultado: motivos.length === 0 ? 'OK' : 'KO',
    motivos,
    evidencia: {
      criteriosAceptacion: acOk,
      storyPoints: Number.isFinite(spNum) ? spNum : null,
      iteracionHistoria: iterHistoria || null,
      iteracionActual: iterActual || null,
      descripcion: descOk,
    },
    requiereRevisionHumana: false,
    advertenciasLLM: [],
  };
}

// ---------------------------------------------------------------------------
// 6. AG-03 · Validador PU (Nivel 1 Build CI -> Nivel 2 Manual)
// ---------------------------------------------------------------------------
async function validatePU(workItem, ado) {
  const fields = workItem.fields || {};
  const relations = Array.isArray(workItem.relations) ? workItem.relations : [];

  // Nivel 1: Build CI más reciente en ArtifactLink
  const buildIds = [];
  for (const rel of relations) {
    if (rel?.rel !== 'ArtifactLink') continue;
    const m = String(rel.url || '').match(/^vstfs:\/\/\/Build\/Build\/(\d+)/i);
    if (m) {
      const id = Number(m[1]);
      if (Number.isInteger(id) && id > 0) buildIds.push(id);
    }
  }

  if (buildIds.length > 0) {
    const latestBuildId = Math.max(...buildIds);
    const res = await ado.request('GET', ado.vstmrResultSummaryUrl(latestBuildId), undefined, {
      allowStatuses: [404],
    });

    if (res.status === 404 || !res.data) {
      return {
        validador: 'PU',
        resultado: 'KO',
        motivos: [
          {
            codigo: 'PU-03',
            detalle: `El build ${latestBuildId} vinculado no tiene resultados de pruebas publicados.`,
          },
        ],
        evidencia: { buildId: latestBuildId, total: 0, passed: 0, failed: 0, fuente: 'BUILD' },
        requiereRevisionHumana: false,
      };
    }

    const analysis = res.data.aggregatedResultsAnalysis || {};
    const outcomes = analysis.resultsByOutcome || {};
    const passed = Number(outcomes.Passed?.count ?? 0);
    const failed = Number(outcomes.Failed?.count ?? 0);
    const total = Number(analysis.totalTests ?? passed + failed);

    if (total === 0) {
      return {
        validador: 'PU',
        resultado: 'KO',
        motivos: [
          {
            codigo: 'PU-03',
            detalle: `El build ${latestBuildId} vinculado no tiene resultados de pruebas publicados.`,
          },
        ],
        evidencia: { buildId: latestBuildId, total: 0, passed: 0, failed: 0, fuente: 'BUILD' },
        requiereRevisionHumana: false,
      };
    }

    if (failed > 0) {
      return {
        validador: 'PU',
        resultado: 'KO',
        motivos: [
          {
            codigo: 'PU-02',
            detalle: `El build ${latestBuildId} vinculado tiene ${failed} prueba(s) unitaria(s) fallida(s) de ${total}.`,
          },
        ],
        evidencia: { buildId: latestBuildId, total, passed, failed, fuente: 'BUILD' },
        requiereRevisionHumana: false,
      };
    }

    if (passed > 0 && failed === 0) {
      return {
        validador: 'PU',
        resultado: 'OK',
        motivos: [],
        evidencia: { buildId: latestBuildId, total, passed, failed: 0, fuente: 'BUILD' },
        requiereRevisionHumana: false,
      };
    }

    return {
      validador: 'PU',
      resultado: 'KO',
      motivos: [
        {
          codigo: 'PU-03',
          detalle: `El build ${latestBuildId} vinculado no tiene pruebas unitarias aprobadas (passed=0 de ${total}).`,
        },
      ],
      evidencia: { buildId: latestBuildId, total, passed, failed, fuente: 'BUILD' },
      requiereRevisionHumana: false,
    };
  }

  // Nivel 2: Respaldo manual (solo si no hay builds vinculados)
  const flag = fields['Custom.EvidenciaPU'] === true;
  const rawUrl = String(fields['Custom.UrlEvidenciaPU'] ?? '').trim();
  const hasUrl = rawUrl.length > 0;
  const validHttps = isValidHttpsUrl(rawUrl);

  if (flag && validHttps) {
    return {
      validador: 'PU',
      resultado: 'OK',
      motivos: [],
      evidencia: { fuente: 'MANUAL', url: rawUrl },
      requiereRevisionHumana: true,
    };
  }

  if (flag || hasUrl) {
    const detail =
      flag && hasUrl && !validHttps
        ? 'Evidencia manual inválida: "URL evidencia PU" debe ser una URL https:// válida.'
        : 'Evidencia manual incompleta: "Evidencia PU" y "URL evidencia PU" deben informarse juntos.';
    return {
      validador: 'PU',
      resultado: 'KO',
      motivos: [{ codigo: 'PU-04', detalle: detail }],
      evidencia: { fuente: 'MANUAL', evidenciaPU: flag, url: hasUrl ? rawUrl : null },
      requiereRevisionHumana: false,
    };
  }

  return {
    validador: 'PU',
    resultado: 'KO',
    motivos: [
      {
        codigo: 'PU-01',
        detalle:
          'No hay evidencia de pruebas unitarias: sin build vinculado y sin evidencia manual (campos "Evidencia PU" y "URL evidencia PU").',
      },
    ],
    evidencia: null,
    requiereRevisionHumana: false,
  };
}

// ---------------------------------------------------------------------------
// 7. AG-04 · Validador QA (QA-01 / QA-02 + coherencia AssignedTo)
// ---------------------------------------------------------------------------
function validateQA(workItem) {
  const fields = workItem.fields || {};
  const qaResponsable = extractIdentity(fields['Custom.QAResponsable']);
  const assignedTo = extractIdentity(fields['System.AssignedTo']);

  if (!qaResponsable || (!qaResponsable.id && !qaResponsable.uniqueName)) {
    return {
      validador: 'QA',
      resultado: 'KO',
      motivos: [
        {
          codigo: 'QA-01',
          detalle: 'No tiene QA responsable asignado en Custom.QAResponsable / System.AssignedTo.',
        },
      ],
      evidencia: {
        qaId: null,
        displayName: null,
        uniqueName: null,
        activo: false,
        accesoProyecto: false,
        assignedToSincronizado: false,
      },
      requiereSincronizarAssignedTo: false,
      requiereRevisionHumana: false,
    };
  }

  if (qaResponsable.inactive) {
    return {
      validador: 'QA',
      resultado: 'KO',
      motivos: [
        {
          codigo: 'QA-02',
          detalle: `El QA responsable asignado (${qaResponsable.displayName}) está inactivo o no tiene acceso al proyecto.`,
        },
      ],
      evidencia: {
        qaId: qaResponsable.id,
        displayName: qaResponsable.displayName,
        uniqueName: qaResponsable.uniqueName,
        activo: false,
        accesoProyecto: false,
        assignedToSincronizado: false,
      },
      requiereSincronizarAssignedTo: false,
      requiereRevisionHumana: false,
    };
  }

  const assignedToSincronizado = sameIdentity(qaResponsable, assignedTo);

  return {
    validador: 'QA',
    resultado: 'OK',
    motivos: [],
    evidencia: {
      qaId: qaResponsable.id,
      displayName: qaResponsable.displayName,
      uniqueName: qaResponsable.uniqueName,
      activo: true,
      accesoProyecto: true,
      assignedToSincronizado,
    },
    requiereSincronizarAssignedTo: !assignedToSincronizado,
    requiereRevisionHumana: false,
  };
}

// ---------------------------------------------------------------------------
// 8. Cálculo de episodio, resolución de desarrollador y tabla D1–D8
// ---------------------------------------------------------------------------
function computeEpisodeFromUpdates(updates, qaReadyState, fallbackRev) {
  let entryRev = null;
  let entryCount = 0;
  let revQA = 0;

  for (const upd of updates || []) {
    const f = upd.fields || {};
    if (f['System.State']) {
      const oldVal = f['System.State'].oldValue;
      const newVal = f['System.State'].newValue;
      if (newVal === qaReadyState && oldVal !== qaReadyState) {
        entryRev = upd.rev ?? upd.id ?? entryRev;
        entryCount += 1;
      }
    }
    if (f['Custom.QAResponsable']) {
      revQA = upd.rev ?? upd.id ?? revQA;
    }
  }

  return {
    episodio: entryRev ?? fallbackRev,
    entryRev: entryRev ?? fallbackRev,
    entryCount: entryCount || 1,
    revQA,
  };
}

function resolveDeveloper(workItem, qaResponsable) {
  const fields = workItem.fields || {};
  const assignedTo = extractIdentity(fields['System.AssignedTo']);
  const resolvedBy = extractIdentity(fields['Microsoft.VSTS.Common.ResolvedBy']);

  if (assignedTo && !sameIdentity(assignedTo, qaResponsable)) {
    return { desarrollador: assignedTo, devNoIdentificado: false };
  }
  if (resolvedBy) {
    return { desarrollador: resolvedBy, devNoIdentificado: false };
  }
  if (assignedTo) {
    return { desarrollador: assignedTo, devNoIdentificado: false };
  }
  return { desarrollador: null, devNoIdentificado: true };
}

function applyDecisionTable({ workItem, dor, pu, qa, episodeInfo, config }) {
  const dorOk = dor.resultado === 'OK';
  const puOk = pu.resultado === 'OK';
  const qaOk = qa.resultado === 'OK';
  const qaResponsable = extractIdentity(workItem.fields?.['Custom.QAResponsable']);
  const { desarrollador, devNoIdentificado } = resolveDeveloper(workItem, qaResponsable);

  let regla;
  let accionEstado = 'NINGUNA';
  let plantilla;
  let motivos = [];
  let observaciones = [];
  let notificaciones = [];
  let claveIdempotencia;

  const ep = episodeInfo.episodio;
  const id = workItem.id;

  if (dorOk && puOk && qaOk) {
    regla = 'D1';
    accionEstado = 'NINGUNA';
    plantilla = 'T-01';
    claveIdempotencia = `${id}:${ep}:LISTA:${qa.evidencia.qaId || qa.evidencia.uniqueName || 'qa'}`;
    notificaciones = [
      {
        canal: 'TEAMS',
        plantilla: 'T-05',
        destinatario: qaResponsable.displayName,
        destinatarioEmail: qaResponsable.uniqueName,
      },
    ];
  } else if (dorOk && puOk && !qaOk) {
    regla = 'D2';
    accionEstado = 'NINGUNA';
    plantilla = 'T-02';
    motivos = [...qa.motivos];
    claveIdempotencia = `${id}:${ep}:FALTA_QA:${episodeInfo.revQA}`;
    notificaciones = [];
  } else {
    // D3–D8: Devolución a desarrollo
    if (dorOk && !puOk && qaOk) {
      regla = 'D3';
      motivos = [...pu.motivos];
      accionEstado = 'DEVOLVER_A_ACTIVE';
    } else if (dorOk && !puOk && !qaOk) {
      regla = 'D4';
      motivos = [...pu.motivos];
      observaciones = [...qa.motivos];
      accionEstado = 'DEVOLVER_A_ACTIVE';
    } else if (!dorOk && puOk && qaOk) {
      regla = 'D5';
      motivos = [...dor.motivos];
      accionEstado = config.dorActionMode === 'SOLO_COMENTAR' ? 'NINGUNA' : 'DEVOLVER_A_ACTIVE';
    } else if (!dorOk && puOk && !qaOk) {
      regla = 'D6';
      motivos = [...dor.motivos];
      observaciones = [...qa.motivos];
      accionEstado = config.dorActionMode === 'SOLO_COMENTAR' ? 'NINGUNA' : 'DEVOLVER_A_ACTIVE';
    } else if (!dorOk && !puOk && qaOk) {
      regla = 'D7';
      motivos = [...dor.motivos, ...pu.motivos];
      accionEstado = 'DEVOLVER_A_ACTIVE';
    } else {
      regla = 'D8';
      motivos = [...dor.motivos, ...pu.motivos];
      observaciones = [...qa.motivos];
      accionEstado = 'DEVOLVER_A_ACTIVE';
    }

    plantilla = 'T-03';
    claveIdempotencia = `${id}:${ep}:DEVOLUCION`;
    notificaciones = [
      {
        canal: 'TEAMS',
        plantilla: 'T-04',
        destinatario: desarrollador ? desarrollador.displayName : config.qaEquipo.displayName,
        destinatarioEmail: desarrollador ? desarrollador.uniqueName : null,
      },
    ];
  }

  return {
    regla,
    accionEstado,
    plantilla,
    motivos,
    observaciones,
    notificaciones,
    claveIdempotencia,
    qaResponsable,
    desarrollador,
    devNoIdentificado: plantilla === 'T-03' ? devNoIdentificado : false,
    requiereSincronizarAssignedTo: regla === 'D1' ? qa.requiereSincronizarAssignedTo : false,
    requiereRevisionHumana: regla === 'D1' ? pu.requiereRevisionHumana : false,
  };
}

// ---------------------------------------------------------------------------
// 9. Verificación de idempotencia en comentarios existentes
// ---------------------------------------------------------------------------
function findDuplicateComment(comments, regla, episodeInfo) {
  const candidates = new Set([
    `Regla ${regla} · episodio ${episodeInfo.episodio}`,
    `Regla ${regla} · episodio ${episodeInfo.entryCount}`,
  ]);

  for (const c of comments || []) {
    const plain = stripHtml(c.text || '');
    for (const marker of candidates) {
      if (plain.includes(marker)) {
        return {
          commentId: c.id ?? null,
          marker,
          createdDate: c.createdDate ?? null,
        };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 10. AG-05 · Renderizado de comentarios HTML y ejecución PATCH/POST
// ---------------------------------------------------------------------------
function renderCommentHtml({ workItem, revForFooter, episodeInfo, decision, pu, workItemUrl, config }) {
  const id = workItem.id;
  const title = escapeHtml(workItem.fields?.['System.Title'] || '(Sin título)');
  const linkHtml = `<a href="${escapeHtml(workItemUrl)}">${escapeHtml(workItemUrl)}</a>`;
  const footer = `— Agente QA Stark · Regla ${decision.regla} · episodio ${episodeInfo.episodio} · corr ${id}:${revForFooter}`;

  if (decision.plantilla === 'T-01') {
    const mention = formatMentionHtml(decision.qaResponsable, 'QA responsable');
    const puText =
      pu.evidencia?.fuente === 'BUILD'
        ? `Build ${pu.evidencia.buildId}: ${pu.evidencia.passed}/${pu.evidencia.total} pruebas OK`
        : `Evidencia manual (<a href="${escapeHtml(pu.evidencia?.url || '')}">${escapeHtml(pu.evidencia?.url || '')}</a>)`;
    const revHumanaLine = decision.requiereRevisionHumana
      ? '<p><em>Evidencia PU manual: requiere revisión del QA</em></p>'
      : '';

    return [
      '<p><strong>[Agente QA] Historia lista para pruebas</strong></p>',
      `<p>${mention} la historia #${id} "${title}" cumple los requisitos de ingreso a QA y está lista para pruebas.</p>`,
      '<ul>',
      `<li><strong>ID:</strong> ${id}</li>`,
      `<li><strong>Título:</strong> ${title}</li>`,
      `<li><strong>Enlace:</strong> ${linkHtml}</li>`,
      '<li><strong>Requisitos de entrada:</strong> OK (4/4)</li>',
      `<li><strong>Evidencia de pruebas unitarias:</strong> ${puText}</li>`,
      `<li><strong>QA responsable:</strong> ${escapeHtml(decision.qaResponsable?.displayName || '')}</li>`,
      '</ul>',
      revHumanaLine,
      `<p>${escapeHtml(footer)}</p>`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (decision.plantilla === 'T-02') {
    const mention = formatMentionHtml(config.qaEquipo, config.qaEquipo.displayName);
    const qaCode = decision.motivos[0]?.codigo || 'QA-01';
    return [
      '<p><strong>[Agente QA] Falta QA responsable</strong></p>',
      `<p>${mention} la historia #${id} "${title}" está en ${escapeHtml(config.qaReadyState)} y no tiene QA responsable asignado (campo "QA Responsable"). Motivo: ${escapeHtml(qaCode)}.</p>`,
      '<p>Por favor, asignen un analista. Al asignarlo, el agente volverá a validar los requisitos antes de notificar que está lista.</p>',
      `<p><strong>Enlace:</strong> ${linkHtml}</p>`,
      `<p>${escapeHtml(footer)}</p>`,
    ].join('\n');
  }

  // T-03 (D3–D8)
  const targetIdentity = decision.desarrollador || config.qaEquipo;
  const mention = formatMentionHtml(targetIdentity, config.qaEquipo.displayName);
  const motivosHtml = decision.motivos
    .map((m) => `<li><strong>[${escapeHtml(m.codigo)}]</strong> ${escapeHtml(m.detalle)}</li>`)
    .join('');
  const obsHtml =
    decision.observaciones.length > 0
      ? `<p><strong>Observaciones (no bloqueantes):</strong> ${decision.observaciones
          .map((o) => `[${escapeHtml(o.codigo)}] ${escapeHtml(o.detalle)}`)
          .join(' ')}</p>`
      : '';

  return [
    `<p><strong>[Agente QA] Historia devuelta a desarrollo (${escapeHtml(config.devReturnState)})</strong></p>`,
    `<p>${mention} la historia #${id} "${title}" fue devuelta de ${escapeHtml(config.qaReadyState)} a ${escapeHtml(config.devReturnState)} porque no cumple los requisitos de ingreso a QA:</p>`,
    `<ol>${motivosHtml}</ol>`,
    obsHtml,
    `<p><strong>Acción requerida:</strong> corrija los puntos indicados y vuelva a mover la historia a ${escapeHtml(config.qaReadyState)}. El agente la revalidará automáticamente.</p>`,
    `<p><strong>Enlace:</strong> ${linkHtml}</p>`,
    `<p>${escapeHtml(footer)}</p>`,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildPatchOperations({ workItem, decision, config }) {
  const rev = workItem.rev;
  const assignedTo = extractIdentity(workItem.fields?.['System.AssignedTo']);

  if (decision.regla === 'D1' && decision.requiereSincronizarAssignedTo && decision.qaResponsable?.uniqueName) {
    return [
      { op: 'test', path: '/rev', value: rev },
      { op: 'add', path: '/fields/System.AssignedTo', value: decision.qaResponsable.uniqueName },
    ];
  }

  if (decision.accionEstado === 'DEVOLVER_A_ACTIVE') {
    const ops = [
      { op: 'test', path: '/rev', value: rev },
      { op: 'add', path: '/fields/System.State', value: config.devReturnState },
    ];
    if (
      decision.desarrollador?.uniqueName &&
      (!assignedTo || !sameIdentity(assignedTo, decision.desarrollador))
    ) {
      ops.push({ op: 'add', path: '/fields/System.AssignedTo', value: decision.desarrollador.uniqueName });
    }
    return ops;
  }

  return [];
}

async function executeStateAndComment({ ado, workItem, episodeInfo, decision, pu, config, dryRun }) {
  const workItemUrl = ado.workItemWebUrl(workItem.id);
  const patchOps = buildPatchOperations({ workItem, decision, config });
  const expectedState =
    decision.accionEstado === 'DEVOLVER_A_ACTIVE'
      ? config.devReturnState
      : workItem.fields?.['System.State'] || config.qaReadyState;

  if (dryRun) {
    const htmlPreview = renderCommentHtml({
      workItem,
      revForFooter: workItem.rev,
      episodeInfo,
      decision,
      pu,
      workItemUrl,
      config,
    });
    return {
      estadoFinal: expectedState,
      revFinal: workItem.rev,
      commentId: null,
      resultado: 'DRY_RUN',
      devNoIdentificado: decision.devNoIdentificado,
      patchPlan: patchOps,
      comentarioPlantilla: decision.plantilla,
      comentarioHtmlLength: htmlPreview.length,
    };
  }

  let revFinal = workItem.rev;
  let estadoFinal = workItem.fields?.['System.State'] || config.qaReadyState;

  if (patchOps.length > 0) {
    const patchRes = await ado.request(
      'PATCH',
      `${ado.projectEnc}/_apis/wit/workitems/${workItem.id}?api-version=${API_VERSION}`,
      patchOps,
      { contentType: 'application/json-patch+json', allowStatuses: [412] }
    );

    if (patchRes.status === 412) {
      return {
        estadoFinal,
        revFinal,
        commentId: null,
        resultado: 'CONFLICTO_REV_412',
        devNoIdentificado: decision.devNoIdentificado,
      };
    }

    revFinal = patchRes.data?.rev ?? revFinal + 1;
    estadoFinal = patchRes.data?.fields?.['System.State'] ?? expectedState;
  }

  const commentHtml = renderCommentHtml({
    workItem,
    revForFooter: revFinal,
    episodeInfo,
    decision,
    pu,
    workItemUrl,
    config,
  });

  try {
    const commentRes = await ado.request(
      'POST',
      `${ado.projectEnc}/_apis/wit/workItems/${workItem.id}/comments?api-version=${COMMENTS_API_VERSION}`,
      { text: commentHtml }
    );
    return {
      estadoFinal,
      revFinal,
      commentId: commentRes.data?.id ?? null,
      resultado: 'OK',
      devNoIdentificado: decision.devNoIdentificado,
    };
  } catch (err) {
    if (patchOps.length > 0 && decision.accionEstado === 'DEVOLVER_A_ACTIVE') {
      return {
        estadoFinal,
        revFinal,
        commentId: null,
        resultado: 'DEVOLUCION_PARCIAL',
        devNoIdentificado: decision.devNoIdentificado,
        error: err.message,
      };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 11. AG-06 · Notificador Teams Adaptive Card (T-04 / T-05)
// ---------------------------------------------------------------------------
function buildAdaptiveCard({ workItem, revFinal, episodeInfo, decision, pu, workItemUrl, config }) {
  const id = workItem.id;
  const title = workItem.fields?.['System.Title'] || '(Sin título)';
  const footer = `— Agente QA Stark · Regla ${decision.regla} · episodio ${episodeInfo.episodio} · corr ${id}:${revFinal}`;

  if (decision.regla === 'D1') {
    const puSummary =
      pu.evidencia?.fuente === 'BUILD'
        ? `Build ${pu.evidencia.buildId}: ${pu.evidencia.passed}/${pu.evidencia.total} OK`
        : `Manual (${pu.evidencia?.url || ''}) — requiere revisión humana`;

    return {
      type: 'message',
      attachments: [
        {
          contentType: 'application/vnd.microsoft.card.adaptive',
          content: {
            $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
            type: 'AdaptiveCard',
            version: '1.4',
            body: [
              { type: 'TextBlock', size: 'Medium', weight: 'Bolder', text: `Historia #${id} lista para pruebas`, color: 'Good' },
              {
                type: 'FactSet',
                facts: [
                  { title: 'ID', value: `#${id}` },
                  { title: 'Título', value: title },
                  { title: 'QA responsable', value: decision.qaResponsable?.displayName || '-' },
                  { title: 'Evidencia PU', value: puSummary },
                ],
              },
              { type: 'TextBlock', isSubtle: true, size: 'Small', wrap: true, text: footer },
            ],
            actions: [{ type: 'Action.OpenUrl', title: 'Abrir en Azure DevOps', url: workItemUrl }],
          },
        },
      ],
    };
  }

  // T-04 (D3–D8)
  const motivosText = decision.motivos.map((m, i) => `${i + 1}. [${m.codigo}] ${m.detalle}`).join('\n');
  const body = [
    {
      type: 'TextBlock',
      size: 'Medium',
      weight: 'Bolder',
      text: `Historia #${id} devuelta a ${config.devReturnState}`,
      color: 'Attention',
    },
    {
      type: 'FactSet',
      facts: [
        { title: 'ID', value: `#${id}` },
        { title: 'Título', value: title },
        { title: 'Regla', value: decision.regla },
        { title: 'Destinatario', value: decision.desarrollador?.displayName || config.qaEquipo.displayName },
      ],
    },
    { type: 'TextBlock', wrap: true, text: `Motivos bloqueantes:\n${motivosText}` },
  ];

  if (decision.observaciones.length > 0) {
    body.push({
      type: 'TextBlock',
      wrap: true,
      isSubtle: true,
      text: `Observaciones (no bloqueantes): ${decision.observaciones.map((o) => `[${o.codigo}] ${o.detalle}`).join(' ')}`,
    });
  }

  body.push({
    type: 'TextBlock',
    wrap: true,
    text: `Acción requerida: corrija los puntos indicados y vuelva a mover la historia a ${config.qaReadyState}.`,
  });
  body.push({ type: 'TextBlock', isSubtle: true, size: 'Small', wrap: true, text: footer });

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body,
          actions: [{ type: 'Action.OpenUrl', title: 'Abrir en Azure DevOps', url: workItemUrl }],
        },
      },
    ],
  };
}

async function sendNotifications({ workItem, revFinal, episodeInfo, decision, pu, workItemUrl, config, dryRun }) {
  if (!decision.notificaciones || decision.notificaciones.length === 0) {
    return { estado: 'NO_APLICA', enviadas: [], fallidas: [] };
  }

  const plantilla = decision.regla === 'D1' ? 'T-05' : 'T-04';
  const webhookUrl = decision.regla === 'D1' ? config.teamsWebhookUrlQa : config.teamsWebhookUrlDev;

  if (dryRun) {
    return {
      estado: webhookUrl ? 'DRY_RUN' : 'OMITIDO_SIN_WEBHOOK',
      plantilla,
      enviadas: [],
      fallidas: [],
    };
  }

  if (!webhookUrl) {
    return {
      estado: 'OMITIDO_SIN_WEBHOOK',
      plantilla,
      enviadas: [],
      fallidas: [],
    };
  }

  const card = buildAdaptiveCard({ workItem, revFinal, episodeInfo, decision, pu, workItemUrl, config });
  const target = decision.notificaciones[0];

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    });
    if (!res.ok) {
      const txt = await res.text();
      return {
        estado: 'FALLIDA',
        enviadas: [],
        fallidas: [
          {
            canal: 'TEAMS',
            plantilla,
            destinatario: target.destinatario,
            error: `HTTP ${res.status}: ${txt.slice(0, 200)}`,
          },
        ],
      };
    }
    return {
      estado: 'OK',
      enviadas: [
        {
          canal: 'TEAMS',
          plantilla,
          destinatario: target.destinatario,
          estado: 'OK',
          fallbackUsado: false,
        },
      ],
      fallidas: [],
    };
  } catch (err) {
    return {
      estado: 'FALLIDA',
      enviadas: [],
      fallidas: [
        {
          canal: 'TEAMS',
          plantilla,
          destinatario: target.destinatario,
          error: err.message,
        },
      ],
    };
  }
}

// ---------------------------------------------------------------------------
// 12. AG-00 · Orquestador principal por Work Item ID
// ---------------------------------------------------------------------------
export async function evaluateWorkItemById(workItemId, options = {}) {
  const wiId = Number(workItemId);
  if (!Number.isInteger(wiId) || wiId <= 0) {
    throw new Error(`workItemId inválido: ${workItemId}`);
  }

  const config = options.config || loadConfig();
  const dryRun = Boolean(options.dryRun);
  const routedEvent = options.routedEvent || null;
  const ado = createAdoClient(config);

  for (let attempt = 1; attempt <= MAX_PATCH_RETRIES; attempt += 1) {
    // Lectura fresca común: Work Item + Updates + Iteración actual + Comentarios
    const [wiRes, updatesRes, iterRes, commentsRes] = await Promise.all([
      ado.request('GET', `${ado.projectEnc}/_apis/wit/workitems/${wiId}?$expand=relations&api-version=${API_VERSION}`),
      ado.request('GET', `${ado.projectEnc}/_apis/wit/workItems/${wiId}/updates?api-version=${API_VERSION}`),
      ado.request('GET', `${ado.teamPath}/_apis/work/teamsettings/iterations?$timeframe=current&api-version=${API_VERSION}`, undefined, {
        allowStatuses: [404],
      }),
      ado.request('GET', `${ado.projectEnc}/_apis/wit/workItems/${wiId}/comments?api-version=${COMMENTS_API_VERSION}`),
    ]);

    const workItem = wiRes.data;
    const updates = updatesRes.data?.value || [];
    const currentIteration = iterRes.data?.value?.[0] || null;
    const comments = commentsRes.data?.comments || [];
    const fields = workItem.fields || {};
    const rev = workItem.rev ?? fields['System.Rev'] ?? 0;
    const correlationId = routedEvent?.correlationId || `${wiId}:${rev}`;
    const workItemType = fields['System.WorkItemType'] || '';
    const currentState = fields['System.State'] || '';

    // Verificar tipo
    if (workItemType !== 'User Story') {
      return {
        correlationId,
        workItemId: wiId,
        rev,
        titulo: fields['System.Title'] || '',
        estadoActual: currentState,
        dryRun,
        ignorar: true,
        codigoIgnorar: 'IGN-TIPO',
        resultado: 'IGN-TIPO',
        evaluadoEn: toAstParts(new Date()).isoAst,
      };
    }

    // Verificar estado actual == ADO_STATE_QA_READY
    if (currentState !== config.qaReadyState) {
      return {
        correlationId,
        workItemId: wiId,
        rev,
        titulo: fields['System.Title'] || '',
        estadoActual: currentState,
        estadoEsperado: config.qaReadyState,
        dryRun,
        ignorar: true,
        codigoIgnorar: 'IGN-NO-RESOLVED',
        resultado: 'IGN-NO-RESOLVED',
        evaluadoEn: toAstParts(new Date()).isoAst,
      };
    }

    // Calcular episodio y ejecutar validadores en paralelo sin cortocircuito
    const episodeInfo = computeEpisodeFromUpdates(updates, config.qaReadyState, rev);
    const [dor, pu, qa] = await Promise.all([
      Promise.resolve(validateDoR(workItem, currentIteration)),
      validatePU(workItem, ado),
      Promise.resolve(validateQA(workItem)),
    ]);

    const decision = applyDecisionTable({ workItem, dor, pu, qa, episodeInfo, config });
    const duplicate = findDuplicateComment(comments, decision.regla, episodeInfo);

    if (duplicate) {
      return {
        correlationId,
        workItemId: wiId,
        rev,
        titulo: fields['System.Title'] || '',
        estadoActual: currentState,
        dryRun,
        ignorar: false,
        episodio: episodeInfo.episodio,
        entryCount: episodeInfo.entryCount,
        regla: decision.regla,
        accionEstado: decision.accionEstado,
        claveIdempotencia: decision.claveIdempotencia,
        resultado: 'SIN_ACCION_DUPLICADA',
        idempotencia: {
          duplicado: true,
          comentarioExistenteId: duplicate.commentId,
          marcadorDetectado: duplicate.marker,
        },
        validadores: { dor, pu, qa },
        motivos: decision.motivos,
        observaciones: decision.observaciones,
        notificacion: { estado: 'OMITIDO_DUPLICADO', enviadas: [], fallidas: [] },
        evaluadoEn: toAstParts(new Date()).isoAst,
      };
    }

    // AG-05: Estado y comentario
    const ag05 = await executeStateAndComment({
      ado,
      workItem,
      episodeInfo,
      decision,
      pu,
      config,
      dryRun,
    });

    if (ag05.resultado === 'CONFLICTO_REV_412' && attempt < MAX_PATCH_RETRIES) {
      continue;
    }

    // AG-06: Notificaciones (solo si AG-05 OK o en dry-run informativo)
    const ag06 =
      ag05.resultado === 'OK' || ag05.resultado === 'DRY_RUN'
        ? await sendNotifications({
            workItem,
            revFinal: ag05.revFinal,
            episodeInfo,
            decision,
            pu,
            workItemUrl: ado.workItemWebUrl(wiId),
            config,
            dryRun,
          })
        : { estado: 'OMITIDO_POR_AG05', enviadas: [], fallidas: [] };

    return {
      correlationId,
      workItemId: wiId,
      rev,
      titulo: fields['System.Title'] || '',
      estadoActual: currentState,
      dryRun,
      ignorar: false,
      episodio: episodeInfo.episodio,
      entryCount: episodeInfo.entryCount,
      regla: decision.regla,
      accionEstado: decision.accionEstado,
      claveIdempotencia: decision.claveIdempotencia,
      resultado: ag05.resultado,
      idempotencia: { duplicado: false, comentarioExistenteId: null, marcadorDetectado: null },
      validadores: { dor, pu, qa },
      motivos: decision.motivos,
      observaciones: decision.observaciones,
      gestorEstado: ag05,
      notificacion: ag06,
      evaluadoEn: toAstParts(new Date()).isoAst,
    };
  }

  throw new Error(`Conflicto de concurrencia persistente (HTTP 412) tras ${MAX_PATCH_RETRIES} intentos en WI #${wiId}.`);
}

// ---------------------------------------------------------------------------
// 13. Handler HTTP / Webhook (usado por webhook-server.mjs y CLI --payload)
// ---------------------------------------------------------------------------
function getHeaderCaseInsensitive(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

export async function handleWebhookRequest(headers = {}, body = null, config = loadConfig(), options = {}) {
  if (config.webhookSecret) {
    const provided = String(getHeaderCaseInsensitive(headers, 'x-qa-webhook-secret') || '').trim();
    if (!provided || provided !== config.webhookSecret) {
      return {
        statusCode: 401,
        body: {
          ok: false,
          error: 'Unauthorized: cabecera X-QA-Webhook-Secret inválida o ausente.',
        },
      };
    }
  }

  const routed = routeWebhookEvent(body, config);
  if (routed.ignorar) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        routed,
        evaluation: null,
      },
    };
  }

  const evaluation = await evaluateWorkItemById(routed.workItemId, {
    config,
    dryRun: Boolean(options.dryRun),
    routedEvent: routed,
  });

  return {
    statusCode: 200,
    body: {
      ok: true,
      routed,
      evaluation,
    },
  };
}

// ---------------------------------------------------------------------------
// 14. CLI directa
// ---------------------------------------------------------------------------
function parseCliArgs(argv) {
  const args = { id: null, payload: null, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--id' && argv[i + 1]) {
      args.id = Number(argv[++i]);
    } else if (tok === '--payload' && argv[i + 1]) {
      args.payload = argv[++i];
    } else if (tok === '--dry-run') {
      args.dryRun = true;
    }
  }
  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.id && !args.payload) {
    console.error('Uso:');
    console.error('  node scripts/evaluar-historia.mjs --id <WI_ID> [--dry-run]');
    console.error('  node scripts/evaluar-historia.mjs --payload <ruta.json> [--dry-run]');
    process.exitCode = 1;
    return;
  }

  const config = loadConfig();

  if (args.payload) {
    const payloadPath = path.isAbsolute(args.payload) ? args.payload : path.resolve(process.cwd(), args.payload);
    const raw = fs.readFileSync(payloadPath, 'utf8');
    const parsed = JSON.parse(raw);
    const headers = config.webhookSecret ? { 'x-qa-webhook-secret': config.webhookSecret } : {};
    const result = await handleWebhookRequest(headers, parsed, config, { dryRun: args.dryRun });
    console.log(JSON.stringify(result.body, null, 2));
    return;
  }

  const evaluation = await evaluateWorkItemById(args.id, { config, dryRun: args.dryRun });
  console.log(JSON.stringify(evaluation, null, 2));
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  runCli().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exitCode = 1;
  });
}
