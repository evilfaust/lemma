// Одна команда — несколько шагов. Некоторые построения учитель называет одним
// словом, а на чертеже это цепочка: сечение методом следов, угол между
// скрещивающимися прямыми (сначала параллельный перенос), сумма векторов
// (перенос конца + стрелка). Каждое звено — обычный шаг журнала: его видно в
// эфире и в пособии, можно править и удалять, в тексте блока оно пишется
// обычной командой.
//
// Редактор и разбор блока ```stereo добавляют шаги только через appendOp.

import {
  evaluateScene, tryAppendOp, newOpId, isPairRef, pointOnLineRef, refName, opPointNames,
} from './scene';
import { prettyName } from './bodies';
import { intersectLines } from './geometry';
import { add, sub, mul, cross, len, dist, distToLine, paramOnLine } from './vec3';
import { dimensionValue } from './dimensions';
import { nextFreeName } from './naming';
import { constructSection } from './sectionSteps';

/** Прямая модели по ссылке (пара имён или id шага). */
function lineOf(model, ref) {
  if (isPairRef(ref)) {
    const [A, B] = ref.map((n) => model.points[n]?.pos);
    return A && B && dist(A, B) > 1e-9 ? { p: A, u: sub(B, A) } : null;
  }
  return model.lines.find((l) => l.id === ref) || null;
}

/** Отрезок между точками уже виден: ребро тела или проведённая линия. */
function isDrawn(model, [a, b]) {
  const [A, B] = [a, b].map((n) => model.points[n].pos);
  const u = sub(B, A);
  const tol = 1e-6 * model.body.size;
  return model.lines.some((l) => {
    if (distToLine(l.a, A, u) > tol || distToLine(l.b, A, u) > tol) return false;
    const t = [l.a, l.b].map((p) => paramOnLine(p, A, u));
    return Math.min(...t) <= 1e-6 && Math.max(...t) >= 1 - 1e-6;
  });
}

const sameDirection = (u, v) => len(cross(u, v)) <= 1e-6 * len(u) * len(v);

/** Добавить шаги подряд: либо все, либо ни одного. */
function appendAll(scene, ops) {
  let r = null;
  let cur = scene;
  for (const op of ops) {
    r = tryAppendOp(cur, op);
    if (!r.ok) return { ...r, scene, added: 0 };
    cur = r.scene;
  }
  return { ...r, added: ops.length };
}

// ─── угол между скрещивающимися прямыми ───────────────────────────────────

/**
 * Перенос для угла между скрещивающимися: сначала ищется готовая параллель
 * среди точек чертежа (A₁D ∥ B₁C — как в школьном решении), нет её — через
 * точку одной прямой проводится параллельная другой.
 * @returns {object[]|null} шаги; null — прямые не скрещиваются
 */
