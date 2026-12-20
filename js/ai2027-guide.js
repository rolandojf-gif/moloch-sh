/* Guía interactiva de AI 2027: recorre el relato en 4 actos cronológicos, traduce la jerga
   sin alterar los hechos, dibuja mini-gráficos con datos reales del observatorio y propone un reto
   de intuición con diagnóstico final. Cada explicación respeta la valoración vigente. */
import { t, tn, tr, L } from './i18n.js';
import { esc, fmtDate, num } from './fmt.js';
import { OPEN, valOf, estimateCore, resolve } from './valoracion.js';

const cls = v => 'v-' + String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');
const pad = n => String(n).padStart(2, '0');
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const GROUPS = [
  ['adelantado', '▲', () => t('Por delante'), () => t('La realidad fue más rápido de lo que imaginaba el relato.')],
  ['compatible', '●', () => t('En plazo'), () => t('Sucedió dentro del margen previsto por los autores.')],
  ['retrasado', '▼', () => t('Por detrás'), () => t('Llegó tarde o quedó por debajo de la marca del guion.')],
  [OPEN[1], '?', () => t('Sin datos públicos'), () => t('El plazo venció, pero nadie publica datos para comprobarlo.')],
  [OPEN[0], '…', () => t('Por llegar'), () => t('Su fecha aún no ha vencido.')]
];

export const ACTS = [
  { id: 'act1', match: d => d <= '2025-12-31', code: () => t('Acto I'), years: '2025', title: () => t('El arranque') },
  { id: 'act2', match: d => d > '2025-12-31' && d <= '2026-08-31', code: () => t('Acto II'), years: '2026', title: () => t('Automatización y China') },
  { id: 'act3', match: d => d > '2026-08-31' && d <= '2026-12-31', code: () => t('Acto III'), years: '2026', title: () => t('La gran escala') },
  { id: 'act4', match: d => d > '2026-12-31', code: () => t('Acto IV'), years: '2027', title: () => t('El desenlace') }
];

