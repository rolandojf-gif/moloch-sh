import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guideData, quizDiagnosis } from '../js/ai2027-guide.js';
import { valOf, resolve } from '../js/valoracion.js';
import { statusDate, isOverdue, verdictText, timelineMode, groupIdx, renderHero, awaiting } from '../js/ai2027.js';
import { checks as buildChecks } from '../scripts/indicadores.mjs';
import { checkParity, isAllowedPrimaryUrl, registerTranslation, validateRevisionScope, validateVigenciaScope, validateEvidenciaRelevance, buildPrompt, verifyAndApplyProposals, formatPrSummary } from '../scripts/check_ai2027_editorial.mjs';
import { setDictionary, find } from '../js/i18n.js';

const hito = (id, plazo, v) => ({
  id, plazo, valoraciones: [{ quien: 'observatorio', v }],
  estimacion: { v: 'compatible' }
});

test('la guía ordena cronológicamente, agrupa en 4 actos y distingue resultados, plazos y falta de evidencia', () => {
  const all = [
    hito('e', '2026-10-01', 'todavía no evaluable'),
    hito('c', '2027-01-01', 'adelantado'),
    hito('a', '2025-10-01', 'compatible'),
    hito('d', '2026-12-12', 'todavía no evaluable'),
    hito('b', '2026-06-01', 'sin evidencia suficiente')
  ];
  const data = guideData(all, {}, '2026-12-12');
  assert.deepEqual(data.items.map(x => x.h.id), ['a', 'b', 'e', 'd', 'c']);
  assert.deepEqual(data.items.map(x => x.act.id), ['act1', 'act2', 'act3', 'act3', 'act4']);
  assert.equal(data.activeAct, 'act3');
  assert.deepEqual(data.counts, [1, 1, 0, 1, 2]);
  assert.equal(data.next, '2026-12-12');
  assert.equal(data.nextCount, 1);
  assert.deepEqual(data.quiz.map(x => x.h.id), ['a', 'b']);
});

test('el resultado de la regla vigente sustituye a la valoración previa, sin depender de una fecha futura', () => {
  const h = hito('z', '2026-01-01', 'compatible');
  h.valoraciones[0].regla = 'ejemplo';
  const data = guideData([h], { ejemplo: { v: 'retrasado' } }, '2027-01-01');
  assert.equal(data.next, undefined);
  assert.deepEqual(data.counts, [0, 0, 1, 0, 0]);
  assert.equal(data.quiz[0].verdict.v, 'retrasado');
});

test('quizDiagnosis clasifica puntos ciegos ante opacidad, sesgos de ritmo y calibración', () => {
  const quiz = [
    { group: 0 }, { group: 1 }, { group: 2 },
    { group: 3 }, { group: 3 }, { group: 3 }
  ];
  assert.equal(quizDiagnosis(quiz, [0, 1, 2, 3, 3, 3]).profile, 'calibrado');
  const op = quizDiagnosis(quiz, [0, 1, 2, 0, 1, 3]);
  assert.equal(op.blindSpot, 2);
  assert.equal(op.opacityHits, 1);
  assert.equal(op.profile, 'opacidad');
  assert.equal(quizDiagnosis(quiz, [0, 0, 0, 3, 3, 3]).profile, 'acelerado');
  assert.equal(quizDiagnosis(quiz, [2, 2, 2, 3, 3, 3]).profile, 'esceptico');
});

const a7Real = JSON.parse(readFileSync(new URL('../data/curated/ai2027.json', import.meta.url), 'utf8'));
const indReal = JSON.parse(readFileSync(new URL('../data/indicadores.json', import.meta.url), 'utf8'));
const allReal = a7Real.lineas.flatMap(l => l.hitos.map(h => ({ ...h, lane: l.id })));
const DEC31_IDS = ['horizonte3s', 'mult19', 'h100e40m', 'potencia2026', 'ingresos2026', 'lider55'];
// Estado de los datos antes de la revisión editorial del 1 ene 2027: las valoraciones fijas del 31 dic seguían abiertas.
const OPEN_DEC31 = { v: 'todavía no evaluable', fecha: '2026-10-20', texto: 'El plazo no ha vencido.' };
const allAt1220 = allReal.map(h => DEC31_IDS.includes(h.id) && h.id !== 'horizonte3s'
  ? { ...h, valoraciones: h.valoraciones.map(v => v.quien === 'observatorio' ? { quien: 'observatorio', ...OPEN_DEC31 } : v) }
  : h);

