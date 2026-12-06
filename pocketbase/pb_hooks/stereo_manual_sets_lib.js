// Назначения подборки не открывают список адресатов. Ученический API
// использует те же членства, что и лента кабинета.
function studentGroups(app, student) {
  const ids = new Set();
  const add = (id) => { if (id) ids.add(id); };
  add(student.getString('teaching_group'));
  const each = (collection, filter, field) => {
    try {
      const rows = app.findRecordsByFilter(collection, filter, '', 500, 0, { s: student.id });
      for (const row of rows) add(row.getString(field));
    } catch (error) {
      console.warn('[stereo-feed] ' + collection + ': ' + String(error));
    }
  };
  each('group_memberships', "student = {:s} && (status = 'active' || status = 'transferred')", 'group');
  each('course_members', 'student = {:s} && active != false', 'course');
  return Array.from(ids).slice(0, 60);
}

function assignedManualSets(app, sid, groups, id) {
  // При поэтапной выкладке хук может появиться раньше миграции.
  try { app.findCollectionByNameOrId('stereo_manual_sets'); } catch { return []; }
  const params = { s: sid };
  const audience = ['students.id ?= {:s}'];
  groups.forEach((group, i) => {
    params['g' + i] = group;
    audience.push('groups.id ?= {:g' + i + '}');
  });
  const filter = '(' + audience.join(' || ') + ')';
  if (id) {
    params.id = id;
    return app.findRecordsByFilter('stereo_manual_sets', filter + ' && id = {:id}', '', 1, 0, params);
  }
  return app.findRecordsByFilter('stereo_manual_sets', filter, 'id', 100, 0, params);
}

function validateManualRecipients(e) {
  const teacher = e.auth;
  if (!teacher || teacher.collection().name !== 'teachers') {
    return e.next();
  }
  const original = e.record.original();
  const added = (field) => e.record.getStringSlice(field).filter((id) => !original.getStringSlice(field).includes(id));
  for (const id of added('groups')) {
    const group = e.app.findRecordById('teaching_groups', id);
    if (group.getString('owner') !== teacher.id && !group.getStringSlice('co_teachers').includes(teacher.id)) {
      throw new ForbiddenError('Можно назначить пособия только своему классу.');
    }
  }
  const superadmin = teacher.getString('role') === 'superadmin';
  for (const id of added('students')) {
    const student = e.app.findRecordById('students', id);
    const owner = student.getString('owner');
    if (student.getBool('external') || (!superadmin && owner && owner !== teacher.id)) {
      throw new ForbiddenError('Этот ученик недоступен для назначения пособий.');
    }
  }
  return e.next();
}

module.exports = { assignedManualSets, studentGroups, validateManualRecipients };
