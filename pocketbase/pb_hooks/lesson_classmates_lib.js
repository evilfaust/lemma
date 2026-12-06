// Серверный ростер повторяет api.getStudentsByGroup (withPointerMembers +
// selectRosterMemberships). Паритет исторических/смешанных групп — под тестом.
function selectMembers(members, pointed, now) {
  const rows = members.slice();
  const known = new Set(rows.map(row => row.student));
  for (const student of pointed) {
    if (known.has(student.id)) continue;
    known.add(student.id);
    rows.push({ student: student.id, status: student.status || 'active', year: '' });
  }
  const msk = new Date(now + 3 * 3600000);
  const start = msk.getUTCFullYear() - (msk.getUTCMonth() < 7 ? 1 : 0);
  const year = start + '/' + (start + 1);
  const active = rows.filter(row => !row.status || row.status === 'active');
  return [...new Set((active.length
    ? rows.filter(row => !row.status || row.status === 'active' || (row.year && row.year !== year))
    : rows).map(row => row.student))];
}

function rows(app, collection, filter, params) {
  return app.findRecordsByFilter(collection, filter, 'id', 0, 0, params);
}

function context(app, auth, lessonId, targetId = '') {
  if (!auth || auth.collection().name !== 'students') throw new UnauthorizedError('Нужен вход ученика');
  if (!/^[a-z0-9]{15}$/.test(lessonId)) throw new NotFoundError();
  let lesson;
  let group;
  try {
    lesson = app.findRecordById('lessons', lessonId);
    group = app.findRecordById('teaching_groups', lesson.getString('group'));
  } catch { throw new NotFoundError(); }
  const course = group.getString('kind') === 'course';
  if (lesson.getBool('hidden_from_students') || lesson.getString('status') === 'cancelled'
    || group.getBool('archived') || (course ? group.getBool('completed') : !group.getBool('student_schedule'))) {
    throw new NotFoundError();
  }
  let ids;
  let allowed;
  if (course) {
    ids = rows(app, 'course_members', 'course = {:g} && active != false', { g: group.id })
      .map(row => row.getString('student'));
    allowed = ids.includes(auth.id);
  } else {
    const memberships = rows(app, 'group_memberships', 'group = {:g}', { g: group.id })
      .map(row => ({ student: row.getString('student'), status: row.getString('status'), year: row.getString('year') }));
    const pointed = rows(app, 'students', 'teaching_group = {:g}', { g: group.id });
    ids = selectMembers(memberships, pointed.map(student => ({ id: student.id, status: student.getString('status') })), Date.now());
    // Та же принадлежность, что в lessons_feed: указатель или active/transferred.
    // Дополнительно ученик должен входить в ростер этого класса.
    allowed = auth.getString('teaching_group') === group.id || memberships.some(row => row.student === auth.id
      && ['active', 'transferred'].includes(row.status));
  }
  if (!allowed || !ids.includes(auth.id)) throw new NotFoundError();
  if (targetId && !ids.includes(targetId)) throw new NotFoundError();
  const selected = targetId ? [targetId] : [...new Set(ids)];
  const students = [];
  for (let offset = 0; offset < selected.length; offset += 40) {
    const params = {};
    const filter = selected.slice(offset, offset + 40).map((id, i) => { params['s' + i] = id; return 'id = {:s' + i + '}'; }).join(' || ');
    students.push(...rows(app, 'students', filter, params));
  }
  students.sort((a, b) => a.getString('name').localeCompare(b.getString('name'), 'ru'));
  return { lesson, students };
}

function project(app, lesson, students) {
  const marks = new Map(rows(app, 'lesson_attendance', 'lesson = {:l}', { l: lesson.id })
    .map(row => [row.getString('student'), row.getString('status')]));
  return {
    attendance_started: students.some(student => ['present', 'late', 'absent', 'excused'].includes(marks.get(student.id))),
    students: students.map(student => ({
      id: student.id,
      name: student.getString('name'),
      avatar: student.getString('avatar'),
      avatar_badge: student.getString('avatar_badge'),
      avatar_badge_image: student.getString('avatar_badge_image'),
      present: ['present', 'late'].includes(marks.get(student.id)),
    })),
  };
}

module.exports = { selectMembers, context, project };
