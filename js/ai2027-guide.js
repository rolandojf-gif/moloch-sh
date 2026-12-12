/* Lectura breve del observatorio. Cada explicación se limita al resultado que la sustenta.
   Si cambia la valoración, se muestra la explicación de la recogida. */
import { t, tr, L } from './i18n.js';
import { esc, fmtDate, num } from './fmt.js';
import { OPEN, valOf } from './valoracion.js';

const stories = {
  horizonte3s: () => ({
    question: t('¿Puede una IA hacer tres semanas de trabajo por su cuenta?'),
    prediction: t('El relato imagina que una IA completa 8 de cada 10 tareas que llevarían unas tres semanas a un experto.'),
    result: 'adelantado', why: t('En programación ya superó el umbral de la prueba que usamos como referencia. Eso aún deja abierta la pregunta para otros trabajos.')
  }),
  h100e40m: () => ({
    question: t('¿Habrá suficientes chips para el salto que imagina AI 2027?'),
    prediction: t('Para comparar chips de distintas generaciones, se usa uno como referencia. La meta mundial equivale a la potencia de 40 millones de chips H100.'),
  }),
  sc2027: () => ({
    question: t('¿Podría una IA superar al mejor programador del mundo?'),
    prediction: t('En el relato, un laboratorio ficticio crea un sistema capaz de hacer el trabajo de su mejor programador en investigación de IA, más rápido y con muchas copias a la vez.'),
    result: OPEN[0], why: t('La clave es lo que ocurre dentro del laboratorio. Una buena nota en una prueba pública solo cuenta parte de la historia.')
  }),
  swe85: () => ({
    question: t('¿Cuántos fallos de software podía arreglar la IA?'),
    prediction: t('El objetivo era resolver el 85 % de los problemas de una colección de errores reales de programación a mediados de 2025.'),
    result: 'retrasado', why: t('Ningún modelo llegó a esa marca a tiempo en las pruebas de Epoch. Para juzgar la predicción importa lo que podía hacer entonces.')
  }),
  mult15: () => ({
    question: t('¿Una semana de investigación cundió como semana y media?'),
    prediction: t('El relato preveía que, con ayuda de la IA, un laboratorio mejoraría sus algoritmos un 50 % más rápido.'),
    result: OPEN[1], why: t('Sabemos cuánto tiempo ahorran algunos programadores. Nos falta medir cuánto avanza el laboratorio entero gracias a ello.')
  }),
  mult19: () => ({
    question: t('¿Puede la IA casi duplicar el ritmo de los descubrimientos?'),
    prediction: t('La apuesta es que el laboratorio líder avance 1,9 veces más rápido al investigar nueva IA con ayuda de la propia IA.'),
    result: OPEN[0], why: t('Haría falta comparar el progreso del mismo equipo con y sin ayuda de la IA.')
  }),
  flop27: () => ({
    question: t('¿Entrenar una IA ya exigía 50 veces el cálculo de GPT-4?'),
    prediction: t('El escenario situaba el entrenamiento de su modelo público de finales de 2025 en esa escala. Se cuenta el número de operaciones matemáticas.'),
    result: OPEN[1], why: t('Los laboratorios mantienen en privado el coste en operaciones de sus modelos más avanzados. Solo hay estimaciones.')
  }),
  potencia2026: () => ({
    question: t('¿Cuánta electricidad necesitará la IA a la vez?'),
    prediction: t('En su momento de mayor demanda, el escenario calcula que la IA necesitará 38 gigavatios en todo el mundo. Es una medida de potencia instantánea.'),
    result: OPEN[0], why: t('El reto es separar lo que consume la IA del resto de servicios que comparten los centros de datos.')
  }),
  ingresos2025: () => ({
    question: t('¿El negocio de la IA creció más rápido de lo previsto?'),
    prediction: t('La meta era acabar 2025 a un ritmo de ventas que, mantenido un año, sumaría 18.000 millones de dólares.'),
    result: 'adelantado', why: t('OpenAI superó ese ritmo. Para calcularlo se toma la velocidad de ventas al cierre del año, aunque al principio vendiera mucho menos.')
  }),
  valoracion500: () => ({
    question: t('¿Cuándo llegó OpenAI a valer medio billón de dólares?'),
    prediction: t('El relato esperaba que el laboratorio más valioso llegara a 500.000 millones de dólares a mediados de 2025.'),
    result: 'retrasado', why: t('OpenAI llegó en octubre de 2025. Acertar la cifra y acertar la fecha son dos cosas distintas.')
  }),
  ingresos2026: () => ({
    question: t('¿Bastarán las ventas para pagar las máquinas?'),
    prediction: t('Para 2026 el relato calcula que el laboratorio líder ingresará 35.000 millones de dólares y gastará 40.000 millones en capacidad de cálculo.'),
    result: OPEN[0], why: t('Aquí cuentan las ventas de todo el año. Extrapolar un buen mes puede dar una cifra muy distinta.')
  }),
  lider55: () => ({
    question: t('¿Qué precio le pondrán los inversores al líder?'),
    prediction: t('El relato combina dos metas para 2026. Una valoración de 2,5 billones de dólares y un ritmo de ventas de 55.000 millones al año.'),
    result: OPEN[0], why: t('Podemos seguir las ventas. Para comprobar la segunda parte del negocio también hace falta una valoración pública.')
  }),
  rivales39: () => ({
    question: t('¿Cuánta ventaja tenía el líder de la IA?'),
    prediction: t('El escenario situaba a los rivales entre 3 y 9 meses por detrás. Para compararlos miramos cuándo alcanzó el líder el nivel de su perseguidor.'),
    result: 'adelantado', why: t('Los rivales estaban más cerca de lo esperado. Aquí quienes avanzaron más rápido fueron los perseguidores.')
  }),
  abiertoAgent0: () => ({
    question: t('¿Alcanzó un modelo descargable al mejor modelo cerrado de 2025?'),
    prediction: t('La idea era poder descargar en abril de 2026 un modelo tan capaz como el líder privado de diciembre de 2025.'),
    result: 'retrasado', why: t('El mejor modelo con pesos públicos seguía por debajo del umbral de empate en el índice de Epoch.')
  }),
  deepcent6: () => ({
    question: t('¿Iba China medio año por detrás de EE. UU.?'),
    prediction: t('El relato hacía dos apuestas sobre China. Sus modelos irían unos seis meses por detrás y el país tendría el 12 % de la capacidad de cálculo mundial.'),
    result: 'compatible', why: t('La distancia entre modelos encajó en el margen previsto. La cuota de capacidad de cálculo sigue sin comprobarse.')
  }),
  chinaCentraliza: () => ({
    question: t('¿Concentró China su investigación en un solo proyecto?'),
    prediction: t('En el escenario, un consorcio reúne casi la mitad de la capacidad de cálculo del país.'),
    result: OPEN[1], why: t('Faltan datos públicos sobre cómo se reparte esa capacidad entre organizaciones.')
  }),
  sl3: () => ({
    question: t('¿Sabemos cómo de protegidos están los grandes laboratorios?'),
    prediction: t('El relato fijaba un nivel concreto de seguridad para el laboratorio líder en agosto de 2026.'),
    result: OPEN[1], why: t('No hay auditorías públicas que permitan comprobar si se alcanzó ese nivel.')
  }),
  roboAgent2: () => ({
    question: t('¿Podría un país hacerse con la IA de su rival?'),
    prediction: t('En el relato, China obtiene una copia de un modelo privado estadounidense. Los pesos son los números que el modelo aprende durante su entrenamiento.'),
    result: OPEN[0], why: t('Para comprobarlo harían falta pruebas públicas de un incidente real comparable.')
  }),
  tratado: () => ({
    question: t('¿Llegarán las potencias a un acuerdo sobre IA?'),
    prediction: t('El relato imagina negociaciones que terminan sin un tratado de control de armas de IA en agosto de 2027.'),
    result: OPEN[0], why: t('La pregunta es si llegan a firmar un tratado. Sentarse a negociar sería solo el primer paso.')
  }),
};

