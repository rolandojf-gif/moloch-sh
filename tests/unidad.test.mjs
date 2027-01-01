/* Pruebas de las funciones de las que dependen las comparaciones, el parte y la recogida.
   Sin dependencias: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fmtDate, fmtDateTime, num, usd, aaRace, aaCoverage, speed } from '../js/fmt.js';
import { selectCarryover, selectPendingReleases } from '../js/hoy-hero.js';
import { selectFeatured, selectSpotlight } from '../js/lanzamientos.js';
import { resolve } from '../js/valoracion.js';
import { importancia, enrich, parte, rss, causa } from '../scripts/parte.mjs';
import { unzip, raceOf, ediBlock, collectIndicators, chipsBlock, companiesBlock, checks } from '../scripts/indicadores.mjs';
import { sameModelName, aaOnlyCandidates, matchCatalogAA } from '../scripts/emparejar.mjs';
import { labPrices, vaiven, usoVaiven, detectChanges, mergeLog } from '../scripts/cambios.mjs';
import { endpointTier, openWeightDesc, performanceAA, retainPerformance } from '../scripts/collect.mjs';
import { evaluarFrescura } from '../scripts/frescura.mjs';

const fixture = name => new URL(`./fixtures/${name}`, import.meta.url);

test('AA prioriza las medias válidas de v3 por métrica y conserva el soporte de las medianas', () => {
  const aa = performanceAA({
    performance_v3: { mean_output_tokens_per_second: 38, mean_time_to_first_token_seconds: 0 },
    performance: { median_output_tokens_per_second: 35, median_time_to_first_token_seconds: 0.4 },
    median_time_to_first_answer_token: 7
  }, 'https://artificialanalysis.ai');
  assert.deepEqual([aa.tps.v, aa.ttft.v, aa.ttfa.v], [38, 0.4, 7]);
  assert.deepEqual([aa.tps.statistic, aa.ttft.statistic, aa.ttfa.statistic], ['mean', 'median', 'median']);
});

test('AA no traslada mediciones anteriores a otra configuración', () => {
  const prev = { slug: 'x', name: 'X (High)', ttfa: { v: 10 } };
  const current = { ...prev, name: 'X (Low)', ttfa: { v: null } };
  const status = retainPerformance([{ id: 'x', aa: current }], new Map([['x', { aa: prev }]]));
  assert.deepEqual(status.missing, ['ttfa']);
  assert.deepEqual(current.ttfa, { v: null });
});

test('Modelos muestra la espera aunque falte la velocidad y distingue la respuesta del primer token de razonamiento', () => {
  const aa = { tps: { v: null }, ttfa: { v: 4.5 }, ttft: { v: 0.3 } };
  assert.equal(speed({ aa }).lat, 4.5);
  assert.equal(speed({ aa }).tps, null);
  aa.ttfa.v = null;
  assert.equal(speed({ aa }), null);
  aa.tps.v = 20;
  assert.equal(speed({ aa }).lat, null);
  assert.equal(speed({ aa }).tps, 20);
});

test('formato en español: fechas en UTC, decimales con coma, miles con punto', () => {
  assert.equal(fmtDate('2026-10-25'), '25 oct 2026');
  assert.equal(fmtDate('2026-01-01T00:30:00Z'), '1 ene 2026');
  assert.equal(fmtDate(null), '—');
  assert.equal(fmtDateTime('2026-10-25T11:20:15Z'), '25 oct 2026, 11:20 UTC');
  assert.equal(num(168.83, 1), '168,8');
  assert.equal(num(12345.6, 0), '12.346');
  assert.equal(usd(0.0525), '0,053 $');
  assert.equal(usd(2), '2,00 $');
  assert.equal(usd(0), '0 $');
  // El formateador se reutiliza: la segunda llamada con otras opciones no hereda las de la primera.
  assert.equal(num(1.25, 2), '1,25');
  assert.equal(num(1.25, 0), '1');
});

/* Catálogo mínimo con la forma que escribe scripts/collect.mjs. */
const model = (id, name, org, country, ii, date, weights = {}, version = '4.3') => ({
  id, name, lab: { name: org, country }, weights: { v: 'cerrados', ...weights },
  aa: { version, intelligence: { v: ii }, release: { v: date } }
});
const catalog = models => ({ generated: '2026-10-25T05:00:00Z', aaIndexVersion: '4.3', models });

test('aaRace: líderes, distancias y anunciados según el catálogo', () => {
  const r = aaRace(catalog([
    model('a/cerrado', 'Cerrado', 'LabA', 'US', 57.6, '2026-09-22'),
    model('b/anunciado', 'Anunciado', 'LabB', 'CN', 55.1, '2026-10-23', { v: 'abiertos', announced: true }),
    model('c/descargable', 'Descargable', 'LabC', 'CN', 46.3, '2026-09-21', { v: 'abiertos' }),
    model('d/viejo', 'Otra versión', 'LabD', 'US', 70, '2026-01-01', {}, '4.2'),
    model('e/futuro', 'Futuro', 'LabE', 'US', 80, '2026-12-01')
  ]));
  assert.equal(r.n, 3, 'fuera los de otra versión del índice y los de fecha futura');
  assert.equal(r.now.closed.n, 'Cerrado');
  assert.equal(r.now.open.n, 'Anunciado', 'los anunciados cuentan como abiertos');
  assert.equal(r.now.open.anun, true);
  assert.equal(r.now.openDl.n, 'Descargable', 'y aparte, el mejor que ya se puede descargar');
  assert.equal(r.series.at(-1).closedOpen, 2.5);
  assert.equal(r.now.first.org, 'LabA');
  assert.equal(r.now.second.org, 'LabB');
});

test('importancia: retirar una tarifa no es una subida de precio', () => {
  const precio = data => importancia({ kind: 'precio', data });
  assert.equal(precio({ sub: 'tarifa-retirada', pct: 120 }), null);
  assert.equal(precio({ sub: 'tarifa-nueva', pct: -60 }), null);
  assert.ok(precio({ sub: 'precio', pct: 60 }), '+60 % sí es noticia');
  assert.equal(precio({ sub: 'precio', pct: 20 }), null, '+20 % no llega al umbral');
  assert.ok(precio({ sub: 'gratis' }));
});

test('importancia: un cambio de líder sin margen no es noticia', () => {
  assert.equal(importancia({ kind: 'lider', data: { from: { iiNow: 55 }, margin: 0.2, block: 'abiertos' } }), null);
  assert.equal(importancia({ kind: 'lider', data: { from: { iiNow: 55 }, margin: 3, block: 'abiertos' } }).tier, 0);
});

test('valoración: la regla manda y, si no se calcula, se dice', () => {
  const v = { quien: 'observatorio', regla: 'swe85' };
  assert.equal(resolve(v, { swe85: { v: 'retrasado', texto: 't', fecha: '2026-10-25' } }).v, 'retrasado');
  assert.equal(resolve(v, {}).v, 'sin evidencia suficiente');
  const fija = { quien: 'observatorio', v: 'compatible' };
  assert.equal(resolve(fija, {}), fija);

  const m = { quien: 'observatorio', regla: 'mirror80' };
  const legacy = { mirror80: { v: 'adelantado', sentido: 'Llegó al 80 % mucho antes del plazo', texto: 'saturada', fecha: '2026-12-20', i18n: { en: { texto: 'saturated', sentido: 'Reached 80%' } } } };
  const before = resolve(m, legacy, '2026-12-20');
  assert.equal(before.v, 'todavía no evaluable');
  assert.equal(before.sentido, null);
  assert.equal(before.i18n.en.sentido, undefined);
  assert.equal(before.i18n.en.texto, 'saturated');
  assert.equal(resolve(m, legacy).v, 'todavía no evaluable', 'compatibilidad hacia atrás sin today');
  const after = resolve(m, legacy, '2027-01-01');
  assert.equal(after.v, 'sin evidencia suficiente');
  assert.equal(after.sentido, null);
  const open = { mirror80: { v: 'todavía no evaluable', sentido: null, texto: 'saturada', fecha: '2026-12-20', i18n: { en: { texto: 'saturated' } } } };
  assert.equal(resolve(m, open, '2026-12-20').v, 'todavía no evaluable');
  assert.equal(resolve(m, open, '2027-01-01').v, 'sin evidencia suficiente');
});

