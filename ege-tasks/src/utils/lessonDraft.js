import { lessonStart, slotCodeFrom } from '../components/workspace/lessonTime';

/**
 * Правка урока (3.9.635) — чистая логика окна урока.
 *
 * Окно открывают со списка, загруженного раньше: пока оно открыто, урок могут
 * поменять в другой вкладке, второй учитель или Гермес. Поэтому пишем не урок
 * целиком, а только то, что изменил сам учитель, поверх свежей записи:
 *   base  — что было в окне при открытии,
 *   mine  — что в окне сейчас,
 *   fresh — что лежит в базе в момент сохранения.
 * Все три — в одном виде (`lessonFields`).
 */

/** Поля урока, которые правит окно. `items` — материалы, уже приведённые к единому списку. */
export function lessonFields(lesson, items = []) {
  const start = lesson?.date_plan ? lessonStart(lesson) : new Date(lesson?.slotDate || Date.now());
  return {
    title: lesson?.title || '',
    group: lesson?.group || '',
    // Свой цвет — только у урока без класса: с классом урок красится им.
    color: lesson?.group ? '' : (lesson?.color || ''),
    date_plan: start.toISOString(),
    time_slot: slotCodeFrom({ timeSlot: lesson?.time_slot, slotPair: lesson?.slotPair, date: start }),
    status: lesson?.status || 'planned',
    conference_url: (lesson?.conference_url || '').trim(),
    hidden_from_students: !!lesson?.hidden_from_students,
    materials: items,
  };
}

// Что меняется вместе: время без своей пары (и наоборот) — уже другой урок.
const PARTS = [
  { keys: ['title'], label: 'тема' },
  { keys: ['group', 'color'], label: 'класс или цвет' },
  { keys: ['date_plan', 'time_slot'], label: 'дата и время' },
  { keys: ['status'], label: 'статус' },
  { keys: ['conference_url'], label: 'ссылка на конференцию' },
  { keys: ['hidden_from_students'], label: 'показ ученикам' },
];

const canon = (m) => JSON.stringify(Object.entries(m || {}).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));
const sameItem = (a, b) => canon(a) === canon(b);
const sameList = (a, b) => a.length === b.length && a.every((m, i) => sameItem(m, b[i]));
const samePart = (part, a, b) => part.keys.every((k) => a[k] === b[k]);

/** Есть ли в окне несохранённые правки. */
export function isLessonDirty(base, mine) {
  return PARTS.some((p) => !samePart(p, base, mine)) || !sameList(base.materials, mine.materials);
}

// Пункт узнаётся по виду и работе; одна работа двумя выдачами — по порядку.
function keyed(list) {
  const seen = new Map();
  return new Map(list.map((m) => {
    const key = `${m.type}:${m.id || m.text || ''}`;
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    return [`${key}#${n}`, m];
  }));
}

/** Материалы: мои добавления, правки и удаления поверх того, что лежит в уроке сейчас. */
export function mergeMaterials(base, mine, fresh) {
  const was = keyed(base);
  const my = keyed(mine);
  const now = keyed(fresh);
  const touched = (key) => !was.has(key) || !sameItem(was.get(key), my.get(key));
  const out = [];
  for (const [key, item] of now) {
    if (my.has(key)) out.push(touched(key) ? my.get(key) : item);
    else if (!was.has(key)) out.push(item); // добавили, пока окно было открыто
  }
  for (const [key, item] of my) if (!now.has(key) && touched(key)) out.push(item);
  return out;
}

/**
 * Что записать: { patch, conflicts }. `conflicts` — подписи полей, которые
 * тем временем поменял кто-то ещё, и поменял иначе: решает учитель.
 */
export function mergeLesson(base, mine, fresh) {
  const patch = {};
  const conflicts = [];
  for (const part of PARTS) {
    if (samePart(part, base, mine) || samePart(part, mine, fresh)) continue;
    for (const k of part.keys) patch[k] = mine[k];
    if (!samePart(part, base, fresh)) conflicts.push(part.label);
  }
  if (!sameList(base.materials, mine.materials)) {
    patch.materials = mergeMaterials(base.materials, mine.materials, fresh.materials);
  }
  return { patch, conflicts };
}
