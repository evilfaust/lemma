const lib = require('./daily_tests_lib.js');
function conflicts(app, from, to) {
  const target = new Map(lib.rows(app, 'daily_test_assignments', 'student = {:s}', { s: to }).map(a => [a.getString('test'), a]));
  return lib.rows(app, 'daily_test_assignments', 'student = {:s}', { s: from }).filter(a => target.has(a.getString('test'))).map(a => {
    const test = lib.record(app, 'daily_tests', a.getString('test'));
    return { test: test.id, title: test.getString('title'), from: lib.assignmentView(a), to: lib.assignmentView(target.get(test.id)) };
  });
}
function preserve(app, donor, target, choice, student) {
  if (![donor.id, target.id].includes(choice)) {
    const error = new Error('Выберите зачётную попытку для каждого пересекающегося ЕДТ. Обе работы будут сохранены.');
    error.dailyTestConflict = true; throw error;
  }
  const other = choice === donor.id ? target : donor;
  const parent = lib.record(app, 'daily_tests', other.getString('test'));
  const tests = lib.rows(app, 'daily_tests', 'series = {:s}', { s: parent.getString('series') });
  const test = lib.create(app, 'daily_tests', { series: parent.getString('series'), purpose: 'retake', parent_test: parent.id,
    origin_assignment: choice, title: ('Сохранённая попытка · ' + parent.getString('title')).slice(0, 200),
    sequence: tests.reduce((max, t) => Math.max(max, t.getInt('sequence')), 0) + 1,
    state: 'cancelled', source_work: parent.getString('source_work'), opens_at: parent.getString('opens_at'), deadline: parent.getString('deadline'),
    strict_deadline: parent.getBool('strict_deadline'), intake_closed: true, published_at: parent.getString('published_at'),
    recipients: [student], snapshot: lib.json(parent, 'snapshot', {}) });
  other.set('test', test.id); other.set('student', student);
  other.set('reason', (other.getString('reason') + ' · Сохранено при объединении аккаунтов; зачётная попытка — в исходном тесте').slice(0, 500));
  app.save(other);
}
function moveSelections(app, from, to) {
  for (const test of lib.rows(app, 'daily_tests')) {
    const selected = lib.json(test, 'recipients', null);
    if (selected?.includes(from)) { test.set('recipients', [...new Set(selected.map(id => id === from ? to : id))].sort()); app.save(test); }
  }
  // Прочитанность уведомлений тоже переносится, без нарушения unique-индекса.
  const existing = new Set(lib.rows(app, 'daily_test_reads', 'student = {:s}', { s: to }).map(r => r.getString('event_key')));
  for (const read of lib.rows(app, 'daily_test_reads', 'student = {:s}', { s: from })) {
    if (existing.has(read.getString('event_key'))) app.delete(read);
    else { read.set('student', to); app.save(read); }
  }
}
module.exports = { conflicts, preserve, moveSelections };
