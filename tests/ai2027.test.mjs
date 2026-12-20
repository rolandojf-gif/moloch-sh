import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guideData, quizDiagnosis } from '../js/ai2027-guide.js';
import { valOf, resolve } from '../js/valoracion.js';
import { statusDate, isOverdue, verdictText, timelineMode, groupIdx, renderHero } from '../js/ai2027.js';
import { checks as buildChecks } from '../scripts/indicadores.mjs';
import { checkParity, isAllowedPrimaryUrl, registerTranslation, verifyAndApplyProposals, formatPrSummary } from '../scripts/check_ai2027_editorial.mjs';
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

test('2026-12-20: horizonte3s no es adelantado, guía y hero cuadran en 2, statusDate usa la fecha real y hero es compacto', () => {
  const today = '2026-12-20';
  const legacyChecks = {
    ...indReal.checks,
    mirror80: { ...indReal.checks.mirror80, v: 'adelantado', sentido: 'Llegó al 80 % mucho antes del plazo' }
  };
  const h3 = allReal.find(h => h.id === 'horizonte3s');
  const o3 = valOf(h3, 'observatorio', legacyChecks, today);
  assert.equal(o3.v, 'todavía no evaluable');
  assert.equal(o3.sentido, null);

  const g = guideData(allReal, legacyChecks, today, a7Real);
  const heroDueAhead = allReal.filter(h => h.plazo < today && valOf(h, 'observatorio', legacyChecks, today)?.v === 'adelantado').length;
  assert.equal(g.counts[0], 2, 'guía cuenta 2 por delante');
  assert.equal(heroDueAhead, 2, 'hero cuenta 2 por delante (sin descuadre 3 vs 2)');

  const futures = allReal.filter(h => h.plazo >= today);
  assert.ok(futures.length >= 8);
  for (const h of futures) {
    const o = valOf(h, 'observatorio', legacyChecks, today);
    assert.equal(statusDate(o, today), '2026-12-20', `${h.id}: usa fecha real de recogida, no 2026-10-20`);
    assert.notEqual(statusDate(o, today), '2026-10-20');
  }
  assert.equal(statusDate({ fecha: '2026-10-20' }, null), '2026-10-20', 'fallback a o.fecha sin today');

  const html = renderHero(allReal, legacyChecks, today, a7Real);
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

test('2027-01-01: las 6 predicciones del 31 dic salen limpiamente de Por llegar sin mostrar "El plazo no ha vencido."', () => {
  const today = '2027-01-01';
  const freshChecks = buildChecks(indReal.ind, today);
  for (const checks of [indReal.checks, freshChecks]) {
    const dec31 = allReal.filter(h => DEC31_IDS.includes(h.id));
    assert.equal(dec31.length, 6);

    const stillUpcoming = dec31.filter(h => {
      const o = valOf(h, 'observatorio', checks, today);
      return timelineMode(o, true) === 'upcoming' || groupIdx(o?.v, true) === 4;
    });
    assert.equal(stillUpcoming.length, 0, 'ninguna de las 6 del 31 dic queda en Por llegar');

    const h3 = dec31.find(h => h.id === 'horizonte3s');
    const o3 = valOf(h3, 'observatorio', checks, today);
    assert.equal(o3.v, 'sin evidencia suficiente');
    assert.equal(o3.sentido, null);
    assert.equal(groupIdx(o3.v, true), 3);

    const lider = dec31.find(h => h.id === 'lider55');
    const ingPart = lider.partes.find(p => p.id === 'ingresos55');
    const ingVal = resolve(ingPart.valoracion, checks, today);
    assert.equal(ingVal.v, 'compatible');

    const fixedIds = ['mult19', 'h100e40m', 'potencia2026', 'ingresos2026', 'lider55'];
    for (const id of fixedIds) {
      const h = dec31.find(x => x.id === id);
      const o = valOf(h, 'observatorio', checks, today);
      assert.equal(isOverdue(o, true), true, `${id}: marcado overdue`);
      assert.equal(groupIdx(o.v, true), 'pending', `${id}: fuera de Por llegar en filtros`);
      assert.equal(timelineMode(o, true), 'nodata', `${id}: fuera de upcoming en calendario`);
      assert.doesNotMatch(verdictText(o, true), /El plazo no ha vencido/);
      for (const pt of h.partes || []) {
        const pv = resolve(pt.valoracion, checks, today);
        const pDue = (pt.plazo || h.plazo) < today;
        if (pDue && isOverdue(pv, pDue)) {
          assert.doesNotMatch(verdictText(pv, pDue), /El plazo no ha vencido/);
        }
      }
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
      { fecha: '2026-12-28', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/not-found', texto_es: 'URL rota 404.', texto_en: 'Broken 404 URL.' },
      { fecha: '2026-12-28', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/new-ok', texto_es: 'Cifra 3 en ES.', texto_en: 'Figure 4 in EN.' },
      { fecha: '2026-11-10', tipo: 'valoracion', url: 'https://blog.aifutures.org/p/existing', texto_es: 'Ya existe.', texto_en: 'Already exists.' }
    ],
    hito_updates: [
      { hito_id: 'sc2027', destino: 'revision', fecha: '2026-12-28', url: 'https://metr.org/blog/ok-200', texto_es: 'Actualización de diciembre de 2026.', texto_en: 'December 2026 update.' },
      { hito_id: 'desconocido', destino: 'revision', fecha: '2026-12-28', url: 'https://metr.org/blog/ok-200', texto_es: 'No existe.', texto_en: 'Does not exist.' }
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
        url: 'https://epoch.ai/data-insights/dc-update',
        fuente_es: 'Epoch AI (AI data centers)',
        fuente_en: 'Epoch AI (AI data centers)',
        texto_es: 'Epoch actualiza los datos de centros de IA a diciembre de 2026.',
        texto_en: 'Epoch updates AI data centre figures as of December 2026.'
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



