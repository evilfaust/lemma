routerAdd('POST', '/api/lemma/attempts/{id}/remediation', e => {
  const body = e.requestInfo().body || {};
  return e.json(200, require(`${__hooks}/work_remediation_lib.js`).submit(
    e.app, e.auth, e.request.pathValue('id'), e.request.url.query().get('device'), body,
  ));
});
onRecordCreateRequest(e => require(`${__hooks}/work_remediation_lib.js`).guard(e), 'attempts');
onRecordUpdateRequest(e => require(`${__hooks}/work_remediation_lib.js`).guard(e), 'attempts');
onRecordCreateRequest(e => require(`${__hooks}/work_remediation_lib.js`).guardAnswer(e), 'attempt_answers');
onRecordUpdateRequest(e => require(`${__hooks}/work_remediation_lib.js`).guardAnswer(e), 'attempt_answers');
onRecordDeleteRequest(e => require(`${__hooks}/work_remediation_lib.js`).guardAnswer(e), 'attempt_answers');