export function skewAngleOps(scene, op) {
  const model = evaluateScene(scene);
  const L1 = lineOf(model, op.l1);
  const L2 = lineOf(model, op.l2);
  if (!L1 || !L2 || intersectLines(L1, L2, model.body.size).kind !== 'skew') return null;
  const names = Object.keys(model.points).filter((n) => !model.points[n].alias && !(scene.hidden || []).includes(n));
  const found = [];
  // stay — прямая, что остаётся на месте; move — её соседка, которую переносим
  for (const [stay, move] of [[op.l1, op.l2], [op.l2, op.l1]]) {
    const u = lineOf(model, move).u;
    const size = isPairRef(move) ? len(u) : model.body.size;
    for (const p of names.filter((n) => pointOnLineRef(model, n, stay))) {
      for (const q of names) {
        const w = sub(model.points[q].pos, model.points[p].pos);
        if (len(w) < 1e-6 * model.body.size || !sameDirection(w, u)) continue;
        found.push({
          stay, move, pair: [p, q],
          // Концы отрезка — понятнее случайной точки на нём; длина — как у исходного
          cost: (isPairRef(stay) && stay.includes(p) ? 0 : 1) + Math.abs(len(w) / size - 1)
            + (model.body.vertices[p] && model.body.vertices[q] ? 0 : 0.5) + (stay === op.l1 ? 0 : 0.1),
        });
      }
    }
  }
  found.sort((a, b) => a.cost - b.cost);
  const mark = (stay, moved) => ({ ...op, l1: stay, l2: moved });
  const best = found[0];
  const said = (ref) => refName(ref, model.opsById);
  if (best) {
    const moved = `${best.pair.map(prettyName).join('')} ∥ ${said(best.move)}`;
    const angle = `угол между ${said(op.l1)} и ${said(op.l2)}`;
    // Ребро и уже проведённый отрезок заново не рисуем — хватает отметки угла
    if (isDrawn(model, best.pair)) return [{ note: `${moved}: ${angle}`, ...mark(best.stay, best.pair) }];
    return [
      { id: newOpId(), type: 'segment', ref: best.pair, note: `${moved} — параллельный перенос` },
      { note: `У${angle.slice(1)}`, ...mark(best.stay, best.pair) },
    ];
  }
  const [stay, move] = isPairRef(op.l1) ? [op.l1, op.l2] : [op.l2, op.l1];
  const through = isPairRef(stay) ? stay[0] : names.find((n) => pointOnLineRef(model, n, stay));
  if (!through) return null;
  const id = newOpId();
  return [
    { id, type: 'parallel', through, ref: move, note: `Через ${prettyName(through)} — прямая, параллельная ${said(move)}` },
    { note: `Угол между ${said(op.l1)} и ${said(op.l2)}`, ...mark(stay, id) },
  ];
}

// ─── сумма векторов ───────────────────────────────────────────────────────

/** «вектор AB + 1/2 AD»: конец — переносом точки, затем стрелка. */
function vectorSumOps(scene, op) {
  const model = evaluateScene(scene);
  const from = op.from || op.by[0].ref[0];
  const P = model.points[from]?.pos;
  const missing = [from, ...op.by.flatMap((x) => x.ref)].find((n) => !model.points[n]);
  if (missing) return { error: `Нет точки ${prettyName(missing)}` };
  const to = op.by.reduce((acc, { k, ref }) => add(
    acc,
    mul(sub(model.points[ref[1]].pos, model.points[ref[0]].pos), dimensionValue(k ?? '1')),
  ), P);
  if (dist(to, P) <= 1e-6 * model.body.size) return { error: 'Сумма — нулевой вектор, стрелку рисовать некуда' };
  const have = Object.keys(model.points).find((n) => dist(model.points[n].pos, to) <= 1e-6 * model.body.size);
  if (have) {
    if (op.name && op.name !== have) return { error: `Конец суммы — точка ${prettyName(have)}, она на чертеже уже есть` };
    return { ops: [{ id: op.id, type: 'vector', ref: [from, have], ...(op.note ? { note: op.note } : {}) }] };
  }
  const name = op.name || nextFreeName(model);
  return {
    ops: [
      { id: newOpId(), type: 'image', name, of: from, by: op.by, note: op.note || undefined },
      { id: op.id, type: 'vector', ref: [from, name] },
    ].map((o) => JSON.parse(JSON.stringify(o))),
  };
}

// ─── сечение по шагам ─────────────────────────────────────────────────────

/** Все имена, которые встречаются в сцене (в том числе в шагах с ошибкой). */
function takenNames(scene, model) {
  const out = new Set(Object.keys(model.points));
  for (const op of scene.ops || []) {
    for (const n of [op.name, op.name2, op.at, op.foot, ...opPointNames(op)]) if (n) out.add(n);
  }
  return [...out];
}

/**
 * Заменить шаг «сечение» его построением. Сам шаг остаётся последним (с тем же
 * id, цветом и подписью), поэтому ссылки на него не рвутся.
 * @returns {{ scene, count } | { error }}
 */
