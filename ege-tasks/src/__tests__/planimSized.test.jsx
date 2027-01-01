// Выпуск: построения по размерам, пометки, координаты и уравнения, след точки.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PlanimProperties from '../components/planim/PlanimProperties';
import StudentPlanimManual from '../components/planim/StudentPlanimManual';
import PlanimLiveBlock from '../components/planim/PlanimLiveBlock';
import {
  parseCommand, opToCommand, describeOp, evaluateScene, tryAppendOps, applyAction, parsePlanimBlock, buildPlanimBlock, planimSvgFromSpec,
  toolClick, toolHint, TOOLS, sliderTargets, applySlider, playTargets, setPlay, recognizeTrace, renamePoint, setOpPosition, draggableOp, dragTarget,
  CIRCLE_MODES, SIZED_MODES,
} from '../utils/planim';
import { transformSelection } from '../utils/planim/transform';
import { updateObject, targetForStep, measureInfo, previewConstruction } from '../utils/planim/workspace';

function add(scene, ...cmds) {
  for (const cmd of cmds) {
    const r = parseCommand(cmd, evaluateScene(scene));
    if (r.error) throw new Error(`${cmd}: ${r.error}`);
    const res = r.action ? applyAction(scene, r) : tryAppendOps(scene, r.ops || [r.op]);
    if (res.error) throw new Error(`${cmd}: ${res.error}`);
    scene = (r.after || []).reduce((s, a) => applyAction(s, a).scene, res.scene);
  }
  return scene;
}
const build = (...cmds) => add({ ops: [] }, ...cmds);
const P = (s, n) => evaluateScene(s).points[n].pos;
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a, v, b) => {
  const [p, q] = [{ x: a.x - v.x, y: a.y - v.y }, { x: b.x - v.x, y: b.y - v.y }];
  return Math.acos((p.x * q.x + p.y * q.y) / Math.hypot(p.x, p.y) / Math.hypot(q.x, q.y)) * 180 / Math.PI;
};
const len = (s, ab) => d(P(s, ab[0]), P(s, ab[1]));
const ang = (s, abc) => angle(P(s, abc[0]), P(s, abc[1]), P(s, abc[2]));
const distLine = (p, a, b) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / d(a, b);
const TRI = ['A = (0; 0)', 'B = (2; 5)', 'C = (7; 0)', 'треугольник ABC'];

/** Каждая новая возможность — на одном чертеже из блоков. */
const NEW = [
  'прямая A под углом 30 к AC', 'луч C под углом -20 к AC', 'K на AC от C 2', 'D: AD=3 BD=4', 'отрезок AE 4 под углом 60 к AC',
  'окружность на диаметре AC', 'окружность в угол ABC 1', 'окружность B касается AC', 'окружность O 3', 'F на окр(O) 20', 'G на окр(O) 140',
  'дуга FG окр(O)', 'большая дуга FG окр(O)', 'сектор FG окр(O)', 'W = середина дуги FG окр(O)', 'мера дуги FG окр(O)', 'длина дуги FG окр(O) 7',
  'радиус окр(O) 250 R', 'диаметр окр(O) 300', 'стрелка AC', 'стрелка AB x', 'расстояние B AC h', 'равные углы ABC BCA', 'отношение AB BC 2:3',
  'имя прямой AC a', 'штриховка ABC без окр(O)', 'толстая AB', 'тонкая окр(O)', 'площадь окр(O)', 'координаты A, B', 'уравнение AB', 'уравнение окр(O)',
  'прямая y = 2x + 1', 'вектор AB', 'координаты вектора AB', 'S = середина BK', 'след S по K', 'ползунок K',
];
const ALL = () => build(...TRI, 'O = (12; 3)', ...NEW);