const STORIES = {
  swe85: () => ({
    question: t('¿Cuántos fallos reales de software sabía arreglar la IA a mediados de 2025?'),
    prediction: t('El relato apostaba a que los mejores agentes resolverían el 85 % de una batería de errores reales de código antes de julio de 2025.'),
    jargon: t('SWE-bench Verified es un examen con fallos auténticos de programas en Python: el modelo tiene que leer el código y entregar un parche que pase las pruebas.'),
    result: 'retrasado',
    why: t('Ningún modelo llegó a esa marca a tiempo en las pruebas independientes de Epoch. Para juzgar la predicción cuenta lo que podía hacer entonces.')
  }),
  valoracion500: () => ({
    question: t('¿Cuándo llegó un laboratorio de IA a valer medio billón de dólares?'),
    prediction: t('El escenario esperaba que el laboratorio más valioso alcanzara 500.000 millones de dólares a mediados de 2025.'),
    jargon: t('La valoración es lo que estiman los inversores que vale toda la empresa al comprar acciones; no equivale al dinero que factura cada año.'),
    result: 'retrasado',
    why: t('OpenAI llegó en octubre de 2025, tres meses después de la fecha fijada. Acertar la cifra y acertar el momento son cosas distintas.')
  }),
  flop27: () => ({
    question: t('¿Entrenar una IA de finales de 2025 ya exigía 50 veces el cálculo de GPT-4?'),
    prediction: t('El guion situaba su modelo público de finales de 2025 en 10^27 operaciones matemáticas (FLOP), unas 50 veces GPT-4.'),
    jargon: t('Un FLOP es una operación matemática elemental. Contar cuántos requiere entrenar un modelo mide la fuerza bruta de cálculo invertida desde cero.'),
    result: OPEN[1],
    why: t('Los laboratorios no publican el gasto en operaciones de sus modelos punteros; sin auditoría abierta, solo hay estimaciones externas.')
  }),
  ingresos2025: () => ({
    question: t('¿El negocio de la IA creció más rápido de lo que preveía el guion?'),
    prediction: t('La meta para cerrar 2025 era alcanzar un ritmo de ventas que, mantenido todo un año, sumaría 18.000 millones de dólares.'),
    jargon: t('«Ingresos anualizados» multiplica por un año la velocidad de ventas del último tramo; es distinto a lo cobrado en los doce meses completos.'),
    result: 'adelantado',
    why: t('OpenAI superó ese listón al cierre de 2025. Se mide la velocidad de ventas al final del año, aunque al principio facturara menos.')
  }),
  rivales39: () => ({
    question: t('¿Cuánta ventaja sacaba el líder a sus rivales al acabar 2025?'),
    prediction: t('El escenario imaginaba a los demás laboratorios entre 3 y 9 meses por detrás del líder.'),
    jargon: t('Para comparar sin trucos, se mira el calendario real: cuándo publicó el líder un modelo con la capacidad que el segundo mostró al vencer el plazo.'),
    result: 'adelantado',
    why: t('La competencia estaba mucho más pegada de lo previsto: los perseguidores iban por delante del ritmo que marcaba el relato.')
  }),
  mult15: () => ({
    question: t('¿Una semana de investigación con IA cundía como semana y media?'),
    prediction: t('A principios de 2026, los asistentes internos permitirían avanzar en algoritmos un 50 % más rápido (1,5×).'),
    jargon: t('Escribir código más deprisa ayuda a un programador individual, pero acelerar todo un laboratorio también depende de ideas, pruebas y espera por chips.'),
    result: OPEN[1],
    why: t('Hay encuestas internas optimistas y estudios controlados más modestos sobre programadores, pero falta medir cuánto acelera todo el laboratorio.')
  }),
  abiertoAgent0: () => ({
    question: t('¿Alcanzó un modelo descargable al mejor modelo cerrado de 2025?'),
    prediction: t('En abril de 2026, un modelo de pesos abiertos igualaría en capacidad al mejor modelo privado de diciembre de 2025.'),
    jargon: t('«Pesos abiertos» significa que cualquiera puede descargar el archivo del modelo y ejecutarlo en sus propios servidores sin pedir acceso a una API privada.'),
    result: 'retrasado',
    why: t('Al vencer el plazo, el mejor modelo con pesos públicos seguía por debajo del margen de empate de 1 punto en el índice de Epoch.')
  }),
  deepcent6: () => ({
    question: t('¿Iba China medio año por detrás de EE. UU. en verano de 2026?'),
    prediction: t('El relato hacía dos apuestas para mediados de 2026: que China iría unos seis meses por detrás y que tendría el 12 % del cómputo mundial.'),
    jargon: t('La distancia en meses compara fechas reales de modelos publicados en el índice ECI, mientras que la cuota de cómputo mide dónde se concentran los chips.'),
    result: 'compatible',
    why: t('La distancia entre modelos encajó dentro del margen previsto de cuatro a ocho meses. La cuota real del 12 % en cómputo sigue sin poderse medir.')
  }),
  chinaCentraliza: () => ({
    question: t('¿Concentró China su investigación de IA en un solo consorcio nacional?'),
    prediction: t('A mediados de 2026, un colectivo estatal reuniría casi la mitad del cómputo del país y recibiría más del 80 % de los chips nuevos.'),
    jargon: t('Un consorcio centralizado uniría bajo un mismo mando máquinas y equipos que hoy operan repartidos en empresas y laboratorios distintos.'),
    result: OPEN[1],
    why: t('No hay datos públicos que desglosen cómo se reparte el cómputo entre organizaciones dentro de China ni adónde van sus chips nuevos.')
  }),
  sl3: () => ({
    question: t('¿Sabemos cómo de protegidos estaban los grandes laboratorios en 2026?'),
    prediction: t('Para agosto de 2026, el laboratorio líder tendría seguridad de nivel SL3 frente a robos internos y ciberdelincuencia.'),
    jargon: t('SL3 es un listón de ciberseguridad pensado para impedir que empleados internos o bandas organizadas copien los archivos de un modelo.'),
    result: OPEN[1],
    why: t('No existen auditorías independientes publicadas que permitan comprobar desde fuera si algún laboratorio alcanzó ese nivel.')
  }),
  horizonte3s: () => ({
    question: t('¿Puede una IA hacer tareas de tres semanas de un experto humano?'),
    prediction: t('Para finales de 2026, el mejor agente resolvería con un 80 % de éxito tareas que a una persona experta le llevarían unas tres semanas.'),
    jargon: t('El horizonte temporal mide cuánto tardaría un experto humano en hacer esa tarea, no las horas seguidas que el agente trabaja sin supervisión.'),
    result: OPEN[1],
    why: t('METR no mide con fiabilidad por encima de 16 horas y dejó de actualizar su serie en septiembre de 2026. MirrorCode solo sirve como pista parcial acotada en programación y ya está saturada al 98,9 %.')
  }),
  mult19: () => ({
    question: t('¿Puede la IA casi duplicar el ritmo de los descubrimientos en 2026?'),
    prediction: t('Al cierre de 2026, la propia IA multiplicaría por 1,9 la velocidad de la I+D en IA del laboratorio líder.'),
    jargon: t('Si una IA acelera el diseño de la siguiente generación de IA, el progreso deja de ser constante y puede entrar en una espiral acumulativa.'),
    result: OPEN[0],
    why: t('El plazo no ha vencido, pero sin una medida independiente del progreso algorítmico resulta muy difícil comprobar cuánto aporta la IA a toda la I+D.')
  }),
  h100e40m: () => ({
    question: t('¿Habrá suficientes chips para el salto que imagina AI 2027?'),
    prediction: t('El cómputo mundial llegaría a 40 millones de equivalentes H100 a finales de 2026, con un gasto en centros de 600.000 millones de dólares.'),
    jargon: t('Como cada empresa diseña chips distintos, los analistas los convierten todos a «equivalentes H100» para poder sumarlos en una misma unidad.'),
    result: OPEN[0],
    why: t('El plazo vence al terminar 2026; además, Epoch suma chips entregados por trimestre, que no siempre están ya conectados y funcionando.')
  }),
  potencia2026: () => ({
    question: t('¿Cuánta electricidad simultánea necesitará la IA en 2026?'),
    prediction: t('En su momento de máxima demanda, el escenario calcula 38 gigavatios mundiales (29 gigavatios en su tabla de centros) y el 2,5 % de la red de EE. UU.'),
    jargon: t('Un gigavatio equivale aproximadamente a la potencia continua de un gran reactor nuclear. El reto es separar el consumo de la IA del resto de servicios en la nube.'),
    result: OPEN[0],
    why: t('El plazo sigue abierto y las estadísticas públicas suelen agrupar juntos todos los centros de datos, sin aislar los dedicados solo a IA.')
  }),
  ingresos2026: () => ({
    question: t('¿Bastarán las ventas reales de 2026 para pagar las máquinas?'),
    prediction: t('El relato calcula que el líder ingresará 35.000 millones de dólares en el conjunto de 2026 y gastará 40.000 millones en cálculo.'),
    jargon: t('Aquí cuentan los ingresos acumulados entre enero y diciembre, no la proyección de un mes bueno. Por eso la cifra definitiva solo se conoce al año siguiente.'),
    result: OPEN[0],
    why: t('Todavía no ha acabado el año fiscal y la mayoría de los informes recogidos son anualizaciones parciales, no ingresos anuales auditados.')
  }),
  lider55: () => ({
    question: t('¿Llegará el líder a 55.000 millones anualizados y 2,5 billones de valor?'),
    prediction: t('Para 2026 el guion combina dos metas: un ritmo de ventas de 55.000 millones al año y una valoración récord de 2,5 billones de dólares.'),
    jargon: t('Se puede vigilar el ritmo de ventas con folletos financieros, pero saber si el mercado valora una empresa privada en 2,5 billones exige una ronda o salida a bolsa.'),
    result: OPEN[0],
    why: t('El desglose muestra la brecha: la meta de ventas ya la cumplió un laboratorio, pero el plazo global sigue abierto y no hay seguimiento automático de valoraciones.')
  }),
  roboAgent2: () => ({
    question: t('¿Podría un país hacerse con el mejor modelo privado de su rival?'),
    prediction: t('En febrero de 2027, China robaría los pesos de Agent-2 mediante una serie de extracciones rápidas y coordinadas en servidores estadounidenses.'),
    jargon: t('Entrenar un modelo puntero cuesta fortunas en chips y energía, pero al final queda guardado en archivos que pueden copiarse si falla la custodia.'),
    result: OPEN[0],
    why: t('Su fecha aún no ha llegado y se trata de un suceso concreto: podría ocurrir en secreto o no ocurrir nunca.')
  }),
  sc2027: () => ({
    question: t('¿Habrá un programador sobrehumano automatizando la I+D en marzo de 2027?'),
    prediction: t('Un laboratorio construiría internamente un sistema tan bueno como su mejor programador humano en investigación de IA, mucho más rápido y en miles de copias.'),
    jargon: t('Es el punto de inflexión del relato: el momento en que las copias de IA reemplazan a los investigadores humanos que diseñan los siguientes modelos.'),
    result: OPEN[0],
    why: t('La fecha sigue por delante y es un hito interno de laboratorio: una nota alta en una prueba pública no basta para saber si ya ocurre puertas adentro.')
  }),
  tratado: () => ({
    question: t('¿Llegarán las potencias a un tratado de control de armas de IA en 2027?'),
    prediction: t('En agosto de 2027 los diplomáticos estudian cómo vigilar un pacto, pero EE. UU. y China prefieren ampliar su ventaja y no hay acuerdo.'),
    jargon: t('Un tratado verificable exige medios técnicos para comprobar cuántos chips o qué entrenamientos hace otro país sin fiarse solo de su palabra.'),
    result: OPEN[0],
    why: t('La fecha está en 2027. La clave no es si hay conversaciones, sino si llegan a firmar un acuerdo con mecanismos reales de verificación.')
  })
};

