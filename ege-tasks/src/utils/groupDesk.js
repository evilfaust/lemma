import dayjs from 'dayjs';
import { lessonStart, lessonStartEnd } from '../components/workspace/lessonTime';
import { decodeValue } from './classJournal';
import { incomingFor, isNextDue } from './homework';

/**
 * Карточка класса (v3.9.617) — чистая логика вкладок «Сейчас», «Уроки» и
 * «Ученики». Сеть — в `components/workspace/group/useGroupDesk.js`.
 */

// «На кого обратить внимание»: с меньших чисел вывод случаен.
export const ABSENT_MIN = 3;        // пропусков без уважительной причины
export const ABSENT_SHARE = 0.25;   // и не меньше такой доли отмеченных уроков
export const LOW_PERCENT = 50;      // средний результат ниже
export const LOW_MIN_WORKS = 2;     // хотя бы по стольким сданным работам

const cancelled = (l) => l.status === 'cancelled';

/**
 * Уроки класса относительно сейчас:
 *   next     — идущий или ближайший (не отменённый);
 *   last     — последний прошедший (не отменённый);
 *   upcoming — впереди, ближайшие сверху;  past — прошли, свежие сверху.
 * Урок, отмеченный проведённым раньше звонка, — уже прошедший.
 */
export function splitLessons(lessons, now = new Date()) {
  const list = [...(lessons || [])].sort((a, b) => lessonStart(a) - lessonStart(b));
  const isPast = (l) => l.status === 'done' || lessonStartEnd(l).end <= now;
  const upcoming = list.filter((l) => !isPast(l));
  const past = list.filter(isPast).reverse();
  return {
    next: upcoming.find((l) => !cancelled(l)) || null,
    last: past.find((l) => !cancelled(l)) || null,
    upcoming,
    past,
  };
}

const items = (l) => (Array.isArray(l?.materials) ? l.materials : []);
export const itemTitle = (m) => m?.title || m?.text || 'Материал';

/** Что задано К уроку: на прошлых уроках «к следующему» + ДЗ самого урока. */
export function homeworkTo(lesson, lessons) {
  if (!lesson) return [];
  return [
    ...incomingFor(lesson, lessons, items).map(({ item }) => item),
    ...items(lesson).filter((m) => m?.role === 'homework' && !isNextDue(m)),
  ];
}

/** Что задано НА уроке к следующему. */
export const homeworkFrom = (lesson) => items(lesson).filter(isNextDue);

/** Материалы самого урока, без домашних заданий. */
export const classItems = (lesson) => items(lesson).filter((m) => m && m.role !== 'homework');

/**
 * Посещаемость: по ученикам и по урокам. Отменённые уроки не считаются;
 * опоздавший — был. marked — уроки, где ученик вообще отмечен.
 */
export function attendanceStats(lessons, rows) {
  const counted = new Set((lessons || []).filter((l) => !cancelled(l)).map((l) => l.id));
  const byStudent = new Map();
  const byLesson = new Map();
  for (const r of rows || []) {
    if (!counted.has(r.lesson) || !r.status) continue;
    if (!byStudent.has(r.student)) byStudent.set(r.student, { marked: 0, present: 0, late: 0, absent: 0, excused: 0 });
    if (!byLesson.has(r.lesson)) byLesson.set(r.lesson, { marked: 0, missing: [] });
    const s = byStudent.get(r.student);
    const l = byLesson.get(r.lesson);
    s.marked += 1;
    l.marked += 1;
    if (r.status === 'absent' || r.status === 'excused') {
      s[r.status] += 1;
      l.missing.push(r.student);
    } else {
      s.present += 1;
      if (r.status === 'late') s.late += 1;
    }
  }
  return { byStudent, byLesson };
}

/** Сколько клеток журнала ждут ученика: «w» (вейтинг) и оценки с точкой (дозачёт). */
export function journalWaits(columns, marks) {
  const open = new Set((columns || []).filter((c) => !c.hidden).map((c) => c.id));
  const out = new Map();
  for (const m of marks || []) {
    if (!open.has(m.col)) continue;
    const v = decodeValue(m.value);
    if (v.wait || v.retake) out.set(m.student, (out.get(m.student) || 0) + 1);
  }
  return out;
}

/**
 * На кого обратить внимание. Причины — словами с числами, а не общий балл:
 * учителю нужно знать, о чём говорить с учеником.
 * → [{ student, reasons: [{ kind, text }] }], сначала те, у кого причин больше.
 */
export function studentsToWatch(students, { attendance = new Map(), performance = new Map(), waits = new Map() } = {}) {
  const rows = [];
  for (const student of students || []) {
    const reasons = [];
    let weight = 0;
    const a = attendance.get(student.id);
    if (a && a.absent >= ABSENT_MIN && a.absent / a.marked >= ABSENT_SHARE) {
      reasons.push({ kind: 'absent', text: `пропуски: ${a.absent} из ${a.marked}` });
      weight += a.absent / a.marked;
    }
    const p = performance.get(student.id);
    if (p && p.finished >= LOW_MIN_WORKS && p.avgPercent < LOW_PERCENT) {
      reasons.push({ kind: 'low', text: `средний ${p.avgPercent}%` });
      weight += 1 - p.avgPercent / 100;
    }
    const w = waits.get(student.id);
    if (w) {
      reasons.push({ kind: 'wait', text: `ждёт в журнале: ${w}` });
      weight += Math.min(w, 10) / 10;
    }
    if (reasons.length) rows.push({ student, reasons, weight });
  }
  return rows
    .sort((x, y) => y.reasons.length - x.reasons.length || y.weight - x.weight
      || String(x.student.name || '').localeCompare(String(y.student.name || ''), 'ru'))
    .map(({ student, reasons }) => ({ student, reasons }));
}

/** Поиск по ленте уроков: тема и названия материалов. */
export function searchLessons(lessons, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return lessons;
  return lessons.filter((l) => [l.title, ...items(l).map((m) => m?.title || m?.text)]
    .some((t) => String(t || '').toLowerCase().includes(q)));
}

// ── Заготовка нового урока ──────────────────────────────────────────────────

const before = (lessons, date) => {
  const end = dayjs(date).endOf('day');
  return (lessons || [])
    .filter((l) => l.date_plan && !cancelled(l) && !dayjs(l.date_plan).isAfter(end))
    .sort((a, b) => new Date(b.date_plan) - new Date(a.date_plan));
};

/** Тема последнего урока класса не позже этого дня. */
export function previousTitle(lessons, date) {
  return (before(lessons, date).find((l) => (l.title || '').trim())?.title || '').trim();
}

/**
 * Обычная пара класса (код `time_slot`): самая частая в этот день недели, а
 * если в этот день класс не занимался — самая частая вообще. При равенстве —
 * та, что была позже. Нет истории — ''.
 */
export function usualSlot(lessons, date) {
  const past = before(lessons, date).filter((l) => l.time_slot);
  const day = dayjs(date).day();
  const same = past.filter((l) => dayjs(l.date_plan).day() === day);
  const counts = new Map();
  for (const l of same.length ? same : past) counts.set(l.time_slot, (counts.get(l.time_slot) || 0) + 1);
  let best = '';
  for (const [slot, n] of counts) if (!best || n > counts.get(best)) best = slot;
  return best;
}
