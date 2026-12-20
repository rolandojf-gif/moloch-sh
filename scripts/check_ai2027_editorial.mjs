#!/usr/bin/env node
/* MOLOCH.SH · auditoría editorial quincenal de AI 2027.

   Usa la API REST directa de Gemini (modelo Helium con Search Grounding, sin dependencias) para:
     1. Leer el estado actual de data/curated/ai2027.json y data/i18n/en/ai2027.json.
     2. Buscar novedades verificadas en fuentes primarias (ai-2027.com, AI Futures Project, METR y Epoch AI).
     3. Comprobar HTTP 200 en toda URL nueva, dominio primario permitido, ausencia de duplicados y
        paridad estricta ES/EN (mismas cifras, marcas {x} y sin rastros de español en EN) antes de escribir nada.
     4. Escribir los cambios verificados y un resumen Markdown en .ai2027-pr-summary.md para el cuerpo de la PR.

   Uso:
     GEMINI_API_KEY=... node scripts/check_ai2027_editorial.mjs [--dry-run]
     GEMINI_MODEL=gemini-helium (por defecto) */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const AI2027_PATH = path.join(ROOT, 'data/curated/ai2027.json');
const EN_PATH = path.join(ROOT, 'data/i18n/en/ai2027.json');
const SUMMARY_PATH = path.join(ROOT, '.ai2027-pr-summary.md');

export const DEFAULT_MODEL = 'gemini-helium';
export const PRIMARY_HOSTS = new Set([
  'ai-2027.com',
  'www.ai-2027.com',
  'blog.aifutures.org',
  'aifutures.org',
  'www.aifutures.org',
  'aifuturesmodel.com',
  'www.aifuturesmodel.com',
  'metr.org',
  'www.metr.org',
  'epoch.ai',
  'www.epoch.ai'
]);

export const SCENARIO_HOSTS = new Set([
  'ai-2027.com',
  'www.ai-2027.com',
  'blog.aifutures.org',
  'aifutures.org',
  'www.aifutures.org',
  'aifuturesmodel.com',
  'www.aifuturesmodel.com'
]);

const DAYMONTH = /^\d{4}-\d{2}(-\d{2})?$/;
const EVID_TYPES = new Set(['medida', 'declarada', 'valoración de los autores', 'contexto']);
const REV_TYPES = new Set(['texto', 'valoracion']);
const USER_AGENT = 'moloch-sh-editorial/1.0 (+https://github.com/rolandojf-gif/moloch-sh)';

const REVISION_OUT_OF_SCOPE = /\b(sb\s*\d+|proyecto de ley|legislation|legislaci[oó]n|bill\b|ensayo de pol[ií]tica|policy\s+(?:proposal|essay|brief)|propuesta de pol[ií]tica|propuesta regulatoria|regulatory proposal|gobernanza|governance|vcad|compute[- ]reallocation|reasignaci[oó]n de c[oó]mputo|pacing[- ]ai|deployment[- ]lag|safety-case-based pacing|respalda el proyecto|endors(?:e|es|ing)\b)\b/i;
const REVISION_IN_SCOPE = /\b(mediana|median|ritmo|pace|velocidad|speed|probabilidad|probability|plazos?|timelines?|escenario|scenario|correcci[oó]n|corregid[oa]|actualizaci[oó]n|update|grading|evaluaci[oó]n de (?:las )?predicciones|balance|suplemento|pr[oó]logo|changelog|hitos?|milestones?|sar\b|ted-ai|programador sobrehumano|superhuman|despegue|takeoff|aifuturesmodel)\b/i;
const VIGENCIA_SIGNAL = /\b(metodolog[ií]a|methodology|methodological|bayesian[oa]?|bayesiano|saturad[oa]|saturated|saturaci[oó]n|saturation|techo|ceiling|ya no se actualiza|no longer.*updated|dej[oó] de actualizar|discontinued|descontinuad[oa]|deprecad[oa]|deprecated|error(?:es)?|correcci[oó]n|correction|corrected|errata|disponibilidad|availability|acceso|access|retirad[oa]|removed|recalibr|nueva versi[oó]n|new version|cambio de escala|scale change|fiabilidad|fiable|reliable|redacted|censurad[oa]|congelad[oa]|frozen|aviso editorial|editorial notice|cobertura de la fuente|source coverage|p[aá]gina archivada|archived)\b/i;
const VIGENCIA_THEMATIC_URL = /\/(?:data-insights|notes|gradient-updates)\//i;
const VAGUE_JUSTIFICACION = /\b(afinidad tem[aá]tica|thematic affinity|tema similar|similar topic|contexto general|general context|relacionado con (?:la )?ia|related to ai|relevante en general|generally relevant|inter[eé]s general|general interest)\b/i;

