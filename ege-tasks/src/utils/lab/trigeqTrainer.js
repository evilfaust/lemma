/**
 * Тренажёр «Тригонометрические уравнения: №13 а» (профиль, вторая часть;
 * лаборатория 3.9.653). Отбор корней (№13 б) — `rootsTrainer.js`.
 *
 * Уравнения строятся от значений sin x, cos x или tg x. Шаги
 * (`stageGame.js`): form — привести к одной функции или разложить на
 * множители (неверные — ошибки в формулах, деление на cos x) · troots — корни
 * t · keep — |t| ≤ 1 · series — серия корней для каждого значения (шаг
 * повторяется) · answer — весь ответ выбором. Серии — модель
 * `utils/trig/angles.js`; два варианта не бывают одним и тем же множеством
 * (`sameRoots`). Сторож — `__tests__/labTrigeqTrainer.test.js`.
 */
import { rat, negR, subR, absR, isZero, toNum } from '../linearExpr';
import { sr, sInt, sRad, sNeg, sAbs, sMul, sNum, sSign, sTex, sIsRat } from '../surd';
import {
  ang, angNum, angSub, angNeg, famLin, famPm, familyPoints, familiesTex, familyTex, sameRoots, valuesFor, plainValue, basicFamilies, FN_TEX,
} from '../trig/angles';
import { choiceStage, generatorOf, stageLadder } from './stageGame';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['form', 'troots', 'keep', 'series', 'answer'];
export const STEP_NAMES = { form: 'Преобразование', troots: 'Корни t', keep: 'Отбор t', series: 'Серия', answer: 'Ответ' };
export const LADDER_LABELS = {
  form: 'Приведи к одной функции или разложи на множители',
  troots: 'Реши квадратное уравнение относительно t',
  keep: 'Отбери t: синус и косинус — от −1 до 1',
  series: 'Запиши серию корней для каждого значения',
  answer: 'Сразу весь ответ',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
const S = (c) => (typeof c === 'number' ? sInt(c) : c);
/** Сумма [коэффициент (число или a√b), тело] с верными знаками. */
function sumTex(terms) {
  let out = '';
  for (const [c0, body] of terms) {
    const c = S(c0), sg = sSign(c);
    if (!sg) continue;
    const a = sTex(sAbs(c));
    out += (out ? (sg < 0 ? ' - ' : ' + ') : (sg < 0 ? '-' : '')) + (!body ? a : a === '1' ? body : `${a}${body}`);
  }
  return out || '0';
}
const F = { sin: Math.sin, cos: Math.cos, tan: Math.tan };
const fx = (fn) => `${FN_TEX[fn]} x`;
const fx2 = (fn) => `${FN_TEX[fn]}^{2} x`;
const other = (fn) => (fn === 'sin' ? 'cos' : 'sin');
const polyTex = ([A, B, C], sq, one) => sumTex([[A, sq], [B, one], [C, '']]);
const evalP = (p, t) => p.reduce((acc, c) => acc * t + sNum(S(c)), 0);
const or = (xs) => xs.join('\\ \\text{или}\\ ');

// ─── Серии ───────────────────────────────────────────────────────────────────
const PI = (n, d = 1) => ang(rat(n, d));
const TWO = rat(2), ONE = rat(1);
/** Значение t → запись из таблицы (или рациональное число у тангенса). */
function valueOf(fn, s) {
  const t = valuesFor(fn).find(v => Math.abs(v.val - sNum(s)) < 1e-12);
  return t || (fn === 'tan' && sIsRat(s) ? plainValue(s.p) : null);
}
/** Серия: синус — двумя строками, косинус — с ±. */
const familiesOf = (fn, v) => basicFamilies(fn, v, fn === 'sin' ? 'split' : 'combined');
/** Частые ошибки в серии: [{ fams, why }]. */
function seriesWrongs(fn, v) {
  const eq = `${fx(fn)} = ${v.tex}`, out = [];
  const add = (fams, why) => out.push({ fams, why });
  if (fn === 'tan') {
    const a = familiesOf(fn, v)[0].c;
    add([famLin(a, TWO)], 'Период тангенса — $\\pi$: на окружности у каждого значения **две** противоположные точки.');
    if (v.val) add([famPm(PI(0), a, ONE)], `Знак $\\pm$ — у косинуса. У тангенса на периоде одна точка: $${eq}$.`);
    if (v.val) add([famLin(angNeg(a), ONE)], `Проверь знак: тангенс ${v.val > 0 ? 'положителен в I и III четвертях' : 'отрицателен во II и IV четвертях'}.`);
    if (v.atan && Math.abs(v.val) !== 1 && v.val) add([famLin(ang(subR(rat(v.val < 0 ? -1 : 1, 2), v.atan)), ONE)], `Проверь таблицу: $\\operatorname{tg}\\dfrac{\\pi}{6} = \\dfrac{\\sqrt{3}}{3}$, $\\operatorname{tg}\\dfrac{\\pi}{3} = \\sqrt{3}$.`);
    return out;
  }
  const abs = Math.abs(v.val);
  if (abs === 0) {
    const [own, alien] = fn === 'sin' ? [PI(0), PI(1, 2)] : [PI(1, 2), PI(0)];
    add([famLin(own, TWO)], `$${eq}$ в **двух** точках окружности — период $\\pi$.`);
    add([famLin(alien, ONE)], `Это решения уравнения $${fx(other(fn))} = 0$.`);
    return out;
  }
  const a = ang(fn === 'sin' ? v.asin : subR(rat(1, 2), v.asin));
  if (abs === 1) {
    add([famLin(a, ONE)], `$${eq}$ только в **одной** точке окружности — период $2\\pi$.`);
    add([famLin(angSub(PI(1), a), TWO)], `Отметь точку на окружности: $${eq}$ — ${fn === 'sin' ? (v.val > 0 ? 'верхняя' : 'нижняя') : (v.val > 0 ? 'правая' : 'левая')}.`);
    add([famLin(angNeg(a), TWO)], `Отметь точку на окружности: $${eq}$ — ${fn === 'sin' ? (v.val > 0 ? 'верхняя' : 'нижняя') : (v.val > 0 ? 'правая' : 'левая')}.`);
    add([famLin(fn === 'sin' ? PI(0) : PI(1, 2), TWO)], `Синус — ордината, косинус — абсцисса точки: $${eq}$ не там.`);
    return out;
  }
  const mirror = angSub(PI(1), a);
  if (fn === 'sin') {
    add([famPm(PI(0), a, TWO)], `Знак $\\pm$ — у косинуса. У синуса вторая точка — $\\pi - \\alpha$.`);
    add([famLin(a, ONE)], `Период синуса — $2\\pi$, а точек на окружности две: $\\alpha$ и $\\pi - \\alpha$.`);
    add([famLin(a, TWO)], `Потеряна вторая точка: синус одинаков у $\\alpha$ и $\\pi - \\alpha$.`);
  } else {
    add([famLin(a, TWO), famLin(mirror, TWO)], `Точки $\\alpha$ и $\\pi - \\alpha$ — у синуса. У косинуса — $\\pm\\alpha$.`);
    add([famPm(PI(0), a, ONE)], 'Период косинуса — $2\\pi$, а не $\\pi$.');
    add([famLin(a, TWO)], 'Потеряна вторая точка: косинус одинаков у $\\alpha$ и $-\\alpha$.');
    if (v.val < 0) add([famPm(PI(0), mirror, TWO)], 'Косинус отрицателен — точки в **левой** половине окружности.');
  }
  if (abs !== Math.SQRT2 / 2) {
    const swap = ang(fn === 'sin' ? subR(rat(v.val < 0 ? -1 : 1, 2), v.asin) : (v.val > 0 ? v.asin : subR(ONE, absR(v.asin))));
    add(fn === 'sin' ? [famLin(swap, TWO), famLin(angSub(PI(1), swap), TWO)] : [famPm(PI(0), swap, TWO)],
      `Проверь таблицу: $\\sin\\dfrac{\\pi}{6} = \\cos\\dfrac{\\pi}{3} = \\dfrac{1}{2}$, $\\sin\\dfrac{\\pi}{3} = \\cos\\dfrac{\\pi}{6} = \\dfrac{\\sqrt{3}}{2}$.`);
  }
  return out;
}
/** Ответ текстом с формулами: длинная запись переносится между сериями. */
const famText = (fams) => `${fams.map(f => `$${familyTex(f)}$`).join(' или ')}, $n \\in \\mathbb{Z}$`;
/** Убрать варианты, совпадающие с верным или друг с другом как множества. */
function distinct(ok, wrongs) {
  const seen = [ok], out = [];
  for (const w of wrongs) {
    if (seen.some(f => sameRoots(f, w.fams))) continue;
    seen.push(w.fams); out.push({ text: famText(w.fams), why: w.why });
  }
  return out;
}
function seriesStage(fn, v, R) {
  const ok = familiesOf(fn, v), text = famText(ok);
  return choiceStage('series', { text }, distinct(ok, R.shuffle(seriesWrongs(fn, v))), R, {
    lead: `${fx(fn)} = ${v.tex}:`, factText: text, factLabel: 'Серия',
    ariaLabel: 'Серии корней', empty: 'Выбери серию корней.',
  });
}

// ─── Корни t ─────────────────────────────────────────────────────────────────
const RATS = [rat(1, 2), rat(-1, 2), rat(1), rat(-1), rat(0), rat(1, 2), rat(-1, 2)];
const OUTER = [rat(2), rat(-2), rat(3, 2), rat(-3, 2), rat(3), rat(-3)];
const TANS = [rat(1), rat(-1), rat(2), rat(3), rat(-2), rat(-3), rat(1, 2), rat(-1, 3), rat(0)];
/** { p: [A, B, C], t: [корни] }: целые коэффициенты, у среднего — ещё √2, √3. */
function pairOf(R, kind) {
  if (kind === 'trig' && R.chance(0.3)) {
    const m = R.pick([2, 3]), s = R.pick([1, -1]);
    if (R.chance(0.35)) return { p: [m === 2 ? 2 : 4, 0, m === 2 ? -1 : -3], t: [sRad(rat(-1, 2), m), sRad(rat(1, 2), m)] };
    // (2t − s√m)(t + s√m) = 2t² + s√m·t − m
    return { p: [2, sRad(rat(s), m), -m], t: [sRad(rat(s, 2), m), sRad(rat(-s), m)] };
  }
  const pool = kind === 'tan' ? TANS : RATS;
  const r1 = R.pick(pool);
  const r2 = kind === 'trig' && R.chance(0.45) ? R.pick(OUTER) : R.pick(pool);
  if (toNum(r1) === toNum(r2)) return null;
  return { p: [r1.d * r2.d, -(r1.n * r2.d + r2.n * r1.d), r1.n * r2.n], t: [sr(r1), sr(r2)] };
}
const sortT = (ts) => ts.slice().sort((a, b) => sNum(a) - sNum(b));
/** Корни t, отбор и серии по многочлену: { values, stages }. */
function quadStages(fn, pair, R) {
  const ts = sortT(pair.t), good = ts.filter(t => fn === 'tan' || Math.abs(sNum(t)) <= 1 + 1e-12);
  const values = good.map(t => valueOf(fn, t));
  if (!good.length || values.some(v => !v)) return null;
  const inT = (t) => `t = ${sTex(t)}`;
  const eq = `${polyTex(pair.p, 't^{2}', 't')} = 0`;
  const roots = {
    key: 'troots', kind: 'roots', label: eq, varTex: 't', roots: ts.map(t => ({ v: sNum(t), tex: sTex(t) })),
    fact: `${fx(fn)} = t:\\ ${or(ts.map(inT))}`, factLabel: 'Корни t', missHint: 'Уравнение квадратное — корней два.',
  };
  const keep = fn !== 'tan' && {
    key: 'keep', kind: 'verdict',
    items: ts.map(t => ({
      tex: inT(t), ok: good.includes(t),
      whyOk: `$|${sTex(t)}| \\le 1$: такое значение ${fn === 'sin' ? 'синус' : 'косинус'} принимает.`,
      whyBad: `$${fx(fn)} = ${sTex(t)}$ решений не имеет: ${fn === 'sin' ? 'синус' : 'косинус'} не бывает ${sNum(t) > 0 ? 'больше 1' : 'меньше −1'}.`,
    })),
    fact: or(good.map(t => `${fx(fn)} = ${sTex(t)}`)), factLabel: 'Годятся',
  };
  const series = values.map(v => seriesStage(fn, v, R));
  return series.every(Boolean) ? { parts: values.map(v => ({ fn, v })), stages: [roots, ...(keep ? [keep] : []), ...series] } : null;
}

// ─── Преобразование ──────────────────────────────────────────────────────────
/** Точки решения на окружности — на них неверное преобразование обязано сломаться. */
function samplePoints(parts) {
  return parts.flatMap(({ fn, v }) => familiesOf(fn, v)).flatMap(f => [0, 1].flatMap(n => familyPoints(f, n))).map(a => angNum(a));
}
/** wrongs: [{ tex, f(x), why }]; те, что верны во всех корнях, отбрасываем. */
function formStage(tex, ok, wrongs, parts, R, lead) {
  const xs = samplePoints(parts);
  const bad = R.shuffle(wrongs.filter(w => w && (w.lost || xs.some(x => { const y = w.f(x); return !Number.isFinite(y) || Math.abs(y) > 1e-7; }))));
  bad.sort((a, b) => !!b.lost - !!a.lost); // главная ошибка — первой
  return choiceStage('form', { tex: ok.tex }, bad, R, {
    lead: lead || `${tex}\\ \\Rightarrow`, fact: ok.fact || ok.tex, factLabel: 'Преобразование',
    ariaLabel: 'Преобразованное уравнение', empty: 'Выбери верное преобразование.',
  });
}
const at = (fn) => (x) => F[fn](x);

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
const pickFn = (R) => R.pick(['sin', 'cos']);
function tBasic(R, taskNo) {
  const fn = ['sin', 'cos', 'sin', 'cos', 'tan'][taskNo % 5] || 'sin';
  const v = R.pick(valuesFor(fn)), st = seriesStage(fn, v, R);
  return st && { tex: `${fx(fn)} = ${v.tex}`, parts: [{ fn, v }], stages: [st] };
}
function tQuad(R) {
  const fn = pickFn(R), pair = pairOf(R, 'trig');
  const q = pair && quadStages(fn, pair, R);
  return q && { ...q, tex: `${polyTex(pair.p, fx2(fn), fx(fn))} = 0` };
}
/** Заменяемое слагаемое: k·body → k·(ok) ; wrongs: [{ tex, f, why }]. */
function swapped(fn, pair, k, body, rest, ok, wrongs, R) {
  const q = quadStages(fn, pair, R);
  if (!q) return null;
  const tex = `${sumTex([[k, body], ...rest.map(([c, b]) => [c, b])])} = 0`;
  const restF = (x) => sNum(S(rest[0][0])) * F[fn](x) + sNum(S(rest[1][0]));
  const show = (inner) => `${sumTex([[k, `\\left(${inner}\\right)`], ...rest])} = 0`;
  const clean = (t) => t.replace(/^\\left\((.*?)\\right\)/, '$1');
  const form = formStage(tex, { tex: clean(show(ok)), fact: `${polyTex(pair.p, fx2(fn), fx(fn))} = 0` },
    wrongs.map(w => ({ tex: clean(show(w.tex)), f: (x) => k * w.f(x) + restF(x), why: w.why })), q.parts, R);
  return form && { ...q, tex, stages: [form, ...q.stages] };
}
/** k·cos²x + B·sin x + C: основное тождество. */
function tPythag(R) {
  const fn = pickFn(R), pair = pairOf(R, 'trig');
  if (!pair || !sSign(S(pair.p[1]))) return null;
  const [A, B, C] = pair.p, s = -1;
  // A·s² + B·s + C = 0 ⇔ A·c² − B·s − (A + C) = 0
  const rest = [[s < 0 ? sNeg(S(B)) : B, fx(fn)], [-(A + C), '']];
  const why = `$\\sin^{2} x + \\cos^{2} x = 1$, поэтому $${fx2(other(fn))} = 1 - ${fx2(fn)}$.`;
  return swapped(fn, pair, A, fx2(other(fn)), rest, `1 - ${fx2(fn)}`, [
    { tex: `1 + ${fx2(fn)}`, f: (x) => 1 + F[fn](x) ** 2, why },
    { tex: `${fx2(fn)} - 1`, f: (x) => F[fn](x) ** 2 - 1, why },
    { tex: `1 - ${fx(fn)}`, f: (x) => 1 - F[fn](x), why: `${why} Квадрат не пропадает.` },
  ], R);
}
/** h·cos 2x + B·f(x) + C. */
function tDouble(R) {
  const fn = pickFn(R), pair = pairOf(R, 'trig');
  if (!pair || !sSign(S(pair.p[1]))) return null;
  let p = pair.p;
  if (p[0] % 2) p = p.map(c => sMul(S(c), sInt(2)));
  const A = sNum(S(p[0])), C = sNum(S(p[2])), h = A / 2;
  const sin = fn === 'sin';
  // sin: −h·cos 2x + B s + (h + C); меняем знаки, чтобы cos 2x шёл с плюсом
  const rest = sin ? [[sNeg(S(p[1])), fx(fn)], [-(h + C), '']] : [[p[1], fx(fn)], [h + C, '']];
  const why = sin ? '$\\cos 2x = 1 - 2\\sin^{2} x$.' : '$\\cos 2x = 2\\cos^{2} x - 1$.';
  const g = F[fn];
  return swapped(fn, { ...pair, p }, h, '\\cos 2x', rest, sin ? `1 - 2${fx2(fn)}` : `2${fx2(fn)} - 1`, [
    { tex: sin ? `2${fx2(fn)} - 1` : `1 - 2${fx2(fn)}`, f: (x) => (sin ? 1 : -1) * (2 * g(x) ** 2 - 1), why: `Знаки наоборот: ${why}` },
    { tex: sin ? `1 - ${fx2(fn)}` : `${fx2(fn)} - 1`, f: (x) => (sin ? -1 : 1) * (g(x) ** 2 - 1), why: `Потерян множитель 2: ${why}` },
    { tex: `2${fx(fn)}`, f: (x) => 2 * g(x), why: `Двойку нельзя вынести из-под знака косинуса: ${why}` },
  ], R);
}
/** sin 2x = p·g(x): вынести g(x) за скобку. */
const SIN2 = [sInt(1), sInt(-1), sRad(ONE, 2), sRad(rat(-1), 2), sRad(ONE, 3), sRad(rat(-1), 3)];
function tSin2(R) {
  const g = pickFn(R), o = other(g), p = R.pick(SIN2), np = sNeg(p);
  const v = valueOf(o, sMul(p, sr(rat(1, 2)))), zero = valueOf(g, sInt(0));
  const parts = [{ fn: g, v: zero }, { fn: o, v }];
  const tex = R.chance(0.6) ? `\\sin 2x = ${sumTex([[p, fx(g)]])}` : `${sumTex([[1, '\\sin 2x'], [np, fx(g)]])} = 0`;
  const br = (k, c) => `${fx(g)}\\left(${sumTex([[k, fx(o)], [c, '']])}\\right) = 0`;
  const P = sNum(p), G = F[g], O = F[o];
  const form = formStage(tex, { tex: br(2, np), fact: `${fx(g)} = 0\\ \\text{или}\\ ${fx(o)} = ${v.tex}` }, [
    { tex: `${sumTex([[2, fx(o)]])} = ${sTex(p)}`, lost: true, why: `Делить на $${fx(g)}$ нельзя: потеряются корни уравнения $${fx(g)} = 0$. Выноси за скобку.` },
    { tex: br(1, np), f: (x) => G(x) * (O(x) - P), why: '$\\sin 2x = 2\\sin x\\cos x$ — множитель 2 потерян.' },
    { tex: br(2, p), f: (x) => G(x) * (2 * O(x) + P), why: 'Проверь знак при переносе в левую часть.' },
  ], parts, R);
  const series = parts.map(q => seriesStage(q.fn, q.v, R));
  return form && series.every(Boolean) ? { tex, parts, stages: [form, ...series] } : null;
}
/** a·sin x + b·cos x = 0. */
const H1 = [[1, -1], [1, 1], [sInt(1), sRad(rat(-1), 3)], [sInt(1), sRad(ONE, 3)], [sRad(ONE, 3), sInt(-1)], [sRad(ONE, 3), sInt(1)], [2, -3], [1, -2], [3, 1], [1, 3], [2, 1], [3, -1]];
function tHomog1(R) {
  const [a, b] = R.pick(H1).map(S);
  const A = sNum(a), B = sNum(b), tg = -B / A;
  const v = valuesFor('tan').find(x => Math.abs(x.val - tg) < 1e-12) || plainValue(rat(-b.p.n, a.p.n));
  const parts = [{ fn: 'tan', v }];
  const tex = R.chance(0.6) ? `${sumTex([[a, '\\sin x'], [b, '\\cos x']])} = 0` : `${sumTex([[a, '\\sin x']])} = ${sumTex([[sNeg(b), '\\cos x']])}`;
  const line = (p, q) => `${sumTex([[p, fx('tan')], [q, '']])} = 0`;
  const T = Math.tan;
  const form = formStage(tex, { tex: line(a, b), fact: `${fx('tan')} = ${v.tex}` }, [
    { tex: line(a, sNeg(b)), f: (x) => A * T(x) - B, why: 'Проверь знак: делим **обе** части на $\\cos x$, знаки слагаемых сохраняются.' },
    { tex: line(b, a), f: (x) => B * T(x) + A, why: '$\\dfrac{\\sin x}{\\cos x} = \\operatorname{tg} x$, а $\\dfrac{\\cos x}{\\cos x} = 1$: множитель при синусе остаётся при тангенсе.' },
    { tex: `${sumTex([[a, fx('tan')]])} = 0`, f: (x) => A * T(x), why: '$\\dfrac{\\cos x}{\\cos x} = 1$, а не 0: второе слагаемое не исчезает.' },
  ], parts, R, `${tex}\\quad |:\\cos x \\ne 0`);
  const st = seriesStage('tan', v, R);
  return form && st && { tex, parts, stages: [form, st] };
}
/** A·sin²x + B·sin x·cos x + C·cos²x = D. */
function tHomog2(R) {
  const pair = pairOf(R, 'tan');
  if (!pair || !pair.p[1]) return null;
  const q = quadStages('tan', pair, R);
  if (!q) return null;
  const [a, b, c] = pair.p, D = R.chance(0.45) ? R.pick([1, 2, 3]) : 0;
  const A = a + D, C = c + D;
  if (!A || (!C && !D)) return null;
  const tex = `${sumTex([[A, '\\sin^{2} x'], [b, '\\sin x\\cos x'], [C, '\\cos^{2} x']])} = ${D}`;
  const t2 = fx2('tan'), t1 = fx('tan'), T = Math.tan;
  const show = (p, r = '0') => `${polyTex(p, t2, t1)} = ${r}`;
  const form = formStage(tex, { tex: D ? `${polyTex([A, b, C], t2, t1)} = ${D === 1 ? '' : D}\\left(${t2} + 1\\right)`.replace(/= \\left\((.*)\\right\)$/, '= $1') : show(pair.p), fact: show(pair.p) }, [
    D && { tex: show([A, b, C], D), f: (x) => evalP([A, b, C - D], T(x)), why: `Правую часть тоже делим на $\\cos^{2} x$: $\\dfrac{${D}}{\\cos^{2} x} = ${D === 1 ? '' : D}\\left(\\operatorname{tg}^{2} x + 1\\right)$.` },
    D && { tex: show([A, b, C]), f: (x) => evalP([A, b, C], T(x)), why: `Справа не 0: $${D} = ${D === 1 ? '' : D}\\left(\\sin^{2} x + \\cos^{2} x\\right)$ — это число нельзя потерять.` },
    !D && { tex: show([C, b, A]), f: (x) => evalP([C, b, A], T(x)), why: 'Делим на $\\cos^{2} x$: $\\dfrac{\\sin^{2} x}{\\cos^{2} x} = \\operatorname{tg}^{2} x$, а $\\cos^{2} x$ даёт 1.' },
    !D && { tex: show([A, 0, b + C]), f: (x) => evalP([A, 0, b + C], T(x)), why: '$\\dfrac{\\sin x\\cos x}{\\cos^{2} x} = \\operatorname{tg} x$, а не 1.' },
    !D && { tex: show([A, -b, C]), f: (x) => evalP([A, -b, C], T(x)), why: 'При делении на $\\cos^{2} x$ знаки слагаемых сохраняются.' },
  ], q.parts, R, `${tex}\\quad |:\\cos^{2} x \\ne 0`);
  return form && { ...q, tex, stages: [form, ...q.stages] };
}
/** Приведение: [запись, верная функция, знак, сдвиг на π/2 (функция меняется)]. */
const RED = {
  sin: [['\\cos\\left(\\frac{\\pi}{2} - x\\right)', 1, 1], ['\\cos\\left(\\frac{\\pi}{2} + x\\right)', -1, 1], ['\\sin\\left(\\pi - x\\right)', 1, 0], ['\\sin\\left(\\pi + x\\right)', -1, 0], ['\\cos\\left(\\frac{3\\pi}{2} + x\\right)', 1, 1], ['\\cos\\left(\\frac{3\\pi}{2} - x\\right)', -1, 1]],
  cos: [['\\sin\\left(\\frac{\\pi}{2} - x\\right)', 1, 1], ['\\sin\\left(\\frac{\\pi}{2} + x\\right)', 1, 1], ['\\cos\\left(\\pi - x\\right)', -1, 0], ['\\cos\\left(\\pi + x\\right)', -1, 0], ['\\sin\\left(\\frac{3\\pi}{2} - x\\right)', -1, 1], ['\\sin\\left(\\frac{3\\pi}{2} + x\\right)', -1, 1]],
};
function tReduce(R) {
  const fn = pickFn(R), pair = pairOf(R, 'trig');
  if (!pair || !sSign(S(pair.p[1]))) return null;
  const q = quadStages(fn, pair, R);
  if (!q) return null;
  const [body, sg, half] = R.pick(RED[fn]);
  const [A, B, C] = pair.p, k = sg < 0 ? sNeg(S(B)) : S(B);
  const tex = `${sumTex([[A, fx2(fn)], [k, body], [C, '']])} = 0`;
  const show = (c, f) => `${sumTex([[A, fx2(fn)], [c, fx(f)], [C, '']])} = 0`;
  const g = at(fn), o = at(other(fn)), a = sNum(S(A)), b = sNum(S(B)), c = sNum(S(C));
  const formula = `$${body} = ${sg < 0 ? '-' : ''}${fx(fn)}$`;
  const name = half ? `Со сдвигом на $\\frac{\\pi}{2}$ и $\\frac{3\\pi}{2}$ функция меняется на кофункцию: ${formula}.` : `Со сдвигом на $\\pi$ функция не меняется: ${formula}.`;
  const form = formStage(tex, { tex: show(B, fn) }, [
    { tex: show(sNeg(S(B)), fn), f: (x) => a * g(x) ** 2 - b * g(x) + c, why: `Проверь знак по четверти: ${formula}.` },
    { tex: show(B, other(fn)), f: (x) => a * g(x) ** 2 + b * o(x) + c, why: name },
    { tex: show(sNeg(S(B)), other(fn)), f: (x) => a * g(x) ** 2 - b * o(x) + c, why: name },
  ], q.parts, R);
  return form && { ...q, tex, stages: [form, ...q.stages] };
}

const TEMPLATES = {
  basic: tBasic, quad: tQuad, pythag: tPythag, double: tDouble, sin2: tSin2, homog1: tHomog1, homog2: tHomog2, reduce: tReduce,
};
const FULL = ['form', 'troots', 'keep', 'series'];
/** Какие шаги бывают у вида (серия повторяется по числу значений). */
export const TEMPLATE_STEPS = {
  basic: ['series'], quad: ['troots', 'keep', 'series'], pythag: FULL, double: FULL, sin2: ['form', 'series'],
  homog1: ['form', 'series'], homog2: ['form', 'troots', 'series'], reduce: FULL,
};
const ALL = ['quad', 'pythag', 'double', 'sin2', 'homog1', 'homog2', 'reduce'];

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'Простейшие уравнения', about: 'sin x = 1/2, cos x = −√2/2, tg x = 1: выбери серию корней.', kinds: ['basic'] },
  { name: 'Квадратное уравнение', about: '2sin²x − 3sin x + 1 = 0: корни t, отбор |t| ≤ 1 и серии.', kinds: ['quad'] },
  { name: 'sin²x + cos²x = 1', about: '2cos²x + 3sin x − 3 = 0: сначала одна функция.', kinds: ['pythag'] },
  { name: 'Косинус двойного угла', about: 'cos 2x + 3sin x − 2 = 0: выбери нужную формулу.', kinds: ['double'] },
  { name: 'Синус двойного угла', about: 'sin 2x = √3 cos x: за скобку, а не делить.', kinds: ['sin2'] },
  { name: 'Однородные', about: 'sin x − √3 cos x = 0: делим на cos x и получаем тангенс.', kinds: ['homog1', 'homog2'] },
  { name: 'Формулы приведения', about: 'cos(π/2 − x), sin(π + x): функция и знак.', kinds: ['reduce'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ALL, mix: true },
  { name: 'Как на экзамене', about: 'Пункт а): реши на бумаге и найди свой ответ.', kinds: ALL, mix: true, exam: true },
];
export const LEVEL_COUNT = LEVELS.length;
export const ladder = () => stageLadder(STEP_KEYS, LEVELS, L => (L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])));