test('lector de zip: entradas guardadas y comprimidas', () => {
  const files = unzip(readFileSync(fixture('mini.zip')));
  assert.equal(files.get('carpeta/plano.txt')().toString(), 'sin comprimir');
  const csv = files.get('carpeta/datos.csv')().toString();
  assert.ok(csv.startsWith('a,b\n1,2\n'));
  assert.equal(csv.split('\n').length, 202);
  assert.throws(() => unzip(Buffer.from('esto no es un zip, aunque tenga más de veintidós bytes')), /directorio central/);
});

function makeStoredZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nb = Buffer.from(name, 'utf8'), db = Buffer.from(content, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt32LE(db.length, 18); lh.writeUInt32LE(db.length, 22); lh.writeUInt16LE(nb.length, 26);
    locals.push(lh, nb, db);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt32LE(db.length, 20); ch.writeUInt32LE(db.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nb);
    offset += 30 + nb.length + db.length;
  }
  const cdSize = centrals.reduce((s, b) => s + b.length, 0), count = Object.keys(entries).length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(count, 8); eocd.writeUInt16LE(count, 10); eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

test('ediBlock: lee benchmark_data.zip con el esquema vigente de Epoch y preserva lastOk si falla', async () => {
  const parseCSV = t => {
    const [head, ...lines] = t.trim().split('\n').map(l => l.split(','));
    return lines.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
  };
  // 20 réplicas: dos modelos punteros con intervalo estrecho (mediana de desviación < 0,1) y uno antiguo con intervalo ancho
  // (36 puntos) cuya submuestra desvía ~2,4 puntos en la cola sin superar el margen muestral (15 % del ancho).
  const samples = Array.from({ length: 20 }, (_, i) => [
    170 + (i / 19) * 6,        // TopUS: cuantiles 5 % / 95 % ≈ 170,3 / 175,7
    158 + (i / 19) * 6,        // OpenCN: cuantiles 5 % / 95 % ≈ 158,3 / 163,7
    37 + (i / 19) * 39         // OldBase: intervalo publicado 39,4–76,0 (ancho 36,6); cola 5 % en 38,95 (desv. ~0,45–2,4 admitida)
  ]);
  const D = 'epoch_capabilities_index/';
  const zip = makeStoredZip({
    [`${D}eci_scores.csv`]: [
      'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group,model_versions',
      'TopUS,Top US,173.0,170.3,175.7,2026-11-09,LabUS,United States of America,API access,Closed weights,',
      'OpenCN,Open CN,161.0,158.3,163.7,2026-10-23,LabCN,China,Open weights (unrestricted),Open weights,',
      'OldBase,Old Base,59.1,41.3,76.0,2023-05-04,,,Unknown,Other,'
    ].join('\n'),
    [`${D}edi_scores.csv`]: [
      'benchmark_name,is_anchor,benchmark_release_date,edi,estimated_slope_scaled',
      'EasyBench,False,2025-01-10,150.0,0.12',
      'HardBench,False,2026-06-01,180.0,0.10'
    ].join('\n'),
    [`${D}processed_data_for_eci.csv`]: [
      'Model,benchmark,performance',
      'TopUS,EasyBench,0.92',
      'TopUS,HardBench,0.34'
    ].join('\n'),
    [`${D}eci_bootstraps.json`]: JSON.stringify({
      num_samples: 20, eci_scaled: true, ci_level: 0.9,
      model: { ids: [0, 1, 2], names: ['TopUS', 'OpenCN', 'OldBase'], capability_samples: samples },
      benchmark: { names: ['EasyBench', 'HardBench'], difficulty_samples: samples.map((_, i) => [149 + i * 0.1, 179 + i * 0.1]) }
    })
  });
  const ctx = { parseCSV, fact: (v, src, url, asOf, ex) => ({ v, src, url, asOf, got: '2026-11-10T05:00:00Z', ...ex }), log: () => {}, NOW_ISO: '2026-11-10T05:00:00Z', TODAY: '2026-11-10' };
  const edi = ediBlock(zip, ctx);
  assert.equal(edi.open.v, 1);
  assert.deepEqual(edi.open.names, ['HardBench']);
  assert.equal(edi.map.v.length, 2);
  assert.equal(edi.prob.usCn.v, 100);
  assert.equal(edi.prob.closedOpen.v, 100);

  // Si las réplicas vienen en otra escala, ediBlock sigue rechazándolas y collectIndicators conserva lastOk.
  const badZip = makeStoredZip({
    [`${D}eci_scores.csv`]: 'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Accessibility group\nTopUS,Top US,173,170,176,2026-11-09,LabUS,United States of America,Closed weights',
    [`${D}edi_scores.csv`]: 'benchmark_name,benchmark_release_date,edi,estimated_slope_scaled\nB,2025-01-01,150,0.1',
    [`${D}processed_data_for_eci.csv`]: 'Model,benchmark,performance\nTopUS,B,0.5',
    [`${D}eci_bootstraps.json`]: JSON.stringify({ eci_scaled: true, ci_level: 0.9, model: { names: ['TopUS'], capability_samples: [[1], [2], [3]] }, benchmark: { names: [], difficulty_samples: [] } })
  });
  assert.throws(() => ediBlock(badZip, ctx), /no reproducen los intervalos/);
  const res = await collectIndicators(
    { ...ctx, getText: async () => { throw new Error('sin red'); }, getBuf: async () => badZip },
    'keep',
    { status: { epoch_eci: { ok: true, got: '2026-11-04T03:54:36Z' } }, ind: { edi } }
  );
  assert.equal(res.status.epoch_eci.ok, false);
  assert.equal(res.status.epoch_eci.lastOk, '2026-11-04T03:54:36Z');
  assert.equal(res.ind.edi.open.stale, true);
});

test('aaCoverage: tramos sin el mejor modelo según Epoch, sin rellenar nada', () => {
  const cat = {
    ...catalog([
      { ...model('a/g5', 'GPT-5', 'OpenAI', 'US', 44, '2025-08-07'), epoch: { name: 'GPT-5' } },
      { ...model('a/g5p', 'GPT-5 Pro', 'OpenAI', 'US', null, '2025-10-06'), epoch: { name: 'GPT-5 Pro' } },
      { ...model('b/o1', 'Abierto', 'LabB', 'CN', 30, '2025-07-01', { v: 'abiertos' }), epoch: { name: 'Abierto' } }
    ]),
    epochFrontier: { points: [
      { date: '2025-07-01', open: { v: 140, name: 'Abierto' }, closed: null },
      { date: '2025-08-07', open: { v: 140, name: 'Abierto' }, closed: { v: 150, name: 'GPT-5' } },
      { date: '2025-10-06', open: { v: 140, name: 'Abierto' }, closed: { v: 152, name: 'GPT-5 Pro' } },
      { date: '2026-02-01', open: { v: 140, name: 'Abierto' }, closed: { v: 155, name: 'Retirado' } },
      { date: '2026-06-01', open: { v: 140, name: 'Abierto' }, closed: { v: 158, name: 'GPT-5' } }
    ] }
  };
  cat.models[1].aa.intelligence.v = null;
  const c = aaCoverage(cat, '2025-07-01');
  assert.deepEqual(c.gaps.map(g => [g.from, g.to, g.missing.map(r => r.n)]), [['2025-10-06', '2026-06-01', ['GPT-5 Pro', 'Retirado']]]);
  assert.equal(c.missing[0].why, 'sin índice AA');
  assert.match(c.missing[1].why, /fuera del catálogo/);
  assert.deepEqual(c.at('2025-12-01').map(r => r.n), ['GPT-5 Pro']);
  assert.deepEqual(c.at('2026-07-01'), []);
  assert.equal(c.completeFrom, '2026-06-01');
});

