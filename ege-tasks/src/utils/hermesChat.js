// Раздел «Гермес» (3.9.652): что показать в переписке. Без сети.
import { isSilent, isWaiting } from './hermesJob';
import { normalizeQuery } from './lessonWorkPicker';

export const MAX_ATTACHMENTS = 5;
export const MAX_QUESTION = 4000;
export const ATTACHMENT_KINDS = { work: 'Работа', group: 'Класс', student: 'Ученик' };

/** Ответ, которого ждём: последний в переписке. */
export const waitingReply = (messages = []) => {
  const last = messages[messages.length - 1];
  return last?.role === 'assistant' && isWaiting(last) ? last : null;
};

const time = (value) => Date.parse(String(value || '').replace(' ', 'T')) || 0;

/** «0:07», «1:25» — сколько уже ждём. Часы компьютера могут отставать от сервера. */
export function waitedFor(message, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - (time(message.updated) || now)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Гермес давно не спрашивал о вопросах: ответ будет, когда он появится. */
export const isOffline = ({ seen, messages }, now = Date.now()) => {
  const reply = waitingReply(messages);
  return !!reply && isSilent({ seen, job: { status: reply.status, created: reply.updated } }, now);
};

export const draftIds = (draft) => [...new Set(draft.variants.flat().map((task) => task.id))];

const JOB_STATUS = {
  queued: 'ждёт очереди', running: 'выполняется', ready: 'черновик готов', failed: 'не выполнено', accepted: 'работа создана',
};
export const jobStatus = (job) => JOB_STATUS[job.status] || '';

/** Поиск вложения: все слова запроса в любом порядке. */
export function findAttachments(items, query) {
  const words = normalizeQuery(query).split(' ').filter(Boolean);
  return words.length ? items.filter((item) => {
    const own = normalizeQuery(`${item.title} ${item.hint || ''}`);
    return words.every((word) => own.includes(word));
  }) : items;
}
