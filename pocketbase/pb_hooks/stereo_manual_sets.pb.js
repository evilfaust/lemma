/// <reference path="../pb_data/types.d.ts" />

onRecordCreateRequest((e) => require(__hooks + '/stereo_manual_sets_lib.js').validateManualRecipients(e), 'stereo_manual_sets');
onRecordUpdateRequest((e) => require(__hooks + '/stereo_manual_sets_lib.js').validateManualRecipients(e), 'stereo_manual_sets');

routerAdd('GET', '/api/stereo/manual-sets/{id}', (e) => {
  const student = e.auth;
  if (!student || student.collection().name !== 'students') {
    return e.json(401, { message: 'Нужен вход ученика.' });
  }
  const id = e.request.pathValue('id');
  const lib = require(__hooks + '/stereo_manual_sets_lib.js');
  const record = /^[a-z0-9]{15}$/.test(id) &&
    lib.assignedManualSets(e.app, student.id, lib.studentGroups(e.app, student), id)[0];
  if (!record) return e.json(404, { message: 'Подборка недоступна.' });
  return e.json(200, { id: record.id });
});