test('2026-12-20: horizonte3s no es adelantado, guía y hero cuadran en 2, statusDate usa la fecha real y hero es compacto', () => {
  const today = '2026-12-20';
  const legacyChecks = {
    ...indReal.checks,
    mirror80: { ...indReal.checks.mirror80, v: 'adelantado', sentido: 'Llegó al 80 % mucho antes del plazo' }
  };
  const h3 = allAt1220.find(h => h.id === 'horizonte3s');
  const o3 = valOf(h3, 'observatorio', legacyChecks, today);
  assert.equal(o3.v, 'todavía no evaluable');
  assert.equal(o3.sentido, null);

  const g = guideData(allAt1220, legacyChecks, today, a7Real);
  const heroDueAhead = allAt1220.filter(h => h.plazo < today && valOf(h, 'observatorio', legacyChecks, today)?.v === 'adelantado').length;
  assert.equal(g.counts[0], 2, 'guía cuenta 2 por delante');
  assert.equal(heroDueAhead, 2, 'hero cuenta 2 por delante (sin descuadre 3 vs 2)');

  const futures = allAt1220.filter(h => h.plazo >= today);
  assert.ok(futures.length >= 8);
  for (const h of futures) {
    const o = valOf(h, 'observatorio', legacyChecks, today);
    assert.equal(statusDate(o, today), '2026-12-20', `${h.id}: usa fecha real de recogida, no 2026-10-20`);
    assert.notEqual(statusDate(o, today), '2026-10-20');
  }
  assert.equal(statusDate({ fecha: '2026-10-20' }, null), '2026-10-20', 'fallback a o.fecha sin today');

  const html = renderHero(allAt1220, legacyChecks, today, a7Real);
  assert.match(html, /class="a7-hero-top"/);
  assert.match(html, /class="hx-cal"/);
  assert.match(html, /class="hx-strip"/);
  assert.match(html, /class="hx-cell hx-last"/);
  assert.match(html, /class="hx-cell hx-next"/);
  assert.match(html, /class="hx-cd-head"/);
  assert.match(html, /class="hx-cd-num"/);
  assert.match(html, /class="hx-chips"/);
  assert.match(html, /class="hx-pill"/);
  assert.match(html, /class="hx-foot"/);
  assert.doesNotMatch(html, /hx-rule|hx-duo/);
  assert.match(html, /2 por delante/);
  assert.doesNotMatch(html, /3 por delante/);
  assert.match(html, /<b>11<\/b><span>días<\/span>/);
  assert.match(html, /href="#hito-horizonte3s"/);
});

