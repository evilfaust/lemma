// Запуск слияния дублей задач по плану (окно bank/TaskMergeRunner).
// План — JSON-массив групп [{ winner, losers: [...], force? }], его готовит отчёт по
// дублям (output/task-duplicates-*/merge-groups-auto.json). Сервер — хук
// /api/tasks/merge, который всё равно перепроверяет каждую группу.

const ID_RE = /^[a-z0-9]{15}$/;

export const MERGE_BATCH_SIZE = 25;

export const MERGE_CODE_LABELS = {
  ok: 'слиты',
  conflict: 'две копии в одной работе или попытке',
  image_ref: 'картинка копии нужна в другом месте',
  image_lost: 'картинка условия есть только у копии',
  not_found: 'задачи уже нет (слита раньше?)',
  mismatch: 'текст или ответ отличается',
  topic: 'копии в разных темах',
  residue: 'остались ссылки на копию',
  bad_request: 'ошибка в плане',
  error: 'ошибка сервера',
};

/** Разобрать файл плана. Бросает Error с понятным текстом. */
export function parseMergePlan(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Файл не читается как JSON'); }
  if (!Array.isArray(data)) throw new Error('Ожидается список групп');
  const seen = new Set();
  return data.map((g, i) => {
    const winner = String(g?.winner || '');
    const losers = Array.isArray(g?.losers) ? g.losers.map(String) : [];
    if (!ID_RE.test(winner) || !losers.length || losers.some((id) => !ID_RE.test(id))) {
      throw new Error(`Группа ${i + 1}: нужны id остающейся задачи и копий`);
    }
    for (const id of [winner, ...losers]) {
      if (seen.has(id)) throw new Error(`Задача ${id} встречается в плане дважды`);
      seen.add(id);
    }
    // force: слить, хотя у копий разные темы или текст (группы «нужен взгляд»,
    // решение учителя). Без флага хук такие группы отклоняет.
    return g.force === true ? { winner, losers, force: true } : { winner, losers };
  });
}

export function chunkGroups(groups, size = MERGE_BATCH_SIZE) {
  const out = [];
  for (let i = 0; i < groups.length; i += size) out.push(groups.slice(i, i + size));
  return out;
}

export function planStats(groups) {
  return { groups: groups.length, losers: groups.reduce((n, g) => n + g.losers.length, 0) };
}

/** Сводка результатов: по кодам, сколько копий слито, что перенесено. */
export function summarizeMerge(results) {
  const byCode = {};
  const moved = {};
  let losers = 0;
  let filled = 0;
  for (const r of results) {
    const code = r.ok ? 'ok' : (r.code || 'error');
    byCode[code] = (byCode[code] || 0) + 1;
    if (!r.ok) continue;
    losers += r.losers.length;
    if (r.filled?.length) filled += 1;
    for (const [k, v] of Object.entries(r.moved || {})) moved[k] = (moved[k] || 0) + v;
  }
  return { byCode, losers, filled, moved, failed: results.filter((r) => !r.ok) };
}

/** Короткое описание причины отказа группы для таблицы. */
export function failureText(r) {
  const label = MERGE_CODE_LABELS[r.code] || r.code;
  const d = r.details || {};
  if (r.code === 'conflict' && d.records?.length) {
    return `${label}: ${d.records.map((x) => `${x.collection} ${x.id}`).join(', ')}`;
  }
  if (r.code === 'image_ref' && d.refs?.length) {
    return `${label}: ${d.refs.map((x) => `${x.collection}.${x.field}`).join(', ')}`;
  }
  return label;
}