const actOf = d => ACTS.find(a => a.match(d)) || ACTS[ACTS.length - 1];

export function guideData(all, checks, today, a7 = null) {
  const next = all.map(h => h.plazo).filter(d => d >= today).sort()[0];
  const items = all.map((h, idx) => {
    const verdict = valOf(h, 'observatorio', checks, today);
    const authors = valOf(h, 'autores', checks, today);
    const est = OPEN.includes(verdict?.v) && a7 ? estimateCore(h, checks, a7) : null;
    const g = GROUPS.findIndex(([v]) => v === verdict?.v);
    const group = g < 0 ? 4 : g;
    const act = actOf(h.plazo);
    const overdue = h.plazo < today && group === 4;
    return { h, verdict, authors, est, group, act, idx, overdue };
  }).sort((a, b) => a.h.plazo.localeCompare(b.h.plazo) || a.idx - b.idx);
  const counts = GROUPS.map((_, i) => items.filter(x => x.group === i).length);
  const overdueCount = items.filter(x => x.overdue).length;
  const acts = ACTS.map(a => {
    const list = items.filter(x => x.act.id === a.id);
    return { ...a, count: list.length, active: list.some(x => x.h.plazo >= today) };
  });
  const activeAct = acts.find(a => a.active)?.id || null;
  const quiz = items.filter(({ h, group }) => h.plazo < today && group !== 4);
  const nextCount = next ? items.filter(x => x.h.plazo === next).length : 0;
  return { items, counts, overdueCount, acts, activeAct, next, nextCount, today, checks, quiz };
}

/* Diagnóstico determinista del reto de intuición: separa ritmo medido de predicciones sin datos públicos. */
export function quizDiagnosis(quiz, answers) {
  const total = quiz.length;
  let score = 0, opacityTotal = 0, opacityHits = 0, blindSpot = 0;
  let measurableTotal = 0, measurableHits = 0, over = 0, under = 0;
  quiz.forEach((item, i) => {
    const pick = answers[i], real = item.group;
    if (pick === real) score++;
    if (real === 3) {
      opacityTotal++;
      if (pick === 3) opacityHits++;
      else if (pick !== undefined) blindSpot++;
    } else {
      measurableTotal++;
      if (pick === real) measurableHits++;
      else if (pick !== undefined && pick !== 3) {
        if (pick < real) over++; else under++;
      }
    }
  });
  let profile = 'calibrado';
  if (blindSpot >= Math.max(2, Math.ceil(opacityTotal / 2))) profile = 'opacidad';
  else if (over > under && over >= 2) profile = 'acelerado';
  else if (under > over && under >= 2) profile = 'esceptico';
  return { score, total, opacityTotal, opacityHits, blindSpot, measurableTotal, measurableHits, over, under, profile };
}