describe('построения по размерам', () => {
  it('углы и расстояния на чертеже — ровно заданные', () => {
    const s = build(...TRI, 'K на AC от C 2', 'D: AD=3 BD=4', 'отрезок AE 4 под углом 60 к AC', 'прямая B под углом 30 к AC');
    expect(len(s, 'CK')).toBeCloseTo(2, 9);
    expect(len(s, 'AD')).toBeCloseTo(3, 9);
    expect(len(s, 'BD')).toBeCloseTo(4, 9);
    expect(len(s, 'AE')).toBeCloseTo(4, 9);
    expect(ang(s, 'EAC')).toBeCloseTo(60, 9);
    const L = evaluateScene(s).lines.at(-1);
    expect(Math.atan2(L.u.y, L.u.x) * 180 / Math.PI).toBeCloseTo(30, 9);
    const two = build(...TRI, 'D: AD=3 BD=4', 'E: AE=3 BE=4 другая');
    expect(d(P(two, 'D'), P(two, 'E'))).toBeGreaterThan(1);
  });

  it('фигуры по диагоналям, сторонам, высоте и гипотенузе', () => {
    for (const cmd of ['ромб ABCD AC=6 BD=8', 'ромб ABCD диагонали 6 8']) {
      const s = build(cmd);
      expect([len(s, 'AC'), len(s, 'BD'), len(s, 'AB'), len(s, 'CD')].map((v) => +v.toFixed(6))).toEqual([6, 8, 5, 5]);
    }
    const t = build('трапеция ABCD AD=10 BC=4 AB=5 CD=5');
    expect(['AD', 'BC', 'AB', 'CD'].map((x) => +len(t, x).toFixed(6))).toEqual([10, 4, 5, 5]);
    const p = build('параллелограмм ABCD AD=7 AB=5 h=4');
    expect(distLine(P(p, 'B'), P(p, 'A'), P(p, 'D'))).toBeCloseTo(4, 6);
    const r = build('прямоугольный треугольник ABC AB=13 AC=5');
    expect([len(r, 'AB'), len(r, 'AC'), len(r, 'BC'), ang(r, 'ACB')].map((v) => +v.toFixed(6))).toEqual([13, 5, 12, 90]);
    for (const bad of ['трапеция ABCD AD=10 BC=4 AB=1 CD=1', 'параллелограмм ABCD AD=7 AB=3 h=4', 'ромб ABCD AC=6']) {
      expect({ bad, error: !!parseCommand(bad, evaluateScene({ ops: [] })).error || !tryAppendOps({ ops: [] }, parseCommand(bad, evaluateScene({ ops: [] })).ops).ok }).toEqual({ bad, error: true });
    }
  });

  it('вписанный четырёхугольник остаётся вписанным, описанный — описанным', () => {
    const s = build('вписанный четырёхугольник ABCD 3');
    expect(ang(s, 'ABC') + ang(s, 'CDA')).toBeCloseTo(180, 6);
    const q = build('описанный четырёхугольник ABCD 2');
    expect(len(q, 'AB') + len(q, 'CD')).toBeCloseTo(len(q, 'BC') + len(q, 'DA'), 6);
  });

  it('окружности: диаметр, касание, угол — и следуют за точками', () => {
    let s = build(...TRI, 'окружность на диаметре AC', 'окружность B касается AC', 'окружность в угол ABC 1');
    const check = () => {
      const c = evaluateScene(s).circles;
      const [A, B, C] = ['A', 'B', 'C'].map((n) => P(s, n));
      expect(c[0].r).toBeCloseTo(d(A, C) / 2, 9);
      expect(c[1].r).toBeCloseTo(distLine(B, A, C), 9);
      expect(distLine(c[2].c, A, B)).toBeCloseTo(1, 9);
      expect(distLine(c[2].c, B, C)).toBeCloseTo(1, 9);
    };
    check();
    s = setOpPosition(s, s.ops.find((o) => o.name === 'B').id, { x: 4, y: 7 });
    check();
  });

  it('середина дуги делит дугу пополам, большая — напротив', () => {
    const s = build('O = (0; 0)', 'окружность O 3', 'A на окр(O) 20', 'B на окр(O) 140', 'K = середина дуги AB окр(O)', 'M = середина большой дуги AB окр(O)');
    expect(len(s, 'AK')).toBeCloseTo(len(s, 'BK'), 9);
    expect(len(s, 'KM')).toBeCloseTo(6, 9);
    expect(len(s, 'AK')).toBeLessThan(len(s, 'AM'));
  });
});

