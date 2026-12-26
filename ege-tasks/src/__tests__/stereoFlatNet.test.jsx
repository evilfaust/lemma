import {
  describe, it, expect, beforeEach,
} from 'vitest';
import {
  render, screen, fireEvent, waitFor,
} from '@testing-library/react';
import { App as AntApp } from 'antd';
import {
  parseCommand, evaluateScene, buildStereoBlock, DEFAULT_CAMERA, opToCommand, toolClick, renderStereo,
} from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';
import { flatModel, flatTargets, FLAT_CAMERA } from '../utils/stereo/flat';
import {
  canUnfold, netContent, netModel, netPath, netVariants,
} from '../utils/stereo/net';
import { applySlider, bodyShapeKey, sliderTargets } from '../utils/stereo/slider';
import { dist, dot, sub } from '../utils/stereo/vec3';
import StereoEditor from '../components/stereo/StereoEditor';
import StereoSectionView from '../components/stereo/StereoSectionView';

// Вынос плоскости, развёртка, ползунок, координаты вектора (3.9.613).

const build = (text) => {
  const r = parseStereoBlock(text);
  expect(r.errors).toEqual([]);
  return r.scene;
};
const modelOf = (text) => evaluateScene(build(text));
const fails = (text) => parseStereoBlock(text).errors[0]?.message;
const between = (m, a, b) => dist(m.points[a].pos, m.points[b].pos);

describe('координаты вектора', () => {
  const last = (text) => modelOf(text).steps.at(-1).created.note;
  it('в последней и в выбранной системе', () => {
    expect(last('куб 4\nоси A\nкоординаты вектора AC1')).toContain('4; 4; 4');
    const two = 'куб 4\nоси A\nоси C1\nкоординаты вектора AC1';
    expect(last(two)).toContain('−4; −4; −4');
    expect(last(`${two} в системе A`)).toContain('4; 4; 4');
    expect(last(`${two} в системе A`)).not.toContain('−');
  });
  it('без осей — понятный отказ', () => {
    expect(fails('куб 4\nкоординаты вектора AC1')).toMatch(/ос/i);
  });
  it('команда и блок проходят круг', () => {
    const scene = build('куб 4\nоси A\nоси C1\nкоординаты вектора AC1 в системе A');
    expect(build(buildStereoBlock(scene, DEFAULT_CAMERA).text).ops.at(-1)).toMatchObject({ type: 'vecCoords', ref: ['A', 'C1'] });
    const m = evaluateScene(scene);
    expect(parseCommand(opToCommand(scene.ops.at(-1), m.opsById), m).op).toMatchObject({ type: 'vecCoords', ref: ['A', 'C1'], frame: scene.ops[0].id });
  });
});