function explanation({ h, verdict, group }, story, { checks, ind, today }) {
  if (group === 4 && h.plazo < today) return t('El plazo ya ha pasado. Falta revisar los datos vigentes.');
  const bench = ind?.bench, companies = ind?.companies;
  if (h.id === 'horizonte3s' && !bench?.mirrorSeries?.stale) {
    const first = bench?.mirrorSeries?.v?.find(x => x.v >= 80 && x.d <= h.plazo);
    const best = Number.isFinite(bench?.mirror?.v) && !bench?.mirror?.stale ? bench.mirror.v : null;
    if (first && h.plazo >= today) {
      return best != null && best >= 90
        ? t('Aún no ha vencido el plazo. {name} alcanzó el {score} % en MirrorCode antes de la fecha, pero es solo una pista parcial acotada en programación (y la prueba ya está saturada al {best} %), no equivale a tareas generales de tres semanas.', { name: first.n, score: num(first.v, 1), best: num(best, 1) })
        : t('Aún no ha vencido el plazo. {name} alcanzó el {score} % en MirrorCode antes de la fecha, pero es solo una pista parcial acotada en programación, no equivale a tareas generales de tres semanas.', { name: first.n, score: num(first.v, 1) });
    }
    if (first && verdict?.v === OPEN[1]) {
      return best != null && best >= 90
        ? t('METR no mide con fiabilidad por encima de 16 horas y se detuvo en septiembre de 2026. {name} llegó al {score} % en MirrorCode, pero es solo una pista parcial acotada en programación (prueba ya saturada al {best} %), insuficiente para evaluar tareas generales de tres semanas.', { name: first.n, score: num(first.v, 1), best: num(best, 1) })
        : t('METR no mide con fiabilidad por encima de 16 horas y se detuvo en septiembre de 2026. {name} llegó al {score} % en MirrorCode, pero es solo una pista parcial acotada en programación, insuficiente para evaluar tareas generales de tres semanas.', { name: first.n, score: num(first.v, 1) });
    }
  }
  if (h.id === 'swe85' && story?.result === verdict?.v && Number.isFinite(bench?.sweMid2025?.v) && !bench.sweMid2025.stale) {
    return t('El mejor resultado al vencer el plazo fue el {score} % de {name}. Ningún modelo alcanzó el 85 % en las pruebas de Epoch antes de julio de 2025.', { score: num(bench.sweMid2025.v), name: bench.sweMid2025.model });
  }
  if (h.id === 'ingresos2025' && story?.result === verdict?.v && Number.isFinite(companies?.openai2025?.v) && !companies.openai2025.stale) {
    return t('Epoch recoge {n} mil millones de dólares anualizados para {company} al cierre de 2025, por encima de los 18.000 millones del guion.', { n: num(companies.openai2025.v / 1e9, 1), company: companies.openai2025.company });
  }
  const chips = checks[h.estimacion?.regla]?.meta;
  if (h.id === 'h100e40m' && group === 4 && Number.isFinite(chips?.ahora)) {
    return t('Aún no ha vencido 2026: hoy contamos {n} millones de equivalentes H100 entregados y el último trimestre todavía se está registrando.', { n: num(chips.ahora / 1e6, 1) });
  }
  if ((h.id === 'ingresos2026' || h.id === 'lider55') && group === 4 && Number.isFinite(companies?.leader?.v) && !companies.leader.stale) {
    return t('El plazo vence al acabar 2026. El mayor ritmo anualizado que recoge Epoch hoy es de {n} mil millones de dólares ({company}).', { n: num(companies.leader.v / 1e9, 0), company: companies.leader.company });
  }
  if (story?.why && story.result === verdict?.v) return story.why;
  return verdict?.texto ? L(verdict, 'texto') : t('Sin valoración');
}

/* Mini-visualizaciones alimentadas exclusivamente por data/indicadores.json y checks. */
function renderBarViz({ label, valText, nowPct, projPct = null, goalPct, goalText, maxText }) {
  return `<div class="ag-viz">
    <div class="ag-viz-head"><span>${label}</span><b>${valText}</b></div>
    <div class="ag-vbar">
      <div class="ag-vbar-fill" style="width:${clamp(nowPct, 0, 100).toFixed(1)}%"></div>
      ${projPct != null && projPct > nowPct ? `<div class="ag-vbar-proj" style="left:${clamp(nowPct, 0, 100).toFixed(1)}%;width:${clamp(projPct - nowPct, 0, 100 - nowPct).toFixed(1)}%"></div>` : ''}
      <div class="ag-vbar-goal" style="left:${clamp(goalPct, 2, 98).toFixed(1)}%"><span>${goalText}</span></div>
    </div>
    ${maxText ? `<div class="ag-vbar-scale"><span>0</span><span>${maxText}</span></div>` : ''}
  </div>`;
}

