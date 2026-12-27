// Что можно удалить вместе с пунктами каникулярной программы (v3.9.631).
//
// Раньше удаление пункта, программы, кампании и «Пересобрать» просто звали
// deleteWork(params.workId). Но работа пункта бывает ОБЩЕЙ: «Добавить работу →
// выбрать из моих» ставит одну и ту же работу нескольким ученикам. Работа
// уносит каскадом все свои выдачи и попытки — удаление у одного ученика
// стирало результаты у всех, а учитель терял саму работу.
//
// Правило:
//   • выдача пункта личная — её (с результатами этого ученика) удаляем, если
//     на неё не ссылается другой пункт и она не назначена классу;
//   • работу удаляем, только если её собрала сама программа И все её выдачи
//     уходят вместе с этими пунктами. Не уверены — работа остаётся.
// Чтение перед удалением — строгое: «не прочиталось» ≠ «никому не нужна».

/**
 * Работу собрала программа (из банка), а не выбрал учитель. `ownWork` пишется
 * с v3.9.631; у старых пунктов признак автосборки — `perTopic`, устного счёта —
 * `genTaskIds`. Без признака считаем работу учительской.
 */
export function isOwnWork(item) {
  const p = item?.params || {};
  if (p.ownWork != null) return p.ownWork === true;
  return p.perTopic != null || (p.genTaskIds || []).length > 0;
}

/**
 * @param {object[]} items     удаляемые пункты
 * @param {object}   context
 *   sessions — выдачи: и самих пунктов, и все прочие выдачи их работ
 *              ({ id, work, groups });
 *   linked   — все пункты программ, которые ссылаются на эти выдачи ({ id, session }).
 * → { workIds, sessionIds, taskIds, keptWorkIds }
 *   sessionIds — выдачи, которые удаляются отдельно (не каскадом работы).
 */
export function removalPlan(items = [], { sessions = [], linked = [] } = {}) {
  const removing = new Set(items.map((it) => it.id));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const usedElsewhere = new Set(linked.filter((l) => !removing.has(l.id)).map((l) => l.session));

  const goneSessions = new Set();
  for (const it of items) {
    if (!it.session || usedElsewhere.has(it.session)) continue;
    if ((sessionById.get(it.session)?.groups || []).length) continue; // выдача классу
    goneSessions.add(it.session);
  }

  const workIds = new Set();
  const keptWorkIds = new Set();
  const taskIds = new Set();
  for (const it of items) {
    const workId = it.params?.workId;
    if (!workId) continue;
    const own = items.filter((x) => x.params?.workId === workId).every(isOwnWork);
    const free = sessions.filter((s) => s.work === workId).every((s) => goneSessions.has(s.id));
    if (!own || !free) { keptWorkIds.add(workId); continue; }
    workIds.add(workId);
    for (const id of it.params?.genTaskIds || []) if (id) taskIds.add(id);
  }

  const sessionIds = [...goneSessions].filter((id) => !workIds.has(sessionById.get(id)?.work));
  return { workIds: [...workIds], sessionIds, taskIds: [...taskIds], keptWorkIds: [...keptWorkIds] };
}

/** План удаления по данным базы. Ошибка чтения пробрасывается — удалять нельзя. */
export async function loadRemovalPlan(api, items = []) {
  if (!items.length) return removalPlan([]);
  const context = await api.getProgramRemovalContext({
    workIds: [...new Set(items.map((it) => it.params?.workId).filter(Boolean))],
    sessionIds: [...new Set(items.map((it) => it.session).filter(Boolean))],
  });
  return removalPlan(items, context);
}

/** Выполнить план. Сбой одной записи не останавливает остальные. */
export async function runRemoval(api, plan) {
  for (const id of plan.workIds) await api.deleteWork(id).catch(() => {});
  for (const id of plan.sessionIds) await api.deleteSession(id).catch(() => {});
  for (const id of plan.taskIds) await api.deleteTask(id).catch(() => {});
}
