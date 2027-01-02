// Чтение и запись состава работы — общее для редактора и каникулярного задания.
import { api } from '../../services/pocketbase';
import { variantOrder } from '../../utils/variantOrder';
import { readVariant } from '../../utils/workEditor';

export const variantRecord = (workId, { number, tasks }) => ({
  work: workId, number, tasks: tasks.map(t => t.id), order: variantOrder(tasks),
});

/**
 * Работа со всеми задачами вариантов. Любой сбой — исключение: недогруженный
 * вариант нельзя ни показать полным, ни тем более сохранить. `lost` — сколько
 * задач удалили из самого банка: их уже нет нигде.
 */
export async function readWork(workId) {
  const [work, records, attemptCount, sessions] = await Promise.all([
    api.getWork(workId, { strict: true }),
    api.getVariantsByWork(workId, { strict: true }),
    api.getAttemptsCountByWork(workId),
    api.getSessionsByWork(workId, { strict: true }),
  ]);
  if (!work) return null;
  const missing = [...new Set(records.flatMap(r => readVariant(r).missing))];
  const extra = missing.length ? await api.getTasksByIds(missing, { strict: true }) : [];
  const byId = new Map(extra.map(t => [t.id, t]));
  const read = records.map(r => readVariant(r, byId));
  return {
    work,
    variants: read.map(({ number, tasks }) => ({ number, tasks })),
    lost: read.filter(v => v.missing.length).map(v => ({ number: v.number, count: v.missing.length })),
    attemptCount,
    sessions: sessions || [],
  };
}

/** Состав работы в базу: сначала всё новое, потом лишнее — сбой не оставит работу без варианта. */
export async function writeVariants(workId, variants) {
  const existing = await api.getVariantsByWorks([workId], { fields: 'id,number', strict: true });
  const byNumber = new Map(existing.map(v => [v.number, v]));
  await Promise.all(variants.map((variant) => {
    const record = variantRecord(workId, variant);
    const old = byNumber.get(variant.number);
    return old ? api.updateVariant(old.id, record) : api.createVariant(record);
  }));
  const kept = new Set(variants.map(v => v.number));
  await Promise.all(existing.filter(v => !kept.has(v.number)).map(v => api.deleteVariant(v.id)));
}

/** Новая работа с вариантами → её id. Работа без части вариантов хуже, чем никакой: при сбое убираем. */
export async function createWorkWithVariants(data, variants) {
  const created = await api.createWork(data);
  try {
    await Promise.all(variants.map(variant => api.createVariant(variantRecord(created.id, variant))));
  } catch (error) {
    await api.deleteWork(created.id).catch(() => {});
    throw error;
  }
  return created.id;
}