test('emparejamiento: nombres equivalentes entre AA y el catálogo', () => {
  assert.ok(sameModelName('Gemini 4 Argon', 'Gemini 4 Argon'));
  assert.ok(sameModelName('Qwen3.8 Max', 'Qwen3.8 Max 0902'), 'el del catálogo con sufijo');
  assert.ok(sameModelName('Muse Wonder Full', 'Muse Wonder'), 'el de AA con una palabra sin cifras');
  assert.ok(!sameModelName('GPT-6.1 Sol', 'GPT-6'), 'otra versión no es el mismo modelo');
  assert.ok(sameModelName('Ling 3.1 Flash 1019', 'Ling 3.1 Flash'), 'el de AA con una fecha de versión');
  assert.ok(!sameModelName('Ling 3.1 Flash 2', 'Ling 3.1 Flash'));
  assert.ok(!sameModelName('Gemini 4 Carbon', 'Gemini 4 Argon'));
});

test('modelos de AA sin OpenRouter: sólo los nuevos, sin duplicar los que ya están', () => {
  const labs = { google: { name: 'Google', aa_creator: 'google' }, qwen: { name: 'Qwen', aa_creator: 'alibaba' }, anon: { name: '?', aa_creator: 'x', stealth: true } };
  const creators = { google: 'c-g', alibaba: 'c-q', x: 'c-x' };
  const row = (slug, name, cid, ii, date = '2026-10-28') => ({ slug, name, model_creator: { id: cid }, release_date: date, evaluations: { artificial_analysis_intelligence_index: ii } });
  const rows = [
    row('gemini-4-carbon-low', 'Gemini 4 Carbon (Low)', 'c-g', 70), row('gemini-4-carbon', 'Gemini 4 Carbon (High)', 'c-g', 78),
    row('gemini-4-argon', 'Gemini 4 Argon', 'c-g', 75),                       // ya emparejado en el catálogo
    row('qwen3-8-max-0902', 'Qwen3.8 Max (0902)', 'c-q', 66),                  // en el catálogo con otro nombre equivalente
    row('gemini-3-old', 'Gemini 3 Old', 'c-g', 60, '2026-06-01'),              // fuera de la ventana
    row('gemini-4-tiny', 'Gemini 4 Tiny', 'c-g', null),                        // sin índice
    row('stealth-1', 'Stealth One', 'c-x', 80)                                 // laboratorio anónimo
  ];
  const models = [
    { id: 'google/gemini-4-argon', name: 'Gemini 4 Argon', aa: { slug: 'gemini-4-argon' } },
    { id: 'qwen/qwen3.8-max-0902', name: 'Qwen3.8 Max 0902', aa: null }
  ];
  const got = aaOnlyCandidates(rows, models, labs, creators, {}, {}, '2026-09-01');
  assert.deepEqual(got.map(c => [c.id, c.name, c.row.slug, c.variants]), [['google/gemini-4-carbon', 'Gemini 4 Carbon', 'gemini-4-carbon', 2]]);
  assert.deepEqual(aaOnlyCandidates(rows, models, labs, creators, {}, { 'gemini-4-carbon': null }, '2026-09-01'), [], 'overrides.aaSolo lo descarta');
  // Uno que ya constaba sin API pública sigue aunque salga de la ventana.
  assert.deepEqual(aaOnlyCandidates(rows, models, labs, creators, {}, {}, '2026-11-01', new Set(['gemini-4-carbon'])).map(c => c.id), ['google/gemini-4-carbon']);
});

test('matchCatalogAA y aaOnlyCandidates: prefijo de laboratorio y unicidad de aa.slug sin colisiones', () => {
  const labs = {
    tencent: { name: 'Tencent', aa_creator: 'tencent' },
    google: { name: 'Google', aa_creator: 'google' },
    openai: { name: 'OpenAI', aa_creator: 'openai' },
    deepseek: { name: 'DeepSeek', aa_creator: 'deepseek' }
  };
  const creators = { tencent: 'c-t', google: 'c-g', openai: 'c-o', deepseek: 'c-d' };
  const row = (slug, name, cid, ii, date) => ({ slug, name, model_creator: { id: cid }, release_date: date, evaluations: { artificial_analysis_intelligence_index: ii } });
  const aaRows = [
    row('tencent-hy4', 'Tencent Hy4', 'c-t', 34.6, '2026-11-03'),
    row('hy3-preview', 'Hy3-preview (Reasoning)', 'c-t', null, '2026-04-23'),
    row('gemini-3-1-flash-lite-preview', 'Gemini 3.1 Flash-Lite', 'c-g', 6.2, '2026-03-03'),
    row('gpt-5-2', 'GPT-5.2 (Xhigh)', 'c-o', null, '2025-12-11'),
    row('deepseek-v3-2-0925', 'DeepSeek V3.2 Exp (Non-reasoning)', 'c-d', null, '2025-09-29')
  ];
  const orModels = [
    { id: 'tencent/hy4', name: 'Hy4', orCreated: { v: '2026-11-04' } },
    { id: 'tencent/hy4-preview', name: 'Hy4 preview', orCreated: { v: '2026-08-28' } },
    { id: 'tencent/hy3', name: 'Hy3', orCreated: { v: '2026-07-06' } },
    { id: 'tencent/hy3-preview', name: 'Hy3 preview', orCreated: { v: '2026-04-22' } },
    { id: 'google/gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', orCreated: { v: '2026-05-07' } },
    { id: 'google/gemini-3.1-flash-lite-preview', name: 'Gemini 3.1 Flash Lite Preview', orCreated: { v: '2026-03-03' } },
    { id: 'openai/gpt-5.2', name: 'GPT-5.2', orCreated: { v: '2025-12-10' } },
    { id: 'openai/gpt-5.2-chat', name: 'GPT-5.2 Chat', orCreated: { v: '2025-12-10' } },
    { id: 'deepseek/deepseek-v3.2', name: 'DeepSeek V3.2', orCreated: { v: '2025-12-01' } },
    { id: 'deepseek/deepseek-v3.2-exp', name: 'DeepSeek V3.2 Exp', orCreated: { v: '2025-09-29' } }
  ];
  const matched = matchCatalogAA(orModels, labs, aaRows, {}, creators);
  assert.equal(matched.get('tencent/hy4')?.row.slug, 'tencent-hy4', 'Tencent Hy4 casa con Hy4');
  assert.equal(matched.get('tencent/hy4-preview'), null, 'no se duplica en Hy4 preview');
  assert.equal(matched.get('tencent/hy3-preview')?.row.slug, 'hy3-preview');
  assert.equal(matched.get('tencent/hy3'), null);
  assert.equal(matched.get('google/gemini-3.1-flash-lite-preview')?.row.slug, 'gemini-3-1-flash-lite-preview');
  assert.equal(matched.get('google/gemini-3.1-flash-lite'), null);
  assert.equal(matched.get('openai/gpt-5.2')?.row.slug, 'gpt-5-2');
  assert.equal(matched.get('openai/gpt-5.2-chat'), null);
  assert.equal(matched.get('deepseek/deepseek-v3.2-exp')?.row.slug, 'deepseek-v3-2-0925');
  assert.equal(matched.get('deepseek/deepseek-v3.2'), null);

  const built = orModels.map(m => ({ ...m, aa: matched.get(m.id) ? { slug: matched.get(m.id).row.slug } : null }));
  assert.deepEqual(aaOnlyCandidates(aaRows, built, labs, creators, {}, {}, '2026-10-01'), [], 'Tencent Hy4 no entra como aaOnly');
});

