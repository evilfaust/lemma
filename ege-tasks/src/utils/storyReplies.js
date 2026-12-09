import { STORY_STATUS, storyDate } from './stories';

// Чистые правила «Моих ответов» на сторис. Ученик видит статус и комментарий
// учителя, но не эталон и не решение (правило 12.07.2026).
export const REPLY_KIND = { answer: 'Ответ', solution: 'Решение' };
const DAY = 86400000;

// Карточка на главной: проверка учителя, требующая внимания (неверно, уточнить
// или комментарий), пока не открыта — и ещё сутки после просмотра.
export function recentStoryReplies(items = [], now = Date.now()) {
  return items.filter(item => item.attention && (!item.seen_at || storyDate(item.seen_at) + DAY > now));
}
export function unseenStoryReplies(items = []) { return items.filter(item => item.attention && !item.seen_at); }

export function replyStatusLabel(item) { return STORY_STATUS[item?.status] || 'Отправлено'; }

// Что ученик может сделать дальше — без подсказки о верном ответе.
export function replyNextStep(item) {
  if (!item || item.status === 'correct') return '';
  if (item.status === 'pending') return 'Ждёт проверки учителя.';
  const left = Math.max(0, (item.attempt_limit || 5) - (item.attempts || 0));
  if (!item.open) return 'Приём ответов по этой сторис завершён.';
  if (!left) return 'Попытки закончились.';
  return item.status === 'clarify' ? `Можно дополнить в сторис · попыток: ${left}.` : `Можно отправить ещё раз в сторис · попыток: ${left}.`;
}

// Группировка для истории: сторис по времени последней отправки, внутри —
// сначала ответ, потом решение.
export function groupStoryReplies(items = []) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.story)) groups.set(item.story, { story: item.story, title: item.story_title, teacher_name: item.teacher_name, open: item.open, items: [] });
    groups.get(item.story).items.push(item);
  }
  return [...groups.values()].map(group => ({ ...group, items: group.items.sort((a, b) => (a.kind === 'answer' ? 0 : 1) - (b.kind === 'answer' ? 0 : 1)) }));
}

// Строка статуса в самом просмотре сторис: по каждому способу отправки.
// local — свежие ответы сервера на отправку из этого окна (ключ `${story}-${kind}`).
export function storySubmissionSummary(story, local = {}) {
  return ['answer', 'solution'].map(kind => local[`${story?.id}-${kind}`] || story?.submissions?.find(s => s.kind === kind)).filter(Boolean)
    .map(s => ({ kind: s.kind, status: s.status, text: `${REPLY_KIND[s.kind]}: ${replyStatusLabel(s)}`, feedback: s.status === 'pending' ? '' : s.feedback || '' }));
}
