/** Что можно сделать с тестом в его нынешнем состоянии — одно меню для списка и проверки. */
export function mainAction(row, canEdit) {
  if (row.phase === 'live' || row.phase === 'past') return { label: 'Результаты', name: 'results' };
  if (row.phase === 'cancelled') return row.submitted ? { label: 'Результаты', name: 'results' } : { label: 'Посмотреть', name: 'open' };
  if (!canEdit || row.phase === 'plan') return { label: 'Посмотреть', name: 'open' };
  if (row.phase === 'late') return { label: 'Выбрать новую дату', name: 'dates', tone: 'accent' };
  return row.empty ? { label: 'Собрать задачи', name: 'editor', tone: 'primary' } : { label: 'Проверить и опубликовать', name: 'open', tone: 'primary' };
}

const DATES = { late: '', draft: 'Даты и ученики', plan: 'Изменить даты', live: 'Изменить срок', past: 'Продлить срок' };

/** act(name, row); inside — меню стоит на экране самого теста. */
export function rowMenu(row, { act, canEdit, inside = false }) {
  const item = (label, name, more) => ({ label, run: () => act(name, row), ...more });
  const draft = row.state === 'draft', issued = row.state === 'published', regular = row.purpose === 'regular';
  const main = mainAction(row, canEdit).name;
  return [
    !inside && main !== 'open' && !row.empty && item('Открыть задачи', 'open'),
    !inside && !row.empty && item('Как видит ученик', 'look'),
    inside && (issued || row.submitted > 0) && row.phase !== 'plan' && item('Результаты', 'results'),
    canEdit && DATES[row.phase] && item(DATES[row.phase], 'dates'),
    canEdit && inside && row.phase === 'late' && item('Даты и ученики', 'dates'),
    canEdit && draft && (inside || !row.empty) && item('Редактор вариантов', 'editor', { hint: 'Несколько вариантов, порядок задач, чертежи' }),
    canEdit && issued && regular && item('Добавить учеников', 'students', { hint: 'Кого не было в классе при публикации' }),
    canEdit && regular && !row.empty && item('Повторить для другого класса', 'copy'),
    canEdit && !row.empty && item('Сохранить в «Мои работы»', 'save'),
    canEdit && 'line',
    canEdit && row.phase === 'plan' && item('Вернуть в черновики', 'withdraw', { hint: 'Ученики его ещё не видели' }),
    canEdit && row.phase === 'live' && item(row.intake_closed ? 'Открыть приём' : 'Закрыть приём', 'intake'),
    canEdit && item(draft ? 'Удалить черновик' : row.phase === 'cancelled' ? 'Удалить совсем' : 'Убрать тест', 'remove', { danger: true }),
  ].filter(Boolean);
}