test('vaivén de precios: el que vuelve a uno reciente no es un cambio; el nuevo sí', () => {
  const snap = (date, x) => ({ date, models: { 'deepseek/flash': { pb: 'laboratorio', ...x } } });
  const seen = labPrices([
    snap('2026-10-20', { in: 0.15, out: 0.6, lp: [[0.15, 0.6]] }),
    snap('2026-10-22', { in: 0.3, out: 1.2 }),
    snap('2026-10-23', { in: 0.15, out: 0.6 }),
    { date: '2026-10-23', models: { 'otro/x': { pb: 'proveedor', in: 0.1, out: 0.2 } } }
  ]);
  const ev = (detected, from, to, model = 'deepseek/flash') => ({ kind: 'precio', detected, model, data: { from, to } });
  const lo = { in: 0.15, out: 0.6 }, hi = { in: 0.3, out: 1.2 };
  assert.equal(vaiven(ev('2026-10-29', hi, lo), seen), true, 'vuelve a un precio visto el 23');
  assert.equal(vaiven(ev('2026-10-22', lo, hi), seen), true, 'el anterior vuelve el 23');
  assert.equal(vaiven(ev('2026-11-20', hi, lo), seen), false, 'visto hace más de 14 días: sí es cambio');
  assert.equal(vaiven(ev('2026-10-29', hi, { in: 0.1, out: 0.4 }), seen), false, 'precio nunca visto');
  assert.equal(vaiven(ev('2026-10-29', hi, lo, 'otro/x'), seen), false, 'sólo cuentan los precios del laboratorio');
  assert.equal(vaiven({ kind: 'pesos', detected: '2026-10-29', model: 'deepseek/flash' }, seen), false);
});

test('raceOf: récords por laboratorio, sin interpolar, solo los que llegaron a estar arriba', () => {
  const row = (name, org, country, group, eci, date) => ({ name, org, country, group, eci, lo: eci - 2, hi: eci + 2, date });
  const US = 'United States of America';
  const race = raceOf([
    row('A1', 'LabA', US, 'Closed weights', 120, '2022-11-01'),
    row('A0', 'LabA', US, 'Closed weights', 100, '2022-12-01'),
    row('A2', 'LabA', US, 'Closed weights', 130, '2023-05-01'),
    row('A3', 'LabA', US, 'Closed weights', 125, '2023-07-01'),
    row('B1', 'LabB, Universidad', 'China', 'Open weights', 110, '2023-02-01'),
    row('B2', 'LabB', 'China', 'Open weights', 135, '2024-02-01'),
    row('C1', 'LabC', 'China', 'Open weights', 90, '2023-03-01'),
    row('Sin fecha', 'LabC', 'China', 'Open weights', 200, null)
  ], '2024-03-15', { top: 2 });
  assert.deepEqual(race.map(l => l.org), ['LabB', 'LabA']);
  const a = race.find(l => l.org === 'LabA');
  // Arranca en el último récord anterior a 2023 y solo suma los modelos que lo superan.
  assert.deepEqual(a.steps.map(s => s.m), ['A1', 'A2']);
  assert.equal(a.c, 'US');
  assert.deepEqual(race[0].steps.map(s => [s.d, s.v, s.w]), [['2023-02-01', 110, 'o'], ['2024-02-01', 135, 'o']]);
});

test('parte y rss: deduplicación causal agrupa récord y distancias del ECI en una única noticia', () => {
  const D = '2026-11-10', NOW_ISO = '2026-11-10T13:47:13Z';
  const src = { name: 'Epoch AI', url: 'https://epoch.ai/benchmarks/eci', got: NOW_ISO };
  const items = [
    { kind: 'indicador', key: `indicador|eci|${D}`, detected: D, published: '2026-11-09', src, what: 'Mejor modelo en el ECI', data: { ind: 'eci', path: 'eci.frontier', from: 169.07, to: 174.24, model: 'Claude Fable 5.2', prev: 'GPT-6 Astra' }, i18n: { en: { what: 'Best model on ECI' } } },
    { kind: 'indicador', key: `indicador|labs|${D}`, detected: D, published: null, src, what: 'Distancia laboratorios', data: { ind: 'labs', path: 'eci.gapLabs', from: 0.71, to: 5.08 }, i18n: { en: { what: 'Labs gap' } } },
    { kind: 'indicador', key: `indicador|usCn|${D}`, detected: D, published: null, src, what: 'Distancia EE. UU. − China', data: { ind: 'usCn', path: 'eci.gapUsCn', from: 9.76, to: 12.22 }, i18n: { en: { what: 'US − China gap' } } },
    { kind: 'indicador', key: `indicador|closedOpen|${D}`, detected: D, published: null, src, what: 'Distancia cerrados − abiertos', data: { ind: 'closedOpen', path: 'eci.gapClosedOpen', from: 9.76, to: 12.22 }, i18n: { en: { what: 'Closed − open gap' } } },
    { kind: 'indicador', key: `indicador|dcMW|${D}`, detected: D, published: null, src, what: 'Potencia en servicio', data: { ind: 'dcMW', path: 'dc.now', from: 10000, to: 12000 }, i18n: { en: { what: 'IT power' } } },
    { kind: 'uso', key: `uso|primero|deepseek/v4|${D}`, detected: D, published: null, src: { name: 'OpenRouter · uso', url: 'https://openrouter.ai/rankings', got: NOW_ISO }, what: 'Más usado', data: { sub: 'primero', slug: 'deepseek/v4', share: 25, prev: 'otro/m' }, i18n: { en: { what: 'Most used' } } }
  ];
  const C = {
    byId: new Map(), models: [], hitos: new Map(), carrera: { frentes: [] },
    uso: { from: '2026-11-03', to: '2026-11-09' },
    base: { ind: { eci: 169.07, labs: 0.71, usCn: 9.76, closedOpen: 9.76 } },
    ind: { eci: { frontier: { v: 174.24, model: 'Claude Fable 5.2', org: 'Anthropic' }, gapLabs: { v: 5.08 }, gapUsCn: { v: 12.22 }, gapClosedOpen: { v: 12.22 } } }
  };
  enrich(items, C, D);
  const p = parte(items, D, items);
  assert.deepEqual(p.noticias, [`indicador|eci|${D}`, `indicador|dcMW|${D}`, `uso|primero|deepseek/v4|${D}`]);
  assert.match(items[0].consecuencia, /Distancias en el ECI: EE\. UU\. − China, de 9,8 a 12,2 puntos; cerrados − abiertos, de 9,8 a 12,2; entre los dos primeros laboratorios, de 0,7 a 5,1\./);
  assert.match(items[0].i18n.en.consecuencia, /ECI gaps: US − China, from 9\.8 to 12\.2 points; closed − open, from 9\.8 to 12\.2; between the top two labs, from 0\.7 to 5\.1\./);

  const feedEs = rss(items, { NOW_ISO, TODAY: D }, 'es');
  const feedEn = rss(items, { NOW_ISO, TODAY: D }, 'en');
  const guids = xml => [...xml.matchAll(/<guid[^>]*>([^<]*)<\/guid>/g)].map(m => m[1]);
  assert.deepEqual(guids(feedEs), [`indicador|eci|${D}`, `indicador|dcMW|${D}`, `uso|primero|deepseek/v4|${D}`]);
  assert.deepEqual(guids(feedEn), guids(feedEs));
});

