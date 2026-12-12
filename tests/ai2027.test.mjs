import test from 'node:test';
import assert from 'node:assert/strict';
import { guideData } from '../js/ai2027-guide.js';

const hito = (id, plazo, v) => ({
  id, plazo, valoraciones: [{ quien: 'observatorio', v }],
  estimacion: { v: 'compatible' }
});

test('la guía distingue resultados, estimaciones, plazos y falta de evidencia', () => {
  const all = [
    hito('a', '2026-10-01', 'compatible'),
    hito('b', '2026-10-01', 'sin evidencia suficiente'),
    hito('c', '2027-01-01', 'adelantado'),
    hito('d', '2026-12-12', 'todavía no evaluable'),
    hito('e', '2026-10-01', 'todavía no evaluable')
  ];
  const data = guideData(all, {}, '2026-12-12');
  assert.deepEqual(data.counts, [1, 1, 0, 1, 2]);
  assert.equal(data.next, '2026-12-12');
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