test('2027-01-01: las 6 predicciones del 31 dic salen de Por llegar con veredicto revisado o pendientes de cifras de cierre', () => {
  const today = '2027-01-01';
  const freshChecks = buildChecks(indReal.ind, today);
  for (const checks of [indReal.checks, freshChecks]) {
    const fresh = checks === freshChecks;
    const dec31 = allReal.filter(h => DEC31_IDS.includes(h.id));
    assert.equal(dec31.length, 6);

    const stillUpcoming = dec31.filter(h => {
      const o = valOf(h, 'observatorio', checks, today);
      return timelineMode(o, true) === 'upcoming' || groupIdx(o?.v, true) === 4;
    });
    assert.equal(stillUpcoming.length, 0, 'ninguna de las 6 del 31 dic queda en Por llegar');

    // Horizonte: con la regla nueva, la medida de METR al 80 % lo deja por detrás; nunca adelantado ni cumplido.
    const h3 = dec31.find(h => h.id === 'horizonte3s');
    const o3 = valOf(h3, 'observatorio', checks, today);
    if (fresh) {
      assert.equal(o3.v, 'retrasado');
      assert.match(o3.texto, /METR del horizonte al 80 %/);
      assert.equal(timelineMode(o3, true), 'verified');
    } else assert.ok(['sin evidencia suficiente', 'retrasado'].includes(o3.v));

    const lider = dec31.find(h => h.id === 'lider55');
    const ingVal = resolve(lider.partes.find(p => p.id === 'ingresos55').valoracion, checks, today);
    assert.equal(ingVal.v, 'compatible');

    const expected = { mult19: 'compatible', h100e40m: 'compatible', ingresos2026: 'adelantado', lider55: 'retrasado' };
    for (const [id, v] of Object.entries(expected)) {
      const o = valOf(dec31.find(x => x.id === id), 'observatorio', checks, today);
      assert.equal(o.v, v, `${id}: veredicto revisado`);
      assert.equal(o.fecha, '2027-01-01');
      assert.equal(timelineMode(o, true), 'verified', `${id}: comprobada en el calendario`);
    }
    // Potencia: vencida y revisada, pero a la espera de la IEA: estado propio «pendiente», con su motivo.
    const pot = dec31.find(h => h.id === 'potencia2026');
    const op = valOf(pot, 'observatorio', checks, today);
    assert.equal(isOverdue(op, true), true);
    assert.equal(awaiting(op, pot.plazo), true);
    assert.equal(groupIdx(op.v, true), 'pending');
    assert.equal(timelineMode(op, true), 'pending', 'potencia: ◷ en el calendario, no «sin datos»');
    assert.match(verdictText(op, true, pot.plazo), /IEA/);

    for (const h of dec31) for (const pt of h.partes || []) {
      const pl = pt.plazo || h.plazo, pv = resolve(pt.valoracion, checks, today), pDue = pl < today;
      if (pDue) assert.doesNotMatch(verdictText(pv, pDue, pl), /El plazo no ha vencido/, `${h.id}.${pt.id}`);
    }

    const future2027 = allReal.filter(h => h.plazo >= today);
    assert.deepEqual(future2027.map(h => h.id).sort(), ['roboAgent2', 'sc2027', 'tratado']);
    for (const h of future2027) {
      const o = valOf(h, 'observatorio', checks, today);
      assert.equal(timelineMode(o, false), 'upcoming');
      assert.equal(groupIdx(o?.v, false), 4);
    }

    const heroHtml = renderHero(allReal, checks, today, a7Real);
    assert.doesNotMatch(heroHtml, /hx-rule|hx-duo/);
    for (const id of DEC31_IDS) assert.match(heroHtml, new RegExp(`href="#hito-${id}"`));
    assert.match(heroHtml, /href="#hito-roboAgent2"/);
  }
  assert.equal(freshChecks.est_mirror80?.v, 'adelantado', 'est_mirror80 sigue disponible como pista parcial en 2027-01-01');
  assert.equal(freshChecks.est_potencia2026?.v, null, 'un rango que no discrimina no lleva color');
});

test('calendario: sin revisar tras el plazo es «pendiente» con su texto genérico; «sin datos» sigue siendo «?»', () => {
  const sinRevisar = { v: 'todavía no evaluable', fecha: '2026-10-20', texto: 'El plazo no ha vencido.' };
  assert.equal(timelineMode(sinRevisar, true), 'pending');
  assert.equal(awaiting(sinRevisar, '2026-12-31'), false);
  assert.match(verdictText(sinRevisar, true, '2026-12-31'), /Falta revisar los datos vigentes/);
  assert.equal(timelineMode({ v: 'sin evidencia suficiente' }, true), 'nodata');
  assert.equal(timelineMode({ v: 'todavía no evaluable' }, false), 'upcoming');
});

