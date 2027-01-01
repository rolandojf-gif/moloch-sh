#!/usr/bin/env node
/* MOLOCH.SH · portada «Hoy» pre-renderizada en index.html.

   Para buscadores, lectores sin JavaScript y vistas previas de enlaces: escribe entre los marcadores
   <!-- PRERENDER:HOY:START --> y <!-- PRERENDER:HOY:END --> el parte del día (hasta tres noticias o el aviso de que no
   hubo cambios significativos), el podio de los cinco primeros del índice de AA y la última distancia cerrado − abierto,
   y pone una síntesis del parte en las descripciones (description, og:description, twitter:description).
   Sólo lee lo que ya generó la recogida (data/changes.json, data/catalog.json, data/indicadores.json): ninguna cifra
   nueva. Es determinista e idempotente: con los mismos JSON deja index.html igual byte a byte. En el navegador,
   js/hoy.js retira el bloque (#hoy-prerender) en cuanto pinta la vista real.
   Uso: node scripts/prerender-hoy.mjs   (ROOT=/otra/copia para trabajar sobre otra carpeta) */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as LC from '../js/locale.js';
import { esc } from '../js/i18n.js';
import { logo } from '../js/logos.js';
import { selectCarryover, eventModel, modelLogo } from '../js/hoy-hero.js';

export const START = '<!-- PRERENDER:HOY:START -->';
export const END = '<!-- PRERENDER:HOY:END -->';
export const MAX_DESC = 180;
/* Descripción de siempre, si no hay datos con los que redactar la del día. */
export const DESC_FIJA = {
  es: 'Qué ha salido, qué mejora, cuánto cuesta y dónde comprobarlo: modelos abiertos y cerrados con fuente y fecha en cada cifra.',
  en: 'What has been released, what is improving, what it costs and where to check it: open and closed models, with a source and date for every figure.'
};
const AA_LINK = '<a href="https://artificialanalysis.ai" target="_blank" rel="noopener">Artificial Analysis</a>';
const KIND = { nuevo: 'Nuevo modelo', pesos: 'Pesos abiertos', precio: 'Precio del laboratorio', evaluacion: 'Evaluación independiente', retirada: 'Retirada',
  lider: 'Cambio de líder', version: 'Versión del índice AA', indicador: 'La carrera', valoracion: 'Seguimiento de AI 2027', uso: 'Uso en OpenRouter' };

