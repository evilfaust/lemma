// Разбор ответов для Гермеса: какие номера и задачи не решены по теме журнала.
// Только чтение. Выборка попыток та же, что у journal-status (класс, тема,
// видимые онлайн-колонки, текущий состав), ответы — первая сдача до РНО.
const MODES = ['best', 'first', 'latest'];
const MAX_WRONG = 6;

function parse(record, field) {
  try { return JSON.parse(record.getString(field) || 'null'); } catch (_) { return null; }
}

function finished(attempt) {
  return ['submitted', 'corrected'].includes(attempt.getString('status'));
}

function isDrill(attempt) {
  const value = parse(attempt, 'drill_answers');
  return Array.isArray(value) && value.length > 0;
}

function ratio(attempt) {
  const max = attempt.getFloat('total');
  return attempt.getFloat('score') / (max > 0 ? max : 1e6);
}

function when(attempt) {
  return attempt.getString('submitted_at') || attempt.getString('created');
}

function pick(attempts, mode) {
  let chosen = null;
  for (const attempt of attempts) {
    if (!chosen) { chosen = attempt; continue; }
    if (mode === 'first' ? when(attempt) < when(chosen)
      : mode === 'latest' ? when(attempt) > when(chosen)
        : ratio(attempt) > ratio(chosen) || (ratio(attempt) === ratio(chosen) && when(attempt) > when(chosen))) {
      chosen = attempt;
    }
  }
  return chosen;
}

// Позиции задач в варианте: как taskPositions в resultsExport.js.
function variantPositions(variant) {
  const map = {};
  if (!variant) return map;
  const order = parse(variant, 'order');
  if (Array.isArray(order)) {
    order.forEach((entry, index) => {
      const id = typeof entry === 'string' ? entry : entry?.taskId;
      const position = typeof entry === 'string' ? index : Number(entry?.position);
      if (id && Number.isFinite(position) && map[id] === undefined) map[id] = position + 1;
    });
  }
  if (!Object.keys(map).length) variant.getStringSlice('tasks').forEach((id, index) => { map[id] = index + 1; });
  return map;
}

function mcVariant(test, attempt) {
  const variants = test ? parse(test, 'variants') : null;
  if (!Array.isArray(variants)) return null;
  const number = attempt.getString('mc_variant') || attempt.getString('variant');
  return variants.find(variant => String(variant?.number) === number) || null;
}

function mcPositions(variant) {
  const map = {};
  (variant?.tasks || []).forEach((task, index) => {
    const id = task?.task_id || task?.id;
    if (id) map[id] = index + 1;
  });
  return map;
}

// После РНО обычные поля хранят исправленный ответ, исходный — в снимке.
function firstTry(attempt, row) {
  const task = row.getString('task');
  const current = { answer_raw: row.getString('answer_raw'), is_correct: row.getBool('is_correct') };
  const remediation = parse(attempt, 'remediation');
  if (!remediation?.submitted_at || !remediation.answers) return { first: current, fixed: false };
  const retry = remediation.answers[task];
  if (remediation.applied) {
    const original = remediation.original_answers?.[task];
    return { first: original || current, fixed: !!retry && current.is_correct && !(original || current).is_correct };
  }
  return { first: current, fixed: !!retry?.is_correct && !current.is_correct };
}

function latestRows(rows) {
  const byKey = new Map();
  for (const row of rows) {
    const key = row.getString('attempt') + '|' + row.getString('task');
    const previous = byKey.get(key);
    const stamp = row.getString('updated') || row.getString('created');
    if (!previous || stamp >= (previous.getString('updated') || previous.getString('created'))) byKey.set(key, row);
  }
  return [...byKey.values()];
}