const hostOf = raw => { try { return new URL(raw).hostname.toLowerCase(); } catch { return ''; } };

/* revision: SOLO cambios reales en texto, fechas, medianas o estimaciones de ritmo/probabilidad de AI 2027 / AI Futures Project. */
export function validateRevisionScope(item) {
  const host = hostOf(item?.url || '');
  if (!SCENARIO_HOSTS.has(host)) {
    return { ok: false, reason: 'revision solo admite cambios del escenario AI 2027 / AI Futures Project, no análisis externos' };
  }
  const combined = `${item?.url || ''} ${item?.texto_es || ''} ${item?.texto_en || ''}`;
  const isDirectScenarioSite = host === 'ai-2027.com' || host === 'www.ai-2027.com';
  if (!isDirectScenarioSite && REVISION_OUT_OF_SCOPE.test(combined)) {
    return { ok: false, reason: 'fuera de alcance para revision: propuesta legislativa, gobernanza o ensayo de política' };
  }
  if (!isDirectScenarioSite && !REVISION_IN_SCOPE.test(combined)) {
    return { ok: false, reason: 'fuera de alcance para revision: no modifica texto, fechas, medianas ni ritmo/probabilidad del escenario' };
  }
  return { ok: true };
}

/* vigencia: SOLO cambios metodológicos, corrección de errores, saturación de benchmarks o cambios de acceso/disponibilidad. */
export function validateVigenciaScope(item) {
  const combined = `${item?.fuente_es || ''} ${item?.fuente_en || ''} ${item?.texto_es || ''} ${item?.texto_en || ''}`;
  const hasValiditySignal = VIGENCIA_SIGNAL.test(combined);
  if (!hasValiditySignal) {
    return { ok: false, reason: 'fuera de alcance para vigencia: paper o data insight temático sin cambio metodológico, corrección, saturación ni disponibilidad de fuente' };
  }
  if (VIGENCIA_THEMATIC_URL.test(item?.url || '') && !/\b(metodolog[ií]a|methodology|error(?:es)?|correcci[oó]n|correction|errata|saturad[oa]|saturated|saturaci[oó]n|techo|ceiling|ya no se actualiza|no longer.*updated|discontinued|descontinuad[oa]|disponibilidad|availability|acceso|access|cambio de escala|recalibr)\b/i.test(combined)) {
    return { ok: false, reason: 'fuera de alcance para vigencia: data insight o nota temática debe ir a evidencia:<hito> o descartarse' };
  }
  return { ok: true };
}

/* evidencia:<hito>: exige justificación breve concreta ligada al hito; descarta encajes vagos por afinidad temática. */
export function validateEvidenciaRelevance(item) {
  const just = String(item?.justificacion || '').trim();
  if (!just) return { ok: false, reason: 'evidencia sin justificación ligada al hito concreto' };
  if (just.length < 15 || just.split(/\s+/).length < 3) {
    return { ok: false, reason: 'justificación demasiado escueta para vincular la evidencia al hito' };
  }
  if (VAGUE_JUSTIFICACION.test(just)) {
    return { ok: false, reason: 'justificación vaga por afinidad temática; descartada' };
  }
  return { ok: true };
}