function renderStoryViz({ h }, { checks, ind, today }) {
  const parts = [];
  const meta = h.estimacion?.regla ? checks[h.estimacion.regla]?.meta : null;
  if (meta?.objetivo && meta.ahora != null) {
    const max = Math.max(meta.objetivo, meta.proy || 0, meta.ahora) * 1.08;
    const unit = v => meta.unidad === 'millones' ? t('{n} M', { n: num(v / 1e6, 1) }) : num(v, 0);
    parts.push(renderBarViz({
      label: t('Entregados hoy vs meta'),
      valText: meta.proy != null ? t('{now} (proy. {proj})', { now: unit(meta.ahora), proj: unit(meta.proy) }) : unit(meta.ahora),
      nowPct: meta.ahora / max * 100,
      projPct: meta.proy != null ? meta.proy / max * 100 : null,
      goalPct: meta.objetivo / max * 100,
      goalText: t('meta {x}', { x: unit(meta.objetivo) }),
      maxText: unit(max)
    }));
  }

  const ruleKey = (h.valoraciones || []).find(v => v.quien === 'observatorio')?.regla;
  const chk = ruleKey ? checks[ruleKey] : null;
  if (chk?.meses != null && chk.rango) {
    const [lo, hi] = chk.rango, max = Math.max(12, Math.ceil(chk.meses + 2));
    const p = v => clamp(v / max * 100, 0, 100).toFixed(1);
    parts.push(`<div class="ag-viz">
      <div class="ag-viz-head"><span>${t('Desfase observado al vencer el plazo')}</span><b>${t('≈ {n} meses', { n: esc(num(chk.meses)) })}</b></div>
      <div class="ag-vwin">
        <div class="ag-vwin-band" style="left:${p(lo)}%;width:${(p(hi) - p(lo))}%"><span>${t('previsto {lo}–{hi} m', { lo, hi })}</span></div>
        <div class="ag-vwin-mark" style="left:${p(chk.meses)}%"></div>
      </div>
      <div class="ag-vbar-scale"><span>0</span><span>${t('{n} m', { n: max })}</span></div>
    </div>`);
  }

  if (h.id === 'swe85' && Number.isFinite(ind?.bench?.sweMid2025?.v) && !ind.bench.sweMid2025.stale) {
    const v = ind.bench.sweMid2025.v;
    parts.push(renderBarViz({
      label: esc(ind.bench.sweMid2025.model),
      valText: t('{n} %', { n: num(v, 1) }),
      nowPct: v, goalPct: 85,
      goalText: t('meta {x}', { x: t('{n} %', { n: num(85, 0) }) }),
      maxText: t('{n} %', { n: num(100, 0) })
    }));
  }

  if (h.id === 'horizonte3s' && !ind?.bench?.mirrorSeries?.stale) {
    const first = ind?.bench?.mirrorSeries?.v?.find(x => x.v >= 80 && x.d <= h.plazo);
    const best = ind?.bench?.mirror && !ind.bench.mirror.stale && Number.isFinite(ind.bench.mirror.v) ? ind.bench.mirror : null;
    if (first) {
      const satNote = best && best.v >= 90
        ? t('Pista parcial solo en programación · prueba saturada (récord actual: {n} %, {model})', { n: num(best.v, 1), model: esc(best.model) })
        : t('Pista parcial solo en programación · no mide tareas generales de tres semanas');
      parts.push(`<div class="ag-viz ag-viz-partial">
        <div class="ag-viz-head"><span>${t('{name} en MirrorCode (referencia parcial)', { name: esc(first.n) })}</span><b>${t('{n} %', { n: num(first.v, 1) })}</b></div>
        <div class="ag-vbar">
          <div class="ag-vbar-fill is-partial" style="width:${clamp(first.v, 0, 100).toFixed(1)}%"></div>
          <div class="ag-vbar-goal" style="left:80%"><span>${t('ref. {x}', { x: t('{n} %', { n: num(80, 0) }) })}</span></div>
        </div>
        <div class="ag-vbar-scale"><span>0</span><span>${t('{n} %', { n: num(100, 0) })}</span></div>
        <p class="ag-viz-note">${satNote}</p>
      </div>`);
    }
  }

  if (h.id === 'ingresos2025' && Number.isFinite(ind?.companies?.openai2025?.v) && !ind.companies.openai2025.stale) {
    const valB = ind.companies.openai2025.v / 1e9, max = Math.max(25, valB * 1.15);
    parts.push(renderBarViz({
      label: t('{company} (anualizado)', { company: esc(ind.companies.openai2025.company) }),
      valText: t('{num} mil M$', { num: num(valB, 1) }),
      nowPct: valB / max * 100, goalPct: 18 / max * 100,
      goalText: t('meta {x}', { x: t('{num} mil M$', { num: num(18, 0) }) }),
      maxText: t('{num} mil M$', { num: num(Math.round(max), 0) })
    }));
  }

  if (h.id === 'lider55' && Number.isFinite(ind?.companies?.leader?.v) && !ind.companies.leader.stale) {
    const valB = ind.companies.leader.v / 1e9, max = Math.max(65, valB * 1.12);
    parts.push(renderBarViz({
      label: t('{company} (anualizado)', { company: esc(ind.companies.leader.company) }),
      valText: t('{num} mil M$', { num: num(valB, 0) }),
      nowPct: valB / max * 100, goalPct: 55 / max * 100,
      goalText: t('meta {x}', { x: t('{num} mil M$', { num: num(55, 0) }) }),
      maxText: t('{num} mil M$', { num: num(Math.round(max), 0) })
    }));
  }

  if (h.id === 'abiertoAgent0' && ind?.eci?.agent0?.closed && ind?.eci?.agent0?.open) {
    const cl = ind.eci.agent0.closed, op = ind.eci.agent0.open;
    const max = Math.max(cl.eci, op.eci) + 5;
    const diff = op.eci - cl.eci;
    const diffTxt = diff >= 0 ? t('+{n} pts', { n: num(diff, 1) }) : t('−{n} pts', { n: num(Math.abs(diff), 1) });
    parts.push(`<div class="ag-viz ag-duel">
      <div class="ag-viz-head"><span>${t('Duelo en el índice ECI')}</span><b>${diffTxt}</b></div>
      <div class="ag-duel-row"><span>${t('Cerrado dic 2025')} · <b>${esc(cl.model)}</b></span><em>${num(cl.eci, 1)}</em><i style="width:${(cl.eci / max * 100).toFixed(1)}%"></i></div>
      <div class="ag-duel-row open"><span>${t('Abierto abr 2026')} · <b>${esc(op.model)}</b></span><em>${num(op.eci, 1)}</em><i style="width:${(op.eci / max * 100).toFixed(1)}%"></i></div>
    </div>`);
  }

  if (h.partes?.length) {
    parts.push(`<div class="ag-parts"><span class="ag-parts-k">${t('Desglose de la predicción')}</span><ul>${h.partes.map(pt => {
      const pv = resolve(pt.valoracion, checks, today);
      const pg = GROUPS.findIndex(([v]) => v === pv?.v);
      const gIdx = pg < 0 ? 4 : pg;
      return `<li><span class="ag-pchip ag-g${gIdx}">${GROUPS[gIdx][1]}</span><span>${esc(tr(pt.texto))}</span></li>`;
    }).join('')}</ul></div>`);
  }

  return parts.join('');
}

let filter = 'all', position = 0;
// El reto solo existe en memoria y nunca altera las valoraciones.
let answers = null, showSummary = false;

function filterItems(data) {
  const { items, next } = data;
  if (filter === 'all') return items;
  if (filter === 'next') return items.filter(x => x.h.plazo === next);
  if (filter === 'overdue') return items.filter(x => x.overdue);
  if (filter === '4') return items.filter(x => x.group === 4 && !x.overdue);
  if (filter.startsWith('act')) return items.filter(x => x.act.id === filter);
  return items.filter(x => String(x.group) === filter);
}

