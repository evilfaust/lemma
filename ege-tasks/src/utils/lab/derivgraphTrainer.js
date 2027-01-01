/**
 * Тренажёр «График функции и производная» (база №7, профиль №8; лаборатория
 * 3.9.653). Сцены и чертежи — модель генератора `derivativeGraphTasks.js`
 * (сплайн: чертёж и ответ из одних узлов).
 *
 * Шаги (`stageGame.js`): look — что искать на рисунке (главная ошибка —
 * читать график f′ как график f) · mark — отметить это на чертеже ·
 * trait — характеристика точки (соответствие базы №7, шаг повторяется) ·
 * value — число в ответ. Сторож — `__tests__/labDerivgraphTrainer.test.js`
 * (ответ пересчитывается по напечатанному чертежу).
 */
import { makeGraphTask, graphKit } from '../derivativeGraphTasks';
import { integersInIntervals, splineZeros } from '../splineCurve';
import { parseCoordPlot } from '../coordPlot';
import { choiceStage, generatorOf, stageLadder } from './stageGame';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['look', 'mark', 'trait', 'value'];
export const STEP_NAMES = { look: 'Что искать', mark: 'На рисунке', trait: 'Точка', value: 'Ответ' };
export const LADDER_LABELS = {
  look: 'Реши, что искать на этом графике',
  mark: 'Отметь это на рисунке',
  trait: 'Опиши функцию и производную в точке',
  value: 'Запиши ответ',
};

const num = (v) => String(Math.round(v * 1e6) / 1e6).replace('.', '{,}');
const F = 'f(x)', D = "f'(x)";
const introF = (s) => `На рисунке — график функции $y = ${F}$, определённой на интервале $(${s.a};\\ ${s.b})$.`;
const introD = (s) => `На рисунке — график $y = ${D}$, **производной** функции $${F}$, определённой на интервале $(${s.a};\\ ${s.b})$.`;

// ─── Шаги ────────────────────────────────────────────────────────────────────
const lookStage = (ok, wrongs, fact, R) => choiceStage('look', { text: ok }, wrongs.map(([text, why]) => ({ text, why })), R, {
  leadText: 'Ищем на рисунке места,', factText: fact, factLabel: 'Ищем', ariaLabel: 'Что искать на рисунке', empty: 'Выбери, что искать.',
});
const valueStage = (v, label, hint) => ({ key: 'value', kind: 'value', v, label, hint, fact: `${label} = ${num(v)}`, factLabel: 'Ответ' });
/** Куски между узлами: ok(a, b), why(a, b). */
const pieceStage = (s, ok, why, missHint) => ({
  key: 'mark', kind: 'marks', shape: 'piece', noun: 'промежутки', missHint,
  items: s.nodes.slice(1).map((n, i) => { const a = s.nodes[i], b = n; return { a: a.x, b: b.x, ok: ok(a, b), why: why(a, b) }; }),
});
const pointStage = (pts, missHint) => ({ key: 'mark', kind: 'marks', shape: 'point', noun: 'точки', missHint, items: pts.sort((p, q) => p.x - q.x) });
const at = (p) => `$x = ${num(p.x)}$`;