/* Paridad numérica idéntica a tests/i18n.test.mjs: distingue signo, potencias de diez y unidades equivalentes. */
export function extractNums(s, lang) {
  return [...String(s).matchAll(/(?<![\w])[+−-]?\d+(?:[.,]\d+)*|(?<=[\w])\d+(?:[.,]\d+)*/g)].map(m => {
    const raw = m[0].replace('−', '-');
    const value = Number(lang === 'es'
      ? raw.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')
      : raw.replace(/,(?=\d{3}(?:\D|$))/g, ''));
    const tail = String(s).slice(m.index + m[0].length);
    const unit = /^\s*(?:de\s+)?(billones|trillion|mil millones|billion|millones|millón|million|M\$|B\b|K\b)/i.exec(tail)?.[1]?.toLowerCase();
    const impliedMillions = lang === 'es' && /\.\d{3}(?:\D|$)/.test(raw) && /\bmillones\b/i.test(String(s));
    const scale = unit === 'billones' || unit === 'trillion' ? 1e12
      : unit === 'mil millones' || unit === 'billion' || unit === 'b' ? 1e9
        : unit === 'millones' || unit === 'millón' || unit === 'million' || unit === 'm$' || impliedMillions ? 1e6
          : unit === 'k' ? 1e3 : 1;
    return (value * scale).toPrecision(12);
  }).sort().join(' ');
}

const marks = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

export function checkParity(es, en) {
  if (typeof es !== 'string' || typeof en !== 'string' || !es.trim() || !en.trim()) {
    return { ok: false, reason: 'texto vacío en ES o EN' };
  }
  if (marks(es) !== marks(en)) {
    return { ok: false, reason: `marcas {x} distintas (${marks(es)} ≠ ${marks(en)})` };
  }
  const nes = extractNums(es, 'es'), nen = extractNums(en, 'en');
  if (nes !== nen) {
    return { ok: false, reason: `cifras distintas ES/EN (${nes} ≠ ${nen})` };
  }
  const plain = en.replace(/\{\w+\}/g, ' ');
  if (/[áíóúñ¿¡]/i.test(plain) || (/[é]/i.test(plain.replace(/communiqué/gi, '')))) {
    return { ok: false, reason: 'el texto EN conserva caracteres españoles' };
  }
  return { ok: true };
}

export function isAllowedPrimaryUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && PRIMARY_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export async function verifyUrlHttp200(url, fetchImpl = fetch) {
  if (!isAllowedPrimaryUrl(url)) return { ok: false, status: null, reason: 'URL fuera de dominios primarios permitidos' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    let res = await fetchImpl(url, { method: 'HEAD', redirect: 'follow', headers: { 'user-agent': USER_AGENT }, signal: ctrl.signal });
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await fetchImpl(url, { method: 'GET', redirect: 'follow', headers: { 'user-agent': USER_AGENT }, signal: ctrl.signal });
    }
    if (res.status !== 200) return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
    return { ok: true, status: 200, finalUrl: res.url || url };
  } catch (e) {
    return { ok: false, status: null, reason: e.message || 'error de red' };
  } finally {
    clearTimeout(timer);
  }
}

export function extractJsonPayload(text) {
  const cleaned = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const first = cleaned.indexOf('{'), last = cleaned.lastIndexOf('}');
  if (first < 0 || last <= first) throw new Error('la respuesta de Gemini no contiene un objeto JSON');
  return JSON.parse(cleaned.slice(first, last + 1));
}

