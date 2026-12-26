import dayjs from 'dayjs';
import { lessonStart, lessonStartEnd } from '../components/workspace/lessonTime';
import { blockKindLabel, dayOf, isTopicBlock, missingCells } from './classJournal';
import { currentScore } from './workRemediation';
import { studentWorkTitle } from './studentWorkTitle';

/**
 * «Сегодня» учителя (v3.9.616) — чистая логика трёх вопросов страницы:
 *   «Что сейчас?»          — dayPhase
 *   «Что за мной?»         — unclosedLessons, journalGaps, deskQueue
 *   «Что нового у учеников?» — freshSubmissions
 */

export const DESK_DAYS_BACK = 45;   // незакрытые уроки
export const DESK_DAYS_AHEAD = 28;  // ближайший урок (с запасом на каникулы)
export const JOURNAL_DAYS_BACK = 30;
export const FRESH_DAYS_BACK = 14;

// Урок кончился, до следующего меньше стольких минут — карточка уже про следующий.
const CLOSE_GAP_MIN = 10;

const mine = (l, teacherId) => !l.owner || !teacherId || l.owner === teacherId;
const active = (l) => l.status !== 'done' && l.status !== 'cancelled';
const byStart = (a, b) => lessonStart(a) - lessonStart(b);

/**
 * Что показывать в главной карточке:
 *   live     — урок идёт;
 *   close    — урок кончился, не закрыт, и до следующего есть время;
 *   next     — следующий урок сегодня;
 *   upcoming — на сегодня всё, ближайший урок в другой день;
 *   free     — ближайших уроков нет.
 * → { phase, lesson }
 */
export function dayPhase(lessons, now = new Date(), teacherId = '') {
  const list = (lessons || []).filter(active).sort(byStart);
  const today = list.filter((l) => dayjs(lessonStart(l)).isSame(now, 'day'));
  const live = today.find((l) => {
    const { start, end } = lessonStartEnd(l);
    return start <= now && now < end;
  });
  if (live) return { phase: 'live', lesson: live };

  const next = today.find((l) => lessonStart(l) > now);
  const ended = today.filter((l) => mine(l, teacherId) && lessonStartEnd(l).end <= now).pop();
  if (ended && (!next || lessonStart(next) - now > CLOSE_GAP_MIN * 60000)) {
    return { phase: 'close', lesson: ended };
  }
  if (next) return { phase: 'next', lesson: next };

  const upcoming = list.find((l) => dayjs(lessonStart(l)).isAfter(dayjs(now).endOf('day')));
  return upcoming ? { phase: 'upcoming', lesson: upcoming } : { phase: 'free', lesson: null };
}

/** Мои уроки, которые прошли, а отметки «проведён» или «отменён» нет. Свежие — сверху. */
export function unclosedLessons(lessons, now = new Date(), teacherId = '') {
  return (lessons || [])
    .filter((l) => active(l) && mine(l, teacherId) && lessonStartEnd(l).end <= now)
    .sort((a, b) => byStart(b, a));
}

/**
 * Пустые клетки журнала (правило — `classJournal.missingCells`). Одна строка —
 * один день класса: экзамен отдельно (у него бывает восемь колонок), прочие
 * колонки дня вместе. Тема — лишь группировка колонок, своей строки не даёт.
 * rosters — Map(класс → ученики); класса нет в ней — состав неизвестен, пропускаем.
 * → [{ group, day, block, columns, students: [ученики], everyone }]
 */
export function journalGaps({ columns = [], marks = [], attendance = [], rosters = new Map(), today }) {
  const missing = missingCells({ columns, marks, attendance, studentsOf: (col) => rosters.get(col.group) });
  const rows = new Map();
  for (const col of columns) {
    const day = dayOf(col.date);
    const empty = missing.get(col.id);
    if (!empty || !day || day > today) continue;
    const own = col.expand?.block;
    const block = own && !isTopicBlock(own) ? own : null;
    const key = `${col.group}|${day}|${block?.id || ''}`;
    if (!rows.has(key)) rows.set(key, { group: col.group, day, block, columns: [], ids: new Set() });
    const row = rows.get(key);
    row.columns.push(col);
    empty.forEach((s) => row.ids.add(s.id));
  }
  return [...rows.values()]
    .map(({ ids, ...row }) => {
      const roster = rosters.get(row.group);
      return { ...row, students: roster.filter((s) => ids.has(s.id)), everyone: roster.length > 1 && ids.size === roster.length };
    })
    .sort((x, y) => y.day.localeCompare(x.day));
}

/** Строка о пробеле: что за работа и у кого нет отметки. → { title, who } */
export function gapText({ block, columns, students, everyone }) {
  const names = students.map((s) => s.name || 'без имени');
  const whose = everyone ? 'нет отметок у всего класса'
    : `нет ${columns.length === 1 && names.length === 1 ? 'отметки' : 'отметок'}: ${
      names.length > 2 ? `${names[0]} и ещё ${names.length - 1}` : names.join(', ')}`;
  if (!block) return { title: columns.map((c) => c.title || 'Без названия').join(', '), who: whose };
  const kind = blockKindLabel(block);
  const title = (block.title || '').toLowerCase().includes(kind.toLowerCase()) ? block.title
    : [kind, block.title && `«${block.title}»`].filter(Boolean).join(' ');
  return { title, who: columns.length === 1 ? `«${columns[0].title}» — ${whose}` : whose };
}

