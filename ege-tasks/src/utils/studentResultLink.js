/**
 * Экран результата работы у ученика — страница выдачи /student/<выдача>
 * (Лем, балл, значки, ошибки, РНО). Туда ведут «Последние результаты» на
 * главной, «История» в «Прогрессе» и «Подробнее» у результата в уроке.
 * Попытка без выдачи (старая запись) → null: остаётся разбор в «Прогрессе».
 */
export function attemptSessionId(attempt) {
  const s = attempt?.session;
  return (typeof s === 'string' ? s : s?.id) || attempt?.expand?.session?.id || null;
}

export function resultPagePath(attempt) {
  const id = attemptSessionId(attempt);
  return id ? `/student/${id}` : null;
}