const num = (n, l = 'es') => LC.num(l, n);
const usd = (n, l = 'es') => LC.usd(l, n);
const fecha = (iso, l = 'es') => LC.date(l, iso);
const ii = m => m.aa?.intelligence?.v ?? null;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
/* Texto de un cambio en un idioma: el inglés lo guarda el recolector en i18n.en; si falta, null (nunca español en inglés). */
const txt = (o, k, l = 'es') => l === 'en' ? (o?.i18n?.en?.[k] ?? null) : (o?.[k] ?? null);
/* Sólo enlaces http(s) o a una vista de la propia web: nada de javascript: ni data: aunque venga en los datos. */
const href = u => typeof u === 'string' && /^(https?:\/\/|#)/i.test(u.trim()) ? esc(u.trim()) : null;
const ext = u => /^#/.test(u) ? '' : ' target="_blank" rel="noopener"';
const link = (u, text) => { const h = href(u); return h ? `<a href="${h}"${ext(u)}>${esc(text)}</a>` : esc(text); };

/* Los mismos modelos que cuentan en los líderes y el podio de la web (js/hoy.js): con índice e identidad confirmada. */
export const ranking = catalog => (catalog?.models || []).filter(m => ii(m) !== null && m.identity === 'confirmada').sort((a, b) => ii(b) - ii(a));

const fichaModel = (d, h) => {
  const id = /^#modelos\/(.+)$/.exec(h || '')?.[1];
  return id ? d.byId.get(id) || { id, name: id.split('/').pop(), lab: { id: id.split('/')[0], name: '' } } : null;
};

/* Qué noticias enseña la portada: las del parte o, si hoy no hubo ninguna, la última portada vigente (como js/hoy.js). */
export function noticias(changes) {
  const p = changes?.parte || null;
  const items = (changes?.items || []).slice().sort((a, b) => (b.detected || b.date || '').localeCompare(a.detected || a.date || '') || !!b.importancia - !!a.importancia);
  const byKey = new Map(items.map(it => [it.key, it]));
  const top = p ? (p.noticias || []).map(k => byKey.get(k)).filter(Boolean) : [];
  const vigentes = !top.length && p ? selectCarryover(items, 3) : [];
  const menores = p ? items.filter(it => it.detected === p.fecha).length : 0;
  return { p, items, top, vigentes, menores };
}

function card(d, it, vigente) {
  const tit = txt(it, 'titular') || txt(it, 'what') || '';
  const m = eventModel(d, it, fichaModel);
  const shown = [tit, txt(it, 'what'), txt(it, 'consecuencia'), it.importancia?.porque].join(' ');
  const aa = /\bAA\b|Artificial Analysis/.test(shown) && !/artificialanalysis\.ai/.test(it.src?.url || '') ? ` · índice de ${AA_LINK}, publicado con su permiso` : '';
  const fuente = it.src?.url ? link(it.src.url, it.src.name || 'fuente') : esc(it.src?.name || 'sin fuente');
  return `<article class="news-card k-${esc(it.kind)}${vigente ? ' is-vigente' : ''}">
<div class="news-top"><span class="tag k-${esc(it.kind)}">${esc(KIND[it.kind] || it.kind)}</span><span class="news-date">${esc(fecha(it.detected || it.date))}</span></div>
<div class="news-h">${modelLogo(m, true)}<h3>${link(it.ficha, tit)}</h3></div>
<div class="news-body">
<p><span class="lbl">Qué ocurrió</span>${esc(txt(it, 'what'))}</p>
${it.consecuencia ? `<p><span class="lbl">Qué cambia</span>${esc(txt(it, 'consecuencia'))}</p>\n` : ''}${it.importancia?.porque ? `<p><span class="lbl">Por qué es noticia</span>${esc(cap(it.importancia.porque))}.</p>\n` : ''}</div>
<div class="prov">Fuente: ${fuente}${it.published ? ` · publicado: ${esc(fecha(it.published))}` : ''} · detectado: ${esc(fecha(it.detected || it.date))}${aa}</div>
</article>`;
}

function parteHTML(d, n) {
  const { p, top, vigentes, menores } = n;
  if (!p) return `<div class="news n-0"><div class="empty">El parte diario empieza con la próxima recogida.</div></div>`;
  const menor = menores ? `${menores} ${menores === 1 ? 'cambio menor' : 'cambios menores'} en el registro de la recogida.` : 'Ningún cambio detectado.';
  const aviso = `<b>Sin cambios significativos en la recogida del ${esc(fecha(p.fecha))}.</b> ${menor}`;
  if (top.length) return `<div class="news n-${top.length}">\n${top.map(it => card(d, it, false)).join('\n')}\n</div>`;
  if (vigentes.length) return `<div class="news n-${vigentes.length} is-vigente">
<div class="parte-status" role="status"><div class="parte-status-main"><span class="parte-status-tag">Sin novedades hoy</span><span class="parte-status-msg">${aviso} Se muestra la última portada vigente.</span></div></div>
${vigentes.map(it => card(d, it, true)).join('\n')}
</div>`;
  const ultima = p.ultima ? ` La última noticia fue del ${esc(fecha(p.ultima.fecha))}: ${link(p.ultima.ficha, p.ultima.titular || '')}.` : '';
  return `<div class="news n-0"><div class="empty">${aviso}${ultima}</div></div>`;
}

const precio = m => {
  if (m.aaOnly || m.price?.basis === 'sin-api') return m.aaOnly && m.aa?.priceIn?.v != null && m.aa?.priceOut?.v != null ? `${usd(m.aa.priceIn.v)} / ${usd(m.aa.priceOut.v)} por millón de tokens (entrada / salida), según AA, aún no está en OpenRouter`
    : m.aaOnly && m.aa?.blended?.v > 0 ? `${usd(m.aa.blended.v)} por millón de tokens (combinado, según AA), aún no está en OpenRouter` : 'aún no está en OpenRouter';
  const i = m.price?.in?.v, o = m.price?.out?.v;
  if (i === null || i === undefined || o === null || o === undefined) return 'sin precio';
  const de = m.price.basis === 'laboratorio' ? `precio de ${m.price.provider}` : m.price.basis === 'proveedor' ? `proveedor más barato: ${m.price.provider}` : m.price.basis === 'referencia' ? 'precio de referencia de OpenRouter' : '';
  return `${usd(i)} / ${usd(o)} por millón de tokens (entrada / salida)${de ? `, ${de}` : ''}`;
};

function podioHTML(catalog) {
  const top = ranking(catalog).slice(0, 5);
  if (!top.length) return '';
  const v = catalog.aaIndexVersion;
  return `<div class="podio">
<div class="podio-h">Los cinco primeros del índice de inteligencia de Artificial Analysis${v ? ` v${esc(v)}` : ''}</div>
<ol class="podio-l">
${top.map((m, i) => `<li class="${m.weights?.v === 'abiertos' ? 'open' : 'closed'} ${i < 3 ? 'is-podium' : 'is-rest'} rank-${i + 1}"><span class="p-pos">${i + 1}.º</span>${logo(m, i < 3)}<span class="p-who"><span class="p-nm"><a class="m-open" href="#modelos/${esc(m.id)}">${esc(m.name)}</a></span><span class="p-lab">${esc(m.lab?.name || '')} · ${esc(m.weights?.v === 'abiertos' ? 'abiertos' : m.weights?.v === 'cerrados' ? 'cerrados' : 'pesos sin datos')} · ${esc(precio(m))}</span></span><span class="p-val">${esc(num(ii(m)))}</span></li>`).join('\n')}
</ol>
</div>`;
}

/* Distancia cerrado − abierto en el índice de AA: la de data/indicadores.json o, si falta, la de los líderes del catálogo. */
export function brecha(ind, catalog) {
  const g = ind?.ind?.aa?.gapClosedOpen;
  if (g?.v != null && g.closed?.model && g.open?.model) return { v: g.v, version: g.version || catalog?.aaIndexVersion || null, asOf: g.asOf || null, closed: { name: g.closed.model, org: g.closed.org, ii: g.closed.ii }, open: { name: g.open.model, org: g.open.org, ii: g.open.ii } };
  const r = ranking(catalog), c = r.find(m => m.weights?.v === 'cerrados'), o = r.find(m => m.weights?.v === 'abiertos');
  if (!c || !o) return null;
  return { v: Math.round((ii(c) - ii(o)) * 10) / 10, version: catalog.aaIndexVersion || null, asOf: catalog.generated?.slice(0, 10) || null, closed: { name: c.name, org: c.lab?.name, ii: ii(c) }, open: { name: o.name, org: o.lab?.name, ii: ii(o) } };
}

const distES = g => g.v > 0 ? `${num(g.v)} pts por debajo` : g.v < 0 ? `${num(-g.v)} pts por encima` : 'empatado';
const distEN = g => g.v > 0 ? `${num(g.v, 'en')} pts behind` : g.v < 0 ? `${num(-g.v, 'en')} pts ahead` : 'level';

function brechaHTML(g) {
  if (!g) return '';
  return `<p class="note"><b>Distancia cerrado − abierto: ${esc(num(Math.abs(g.v)))} pts</b> del índice de inteligencia de Artificial Analysis${g.version ? ` v${esc(g.version)}` : ''}${g.asOf ? ` (${esc(fecha(g.asOf))})` : ''}. El mejor abierto, ${esc(g.open.name)} (${esc(g.open.org || '')}, ${esc(num(g.open.ii))}), queda ${esc(distES(g))} del mejor cerrado, ${esc(g.closed.name)} (${esc(g.closed.org || '')}, ${esc(num(g.closed.ii))}). No equivale a meses de retraso.</p>`;
}

export function bloque({ changes, catalog, ind }) {
  const d = { catalog, ind, changes, byId: new Map((catalog?.models || []).map(m => [m.id, m])) };
  const n = noticias(changes);
  const g = brecha(ind, catalog);
  const lede = n.p
    ? `Parte del ${esc(fecha(n.p.fecha))}: hasta tres noticias de la última recogida, con una regla fija.`
    : `Últimos ${esc(changes?.window || 7)} días.`;
  const recogida = catalog?.generated ? ` Recogida: ${esc(LC.dateTime('es', catalog.generated))}.` : '';
  return `<div class="prerender-hoy" id="hoy-prerender" lang="es" data-fecha="${esc(n.p?.fecha || '')}">
<p class="lede">${lede}${recogida} <a href="data/parte.xml">RSS</a></p>
${parteHTML(d, n)}
${podioHTML(catalog)}
${brechaHTML(g)}
<p class="note">Índice, puestos y distancia: ${AA_LINK}, publicados con su permiso. Precios: <a href="https://openrouter.ai/models" target="_blank" rel="noopener">OpenRouter</a>. Versión estática del parte; con JavaScript se carga la portada interactiva.</p>
</div>`;
}

/* Síntesis del parte para las descripciones: piezas en orden de prioridad, cada una sólo si cabe en los dos idiomas
   (así las cifras de la española y la inglesa son las mismas). Nunca se corta un titular a medias. */
export function descripciones({ changes, catalog, ind }) {
  const n = noticias(changes);
  const g = brecha(ind, catalog);
  if (!n.p && !g) return { ...DESC_FIJA };
  const head = n.p
    ? { es: `Parte del ${fecha(n.p.fecha)}:`, en: `Daily Briefing, ${fecha(n.p.fecha, 'en')}:` }
    : { es: 'MOLOCH.SH:', en: 'MOLOCH.SH:' };
  const piezas = [];
  const tits = (n.top.length ? n.top : []).map(it => ({ es: txt(it, 'titular') || txt(it, 'what'), en: txt(it, 'titular', 'en') || txt(it, 'what', 'en') })).filter(x => x.es && x.en);
  if (n.p && !n.top.length) piezas.push({ es: 'sin cambios significativos.', en: 'no significant changes.' });
  if (tits[0]) piezas.push({ es: `${tits[0].es}.`, en: `${tits[0].en}.` });
  if (g) piezas.push({
    es: `Líder AA: ${g.closed.name} (${num(g.closed.ii)}); mejor abierto: ${g.open.name} (${num(g.open.ii)}), ${distES(g)}.`,
    en: `AA leader: ${g.closed.name} (${num(g.closed.ii, 'en')}); best open: ${g.open.name} (${num(g.open.ii, 'en')}), ${distEN(g)}.`
  });
  for (const t of tits.slice(1)) piezas.push({ es: `${t.es}.`, en: `${t.en}.` });
  const out = { es: head.es, en: head.en };
  for (const p of piezas) {
    const es = `${out.es} ${p.es}`, en = `${out.en} ${p.en}`;
    if (es.length <= MAX_DESC && en.length <= MAX_DESC) { out.es = es; out.en = en; }
  }
  return out.es === head.es ? { ...DESC_FIJA } : out;
}

const metaRe = attr => new RegExp(`<meta ${attr}[^>]*>`, 'g');
function setMeta(html, attr, tag) {
  const re = metaRe(attr);
  const hits = html.match(re) || [];
  if (hits.length > 1) throw new Error(`index.html: más de un <meta ${attr}>`);
  return hits.length ? html.replace(re, () => tag) : html;
}

/* index.html con el bloque y las descripciones del día. Pura: mismo HTML y mismos datos, mismo resultado. */
export function prerender(html, data) {
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < 0 || b < a || html.indexOf(START, a + 1) >= 0 || html.indexOf(END, b + 1) >= 0) throw new Error('index.html: faltan los marcadores PRERENDER:HOY (o están repetidos o desordenados)');
  let out = `${html.slice(0, a + START.length)}\n${bloque(data)}\n${html.slice(b)}`;
  const desc = descripciones(data);
  out = setMeta(out, 'name="description"', `<meta name="description" content="${esc(desc.es)}" data-en-content="${esc(desc.en)}">`);
  out = setMeta(out, 'property="og:description"', `<meta property="og:description" content="${esc(desc.es)}">`);
  out = setMeta(out, 'name="twitter:description"', `<meta name="twitter:description" content="${esc(desc.es)}">`);
  return out;
}

export function main(root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const read = f => JSON.parse(readFileSync(path.join(root, f), 'utf8'));
  const opt = f => { try { return read(f); } catch { return null; } };
  const file = path.join(root, 'index.html');
  const html = readFileSync(file, 'utf8');
  const out = prerender(html, { catalog: read('data/catalog.json'), changes: opt('data/changes.json'), ind: opt('data/indicadores.json') });
  if (out === html) { console.log('Portada pre-renderizada: sin cambios.'); return false; }
  writeFileSync(file, out);
  console.log('Portada pre-renderizada: index.html actualizado.');
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
