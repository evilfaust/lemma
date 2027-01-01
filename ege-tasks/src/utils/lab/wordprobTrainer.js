/**
 * Тренажёр «Текстовые задачи» (база №20, профиль №10; лаборатория 3.9.653):
 * от условия к таблице и уравнению.
 *
 * Шаги (`stageGame.js`): unknown — что взять за x · cell — клетка таблицы
 * (повторяется) · eq — уравнение · solve — его (положительный) корень ·
 * value — ответ на вопрос задачи, если спрашивали не x. Числа строятся от
 * ответа. Выражение — { tex, f }: неверный вариант отбрасывается, если при
 * верном x равен верному. Сторож — `__tests__/labWordprobTrainer.test.js`
 * (независимый пересчёт по числам из условия).
 */
import { choiceStage, generatorOf, stageLadder } from './stageGame';
import { plural as pluralOf } from '../egeBase15Tasks';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['unknown', 'cell', 'eq', 'solve', 'value'];
export const STEP_NAMES = { unknown: 'Что за x', cell: 'Таблица', eq: 'Уравнение', solve: 'Решение', value: 'Ответ' };
export const LADDER_LABELS = {
  unknown: 'Реши, что обозначить за x',
  cell: 'Заполни таблицу',
  eq: 'Составь уравнение',
  solve: 'Реши уравнение',
  value: 'Ответь на вопрос задачи',
};

// ─── Выражения ───────────────────────────────────────────────────────────────
const plural = (n, ...forms) => pluralOf(n, forms);
const dec = (v) => String(Math.round(v * 1e6) / 1e6).replace('.', '{,}');
const say = (v) => `$${dec(v)}$`;
const E = (tex, f) => ({ tex, f });
const C = (v) => E(dec(v), () => v);
const X = E('x', x => x);
/** x ± k */
const plus = (k) => E(k < 0 ? `x - ${dec(-k)}` : `x + ${dec(k)}`, x => x + k);
/** k·(выражение): 3x, 3(x + 5). */
const times = (k, e) => (k === 1 ? e : e.tex === 'x' ? E(`${dec(k)}x`, x => k * x) : E(`${dec(k)}\\left(${e.tex}\\right)`, x => k * e.f(x)));
const over = (a, b) => E(`\\dfrac{${a.tex}}{${b.tex}}`, x => a.f(x) / b.f(x));
const join = (op, ...es) => E(es.map(e => e.tex).join(` ${op} `), x => es.slice(1).reduce((s, e) => (op === '+' ? s + e.f(x) : s - e.f(x)), es[0].f(x)));
const eqn = (l, r) => E(`${l.tex} = ${r.tex}`, x => l.f(x) - r.f(x));
const W = (e, why) => ({ ...e, why });

// ─── Сборка ──────────────────────────────────────────────────────────────────
/**
 * p: { story, x (верный корень), unknown: { ok, wrongs: [[текст, why]] } | null,
 * cols, rows: [{ name, cells }], asks: [{ at: [строка, столбец], what, wrongs }],
 * eq: { ok, wrongs, lead }, solveHint, ask: { v, label, hint } | null, unit }
 */
function build(p, R) {
  const near = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
  const hidden = (from) => new Set(p.asks.slice(from).map(a => a.at.join()));
  const table = (from, ask) => ({
    cols: p.cols,
    rows: p.rows.map((r, i) => ({ name: r.name, cells: r.cells.map((c, j) => (ask && ask[0] === i && ask[1] === j ? '?' : hidden(from).has(`${i},${j}`) ? '' : c ? c.tex : '')) })),
  });
  const stages = [];
  if (p.unknown) {
    stages.push(choiceStage('unknown', { text: p.unknown.ok }, p.unknown.wrongs.map(([text, why]) => ({ text, why })), R, {
      leadText: 'Пусть $x$ — это…', factText: `$x$ — ${p.unknown.ok}`, factLabel: 'Обозначим', ariaLabel: 'Что обозначить за x', empty: 'Выбери, что обозначить за x.',
    }));
  }
  p.asks.forEach((a, k) => {
    const ok = p.rows[a.at[0]].cells[a.at[1]];
    const st = choiceStage('cell', { tex: ok.tex }, R.shuffle(a.wrongs.filter(w => w && !near(w.f(p.x), ok.f(p.x)))), R, {
      leadText: `${a.what}:`, ariaLabel: a.what, empty: 'Выбери, что записать в клетку.',
    });
    stages.push(st && { ...st, table: table(k + 1, a.at) });
  });
  const eq = choiceStage('eq', { tex: p.eq.ok.tex }, R.shuffle(p.eq.wrongs.filter(w => w && !near(w.f(p.x), 0))), R, {
    leadText: p.eq.lead, fact: p.eq.ok.tex, factLabel: 'Уравнение', ariaLabel: 'Варианты уравнения', empty: 'Выбери уравнение.',
  });
  stages.push(eq && { ...eq, table: table(p.asks.length) });
  const solve = { key: 'solve', kind: 'value', v: p.x, label: 'x', hint: p.solveHint, fact: `x = ${dec(p.x)}`, factLabel: 'Корень' };
  stages.push(solve);
  const v = p.ask ? p.ask.v : p.x;
  if (p.ask) stages.push({ key: 'value', kind: 'value', v, label: p.ask.label, hint: p.ask.hint });
  return stages.every(Boolean) ? { stages, v } : null;
}

