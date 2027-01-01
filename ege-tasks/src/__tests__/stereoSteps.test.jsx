// Точка по длине, симметрия и перенос, сумма векторов, угол скрещивающихся
// прямых и сечение по шагам: одна команда — несколько обычных шагов.
import { describe, it, expect } from 'vitest';
import { parseStereoBlock, buildStereoBlock } from '../utils/stereo/dsl';
import { parseCommand, describeOp, opToCommand, editStepCommand } from '../utils/stereo/commands';
import {
  evaluateScene, removeOpCascade, renamePointInScene,
} from '../utils/stereo/scene';
import { appendOp, expandSection } from '../utils/stereo/expand';
import { setOpPosition } from '../utils/stereo/tools';
import { applySlider, sliderTargets } from '../utils/stereo/slider';
import { buildBody } from '../utils/stereo/bodies';
import { rng } from '../utils/stereo/sectionTasks';
import { dist, sub, dot, norm } from '../utils/stereo/vec3';

const sceneOf = (text) => {
  const r = parseStereoBlock(text);
  expect(r.errors).toEqual([]);
  return r.scene;
};
const textOf = (scene) => { const r = buildStereoBlock(scene); return typeof r === 'string' ? r : r.text; };
/** Сцена → текст → сцена: те же точки на тех же местах. */
const roundTrip = (scene) => {
  const again = sceneOf(textOf(scene));
  const [a, b] = [evaluateScene(scene), evaluateScene(again)];
  expect(Object.keys(b.points)).toEqual(Object.keys(a.points));
  for (const n of Object.keys(a.points)) expect(dist(a.points[n].pos, b.points[n].pos)).toBeLessThan(1e-3);
  expect(again.ops.map((o) => o.type)).toEqual(scene.ops.map((o) => o.type));
  return again;
};
const at = (model, n) => model.points[n].pos;
const cube = evaluateScene(sceneOf('куб 4'));

describe('точка по длине', () => {
  it('«AM = 3» — расстояние от названного конца', () => {
    const m = evaluateScene(sceneOf('куб 4\nM на AA1, AM = 3\nN на B1C1, NC1 = 2√2/2\nK на AB AK=sqrt(3)'));
    expect(dist(at(m, 'A'), at(m, 'M'))).toBeCloseTo(3, 9);
    expect(dist(at(m, 'N'), at(m, 'C1'))).toBeCloseTo(Math.SQRT2, 9);
    expect(dist(at(m, 'A'), at(m, 'K'))).toBeCloseTo(Math.sqrt(3), 9);
  });

  it('описание и обратный текст — той же длиной', () => {
    const scene = sceneOf('куб 4\nM на AA1, MA1 = 2√3/3');
    expect(describeOp(scene.ops[0])).toBe('M ∈ AA₁, MA₁ = 2√3/3');
    expect(opToCommand(scene.ops[0])).toBe('M на AA1, MA1 = 2√3/3');
    roundTrip(scene);
  });

  it('размер тела изменили — длина осталась', () => {
    const scene = sceneOf('куб 4\nM на AA1, AM = 3');
    const big = applySlider(scene, 'size:0:a', 6);
    const m = evaluateScene(big);
    expect(dist(at(m, 'A'), at(m, 'M'))).toBeCloseTo(3, 9);
    expect(sliderTargets(big).find((t) => t.group === 'point').value).toBeCloseTo(0.5, 9);
  });

  it('сдвинули мышью или ползунком — длины больше нет', () => {
    const scene = sceneOf('куб 4\nM на AA1, MA1 = 3');
    const id = scene.ops[0].id;
    for (const next of [setOpPosition(scene, id, { t: 0.5 }), applySlider(scene, `point:${id}`, 0.5)]) {
      expect(next.ops[0].dist).toBeUndefined();
      expect(next.ops[0].distFrom).toBeUndefined();
      expect(dist(at(evaluateScene(next), 'A'), at(evaluateScene(next), 'M'))).toBeCloseTo(2, 9);
    }
  });

  it('число без «=» — доля, но с подсказкой; чужой отрезок и буквы — ошибка', () => {
    const far = parseCommand('M на AA1 3', cube);
    expect(far.op.t).toBe(3);
    expect(far.hint).toContain('M на AA1, AM = 3');
    expect(parseCommand('M на AA1 1/3', cube).hint).toBeUndefined();
    expect(parseCommand('M на AA1, BM = 3', cube).error).toContain('AM = 3');
    for (const bad of ['0', '-2', 'x', '']) expect(parseCommand(`M на AA1, AM = ${bad}`, cube).error).toBeTruthy();
    expect(parseCommand('M на AA1, AM = \\frac{3}{2}', cube).op.dist).toBe('3/2');
  });
});