function renderChoices(h) {
  return `<div class="ag-quiz">
    <strong>${t('¿Cómo iba la realidad frente al relato el {date}?', { date: esc(fmtDate(h.plazo)) })}</strong>
    <div class="ag-quiz-grid">${GROUPS.slice(0, 4).map(([, sign, name, hint], i) =>
      `<button type="button" data-choice="${i}">
        <span class="ag-qhead"><i class="ag-qkey">${i + 1}</i><span class="ag-qsign ag-g${i}">${sign}</span><b>${name()}</b></span>
        <small>${hint()}</small>
      </button>`).join('')}</div>
  </div>`;
}

function renderSummary(data) {
  const diag = quizDiagnosis(data.quiz, answers);
  const msg = {
    calibrado: t('Buena brújula: distingues bien dónde el escenario acertó el ritmo y dónde faltan pruebas públicas.'),
    opacidad: t('Ojo con los puntos ciegos: diste por medibles {n} predicciones de las que no existen datos públicos.', { n: diag.blindSpot }),
    acelerado: t('Tendiste a pensar que la realidad iba más rápido de lo que muestran los datos medidos.'),
    esceptico: t('Tendiste a esperar un avance más lento que el observado en los plazos vencidos.')
  }[diag.profile];
  const rows = data.quiz.map((item, i) => {
    const ok = answers[i] === item.group;
    const [, realSym, realLbl] = GROUPS[item.group];
    const [, pickSym, pickLbl] = GROUPS[answers[i]] || ['', '—', () => '—'];
    const story = STORIES[item.h.id]?.();
    return `<li><button type="button" data-qreview="${i}">
      <span class="ag-d-st ${ok ? 'is-ok' : 'is-miss'}">${ok ? '✓' : '✕'}</span>
      <span class="ag-d-q">${esc(story?.question || tr(item.h.titulo))}</span>
      <span class="ag-d-meta">${ok ? `${realSym} ${realLbl()}` : t('Tú: {a} · Real: {b}', { a: `${pickSym} ${pickLbl()}`, b: `${realSym} ${realLbl()}` })}</span>
    </button></li>`;
  }).join('');
  return `<div class="ag-diag">
    <div class="ag-diag-top">
      <div class="ag-diag-score"><b>${diag.score}</b><span>/ ${diag.total}</span></div>
      <div>
        <h2>${t('Tu radiografía frente a AI 2027')}</h2>
        <p>${msg}</p>
      </div>
    </div>
    <div class="ag-diag-grid">
      <div><span>${t('Ritmo medido')}</span><b>${diag.measurableHits} / ${diag.measurableTotal}</b><small>${t('aciertos donde había cifra pública')}</small></div>
      <div><span>${t('Trampa de la opacidad')}</span><b>${diag.opacityHits} / ${diag.opacityTotal}</b><small>${t('predicciones sin datos detectadas')}</small></div>
    </div>
    <ol class="ag-diag-list">${rows}</ol>
  </div>`;
}