// ─── Движение ────────────────────────────────────────────────────────────────
const MOVE = ['$v$, км/ч', '$t$, ч', '$S$, км'];
const SPEED_WHY = (k, more) => `Сказано: **на** ${k} км/ч ${more ? 'больше' : 'меньше'} — это ${more ? 'сложение' : 'вычитание'}.`;
const T_WHY = 'Время — это путь, делённый на скорость: $t = \\dfrac{S}{v}$.';
const S_WHY = 'Путь — это скорость, умноженная на время: $S = v\\cdot t$.';
const h = (n) => `${say(n)} ${Number.isInteger(n) ? plural(n, 'час', 'часа', 'часов') : 'часа'}`;

function toward(R) {
  const [who, lo, hi] = R.pick([['автомобиля', 45, 80], ['велосипедиста', 10, 20], ['поезда', 50, 90], ['мотоциклиста', 40, 70]]);
  const one = who === 'поезда' ? 'одного поезда' : `одного ${who.replace(/а$/, 'а')}`;
  const v = R.ri(lo, hi), k = R.ri(2, Math.round(lo / 4) + 2), t = R.ri(2, 5), S = t * (2 * v + k), fast = R.chance(0.4);
  const a = times(t, X), b = times(t, plus(k));
  return {
    story: `Из городов A и B, расстояние между которыми ${say(S)} км, навстречу друг другу одновременно выехали два ${who} и встретились через ${h(t)}. Скорость ${one} на ${say(k)} км/ч больше скорости другого. Найдите скорость ${fast ? 'того, который ехал быстрее' : 'того, который ехал медленнее'}. Ответ дайте в км/ч.`,
    x: v,
    unknown: { ok: 'скорость того, кто едет медленнее', wrongs: [['расстояние между городами', 'Расстояние уже известно — оно дано в условии.'], ['время до встречи', `Время известно: ${h(t)}. Неизвестны скорости.`]] },
    cols: MOVE, rows: [{ name: 'Медленный', cells: [X, C(t), a] }, { name: 'Быстрый', cells: [plus(k), C(t), b] }],
    asks: [
      { at: [1, 0], what: 'Скорость быстрого', wrongs: [W(plus(-k), SPEED_WHY(k, true)), W(times(k, X), SPEED_WHY(k, true))] },
      { at: [1, 2], what: 'Путь быстрого до встречи', wrongs: [W(over(plus(k), C(t)), S_WHY), W(E(`x + ${dec(k)} + ${t}`, x => x + k + t), S_WHY)] },
    ],
    eq: {
      lead: `Вместе они проехали всё расстояние, ${say(S)} км:`, ok: eqn(join('+', a, b), C(S)),
      wrongs: [W(eqn(join('-', b, a), C(S)), 'Едут **навстречу**: пройденные пути вместе составляют всё расстояние — их складываем.'), W(eqn(a, b), 'Пути не равны: быстрый проехал больше. Вместе они проехали всё расстояние.')],
    },
    solveHint: `Раскрой скобки: $${dec(2 * t)}x + ${dec(t * k)} = ${dec(S)}$.`,
    ask: fast ? { v: v + k, label: 'v', hint: `Спрашивают скорость **быстрого**: $x + ${k}$.` } : null,
  };
}
function chase(R) {
  const v1 = R.pick([4, 5, 6, 12, 15]), v2 = v1 + R.pick(v1 < 10 ? [6, 8, 10, 12] : [3, 5, 15, 20, 30]), h0 = R.pick([1, 2, 3]);
  const x = v1 * h0 / (v2 - v1);
  if (x > 6 || !Number.isInteger(x * 4)) return null;
  const S = v2 * x, dist = R.chance(0.5) && Number.isInteger(S);
  const [A, B, out, outB] = v1 < 10 ? ['пешеход', 'велосипедист', 'вышел', 'выехал'] : ['велосипедист', v2 - v1 >= 15 ? 'мотоциклист' : 'второй велосипедист', 'выехал', 'выехал'];
  const a = times(v1, plus(h0)), b = times(v2, X);
  return {
    story: `Из посёлка ${out} ${A} со скоростью ${say(v1)} км/ч. Через ${h(h0)} из того же посёлка вслед за ним ${outB} ${B} со скоростью ${say(v2)} км/ч. ${dist ? 'На каком расстоянии от посёлка (в км) второй догонит первого?' : 'Через сколько часов после своего выезда второй догонит первого?'}`,
    x,
    unknown: { ok: 'время второго до встречи', wrongs: [['скорость второго', 'Обе скорости даны в условии. Неизвестно время.'], ['разница во времени', `Она дана: ${h(h0)}.`]] },
    cols: MOVE, rows: [{ name: 'Первый', cells: [C(v1), plus(h0), a] }, { name: 'Второй', cells: [C(v2), X, b] }],
    asks: [
      { at: [0, 1], what: 'Время первого до встречи', wrongs: [W(plus(-h0), `Первый отправился **раньше** — он в пути дольше, на ${h(h0)}.`), W(X, `Первый отправился раньше на ${h(h0)}: время разное.`)] },
      { at: [0, 2], what: 'Путь первого до встречи', wrongs: [W(E(`${v1}x + ${h0}`, t => v1 * t + h0), `${S_WHY} Умножается вся скобка.`), W(over(plus(h0), C(v1)), S_WHY)] },
    ],
    eq: {
      lead: 'В момент встречи оба прошли от посёлка одно и то же расстояние:', ok: eqn(a, b),
      wrongs: [W(eqn(times(v1, X), times(v2, plus(h0))), 'Дольше в пути **первый**: $x + ' + h0 + '$ — его время.'), W(eqn(join('+', a, b), C(v1 * h0)), 'Второй **догоняет** первого: пути равны, а не складываются.')],
    },
    solveHint: `Раскрой скобку и собери $x$: $${dec(v2 - v1)}x = ${dec(v1 * h0)}$.`,
    ask: dist ? { v: S, label: 'S', hint: `Спрашивают **расстояние**: $S = ${v2}\\cdot x$.` } : null,
  };
}

