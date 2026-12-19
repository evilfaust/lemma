/**
 * Список «Ученики» (бывший «Прогресс учеников», v3.9.582): кто виден в
 * выбранном учебном году, по каким классам разложен, поиск.
 *
 * Чистые функции — без сети, под тестом `studentRoster.test.js`.
 */
import { collectAcademicYears, currentAcademicYear } from './academicYear';

/** Значение выбора «Все годы». */
export const ALL_YEARS = '';

const isActive = (student) => !student?.status || student.status === 'active';

/**
 * Годы для выбора: из групп учителя + текущий, новые сверху.
 */
export function rosterYears(groups = [], currentYear = currentAcademicYear()) {
  return collectAcademicYears([...groups.map((g) => g?.year).filter(Boolean), currentYear]);
}

/**
 * Год по умолчанию: текущий, если в нём есть хоть одна группа; иначе «Все
 * годы» — учитель, который не переводил классы на новый год, не должен
 * увидеть пустой список.
 */
export function defaultRosterYear(groups = [], currentYear = currentAcademicYear()) {
  return groups.some((g) => g?.year === currentYear) ? currentYear : ALL_YEARS;
}

/**
 * Классы ученика в учебном году `year`: { [studentId]: groupId[] } (основная
 * группа — первой). Ученика нет в ответе — в этом году он не показывается.
 *
 * - членства этого года любого статуса (переведённые и выпущенные тоже
 *   учились здесь в этом году);
 * - указатель `teaching_group`, если его группа этого года (группа без года
 *   считается текущим годом — как в журнале);
 * - учащийся совсем без группы виден в текущем году в «Без группы»: только
 *   что зарегистрировавшийся не должен потеряться (выпускник без группы —
 *   в своём году и во «Всех годах»).
 *
 * Год «Все годы» (`ALL_YEARS`) — прежнее поведение: `fallback` (действующие
 * группы текущего года из `groupsByStudent`) или указатель.
 */
export function rosterGroupsForYear({
  students = [], memberships = [], groupsById = {}, year = ALL_YEARS,
  currentYear = currentAcademicYear(), fallback = {},
} = {}) {
  const out = {};
  if (year === ALL_YEARS) {
    for (const s of students) {
      if (!s?.id) continue;
      out[s.id] = fallback[s.id] || (s.teaching_group ? [s.teaching_group] : []);
    }
    return out;
  }
  const yearOf = (groupId) => {
    const g = groupsById[groupId];
    if (!g) return null;
    return g.year || currentYear;
  };
  const byStudent = new Map();
  for (const m of memberships) {
    if (!m?.student || !m.group || (m.year && m.year !== year)) continue;
    if (!m.year && yearOf(m.group) !== year) continue;
    if (!byStudent.has(m.student)) byStudent.set(m.student, []);
    byStudent.get(m.student).push(m.group);
  }
  for (const s of students) {
    if (!s?.id) continue;
    const ids = [];
    const pointer = s.teaching_group || '';
    if (pointer && yearOf(pointer) === year) ids.push(pointer);
    for (const id of byStudent.get(s.id) || []) if (!ids.includes(id)) ids.push(id);
    if (ids.length) out[s.id] = ids;
    else if (!pointer && year === currentYear && isActive(s)) out[s.id] = [];
  }
  return out;
}

/**
 * Прячем ли выпускников и выбывших. В прошлом году их не прячем: там они
 * законные ученики своего класса.
 */
export function hidesInactive({ year, currentYear = currentAcademicYear(), showInactive = false }) {
  if (showInactive) return false;
  return year === ALL_YEARS || year === currentYear;
}

/** Кто виден в списке: год + статус. */
export function visibleRoster({ students = [], groupsFor = {}, year, currentYear, showInactive }) {
  const hide = hidesInactive({ year, currentYear, showInactive });
  return students.filter((s) => s?.id && groupsFor[s.id] && (!hide || isActive(s)));
}

/** Поиск по имени, логину и классу: регистр и порядок слов не важны. */
export function matchesStudentSearch(student, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [student?.name, student?.username, student?.student_class]
    .filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/**
 * Средний результат без учеников «без аккаунта»: они не решают онлайн и
 * тянули бы средний к нулю.
 */
export function averageOf(rows = []) {
  const counted = rows.filter((r) => !r.external);
  if (!counted.length) return 0;
  return Math.round(counted.reduce((sum, r) => sum + (r.avgPercent || 0), 0) / counted.length);
}