const groups = [
  ['adelantado', '▲', () => t('Por delante')],
  ['compatible', '●', () => t('En plazo')],
  ['retrasado', '▼', () => t('Por detrás')],
  [OPEN[1], '?', () => t('Sin datos públicos')],
  [OPEN[0], '…', () => t('Por evaluar')]
];

export function guideData(all, checks, today) {
  const next = all.map(h => h.plazo).filter(d => d >= today).sort()[0];
  const order = Object.keys(stories);
  const items = all.map(h => {
    const verdict = valOf(h, 'observatorio', checks);
    const group = groups.findIndex(([v]) => v === verdict?.v);
    return { h, verdict, group: group < 0 ? 4 : group };
  }).sort((a, b) => order.indexOf(a.h.id) - order.indexOf(b.h.id));
  const counts = groups.map((_, i) => items.filter(x => x.group === i).length);
  const quiz = items.filter(({ h, group }) => h.plazo < today && group !== 4);
  return { items, counts, next, today, checks, quiz };
}

function explanation({ h, verdict, group }, story, { checks, today, bench }) {
  if (group === 4 && h.plazo < today) return t('El plazo ha pasado. Falta revisar los datos.');
  if (h.id === 'horizonte3s' && story.result === verdict?.v && !bench?.mirrorSeries?.stale) {
    const first = bench?.mirrorSeries?.v?.find(x => x.v >= 80 && x.d <= h.plazo);
    if (first) return t('{name} alcanzó el {score} % en MirrorCode, una prueba de programación. Es una pista sobre tareas largas. No demuestra que la IA pueda hacer cualquier trabajo de tres semanas.', { name: first.n, score: num(first.v) });
  }
  if (h.id === 'swe85' && story.result === verdict?.v && Number.isFinite(bench?.sweMid2025?.v) && !bench.sweMid2025.stale) {
    return t('El mejor resultado al vencer el plazo fue el {score} % de {name}. La prueba usa errores reales de proyectos de software.', { score: num(bench.sweMid2025.v), name: bench.sweMid2025.model });
  }
  const chips = checks[h.estimacion?.regla]?.meta;
  if (h.id === 'h100e40m' && group === 4 && Number.isFinite(chips?.ahora)) {
    return t('Con los datos disponibles, contamos {n} millones de equivalentes H100. Las entregas del trimestre aún se están registrando.', { n: num(chips.ahora / 1e6) });
  }
  if (story?.why && story.result === verdict?.v) return story.why;
  return verdict?.texto ? L(verdict, 'texto') : t('Sin valoración');
}

