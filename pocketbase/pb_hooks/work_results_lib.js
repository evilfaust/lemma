// Общие read-only адаптеры. Ответы, награды и физические попытки не копируются.
const lib = require('./daily_tests_lib.js');
function teacher(auth) {
  if (!auth || auth.collection().name !== 'teachers' || !['superadmin', 'editor', 'viewer'].includes(auth.getString('role'))) throw new ForbiddenError('Нужен доступ учителя');
}
function section(auth, allowed) {
  teacher(auth);
  if (auth.getString('role') !== 'superadmin' && !allowed.some(key => auth.getStringSlice('allowed_sections').includes(key))) throw new ForbiddenError('Нет доступа к этому виду работ');
}
const kinds = { work: ['works', 'work'], mc: ['mc_tests', 'mc_test'], trig: ['trig_mc_tests', 'trig_mc_test'] };
function authorize(auth, kind, row) {
  if (!Object.prototype.hasOwnProperty.call(kinds, kind)) throw new BadRequestError('Неизвестный вид результатов');
  section(auth, kind === 'trig' ? ['works', 'trig'] : ['works']);
  if (!row || (auth.getString('role') !== 'superadmin' && row.getString('owner') !== auth.id)) throw new ForbiddenError('Нет доступа к результатам этой работы');
  return { kind, id: row.id, title: row.getString('title'), row, field: kinds[kind][1] };
}
function access(app, auth, kind, id) {
  if (kind === 'session') {
    const session = lib.record(app, 'work_sessions', id);
    if (!session.getString('work') && !session.getString('mc_test') && !session.getString('trig_mc_test')) {
      teacher(auth);
      if (auth.getString('role') !== 'superadmin') throw new ForbiddenError('Невозможно определить владельца прежней выдачи без источника');
      return { kind: 'session', id: session.id, title: session.getString('student_title') || 'Прежняя выдача: источник удалён', row: session, field: 'id', session };
    }
    const source = session.getString('work') ? access(app, auth, 'work', session.getString('work'))
      : session.getString('mc_test') ? access(app, auth, 'mc', session.getString('mc_test')) : access(app, auth, 'trig', session.getString('trig_mc_test'));
    return { ...source, session };
  }
  if (!Object.prototype.hasOwnProperty.call(kinds, kind)) throw new BadRequestError('Неизвестный вид результатов');
  return authorize(auth, kind, lib.record(app, kinds[kind][0], id));
}