test('endpointTier y openWeightDesc: niveles de servicio y falsos positivos de pesos abiertos', () => {
  assert.equal(endpointTier({ tag: 'openai', service_tier: null }), null);
  assert.equal(endpointTier({ tag: 'google-vertex/global', service_tier: 'standard' }), null);
  assert.equal(endpointTier({ tag: 'google-vertex/global/flex' }), 'flex');
  assert.equal(endpointTier({ service_tier: 'flex', tag: 'openai' }), 'flex');
  assert.equal(endpointTier({ tag: 'openai/fast' }), 'priority');
  assert.equal(endpointTier({ tag: 'deepinfra/turbo' }), 'priority');
  assert.equal(endpointTier({ service_tier: 'ultrafast', tag: 'cerebras' }), 'ultrafast');

  assert.ok(openWeightDesc("Kimi K3.1 Pro is Moonshot AI's flagship open-weight multimodal reasoning model."), 'acepta modelo de pesos abiertos');
  assert.ok(openWeightDesc('This is an open-weight model for models benchmarking.'), 'no rechaza modelo singular seguido de for models');
  assert.equal(openWeightDesc('ERNIE Light DT 1.0 is a lightweight multimodal model built on open-source GLM models.'), null, 'rechaza built on open-source GLM models');
  assert.equal(openWeightDesc('Foo is a closed model that outperforms open-weight models.'), null, 'rechaza comparación con otros modelos');
  assert.equal(openWeightDesc('Bar is derived from open-weight architectures.'), null, 'rechaza derived from');
});

test('chipsBlock y companiesBlock: asOf acotado a TODAY, trimestres completos y deduplicación de uso', async () => {
  const parseCSV = t => {
    const [head, ...lines] = t.trim().split('\n').map(l => l.split(','));
    return lines.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
  };
  const ctx = {
    TODAY: '2026-11-20',
    NOW_ISO: '2026-11-20T05:00:00Z',
    log: () => {},
    parseCSV,
    fact: (v, src, url, asOf, ex = {}) => ({ v, src, url, asOf, got: '2026-11-20T05:00:00Z', ...ex }),
    getText: async url => {
      if (url.includes('ai_chip_sales')) {
        return [
          'Chip manufacturer,Chip type,Start date,End date,Incomplete,Compute estimate in H100e (median),Total TDP (W),Cost Estimate (USD)',
          'Nvidia,H100,2025-10-01,2025-12-31,False,1000000,1000000000,1000000000',
          'Nvidia,B200,2026-01-01,2026-03-31,False,2000000,2000000000,2000000000',
          'Nvidia,B200,2026-04-01,2026-06-30,False,3000000,3000000000,3000000000',
          'Nvidia,B200,2026-07-01,2026-09-30,False,4000000,4000000000,4000000000',
          'Nvidia,B200,2026-10-01,2026-12-31,True,500000,500000000,500000000'
        ].join('\n');
      }
      if (url.includes('organizations')) return 'Name,Country\nNvidia,United States of America';
      if (url.includes('revenue')) return 'Company,Date,Annualized revenue (USD),Annualized revenue type,Confidence,Source 1,Report date\nOpenAI,2026-10-01,81000000000,Annualized revenue,High,https://sec.gov/x,2026-10-01';
      if (url.includes('usage')) {
        return [
          'Company,Product,Date,Active users,Active users time period,Daily tokens,Source 1,Confidence',
          'OpenAI,ChatGPT,2024-08-01,200000000,Weekly,,https://a.test,High',
          'OpenAI,ChatGPT,2026-09-01,900000000,Weekly,,https://b.test,High',
          'OpenAI,ChatGPT,2024-06-01,180000000,Monthly,,https://c.test,High',
          'OpenAI,All products,2024-05-01,150000000,Monthly,,https://d.test,Medium',
          'Google,Gemini,2026-08-01,600000000,Monthly,,https://e.test,High'
        ].join('\n');
      }
      throw new Error(`unexpected ${url}`);
    }
  };
  const ch = await chipsBlock(ctx);
  assert.equal(ch.cum.asOf, '2026-11-20', 'no emite fechas futuras 2026-12-31 en chips.cum.asOf');
  assert.equal(ch.cum.incomplete, true);
  assert.equal(ch.cum.last4, 10000000, 'last4 suma los 4 trimestres completos, excluyendo el trimestre incompleto');

  const co = await companiesBlock(ctx);
  assert.deepEqual(co.usage.map(u => [u.company, u.product, u.v]), [['OpenAI', 'ChatGPT', 900000000], ['Google', 'Gemini', 600000000]], 'deduplica por producto y descarta filas obsoletas de >1 año');
});

test('checks: ingresos55, concordancia singular en variosAgent0 y saturación en mirror80', () => {
  const baseInd = {
    companies: { leader: { v: 81e9, company: 'OpenAI', asOf: '2026-10-01' } },
    eci: { series: { points: [] }, agent0: { closed: { model: 'M1', org: 'OpenAI', eci: 165 }, rivals: [{ model: 'M2', org: 'Anthropic', eci: 165.5, date: '2026-04-10' }] } },
    bench: { mirrorSeries: { v: [{ d: '2026-09-01', n: 'M1', v: 93.4, rec: true }] } }
  };
  const c1 = checks(baseInd, '2026-11-20');
  assert.equal(c1.ingresos55.v, 'compatible');
  assert.match(c1.ingresos55.texto, /81 mil millones/);
  assert.match(c1.ingresos55.i18n.en.texto, /\$81 billion/);
  assert.match(c1.variosAgent0.texto, /1 laboratorio distinto de OpenAI publicó/, 'concordancia singular en español');
  assert.equal(c1.mirror80.v, 'todavía no evaluable');
  assert.equal(c1.mirror80.sentido, null);
  assert.match(c1.mirror80.texto, /ya saturada \(mejor resultado actual: 93,4 %\)/);
  assert.match(c1.mirror80.i18n.en.texto, /now saturated \(current best: 93\.4%\)/);
  assert.match(c1.mirror80.texto, /pista parcial acotada en programación/);
  assert.match(c1.mirror80.i18n.en.texto, /partial signal limited to programming/);
  assert.equal(c1.est_mirror80.v, 'adelantado', 'est_mirror80 se emite como pista parcial aunque ya se superase el 80 %');
  assert.match(c1.est_mirror80.texto, /Pista parcial acotada en MirrorCode/);
  assert.match(c1.est_mirror80.texto, /ya saturada \(mejor resultado actual: 93,4 %\)/);
  assert.match(c1.est_mirror80.i18n.en.texto, /Partial signal limited to MirrorCode/);

  const c2 = checks({ companies: { leader: { v: 40e9, company: 'OpenAI', asOf: '2026-10-01' } } }, '2026-11-20');
  assert.equal(c2.ingresos55.v, 'todavía no evaluable');
  const c3 = checks({
    companies: { leader: { v: 40e9, company: 'OpenAI', asOf: '2026-12-31' } },
    bench: { mirrorSeries: { v: [{ d: '2026-09-01', n: 'M1', v: 93.4, rec: true }] } }
  }, '2027-01-05');
  assert.equal(c3.ingresos55.v, 'retrasado');
  assert.equal(c3.mirror80.v, 'sin evidencia suficiente');
  assert.equal(c3.mirror80.sentido, null);
  assert.match(c3.mirror80.texto, /ya saturada \(mejor resultado actual: 93,4 %\)/);
});

