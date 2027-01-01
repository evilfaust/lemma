// Чертёж по условию: промпт не учит командам, которых движок не понимает.
import { describe, it, expect } from 'vitest';
import { buildStereoBlock, parseStereoBlock } from '../utils/stereo/dsl';
import { evaluateScene } from '../utils/stereo/scene';
import { draftMismatches, plainStatement } from '../utils/stereo/draftCheck';
import { dist } from '../utils/stereo/vec3';
import {
  STEREO_EXAMPLES, STEREO_SYNTAX, buildStereoMessages, cleanStatement, cleanStereoBlock,
} from '../../../pocketbase/stereo-prompt.mjs';

describe('промпт «чертёж по условию»', () => {
  it('каждый пример — верный чертёж', () => {
    for (const e of STEREO_EXAMPLES) {
      expect(parseStereoBlock(e.block).errors, e.block).toEqual([]);
      if (e.section) expect(parseStereoBlock(`${e.block}\n${e.section}`).errors).toEqual([]);
    }
    const at = (i) => { const m = evaluateScene(parseStereoBlock(STEREO_EXAMPLES[i].block).scene); return (...p) => +dist(...p.map((n) => m.points[n].pos)).toFixed(4); };
    expect(at(0)('S', 'A')).toBe(4);
    expect(at(1)('B', 'P')).toBe(3);
    expect([['A', 'C'], ['B', 'C'], ['A', 'B'], ['C', 'N']].map((p) => at(2)(...p))).toEqual([3, 4, 5, 4]);
    expect([['D', 'A'], ['D', 'B'], ['D', 'C']].map((p) => at(3)(...p))).toEqual([2, 2, 4]);
    expect([['A', 'C'], ['B', 'C'], ['C', 'C1']].map((p) => at(4)(...p))).toEqual([4, 2, 3]);
  });

  it('примеры промпта сами сходятся со своими условиями', () => {
    for (const e of STEREO_EXAMPLES) {
      expect(draftMismatches(e.statement, evaluateScene(parseStereoBlock(e.block).scene)), e.block).toEqual([]);
    }
  });

  it('тела и построения из синтаксиса разбираются', () => {
    const bodies = STEREO_SYNTAX.split('Второй строкой')[0].split('\n').slice(1).map((l) => l.split(/\s{2,}|(?<=h=6) /)[0]).filter(Boolean);
    expect(bodies.length).toBeGreaterThan(12);
    for (const b of bodies) {
      const r = parseStereoBlock(b);
      expect(r.errors, b).toEqual([]);
      expect(r.scene.body.kind === 'cube', b).toBe(b === 'куб 4');
    }
    const steps = ['M на AA1 1:2', 'N на BB1, BN = 3', 'K = середина CC1', 'L на AD', 'X = MN ∩ AB', 'Y = MN ∩ (ABC)', 'MN', 'прямая K || AB', 'H = M ⊥ BC', 'E = M ⊥ (BB1D)',
      'сечение MNK', 'сечение K || (ABC)', 'сечение M ⊥ BD1', 'сечение BD || AC1', 'плоскость AA1C'];
    expect(parseStereoBlock(`куб 4\n${steps.join('\n')}`).errors).toEqual([]);
    expect(parseStereoBlock('цилиндр 2 5\nK на окружности O 120').errors).toEqual([]);
  });

  it('ответ модели чистится, отказ отделяется', () => {
    expect(cleanStereoBlock('Вот чертёж:\n```stereo\nкуб 4\nM = середина AA1;\n```\nГотово').block).toBe('куб 4\nM = середина AA1');
    expect(cleanStereoBlock('нет: в условии нет тела').refuse).toBe('в условии нет тела');
    expect(cleanStereoBlock('').block).toBe('');
  });

  it('повтор несёт ошибки, из условия уходят картинки и блоки', () => {
    const m = buildStereoMessages({ statement: 'Куб ![image](http://x/y.png) ```stereo\nкуб 4\n``` ABCD', previous: 'куб', errors: ['строка 1: нет размера'] });
    expect(m[m.length - 1].content).toContain('нет размера');
    expect(m[m.length - 3].content).toBe('Условие:\nКуб ABCD');
    expect(cleanStatement('a'.repeat(9000))).toHaveLength(4000);
    expect(buildStereoMessages({ statement: 'x' })[0].content).toContain('НЕ рисуй');
    expect(buildStereoMessages({ statement: 'x', section: true })[0].content).toContain('последней строкой');
  });

  it('рассуждения и пояснения из ответа убираются', () => {
    expect(cleanStereoBlock('куб 4\nAC1\nWait, rule 9: do not draw\nМ = середина AB').block).toBe('куб 4\nAC1\nМ = середина AB');
    expect(cleanStereoBlock('призма 3 2√5 2√5 LMNL1M1N1\nT = середина L1N1').block).toBe('призма 3 2√5 2√5\nвершины LMNL1M1N1\nT = середина L1N1');
    expect(cleanStereoBlock('пирамида 4 4 5 S').block).toBe('пирамида 4 4 5 S');
    for (const e of STEREO_EXAMPLES) expect(cleanStereoBlock(e.block).block).toBe(e.block);
    expect(cleanStereoBlock('призма 3 4 5 (сторон основания, ребро)').block).toBe('призма 3 4 5');
    expect(cleanStereoBlock('пирамида 3 4 sqrt(5) S\nO = S ⊥ (ABC)').block).toBe('пирамида 3 4 sqrt(5) S\nO = S ⊥ (ABC)');
  });
});