describe('запись чертежа', () => {
  it('шаг → команда → тот же шаг, у каждого есть описание', () => {
    const s = ALL();
    s.ops.forEach((op, i) => {
      const cmd = opToCommand(op);
      expect({ type: op.type, cmd: !!cmd, say: describeOp(op).length > 2 }).toEqual({ type: op.type, cmd: true, say: true });
      const before = { ...s, ops: s.ops.slice(0, i) };
      const r = parseCommand(cmd, evaluateScene(before));
      expect({ cmd, error: r.error }).toEqual({ cmd, error: undefined });
      expect(opToCommand((r.ops || [r.op])[0])).toBe(cmd);
    });
  });

  it('текст блока читается обратно без потерь', () => {
    const s = ALL();
    const { text } = buildPlanimBlock(s);
    const back = parsePlanimBlock(text);
    expect(back.errors).toEqual([]);
    expect(buildPlanimBlock(back.scene).text).toBe(text);
    expect(back.scene.play).toEqual(['K']);
    expect(text).toMatch(/толстая AB/);
  });

  it('переименование и удаление не оставляют старых ссылок', () => {
    const s = renamePoint(renamePoint(ALL(), 'K', 'V').scene, 'A', 'Z').scene;
    expect(s.play).toEqual(['V']);
    expect(evaluateScene(s).steps.filter((x) => !x.ok)).toEqual([]);
    expect(buildPlanimBlock(s).text).not.toMatch(/(^|[^a-zA-Z])(K|A)([^a-zA-Z]|$)/m);
  });
});

describe('пометки, координаты, уравнения', () => {
  it('подписи считаются по чертежу', () => {
    const s = build('O = (0; 0)', 'окружность O 3', 'A на окр(O) 20', 'B на окр(O) 140', 'мера дуги AB окр(O)', 'длина дуги AB окр(O)', 'площадь окр(O)');
    const text = JSON.stringify(evaluateScene(s));
    expect(text).toContain('120');
    expect(text).toContain('2\\\\pi');
    expect(text).toContain('9\\\\pi');
  });

  it('уравнение строит ту прямую и ту окружность', () => {
    const s = build('прямая 2x + 3y = 6', 'окружность (x-1)^2 + (y+2)^2 = 9');
    const m = evaluateScene(s);
    const { p, u } = m.lines[0];
    for (const t of [0, 1, -3]) expect(2 * (p.x + u.x * t) + 3 * (p.y + u.y * t)).toBeCloseTo(6, 9);
    expect(m.circles[0]).toMatchObject({ r: 3 });
    expect(m.circles[0].c.x).toBeCloseTo(1); expect(m.circles[0].c.y).toBeCloseTo(-2);
  });

  it('вектор-сумма и разложение сходятся', () => {
    const s = build('A = (0; 0)', 'B = (3; 0)', 'C = (1; 2)', 'D = (5; 3)', 'вектор AB + AC', 'разложить вектор AD по AB AC');
    const m = evaluateScene(s);
    expect(Object.values(m.points).some((p) => Math.abs(p.pos.x - 4) < 1e-9 && Math.abs(p.pos.y - 2) < 1e-9)).toBe(true);
    expect(m.steps.every((x) => x.ok)).toBe(true);
  });

  it('штриховка, вырез и толстая линия попадают в картинку', () => {
    const plain = planimSvgFromSpec('треугольник ABC 5 6 7');
    const svg = planimSvgFromSpec('треугольник ABC 5 6 7\nокружность на диаметре AC\nштриховка ABC без диам(AC)\nтолстая AB');
    expect(svg).not.toMatch(/stereo-svg-errors|NaN/);
    expect((svg.match(/<(line|path)/g) || []).length).toBeGreaterThan((plain.match(/<(line|path)/g) || []).length + 3);
  });
});

