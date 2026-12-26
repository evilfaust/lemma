// Сводка карточек «Моих работ»: выдачи и попытки по каждой работе (v3.9.554).
//
// Форма на работу: { sessions, attempts, totalScore, totalMax, avgScore,
// session } — `session` = последняя выдача { id, is_open } (по ней бейдж
// «Приём открыт/закрыт»), null — выдач нет.
//
// `fate` (v3.9.621) — где работу давали и сдали ли её: поля FATE_FIELDS хука
// (уроки, сдавшие, программы, варианты). Есть у каждой работы, даже без выдач;
// нет поля — хук на сервере ещё прежний, и страница показывает строку короче.
//
// Два источника с одним результатом: строки хука POST /api/lemma/work-stats
// (statsFromRows) и запасной путь — сырые записи выдач и попыток
// (statsFromRecords), если хук на сервер ещё не выложен.

export function emptyWorkStats() {
  return { sessions: 0, attempts: 0, totalScore: 0, totalMax: 0, avgScore: null, session: null };
}

function withAverage(stat) {
  stat.avgScore = stat.totalMax > 0 ? Math.round((stat.totalScore / stat.totalMax) * 100) : null;
  return stat;
}

/** Строки `fate` хука → объекты по работам. */
export function fateFromRows(fields = [], rows = []) {
  const out = {};
  for (const row of rows) {
    const fate = Object.fromEntries(fields.map((name, i) => [name, row[i]]));
    if (fate.work) out[fate.work] = fate;
  }
  return out;
}

// Средний балл — по сданным попыткам: у начатой максимум уже есть, а баллов нет.
export function withFate(stats, fates) {
  const out = { ...stats };
  for (const [work, fate] of Object.entries(fates)) {
    out[work] = {
      ...(stats[work] || emptyWorkStats()),
      avgScore: fate.max > 0 ? Math.round((fate.score / fate.max) * 100) : null,
      fate,
    };
  }
  return out;
}

// rows: [[работа, выдач, id последней, приём открыт 0|1, попыток, баллы, максимум], …]
export function statsFromRows(rows = []) {
  const out = {};
  for (const row of rows) {
    if (!Array.isArray(row) || !row[0]) continue;
    const [work, sessions, sessionId, isOpen, attempts, score, total] = row;
    out[work] = withAverage({
      sessions: Number(sessions) || 0,
      attempts: Number(attempts) || 0,
      totalScore: Number(score) || 0,
      totalMax: Number(total) || 0,
      avgScore: null,
      session: sessionId ? { id: sessionId, is_open: Boolean(Number(isOpen)) } : null,
    });
  }
  return out;
}

// sessions: записи work_sessions (id, work, created, is_open); attempts: (session, score, total)
export function statsFromRecords(sessions = [], attempts = []) {
  const out = {};
  const latest = {};
  const workOf = new Map();
  for (const s of sessions) {
    if (!s?.work) continue;
    workOf.set(s.id, s.work);
    const stat = out[s.work] || (out[s.work] = emptyWorkStats());
    stat.sessions += 1;
    const prev = latest[s.work];
    if (!prev || String(s.created) > String(prev.created)
      || (String(s.created) === String(prev.created) && s.id > prev.id)) {
      latest[s.work] = s;
    }
  }
  for (const a of attempts) {
    const stat = out[workOf.get(a?.session)];
    if (!stat) continue;
    stat.attempts += 1;
    stat.totalScore += Number(a.score) || 0;
    stat.totalMax += Number(a.total) || 0;
  }
  for (const [work, stat] of Object.entries(out)) {
    const s = latest[work];
    stat.session = s ? { id: s.id, is_open: Boolean(s.is_open) } : null;
    withAverage(stat);
  }
  return out;
}
