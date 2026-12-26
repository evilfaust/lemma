// Выпуск 3.9.614: живые числа, ползунок и недостающие построения планиметрии.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PlanimProperties from '../components/planim/PlanimProperties';
import { parseCommand, opToCommand, describeOp, editStepCommand } from '../utils/planim/commands';
import { evaluateScene, tryAppendOps, applyAction, removeOpCascade, renamePoint, setMarkText, setMarkTextPosition } from '../utils/planim/scene';
import { toolClick, setOpPosition } from '../utils/planim/tools';
import { parsePlanimBlock, buildPlanimBlock, planimSvgFromSpec } from '../utils/planim/dsl';
import { liveNumber } from '../utils/planim/live';
import { sliderTargets, applySlider } from '../utils/planim/slider';
import { transformSelection } from '../utils/planim/transform';
import { updateObject, targetForStep, previewConstruction } from '../utils/planim/workspace';

function build(...cmds) {
  let scene = { ops: [] };
  for (const cmd of cmds) {
    const r = parseCommand(cmd, evaluateScene(scene));
    if (r.error) throw new Error(`${cmd}: ${r.error}`);
    if (r.action) { const a = applyAction(scene, r); if (a.error) throw new Error(`${cmd}: ${a.error}`); scene = a.scene; continue; }
    const res = tryAppendOps(scene, r.ops || [r.op]);
    if (!res.ok) throw new Error(`${cmd}: ${res.error}`);
    scene = res.scene;
  }
  return scene;
}
const fail = (scene, cmd) => {
  const r = parseCommand(cmd, evaluateScene(scene));
  return r.error || tryAppendOps(scene, r.ops || [r.op]).error;
};
const at = (scene, n) => evaluateScene(scene).points[n].pos;
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a, v, b) => {
  const [p, q] = [{ x: a.x - v.x, y: a.y - v.y }, { x: b.x - v.x, y: b.y - v.y }];
  return Math.acos((p.x * q.x + p.y * q.y) / Math.hypot(p.x, p.y) / Math.hypot(q.x, q.y)) * 180 / Math.PI;
};
const distLine = (p, a, b) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / d(a, b);
const TRI = ['A = (0; 0)', 'B = (2; 5)', 'C = (7; 0)', 'треугольник ABC'];
const byName = (s, n) => s.ops.find((o) => o.name === n);

