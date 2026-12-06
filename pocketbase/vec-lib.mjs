// Чистая логика подбора задач: ни SQLite, ни sqlite-vec, ни сети.
// Вынесено из vec-search.js, чтобы алгоритмы (раздача параллелей, ползунок
// похожести, MMR, кластеры) можно было прогонять юнит-тестами фронтового
// vitest — у pdf-service своего раннера нет, а нативный better-sqlite3 в
// тестовой среде не поднимается.

// --- векторы -----------------------------------------------------------------

// Косинус двух Float32Array одинаковой длины.
export function cosF32(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

// Копия массива в случайном порядке (Fisher-Yates). rnd вынесен параметром,
// чтобы тесты могли сделать перестановку предсказуемой.
export function shuffled(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --- ответы ------------------------------------------------------------------

// Ответ в сравнимом виде: без пробелов, запятая → точка, нижний регистр.
export function normalizeAnswer(ans) {
  return String(ans || '').replace(/\s+/g, '').replace(/,/g, '.').toLowerCase();
}

// Ответ, по которому вообще можно судить о совпадении задач. «Доказать» и
// буквенные ответы («абв», «12») совпадают у сотен разных задач.
export function isDiscriminativeAnswer(normalized) {
  const a = normalized;
  if (!a || a === 'доказать' || a === 'докажите') return false;
  if (/^[абвгдеж)(,;.\s]+$/.test(a)) return false;
  return true;
}

// --- структурная подпись задачи ----------------------------------------------
//
// Косинус bge-m3 сам по себе не отделяет «параллель» от «просто про то же»:
// на размеченных парах у похожих p10 = 0.671, у непохожих p90 = 0.804 —
// классы перекрываются. Поэтому перед косинусом стоит дешёвая структурная
// проверка: числовой ответ против «доказать», условие в три строки против
// условия с таблицей на пол-листа — это заведомо разные задачи, как бы близко
// они ни лежали в векторном пространстве.
//
// Замер на ручной разметке (40 похожих / 31 непохожая пара): правило ниже
// теряет 10% настоящих параллелей и отсекает 65% ложных. Более жёсткие
// варианты (совпадение точной формы ответа и бакета длины) отсекают до 94%
// ложных, но выбрасывают четверть настоящих — для подбора это дорого,
// пул позиции и так бывает пустым.

const NUMERIC_KINDS = new Set(['integer', 'decimal', 'fraction', 'multi']);
export const LENGTH_ORDER = ['S', 'M', 'L', 'XL'];

/** Форма ответа: целое / десятичная / обыкновенная дробь / перечисление / выражение / «доказать» / пусто. */
export function answerKind(raw) {
  const a = normalizeAnswer(raw);
  if (!a) return 'empty';
  if (a === 'доказать' || a === 'докажите') return 'proof';
  if (/^-?\d+$/.test(a)) return 'integer';
  if (/^-?\d+\.\d+$/.test(a)) return 'decimal';
  if (/frac|\//.test(a)) return 'fraction';
  if (/[;]|(\d\s*,\s*\d)/.test(a)) return 'multi';
  if (/[a-zа-я\\]/.test(a)) return 'symbolic';
  return 'other';
}

/** Огрублённый класс ответа — им и сравниваем: 0,25 вместо 5 параллель не ломает. */
export function answerClass(kind) {
  if (NUMERIC_KINDS.has(kind)) return 'num';
  return kind; // symbolic | proof | empty | other
}

/** Бакет длины условия: задачи разного «объёма» — разные по типу работы. */
export function lengthBucket(text) {
  const n = (text || '').length;
  if (n < 150) return 'S';
  if (n < 400) return 'M';
  if (n < 900) return 'L';
  return 'XL';
}

/**
 * Структурная подпись задачи. Всё считается по условию и ответу — никаких
 * запросов. `stmtLength` можно передать отдельно, если полный текст не грузили.
 */
export function taskSignature({ answer, statement_md: statement, stmtLength, hasImage, examPart } = {}) {
  const kind = answerKind(answer);
  const text = statement || '';
  return {
    answerClass: answerClass(kind),
    negative: /^-/.test(normalizeAnswer(answer)),
    table: /(^|\n)\s*\|.*\|/.test(text),
    formula: text.includes('$'),
    figure: hasImage === undefined ? null : !!hasImage,
    length: lengthBucket(stmtLength != null ? ' '.repeat(stmtLength) : text),
    examPart: examPart == null || examPart === '' ? null : String(examPart),
  };
}

/**
 * Годятся ли две задачи друг другу как параллели по структуре.
 * Неизвестные признаки (null, пустой ответ) сравнение не проваливают —
 * молчание данных не повод отбрасывать кандидата.
 *
 * @param {object} a - подпись образца
 * @param {object} b - подпись кандидата
 * @param {object} [o]
 * @param {number} [o.lengthTolerance=1] - на сколько ступеней может отличаться объём условия
 */
export function signaturesCompatible(a, b, { lengthTolerance = 1 } = {}) {
  if (!a || !b) return true;
  if (a.answerClass !== 'empty' && b.answerClass !== 'empty' && a.answerClass !== b.answerClass) return false;
  if (a.negative !== b.negative) return false;
  if (a.table !== b.table) return false;
  if (a.formula !== b.formula) return false;
  if (a.figure !== null && b.figure !== null && a.figure !== b.figure) return false;
  if (a.examPart !== null && b.examPart !== null && a.examPart !== b.examPart) return false;
  const da = LENGTH_ORDER.indexOf(a.length);
  const db = LENGTH_ORDER.indexOf(b.length);
  if (da >= 0 && db >= 0 && Math.abs(da - db) > lengthTolerance) return false;
  return true;
}

// --- фильтры -----------------------------------------------------------------

// Сузить пул до задач, прошедших фильтры каталога (их считает фронт).
export function applyAllowed(rows, allowedIds) {
  if (!allowedIds || allowedIds.length === 0) return rows;
  const allow = new Set(allowedIds);
  return rows.filter((r) => allow.has(r.id));
}

// --- «по образцу»: ползунок → целевой косинус --------------------------------

// Внутри одной темы случайная пара задач даёт ≈0.70, почти-клон ≈0.98 (замер по
// 22k векторов bge-m3). Ползунок линеен, косинус — нет, поэтому позицию ползунка
// переводим в целевой косинус, а не в ранг соседа.
export const SEED_COS_MIN = 0.70;
export const SEED_COS_MAX = 0.98;

export function seedTargetCos(similarity) {
  const s = Math.max(0, Math.min(1, Number(similarity)));
  return SEED_COS_MIN + s * (SEED_COS_MAX - SEED_COS_MIN);
}

// Ближайшие к целевой похожести, отсортированные по убыванию похожести.
export function pickByTargetCos(pool, targetCos, count) {
  return [...pool]
    .sort((a, b) => Math.abs(a.cos - targetCos) - Math.abs(b.cos - targetCos))
    .slice(0, count)
    .sort((a, b) => b.cos - a.cos);
}

// --- параллельные варианты: раздача кандидатов --------------------------------

export function parallelMatch(mode, { sameFamily, sameSubtopic, bothHaveSubtopics, cosine, minCos, maxCos, differentAnswer }) {
  if (mode === 'template' && sameFamily && differentAnswer && (cosine == null || cosine >= minCos)) return { match: 'family' };
  if (cosine == null || cosine < minCos || cosine > maxCos) return null;
  if (mode === 'template') return { match: 'condition', fallback: true };
  if (mode === 'different') {
    if (sameFamily || (bothHaveSubtopics && !sameSubtopic)) return null;
    return sameSubtopic ? { match: 'subtopic' } : { match: 'topic', fallback: true };
  }
  return {};
}

// Структура и ответ важнее совпадения по автоматической разметке банка.
export function parallelTier(candidate) {
  return Number(Boolean(candidate.offSpec)) * 4
    + Number(Boolean(candidate.sameAnswer)) * 2
    + Number(Boolean(candidate.fallback));
}

/**
 * Разложить кандидатов позиций по вариантам.
 *
 * Сначала заполняем позиции совместимыми задачами с другим ответом.
 * Одинаковые ответы и отличия по структуре допускаем по очереди.
 * Если кандидат уже занят, ищем цепочку замен, которая освободит его.
 *
 * @param {Array<Array<{id:string, cos:number, sameAnswer?:boolean}>>} pools - по кандидату на позицию, отсортировано по пригодности
 * @param {number} count - сколько параллелей
 * @param {function} [rnd] - источник случайности (для тестов)
 * @param {Array<Array<object|null>>} [locked] - закреплённые задания на позициях вариантов
 * @returns {{ variants: Array<Array<object|null>>, shortage: Array<{position:number}> }}
 *          variants[v][i] — кандидат или null, если замены не нашлось
 */
export function distributeParallel(pools, count, rnd = Math.random, locked = []) {
  const variants = Array.from({ length: count }, (_, v) =>
    pools.map((_, p) => locked[v]?.[p] ?? null)
  );
  const reserved = new Set(variants.flat().filter(Boolean).map(candidate => candidate.id));
  const window = count * 2 + 2;
  const tierCount = 8;
  const ranked = pools.map((pool) => {
    const tiers = Array.from({ length: tierCount }, () => []);
    for (const candidate of pool) {
      if (!reserved.has(candidate.id)) tiers[parallelTier(candidate)].push(candidate);
    }
    return tiers.map(tier => [...shuffled(tier.slice(0, window), rnd), ...tier.slice(window)]);
  });
  const slots = ranked.flatMap((_, position) =>
    shuffled(variants.flatMap((cells, variant) => cells[position] ? [] : [{ position, variant, pick: null }]), rnd)
  );
  const owners = new Map();

  function assign(slot, pick) {
    if (slot.pick) owners.delete(slot.pick.id);
    slot.pick = pick;
    owners.set(pick.id, slot);
  }

  function fill(slot, tier, seen) {
    const candidates = ranked[slot.position].slice(0, tier + 1).flat();
    const free = candidates.find(candidate => !owners.has(candidate.id) && !seen.has(candidate.id));
    if (free) {
      assign(slot, free);
      return true;
    }
    for (const candidate of candidates) {
      if (seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      const owner = owners.get(candidate.id);
      if (owner !== slot && fill(owner, tier, seen)) {
        assign(slot, candidate);
        return true;
      }
    }
    return false;
  }

  for (let tier = 0; tier < tierCount; tier++) {
    for (const slot of slots) {
      if (!slot.pick) fill(slot, tier, new Set());
    }
  }
  const shortage = [];
  for (const { position, variant, pick } of slots) {
    variants[variant][position] = pick;
    if (!pick) shortage.push({ position: position + 1 });
  }
  return { variants, shortage };
}

// --- «разные сюжеты» ----------------------------------------------------------

/**
 * Жадный MMR (max-min): из пула выбрать count максимально разных задач.
 * Старт — случайный элемент, поэтому перегенерация даёт другой набор.
 * items: [{vec: Float32Array, ...}]; в результат добавляется _cos — похожесть
 * на ближайшего уже выбранного.
 */
export function mmrSelect(items, count, rnd = Math.random) {
  if (items.length === 0) return [];
  const n = Math.min(count, items.length);
  const chosen = new Set([Math.floor(rnd() * items.length)]);
  const first = [...chosen][0];
  const minSim = items.map((it) => cosF32(it.vec, items[first].vec));
  while (chosen.size < n) {
    let best = -1, bestSim = Infinity;
    for (let i = 0; i < items.length; i++) {
      if (chosen.has(i)) continue;
      if (minSim[i] < bestSim) { bestSim = minSim[i]; best = i; }
    }
    if (best < 0) break;
    chosen.add(best);
    const bv = items[best].vec;
    for (let i = 0; i < items.length; i++) {
      const s = cosF32(items[i].vec, bv);
      if (s < minSim[i]) minSim[i] = s;
    }
  }
  return [...chosen].map((i) => ({ ...items[i], _cos: minSim[i] }));
}

/** k-means по векторам (k=count) → медоид каждого непустого кластера. */
export function kmeansMedoids(items, count, rnd = Math.random) {
  const k = Math.min(count, items.length);
  if (k <= 1) return items.slice(0, k);
  const dim = items[0].vec.length;
  const order = items.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, k);
  let centroids = order.map((i) => Float32Array.from(items[i].vec));
  const assign = new Array(items.length).fill(0);
  for (let iter = 0; iter < 10; iter++) {
    let changed = false;
    for (let i = 0; i < items.length; i++) {
      let best = 0, bestSim = -Infinity;
      for (let c = 0; c < k; c++) {
        const s = cosF32(items[i].vec, centroids[c]);
        if (s > bestSim) { bestSim = s; best = c; }
      }
      if (assign[i] !== best) { assign[i] = best; changed = true; }
    }
    if (!changed && iter > 0) break;
    const sums = Array.from({ length: k }, () => new Float64Array(dim));
    const cnts = new Array(k).fill(0);
    for (let i = 0; i < items.length; i++) {
      const c = assign[i]; cnts[c]++;
      const v = items[i].vec;
      for (let j = 0; j < dim; j++) sums[c][j] += v[j];
    }
    centroids = sums.map((s, c) => {
      const out = new Float32Array(dim);
      if (cnts[c] > 0) for (let j = 0; j < dim; j++) out[j] = s[j] / cnts[c];
      return out;
    });
  }
  const medoids = [];
  for (let c = 0; c < k; c++) {
    let best = -1, bestSim = -Infinity;
    for (let i = 0; i < items.length; i++) {
      if (assign[i] !== c) continue;
      const s = cosF32(items[i].vec, centroids[c]);
      if (s > bestSim) { bestSim = s; best = i; }
    }
    if (best >= 0) medoids.push(items[best]);
  }
  return medoids;
}

/** Покрытие параметрических семейств по составу назначенных вариантов. */
export function topicFamilyCoverage(tasks, families, assignedIds) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const assigned = new Set(assignedIds);
  const grouped = new Set();
  const groups = [];
  for (const family of families) {
    const members = [...new Set(family)].filter((id) => byId.get(id)?.indexed);
    if (members.length < 2) continue;
    const used = members.filter((id) => assigned.has(id));
    members.forEach((id) => grouped.add(id));
    const example = members.find((id) => !assigned.has(id)) ?? used[0];
    groups.push({
      id: members[0],
      total: members.length,
      assigned: used.length,
      assigned_examples: used.slice(0, 3).map((id) => byId.get(id).code || id),
      example_id: example,
      example_code: byId.get(example).code,
      example_preview: byId.get(example).preview,
    });
  }
  groups.sort((a, b) => Number(a.assigned > 0) - Number(b.assigned > 0)
    || b.total - a.total || a.id.localeCompare(b.id));
  const indexed = tasks.filter((task) => task.indexed).length;
  return {
    groups,
    total_tasks: tasks.length,
    indexed_tasks: indexed,
    ungrouped_tasks: indexed - grouped.size,
    assigned_tasks: tasks.filter((task) => assigned.has(task.id)).length,
    assigned_without_vector: tasks.filter((task) => assigned.has(task.id) && !task.indexed).length,
    covered_families: groups.filter((group) => group.assigned > 0).length,
  };
}

/** Один кандидат на позицию. Сначала общие задачи, затем члены одного семейства. */
export function compareWorkVariants(base, candidate, familyByTask) {
  const used = new Set();
  const matches = new Map();
  const groupPositions = (keyOf) => {
    const positions = new Map();
    candidate.forEach((id, index) => {
      const key = keyOf(id);
      if (key == null || used.has(index)) return;
      if (!positions.has(key)) positions.set(key, []);
      positions.get(key).push(index);
    });
    return positions;
  };
  for (const kind of ['exact', 'family']) {
    const keyOf = kind === 'exact' ? (id) => id : (id) => familyByTask.get(id);
    const positions = groupPositions(keyOf);
    for (const [i, id] of base.entries()) {
      if (matches.has(i)) continue;
      const j = positions.get(keyOf(id))?.shift();
      if (j == null) continue;
      used.add(j);
      matches.set(i, { base_id: id, candidate_id: candidate[j], base_position: i + 1, candidate_position: j + 1, kind });
    }
  }
  return {
    pairs: [...matches.values()].sort((a, b) => a.base_position - b.base_position),
    unmatched_base: base.filter((_, i) => !matches.has(i)),
    unmatched_candidate: candidate.filter((_, i) => !used.has(i)),
    score: matches.size / (Math.max(base.length, candidate.length) || 1),
  };
}

export function repeatedFamilyErrors(cells, families) {
  const byTask = new Map(cells.map((cell) => [cell.task_id, cell]));
  return families.flatMap((family) => {
    const answered = [...new Set(family)].map((id) => byTask.get(id)).filter(Boolean);
    const errors = answered.filter((cell) => cell.work_indexes.length);
    const repeated = new Set(errors.flatMap((cell) => cell.work_indexes));
    if (repeated.size < 2 || errors.length < 2) return [];
    return [{
      id: family[0], errors, work_count: repeated.size,
      wrong: errors.reduce((sum, cell) => sum + cell.wrong, 0),
      total: answered.reduce((sum, cell) => sum + cell.total, 0),
      practice_ids: family.filter((id) => !byTask.has(id)).slice(0, 3),
    }];
  }).sort((a, b) => b.work_count - a.work_count || b.wrong - a.wrong || a.id.localeCompare(b.id));
}

// --- новизна ------------------------------------------------------------------

/**
 * Доля «свежих» задач набора относительно эталонного набора векторов.
 * vectors / refVectors — Float32Array[]; задачи без вектора считаются неоценёнными.
 */
export function noveltyScore(vectors, refVectors, { dupCos = 0.95, freshCos = 0.85 } = {}) {
  let fresh = 0, dup = 0, scored = 0;
  const sims = [];
  for (const v of vectors) {
    if (!v) { sims.push(null); continue; }
    let maxSim = 0;
    for (const rv of refVectors) { const s = cosF32(v, rv); if (s > maxSim) maxSim = s; }
    scored++;
    if (maxSim < freshCos) fresh++;
    if (maxSim >= dupCos) dup++;
    sims.push(maxSim);
  }
  return { sims, fresh, dup, scored, novelty_pct: scored > 0 ? Math.round((fresh / scored) * 100) : 100 };
}
