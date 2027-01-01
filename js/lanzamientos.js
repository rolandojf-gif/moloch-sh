/* Hitos fechados de disponibilidad, con el historial y la evidencia de cada modelo. */
import { t, tn, tr, L } from './i18n.js';
import { esc, fact, src, weightsTag, provLine, fmtDate, dateFmt, num, usdShort, pricePair, paidPair, priceFact, ctxShort, ii, eci, aaConfig, aaIndexName, priceBasis, aaPrice, sinApiTag } from './fmt.js';
import { logo } from './logos.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const state = { kind: 'all', weights: 'all', days: 30 };
const opened = new Set();
const DAY_MS = 86400e3;
const asDate = d => new Date(`${d}T00:00:00Z`);
const day = d => d.toISOString().slice(0, 10);
const shift = (d, n) => day(new Date(asDate(d).getTime() + n * DAY_MS));
const weekOf = d => shift(d, -((asDate(d).getUTCDay() + 6) % 7));
const byDate = (a, b) => b.date.localeCompare(a.date);
const time = (d, short = false) => `<time datetime="${esc(d)}">${short ? dateFmt({ day: 'numeric', month: 'short' }).format(asDate(d)) : fmtDate(d)}</time>`;

const TYPES = {
  anuncio: { group: 'news', label: () => t('Anuncio') },
  publicacion: { group: 'news', label: () => t('Publicación según Epoch AI') },
  preview: { group: 'other', label: () => t('Acceso restringido') },
  producto: { group: 'other', label: () => t('Solo en productos del laboratorio') },
  sinapi: { group: 'other', label: () => t('Puntuado por AA fuera de OpenRouter') },
  openrouter: { group: 'api', label: () => t('Alta en OpenRouter'), action: () => t('Usar en OpenRouter') },
  api: { group: 'api', label: () => t('API del laboratorio'), action: () => t('Ver API del laboratorio') },
  pesos: { group: 'weights', label: () => t('Pesos descargables'), action: () => t('Descargar pesos') }
};

function curatedStage(e) {
  return { date: e.date, type: e.type, source: { name: e.fuente || 'Fuente', url: e.url, asOf: e.date, got: e.consulta },
    note: e.nota, delta: e.delta, search: e.verificacion === 'buscador' };
}

