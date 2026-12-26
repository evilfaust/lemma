// Строки «Моих работ» (v3.9.621): где работу давали и что из этого вышло,
// заголовки по неделям, личные работы учеников одной строкой, порядок папок.
// Без сети и React — тест worksRows.test.js.
import { plural } from './todayDesk';
import { getWorkFolderPath, isInWorkFolder, workFolderKey } from './workFolders';

const count = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

const toDate = value => new Date(String(value || '').replace(' ', 'T'));
const month = date => date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '');

/** «11 декабря», у другого года — «11 декабря 2025». */
export function dayText(value, now = new Date()) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear() === now.getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${month(date)}${year}`;
}

function mondayOf(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

const plusDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

function rangeText(from, to) {
  if (from.getMonth() !== to.getMonth()) return `${from.getDate()} ${month(from)} – ${to.getDate()} ${month(to)}`;
  return from.getDate() === to.getDate() ? `${to.getDate()} ${month(to)}` : `${from.getDate()}–${to.getDate()} ${month(to)}`;
}

/** Заголовок, под которым стоит работа: недели текущего месяца, дальше месяцы. */
export function periodOf(created, now = new Date()) {
  const date = toDate(created);
  if (Number.isNaN(date.getTime())) return 'Без даты';
  const monday = mondayOf(now);
  if (date >= monday) return 'На этой неделе';
  const lastMonday = plusDays(monday, -7);
  if (date >= lastMonday) return `На прошлой неделе, ${rangeText(lastMonday, plusDays(monday, -1))}`;
  if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()) {
    const week = mondayOf(date);
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return rangeText(week < first ? first : week, plusDays(week, 6));
  }
  const name = date.toLocaleDateString('ru-RU', { month: 'long' });
  return `${name[0].toUpperCase()}${name.slice(1)} ${date.getFullYear()}`;
}

/** Сколько учеников сдали. Без «судьбы» (хук ещё прежний) — по попыткам. */
export const doneCount = stats => stats?.fate?.done ?? stats?.attempts ?? 0;

/**
 * Работу уже давали ученикам: урок, программа, попытки или открытый приём.
 * null — неизвестно (сводка не пришла): «ещё не выдавали» без данных не пишем.
 */
export function isUsed(stats) {
  const fate = stats?.fate;
  if (!fate) return null;
  return Boolean(fate.lessons || fate.programs || fate.done || fate.started || stats.session?.is_open);
}

/** Что предложить кнопкой: выдать, посмотреть результаты или ничего. */
export function workAction(stats) {
  if (doneCount(stats) > 0) return 'results';
  return isUsed(stats) === false ? 'give' : null;
}

/** «3 варианта по 8 задач». */
export function volumeText(fate) {
  if (!fate) return '';
  const { variants, tasks_min: min, tasks_max: max } = fate;
  if (!variants) return 'вариантов нет';
  if (min !== max || !max) return count(variants, 'вариант', 'варианта', 'вариантов');
  if (variants === 1) return `1 вариант, ${count(max, 'задача', 'задачи', 'задач')}`;
  return `${count(variants, 'вариант', 'варианта', 'вариантов')} по ${max} ${plural(max, 'задаче', 'задачи', 'задач')}`;
}

const DELIVERED = { paper: 'на бумаге', show: 'показаны условия' };

/**
 * Вторая строка работы: [{ text, tone }], tone — 'strong' (урок) или 'warn'.
 * Тему дописывает сам список.
 */
export function fateParts(work, stats, now = new Date()) {
  const fate = stats?.fate;
  if (!fate) return stats?.attempts ? [{ text: count(stats.attempts, 'попытка', 'попытки', 'попыток') }] : [];
  const parts = [];
  const add = (text, tone) => parts.push(tone ? { text, tone } : { text });

  if (fate.lessons) {
    const day = dayText(fate.last_at, now);
    const lesson = fate.lessons > 1 ? `${count(fate.lessons, 'урок', 'урока', 'уроков')}, последний ${day}` : `урок ${day}`;
    add(fate.last_group ? `${lesson}, ${fate.last_group}` : lesson, 'strong');
    if (DELIVERED[fate.last_deliver]) add(DELIVERED[fate.last_deliver]);
  } else if (fate.programs) {
    add('в каникулярной программе');
  }

  if (fate.done) add(fate.done === 1 ? 'сдал 1 ученик' : `сдали ${fate.done}`);
  else if (fate.started) add(fate.started === 1 ? 'начал 1 ученик, не сдал' : `начали ${fate.started}, никто не сдал`, 'warn');
  else if (fate.programs) add('ещё не сдавали');
  else if (stats.session?.is_open && !fate.lessons) add('приём открыт, ответов пока нет');

  if (!isUsed(stats)) {
    add('ещё не выдавали');
    add(volumeText(fate));
  }
  if (work.show_open && !fate.show) add('условия открыты ученикам');
  return parts;
}

// «11 БАЗА. Каникулярное ДЗ — Иванов Пётр» → общее название и ученик.
const PERSONAL = /^(.*\S)\s+[—·]\s+([А-ЯЁ][А-ЯЁа-яё-]+(?:\s+[А-ЯЁ][А-ЯЁа-яё.-]*){0,2})\s*$/u;

/**
 * Личные работы учеников: Map(id → { key, name, who }). Одно слово после тире
 * ничего не доказывает («Геометрия — Площади»), поэтому пачка — это либо работы
 * из программ, каждая у своего ученика, либо хвосты вида «Фамилия Имя».
 */
export function personalWorks(works, statsById) {
  const parsed = new Map();
  const confirmed = new Set();
  for (const work of works) {
    const match = PERSONAL.exec(work.title || '');
    if (!match) continue;
    const key = JSON.stringify([getWorkFolderPath(work), match[1]]);
    parsed.set(work.id, { key, name: match[1], who: match[2] });
    if (statsById[work.id]?.fate?.students === 1 || /^\S+ [А-ЯЁ][а-яё]/u.test(match[2])) confirmed.add(key);
  }
  for (const [id, { key }] of parsed) if (!confirmed.has(key)) parsed.delete(id);
  return parsed;
}

/** Работы по порядку → строки: работа или пачка личных (от двух). */
export function buildEntries(works, personal) {
  const entries = [];
  const groups = new Map();
  for (const work of works) {
    const mine = personal?.get(work.id);
    if (!mine) { entries.push({ key: work.id, date: work.created, works: [work] }); continue; }
    let group = groups.get(mine.key);
    if (!group) {
      group = { key: mine.key, date: work.created, works: [], name: mine.name };
      groups.set(mine.key, group);
      entries.push(group);
    }
    group.works.push(work);
  }
  return entries.map(entry => (entry.works.length > 1 ? entry : { ...entry, key: entry.works[0].id, name: undefined }));
}

export function groupFate(works, statsById) {
  const done = works.filter(work => doneCount(statsById[work.id]) > 0).length;
  return [
    { text: count(works.length, 'личная работа', 'личные работы', 'личных работ'), tone: 'strong' },
    { text: done ? `сдали ${done} из ${works.length}` : 'ещё никто не сдал' },
  ];
}

/* ── Разделы и папки ─────────────────────────────────────────────────────── */

export const PLACES = { all: 'Все работы', fresh: 'Ещё не выдавали', results: 'Есть результаты', archive: 'Архив' };
export const UNFILED = '__none__';

export const isFolderPlace = place => place.startsWith('[');

/** Работа стоит в этом разделе или папке. Архив — отдельно от всего остального. */
export function inPlace(work, stats, place) {
  if (Boolean(work.archived) !== (place === 'archive')) return false;
  if (place === 'fresh') return isUsed(stats) === false;
  if (place === 'results') return doneCount(stats) > 0;
  if (place === UNFILED) return !work.folder;
  if (isFolderPlace(place)) return isInWorkFolder(getWorkFolderPath(work), JSON.parse(place));
  return true;
}

export function placeTitle(place) {
  if (place === UNFILED) return 'Без папки';
  return isFolderPlace(place) ? JSON.parse(place).join(' / ') : PLACES[place];
}

/** Папки одним списком: свежие сверху, вложенные — только у раскрытых. */
export function folderRows(root, open = null) {
  const freshness = new Map();
  const fresh = (folder) => {
    const own = folder.works.reduce((last, work) => (work.created > last ? work.created : last), '');
    const last = folder.children.reduce((max, child) => { const at = fresh(child); return at > max ? at : max; }, own);
    freshness.set(folder, last);
    return last;
  };
  root.children.forEach(fresh);
  const rows = [];
  const walk = (folders, depth) => {
    const sorted = [...folders].sort((a, b) => (
      freshness.get(b).localeCompare(freshness.get(a)) || a.name.localeCompare(b.name, 'ru')));
    for (const folder of sorted) {
      const isOpen = !open || open.has(folder.key);
      rows.push({ folder, depth, isOpen, nested: folder.children.length > 0 });
      if (isOpen) walk(folder.children, depth + 1);
    }
  };
  walk(root.children, 0);
  return rows;
}

/** Ключи папок от корня до этой — раскрыть, чтобы выбранная была видна. */
export const branchKeys = path => path.map((_, i) => workFolderKey(path.slice(0, i + 1)));

export const WORK_SORTS = [
  { value: 'date_desc', label: 'Сначала новые' },
  { value: 'date_asc', label: 'Сначала старые' },
  { value: 'weak', label: 'Сначала слабые результаты' },
];

/** Порядок списка. «Слабые» — только работы с баллом: остальным там нечего показать. */
export function sortWorks(works, sort, statsById) {
  if (sort === 'weak') {
    const score = work => statsById[work.id]?.avgScore ?? null;
    return works.filter(work => doneCount(statsById[work.id]) > 0 && score(work) !== null)
      .sort((a, b) => score(a) - score(b));
  }
  const sign = sort === 'date_asc' ? 1 : -1;
  return [...works].sort((a, b) => sign * (toDate(a.created) - toDate(b.created)));
}

export const worksText = n => count(n, 'работа', 'работы', 'работ');

/**
 * Одна правка нескольким работам: пачками, чтобы сотня записей не ушла разом.
 * Сбой одной остальных не останавливает. → { done: Map(id → изменения), failed }
 */
export async function saveInBatches(works, save, size = 4) {
  const done = new Map();
  const failed = [];
  for (let i = 0; i < works.length; i += size) {
    const batch = works.slice(i, i + size);
    const results = await Promise.allSettled(batch.map(save));
    results.forEach((result, j) => {
      if (result.status === 'fulfilled') done.set(batch[j].id, result.value);
      else { failed.push(batch[j]); console.error('Error saving work:', result.reason); }
    });
  }
  return { done, failed };
}