describe('вынос плоскости', () => {
  it('сечение — в натуральную величину, со своими точками и отрезками', () => {
    const m = modelOf('куб 4\nсечение A1BD\nO = AC ∩ BD\nA1O');
    const target = flatTargets(m)[0];
    expect(target.section).toBe(true);
    const flat = flatModel(m, target.key);
    expect([...flat.pointOrder].sort()).toEqual(['A1', 'B', 'D', 'O']);
    for (const [a, b] of [['A1', 'B'], ['B', 'D'], ['A1', 'O'], ['D', 'O']]) {
      expect(between(flat, a, b)).toBeCloseTo(between(m, a, b), 9);
    }
    for (const p of Object.values(flat.points)) expect(p.pos.z).toBeCloseTo(0, 9);
    expect(flat.lines.some((l) => Math.abs(dist(l.a, l.b) - 2 * Math.sqrt(6)) < 1e-9)).toBe(true);
    expect(renderStereo(flat, FLAT_CAMERA, { width: 300, height: 300 }).labels).toHaveLength(4);
  });
  it('верх листа — вверх по плоскости, грань снаружи не зеркальна', () => {
    const m = modelOf('куб 4');
    const front = flatModel(m, flatTargets(m).find((t) => t.label === 'Грань ABB₁A₁').key);
    expect(front.points.A1.pos.y).toBeGreaterThan(front.points.A.pos.y);
    expect(front.points.B.pos.x).toBeGreaterThan(front.points.A.pos.x);
  });
  it('вся плоскость: точки и прямые за гранью остаются', () => {
    const m = modelOf('куб 4\nK на BC 3:1\nL на B1C1 1:5\nM на BB1 1:1\nпрямая LK\nпрямая BB1\nP = LK ∩ BB1\nN на AB 1:1');
    const key = flatTargets(m).find((t) => t.label === 'Грань BCC₁B₁').key;
    const flat = flatModel(m, key);
    expect(flat.outside).toBe(true);
    expect(flat.pointOrder).toContain('P');
    expect(flat.pointOrder).not.toContain('N'); // не в этой плоскости
    expect(between(flat, 'P', 'K')).toBeCloseTo(between(m, 'P', 'K'), 9);
    expect(between(flat, 'P', 'B')).toBeCloseTo(between(m, 'P', 'B'), 9);
    const frame = renderStereo(flat, FLAT_CAMERA, { width: 500, height: 500 });
    const p = frame.dots.find((d) => d.name === 'P');
    expect(p.y).toBeGreaterThan(0); // влезает в кадр
    for (const s of frame.strokes) for (const y of [s.y1, s.y2]) { expect(y).toBeGreaterThan(-1); expect(y).toBeLessThan(501); }
    const only = flatModel(m, key, { whole: false });
    expect(only.pointOrder).not.toContain('P');
    expect(only.outside).toBe(false);
  });
  it('ничего за гранью нет — галочка не нужна', () => {
    const m = modelOf('куб 4\nM на AA1 1:1\nMB');
    expect(flatModel(m, flatTargets(m)[2].key).outside).toBe(false);
  });
  it('«только грань»: линия, выходящая за неё, обрезается', () => {
    const m = modelOf('куб 4\nK на AB 1,5\nM на AA1 1:1\nMK');
    const face = flatModel(m, flatTargets(m).find((t) => t.label === 'Грань ABB₁A₁').key, { whole: false });
    const seg = face.lines.filter((l) => l.kind === 'segment');
    expect(seg).toHaveLength(1);
    expect(dist(seg[0].a, seg[0].b)).toBeCloseTo((between(m, 'M', 'K') * 2) / 3, 9);
    expect(face.points.K).toBeUndefined();
  });
  it('основание цилиндра — круг; боковая поверхность не выносится', () => {
    const m = modelOf('цилиндр 2 5');
    expect(flatTargets(m).map((t) => t.label)).toEqual(['Круг с центром O', 'Круг с центром O₁']);
    const side = m.body.faces.find((f) => f.surface === 'side');
    const r = toolClick('extract', [], { face: { id: side.id, surface: 'side', center: 'O' } }, m);
    expect(r.error).toMatch(/не плоская/);
  });
  it('инструмент: клик по грани', () => {
    const m = modelOf('куб 4');
    const f = m.body.faces[2];
    expect(toolClick('extract', [], { face: { id: f.id, verts: f.verts } }, m)).toMatchObject({ extract: `face:${f.id}` });
  });
  it('плоскости больше нет — null', () => {
    expect(flatModel(modelOf('куб 4'), 'poly:нет')).toBeNull();
  });
});

