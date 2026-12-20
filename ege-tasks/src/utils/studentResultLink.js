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

/**
 * «Назад» с экрана результата: пришли из кабинета (главная, «Прогресс»,
 * урок — тот же сайт) — шаг назад по истории; открыли по внешней ссылке или
 * напрямую — на главную кабинета.
 */
export function backFromResult(win = window) {
  let sameSite = false;
  try {
    sameSite = !!win.document.referrer
      && new URL(win.document.referrer).origin === win.location.origin;
  } catch { sameSite = false; }
  if (sameSite && win.history.length > 1) win.history.back();
  else win.location.assign('/student/');
}
