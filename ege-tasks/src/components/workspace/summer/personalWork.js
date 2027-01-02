// Личная работа ученика в «Моих работах» (v3.9.660): как называется и где лежит.
//
// Фамилия и имя — только в названии самой работы: её видит учитель. Ученик
// видит название выдачи и пункта программы, там имени нет.

import { PERSONAL_MARK } from '../../../shared/utils/personalTitle';
import { api } from '../../../shared/services/pocketbase';
import { getWorkFolderPath, workFolderKey } from '../../../utils/workFolders';

/** Папка личных программ без общего задания класса. */
const NO_CAMPAIGN = 'Личные программы на каникулы';

/** «Личная работа · Иванов Иван · Этап 2»: в папке работы встают по ученикам. */
export function personalWorkTitle(student, about = '') {
  const what = about.trim();
  return [PERSONAL_MARK, String(student?.name || '').trim(), what === PERSONAL_MARK ? '' : what].filter(Boolean).join(' · ');
}

/**
 * Где уже лежат личные работы задания: самая частая папка. Работа, которая
 * стоит у нескольких учеников, — не личная и папку не решает.
 */
export function usualFolder(items = [], works = []) {
  const uses = new Map();
  for (const it of items) {
    const id = it.params?.workId;
    if (id) uses.set(id, (uses.get(id) || 0) + 1);
  }
  const found = new Map();
  for (const work of works) {
    const path = getWorkFolderPath(work);
    if (!path.length || uses.get(work.id) !== 1) continue;
    const key = workFolderKey(path);
    found.set(key, { path, count: (found.get(key)?.count || 0) + 1 });
  }
  return [...found.values()].sort((a, b) => b.count - a.count)[0]?.path || null;
}

/**
 * Папка новых личных работ: там, где лежат прежние, иначе — с названием
 * задания. Не прочиталось — тоже она: из-за папки сборку не срываем.
 */
export async function loadPersonalFolder(campaign) {
  if (!campaign) return [NO_CAMPAIGN];
  const own = [String(campaign.title || '').trim() || NO_CAMPAIGN];
  try {
    const programs = await api.getCampaignPrograms(campaign.id, { strict: true });
    const items = await api.getCampaignProgramItems(Object.values(programs).map((p) => p.id), { strict: true });
    const ids = [...new Set(items.map((it) => it.params?.workId).filter(Boolean))];
    return usualFolder(items, ids.length ? await api.getWorksFolders(ids) : []) || own;
  } catch {
    return own;
  }
}

/** Где искать новую работу: «Работы — в «Моих работах», папка «Зима / Север»». */
export const folderNote = (folder) => `В «Моих работах» — папка «${folder.join(' / ')}»`;