export function buildPrompt(ai2027, today) {
  const hitos = (ai2027.lineas || []).flatMap(l => (l.hitos || []).map(h => ({
    id: h.id,
    titulo: h.titulo,
    plazo: h.plazo,
    ultima_revision: (h.revisiones || []).map(r => r.fecha).sort().at(-1) || null,
    ultima_evidencia: (h.evidencia || []).map(e => e.fecha).filter(Boolean).sort().at(-1) || null
  })));
  const lastRev = (ai2027.revisiones || []).map(r => r.fecha).sort().at(-1) || '2026-08-16';
  const existingUrls = [...new Set([
    ...(ai2027.revisiones || []).map(r => r.url),
    ...(ai2027.vigencia || []).map(v => v.url),
    ...(ai2027.lineas || []).flatMap(l => (l.hitos || []).flatMap(h => [
      ...(h.revisiones || []).map(r => r.url),
      ...(h.evidencia || []).map(e => e.url).filter(Boolean)
    ]))
  ])];

  return `Hoy es ${today}. Audita novedades verificadas sobre el escenario AI 2027 EXCLUSIVAMENTE en fuentes primarias permitidas:
- https://ai-2027.com/ y https://ai-2027.com/about
- https://blog.aifutures.org/ y https://www.aifuturesmodel.com/
- https://metr.org/ (horizontes temporales, evaluaciones de aceleración de I+D, informes trimestrales)
- https://epoch.ai/ (ECI, MirrorCode, chips, centros de datos, ingresos relevantes para los hitos)

Estado actual del repositorio (actualizado: ${ai2027.actualizado}; última revisión global: ${lastRev}):
Hitos registrados: ${JSON.stringify(hitos)}
URLs ya registradas (NO repitas entradas que ya estén cubiertas): ${JSON.stringify(existingUrls)}

Reglas estrictas de clasificación y relevancia:
1. Devuelve SOLO novedades publicadas DESPUÉS de lo ya registrado y verificadas directamente en una de las fuentes primarias anteriores mediante Google Search. Si no hay novedades verificadas que cumplan el criterio de destino, devuelve listas vacías.
2. \`revisiones\` (y \`hito_updates\` con \`destino: "revision"\`): SOLO cambios reales en el texto, fechas, medianas o estimaciones de ritmo/probabilidad del escenario AI 2027 / AI Futures Project (dominios ai-2027.com, blog.aifutures.org, aifuturesmodel.com). RECHAZA propuestas de ley (p. ej. SB 27), ensayos de política, propuestas de gobernanza o reasignación de cómputo (VCAD/pacing) y análisis externos.
3. \`vigencia\`: SOLO avisos de cambio metodológico, corrección de errores, saturación de benchmarks o cambios de acceso/disponibilidad/mantenimiento en las fuentes que usa el observatorio. RECHAZA papers o data insights temáticos (deben ir a \`hito_updates\` con \`destino: "evidencia"\` si contrastan un hito concreto, o descartarse).
4. \`hito_updates\` con \`destino: "evidencia"\`: exige un campo \`justificacion\` breve (1 frase concreta) explicando qué dato específico contrasta el hito \`hito_id\`; DESCARTA encajes vagos por mera afinidad temática.
5. NUNCA inventes cifras, fechas ni URLs. Toda URL debe pertenecer a ai-2027.com, blog.aifutures.org, aifuturesmodel.com, metr.org o epoch.ai y responder HTTP 200.
6. Redacta en español (es-ES, decimales con coma, estilo periodístico neutro) e inglés británico (en-GB, decimales con punto, sin tildes ni caracteres españoles).
7. Las cifras numéricas y unidades equivalentes deben coincidir EXACTAMENTE entre ES y EN (por ejemplo: «1,9×» ↔ «1.9×», «5 meses» ↔ «5 months», «27,4 millones» ↔ «27.4 million»).
8. Nunca propongas modificar predicciones originales ni citas literales.

Responde EXCLUSIVAMENTE con un objeto JSON con este esquema:
{
  "revisiones": [
    { "fecha": "YYYY-MM-DD", "tipo": "texto|valoracion", "url": "https://...", "texto_es": "...", "texto_en": "..." }
  ],
  "vigencia": [
    { "fecha": "YYYY-MM-DD", "url": "https://...", "fuente_es": "...", "fuente_en": "...", "texto_es": "...", "texto_en": "..." }
  ],
  "hito_updates": [
    { "hito_id": "id_existente", "destino": "revision|evidencia", "tipo": "medida|declarada|valoración de los autores|contexto", "fecha": "YYYY-MM-DD", "url": "https://...", "fuente_es": "...", "fuente_en": "...", "justificacion": "1 frase concreta ligada al hito (obligatoria si destino=evidencia)", "texto_es": "...", "texto_en": "..." }
  ]
}`;
}

async function queryGemini({ apiKey, model, prompt, fetchImpl = fetch }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { responseMimeType: 'application/json' }
  };
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map(p => p.text || '').join('\n').trim();
  if (!text) throw new Error('Gemini API devolvió una respuesta vacía');
  return extractJsonPayload(text);
}

