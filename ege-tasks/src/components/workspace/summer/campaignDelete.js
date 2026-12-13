// Удаление кампании каникулярных заданий вместе с тем, что она создала.
//
// study_programs.campaign — relation БЕЗ каскада: PB при удалении кампании
// просто обнулил бы ссылку, и программы учеников превратились бы в
// «индивидуальные программы без кампании» — ученик продолжил бы их видеть.
// Поэтому программы кампании удаляем сами (пункты уходят каскадом).
// Работы пунктов (params.workId) и сгенерированные задачи (params.genTaskIds)
// создала сборка программы — их удаляем так же, как «Удалить программу» в
// карточке ученика (работа каскадом уносит варианты, выдачи и результаты).
// Работы общего задания (template_config.blocks) — чужие, учительские: их и
// их выдачи классу не трогаем.

/**
 * Что удалить вместе с кампанией.
 * @param {object[]} programs  программы кампании
 * @param {object[]} items     пункты этих программ (с params)
 * → { programIds, workIds, taskIds }
 */
export function campaignDeletePlan(programs = [], items = []) {
  const programIds = programs.map((p) => p.id).filter(Boolean);
  const own = new Set(programIds);
  const workIds = new Set();
  const taskIds = new Set();
  for (const it of items) {
    if (it.program && !own.has(it.program)) continue;
    if (it.params?.workId) workIds.add(it.params.workId);
    for (const tid of it.params?.genTaskIds || []) if (tid) taskIds.add(tid);
  }
  return { programIds, workIds: [...workIds], taskIds: [...taskIds] };
}

/** Собрать план по API: программы кампании и их пункты. */
export async function loadCampaignDeletePlan(api, campaignId) {
  const programs = Object.values(await api.getCampaignPrograms(campaignId) || {});
  const items = programs.length
    ? await api.getCampaignProgramItems(programs.map((p) => p.id))
    : [];
  return campaignDeletePlan(programs, items);
}

/**
 * Удалить кампанию. withWorks — удалить и работы учеников с результатами.
 * Сбой удаления отдельной работы/задачи не останавливает остальное (как в
 * карточке ученика); сбой удаления программы или самой кампании — ошибка.
 */
export async function deleteCampaignCascade(api, campaignId, plan, { withWorks = true } = {}) {
  if (withWorks) {
    for (const id of plan.workIds) await api.deleteWork(id).catch(() => {});
    for (const id of plan.taskIds) await api.deleteTask(id).catch(() => {});
  }
  for (const id of plan.programIds) await api.deleteStudyProgram(id);
  await api.deleteCampaign(campaignId);
}
