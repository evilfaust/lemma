import { describe, it, expect } from 'vitest';
import {
  cosF32, shuffled, normalizeAnswer, isDiscriminativeAnswer, applyAllowed,
  seedTargetCos, pickByTargetCos, distributeParallel, parallelMatch, mmrSelect, kmeansMedoids,
  noveltyScore, SEED_COS_MIN, SEED_COS_MAX,
  answerKind, answerClass, lengthBucket, taskSignature, signaturesCompatible,
  topicFamilyCoverage,
  compareWorkVariants, repeatedFamilyErrors,
} from '../../../pocketbase/vec-lib.mjs';

// Детерминированный «рандом» для проверок раздачи (LCG).
function seededRnd(seed = 1) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}
const vec = (...xs) => Float32Array.from(xs);
const cand = (id, cos, sameAnswer = false) => ({ id, cos, sameAnswer });

describe('сопоставление вариантов', () => {
  it('оставляет точное совпадение на его позиции и не использует кандидата дважды', () => {
    const family = new Map([['a', 'f'], ['b', 'f'], ['c', 'f']]);
    const result = compareWorkVariants(['b', 'a', 'extra'], ['a', 'c', 'other', 'more'], family);
    expect(result.score).toBe(0.5);
    expect(result.pairs.map(({ base_id, candidate_id, kind }) => [base_id, candidate_id, kind]))
      .toEqual([['b', 'c', 'family'], ['a', 'a', 'exact']]);
    expect(result.unmatched_base).toEqual(['extra']);
    expect(result.unmatched_candidate).toEqual(['other', 'more']);
  });
});

describe('повторяющиеся ошибки в семействе', () => {
  it('требует разные задачи и работы и учитывает в знаменателе верные ответы', () => {
    const cells = [
      { task_id: 'a', total: 3, wrong: 2, work_indexes: [0, 1] },
      { task_id: 'b', total: 4, wrong: 1, work_indexes: [1] },
      { task_id: 'c', total: 5, wrong: 0, work_indexes: [] },
    ];
    expect(repeatedFamilyErrors(cells, [['a', 'b', 'c', 'd'], ['a', 'unused']]))
      .toEqual([expect.objectContaining({ work_count: 2, wrong: 3, total: 12, practice_ids: ['d'] })]);
  });
});

describe('topicFamilyCoverage', () => {
  it('считает уникальные выданные задачи и предлагает пример из ещё не выданных', () => {
    const tasks = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({
      id, code: id.toUpperCase(), indexed: id !== 'g',
    }));
    const result = topicFamilyCoverage(tasks, [
      ['a', 'b', 'deleted'], ['c', 'd', 'd'], ['e', 'other-topic'], ['f', 'g'],
    ], ['a', 'a', 'g', 'other-topic']);
    expect(result).toMatchObject({
      total_tasks: 7, indexed_tasks: 6, ungrouped_tasks: 2,
      assigned_tasks: 2, assigned_without_vector: 1, covered_families: 1,
      groups: [
        { id: 'c', total: 2, assigned: 0, example_id: 'c' },
        { id: 'a', total: 2, assigned: 1, assigned_examples: ['A'], example_id: 'b' },
      ],
    });
  });

  it('показывает пример и для семейства, выданного целиком', () => {
    const tasks = ['a', 'b'].map((id) => ({ id, indexed: true }));
    expect(topicFamilyCoverage(tasks, [['a', 'b']], ['a', 'b']).groups[0])
      .toMatchObject({ example_id: 'a', assigned: 2 });
  });
});

describe('cosF32', () => {
  it('одинаковые векторы дают 1, ортогональные 0', () => {
    expect(cosF32(vec(1, 0, 0), vec(1, 0, 0))).toBeCloseTo(1);
    expect(cosF32(vec(1, 0, 0), vec(0, 1, 0))).toBeCloseTo(0);
  });

  it('нулевой вектор не даёт NaN', () => {
    expect(cosF32(vec(0, 0, 0), vec(1, 0, 0))).toBe(0);
  });
});

describe('normalizeAnswer / isDiscriminativeAnswer', () => {
  it('приводит запятую, регистр и пробелы к общему виду', () => {
    expect(normalizeAnswer(' 0,5 ')).toBe('0.5');
    expect(normalizeAnswer('НЕТ')).toBe('нет');
  });

  it('«доказать» и буквенные ответы не различают задачи', () => {
    expect(isDiscriminativeAnswer(normalizeAnswer('доказать'))).toBe(false);
    expect(isDiscriminativeAnswer(normalizeAnswer('абв'))).toBe(false);
    expect(isDiscriminativeAnswer(normalizeAnswer(''))).toBe(false);
    expect(isDiscriminativeAnswer(normalizeAnswer('12,5'))).toBe(true);
  });
});

