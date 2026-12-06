import { describe, expect, it } from 'vitest';
import { CUBE_MANUAL_GROUPS, CUBE_MANUAL_OPTIONS, cubeManual } from '../utils/stereo/cubeManuals';
import { CUBE_MANUAL_COUNT } from '../utils/stereo/manualSetLink';
import { insideBody, planeFromPoints, sectionPolygon } from '../utils/stereo/geometry';
import { renderStereo } from '../utils/stereo/render';
import { initialManualStep } from '../utils/stereo/room';
import { evaluateScene } from '../utils/stereo/scene';
import { cross, dist, dot, len, sub, v3 } from '../utils/stereo/vec3';

const definitions = [
  { through: ['M', 'P', 'R'], count: 3 },
  { horizontalThrough: 'M', count: 4 },
  { through: ['A', 'B', 'M'], count: 4 },
  { through: ['A', 'C', 'A1'], count: 4 },
  { through: ['M', 'P', 'R'], count: 4 },
  { through: ['A', 'M', 'N'], count: 5 },
  { through: ['M', 'N', 'K'], count: 4, sidePoint: 'K' },
  { through: ['M', 'N', 'K'], count: 5, outside: 'X' },
  { through: ['M', 'P', 'R'], count: 6, outside: 'X' },
  { through: ['M', 'P', 'R'], count: 6, outside: 'X' },
  { through: ['M', 'N', 'K'], count: 4, source: 'GEO-386', area: Math.SQRT1_2 },
  { through: ['C', 'M', 'N'], count: 4, source: 'GEO-388', area: Math.sqrt(6) / 2 },
  { through: ['B', 'M', 'N'], count: 4, source: 'GEO-359', area: 3 * Math.sqrt(21) / 16 },
  { through: ['B', 'M', 'N'], count: 5, source: 'GEO-390', area: 7 * Math.sqrt(17) / 24, outside: 'X' },
  { through: ['K', 'L', 'M'], count: 6, source: 'GEO-360', area: 3 * Math.sqrt(3) / 4 },
];

describe('пособия о сечениях куба', () => {
  it('базовые примеры и задачи на площадь идут в порядке курса', () => {
    expect(CUBE_MANUAL_OPTIONS).toHaveLength(definitions.length);
    expect(CUBE_MANUAL_OPTIONS).toHaveLength(CUBE_MANUAL_COUNT);
    expect(new Set(CUBE_MANUAL_OPTIONS.map(({ label }) => label)).size).toBe(CUBE_MANUAL_COUNT);
    expect(CUBE_MANUAL_GROUPS.map(({ options }) => options.length)).toEqual([10, 5]);
  });

  it.each(CUBE_MANUAL_OPTIONS)('$label', ({ value }) => {
    const { scene, camera, source: code } = cubeManual(value);
    const { through, horizontalThrough, count, sidePoint, outside, area, source } = definitions[value];
    const first = initialManualStep(scene);
    const initial = evaluateScene(scene, { upTo: first });
    expect(first).toBeGreaterThan(0);
    expect(initial.polys).toHaveLength(0);
    expect(scene.ops.slice(first).every((op) => op.note && !op.given)).toBe(true);

    const { body, points, polys, steps } = evaluateScene(scene);
    const positions = (names) => names.map((name) => points[name].pos);
    const plane = through
      ? planeFromPoints(...through.map((name) => initial.points[name].pos))
      : { n: v3(0, 0, 1), d: initial.points[horizontalThrough].pos.z };
    const expected = sectionPolygon(body, plane);
    expect(steps.filter((step) => !step.ok)).toEqual([]);
    expect(polys).toHaveLength(1);
    expect(polys[0].kind).toBe('fill');
    expect(expected).toHaveLength(count);
    expect(polys[0].pts).toHaveLength(count);
    expect(expected.every((p) => polys[0].pts.some((q) => dist(p, q) < 1e-7))).toBe(true);
    for (const [i, p] of polys[0].pts.entries()) {
      const q = polys[0].pts[(i + 1) % count];
      expect(body.faces.some(({ n, d }) => Math.abs(dot(n, p) - d) < 1e-7
        && Math.abs(dot(n, q) - d) < 1e-7)).toBe(true);
    }
    if (sidePoint) {
      const [a, k, b] = positions(['M', sidePoint, 'Q']);
      expect(dist(a, k) + dist(k, b)).toBeCloseTo(dist(a, b), 7);
      expect(Math.min(dist(a, k), dist(k, b))).toBeGreaterThan(0.01);
    }
    if (outside) expect(insideBody(body, points[outside].pos)).toBe(false);
    if (area !== undefined) {
      expect(scene.body.a).toBe(1);
      expect(code).toBe(source);
      const [anchor, ...rest] = polys[0].pts;
      const vectors = rest.map((p) => sub(p, anchor));
      const measured = vectors.slice(1).reduce((sum, v, i) => sum + len(cross(vectors[i], v)) / 2, 0);
      expect(measured).toBeCloseTo(area, 7);
    }

    for (let upTo = first; upTo <= scene.ops.length; upTo += 1) {
      const model = evaluateScene(scene, { upTo });
      for (const [width, height] of [[320, 240], [700, 380]]) {
        const { labels } = renderStereo(model, camera, { width, height });
        expect(labels.every(({ x, y }) => x >= 5 && x <= width - 5 && y >= 5 && y <= height - 5)).toBe(true);
        if (outside && model.points[outside]) {
          expect(labels.find(({ name }) => name === outside)).toBeDefined();
        }
      }
    }
  });
});