describe('сверка чертежа с условием', () => {
  const check = (statement, block) => {
    const r = parseStereoBlock(block);
    expect(r.errors).toEqual([]);
    return draftMismatches(statement, evaluateScene(r.scene));
  };

  it('перепутанный порядок букв в отношении', () => {
    const st = 'На ребре $BB_1$ взята точка F так, что $B_1F : FB = 3 : 4$.';
    expect(check(st, 'куб 7\nF на B1B 3:4')).toEqual([]);
    expect(check(st, 'куб 7\nF на BB1 3:4')).toEqual(['B₁F : FB в условии 3 : 4, на чертеже 1,33 : 1']);
    expect(check('точка E такая, что A1E = 6EA', 'куб 7\nE на A1A 6:1')).toEqual([]);
    expect(check('точка E такая, что A1E = 6EA', 'куб 7\nE на AA1 6:1')).toHaveLength(1);
  });

  it('«считая от вершины»', () => {
    const st = 'точка L делит ребро A1B1 в отношении 1 : 3, считая от вершины B1';
    expect(check(st, 'куб 4\nL на B1A1 1:3')).toEqual([]);
    expect(check(st, 'куб 4\nL на A1B1 1:3')).toHaveLength(1);
  });

  it('длины: цепочкой, корнем, дробью, кириллицей', () => {
    const body = 'тетраэдр SABC AB=√29 AC=√29 BC=2√5 SA=2√5 SB=√13 SC=√13';
    expect(check('$AB = AC = \\sqrt{29}$, $BC = SA = 2\\sqrt{5}$, $SB = SC = \\sqrt{13}$', body)).toEqual([]);
    expect(check('AB = 6', body)).toEqual(['AB: в условии 6, на чертеже 5,39']);
    expect(check('АВ = 4, АА1 = \\frac{9}{2}', 'параллелепипед 4 3 9/2')).toEqual([]);
    expect(check('АА1 = 5', 'параллелепипед 4 3 9/2')).toHaveLength(1);
  });

  it('боковое ребро — не высота, число сторон, все рёбра, середины', () => {
    const st = 'В правильной треугольной пирамиде SABC сторона основания AB равна 6, а боковое ребро SA равно 7.';
    expect(check(st, 'пирамида 3 6 √37 S')).toEqual([]);
    expect(check(st, 'пирамида 3 6 7 S')).toEqual(['SA: в условии 7, на чертеже 7,81']);
    expect(check('Дана правильная треугольная призма, все рёбра которой равны 8', 'призма 4 8 8')).toHaveLength(1);
    expect(check('Дана правильная треугольная призма, все рёбра которой равны 8', 'призма 3 8 7')).toHaveLength(1);
    expect(check('Точки M и N — середины рёбер AB и AD соответственно', 'куб 4\nM = середина AB\nN на AD 1:2')).toEqual(['N — не середина AD']);
    expect(check('высота призмы равна 6', 'призма 3 4 5')).toEqual(['Высота: в условии 6, на чертеже 5']);
  });

  it('о чём судить нельзя — молчит', () => {
    expect(check('Найдите угол ABC = 45°, если объём равен 12. Точка Q лежит на PR, PQ = 3.', 'куб 4')).toEqual([]);
    expect(plainStatement('$4 \\sqrt{2}$')).toContain('4√2');
  });
});

describe('тело по длинам рёбер', () => {
  it('невозможные и неполные — с объяснением', () => {
    expect(parseStereoBlock('тетраэдр SABC AB=1 AC=1 BC=5 SA=2 SB=2 SC=2').errors[0].message).toContain('не бывает');
    expect(parseStereoBlock('тетраэдр SABC AB=4 AC=4 BC=4 SA=1 SB=1 SC=1').errors[0].message).toContain('не бывает');
    expect(parseStereoBlock('тетраэдр SABC AB=4 AC=4 BC=4 SA=4').errors[0].message).toContain('BS');
    expect(parseStereoBlock('призма ABC AB=3 BC=4 AC=5').errors[0].message).toContain('h');
  });
  it('в текст и обратно — те же длины', () => {
    for (const line of ['тетраэдр SABC AB=17 AC=17 BC=16 SA=16 SB=17 SC=17', 'призма ABC AB=12 BC=12 AC=16 h=6', 'тетраэдр ABCD AB=5 AC=6 BC=7 AD=6 BD=5 CD=4', 'тетраэдр KLMN LM=3√41 LN=12 MN=15 KL=14 KM=17 KN=8', 'призма LMN LM=5 LN=6 MN=7 h=4']) {
      const a = parseStereoBlock(line);
      expect(a.errors).toEqual([]);
      const b = parseStereoBlock(buildStereoBlock(a.scene, null).text);
      const [m, k] = [a, b].map((x) => evaluateScene(x.scene));
      for (const [p, q] of m.body.edges) {
        expect(dist(k.points[p].pos, k.points[q].pos)).toBeCloseTo(dist(m.points[p].pos, m.points[q].pos), 2);
      }
    }
  });
});
