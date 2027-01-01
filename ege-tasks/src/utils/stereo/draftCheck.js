// Сверка чертежа с условием задачи: числа, которые названы в условии явно
// («AB = 4√2», «SK : KA = 1 : 3», «M — середина SC», «все рёбра равны 8»),
// сравниваются с построенной моделью. Сюда приходит черновик от ИИ: движок
// принимает любую верную команду, а перепутанный порядок букв — не ошибка
// записи, её видно только по условию.
//
// Чистый модуль. Чего не разобрали — о том молчим: сверка не обещает полноты.
import { dimensionValue } from './dimensions';
import { dist, len, sub, cross } from './vec3';
import { prettyName as pretty } from './bodies';

const LOOKALIKE = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X' };
const SUB = '₀₁₂₃₄₅₆₇₈₉';

/** Условие → плоский текст: LaTeX развёрнут, индексы цифрами, имена точек латиницей. */
export function plainStatement(text) {
  let t = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/[₀-₉]/g, (c) => SUB.indexOf(c))
    .replace(/\{,\}/g, ',')
    .replace(/\\(?:left|right|displaystyle|,|;|!|:|quad|qquad)(?![a-z])/g, '')
    .replace(/\\(?:colon|ratio)(?![a-z])/g, ':')
    .replace(/_\{?(\d)\}?/g, '$1')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, (all, x) => (/^\d+$/.test(x.trim()) ? `√${x.trim()}` : `√(${x})`))
    .replace(/\\sqrt\s*(\d)/g, '√$1')
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '$1/$2')
    .replace(/[$~]/g, ' ');
  // Кириллические двойники — только в записи точек: «АВС», «А1», одиночная буква.
  t = t.replace(/(?<![а-яёА-ЯЁ])[АВСЕНКМОРТХA-Z][АВСЕНКМОРТХA-Z\d]*(?![а-яё])/g,
    (w) => w.replace(/[А-Я]/g, (c) => LOOKALIKE[c] || c));
  return t
    .replace(/([A-Z]\d?)\s+(?=[A-Z]\d?\s*[=:])/g, '$1')
    .replace(/(\d)\s+(?=√)/g, '$1')
    .replace(/\s+/g, ' ');
}

const P = '[A-Z]\\d?';
const NUM = '(?:\\([^()]*\\)|\\d+(?:,\\d+)?)?(?:√(?:\\([^()]*\\)|\\d+(?:,\\d+)?))?(?:/(?:\\([^()]*\\)|√?\\d+))?';
const value = (s) => (s && s.trim() ? dimensionValue(s.trim()) : NaN);
const close = (a, b) => Math.abs(a - b) <= 0.012 * Math.max(Math.abs(a), Math.abs(b), 0.1);
const say = (x) => String(Math.round(x * 100) / 100).replace('.', ',');

const SIDES = [[/треугольн/, 3], [/четыр[её]хугольн/, 4], [/шестиугольн/, 6]];

/** Основание тела: его вершины по порядку. */
function baseRing(body) {
  const n = body.spec?.n;
  return n >= 3 && ['prism', 'pyramid', 'frustum'].includes(body.spec.kind) ? body.order.slice(0, n) : null;
}

/**
 * Расхождения чертежа с условием — готовыми фразами; сошлось — [].
 * model — результат evaluateScene.
 */