describe('симметрия, перенос, сумма векторов', () => {
  it('симметрия относительно точки, прямой и плоскости', () => {
    const scene = sceneOf('куб 4\nA2 = симметрия A относительно C\nB2 = симметрия точки B относительно прямой AC1\nE симметрична C относительно (A1BD)');
    const m = evaluateScene(scene);
    expect(dist(at(m, 'A'), at(m, 'C'))).toBeCloseTo(dist(at(m, 'C'), at(m, 'A2')), 9);
    // Середина BB₂ — на AC₁, BB₂ ⊥ AC₁
    const axis = norm(sub(at(m, 'C1'), at(m, 'A')));
    expect(dot(axis, sub(at(m, 'B2'), at(m, 'B')))).toBeCloseTo(0, 9);
    expect(dist(at(m, 'A'), at(m, 'B2'))).toBeCloseTo(4, 9);
    for (const v of ['A1', 'B', 'D']) expect(dist(at(m, v), at(m, 'E'))).toBeCloseTo(dist(at(m, v), at(m, 'C')), 9);
    expect(describeOp(scene.ops[2])).toBe('E симметрична C относительно (A₁BD)');
    roundTrip(scene);
  });

  it('точка на самой плоскости — понятная ошибка', () => {
    expect(parseStereoBlock('куб 4\nX = симметрия D относительно (A1BD)').errors[0].message).toContain('симметрична сама себе');
    expect(parseStereoBlock('куб 4\nX = симметрия D относительно D').errors[0].message).toContain('центр симметрии');
  });

  it('перенос на сумму с коэффициентами', () => {
    const scene = sceneOf('куб 4\nX = перенос A1 на 1/2 AB - AD');
    const m = evaluateScene(scene);
    const d = sub(at(m, 'X'), at(m, 'A1'));
    expect(dot(d, norm(sub(at(m, 'B'), at(m, 'A'))))).toBeCloseTo(2, 9);
    expect(dot(d, norm(sub(at(m, 'D'), at(m, 'A'))))).toBeCloseTo(-4, 9);
    expect(opToCommand(scene.ops[0])).toBe('X = перенос A1 на 1/2 AB - AD');
    roundTrip(scene);
  });

  it('сумма векторов: конец уже есть — только стрелка, нет — перенос и стрелка', () => {
    const has = sceneOf('куб 4\nвектор AB + AD + AA1');
    expect(has.ops.map((o) => [o.type, o.ref])).toEqual([['vector', ['A', 'C1']]]);
    const own = sceneOf('куб 4\nY = вектор 1/2 AB + 1/2 AA1 из D');
    expect(own.ops.map((o) => o.type)).toEqual(['image', 'vector']);
    expect(own.ops[1].ref).toEqual(['D', 'Y']);
    roundTrip(own);
    expect(parseStereoBlock('куб 4\nвектор AB + CD').errors[0].message).toContain('нулевой');
    expect(parseCommand('вектор A1B', cube).op).toMatchObject({ type: 'vector', ref: ['A1', 'B'] });
    expect(parseCommand('вектор AB + нечто', cube).error).toContain('Сумма векторов');
  });

  it('удаление и переименование проходят по образу', () => {
    const scene = sceneOf('куб 4\nM на AA1 1:1\nX = симметрия M относительно C\nN = перенос B на MC');
    expect(removeOpCascade(scene, scene.ops[0].id).removed).toHaveLength(3);
    const m = evaluateScene(renamePointInScene(scene, 'M', 'P'));
    expect(m.steps.every((s) => s.ok)).toBe(true);
    expect(m.points.P).toBeTruthy();
    expect(m.points.M).toBeUndefined();
  });
});

describe('угол между скрещивающимися прямыми', () => {
  const angle = (text) => {
    const scene = sceneOf(text);
    const m = evaluateScene(scene);
    return { scene, value: m.steps[m.steps.length - 1].created.value };
  };
  it('готовая параллель чертежа — отрезок и отметка', () => {
    const { scene, value } = angle('куб 4\nугол A1B B1D1 φ');
    expect(scene.ops.map((o) => o.type)).toEqual(['segment', 'angleMark']);
    expect(scene.ops[0].note).toContain('BD ∥ B₁D₁');
    expect(scene.ops[1].label).toBe('φ');
    expect(value).toBe('≈ 60°');
    roundTrip(scene);
  });
  it('параллель — ребро: лишнего отрезка нет', () => {
    const { scene, value } = angle('куб 4\nугол AB1 CC1');
    expect(scene.ops).toHaveLength(1);
    expect(scene.ops[0].note).toContain('AA₁ ∥ CC₁');
    expect(value).toBe('≈ 45°');
  });
  it('готовой нет — параллельная через точку, угол тот же', () => {
    const { scene } = angle('пирамида 4 4 5\nM на SA 1:2\nугол BM SD');
    expect(scene.ops.map((o) => o.type)).toEqual(['pointOnLine', 'parallel', 'angleMark']);
    const m = evaluateScene(scene);
    const u = norm(sub(at(m, 'M'), at(m, 'B')));
    const v = norm(sub(at(m, 'D'), at(m, 'S')));
    const deg = (Math.acos(Math.abs(dot(u, v))) * 180) / Math.PI;
    const shown = Number(m.steps[2].created.value.replace(/[^\d,]/g, '').replace(',', '.'));
    expect(shown).toBeCloseTo(deg, 1);
    roundTrip(scene);
  });
  it('пересечение скрещивающихся по-прежнему невозможно', () => {
    expect(parseStereoBlock('куб 4\nX = AB ∩ CC1').errors[0].message).toContain('скрещиваются');
  });
});

