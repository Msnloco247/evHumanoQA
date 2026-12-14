#!/usr/bin/env node
/**
 * Generador productivo de Reporte Semanal de Pruebas QA desde Azure DevOps.
 * Sin dependencias externas (Node.js >= 20, fetch nativo).
 *
 * Variables leídas desde .env o entorno:
 *   - ADO_ORG_URL           (requerida) Ej. https://dev.azure.com/mi-org
 *   - ADO_PROJECT           (requerida) Nombre del proyecto en Azure DevOps
 *   - AZURE_DEVOPS_EXT_PAT  (requerida en modo Basic) Personal Access Token (Read Work Items / Test)
 *   - SYSTEM_ACCESSTOKEN    (requerida en modo Bearer / Azure Pipelines) Token OAuth $(System.AccessToken)
 *   - ADO_AUTH_SCHEME       (opcional)  Basic (defecto) | Bearer
 *   - ADO_TEAM              (opcional)  Nombre del equipo; si se omite usa el equipo por defecto
 *   - ADO_REPORT_OUT        (opcional)  Ruta de salida HTML (por defecto docs/reporte-semanal-sprint.html)
 *   - ADO_CUTOFF_ISO        (opcional)  Fecha/hora de corte ISO-8601 (por defecto hora actual)
 *   - ADO_STATE_QA_READY    (opcional)  Estado de ingreso a QA (por defecto Pendiente QA)
 *   - ADO_STATE_DEV_RETURN  (opcional)  Estado de devolución a desarrollo (por defecto Desarrollo)
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const API_VERSION = '7.1';
const AST_OFFSET_MS = -4 * 60 * 60 * 1000; // America/Santo_Domingo (UTC-4, sin DST)
const SERVICE_ACCOUNT_PATTERNS = [
  /build service/i,
  /^svc[-_.]/i,
  /project collection/i,
  /azure pipelines/i,
  /service principal/i,
];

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

function getConfig() {
  const fileEnv = loadEnvFile(path.join(REPO_ROOT, '.env'));
  const read = (k, fallback = '') => {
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
  const reportOut = read('ADO_REPORT_OUT', 'docs/reporte-semanal-sprint.html');
  const cutoffIso = read('ADO_CUTOFF_ISO');
  const qaReadyState = read('ADO_STATE_QA_READY', 'Pendiente QA');
  const devReturnState = read('ADO_STATE_DEV_RETURN', 'Desarrollo');
  const reportMode = read('ADO_REPORT_MODE', 'AUTO').toUpperCase();

  const missing = [];
  if (!orgUrl) missing.push('ADO_ORG_URL');
  if (!project) missing.push('ADO_PROJECT');
  if (!authToken) missing.push(useBearer ? 'SYSTEM_ACCESSTOKEN' : 'AZURE_DEVOPS_EXT_PAT');
  if (missing.length > 0) {
    throw new Error(`Faltan variables requeridas en .env o entorno: ${missing.join(', ')}`);
  }

  const cutoffDate = cutoffIso ? new Date(cutoffIso) : new Date();
  if (Number.isNaN(cutoffDate.getTime())) {
    throw new Error(`ADO_CUTOFF_ISO no es una fecha ISO-8601 válida: ${cutoffIso}`);
  }

  return {
    orgUrl,
    project,
    pat,
    authScheme,
    authToken,
    team,
    reportOut: path.isAbsolute(reportOut) ? reportOut : path.join(REPO_ROOT, reportOut),
    cutoffDate,
    qaReadyState,
    devReturnState,
    reportMode,
  };
}

// ---------------------------------------------------------------------------
// 2. Utilidades de fecha (AST UTC-4), identidades y escape HTML
// ---------------------------------------------------------------------------
function toAstParts(dateInput) {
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
    dateIso: `${yyyy}-${mm}-${dd}`,
    dateTime: `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss} AST`,
    isoAst: `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}-04:00`,
    isoUtc: d.toISOString(),
  };
}

function formatDateOnly(dateInput) {
  if (!dateInput) return 'No definida';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'No definida';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractIdentity(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    const match = clean.match(/^(.+?)\s*<([^>]+)>$/);
    if (match) {
      return { displayName: match[1].trim(), uniqueName: match[2].trim() };
    }
    return { displayName: clean, uniqueName: clean };
  }
  if (typeof raw === 'object') {
    const displayName = (raw.displayName || raw.name || raw.uniqueName || '').trim();
    const uniqueName = (raw.uniqueName || raw.mailAddress || raw.id || displayName).trim();
    if (!displayName && !uniqueName) return null;
    return { displayName: displayName || uniqueName, uniqueName: uniqueName || displayName };
  }
  return null;
}

function isServiceAccount(identity) {
  if (!identity) return true;
  const hay = `${identity.displayName} ${identity.uniqueName}`;
  return SERVICE_ACCOUNT_PATTERNS.some((rx) => rx.test(hay));
}

function identityKey(identity) {
  return (identity.uniqueName || identity.displayName).toLowerCase();
}

function parseWorkItemIdFromUrl(url) {
  if (!url) return null;
  const m = String(url).match(/\/workItems\/(\d+)$/i);
  return m ? Number(m[1]) : null;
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

  async function request(method, relativeOrAbsUrl, body = undefined, { allowStatuses = [] } = {}) {
    const url = relativeOrAbsUrl.startsWith('http')
      ? relativeOrAbsUrl
      : `${config.orgUrl}/${relativeOrAbsUrl.replace(/^\/+/, '')}`;

    const headers = {
      Authorization: authHeader,
      Accept: 'application/json',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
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

  async function getWorkItemsExpanded(ids) {
    const uniqueIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueIds.length === 0) return [];
    const results = [];
    const chunkSize = 200;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const res = await request(
        'GET',
        `${projectEnc}/_apis/wit/workitems?ids=${chunk.join(',')}&$expand=relations&api-version=${API_VERSION}`
      );
      if (Array.isArray(res.data?.value)) {
        results.push(...res.data.value);
      }
    }
    return results;
  }

  return {
    projectEnc,
    teamPath,
    request,
    getWorkItemsExpanded,
    workItemWebUrl: (id) => `${config.orgUrl}/${projectEnc}/_workitems/edit/${id}`,
  };
}

// ---------------------------------------------------------------------------
// 4. Paso A: Iteración actual real
// ---------------------------------------------------------------------------
async function fetchCurrentIteration(ado) {
  const res = await ado.request(
    'GET',
    `${ado.teamPath}/_apis/work/teamsettings/iterations?$timeframe=current&api-version=${API_VERSION}`
  );
  const items = res.data?.value || [];
  if (items.length === 0) {
    throw new Error('No se encontró una iteración actual ($timeframe=current) configurada en el equipo.');
  }
  const current = items[0];
  return {
    id: current.id,
    name: current.name,
    path: current.path,
    startDate: current.attributes?.startDate || null,
    finishDate: current.attributes?.finishDate || null,
  };
}

// ---------------------------------------------------------------------------
// 5. Paso B: Historias del sprint actual
// ---------------------------------------------------------------------------
async function fetchSprintUserStories(ado) {
  const wiql = [
    'SELECT [System.Id]',
    'FROM WorkItems',
    'WHERE [System.TeamProject] = @project',
    "  AND [System.WorkItemType] = 'User Story'",
    '  AND [System.IterationPath] = @CurrentIteration',
    "  AND [System.State] <> 'Removed'",
    'ORDER BY [System.Id] ASC',
  ].join('\n');

  const wiqlRes = await ado.request(
    'POST',
    `${ado.teamPath}/_apis/wit/wiql?api-version=${API_VERSION}`,
    { query: wiql }
  );

  const ids = (wiqlRes.data?.workItems || []).map((w) => w.id);
  const workItems = await ado.getWorkItemsExpanded(ids);
  workItems.sort((a, b) => a.id - b.id);
  return { wiql, workItems };
}

// ---------------------------------------------------------------------------
// 6. Resolución de relaciones 1 salto y 2 saltos (Story -> Child Task -> Test Cases)
// ---------------------------------------------------------------------------
async function buildTestCaseGraph(ado, stories) {
  const directTcByStory = new Map();
  const childIdsByStory = new Map();
  const allChildIds = [];
  const allDirectTcIds = [];

  for (const story of stories) {
    const directTcs = [];
    const childIds = [];
    for (const rel of story.relations || []) {
      const targetId = parseWorkItemIdFromUrl(rel.url);
      if (!targetId) continue;
      if (rel.rel === 'Microsoft.VSTS.Common.TestedBy-Forward') {
        directTcs.push(targetId);
        allDirectTcIds.push(targetId);
      } else if (rel.rel === 'System.LinkTypes.Hierarchy-Forward') {
        childIds.push(targetId);
        allChildIds.push(targetId);
      }
    }
    directTcByStory.set(story.id, directTcs);
    childIdsByStory.set(story.id, childIds);
  }

  const childItems = await ado.getWorkItemsExpanded(allChildIds);
  const childById = new Map(childItems.map((wi) => [wi.id, wi]));

  const indirectTcByStory = new Map(); // storyId -> Array<{ tcId, viaTaskId }>
  const allIndirectTcIds = [];

  for (const story of stories) {
    const indirect = [];
    for (const childId of childIdsByStory.get(story.id) || []) {
      const child = childById.get(childId);
      if (!child) continue;
      const childType = child.fields?.['System.WorkItemType'] || '';
      if (childType !== 'Task') continue;
      for (const rel of child.relations || []) {
        if (rel.rel === 'Microsoft.VSTS.Common.TestedBy-Forward') {
          const tcId = parseWorkItemIdFromUrl(rel.url);
          if (tcId) {
            indirect.push({ tcId, viaTaskId: childId });
            allIndirectTcIds.push(tcId);
          }
        }
      }
    }
    indirectTcByStory.set(story.id, indirect);
  }

  const tcItems = await ado.getWorkItemsExpanded([...allDirectTcIds, ...allIndirectTcIds]);
  const tcById = new Map(
    tcItems
      .filter((wi) => (wi.fields?.['System.WorkItemType'] || '') === 'Test Case')
      .map((wi) => [wi.id, wi])
  );

  // Mapa inverso TestCaseId -> Set<StoryId>
  const storiesByTcId = new Map();
  const linkSummaryByStory = new Map();

  for (const story of stories) {
    const directValid = (directTcByStory.get(story.id) || []).filter((id) => tcById.has(id));
    const indirectValid = (indirectTcByStory.get(story.id) || []).filter((e) => tcById.has(e.tcId));
    const viaTasks = [...new Set(indirectValid.map((e) => e.viaTaskId))];
    const allTcs = [...new Set([...directValid, ...indirectValid.map((e) => e.tcId)])];

    for (const tcId of allTcs) {
      if (!storiesByTcId.has(tcId)) storiesByTcId.set(tcId, new Set());
      storiesByTcId.get(tcId).add(story.id);
    }

    linkSummaryByStory.set(story.id, {
      directTcIds: directValid,
      indirectEntries: indirectValid,
      viaTaskIds: viaTasks,
      allTcIds: allTcs,
    });
  }

  return { childById, tcById, storiesByTcId, linkSummaryByStory };
}

// ---------------------------------------------------------------------------
// 7. Paso C: Detección TEST_PLANS vs FALLBACK_WIT y atribución
// ---------------------------------------------------------------------------
async function detectTestPlansMode(ado) {
  const probe = await ado.request(
    'GET',
    `${ado.projectEnc}/_apis/testplan/plans?api-version=${API_VERSION}`,
    undefined,
    { allowStatuses: [403, 404] }
  );

  if (probe.ok) {
    const plansCount = probe.data?.count ?? probe.data?.value?.length ?? 0;
    return {
      mode: 'TEST_PLANS',
      probeStatus: probe.status,
      plansCount,
      probeDetail: `API Test Plans disponible (HTTP ${probe.status}, ${plansCount} plan(es)).`,
    };
  }

  const errorCode = probe.data?.typeKey || probe.data?.errorCode || '';
  const rawMsg = probe.data?.message || probe.rawText?.slice(0, 200) || '';
  const tfMatch = rawMsg.match(/TF\d+/i);
  const tfCode = tfMatch ? tfMatch[0].toUpperCase() : '';
  const detailParts = [`HTTP ${probe.status}`];
  if (tfCode) detailParts.push(tfCode);
  if (errorCode) detailParts.push(errorCode);
  return {
    mode: 'FALLBACK_WIT',
    probeStatus: probe.status,
    probeDetail: `${detailParts.join(' · ')} — Conmutación automática a FALLBACK_WIT (sin licencia de Azure Test Plans).`,
  };
}

async function evaluateTestPlansMode(ado, config, iteration, stories, graph) {
  const startUtc = iteration.startDate
    ? new Date(iteration.startDate).toISOString()
    : new Date(config.cutoffDate.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const cutoffUtc = config.cutoffDate.toISOString();

  const runsRes = await ado.request(
    'GET',
    `${ado.projectEnc}/_apis/test/runs?minLastUpdatedDate=${encodeURIComponent(startUtc)}&maxLastUpdatedDate=${encodeURIComponent(cutoffUtc)}&includeRunDetails=true&api-version=${API_VERSION}`
  );
  const runs = runsRes.data?.value || [];

  // storyId -> Map<analystKey, { identity, resultsCount, sources: Set<string> }>
  const attributionsByStory = new Map();
  const automatedByStory = new Map();

  for (const run of runs) {
    if (!run.id) continue;
    const resResults = await ado.request(
      'GET',
      `${ado.projectEnc}/_apis/test/Runs/${run.id}/results?detailsToInclude=WorkItems&api-version=${API_VERSION}`
    );
    const testResults = resResults.data?.value || [];

    for (const r of testResults) {
      if (r.state !== 'Completed') continue;
      if (!['Passed', 'Failed', 'Blocked'].includes(r.outcome)) continue;
      const completed = r.completedDate ? new Date(r.completedDate) : null;
      if (!completed || completed > config.cutoffDate) continue;

      const tcId = r.testCase?.id ? Number(r.testCase.id) : null;
      if (!tcId) continue;
      const linkedStories = graph.storiesByTcId.get(tcId);
      if (!linkedStories || linkedStories.size === 0) continue;

      const runBy = extractIdentity(r.runBy);
      const isAuto = Boolean(r.automatedTestName) || r.isAutomated === true || isServiceAccount(runBy);

      for (const storyId of linkedStories) {
        if (isAuto) {
          if (!automatedByStory.has(storyId)) automatedByStory.set(storyId, 0);
          automatedByStory.set(storyId, automatedByStory.get(storyId) + 1);
          continue;
        }
        if (!attributionsByStory.has(storyId)) attributionsByStory.set(storyId, new Map());
        const m = attributionsByStory.get(storyId);
        const key = identityKey(runBy);
        if (!m.has(key)) {
          m.set(key, { identity: runBy, resultsCount: 0, sources: new Set() });
        }
        const entry = m.get(key);
        entry.resultsCount += 1;
        entry.sources.add(`Test Run #${run.id} (runBy)`);
      }
    }
  }

  const included = [];
  const excluded = [];

  for (const story of stories) {
    const analystMap = attributionsByStory.get(story.id);
    if (analystMap && analystMap.size > 0) {
      const analysts = [...analystMap.values()].map((a) => ({
        identity: a.identity,
        source: `Test Plans · ${a.resultsCount} resultado(s) ejecutado(s) (${[...a.sources].slice(0, 2).join(', ')})`,
      }));
      included.push({ story, analysts });
    } else {
      const autoCount = automatedByStory.get(story.id) || 0;
      const state = story.fields?.['System.State'] || 'Desconocido';
      const reason =
        autoCount > 0
          ? `Solo cuenta con ${autoCount} ejecución(es) automatizada(s) de pipeline (sin analista QA humano en Test Plans).`
          : `Estado ${state} sin resultados de Test Plans completados antes de la fecha de corte.`;
      excluded.push({ story, reason });
    }
  }

  return { included, excluded };
}

function evaluateFallbackWitMode(config, stories, graph) {
  const qaStates = new Set([config.qaReadyState, 'Resolved', 'Closed']);
  const devStates = new Set([config.devReturnState, 'Active']);
  const included = [];
  const excluded = [];

  for (const story of stories) {
    const fields = story.fields || {};
    const state = fields['System.State'] || 'Desconocido';
    const qaResponsable = extractIdentity(fields['Custom.QAResponsable']);
    const assignedTo = extractIdentity(fields['System.AssignedTo']);
    const links = graph.linkSummaryByStory.get(story.id) || {
      directTcIds: [],
      indirectEntries: [],
      viaTaskIds: [],
      allTcIds: [],
    };

    const hasTestCases = links.allTcIds.length > 0;
    const analystsMap = new Map();

    // 1. Atribución por Test Cases vinculados (directos o 2 saltos vía Child Task)
    if (hasTestCases) {
      const linkDesc =
        links.viaTaskIds.length > 0 && links.directTcIds.length > 0
          ? `${links.allTcIds.length} Test Cases (${links.directTcIds.length} directos + ${links.indirectEntries.length} vía Task #${links.viaTaskIds.join(', #')})`
          : links.viaTaskIds.length > 0
            ? `${links.allTcIds.length} Test Cases vinculados vía Child Task #${links.viaTaskIds.join(', #')}`
            : `${links.allTcIds.length} Test Cases vinculados (Tested By directo)`;

      // Revisar ejecutores en Test Cases (Custom.QAEjecutor / AssignedTo / ChangedBy) o en la Child Task
      for (const tcId of links.allTcIds) {
        const tc = graph.tcById.get(tcId);
        if (!tc) continue;
        const tf = tc.fields || {};
        const candidate =
          extractIdentity(tf['Custom.QAEjecutor']) ||
          extractIdentity(tf['System.AssignedTo']) ||
          extractIdentity(tf['System.ChangedBy']);
        if (candidate && !isServiceAccount(candidate)) {
          const key = identityKey(candidate);
          if (!analystsMap.has(key)) {
            analystsMap.set(key, {
              identity: candidate,
              source: `FALLBACK_WIT · ${linkDesc}`,
            });
          }
        }
      }

      // Si no se resolvió en los Test Cases, revisar la Child Task
      if (analystsMap.size === 0) {
        for (const taskId of links.viaTaskIds) {
          const task = graph.childById.get(taskId);
          if (!task) continue;
          const tkf = task.fields || {};
          const candidate =
            extractIdentity(tkf['Custom.QAEjecutor']) ||
            extractIdentity(tkf['System.AssignedTo']) ||
            extractIdentity(tkf['System.ChangedBy']);
          if (candidate && !isServiceAccount(candidate)) {
            const key = identityKey(candidate);
            if (!analystsMap.has(key)) {
              analystsMap.set(key, {
                identity: candidate,
                source: `FALLBACK_WIT · ${linkDesc}`,
              });
            }
          }
        }
      }

      // Último respaldo con Test Cases vinculados: Custom.QAResponsable
      if (analystsMap.size === 0 && qaResponsable && !isServiceAccount(qaResponsable)) {
        analystsMap.set(identityKey(qaResponsable), {
          identity: qaResponsable,
          source: `FALLBACK_WIT · ${linkDesc} + Custom.QAResponsable`,
        });
      }
    }

    // 2. Historias actualmente en estado QA (Pendiente QA / Resolved / Closed) sin Test Cases:
    //    exigir identidad humana asignada y coincidente en Custom.QAResponsable y System.AssignedTo
    const hasHumanQa = Boolean(qaResponsable && !isServiceAccount(qaResponsable));
    const hasHumanAssigned = Boolean(assignedTo && !isServiceAccount(assignedTo));
    const qaMatchesAssigned =
      hasHumanQa && hasHumanAssigned && identityKey(qaResponsable) === identityKey(assignedTo);

    if (analystsMap.size === 0 && qaStates.has(state) && qaMatchesAssigned) {
      analystsMap.set(identityKey(qaResponsable), {
        identity: qaResponsable,
        source: `FALLBACK_WIT · Custom.QAResponsable y System.AssignedTo en estado ${state}`,
      });
    }

    if (analystsMap.size > 0) {
      included.push({ story, analysts: [...analystsMap.values()] });
    } else {
      let reason;
      if (devStates.has(state)) {
        reason = `Estado ${state} sin Test Cases vinculados (devuelta a desarrollo / pendiente de reingreso a QA).`;
      } else if (qaStates.has(state) && (!hasHumanQa || !hasHumanAssigned)) {
        reason = 'Sin QA asignado en Custom.QAResponsable / System.AssignedTo (pendiente de asignación QA).';
      } else if (qaStates.has(state) && !qaMatchesAssigned) {
        reason = `Custom.QAResponsable (${qaResponsable.displayName}) no coincide con System.AssignedTo (${assignedTo.displayName}); pendiente de sincronización QA.`;
      } else {
        reason = `Estado ${state} sin Test Cases vinculados ni asignación QA activa.`;
      }
      excluded.push({ story, reason });
    }
  }

  return { included, excluded };
}

// ---------------------------------------------------------------------------
// 8. Agregación de métricas y consistencia
// ---------------------------------------------------------------------------
function buildReportModel(config, iteration, modeInfo, wiql, allStories, evalResult, ado, generatedAt) {
  const analystGroupsMap = new Map();
  let conFechaFinSi = 0;
  let sinFechaFinNo = 0;
  let historiasCoejecutadas = 0;
  let subtotalParticipaciones = 0;

  const includedSummaries = evalResult.included.map(({ story, analysts }) => {
    const f = story.fields || {};
    const rawFechaFin = f['Custom.FechaFinPruebas'] || null;
    const fechaFinAst = rawFechaFin ? toAstParts(rawFechaFin) : null;
    const tieneFechaFin = Boolean(fechaFinAst);
    if (tieneFechaFin) conFechaFinSi += 1;
    else sinFechaFinNo += 1;

    if (analysts.length > 1) historiasCoejecutadas += 1;
    subtotalParticipaciones += analysts.length;

    const storyRecord = {
      id: story.id,
      rev: story.rev ?? f['System.Rev'] ?? '-',
      title: f['System.Title'] || '(Sin título)',
      state: f['System.State'] || 'Desconocido',
      url: ado.workItemWebUrl(story.id),
      tieneFechaFin,
      fechaFinFormatted: fechaFinAst ? fechaFinAst.dateTime : null,
      fechaFinIso: fechaFinAst ? fechaFinAst.isoAst : null,
      analysts,
    };

    for (const a of analysts) {
      const key = identityKey(a.identity);
      if (!analystGroupsMap.has(key)) {
        analystGroupsMap.set(key, {
          key,
          displayName: a.identity.displayName,
          uniqueName: a.identity.uniqueName,
          rows: [],
        });
      }
      const coAnalysts = analysts
        .filter((other) => identityKey(other.identity) !== key)
        .map((other) => other.identity.displayName);

      analystGroupsMap.get(key).rows.push({
        ...storyRecord,
        source: a.source,
        coAnalysts,
      });
    }

    return storyRecord;
  });

  const analystGroups = [...analystGroupsMap.values()]
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))
    .map((g) => ({
      ...g,
      rows: g.rows.sort((a, b) => a.id - b.id),
      countSi: g.rows.filter((r) => r.tieneFechaFin).length,
      countNo: g.rows.filter((r) => !r.tieneFechaFin).length,
    }));

  const excludedSummaries = evalResult.excluded
    .map(({ story, reason }) => {
      const f = story.fields || {};
      return {
        id: story.id,
        rev: story.rev ?? f['System.Rev'] ?? '-',
        title: f['System.Title'] || '(Sin título)',
        state: f['System.State'] || 'Desconocido',
        url: ado.workItemWebUrl(story.id),
        reason,
      };
    })
    .sort((a, b) => a.id - b.id);

  const totalHistoriasUnicas = includedSummaries.length;
  const ajusteCoejecucion = subtotalParticipaciones - totalHistoriasUnicas;
  const pctSi = totalHistoriasUnicas > 0 ? Math.round((conFechaFinSi / totalHistoriasUnicas) * 100) : 0;
  const pctNo = totalHistoriasUnicas > 0 ? Math.round((sinFechaFinNo / totalHistoriasUnicas) * 100) : 0;

  const auditItems = allStories.map((s) => ({
    id: s.id,
    rev: s.rev ?? s.fields?.['System.Rev'] ?? '-',
    state: s.fields?.['System.State'] || '-',
  }));

  const hashPayload = JSON.stringify({
    project: config.project,
    iteration: iteration.path,
    mode: modeInfo.mode,
    cutoffUtc: config.cutoffDate.toISOString(),
    auditItems,
  });
  const integrityHash = crypto.createHash('sha256').update(hashPayload).digest('hex');

  return {
    project: config.project,
    orgUrl: config.orgUrl,
    states: {
      qaReady: config.qaReadyState,
      devReturn: config.devReturnState,
    },
    iteration,
    modeInfo,
    wiql,
    cutoff: toAstParts(config.cutoffDate),
    generated: toAstParts(generatedAt),
    kpis: {
      totalSprintStories: allStories.length,
      totalHistoriasUnicas,
      totalExcluidas: excludedSummaries.length,
      conFechaFinSi,
      sinFechaFinNo,
      pctSi,
      pctNo,
      analistasActivos: analystGroups.length,
      historiasCoejecutadas,
      subtotalParticipaciones,
      ajusteCoejecucion,
    },
    analystGroups,
    excludedSummaries,
    auditItems,
    integrityHash,
  };
}

// ---------------------------------------------------------------------------
// 9. Renderizado HTML corporativo, responsive e imprimible a PDF
// ---------------------------------------------------------------------------
function renderHtml(model) {
  const { project, states, iteration, modeInfo, wiql, cutoff, generated, kpis, analystGroups, excludedSummaries, auditItems, integrityHash } = model;

  const sprintDates = `${formatDateOnly(iteration.startDate)} — ${formatDateOnly(iteration.finishDate)}`;
  const modeBadgeClass = modeInfo.mode === 'TEST_PLANS' ? 'badge-mode-tp' : 'badge-mode-fb';

  const analystSectionsHtml =
    analystGroups.length === 0
      ? `<div class="empty-box">No se registraron historias con ejecución QA atribuible antes del corte (${escapeHtml(cutoff.dateTime)}).</div>`
      : analystGroups
          .map((group) => {
            const rowsHtml = group.rows
              .map((row) => {
                const fechaBadge = row.tieneFechaFin
                  ? `<span class="badge badge-yes">Sí</span><div class="sub-meta">${escapeHtml(row.fechaFinFormatted)}</div>`
                  : `<span class="badge badge-no">No</span>`;
                const coNote =
                  row.coAnalysts.length > 0
                    ? `<div class="sub-meta">Co-ejecutada con: ${escapeHtml(row.coAnalysts.join(', '))}</div>`
                    : '';
                const stateClass =
                  row.state === 'Closed'
                    ? 'state-closed'
                    : row.state === states.qaReady || row.state === 'Resolved'
                      ? 'state-resolved'
                      : 'state-active';

                return `
                  <tr>
                    <td class="col-id">#${row.id}</td>
                    <td class="col-title">
                      <div class="story-title">${escapeHtml(row.title)}</div>
                      ${coNote}
                    </td>
                    <td class="col-link">
                      <a href="${escapeHtml(row.url)}" target="_blank" rel="noopener noreferrer" class="ado-link">Abrir en ADO &#8599;</a>
                    </td>
                    <td class="col-fecha">${fechaBadge}</td>
                    <td class="col-state"><span class="state-pill ${stateClass}">${escapeHtml(row.state)}</span></td>
                    <td class="col-source">
                      <div class="rev-tag">Rev. ${escapeHtml(row.rev)}</div>
                      <div class="source-text">${escapeHtml(row.source)}</div>
                    </td>
                  </tr>`;
              })
              .join('\n');

            return `
              <section class="analyst-card">
                <div class="analyst-header">
                  <div>
                    <h3>${escapeHtml(group.displayName)}</h3>
                    <div class="analyst-email">${escapeHtml(group.uniqueName)}</div>
                  </div>
                  <div class="analyst-stats">
                    <span class="stat-chip">${group.rows.length} historia${group.rows.length === 1 ? '' : 's'}</span>
                    <span class="stat-chip chip-yes">Sí: ${group.countSi}</span>
                    <span class="stat-chip chip-no">No: ${group.countNo}</span>
                  </div>
                </div>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Título</th>
                        <th>Enlace</th>
                        <th>¿Tiene fecha fin de pruebas?</th>
                        <th>Estado</th>
                        <th>Revisión / Fuente</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rowsHtml}
                    </tbody>
                  </table>
                </div>
              </section>`;
          })
          .join('\n');

  const excludedHtml =
    excludedSummaries.length === 0
      ? `<div class="empty-box">Todas las User Stories del sprint actual fueron incluidas en el reporte.</div>`
      : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Título</th>
                <th>Enlace</th>
                <th>Estado</th>
                <th>Revisión</th>
                <th>Motivo técnico de exclusión</th>
              </tr>
            </thead>
            <tbody>
              ${excludedSummaries
                .map(
                  (ex) => `
                <tr>
                  <td class="col-id">#${ex.id}</td>
                  <td class="col-title">${escapeHtml(ex.title)}</td>
                  <td class="col-link"><a href="${escapeHtml(ex.url)}" target="_blank" rel="noopener noreferrer" class="ado-link">Abrir en ADO &#8599;</a></td>
                  <td class="col-state"><span class="state-pill state-active">${escapeHtml(ex.state)}</span></td>
                  <td class="col-rev">Rev. ${escapeHtml(ex.rev)}</td>
                  <td class="col-reason">${escapeHtml(ex.reason)}</td>
                </tr>`
                )
                .join('\n')}
            </tbody>
          </table>
        </div>`;

  const auditListText = auditItems.map((i) => `#${i.id} (Rev. ${i.rev}, ${i.state})`).join(' · ') || 'Sin registros';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reporte Semanal QA — ${escapeHtml(project)} · ${escapeHtml(iteration.name)}</title>
  <style>
    :root {
      --bg: #f4f6f9;
      --surface: #ffffff;
      --border: #dde3ec;
      --text: #1b263b;
      --muted: #5a6a85;
      --primary: #0b4f8a;
      --primary-soft: #e8f1fa;
      --yes-bg: #e6f6ec;
      --yes-fg: #137333;
      --no-bg: #fdecec;
      --no-fg: #b42318;
      --warn-bg: #fff6e5;
      --warn-fg: #9a5b00;
      --radius: 10px;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }

    .container {
      max-width: 1180px;
      margin: 28px auto;
      padding: 0 20px 48px;
    }

    .report-header {
      background: linear-gradient(135deg, #0b3960 0%, #0b4f8a 100%);
      color: #ffffff;
      border-radius: var(--radius);
      padding: 26px 30px;
      box-shadow: 0 6px 20px rgba(11, 57, 96, 0.14);
      margin-bottom: 22px;
    }

    .header-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
    }

    .report-header h1 {
      margin: 0 0 6px;
      font-size: 1.55rem;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .report-subtitle {
      margin: 0;
      font-size: 0.95rem;
      color: rgba(255, 255, 255, 0.88);
    }

    .mode-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }

    .badge-mode-tp {
      background: #dcfce7;
      color: #14532d;
    }

    .badge-mode-fb {
      background: #fef3c7;
      color: #78350f;
    }

    .meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.2);
    }

    .meta-item .label {
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: rgba(255, 255, 255, 0.74);
      margin-bottom: 2px;
    }

    .meta-item .value {
      font-size: 0.93rem;
      font-weight: 600;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin-bottom: 24px;
    }

    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px 20px;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
    }

    .kpi-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .kpi-value {
      font-size: 2rem;
      font-weight: 700;
      margin: 6px 0 4px;
      color: var(--text);
    }

    .kpi-sub {
      font-size: 0.82rem;
      color: var(--muted);
    }

    .kpi-yes .kpi-value { color: var(--yes-fg); }
    .kpi-no .kpi-value { color: var(--no-fg); }
    .kpi-primary .kpi-value { color: var(--primary); }

    .section-title {
      font-size: 1.12rem;
      font-weight: 700;
      color: var(--text);
      margin: 26px 0 12px;
      padding-bottom: 6px;
      border-bottom: 2px solid var(--border);
    }

    .analyst-card, .panel-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      margin-bottom: 18px;
      overflow: hidden;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
    }

    .analyst-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 14px 20px;
      background: #f8fafd;
      border-bottom: 1px solid var(--border);
    }

    .analyst-header h3 {
      margin: 0;
      font-size: 1.02rem;
      color: var(--primary);
    }

    .analyst-email {
      font-size: 0.82rem;
      color: var(--muted);
    }

    .analyst-stats {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .stat-chip {
      font-size: 0.78rem;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--primary-soft);
      color: var(--primary);
    }

    .chip-yes { background: var(--yes-bg); color: var(--yes-fg); }
    .chip-no { background: var(--no-bg); color: var(--no-fg); }

    .table-wrap {
      width: 100%;
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
    }

    th {
      text-align: left;
      font-size: 0.75rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      background: #fafbfd;
      padding: 11px 14px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }

    td {
      padding: 12px 14px;
      border-bottom: 1px solid #edf1f7;
      vertical-align: top;
    }

    tr:last-child td { border-bottom: none; }

    .col-id {
      font-weight: 700;
      color: var(--primary);
      white-space: nowrap;
    }

    .story-title {
      font-weight: 600;
      color: var(--text);
    }

    .sub-meta {
      font-size: 0.78rem;
      color: var(--muted);
      margin-top: 3px;
    }

    .ado-link {
      color: var(--primary);
      text-decoration: none;
      font-weight: 600;
      white-space: nowrap;
    }

    .ado-link:hover { text-decoration: underline; }

    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
    }

    .badge-yes { background: var(--yes-bg); color: var(--yes-fg); }
    .badge-no { background: var(--no-bg); color: var(--no-fg); }

    .state-pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 6px;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .state-resolved { background: #e8f1fa; color: #0b4f8a; }
    .state-closed { background: #e6f6ec; color: #137333; }
    .state-active { background: #fff4e5; color: #9a5b00; }

    .rev-tag {
      font-weight: 700;
      font-size: 0.8rem;
      color: var(--text);
    }

    .source-text {
      font-size: 0.8rem;
      color: var(--muted);
    }

    .empty-box {
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: var(--radius);
      padding: 20px;
      color: var(--muted);
      font-size: 0.9rem;
    }

    .audit-body {
      padding: 18px 20px;
      font-size: 0.85rem;
    }

    .audit-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }

    .audit-box {
      background: #f8fafd;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px 14px;
    }

    .audit-box .label {
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      font-weight: 700;
      margin-bottom: 4px;
    }

    pre.wiql-block {
      margin: 8px 0 0;
      padding: 12px 14px;
      background: #0f172a;
      color: #e2e8f0;
      border-radius: 8px;
      font-size: 0.8rem;
      overflow-x: auto;
      font-family: Consolas, "Courier New", monospace;
    }

    .consistency-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
      padding: 12px 14px;
      background: #eef6ff;
      border: 1px solid #c9dff7;
      border-radius: 8px;
      font-size: 0.84rem;
      margin-top: 12px;
    }

    .footer {
      margin-top: 26px;
      text-align: center;
      font-size: 0.78rem;
      color: var(--muted);
    }

    @media (max-width: 900px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
    }

    @media (max-width: 560px) {
      .kpi-grid { grid-template-columns: 1fr; }
      .report-header { padding: 20px; }
    }

    @media print {
      body { background: #ffffff; }
      .container { max-width: 100%; margin: 0; padding: 0; }
      .report-header { box-shadow: none; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .analyst-card, .panel-card, .kpi-card { box-shadow: none; break-inside: avoid; }
      .ado-link { color: #0b4f8a; }
    }
  </style>
</head>
<body>
  <main class="container">
    <header class="report-header">
      <div class="header-top">
        <div>
          <h1>Reporte Semanal de Pruebas QA</h1>
          <p class="report-subtitle">Seguimiento de historias de usuario del sprint actual — Azure DevOps</p>
        </div>
        <span class="mode-badge ${modeBadgeClass}">MODO: ${escapeHtml(modeInfo.mode)}</span>
      </div>

      <div class="meta-grid">
        <div class="meta-item">
          <div class="label">Proyecto</div>
          <div class="value">${escapeHtml(project)}</div>
        </div>
        <div class="meta-item">
          <div class="label">Sprint / Iteración actual</div>
          <div class="value">${escapeHtml(iteration.path)}</div>
        </div>
        <div class="meta-item">
          <div class="label">Vigencia del Sprint</div>
          <div class="value">${escapeHtml(sprintDates)}</div>
        </div>
        <div class="meta-item">
          <div class="label">Fecha y hora de corte (AST)</div>
          <div class="value">${escapeHtml(cutoff.dateTime)}</div>
        </div>
      </div>
    </header>

    <section class="kpi-grid" aria-label="Indicadores clave">
      <div class="kpi-card kpi-primary">
        <div class="kpi-label">Historias con pruebas</div>
        <div class="kpi-value">${kpis.totalHistoriasUnicas}</div>
        <div class="kpi-sub">de ${kpis.totalSprintStories} User Stories en el sprint</div>
      </div>
      <div class="kpi-card kpi-yes">
        <div class="kpi-label">Con fecha fin de pruebas (Sí)</div>
        <div class="kpi-value">${kpis.conFechaFinSi}</div>
        <div class="kpi-sub">${kpis.pctSi}% de las historias incluidas</div>
      </div>
      <div class="kpi-card kpi-no">
        <div class="kpi-label">Sin fecha fin de pruebas (No)</div>
        <div class="kpi-value">${kpis.sinFechaFinNo}</div>
        <div class="kpi-sub">${kpis.pctNo}% pendientes de fecha fin</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Analistas ejecutores</div>
        <div class="kpi-value">${kpis.analistasActivos}</div>
        <div class="kpi-sub">Co-ejecuciones: ${kpis.historiasCoejecutadas}</div>
      </div>
    </section>

    <h2 class="section-title">Detalle por Analista Ejecutor</h2>
    ${analystSectionsHtml}

    <h2 class="section-title">Historias Excluidas del Sprint (${kpis.totalExcluidas})</h2>
    <section class="panel-card">
      ${excludedHtml}
    </section>

    <h2 class="section-title">Verificación y Auditoría</h2>
    <section class="panel-card">
      <div class="audit-body">
        <div class="audit-grid">
          <div class="audit-box">
            <div class="label">Modo operativo detectado</div>
            <div><strong>${escapeHtml(modeInfo.mode)}</strong> — ${escapeHtml(modeInfo.probeDetail)}</div>
          </div>
          <div class="audit-box">
            <div class="label">Estados configurados del proceso</div>
            <div><strong>Ingreso QA:</strong> ${escapeHtml(states.qaReady)} <span class="source-text">(compat: Resolved, Closed)</span></div>
            <div><strong>Devolución / Desarrollo:</strong> ${escapeHtml(states.devReturn)} <span class="source-text">(compat: Active)</span></div>
          </div>
          <div class="audit-box">
            <div class="label">Timestamps de ejecución y corte</div>
            <div><strong>Corte AST:</strong> ${escapeHtml(cutoff.isoAst)}</div>
            <div><strong>Corte UTC:</strong> ${escapeHtml(cutoff.isoUtc)}</div>
            <div><strong>Generado:</strong> ${escapeHtml(generated.isoAst)}</div>
          </div>
          <div class="audit-box">
            <div class="label">Integridad del conjunto (SHA-256)</div>
            <div style="word-break:break-all;font-family:Consolas,monospace;font-size:0.78rem;">${escapeHtml(integrityHash)}</div>
          </div>
        </div>

        <div class="audit-box" style="margin-bottom:14px;">
          <div class="label">Work Items leídos desde Azure DevOps REST API v${API_VERSION}</div>
          <div>${escapeHtml(auditListText)}</div>
        </div>

        <div class="audit-box">
          <div class="label">Consulta WIQL ejecutada</div>
          <pre class="wiql-block">${escapeHtml(wiql)}</pre>
        </div>

        <div class="consistency-bar">
          <div><strong>Consistencia de analistas:</strong> Subtotal participaciones (${kpis.subtotalParticipaciones}) &minus; Ajuste co-ejecución (${kpis.ajusteCoejecucion}) = <strong>${kpis.totalHistoriasUnicas} historias únicas</strong></div>
          <div><strong>Cobertura del sprint:</strong> Incluidas (${kpis.totalHistoriasUnicas}) + Excluidas (${kpis.totalExcluidas}) = <strong>${kpis.totalSprintStories} User Stories totales</strong></div>
        </div>
      </div>
    </section>

    <footer class="footer">
      Agente QA Stark (AG-07) · Azure DevOps REST API v${API_VERSION} · Zona horaria: America/Santo_Domingo (AST, UTC-4)
    </footer>
  </main>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// 10. Flujo principal
// ---------------------------------------------------------------------------
async function main() {
  const generatedAt = new Date();
  const config = getConfig();
  const ado = createAdoClient(config);

  const iteration = await fetchCurrentIteration(ado);
  const { wiql, workItems: stories } = await fetchSprintUserStories(ado);
  const graph = await buildTestCaseGraph(ado, stories);
  let modeInfo =
    config.reportMode === 'FALLBACK_WIT'
      ? {
          mode: 'FALLBACK_WIT',
          probeStatus: 0,
          plansCount: 0,
          probeDetail: 'Modo FALLBACK_WIT seleccionado explícitamente por configuración (ADO_REPORT_MODE).',
        }
      : await detectTestPlansMode(ado);

  let evalResult;
  if (modeInfo.mode === 'TEST_PLANS') {
    const tpResult = await evaluateTestPlansMode(ado, config, iteration, stories, graph);
    if (tpResult.included.length === 0 && (modeInfo.plansCount ?? 0) === 0 && config.reportMode !== 'TEST_PLANS') {
      modeInfo = {
        mode: 'FALLBACK_WIT',
        probeStatus: modeInfo.probeStatus,
        plansCount: 0,
        probeDetail: `API Test Plans respondió HTTP ${modeInfo.probeStatus} con 0 planes y 0 ejecuciones manuales en la ventana — conmutación automática a FALLBACK_WIT.`,
      };
      evalResult = evaluateFallbackWitMode(config, stories, graph);
    } else {
      evalResult = tpResult;
    }
  } else {
    evalResult = evaluateFallbackWitMode(config, stories, graph);
  }

  const model = buildReportModel(config, iteration, modeInfo, wiql, stories, evalResult, ado, generatedAt);
  const html = renderHtml(model);

  fs.mkdirSync(path.dirname(config.reportOut), { recursive: true });
  fs.writeFileSync(config.reportOut, html, 'utf8');

  console.log('=== Reporte Semanal QA generado con éxito ===');
  console.log(`Proyecto:           ${model.project}`);
  console.log(`Sprint actual:      ${model.iteration.path} (${formatDateOnly(model.iteration.startDate)} - ${formatDateOnly(model.iteration.finishDate)})`);
  console.log(`Corte (AST):        ${model.cutoff.dateTime}`);
  console.log(`Modo operativo:     ${model.modeInfo.mode} (${model.modeInfo.probeDetail})`);
  console.log(`Estados proceso:    QA=${model.states.qaReady} | Desarrollo=${model.states.devReturn}`);
  console.log(`Historias sprint:   ${model.kpis.totalSprintStories} totales | ${model.kpis.totalHistoriasUnicas} incluidas | ${model.kpis.totalExcluidas} excluidas`);
  console.log(`Fecha fin pruebas:  Sí=${model.kpis.conFechaFinSi} (${model.kpis.pctSi}%) | No=${model.kpis.sinFechaFinNo} (${model.kpis.pctNo}%)`);
  console.log(`Analistas activos:  ${model.kpis.analistasActivos} (co-ejecuciones: ${model.kpis.historiasCoejecutadas})`);
  for (const g of model.analystGroups) {
    console.log(`  - ${g.displayName}: ${g.rows.map((r) => `#${r.id} [${r.tieneFechaFin ? 'Sí' : 'No'}]`).join(', ')}`);
  }
  if (model.excludedSummaries.length > 0) {
    console.log('Historias excluidas:');
    for (const ex of model.excludedSummaries) {
      console.log(`  - #${ex.id} (${ex.state}): ${ex.reason}`);
    }
  }
  console.log(`Archivo HTML:       ${config.reportOut}`);
  console.log(`SHA-256 auditoría:  ${model.integrityHash}`);
}

main().catch((err) => {
  console.error('Error al generar el reporte semanal QA:', err.message);
  process.exit(1);
});