// ─── Дан график f ────────────────────────────────────────────────────────────
function tFInts(R) {
  const s = graphKit.fScene({ flat: R.chance(0.2) });
  if (!s) return null;
  const pos = R.chance(0.5), list = graphKit.derivIntegers(s, pos ? s.an.increasing : s.an.decreasing);
  if (!list.length) return null;
  const sg = pos ? '>' : '<', dir = pos ? 'вверх' : 'вниз', verb = pos ? 'возрастает' : 'убывает';
  const look = lookStage(`где график идёт **${dir}**`, [
    [`где график **${pos ? 'выше' : 'ниже'}** оси $x$`, `${pos ? 'Выше' : 'Ниже'} оси — это $${F} ${sg} 0$. А $${D} ${sg} 0$ там, где сама функция **${verb}**.`],
    [`где график идёт **${pos ? 'вниз' : 'вверх'}**`, `Там функция ${pos ? 'убывает' : 'возрастает'}, и производная ${pos ? 'отрицательна' : 'положительна'}.`],
  ], `$${D} ${sg} 0$ — функция ${verb}, график идёт ${dir}`, R);
  const mark = pieceStage(s, (a, b) => (b.y > a.y) === pos,
    (a, b) => `На промежутке $(${a.x};\\ ${b.x})$ график идёт ${pos ? 'вниз' : 'вверх'} — здесь $${D} ${pos ? '<' : '>'} 0$.`,
    `Отмечены не все промежутки, где график идёт ${dir}.`);
  return {
    plot: graphKit.specF(s), s, tex: `График $${F}$: сколько целых точек, где $${D} ${sg} 0$`,
    question: `${introF(s)} Найдите количество целых точек, в которых производная функции **${pos ? 'положительна' : 'отрицательна'}**.`,
    stages: [look, mark, valueStage(list.length, '\\text{Целых точек}', `Считай целые $x$ **внутри** отмеченных промежутков. В вершинах${s.an.stationary.length ? ' и на «полочке»' : ''} производная равна нулю, концы интервала не входят.`)],
  };
}

const sum = (xs) => xs.reduce((t, x) => t + x, 0);
function tFExt(R) {
  const ask = R.pick(['max', 'min', 'ext', 'zero', 'zero']);
  const s = graphKit.fScene({ flat: ask === 'zero' || R.chance(0.3) });
  if (!s) return null;
  const { maxima, minima, stationary } = s.an;
  if (ask === 'zero' && !stationary.length) return null;
  const good = { max: maxima, min: minima, ext: [...maxima, ...minima], zero: [...maxima, ...minima, ...stationary] }[ask];
  if (!good.length) return null;
  const bySum = ask !== 'zero' && good.length >= 2 && R.chance(0.5);
  const cross = ['где график **пересекает ось** $x$', `Там $${F} = 0$ — это нули функции, а не производной.`];
  const LOOK = {
    max: ['где подъём сменяется **спуском**', [cross, ['где спуск сменяется **подъёмом**', 'Это точки минимума: «ямы» графика.']], 'точки максимума — «горки» графика'],
    min: ['где спуск сменяется **подъёмом**', [cross, ['где подъём сменяется **спуском**', 'Это точки максимума: «горки» графика.']], 'точки минимума — «ямы» графика'],
    ext: ['где подъём и спуск **сменяют** друг друга', [cross, ['только где подъём сменяется спуском', 'Точки экстремума — это и максимумы, и минимумы.']], 'точки экстремума — все «горки» и «ямы»'],
    zero: ['где касательная **горизонтальна**: вершины и «полочка»', [cross, ['только где подъём и спуск сменяют друг друга', `На «полочке» касательная тоже горизонтальна: там $${D} = 0$, хотя экстремума нет.`]], `$${D} = 0$ — касательная горизонтальна`],
  }[ask];
  const has = (list, x) => list.some(p => p.x === x);
  const zeros = splineZeros(s.spline).filter(z => !z.atEdge && !s.nodes.some(n => Math.abs(n.x - z.x) < 0.4));
  const why = (p) => (has(stationary, p.x) ? `В точке ${at(p)} — «полочка»: график поднимается (или опускается) и до, и после неё. Экстремума нет.`
    : has(maxima, p.x) ? `${at(p)} — точка максимума, а нужны минимумы.` : `${at(p)} — точка минимума, а нужны максимумы.`);
  const pts = [
    ...[...maxima, ...minima, ...stationary].map(p => ({ x: p.x, y: p.y, ok: has(good, p.x), why: has(good, p.x) ? '' : why(p) })),
    ...zeros.map(z => ({ x: z.x, y: 0, ok: false, why: `Здесь график пересекает ось $x$: $${F} = 0$, а производная не равна нулю.` })),
  ];
  if (pts.every(p => p.ok)) return null;
  const what = { max: 'точек максимума', min: 'точек минимума', ext: 'точек экстремума', zero: `точек, в которых $${D} = 0$` }[ask];
  const v = bySum ? sum(good.map(p => p.x)) : good.length;
  return {
    plot: graphKit.specF(s), s, tex: `График $${F}$: ${bySum ? 'сумма' : 'число'} ${what}`,
    question: `${introF(s)} Найдите ${bySum ? 'сумму' : 'количество'} ${what === `точек, в которых $${D} = 0$` ? `точек, в которых производная функции **равна нулю**` : `**${what}** функции`}.`,
    stages: [lookStage(...[LOOK[0], LOOK[1], LOOK[2]], R), pointStage(pts, 'Отмечены не все такие точки — пройди по графику слева направо.'),
      valueStage(v, bySum ? '\\text{Сумма}' : '\\text{Количество}', bySum ? 'Сложи **абсциссы** отмеченных точек — числа на оси $x$, со знаками.' : 'Сосчитай отмеченные точки.')],
  };
}