describe('след точки', () => {
  const S = () => build('O = (0; 0)', 'окружность O 4', 'A = (6; 0)', 'K на окр(O) 60', 'M = середина AK', 'след M по K');
  it('середина отрезка до точки окружности рисует окружность вдвое меньше', () => {
    const s = S();
    const m = evaluateScene(s);
    const r = recognizeTrace(m.loci[0].full, m.loci[0].size);
    expect(r.kind).toBe('circle');
    expect(r.r).toBeCloseTo(2, 4);
    expect(r.c.x).toBeCloseTo(3, 4);
    expect(measureInfo(m, targetForStep(m.steps.at(-1))).join(' ')).toContain('по окружности, r = 2');
  });
  it('точка, которая не зависит от движения, — понятная ошибка', () => {
    const s = S();
    const r = parseCommand('след A по K', evaluateScene(s));
    expect(r.error || tryAppendOps(s, [r.op]).error).toBeTruthy();
  });
});

describe('инструменты', () => {
  const s = build(...TRI, 'O = (12; 3)', 'окружность O 3', 'F на окр(O) 20', 'G на окр(O) 140', 'K на AC 1:2', 'M = середина BK');
  const m = evaluateScene(s);
  const lineHit = (a, b) => {
    const l = m.lines.find((x) => Array.isArray(x.ref) && x.ref.includes(a) && x.ref.includes(b));
    return { line: { id: l.id, ref: l.ref, p: l.p, u: l.u, pos: { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 }, t: 0.5 } };
  };
  const pt = (n) => ({ point: n, pos: m.points[n].pos });
  const circle = { circle: { id: m.circles[0].id, ref: m.circles[0].ref, angle: 250 } };
  const run = (tool, hits, opts) => {
    let pending = []; let r = null; let sc = s;
    for (const h of hits) {
      r = toolClick(tool, pending, h, evaluateScene(sc), opts);
      if (r.error) throw new Error(`${tool}: ${r.error}`);
      if (r.ops) { const t = tryAppendOps(sc, r.ops); if (!t.ok) throw new Error(`${tool}: ${t.error}`); sc = t.scene; }
      pending = r.pending;
    }
    expect(pending).toEqual([]);
    return sc.ops.slice(s.ops.length);
  };
  const types = (...a) => run(...a).map((o) => o.type);

  it('«По размерам»: каждый способ строит свой шаг', () => {
    expect(run('sized', [pt('A'), lineHit('A', 'C')], { sized: 'line', sizedAngle: 40 })[0]).toMatchObject({ type: 'inclined', through: 'A', angle: 40 });
    expect(run('sized', [lineHit('A', 'C'), pt('A')], { sized: 'ray' })[0]).toMatchObject({ type: 'inclined', ray: true, angle: 30 });
    const seg = run('sized', [pt('A'), lineHit('A', 'C')], { sized: 'segment', sizedLength: 4, sizedAngle: 60 });
    expect(seg.map((o) => o.type)).toEqual(['pointOnLine', 'segment']);
    // Угол — от стороны в сторону фигуры, хотя контур обходит её как CA.
    const sc = tryAppendOps(s, seg).scene;
    expect(ang(sc, [seg[0].name, 'A', 'C'])).toBeCloseTo(60, 6);
    expect(run('sized', [pt('C'), lineHit('A', 'C')], { sized: 'along', sizedLength: 2 })[0]).toMatchObject({ type: 'pointOnLine', ref: ['C', 'A'], d: 2 });
    expect(types('sized', [pt('A'), pt('B')], { sized: 'two', sizedLength: 3, sizedLength2: 4 })).toEqual(['circleCircle']);
  });

  it('«Окружность»: каждый способ', () => {
    expect(run('circle', [pt('A'), lineHit('B', 'C')], { circleMode: 'touch' })[0].circle).toMatchObject({ k: 'tl', o: 'A' });
    expect(run('circle', [pt('A')], { circleMode: 'radius', circleRadius: 2.5 })[0].circle).toEqual({ k: 'cr', o: 'A', r: 2.5 });
    expect(run('circle', [pt('A'), pt('C')], { circleMode: 'diameter' })[0].circle).toEqual({ k: 'dia', pts: ['A', 'C'] });
    expect(run('circle', [pt('A'), pt('B'), pt('C')], { circleMode: 'angle', circleRadius: 1 })[0].circle).toMatchObject({ k: 'ina', r: 1 });
    expect(run('circle', [pt('A'), pt('C')], {})[0].circle).toMatchObject({ k: 'cp' });
  });

  it('остальные новые инструменты', () => {
    expect(run('arc', [circle, pt('F'), pt('G')], {})[0]).toMatchObject({ type: 'arc', pts: ['F', 'G'] });
    expect(run('arc', [circle, pt('F'), pt('G')], { clockwise: true })[0]).toMatchObject({ other: true });
    expect(types('arc', [circle, pt('F'), pt('G')], { arcLabel: true })).toEqual(['arc', 'arcLabel']);
    expect(types('arcmid', [circle, pt('F'), pt('G')])).toEqual(['arcMid']);
    expect(types('radius', [circle], { radiusText: 'R' }).length).toBeGreaterThan(0);
    expect(run('ratio', [lineHit('A', 'B'), lineHit('B', 'C')], { ratioText: '2:3' })[0]).toMatchObject({ type: 'ratio', text: ['2', '3'] });
    expect(run('linelabel', [lineHit('A', 'B')], { lineLabel: 'm' })[0]).toMatchObject({ type: 'lineLabel', text: 'm' });
    expect(types('coords', [pt('A')])).toEqual(['coords']);
    expect(types('coords', [lineHit('A', 'B')])).toEqual(['equation']);
    expect(types('coords', [circle])).toEqual(['equation']);
    expect(types('locus', [pt('M'), pt('K')])).toEqual(['locus']);
    expect(run('vecops', [lineHit('A', 'B'), lineHit('A', 'C')], { vecops: 'sum' }).length).toBeGreaterThan(0);
    expect(run('fill', [circle], { hatch: true })[0]).toMatchObject({ type: 'fill', hatch: true });
    expect(run('measure', [lineHit('A', 'B')], { measureDim: true })[0]).toMatchObject({ dim: true });
    expect(toolClick('weight', [], circle, m).weight).toMatchObject({ circle: m.circles[0].id });
  });

  it('у каждого способа есть подсказка, предпросмотр не ломается', () => {
    for (const t of TOOLS) expect(toolHint(t.key, [], {}).length).toBeGreaterThan(10);
    for (const sized of Object.keys(SIZED_MODES)) expect(toolHint('sized', [], { sized }).length).toBeGreaterThan(10);
    for (const circleMode of Object.keys(CIRCLE_MODES)) expect(toolHint('circle', [], { circleMode }).length).toBeGreaterThan(10);
    const p = previewConstruction(s, 'sized', [{ kind: 'point', name: 'A' }], lineHit('A', 'C'), { sized: 'line' });
    expect(p.model).toBeTruthy();
  });
});

