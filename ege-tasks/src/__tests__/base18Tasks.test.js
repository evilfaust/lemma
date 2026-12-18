// @vitest-environment node
// ЕГЭ база №18: каждое задание пересчитывается по НАПЕЧАТАННОМУ условию
// (текст задачи для листа и банка) независимым вычислителем, а не моделью
// генератора: числа, выражения от m, неравенства, отрезки, точки на прямой,
// записи решений словами и числовой прямой.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  buildMatchTask, statementMd, generateBase18Task, EGE_BASE_18_TYPES, KINDS, LETTERS,
  solveSigns, piecesFrom, piecesTex,
} from '../utils/base18Tasks';
import { compileFn } from './helpers/fnTexEval';
import { parseNumberLine } from '../utils/numberLine';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });

/** Разбор напечатанного условия: две колонки таблицы, прямая, m. */
function parseStatement(md) {
  const rows = md.split('\n').filter(l => /^\| [АБВГ]\) /.test(l)).map(l => l.split('|').map(c => c.trim()).filter(Boolean));
  const cell = (c) => {
    const m = c.match(/^[АБВГ1-4]\) (.*)$/);
    return m[1];
  };
  const left = rows.map(r => cell(r[0])), right = rows.map(r => cell(r[1]));
  const block = md.match(/```numline\n([\s\S]*?)```/);
  const mEq = md.match(/^Число \$m\$ равно \$(.*)\$\.$/m);
  return { left, right, line: block ? parseNumberLine(block[1]) : null, mTex: mEq ? mEq[1] : null };
}
const unmath = (c) => c.replace(/^\$|\$$/g, '');
// m и n подставляются числами (команды вроде \frac не трогаются)
const evalAt = (tex, m, n = null) => compileFn(tex.replace(/\\[a-zA-Z]+|[mn]/g, (t) => {
  if (t === 'm' || t === 'n') {
    const v = t === 'm' ? m : n;
    if (v == null) throw new Error(`в «${tex}» нет значения ${t}`);
    return `(${v})`;
  }
  return t;
}))(0);
const segOf = (tex) => {
  const m = unmath(tex).match(/\\left\[(-?\d+);\\,(-?\d+)\\right\]/);
  return [Number(m[1]), Number(m[2])];
};

/** Напечатанное решение словами → предикат. */
function solutionPredicate(tex) {
  const parts = unmath(tex).split(' \\text{ или } ');
  const num = (s) => Number(s.replace('{,}', '.'));
  const preds = parts.map(p => {
    let m;
    if ((m = p.match(/^x \\ne (-?[\d{},]+)$/))) return (x) => x !== num(m[1]);
    if ((m = p.match(/^x = (-?[\d{},]+)$/))) return (x) => x === num(m[1]);
    if ((m = p.match(/^(-?[\d{},]+) (<|\\leqslant) x (<|\\leqslant) (-?[\d{},]+)$/))) {
      const a = num(m[1]), b = num(m[4]);
      return (x) => (m[2] === '<' ? x > a : x >= a) && (m[3] === '<' ? x < b : x <= b);
    }
    if ((m = p.match(/^x (<|>|\\leqslant|\\geqslant) (-?[\d{},]+)$/))) {
      const a = num(m[2]);
      return { '<': x => x < a, '>': x => x > a, '\\leqslant': x => x <= a, '\\geqslant': x => x >= a }[m[1]];
    }
    throw new Error(`не разобрано решение «${p}»`);
  });
  return (x) => preds.some(f => f(x));
}

/** Напечатанное решение числовой прямой (`numline: …` в ячейке) → предикат. */
function numlinePredicate(cellText) {
  const spec = cellText.match(/`numline: (.*)`/)[1];
  const model = parseNumberLine(spec);
  return (x) => model.bars.some(b => x > b.from && x < b.to)
    || model.points.some(p => p.filled && Math.abs(p.x - x) < 1e-9);
}

/** Напечатанное неравенство → предикат (x вне области — не решение). */
function inequalityPredicate(tex) {
  const m = unmath(tex).match(/^(.*?) (\\leqslant|\\geqslant|<|>) (.*)$/);
  const L = compileFn(m[1]), R = compileFn(m[3]);
  return (x) => {
    const a = L(x), b = R(x);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    const eps = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    return { '<': a < b - eps, '>': a > b + eps, '\\leqslant': a <= b + eps, '\\geqslant': a >= b - eps }[m[2]];
  };
}

const TASKS = [];
const rnd = seeded(18);
for (const kind of KINDS) {
  for (let i = 0; i < 60; i++) TASKS.push(buildMatchTask(kind, { rnd, ...(kind === 'ineq' && i % 2 ? { form: 'line' } : {}) }));
}
for (const type of Object.keys(EGE_BASE_18_TYPES)) for (let i = 0; i < 20; i++) TASKS.push({ sheet: generateBase18Task(type, rnd), type });

const statementOf = (t) => (t.sheet ? t.sheet.statement_md : statementMd(t));
const answerOf = (t) => (t.sheet ? t.sheet.answer : t.answer);
const kindOf = (md) => (md.includes('неравенств') ? 'ineq' : md.includes('ОТРЕЗКИ') ? 'segments' : 'line');

