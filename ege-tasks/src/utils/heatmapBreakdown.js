function getGroupKey(entry) {
  return entry.taskId || JSON.stringify([entry.variant, entry.id, entry.statement, entry.expected]);
}

function getAnswerKey(entry) {
  if (entry.skipped) return entry.correct ? 'credited-skip' : 'skipped';
  return JSON.stringify([entry.correct, entry.givenIsLatex, String(entry.given).trim()]);
}

export function groupHeatmapAnswers(rows, columnKey) {
  const groups = new Map();
  for (const row of rows) {
    for (const entry of row.cells.get(columnKey)?.entries || []) {
      const key = getGroupKey(entry);
      if (!groups.has(key)) groups.set(key, { key, task: entry, answers: new Map(), entries: [] });
      const group = groups.get(key);
      const answerKey = getAnswerKey(entry);
      if (!group.answers.has(answerKey)) {
        group.answers.set(answerKey, { key: answerKey, entry, people: new Map() });
      }
      group.answers.get(answerKey).people.set(row.key, row.name);
      group.entries.push({ entry, studentKey: row.key, name: row.name });
    }
  }

  return [...groups.values()].map(group => ({
    ...group,
    answers: [...group.answers.values()].sort((a, b) => b.people.size - a.people.size),
  }));
}

export function heatmapRemediationSelection(groups, title) {
  const recipients = new Map();
  const tasks = [];
  for (const group of groups) {
    if (!group.task.taskId) continue;
    const affected = new Set();
    let fail = 0;
    for (const { entry, studentKey, name } of group.entries) {
      if (entry.correct) continue;
      affected.add(studentKey);
      recipients.set(studentKey, { key: studentKey, name });
      fail++;
    }
    if (fail) tasks.push({
      taskId: group.task.taskId,
      code: group.task.code,
      fail,
      total: group.entries.length,
      rate: Math.round(fail / group.entries.length * 100),
      affected,
    });
  }
  return { title, tasks, recipients: [...recipients.values()] };
}