function renderStory(root, data) {
  const { items, quiz, today, a7, checks, helpers } = data;
  const quizMode = !!answers;
  let list = quizMode && quiz.length ? quiz : filterItems(data);
  if (!list.length) { filter = 'all'; list = items; }
  position = clamp(position, 0, list.length - 1);

  const item = list[position], { h, group, authors, act } = item;
  const est = OPEN.includes(item.verdict?.v) ? (helpers?.estimate ? helpers.estimate(h, checks, a7) : item.est) : null;
  const story = STORIES[h.id]?.();
  const [, symbol, label] = GROUPS[group];
  const pending = quizMode && answers[position] === undefined;
  const answeredCount = quizMode ? answers.filter(x => x !== undefined).length : 0;
  const finished = quizMode && answeredCount === list.length;
  const score = quizMode ? answers.filter((a, i) => a === list[i].group).length : 0;

  root.querySelectorAll('[data-result]').forEach(b => b.setAttribute('aria-pressed', String(!quizMode && b.dataset.result === filter)));
  root.querySelectorAll('[data-act]').forEach(b => b.setAttribute('aria-pressed', String(!quizMode && b.dataset.act === filter)));
  root.querySelectorAll('.ag-pip').forEach(b => b.classList.toggle('is-current', !quizMode && Number(b.dataset.pip) === item.idx));

  root.querySelector('[data-clear]').hidden = filter === 'all' && !quizMode;
  root.querySelector('[data-quiz]').hidden = !quiz.length || quizMode;
  root.querySelector('.ag-mode').textContent = quizMode ? t('Prueba tu intuición') : `${act.code()} · ${act.title()}`;
  root.querySelector('.ag-page').textContent = showSummary ? `${quiz.length} / ${quiz.length}` : `${pad(position + 1)} / ${pad(list.length)}`;

  const prevBtn = root.querySelector('[data-step="-1"]');
  const nextBtn = root.querySelector('[data-step="1"]');
  if (showSummary && quizMode) {
    prevBtn.hidden = false;
    prevBtn.textContent = `← ${t('Revisar respuestas')}`;
    nextBtn.hidden = false;
    nextBtn.textContent = `${t('Volver a jugar')} ↻`;
  } else if (quizMode) {
    prevBtn.hidden = position === 0;
    prevBtn.textContent = `← ${t('Anterior')}`;
    nextBtn.hidden = pending;
    nextBtn.textContent = position === list.length - 1 ? `${t('Ver radiografía')} →` : `${t('Siguiente pregunta')} →`;
  } else {
    prevBtn.hidden = list.length < 2;
    prevBtn.textContent = `← ${t('Anterior')}`;
    nextBtn.hidden = list.length < 2;
    nextBtn.textContent = `${t('Siguiente')} →`;
  }

  const storyEl = root.querySelector('.ag-story');
  if (showSummary && quizMode) {
    storyEl.innerHTML = renderSummary(data);
    return;
  }

  const qtrack = quizMode ? `<div class="ag-qtrack" aria-label="${t('Progreso del reto')}">${list.map((qItem, i) => {
    const a = answers[i], st = a === undefined ? '' : a === qItem.group ? 'is-ok' : 'is-miss';
    return `<button type="button" class="ag-qpip ${st}${i === position ? ' is-current' : ''}" data-qpos="${i}" ${a === undefined && i > answeredCount ? 'disabled' : ''} title="${esc(tr(qItem.h.titulo))}">${i + 1}</button>`;
  }).join('')}</div>` : '';

  const due = h.plazo < today;
  const whenTxt = helpers?.when ? helpers.when(h, today) : '';
  const feedback = quizMode && !pending ? `<div class="ag-feedback">
    <span>${answers[position] === group ? t('¡Acertaste!') : t('Tu respuesta fue «{choice}».', { choice: GROUPS[answers[position]][2]() })}</span>
    <b>${finished ? t('Resultado final') : t('Aciertos')} · ${score}/${answeredCount}</b>
  </div>` : '';

  const estHead = est ? (helpers?.estLabel ? helpers.estLabel(est) : est.sentido ? L(est, 'sentido') : tr(est.v)) : '';
  const estBody = est ? (est.ready ? est.texto : est.texto ? L(est, 'texto') : '') : '';
  const estBox = !quizMode && est ? `<div class="ag-est-box">
    <span class="ag-est-k">${t('Pista hoy (estimación provisional)')} · ${esc(estHead)}</span>
    ${estBody ? `<p>${esc(estBody)}</p>` : ''}
  </div>` : '';

  const authorsLine = !quizMode && authors ? `<p class="ag-authors"><span class="ag-authors-k">${t('Autores')}:</span> <span class="val ${cls(authors.v)}">${esc(tr(authors.v))}</span> ${esc(authors.texto ? tr(authors.texto) : '')}</p>` : '';

  const answer = `${feedback}<div class="ag-answer">
      <div class="ag-answer-head">
        ${due && group === 4
          ? `<span class="ag-tag ag-g-over">! ${t('Plazo vencido · revisión editorial pendiente')}</span>`
          : `<span class="ag-tag ag-g${group}">${symbol} ${label()}</span>`}
        <span class="ag-date">${t('Plazo del relato')} · ${esc(fmtDate(h.plazo))}</span>
      </div>
      <p>${esc(explanation(item, story, data))}</p>
    </div>
    ${renderStoryViz(item, data)}
    ${estBox}
    ${authorsLine}
    <div class="ag-story-foot"><a href="#hito-${esc(h.id)}" data-jump>${t('Ver datos y fuentes')} ↘</a></div>`;

  storyEl.innerHTML = `${qtrack}
    <div class="ag-story-meta">
      <span class="ag-act-badge">${esc(act.code())} · ${esc(act.years)}</span>
      <span class="ag-date">${esc(tr(h.plazo_texto))} (${esc(fmtDate(h.plazo))})${whenTxt ? ` · ${esc(whenTxt)}` : ''}</span>
      ${due && group === 4 ? `<span class="ag-due-warn">${t('Plazo vencido')}</span>` : ''}
    </div>
    <h2>${esc(story?.question || tr(h.titulo))}</h2>
    <p class="ag-pred">${esc(story?.prediction || tr(h.prediccion))}</p>
    ${story?.jargon ? `<div class="ag-jargon"><span class="ag-jargon-k">${t('En cristiano')}</span><p>${esc(story.jargon)}</p></div>` : ''}
    ${pending ? renderChoices(h) : answer}`;
}

export function focusGuideHito(root, id) {
  if (!root || !lastData) return;
  const idx = lastData.items.findIndex(x => x.h.id === id);
  if (idx < 0) return;
  answers = null;
  showSummary = false;
  filter = 'all';
  position = idx;
  renderStory(root, lastData);
}

let lastData = null;

