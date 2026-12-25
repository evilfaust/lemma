import {
  describe, it, expect, beforeEach,
} from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App as AntApp } from 'antd';
import {
  parseCommand, evaluateScene, tryAppendOp, buildStereoBlock, DEFAULT_CAMERA, opToCommand,
  toolClick, stereoSvgString, renderStereo, removeOpCascade, renamePoint,
} from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';
import { coordNumber, planeCoefficients } from '../utils/stereo/coords';
import { planeFromPoints } from '../utils/stereo/geometry';
import { dot } from '../utils/stereo/vec3';
import StereoEditor from '../components/stereo/StereoEditor';

// Координаты точек, уравнение плоскости и нормаль в системе координат (3.9.612).

const build = (text) => {
  const r = parseStereoBlock(text);
  expect(r.errors).toEqual([]);
  return r.scene;
};
const note = (text) => evaluateScene(build(text)).steps.at(-1).created.note;
const fails = (text) => parseStereoBlock(text).errors[0]?.message;

describe('координаты точек', () => {
  it('куб, оси по рёбрам', () => {
    expect(note('куб 4\nоси A\nкоординаты C1, D, A')).toBe('C₁(4; 4; 4), D(0; 4; 0), A(0; 0; 0)');
  });
  it('дроби, корни, отрицательные', () => {
    expect(note('куб 1\nоси A\nM на AA1 1:2\nK на BC 1:1\nкоординаты M, K')).toBe('M(0; 0; 1/3), K(1; 0,5; 0)');
    expect(note('пирамида 3 6 4 S\nO = S ⊥ (ABC)\nоси O\nкоординаты A, C, S')).toBe('A(−3; −√3; 0), C(0; 2√3; 0), S(0; 0; 4)');
  });
  it('число: точное или до сотых', () => {
    expect(coordNumber(Math.sqrt(3) / 2)).toMatchObject({ plain: '√3/2', exact: true });
    expect(coordNumber(-7 / 3).plain).toBe('-7/3');
    expect(coordNumber(1.48).plain).toBe('1,48');
    expect(coordNumber(1e-12).plain).toBe('0');
    expect(coordNumber(Math.PI)).toMatchObject({ plain: '3,14', exact: false });
  });
  it('«всех» — без скрытых точек; скрытая на чертеже не подписана', () => {
    const m = evaluateScene(build('куб 4\nоси A\nкоординаты всех\nскрыть C1'));
    expect(Object.values(m.points).filter((p) => p.coords)).toHaveLength(7);
  });
  it('тело вращения: «всех» — только видимые точки', () => {
    expect(fails('цилиндр 2 5\nоси O\nкоординаты всех')).toBe('На чертеже нет видимых точек');
    expect(note('цилиндр 2 5 с буквами\nоси O\nкоординаты всех')).toMatch(/O₁\(0; 0; 5\)/);
  });
  it('подпись — у буквы и вместо неё', () => {
    const m = evaluateScene(build('куб 4\nоси A\nкоординаты C1'));
    const f = renderStereo(m, DEFAULT_CAMERA, { width: 600, height: 500 });
    expect(f.labels.map((l) => l.name)).not.toContain('C1');
    expect(f.angleTexts.find((t) => t.id === 'C1:xyz').text).toBe('C_{1}(4; 4; 4)');
    expect(stereoSvgString(f)).toContain('<svg');
  });
  it('без осей и с неизвестной системой — понятная ошибка', () => {
    expect(fails('куб 4\nкоординаты C1')).toMatch(/Сначала постройте систему координат/);
    expect(fails('куб 4\nоси A\nкоординаты C1 в системе B')).toMatch(/Нет системы координат с началом B/);
  });
});