/** Два исполнителя, одна работа: S/x − S/(x + k) = h (гонка и детали). */
function pairDiff(R, kind) {
  const race = kind === 'race';
  const v = race ? R.ri(6, 24) : R.ri(5, 30), k = R.ri(1, race ? 8 : 6), d = R.pick(race ? [1, 2, 3, 4] : [1, 2, 3, 5]);
  const N = d * v * (v + k) / k;
  if (!Number.isInteger(N) || N > (race ? 260 : 900) || N < (race ? 20 : 30)) return null;
  const fast = R.chance(0.35);
  const tSlow = over(C(N), X), tFast = over(C(N), plus(k));
  const t = race ? {
    story: `Два велосипедиста одновременно отправились в пробег на ${say(N)} км. Первый ехал со скоростью, на ${say(k)} км/ч большей, чем второй, и прибыл к финишу на ${h(d)} раньше второго. Найдите скорость велосипедиста, пришедшего к финишу ${fast ? 'первым' : 'вторым'}. Ответ дайте в км/ч.`,
    ok: 'скорость второго велосипедиста', w: ['длину пробега', 'Она дана в условии.'], w2: ['разность скоростей', `Она дана: ${k} км/ч.`],
    cols: MOVE, a: 'Первый', b: 'Второй', vq: 'Скорость первого', tq: 'Время первого', why: SPEED_WHY(k, true), tw: T_WHY,
    lead: `Первый приехал на ${h(d)} раньше, его время меньше:`, label: 'v', whoV: 'скорость **первого**',
  } : {
    story: `На изготовление ${say(N)} деталей первый рабочий тратит на ${h(d)} меньше, чем второй рабочий на изготовление ${say(N)} таких же деталей. Известно, что первый рабочий за час делает на ${say(k)} ${plural(k, 'деталь', 'детали', 'деталей')} больше, чем второй. Сколько деталей за час делает ${fast ? 'первый' : 'второй'} рабочий?`,
    ok: 'число деталей второго за час', w: ['число всех деталей', 'Оно дано в условии.'], w2: ['на сколько деталей в час первый делает больше', `Это дано: на ${k}.`],
    cols: ['деталей за час', '$t$, ч', 'всего деталей'], a: 'Первый', b: 'Второй', vq: 'Первый за час', tq: 'Время первого', why: `Сказано: **на** ${k} больше — это сложение.`, tw: 'Время — это вся работа, делённая на работу за час.',
    lead: `Первый тратит на ${h(d)} меньше:`, label: '\\text{Первый}', whoV: 'производительность **первого**',
  };
  return {
    story: t.story, x: v, unknown: { ok: t.ok, wrongs: [t.w, t.w2] },
    cols: t.cols, rows: [{ name: t.a, cells: [plus(k), tFast, C(N)] }, { name: t.b, cells: [X, tSlow, C(N)] }],
    asks: [
      { at: [0, 0], what: t.vq, wrongs: [W(plus(-k), t.why), W(times(k, X), t.why)] },
      { at: [0, 1], what: t.tq, wrongs: [W(over(plus(k), C(N)), t.tw), W(times(N, plus(k)), t.tw)] },
    ],
    eq: {
      lead: t.lead, ok: eqn(join('-', tSlow, tFast), C(d)),
      wrongs: [W(eqn(join('-', tFast, tSlow), C(d)), 'Больше времени у того, кто медленнее: из **большего** вычитаем меньшее.'), W(eqn(join('+', tSlow, tFast), C(d)), `${d} — это **разница** времён, а не их сумма.`)],
    },
    solveHint: `Умножь на $x(x + ${k})$: получится $x^{2} + ${k === 1 ? '' : k}x - ${dec(N * k / d)} = 0$. Нужен положительный корень.`,
    ask: fast ? { v: v + k, label: t.label, hint: `Спрашивают ${t.whoV}: $x + ${k}$.` } : null,
  };
}