describe('живые числа', () => {
  it('длина следит за точкой, вписанная руками — нет', () => {
    let s = build(...TRI, 'длина AC', 'длина AB x', 'длина BC 9');
    s = setOpPosition(s, byName(s, 'C').id, { x: 3, y: 0 });
    expect(evaluateScene(s).measures.map((m) => m.text)).toEqual(['3', 'x', '9']);
  });

  it('точное значение: корень, дробь, фигура с округлёнными вершинами', () => {
    expect(liveNumber(2 * Math.sqrt(3))).toMatchObject({ plain: '2√3', tex: '2\\sqrt{3}' });
    expect(evaluateScene(build('треугольник ABC AB=5 AC=7 A=60', 'длина BC')).measures[0].text).toBe('\\sqrt{39}');
    expect(liveNumber(10 / 3).plain).toBe('10/3');
    expect(liveNumber(2.5).plain).toBe('2,5');
    expect(liveNumber(Math.sqrt(12), { decimal: true }).plain).toBe('3,46');
    const s = build('равносторонний треугольник ABC 6', 'H = высота B AC', 'длина AB', 'длина BH', 'длина BH ≈', 'площадь ABC', 'периметр ABC');
    const m = evaluateScene(s);
    expect(m.measures.map((x) => x.text)).toEqual(['6', '3\\sqrt{3}', '5,2']);
    expect(m.texts.map((x) => x.text)).toEqual(['S = 9\\sqrt{3}', 'P = 18']);
  });

  it('«некрасивое» число не притворяется точным', () => {
    const v = liveNumber(4.56789);
    expect(v).toMatchObject({ plain: '4,57', exact: false });
    const s = build('A = (0; 0)', 'B = (1,234; 3,3)', 'C = (5,17; 0,4)', 'периметр ABC');
    expect(evaluateScene(s).texts[0].text).toMatch(/^P \\approx /);
  });

  it('угол и внешний угол дают 180°, прямой — 90°', () => {
    const s = build(...TRI, 'угол BAC =', 'внешний угол BAC =');
    const [a, b] = evaluateScene(s).angles;
    expect(a.deg + b.deg).toBeCloseTo(180);
    expect(a.label).toBe('68,2°');
    expect(b.label).toBe('111,8°');
    // продолжение BA за вершину дорисовано
    expect(evaluateScene(s).lines.filter((l) => l.kind === 'ext')).toHaveLength(1);
    expect(targetForStep(evaluateScene(s).steps.at(-1)).kind).toBe('mark');
  });

  it('площадь: вершины не по обходу — ошибка, а не неверное число', () => {
    const s = build('A = (0; 0)', 'B = (0; 4)', 'C = (4; 4)', 'D = (4; 0)');
    expect(fail(s, 'площадь ACBD')).toMatch(/по порядку обхода/);
    expect(evaluateScene(build('A = (0; 0)', 'B = (0; 4)', 'C = (4; 4)', 'D = (4; 0)', 'площадь ABCD')).texts[0].text).toBe('S = 16');
  });

  it('своя надпись вместо живой и сдвиг живой подписи', () => {
    let s = build(...TRI, 'длина AC', 'площадь ABC');
    const id = s.ops.at(-2).id;
    expect(evaluateScene(setMarkText(s, id, 'b')).measures[0].text).toBe('b');
    s = setMarkTextPosition(s, s.ops.at(-1).id, { x: 3, y: 1 });
    const t = evaluateScene(s).texts[0];
    expect(t.pos.x).toBeCloseTo(3, 1);
    expect(t.pos.y).toBeCloseTo(1, 1);
    const back = updateObject(s, id, { auto: 'dec', text: undefined });
    expect(back.error).toBeUndefined();
  });

  it('инструменты «Длина» и «Угол» ставят живые подписи', () => {
    const m = evaluateScene(build(...TRI));
    const line = m.lines[2];
    const r = toolClick('measure', [], { line: { id: line.id, ref: line.ref, pos: { x: 3, y: 0 } } }, m, { measureText: '' });
    expect(r.ops[0]).toMatchObject({ auto: 'exact' });
    const pending = [{ kind: 'point', name: 'A' }, { kind: 'point', name: 'B' }];
    expect(toolClick('angle', pending, { point: 'C' }, m, { angleLive: true, external: true }).ops[0]).toMatchObject({ auto: 'exact', ext: true });
  });
});

describe('треугольник по данным с буквами', () => {
  it.each([
    ['AB=5 AC=7 A=60', { AB: 5, AC: 7, A: 60 }],
    ['BC=6 AB=4 B=100', { BC: 6, AB: 4, B: 100 }],
    ['CA=5 CB=3 C=30°', { AC: 5, BC: 3, C: 30 }],
    ['AC=7 A=50 C=60', { AC: 7, A: 50, C: 60 }],
    ['AB=4 A=40 C=75', { AB: 4, A: 40, C: 75 }],
    ['BC = 4,5 A=40 B=75', { BC: 4.5, A: 40, B: 75 }],
    ['AB=3 BC=4 AC=5', { AB: 3, BC: 4, AC: 5 }],
  ])('треугольник ABC %s', (data, want) => {
    const s = build(`треугольник ABC ${data}`);
    const p = Object.fromEntries('ABC'.split('').map((n) => [n, at(s, n)]));
    for (const [k, v] of Object.entries(want)) {
      if (k.length === 2) expect(d(p[k[0]], p[k[1]])).toBeCloseTo(v, 3);
      else { const [x, y] = 'ABC'.replace(k, ''); expect(angle(p[x], p[k], p[y])).toBeCloseTo(v, 2); }
    }
    const again = parsePlanimBlock(buildPlanimBlock(s).text);
    expect(again.errors).toEqual([]);
    expect(again.scene.ops.find((o) => o.type === 'polygon').figure).toBeTruthy();
  });

  it('невозможное и неоднозначное объясняется', () => {
    const e = { ops: [] };
    expect(fail(e, 'треугольник ABC AB=5 BC=4 A=40')).toMatch(/между/);
    expect(fail(e, 'треугольник ABC AC=5 A=100 C=90')).toMatch(/нет/);
    expect(fail(e, 'треугольник ABC A=50 B=60 C=70')).toMatch(/сторона/);
    expect(fail(e, 'треугольник ABC AB=1 BC=2 AC=5')).toMatch(/нет/);
    expect(fail(e, 'треугольник ABC AB=5 AD=2 A=5')).toBeTruthy();
  });
});