test('usoVaiven y distancias AA en el parte: filtro de vaivén y deduplicación causal', () => {
  const snaps = [
    { date: '2026-11-10', uso: ['a/1', 'b/2'] },
    { date: '2026-11-12', uso: ['b/2', 'a/1'] },
    { date: '2026-11-14', uso: ['a/1', 'b/2'] }
  ];
  assert.equal(usoVaiven({ kind: 'uso', detected: '2026-11-14', data: { sub: 'primero', slug: 'a/1', prev: 'b/2' } }, snaps), true, 'vuelve a ser líder en <7 días');
  assert.equal(usoVaiven({ kind: 'uso', detected: '2026-11-12', data: { sub: 'primero', slug: 'b/2', prev: 'a/1' } }, snaps), true, 'el líder anterior vuelve en <7 días');
  assert.equal(usoVaiven({ kind: 'uso', detected: '2026-11-14', data: { sub: 'primero', slug: 'c/3', prev: 'b/2' } }, snaps), false, 'un tercero nuevo sí es cambio');

  const D = '2026-11-20', NOW_ISO = '2026-11-20T05:00:00Z';
  const src = { name: 'Artificial Analysis', url: 'https://artificialanalysis.ai/leaderboards/models', got: NOW_ISO };
  const items = [
    { kind: 'indicador', key: `indicador|aaUsCn|${D}`, detected: D, published: null, src, what: 'AA US-CN', data: { ind: 'aaUsCn', path: 'aa.gapUsCn', from: 10, to: 13.5 }, i18n: { en: { what: 'AA US-CN' } } },
    { kind: 'indicador', key: `indicador|aaLabs|${D}`, detected: D, published: null, src, what: 'AA Labs', data: { ind: 'aaLabs', path: 'aa.gapLabs', from: 2, to: 4.5 }, i18n: { en: { what: 'AA Labs' } } },
    { kind: 'indicador', key: `indicador|aaClosedOpen|${D}`, detected: D, published: null, src, what: 'AA C-O', data: { ind: 'aaClosedOpen', path: 'aa.gapClosedOpen', from: 6, to: 7.2 }, i18n: { en: { what: 'AA C-O' } } }
  ];
  const C = {
    byId: new Map(), models: [], hitos: new Map(), carrera: { frentes: [] },
    ind: { aa: { gapUsCn: { us: { model: 'A', org: 'LabA', ii: 65 }, cn: { model: 'B', org: 'LabB', ii: 51.5 } }, gapLabs: { first: { model: 'A', org: 'LabA', ii: 65 }, second: { model: 'C', org: 'LabC', ii: 60.5 } }, gapClosedOpen: {} } }
  };
  enrich(items, C, D);
  assert.ok(items[0].importancia, 'salto >= 2 pts en AA es noticia');
  assert.ok(items[1].importancia, 'salto >= 2 pts en AA Labs es noticia');
  assert.equal(items[2].importancia, null, 'salto < 2 pts en AA no es noticia');
  assert.equal(causa(items[0]), 'indicador|aa');
  assert.equal(causa(items[1]), 'indicador|aa');
  const p = parte(items, D, items);
  assert.deepEqual(p.noticias, [`indicador|aaUsCn|${D}`], 'agrupa las distancias AA del mismo día en una sola noticia');
});

test('selectCarryover: elige hasta tres noticias vigentes distintas ignorando cambios menores', () => {
  const items = [
    { key: 'm1', detected: '2026-11-29', importancia: null, ficha: '#modelos/a/1', what: 'Cambio menor' },
    { key: 'n1', detected: '2026-11-28', importancia: { tier: 5 }, ficha: '#modelos/a/1', titular: 'Noticia A' },
    { key: 'n1b', detected: '2026-11-27', importancia: { tier: 5 }, ficha: '#modelos/a/1', titular: 'Noticia A anterior' },
    { key: 'n2', detected: '2026-11-28', importancia: { tier: 6 }, data: { ind: 'eci' }, titular: 'Récord ECI' },
    { key: 'n2b', detected: '2026-11-26', importancia: { tier: 6 }, data: { ind: 'eci' }, titular: 'Récord ECI previo' },
    { key: 'n3', detected: '2026-11-27', importancia: { tier: 7 }, ficha: '#modelos/b/2', titular: 'Más usado' },
    { key: 'n4', detected: '2026-11-25', importancia: { tier: 4 }, ficha: '#modelos/c/3', titular: 'Cuarta noticia' }
  ];
  assert.deepEqual(selectCarryover(items, 3).map(it => it.key), ['n1', 'n2', 'n3']);
  assert.deepEqual(selectCarryover([{ key: 'm1', importancia: null }], 3), []);
});

test('indicadores de evaluación: la fecha de lanzamiento del modelo no se publica como fecha del récord', () => {
  const TODAY = '2026-12-09', NOW_ISO = '2026-12-09T03:53:48Z';
  const f = (v, asOf, extra = {}) => ({ v, src: 'epoch', url: 'https://epoch.ai/x', asOf, got: NOW_ISO, ...extra });
  const { items } = detectChanges({
    models: [], listed: new Set(), TODAY, NOW_ISO, hoyFrom: '2026-12-03',
    base: { date: '2026-12-08', models: {}, ind: { mirror: 97.8, eci: 170, sweBest: 80, metrP80h: 12, metrRatio: 3, revLeader: 20e9 } },
    ind: {
      bench: { mirror: f(98.9, '2026-11-09', { model: 'Claude Fable 5.2 (max)' }), sweBest: f(81.5, '2026-11-09', { model: 'Claude Fable 5.2 (max)' }) },
      eci: { frontier: f(172.1, '2026-11-09', { model: 'Claude Fable 5.2' }) },
      metr: { sota: f(14.5, '2026-10-01', { src: 'metr', url: 'https://metr.org/x', ratio: 3.4 }) },
      companies: { leader: f(25e9, '2026-10-31', { company: 'Lab' }) }
    }
  });
  const byInd = new Map(items.map(e => [e.data.ind, e]));
  for (const k of ['mirror', 'eci', 'sweBest', 'metrP80h', 'metrRatio']) {
    assert.equal(byInd.get(k).published, null, `${k}: no lleva published con la fecha del modelo`);
    assert.equal(byInd.get(k).date, TODAY, `${k}: date usa la fecha de detección`);
  }
  assert.equal(byInd.get('revLeader').published, '2026-10-31', 'ingresos sí conserva la fecha del informe');
  assert.equal(byInd.get('revLeader').date, '2026-10-31');

  const cleaned = mergeLog([
    { kind: 'indicador', key: 'indicador|mirror|2026-11-10', published: '2026-09-28', detected: '2026-11-10', date: '2026-09-28', data: { ind: 'mirror' } },
    { kind: 'indicador', key: 'indicador|revLeader|2026-11-10', published: '2026-10-31', detected: '2026-11-10', date: '2026-10-31', data: { ind: 'revLeader' } }
  ], [], TODAY);
  assert.equal(cleaned.find(e => e.data.ind === 'mirror').published, null);
  assert.equal(cleaned.find(e => e.data.ind === 'mirror').date, '2026-11-10');
  assert.equal(cleaned.find(e => e.data.ind === 'revLeader').published, '2026-10-31');
});

