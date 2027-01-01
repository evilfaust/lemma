// Поручение Гермесу (3.9.650): что показать на кнопке и в окне. Без сети.

export const isWaiting = (job) => job?.status === 'queued' || job?.status === 'running';

/** Подпись кнопки: по ней видно, что черновик готов, не открывая окна. */
export function jobButtonLabel(job) {
  if (isWaiting(job)) return 'Гермес подбирает…';
  if (job?.status === 'ready') return 'Черновик Гермеса';
  return 'Поручить Гермесу';
}

// Гермес спрашивает о поручениях каждые 15 секунд, при обрыве связи — не реже раза в 5 минут.
const SILENT_MS = 6 * 60 * 1000;

/** Гермес давно не выходил на связь: поручение будет ждать, а не выполняться. */
export function isSilent({ seen, job }, now = Date.now()) {
  if (job?.status !== 'queued') return false;
  const since = Math.max(Number(seen) || 0, Date.parse(String(job.created || '').replace(' ', 'T')) || 0);
  return now - since > SILENT_MS;
}

export const draftTaskIds = (job) => (job?.result?.groups || []).flatMap((group) => group.tasks.map((task) => task.id));

/** Все задачи черновика вместе с исходными — чтобы загрузить условия одним запросом. */
export const draftAllIds = (job) => [...new Set([
  ...(job?.result?.groups || []).map((group) => group.source), ...draftTaskIds(job),
])];