/* Registra un campo traducible en la memoria EN: en `same` (sin duplicados) si es idéntico en ES y EN, o en `exact`. */
export function registerTranslation(enDict, esRaw, enRaw) {
  const es = String(esRaw || '').trim();
  const en = String(enRaw ?? esRaw ?? '').trim();
  if (!es) return;
  enDict.exact = enDict.exact || {};
  enDict.same = Array.isArray(enDict.same) ? enDict.same : [];
  if (es === en) {
    if (!enDict.same.includes(es) && !Object.prototype.hasOwnProperty.call(enDict.exact, es)) {
      enDict.same.push(es);
      enDict.same.sort((a, b) => a.localeCompare(b, 'en'));
    }
  } else {
    enDict.exact[es] = en;
    const idx = enDict.same.indexOf(es);
    if (idx >= 0) enDict.same.splice(idx, 1);
  }
}

/* Aplica únicamente los candidatos que pasan esquema, deduplicación, HTTP 200 y paridad ES/EN. */
export async function verifyAndApplyProposals(ai2027, enDict, proposals, { today, verifyUrl = verifyUrlHttp200 } = {}) {
  const nextA7 = structuredClone(ai2027);
  const nextEn = structuredClone(enDict);
  nextEn.exact = nextEn.exact || {};
  nextEn.same = Array.isArray(nextEn.same) ? nextEn.same : [];
  const accepted = [], rejected = [];

  const hitoMap = new Map();
  for (const l of nextA7.lineas || []) for (const h of l.hitos || []) hitoMap.set(h.id, h);

  const urlCache = new Map();
  const checkUrl = async url => {
    if (!urlCache.has(url)) urlCache.set(url, await verifyUrl(url));
    return urlCache.get(url);
  };

  for (const r of proposals?.revisiones || []) {
    if (!DAYMONTH.test(r?.fecha || '') || !REV_TYPES.has(r?.tipo)) {
      rejected.push({ kind: 'revision', url: r?.url, reason: 'fecha o tipo no válidos' });
      continue;
    }
    const par = checkParity(r.texto_es, r.texto_en);
    if (!par.ok) { rejected.push({ kind: 'revision', url: r.url, reason: `paridad ES/EN: ${par.reason}` }); continue; }
    const dup = (nextA7.revisiones || []).some(x => (x.url === r.url && x.fecha === r.fecha) || x.texto === r.texto_es);
    if (dup) { rejected.push({ kind: 'revision', url: r.url, reason: 'ya registrada' }); continue; }
    const scope = validateRevisionScope(r);
    if (!scope.ok) { rejected.push({ kind: 'revision', url: r.url, reason: scope.reason }); continue; }
    const u = await checkUrl(r.url);
    if (!u.ok) { rejected.push({ kind: 'revision', url: r.url, reason: `verificación URL: ${u.reason}` }); continue; }

    nextA7.revisiones.push({ fecha: r.fecha, tipo: r.tipo, texto: r.texto_es.trim(), url: r.url });
    registerTranslation(nextEn, r.texto_es, r.texto_en);
    accepted.push({ kind: 'revision', fecha: r.fecha, url: r.url, texto: r.texto_es.trim() });
  }

  for (const v of proposals?.vigencia || []) {
    if (!DAYMONTH.test(v?.fecha || '')) {
      rejected.push({ kind: 'vigencia', url: v?.url, reason: 'fecha no válida' });
      continue;
    }
    const fuenteEn = v.fuente_en || v.fuente_es;
    const parF = checkParity(v.fuente_es, fuenteEn);
    const parT = checkParity(v.texto_es, v.texto_en);
    if (!parF.ok || !parT.ok) {
      rejected.push({ kind: 'vigencia', url: v.url, reason: `paridad ES/EN: ${(!parF.ok ? parF.reason : parT.reason)}` });
      continue;
    }
    const dup = (nextA7.vigencia || []).some(x => (x.url === v.url && x.fecha === v.fecha) || x.texto === v.texto_es);
    if (dup) { rejected.push({ kind: 'vigencia', url: v.url, reason: 'ya registrada' }); continue; }
    const scope = validateVigenciaScope(v);
    if (!scope.ok) { rejected.push({ kind: 'vigencia', url: v.url, reason: scope.reason }); continue; }
    const u = await checkUrl(v.url);
    if (!u.ok) { rejected.push({ kind: 'vigencia', url: v.url, reason: `verificación URL: ${u.reason}` }); continue; }

    nextA7.vigencia.push({ fuente: v.fuente_es.trim(), url: v.url, fecha: v.fecha, texto: v.texto_es.trim() });
    registerTranslation(nextEn, v.fuente_es, fuenteEn);
    registerTranslation(nextEn, v.texto_es, v.texto_en);
    accepted.push({ kind: 'vigencia', fecha: v.fecha, url: v.url, texto: `${v.fuente_es.trim()}: ${v.texto_es.trim()}` });
  }

  for (const uItem of proposals?.hito_updates || []) {
    const h = hitoMap.get(uItem?.hito_id);
    if (!h) { rejected.push({ kind: 'hito_update', url: uItem?.url, reason: `hito desconocido (${uItem?.hito_id})` }); continue; }
    if (!DAYMONTH.test(uItem?.fecha || '') || !['revision', 'evidencia'].includes(uItem?.destino)) {
      rejected.push({ kind: 'hito_update', hito: h.id, url: uItem?.url, reason: 'fecha o destino no válidos' });
      continue;
    }
    if (uItem.destino === 'evidencia' && !EVID_TYPES.has(uItem.tipo)) {
      rejected.push({ kind: 'hito_update', hito: h.id, url: uItem.url, reason: `tipo de evidencia no válido (${uItem.tipo})` });
      continue;
    }
    const parT = checkParity(uItem.texto_es, uItem.texto_en);
    if (!parT.ok) { rejected.push({ kind: 'hito_update', hito: h.id, url: uItem.url, reason: `paridad ES/EN: ${parT.reason}` }); continue; }
    const fuenteEn = uItem.fuente_en || uItem.fuente_es;
    if (uItem.destino === 'evidencia' && uItem.fuente_es) {
      const parF = checkParity(uItem.fuente_es, fuenteEn);
      if (!parF.ok) { rejected.push({ kind: 'hito_update', hito: h.id, url: uItem.url, reason: `paridad fuente: ${parF.reason}` }); continue; }
    }
    const list = uItem.destino === 'revision' ? (h.revisiones = h.revisiones || []) : (h.evidencia = h.evidencia || []);
    const dup = list.some(x => (x.url === uItem.url && x.fecha === uItem.fecha) || x.texto === uItem.texto_es);
    if (dup) { rejected.push({ kind: 'hito_update', hito: h.id, url: uItem.url, reason: 'ya registrada en el hito' }); continue; }
    const scope = uItem.destino === 'revision' ? validateRevisionScope(uItem) : validateEvidenciaRelevance(uItem);
    if (!scope.ok) { rejected.push({ kind: `${uItem.destino}:${h.id}`, hito: h.id, url: uItem.url, reason: scope.reason }); continue; }
    const u = await checkUrl(uItem.url);
    if (!u.ok) { rejected.push({ kind: 'hito_update', hito: h.id, url: uItem.url, reason: `verificación URL: ${u.reason}` }); continue; }

    if (uItem.destino === 'revision') {
      list.push({ fecha: uItem.fecha, texto: uItem.texto_es.trim(), url: uItem.url });
    } else {
      const entry = { tipo: uItem.tipo, texto: uItem.texto_es.trim(), url: uItem.url, fecha: uItem.fecha };
      if (uItem.fuente_es) {
        entry.fuente = uItem.fuente_es.trim();
        registerTranslation(nextEn, uItem.fuente_es, fuenteEn);
      }
      list.push(entry);
    }
    registerTranslation(nextEn, uItem.texto_es, uItem.texto_en);
    accepted.push({
      kind: `${uItem.destino}:${h.id}`,
      fecha: uItem.fecha,
      url: uItem.url,
      texto: uItem.texto_es.trim(),
      ...(uItem.justificacion ? { justificacion: uItem.justificacion.trim() } : {})
    });
  }

  if (accepted.length && today) nextA7.actualizado = today;
  return { nextA7, nextEn, accepted, rejected };
}

