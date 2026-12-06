import { pb, _logAudit, aiHeaders, authHeaders } from './client.js';
import { getFullListByOr } from './chunked.js';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';

async function postVectorAnalysis(path, body, signal) {
  const base = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
  const timeout = AbortSignal.timeout(20000);
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Не удалось выполнить анализ');
  }
  return res.json();
}

export const extrasApi = {
  // Прямой экспорт хелпера для случаев, когда нужно залогировать кастомное
  // действие из компонента (редко; обычно логируется автоматически).
  logAudit: _logAudit,

  // ── Audit log: чтение (только superadmin) ───────────────────────────────
  async getAuditLog({ page = 1, perPage = 50, filter = '' } = {}) {
    try {
      return await pb.collection('audit_log').getList(page, perPage, {
        sort: '-created',
        filter,
      });
    } catch (error) {
      console.error('Error fetching audit log:', error);
      throw error;
    }
  },

  // ── Векторный дедуп (B2) ─────────────────────────────────────────────────
  // Кластеры считаются pdf-service'ом (sqlite-vec), помечаются в task_families.

  // Получить дедуп-кластеры на ревью с pdf-service.
  async getDuplicateClusters({ type = 'exact_dup', page = 1, perPage = 20 } = {}) {
    const base = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
    const res = await fetch(`${base}/duplicates?type=${type}&page=${page}&perPage=${perPage}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Сервис дублей ответил ${res.status}`);
    return res.json();
  },

  getTopicCoverage(topicId, assignedTaskIds, { signal } = {}) {
    return postVectorAnalysis('/tasks/coverage', { topic_id: topicId, assigned_task_ids: assignedTaskIds }, signal);
  },

  getRepeatedErrors(cells, { topicId, minWrong, signal } = {}) {
    return postVectorAnalysis('/tasks/repeated-errors', {
      cells, topic_id: topicId || undefined, min_wrong: minWrong,
    }, signal);
  },

  getTopicAudit(topicId, offset, { subtopicId, kind, signal } = {}) {
    return postVectorAnalysis('/tasks/topic-audit', {
      topic_id: topicId, offset, subtopic_id: subtopicId, kind,
    }, signal);
  },

  findRelatedWorks(base, candidates, signal) {
    return postVectorAnalysis('/works/related', { base, candidates }, signal);
  },

  // Пометить кластер как dedup_cluster: создать task_families + members.
  // members: [{ id, similarity? }]. Задачи НЕ удаляются — только помечаются.
  async markDedupCluster(members, label = '') {
    const family = await pb.collection('task_families').create({
      type: 'dedup_cluster',
      label: label.slice(0, 200),
    });
    for (const m of members) {
      try {
        await pb.collection('task_family_members').create({
          family: family.id,
          task: m.id,
          ...(m.similarity != null ? { similarity: m.similarity } : {}),
        });
      } catch (e) {
        console.debug('[dedup] member skip:', e?.message);
      }
    }
    _logAudit('create', 'task_families', family.id, `dedup ${members.length} задач: ${label}`.slice(0, 500));
    return family;
  },

  // Пометить кластер как «не дубли» (просмотрено) — больше не в очереди ревью.
  async markNotDuplicate(members, label = '') {
    const family = await pb.collection('task_families').create({
      type: 'reviewed_not_dup',
      label: label.slice(0, 200),
    });
    for (const m of members) {
      try {
        await pb.collection('task_family_members').create({ family: family.id, task: m.id });
      } catch (e) { console.debug('[not-dup] member skip:', e?.message); }
    }
    _logAudit('create', 'task_families', family.id, `not_dup ${members.length} задач`.slice(0, 500));
    return family;
  },

  // Сохранить семейство вариантов (A4): образец + параллели.
  // base: [{task_id}]; parallels: [[{task_id, cos?}], ...].
  async markVariantFamily(base, parallels, label = '') {
    const family = await pb.collection('task_families').create({
      type: 'variant_family',
      label: label.slice(0, 200),
    });
    // Семейство из 5 параллелей по 20 задач — это 120 записей. Последовательный
    // цикл держал модалку сохранения полминуты; шлём пачками по 8.
    const members = [
      ...[...new Set(base.map(m => m.task_id || m.id))].map(task => ({ task, role: 'base' })),
      ...parallels.flatMap((variant, vi) => variant.map(m => ({
        task: m.task_id || m.id, role: `parallel_${vi + 1}`,
        ...(m.cos != null ? { similarity: m.cos } : {}),
      }))),
    ];
    const CHUNK = 8;
    try {
      for (let i = 0; i < members.length; i += CHUNK) {
        const results = await Promise.allSettled(members.slice(i, i + CHUNK).map(member =>
          pb.collection('task_family_members').create({ family: family.id, ...member })
        ));
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
      }
    } catch (error) {
      try { await pb.collection('task_families').delete(family.id); }
      catch (cleanupError) { console.error('Error rolling back variant family:', cleanupError); }
      throw error;
    }
    _logAudit('create', 'task_families', family.id, `variant_family ${members.length} задач: ${label}`.slice(0, 500));
    return family;
  },

  // Семейства параллелей (A4), в которые уже входят эти задачи. Нужно, чтобы
  // повторный подбор по той же работе не выдавал те же самые параллели и чтобы
  // учитель видел: для этого набора семейство уже создавалось.
  // Возвращает [{ id, label, created, taskIds }] — задачи всех участников семейств.
  async getVariantFamiliesByTasks(taskIds = []) {
    if (!taskIds.length) return [];
    try {
      const mine = await getFullListByOr('task_family_members', 'task', taskIds, {
        fields: 'id,family,task,expand.family.type,expand.family.label,expand.family.created', expand: 'family',
      });
      const familyIds = [...new Set(
        mine.filter((m) => m.expand?.family?.type === 'variant_family').map((m) => m.family)
      )];
      if (!familyIds.length) return [];

      const members = await getFullListByOr('task_family_members', 'family', familyIds, {
        fields: 'id,family,task,role',
      });
      const byFamily = new Map();
      for (const m of members) {
        if (!byFamily.has(m.family)) byFamily.set(m.family, []);
        byFamily.get(m.family).push(m.task);
      }
      const meta = new Map(
        mine.filter((m) => m.expand?.family).map((m) => [m.family, m.expand.family])
      );
      return familyIds.map((id) => ({
        id,
        label: meta.get(id)?.label || '',
        created: meta.get(id)?.created || null,
        taskIds: byFamily.get(id) || [],
      }));
    } catch (error) {
      console.error('Error fetching variant families:', error);
      throw error;
    }
  },

  // Отклонённая параллель: учитель заменил подобранную задачу вручную — значит
  // пара «образец → эта задача» плохая. Храним как крошечное семейство, чтобы
  // следующий подбор её не предлагал. Требует значения 'rejected_parallel'
  // в task_families.type (миграция 1784000000).
  async markRejectedParallel(baseTaskId, rejectedTaskId) {
    if (!baseTaskId || !rejectedTaskId) return null;
    try {
      const family = await pb.collection('task_families').create({
        type: 'rejected_parallel',
        label: 'отклонено вручную',
      });
      await pb.collection('task_family_members').create({ family: family.id, task: baseTaskId, role: 'base' });
      await pb.collection('task_family_members').create({ family: family.id, task: rejectedTaskId, role: 'rejected' });
      return family;
    } catch (error) {
      // Пока миграция не применена на сервере — молча пропускаем: подбор
      // работает и без памяти об отклонениях.
      console.debug('[rejected-parallel] skip:', error?.message);
      return null;
    }
  },

  // Отклонённые ранее пары для набора задач: { [baseTaskId]: [taskId, ...] }.
  async getRejectedParallels(baseTaskIds = []) {
    if (!baseTaskIds.length) return {};
    try {
      const mine = await getFullListByOr('task_family_members', 'task', baseTaskIds, {
        fields: 'id,family,task,role,expand.family.type', expand: 'family',
      });
      const familyIds = mine
        .filter((m) => m.role === 'base' && m.expand?.family?.type === 'rejected_parallel')
        .map((m) => m.family);
      if (!familyIds.length) return {};

      const members = await getFullListByOr('task_family_members', 'family', [...new Set(familyIds)], {
        fields: 'id,family,task,role',
      });
      const baseOf = new Map();
      const rejectedOf = new Map();
      for (const m of members) {
        if (m.role === 'base') baseOf.set(m.family, m.task);
        else if (m.role === 'rejected') {
          if (!rejectedOf.has(m.family)) rejectedOf.set(m.family, []);
          rejectedOf.get(m.family).push(m.task);
        }
      }
      const out = {};
      for (const [family, base] of baseOf) {
        const rejected = rejectedOf.get(family) || [];
        if (!rejected.length) continue;
        out[base] = [...new Set([...(out[base] || []), ...rejected])];
      }
      return out;
    } catch (error) {
      console.error('Error fetching rejected parallels:', error);
      throw error;
    }
  },

  // ── Сканирование бумажных бланков ответов №1 (v3.9.116) ────────────────
  // Фото заполненного бланка → pdf-service /scan-blank (vision-LLM) →
  // { fields: {"1": "17", ...}, replacements, uncertain, model }. Замены уже
  // применены. `slot` — какое это прочтение: сервер отдаёт разные прочтения
  // разным моделям (v3.9.396). Результат обязательно проходит верификацию
  // учителем перед записью.
  async scanBlank({ imageBase64, tasksCount, slot = 0 }) {
    const base = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
    const res = await fetch(`${base}/scan-blank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...aiHeaders() },
      body: JSON.stringify({ image: imageBase64, tasks_count: tasksCount, slot }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      let msg = `Сервис распознавания ответил ${res.status}`;
      try { msg = (await res.json()).error || msg; } catch { /* не-JSON */ }
      throw new Error(msg);
    }
    return res.json();
  },

  // Скриншот списка задач «Решу» → pdf-service /scan-task-list (vision-LLM) →
  // { items: [{ id, type }] } по порядку. Список обязательно показывается
  // учителю текстом до поиска задач — модель могла ошибиться в цифре.
  async scanTaskList({ imageBase64 }) {
    const base = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
    const res = await fetch(`${base}/scan-task-list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...aiHeaders() },
      body: JSON.stringify({ image: imageBase64 }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      let msg = `Сервис распознавания ответил ${res.status}`;
      if (res.status === 404) msg = 'Распознавание скриншотов ещё не установлено на сервере';
      try { msg = (await res.json()).error || msg; } catch { /* не-JSON */ }
      throw new Error(msg);
    }
    return res.json();
  },
};
