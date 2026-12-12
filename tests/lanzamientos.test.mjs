import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectLaunches } from '../js/lanzamientos.js';

const model = (id, v) => ({ id, identity: 'confirmada', aa: { intelligence: { v } } });
const event = (model, day, type = 'openrouter') => ({
  key: model.id + '/' + type, model, date: '2026-12-' + day, type, source: { url: 'https://example.org' }
});
const select = (events, models = events.map(s => s.model)) => selectLaunches(events, models, '2026-12-12');

test('un estreno potente supera a los pesos recientes y cada modelo aparece una vez', () => {
  const a = model('astra', 64), l = model('ling', 33), m = model('muse', 41);
  const { lead, others } = select([event(l, '07', 'pesos'), event(m, '08'), event(l, '09'), event(a, '11')], [a,l,m]);
  assert.equal(lead.model, a);
  assert.deepEqual(others.map(s => s.model), [l, m]);
});

test('la actualidad desempata y un índice pendiente no se publica como una medición', () => {
  const a = model('a', 60), b = model('b', 64), c = model('c', null);
  assert.equal(select([event(b, '11'), event(a, '12')]).lead.model, a);
  const result = select([event(b, '11'), event(c, '12')], [a,b,c]);
  assert.equal(result.lead.model, c);
  assert.deepEqual(result.ranking, [b, a]);
  assert.equal(c.aa.intelligence.v, null);
});

test('se amplía la semana únicamente si faltan accesos válidos y caducan a los 14 días', () => {
  const old = event(model('a', 70), '05'), fresh = event(model('b', 20), '06');
  assert.equal(select([old, fresh]).lead, fresh);
  fresh.source.stale = true;
  assert.equal(select([old, fresh]).lead, old);
  old.date = '2026-11-28';
  assert.equal(select([old, fresh, event(model('c', 72), '13'), event(model('d', 75), '12', 'anuncio')]), null);
});
