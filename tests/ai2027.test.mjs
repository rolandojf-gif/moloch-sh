import test from 'node:test';
import assert from 'node:assert/strict';
import { guideData, quizDiagnosis } from '../js/ai2027-guide.js';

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