function river(R) {
  const own = R.chance(0.65), c = R.ri(1, 5), v = R.ri(c + 4, 24), total = R.chance(0.4);
  const d = total ? null : R.ri(1, 4);
  let S, T;
  if (total) {
    S = (v * v - c * c) / (R.pick([1, 2, 4, 1]));
    T = 2 * v * S / (v * v - c * c);
    if (!Number.isInteger(S) || !Number.isInteger(T) || T > 20) return null;
  } else S = d * (v * v - c * c) / (2 * c);
  if (!Number.isInteger(S) || S > 320 || S < 15) return null;
  const down = own ? plus(c) : E(`${v} + x`, x => v + x), up = own ? plus(-c) : E(`${v} - x`, x => v - x);
  const tD = over(C(S), down), tU = over(C(S), up);
  const given = own ? `скорость течения равна ${say(c)} км/ч` : `скорость лодки в неподвижной воде равна ${say(v)} км/ч`;
  const ask = own ? 'скорость лодки в неподвижной воде' : 'скорость течения';
  const upWrong = own
    ? [W(down, 'Против течения река **мешает**: её скорость вычитаем.'), W(E(`${c} - x`, x => c - x), 'Из скорости лодки вычитаем скорость течения, а не наоборот.')]
    : [W(down, 'Против течения река **мешает**: её скорость вычитаем.'), W(E(`x - ${v}`, x => x - v), 'Из скорости лодки вычитаем скорость течения, а не наоборот.')];
  return {
    story: total
      ? `Моторная лодка прошла ${say(S)} км по течению реки и вернулась обратно, затратив на весь путь ${h(T)}. Найдите ${ask}, если ${given}. Ответ дайте в км/ч.`
      : `Моторная лодка прошла против течения реки ${say(S)} км и вернулась в пункт отправления, затратив на обратный путь на ${h(d)} меньше. Найдите ${ask}, если ${given}. Ответ дайте в км/ч.`,
    x: own ? v : c,
    unknown: { ok: ask, wrongs: [[own ? 'скорость течения' : 'собственную скорость лодки', 'Она дана в условии.'], ['расстояние', 'Расстояние дано в условии.']] },
    cols: MOVE, rows: [{ name: 'По течению', cells: [down, tD, C(S)] }, { name: 'Против течения', cells: [up, tU, C(S)] }],
    asks: [
      { at: [1, 0], what: 'Скорость против течения', wrongs: upWrong },
      { at: [1, 1], what: 'Время против течения', wrongs: [W(over(up, C(S)), T_WHY), W(E(`${dec(S)}\\left(${up.tex}\\right)`, x => S * up.f(x)), T_WHY)] },
    ],
    eq: total ? {
      lead: `На весь путь ушло ${h(T)}:`, ok: eqn(join('+', tD, tU), C(T)),
      wrongs: [W(eqn(join('-', tU, tD), C(T)), `${T} — это время на **весь** путь, туда и обратно: времена складываем.`), W(eqn(over(C(2 * S), X), C(T)), 'Скорости туда и обратно разные: время считаем отдельно для каждой части.')],
    } : {
      lead: `По течению — на ${h(d)} быстрее:`, ok: eqn(join('-', tU, tD), C(d)),
      wrongs: [W(eqn(join('-', tD, tU), C(d)), 'Против течения лодка идёт **дольше**: из большего времени вычитаем меньшее.'), W(eqn(join('+', tU, tD), C(d)), `${d} — это **разница** времён, а не их сумма.`)],
    },
    solveHint: `Умножь на $${own ? `(x - ${c})(x + ${c})` : `(${v} - x)(${v} + x)`}$ и упрости. Нужен положительный корень${own ? '' : `, меньший ${v}`}.`,
    ask: null,
  };
}

const HALVES = [[60, 90, 72], [40, 60, 48], [30, 60, 40], [60, 84, 70], [50, 75, 60], [45, 90, 60], [70, 105, 84], [56, 84, 67.2], [36, 72, 48], [55, 66, 60], [63, 72, 67.2], [80, 120, 96], [44, 66, 52.8], [42, 84, 56], [20, 80, 32], [15, 60, 24], [12, 24, 16], [90, 110, 99]];
function avgHalves(R) {
  const [a, b, v] = R.pick(HALVES), [v1, v2] = R.chance(0.5) ? [a, b] : [b, a];
  const t1 = over(X, C(v1)), t2 = over(X, C(v2));
  const mean = over(E('2x', x => 2 * x), join('+', t1, t2)), y = E('v', () => v);
  return {
    story: `Первую половину трассы автомобиль проехал со скоростью ${say(v1)} км/ч, а вторую — со скоростью ${say(v2)} км/ч. Найдите среднюю скорость автомобиля на протяжении всего пути. Ответ дайте в км/ч.`,
    x: v, expr: true,
    unknown: { ok: 'половина пути', wrongs: [['скорость на первой половине', 'Обе скорости даны в условии. Неизвестен путь.'], ['среднее арифметическое скоростей', 'Средняя скорость — это весь путь, делённый на всё время, а не среднее скоростей.']] },
    cols: MOVE, rows: [{ name: '1-я половина', cells: [C(v1), t1, X] }, { name: '2-я половина', cells: [C(v2), t2, X] }],
    asks: [{ at: [0, 1], what: 'Время на первой половине', wrongs: [W(over(C(v1), X), T_WHY), W(times(v1, X), T_WHY)] }],
    eq: {
      lead: 'Средняя скорость — весь путь, делённый на всё время:', ok: eqn(y, mean),
      wrongs: [W(eqn(y, E(`\\dfrac{${v1} + ${v2}}{2}`, () => (v1 + v2) / 2)), 'Со средней арифметической верно, только если равны **времена**. Здесь равны пути.'), W(eqn(y, over(X, join('+', t1, t2))), 'Весь путь — это две половины: $2x$.')],
    },
    solveHint: `Вынеси $x$ в знаменателе и сократи: $v = \\dfrac{2}{\\frac{1}{${v1}} + \\frac{1}{${v2}}}$.`, label: 'v', ask: null,
  };
}
function avgParts(R) {
  const v1 = R.pick([40, 50, 60, 70, 80, 90]), v2 = R.pick([45, 50, 60, 75, 80, 100, 110].filter(u => u !== v1)), t1 = R.ri(1, 4), t2 = R.ri(1, 4);
  const S1 = v1 * t1, S2 = v2 * t2, v = (S1 + S2) / (t1 + t2);
  if (!Number.isInteger(v * 5) || t1 === t2 || S1 === S2) return null;
  const y = E('v', () => v);
  return {
    story: `Первые ${say(S1)} км автомобиль ехал со скоростью ${say(v1)} км/ч, а следующие ${say(S2)} км — со скоростью ${say(v2)} км/ч. Найдите среднюю скорость автомобиля на протяжении всего пути. Ответ дайте в км/ч.`,
    x: v, unknown: null,
    cols: MOVE, rows: [{ name: '1-й участок', cells: [C(v1), C(t1), C(S1)] }, { name: '2-й участок', cells: [C(v2), C(t2), C(S2)] }],
    asks: [[0, t1, v1, S1], [1, t2, v2, S2]].map(([i, t, u, S]) => ({
      at: [i, 1], what: `Время на ${i + 1}-м участке`, wrongs: [W(C(t + 1), `${T_WHY} Здесь $${S} : ${u}$.`), W(C(t > 1 ? t - 1 : t + 2), `${T_WHY} Здесь $${S} : ${u}$.`), W(C(t + 0.5), `${T_WHY} Здесь $${S} : ${u}$.`)],
    })),
    eq: {
      lead: 'Средняя скорость — весь путь, делённый на всё время:', ok: eqn(y, E(`\\dfrac{${S1} + ${S2}}{${t1} + ${t2}}`, () => v)),
      wrongs: [W(eqn(y, E(`\\dfrac{${v1} + ${v2}}{2}`, () => (v1 + v2) / 2)), 'Среднее арифметическое скоростей верно, только если равны времена. Здесь они разные.'), W(eqn(y, E(`\\dfrac{${S1} + ${S2}}{2}`, () => (S1 + S2) / 2)), 'Делим на всё **время**, а не на число участков.')],
    },
    solveHint: `Весь путь $${S1 + S2}$ км, всё время $${t1 + t2}$ ч.`, label: 'v', ask: null,
  };
}