describe('сечение по шагам', () => {
  it('шаги — обычные, сечение последним и тем же', () => {
    const scene = sceneOf('куб 4\nM на AA1, AM = 3\nN на B1C1 1:1\nK на CD 1:2\nсечение MNK по шагам');
    expect(scene.ops[scene.ops.length - 1].type).toBe('section');
    expect(scene.ops[scene.ops.length - 1].bySteps).toBeUndefined();
    expect(scene.ops.length).toBeGreaterThan(8);
    expect(evaluateScene(scene).steps.every((s) => s.ok)).toBe(true);
    roundTrip(scene);
  });

  it('имена чертежа не занимаются, ссылки на сечение целы', () => {
    const base = sceneOf('куб 4\nM на AA1 1:1\nN на B1C1 1:1\nK на CD 1:2\nсечение MNK\nX = A1C ∩ (MNK)\nL на AB 1:1');
    const id = base.ops[3].id;
    const r = expandSection({ ...base, polyColors: { [id]: 'green' } }, id);
    expect(r.error).toBeUndefined();
    const m = evaluateScene(r.scene);
    expect(m.steps.every((s) => s.ok)).toBe(true);
    expect(r.scene.ops.some((o) => o.id === id && o.type === 'section')).toBe(true);
    expect(r.scene.polyColors[id]).toBe('green');
    const names = r.scene.ops.map((o) => o.name).filter(Boolean);
    expect(new Set(names).size).toBe(names.length);
  });

  it('не на что разложить — сечение остаётся, причина сказана', () => {
    const r = appendOp(sceneOf('куб 4'), { id: 's', type: 'section', pts: ['A', 'B', 'C'], bySteps: true });
    expect(r.ok).toBe(true);
    expect(r.note).toBeTruthy();
    expect(r.scene.ops).toHaveLength(1);
    expect(parseStereoBlock('цилиндр 2 5\nсечение A1BD по шагам').errors).toHaveLength(1);
  });

  it('правкой шага несколько шагов не вставить', () => {
    const scene = sceneOf('куб 4\nсечение A1BD');
    expect(editStepCommand(scene, scene.ops[0].id, 'сечение A1BD по шагам').error).toContain('несколько шагов');
  });

  it('случайные тройки на рёбрах: почти все строятся, и каждый раз — то же сечение', () => {
    for (const [spec, seed] of [['куб 4', 1], ['призма 3 4 5', 2], ['призма 6 3 5', 3], ['пирамида 4 4 5', 4], ['тетраэдр 4', 5]]) {
      const { body: bodySpec } = sceneOf(spec);
      const body = buildBody(bodySpec);
      const r = rng(seed);
      let total = 0;
      let built = 0;
      for (let i = 0; i < 90; i += 1) {
        const edges = [0, 1, 2].map(() => body.edges[Math.floor(r() * body.edges.length)]);
        if (new Set(edges).size < 3) continue;
        const ops = edges.map((ref, k) => ({
          id: `g${k}`, type: 'pointOnLine', name: 'MNK'[k], ref, t: [0.5, 1 / 3, 2 / 3, 0.25][Math.floor(r() * 4)],
        }));
        const scene = { body: bodySpec, ops: [...ops, { id: 's', type: 'section', pts: ['M', 'N', 'K'] }] };
        const was = evaluateScene(scene);
        if (!was.steps.every((s) => s.ok)) continue;
        const res = expandSection(scene, 's');
        if (/Строить нечего/.test(res.error || '')) continue;
        total += 1;
        if (!res.scene) continue;
        built += 1;
        const now = evaluateScene(res.scene);
        expect(now.steps.every((s) => s.ok)).toBe(true);
        // Каждая вершина сечения получила имя — построение дошло до конца
        for (const p of now.polys.find((x) => x.id === 's').pts) {
          expect(Object.values(now.points).some((q) => dist(q.pos, p) < 1e-4)).toBe(true);
        }
      }
      expect(total).toBeGreaterThan(30);
      expect(built / total).toBeGreaterThan(0.94);
    }
  });
});
