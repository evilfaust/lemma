import { drillAnswerRows } from './drillTest';
import { isFinishedAttempt, pickBestAttempts, studentKey, taskPositions } from './resultsExport';

const byName = new Intl.Collator('ru', { numeric: true });
const NO_TOPIC = '__no_topic__';

function submittedTime(attempt) {
  return Date.parse((attempt.submitted_at || attempt.created || '').replace(' ', 'T')) || 0;
}

export function selectHeatmapAttempts(attempts, mode, workBySession = new Map()) {
  const finished = attempts.filter(isFinishedAttempt);
  if (mode === 'all') return finished;

  const byWork = new Map();
  for (const attempt of finished) {
    const work = workBySession.get(attempt.session) ?? '';
    if (!byWork.has(work)) byWork.set(work, []);
    byWork.get(work).push(attempt);
  }
  return [...byWork.values()].flatMap(list => {
    if (mode === 'best') return pickBestAttempts(list);
    const latest = new Map();
    for (const attempt of list) {
      const key = studentKey(attempt);
      const previous = latest.get(key);
      if (!previous || submittedTime(attempt) > submittedTime(previous)) latest.set(key, attempt);
    }
    return [...latest.values()];
  });
}

function answerGroups(answers) {
  const byAttempt = new Map();
  const timestamp = record => record.updated || record.created || '';
  for (const answer of answers) {
    if (!byAttempt.has(answer.attempt)) byAttempt.set(answer.attempt, new Map());
    const byTask = byAttempt.get(answer.attempt);
    const task = answer.task || answer.id;
    const previous = byTask.get(task);
    if (!previous || timestamp(answer) >= timestamp(previous)) byTask.set(task, answer);
  }
  return byAttempt;
}

export function summarizeHeatmap(cells) {
  let correct = 0;
  let total = 0;
  let skipped = 0;
  for (const cell of cells) {
    if (!cell) continue;
    correct += cell.correct;
    total += cell.total;
    skipped += cell.skipped;
  }
  return { correct, total, skipped, percent: total ? Math.round(correct / total * 100) : null };
}

function addEntry(row, column, entry) {
  if (!row.cells.has(column)) row.cells.set(column, { correct: 0, total: 0, skipped: 0, entries: [] });
  const cell = row.cells.get(column);
  cell.entries.push(entry);
  cell.total++;
  if (entry.correct) cell.correct++;
  else if (entry.skipped) cell.skipped++;
}

function mcVariant(attempt, mcTest) {
  return mcTest?.variants?.find(variant => String(variant.number) === String(attempt.mc_variant ?? attempt.variant));
}

export function heatmapVariantNumber(attempt) {
  return attempt.expand?.variant?.number ?? attempt.mc_variant ?? (/^\d+$/.test(attempt.variant) ? attempt.variant : null);
}

function detail(attempt, values) {
  return {
    ...values,
    attemptId: attempt.id,
    sessionId: attempt.session,
    variant: heatmapVariantNumber(attempt),
    date: attempt.submitted_at || attempt.created,
    skipped: values.given == null || String(values.given).trim() === '',
  };
}

export function buildHeatmap({ attempts, answers, mode = 'best', byTopic = false, topics = [], workBySession, mcTest }) {
  const selected = selectHeatmapAttempts(attempts, mode, workBySession);
  const groups = answerGroups(answers);
  const rows = new Map();
  const columns = new Map();
  const topicRefs = new Map(topics.map((topic, index) => [topic.id, { title: topic.title, order: index }]));
  const addPosition = (number) => {
    if (Number.isInteger(number) && number > 0 && !columns.has(number)) {
      columns.set(number, { key: number, title: `Задание №${number}`, shortTitle: `№${number}`, order: number });
    }
  };

  for (const attempt of selected) {
    const key = studentKey(attempt);
    if (!rows.has(key)) {
      rows.set(key, {
        key, studentId: attempt.student || null,
        name: attempt.student_name?.trim() || 'Без имени', cells: new Map(), attemptCount: 0,
      });
    }
    const row = rows.get(key);
    row.attemptCount++;
    const variant = mcVariant(attempt, mcTest);
    if (!byTopic && Array.isArray(attempt.drill_answers)) {
      (variant?.tasks || []).forEach((_, index) => addPosition(index + 1));
      for (const answer of drillAnswerRows(attempt, mcTest)) {
        if (!columns.has(answer.position)) continue;
        addEntry(row, answer.position, detail(attempt, {
          id: answer.id, correct: answer.is_correct, given: answer.given, givenIsLatex: answer.givenIsLatex,
          statement: answer.question, statementMd: answer.statement, instruction: answer.instruction,
          expected: answer.answer, expectedIsLatex: true,
        }));
      }
      continue;
    }

    const positions = byTopic ? {} : taskPositions(attempt, mcTest);
    Object.values(positions).forEach(addPosition);
    for (const answer of groups.get(attempt.id)?.values() || []) {
      const task = answer.expand?.task;
      const column = byTopic ? (task?.topic || NO_TOPIC) : positions[answer.task];
      if (byTopic && !columns.has(column)) {
        const ref = topicRefs.get(column);
        columns.set(column, {
          key: column,
          title: ref?.title || task?.expand?.topic?.title || (column === NO_TOPIC ? 'Без темы' : 'Тема без названия'),
          order: ref?.order ?? Infinity,
        });
      }
      if (!columns.has(column)) continue;
      const options = variant?.tasks?.[column - 1]?.options;
      const option = answer.answer_raw !== '' && answer.answer_raw != null ? options?.[Number(answer.answer_raw)] : null;
      const correctOptionText = options?.find(item => item.is_correct)?.text;
      addEntry(row, column, detail(attempt, {
        id: answer.id, taskId: answer.task, code: task?.code, correct: !!answer.is_correct,
        given: option?.text ?? answer.answer_raw, givenIsLatex: !!option,
        expected: correctOptionText ?? task?.answer, expectedIsLatex: correctOptionText != null,
      }));
    }
  }

  return {
    rows: [...rows.values()].sort((a, b) => byName.compare(a.name, b.name)),
    columns: [...columns.values()].sort((a, b) => a.order - b.order || byName.compare(a.title, b.title)),
  };
}