describe('построения', () => {
  it('касательная в точке окружности ⊥ радиусу и едет вместе с точкой', () => {
    let s = build('O = (0; 0)', 'окружность O 3', 'K на окр(O) 30', 'касательная K окр(O)');
    expect(s.ops.at(-1).type).toBe('tangentLine');
    s = setOpPosition(s, byName(s, 'K').id, { angle: 100 });
    const l = evaluateScene(s).lines[0];
    expect(distLine({ x: 0, y: 0 }, l.a, l.b)).toBeCloseTo(3);
    expect(fail(build(...TRI, 'окружность A 1'), 'касательная в C окр(A)')).toMatch(/не лежит/);
    // точка вне окружности — по-прежнему две касательные
    expect(build('O = (0; 0)', 'окружность O 2', 'C = (6; 0)', 'касательная C окр(O)').ops.filter((o) => o.type === 'tangent')).toHaveLength(2);
    const x = build('O = (0; 0)', 'A = (3; 0)', 'B = (0; 5)', 'C = (5; 5)', 'X = (кас A окр(O,A)) ∩ BC');
    expect(at(x, 'X')).toEqual({ x: 3, y: 5 });
  });

  it.each([[6, 4], [3, 2], [4, 2], [1, 0]])('общие касательные при расстоянии %s — %s шт.', (dx, n) => {
    const base = ['A = (0; 0)', `B = (${dx}; 0)`, 'окружность A 3', 'окружность B 1'];
    if (!n) { expect(fail(build(...base), 'общие касательные окр(A) окр(B)')).toMatch(/нет/); return; }
    const s = build(...base, 'общие касательные окр(A) окр(B)');
    const segs = evaluateScene(s).lines.filter((l) => l.kind === 'segment');
    expect(segs).toHaveLength(n);
    for (const l of segs) {
      expect(distLine({ x: 0, y: 0 }, l.a, l.b)).toBeCloseTo(3);
      expect(distLine({ x: dx, y: 0 }, l.a, l.b)).toBeCloseTo(1);
      expect(d(l.a, { x: 0, y: 0 })).toBeCloseTo(3);
    }
  });

  it('вневписанная касается всех трёх прямых, снаружи треугольника', () => {
    const s = build(...TRI, 'J = вневписанная ABC');
    const m = evaluateScene(s);
    const [A, B, C] = 'ABC'.split('').map((n) => m.points[n].pos);
    for (const [p, q] of [[A, B], [B, C], [A, C]]) expect(distLine(m.points.J.pos, p, q)).toBeCloseTo(m.circles[0].r);
    expect(m.points.J.pos.y).toBeLessThan(0);
    expect(m.lines.filter((l) => l.kind === 'ext')).toHaveLength(2);
    expect(targetForStep(m.steps.find((st) => st.op.type === 'circle')).kind).toBe('circle');
  });

  it('симметрия, поворот, перенос, гомотетия — и образ следует за точкой', () => {
    const base = ['A = (0; 0)', 'B = (4; 0)', 'C = (1; 2)'];
    const img = (cmd) => at(build(...base, `D = ${cmd}`), 'D');
    const near = (p, x, y) => { expect(p.x).toBeCloseTo(x); expect(p.y).toBeCloseTo(y); };
    near(img('симметрия C AB'), 1, -2);
    near(img('симметрия C относительно прямой AB'), 1, -2);
    near(img('симметрия C B'), 7, -2);
    near(img('поворот C A 90'), -2, 1);
    near(img('поворот C вокруг A на 90° по часовой стрелке'), 2, -1);
    near(img('перенос C на вектор AB'), 5, 2);
    near(img('гомотетия C A -1/2'), -0.5, -1);
    let s = build(...base, 'D = симметрия C AB');
    s = setOpPosition(s, byName(s, 'C').id, { x: 3, y: 4 });
    near(at(s, 'D'), 3, -4);
  });

  it('фигура целиком: образы, имена, контур; поворот вокруг своей вершины', () => {
    const s = build(...TRI, 'поворот ABC C 90');
    expect(s.ops.slice(4).map((o) => o.name || o.pts.join(''))).toEqual(['A1', 'B1', 'C1', 'A1B1C1']);
    const again = build(...TRI, 'поворот ABC C 90', 'KLM = симметрия ABC AC', 'гомотетия AB C 2');
    expect(evaluateScene(again).steps.every((st) => st.ok)).toBe(true);
    expect(byName(again, 'A2')).toBeTruthy();
    expect(fail(build(...TRI), 'KL = поворот ABC C 90')).toMatch(/Имён/);
  });

  it('средняя линия берёт готовую середину; ортоцентр и центроид', () => {
    const s = build(...TRI, 'M = середина AB', 'средняя линия AB BC');
    expect(s.ops.filter((o) => o.type === 'pointOnLine')).toHaveLength(2);
    expect(s.ops.at(-1).ref[0]).toBe('M');
    const o = build(...TRI, 'H = ортоцентр ABC', 'G = центроид ABC');
    expect(at(o, 'H')).toEqual({ x: 2, y: 2 });
    expect(at(o, 'G').x).toBeCloseTo(3);
    expect(at(o, 'G').y).toBeCloseTo(5 / 3);
    const t = build('трапеция ABCD 8 4 4', 'KL = средняя линия ABCD');
    expect(d(at(t, 'K'), at(t, 'L'))).toBeCloseTo(6);
  });

  it('внешняя биссектриса ⊥ внутренней', () => {
    const m = evaluateScene(build(...TRI, 'биссектриса угла ABC', 'внешняя биссектриса ABC'));
    const [a, b] = m.lines.slice(-2);
    expect(a.u.x * b.u.x + a.u.y * b.u.y).toBeCloseTo(0);
  });

  it('инструменты: преобразование, касательные, средняя линия, стрелки', () => {
    const s = build(...TRI, 'O = описанная ABC');
    const m = evaluateScene(s);
    const line = (i, pos) => ({ line: { id: m.lines[i].id, ref: m.lines[i].ref, pos } });
    const first = toolClick('transform', [], line(0, { x: 1, y: 2.5 }), m, {});
    expect(first.pending.map((p) => p.name)).toEqual(['A', 'B', 'C']);
    expect(toolClick('transform', first.pending, line(2, { x: 3, y: 0 }), m, { transform: 'axis' }).ops).toHaveLength(4);
    // центр — собственная вершина фигуры
    expect(toolClick('transform', first.pending, { point: 'C' }, m, { transform: 'rotate', rotateAngle: 60 }).ops[0].tr).toEqual({ k: 'rotate', o: 'C', angle: 60 });
    expect(toolClick('transform', first.pending, { point: 'C' }, m, { transform: 'axis' }).error).toMatch(/оси/);
    const c = { id: m.circles[0].id, ref: m.circles[0].ref, angle: 0 };
    expect(toolClick('tangent', [{ kind: 'point', name: 'A' }], { circle: c }, m).ops[0].type).toBe('tangentLine');
    const a = toolClick('midline', [], line(0, { x: 1, y: 2.5 }), m);
    expect(toolClick('midline', a.pending, line(1, { x: 5, y: 2 }), m).ops).toHaveLength(3);
    expect(toolClick('parmark', a.pending, line(2, { x: 3, y: 0 }), m, { ticks: 2 }).ops[0]).toMatchObject({ type: 'parmark', n: 2 });
    const two = evaluateScene(build('A = (0; 0)', 'B = (6; 0)', 'окружность A 2', 'окружность B 1'));
    const [c1, c2] = two.circles.map((x) => ({ kind: 'circle', id: x.id, ref: x.ref, angle: 0 }));
    expect(toolClick('tangent', [c1], { circle: c2 }, two).ops).toHaveLength(12);
    expect(previewConstruction(s, 'transform', first.pending, { point: 'O' }, { transform: 'center' }).model).toBeTruthy();
  });
});

