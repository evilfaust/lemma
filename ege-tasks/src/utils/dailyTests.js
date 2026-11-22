import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import 'dayjs/locale/ru';

dayjs.extend(utc);
export const dailyMoscow = value => dayjs(value).utcOffset(180).locale('ru');
export const dailyDate = value => value ? dailyMoscow(value).format('DD.MM HH:mm') : '—';
export const dailyError = error => error?.response?.message || error?.message || 'Не удалось загрузить домашние тесты';

export const DAILY_LABELS = {
  draft: 'Черновик', scheduled: 'Запланирован', available: 'Доступен', started: 'Начат',
  overdue: 'Просрочен', closed: 'Не сдан · приём закрыт', submitted: 'Сдан вовремя',
  submitted_late: 'Сдан с опозданием', awaiting_review: 'Ожидает проверки', exempt: 'Освобождён', cancelled: 'Отменён',
};

export function dailyStatus(test, assignment, now = Date.now()) {
  if (test.state === 'cancelled' || test.availability === 'cancelled') return 'cancelled';
  if (assignment?.exempt) return 'exempt';
  if (test.state === 'draft') return 'draft';
  if (assignment?.state === 'submitted') {
    if (assignment.grading_state === 'awaiting_review') return 'awaiting_review';
    const due = assignment.deadline || test.deadline;
    return due && Date.parse(assignment.submitted_at) > Date.parse(due) ? 'submitted_late' : 'submitted';
  }
  if (Date.parse(test.opens_at) > now) return 'scheduled';
  const due = Date.parse(assignment?.deadline || test.deadline);
  if (test.intake_closed || (test.strict_deadline && now >= due) || test.availability === 'closed') return 'closed';
  if (now >= due) return 'overdue';
  return assignment?.state === 'started' ? 'started' : 'available';
}

export function dailySummary(tests, assignments, now = Date.now()) {
  const byId = new Map(tests.map(test => [test.id, test]));
  const result = { required: 0, submitted: 0, overdue: 0, scheduled: 0, due: 0, onTime: 0, average: null };
  const scores = [];
  for (const assignment of assignments) {
    const test = byId.get(assignment.test);
    if (!test) continue;
    const status = dailyStatus(test, assignment, now);
    if (['draft', 'cancelled', 'exempt'].includes(status)) continue;
    if (status === 'scheduled') { result.scheduled++; continue; }
    result.required++;
    const due = Date.parse(assignment.deadline || test.deadline) <= now;
    if (due) result.due++;
    if (assignment.state === 'submitted') {
      result.submitted++;
      if (due && Date.parse(assignment.submitted_at) <= Date.parse(assignment.deadline || test.deadline)) result.onTime++;
      if (assignment.grading_state === 'graded' && assignment.max_score > 0) scores.push(assignment.score / assignment.max_score * 100);
    } else if (due) result.overdue++;
  }
  if (scores.length) result.average = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  return result;
}

export function dailyWeekSlots(monday, schedule = {}) {
  const start = dailyMoscow(`${monday}T00:00:00+03:00`);
  if (!start.isValid() || start.day() !== 1) throw new Error('Выберите понедельник недели');
  return (schedule.weekdays || [1, 3, 5]).map(day => {
    const opensDay = start.add(day - 1, 'day');
    const dueDay = opensDay.add(schedule.deadline_days ?? 1, 'day');
    return {
      opens_at: `${opensDay.format('YYYY-MM-DD')}T${schedule.opens_time || '08:00'}:00+03:00`,
      deadline: `${dueDay.format('YYYY-MM-DD')}T${schedule.deadline_time || '22:00'}:00+03:00`,
    };
  });
}

export function dailyRecordId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('').slice(0, 15);
}
