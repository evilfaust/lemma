import assert from 'node:assert/strict';
export async function workResultsCases({ request, owner, coTeacher, viewer, outsider, limited, alice, context, fileAssignment }) {
  const get = (kind, id, token = owner, status = 200) => request('/api/lemma/results?kind=' + kind + '&id=' + id, token, undefined, status);
  const manage = (body, token = owner, status = 200) => request('/api/lemma/daily-tests/manage', token, body, status);
  const review = id => request('/api/lemma/daily-tests/review?assignment=' + id, owner);
  const plan = (token = owner, status = 200) => request('/api/lemma/daily-tests/history-plan?series=' + context.series.id, token, undefined, status);
  let n = 0;
  const op = (a, action, extra = {}) => ({ id: a.id, revision: a.revision, action, reason: 'Проверка завершения плана', request_id: 'w507' + String(++n).padStart(11, '0'), ...extra });
  const mc = 'c50700000000001', drill = 'c50700000000002', trig = 'c50700000000003';
  const before = await request('/api/fixture/completion-counts', owner);
  await get('mc', mc, alice, 403);await get('mc', mc, null, 401);await get('mc', mc, outsider, 403);await get('mc', mc, limited, 403);
  let rows = await get('mc', mc);assert(rows.results.some(a => a.source === 'mc' && a.score === 1 && a.variant === '1'));
  assert(rows.results.every(a => a.results_hidden === true));assert.equal(rows.policy.creates_records, false);
  assert((await get('mc', drill)).results.some(a => a.source === 'drill'));
  assert((await get('trig', trig)).results.some(a => a.source === 'trig'));
  assert((await get('session', 's50700000000002')).source.id === drill);
  assert((await get('mc', 'c50700000000005', viewer)).results.length === 1);
  await get('mc', 'c50700000000004', owner, 403);
  await get('unknown', mc, owner, 400);
  const snapshot = await request('/api/lemma/results/test?kind=trig&id=' + trig, owner);
  assert.equal(snapshot.variants[0].tasks.length, 1);
  await request('/api/lemma/results/test?kind=trig&id=' + trig, outsider, undefined, 403);
  await request('/api/lemma/results/test?kind=trig&id=' + trig, alice, undefined, 403);
  assert.deepEqual(await request('/api/fixture/completion-counts', owner), before, 'Просмотр всех форматов ничего не создаёт');
  const settings = async values => { const data = await request('/api/lemma/daily-tests?series=' + context.series.id, owner); return manage({ action: 'series_tool_settings', id: context.series.id, settings: values, expected_settings: data.series.find(s => s.id === context.series.id).tool_settings }); };
  const off = { manual: false, attempts: true, credits: false };
  await manage({ action: 'series_tool_settings', id: context.series.id, settings: off }, viewer, 403);
  await settings(off);
  await manage({ action: 'series_tool_settings', id: context.series.id, settings: { manual: false, attempts: false, credits: true }, expected_settings: { manual: true, attempts: true, credits: true } }, owner, 409);
  let a = (await review(context.aliceAssignment.id)).assignment;
  let b = (await review((await request('/api/lemma/daily-tests/my', alice)).items.find(a => a.test === 'z50600000000003').id)).assignment;
  assert.deepEqual((await request('/api/lemma/daily-tests?series=' + context.series.id, owner)).series.find(s => s.id === context.series.id).tool_flags, off);
  await manage(op(a, 'edit_answers', { mode: 'answers', responses: {} }), owner, 403);
  await manage(op(a, 'void_attempt', { kind: 'invalid' }), owner, 400);
  await manage(op(b, 'credit_attempt', { source_kind: 'ordinary', source_id: 'o50700000000001', mode: 'score', score: 0, confirmed: true }), owner, 403);
  await settings({ manual: false, attempts: true, credits: true });
  b = (await manage(op(b, 'reopen_attempt'))).assignment;
  const candidates = await request('/api/lemma/daily-tests/credit-sources?assignment=' + b.id, owner);
  for (const id of ['o50700000000001', 'o50700000000002', 'o50700000000003']) assert(candidates.items.some(a => a.id === id), 'Источник доступен для ' + id);
  assert(!candidates.items.some(a => a.id === 'o50700000000004'));
  const chosen = candidates.items.find(a => a.id === 'o50700000000001');
  await manage(op(b, 'credit_attempt', { source_kind: 'ordinary', source_id: chosen.id, source_signature: 'stale', mode: 'score', score: 0, confirmed: true }), owner, 409);
  for (const [type, id] of [['mc', 'o50700000000001'], ['drill', 'o50700000000002'], ['trig', 'o50700000000003']]) {
    b = (await manage(op(b, 'credit_attempt', { source_kind: 'ordinary', source_id: id, source_signature: type === 'mc' ? chosen.source_signature : undefined, mode: 'score', score: 0, confirmed: true }))).assignment;
    const overview = await get(type === 'drill' ? 'mc' : type, type === 'mc' ? mc : type === 'drill' ? drill : trig);
    assert(overview.results.some(a => a.record_kind !== 'ordinary' && a.id === b.id && a.credit_id === id), 'Зачёт виден из исходного ' + type);
    if (type === 'mc') {
      await request('/api/fixture/completion-source', owner, { id, answer: true });
      b = (await review(b.id)).assignment;assert.equal(b.needs_review, true);
      await manage(op(b, 'confirm_credit', { mode: 'score', score: 0, confirmed: true, source_signature: chosen.source_signature }), owner, 409);
    }
    if (type === 'drill') {
      await request('/api/fixture/completion-source', owner, { id, drill: true });
      b = (await review(b.id)).assignment;assert.equal(b.needs_review, true, 'Правка ответа тренировки при том же балле требует пересмотра');assert.equal(b.state, 'submitted');
    }
    b = (await manage(op(b, 'withdraw_credit'))).assignment;
    b = (await manage(op(b, 'reopen_attempt'))).assignment;
  }
  await settings({ manual: true, attempts: true, credits: true });
  let legacy = (await review(context.bobAssignment.id)).assignment;
  await request('/api/fixture/legacy-assignment', owner, { id: legacy.id });
  await request('/api/fixture/legacy-assignment', owner, { id: fileAssignment, assigned: true });
  const countsBefore = await request('/api/fixture/completion-counts', owner);
  await request('/api/fixture/completion-source', owner, { assignment: a.id });
  const p = await plan();await plan(viewer);await plan(outsider, 403);await plan(alice, 403);
  assert.deepEqual(await request('/api/fixture/completion-counts', owner), countsBefore, 'Dry-run не пишет историю');
  const item = p.items.find(a => a.id === legacy.id);assert.equal(item.decision, 'ready');
  // Назначение с файлами не превращается в выдуманную попытку.
  const fileSeries = (await review(fileAssignment)).test.series;
  const conflicts = await request('/api/lemma/daily-tests/history-plan?series=' + fileSeries, owner);
  assert.equal(conflicts.items.find(a => a.id === fileAssignment).decision, 'conflict');
  let body = { action: 'history_apply', series: context.series.id, request_id: 'w50700000000099', reason: 'Подтверждённый перенос истории', confirmed: true, items: [{ id: item.id, fingerprint: item.fingerprint }] };
  await manage({ ...body, confirmed: false }, owner, 400);await manage(body, viewer, 403);
  await request('/api/fixture/completion-source', owner, { assignment: legacy.id });
  await manage(body, owner, 409);
  const fresh = (await plan()).items.find(a => a.id === legacy.id);
  body = { ...body, items: [{ id: fresh.id, fingerprint: fresh.fingerprint }] };
  const unchanged = (await review(legacy.id)).assignment;
  const conflict = (await plan()).items.find(v => v.id === a.id);assert.equal(conflict.decision, 'conflict');
  await manage({ ...body, items: [...body.items, { id: conflict.id, fingerprint: conflict.fingerprint }] }, owner, 409);
  assert.equal((await plan()).items.find(v => v.id === legacy.id).decision, 'ready', 'Смешанный пакет не переносится частично');
  assert.equal((await manage(body)).captured, 1);assert.equal((await manage(body)).replayed, true);
  const restored = (await review(legacy.id)).assignment;
  for (const key of ['score', 'max_score', 'state', 'grading_state', 'revision', 'epoch', 'started_at', 'submitted_at', 'deadline']) assert.equal(restored[key], unchanged[key], 'Перенос не меняет ' + key);
  assert.equal((await plan()).items.find(a => a.id === legacy.id).decision, 'captured');
  const migrated = await review(legacy.id);assert.equal(migrated.attempts.length, 1);
  const event = migrated.events.find(e => e.action === 'history_backfill');assert(event.actor_name);
  const detail = await request('/api/lemma/daily-tests/history-event?id=' + event.id, owner);assert.equal(detail.before.score, detail.after.score);
  await request('/api/lemma/daily-tests/history-event?id=' + event.id, viewer);
  await request('/api/lemma/daily-tests/history-event?id=' + event.id, outsider, undefined, 403);
  await request('/api/lemma/daily-tests/history-event?id=' + event.id, alice, undefined, 403);
  await request('/api/lemma/daily-tests/history-event?id=' + event.id, null, undefined, 401);
  await request('/api/fixture/completion-bench', owner, {});
  await get('mc', mc);
  const timings = [];
  for (let n = 0; n < 20; n++) { const start = performance.now();const value = await get('mc', mc);assert(value.results.length >= 501);timings.push(performance.now() - start); }
  const start = performance.now();const many = await request('/api/lemma/daily-tests/credit-sources?assignment=' + b.id, owner);assert(many.items.length >= 500);
  const candidateMs = performance.now() - start;
  timings.sort((a,b) => a-b);const p95 = timings[18];assert(p95 < 1500 && candidateMs < 1500, 'Порог 1500 мс на синтетических 500 попытках');
  console.log('Адаптеры: 500 попыток; p95=' + p95.toFixed(1) + ' мс, выбор источника=' + candidateMs.toFixed(1) + ' мс (лимит 1500 мс)');
}