const ALL = ['треугольник ABC AB=5 AC=7 A=60', 'O = описанная ABC', 'касательная в A окр(O)', 'J = вневписанная ABC',
  'окружность B 1', 'общие внешние касательные окр(B) окр(O)', 'D = симметрия C AB', 'E = поворот C A 30 по часовой',
  'F = гомотетия B (A||BC)'.replace('(A||BC)', 'A 1/3'), 'G = центроид ABC', 'внешняя биссектриса ABC', 'внешний угол ABC 2 =',
  'угол BAC =', 'длина AB', 'длина AC ≈', 'площадь ABC', 'периметр ABC ≈', 'параллельны AB AC 2', 'X = (внеш ABC) ∩ (кас A окр(ABC))',
  'K = перенос A BC', 'S = симметрия C (A⊥BC)'];

describe('текст, правка и служебные операции понимают новые шаги', () => {
  it('команда шага → тот же шаг, описание осмысленное', () => {
    const s = build(...ALL);
    s.ops.forEach((op, i) => {
      const r = parseCommand(opToCommand(op), evaluateScene({ ...s, ops: s.ops.slice(0, i) }));
      expect({ cmd: opToCommand(op), error: r.error }).toEqual({ cmd: opToCommand(op), error: undefined });
      expect((r.op || r.ops[0]).type).toBe(op.type);
      expect(describeOp(op)).not.toMatch(/undefined|\?/);
    });
  });

  it('блок туда и обратно — те же точки и подписи; рисуется без ошибок', () => {
    const s = build(...ALL);
    const { text, skipped } = buildPlanimBlock(s);
    expect(skipped).toBe(0);
    const back = parsePlanimBlock(text);
    expect(back.errors).toEqual([]);
    const [a, b] = [evaluateScene(s), evaluateScene(back.scene)];
    for (const n of a.pointOrder) expect(d(a.points[n].pos, b.points[n].pos)).toBeLessThan(0.02);
    expect(b.angles.map((x) => x.label)).toEqual(a.angles.map((x) => x.label));
    expect(planimSvgFromSpec(text)).not.toMatch(/stereo-svg-errors|NaN|undefined/);
  });

  it('переименование, удаление с зависимыми, поворот всего чертежа', () => {
    const s = build(...ALL);
    const rn = renamePoint(s, 'A', 'Z').scene;
    expect(evaluateScene(rn).steps.filter((x) => !x.ok)).toEqual([]);
    expect(JSON.stringify(rn.ops)).not.toMatch(/"A"/);
    const del = removeOpCascade(s, byName(s, 'C').id).scene;
    expect(evaluateScene(del).steps.filter((x) => !x.ok)).toEqual([]);
    for (const opts of [{ kind: 'rotate', angle: 40 }, { kind: 'reflect', axis: ['A', 'B'] }]) {
      const t = transformSelection(s, s.ops.map((o) => o.id), opts);
      expect(t.error).toBeUndefined();
      const [m, k] = [evaluateScene(s), evaluateScene(t.scene)];
      const names = m.pointOrder;
      for (const n of names) for (const q of ['A', 'B', 'C']) {
        expect(d(k.points[n].pos, k.points[q].pos)).toBeCloseTo(d(m.points[n].pos, m.points[q].pos), 3);
      }
    }
  });

  it('скрыть, пунктир и цвет окружности через точку — запятая в скобках не мешает', () => {
    const s = build('O = (0; 0)', 'A = (2; 0)', 'окружность O A', 'пунктир окр(O,A)', 'цвет окр(O,A) красный', 'касательная в A окр(O,A)', 'скрыть прямую (кас A окр(O,A))');
    expect(s.ops[2]).toMatchObject({ dash: true, color: 'red' });
    expect(s.ops[3].hidden).toBe(true);
    expect(parsePlanimBlock(buildPlanimBlock(s).text).errors).toEqual([]);
  });

  it('правка шага командой', () => {
    const s = build(...TRI, 'D = симметрия B AC', 'длина BD');
    const r = editStepCommand(s, byName(s, 'D').id, 'D = поворот B A 90');
    expect(r.broken).toEqual([]);
    expect(at(r.scene, 'D').x).toBeCloseTo(-5);
  });
});

