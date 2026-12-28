import { api } from '../../../shared/services/pocketbase';
import { lessonFields, mergeLesson } from '../../../utils/lessonDraft';
import { WORK_TYPES, normalizeLessonItems } from '../../../utils/lessonItems';
import { parseStudentLink } from '../../../utils/lessonMaterials';
import { ensureOpenSession } from '../../../utils/openSession';

const listOf = (materials) => (Array.isArray(materials) ? materials : []);

/** Выдачи старого вида (`session`): свою работу они узнают только по записи выдачи. */
export const legacySessionIds = (materials) => listOf(materials)
  .filter((m) => m?.type === 'session' && m.id && parseStudentLink(m.id)?.type === 'session')
  .map((m) => m.id);

/** Материалы урока → пункты единого списка. Сбой чтения выдач — ошибка. */
export async function readLessonItems(materials) {
  const ids = legacySessionIds(materials);
  const sessions = ids.length ? await api.getSessionsByIds(ids, { strict: true }) : [];
  return normalizeLessonItems(listOf(materials), new Map(sessions.map((s) => [s.id, s])));
}

const named = (item) => `«${(item.title || '').trim() || 'Работа'}»`;

/** «Только условия»: закрытой работе открыть показ, иначе ученик увидит «Работа недоступна». */
async function openConditions(item) {
  if (item.type === 'geometry_work') {
    const w = await api.getGeometryWork(item.id);
    if (w && !w.public) await api.setGeometryWorkSharing(item.id, { public: true, groups: w.groups || [] });
  } else {
    const w = await api.getWork(item.id);
    if (w && !w.show_open) await api.setWorkShowSharing(item.id, { open: true, groups: w.show_groups || [] });
  }
}

/**
 * Открыть ученикам работы, которые добавили или переключили в этой правке.
 * До 3.9.635 это делалось по клику в окне, и «Отмена» оставляла приём открытым.
 */
async function deliverItems(materials, known) {
  const opened = [];
  const warnings = [];
  const out = [];
  for (const item of materials) {
    if (!WORK_TYPES.has(item.type)) { out.push(item); continue; }
    if (item.deliver === 'online' && !item.session) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const { session, created } = await ensureOpenSession({ type: item.type, id: item.id, title: item.title });
        if (created) opened.push(named(item));
        out.push({ ...item, session: session.id });
      } catch (e) {
        throw Object.assign(new Error(`Урок не сохранён: не открылся приём ${named(item)}`), { shown: true, cause: e });
      }
      continue;
    }
    if (item.deliver === 'show' && !known.some((m) => m.type === item.type && m.id === item.id && m.deliver === 'show')) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await openConditions(item);
      } catch {
        warnings.push(`${named(item)} не открылась ученикам. Откройте её сами: ${item.type === 'geometry_work'
          ? 'редактор работы → «Ученикам»' : '«Мои работы» → «Показ условий»'}`);
      }
    }
    out.push(item);
  }
  return { materials: out, opened, warnings };
}

/**
 * Сохранить урок из LessonModal — общий путь календаря, «Сегодня» и карточки
 * класса. `base` — что было в окне при открытии, `mine` — что сейчас
 * (utils/lessonDraft.js). Пишется только изменённое поверх свежей записи;
 * `onConflict(подписи)` — то же поле успел поменять кто-то ещё: true — оставить
 * правку учителя. Возвращает { lesson, opened, warnings } или null — учитель передумал.
 */
export async function saveLesson({ id, base, mine, onConflict }) {
  if (!id) {
    const { materials, opened, warnings } = await deliverItems(mine.materials, []);
    return { lesson: await api.createLesson({ ...mine, materials }), opened, warnings };
  }
  let record;
  try {
    record = await api.getLesson(id);
  } catch (e) {
    if (e?.status === 404) throw Object.assign(new Error('Урок не найден: его удалили или закрыли вам доступ'), { shown: true });
    throw e;
  }
  const fresh = lessonFields(record, await readLessonItems(record.materials));
  const { patch, conflicts } = mergeLesson(base, mine, fresh);
  if (conflicts.length && !(await onConflict(conflicts))) return null;
  let opened = [];
  let warnings = [];
  if (patch.materials) {
    const done = await deliverItems(patch.materials, [...base.materials, ...fresh.materials]);
    ({ opened, warnings } = done);
    patch.materials = done.materials;
  }
  const lesson = Object.keys(patch).length ? await api.updateLesson(id, patch) : record;
  return { lesson, opened, warnings };
}
