// Вымышленные данные экрана «Домашние тесты»: даты считаются от настоящего «сейчас».
import { addDays, at, dayKey } from '../../utils/dailyDesk';

export const day = n => addDays(dayKey(Date.now()), n);
export const people = (prefix, names) => names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));

export const series = (id, group, more = {}) => ({ id, group, exam_type: 'base', state: 'active', title: 'Домашние тесты', remediation: true, save_to_library: false,
  tools_enabled: true, tool_settings: { manual: true, attempts: true, credits: true },
  schedule: { weekdays: [1, 2, 3, 4, 5, 6, 7], opens_time: '08:00', deadline_time: '22:00', deadline_days: 1 }, ...more });

export const classes = () => [
  { id: 'b11', name: '11 БАЗА', year: '2026/2027', color: '', grade: 11, open: true, students: people('a', ['Белова Анна', 'Воронцов Илья']), series: [series('s11', 'b11')], last: null },
  { id: 'b10', name: '10 БАЗА', year: '2026/2027', color: '', grade: 10, open: true, students: people('b', ['Громова Софья']), series: [], last: null },
  { id: 'old', name: '9 А', year: '2025/2026', color: '', grade: 9, open: false, students: people('c', ['Котов Артём']), series: [series('s9', 'old')], last: null },
];

/** n — через сколько дней открывается. */
export const test = (id, group, n, more = {}) => ({
  id, pack: '', series: group === 'b11' ? 's11' : `s-${group}`, group, title: '', state: 'published', opens_at: at(day(n), '08:00'), deadline: at(day(n + 1), '22:00'),
  strict_deadline: false, intake_closed: false, purpose: 'regular', recipients: null, revision: 0, variants: 1, tasks: 21,
  assigned: 2, exempt: 0, started: 0, submitted: 0, review: 0, score: 0, max: 0, student: '', losses: [], ...more,
});

export const overview = (tests, more = {}) => ({ server_now: new Date().toISOString(), can_edit: true, classes: classes(), tests, ...more });