test('check_ai2027_editorial: valida dominio primario, HTTP 200, paridad ES/EN y deduplicación antes de escribir', async () => {
  assert.equal(isAllowedPrimaryUrl('https://blog.aifutures.org/p/q4-update'), true);
  assert.equal(isAllowedPrimaryUrl('https://metr.org/blog/test'), true);
  assert.equal(isAllowedPrimaryUrl('https://epoch.ai/data-insights/test'), true);
  assert.equal(isAllowedPrimaryUrl('https://example.com/fake'), false);
  assert.equal(isAllowedPrimaryUrl('http://metr.org/insecure'), false);

  assert.equal(checkParity('Crecimiento de 1,9× en 5 meses.', 'Growth of 1.9× in 5 months.').ok, true);
  assert.equal(checkParity('Crecimiento de 1,9× en 5 meses.', 'Growth of 2.1× in 5 months.').ok, false);
  assert.equal(checkParity('Nota con tilde.', 'Note with revisión in Spanish.').ok, false);

  const baseA7 = {
    actualizado: '2026-12-20',
    revisiones: [{ fecha: '2026-11-10', tipo: 'valoracion', texto: 'Ya existe.', url: 'https://blog.aifutures.org/p/existing' }],
    vigencia: [],
    lineas: [{ id: 'programacion', hitos: [{ id: 'sc2027', revisiones: [], evidencia: [] }] }]
  };
  const baseEn = { exact: { 'Ya existe.': 'Already exists.' } };
  const proposals = {
    revisiones: [
      { fecha: '2026-12-28', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/new-ok', texto_es: 'Balance de fin de 2026: 2 hitos adelantados.', texto_en: 'End of 2026 review: 2 milestones ahead.' },
      { fecha: '2026-12-28', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/not-found', texto_es: 'Actualización de ritmo con URL rota 404.', texto_en: 'Pace update with broken 404 URL.' },
      { fecha: '2026-12-28', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/new-ok', texto_es: 'Actualización de ritmo: cifra 3 en ES.', texto_en: 'Pace update: figure 4 in EN.' },
      { fecha: '2026-11-10', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/existing', texto_es: 'Ya existe.', texto_en: 'Already exists.' }
    ],
    hito_updates: [
      { hito_id: 'sc2027', destino: 'revision', fecha: '2026-12-28', url: 'https://blog.aifutures.org/p/q4-timelines-update', texto_es: 'Actualización de medianas de diciembre de 2026.', texto_en: 'December 2026 medians update.' },
      { hito_id: 'desconocido', destino: 'revision', fecha: '2026-12-28', url: 'https://blog.aifutures.org/p/q4-timelines-update', texto_es: 'No existe.', texto_en: 'Does not exist.' }
    ]
  };
  const verifyUrl = async url => url.includes('not-found') ? { ok: false, status: 404, reason: 'HTTP 404' } : { ok: true, status: 200 };
  const res = await verifyAndApplyProposals(baseA7, baseEn, proposals, { today: '2026-12-28', verifyUrl });
  assert.equal(res.accepted.length, 2);
  assert.equal(res.rejected.length, 4);
  assert.equal(res.nextA7.actualizado, '2026-12-28');
  assert.equal(res.nextEn.exact['Balance de fin de 2026: 2 hitos adelantados.'], 'End of 2026 review: 2 milestones ahead.');
  assert.equal(res.nextA7.lineas[0].hitos[0].revisiones.length, 1);

  const md = formatPrSummary({ today: '2026-12-28', model: 'gemini-helium', accepted: res.accepted, rejected: res.rejected });
  assert.match(md, /gemini-helium/);
  assert.match(md, /https:\/\/blog\.aifutures\.org\/p\/new-ok/);
  assert.match(md, /HTTP 404/);
});

test('check_ai2027_editorial: registra en same (sin duplicados) fuentes idénticas ES/EN y supera cobertura i18n', async () => {
  const baseA7 = {
    actualizado: '2026-12-20',
    revisiones: [],
    vigencia: [],
    lineas: [{ id: 'infraestructura', hitos: [{ id: 'h100e40m', revisiones: [], evidencia: [] }] }]
  };
  const baseEn = { exact: {}, same: ['Epoch AI (Data Insight)'] };
  const proposals = {
    vigencia: [
      {
        fecha: '2026-12-22',
        url: 'https://epoch.ai/publications/dc-methodology-2026',
        fuente_es: 'Epoch AI (AI data centers)',
        fuente_en: 'Epoch AI (AI data centers)',
        texto_es: 'Epoch cambia la metodología de estimación de potencia de centros de IA en diciembre de 2026.',
        texto_en: 'Epoch updates its AI data centre power estimation methodology in December 2026.'
      }
    ],
    hito_updates: [
      {
        hito_id: 'h100e40m',
        destino: 'evidencia',
        tipo: 'medida',
        fecha: '2026-12-22',
        url: 'https://epoch.ai/data-insights/chips-update',
        fuente_es: 'Epoch AI (Data Insight)',
        fuente_en: 'Epoch AI (Data Insight)',
        justificacion: 'Contrasta directamente el umbral de 40 millones de H100e del hito h100e40m.',
        texto_es: 'Las entregas acumuladas alcanzan 40 millones de H100e.',
        texto_en: 'Cumulative deliveries reach 40 million H100e.'
      },
      {
        hito_id: 'h100e40m',
        destino: 'evidencia',
        tipo: 'contexto',
        fecha: '2026-12-23',
        url: 'https://epoch.ai/gradient-updates/2026-12',
        fuente_es: 'Epoch AI (Gradient Updates)',
        fuente_en: 'Epoch AI (Gradient Updates)',
        justificacion: 'Documenta el balance anual de entregas de cómputo acumulado para h100e40m.',
        texto_es: 'Resumen de fin de año en 2026.',
        texto_en: 'Year-end summary in 2026.'
      },
      {
        hito_id: 'h100e40m',
        destino: 'evidencia',
        tipo: 'contexto',
        fecha: '2026-12-24',
        url: 'https://epoch.ai/data-insights/note',
        fuente_es: 'Epoch AI, nota técnica',
        fuente_en: 'Epoch AI, technical note',
        justificacion: 'Aclara cómo se contabilizan los chips entregados frente a instalados en h100e40m.',
        texto_es: 'Nota metodológica de diciembre de 2026.',
        texto_en: 'Methodological note from December 2026.'
      }
    ]
  };
  const res = await verifyAndApplyProposals(baseA7, baseEn, proposals, {
    today: '2026-12-24',
    verifyUrl: async () => ({ ok: true, status: 200 })
  });
  assert.equal(res.accepted.length, 4);
  assert.equal(res.rejected.length, 0);

  // Fuentes idénticas ES/EN entran en `same` sin duplicados y no en `exact`.
  assert.deepEqual(res.nextEn.same, [
    'Epoch AI (AI data centers)',
    'Epoch AI (Data Insight)',
    'Epoch AI (Gradient Updates)'
  ]);
  assert.equal(res.nextEn.exact['Epoch AI (Data Insight)'], undefined);
  assert.equal(res.nextEn.exact['Epoch AI (AI data centers)'], undefined);
  assert.equal(res.nextEn.exact['Epoch AI (Gradient Updates)'], undefined);
  // Fuentes distintas ES/EN entran en `exact`.
  assert.equal(res.nextEn.exact['Epoch AI, nota técnica'], 'Epoch AI, technical note');

  // registerTranslation también evita duplicados al llamarse dos veces.
  registerTranslation(res.nextEn, 'Epoch AI (Data Insight)', 'Epoch AI (Data Insight)');
  assert.equal(res.nextEn.same.filter(x => x === 'Epoch AI (Data Insight)').length, 1);

  // Cobertura i18n: todos los campos traducibles escritos resuelven en find().
  setDictionary({ ai2027: res.nextEn });
  const camposEscritos = [
    ...res.nextA7.vigencia.flatMap(v => [v.fuente, v.texto]),
    ...res.nextA7.lineas[0].hitos[0].evidencia.flatMap(e => [e.fuente, e.texto])
  ].filter(Boolean);
  for (const s of camposEscritos) {
    assert.notEqual(find(s), null, `sin cobertura i18n para «${s}»`);
  }
});

test('check_ai2027_editorial: descarta revision, vigencia y evidencia fuera de criterio estricto', async () => {
  const prompt = buildPrompt({ actualizado: '2026-12-20', revisiones: [], vigencia: [], lineas: [] }, '2026-12-20');
  assert.match(prompt, /RECHAZA propuestas de ley/);
  assert.match(prompt, /RECHAZA papers o data insights temáticos/);
  assert.match(prompt, /justificacion/);

  const baseA7 = {
    actualizado: '2026-12-20',
    revisiones: [],
    vigencia: [],
    lineas: [{ id: 'programacion', hitos: [{ id: 'horizonte3s', revisiones: [], evidencia: [] }] }]
  };
  const proposals = {
    revisiones: [
      // Fuera de criterio: propuesta de reasignación de cómputo / VCAD
      {
        fecha: '2026-11-18',
        tipo: 'texto',
        url: 'https://blog.aifutures.org/p/pacing-ai-via-compute-reallocation',
        texto_es: 'Thomas Larsen y Romeo Dean proponen ralentizar la frontera mediante declaraciones verificadas (VCAD) y reasignación de cómputo.',
        texto_en: 'Thomas Larsen and Romeo Dean propose slowing the frontier via verified compute reallocation declarations (VCAD).'
      },
      // Fuera de criterio: respaldo legislativo SB 27
      {
        fecha: '2026-12-08',
        tipo: 'texto',
        url: 'https://blog.aifutures.org/p/analyzing-sb-27-keeping-human-control',
        texto_es: 'El equipo de AI Futures Project respalda el proyecto de ley SB 27 de California.',
        texto_en: 'The AI Futures Project team endorses California bill SB 27.'
      },
      // Fuera de criterio: análisis externo de METR en revisiones
      {
        fecha: '2026-12-15',
        tipo: 'valoracion',
        url: 'https://metr.org/blog/2026-12-15-monitorability/',
        texto_es: 'METR evalúa 13 modelos como agentes y 27 como monitores.',
        texto_en: 'METR evaluates 13 models as agents and 27 as monitors.'
      },
      // En criterio: cambio real de medianas/ritmo del escenario
      {
        fecha: '2026-12-29',
        tipo: 'valoracion',
        url: 'https://blog.aifutures.org/p/q4-2026-timelines-update',
        texto_es: 'Actualización de plazos Q4 2026: las medianas de los autores se mantienen en 2027.',
        texto_en: 'Q4 2026 timelines update: the authors medians remain in 2027.'
      }
    ],
    vigencia: [
      // Fuera de criterio: data insight temático (inferencia agéntica 4,6x)
      {
        fecha: '2026-11-18',
        url: 'https://epoch.ai/data-insights/agentic-inference-capacity-growth',
        fuente_es: 'Epoch AI',
        fuente_en: 'Epoch AI',
        texto_es: 'Epoch AI estima que la capacidad de inferencia agéntica creció 4,6× en el último año.',
        texto_en: 'Epoch AI estimates that agentic inference capacity grew 4.6× over the past year.'
      },
      // Fuera de criterio: data insight temático (caché de contexto)
      {
        fecha: '2026-12-10',
        url: 'https://epoch.ai/data-insights/context-cache-efficiency-open-models',
        fuente_es: 'Epoch AI',
        fuente_en: 'Epoch AI',
        texto_es: 'En 79 modelos de pesos abiertos, los tokens de contexto por GB de memoria GPU crecieron 2,3× al año.',
        texto_en: 'Across 79 open-weight models, context tokens per GB of GPU memory increased 2.3× per year.'
      },
      // Fuera de criterio: estudios preliminares METR agentes vs adversarios
      {
        fecha: '2026-12-11',
        url: 'https://metr.org/notes/2026-12-11-agents-vs-adversaries/',
        fuente_es: 'METR',
        fuente_en: 'METR',
        texto_es: 'En tres estudios de caso preliminares en entornos adversarios, un modelo ejecutó 4× más comandos.',
        texto_en: 'In three preliminary case studies in adversarial settings, a model ran 4× as many commands.'
      },
      // Fuera de criterio: paper METR monitorizabilidad
      {
        fecha: '2026-12-15',
        url: 'https://metr.org/blog/2026-12-15-monitorability/',
        fuente_es: 'METR',
        fuente_en: 'METR',
        texto_es: 'METR evalúa 13 modelos como agentes y 27 como monitores en ocultación de tareas secundarias.',
        texto_en: 'METR evaluates 13 models as agents and 27 as monitors on side-task concealment.'
      },
      // En criterio: aviso real de saturación / cambio metodológico de una fuente del observatorio
      {
        fecha: '2026-12-29',
        url: 'https://epoch.ai/benchmarks/mirrorcode',
        fuente_es: 'Epoch AI, saturación de MirrorCode',
        fuente_en: 'Epoch AI, MirrorCode saturation',
        texto_es: 'MirrorCode alcanza su techo del 99 % y Epoch anuncia una corrección metodológica de la escala.',
        texto_en: 'MirrorCode hits its 99% ceiling and Epoch announces a methodological correction to the scale.'
      }
    ],
    hito_updates: [
      // Fuera de criterio: evidencia sin justificación
      {
        hito_id: 'horizonte3s',
        destino: 'evidencia',
        tipo: 'contexto',
        fecha: '2026-12-29',
        url: 'https://metr.org/blog/2026-12-29-note',
        fuente_es: 'METR',
        fuente_en: 'METR',
        texto_es: 'Nota general de fin de año 2026.',
        texto_en: 'General year-end 2026 note.'
      },
      // Fuera de criterio: evidencia con justificación vaga por afinidad temática
      {
        hito_id: 'horizonte3s',
        destino: 'evidencia',
        tipo: 'contexto',
        fecha: '2026-12-29',
        url: 'https://metr.org/blog/2026-12-29-vague',
        fuente_es: 'METR',
        fuente_en: 'METR',
        justificacion: 'Tiene afinidad temática con la IA y aporta contexto general.',
        texto_es: 'Otro estudio general de 2026.',
        texto_en: 'Another general 2026 study.'
      },
      // En criterio: evidencia con justificación concreta ligada a horizonte3s
      {
        hito_id: 'horizonte3s',
        destino: 'evidencia',
        tipo: 'medida',
        fecha: '2026-12-29',
        url: 'https://metr.org/blog/2026-12-29-th2-update',
        fuente_es: 'METR',
        fuente_en: 'METR',
        justificacion: 'Mide el nuevo techo de horas de tareas de programación en TH2 frente a las 120 h de horizonte3s.',
        texto_es: 'METR actualiza TH2 a 34 horas verificables al cierre de 2026.',
        texto_en: 'METR updates TH2 to 34 verifiable hours at the end of 2026.'
      }
    ]
  };

  assert.equal(validateRevisionScope(proposals.revisiones[0]).ok, false);
  assert.equal(validateRevisionScope(proposals.revisiones[1]).ok, false);
  assert.equal(validateRevisionScope(proposals.revisiones[2]).ok, false);
  assert.equal(validateRevisionScope(proposals.revisiones[3]).ok, true);
  for (let i = 0; i < 4; i++) assert.equal(validateVigenciaScope(proposals.vigencia[i]).ok, false);
  assert.equal(validateVigenciaScope(proposals.vigencia[4]).ok, true);
  assert.equal(validateEvidenciaRelevance(proposals.hito_updates[0]).ok, false);
  assert.equal(validateEvidenciaRelevance(proposals.hito_updates[1]).ok, false);
  assert.equal(validateEvidenciaRelevance(proposals.hito_updates[2]).ok, true);

  const res = await verifyAndApplyProposals(baseA7, { exact: {}, same: [] }, proposals, {
    today: '2026-12-29',
    verifyUrl: async () => ({ ok: true, status: 200 })
  });
  assert.deepEqual(res.accepted.map(a => a.kind), ['revision', 'vigencia', 'evidencia:horizonte3s']);
  assert.equal(res.rejected.length, 9);
  // La justificación no se escribe en el JSON curado (para respetar el esquema de validate.mjs).
  assert.equal(res.nextA7.lineas[0].hitos[0].evidencia[0].justificacion, undefined);
});





test('parte: varias valoraciones de AI 2027 en una recogida ocupan un solo hueco, con un resumen', async () => {
  const { salida } = await import('./fixtures/textos/salida.mjs');
  const { items, brief } = salida();
  const val = items.filter(e => e.kind === 'valoracion' && e.data.which === 'observatorio');
  const resumen = val.find(e => e.data.resumen);
  assert.ok(resumen, 'hay una noticia resumen');
  assert.equal(resumen.data.resumen.length, 2);
  for (const e of val.filter(x => !x.data.resumen)) { assert.equal(e.data.agrupada, true); assert.equal(e.importancia, null); }
  assert.equal(brief.noticias.filter(k => k.startsWith('valoracion|')).length, 1, 'un solo hueco del parte para AI 2027');
  assert.match(resumen.titular, /el observatorio revisa 2 predicciones/);
  assert.equal(resumen.ficha, '#ai2027');
});

test('valoraciones provisionales: llevan fecha de próxima revisión posterior al plazo', () => {
  for (const id of ['h100e40m', 'potencia2026']) {
    const h = allReal.find(x => x.id === id);
    const o = h.valoraciones.find(v => v.quien === 'observatorio');
    assert.match(o.revisar || '', /^\d{4}-\d{2}-\d{2}$/, `${id}: tiene «revisar»`);
    assert.ok(o.revisar > h.plazo, `${id}: la revisión es posterior al plazo`);
  }
});