describe('развёртка', () => {
  const BODIES = [
    'куб 4', 'параллелепипед 3 4 5', 'призма 3 3 4', 'призма 6 2 3', 'пирамида 4 4 5 S', 'пирамида 6 2 5 S', 'тетраэдр 4', 'октаэдр 4',
    'куб 4 без вершин 1', 'усечённая пирамида 4 4 3', 'цилиндр 2 5', 'конус 2 4', 'усечённый конус 3 2 3',
  ];
  it.each(BODIES)('%s: все грани в одной плоскости, форма и площадь сохраняются', (text) => {
    const m = modelOf(text);
    expect(canUnfold(m)).toBe(true);
    for (const { plan } of netVariants(m.body)) {
      const area = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
      plan.flat2.forEach((flat, i) => {
        const pts = plan.polys[i];
        pts.forEach((p, k) => {
          for (let j = 0; j < k; j += 1) {
            expect(Math.hypot(flat[k].x - flat[j].x, flat[k].y - flat[j].y)).toBeCloseTo(dist(p, pts[j]), 6);
          }
        });
        expect(area(flat)).toBeGreaterThan(0);
      });
      const net = netModel(m, plan, netContent(m, plan), 1);
      const o = plan.polys[plan.root][0];
      for (const l of net.lines) for (const p of [l.a, l.b]) expect(Math.abs(dot(sub(p, o), plan.n))).toBeLessThan(m.body.size * 5e-3);
    }
  });
  it('сложенная развёртка — само тело, буквы без повторов', () => {
    const m = modelOf('куб 4');
    const { plan } = netVariants(m.body)[0];
    const net = netModel(m, plan, netContent(m, plan), 0);
    expect(net.pointOrder.map((k) => net.points[k].label).sort()).toEqual(m.pointOrder.slice().sort());
  });
  it('кратчайший путь по коробке — отрезок на развёртке, на теле лежит на гранях', () => {
    const m = modelOf('параллелепипед 3 4 5');
    const { plan } = netVariants(m.body).find((v) => v.key === 'strip');
    const content = netContent(m, plan);
    const of = (name) => content.dots.filter((d) => d.name === name);
    const paths = of('A').flatMap((a) => of('C1').map((c) => netPath(m, plan, content, [a.key, c.key]))).filter((p) => p.whole);
    // через две боковые грани: √((3 + 4)² + 5²)
    expect(Math.min(...paths.map((p) => p.length))).toBeCloseTo(Math.sqrt(74), 6);
    const best = paths.sort((x, y) => x.length - y.length)[0];
    expect(best.pieces.reduce((s, p) => s + dist(p.a, p.b), 0)).toBeCloseTo(best.length, 6);
    for (const p of best.pieces) {
      const f = m.body.faces[p.face];
      expect(dot(f.n, p.a)).toBeCloseTo(f.d, 6);
      expect(dot(f.n, p.b)).toBeCloseTo(f.d, 6);
    }
  });
  it('цилиндр: лента длиной 2πr', () => {
    const m = modelOf('цилиндр 2 5 с буквами');
    const { plan } = netVariants(m.body)[0];
    const [a, b] = netContent(m, plan).dots.filter((d) => d.name === 'A' && m.body.faces[d.face].surface === 'side');
    expect(Math.abs(dist(a.flat, b.flat) - 4 * Math.PI)).toBeLessThan(0.03);
  });
  it('шар, группа тел и скрытое тело развёртки не имеют', () => {
    expect(canUnfold(modelOf('шар 2'))).toBe(false);
    expect(canUnfold(modelOf('куб 4\nи шар 2 вписано'))).toBe(false);
    expect(canUnfold(modelOf('куб 4\nскрыть тело 1'))).toBe(false);
  });
});