export function formatPrSummary({ today, model, accepted, rejected }) {
  const lines = [
    `## Revisión editorial quincenal de AI 2027 (${today})`,
    '',
    `- **Modelo consultado**: \`${model}\` (Gemini API con Search Grounding)`,
    `- **Cambios verificados e integrados**: ${accepted.length} (todas las URLs nuevas comprobadas con HTTP 200 y paridad ES/EN validada)`,
    `- **Candidatos descartados / ya registrados**: ${rejected.length}`,
    ''
  ];
  if (accepted.length) {
    lines.push('### Novedades verificadas', '', '| Destino | Fecha | Resumen (ES) | Fuente (HTTP 200) |', '| --- | --- | --- | --- |');
    for (const a of accepted) {
      const desc = a.justificacion ? `${a.texto} *(Relevancia: ${a.justificacion})*` : a.texto;
      lines.push(`| \`${a.kind}\` | ${a.fecha} | ${desc.replace(/\|/g, '\\|')} | ${a.url} |`);
    }
    lines.push('');
  }
  if (rejected.length) {
    lines.push('<details><summary>Candidatos descartados por el filtro automático</summary>', '');
    for (const r of rejected) lines.push(`- \`${r.kind}\`${r.hito ? ` (${r.hito})` : ''} · ${r.url || 'sin URL'} — ${r.reason}`);
    lines.push('', '</details>', '');
  }
  lines.push(
    '### Comprobación editorial antes de fusionar',
    '- [ ] Verificar matices metodológicos y neutralidad en ES y EN.',
    '- [ ] Confirmar que `node --test tests/*.test.mjs`, `node scripts/validate.mjs`, `tests/humo.mjs`, `tests/idioma.mjs` y `tests/paridad.mjs` están en verde.',
    ''
  );
  return lines.join('\n');
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const apiKey = process.env.GEMINI_API_KEY || '';
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const today = new Date().toISOString().slice(0, 10);

  if (!apiKey) {
    console.error('[ai2027-editorial] GEMINI_API_KEY ausente; no se consulta la API.');
    process.exit(dryRun ? 0 : 1);
  }

  const [ai2027, enDict] = await Promise.all([
    readFile(AI2027_PATH, 'utf8').then(JSON.parse),
    readFile(EN_PATH, 'utf8').then(JSON.parse)
  ]);

  const prompt = buildPrompt(ai2027, today);
  console.log(`[ai2027-editorial] consultando ${model} (Search Grounding) a ${today}…`);
  const proposals = await queryGemini({ apiKey, model, prompt });
  const { nextA7, nextEn, accepted, rejected } = await verifyAndApplyProposals(ai2027, enDict, proposals, { today });

  console.log(`[ai2027-editorial] aceptados=${accepted.length}, descartados=${rejected.length}`);
  for (const r of rejected) console.log(`[ai2027-editorial] descartado ${r.kind}: ${r.reason} (${r.url || '—'})`);

  if (!accepted.length) {
    console.log('[ai2027-editorial] sin novedades verificadas; no se modifica ningún archivo.');
    return;
  }

  const summary = formatPrSummary({ today, model, accepted, rejected });
  if (dryRun) {
    console.log('[ai2027-editorial] --dry-run activo; resumen generado:\n');
    console.log(summary);
    return;
  }

  await Promise.all([
    writeFile(AI2027_PATH, JSON.stringify(nextA7, null, 2) + '\n', 'utf8'),
    writeFile(EN_PATH, JSON.stringify(nextEn, null, 1) + '\n', 'utf8'),
    writeFile(SUMMARY_PATH, summary, 'utf8')
  ]);
  console.log(`[ai2027-editorial] escritos ${accepted.length} cambios verificados y resumen en .ai2027-pr-summary.md`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error(`[ai2027-editorial] error: ${err.message}`);
    process.exit(1);
  });
}
