/**
 * «Успеваемость» в карточке класса (v3.9.582): сводка по ученикам состава за
 * учебный год класса и работы, по которым строится тепловая карта ошибок.
 *
 * Чистые функции — без сети, под тестом `groupPerformance.test.js`.
 */
import { currentAcademicYear, parseAcademicYear } from './academicYear';

const FINISHED = new Set(['submitted', 'corrected']);

/**
 * Окно учебного года — как у журнала класса: с 1 августа по 1 августа.
 * Класс без года — текущий год.
 */
export function performanceWindow(year) {
  const start = parseAcademicYear(year || currentAcademicYear());
  if (!start) return null;
  return { since: `${start}-08-01 00:00:00.000Z`, until: `${start + 1}-08-01 00:00:00.000Z` };
}

const percent = (score, total) => (total ? Math.round((score / total) * 100) : 0);

/** Работа (или тест без работы), к которой относится попытка. */
export function attemptSource(attempt) {
  const session = attempt?.expand?.session;
  const work = session?.expand?.work;
  if (session?.work || work?.id) {
    return { kind: 'work', id: session?.work || work.id, title: work?.title || '' };
  }
  const test = session?.expand?.mc_test;
  if (session?.mc_test || test?.id) {
    return { kind: 'mc', id: session?.mc_test || test.id, title: test?.title || '' };
  }
  return null;
}

/**
 * Строки по ученикам состава + итог класса.
 *
 * Средний ученика — доля верных по сданным попыткам (как в списке «Ученики»);
 * средний класса — по ученикам с аккаунтом, у кого есть сданные попытки
 * (вписанные вручную онлайн не решают).
 */
export function summarizeGroupPerformance(students = [], attempts = []) {
  const byStudent = new Map();
  for (const a of attempts) {
    if (!a?.student) continue;
    if (!byStudent.has(a.student)) byStudent.set(a.student, []);
    byStudent.get(a.student).push(a);
  }
  const rows = students.map((s) => {
    const own = (byStudent.get(s.id) || [])
      .slice()
      .sort((x, y) => new Date(y.submitted_at || y.created) - new Date(x.submitted_at || x.created));
    const finished = own.filter((a) => FINISHED.has(a.status));
    const score = finished.reduce((sum, a) => sum + (a.score || 0), 0);
    const total = finished.reduce((sum, a) => sum + (a.total || 0), 0);
    const last = finished[0] || null;
    return {
      key: s.id,
      id: s.id,
      name: s.name || s.username || '—',
      external: !!s.external,
      started: own.length,
      finished: finished.length,
      avgPercent: percent(score, total),
      lastAt: last ? (last.submitted_at || last.created) : null,
      lastTitle: last ? (attemptSource(last)?.title || '') : '',
    };
  });
  const withResults = rows.filter((r) => !r.external && r.finished > 0);
  const classAvg = withResults.length
    ? Math.round(withResults.reduce((sum, r) => sum + r.avgPercent, 0) / withResults.length)
    : null;
  return {
    rows,
    classAvg,
    finishedTotal: rows.reduce((sum, r) => sum + r.finished, 0),
    withoutAttempts: rows.filter((r) => !r.external && r.finished === 0).length,
  };
}

/**
 * Работы класса для тепловой карты: только работы (у тестов без работы тем
 * нет), по сданным попыткам, свежие сверху. `limit` — сколько выбрать заранее.
 */
export function groupWorks(attempts = [], { limit = Infinity } = {}) {
  const works = new Map();
  for (const a of attempts) {
    if (!FINISHED.has(a?.status)) continue;
    const src = attemptSource(a);
    if (!src || src.kind !== 'work') continue;
    const at = a.submitted_at || a.created || '';
    const prev = works.get(src.id);
    if (prev) {
      prev.attempts += 1;
      if (at > prev.lastAt) prev.lastAt = at;
      if (!prev.title && src.title) prev.title = src.title;
    } else {
      works.set(src.id, { id: src.id, title: src.title, attempts: 1, lastAt: at });
    }
  }
  return [...works.values()]
    .sort((x, y) => (y.lastAt > x.lastAt ? 1 : y.lastAt < x.lastAt ? -1 : 0))
    .slice(0, limit);
}