describe('ползунок', () => {
  it('точка и размеры; шаги сохраняются', () => {
    const scene = build('куб 4\nM на AA1 1:2\nсечение MBD');
    expect(sliderTargets(scene).map((t) => t.label)).toEqual(['Точка M на AA₁', 'Ребро a']);
    const moved = applySlider(scene, `point:${scene.ops[0].id}`, 0.75);
    expect(evaluateScene(moved).points.M.pos.z - evaluateScene(moved).points.A.pos.z).toBeCloseTo(3, 9);
    expect(moved.ops[0].ratio).toBeUndefined();
    const big = applySlider(scene, 'size:0:a', 6);
    const m = evaluateScene(big);
    expect(m.steps.every((s) => s.ok)).toBe(true);
    expect(between(m, 'A', 'M')).toBeCloseTo(2, 9);
    expect(bodyShapeKey(big.body)).toBe(bodyShapeKey(scene.body));
  });
  it('подпись настоящей длины меняется, условная — нет', () => {
    const scene = build('куб 4\nподпись AB 4\nподпись BC a\nподпись CC1 7');
    expect(applySlider(scene, 'size:0:a', 5).ops.map((o) => o.text)).toEqual(['5', 'a', '7']);
  });
  it('исходная запись размера 2√3 уступает числу', () => {
    const scene = build('пирамида 4 2√3 5 S');
    const next = applySlider(scene, 'size:0:a', 3);
    expect(next.body.a).toBe(3);
    expect(next.body.expressions?.a).toBeUndefined();
  });
  it('группа: вписанный шар следует за кубом', () => {
    const scene = build('куб 4 каркас\nи шар 2 вписано');
    expect(sliderTargets(scene)).toHaveLength(1);
    const next = applySlider(scene, 'size:0:a', 6);
    expect(next.body.parts[1].r).toBeCloseTo(3, 9);
  });
  it('верхний радиус усечённого конуса остаётся меньше нижнего', () => {
    const t = Object.fromEntries(sliderTargets(build('усечённый конус 3 2 3')).map((x) => [x.key, x]));
    expect(t['size:0:r2'].max).toBeLessThan(3);
    expect(t['size:0:r'].min).toBeGreaterThan(2);
  });
});

describe('экран', () => {
  beforeEach(() => localStorage.clear());
  const model = modelOf('куб 4\nсечение A1BD');
  it('у ученика: вынести плоскость, сменить её, закрыть; развёртка', async () => {
    render(<div style={{ width: 800, height: 500 }}><StereoSectionView model={model} camera={DEFAULT_CAMERA} sideViews /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'Вынести плоскость' }));
    const select = screen.getByLabelText('Какую плоскость вынести');
    expect(select.selectedOptions[0].textContent).toBe('Сечение (A₁BD)');
    fireEvent.change(select, { target: { value: select.options[1].value } });
    expect(select.selectedOptions[0].textContent).toBe('Грань ABCD');
    fireEvent.click(screen.getByRole('button', { name: 'Развёртка' }));
    expect(screen.queryByLabelText('Какую плоскость вынести')).toBeNull();
    expect(screen.getByLabelText('Вид развёртки').options).toHaveLength(2);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сложить' })).toBeTruthy(), { timeout: 3000 });
    fireEvent.click(screen.getByLabelText('Закрыть второе окно'));
    expect(screen.queryByLabelText('Вид развёртки')).toBeNull();
  });
  it('пока ведёт учитель, кнопок нет', () => {
    render(<StereoSectionView model={model} camera={DEFAULT_CAMERA} sideViews allowSplit={false} />);
    expect(screen.queryByRole('button', { name: 'Развёртка' })).toBeNull();
  });
  it('редактор: ползунок — одна отмена на движение', () => {
    localStorage.setItem('stereo.editor.v1', JSON.stringify({ scene: build('куб 4\nM на AA1 1:2\nсечение MBD') }));
    render(<AntApp><StereoEditor /></AntApp>);
    fireEvent.click(screen.getByRole('button', { name: /Ползунок/ }));
    const handle = screen.getByRole('slider');
    const before = Number(handle.getAttribute('aria-valuenow'));
    for (let i = 0; i < 3; i += 1) fireEvent.keyDown(handle, { key: 'ArrowRight', keyCode: 39, which: 39 });
    fireEvent.keyUp(handle, { key: 'ArrowRight', keyCode: 39, which: 39 });
    expect(Number(screen.getByRole('slider').getAttribute('aria-valuenow'))).toBeGreaterThan(before);
    expect(screen.getByText(/Сечение \(MBD\)/)).toBeTruthy();
    fireEvent.keyDown(window, { code: 'KeyZ', key: 'z', ctrlKey: true });
    expect(Number(screen.getByRole('slider').getAttribute('aria-valuenow'))).toBeCloseTo(before, 6);
  });
});