function tTangent(R) {
  const t = makeGraphTask('f_tangent_slope');
  if (!t) return null;
  const k = t.answerValue, m = /\ntangent (-?\d+) f/.exec(t.plot);
  if (!m) return null;
  const x0 = Number(m[1]), y0 = Math.round(parseCoordPlot(t.plot).curves[0].fn(x0));
  const up = k > 0;
  const look = choiceStage('look', { text: `$${D.replace('x', 'x_0')}$ ${up ? 'положительна' : 'отрицательна'}: касательная идёт ${up ? 'вверх' : 'вниз'}` }, [
    { text: `$${D.replace('x', 'x_0')}$ ${up ? 'отрицательна' : 'положительна'}: касательная идёт ${up ? 'вниз' : 'вверх'}`, why: `Веди пальцем по касательной **слева направо**: она идёт ${up ? 'вверх' : 'вниз'}.` },
    { text: `$${D.replace('x', 'x_0')} = ${y0}$ — ордината точки касания`, why: `Ордината — это $f(x_0)$. Производная — **наклон** касательной.` },
  ], R, { leadText: 'По касательной видно, что', factText: `касательная идёт ${up ? 'вверх — $f\'(x_0) > 0$' : 'вниз — $f\'(x_0) < 0$'}`, factLabel: 'Знак', ariaLabel: 'Знак производной', empty: 'Выбери знак производной.' });
  return {
    plot: t.plot, tex: `Касательная в точке $x_0 = ${x0}$: найти $f'(x_0)$`,
    question: `На рисунке — график функции $y = ${F}$ и касательная к нему в точке с абсциссой $x_0 = ${x0}$. Найдите значение **производной** в точке $x_0$.`,
    stages: [look, valueStage(k, "f'(x_0)", 'Возьми на касательной две точки в узлах клетки: $f\'(x_0) = \\dfrac{\\text{на сколько поднялась}}{\\text{на сколько вправо}}$. Идёт вниз — со знаком минус.')],
  };
}

