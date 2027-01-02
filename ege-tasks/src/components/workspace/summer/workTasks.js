// Правка работы каникулярного задания на месте (v3.9.660): можно ли менять
// состав и куда его записать.
//
// target = { item } — работа ученика, { block } — общая работа класса.
import { api } from '../../../shared/services/pocketbase';
import { copyWorkFolder, workFolderFields } from '../../../utils/workFolders';
import { createWorkWithVariants, readWork, writeVariants } from '../../work-editor/workRecord';
import { loadPersonalFolder, personalWorkTitle } from './personalWork';

export const workIdOf = ({ item, block }) => (block ? block.work_id : item?.params?.workId) || null;
const sessionIdOf = ({ item, block }) => (block ? block.session_id : item?.session) || null;

/**
 * Куда пойдёт новый состав:
 *   locked — эту выдачу уже начали решать: состав не меняем;
 *   copy — работа выдана ещё кому-то, или её выбрал учитель из «Моих работ»:
 *          правка остаётся здесь, в копии;
 *   here — работа только этой выдачи, правим её саму.
 * sessions — все выдачи работы, started — начали ли эту; attemptCount — попытки по работе вообще.
 */
export function editMode({ item, block }, { sessions = [], started, attemptCount = 0 }) {
  if (started) return 'locked';
  const own = sessionIdOf({ item, block });
  if (attemptCount > 0 || sessions.some((s) => s.id !== own)) return 'copy';
  return item && item.params?.ownWork === false ? 'copy' : 'here';
}

async function isStarted(target) {
  const id = sessionIdOf(target);
  return id ? (await api.getAttemptsBySessions([id], { fields: 'id,session', strict: true })).length > 0 : false;
}

/** → { work, variants, lost, mode } | null (работы больше нет). Сбой — исключение. */
export async function loadWorkTasks(target) {
  const [data, started] = await Promise.all([readWork(workIdOf(target)), isStarted(target)]);
  return data && { ...data, mode: editMode(target, { ...data, started }) };
}

/** Новый состав. → id работы, где он теперь; 'locked' — пока правили, работу начали. */
export async function saveComposition(target, { work, variants, title, student, campaign, teacherId }) {
  const workId = work.id;
  const [attemptCount, sessions, started] = await Promise.all([
    api.getAttemptsCountByWork(workId), api.getSessionsByWork(workId, { strict: true }), isStarted(target),
  ]);
  const mode = editMode(target, { attemptCount, sessions, started });
  if (mode === 'locked') return 'locked';
  if (mode === 'here') {
    await writeVariants(workId, variants);
    return workId;
  }

  const { item, block } = target;
  const sessionId = sessionIdOf(target);
  const copyId = await createWorkWithVariants({
    title: block ? `${work.title} · ${campaign?.title || 'каникулы'}` : personalWorkTitle(student, title),
    class: work.class, topic: work.topic || null, time_limit: work.time_limit || null,
    ...(block ? copyWorkFolder(work, teacherId) : workFolderFields(await loadPersonalFolder(campaign))),
    ...(work.print_layout ? { print_layout: work.print_layout } : {}),
  }, variants);
  let moved = false;
  try {
    if (sessionId) await api.updateSession(sessionId, { work: copyId });
    moved = !!sessionId;
    if (item) await api.updateProgramItem(item.id, { params: { ...(item.params || {}), workId: copyId, ownWork: true } });
  } catch (error) {
    // Копию убираем, только когда выдача снова смотрит на прежнюю работу:
    // вместе с работой удаляются и её выдачи.
    const back = moved ? await api.updateSession(sessionId, { work: workId }).then(() => true, () => false) : true;
    if (back) await api.deleteWork(copyId).catch(() => {});
    throw error;
  }
  return copyId;
}

/** Название и пояснение ученику. workId — где работа теперь (после копии). */
export async function saveItemTexts(item, { title, description, workId }) {
  const own = workId && workId !== item.params?.workId ? { workId, ownWork: true } : {};
  await api.updateProgramItem(item.id, { title, params: { ...(item.params || {}), ...own, description } });
  if (item.session) await api.updateSession(item.session, { student_title: title });
}
