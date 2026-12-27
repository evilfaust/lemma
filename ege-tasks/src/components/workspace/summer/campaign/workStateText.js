// Слова о состоянии работы — одни в клетке таблицы и в её панели.

export const STATE_LABEL = {
  done: 'сдана',
  progress: 'начата, не сдана',
  late: 'не сдана, срок этапа прошёл',
  open: 'не начата',
  soon: 'этап ещё не начался',
  none: 'без выдачи',
};

export const STATE_TONE = {
  done: 'teal', progress: 'amber', late: 'rose', open: 'neutral', soon: 'neutral', none: 'neutral',
};

/** Коротко справа от названия: «8/12», «начата», «не сдана». Без факта — пусто. */
export function scoreText({ state, fact }) {
  if (state === 'done') return fact?.total ? `${fact.score}/${fact.total}` : 'сдана';
  if (state === 'progress') return 'начата';
  if (state === 'late') return 'не сдана';
  return '';
}
