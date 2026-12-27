import { describe, it, expect } from 'vitest';
import {
  SCHOOL_CAMERA, DEFAULT_CAMERA, cameraBasis, clampCamera, makeProjector, schoolTurn, evaluateScene, renderStereo,
  parseStereoBlock, buildStereoBlock, stereoPrintFrame, interpolateCamera, chaseCamera,
} from '../utils/stereo';
import { dot, len, sub, cross } from '../utils/stereo/vec3';

const VIEW = { width: 600, height: 600 };
const draw = (text) => {
  const { scene, camera, errors } = parseStereoBlock(text);
  expect(errors).toEqual([]);
  const model = evaluateScene(scene);
  const frame = renderStereo(model, camera, VIEW);
  return { model, frame, at: Object.fromEntries(frame.dots.map((d) => [d.name, d])) };
};
const side = (at, a, b) => Math.hypot(at[a].x - at[b].x, at[a].y - at[b].y);
const hiddenEdges = ({ frame, model }) => {
  const names = {};
  for (const s of frame.strokes.filter((x) => x.kind === 'edge' && x.hidden)) names[s.objId] = true;
  return model.lines.filter((l) => names[l.id]).map((l) => l.ref.join('')).sort();
};

describe('школьный вид', () => {
  it('передняя грань куба — ровный квадрат, рёбра вглубь короче и под углом', () => {
    const { at } = draw('куб 4 по часовой\nвид школьный');
    expect(at.A.y).toBeCloseTo(at.D.y, 6);
    expect(at.A.x).toBeCloseTo(at.A1.x, 6);
    expect(side(at, 'A', 'D')).toBeCloseTo(side(at, 'A', 'A1'), 6);
    expect(side(at, 'A', 'B') / side(at, 'A', 'D')).toBeGreaterThan(0.5);
    expect(side(at, 'A', 'B') / side(at, 'A', 'D')).toBeLessThan(0.7);
    expect(at.B.x).toBeGreaterThan(at.A.x);
    expect(at.B.y).toBeLessThan(at.A.y); // B — вглубь: правее и выше
  });

  it('пунктиром — ровно три ребра при дальней вершине B', () => {
    expect(hiddenEdges(draw('куб 4 по часовой\nвид школьный'))).toEqual(['AB', 'BB1', 'BC']);
  });

  it('параллельные рёбра остаются параллельными, середина — серединой', () => {
    const { at } = draw('куб 4 по часовой\nN = середина CC1\nвид школьный');
    expect(at.B.x - at.A.x).toBeCloseTo(at.C.x - at.D.x, 6);
    expect(at.N.y).toBeCloseTo((at.C.y + at.C1.y) / 2, 6);
  });

  it('взгляд не меняет положения точки на экране, точка экрана возвращается на луч', () => {
    for (const yaw of [22, 112, 202, 292]) {
      const cam = { ...SCHOOL_CAMERA, yaw };
      const b = cameraBasis(cam);
      expect(dot(b.right, b.toViewer)).toBeCloseTo(0, 12);
      expect(dot(b.up, b.toViewer)).toBeCloseTo(0, 12);
      const pr = makeProjector(cam, { ...VIEW, center: { x: 1, y: 2, z: 3 }, radius: 4 });
      const P = { x: 0.3, y: -1.7, z: 2.2 };
      const s = pr.project(P);
      const ray = pr.unproject(s.x, s.y);
      expect(len(cross(sub(P, ray.p), ray.u))).toBeCloseTo(0, 9);
    }
  });

  it('команда читается и пишется обратно', () => {
    const cube = 'куб 4 по часовой\n';
    for (const [line, turn, zoom] of [['вид школьный', 0, 1], ['вид школьный 90', 90, 1], ['вид школьный 0 1.5', 0, 1.5]]) {
      const p = parseStereoBlock(cube + line);
      expect(p.errors).toEqual([]);
      expect(p.camera).toMatchObject({ school: true, zoom });
      expect(schoolTurn(p.camera)).toBe(turn);
      const back = parseStereoBlock(buildStereoBlock(p.scene, p.camera).text);
      expect(back.camera).toEqual(p.camera);
    }
    expect(parseStereoBlock(`${cube}вид 30 20`).camera.school).toBeUndefined();
  });

  it('камера не теряет школьный вид, а обычная его не получает', () => {
    expect(clampCamera(SCHOOL_CAMERA)).toEqual(SCHOOL_CAMERA);
    expect(clampCamera({ ...SCHOOL_CAMERA, school: false })).toEqual(DEFAULT_CAMERA);
    expect(interpolateCamera(DEFAULT_CAMERA, SCHOOL_CAMERA, 1).school).toBe(true);
    expect(interpolateCamera(DEFAULT_CAMERA, SCHOOL_CAMERA, 0.5).school).toBeUndefined();
    expect(chaseCamera(DEFAULT_CAMERA, SCHOOL_CAMERA, 16)).toEqual({ camera: SCHOOL_CAMERA, done: true });
  });

  it('на печати вписан в место на бумаге', () => {
    const { scene, camera } = parseStereoBlock('куб 4 по часовой\nсечение A1BD\nвид школьный');
    const f = stereoPrintFrame(scene, camera, { widthMm: 70, heightMm: 60, letterMm: 3.7 });
    expect(f.widthMm).toBeLessThanOrEqual(70.1);
    expect(f.heightMm).toBeLessThanOrEqual(60.1);
    expect(f.heightMm).toBeGreaterThan(50);
  });
});
