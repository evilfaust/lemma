// Удаление кампании каникулярных заданий вместе с тем, что она создала.
//
// study_programs.campaign — relation БЕЗ каскада: PB при удалении кампании
// просто обнулил бы ссылку, и программы учеников превратились бы в
// «индивидуальные программы без кампании» — ученик продолжил бы их видеть.
// Поэтому программы кампании удаляем сами (пункты уходят каскадом).
// Личные выдачи пунктов и работы, собранные программой, — по правилам
// `programRemoval.js`: работа, которую выбрал учитель или которая выдана кому-то
// ещё, остаётся. Работы общего задания (template_config.blocks) не трогаем.

import { loadRemovalPlan, runRemoval } from './programRemoval';

/**
 * Собрать план: программы кампании и что уйдёт с их пунктами.
 * → { programIds, workIds, sessionIds, taskIds, keptWorkIds }
 * Ошибка чтения пробрасывается: по неполным данным удалять нельзя.
 */
export async function loadCampaignDeletePlan(api, campaignId) {
  // all — и вторая программа того же ученика, если она есть.
  const programs = await api.getCampaignPrograms(campaignId, { strict: true, all: true });
  const programIds = programs.map((p) => p.id).filter(Boolean);
  const items = programIds.length
    ? await api.getCampaignProgramItems(programIds, { strict: true })
    : [];
  return { programIds, ...await loadRemovalPlan(api, items) };
}

/**
 * Удалить кампанию. withWorks — удалить и личные выдачи с результатами, и
 * собранные программой работы. Сбой отдельной работы не останавливает
 * остальное; сбой удаления программы или самой кампании — ошибка.
 */
export async function deleteCampaignCascade(api, campaignId, plan, { withWorks = true } = {}) {
  // Программы — первыми: если их удалить не дали, результаты ещё целы.
  for (const id of plan.programIds) await api.deleteStudyProgram(id);
  if (withWorks) await runRemoval(api, plan);
  await api.deleteCampaign(campaignId);
}