// ─── Соответствие (база №7) ──────────────────────────────────────────────────
const TRAIT = (text) => ({ f: /^функция положительна/.test(text) ? 1 : -1, d: /равна нулю/.test(text) ? 0 : /производная положительна/.test(text) ? 1 : -1 });
function matchStages(t, why, leadText, asText, R) {
  const { points, values } = t.matching, digits = String(t.answerValue);
  return points.map((p, i) => {
    const ok = Number(digits[i]) - 1;
    const options = values.map((v, j) => ({ [asText ? 'text' : 'tex']: v, ok: j === ok, why: j === ok ? '' : why(values[j], values[ok], p) }));
    return {
      key: 'trait', kind: 'choice', options, answer: ok, leadText: leadText(p),
      factText: asText ? `$${p}$: ${values[ok]}` : `$f'(${p}) = ${values[ok]}$`, ariaLabel: `Точка ${p}`, empty: 'Выбери характеристику точки.',
    };
  });
}
function tSigns(R) {
  const t = makeGraphTask('f_sign_match');
  if (!t) return null;
  const stages = matchStages(t, (w, ok, p) => {
    const a = TRAIT(w), b = TRAIT(ok);
    if (a.f !== b.f) return `Против точки $${p}$ график — ${b.f > 0 ? '**выше**' : '**ниже**'} оси $x$: функция ${b.f > 0 ? 'положительна' : 'отрицательна'}.`;
    return b.d === 0 ? `В точке $${p}$ — вершина графика, касательная горизонтальна: производная **равна нулю**.`
      : `В точке $${p}$ график идёт ${b.d > 0 ? '**вверх**: производная положительна' : '**вниз**: производная отрицательна'}.`;
  }, (p) => `Точка $${p}$:`, true, R);
  return {
    plot: t.plot, tex: 'Точки $K$, $L$, $M$, $N$: знаки функции и производной', matching: t.matching, digits: String(t.answerValue),
    question: `На рисунке — график функции $y = ${F}$ и точки $K$, $L$, $M$, $N$ на оси $x$. Для каждой точки выберите характеристику функции и её производной.`, stages,
  };
}
function tSlopes(R) {
  const t = makeGraphTask('f_tangent_match');
  if (!t) return null;
  const val = (tex) => { const m = /^(-?)\\frac\{(\d+)\}\{(\d+)\}$/.exec(tex); return m ? (m[1] ? -1 : 1) * m[2] / m[3] : Number(tex.replace('{,}', '.')); };
  const stages = matchStages(t, (w, ok, p) => {
    const a = val(w), b = val(ok);
    if (Math.sign(a) !== Math.sign(b)) return `Касательная в точке $${p}$ идёт ${b > 0 ? '**вверх** — производная положительна' : '**вниз** — производная отрицательна'}.`;
    return `Знак верный, но касательная здесь ${Math.abs(b) > Math.abs(a) ? '**круче**' : '**положе**'}: посчитай по клеткам, на сколько она ${b > 0 ? 'поднимается' : 'опускается'} на одну клетку вправо.`;
  }, (p) => `Производная в точке $${p}$:`, false, R);
  return {
    plot: t.plot, tex: 'Касательные в точках $K$, $L$, $M$, $N$: значения производной', matching: t.matching, digits: String(t.answerValue),
    question: 'На рисунке — график функции и касательные к нему в точках с абсциссами $K$, $L$, $M$, $N$. Для каждой точки выберите значение производной.', stages,
  };
}