describe('свойства, ползунок, преобразования', () => {
  it('«Применить» без правок ничего не меняет', () => {
    const s = ALL();
    const m = evaluateScene(s);
    for (const step of m.steps) {
      const onApply = vi.fn();
      const { container } = render(<PlanimProperties selection={targetForStep(step)} scene={s} model={m} onApply={onApply} onAction={() => {}} />);
      fireEvent.submit(container.querySelector('form'));
      const cmd = opToCommand(step.op);
      expect({ cmd, calls: onApply.mock.calls.length }).toEqual({ cmd, calls: 1 });
      const res = updateObject(s, step.op.id, onApply.mock.calls[0][0].patch);
      expect({ cmd, error: res.error || null }).toEqual({ cmd, error: null });
      expect(opToCommand(res.scene.ops.find((o) => o.id === step.op.id))).toBe(cmd);
      cleanup();
    }
  }, 30000); // полсотни форм — на загруженной машине дольше обычных 5 секунд

  it('точка на расстоянии едет и мышью, и ползунком — расстоянием, а не долей', () => {
    const s = build(...TRI, 'K на AC от C 2', 'прямая A под углом 30 к AC');
    const K = draggableOp(s, 'K');
    expect(dragTarget(evaluateScene(s), K)).toMatchObject({ kind: 'line', onSegment: true });
    const moved = setOpPosition(s, K.id, { d: 3 });
    expect(len(moved, 'CK')).toBeCloseTo(3, 9);
    const t = sliderTargets(s);
    expect(t.map((x) => x.key.split(':')[0])).toEqual(expect.arrayContaining(['d', 'incl']));
    for (const x of t) for (const v of [x.min, x.max]) {
      const next = applySlider(s, x.key, v);
      if (next) expect(evaluateScene(next).steps.filter((q) => !q.ok)).toEqual([]);
    }
  });

  it('поворот, отражение и копия всего чертежа сохраняют расстояния', () => {
    const s = ALL();
    const ids = s.ops.map((o) => o.id);
    const before = evaluateScene(s);
    for (const opt of [{ kind: 'rotate', angle: 40 }, { kind: 'reflect', axis: ['A', 'B'] }, { kind: 'translate', dx: 3, dy: 1 }]) {
      const r = transformSelection(s, ids, opt);
      expect({ opt: opt.kind, error: r.error }).toEqual({ opt: opt.kind, error: undefined });
      const after = evaluateScene(r.scene);
      const names = Object.keys(before.points);
      for (const a of names) for (const b of names) {
        expect(d(after.points[a].pos, after.points[b].pos)).toBeCloseTo(d(before.points[a].pos, before.points[b].pos), 5);
      }
      after.circles.forEach((c, i) => expect(c.r).toBeCloseTo(before.circles[i].r, 5));
    }
    expect(transformSelection(s, ids, { dx: 20, copy: true }).error).toBeUndefined();
  });
});