describe('applyAllowed', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('без списка возвращает пул как есть', () => {
    expect(applyAllowed(rows, null)).toHaveLength(3);
    expect(applyAllowed(rows, [])).toHaveLength(3);
  });

  it('оставляет только разрешённые задачи', () => {
    expect(applyAllowed(rows, ['b', 'c', 'zzz']).map((r) => r.id)).toEqual(['b', 'c']);
  });
});

describe('ползунок похожести', () => {
  it('края ползунка дают границы полосы косинуса', () => {
    expect(seedTargetCos(0)).toBeCloseTo(SEED_COS_MIN);
    expect(seedTargetCos(1)).toBeCloseTo(SEED_COS_MAX);
    expect(seedTargetCos(0.5)).toBeCloseTo((SEED_COS_MIN + SEED_COS_MAX) / 2);
  });

  it('значения вне [0,1] обрезаются', () => {
    expect(seedTargetCos(-3)).toBeCloseTo(SEED_COS_MIN);
    expect(seedTargetCos(42)).toBeCloseTo(SEED_COS_MAX);
  });

  it('выбирает ближайшие к цели, а не просто самые похожие', () => {
    const pool = [0.99, 0.9, 0.84, 0.75, 0.7].map((cos, i) => ({ task_id: `t${i}`, cos }));
    const mid = pickByTargetCos(pool, 0.84, 2).map((r) => r.task_id);
    expect(mid).toEqual(['t1', 't2']); // 0.90 и 0.84 — ближайшие к 0.84
  });

  it('результат отсортирован по убыванию похожести', () => {
    const pool = [0.7, 0.95, 0.82].map((cos, i) => ({ task_id: `t${i}`, cos }));
    const out = pickByTargetCos(pool, 0.8, 3).map((r) => r.cos);
    expect(out).toEqual([...out].sort((a, b) => b - a));
  });
});

describe('distributeParallel', () => {
  // 3 позиции, у каждой по 6 кандидатов с убывающей похожестью
  const pools = [0, 1, 2].map((p) =>
    [0.98, 0.95, 0.92, 0.9, 0.88, 0.85].map((cos, i) => cand(`p${p}-c${i}`, cos))
  );

  it('заполняет все позиции всех вариантов, не повторяя задачи', () => {
    const { variants, shortage } = distributeParallel(pools, 3, seededRnd(7));
    expect(variants).toHaveLength(3);
    const ids = variants.flat().map((c) => c.id);
    expect(ids).toHaveLength(9);
    expect(new Set(ids).size).toBe(9);
    expect(shortage).toHaveLength(0);
  });

  it('варианты равноценны: систематического перекоса по похожести нет', () => {
    // Прежний жадный подбор отдавал первому варианту лучших кандидатов, и на
    // длинной серии средняя похожесть монотонно убывала от варианта к варианту.
    // Здесь усредняем по многим прогонам: порядок вариантов не должен влиять.
    const rnd = seededRnd(3);
    const sums = [0, 0, 0];
    const RUNS = 200;
    for (let r = 0; r < RUNS; r++) {
      const { variants } = distributeParallel(pools, 3, rnd);
      variants.forEach((v, i) => { sums[i] += v.reduce((s, c) => s + c.cos, 0) / v.length; });
    }
    const means = sums.map((s) => s / RUNS);
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.01);
  });

  it('нехватку кандидатов отмечает shortage и null-ячейкой', () => {
    const scarce = [[cand('only-one', 0.9)], [cand('a', 0.9), cand('b', 0.88)]];
    const { variants, shortage } = distributeParallel(scarce, 2, seededRnd(1));
    expect(shortage).toEqual([{ position: 1 }]);
    const firstPositionCells = variants.map((v) => v[0]);
    expect(firstPositionCells.filter(Boolean)).toHaveLength(1);
    expect(firstPositionCells.filter((c) => c === null)).toHaveLength(1);
  });

  it('разные источники случайности дают разные раскладки', () => {
    const sig = (rnd) => distributeParallel(pools, 2, rnd).variants.flat().map((c) => c?.id).join(',');
    expect(sig(seededRnd(1))).not.toBe(sig(seededRnd(99)));
  });

  it('пустой пул позиции не роняет раздачу', () => {
    const { variants, shortage } = distributeParallel([[], [cand('x', 0.9)]], 1, seededRnd(5));
    expect(variants[0][0]).toBeNull();
    expect(variants[0][1].id).toBe('x');
    expect(shortage).toEqual([{ position: 1 }]);
  });

  it('освобождает единственного кандидата для следующей позиции цепочкой замен', () => {
    const { variants, shortage } = distributeParallel([
      [cand('a', 0.98), cand('b', 0.95)],
      [cand('b', 0.97), cand('c', 0.91)],
      [cand('a', 0.96)],
    ], 1, () => 0.99);
    expect(variants[0].map(c => c.id)).toEqual(['b', 'c', 'a']);
    expect(shortage).toEqual([]);
  });

  it('использует совместимые задания с разными ответами раньше запасных', () => {
    const { variants } = distributeParallel([[
      { ...cand('off-spec', 0.99), offSpec: true },
      cand('same-answer', 0.98, true),
      cand('fit', 0.91),
    ]], 2, () => 0);
    expect(variants.flat().map(c => c.id).sort()).toEqual(['fit', 'same-answer']);
  });

  it('сохраняет закреплённую ячейку и исключает её задачу из остальных позиций', () => {
    const fixed = { ...cand('fixed', 0.95), locked: true };
    const { variants, shortage } = distributeParallel([
      [fixed, cand('a', 0.94)],
      [fixed, cand('b', 0.94), cand('c', 0.93)],
    ], 2, seededRnd(5), [[fixed]]);
    expect(variants[0][0]).toBe(fixed);
    expect(new Set(variants.flat().map(c => c.id))).toEqual(new Set(['fixed', 'a', 'b', 'c']));
    expect(shortage).toEqual([]);
  });

  it('берёт задачу с подтверждающими признаками раньше запасной в той же категории', () => {
    const { variants } = distributeParallel([[
      { ...cand('condition', 0.99), fallback: true },
      cand('family', 0.95),
    ]], 1, () => 0);
    expect(variants[0][0].id).toBe('family');
  });
});