// ─── Совместная работа ───────────────────────────────────────────────────────
const PAIRS = [[3, 6, 2], [4, 12, 3], [6, 12, 4], [10, 15, 6], [20, 30, 12], [15, 30, 10], [8, 24, 6], [9, 18, 6], [5, 20, 4], [18, 36, 12], [24, 40, 15], [36, 45, 20], [21, 28, 12], [40, 60, 24], [14, 35, 10], [21, 42, 14], [12, 36, 9], [30, 45, 18], [12, 60, 10], [30, 60, 20]];
function together(R) {
  const [p, q, t] = R.pick(PAIRS), [a, b] = R.chance(0.5) ? [p, q] : [q, p], other = R.chance(0.4);
  const inv = (n) => E(`\\dfrac{1}{${n}}`, () => 1 / n), ix = over(C(1), X);
  const W1 = (n) => `За $${n}$ — вся работа, значит, за единицу времени — $\\dfrac{1}{${n}}$ её часть.`;
  const S = R.pick([
    { a: 'Первая труба', b: 'Вторая труба', u: ['минуту', 'минуты', 'минут'], s: (n) => `наполняет бассейн за ${n}`, both: 'обе трубы, работая вместе', Both: 'Две трубы, работая вместе, наполняют бассейн', q: 'наполнят бассейн' },
    { a: 'Первый рабочий', b: 'Второй рабочий', u: ['час', 'часа', 'часов'], s: (n) => `выполняет заказ за ${n}`, both: 'они, работая вместе,', Both: 'Два рабочих, работая вместе, выполняют заказ', q: 'выполнят заказ' },
    { a: 'Игорь', b: 'Паша', u: ['час', 'часа', 'часов'], s: (n) => `красит забор за ${n}`, both: 'они, работая вместе,', Both: 'Игорь и Паша, работая вместе, красят забор', q: 'покрасят забор' },
  ]);
  const un = (n) => `${say(n)} ${plural(n, ...S.u)}`, per = `за ${S.u[0]}`;
  const cols = [`часть работы ${per}`, 'вся работа, время'];
  if (!other) return {
    story: `${S.a} ${S.s(un(a))}, а ${S.b.replace(/^(Втор)/, (m) => m.toLowerCase())} — за ${un(b)}. За сколько ${S.u[2]} ${S.q} ${S.both.replace(/,$/, '')}?`,
    x: t, unknown: { ok: 'время, за которое справятся вместе', wrongs: [['время первого', 'Оно дано в условии.'], ['вся работа', 'Всю работу удобно принять за 1, а не обозначать буквой.']] },
    cols, rows: [{ name: '1', cells: [inv(a), C(a)] }, { name: '2', cells: [inv(b), C(b)] }, { name: 'Вместе', cells: [ix, X] }].map((r, i) => ({ ...r, name: [S.a, S.b, 'Вместе'][i] })),
    asks: [{ at: [0, 0], what: `Часть работы ${per} — ${S.a.toLowerCase() === 'игорь' ? 'Игорь' : S.a.toLowerCase()}`, wrongs: [W(C(a), W1(a)), W(E(`1 - \\dfrac{1}{${a}}`, () => 1 - 1 / a), W1(a))] }],
    eq: {
      lead: `${per[0].toUpperCase()}${per.slice(1)} вместе делают сумму своих частей:`, ok: eqn(join('+', inv(a), inv(b)), ix),
      wrongs: [W(eqn(E(`${a} + ${b}`, () => a + b), X), 'Времена не складываются: вместе работают **быстрее** каждого. Складываем части работы.'), W(eqn(E(`\\dfrac{${a} + ${b}}{2}`, () => (a + b) / 2), X), 'Среднее время ни при чём: вместе работают быстрее каждого.')],
    },
    solveHint: `Сложи дроби слева и переверни: $x = \\dfrac{${a}\\cdot ${b}}{${a} + ${b}}$.`, ask: null,
  };
  return {
    story: `${S.Both} за ${un(t)}. ${S.a}, работая отдельно, ${S.s(un(a))}. За сколько ${S.u[2]} это сделает ${S.b.replace(/^(Втор)/, (m) => m.toLowerCase())}, работая отдельно?`,
    x: b, unknown: { ok: `время, за которое справится ${S.b.replace(/^(Втор)/, (m) => m.toLowerCase())}`, wrongs: [['время вместе', 'Оно дано в условии.'], ['вся работа', 'Всю работу удобно принять за 1, а не обозначать буквой.']] },
    cols, rows: [{ name: S.a, cells: [inv(a), C(a)] }, { name: S.b, cells: [ix, X] }, { name: 'Вместе', cells: [inv(t), C(t)] }],
    asks: [{ at: [2, 0], what: `Часть работы ${per} — вместе`, wrongs: [W(C(t), W1(t)), W(inv(a + t), W1(t))] }],
    eq: {
      lead: `${per[0].toUpperCase()}${per.slice(1)} вместе делают сумму своих частей:`, ok: eqn(join('+', inv(a), ix), inv(t)),
      wrongs: [W(eqn(E(`${a} + x`, x => a + x), C(t)), 'Времена не складываются: складываем **части работы** за единицу времени.'), W(eqn(join('+', inv(a), inv(t)), ix), `$\\dfrac{1}{${t}}$ — это уже **вместе**: часть второго — разность.`)],
    },
    solveHint: `$\\dfrac{1}{x} = \\dfrac{1}{${t}} - \\dfrac{1}{${a}}$. Вычти дроби и переверни.`, ask: null,
  };
}