describe('ученик двигает точку', () => {
  const scene = () => setPlay(build(...TRI, 'K на AC от A 2', 'L на AB 1:2', 'длина AK'), ['K'], true);
  it('только разрешённые точки', () => {
    expect(playTargets(scene()).map((t) => t.label)).toEqual([expect.stringContaining('K')]);
    expect(playTargets(setPlay(scene(), ['K'], false))).toEqual([]);
  });

  it('в пособии ползунок появляется вместе с точкой и возвращается назад', () => {
    render(<StudentPlanimManual rec={{ title: 'Движение', kind: 'planim', scene: scene() }} />);
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(screen.getByLabelText('Следующий шаг'));
    const range = screen.getByRole('slider');
    fireEvent.change(range, { target: { value: '5' } });
    expect(range.value).toBe('5');
    fireEvent.click(screen.getByText('Вернуть как было'));
    expect(screen.getByRole('slider').value).toBe('2');
    cleanup();
  });

  it('живой блок: ползунок есть только там, где его включили', () => {
    const { text } = buildPlanimBlock(scene());
    const a = render(<PlanimLiveBlock spec={text} />);
    expect(a.container.querySelectorAll('input[type=range]')).toHaveLength(1);
    cleanup();
    const b = render(<PlanimLiveBlock spec={text.replace(/^ползунок.*$/m, '')} />);
    expect(b.container.querySelectorAll('input[type=range]')).toHaveLength(0);
    cleanup();
  });
});
