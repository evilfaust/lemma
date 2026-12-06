/**
 * «Собрать неделю» домашних тестов (ЕДТ, этап 2 — DAILY_TESTS_REDESIGN.md):
 * даты тестов недели и план номеров. Чистые функции без сети.
 *
 * План номера: { subtopics: [id…] } — подтемы (пусто = весь номер),
 * { generator: id } — задачи генератора Lemma вместо банка (только база).
 * Каждая неделя начинается с «весь номер» у всех номеров (решение 06.12.2026).
 */
import { dailyMoscow, dailyRecordId, dailyWeekSlots } from './dailyTests';

export const WEEK_MAX_TESTS = 6;
export const DEFAULT_AVOID_DAYS = 28;

const pickerIso = value => value.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';

/** Ближайший следующий понедельник (МСК), YYYY-MM-DD. */
export function nextMonday(now = dailyMoscow()) {
  return now.add((8 - now.day()) % 7 || 7, 'day').format('YYYY-MM-DD');
}

export function weekTitle(opensAt) {
  return `ЕДТ · ${dailyMoscow(opensAt).format('DD.MM')}`;
}

/** Тесты недели по расписанию серии (по умолчанию Пн/Ср/Пт). */
export function weekDrafts(monday, schedule) {
  return dailyWeekSlots(monday, schedule).map(slot => ({ ...slot, id: dailyRecordId(), title: weekTitle(slot.opens_at) }));
}

/** Сдвиг недели целиком на другой понедельник; ручные названия сохраняются. */
export function shiftWeek(drafts, fromMonday, toMonday) {
  const shift = dailyMoscow(`${toMonday}T00:00:00+03:00`).diff(dailyMoscow(`${fromMonday}T00:00:00+03:00`), 'day');
  return drafts.map(item => {
    const opens = dailyMoscow(item.opens_at).add(shift, 'day');
    return { ...item, opens_at: pickerIso(opens), deadline: pickerIso(dailyMoscow(item.deadline).add(shift, 'day')),
      title: item.title === weekTitle(item.opens_at) ? weekTitle(pickerIso(opens)) : item.title };
  });
}

/** Ещё один тест через день после последнего. */
export function addWeekDay(drafts) {
  if (drafts.length >= WEEK_MAX_TESTS) return drafts;
  const last = [...drafts].sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at)).at(-1);
  const opens = pickerIso(dailyMoscow(last.opens_at).add(1, 'day'));
  return [...drafts, { id: dailyRecordId(), title: weekTitle(opens), opens_at: opens, deadline: pickerIso(dailyMoscow(last.deadline).add(1, 'day')) }];
}

/** Ошибка недели для учителя или '' — проверка до запроса на сервер. */
export function weekProblem(drafts, recipients) {
  if (!drafts.length) return 'Добавьте хотя бы один тест';
  if (drafts.length > WEEK_MAX_TESTS) return `За один раз можно собрать до ${WEEK_MAX_TESTS} тестов`;
  if (drafts.some(item => !String(item.title || '').trim())) return 'Укажите название каждого теста';
  if (drafts.some(item => Date.parse(item.deadline) <= Date.parse(item.opens_at))) return 'Срок сдачи должен быть позже открытия';
  if (Array.isArray(recipients) && !recipients.length) return 'Выберите хотя бы одного ученика';
  return '';
}

/** План для сервера: только номера с подтемами или генератором. */
export function planPayload(plan) {
  const result = {};
  for (const [number, entry] of Object.entries(plan || {})) {
    const subtopics = [...new Set(entry?.subtopics || [])].sort();
    const generator = entry?.generator || '';
    if (subtopics.length || generator) result[number] = { ...(subtopics.length ? { subtopics } : {}), ...(generator ? { generator } : {}) };
  }
  return result;
}

/** Номера с генератором, по возрастанию. */
export function generatorNumbers(plan) {
  return Object.entries(plan || {}).filter(([, entry]) => entry?.generator).map(([number]) => Number(number)).sort((a, b) => a - b);
}

/** Кратко о плане: «весь номер — 19, подтемы — 1, генератор — 1». */
export function planSummary(plan, size = 21) {
  const entries = planPayload(plan);
  const generators = Object.values(entries).filter(entry => entry.generator).length;
  const narrowed = Object.values(entries).filter(entry => !entry.generator && entry.subtopics).length;
  const parts = [`весь номер — ${size - generators - narrowed}`];
  if (narrowed) parts.push(`подтемы — ${narrowed}`);
  if (generators) parts.push(`генератор — ${generators}`);
  return parts.join(', ');
}

/** Тело generate_week для режима плана. */
export function weekRequest({ series, drafts, plan, recipients, strictDeadline, avoidDays, avoidModels, generated }) {
  return {
    series, plan: planPayload(plan), avoid_days: avoidDays,
    items: drafts.map(item => ({ id: item.id, title: item.title.trim(), opens_at: item.opens_at, deadline: item.deadline,
      strict_deadline: !!strictDeadline, recipients: recipients ?? null })),
    ...(avoidModels ? { avoid_models: true } : {}),
    ...(generated && Object.keys(generated).length ? { generated } : {}),
  };
}