// ─── Смеси и проценты ────────────────────────────────────────────────────────
const pc = (p) => dec(p / 100);
const PC_WHY = (p) => `$${p}\\%$ — это $${pc(p)}$ от целого: умножаем.`;
function alloy(R) {
  const p1 = R.ri(1, 8) * 5, p2 = p1 + R.ri(2, 8) * 5, p3 = R.ri(p1 + 1, p2 - 1), x = R.ri(2, 60);
  const k = x * (2 * p3 - p1 - p2) / (p2 - p3);
  if (k <= 0 || !Number.isInteger(k) || k > 90 || p2 > 70) return null;
  const metal = R.pick(['меди', 'никеля', 'цинка']);
  const m1 = times(p1 / 100, X), m2 = times(p2 / 100, plus(k)), tot = E(`2x + ${k}`, t => 2 * t + k), m3 = times(p3 / 100, tot);
  return {
    story: `Первый сплав содержит ${say(p1)}% ${metal}, второй — ${say(p2)}% ${metal}. Масса второго сплава больше массы первого на ${say(k)} кг. Из этих двух сплавов получили третий сплав, содержащий ${say(p3)}% ${metal}. Найдите массу третьего сплава. Ответ дайте в килограммах.`,
    x, unknown: { ok: 'масса первого сплава', wrongs: [[`доля ${metal} в третьем сплаве`, 'Она дана в условии.'], ['разность масс сплавов', 'Она дана в условии.']] },
    cols: ['масса, кг', `% ${metal}`, `${metal}, кг`],
    rows: [{ name: 'I', cells: [X, C(p1), m1] }, { name: 'II', cells: [plus(k), C(p2), m2] }, { name: 'III', cells: [tot, C(p3), m3] }],
    asks: [
      { at: [2, 0], what: 'Масса третьего сплава', wrongs: [W(plus(k), 'Третий сплав — это первый и второй **вместе**: $x + (x + ' + k + ')$.'), W(E(`2x - ${k}`, t => 2 * t - k), 'Масса второго **больше** на ' + k + ' кг: $x + (x + ' + k + ')$.')] },
      { at: [1, 2], what: `Сколько ${metal} во втором сплаве`, wrongs: [W(times(p2, plus(k)), PC_WHY(p2)), W(E(`${pc(p2)}x + ${k}`, t => p2 / 100 * t + k), `${PC_WHY(p2)} Умножается вся масса, вместе с ${k}.`)] },
    ],
    eq: {
      lead: `Масса ${metal} при сплавлении не меняется:`, ok: eqn(join('+', m1, m2), m3),
      wrongs: [W(eqn(E(`\\dfrac{${p1} + ${p2}}{2}`, () => (p1 + p2) / 2), C(p3)), 'Проценты нельзя просто усреднить: массы сплавов разные.'), W(eqn(join('+', m1, m2), C(p3 / 100)), `Справа — тоже **масса** ${metal}: $${pc(p3)}$ от массы третьего сплава.`)],
    },
    solveHint: `Умножь на 100: $${p1}x + ${p2}(x + ${k}) = ${p3}(2x + ${k})$.`,
    ask: { v: 2 * x + k, label: '\\text{Масса III}', hint: `Спрашивают массу **третьего** сплава: $2x + ${k}$.` },
  };
}
function dilution(R) {
  const V = R.ri(2, 12), p = R.ri(3, 40), w = R.ri(1, 12), x = V * p / (V + w);
  if (!Number.isInteger(x) || V === w) return null;
  const sub = V * p / 100, L = (n) => `${say(n)} ${plural(n, 'литр', 'литра', 'литров')}`;
  return {
    story: `В сосуд, содержащий ${L(V)} ${say(p)}-процентного водного раствора некоторого вещества, добавили ${L(w)} воды. Сколько процентов составляет концентрация получившегося раствора?`,
    x, unknown: { ok: 'концентрация нового раствора, %', wrongs: [['объём нового раствора', 'Он находится сразу: к раствору добавили воду.'], ['объём воды', 'Он дан в условии.']] },
    cols: ['объём, л', '%', 'вещества, л'],
    rows: [{ name: 'Было', cells: [C(V), C(p), C(sub)] }, { name: 'Вода', cells: [C(w), C(0), C(0)] }, { name: 'Стало', cells: [C(V + w), X, C(sub)] }],
    asks: [
      { at: [0, 2], what: 'Сколько вещества было', wrongs: [W(C(V * p), PC_WHY(p)), W(C(sub * 10), PC_WHY(p)), W(C(V - sub), 'Это вода. Вещества — ' + p + '% раствора.')] },
      { at: [2, 0], what: 'Объём нового раствора', wrongs: [W(C(V), 'Добавили воду — объём **вырос**.'), W(C(Math.abs(V - w)), 'Воду **добавили**: объёмы складываются.')] },
    ],
    eq: {
      lead: 'Вещества сколько было, столько и осталось:', ok: eqn(E(`\\dfrac{x}{100}\\cdot ${V + w}`, t => t * (V + w) / 100), C(sub)),
      wrongs: [W(eqn(E(`\\dfrac{x}{100}\\cdot ${V}`, t => t * V / 100), C(sub)), `Объём нового раствора — $${V} + ${w}$ л.`), W(eqn(E(`\\dfrac{x}{100}\\cdot ${w}`, t => t * w / 100), C(sub)), 'Концентрация — доля вещества во **всём** растворе, а не в добавленной воде.')],
    },
    solveHint: `$x = \\dfrac{${dec(sub)}}{${V + w}}\\cdot 100$.`, ask: null,
  };
}
function drying(R) {
  const w1 = R.pick([80, 85, 88, 90, 92, 75]), w2 = R.pick([5, 8, 10, 12, 15, 16, 20, 4, 25]), M = R.ri(2, 30);
  const x = M * (100 - w2) / (100 - w1);
  if (!Number.isInteger(x) || x > 320) return null;
  const [A, B, Bn] = R.pick([['Виноград', 'изюм', 'изюма'], ['Свежие грибы', 'сушёные грибы', 'сушёных грибов'], ['Свежие сливы', 'чернослив', 'чернослива']]);
  const many = A !== 'Виноград', gen = { Виноград: 'винограда', 'Свежие грибы': 'свежих грибов', 'Свежие сливы': 'свежих слив' }[A];
  const d1 = 100 - w1, d2 = 100 - w2;
  return {
    story: `${A} ${many ? 'содержат' : 'содержит'} ${say(w1)}% влаги, а ${B} — ${say(w2)}%. Сколько килограммов ${gen} требуется для получения ${say(M)} ${plural(M, 'килограмма', 'килограммов', 'килограммов')} ${Bn}?`,
    x, unknown: { ok: `масса ${gen}`, wrongs: [[`масса ${Bn}`, 'Она дана в условии.'], ['доля влаги', 'Обе доли даны в условии.']] },
    cols: ['масса, кг', 'сухого вещества, %', 'сухого вещества, кг'],
    rows: [{ name: 'Было', cells: [X, C(d1), times(d1 / 100, X)] }, { name: 'Стало', cells: [C(M), C(d2), C(M * d2 / 100)] }],
    asks: [{ at: [0, 1], what: 'Сухого вещества было, %', wrongs: [W(C(w1), `${w1}% — это **влага**, она испаряется. Сухого вещества — остальное.`), W(C(w1 - w2), 'Сухое вещество — это 100% без влаги.')] }],
    eq: {
      lead: 'Вода испаряется, а сухое вещество остаётся:', ok: eqn(times(d1 / 100, X), E(`${pc(d2)}\\cdot ${M}`, () => d2 * M / 100)),
      wrongs: [W(eqn(times(w1 / 100, X), E(`${pc(w2)}\\cdot ${M}`, () => w2 * M / 100)), 'Влаги стало меньше — приравнивать её нельзя. Не меняется **сухое вещество**.'), W(eqn(times(d2 / 100, X), E(`${pc(d1)}\\cdot ${M}`, () => d1 * M / 100)), `До сушки сухого вещества ${d1}%, после — ${d2}%.`)],
    },
    solveHint: `$x = \\dfrac{${pc(d2)}\\cdot ${M}}{${pc(d1)}}$.`, ask: null,
  };
}

