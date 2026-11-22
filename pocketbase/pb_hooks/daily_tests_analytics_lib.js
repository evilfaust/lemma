// Чистые расчёты аналитики ЕДТ. Никаких ответов/решений в выходных данных.
const round = value => Math.round(value * 10) / 10;
const valid = value => typeof value === 'number' && Number.isFinite(value);
const graded = row => row.state === 'submitted' && row.grading_state === 'graded'
  && valid(row.score) && valid(row.max_score) && row.max_score > 0 && row.score >= 0 && row.score <= row.max_score;

function dateRange(from = '', to = '') {
  const read = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Укажите период в формате ГГГГ-ММ-ДД');
    const ms = Date.parse(value + 'T00:00:00+03:00');
    if (!Number.isFinite(ms) || new Date(ms + 10800000).toISOString().slice(0, 10) !== value) throw new RangeError('Некорректная дата периода');
    return ms;
  };
  const start = from ? read(from) : -Infinity;
  const end = to ? read(to) + 86400000 : Infinity;
  if (start >= end) throw new RangeError('Начало периода должно быть не позже конца');
  return { start, end };
}

const executionKey = row => row.credit_kind ? row.credit_kind + ':' + row.credit_id : row.id ? 'daily:' + row.id : row;
function uniqueExecutions(rows) { const seen = new Set(); return [...rows].sort((a, b) => Number(!!a.credit_kind) - Number(!!b.credit_kind)).filter(row => { const key = executionKey(row); if (seen.has(key)) return false; seen.add(key); return true; }); }

function summarize(rows, tests, now) {
  const result = { total: 0, required: 0, scheduled: 0, submitted: 0, graded: 0, awaiting_review: 0, started: 0,
    due: 0, on_time_due: 0, overdue: 0, exempt: 0, cancelled: 0, average_percent: null, average_score: null, invalid_scores: 0, unique_executions: 0, score_only_results: 0 };
  let scores = 0, percentages = 0;
  const preferred = new Set(uniqueExecutions(rows.filter(row => graded(row) && !row.exempt && tests.get(row.test)?.state === 'published' && Date.parse(tests.get(row.test).opens_at) <= now)));
  for (const row of rows) {
    const test = tests.get(row.test);
    if (!test || test.state === 'draft') continue;
    result.total++;
    if (test.state === 'cancelled') { result.cancelled++; continue; }
    if (row.exempt) { result.exempt++; continue; }
    if (Date.parse(test.opens_at) > now) { result.scheduled++; continue; }
    result.required++;
    const deadline = Date.parse(row.deadline || test.deadline);
    const due = Number.isFinite(deadline) && now >= deadline;
    if (due) result.due++;
    if (row.state === 'submitted') {
      result.submitted++;
      if (due && (row.timeliness === 'on_time' || (!row.timeliness && Date.parse(row.submitted_at) <= deadline))) result.on_time_due++;
      if (graded(row)) {
        result.graded++; if (row.entry_mode === 'score') result.score_only_results++;
        if (preferred.has(row)) { result.unique_executions++; scores += row.score; percentages += row.score / row.max_score * 100; }
      } else {
        if (row.grading_state === 'graded') result.invalid_scores++;
        else result.awaiting_review++;
      }
    } else {
      if (row.state === 'started') result.started++;
      if (due) result.overdue++;
    }
  }
  if (result.unique_executions) {
    result.average_percent = round(percentages / result.unique_executions);
    result.average_score = round(scores / result.unique_executions);
  }
  return result;
}

function comparison(values) {
  if (values.length < 6) return { delta_pp: null, recent: null, previous: null, required_tests: 6, available_tests: values.length };
  const mean = rows => rows.reduce((sum, value) => sum + value, 0) / rows.length;
  const recent = mean(values.slice(-3)), previous = mean(values.slice(-6, -3));
  return { delta_pp: round(recent - previous), recent: round(recent), previous: round(previous), required_tests: 6, available_tests: values.length };
}