export function draftMismatches(statement, model) {
  const t = plainStatement(statement);
  const pos = (name) => model.points?.[name]?.pos;
  const seg = (a, b) => (pos(a) && pos(b) ? dist(pos(a), pos(b)) : null);
  const out = [];
  const add = (text) => { if (!out.includes(text)) out.push(text); };
  const length = (a, b, want) => {
    const got = seg(a, b);
    if (out.some((x) => x.startsWith(`${pretty(b)}${pretty(a)}:`))) return;
    if (got != null && want > 0 && !close(got, want)) add(`${pretty(a)}${pretty(b)}: в условии ${say(want)}, на чертеже ${say(got)}`);
  };

  // SK : KA = 1 : 3
  for (const m of t.matchAll(new RegExp(`(${P})(${P}) ?: ?(${P})(${P}) ?= ?(\\d+) ?: ?(\\d+)`, 'g'))) {
    const [a, b] = [seg(m[1], m[2]), seg(m[3], m[4])];
    if (a == null || !(b > 1e-9)) continue;
    if (!close(a / b, m[5] / m[6])) {
      add(`${pretty(m[1])}${pretty(m[2])} : ${pretty(m[3])}${pretty(m[4])} в условии ${m[5]} : ${m[6]}, на чертеже ${say(a / b)} : 1`);
    }
  }
  // «точка L делит ребро A1B1 в отношении 1 : 3, считая от (вершины) B1»
  for (const m of t.matchAll(new RegExp(`(${P}) делит (?:[а-яё]+ ){0,2}(${P})(${P}) в отношении (\\d+) ?: ?(\\d+),? считая от (?:[а-яё]+ )?(${P})`, 'g'))) {
    const [, n, a, b, p, q, from] = m;
    if (from !== a && from !== b) continue;
    const to = from === a ? b : a;
    const [x, y] = [seg(from, n), seg(n, to)];
    if (x != null && y > 1e-9 && !close(x / y, p / q)) {
      add(`${pretty(from)}${pretty(n)} : ${pretty(n)}${pretty(to)} в условии ${p} : ${q}, на чертеже ${say(x / y)} : 1`);
    }
  }
  // AB = AC = √29; A1E = 6EA; SA = SB
  for (const m of t.matchAll(new RegExp(`(?<![A-Z\\d:] ?)((?:${P}${P} ?= ?)+)(${NUM}) ?(${P}${P})?(?! ?[:°^\\\\]|[A-Z])`, 'g'))) {
    const pairs = [...m[1].matchAll(new RegExp(`(${P})(${P})`, 'g'))].map((x) => [x[1], x[2]]);
    const tail = m[3] ? new RegExp(`(${P})(${P})`).exec(m[3]).slice(1) : null;
    const v = value(m[2]);
    if (tail) {
      const base = seg(...tail);
      const k = m[2].trim() ? v : 1;
      if (base != null && k > 0) pairs.forEach(([a, b]) => length(a, b, k * base));
    } else if (v > 0) pairs.forEach(([a, b]) => length(a, b, v));
  }
  // «боковое ребро SA равно 7», «сторона основания AB равна 6»
  for (const m of t.matchAll(new RegExp(`(?:ребро|сторона(?: основания)?|высота|диагональ|отрезок) (${P})(${P}) ?(?:равн[аоы]|=) ?(${NUM})`, 'g'))) length(m[1], m[2], value(m[3]));

  // M — середина SC; M и N — середины рёбер AB и AD
  for (const m of t.matchAll(new RegExp(`((?:${P}(?:, ?| и ))*${P}) ?(?:[-–—]|явля[а-яё]+|) ?(?:соответственно )?середин[а-яё]* (?:(?:р[её]б[а-яё]+|отрезк[а-яё]+|сторон[а-яё]*|высот[а-яё]*|диагонал[а-яё]+) )?((?:${P}${P}(?:, ?| и ))*${P}${P})`, 'g'))) {
    const names = m[1].match(new RegExp(P, 'g'));
    const segs = [...m[2].matchAll(new RegExp(`(${P})(${P})`, 'g'))];
    if (names.length !== segs.length) continue;
    names.forEach((n, i) => {
      const [, a, b] = segs[i];
      const [x, y] = [seg(n, a), seg(n, b)];
      const whole = seg(a, b);
      if (x != null && y != null && whole && !(close(x, y) && close(x + y, whole))) add(`${pretty(n)} — не середина ${pretty(a)}${pretty(b)}`);
    });
  }

  const { body } = model;
  const ring = body && baseRing(body);
  const edge = (e) => seg(e[0], e[1]);
  const all = new RegExp(`все (?:е[её] )?р[её]бра(?: котор[а-яё]+)?(?: [а-яё]+)? равны (${NUM})`).exec(t) || new RegExp(`все р[её]бра котор[а-яё]+ равны (${NUM})`).exec(t);
  if (all && value(all[1]) > 0 && body?.edges?.length) {
    const bad = body.edges.find((e) => edge(e) != null && !close(edge(e), value(all[1])));
    if (bad) length(bad[0], bad[1], value(all[1]));
  }
  if (ring) {
    const kind = body.spec.kind === 'prism' ? 'призм' : 'пирамид';
    const named = new RegExp(`правильн[а-яё]+ ([а-яё]+угольн)[а-яё]* ${kind}`, 'i').exec(t);
    const n = named && SIDES.find(([re]) => re.test(named[1]))?.[1];
    if (n && n !== ring.length) add(`В основании по условию ${n}-угольник, на чертеже ${ring.length}-угольник`);
    const inRing = (e) => e.every((v) => ring.includes(v));
    const inTop = (e) => e.every((v) => !ring.includes(v));
    const side = new RegExp(`(?:сторон[аы]|р[её]бр[оа]) (?:е[её] )?основания(?: (?:призмы|пирамиды))?(?: [A-Z\\d]+)? ?(?:равн[аоы]|=) ?(${NUM})`, 'i').exec(t);
    if (side) length(ring[0], ring[1], value(side[1]));
    const lateral = new RegExp(`боков(?:ое ребро|ые р[её]бра)(?: (?:призмы|пирамиды))?(?: [A-Z\\d]+)? ?(?:равн[аоы]|=) ?(${NUM})`, 'i').exec(t);
    if (lateral) {
      const e = body.edges.find((x) => !inRing(x) && !inTop(x));
      if (e) length(e[0], e[1], value(lateral[1]));
    }
    const high = new RegExp(`высота (?:призмы|пирамиды)(?: [A-Z\\d]+)? ?(?:равна|=) ?(${NUM})`, 'i').exec(t);
    const top = body.order.find((v) => !ring.includes(v));
    if (high && value(high[1]) > 0 && top) {
      const [a, b, c, s] = [ring[0], ring[1], ring[2], top].map(pos);
      if (a && b && c && s) {
        const nrm = cross(sub(b, a), sub(c, a));
        const w = sub(s, a);
        const h = Math.abs(nrm.x * w.x + nrm.y * w.y + nrm.z * w.z) / len(nrm);
        if (!close(h, value(high[1]))) add(`Высота: в условии ${say(value(high[1]))}, на чертеже ${say(h)}`);
      }
    }
  }
  return out;
}