const pad = n => String(n).padStart(2, '0');
let filter = 'all', position = 0;
// El reto solo existe en memoria. Nunca interviene en las valoraciones.
let answers = null;

function choices(h) {
  return `<div class="ag-quiz">
    <strong>${t('¿Cómo iba la realidad frente al relato el {date}?', { date: esc(fmtDate(h.plazo)) })}</strong>
    <div>${groups.slice(0, 4).map(([, sign, name], i) =>
      `<button type="button" data-choice="${i}">${sign} ${name()}</button>`).join('')}</div>
  </div>`;
}

function update(root, data) {
  const { items, next, quiz } = data;
  let list = items.filter(x => filter === 'all' || (filter === 'next' ? x.h.plazo === next : String(x.group) === filter));
  if (answers && quiz.length) list = quiz;
  if (!list.length) { filter = 'all'; list = items; }
  position = (position + list.length) % list.length;
  const item = list[position], { h, group } = item;
  const story = stories[h.id]?.();
  const [, symbol, label] = groups[group];
  const pending = answers && answers[position] === undefined;
  const finished = answers && answers.length === list.length;
  const score = answers?.filter((answer, i) => answer === list[i].group).length;
  root.querySelectorAll('[data-result]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.result === filter)));
  root.querySelector('[data-clear]').hidden = filter === 'all' && !answers;
  root.querySelector('[data-quiz]').hidden = !quiz.length || filter !== 'all' || !!answers;
  root.querySelector('[data-step="-1"]').hidden = !!answers || list.length < 2;
  const advance = root.querySelector('[data-step="1"]');
  advance.hidden = answers ? pending : list.length < 2;
  advance.textContent = finished ? t('Volver a jugar') + ' ↻' : t('Siguiente pregunta') + ' →';
  root.querySelector('.ag-mode').textContent = answers ? t('Tu intuición') : t('Preguntas');
  root.querySelector('.ag-page').textContent = pad(position + 1) + ' / ' + pad(list.length);
  const feedback = answers && !pending ? `<div class="ag-feedback">
    ${answers[position] === group ? t('¡Acertaste!') : t('Tu respuesta fue «{choice}».', { choice: groups[answers[position]][2]() })}
    <b>${finished ? t('Resultado final') : t('Aciertos')} · ${score}/${answers.length}</b></div>` : '';
  const answer = `${feedback}<div class="ag-answer"><span class="ag-tag ag-g${group}">${symbol} ${label()}</span>
      <span class="ag-date">${t('Plazo del relato')} · ${esc(fmtDate(h.plazo))}</span>
      <p>${esc(explanation(item, story, data))}</p></div>
    <a href="#hito-${esc(h.id)}" data-jump>${t('Ver datos y fuentes')} ↘</a>`;
  root.querySelector('.ag-story').innerHTML = `
    <h2>${esc(story?.question || tr(h.titulo))}</h2>
    <p>${esc(story?.prediction || tr(h.prediccion))}</p>
    ${pending ? choices(h) : answer}`;
}

export function renderGuide(root, all, checks, today, bench) {
  if (!all.length) { root.replaceChildren(); return; }
  const data = { ...guideData(all, checks, today), bench };
  const { counts, next } = data;
  const n = counts[0] + counts[1] + counts[2];
  root.innerHTML = `<div class="ag-board">
    <div class="ag-score">
      <div class="ag-label">${t('Explorar por resultado')}<time datetime="${today}">${esc(fmtDate(today))}</time></div>
      <div class="ag-count"><b>${n}</b> / ${all.length} <span>${t('con valoración del observatorio')}</span></div>
      <div class="ag-meter" aria-hidden="true">${counts.map((count,i) => `<i class="ag-g${i}"></i>`.repeat(count)).join('')}</div>
      ${groups.map(([, symbol, label], i) => `<button type="button" data-result="${i}" ${counts[i] ? '' : 'disabled'}>
        <span class="ag-g${i}">${symbol}</span>${label()}<b>${counts[i]}</b></button>`).join('')}
      <p>${t('Las predicciones describen un futuro posible. El recuento indica cuánto hemos podido evaluar, no la probabilidad de que ocurra.')}</p>
    </div>
    <div class="ag-reader">
      <div class="ag-label"><span class="ag-mode"></span><span class="ag-page"></span>
        <button type="button" data-quiz>${t('Prueba tu intuición')} ↗</button>
        <button type="button" data-clear>${t('Ver todas')}</button></div>
      <div class="ag-story" aria-live="polite" aria-atomic="true"></div>
      <div class="ag-controls">
        <button type="button" data-step="-1" aria-label="${t('Pregunta anterior')}">←</button>
        <button type="button" data-step="1">${t('Siguiente pregunta')} →</button>
      </div>
    </div>
  </div>
  <div class="ag-nav">
    ${next ? `<button type="button" data-result="next" title="${t('Ver las predicciones de esta fecha')}">${t('Próximo plazo')} · ${esc(fmtDate(next))} →</button>` : ''}
    <a href="#a7-cal-h" data-jump>${t('Ver el calendario')} ↓</a>
    <a href="#a7-entries" data-jump>${t('Ir a las fichas')} ↓</a>
  </div>`;
  update(root, data);
  root.onclick = ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-quiz') || (b.dataset.step && answers?.length === data.quiz.length)) {
      answers = [];
      position = 0;
    } else if (b.dataset.choice !== undefined) {
      answers.push(Number(b.dataset.choice));
    } else if (b.dataset.step) {
      position += Number(b.dataset.step);
    } else {
      answers = null;
      filter = b.dataset.result === filter ? 'all' : b.dataset.result || 'all';
      position = 0;
    }
    update(root, data);
    const reader = root.querySelector('.ag-reader');
    if (answers || b.hidden || b.disabled) {
      const focus = reader.querySelector('[data-choice], [data-step="1"]:not([hidden])');
      focus?.focus({ preventScroll: true });
    }
    const top = document.querySelector('#topfix')?.getBoundingClientRect().bottom || 0;
    if (reader.getBoundingClientRect().top < top || reader.getBoundingClientRect().bottom > window.innerHeight) {
      reader.scrollIntoView({ block: 'start' });
    }
  };
}
