// Домашние тесты (ЕДТ) для Гермеса: серии, кто сдал, аналитика, покрытие.
// Только чтение. Права и выборки — те же функции, что у учительского
// интерфейса (daily_tests_lib), владелец ключа Гермеса передаётся как учитель.
const STUDENT_LINK = 'https://student.oipav.ru/student/?v=daily-tests&assignment=';

function daily() {
  return require(`${__hooks}/daily_tests_lib.js`);
}

function normalize(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function validId(id) {
  return typeof id === 'string' && /^[a-z0-9]{15}$/.test(id);
}

function seriesId(query) {
  if (!validId(query.series)) throw new BadRequestError('Укажите ID серии домашних тестов.');
  return query.series;
}

function listSeries(app, owner) {
  return daily().teacherData(app, owner, '').series
    .filter(series => series.state === 'active')
    .map(series => ({ id: series.id, title: series.title, group: series.group, group_name: series.group_name,
      year: series.year, exam_type: series.exam_type }))
    .sort((a, b) => a.group_name.localeCompare(b.group_name, 'ru') || a.title.localeCompare(b.title, 'ru'));
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// Состояние назначения так, как его видит учитель в карточке теста.
function assignmentState(test, row, now) {
  const deadline = Date.parse(row.deadline || test.deadline);
  const due = Number.isFinite(deadline) && now >= deadline;
  if (row.exempt) return { status: 'exempt', reason: row.reason || '' };
  if (row.state === 'submitted') {
    const graded = row.grading_state === 'graded' && row.max_score > 0;
    // timeliness: on_time | late | unknown (ручной результат без времени).
    const late = row.timeliness === 'late' || (!row.timeliness && Number.isFinite(deadline) && Date.parse(row.submitted_at) > deadline);
    return { status: graded ? 'graded' : 'awaiting_review', score: graded ? row.score : null,
      max_score: graded ? row.max_score : null, percent: graded ? round(row.score / row.max_score * 100) : null,
      submitted_at: row.submitted_at, late, credited: row.credit_kind || '' };
  }
  const closed = test.intake_closed || row.attempt_blocked || (test.strict_deadline && due);
  return { status: row.state === 'started' ? 'started' : due ? 'overdue' : 'pending',
    deadline: row.deadline || test.deadline, ...(closed ? { closed: true } : { url: STUDENT_LINK + row.id }) };
}

function testStatus(app, owner, query, now = Date.now()) {
  const id = seriesId(query);
  const last = query.last ? Number(query.last) : 5;
  if (!Number.isInteger(last) || last < 1 || last > 50 || (query.test || '').length > 200) {
    throw new BadRequestError('Число тестов — от 1 до 50, фильтр названия — до 200 символов.');
  }
  const data = daily().teacherData(app, owner, id);
  const series = data.series.find(row => row.id === id);
  const names = new Map(data.students.map(student => [student.id, student.name]));
  const published = data.tests.filter(test => test.state === 'published')
    .sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at) || a.sequence - b.sequence);
  const opened = published.filter(test => Date.parse(test.opens_at) <= now);
  const filter = normalize(query.test);
  const matched = filter ? opened.filter(test => test.id === query.test || normalize(test.title).includes(filter)) : opened;
  const tests = matched.slice(-last);
  const byTest = new Map();
  for (const row of data.assignments) {
    const list = byTest.get(row.test) || [];
    list.push(row);
    byTest.set(row.test, list);
  }
  const debts = new Map();
  const report = tests.map(test => {
    const counts = { assigned: 0, graded: 0, awaiting_review: 0, started: 0, pending: 0, overdue: 0, exempt: 0 };
    let percents = 0;
    const students = (byTest.get(test.id) || []).map(row => {
      const state = assignmentState(test, row, now);
      const name = names.get(row.student) || row.student_name || 'Ученик';
      counts.assigned++;
      counts[state.status]++;
      if (state.percent !== null && state.percent !== undefined) percents += state.percent;
      if (['started', 'pending', 'overdue'].includes(state.status)) {
        const list = debts.get(name) || [];
        list.push({ test: test.id, title: test.title, ...state });
        debts.set(name, list);
      }
      return { name, ...state };
    }).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return { id: test.id, title: test.title, sequence: test.sequence, opens_at: test.opens_at, deadline: test.deadline,
      usage: test.usage, purpose: test.purpose, intake_closed: test.intake_closed, ...counts,
      average_percent: counts.graded ? round(percents / counts.graded) : null, students };
  });
  return {
    series: series ? { id: series.id, title: series.title, group_name: series.group_name, exam_type: series.exam_type } : { id },
    opened_tests: opened.length, matched_tests: matched.length, scheduled_tests: published.length - opened.length,
    tests: report,
    debts: [...debts.entries()].map(([name, items]) => ({ name, count: items.length, tests: items }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru')),
    server_now: new Date(now).toISOString(),
  };
}

function studentId(data, name) {
  const wanted = normalize(name);
  if (!wanted) return { id: '' };
  const people = new Map(data.students.map(student => [student.id, student.name]));
  for (const row of data.assignments) if (!people.has(row.student)) people.set(row.student, row.student_name);
  const all = [...people.entries()];
  const exact = all.filter(([, value]) => normalize(value) === wanted);
  const found = exact.length ? exact : all.filter(([, value]) => normalize(value).includes(wanted));
  if (found.length !== 1) return { error: found.length ? 'ambiguous_student' : 'student_not_found', students: found.map(([, value]) => value) };
  return { id: found[0][0], name: found[0][1] };
}

function analytics(app, owner, query) {
  const id = seriesId(query);
  const data = daily().teacherData(app, owner, id);
  const student = studentId(data, query.student);
  if (student.error) return student;
  const result = daily().analyticsData(app, owner, { series: id, from: query.from || '', to: query.to || '', student: student.id });
  return {
    series: result.series, scope: student.id ? student.name : 'class', period: { from: query.from || '', to: query.to || '' },
    summary: result.summary, comparison: result.comparison,
    ...(student.id ? {} : { students: result.students.map(({ id: _, ...row }) => row) }),
    timeline: result.timeline.map(({ assignment: _, ...row }) => row),
    questions: result.questions, subtopics: result.subtopics,
    repeated: result.repeated.map(row => ({ name: row.name, kind: row.kind, number: row.number, title: row.title,
      checked_tests: row.checked_tests, recent_errors: row.recent_errors, recent_percent: row.recent_percent,
      latest_correct: row.latest_correct, evidence: row.evidence.map(point => ({ title: point.title, opens_at: point.opens_at,
        score: point.score, max_score: point.max_score })) })),
    followups: result.followups.map(row => ({ title: row.title, purpose: row.purpose, assignments: row.assignments.length,
      submitted: row.assignments.filter(item => item.state === 'submitted').length })),
    policy: result.policy,
  };
}

function coverage(app, owner, query) {
  const id = seriesId(query);
  let result;
  try {
    result = require(`${__hooks}/daily_tests_extended_lib.js`).coverage(app, owner, id, { from: query.from || '', to: query.to || '' });
  } catch (error) {
    if (error.name === 'RangeError') throw new BadRequestError(error.message);
    throw error;
  }
  const topicIds = [...new Set(result.items.map(item => item.topic).filter(Boolean))];
  const topics = new Map();
  for (const topicId of topicIds) {
    try {
      const row = app.findRecordById('topics', topicId);
      topics.set(topicId, { title: row.getString('title'), number: row.getInt('ege_number') });
    } catch (_) { topics.set(topicId, { title: '', number: 0 }); }
  }
  const label = item => topics.get(item.topic) || { title: '', number: 0 };
  const order = (a, b) => label(a).number - label(b).number || a.title.localeCompare(b.title, 'ru');
  const covered = result.items.filter(item => item.tasks > 0).sort(order).map(item => ({
    number: label(item).number, topic: label(item).title, subtopic: item.title, tasks: item.tasks, tests: item.tests, recipients: item.recipients }));
  const missing = new Map();
  for (const item of result.items.filter(row => row.tasks === 0).sort(order)) {
    const key = item.topic;
    const entry = missing.get(key) || { number: label(item).number, topic: label(item).title, subtopics: [] };
    entry.subtopics.push(item.title);
    missing.set(key, entry);
  }
  return { tests: result.tests, untagged_tasks: result.untagged, period: { from: query.from || '', to: query.to || '' },
    covered, uncovered: [...missing.values()] };
}

function readHomework(app, owner, query) {
  if (query.mode === 'series') return { items: listSeries(app, owner) };
  if (query.mode === 'status') return testStatus(app, owner, query);
  if (query.mode === 'analytics') return analytics(app, owner, query);
  if (query.mode === 'coverage') return coverage(app, owner, query);
  throw new BadRequestError('Режим: series, status, analytics или coverage.');
}

module.exports = { readHomework, assignmentState };