describe('панель свойств', () => {
  it('«Применить» без правок ничего не меняет — у каждого нового шага', () => {
    const s = build(...ALL);
    const m = evaluateScene(s);
    for (const step of m.steps) {
      const onApply = vi.fn();
      const { container } = render(<PlanimProperties selection={targetForStep(step)} scene={s} model={m} onApply={onApply} onAction={() => {}} />);
      fireEvent.submit(container.querySelector('form'));
      const cmd = opToCommand(step.op);
      expect({ cmd, calls: onApply.mock.calls.length }).toEqual({ cmd, calls: 1 });
      const arg = onApply.mock.calls[0].find((x) => x && typeof x === 'object') || {};
      const res = updateObject(s, step.op.id, arg.values || arg.patch || arg);
      expect({ cmd, error: res.error || null }).toEqual({ cmd, error: null });
      expect(opToCommand(res.scene.ops.find((o) => o.id === step.op.id))).toBe(cmd);
      cleanup();
    }
  });

  it('живую длину можно заменить своим текстом', () => {
    const s = build(...TRI, 'длина AC');
    const m = evaluateScene(s);
    const onApply = vi.fn();
    const { container } = render(<PlanimProperties selection={targetForStep(m.steps.at(-1))} scene={s} model={m} onApply={onApply} onAction={() => {}} />);
    fireEvent.click(screen.getByLabelText('Настоящая длина'));
    fireEvent.change(screen.getByLabelText('Текст подписи'), { target: { value: 'x' } });
    fireEvent.submit(container.querySelector('form'));
    expect(JSON.stringify(onApply.mock.calls[0])).toContain('"text":"x"');
    cleanup();
  });
});