function chunks(app, collection, field, ids) {
  const values = [...new Set(ids.filter(Boolean))], out = [];
  for (let i = 0; i < values.length; i += 50) {
    const part = values.slice(i, i + 50), params = Object.fromEntries(part.map((id, n) => ['p' + n, id]));
    out.push(...lib.rows(app, collection, part.map((_, n) => field + ' = {:p' + n + '}').join(' || '), params));
  }
  return out;
}
function sessions(app, source) { return lib.rows(app, 'work_sessions', source.field + ' = {:id}', { id: source.id }); }
function sourceType(source) {
  const variants = lib.json(source.row, 'variants', []);
  return source.kind === 'trig' ? 'trig' : source.kind === 'mc' ? (Array.isArray(variants) && variants.some(v => Array.isArray(v?.tasks) && v.tasks.some(t => t?.key && !t.task_id)) ? 'drill' : 'mc') : 'ordinary';
}
function ordinaryRows(app, auth, source, selected) {
  const list = selected || sessions(app, source), attempts = chunks(app, 'attempts', 'session', list.map(s => s.id));
  const people = new Map(chunks(app, 'students', 'id', attempts.filter(a => !a.getString('student_name')).map(a => a.getString('student'))).map(s => [s.id, s.getString('name')]));
  const variants = new Map(chunks(app, 'variants', 'id', source.kind === 'work' ? attempts.map(a => a.getString('variant')) : []).map(v => [v.id, v.getInt('number')]));
  const groups = new Map(chunks(app, 'teaching_groups', 'id', list.flatMap(s => s.getStringSlice('groups'))).map(g => [g.id, g.getString('name')]));
  const bySession = new Map(list.map(s => [s.id, s]));
  const type = sourceType(source);
  return attempts.map(a => {
    const s = bySession.get(a.getString('session')), finished = ['submitted', 'corrected'].includes(a.getString('status'));
    const max = a.getFloat('total'), score = a.getFloat('score'), known = finished && max > 0 && Number.isFinite(score) && score >= 0 && score <= max;
    const scanned = a.getString('source') === 'scan';
    return { id: a.id, source: scanned ? (a.getString('blank_photo') ? 'scan' : 'paper') : type, source_type: type,
      session: s.id, work: source.kind === 'work' ? source.id : '', source_id: source.id,
      student: a.getString('student'), student_name: a.getString('student_name') || people.get(a.getString('student')) || 'Без имени',
      title: s.getString('student_title') || source.title, source_title: source.title, state: finished ? 'submitted' : 'started', grading_state: known ? 'graded' : finished ? 'incomplete' : 'pending',
      remediation: lib.json(a, 'remediation', null), score: known ? score : null, max_score: max > 0 ? max : null, submitted_at: a.getString('submitted_at'),
      variant: source.kind === 'work' ? variants.get(a.getString('variant')) || '' : a.get('mc_variant') || '', variant_id: a.getString('variant'), entry_mode: 'legacy',
      results_hidden: s.getBool('results_hidden'), group_ids: s.getStringSlice('groups'), group_names: s.getStringSlice('groups').map(id => groups.get(id)).filter(Boolean),
      execution: 'ordinary:' + a.id, link: { kind: 'session', id: s.id, attempt: a.id },
      content_note: source.kind === 'work' ? 'Текущий состав обычной работы может отличаться от снимка домашнего теста' : 'Результат исходной выдачи; правила попыток и наград сохранены' };
  });
}
function dailyRows(app, auth, tests) {
  lib.teacher(auth);
  const allSeries = new Map(chunks(app, 'daily_test_series', 'id', tests.map(t => t.getString('series'))).map(s => [s.id, s]));
  const allGroups = new Map(chunks(app, 'teaching_groups', 'id', [...allSeries.values()].map(s => s.getString('group'))).map(g => [g.id, g]));
  const visible = tests.filter(t => {
    const g = allGroups.get(allSeries.get(t.getString('series'))?.getString('group'));
    return g && (auth.getString('role') === 'superadmin' || g.getString('owner') === auth.id || g.getStringSlice('co_teachers').includes(auth.id));
  });
  const byTest = new Map(visible.map(t => [t.id, t]));
  return chunks(app, 'daily_test_assignments', 'test', visible.map(t => t.id)).map(a => {
    const test = byTest.get(a.getString('test')), series = allSeries.get(test.getString('series')), group = allGroups.get(series.getString('group'));
    return { ...lib.assignmentView(a), source: a.getString('result_source') === 'teacher' ? 'paper' : 'daily', source_type: 'daily',
      title: test.getString('title'), usage: test.getString('usage') || 'homework', series: series.id, test_state: test.getString('state'), group_ids: [group.id], group_names: [group.getString('name')],
      execution: a.getString('credit_kind') ? a.getString('credit_kind') + ':' + a.getString('credit_id') : 'daily:' + a.id,
      link: { kind: 'daily', id: a.id, series: series.id } };
  });
}
function overview(app, auth, kind, id) {
  teacher(auth);
  let source, rows;
  if (kind === 'daily_series') {
    lib.teacher(auth);const series = lib.seriesAccess(app, auth, id);source = { kind, id, title: series.getString('title') };
    rows = dailyRows(app, auth, lib.rows(app, 'daily_tests', 'series = {:s}', { s: id }));
  } else {
    const found = access(app, auth, kind, id);source = { kind: found.kind, id: found.id, title: found.title };rows = ordinaryRows(app, auth, found);
    if (auth.getString('role') === 'superadmin' || auth.getStringSlice('allowed_sections').includes('workspace')) {
      const linkedCredits = chunks(app, 'daily_test_assignments', 'credit_id', rows.map(a => a.id)).filter(a => a.getString('credit_kind') === 'ordinary');
      const linkedTests = chunks(app, 'daily_tests', 'id', linkedCredits.map(a => a.getString('test')));
      const originalTests = found.kind === 'work' ? lib.rows(app, 'daily_tests', 'source_work = {:w} || library_work.source_work = {:w}', { w: found.id }) : [];
      const tests = [...new Map([...originalTests, ...linkedTests].map(t => [t.id, t])).values()];
      rows.push(...dailyRows(app, auth, tests));
    }
  }
  return { source, requested: { kind, id }, results: rows, policy: { attempts: 'all', average: 'none', hidden_results: 'teacher_only', creates_records: false } };
}
module.exports = { authorize, sourceType, teacher, section, access, chunks, sessions, ordinaryRows, dailyRows, overview };
