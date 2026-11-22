// Представление связанных результатов. Не создаёт сессий, попыток или копий ответов.
const lib = require('./daily_tests_lib.js');
function ordinary(app, auth, workId) {
  if (!workId || (auth.getString('role') !== 'superadmin' && !auth.getStringSlice('allowed_sections').includes('works'))) return [];
  const work = lib.rows(app, 'works', 'id = {:id}', { id: workId })[0];
  if (!work || (auth.getString('role') !== 'superadmin' && work.getString('owner') !== auth.id)) return [];
  const sessions = lib.rows(app, 'work_sessions', 'work = {:w}', { w: workId }), out = [];
  for (const session of sessions) for (const a of lib.rows(app, 'attempts', 'session = {:s}', { s: session.id })) {
    out.push({ id: a.id, source: a.getString('source') === 'scan' ? 'scan' : 'ordinary', session: session.id, work: workId,
      student: a.getString('student'), student_name: a.getString('student_name') || (a.getString('student') ? lib.record(app, 'students', a.getString('student')).getString('name') : 'Без имени'),
      title: work.getString('title'), state: a.getString('status') === 'started' ? 'started' : 'submitted', score: a.getFloat('score'), max_score: a.getFloat('total'),
      submitted_at: a.getString('submitted_at'), variant: a.getString('variant'), entry_mode: 'legacy', grading_state: a.getString('status') === 'started' ? 'pending' : 'graded',
      content_note: 'Исходная обычная работа; совпадение её текущего состава со снимком ЕДТ не подтверждено' });
  }
  return out;
}
module.exports = { ordinary };
