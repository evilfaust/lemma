// Дедлайн действует только при явно включённом строгом сроке.

// Сколько ещё сервер принимает введённое до срока (session_deadline_lib.js).
export const SUBMIT_GRACE_MS = 60000;

const DAY_MS = 86400000;
// PocketBase отдаёт дату с пробелом вместо «T» — старый Safari такую не читает.
const parseTime = (value) => Date.parse(String(value || '').replace(' ', 'T'));

// Часы школьного компьютера могут врать на минуты, а срок считает сервер.
// Поправку берём из времени записи, которую сервер только что сохранил.
let clockOffset = 0;
export function noteServerTime(stamp, now = Date.now()) {
  const offset = parseTime(stamp) - now;
  if (!Number.isFinite(offset) || Math.abs(offset) > DAY_MS) return;
  clockOffset = Math.abs(offset) < 3000 ? 0 : offset;
}
export const serverNow = () => Date.now() + clockOffset;

/** Сколько мс до строгого срока (после него — отрицательное); null — срок не строгий. */
export function strictTimeLeft(session, now = serverNow()) {
  const deadline = parseTime(session?.deadline);
  return session?.strict_deadline === true && Number.isFinite(deadline) ? deadline - now : null;
}

export function deadlinePassed(session, now = serverNow()) {
  const left = strictTimeLeft(session, now);
  return left !== null && left <= 0;
}

export function intakeClosedReason(session, now = serverNow()) {
  if (session?.is_open === false) return 'Учитель закрыл приём ответов.';
  return deadlinePassed(session, now) ? 'Срок сдачи истёк. Приём ответов закрыт.' : '';
}

/** Почему нельзя отправить начатую попытку: на неё после срока есть ещё минута. */
export const submitClosedReason = (session, now = serverNow()) => intakeClosedReason(session, now - SUBMIT_GRACE_MS);

/** «1:05:09», «4:07» */
export function formatTimeLeft(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(total % 60)}` : `${minutes}:${two(total % 60)}`;
}

export function attemptElapsedSeconds(attempt, now = serverNow()) {
  const start = parseTime(attempt?.started_at || attempt?.created);
  return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : 0;
}