describe('уравнение плоскости и нормаль', () => {
  it('целые взаимно простые коэффициенты', () => {
    const base = 'куб 4\nоси A\n';
    expect(note(`${base}уравнение (A1BD)`)).toBe('(A₁BD): x + y + z − 4 = 0');
    expect(note(`${base}уравнение (ABC)`)).toBe('(ABC): z = 0');
    expect(note(`${base}уравнение плоскости BB1C1C`)).toBe('(BB₁C₁C): x − 4 = 0');
    expect(note(`${base}нормаль (A1BD) из B`)).toMatch(/^Нормаль к \(A₁BD\): \{1; 1; 1\}/);
  });
  it('с корнем', () => {
    expect(note('пирамида 3 6 4 S\nO = S ⊥ (ABC)\nоси O\nуравнение (SAB)')).toBe('(SAB): 4√3·y − 3z + 12 = 0');
  });
  it('плоскость шага и лист', () => {
    expect(note('куб 4\nоси A\nM на AA1 1:2\nсечение M ⊥ BD1\nуравнение (M⊥BD1)')).toMatch(/3x − 3y − 3z \+ 4 = 0/);
    expect(note('пространство\nA = (0;0;0)\nB = (4;0;0)\nC = (0;4;0)\nD = (0;0;3)\nлист α BCD\nоси A B C D\nуравнение (α)')).toMatch(/3x \+ 3y \+ 4z − 12 = 0/);
  });
  it('точка нормали обязана лежать в плоскости', () => {
    expect(fails('куб 4\nоси A\nнормаль (A1BD) из C')).toMatch(/не лежит в плоскости/);
  });
  it('ненулевые коэффициенты всегда обращают точки плоскости в ноль', () => {
    const frame = { o: { x: 0.5, y: -1, z: 0 }, dirs: [{ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }] };
    const r = [0, 1, 2, 1 / 3, -1.5, 0.5, 3, -2, 0.75];
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return r[Math.floor((seed / 2147483648) * r.length)]; };
    let n = 0;
    for (let i = 0; i < 300; i += 1) {
      const k = i % 2 ? Math.sqrt(3) : 1; // у половины — высота с корнем
      const pts = [0, 1, 2].map(() => ({ x: rnd(), y: rnd(), z: rnd() * k }));
      const pl = planeFromPoints(...pts, 4);
      if (!pl) continue;
      const c = planeCoefficients(pl, frame);
      if (!c.every((x) => x.exact)) continue;
      n += 1;
      const big = Math.max(...c.map((x) => Math.abs(x.value)));
      for (const P of pts) {
        const w = { x: P.x - frame.o.x, y: P.y - frame.o.y, z: P.z - frame.o.z };
        const v = frame.dirs.reduce((s, d, k) => s + c[k].value * dot(w, d), c[3].value);
        expect(Math.abs(v) / big).toBeLessThan(1e-7);
      }
    }
    expect(n).toBeGreaterThan(100);
  });
  it('на чертеже у уравнения — имя плоскости', () => {
    const m = evaluateScene(build('куб 4\nоси A\nуравнение (A1BD)\nуравнение (ABC)'));
    expect(m.texts.filter((t) => t.patch).map((t) => t.text)).toEqual(['(A_{1}BD): x + y + z - 4 = 0', '(ABC): z = 0']);
  });
});

describe('несколько систем координат', () => {
  const two = 'куб 4\nоси A\nоси C\n';
  it('по умолчанию — последняя, явно — по началу или номеру', () => {
    expect(note(`${two}координаты A`)).toMatch(/^A\(4; 4; 0\)/);
    expect(note(`${two}координаты A в системе A`)).toMatch(/^A\(0; 0; 0\)/);
    expect(note(`${two}координаты A в осях 1`)).toMatch(/^A\(0; 0; 0\)/);
  });
  it('круговой перевод: блок → сцена → блок', () => {
    const src = `${two}координаты A, B в системе A\nуравнение (A1BD) в системе C\nнормаль (A1BD) из B в системе A\nкоординаты всех\nоси A B D A1\nкоординаты C1 в системе 1`;
    const text = (s) => buildStereoBlock(s, DEFAULT_CAMERA).text;
    const a = build(src);
    const b = build(text(a));
    expect(text(b)).toBe(text(a));
    expect(evaluateScene(b).steps.map((s) => s.created.note)).toEqual(evaluateScene(a).steps.map((s) => s.created.note));
    // начало A теперь у двух осей — в тексте номер
    expect(text(a)).toContain('координаты C1 в системе 1');
  });
  it('удаление осей забирает то, что в них считалось, и не трогает чужое', () => {
    const s = build(`куб 4\nоси A\nкоординаты B\nоси C\nкоординаты A\nкоординаты D в системе A`);
    const types = (id) => {
      const left = removeOpCascade(s, id).scene;
      const by = evaluateScene(left).opsById;
      return left.ops.map((o) => opToCommand(o, by));
    };
    expect(types(s.ops[0].id)).toEqual(['оси C D B C1', 'координаты A']);
    expect(types(s.ops[2].id)).toEqual(['оси A B D A1', 'координаты B', 'координаты D в системе A']);
  });
  it('переименование точки', () => {
    const r = renamePoint(build('куб 4\nоси A\nкоординаты C1\nнормаль (A1BD) из B'), 'B', 'K');
    const m = evaluateScene(r.scene);
    expect(m.steps.every((st) => st.ok)).toBe(true);
  });
});

