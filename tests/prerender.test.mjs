/* Portada estática de «Hoy» (scripts/prerender-hoy.mjs): node --test tests/*.test.mjs
   Inyección entre marcadores con parte normal y sin cambios significativos, escape HTML, descripciones e idempotencia. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { prerender, descripciones, bloque, main, START, END, MAX_DESC, DESC_FIJA } from '../scripts/prerender-hoy.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const HTML = `<!doctype html>
<html lang="es"><head>
<meta name="description" data-t-attr="content" content="vieja">
<meta property="og:description" content="vieja">
<meta name="twitter:description" content="vieja">
</head><body><section id="view-hoy">
<div class="view-head"><h1>Qué ha cambiado</h1></div>
${START}
${END}
<div class="news" id="hoy-news"></div>
</section></body></html>
`;
const f = (v, src = 'aa') => ({ v, src, url: 'https://artificialanalysis.ai', asOf: '2026-12-30', got: '2026-12-30T03:53:55Z' });
const model = (id, name, lab, w, iiv, pin, pout) => ({
  id, name, identity: 'confirmada', lab: { id: id.split('/')[0], name: lab }, weights: { v: w },
  aa: { intelligence: f(iiv) }, price: { basis: 'laboratorio', provider: lab, in: f(pin, 'openrouter'), out: f(pout, 'openrouter') }
});
const catalog = () => ({
  generated: '2026-12-30T03:53:55Z', aaIndexVersion: '5.1',
  models: [
    model('anthropic/claude-opus-5.6', 'Claude Opus 5.6', 'Anthropic', 'cerrados', 65, 4, 20),
    model('openai/gpt-6.3-astra', 'GPT-6.3 Astra', 'OpenAI', 'cerrados', 61, 8, 40),
    model('moonshotai/kimi-k3.1-pro', 'Kimi K3.1 Pro', 'Moonshot AI', 'abiertos', 43, 0.6, 2.5),
    model('qwen/qwen4-max', 'Qwen4 Max', 'Qwen', 'abiertos', 41, 1.2, 6),
    model('google/gemini-4-neon', 'Gemini 4 Neon', 'Google', 'cerrados', 59, 1.5, 7.5),
    model('x-ai/grok-6', 'Grok 6', 'xAI', 'cerrados', 30, 3, 15)
  ]
});
const ind = () => ({ ind: { aa: { gapClosedOpen: { ...f(22), version: '5.1', signed: true,
  closed: { model: 'Claude Opus 5.6', org: 'Anthropic', ii: 65, id: 'anthropic/claude-opus-5.6' },
  open: { model: 'Kimi K3.1 Pro', org: 'Moonshot AI', ii: 43, id: 'moonshotai/kimi-k3.1-pro' } } } } });
const noticia = (over = {}) => ({
  kind: 'nuevo', key: 'nuevo|openai/gpt-6.3-astra', detected: '2026-12-30', date: '2026-12-30', published: null,
  src: { name: 'OpenRouter', url: 'https://openrouter.ai/openai/gpt-6.3-astra' },
  what: 'OpenAI publica GPT-6.3 Astra en OpenRouter.', titular: 'GPT-6.3 Astra entra en el puesto 3 del índice de AA',
  consecuencia: 'Queda a 4 puntos del líder cerrado.', ficha: '#modelos/openai/gpt-6.3-astra',
  importancia: { tier: 3, w: 80, porque: 'un modelo nuevo entra en el top 20 del índice de AA' },
  i18n: { en: { what: 'OpenAI releases GPT-6.3 Astra on OpenRouter.', titular: 'GPT-6.3 Astra enters 3rd place on the AA index', consecuencia: 'It sits 4 points behind the closed leader.', porque: 'a new model enters the AA index top 20' } },
  ...over
});
const conParte = () => ({ window: 7, since: '2026-12-24', parte: { fecha: '2026-12-30', noticias: ['nuevo|openai/gpt-6.3-astra'], ultima: null, reglas: [] }, items: [noticia()] });
const sinCambios = () => ({ window: 7, since: '2026-12-24', parte: { fecha: '2026-12-30', noticias: [], ultima: { key: 'x', fecha: '2026-12-20', titular: 'Último titular', ficha: '#carrera' }, reglas: [] },
  items: [{ kind: 'precio', key: 'precio|menor', detected: '2026-12-30', date: '2026-12-30', what: 'Cambio menor de precio.', src: { name: 'OpenRouter', url: 'https://openrouter.ai' } }] });
const between = html => html.slice(html.indexOf(START) + START.length, html.indexOf(END));
const metas = html => ({
  desc: /<meta name="description" content="([^"]*)" data-en-content="([^"]*)">/.exec(html),
  og: /<meta property="og:description" content="([^"]*)">/.exec(html)?.[1],
  tw: /<meta name="twitter:description" content="([^"]*)">/.exec(html)?.[1]
});

test('parte normal: el bloque va entre los marcadores, con titular, consecuencia, fuente, podio y distancia', () => {
  const out = prerender(HTML, { changes: conParte(), catalog: catalog(), ind: ind() });
  const b = between(out);
  assert.match(b, /^\n<div class="prerender-hoy" id="hoy-prerender" lang="es" data-fecha="2026-12-30">/);
  assert.match(b, /Parte del 30 dic 2026/);
  assert.match(b, /<div class="news n-1">/);
  assert.match(b, /<h3><a href="#modelos\/openai\/gpt-6\.3-astra">GPT-6\.3 Astra entra en el puesto 3 del índice de AA<\/a><\/h3>/);
  assert.match(b, /<span class="lbl">Qué cambia<\/span>Queda a 4 puntos del líder cerrado\./);
  assert.match(b, /Fuente: <a href="https:\/\/openrouter\.ai\/openai\/gpt-6\.3-astra" target="_blank" rel="noopener">OpenRouter<\/a>/);
  assert.match(b, /índice de <a href="https:\/\/artificialanalysis\.ai"[^>]*>Artificial Analysis<\/a>, publicado con su permiso/, 'texto que cita AA con otra fuente: crédito a AA');
  const podio = [...b.matchAll(/<li class="(open|closed) is-(podium|rest) rank-(\d)">/g)];
  assert.equal(podio.length, 5);
  assert.match(b, /rank-1">[\s\S]*?Claude Opus 5\.6[\s\S]*?4,00 \$ \/ 20,0 \$ por millón de tokens \(entrada \/ salida\), precio de Anthropic[\s\S]*?<span class="p-val">65<\/span>/);
  assert.ok(!/Grok 6/.test(b), 'sólo los cinco primeros');
  assert.match(b, /Distancia cerrado − abierto: 22 pts<\/b>[\s\S]*Kimi K3\.1 Pro \(Moonshot AI, 43\), queda 22 pts por debajo/);
  // Fuera de los marcadores no se toca nada salvo las descripciones.
  assert.equal(out.slice(out.indexOf(END)), HTML.slice(HTML.indexOf(END)));
  assert.ok(!/id="hoy-kpis"/.test(b), 'no imita los contenedores que comprueba la prueba de humo');
});

test('sin cambios significativos: aviso, cambios menores y última noticia', () => {
  const b = between(prerender(HTML, { changes: sinCambios(), catalog: catalog(), ind: ind() }));
  assert.match(b, /<div class="news n-0"><div class="empty"><b>Sin cambios significativos en la recogida del 30 dic 2026\.<\/b> 1 cambio menor en el registro de la recogida\. La última noticia fue del 20 dic 2026: <a href="#carrera">Último titular<\/a>\.<\/div><\/div>/);
  assert.ok(!/news-card/.test(b));
  assert.match(b, /class="podio"/, 'el podio sale igual');
});

test('sin cambios hoy pero con noticias recientes: aviso y última portada vigente', () => {
  const ch = sinCambios();
  ch.items.push(noticia({ detected: '2026-12-28', date: '2026-12-28' }));
  const b = between(prerender(HTML, { changes: ch, catalog: catalog(), ind: ind() }));
  assert.match(b, /<div class="news n-1 is-vigente">\n<div class="parte-status" role="status">[\s\S]*Sin novedades hoy[\s\S]*Sin cambios significativos en la recogida del 30 dic 2026\.[\s\S]*Se muestra la última portada vigente\./);
  assert.match(b, /<article class="news-card k-nuevo is-vigente">/);
  const d = descripciones({ changes: ch, catalog: catalog(), ind: ind() });
  assert.match(d.es, /^Parte del 30 dic 2026: sin cambios significativos\. Líder AA: /);
  assert.match(d.en, /^Daily Briefing, 30 Dec 2026: no significant changes\. AA leader: /);
});

test('escape HTML: textos y nombres de los datos no inyectan marcado y los enlaces peligrosos no se enlazan', () => {
  const ch = conParte();
  Object.assign(ch.items[0], {
    titular: '<script>alert(1)</script> & "co"', what: '<img src=x onerror=alert(1)>', consecuencia: "O'Brien <b>",
    ficha: 'javascript:alert(1)', src: { name: '<i>Fuente</i>', url: 'javascript:alert(2)' }
  });
  ch.items[0].i18n.en.titular = '<script>x</script>';
  const cat = catalog();
  cat.models[0].name = 'Opus <svg onload=alert(1)>';
  cat.models[0].lab.name = 'Anthropic "x"';
  const i = ind(); i.ind.aa.gapClosedOpen.closed.model = '</p><script>y</script>';
  const out = prerender(HTML, { changes: ch, catalog: cat, ind: i });
  const b = between(out);
  assert.ok(!/<script|<img src=x|<svg onload|<i>Fuente|Brien <b>/.test(b), 'ningún marcado de los datos pasa sin escapar');
  assert.ok(!/javascript:/i.test(b), 'ni enlaces javascript:');
  assert.match(b, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;co&quot;/);
  assert.match(b, /O&#39;Brien &lt;b&gt;/);
  assert.match(b, /Fuente: &lt;i&gt;Fuente&lt;\/i&gt;/);
  const m = metas(out);
  assert.ok(m.desc && !/<|>/.test(m.desc[1] + m.desc[2] + m.og + m.tw), 'las descripciones van escapadas en el atributo');
});

test('descripciones: síntesis del parte, acotada, con las mismas cifras en inglés, en las tres metas', () => {
  const data = { changes: conParte(), catalog: catalog(), ind: ind() };
  const out = prerender(HTML, data);
  const m = metas(out);
  assert.ok(m.desc, 'description con content y data-en-content, sin data-t-attr');
  assert.ok(!/data-t-attr/.test(/<meta name="description"[^>]*>/.exec(out)[0]));
  const d = descripciones(data);
  assert.equal(d.es, 'Parte del 30 dic 2026: GPT-6.3 Astra entra en el puesto 3 del índice de AA. Líder AA: Claude Opus 5.6 (65); mejor abierto: Kimi K3.1 Pro (43), 22 pts por debajo.');
  assert.equal(d.en, 'Daily Briefing, 30 Dec 2026: GPT-6.3 Astra enters 3rd place on the AA index. AA leader: Claude Opus 5.6 (65); best open: Kimi K3.1 Pro (43), 22 pts behind.');
  assert.ok(d.es.length <= MAX_DESC && d.en.length <= MAX_DESC);
  assert.equal(m.og, m.desc[1]); assert.equal(m.tw, m.desc[1]);
  // Un titular demasiado largo no se corta: se deja fuera.
  const ch = conParte(); ch.items[0].titular = 'x'.repeat(200);
  const d2 = descripciones({ ...data, changes: ch });
  assert.ok(!/x{20}/.test(d2.es) && d2.es.length <= MAX_DESC && /Líder AA/.test(d2.es));
  // Sin datos con los que redactar: la descripción de siempre.
  assert.deepEqual(descripciones({ changes: null, catalog: { models: [] }, ind: null }), DESC_FIJA);
});

test('idempotencia: dos pasadas con los mismos datos dejan el HTML igual byte a byte', () => {
  const data = { changes: conParte(), catalog: catalog(), ind: ind() };
  const one = prerender(HTML, data), two = prerender(one, data);
  assert.equal(two, one);
  assert.equal(prerender(prerender(HTML, { ...data, changes: sinCambios() }), data), one, 'cambiar de parte reemplaza el bloque, no lo acumula');
  assert.equal(one.split(START).length, 2); assert.equal(one.split('id="hoy-prerender"').length, 2);
});

test('marcadores ausentes o repetidos: error claro, sin escribir nada', () => {
  const data = { changes: conParte(), catalog: catalog(), ind: ind() };
  assert.throws(() => prerender(HTML.replace(START, ''), data), /marcadores/);
  assert.throws(() => prerender(HTML.replace(END, `${END}\n${END}`), data), /marcadores/);
});

test('index.html real: ya pre-renderizado con los datos publicados e idempotente sobre una copia', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'moloch-prerender-'));
  try {
    mkdirSync(path.join(dir, 'data'));
    for (const f of ['catalog.json', 'changes.json', 'indicadores.json']) cpSync(path.join(ROOT, 'data', f), path.join(dir, 'data', f));
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    writeFileSync(path.join(dir, 'index.html'), html);
    main(dir);
    const once = readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.equal(main(dir), false, 'la segunda pasada no cambia nada');
    assert.equal(readFileSync(path.join(dir, 'index.html'), 'utf8'), once);
    assert.match(once, /id="hoy-prerender"/);
    assert.equal(bloque({ changes: JSON.parse(readFileSync(path.join(dir, 'data/changes.json'))), catalog: JSON.parse(readFileSync(path.join(dir, 'data/catalog.json'))), ind: JSON.parse(readFileSync(path.join(dir, 'data/indicadores.json'))) }), between(once).trim());
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