// ─── Дан график f′ ───────────────────────────────────────────────────────────
function tDExt(R) {
  const s = graphKit.dScene();
  if (!s) return null;
  const ask = R.pick(['max', 'min', 'max', 'min', 'ext']);
  const good = s.zeros.filter(z => ask === 'ext' || z.type === (ask === 'max' ? 'down' : 'up'));
  if (!good.length) return null;
  const bySum = good.length >= 2 && R.chance(0.4), one = good.length === 1 && R.chance(0.7);
  const tops = ['в **вершинах** графика', `Вершины графика $${D}$ — экстремумы **производной**. У самой функции экстремум там, где $${D} = 0$.`];
  const LOOK = {
    max: ['где график пересекает ось $x$ **сверху вниз**', [tops, ['где график пересекает ось $x$ **снизу вверх**', `Там $${D}$ меняет знак с − на +: функция убывала и стала возрастать — это минимум.`]], `$${D}$ меняет знак с + на −: максимум $${F}$`],
    min: ['где график пересекает ось $x$ **снизу вверх**', [tops, ['где график пересекает ось $x$ **сверху вниз**', `Там $${D}$ меняет знак с + на −: функция возрастала и стала убывать — это максимум.`]], `$${D}$ меняет знак с − на +: минимум $${F}$`],
    ext: ['где график **пересекает ось** $x$', [tops, ['в самой высокой и самой низкой точках', `Это наибольшее и наименьшее значения **производной**, а не экстремумы функции $${F}$.`]], `$${D}$ меняет знак: экстремум $${F}$`],
  }[ask];
  const zero = (x) => s.zeros.some(z => Math.abs(z.x - x) < 1e-6);
  const isGood = (z) => good.includes(z);
  const pts = [
    ...s.zeros.map(z => ({ x: z.x, y: 0, ok: isGood(z), why: isGood(z) ? '' : `В точке ${at(z)} график $${D}$ идёт ${z.type === 'up' ? 'снизу вверх — это минимум' : 'сверху вниз — это максимум'} функции.` })),
    ...s.nodes.slice(1, -1).filter(n => !zero(n.x)).map(n => ({ x: n.x, y: n.y, ok: false, why: tops[1] })),
  ];
  const what = { max: 'точек максимума', min: 'точек минимума', ext: 'точек экстремума' }[ask];
  const v = one ? good[0].x : bySum ? sum(good.map(z => z.x)) : good.length;
  const single = ask === 'max' ? 'точку максимума' : ask === 'min' ? 'точку минимума' : 'точку экстремума';
  return {
    plot: graphKit.specD(s), s, tex: `График $${D}$: ${one ? single.replace('точку', 'точка') : `${bySum ? 'сумма' : 'число'} ${what}`} функции $f$`,
    question: `${introD(s)} Найдите ${one ? `**${single}**` : `${bySum ? 'сумму' : 'количество'} **${what}**`} функции $${F}$.`,
    stages: [lookStage(...LOOK, R), pointStage(pts, 'Отмечены не все такие точки — пройди вдоль оси $x$ слева направо.'),
      valueStage(v, one ? 'x' : bySum ? '\\text{Сумма}' : '\\text{Количество}', one ? 'Запиши **абсциссу** отмеченной точки — число на оси $x$.' : bySum ? 'Сложи **абсциссы** отмеченных точек, со знаками.' : 'Сосчитай отмеченные точки.')],
  };
}
function tDRun(R) {
  const s = graphKit.dScene();
  if (!s) return null;
  const inc = R.chance(0.5), runs = s.sign.filter(i => (i.sign > 0) === inc);
  if (!runs.length) return null;
  const ask = R.pick(['len', 'int', 'sum']);
  const ints = integersInIntervals(runs);
  if (!ints.length) return null;
  const v = ask === 'len' ? graphKit.longest(runs.map(i => [i.a, i.b])) : ask === 'int' ? ints.length : sum(ints);
  const word = inc ? 'возрастания' : 'убывания', verb = inc ? 'возрастает' : 'убывает', side = inc ? 'выше' : 'ниже', sg = inc ? '>' : '<';
  const look = lookStage(`где график **${side}** оси $x$`, [
    [`где график идёт **${inc ? 'вверх' : 'вниз'}**`, `Это график **производной**: идёт ${inc ? 'вверх' : 'вниз'} сама $${D}$, а не функция. Смотри на знак: $${D} ${sg} 0$.`],
    [`где график **${inc ? 'ниже' : 'выше'}** оси $x$`, `Там $${D} ${inc ? '<' : '>'} 0$ — функция ${inc ? 'убывает' : 'возрастает'}.`],
  ], `функция ${verb} там, где $${D} ${sg} 0$`, R);
  const mark = pieceStage(s, (a, b) => (a.y + b.y > 0) === inc,
    (a, b) => `На промежутке $(${a.x};\\ ${b.x})$ график $${D}$ — ${inc ? 'ниже' : 'выше'} оси $x$: функция ${inc ? 'убывает' : 'возрастает'}.`,
    `Отмечены не все куски, где график ${side} оси $x$.`);
  const q = { len: `**длину наибольшего** промежутка ${word}`, int: `**количество целых точек** на промежутках ${word}`, sum: `**сумму целых точек**, входящих в промежутки ${word}` }[ask];
  return {
    plot: graphKit.specD(s), s, tex: `График $${D}$: ${{ len: 'длина наибольшего промежутка', int: 'число целых точек на промежутках', sum: 'сумма целых точек на промежутках' }[ask]} ${word} $f$`,
    question: `${introD(s)} Найдите ${q} функции $${F}$.${ask === 'len' ? '' : ' Концы промежутков не учитывайте.'}`,
    stages: [look, mark, valueStage(v, { len: '\\text{Длина}', int: '\\text{Целых точек}', sum: '\\text{Сумма}' }[ask], {
      len: 'Соседние куски по одну сторону от оси — **один** промежуток: от нуля до нуля (или до конца). Длина — разность концов.',
      int: 'Считай целые $x$ **внутри** промежутков: нули и концы интервала не входят.',
      sum: 'Сложи целые $x$ **внутри** промежутков, со знаками: нули и концы интервала не входят.',
    }[ask])],
  };
}

