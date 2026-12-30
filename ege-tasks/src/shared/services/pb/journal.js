import { pb, withOwner, _logAudit, aiHeaders } from './client.js';
import { getFullListByOr } from './chunked.js';
import { escapeFilter } from '../../utils/escapeFilter';

// Журнал класса (v3.9.236): колонки `journal_columns` и клетки `journal_marks`.
// Доступ — через класс (владелец + со-учителя), см. миграцию 1786500000.
// Логика (разбор ввода, оценки, сводки) — в `utils/classJournal.js`, здесь
// только сеть. Колонки пишутся в аудит, отметки — нет (высокочастотны, как
// посещаемость).

const COLS = 'journal_columns';
const MARKS = 'journal_marks';
const BLOCKS = 'journal_blocks';

export const journalApi = {
  async getJournalColumns(groupId) {
    if (!groupId) return [];
    return pb.collection(COLS).getFullList({
      filter: `group = "${escapeFilter(groupId)}"`,
      sort: 'date,created',
    });
  },

  async createJournalColumn(data) {
    const rec = await pb.collection(COLS).create(withOwner(data));
    _logAudit('create', COLS, rec.id, `Колонка журнала «${rec.title}»`);
    return rec;
  },

  async updateJournalColumn(id, patch) {
    return pb.collection(COLS).update(id, patch);
  },

  // Удаление уносит и все отметки колонки (cascadeDelete).
  async deleteJournalColumn(id) {
    let summary = '';
    try {
      const rec = await pb.collection(COLS).getOne(id, { fields: 'id,title' });
      summary = `Колонка журнала «${rec.title}»`;
    } catch { /* нет — удалим без подписи */ }
    await pb.collection(COLS).delete(id);
    _logAudit('delete', COLS, id, summary);
  },

  // ── Интенсивы (v3.9.241, миграция 1786600000) ───────────────────────────
  // Колонки интенсива — обычные колонки с `block` и `role`; удаление
  // интенсива их не трогает (связь не каскадная, ссылку PocketBase очищает).

  async getJournalBlocks(groupId) {
    if (!groupId) return [];
    return pb.collection(BLOCKS).getFullList({
      filter: `group = "${escapeFilter(groupId)}"`,
      sort: 'date_from,created',
    });
  },

  async createJournalBlock(data) {
    const rec = await pb.collection(BLOCKS).create(withOwner({ kind: 'intensive', ...data }));
    _logAudit('create', BLOCKS, rec.id, `Интенсив в журнале «${rec.title}»`);
    return rec;
  },

  async updateJournalBlock(id, patch) {
    return pb.collection(BLOCKS).update(id, patch);
  },

  async deleteJournalBlock(id) {
    let summary = '';
    try {
      const rec = await pb.collection(BLOCKS).getOne(id, { fields: 'id,title' });
      summary = `Интенсив в журнале «${rec.title}»`;
    } catch { /* нет — удалим без подписи */ }
    await pb.collection(BLOCKS).delete(id);
    _logAudit('delete', BLOCKS, id, summary);
  },

  // ── Рейтинг экзамена (v3.9.618, миграция 1796700000) ────────────────────
  // Экзамены разных классов с одним `rating.key` — один рейтинг. Чужой класс
  // правила PocketBase не отдают: его экзамена в ответе просто нет, и экран
  // говорит об этом сам (`missingClasses`).
  // → [{ block, group, columns, marks }]
  async getLinkedExams(keys = [], exceptGroupId = '') {
    const blocks = (await getFullListByOr(BLOCKS, 'rating.key', keys.filter(Boolean), {
      expand: 'group', requestKey: null,
    })).filter((b) => b.group !== exceptGroupId);
    if (!blocks.length) return [];
    const columns = await getFullListByOr(COLS, 'block', blocks.map((b) => b.id), {
      sort: 'date,created', requestKey: null,
    });
    const marks = await getFullListByOr(MARKS, 'col', columns.map((c) => c.id), { requestKey: null });
    const blockOf = new Map(columns.map((c) => [c.id, c.block]));
    return blocks.map(({ expand, ...block }) => ({
      block,
      group: expand?.group || { id: block.group, name: '' },
      columns: columns.filter((c) => c.block === block.id),
      marks: marks.filter((m) => blockOf.get(m.col) === block.id),
    }));
  },

  async saveJournalTopic(group, topic, { title, members }) {
    const response = await pb.send('/api/lemma/journal-topics', {
      method: 'POST', requestKey: null,
      body: { action: 'save', group, id: topic?.id, updated: topic?.updated, title, members },
    });
    _logAudit(topic ? 'update' : 'create', BLOCKS, response.topic.id, `Тема в журнале «${response.topic.title}»`);
    return response;
  },

  async dissolveJournalTopic(group, topic) {
    const response = await pb.send('/api/lemma/journal-topics', {
      method: 'POST', requestKey: null,
      body: { action: 'dissolve', group, id: topic.id, updated: topic.updated },
    });
    _logAudit('delete', BLOCKS, topic.id, `Тема в журнале «${topic.title}»`);
    return response;
  },

  // ── Обратная связь по интенсиву (v3.9.243) ──────────────────────────────
  // Черновик пишет LLM на pdf-service (/intensive-feedback). В запросе НЕТ
  // имён: data собирает `utils/intensiveFeedback.buildFeedbackData`, ответ
  // приходит с токеном {ИМЯ}. В БД ничего не пишется — сохраняет учитель.
  async generateIntensiveFeedback({ data, examples = '' }) {
    const base = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
    const res = await fetch(`${base}/intensive-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...aiHeaders() },
      body: JSON.stringify({ student: data, examples }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      let msg = `Сервис ответил ${res.status}`;
      if (res.status === 404) msg = 'Черновики обратной связи ещё не установлены на сервере';
      try { msg = (await res.json()).error || msg; } catch { /* не-JSON */ }
      throw new Error(msg);
    }
    return res.json();
  },

  // Образцы стиля обратной связи — в своей записи учителя (правило teachers
  // разрешает править свою запись).
  async saveFeedbackExamples(teacherId, text) {
    return pb.collection('teachers').update(teacherId, { feedback_examples: String(text || '') });
  },

  // Все отметки класса одним запросом — фильтр по пути relation, сколько бы
  // колонок ни было.
  async getJournalMarks(groupId) {
    if (!groupId) return [];
    return pb.collection(MARKS).getFullList({
      filter: `col.group = "${escapeFilter(groupId)}"`,
    });
  },

  /**
   * Записать клетку целиком: { colId, studentId, value, comment }.
   * existingId — известная запись клетки; пустые value и comment = удалить
   * запись. Возвращает запись или null.
   */
  async saveJournalMark({ colId, studentId, value = '', comment = '' }, existingId = null) {
    const empty = !value && !comment;
    if (existingId) {
      try {
        if (empty) {
          await pb.collection(MARKS).delete(existingId);
          return null;
        }
        return await pb.collection(MARKS).update(existingId, { value, comment });
      } catch (e) {
        // Клетку тем временем очистили (второй учитель, другая вкладка):
        // записи нет — пишем заново, повторять запрос к ней бесполезно.
        // Но 404 — это и «нет прав»: очистку, которой не было, за успех не выдаём.
        if (e?.status !== 404) throw e;
        if (empty && await pb.collection(MARKS).getOne(existingId).then(() => true, () => false)) throw e;
      }
    }
    if (empty) return null;
    try {
      return await pb.collection(MARKS).create(withOwner({ col: colId, student: studentId, value, comment }));
    } catch (e) {
      // Клетку уже успели создать (вторая вкладка, быстрый повторный ввод) —
      // уникальный индекс (col, student) отказал, дописываем в существующую.
      if (e?.status === 400) {
        const found = await pb.collection(MARKS).getFirstListItem(
          `col = "${escapeFilter(colId)}" && student = "${escapeFilter(studentId)}"`,
        ).catch(() => null);
        if (found) return pb.collection(MARKS).update(found.id, { value, comment });
      }
      throw e;
    }
  },

  /**
   * Попытки учеников класса за учебный год — источник онлайн-колонок.
   * window — `yearWindow(group.year)`; без него — за всё время.
   */
  async getJournalAttempts(studentIds = [], window = null) {
    const extraFilter = window
      ? `created >= "${window.from}" && created < "${window.to}"`
      : '';
    return getFullListByOr('attempts', 'student', studentIds, {
      expand: 'session,session.work,session.mc_test,session.trig_mc_test',
      sort: '-created',
    }, { extraFilter });
  },

  // Сроки выдач работ, которые учитель завёл в журнал сам (по ним ещё может
  // не быть попыток). Чья выдача — по записи не узнать, поэтому срок берём,
  // только если он у всех выдач года один: чужой срок сделал бы должниками
  // весь класс. window — `yearWindow(group.year)`. → Map<'w:<workId>', срок>
  async getJournalWorkDeadlines(workIds = [], sessionIds = [], window = null) {
    const map = new Map();
    if (workIds.length) {
      const sessions = await getFullListByOr('work_sessions', 'work', workIds, {
        fields: 'id,work,deadline',
      }, { extraFilter: window ? `created >= "${window.from}" && created < "${window.to}"` : '' });
      const byWork = new Map();
      for (const s of sessions) {
        if (!byWork.has(s.work)) byWork.set(s.work, new Set());
        byWork.get(s.work).add(s.deadline || '');
      }
      for (const [work, deadlines] of byWork) {
        const [deadline] = deadlines;
        if (deadlines.size === 1 && deadline) map.set(`w:${work}`, deadline);
      }
    }
    // Тест без работы (v3.9.299) — колонка по выдаче, срок — её собственный
    if (sessionIds.length) {
      const sessions = await getFullListByOr('work_sessions', 'id', sessionIds, {
        fields: 'id,deadline',
      });
      for (const s of sessions) if (s.deadline) map.set(`s:${s.id}`, s.deadline);
    }
    return map;
  },

  // ── Урок календаря ↔ колонка (v3.9.239) ──────────────────────────────────

  // Уроки класса за учебный год — для выбора урока колонки. Свой запрос, а не
  // getLessons: тот оставляет «мои и со-ведомые» даже суперадмину, а журналу
  // класса нужны все уроки класса (доступ и так режут правила PocketBase).
  async getJournalLessons(groupId, window = null) {
    if (!groupId) return [];
    const parts = [`group = "${escapeFilter(groupId)}"`];
    if (window) parts.push(`date_plan >= "${window.from}" && date_plan < "${window.to}"`);
    return pb.collection('lessons').getFullList({
      filter: parts.join(' && '),
      sort: 'date_plan',
      fields: 'id,title,date_plan,date_fact,time_slot,status,group,materials',
    });
  },

  // Посещаемость уроков, к которым привязаны колонки, — источник «н».
  async getJournalAttendance(lessonIds = []) {
    if (!lessonIds.length) return [];
    return getFullListByOr('lesson_attendance', 'lesson', lessonIds, {
      fields: 'id,lesson,student,status',
    });
  },

  // Колонки журнала, привязанные к уроку, — блок «Журнал» в карточке урока.
  async getJournalColumnsByLesson(lessonId) {
    if (!lessonId) return [];
    return pb.collection(COLS).getFullList({
      filter: `lesson = "${escapeFilter(lessonId)}"`,
      sort: 'created',
      fields: 'id,title,group,scale,max_score,source,hidden',
    });
  },

  // Лист генератора для колонки «В журнал» — без снимка заданий (tasks_data
  // весит до 4 МБ), только то, из чего строится колонка.
  async getJournalSheet(id) {
    return pb.collection('generator_sheets').getOne(id, {
      fields: 'id,title,generator,kind,questions_count,variants_count',
    });
  },

  // Все классы, где ученик числился или получал отметки, — для вкладки «Журнал»
  // на его странице. Сбой не глотаем: «классов нет» и «не прочиталось» —
  // разные вещи. Какие из них открыты учителю, решает `getTeachingGroups`.
  async getStudentJournalGroupIds(studentId) {
    const mine = `student = "${escapeFilter(studentId)}"`;
    const [memberships, courses, marks] = await Promise.all([
      pb.collection('group_memberships').getFullList({ filter: mine, fields: 'id,group' }),
      pb.collection('course_members').getFullList({ filter: mine, fields: 'id,course' }),
      pb.collection(MARKS).getFullList({ filter: mine, expand: 'col', fields: 'id,expand.col.group' }),
    ]);
    return [...new Set([
      ...memberships.map((m) => m.group),
      ...courses.map((m) => m.course),
      ...marks.map((m) => m.expand?.col?.group),
    ].filter(Boolean))];
  },

  // Ученики по id — выбывшие из класса, у которых в журнале остались отметки.
  async getJournalStudentsByIds(ids = []) {
    if (!ids.length) return [];
    return getFullListByOr('students', 'id', ids, {
      fields: 'id,name,username,external,status,teaching_group',
    });
  },
};
