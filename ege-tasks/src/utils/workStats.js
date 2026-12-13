// Сводка карточек «Моих работ»: выдачи и попытки по каждой работе (v3.9.554).
//
// Форма на работу: { sessions, attempts, totalScore, totalMax, avgScore,
// session } — `session` = последняя выдача { id, is_open } (по ней бейдж
// «Приём открыт/закрыт»), null — выдач нет.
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

// Итог шапки страницы по видимым работам.
export function summarizeWorkStats(works = [], stats = {}) {
  let attempts = 0;
  let score = 0;
  let max = 0;
  for (const work of works) {
    const s = stats[work.id];
    if (!s) continue;
    attempts += s.attempts;
    score += s.totalScore;
    max += s.totalMax;
  }
  return {
    totalWorks: works.length,
    activeWorks: works.filter(w => !w.archived).length,
    totalAttempts: attempts,
    avgScore: max > 0 ? Math.round((score / max) * 100) : null,
  };
}