/**
 * Единая очередь «За мной». Порядок — от того, что решается на месте и быстро
 * забывается (урок), к тому, что подождёт. Внутри вида порядок источника.
 */
export function deskQueue({ lessons = [], todos = [], stories = 0, attention = [], gaps = [] }) {
  return [
    ...lessons.map((lesson) => ({ key: `lesson:${lesson.id}`, kind: 'lesson', lesson })),
    ...todos.map((todo) => ({ key: `todo:${todo.id}`, kind: 'todo', todo })),
    ...(stories ? [{ key: 'stories', kind: 'stories', count: stories }] : []),
    ...attention.map((session) => ({ key: `session:${session.id}`, kind: 'session', session })),
    ...gaps.map((gap) => ({ key: `gap:${gap.group}:${gap.day}:${gap.block?.id || ''}`, kind: 'journal', gap })),
  ];
}

/**
 * Свёрнутый вид очереди: не больше `perKind` строк каждого вида, иначе десяток
 * незакрытых уроков вытеснил бы со страницы всё остальное.
 */
export function collapseQueue(items, perKind = 3) {
  const seen = {};
  return items.filter((x) => { seen[x.kind] = (seen[x.kind] || 0) + 1; return seen[x.kind] <= perKind; });
}

/** Открытые дела со сроком не позже сегодняшнего дня. */
export function dueTodos(todos, now = new Date()) {
  const end = dayjs(now).endOf('day');
  return (todos || [])
    .filter((t) => !t.done && t.due_date && !dayjs(t.due_date).isAfter(end))
    .sort((a, b) => new Date(a.due_date) - new Date(b.due_date));
}

// Работа целиком, сколько бы выдач у неё ни было: обычно выдача — на ученика.
const sourceKey = (s) => (s.work ? `w:${s.work}` : s.mc_test ? `t:${s.mc_test}` : `s:${s.id}`);
const pct = (a) => (a.total > 0 ? (currentScore(a) / a.total) * 100 : null);

/**
 * Свежие сдачи по работам. attempts — сданные попытки с expand session
 * (+work, mc_test) и student (+teaching_group). Ученик считается один раз,
 * по лучшей попытке.
 * → [{ key, title, groups, students, avg, last, sessionIds, attempts }]
 */
export function freshSubmissions(attempts = []) {
  const rows = new Map();
  for (const a of attempts) {
    const session = a.expand?.session;
    if (!session || !a.submitted_at) continue;
    const key = sourceKey(session);
    if (!rows.has(key)) {
      rows.set(key, {
        key, title: studentWorkTitle(session, 'Работа'), groups: new Map(), best: new Map(),
        last: '', sessionIds: new Set(),
      });
    }
    const row = rows.get(key);
    row.sessionIds.add(session.id);
    if (a.submitted_at > row.last) row.last = a.submitted_at;
    const group = a.expand?.student?.expand?.teaching_group;
    if (group) row.groups.set(group.id, group);
    const who = a.student || (a.student_name || '').trim().toLowerCase() || a.id;
    const prev = row.best.get(who);
    if (!prev || (pct(a) ?? -1) > (pct(prev) ?? -1)) row.best.set(who, a);
  }
  return [...rows.values()].map((row) => {
    const best = [...row.best.values()];
    const scores = best.map(pct).filter((x) => x !== null);
    return {
      key: row.key,
      title: row.title,
      groups: [...row.groups.values()],
      students: best.length,
      avg: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null,
      last: row.last,
      sessionIds: [...row.sessionIds],
      attempts: best,
    };
  }).sort((a, b) => b.last.localeCompare(a.last));
}

/**
 * Самое трудное задание работы: меньше всего верных ответов. Молчим, когда
 * вывод случаен — отвечали меньше трёх или справилась хотя бы половина.
 * answers — attempt_answers (expand task.code); у тренировок ответы лежат в
 * самой попытке, и задание там — номер в варианте («v2-q7» → №7).
 * → { label, correct, total } | null
 */
export function hardestTask(row, answers = []) {
  const ids = new Set(row.attempts.map((a) => a.id));
  const stats = new Map();
  const add = (key, label, ok) => {
    if (!stats.has(key)) stats.set(key, { label, correct: 0, total: 0 });
    const s = stats.get(key);
    s.total += 1;
    if (ok) s.correct += 1;
  };
  for (const x of answers) {
    if (ids.has(x.attempt) && x.expand?.task?.code) add(x.task, x.expand.task.code, x.is_correct);
  }
  for (const a of row.attempts) {
    for (const x of Array.isArray(a.drill_answers) ? a.drill_answers : []) {
      const n = /-q(\d+)$/.exec(x.key || '');
      if (n) add(`q${n[1]}`, `№${n[1]}`, x.correct);
    }
  }
  const hard = [...stats.values()]
    .filter((s) => s.total >= 3 && s.correct / s.total < 0.5)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total);
  return hard[0] || null;
}

export function plural(n, one, few, many) {
  const m10 = n % 10; const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