export function expandSection(scene, opId) {
  const ops = scene?.ops || [];
  const idx = ops.findIndex((o) => o.id === opId);
  const op = ops[idx];
  if (op?.type !== 'section') return { error: 'Это не сечение' };
  const all = evaluateScene({ ...scene, upTo: undefined });
  const before = evaluateScene(scene, { upTo: idx });
  const body = all.body;
  if (body.parts || body.cells || Object.keys(body.circles || {}).length || !body.faces.length) {
    return { error: 'По шагам сечение строится у куба, параллелепипеда, призмы и пирамиды — на одном теле' };
  }
  const poly = all.polys.find((p) => p.id === opId)?.pts;
  if (!poly || poly.length < 3) return { error: 'Плоскость не пересекает тело' };
  const given = op.pts.map((name) => ({ name, pos: before.points[name]?.pos }));
  const existing = before.points;
  const r = constructSection(body, given, poly, {
    taken: takenNames(scene, all),
    existing: Object.values(existing).filter((p) => !p.alias).map(({ name, pos }) => ({ name, pos })),
    notes: true,
    base: true,
  });
  if (!r) return { error: 'Построить это сечение по шагам не получилось: следы уходят слишком далеко или точки лежат внутри тела. Само сечение остаётся на чертеже' };
  const ids = Object.fromEntries(r.ops.map((o) => [o.id, newOpId()]));
  const fix = (ref) => (typeof ref === 'string' && ids[ref] ? ids[ref] : ref);
  const steps = r.ops.slice(0, -1).map((o) => {
    const x = { ...o, id: ids[o.id] };
    for (const f of ['ref', 'l1', 'l2', 'plane']) if (x[f]) x[f] = fix(x[f]);
    return x;
  });
  if (!steps.length) return { error: 'Строить нечего: все стороны сечения уже на чертеже' };
  const next = { ...scene, ops: [...ops.slice(0, idx), ...steps, op, ...ops.slice(idx + 1)] };
  const now = evaluateScene({ ...next, upTo: undefined });
  const broken = now.steps.some((st, i) => !st.ok
    && (i < idx || i >= idx + steps.length ? all.steps[i < idx ? i : i - steps.length]?.ok : true));
  if (broken) return { error: 'Построить это сечение по шагам не получилось. Само сечение остаётся на чертеже' };
  return { scene: next, count: steps.length };
}

// ─── общий вход ───────────────────────────────────────────────────────────

/**
 * Добавить шаг (или цепочку шагов) к сцене.
 * @returns {{ ok, error, note, scene, model, added }} added — сколько шагов
 *   появилось; при ошибке сцена прежняя
 */
export function appendOp(scene, op) {
  if (op.type === 'vectorSum') {
    const r = vectorSumOps(scene, op);
    return r.error ? { ok: false, error: r.error, scene, model: evaluateScene(scene), added: 0 } : appendAll(scene, r.ops);
  }
  if (op.type === 'section' && op.bySteps) {
    const { bySteps, ...plain } = op;
    void bySteps;
    const r = tryAppendOp(scene, plain);
    if (!r.ok) return { ...r, added: 0 };
    const e = expandSection(r.scene, plain.id);
    // Не вышло по шагам — сечение всё равно на чертеже, а причина сказана
    if (e.error) return { ...r, note: e.error, added: 1, partial: true };
    return { ok: true, error: null, note: null, scene: e.scene, model: evaluateScene(e.scene), added: e.count + 1 };
  }
  const r = tryAppendOp(scene, op);
  if (r.ok || op.type !== 'angleMark' || !op.l1) return { ...r, added: r.ok ? 1 : 0 };
  const chain = skewAngleOps(scene, op);
  if (!chain) return { ...r, added: 0 };
  const done = appendAll(scene, chain);
  return done.ok ? { ...done, note: `Прямые скрещиваются — сначала перенос. ${chain[0].note}` } : { ...r, added: 0 };
}