describe('parallelMatch', () => {
  const template = { minCos: 0.85, maxCos: 0.995, cosine: 0.998, sameFamily: true, differentAnswer: true };
  const diverse = { minCos: 0.70, maxCos: 0.90, cosine: 0.80 };

  it('пропускает близкого члена семейства с другим ответом и помечает векторный запасной вариант', () => {
    expect(parallelMatch('template', template)).toEqual({ match: 'family' });
    expect(parallelMatch('template', { ...template, differentAnswer: false })).toBeNull();
    expect(parallelMatch('template', { ...template, sameFamily: false, cosine: 0.92 }))
      .toEqual({ match: 'condition', fallback: true });
  });

  it('для другого сюжета исключает своё семейство и явно другую подтему', () => {
    expect(parallelMatch('different', { ...diverse, sameFamily: true, sameSubtopic: true })).toBeNull();
    expect(parallelMatch('different', { ...diverse, bothHaveSubtopics: true })).toBeNull();
    expect(parallelMatch('different', { ...diverse, sameSubtopic: true })).toEqual({ match: 'subtopic' });
    expect(parallelMatch('different', diverse)).toEqual({ match: 'topic', fallback: true });
  });
});

describe('mmrSelect', () => {
  it('берёт максимально непохожие элементы', () => {
    const items = [
      { id: 'x+', vec: vec(1, 0, 0) },
      { id: 'x++', vec: vec(0.99, 0.01, 0) },
      { id: 'y', vec: vec(0, 1, 0) },
      { id: 'z', vec: vec(0, 0, 1) },
    ];
    const picked = mmrSelect(items, 3, seededRnd(2)).map((i) => i.id);
    expect(picked).toHaveLength(3);
    // почти совпадающие x+ и x++ вместе в тройку не попадают
    expect(picked.includes('x+') && picked.includes('x++')).toBe(false);
  });

  it('не запрашивает больше, чем есть в пуле', () => {
    const items = [{ id: 'a', vec: vec(1, 0) }, { id: 'b', vec: vec(0, 1) }];
    expect(mmrSelect(items, 10, seededRnd(1))).toHaveLength(2);
    expect(mmrSelect([], 5, seededRnd(1))).toEqual([]);
  });
});

describe('kmeansMedoids', () => {
  it('возвращает по представителю на кластер', () => {
    const items = [
      { id: 'a1', vec: vec(1, 0) }, { id: 'a2', vec: vec(0.98, 0.02) },
      { id: 'b1', vec: vec(0, 1) }, { id: 'b2', vec: vec(0.02, 0.98) },
    ];
    const picked = kmeansMedoids(items, 2, seededRnd(11));
    expect(picked).toHaveLength(2);
    const ids = picked.map((p) => p.id);
    expect(ids.some((id) => id.startsWith('a'))).toBe(true);
    expect(ids.some((id) => id.startsWith('b'))).toBe(true);
  });
});