// ─── Прогрессии ──────────────────────────────────────────────────────────────
const PROG = ['1-й день', 'последний день', 'дней', 'всего'];
const MEAN = 'Сумма прогрессии — полусумма первого и последнего, умноженная на число дней: $S = \\dfrac{a_1 + a_n}{2}\\cdot n$.';
function progDays(R) {
  const n = R.ri(5, 20), A = R.ri(10, 60), S = A * n / 2;
  if (!Number.isInteger(S)) return null;
  return {
    story: `Бригада маляров красит забор длиной ${say(S)} м, ежедневно увеличивая норму покраски на одно и то же число метров. За первый и последний день в сумме бригада покрасила ${say(A)} м забора. Сколько дней бригада красила забор?`,
    x: n, unknown: { ok: 'число дней', wrongs: [['длина забора', 'Она дана в условии.'], ['сколько покрасили в первый день', 'Это найти нельзя и не нужно: известна сумма первого и последнего дня.']] },
    cols: ['1-й и последний день вместе', 'в среднем за день', 'дней', 'всего'], rows: [{ name: 'Метров', cells: [C(A), C(A / 2), X, C(S)] }],
    asks: [{ at: [0, 1], what: 'В среднем за день', wrongs: [W(C(A), 'Это сумма **двух** дней. Среднее — половина.'), W(C(A * 2), 'Среднее за день — половина суммы первого и последнего дня.')] }],
    eq: {
      lead: 'Среднее за день, умноженное на число дней, — весь забор:', ok: eqn(E(`\\dfrac{${A}}{2}\\cdot x`, x => A * x / 2), C(S)),
      wrongs: [W(eqn(times(A, X), C(S)), MEAN), W(eqn(E(`${A} + x`, x => A + x), C(S)), MEAN)],
    },
    solveHint: `$${dec(A / 2)}x = ${S}$.`, ask: null,
  };
}
function progLast(R) {
  const n = R.ri(5, 16), a = R.ri(2, 15), d = R.ri(1, 5), an = a + (n - 1) * d, S = (a + an) * n / 2;
  const m = R.ri(3, n - 1), ask = R.chance(0.6);
  const am = a + (m - 1) * d;
  return {
    story: `Васе надо решить ${say(S)} ${plural(S, 'задачу', 'задачи', 'задач')}. Ежедневно он решает на одно и то же количество задач больше по сравнению с предыдущим днём. Известно, что за первый день Вася решил ${say(a)} ${plural(a, 'задачу', 'задачи', 'задач')}. Определите, сколько задач Вася решил в ${ask ? `${say(m)}-й` : 'последний'} день, если со всеми задачами он справился за ${say(n)} ${plural(n, 'день', 'дня', 'дней')}.`,
    x: an, unknown: { ok: 'сколько задач решил в последний день', wrongs: [['сколько всего задач', 'Это дано в условии.'], ['сколько дней решал', 'Это дано в условии.']] },
    cols: PROG, rows: [{ name: 'Задач', cells: [C(a), X, C(n), C(S)] }], asks: [],
    eq: {
      lead: 'Все задачи — это сумма прогрессии:', ok: eqn(E(`\\dfrac{${a} + x}{2}\\cdot ${n}`, x => (a + x) / 2 * n), C(S)),
      wrongs: [W(eqn(E(`\\left(${a} + x\\right)\\cdot ${n}`, x => (a + x) * n), C(S)), `Потеряно деление на 2. ${MEAN}`), W(eqn(E(`${a} + x\\cdot ${n}`, x => a + x * n), C(S)), `Каждый день число задач разное. ${MEAN}`)],
    },
    solveHint: `$${a} + x = \\dfrac{2\\cdot ${S}}{${n}}$.`,
    ask: ask ? { v: am, label: `a_{${m}}`, hint: `Сначала разность: $d = \\dfrac{x - ${a}}{${n - 1}} = ${d}$, потом $a_{${m}} = ${a} + ${m - 1}\\cdot d$.` } : null,
  };
}