export function renderGuide(root, all, checks, today, ind, a7, helpers = null) {
  if (!root) return;
  if (!all.length) { root.replaceChildren(); return; }
  const data = { ...guideData(all, checks, today, a7), ind, a7, helpers };
  lastData = data;
  const { items, counts, overdueCount, acts, activeAct, next, nextCount } = data;
  const verifiedN = counts[0] + counts[1] + counts[2];
  const nowIdx = items.findIndex(x => x.h.plazo >= today);
  const ends = (a7?.escenario?.desenlaces || []).map(x => `<a class="ag-end" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(tr(x.nombre))} ↗</a>`).join('');

  root.innerHTML = `<div class="ag-shell">
    <div class="ag-arc" role="group" aria-label="${t('Actos del relato')}">
      ${acts.map(a => `<button type="button" class="ag-act-btn${a.id === activeAct ? ' is-live' : ''}" data-act="${a.id}" aria-pressed="false">
        <span class="ag-act-top"><b>${esc(a.code())} · ${esc(a.years)}</b>${a.id === activeAct ? `<em>${t('En juego')}</em>` : ''}</span>
        <span class="ag-act-name">${esc(a.title())}</span>
        <small>${tn(a.count, ['{n} predicción', '{n} predicciones'])}</small>
      </button>`).join('')}
      ${ends ? `<div class="ag-arc-ends"><span class="ag-arc-ek">${t('Dos finales (oct 2027)')}</span><div>${ends}</div></div>` : ''}
    </div>

    <div class="ag-board">
      <div class="ag-score">
        <div class="ag-label"><span>${t('Explorar por resultado')}</span><time datetime="${today}">${esc(fmtDate(today))}</time></div>
        <div class="ag-count"><b>${verifiedN}</b> / ${all.length} <span>${t('comprobadas con datos públicos')}</span></div>
        <div class="ag-meter" role="group" aria-label="${t('Regla cronológica de las {n} predicciones', { n: all.length })}">
          ${items.map((it, i) => `${i === nowIdx ? `<span class="ag-now-mark" title="${t('Hoy')}"><b>${t('HOY')}</b></span>` : ''}<button type="button" class="ag-pip ${it.overdue ? 'ag-g-over' : `ag-g${it.group}`}" data-pip="${it.idx}" title="${esc(`${fmtDate(it.h.plazo)} · ${tr(it.h.titulo)}`)}" aria-label="${esc(`${pad(i + 1)}: ${tr(it.h.titulo)}`)}"></button>`).join('')}
        </div>
        <div class="ag-score-list">
          ${GROUPS.map(([, symbol, label], i) => {
            const n = i === 4 ? counts[4] - overdueCount : counts[i];
            return `<button type="button" data-result="${i}" ${n ? '' : 'disabled'}>
            <span class="ag-g${i}">${symbol}</span><span class="ag-s-lbl">${label()}</span><b>${n}</b></button>`;
          }).join('')}
          ${overdueCount ? `<button type="button" data-result="overdue"><span class="ag-g-over">!</span><span class="ag-s-lbl">${t('Plazo vencido')}</span><b>${overdueCount}</b></button>` : ''}
        </div>
        <p class="ag-score-note">${t('Las predicciones describen un futuro posible. El recuento indica cuánto hemos podido medir, no la probabilidad de que ocurra.')}</p>
      </div>

      <div class="ag-reader">
        <div class="ag-label">
          <span class="ag-mode"></span>
          <span class="ag-page"></span>
          <button type="button" data-clear>${t('Ver todas')}</button>
          <button type="button" data-quiz>⚡ ${t('Prueba tu intuición')}</button>
        </div>
        <div class="ag-story" aria-live="polite" aria-atomic="true"></div>
        <div class="ag-controls">
          <button type="button" data-step="-1" aria-label="${t('Pregunta anterior')}"></button>
          <button type="button" data-step="1"></button>
        </div>
      </div>
    </div>

    <div class="ag-nav">
      ${next ? `<button type="button" data-result="next" title="${t('Ver las predicciones de esta fecha')}">${t('Próximo plazo')} · ${esc(fmtDate(next))} · ${tn(nextCount, ['{n} predicción', '{n} predicciones'])} →</button>` : ''}
      <a href="#a7-about" data-jump>${t('Qué es AI 2027')} ↓</a>
      <a href="#a7-cal-h" data-jump>${t('Ver el calendario')} ↓</a>
      <a href="#a7-entries" data-jump>${t('Ir a las {n} fichas', { n: all.length })} ↓</a>
    </div>
  </div>`;

  renderStory(root, data);

  root.onclick = ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    const fromOutsideReader = !b.closest('.ag-reader');
    if (b.hasAttribute('data-quiz') || b.hasAttribute('data-restart')) {
      answers = [];
      showSummary = false;
      position = 0;
    } else if (b.dataset.pip !== undefined) {
      const targetIdx = Number(b.dataset.pip);
      answers = null;
      showSummary = false;
      filter = 'all';
      position = data.items.findIndex(x => x.idx === targetIdx);
      if (position < 0) position = 0;
    } else if (b.dataset.qpos !== undefined) {
      showSummary = false;
      position = Number(b.dataset.qpos);
    } else if (b.dataset.qreview !== undefined) {
      showSummary = false;
      position = Number(b.dataset.qreview);
    } else if (b.dataset.choice !== undefined) {
      answers[position] = Number(b.dataset.choice);
    } else if (b.dataset.step) {
      const step = Number(b.dataset.step);
      if (answers && showSummary && step > 0) {
        answers = [];
        showSummary = false;
        position = 0;
      } else if (answers && showSummary && step < 0) {
        showSummary = false;
        position = data.quiz.length - 1;
      } else if (answers && step > 0 && position >= data.quiz.length - 1) {
        showSummary = true;
      } else {
        const listLen = answers ? data.quiz.length : filterItems(data).length || data.items.length;
        position = answers ? clamp(position + step, 0, listLen - 1) : (position + step + listLen) % listLen;
      }
    } else if (b.dataset.act) {
      answers = null;
      showSummary = false;
      filter = filter === b.dataset.act ? 'all' : b.dataset.act;
      position = 0;
    } else if (b.hasAttribute('data-clear')) {
      answers = null;
      showSummary = false;
      filter = 'all';
      position = 0;
    } else if (b.dataset.result) {
      answers = null;
      showSummary = false;
      filter = filter === b.dataset.result ? 'all' : b.dataset.result;
      position = 0;
    }
    renderStory(root, data);
    const reader = root.querySelector('.ag-reader');
    if (answers && !showSummary && (b.hasAttribute('data-quiz') || b.dataset.step || b.dataset.qpos !== undefined)) {
      const focus = reader.querySelector('[data-choice], [data-step="1"]:not([hidden])');
      focus?.focus({ preventScroll: true });
    }
    const top = document.querySelector('#topfix')?.getBoundingClientRect().bottom || 0;
    if (reader.getBoundingClientRect().top < top || (fromOutsideReader && reader.getBoundingClientRect().bottom > window.innerHeight)) {
      reader.scrollIntoView({ block: 'start' });
    }
  };

  root.onkeydown = ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (answers && !showSummary && ['1', '2', '3', '4'].includes(ev.key) && answers[position] === undefined) {
      const btn = root.querySelector(`[data-choice="${Number(ev.key) - 1}"]`);
      if (btn) { ev.preventDefault(); btn.click(); }
      return;
    }
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      if (ev.target.closest('a, summary, input, select')) return;
      const step = ev.key === 'ArrowLeft' ? '-1' : '1';
      const btn = root.querySelector(`[data-step="${step}"]`);
      if (btn && !btn.hidden) { ev.preventDefault(); btn.click(); }
    }
  };
}