describe('инструменты', () => {
  const model = (t) => evaluateScene(build(t));
  it('клик по точке и по грани', () => {
    const m = model('куб 4\nоси A');
    expect(toolClick('coords', [], { point: 'C1' }, m).op).toMatchObject({ type: 'coords', pts: ['C1'] });
    const f = m.body.faces[0];
    const eq = toolClick('planeEq', [], { face: { id: f.id, verts: f.verts } }, m).op;
    expect(eq).toMatchObject({ type: 'planeEq', plane: f.verts });
    expect(toolClick('normal', [], { face: { id: f.id, verts: f.verts } }, m, { frame: 'z' }).op.frame).toBe('z');
  });
  it('без осей — подсказка, повторный клик — «уже подписаны»', () => {
    expect(toolClick('coords', [], { point: 'C1' }, model('куб 4')).error).toMatch(/постройте систему координат/);
    expect(toolClick('coords', [], { point: 'C1' }, model('куб 4\nоси A\nкоординаты C1')).error).toMatch(/уже подписаны/);
  });
  it('уравнение сечения по клику', () => {
    const s = build('куб 4\nоси A\nсечение A1BD');
    const m = evaluateScene(s);
    const r = toolClick('planeEq', [], { poly: { id: s.ops[1].id } }, m);
    expect(tryAppendOp(s, r.op).note).toBe('(A₁BD): x + y + z − 4 = 0');
  });
});

describe('редактор', () => {
  beforeEach(() => localStorage.clear());
  const type = (v) => {
    const el = screen.getByLabelText('Строка команд');
    fireEvent.change(el, { target: { value: v } });
    fireEvent.keyDown(el, { key: 'Enter', code: 'Enter', keyCode: 13 });
    fireEvent.keyUp(el, { key: 'Enter', code: 'Enter', keyCode: 13 });
  };
  it('осей нет → кнопка «Построить оси»; осей две → выбор системы; «Все точки»', () => {
    const { container } = render(<AntApp><StereoEditor /></AntApp>);
    fireEvent.keyDown(window, { code: 'Digit5', key: '5' });
    expect(screen.getByText('Построить оси')).toBeTruthy();
    type('оси A');
    expect(screen.getByText('Система с началом A')).toBeTruthy();
    type('оси C');
    fireEvent.click(screen.getByText('1: начало A'));
    fireEvent.click(screen.getByText('Все точки'));
    expect(container.textContent).toContain('Координаты всех точек в системе с началом A');
  });
});

it('старые чертежи не меняются: без новых шагов буквы на месте', () => {
  const f = renderStereo(evaluateScene(build('куб 4\nоси A\nвектор AC1')), DEFAULT_CAMERA, { width: 600, height: 500 });
  expect(f.labels).toHaveLength(8);
  expect(f.angleTexts.some((t) => t.halo)).toBe(false);
});

it('команда шага разбирается обратно той же сценой', () => {
  const s = build('куб 4\nоси A\nоси C\nнормаль (A1BD) из B в системе A');
  const op = s.ops.at(-1);
  const m = evaluateScene(s);
  const back = parseCommand(opToCommand(op, m.opsById), m).op;
  expect({ ...back, id: 0 }).toEqual({ ...op, id: 0 });
});
