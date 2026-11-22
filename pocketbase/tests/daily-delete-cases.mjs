import assert from 'node:assert/strict';

export async function dailyDeleteCases({ request, owner, coTeacher, viewer, outsider, limited, alice, relative, assertFile, fileA, archivedFile }) {
  const path = '/api/lemma/daily-tests';
  const manage = (body, token = owner, status = 200) => request(path + '/manage', token, body, status);
  const preview = id => request(path + '/preview?test=' + id, owner);
  const review = id => request(path + '/review?assignment=' + id, owner);
  await request('/api/fixture/base-image', owner, { format: 'svg' });
  const { series } = await manage({ action: 'create_series', group: 'g11111111111111', title: 'Полное удаление', exam_type: 'base' });
  await manage({ action: 'series_tools', id: series.id, enabled: true });
  const ids = [1, 2, 3, 4].map(n => 'd5080000000000' + n);
  await manage({ action: 'prepare', series: series.id, items: ids.map(id => ({ id, work: 'w11111111111111', title: id,
    opens_at: relative(-3600000), deadline: relative(3600000) })) });
  await manage({ action: 'publish', ids: [ids[0], ids[1], ids[3]] });
  const data = await request(path + '?series=' + series.id, owner);
  assert(data.tests.every(t => t.can_delete));
  assert((await request(path + '?series=' + series.id, viewer)).tests.every(t => !t.can_delete));
  const a = data.assignments.find(a => a.test === ids[0] && a.student === 'p11111111111111');
  const target = data.assignments.find(a => a.test === ids[3] && a.student === 'p11111111111111');
  const task = (await review(a.id)).tasks[0];
  await manage({ action: 'record_attempt', id: a.id, revision: a.revision, mode: 'answers', responses: { [task.key]: task.answer },
    time_precision: 'unknown', reason: 'Пробная сдача', request_id: 'd50800000000011' });
  await manage({ action: 'credit_attempt', id: target.id, revision: target.revision, source_kind: 'daily', source_id: a.id,
    confirmed: true, mode: 'score', score: 1, reason: 'Проверка связи', request_id: 'd50800000000012' });
  const retake = (await manage({ action: 'retake', id: 'd50800000000005', assignment: a.id,
    opens_at: relative(3600000), deadline: relative(7200000) })).test;
  const childBefore = await preview(retake.id);
  const libraryId = (await manage({ action: 'save_library', id: ids[0] })).work.id;
  assert(libraryId);
  const libraryBefore = await request(path + '/library?id=' + libraryId, owner);
  const libraryImage = libraryBefore.snapshot.variants.flatMap(v => v.tasks).find(t => t.image)?.image;
  assert(libraryImage);
  const col = await request('/api/collections/journal_columns/records', owner, { title: 'Пробная колонка', source: 'manual',
    owner: 't11111111111111', group: 'g11111111111111', ref: { type: 'daily_test', id: ids[0] } });
  await request('/api/fixture/delete-mark', owner, { col: col.id });
  const notices = (await request(path + '/notifications', alice)).items.filter(n => n.assignment === a.id);
  assert(notices.length);
  await request(path + '/notifications', alice, { keys: notices.map(n => n.key) });
  await manage({ action: 'cancel', id: ids[0] });
  const stateBody = { test: ids[0], col: col.id, assignments: data.assignments.filter(a => a.test === ids[0]).map(a => a.id) };
  const state = () => request('/api/fixture/delete-state', owner, stateBody);
  const before = await state();
  assert(before.daily_test_attempts > 0 && before.daily_test_events > 0 && before.assets > 0 && before.reads > 0);
  assert.equal(before.marks, 1);
  const deletion = { action: 'delete', ids: ids.slice(0, 3), confirmed: true };
  for (const token of [viewer, outsider, limited, alice]) await manage(deletion, token, 403);
  for (const confirmed of [undefined, false, 'true']) await manage({ ...deletion, confirmed }, owner, 400);
  await manage({ ...deletion, ids: [] }, owner, 400);
  await manage({ ...deletion, ids: Array(13).fill(ids[0]) }, owner, 400);
  await manage({ ...deletion, ids: [ids[0], 'invalid'] }, owner, 400);
  assert.deepEqual(await state(), before, 'Отказ не меняет результаты, файлы, журнал и аудит');
  const deleted = await manage(deletion, coTeacher);
  assert.deepEqual(deleted.deleted, ids.slice(0, 3));
  const after = await state();
  for (const key of ['assignments', 'daily_test_attempts', 'daily_test_events', 'daily_test_uploads', 'reads', 'assets', 'columns', 'marks']) assert.equal(after[key], 0, key);
  assert.equal(after.works, before.works); assert.equal(after.audit, 1);
  for (const id of ids.slice(0, 3)) await request(path + '/preview?test=' + id, owner, undefined, 404);
  await request(path + '/review?assignment=' + a.id, owner, undefined, 404);
  await request(path + '/attempt', alice, { action: 'submit', id: a.id, revision: 0, responses: {} }, 404);
  assert(!(await request(path + '/my', alice)).items.some(item => ids.slice(0, 3).includes(item.test)));
  assert(!(await request(path + '/notifications', alice)).items.some(item => stateBody.assignments.includes(item.assignment)));
  const childAfter = await preview(retake.id);
  const expectedChild = structuredClone(childBefore.snapshot);
  expectedChild.variants.forEach((v, vi) => v.tasks.forEach((t, ti) => { if (t.image) t.image = childAfter.snapshot.variants[vi].tasks[ti].image; }));
  assert.deepEqual(childAfter.snapshot, expectedChild);
  const childImage = childAfter.snapshot.variants.flatMap(v => v.tasks).find(t => t.image)?.image;
  assert.notEqual(childImage, childBefore.snapshot.variants.flatMap(v => v.tasks).find(t => t.image)?.image);
  await assertFile(childImage + '?token=' + childAfter.file_token, 200);
  assert.equal(childAfter.test.parent_test, ''); assert.equal(childAfter.test.origin_assignment, '');
  const targetAfter = await review(target.id);
  assert.equal(targetAfter.assignment.needs_review, true); assert.equal(targetAfter.assignment.grading_state, 'awaiting_review');
  assert.deepEqual(targetAfter.assignment.responses, {}, 'Удалённый источник зачёта не читается');
  const libraryAfter = await request(path + '/library?id=' + libraryId, owner);
  assert.deepEqual(libraryAfter.snapshot, libraryBefore.snapshot);
  await assertFile(libraryImage + '?token=' + libraryAfter.file_token, 200);

  // Настоящий загруженный файл и все поколения попыток удаляются вместе с тестом.
  await request(path + '/attempt', alice, { action: 'start', id: fileA.id, epoch: 0 });
  const fileReview = await review(fileA.id);
  const fileStateBody = { test: fileReview.test.id, assignments: [fileA.id] };
  const filesBefore = await request('/api/fixture/delete-state', owner, fileStateBody);
  assert(filesBefore.daily_test_uploads > 0 && filesBefore.daily_test_attempts > 0);
  const failureId = 'd50800000000006';
  await manage({ action: 'prepare', series: series.id, items: [{ id: failureId, work: 'w11111111111111', title: 'Синтетический сбой удаления', opens_at: relative(3600000), deadline: relative(7200000) }] });
  await manage({ action: 'delete', ids: [fileReview.test.id, failureId], confirmed: true }, owner, 400);
  assert.deepEqual(await request('/api/fixture/delete-state', owner, fileStateBody), filesBefore, 'Сбой в конце пакета откатывает удаления и аудит');
  await assertFile(archivedFile.url + '?token=' + fileReview.file_token, 200);
  await manage({ action: 'delete', ids: [fileReview.test.id], confirmed: true });
  const filesAfter = await request('/api/fixture/delete-state', owner, fileStateBody);
  for (const key of ['assignments', 'daily_test_uploads', 'daily_test_attempts', 'daily_test_events', 'assets']) assert.equal(filesAfter[key], 0, key);
  await assertFile(archivedFile.url + '?token=' + fileReview.file_token, 404);
}
