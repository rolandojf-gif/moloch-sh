#!/usr/bin/env node
/* ¿Hace falta esta recogida programada? No, si ya hay una recogida completa del mismo día UTC:
   la del disparo principal o la de un disparo anterior. El criterio de día tiene que ser UTC, igual que
   TODAY en scripts/collect.mjs y que las fechas visibles en la web (js/locale.js): si se comparase en hora de Madrid,
   un cron retrasado entre las 23:00 y las 23:59 UTC (00:00–00:59 CET) recogería aún con fecha UTC del día anterior
   y dejaría bloqueado el día siguiente entero.
   «Completa» = existen catálogo e indicadores del mismo día UTC y ninguna fuente obligatoria falló.
   Escribe «falta=true» o «falta=false» para $GITHUB_OUTPUT y explica el motivo en el registro. */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const utcDay = d => {
  const t = d instanceof Date ? d : new Date(d);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
};

export function evaluarFrescura(c, ind, now = new Date()) {
  const today = utcDay(now);
  const gen = c?.generated ? utcDay(c.generated) : null;
  if (!gen) return { falta: true, why: 'no hay catálogo: se recoge' };
  if (gen !== today) return { falta: true, why: `la última recogida es del ${gen} (UTC): se recoge` };
  if (!ind) return { falta: true, why: `ya hay catálogo de hoy (${c.generated}), pero faltan indicadores: se repite` };
  const bad = [...Object.entries(c.status || {}), ...Object.entries(ind.status || {})].filter(([, s]) => !s.ok && !s.optional).map(([k]) => k);
  if (bad.length) return { falta: true, why: `ya hay recogida de hoy (${c.generated}), pero fallaron ${bad.join(', ')}: se repite` };
  return { falta: false, why: `ya hay una recogida completa de hoy (${c.generated}): no hace falta otra` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8').then(JSON.parse).catch(() => null);
  const [c, ind] = await Promise.all([read('data/catalog.json'), read('data/indicadores.json')]);
  const { falta, why } = evaluarFrescura(c, ind);
  console.error(`[frescura] ${why}`);
  console.log(`falta=${falta}`);
}
