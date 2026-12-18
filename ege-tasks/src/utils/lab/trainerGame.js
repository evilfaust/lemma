/**
 * Тренажёры лаборатории: общий ход задания (жизни, ошибки по шагам, показ
 * шага) и прогресс ученика. Всё чистое, без React и сети.
 *
 * 🚨 Очки, звёзды и прогресс (`scoreTask`, `starsFor`, `applyTaskResult`)
 * продублированы на сервере в `pocketbase/pb_hooks/lab_trainer_lib.js`:
 * сервер — источник истины для ученика, клиентская копия — пробный режим
 * учителя и мгновенный отклик. Копии сверяет `labTrainerServer.test.js`.
 */

export const LIVES = 3;
export const LOG_LIMIT = 40;

export const totalErrors = (errors) => Object.values(errors || {}).reduce((s, n) => s + n, 0);

/** Очки за задание. streak — серия чистых заданий до этого. */
export function scoreTask(errors, streak = 0) {
  if (errors >= LIVES) return { points: 0, streak: 0, failed: true };
  if (errors === 0) { const next = streak + 1; return { points: 100 + 10 * (next - 1), streak: next, failed: false }; }
  return { points: [100, 70, 40][errors], streak: 0, failed: false };
}

export const starsFor = (levelErrors) => (levelErrors <= 1 ? 3 : levelErrors <= 4 ? 2 : 1);

// ─── Ход задания ─────────────────────────────────────────────────────────────
/** Общие поля хода: тренажёр дописывает свои. */
export function baseRound(task, level, steps, { streak = 0 } = {}) {
  return {
    task, level, steps, si: 0,
    hearts: LIVES, errors: {}, shown: [], failed: false, done: false, revealed: false,
    streakBefore: streak, msg: null, result: null,
  };
}

export const currentStep = (state) => state.steps[state.si];

/**
 * Ошибка на текущем шаге: минус жизнь; последняя — шаг показывается
 * (`reveal(s)` ставит правильный вариант) и ждёт «Дальше».
 */
export function failStep(s, text, reveal) {
  const step = currentStep(s);
  s.errors = { ...s.errors, [step]: (s.errors[step] || 0) + 1 };
  s.hearts = Math.max(0, s.hearts - 1);
  if (s.hearts === 0) {
    s.failed = true;
    reveal(s);
    s.revealed = true;
    if (!s.shown.includes(step)) s.shown = [...s.shown, step];
    s.msg = { kind: 'err', text: `${text}\n\n**Жизни на это задание закончились.** Показан правильный вариант — разберись и нажми «Дальше».` };
  } else s.msg = { kind: 'err', text };
}

/** Задание решено: очки и сообщение. tail — что дописать к «Верно!». */
export function finishRound(s, tail = '') {
  s.done = true;
  s.revealed = false;
  const sc = scoreTask(totalErrors(s.errors), s.streakBefore);
  s.result = { points: sc.points, streak: sc.streak, failed: sc.failed };
  s.msg = sc.failed
    ? { kind: 'info', text: `Задание разобрано. Очков за него нет — следующее получится.${tail ? `\n\n${tail}` : ''}` }
    : { kind: 'ok', text: `Верно! +${sc.points} очков.${sc.streak > 1 ? ` Серия без ошибок: ${sc.streak}.` : ''}${tail ? `\n\n${tail}` : ''}` };
}

/** Следующий шаг (или конец задания — `finish(s)`). */
export function advanceStep(s, okText, finish) {
  if (s.si < s.steps.length - 1) {
    s.si++;
    s.revealed = false;
    s.msg = okText ? { kind: 'ok', text: okText } : null;
  } else finish(s);
}

/** Что уходит на сервер после задания. */
export function roundPayload(state, taskNo) {
  return {
    level: state.level, taskNo, tex: state.task.tex,
    errors: { ...state.errors }, shown: state.shown.slice(), steps: state.steps.slice(),
  };
}

// ─── Прогресс ────────────────────────────────────────────────────────────────
export function emptyProgress() {
  return { v: 1, best: {}, run: {}, steps: {}, tasks: 0, clean: 0, failed: 0, log: [] };
}

export const ratingOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.score || 0), 0);
export const starsOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.stars || 0), 0);
export const levelsDone = (p) => Object.keys(p?.best || {}).length;

/**
 * Итог задания → новый прогресс. cfg = { steps, tasks } — шаги тренажёра и
 * заданий на уровне. 🚨 Копия на сервере (`applyTaskResult` в
 * lab_trainer_lib.js) должна давать тот же результат — сверяет тест.
 * Бросает ошибку с кодом 409, если номер задания разошёлся с прогрессом
 * (вторая вкладка, повторная отправка).
 */
export function applyTaskResult(progress, payload, cfg, now = new Date().toISOString()) {
  const keys = cfg.steps;
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  const level = payload.level;
  const run = p.run[level] || { taskNo: 0, score: 0, lvErr: 0, streak: 0 };
  if (payload.taskNo !== run.taskNo) {
    const e = new Error('Прогресс изменился на другом устройстве');
    e.status = 409;
    throw e;
  }
  const errors = {};
  for (const k of keys) if (payload.errors?.[k]) errors[k] = payload.errors[k];
  const total = totalErrors(errors);
  const sc = scoreTask(total, run.streak);
  const shown = keys.filter(k => (payload.shown || []).includes(k));
  for (const k of keys.filter(k => (payload.steps || []).includes(k))) {
    const st = p.steps[k] || { tasks: 0, errors: 0, shown: 0 };
    st.tasks += 1;
    st.errors += errors[k] || 0;
    st.shown += shown.includes(k) ? 1 : 0;
    p.steps[k] = st;
  }
  p.tasks += 1;
  if (total === 0) p.clean += 1;
  if (sc.failed) p.failed += 1;
  p.log = [{ level, taskNo: run.taskNo, tex: payload.tex, errors: total, byStep: errors, shown, failed: sc.failed, points: sc.points, at: now }, ...p.log].slice(0, LOG_LIMIT);

  const next = { taskNo: run.taskNo + 1, score: run.score + sc.points, lvErr: run.lvErr + total, streak: sc.streak };
  let levelDone = null;
  if (next.taskNo >= cfg.tasks) {
    const stars = starsFor(next.lvErr);
    const old = p.best[level] || { stars: 0, score: 0, passes: 0 };
    levelDone = { stars, score: next.score, errors: next.lvErr, newBest: next.score > old.score, record: Math.max(old.score, next.score) };
    p.best[level] = { stars: Math.max(old.stars, stars), score: Math.max(old.score, next.score), passes: (old.passes || 0) + 1, at: now };
    delete p.run[level];
  } else p.run[level] = next;
  p.updatedAt = now;
  return { progress: p, outcome: { ...sc, levelDone } };
}

/** Начать уровень заново: незаконченный проход стирается. */
export function restartLevel(progress, level) {
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  delete p.run[level];
  return p;
}
