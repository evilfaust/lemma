function normalize(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function byIds(app, collection, field, ids, filter = '', params = {}) {
  const records = [];
  for (let offset = 0; offset < ids.length; offset += 40) {
    const values = { ...params };
    const clauses = ids.slice(offset, offset + 40).map((id, i) => {
      values['id' + i] = id;
      return `${field} = {:id${i}}`;
    });
    const where = '(' + clauses.join(' || ') + ')' + (filter ? ' && ' + filter : '');
    records.push(...app.findRecordsByFilter(collection, where, 'id', 0, 0, values));
  }
  return records;
}

function currentRoster(app, group) {
  if (group.getString('kind') === 'course') {
    const rows = app.findRecordsByFilter('course_members', 'course = {:g} && active = true', 'id', 0, 0, { g: group.id });
    return byIds(app, 'students', 'id', rows.map(row => row.getString('student')));
  }
  const rows = app.findRecordsByFilter('group_memberships', 'group = {:g}', 'id', 0, 0, { g: group.id });
  const members = new Set(rows.map(row => row.getString('student')));
  const activeIds = rows.filter(row => (row.getString('status') || 'active') === 'active')
    .map(row => row.getString('student'));
  const students = byIds(app, 'students', 'id', activeIds);
  // Старые записи могли получить указатель на класс до появления журнала членств.
  const pointed = app.findRecordsByFilter('students', 'teaching_group = {:g}', 'id', 0, 0, { g: group.id });
  return students.concat(pointed.filter(student => !members.has(student.id)));
}

function attemptWindow(group) {
  const year = Number(group.getString('year').match(/\d{4}/)?.[0]);
  return year >= 1900 && year <= 2999 ? [`${year}-08-01 00:00:00.000Z`, `${year + 1}-08-01 00:00:00.000Z`] : null;
}

function attemptsFor(app, roster, sessions, window) {
  const allowed = new Set(roster.filter(student => !student.getBool('external')).map(student => student.id));
  const attempts = byIds(app, 'attempts', 'session', sessions.map(session => session.id),
    window ? 'created >= {:from} && created < {:to}' : '', window ? { from: window[0], to: window[1] } : {});
  const result = new Map(sessions.map(session => [session.id, new Map()]));
  for (const attempt of attempts) {
    const student = attempt.getString('student');
    if (!allowed.has(student)) continue;
    const byStudent = result.get(attempt.getString('session'));
    const list = byStudent.get(student) || [];
    list.push(attempt);
    byStudent.set(student, list);
  }
  return result;
}

function decodeMark(value) {
  if (value === '—') return { status: 'exempt' };
  if (value === 'w') return { status: 'retake' };
  if (value === 'н') return { status: 'absent' };
  // В онлайн-колонках ручное число хранится процентом. Записи с модификатором
  // оценки и дозачёты показываются отдельно, как в журнале.
  const grades = value.split('/').map(part => part.trim()).map(part => {
    const grade = /^(\.?)([1-5])([+\-=]?)$/.exec(part);
    if (grade && (grade[1] || grade[3])) {
      return { value: Number(grade[2]), status: grade[1] ? 'retake' : 'submitted', grade: grade[2] + grade[3] };
    }
    if (/^\d+(?:\.\d+)?$/.test(part)) return { value: Number(part), status: 'submitted' };
    return null;
  });
  return grades.reduce((best, grade) => grade && (!best || grade.value >= best.value) ? grade : best, null);
}

const finished = attempt => ['submitted', 'corrected'].includes(attempt.getString('status'));
const started = attempt => attempt.getString('status') === 'started';

function bestFinished(rows) {
  let best = null;
  for (const row of rows) {
    for (const attempt of row.attempts) {
      if (!finished(attempt)) continue;
      const score = attempt.getFloat('score');
      const max = attempt.getFloat('total');
      const ratio = score / (max > 0 ? max : 1e6);
      const created = attempt.getString('created');
      if (!best || ratio > best.ratio || (ratio === best.ratio && created > best.created)) {
        best = { score, max, ratio, created };
      }
    }
  }
  return best;
}

function scoreResult(mark, best) {
  if (mark?.grade) return { source: 'journal', grade: mark.grade };
  const max_score = best?.max > 0 ? best.max : null;
  if (mark?.status === 'submitted') {
    const percent = mark.value;
    return { source: 'journal', score: max_score === null ? null : (percent * max_score) / 100, max_score, percent };
  }
  return best ? { source: 'attempt', score: best.score, max_score, percent: max_score === null ? null : best.ratio * 100 } : null;
}

function linkIssue(session, attempts, now) {
  if (!session.getBool('is_open')) return 'closed';
  if (session.getBool('strict_deadline') && Date.parse(session.getString('deadline')) <= now) return 'deadline';
  const max = Math.max(1, session.getInt('max_attempts'));
  if (attempts.filter(finished).length >= max && !attempts.some(started)) return 'attempt_limit';
  return '';
}

function studentState(column, sessions, student, mark, attendance, wholeGroup, now) {
  const marked = mark?.status;
  if (marked === 'exempt') return { status: 'exempt' };
  const rows = sessions.map(entry => ({ ...entry, attempts: entry.attempts.get(student.id) || [] }));
  const best = bestFinished(rows);
  if (marked === 'submitted' || (marked !== 'retake' && best)) {
    return { status: 'submitted', result: scoreResult(mark, best) };
  }
  if (student.getBool('external')) return { status: 'no_account' };

  const absent = marked === 'absent' || ['absent', 'excused'].includes(attendance);
  const personal = rows.filter(row => row.student === student.id);
  const explicit = rows.filter(row => !row.personal && row.forGroup);
  const seen = rows.filter(row => !row.personal && row.legacy && row.attempts.length);
  const shared = rows.filter(row => !row.personal && row.legacy && row.shared);
  const inferred = shared.length === 1 ? shared : [];
  const legacy = rows.filter(row => !row.personal && row.legacy);
  const assigned = column.getBool('assigned');
  const fallback = assigned && legacy.length === 1 ? legacy : inferred;
  const candidates = [...personal, ...explicit, ...seen, ...(wholeGroup || assigned || absent || marked === 'retake' ? fallback : [])];
  const inProgress = rows.some(row => row.attempts.some(started));
  const status = marked === 'retake' ? 'retake' : inProgress ? 'in_progress' : absent ? 'absent' : 'not_started';
  const state = mark?.grade ? { status, result: scoreResult(mark, best) } : { status };
  if (!candidates.length) {
    return assigned || wholeGroup || absent || marked === 'retake' || inProgress
      ? { ...state, unavailable: 'no_verified_session' } : { status: 'unconfirmed' };
  }

  const available = candidates.find(row => row.attempts.some(started) && !linkIssue(row.session, row.attempts, now))
    || candidates.find(row => !linkIssue(row.session, row.attempts, now));
  if (!available) {
    return { ...state, unavailable: linkIssue(candidates[0].session, candidates[0].attempts, now) };
  }
  const session = available.session;
  return { ...state, url: `https://student.oipav.ru/student/${session.id}`, deadline: session.getString('deadline') };
}

// Общий путь журнала и разбора ответов: класс → тема → видимые онлайн-колонки →
// выдачи владельца → попытки текущего состава. При неоднозначной теме
// возвращает готовый ответ в поле `reply`.
function loadTopic(app, owner, { group: groupId, topic, work_filter: workFilter }) {
  const { validId } = require(`${__hooks}/hermes_training_lib.js`);
  if (owner.getString('role') !== 'superadmin' && !owner.getStringSlice('allowed_sections').includes('workspace')) {
    throw new ForbiddenError('Нужен доступ к рабочему пространству учителя.');
  }
  if (!validId(groupId) || (topic || '').length > 200 || (workFilter || '').length > 200) {
    throw new BadRequestError('Проверьте класс, тему и фильтр работ.');
  }
  const groups = app.findRecordsByFilter('teaching_groups',
    'id = {:group} && owner = {:owner} && archived = false && completed = false', '', 1, 0, { group: groupId, owner: owner.id });
  if (!groups.length) throw new NotFoundError('Действующий класс не найден в аккаунте учителя.');
  const group = groups[0];
  const groupInfo = { id: group.id, name: group.getString('name'), year: group.getString('year') };
  const topics = app.findRecordsByFilter('journal_blocks', 'group = {:group} && kind = "topic"', 'title,id', 0, 0, { group: groupId })
    .map(block => ({ id: block.id, title: block.getString('title') }));
  const query = normalize(topic);
  if (!query) return { reply: { group: groupInfo, topics } };
  const exact = topics.filter(item => item.id === query || normalize(item.title) === query);
  const matches = exact.length ? exact : topics.filter(item => normalize(item.title).includes(query));
  if (matches.length !== 1) {
    return { reply: { group: groupInfo, topics: matches, error: matches.length ? 'ambiguous_topic' : 'topic_not_found' } };
  }

  const selected = matches[0];
  const columns = app.findRecordsByFilter('journal_columns',
    'group = {:group} && block = {:topic} && hidden = false && (source = "work" || source = "session")',
    'date,created,id', 0, 0, { group: groupId, topic: selected.id })
    .filter(column => normalize(column.getString('title')).includes(normalize(workFilter)));
  if (!columns.length) throw new NotFoundError('В теме нет видимых онлайн-работ по этому фильтру.');
  const roster = currentRoster(app, group).filter(student => (student.getString('status') || 'active') === 'active');
  const tests = columns.map(column => ({ id: column.id, title: column.getString('title') }));
  const marks = new Map(byIds(app, 'journal_marks', 'col', tests.map(test => test.id))
    .map(row => [row.getString('col') + '|' + row.getString('student'), decodeMark(row.getString('value').trim())]));
  const lessonIds = [...new Set(columns.map(column => column.getString('lesson')).filter(Boolean))];
  const attendance = new Map(byIds(app, 'lesson_attendance', 'lesson', lessonIds, 'lesson.group = {:group}', { group: groupId })
    .map(row => [row.getString('lesson') + '|' + row.getString('student'), row.getString('status')]));
  const works = columns.filter(column => column.getString('source') === 'work').map(column => column.getString('work')).filter(Boolean);
  const sessionIds = columns.filter(column => column.getString('source') === 'session').map(column => column.getString('session')).filter(Boolean);
  const ownerFilter = 'owner = {:owner}';
  const ownerParams = { owner: owner.id };
  const sessions = [...new Map([
    ...byIds(app, 'work_sessions', 'work', works, ownerFilter, ownerParams),
    ...byIds(app, 'work_sessions', 'id', sessionIds, ownerFilter, ownerParams),
  ].map(session => [session.id, session])).values()];
  const window = attemptWindow(group);
  const attempts = attemptsFor(app, roster, sessions, window);
  const programItems = byIds(app, 'study_program_items', 'session', sessions.map(session => session.id));
  const programIds = [...new Set(programItems.map(row => row.getString('program')).filter(Boolean))];
  const programs = new Map(byIds(app, 'study_programs', 'id', programIds, ownerFilter, ownerParams)
    .map(row => [row.id, row.getString('student')]));
  const personal = new Map();
  for (const item of programItems) {
    const session = item.getString('session');
    const student = programs.get(item.getString('program')) || '';
    personal.set(session, personal.has(session) && personal.get(session) !== student ? '' : student);
  }
  const entries = sessions.map(session => {
    const groups = session.getStringSlice('groups');
    const created = session.getString('created');
    const state = attempts.get(session.id);
    const legacy = !groups.length && (!window || (created >= window[0] && created < window[1]) || state.size > 0);
    return { session, forGroup: groups.includes(groupId), legacy, shared: state.size >= 2,
      personal: personal.has(session.id), student: personal.get(session.id), attempts: state };
  }).sort((a, b) => b.session.getString('created').localeCompare(a.session.getString('created')));
  const issued = columns.map(column => {
    const field = column.getString('source');
    const id = column.getString(field);
    if (!id) return [];
    return entries.filter(({ session }) => (field === 'work' ? session.getString('work') : session.id) === id);
  });
  return { group, groupInfo, selected, columns, roster, marks, attendance, entries, issued, window };
}

function readJournal(app, owner, query) {
  const context = loadTopic(app, owner, query);
  if (context.reply) return context.reply;
  const { groupInfo, selected, columns, roster, marks, attendance, issued } = context;
  const tests = columns.map(column => ({ id: column.id, title: column.getString('title') }));
  const wholeGroup = query.whole_group;
  const now = Date.now();
  const students = roster.map(student => ({
    name: student.getString('name') || student.getString('username'),
    states: columns.map((column, i) => studentState(column, issued[i], student,
      marks.get(column.id + '|' + student.id), attendance.get(column.getString('lesson') + '|' + student.id), wholeGroup === '1', now)),
  })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return { group: groupInfo, topic: selected, whole_group: wholeGroup === '1', tests, students };
}

module.exports = { readJournal, loadTopic, byIds, normalize, currentRoster };