test('selectFeatured: prioriza impacto AA y actualidad frente a pesos modestos', () => {
  const mk = (name, type, date, { aa = null, eci = null, identity = 'confirmada', stale = false } = {}) => ({
    date, type, source: { url: 'https://example.com', stale },
    model: {
      id: name.toLowerCase(), name, identity,
      aa: aa != null ? { intelligence: { v: aa } } : null,
      epoch: eci != null ? { eci: { v: eci } } : null
    }
  });
  const today = '2026-12-12';

  // Un modelo puntero por API supera a unos pesos recientes pero mucho más modestos.
  const win = selectFeatured([
    mk('GPT-6.3 Astra', 'openrouter', '2026-12-11', { aa: 64 }),
    mk('Ling 3.2 Flash', 'pesos', '2026-12-07', { aa: 33 }),
    mk('Sin evaluar', 'openrouter', '2026-12-12', { aa: null })
  ], today);
  assert.equal(win.model.name, 'GPT-6.3 Astra');

  // A puntuación comparable, los pesos descargables reciben un impulso moderado (+4 AA).
  const openWin = selectFeatured([
    mk('Cerrado 46', 'openrouter', '2026-12-11', { aa: 46 }),
    mk('Abierto 45', 'pesos', '2026-12-11', { aa: 45 })
  ], today);
  assert.equal(openWin.model.name, 'Abierto 45');

  // La ventana activa de 14 días evita que un lanzamiento antiguo bloquee indefinidamente el destacado.
  const freshWin = selectFeatured([
    mk('Antiguo 65', 'openrouter', '2026-11-20', { aa: 65 }),
    mk('Reciente 41', 'openrouter', '2026-12-08', { aa: 41 })
  ], today);
  assert.equal(freshWin.model.name, 'Reciente 41');

  // Si no hay nada en 14 días, cae a la ventana de 30 días; si nada tiene AA, usa ECI o fecha.
  const fallback30 = selectFeatured([
    mk('Solo ECI', 'api', '2026-11-20', { eci: 162 }),
    mk('Sin nota', 'openrouter', '2026-11-22')
  ], today);
  assert.equal(fallback30.model.name, 'Solo ECI');

  // Ignora fuentes obsoletas, identidades sin confirmar y hitos sin acción.
  assert.equal(selectFeatured([
    mk('Obsoleto', 'openrouter', '2026-12-12', { aa: 70, stale: true }),
    mk('Anónimo', 'openrouter', '2026-12-12', { aa: 70, identity: 'sin-confirmar' }),
    mk('Solo anuncio', 'anuncio', '2026-12-12', { aa: 70 })
  ], today), null);
});

test('selectSpotlight: elige protagonista y hasta dos secundarios por méritos distintos', () => {
  const mk = (name, lab, type, date, { aa = null, weights = 'cerrados' } = {}) => ({
    date, type, source: { url: 'https://example.com', stale: false },
    model: {
      id: name.toLowerCase(), name, identity: 'confirmada',
      lab: { name: lab }, weights: { v: weights },
      aa: aa != null ? { intelligence: { v: aa } } : null
    }
  });
  const spot = selectSpotlight([
    mk('GPT-6.3 Astra', 'OpenAI', 'openrouter', '2026-12-11', { aa: 64 }),
    mk('MiniMax M4', 'MiniMax', 'openrouter', '2026-12-03', { aa: 47, weights: 'abiertos' }),
    mk('Muse Ember 1.1', 'Meta', 'openrouter', '2026-12-08', { aa: 41 }),
    mk('Ling 3.2 Flash', 'Ant Group', 'pesos', '2026-12-07', { aa: 33, weights: 'abiertos' })
  ], '2026-12-12');
  assert.equal(spot.main.model.name, 'GPT-6.3 Astra');
  assert.deepEqual(spot.secondary.map(s => [s.reason, s.model.name]), [
    ['open', 'MiniMax M4'],
    ['weights', 'Ling 3.2 Flash']
  ]);
  assert.equal(spot.poolSize, 4);
  assert.equal(spot.windowDays, 14);

  // Un modelo que AA ya puntúa y aún no está en OpenRouter puede ser secundario, nunca protagonista, aunque puntúe más.
  const early = { ...mk('Grok 5', 'xAI', 'sinapi', '2027-01-01', { aa: 60 }) };
  early.model.aaOnly = { v: true, since: '2027-01-01' };
  const spot2 = selectSpotlight([
    early,
    mk('Claude Opus 5.6', 'Anthropic', 'openrouter', '2026-12-21', { aa: 65 }),
    mk('Kimi K3.2 Flash', 'Moonshot AI', 'openrouter', '2026-12-25', { aa: 44 })
  ], '2027-01-01');
  assert.equal(spot2.main.model.name, 'Claude Opus 5.6');
  assert.deepEqual(spot2.secondary.map(s => [s.reason, s.model.name]), [['next', 'Grok 5'], ['next', 'Kimi K3.2 Flash']]);
  assert.equal(spot2.poolSize, 2, 'sólo cuentan los hitos accionables');
  // Sin ningún hito accionable no hay destacado.
  assert.equal(selectSpotlight([early], '2027-01-01'), null);
});

