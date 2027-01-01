// Экран «Результаты» класса: ответы всех учеников по выданным тестам одним запросом.
// Условия заданий — отдельно и по одному номеру (conditions): за год их слишком много.
const lib = require('./daily_tests_lib.js');

// Пересдачи и повторения — личные работы ученика, в таблицы класса не входят.
const isShown = test => test.state !== 'draft' && test.purpose === 'regular';

function titles(app, collection, field, ids) {
  const rows = require('./work_results_lib.js').chunks(app, collection, 'id', ids);
  return Object.fromEntries(rows.map(row => [row.id, row.getString(field)]));
}

function results(app, auth, seriesId) {
  lib.teacher(auth);
  const series = lib.seriesAccess(app, auth, seriesId);
  const topics = new Set(), subtopics = new Set(), shown = new Set();
  const tests = lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id }, 'sequence').map(row => {
    const test = lib.testView(row);
    if (!isShown(test)) return test;
    shown.add(test.id);
    const variants = (lib.json(row, 'snapshot', {}).variants || []).map(variant => ({ number: variant.number, tasks: variant.tasks.map(task => {
      if (task.topic) topics.add(task.topic);
      (task.subtopics || []).forEach(id => subtopics.add(id));
      return { key: task.key, number: task.number, topic: task.topic || '', subtopics: task.subtopics || [], answer: task.answer || '',
        max_score: task.max_score, manual: task.grading_mode === 'manual' };
    }) }));
    return { ...test, variants };
  });
  const credit = require('./daily_test_credit_lib.js');
  const assignments = lib.rows(app, 'daily_test_assignments', 'test.series = {:s}', { s: series.id }).map(row => {
    const view = lib.assignmentView(row);
    if (!shown.has(view.test)) return view;
    if (view.state === 'started') return { ...view, filled: Object.values(lib.json(row, 'responses', {})).filter(value => String(value || '').trim()).length };
    if (view.state !== 'submitted') return view;
    return { ...view, responses: credit.responses(app, row), results: lib.json(row, 'results', []), overrides: lib.json(row, 'teacher_overrides', {}) };
  });
  const students = lib.roster(app, lib.groupAccess(app, auth, series.getString('group')), Date.now())
    .map(student => ({ id: student.id, name: student.getString('name') || student.id })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return { series: lib.seriesView(app, series), tests, assignments, students, server_now: new Date().toISOString(),
    topics: titles(app, 'topics', 'title', [...topics]), subtopics: titles(app, 'subtopics', 'name', [...subtopics]) };
}

/** Условия одного номера во всех выданных тестах класса. */
function conditions(app, auth, seriesId, value) {
  lib.teacher(auth);
  const series = lib.seriesAccess(app, auth, seriesId), number = Number(value), items = [];
  if (!Number.isInteger(number) || number < 1) throw new BadRequestError('Укажите номер задания');
  for (const row of lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id })) {
    if (!isShown(lib.testView(row))) continue;
    for (const variant of lib.json(row, 'snapshot', {}).variants || []) for (const task of variant.tasks) {
      if (task.number === number) items.push({ test: row.id, variant: variant.number, statement_md: task.statement_md || '', image: task.image || '', show_image: !!task.show_image });
    }
  }
  return { number, items, file_token: auth.newFileToken() };
}
module.exports = { results, conditions };
