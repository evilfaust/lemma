// Один домашний тест нескольким классам и общий список (3.9.627).
// Вызывается из daily-tests.integration.mjs на той же синтетической БД.
import assert from 'node:assert/strict';

const managePath = '/api/lemma/daily-tests/manage';
const attemptPath = '/api/lemma/daily-tests/attempt';
const DAY = 86400000;
const A = 'g11111111111111', B = 'g44444444444444', ALIEN = 'g22222222222222';

export async function dailyPackCases({ request, owner, coTeacher, viewer, outsider, limited, alice, login, relative, assertFile }) {
  const manage = (body, status = 200, token = owner) => request(managePath, token, body, status);
  const overview = token => request('/api/lemma/daily-tests/overview', token);
  const preview = id => request('/api/lemma/daily-tests/preview?test=' + id, owner);
  const shift = (id, opens_at, deadline) => request('/api/fixture/test-dates', owner, { id, opens_at, deadline });
  // Далеко в будущем: история прежних проверок не вычитает задачи из банка.
  const far = 200 * DAY;
  const item = (n, more = {}) => ({ id: 'pack0000000000' + n, title: 'Тест ' + n, opens_at: relative(far + n * DAY), deadline: relative(far + (n + 1) * DAY), ...more });

  // --- Общий список: свои классы, права, прошлогодний класс с тестами
  const before = await overview(owner);
  assert(before.can_edit); assert(before.classes.find(g => g.id === A).open);
  const roster = before.classes.find(g => g.id === A).students.map(s => s.id);
  assert(roster.includes('p11111111111111') && !roster.includes('p44444444444444'), 'Без внешних учеников');
  assert.equal(before.classes.find(g => g.id === 'g33333333333333').open, false, 'Прошлогодний класс виден из-за своих тестов, но нового не получит');
  assert(!before.classes.some(g => g.id === ALIEN)); assert(before.tests.length > 5);
  assert.equal(new Set(before.tests.map(t => t.id)).size, before.tests.length);
  const legacy = before.tests.find(t => t.submitted > 0 && t.losses.length);
  assert(legacy && legacy.max >= legacy.score && legacy.losses.every(([number, points, total]) => number >= 1 && points > 0 && total >= points));
  assert.equal((await overview(viewer)).can_edit, false);
  assert.deepEqual((await overview(outsider)).classes.map(g => g.id), [ALIEN]);
  await request('/api/lemma/daily-tests/overview', limited, undefined, 403);
  await request('/api/lemma/daily-tests/overview', alice, undefined, 403);
  await request('/api/lemma/daily-tests/overview', null, undefined, 401);

  // --- Подбор недели двум классам
  const week = { action: 'generate_week', groups: [{ id: A }, { id: B }], plan: {}, avoid_days: 7, items: [item(1), item(2)] };
  for (const token of [viewer, outsider, coTeacher]) await manage(week, 403, token);
  await manage({ ...week, groups: [] }, 400);
  await manage({ ...week, groups: [{ id: A }, { id: A }] }, 400);
  await manage({ ...week, groups: [{ id: A, recipients: ['p66666666666666'] }, { id: B }] }, 400); // ученик другого класса
  await manage({ ...week, plan: undefined }, 400);
  assert(!(await overview(owner)).tests.some(t => t.pack === item(1).id), 'Отказ не оставляет частей набора');
  const made = await manage(week);
  assert.equal(made.tests.length, 4);
  assert.deepEqual([...new Set(made.tests.map(t => t.pack))], [item(1).id, item(2).id]);
  assert.deepEqual((await manage(week)).tests.map(t => t.id).sort(), made.tests.map(t => t.id).sort(), 'Повтор запроса не создаёт копий');
  await manage({ ...week, avoid_days: 8 }, 400);
  let list = await overview(owner);
  const inPack = (n, tests = list.tests) => tests.filter(t => t.pack === item(n).id);
  const of = (n, group) => inPack(n).find(t => t.group === group);
  assert.deepEqual(inPack(1).map(t => t.group).sort(), [A, B]);
  assert.equal(list.classes.find(g => g.id === B).series[0].title, 'Домашние тесты');
  assert.equal(list.classes.find(g => g.id === B).series[0].tools_enabled, true, 'Исправлять результаты нового класса можно сразу');
  assert.deepEqual(list.classes.find(g => g.id === B).last, { plan: {}, days: 7, avoid_models: false });
  assert.equal(of(1, A).tasks, 21); assert.equal(of(1, A).variants, 1);
  const texts = async id => (await preview(id)).snapshot.variants[0].tasks.map(t => t.statement_md);
  assert.deepEqual(await texts(of(1, A).id), await texts(of(1, B).id), 'Состав у классов одинаковый');
  assert(!(await texts(of(1, A).id)).some((text, i, all) => all.indexOf(text) !== i));

  // «Другие типы задач» — пожелание: в банке стенда у номера один тип («Свежая задача №N, сюжет K»).
  const varied = { ...week, avoid_models: true, avoid_days: 0, items: [item(7), item(8)] };
  const mixed = await manage(varied);
  assert.equal(mixed.tests.length, 4); await manage({ action: 'delete', ids: mixed.tests.map(t => t.id), confirmed: true });

  // --- Замена задачи — сразу у обоих классов, «Вернуть прежнюю»
  const original = await texts(of(1, A).id);
  const replaced = await manage({ action: 'replace_task', id: of(1, A).id, number: 3, mode: 'another', expected_revision: 0 });
  assert(replaced.can_undo); assert.notEqual((await texts(of(1, A).id))[2], original[2]);
  assert.deepEqual(await texts(of(1, A).id), await texts(of(1, B).id));
  await manage({ action: 'replace_task', id: of(1, B).id, number: 3, mode: 'another', expected_revision: 0 }, 400); // чужая ревизия
  await manage({ action: 'replace_task', id: of(1, B).id, number: 5, mode: 'undo', expected_revision: 1 }, 400);
  await manage({ action: 'replace_task', id: of(1, B).id, number: 3, mode: 'undo', expected_revision: 1 });
  assert.deepEqual(await texts(of(1, A).id), original); assert.deepEqual(await texts(of(1, B).id), original);
  const second = await texts(of(2, A).id);
  assert(!second.some(text => original.includes(text)), 'Внутри недели условия не повторяются');

  // --- Даты, название, классы и ученики черновика
  const ids = n => inPack(n).map(t => t.id);
  const dates = { title: 'Тест 5 августа', opens_at: relative(far + 5 * DAY), deadline: relative(far + 6 * DAY), strict_deadline: true };
  await manage({ action: 'pack_edit', ids: ids(1), ...dates, deadline: dates.opens_at }, 400);
  await manage({ action: 'pack_edit', ids: [...ids(1), ids(2)[0]], ...dates }, 400); // разные тесты одним набором
  await manage({ action: 'pack_edit', ids: ids(1), ...dates }, 403, coTeacher); // второй класс — чужой
  await manage({ action: 'pack_edit', ids: ids(1), ...dates, groups: [{ id: A, recipients: ['p11111111111111'] }] });
  list = await overview(owner);
  assert.deepEqual(inPack(1).map(t => [t.group, t.title, t.strict_deadline, t.recipients]), [[A, dates.title, true, ['p11111111111111']]]);
  await manage({ action: 'pack_edit', ids: ids(1), ...dates, groups: [{ id: B }, { id: A }] });
  list = await overview(owner);
  assert.deepEqual(inPack(1).map(t => t.group).sort(), [A, B]); assert.equal(of(1, A).recipients, null);
  assert.deepEqual(await texts(of(1, B).id), original, 'Добавленный класс получает тот же состав');

  // --- Публикация: прошедший срок не выдаётся, обоим классам — разом
  const [a1, b1] = [of(1, A).id, of(1, B).id];
  await shift(a1, relative(-2 * DAY), relative(-DAY));
  assert.match((await manage({ action: 'publish', ids: [b1, a1] }, 400)).message, /срок сдачи уже прошёл/);
  assert.equal((await preview(b1)).test.state, 'draft', 'Отказ одного класса отменяет всю публикацию');
  await shift(a1, dates.opens_at, dates.deadline);
  const { url } = await request('/api/fixture/image', owner, {});
  await manage({ action: 'replace_task', id: a1, number: 9, mode: 'edit', expected_revision: 2, statement_md: 'Условие с рисунком ![Рисунок](' + url + ')', answer: '9' });
  await manage({ action: 'publish', ids: [b1, a1] });
  list = await overview(owner);
  assert.deepEqual(inPack(1).map(t => [t.state, t.assigned, t.submitted]), [['published', 2, 0], ['published', 2, 0]]);
  assert(!('undo' in (await preview(a1)).snapshot), 'Прежние задачи в выданный тест не попадают');

  // --- Выданный тест: даты до открытия, возврат в черновики
  await manage({ action: 'pack_edit', ids: [a1, b1], ...dates, groups: [{ id: A }] }, 400);
  await manage({ action: 'pack_edit', ids: [a1, b1], ...dates, opens_at: relative(far + 4 * DAY) });
  assert.equal((await preview(b1)).test.opens_at.slice(0, 10), relative(far + 4 * DAY).slice(0, 10));
  await manage({ action: 'pack_withdraw', ids: [a1, b1] }, 403, coTeacher);
  await manage({ action: 'pack_withdraw', ids: [a1, b1] });
  list = await overview(owner);
  assert.deepEqual(inPack(1).map(t => [t.state, t.assigned, t.published_at]), [['draft', 0, ''], ['draft', 0, '']]);
  await manage({ action: 'publish', ids: [a1, b1] });
  const today = [relative(-DAY), relative(DAY)];
  for (const id of [a1, b1]) await shift(id, ...today);
  await manage({ action: 'pack_withdraw', ids: [a1, b1] }, 400); // уже открылся
  await manage({ action: 'pack_edit', ids: [a1, b1], title: dates.title, opens_at: relative(-2 * DAY), deadline: relative(DAY) }, 400);
  const opened = (await preview(a1)).test.opens_at;
  await manage({ action: 'pack_edit', ids: [a1, b1], title: dates.title, opens_at: opened, deadline: relative(-1000) }, 400);
  await manage({ action: 'pack_edit', ids: [a1, b1], title: dates.title, opens_at: opened, deadline: relative(2 * DAY) });

  // --- Сдача одного ученика: сводка считает только его класс
  const zina = await login('students', 6);
  const work = (await request('/api/lemma/daily-tests/my', zina)).items.find(row => row.test === b1);
  const started = await request(attemptPath, zina, { action: 'start', id: work.id });
  const answers = Object.fromEntries((await preview(b1)).snapshot.variants[0].tasks.map(t => [t.key, t.number === 2 ? '999' : t.answer]));
  await request(attemptPath, zina, { action: 'submit', id: work.id, revision: started.item.revision, responses: answers });
  list = await overview(owner);
  assert.deepEqual([of(1, B).submitted, of(1, B).score, of(1, B).max, of(1, B).losses], [1, 20, 21, [[2, 1, 1]]]);
  assert.equal(of(1, A).submitted, 0);

  // --- Повторить: новый набор со своими рисунками, исходный можно удалить
  const copy = { action: 'pack_copy', from: a1, ...item(3), groups: [{ id: B }] };
  await manage(copy, 403, outsider); await manage({ ...copy, groups: [{ id: ALIEN }] }, 403);
  const [copied] = (await manage(copy)).tests;
  assert.equal(copied.state, 'draft'); assert.equal((await manage(copy)).tests[0].id, copied.id);
  const picture = task => task.image || (task.statement_md.match(/\]\(([^)]+)/) || [])[1];
  const pictures = async id => { const data = await preview(id); return { token: data.file_token, urls: data.snapshot.variants[0].tasks.map(picture).filter(Boolean) }; };
  const own = await pictures(a1), other = await pictures(copied.id);
  assert.equal(other.urls.length, own.urls.length);
  assert(own.urls.length > 0 && other.urls.every(url => !own.urls.includes(url)), 'У повтора свои копии рисунков');

  // --- Приём и отмена всего набора, удаление
  await manage({ action: 'pack_intake', ids: [a1, b1], closed: true });
  list = await overview(owner); assert(inPack(1).every(t => t.intake_closed));
  await manage({ action: 'pack_intake', ids: [a1, b1], closed: false });
  await manage({ action: 'pack_cancel', ids: [a1, b1] });
  list = await overview(owner); assert(inPack(1).every(t => t.state === 'cancelled')); assert.equal(of(1, B).submitted, 1, 'Отмена сохраняет результат');
  await manage({ action: 'pack_edit', ids: [a1, b1], ...dates }, 400);
  await manage({ action: 'delete', ids: [a1, b1], confirmed: true });
  await assertFile(other.urls[0] + '?token=' + (await pictures(copied.id)).token, 200);
  assert.equal(inPack(1, (await overview(owner)).tests).length, 0);

  // --- Готовая работа и пустой черновик под редактор
  const ready = { action: 'pack_create', source: 'work', groups: [{ id: A }, { id: B }], items: [item(4, { work: 'w11111111111111' })] };
  await manage({ ...ready, items: [item(4, { work: 'w22222222222222' })] }, 400);
  assert.equal((await manage(ready)).tests.length, 2); assert.equal((await manage(ready)).tests.length, 2);
  await manage({ ...ready, items: [item(4, { work: 'w11111111111111', title: 'Другое имя' })] }, 400);
  const blank = (await manage({ action: 'pack_create', source: 'blank', groups: [{ id: A }, { id: B }], items: [item(5)] })).tests;
  await manage({ action: 'publish', ids: blank.map(t => t.id) }, 400);
  const content = (await preview((await manage(ready)).tests[0].id)).snapshot.variants.slice(0, 1);
  await manage({ action: 'save_draft_content', id: blank[0].id, expected_revision: 0, variants: content });
  assert.equal((await texts(blank[1].id)).length, 21, 'Редактор сохраняет состав обоим классам');

  // --- Со-учитель одного из классов меняет состав только своего
  const mine = blank.find(t => t.series === (before.classes.find(g => g.id === A).series.find(s => s.exam_type === 'base' && s.id === t.series) || {}).id) || blank[0];
  const foreign = blank.find(t => t.id !== mine.id), kept = await texts(foreign.id);
  await manage({ action: 'replace_task', id: mine.id, number: 4, mode: 'another', expected_revision: 1 }, 200, coTeacher);
  assert.deepEqual(await texts(foreign.id), kept);

  // --- Обычное время класса; архивная серия возвращается сама
  const usual = { weekdays: [2, 4], opens_time: '09:00', deadline_time: '20:00', deadline_days: 2, strict: true };
  await manage({ action: 'class_schedule', group: B, schedule: { ...usual, deadline_days: 0, deadline_time: '08:00' } }, 400);
  await manage({ action: 'class_schedule', group: B, schedule: usual }, 403, coTeacher);
  const saved = (await manage({ action: 'class_schedule', group: B, schedule: usual })).series;
  assert.deepEqual(saved.schedule, { ...usual, timezone: 'Europe/Moscow' });
  await manage({ action: 'series_state', id: saved.id, state: 'archived' });
  await manage({ action: 'pack_copy', from: copied.id, ...item(6), groups: [{ id: B }] });
  assert.equal((await overview(owner)).classes.find(g => g.id === B).series[0].state, 'active');
}