test('evaluarFrescura: usa el día UTC para evitar el bloqueo cruzando la medianoche de Madrid', t => {
  const okCat = generated => ({ generated, status: { openrouter: { ok: true }, uso: { ok: false, optional: true } } });
  const okInd = { status: { epoch_eci: { ok: true }, metr: { ok: true } } };

  // a) 23:29Z (00:29 en Madrid ya del día 15): en UTC sigue siendo 14 y la recogida de las 03:53Z está completa.
  assert.equal(
    evaluarFrescura(okCat('2026-12-14T03:53:55Z'), okInd, new Date('2026-12-14T23:29:47Z')).falta,
    false
  );

  // b) Si una recogida cayó a las 23:29Z del día 14 (00:29 CET del 15), al entrar el día 15 UTC debe recoger.
  const unblock = evaluarFrescura(okCat('2026-12-14T23:29:47Z'), okInd, new Date('2026-12-15T04:17:00Z'));
  assert.equal(unblock.falta, true);
  assert.match(unblock.why, /2026-12-14 \(UTC\)/);

  // c) Mismo día UTC completo, aunque falle una fuente opcional.
  assert.equal(
    evaluarFrescura(okCat('2026-12-15T03:17:00Z'), okInd, new Date('2026-12-15T05:47:00Z')).falta,
    false
  );

  // d) Falta recogida si falla una fuente obligatoria, si faltan indicadores o si no hay catálogo.
  assert.equal(evaluarFrescura(null, okInd, new Date('2026-12-15T05:47:00Z')).falta, true);
  assert.equal(evaluarFrescura(okCat('2026-12-15T03:17:00Z'), null, new Date('2026-12-15T05:47:00Z')).falta, true);
  assert.equal(
    evaluarFrescura(
      { generated: '2026-12-15T03:17:00Z', status: { openrouter: { ok: true }, aa: { ok: false } } },
      okInd,
      new Date('2026-12-15T05:47:00Z')
    ).falta,
    true
  );

  // e) Ejecución CLI real en directorio temporal aislado (determinista en cualquier fecha).
  const dir = mkdtempSync(path.join(tmpdir(), 'moloch-frescura-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  copyFileSync(new URL('../scripts/frescura.mjs', import.meta.url), path.join(dir, 'scripts/frescura.mjs'));
  writeFileSync(path.join(dir, 'data/catalog.json'), JSON.stringify({
    generated: new Date().toISOString(),
    status: { openrouter: { ok: true } }
  }));
  writeFileSync(path.join(dir, 'data/indicadores.json'), JSON.stringify({
    status: { metr: { ok: true } }
  }));
  const res = spawnSync(process.execPath, [path.join(dir, 'scripts/frescura.mjs')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.trim(), 'falta=false');
  assert.match(res.stderr, /\[frescura\]/);
});

test('selectPendingReleases: muestra estrenos de ≤ 3 días sin AA ni ECI y excluye evaluados o antiguos', () => {
  const mk = (id, name, { weights = 'cerrados', aa = null, eci = null, identity = 'confirmada', ep = 1 } = {}) => ({
    id, name, identity,
    weights: { v: weights },
    aa: aa != null ? { intelligence: { v: aa } } : null,
    epoch: eci != null ? { eci: { v: eci } } : null,
    endpoints: Array.from({ length: ep }, (_, i) => ({ provider: `p${i}` }))
  });
  const models = [
    mk('deepseek/v4.1-flash-1214', 'DeepSeek V4.1 Flash 1214', { weights: 'abiertos', ep: 32 }),
    mk('lab/closed-fresh', 'Closed Fresh', { weights: 'cerrados', ep: 4 }),
    mk('lab/scored-aa', 'Scored AA', { aa: 45 }),
    mk('lab/scored-eci', 'Scored ECI', { eci: 155 }),
    mk('lab/old-unrated', 'Old Unrated', { weights: 'abiertos', ep: 10 }),
    mk('anon/mystery', 'Mystery', { identity: 'sin-confirmar' })
  ];
  const d = {
    catalog: { generated: '2026-12-15T13:00:00Z', models },
    changes: { parte: { fecha: '2026-12-15' } },
    byId: new Map(models.map(m => [m.id, m]))
  };
  const items = [
    { kind: 'nuevo', model: 'lab/closed-fresh', detected: '2026-12-14', importancia: null },
    { kind: 'nuevo', model: 'deepseek/v4.1-flash-1214', detected: '2026-12-14', importancia: null },
    { kind: 'nuevo', model: 'lab/scored-aa', detected: '2026-12-15', importancia: null },
    { kind: 'nuevo', model: 'lab/scored-eci', detected: '2026-12-15', importancia: null },
    { kind: 'nuevo', model: 'lab/old-unrated', detected: '2026-12-12', importancia: null },
    { kind: 'nuevo', model: 'anon/mystery', detected: '2026-12-15', importancia: null },
    { kind: 'precio', model: 'deepseek/v4.1-flash-1214', detected: '2026-12-15', importancia: null }
  ];
  const out = selectPendingReleases(d, items);
  assert.deepEqual(out.map(x => x.model.id), ['deepseek/v4.1-flash-1214', 'lab/closed-fresh']);
});


test('ECI: el mismo líder que pasa de 177,3 a 177,67 no es cambio de líder ni noticia', () => {
  const TODAY = '2026-12-30', NOW_ISO = '2026-12-30T03:53:55Z';
  const eciF = model => ({ frontier: { v: 177.67, src: 'epoch', url: 'https://epoch.ai/benchmarks/eci', asOf: '2026-12-12', got: NOW_ISO, model, org: 'OpenAI' } });
  const run = (prevModel, model) => detectChanges({
    models: [], listed: new Set(), TODAY, NOW_ISO, hoyFrom: '2026-12-24',
    base: { date: '2026-12-29', models: {}, ind: { eci: 177.3 }, indM: { eci: prevModel } },
    ind: { eci: eciF(model) }
  }).items.find(e => e.data?.ind === 'eci');
  const C = { byId: new Map(), models: [], hitos: new Map(), carrera: { frentes: [] }, base: { ind: { eci: 177.3 } }, ind: { eci: eciF('GPT-Ada') } };

  const mismo = run('GPT-Ada', 'GPT-Ada');
  assert.equal(mismo.data.model, 'GPT-Ada'); assert.equal(mismo.data.prev, 'GPT-Ada');
  enrich([mismo], C, TODAY);
  assert.equal(mismo.importancia, null, 'el mismo líder con décimas de más no es noticia');
  assert.equal(mismo.titular, 'GPT-Ada, mejor modelo del ECI de Epoch, sube de 177,3 a 177,67 puntos');
  assert.equal(mismo.i18n.en.titular, 'GPT-Ada, the best model on Epoch’s ECI, rises from 177.3 to 177.67 points');
  assert.ok(!/pasa a ser/.test(mismo.titular));
  assert.deepEqual(parte([mismo], TODAY).noticias, [], 'el parte no lo publica');
  assert.ok(!rss([mismo], { NOW_ISO, TODAY }).includes('<item>'), 'ni el RSS');
  // Mismo modelo con otro formato de nombre: tampoco.
  assert.equal(importancia({ kind: 'indicador', data: { ind: 'eci', from: 177.3, to: 177.67, model: 'GPT Ada', prev: 'gpt-ada' } }), null);
  // Sin líder anterior conocido no se afirma un relevo.
  assert.equal(importancia({ kind: 'indicador', data: { ind: 'eci', from: 177.3, to: 177.67, model: 'GPT-Ada' } }), null);

  const relevo = run('GPT-6.3 Astra', 'GPT-Ada');
  enrich([relevo], C, TODAY);
  assert.equal(relevo.importancia.tier, 6);
  assert.equal(relevo.titular, 'GPT-Ada pasa a ser el mejor modelo según el ECI de Epoch');
});

test('ECI: en el registro antiguo (sin data.model) el líder anterior sale del cambio del ECI previo', () => {
  const ev = (d, from, to, m) => ({ kind: 'indicador', key: `indicador|eci|${d}`, detected: d, date: d, src: { name: 'Epoch AI', url: 'https://epoch.ai/benchmarks/eci' },
    what: `Mejor modelo en el ECI de Epoch: de ${from} a ${to} puntos (${m}).`, data: { ind: 'eci', path: 'eci.frontier', from, to } });
  const log = [ev('2026-12-30', 177.3, 177.67, 'GPT-Ada'), ev('2026-12-22', 174.7, 177.39, 'GPT-Ada'), ev('2026-12-19', 175.08, 174.7, 'GPT-6.3 Astra'), ev('2026-12-16', 172.35, 174.91, 'GPT-6.3 Astra'), ev('2026-12-12', 173.16, 172.35, 'Claude Fable 5.2')];
  const C = { byId: new Map(), models: [], hitos: new Map(), carrera: { frentes: [] }, base: { ind: {} }, ind: { eci: { frontier: { v: 177.67, model: 'GPT-Ada' } } } };
  enrich(log, C, '2026-12-30');
  const news = Object.fromEntries(log.map(e => [e.detected, e.importancia ? e.titular : null]));
  assert.deepEqual(news, {
    '2026-12-30': null, '2026-12-22': 'GPT-Ada pasa a ser el mejor modelo según el ECI de Epoch',
    '2026-12-19': null, '2026-12-16': 'GPT-6.3 Astra pasa a ser el mejor modelo según el ECI de Epoch', '2026-12-12': null
  });
  assert.equal(log.find(e => e.detected === '2026-12-16').data.prev, 'Claude Fable 5.2');
  assert.match(log.find(e => e.detected === '2026-12-19').titular, /^GPT-6\.3 Astra, mejor modelo del ECI de Epoch, baja/, 'cada cambio con su propio líder, no el de hoy');
});

test('AA: el mismo modelo líder no genera cambio de líder aunque cambie su puntuación', () => {
  const TODAY = '2026-12-30', NOW_ISO = '2026-12-30T03:53:55Z';
  const m = { id: 'anthropic/claude-opus-5.6', name: 'Claude Opus 5.6', identity: 'confirmada', weights: { v: 'cerrados' }, aa: { intelligence: { v: 66 } } };
  const { items } = detectChanges({
    models: [], listed: new Set(), TODAY, NOW_ISO, hoyFrom: '2026-12-24',
    leaders: { aa: { v: '5.1', closed: { id: m.id, ii: 66 }, open: null } },
    base: { date: '2026-12-29', models: { [m.id]: { w: 'c', ii: 65, n: m.name } }, aaIndexVersion: '5.1', leaders: { aa: { v: '5.1', closed: { id: m.id, ii: 65 }, open: null } } }
  });
  assert.equal(items.filter(e => e.kind === 'lider').length, 0);
  // Y aunque llegara un evento con el mismo modelo a los dos lados, no sería noticia.
  assert.equal(importancia({ kind: 'lider', data: { block: 'cerrados', margin: 3, from: { id: m.id, n: m.name, iiNow: 63 }, to: { id: m.id, n: m.name } } }), null);
  assert.equal(importancia({ kind: 'lider', data: { block: 'cerrados', margin: 3, from: { id: 'a/x-preview', n: 'Claude Opus 5.6', iiNow: 63 }, to: { id: m.id, n: 'Claude Opus 5.6' } } }), null, 'otro id con el mismo nombre');
});