const TEMPLATES = { fInts: tFInts, fExt: tFExt, tangent: tTangent, signs: tSigns, slopes: tSlopes, dExt: tDExt, dRun: tDRun };
const FULL = ['look', 'mark', 'value'];
export const TEMPLATE_STEPS = { fInts: FULL, fExt: FULL, tangent: ['look', 'value'], signs: ['trait'], slopes: ['trait'], dExt: FULL, dRun: FULL };

export const LEVELS = [
  { name: 'График f: знак производной', about: 'f′ > 0 там, где функция возрастает, — а не где график выше оси.', kinds: ['fInts'] },
  { name: 'График f: экстремумы и f′ = 0', about: 'Вершины, «полочки» и нули: что из этого нужно.', kinds: ['fExt'] },
  { name: 'Касательная', about: 'Производная — наклон касательной: считаем по клеткам.', kinds: ['tangent'] },
  { name: 'Знаки в точках', about: 'База №7: для каждой точки — знак функции и знак производной.', kinds: ['signs'] },
  { name: 'Четыре касательные', about: 'База №7: сначала знак, потом — где круче.', kinds: ['slopes'] },
  { name: 'График f′: точки экстремума', about: 'Теперь нарисована производная: ищем, где она меняет знак.', kinds: ['dExt'] },
  { name: 'График f′: возрастание и убывание', about: 'Функция растёт там, где график f′ выше оси x.', kinds: ['dRun'] },
  { name: 'f или f′?', about: 'Графики вперемешку: сначала посмотри, что нарисовано.', kinds: ['fInts', 'dExt', 'fExt', 'dRun'], mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ числом.', kinds: ['fInts', 'fExt', 'tangent', 'dExt', 'dRun'], mix: true, exam: true },
];
export const LEVEL_COUNT = LEVELS.length;
export const ladder = () => stageLadder(STEP_KEYS, LEVELS, L => (L.exam ? ['value'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])));

export const generateTask = generatorOf((level, R, taskNo) => {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  if (!t || t.stages.some(s => !s)) return null;
  const stages = L.exam ? t.stages.slice(-1) : t.stages;
  const last = stages[stages.length - 1];
  return {
    kind, tex: t.tex, key: t.plot, question: t.question, plot: t.plot, matching: t.matching || null, digits: t.digits || null,
    value: last.kind === 'value' ? last.v : null, answerTex: last.kind === 'value' ? num(last.v) : t.digits,
    stages, steps: stages.map(s => s.key), finishText: last.kind === 'value' ? `**Ответ:** $${num(last.v)}$` : '',
  };
});