function shown(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

function percent(correct, total) {
  return total ? Math.round(correct / total * 100) : null;
}

function analyzeAnswers(app, owner, query) {
  const { loadTopic, byIds, normalize } = require(`${__hooks}/hermes_journal_lib.js`);
  const mode = query.mode || 'best';
  if (!MODES.includes(mode) || (query.student || '').length > 200) {
    throw new BadRequestError('Режим попыток: best, first или latest; имя ученика до 200 символов.');
  }
  const context = loadTopic(app, owner, query);
  if (context.reply) return context.reply;
  const { groupInfo, selected, columns, roster, issued } = context;

  let students = roster;
  const wanted = normalize(query.student);
  if (wanted) {
    const exact = roster.filter(student => normalize(student.getString('name')) === wanted);
    students = exact.length ? exact : roster.filter(student => normalize(student.getString('name')).includes(wanted));
    if (students.length !== 1) {
      return { group: groupInfo, topic: selected, error: students.length ? 'ambiguous_student' : 'student_not_found',
        students: students.map(student => student.getString('name')) };
    }
  }
  const nameOf = new Map(roster.map(student => [student.id, student.getString('name') || student.getString('username')]));

  // Одна попытка на ученика и колонку по выбранному режиму.
  const chosen = columns.map((column, i) => {
    const picked = [];
    let drill = 0;
    for (const student of students) {
      const list = issued[i].flatMap(entry => (entry.attempts.get(student.id) || []).map(attempt => ({ attempt, session: entry.session })))
        .filter(item => finished(item.attempt));
      const usable = list.filter(item => !isDrill(item.attempt));
      drill += list.length && !usable.length ? 1 : 0;
      const attempt = pick(usable.map(item => item.attempt), mode);
      if (attempt) picked.push({ student: student.id, attempt, session: usable.find(item => item.attempt === attempt).session });
    }
    return { picked, drill };
  });

  const attempts = chosen.flatMap(entry => entry.picked.map(item => item.attempt));
  const rows = latestRows(byIds(app, 'attempt_answers', 'attempt', attempts.map(attempt => attempt.id)));
  const byAttempt = new Map();
  for (const row of rows) {
    const list = byAttempt.get(row.getString('attempt')) || [];
    list.push(row);
    byAttempt.set(row.getString('attempt'), list);
  }
  const variants = new Map(byIds(app, 'variants', 'id',
    [...new Set(attempts.map(attempt => attempt.getString('variant')).filter(Boolean))]).map(row => [row.id, row]));
  const sessions = chosen.flatMap(entry => entry.picked.map(item => item.session));
  const mcTests = new Map(byIds(app, 'mc_tests', 'id',
    [...new Set(sessions.map(session => session.getString('mc_test')).filter(Boolean))]).map(row => [row.id, row]));
  const tasks = new Map(byIds(app, 'tasks', 'id', [...new Set(rows.map(row => row.getString('task')))]).map(row => [row.id, row]));
  const topicTitles = new Map(byIds(app, 'topics', 'id',
    [...new Set([...tasks.values()].map(task => task.getString('topic')).filter(Boolean))]).map(row => [row.id, row.getString('title')]));
  // tasks.subtopic — множественная связь.
  const subtopicTitles = new Map(byIds(app, 'subtopics', 'id',
    [...new Set([...tasks.values()].flatMap(task => task.getStringSlice('subtopic')).filter(Boolean))]).map(row => [row.id, row.getString('name')]));
  const subtopicOf = task => (task ? task.getStringSlice('subtopic') : []).map(id => subtopicTitles.get(id)).filter(Boolean).join(', ');

  const byTopic = new Map();
  const report = columns.map((column, i) => {
    const positions = new Map();
    const detail = [];
    let withoutAnswers = 0;
    for (const { student, attempt, session } of chosen[i].picked) {
      const answers = byAttempt.get(attempt.id) || [];
      if (!answers.length) { withoutAnswers++; continue; }
      const mc = session.getString('mc_test') ? mcVariant(mcTests.get(session.getString('mc_test')), attempt) : null;
      const where = mc ? mcPositions(mc) : variantPositions(variants.get(attempt.getString('variant')));
      const own = [];
      for (const row of answers) {
        const taskId = row.getString('task');
        const task = tasks.get(taskId);
        const position = where[taskId] || null;
        const { first, fixed } = firstTry(attempt, row);
        const options = position && mc ? mc.tasks?.[position - 1]?.options : null;
        const option = options && shown(first.answer_raw) !== null ? options[Number(first.answer_raw)] : null;
        const given = shown(option?.text ?? first.answer_raw);
        const expected = shown(options?.find(item => item?.is_correct)?.text ?? task?.getString('answer'));
        const correct = !!first.is_correct;
        own.push({ position, task_id: taskId, code: task?.getString('code') || '', given, expected, correct, fixed_in_remediation: fixed });

        const key = position ? String(position) : 'task:' + taskId;
        if (!positions.has(key)) positions.set(key, { position, total: 0, correct: 0, skipped: 0, tasks: new Map() });
        const cell = positions.get(key);
        if (!cell.tasks.has(taskId)) {
          cell.tasks.set(taskId, { task_id: taskId, code: task?.getString('code') || '', expected,
            topic: topicTitles.get(task?.getString('topic')) || '', subtopic: subtopicOf(task),
            total: 0, correct: 0, fixed_in_remediation: 0, wrong: new Map(), skipped: [] });
        }
        const item = cell.tasks.get(taskId);
        cell.total++; item.total++;
        if (fixed) item.fixed_in_remediation++;
        if (correct) { cell.correct++; item.correct++; }
        else if (given === null) { cell.skipped++; item.skipped.push(nameOf.get(student)); }
        else {
          const list = item.wrong.get(given) || [];
          list.push(nameOf.get(student));
          item.wrong.set(given, list);
        }
        const topicKey = item.topic + '|' + item.subtopic;
        const topicRow = byTopic.get(topicKey) || { topic: item.topic, subtopic: item.subtopic, total: 0, correct: 0 };
        topicRow.total++;
        if (correct) topicRow.correct++;
        byTopic.set(topicKey, topicRow);
      }
      if (wanted) {
        detail.push({ attempt: attempt.id, submitted_at: when(attempt), score: attempt.getFloat('score'),
          max_score: attempt.getFloat('total') || null, remediation: !!parse(attempt, 'remediation')?.submitted_at,
          answers: own.sort((a, b) => (a.position || 1e6) - (b.position || 1e6)) });
      }
    }
    const items = [...positions.values()].sort((a, b) => (a.position || 1e6) - (b.position || 1e6)).map(cell => ({
      position: cell.position, total: cell.total, correct: cell.correct, skipped: cell.skipped,
      percent: percent(cell.correct, cell.total),
      tasks: [...cell.tasks.values()].map(item => ({
        task_id: item.task_id, code: item.code, expected: item.expected, topic: item.topic, subtopic: item.subtopic,
        total: item.total, correct: item.correct, percent: percent(item.correct, item.total),
        fixed_in_remediation: item.fixed_in_remediation, skipped: item.skipped,
        wrong: [...item.wrong.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, MAX_WRONG)
          .map(([answer, names]) => ({ answer, count: names.length, students: names })),
        other_wrong: Math.max(0, item.wrong.size - MAX_WRONG),
      })),
    }));
    const result = { id: column.id, title: column.getString('title'), students: chosen[i].picked.length - withoutAnswers,
      without_answers: withoutAnswers, drill_only: chosen[i].drill };
    return wanted ? { ...result, attempts: detail } : { ...result, positions: items };
  });

  return {
    group: groupInfo, topic: selected, mode, student: wanted ? nameOf.get(students[0].id) : null,
    tests: report,
    by_topic: [...byTopic.values()].map(row => ({ ...row, percent: percent(row.correct, row.total) }))
      .sort((a, b) => a.percent - b.percent || b.total - a.total),
    policy: { answers: 'first_try_before_remediation', creates_records: false },
  };
}

module.exports = { analyzeAnswers, variantPositions, firstTry, pick, latestRows, mcVariant, mcPositions, parse, percent };