const TEMPLATES = {
  toward, chase, race: (R) => pairDiff(R, 'race'), river, avgHalves, avgParts, details: (R) => pairDiff(R, 'details'), together, alloy, dilution, drying, progDays, progLast,
};
const ALL = Object.keys(TEMPLATES);
/** Какие шаги бывают у вида (value — если спрашивают не x). */
export const TEMPLATE_STEPS = Object.fromEntries(ALL.map(k => [k, [
  ...(k === 'avgParts' ? [] : ['unknown']), ...(k === 'progLast' ? [] : ['cell']), 'eq', 'solve',
  ...(['toward', 'chase', 'race', 'details', 'alloy', 'progLast'].includes(k) ? ['value'] : []),
]]));

export const LEVELS = [
  { name: 'Навстречу и вдогонку', about: 'Скорость, время, путь: первые таблицы и линейное уравнение.', kinds: ['toward', 'chase'] },
  { name: 'Кто быстрее', about: 'Один приехал на час раньше: разность времён.', kinds: ['race'] },
  { name: 'По реке', about: 'По течению скорость больше, против — меньше.', kinds: ['river'] },
  { name: 'Средняя скорость', about: 'Весь путь делим на всё время, а не усредняем скорости.', kinds: ['avgHalves', 'avgParts'] },
  { name: 'Работа: детали', about: 'То же, что движение: вместо скорости — детали за час.', kinds: ['details'] },
  { name: 'Работаем вместе', about: 'Складываем не времена, а части работы.', kinds: ['together'] },
  { name: 'Сплавы, растворы, сушка', about: 'Что не меняется: металл, вещество, сухая часть.', kinds: ['alloy', 'dilution', 'drying'] },
  { name: 'Прогрессии', about: 'Каждый день на одно и то же больше: полусумма на число дней.', kinds: ['progDays', 'progLast'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ALL, mix: true },
  { name: 'Как на экзамене', about: 'Только условие: реши на бумаге и запиши ответ.', kinds: ALL, mix: true, exam: true },
];
export const LEVEL_COUNT = LEVELS.length;
export const ladder = () => stageLadder(STEP_KEYS, LEVELS, L => (L.exam ? ['value'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])));

export const generateTask = generatorOf((level, R, taskNo) => {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const p = TEMPLATES[kind](R);
  const made = p && build(p, R);
  if (!made) return null;
  const stages = L.exam
    ? [{ key: 'value', kind: 'value', v: made.v, label: '\\text{Ответ}', hint: p.ask && Math.abs(p.ask.v - p.x) > 1e-9 ? `Составь таблицу и уравнение. И проверь, **что** спрашивают. ${p.eq.lead} $${p.eq.ok.tex}$.` : `Составь таблицу и уравнение. ${p.eq.lead} $${p.eq.ok.tex}$.` }]
    : made.stages.map(s => (s.key === 'solve' && p.label ? { ...s, label: p.label, fact: `${p.label} = ${dec(p.x)}` } : s));
  return {
    kind, tex: p.story, key: p.story, question: p.story, x: p.x, value: made.v, answerTex: dec(made.v),
    stages, steps: stages.map(s => s.key), finishText: `**Ответ:** $${dec(made.v)}$`,
  };
});