function stagesOf(m, curated) {
  const stages = new Map();
  for (const e of curated) {
    const prior = stages.get(e.type);
    if (!prior || e.date < prior.date) stages.set(e.type, e);
  }
  const fromFact = (type, f) => {
    if (f?.v && !stages.has(type)) stages.set(type, { type, date: f.v.slice(0, 10), source: f });
  };
  if (!stages.has('anuncio')) fromFact('publicacion', m.epochPub);
  fromFact('openrouter', m.orCreated);
  if (m.weights.v === 'abiertos' && !m.weights.announced) fromFact('pesos', m.hfCreated);
  const seen = m.aaOnly || m.preApi;
  if (seen?.since) stages.set('sinapi', { type: 'sinapi', date: seen.since, source: m.aaOnly || { url: m.aa?.url, name: 'Artificial Analysis' } });
  return [...stages.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function collectMilestones(catalog, date) {
  const byModel = new Map();
  const milestones = [];
  const ids = new Set(catalog.models.map(m => m.id));
  for (const e of catalog.curatedEvents || []) {
    if (!Object.hasOwn(TYPES, e.type) || e.date > date) continue;
    if (!ids.has(e.model)) {
      const name = e.title || e.model?.split('/').pop();
      if (name) milestones.push({ ...curatedStage(e), key: `event/${e.model || name}/${e.type}/${e.date}`, name });
    } else {
      if (!byModel.has(e.model)) byModel.set(e.model, []);
      byModel.get(e.model).push(curatedStage(e));
    }
  }
  for (const model of catalog.models) {
    const stages = stagesOf(model, byModel.get(model.id) || []).filter(s => s.date <= date);
    for (const s of stages) {
      // La fecha de Epoch sigue en la ficha si coincide con un hito de acceso documentado.
      if (s.type === 'publicacion' && stages.some(other => other.date === s.date && TYPES[other.type].action)) continue;
      milestones.push({ ...s, key: `${model.id}/${s.type}`, model, stages, name: model.name });
    }
  }
  return milestones.sort(byDate);
}

function stageLink(s, context = '') {
  const action = TYPES[s.type].action;
  return action && s.source.url
    ? `<a href="${esc(s.source.url)}" target="_blank" rel="noopener"><span>${action()} <span class="ln-external" aria-hidden="true"></span></span>${context}</a>`
    : '';
}

const FEATURE_DAYS = 14;
const FEATURE_FALLBACK_DAYS = 30;
const WEIGHTS_BONUS = 4;
const AGE_DECAY = 1.5;

const SECONDARY_LABELS = {
  open: () => t('Mejor abierto reciente'),
  weights: () => t('Últimos pesos descargables'),
  next: () => t('Otro estreno destacado')
};

/* Hito con el que ya se puede usar el modelo (OpenRouter, API del laboratorio, pesos): el único que puede ser protagonista. */
const usable = s => !!TYPES[s.type]?.action;
/* Modelo que AA ya puntúa y aún no está en OpenRouter: puede ocupar un destacado secundario, con su marca y el enlace a AA. */
const early = s => s.type === 'sinapi' && !!s.model?.aaOnly;

export function selectSpotlight(milestones, date) {
  const recent = milestones.filter(s => s.date <= date && s.date >= shift(date, 1 - FEATURE_FALLBACK_DAYS)
    && s.model?.identity === 'confirmada' && (usable(s) || early(s)) && s.source?.url && !s.source.stale);
  if (!recent.some(usable)) return null;
  const fresh = recent.filter(s => s.date >= shift(date, 1 - FEATURE_DAYS));
  const pool = fresh.some(usable) ? fresh : recent;
  const hasAA = pool.some(s => ii(s.model) !== null);
  const hasECI = !hasAA && pool.some(s => eci(s.model) !== null);
  const score = s => {
    const age = Math.max(0, (asDate(date) - asDate(s.date)) / DAY_MS);
    const bonus = s.type === 'pesos' ? WEIGHTS_BONUS : 0;
    if (hasAA) {
      const v = ii(s.model);
      return v !== null ? v + bonus - age * AGE_DECAY : -1e6 - age;
    }
    if (hasECI) {
      const v = eci(s.model);
      return v !== null ? v + bonus - age * AGE_DECAY : -1e6 - age;
    }
    return bonus - age * AGE_DECAY;
  };
  const ordered = [...pool].sort((a, b) => score(b) - score(a) || b.date.localeCompare(a.date)
    || (b.type === 'pesos') - (a.type === 'pesos'));
  const main = ordered.find(usable);
  const seen = new Set([main.model.id]);
  const secondary = [];
  const take = (reason, list) => {
    const pick = list.find(s => !seen.has(s.model.id));
    if (!pick) return;
    seen.add(pick.model.id);
    secondary.push({ ...pick, reason });
  };

  // Secundario 1: mejor modelo reciente de pesos abiertos (si el protagonista no lo es ya o hay otro puntero).
  const openBest = [...pool]
    .filter(s => s.model.weights?.v === 'abiertos')
    .sort((a, b) => (ii(b.model) ?? -1) - (ii(a.model) ?? -1) || (b.type === 'pesos') - (a.type === 'pesos') || b.date.localeCompare(a.date));
  take('open', openBest);

  // Secundario 2: últimos pesos descargables si aún no aparece ninguno con descarga directa.
  if (main.type !== 'pesos' && !secondary.some(s => s.type === 'pesos')) {
    const weightsLatest = [...pool].filter(s => s.type === 'pesos').sort((a, b) => b.date.localeCompare(a.date) || score(b) - score(a));
    take('weights', weightsLatest);
  }

  // Relleno hasta 2 secundarios por relevancia, priorizando distinto laboratorio.
  while (secondary.length < 2) {
    const labs = new Set([main.model.lab?.name, ...secondary.map(s => s.model.lab?.name)]);
    const before = secondary.length;
    take('next', ordered.filter(s => !labs.has(s.model.lab?.name)));
    if (secondary.length === before) take('next', ordered);
    if (secondary.length === before) break;
  }

  return { main, secondary, poolSize: pool.filter(usable).length, windowDays: pool === fresh ? FEATURE_DAYS : FEATURE_FALLBACK_DAYS };
}

export function selectFeatured(milestones, date) {
  return selectSpotlight(milestones, date)?.main || null;
}

function aaBoard(models, version) {
  if (!models?.length) return [];
  const confirmed = models.filter(m => m.identity === 'confirmada' && ii(m) !== null && (!version || m.aa?.version === version));
  return confirmed.sort((a, b) => ii(b) - ii(a) || (b.orCreated?.v || '').localeCompare(a.orCreated?.v || ''));
}

function competitionRank(model, board) {
  const score = ii(model);
  if (score === null || !board.length) return null;
  return board.filter(m => ii(m) > score).length + 1;
}

function modelChips(model, { rank = null, showEci = false } = {}) {
  if (!model) return [];
  const chips = [];
  if (ii(model) !== null) {
    const label = rank ? `${num(ii(model))} AA · #${num(rank, 0)}` : `${num(ii(model))} AA`;
    chips.push(`<span class="ln-chip is-aa">${label}</span>`);
  } else if (showEci && eci(model) !== null) {
    chips.push(`<span class="ln-chip is-aa">${num(eci(model))} ECI</span>`);
  }
  const ctx = ctxShort(model.ctx?.v);
  if (ctx) chips.push(`<span class="ln-chip is-ctx" title="${t('Ventana de contexto')}">${ctx} ctx</span>`);
  const pair = paidPair(model) || null;
  if (pair) chips.push(`<span class="ln-chip" title="${t('Precio entrada / salida por millón de tokens')}">${pair}</span>`);
  if (model.weights.v === 'abiertos') chips.push(`<span class="ln-chip is-open">${model.weights.announced ? t('abiertos · anunciados') : t('abiertos')}</span>`);
  return chips;
}

function editorialPitch(featured, board, access) {
  const { model, type } = featured;
  const score = ii(model);
  const rank = competitionRank(model, board);
  const leader = board[0];
  const second = board[1];
  const openLeader = board.find(m => m.weights.v === 'abiertos');
  const pts = d => tn(d, ['{n} punto', '{n} puntos'], { n: num(d, Number.isInteger(d) ? 0 : 1) });

  if (rank === 1 && second) {
    const gap = Math.round((score - ii(second)) * 10) / 10;
    if (gap > 0) return t('Lidera el índice de Artificial Analysis con {gap} sobre {rival}.', { gap: pts(gap), rival: esc(second.name) });
  }
  if (rank === 2 && leader) {
    const gap = Math.round((ii(leader) - score) * 10) / 10;
    if (gap > 0) return t('A {gap} de {rival}, que lidera el catálogo en inteligencia.', { gap: pts(gap), rival: esc(leader.name) });
  }
  if (openLeader?.id === model.id && leader && leader.id !== model.id) {
    const gap = Math.round((ii(leader) - score) * 10) / 10;
    return t('Mejor modelo abierto del catálogo, a {gap} de {rival}.', { gap: pts(gap), rival: esc(leader.name) });
  }
  if (rank !== null && rank <= 10) {
    return t('Entra en el puesto #{rank} de {total} modelos puntuados en Artificial Analysis.', { rank: num(rank, 0), total: num(board.length, 0) });
  }
  return type === 'pesos'
    ? access.some(s => TYPES[s.type].group === 'api')
      ? t('Puedes probarlo por API o ejecutarlo en tu propia infraestructura.')
      : t('Ya puedes descargar los pesos y ejecutar el modelo en tu propia infraestructura, según su licencia.')
    : type === 'api' ? t('El laboratorio documenta el acceso por su propia API.')
      : t('Ya puedes usar el modelo por API a través de OpenRouter.');
}

function renderRankPanel(model, board, access) {
  const idx = board.findIndex(m => m.id === model.id);
  if (idx < 0 || board.length < 2) {
    return `<ul class="ln-access">${access.map(s => {
      const source = s.source.name ? tr(s.source.name) : s.type === 'pesos' ? 'Hugging Face' : 'OpenRouter';
      return `<li>${stageLink(s, `<span class="ln-access-source">${time(s.date)} · ${esc(source)}</span>`)}</li>`;
    }).join('')}</ul>`;
  }
  const rows = idx <= 3
    ? board.slice(0, 4)
    : [board[0], null, ...board.slice(Math.max(1, idx - 1), Math.min(board.length, idx + 2))];
  const topScore = ii(board[0]) || 1;
  const rival = idx === 0 ? board[1] : board[0];
  return `<div class="ln-rank">
    <div class="ln-rank-head">
      <span>${t('Inteligencia (AA) · {n} modelos puntuados', { n: num(board.length, 0) })}</span>${src(model.aa.intelligence)}
    </div>
    <ol class="ln-rank-list">${rows.map(m => {
      if (!m) return `<li class="ln-rank-gap" aria-hidden="true">···</li>`;
      const r = competitionRank(m, board);
      const isSelf = m.id === model.id;
      const pct = Math.max(8, Math.round((ii(m) / topScore) * 100));
      const price = paidPair(m) || '';
      return `<li><a class="ln-rank-row${isSelf ? ' is-self' : ''}" href="#modelos/${esc(m.id)}" style="--pct:${pct}%">
        <span class="ln-rank-pos">#${num(r, 0)}</span>
        <span class="ln-rank-name">${esc(m.name)}${price ? `<small>${price}</small>` : ''}</span>
        <strong class="ln-rank-score">${num(ii(m))}</strong>
      </a></li>`;
    }).join('')}</ol>
    ${rival ? `<a class="ln-model-link ln-compare-link" href="#modelos/comparar/${esc(model.id)},${esc(rival.id)}">${t('Comparar con {name}', { name: esc(rival.name) })} →</a>` : ''}
  </div>`;
}

function renderFeature(milestones, date, models) {
  const block = $('#ln-feature');
  const spot = selectSpotlight(milestones, date);
  block.hidden = !spot;
  if (!spot) { block.replaceChildren(); return; }
  const { main, secondary, poolSize, windowDays } = spot;
  const { model, stages, type } = main;
  const access = stages.filter(s => TYPES[s.type].action && s.source.url && !s.source.stale);
  const primary = access.find(s => s.type === type) || access[0];
  const extraAccess = access.filter(s => s !== primary);
  const board = aaBoard(models, model.aa?.version);
  const rank = competitionRank(model, board);
  const chips = modelChips(model, { rank, showEci: true });
  const pitch = editorialPitch(main, board, access);
  const isTop = (rank !== null && rank <= 3) || type === 'pesos';

  block.innerHTML = `<div class="ln-feature ln-feature-${TYPES[type].group}${isTop ? ' is-neon' : ''}">
    <div class="ln-feature-main">
      <div class="ln-intro">
        <span class="ln-eyebrow">${TYPES[type].label()} · ${time(main.date)}</span>
        <div class="ln-feature-model">${logo(model, true)}<div><span class="ln-lab">${esc(model.lab.name)}</span>
          <h2 id="ln-feature-title">${esc(model.name)}</h2></div></div>
        <p class="ln-pitch">${pitch}</p>
        ${chips.length ? `<div class="ln-feature-chips">${chips.join('')}</div>` : ''}
        <div class="ln-actions">
          ${primary ? `<a class="ln-cta" href="${esc(primary.source.url)}" target="_blank" rel="noopener"><span>${TYPES[primary.type].action()} <span class="ln-external" aria-hidden="true"></span></span></a>` : ''}
          ${extraAccess.map(s => `<a class="ln-cta ln-cta-alt" href="${esc(s.source.url)}" target="_blank" rel="noopener"><span>${TYPES[s.type].action()} <span class="ln-external" aria-hidden="true"></span></span></a>`).join('')}
          <a class="ln-model-link" href="#modelos/${esc(model.id)}">${t('Ver ficha del modelo')} →</a>
        </div>
      </div>
      ${renderRankPanel(model, board, access)}
    </div>
    ${secondary.length ? `<div class="ln-secondary">${secondary.map(s => {
      const m = s.model;
      const aa = ii(m);
      return `<article class="ln-sec-item">
        <span class="ln-sec-eyebrow">${SECONDARY_LABELS[s.reason]()} · ${time(s.date, true)}</span>
        <div class="ln-sec-head">
          ${logo(m)}
          <div class="ln-sec-title">
            <a class="ln-sec-name" href="#modelos/${esc(m.id)}">${esc(m.name)}</a>
            <small>${esc(m.lab.name)}</small>
          </div>
          ${aa !== null ? `<span class="ln-chip is-aa">${num(aa)} AA</span>` : eci(m) !== null ? `<span class="ln-chip is-aa">${num(eci(m))} ECI</span>` : `<span class="ln-chip is-pending">${t('Pendiente de AA')}</span>`}
        </div>
        ${early(s) ? `<div class="ln-sec-note">${sinApiTag(m).trim()}${aaPrice(m) !== null ? ` <span class="ln-chip" title="${t('Precio combinado por millón de tokens según Artificial Analysis')}">${usdShort(aaPrice(m))} · ${t('según AA')}</span>` : ''}</div>` : ''}
        <div class="ln-sec-foot">${early(s) ? `<a href="${esc(s.source.url)}" target="_blank" rel="noopener"><span>${t('Ver en Artificial Analysis')} <span class="ln-external" aria-hidden="true"></span></span></a>` : stageLink(s)}</div>
      </article>`;
    }).join('')}</div>` : ''}
    <details class="ln-why">
      <summary>${t('¿Por qué este modelo?')}</summary>
      <p>${t('Elegido entre {n} hitos accionables de los últimos {d} días. Combina puntuación en Artificial Analysis, actualidad (−{decay} puntos por día) y un impulso moderado (+{bonus}) para pesos descargables, sin selección manual.', {
        n: num(poolSize, 0), d: num(windowDays, 0), decay: num(AGE_DECAY, 1), bonus: num(WEIGHTS_BONUS, 0)
      })}</p>
    </details>
  </div>`;
}

function previousScoredModel(model, models) {
  const dated = m => m.orCreated?.v || m.aa?.release?.v || '';
  const effort = m => /\(([^)]*)\)\s*$/.exec(m.aa?.name || '')?.[1]?.toLowerCase();
  const date = dated(model);
  const aa = model.aa;
  if (!date || ii(model) === null || !aa.version || model.identity !== 'confirmada') return null;
  return models.filter(m => m.lab.name === model.lab.name && m.identity === 'confirmada'
    && ii(m) !== null && m.aa.version === aa.version && effort(m) === effort(model) && dated(m) && dated(m) < date)
    .sort((a, b) => dated(b).localeCompare(dated(a)) || ii(b) - ii(a))[0];
}

function scoreComparison(model, prev) {
  const delta = Math.round((ii(model) - ii(prev)) * 10) / 10;
  const diff = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${num(Math.abs(delta))}`;
  return `<p>${t('Frente a {name}, del mismo laboratorio', { name: `<a href="#modelos/${esc(prev.id)}">${esc(prev.name)}</a>` })} ·
    <strong>${t('{diff} puntos AA', { diff })}</strong>${src(prev.aa.intelligence)}</p>`;
}

function priceText(model, prev) {
  const price = m => {
    const pair = pricePair(m);
    const basis = priceBasis(m);
    return pair === null ? null : `${pair}${src(priceFact(m))}${basis ? ` (${esc(basis)})` : ''}`;
  };
  const actual = price(model);
  if (actual === null) return '';
  const anterior = prev && price(prev);
  return anterior
    ? t('Precio entrada / salida por millón de tokens: {actual} frente a {anterior}.', { actual, anterior })
    : t('Precio entrada / salida por millón de tokens: {actual}.', { actual });
}

function assessment(model, models) {
  const scores = [];
  if (ii(model) !== null) scores.push(`${fact(model.aa.intelligence, num)} · ${aaIndexName(model.aa.version)}${aaConfig(model) ? ` (${esc(aaConfig(model))})` : ''}`);
  if (eci(model) !== null) scores.push(t('ECI {num}{src} en Epoch AI', { num: num(eci(model)), src: src(model.epoch.eci) }));
  const prev = previousScoredModel(model, models);
  const price = priceText(model, prev);
  const release = model.aa?.release?.v ? model.aa.release : model.epoch?.release;
  return `<div class="ln-assessment">
    <h4>${t('Evaluación independiente')}</h4>
    ${scores.length ? scores.map(score => `<p>${score}</p>`).join('') : `<p>${t('Sin evaluación registrada en Artificial Analysis ni en Epoch AI.')}</p>`}
    ${release?.v ? `<p class="note">${t('Fecha del modelo según {fuente}: {fecha}', {
      fuente: release.src === 'aa' ? 'Artificial Analysis' : 'Epoch AI', fecha: fact(release, fmtDate)
    })}</p>` : ''}
    ${prev ? scoreComparison(model, prev) : ''}
    ${price ? `<p>${price}</p>` : ''}
  </div>`;
}

function stageDetails(s) {
  return `<li>
    <div class="ln-stage-line">${time(s.date)} <strong>${TYPES[s.type].label()}</strong> ${stageLink(s)}</div>
    ${provLine(s.source)}${s.source.stale ? src(s.source) : ''}
    ${s.search ? `<p class="note">${t('fecha comprobada con buscador')}</p>` : ''}
    ${s.note ? `<p>${esc(tr(s.note))}</p>` : ''}
  </li>`;
}

function releaseRow(s, assessments) {
  const { model, stages, type, also = [] } = s;
  const notes = (stages || [s]).filter(x => x.delta);
  const kind = TYPES[type];
  const weights = stages?.find(x => x.type === 'pesos');
  const licence = weights ? `<p>${t('Licencia de los pesos: {licencia}', { licencia: fact(model.license, v => esc(tr(v))) })}</p>` : '';
  const chips = modelChips(model);
  return `<details class="ln-row" data-milestone="${esc(s.key)}" data-group="${kind.group}"${opened.has(s.key) ? ' open' : ''}>
    <summary>
      <span class="ln-date">${time(s.date, true)}</span>
      <span class="ln-model">${logo(model)}<span><strong>${esc(s.name)}</strong>${model ? `<small>${esc(model.lab.name)}</small>` : ''}</span></span>
      <span class="ln-chips">${chips.join('')}</span>
      <span class="ln-stage">${kind.label()}${also.map(x => `<small>${TYPES[x.type].label()} · ${time(x.date, true)}</small>`).join('')}</span>
      <span class="ln-toggle" aria-hidden="true"></span>
    </summary>
    <div class="ln-detail">
      <div class="ln-evidence">
        <h4>${model ? t('Historial de disponibilidad') : t('Detalle del hito')}</h4>
        <ul class="ln-stages">${(stages || [s]).map(stageDetails).join('')}</ul>
        ${licence}
        ${model?.weights.announced && !weights ? `<p>${t('Pesos anunciados, pendientes de descarga.')}${src(model.weights)}</p>` : ''}
        ${model ? `<div class="ln-model-meta">${weightsTag(model)}${model.identity !== 'confirmada' ? `<span class="tag">${t('Identidad sin confirmar')}</span>` : ''}</div>` : ''}
      </div>
      <div class="ln-reading">
        ${model ? assessments.get(model.id) : ''}
        ${notes.map(n => `<div><h4>${t('Según el laboratorio')}</h4><p>${esc(tr(n.delta))}</p>${provLine(n.source)}</div>`).join('')}
        ${model ? `<a class="ln-model-link" href="#modelos/${esc(model.id)}">${t('Ver ficha del modelo')} →</a>` : ''}
      </div>
    </div>
  </details>`;
}

let D, snapshot, milestones;
function renderTimeline() {
  for (const row of $$('#ln-list .ln-row')) {
    if (row.open) opened.add(row.dataset.milestone);
    else opened.delete(row.dataset.milestone);
  }
  const cutoff = state.days ? shift(snapshot, 1 - state.days) : '';
  const period = milestones.filter(s => s.date >= cutoff && (state.weights === 'all' || s.model?.weights.v === state.weights));
  const counts = { all: period.length, api: 0, weights: 0, news: 0, other: 0 };
  for (const s of period) counts[TYPES[s.type].group]++;
  $$('#ln-kinds [data-kind]').forEach(b => {
    const selected = b.dataset.kind === state.kind, count = counts[b.dataset.kind];
    b.querySelector('.ln-count').textContent = num(count, 0);
    b.setAttribute('aria-pressed', String(selected));
  });
  const rows = period.filter(s => state.kind === 'all' || TYPES[s.type].group === state.kind);
  const count = tn(rows.length, ['{n} hito', '{n} hitos'], { n: num(rows.length, 0) });
  $('#ln-status').textContent = t('{count} · Datos hasta el {fecha}', { count, fecha: fmtDate(snapshot) });
  // Varios hitos del mismo modelo en la misma semana van en una sola fila: la del más reciente, con los demás debajo.
  const groups = new Map(), assessments = new Map(), rowOf = new Map();
  for (const s of rows) {
    const week = weekOf(s.date);
    if (!groups.has(week)) groups.set(week, []);
    const same = s.model ? rowOf.get(`${week}|${s.model.id}`) : null;
    if (same) { same.also.push(s); continue; }
    const row = { ...s, also: [] };
    if (s.model) rowOf.set(`${week}|${s.model.id}`, row);
    groups.get(week).push(row);
    if (s.model && !assessments.has(s.model.id)) assessments.set(s.model.id, assessment(s.model, D.catalog.models));
  }
  $('#ln-list').innerHTML = groups.size ? [...groups].map(([week, items]) => `<section class="ln-week">
    <h3>${t('Semana del {fecha}', { fecha: time(week) })}</h3>
    <div class="ln-week-rows">${items.map(s => releaseRow(s, assessments)).join('')}</div>
  </section>`).join('') : `<div class="empty">${t('Ningún hito con estos filtros.')}</div>`;

  const gone = (D.evLog.events || []).filter(e => e.kind === 'retirada' && e.date >= cutoff && e.date <= snapshot).sort(byDate);
  const retired = $('#ln-retired');
  const wasOpen = retired.querySelector('details')?.open;
  retired.hidden = !gone.length;
  retired.innerHTML = gone.length ? `<details class="more"${wasOpen ? ' open' : ''}>
    <summary>${t('Retirados de OpenRouter en el periodo')} · ${num(gone.length, 0)}</summary>
    <ul class="changes">${gone.map(e => `<li>${time(e.date)}<span>${esc(L(e, 'what'))}</span>${provLine(e.src)}</li>`).join('')}</ul></details>` : '';
}

export function renderLanzamientos(d) {
  const first = !D;
  if (D !== d) {
    D = d;
    snapshot = d.catalog.generated.slice(0, 10);
    milestones = collectMilestones(d.catalog, snapshot);
  }
  if (first) init();
  renderFeature(milestones, snapshot, d.catalog.models);
  renderTimeline();
}

function init() {
  $('#ln-weights').addEventListener('change', e => { state.weights = e.target.value; renderTimeline(); });
  $('#ln-range').addEventListener('click', e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    state.days = Number(b.dataset.d);
    $$('#ln-range [data-d]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderTimeline();
  });
  $('#ln-kinds').addEventListener('click', e => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    state.kind = b.dataset.kind;
    renderTimeline();
  });
}