describe('noveltyScore', () => {
  it('набор без пересечений с эталоном считается свежим', () => {
    const r = noveltyScore([vec(1, 0), vec(0, 1)], [vec(0, 0, 1).subarray(0, 2)]);
    expect(r.novelty_pct).toBe(100);
    expect(r.dup).toBe(0);
  });

  it('повторы ловятся по порогу dupCos', () => {
    const ref = [vec(1, 0)];
    const r = noveltyScore([vec(1, 0), vec(0, 1)], ref);
    expect(r.dup).toBe(1);
    expect(r.fresh).toBe(1);
    expect(r.novelty_pct).toBe(50);
  });

  it('без эталона всё свежее, пустые векторы не считаются', () => {
    const r = noveltyScore([vec(1, 0), null], []);
    expect(r.scored).toBe(1);
    expect(r.novelty_pct).toBe(100);
  });
});

describe('shuffled', () => {
  it('не меняет исходный массив и сохраняет состав', () => {
    const src = [1, 2, 3, 4, 5];
    const out = shuffled(src, seededRnd(4));
    expect(src).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});


describe('структурная подпись задачи', () => {
  const sig = (over = {}) => taskSignature({ answer: '5', statement_md: 'Найдите значение $x$.', ...over });

  it('различает формы ответа', () => {
    expect(answerKind('12')).toBe('integer');
    expect(answerKind('0,5')).toBe('decimal');
    expect(answerKind('\\frac{1}{2}')).toBe('fraction');
    expect(answerKind('2; 3')).toBe('multi');
    expect(answerKind('доказать')).toBe('proof');
    expect(answerKind('')).toBe('empty');
    expect(answerKind('x + 1')).toBe('symbolic');
  });

  it('числовые формы попадают в один класс — 0,25 вместо 5 параллель не ломает', () => {
    expect(answerClass(answerKind('5'))).toBe('num');
    expect(answerClass(answerKind('0,25'))).toBe('num');
    expect(answerClass(answerKind('\\frac{3}{4}'))).toBe('num');
    expect(answerClass(answerKind('доказать'))).toBe('proof');
  });

  it('бакет длины растёт вместе с условием', () => {
    expect(lengthBucket('коротко')).toBe('S');
    expect(lengthBucket('x'.repeat(300))).toBe('M');
    expect(lengthBucket('x'.repeat(600))).toBe('L');
    expect(lengthBucket('x'.repeat(2000))).toBe('XL');
  });

  it('видит таблицу, формулы, знак и чертёж', () => {
    const table = taskSignature({ answer: '5', statement_md: 'Дано:\n| a | b |\n| 1 | 2 |' });
    expect(table.table).toBe(true);
    expect(sig().formula).toBe(true);
    expect(sig({ answer: '-5' }).negative).toBe(true);
    expect(sig({ hasImage: true }).figure).toBe(true);
    expect(sig().figure).toBeNull(); // не передали — не знаем
  });
});

describe('signaturesCompatible', () => {
  const base = taskSignature({ answer: '5', statement_md: 'Найдите значение выражения $2+3$.' });

  it('похожая по структуре задача проходит', () => {
    const other = taskSignature({ answer: '7', statement_md: 'Найдите значение выражения $4+3$.' });
    expect(signaturesCompatible(base, other)).toBe(true);
  });

  it('«доказать» не параллель к числовому ответу', () => {
    const proof = taskSignature({ answer: 'доказать', statement_md: 'Докажите, что $a>b$.' });
    expect(signaturesCompatible(base, proof)).toBe(false);
  });

  it('условие с таблицей не параллель к условию без неё', () => {
    const table = taskSignature({ answer: '5', statement_md: 'Дано $x$:\n| a | b |\n| 1 | 2 |' });
    expect(signaturesCompatible(base, table)).toBe(false);
  });

  it('объём условия может отличаться на ступень, но не на две', () => {
    const oneStep = taskSignature({ answer: '5', statement_md: `$x$ ${'текст '.repeat(40)}` });
    const twoSteps = taskSignature({ answer: '5', statement_md: `$x$ ${'текст '.repeat(200)}` });
    expect(signaturesCompatible(base, oneStep)).toBe(true);
    expect(signaturesCompatible(base, twoSteps)).toBe(false);
  });

  it('чертёж различает задачи, но только когда известен у обеих', () => {
    const withFig = taskSignature({ answer: '5', statement_md: 'Найдите $x$ на рисунке.', hasImage: true });
    const noFig = taskSignature({ answer: '5', statement_md: 'Найдите $x$ здесь.', hasImage: false });
    const unknown = taskSignature({ answer: '5', statement_md: 'Найдите $x$ здесь.' });
    expect(signaturesCompatible(withFig, noFig)).toBe(false);
    expect(signaturesCompatible(withFig, unknown)).toBe(true);
  });

  it('пустой ответ не проваливает сравнение', () => {
    const empty = taskSignature({ answer: '', statement_md: 'Найдите значение выражения $2+3$.' });
    expect(signaturesCompatible(base, empty)).toBe(true);
  });

  it('отсутствующая подпись не мешает подбору', () => {
    expect(signaturesCompatible(null, base)).toBe(true);
  });
});
