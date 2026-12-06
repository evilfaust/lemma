export function aggregateTaskErrors(answers, attempts, workBySession, workIds) {
  const workIndex = new Map(workIds.map((id, index) => [id, index]));
  const indexByAttempt = new Map(attempts.map((attempt) => [
    attempt.id, workIndex.get(workBySession.get(attempt.session)),
  ]));
  const latest = new Map();
  for (const answer of answers) {
    if (!answer.task || indexByAttempt.get(answer.attempt) == null) continue;
    const key = `${answer.attempt}/${answer.task}`;
    const previous = latest.get(key);
    if (!previous || (answer.updated || answer.created || '') >= (previous.updated || previous.created || '')) {
      latest.set(key, answer);
    }
  }

  const byTask = new Map();
  for (const answer of latest.values()) {
    if (!byTask.has(answer.task)) byTask.set(answer.task, { total: 0, wrong: 0, works: new Set() });
    const cell = byTask.get(answer.task);
    cell.total++;
    if (answer.is_correct) continue;
    cell.wrong++;
    cell.works.add(indexByAttempt.get(answer.attempt));
  }
  return [...byTask].map(([task_id, cell]) => ({
    task_id, total: cell.total, wrong: cell.wrong, work_indexes: [...cell.works],
  }));
}