function analyze(tests, assignments, options = {}) {
  const now = options.now ?? Date.now(), labels = options.labels || {};
  const range = dateRange(options.from, options.to);
  const visible = tests.filter(test => test.state !== 'draft' && Date.parse(test.opens_at) >= range.start && Date.parse(test.opens_at) < range.end)
    .sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at) || (a.sequence || 0) - (b.sequence || 0) || a.id.localeCompare(b.id));
  const byId = new Map(visible.map(test => [test.id, test]));
  const allTests = new Map(tests.map(test => [test.id, test]));
  const byStudent = new Map();
  const allNames = new Map(), nameDates = new Map();
  for (const row of assignments) {
    const date = Date.parse(allTests.get(row.test)?.opens_at) || 0;
    if (!allNames.has(row.student) || date >= nameDates.get(row.student)) {
      allNames.set(row.student, row.student_name || 'Ученик'); nameDates.set(row.student, date);
    }
    if (!byId.has(row.test)) continue;
    const list = byStudent.get(row.student) || []; list.push(row); byStudent.set(row.student, list);
  }
  const active = row => {
    const test = byId.get(row.test);
    return test?.state === 'published' && !row.exempt && Date.parse(test.opens_at) <= now;
  };
  const orderedGrades = rows => uniqueExecutions(rows.filter(row => active(row) && graded(row))
    .sort((a, b) => Date.parse(byId.get(a.test).opens_at) - Date.parse(byId.get(b.test).opens_at) || a.test.localeCompare(b.test)));
  const students = [...allNames].map(([id, name]) => {
    const rows = byStudent.get(id) || [];
    return { id, name, ...summarize(rows, byId, now), comparison: comparison(orderedGrades(rows).map(row => row.score / row.max_score * 100)) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const scoped = assignments.filter(row => byId.has(row.test) && (!options.student || row.student === options.student));
  const summary = summarize(scoped, byId, now);
  const timeline = visible.map(test => {
    const counts = summarize(scoped.filter(row => row.test === test.id), byId, now);
    return { test: test.id, title: test.title, opens_at: test.opens_at, sequence: test.sequence,
      assignment: options.student ? scoped.find(row => row.test === test.id)?.id || '' : '', ...counts };
  }).filter(point => point.total > 0);
  const rawPercentages = new Map();
  for (const row of uniqueExecutions(scoped.filter(row => active(row) && graded(row)))) {
    const values = rawPercentages.get(row.test) || []; values.push(row.score / row.max_score * 100); rawPercentages.set(row.test, values);
  }
  const trendValues = timeline.filter(point => rawPercentages.has(point.test)).map(point => {
    const values = rawPercentages.get(point.test); return values.reduce((sum, value) => sum + value, 0) / values.length;
  });
  const questions = new Map(), subtopics = new Map(), exposures = new Map();
  let incomplete = 0, invalidRows = 0;
  const add = (map, key, info, row, result, kind) => {
    const entry = map.get(key) || { ...info, checked: 0, correct: 0, partial: 0, wrong: 0, score: 0, max_score: 0 };
    entry.checked++; entry.score += result.score; entry.max_score += result.max_score;
    if (result.score === result.max_score) entry.correct++;
    else if (result.score === 0) entry.wrong++;
    else entry.partial++;
    map.set(key, entry);
    const exposureKey = row.student + '|' + kind + '|' + key;
    let group = exposures.get(exposureKey);
    if (!group) { group = { student: row.student, kind, ...info, tests: new Map() }; exposures.set(exposureKey, group); }
    const test = byId.get(row.test);
    const attempt = group.tests.get(row.test) || { test: row.test, assignment: row.id, title: test.title, opens_at: test.opens_at, score: 0, max_score: 0 };
    attempt.score += result.score; attempt.max_score += result.max_score; group.tests.set(row.test, attempt);
  };
  for (const row of uniqueExecutions(scoped.filter(row => active(row) && graded(row) && row.entry_mode !== 'score'))) {
    if (!active(row) || !graded(row) || row.entry_mode === 'score') continue;
    const seen = new Set();
    let max = 0, score = 0;
    for (const result of Array.isArray(row.results) ? row.results : []) {
      if (!result || !Number.isInteger(result.number) || result.number < 1 || !valid(result.score) || !valid(result.max_score)
        || result.max_score <= 0 || result.score < 0 || result.score > result.max_score || typeof result.key !== 'string' || seen.has(result.key)) {
        invalidRows++; continue;
      }
      seen.add(result.key); max += result.max_score; score += result.score;
      const name = labels.questions?.[result.number] || `Задание №${result.number}`;
      add(questions, result.number, { number: result.number, title: name }, row, result, 'number');
      const ids = [...new Set((Array.isArray(result.subtopics) ? result.subtopics : []).filter(id => typeof id === 'string' && id))];
      for (const id of ids.length ? ids : ['']) {
        add(subtopics, result.number + ':' + id, { id: result.number + ':' + id, subtopic: id, number: result.number,
          title: id ? labels.subtopics?.[id] || 'Подтема без названия' : 'Подтема не указана' }, row, result, 'subtopic');
      }
    }
    if (Math.abs(max - row.max_score) > 1e-6 || Math.abs(score - row.score) > 1e-6) incomplete++;
  }
  const finish = rows => [...rows.values()].map(entry => ({ ...entry, percent: round(entry.score / entry.max_score * 100) }));
  const repeated = [];
  for (const group of exposures.values()) {
    // Без разметки подтипа достаточно строки по номеру, не дублируем её.
    if (group.kind === 'subtopic' && !group.subtopic) continue;
    const ordered = [...group.tests.values()].sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at) || a.test.localeCompare(b.test));
    const recent = ordered.slice(-3);
    const errors = recent.filter(point => point.score < point.max_score).length;
    if (recent.length < 3 || errors < 2) continue;
    repeated.push({ student: group.student, name: allNames.get(group.student), kind: group.kind, number: group.number,
      subtopic: group.subtopic || '', title: group.title, checked_tests: ordered.length, recent_checked: 3, recent_errors: errors,
      recent_percent: round(recent.reduce((sum, point) => sum + point.score / point.max_score, 0) / 3 * 100),
      latest_correct: recent[2].score === recent[2].max_score, evidence: recent });
  }
  repeated.sort((a, b) => b.recent_errors - a.recent_errors || a.name.localeCompare(b.name, 'ru') || a.number - b.number);
  return { summary: { ...summary, incomplete_results: incomplete, invalid_result_rows: invalidRows }, students, timeline,
    comparison: comparison(trendValues),
    questions: finish(questions).sort((a, b) => a.number - b.number),
    subtopics: finish(subtopics).sort((a, b) => a.number - b.number || a.title.localeCompare(b.title, 'ru')),
    repeated, scope: options.student || 'class', policy: { repeated_window: 3, repeated_errors: 2, trend_window: 3, trend_required: 6 } };
}

module.exports = { analyze, dateRange, summarize, comparison };