/** Ответ целиком выбором: неверные — ошибка в одной из серий или потерянное значение. */
function answerStage(parts, R) {
  const fams = parts.map(p => familiesOf(p.fn, p.v)), ok = fams.flat();
  const wrongs = parts.flatMap((p, i) => {
    const swap = R.shuffle(seriesWrongs(p.fn, p.v)).slice(0, 2).map(w => ({ fams: fams.flatMap((f, j) => (j === i ? w.fams : f)), why: `$${fx(p.fn)} = ${p.v.tex}$. ${w.why}` }));
    const lost = parts.length > 1 ? [{ fams: fams.filter((_, j) => j !== i).flat(), why: `Потеряны корни уравнения $${fx(p.fn)} = ${p.v.tex}$.` }] : [];
    return [...swap, ...lost];
  });
  const text = famText(ok);
  return choiceStage('answer', { text }, distinct(ok, R.shuffle(wrongs)), R, {
    factText: text, factLabel: 'Ответ', ariaLabel: 'Варианты ответа', empty: 'Выбери ответ.',
  }, 3);
}

export const generateTask = generatorOf((level, R, taskNo) => {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R, taskNo);
  if (!t) return null;
  const stages = L.exam ? [answerStage(t.parts, R)] : t.stages;
  if (stages.some(s => !s)) return null;
  const fams = t.parts.flatMap(p => familiesOf(p.fn, p.v));
  return {
    kind, tex: t.tex, key: t.tex, question: 'Решите уравнение.', parts: t.parts, answerTex: familiesTex(fams),
    stages, steps: stages.map(s => s.key), finishText: `**Ответ:** ${famText(fams)}`,
  };
});