describe('ядро решений', () => {
  it('промежутки по точкам и знакам', () => {
    expect(piecesTex(solveSigns({ zeros: [{ r: 1, mult: 1 }, { r: 3, mult: 1 }], op: '<' }))).toBe('1 < x < 3');
    expect(piecesTex(solveSigns({ zeros: [{ r: 1, mult: 1 }, { r: 3, mult: 1, den: true }], op: '>=' }))).toBe('x \\leqslant 1 \\text{ или } x > 3');
    expect(piecesTex(solveSigns({ zeros: [{ r: 2, mult: 2 }], op: '>' }))).toBe('x \\ne 2');
    expect(piecesTex(solveSigns({ zeros: [{ r: 2, mult: 2 }], op: '<=' }))).toBe('x = 2');
    expect(piecesTex(solveSigns({ zeros: [{ r: 1, mult: 2 }, { r: 3, mult: 1 }], op: '<' }))).toBe('x < 1 \\text{ или } 1 < x < 3');
    expect(piecesTex(solveSigns({ zeros: [{ r: 3, mult: 1 }], op: '<', domain: 1 }))).toBe('1 < x < 3');
    expect(piecesFrom([0, 2], [false, true, true], [true, false])).toEqual([
      { lo: 0, hi: 2, loIn: true, hiIn: false }, { lo: 2, hi: null, loIn: false, hiIn: false },
    ]);
  });
});

describe('задания №18 по напечатанному условию', () => {
  it('разметка: четыре строки, формулы рендерятся, ответ — перестановка 1–4', () => {
    for (const t of TASKS) {
      const md = statementOf(t), ans = answerOf(t);
      const { left, right } = parseStatement(md);
      expect(left, md).toHaveLength(4);
      expect(right).toHaveLength(4);
      for (const c of [...left, ...right]) if (c.startsWith('$')) expect(() => render(unmath(c)), c).not.toThrow();
      expect(ans.split('').sort().join('')).toBe('1234');
      expect(md).toContain('| А | Б | В | Г |');
    }
  });

  it('числа и выражения от m лежат в напечатанных отрезках, отрезки разные', () => {
    let n = 0;
    for (const t of TASKS) {
      const md = statementOf(t);
      if (kindOf(md) !== 'segments') continue;
      n++;
      const { left, right, mTex, line } = parseStatement(md);
      // m — числом в тексте или отметкой на прямой, n — только отметкой
      const marks = Object.fromEntries((line?.marks || []).map(mk => [mk.label, mk.x]));
      const m = mTex ? compileFn(mTex)(0) : marks.m ?? null;
      const nv = marks.n ?? null;
      if (line) expect(Object.keys(marks).sort()).toEqual(['m', 'n']);
      const segs = right.map(segOf);
      expect(new Set(segs.map(s => s[0])).size).toBe(4);
      answerOf(t).split('').forEach((d, i) => {
        const v = evalAt(unmath(left[i]), m, nv);
        const [a, b] = segs[Number(d) - 1];
        expect(v > a + 0.02 && v < b - 0.02, `${left[i]} = ${v} ∉ [${a}; ${b}]`).toBe(true);
        // Ни в каком другом отрезке
        segs.forEach(([c, e], j) => { if (j !== Number(d) - 1) expect(v >= c && v <= e).toBe(false); });
      });
    }
    expect(n).toBeGreaterThan(150);
  });

  it('точки на прямой: каждое число — в своей точке и ни в какой другой', () => {
    let n = 0;
    for (const t of TASKS) {
      const md = statementOf(t);
      if (kindOf(md) !== 'line') continue;
      n++;
      const { left, right, line } = parseStatement(md);
      const marks = Object.fromEntries(line.marks.map(mk => [mk.label, mk.x]));
      const m = marks.m ?? null;
      const nv = marks.n ?? null;
      const xs = ['A', 'B', 'C', 'D'].map(p => marks[p]);
      expect(xs.every(Number.isFinite)).toBe(true);
      expect(xs.slice().sort((a, b) => a - b)).toEqual(xs); // A–D слева направо
      expect(left.map(unmath)).toEqual(['A', 'B', 'C', 'D']);
      answerOf(t).split('').forEach((d, i) => {
        const v = evalAt(unmath(right[Number(d) - 1]), m, nv);
        const near = xs.map(x => Math.abs(x - v));
        expect(near[i], `${right[Number(d) - 1]} = ${v}, точка ${xs[i]}`).toBeLessThan(0.011);
        near.forEach((dist, j) => { if (j !== i) expect(dist).toBeGreaterThan(0.3); });
      });
      // Все точки и m — на видимой части прямой
      const { from, to } = line.scale;
      for (const x of Object.values(marks)) expect(x > from && x < to).toBe(true);
    }
    expect(n).toBeGreaterThan(100);
  });

  it('неравенства: напечатанное решение совпадает с подстановкой, решения разные', () => {
    let n = 0;
    for (const t of TASKS) {
      const md = statementOf(t);
      if (kindOf(md) !== 'ineq') continue;
      n++;
      const { left, right } = parseStatement(md);
      const sols = right.map(c => (c.includes('`numline:') ? numlinePredicate(c) : solutionPredicate(c)));
      const xs = [];
      for (let x = -8; x <= 12; x += 0.125) xs.push(Math.round(x * 1000) / 1000);
      answerOf(t).split('').forEach((d, i) => {
        const ineq = inequalityPredicate(left[i]);
        const sol = sols[Number(d) - 1];
        for (const x of xs) expect(sol(x), `${left[i]} ↔ ${right[Number(d) - 1]} при x = ${x}`).toBe(ineq(x));
      });
      // Решения правого столбца попарно различаются
      const sig = sols.map(f => xs.map(x => (f(x) ? 1 : 0)).join(''));
      expect(new Set(sig).size).toBe(4);
    }
    expect(n).toBeGreaterThan(150);
  });

  it('генератор листа: типы, тексты разные, буквы под ответ', () => {
    for (const type of Object.keys(EGE_BASE_18_TYPES)) {
      const seen = new Set();
      for (let i = 0; i < 12; i++) seen.add(generateBase18Task(type, rnd).statement_md);
      expect(seen.size).toBeGreaterThan(9);
    }
    expect(LETTERS).toEqual(['А', 'Б', 'В', 'Г']);
  });
});