describe('ползунок', () => {
  const scene = () => build('треугольник ABC AB=5 AC=7 A=60', 'M на AC 1:2', 'O = (12; 0)', 'окружность O 2', 'K на окр(O) 40',
    'касательная в K окр(O;2)', 'поворот ABC O 90', 'длина AC', 'D = гомотетия B O 2');

  it('цели: точки, радиус, размеры фигуры, преобразование — одно на фигуру', () => {
    const t = sliderTargets(scene());
    expect(t.map((x) => x.key.split(':')[0])).toEqual(['figure', 'figure', 'figure', 't', 'radius', 'angle', 'rotate', 'scale'].sort((a, b) => t.findIndex((x) => x.key.startsWith(a)) - t.findIndex((x) => x.key.startsWith(b))));
    for (const x of t) { expect(x.value).toBeGreaterThanOrEqual(x.min); expect(x.value).toBeLessThanOrEqual(x.max); }
  });

  it('на всём ходу любого ползунка чертёж строится', () => {
    const s = scene();
    for (const t of sliderTargets(s)) {
      for (let i = 0; i <= 10; i++) {
        const next = applySlider(s, t.key, t.min + ((t.max - t.min) * i) / 10);
        if (!next) continue;
        expect({ key: t.key, i, bad: evaluateScene(next).steps.filter((x) => !x.ok).map((x) => x.error) }).toEqual({ key: t.key, i, bad: [] });
      }
    }
  });

  it('радиус меняется и в точках, и в касательной; живая длина — за размером', () => {
    const s = scene();
    const key = (p) => sliderTargets(s).find((t) => t.key.startsWith(p)).key;
    const r = evaluateScene(applySlider(s, key('radius'), 3));
    expect(d(r.points.K.pos, r.points.O.pos)).toBeCloseTo(3);
    const ac = sliderTargets(s).find((t) => /AC$/.test(t.label) && t.key.startsWith('figure')).key;
    expect(evaluateScene(applySlider(s, ac, 9)).measures[0].text).toBe('9');
  });
});
