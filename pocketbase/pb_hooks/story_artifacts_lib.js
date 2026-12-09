// Каталог учителя — персональные переопределения общих 15 шаблонов.
// Чтение никогда не создаёт записи; начисление и открытия — в одной транзакции.
function core() { return require(`${__hooks}/stories_lib.js`); }
function catalog(app, owner) {
  const { rows } = core();
  const merged = new Map();
  for (const row of rows(app, 'story_artifacts', 'owner = "" || owner = {:o}', { o: owner }, 'owner')) merged.set(row.getString('key'), row);
  // Не полагаемся на порядок идентификатора владельца относительно пустого.
  for (const row of rows(app, 'story_artifacts', 'owner = {:o}', { o: owner })) merged.set(row.getString('key'), row);
  return [...merged.values()].sort((a, b) => a.getInt('threshold') - b.getInt('threshold') || a.getString('key').localeCompare(b.getString('key')));
}
function view(row) { return { id: row.id, key: row.getString('key'), title: row.getString('title'), description: row.getString('description'),
  threshold: row.getInt('threshold'), active: row.getBool('active'), revision: row.getInt('revision'), builtin_key: row.getString('builtin_key'), image: row.getString('image') }; }
function totalPoints(app, owner, student) {
  return Math.max(0, require(`${__hooks}/story_participants_lib.js`).adjustment(app, owner, student) + core().rows(app, 'story_awards', 'story.owner = {:o} && student = {:s} && revoked = false', { o: owner, s: student }).reduce((sum, row) => sum + row.getInt('points'), 0));
}
function syncProgress(app, owner, student) {
  const { rows, create, json } = core(), total = totalPoints(app, owner, student), unlocked = [];
  const controls = require(`${__hooks}/story_participants_lib.js`).control(app, owner, student);
  const overrides = controls ? json(controls, 'artifact_overrides', {}) : {};
  const previous = new Map(rows(app, 'story_artifact_unlocks', 'owner = {:o} && student = {:s}', { o: owner, s: student }).map(row => [row.getString('artifact_key'), row]));
  for (const artifact of catalog(app, owner)) {
    let row = previous.get(artifact.getString('key'));
    const manual = overrides[artifact.getString('key')];
    const qualifies = manual === 'granted' || (manual !== 'revoked' && artifact.getBool('active') && total >= artifact.getInt('threshold'));
    if (!row && qualifies) {
      row = create(app, 'story_artifact_unlocks', { owner, student, artifact_key: artifact.getString('key'), threshold: artifact.getInt('threshold'), awarded_at: new Date().toISOString(), revoked: false });
      unlocked.push(view(artifact));
    } else if (row) {
      const threshold = qualifies ? Math.min(row.getInt('threshold'), artifact.getInt('threshold')) : row.getInt('threshold');
      const revoked = manual === 'revoked' || (manual !== 'granted' && total < threshold);
      if (row.getBool('revoked') && !revoked) unlocked.push(view(artifact));
      if (row.getBool('revoked') !== revoked || row.getInt('threshold') !== threshold) { row.load({ revoked, threshold }); app.save(row); }
    }
  }
  return { total, unlocked };
}
function collectionAccess(app, student, owner, memberships) {
  const { settings, memberGroups, record, teacher, canGroup } = core();
  const access = settings(app, owner), groups = memberships || memberGroups(app, student);
  if (!access?.getBool('enabled') || !groups.length) return false;
  let auth;
  try { auth = record(app, 'teachers', owner); teacher(auth); } catch { return false; }
  return access.getStringSlice('groups').some(id => {
    if (!groups.includes(id)) return false;
    try { return canGroup(auth, record(app, 'teaching_groups', id)); } catch { return false; }
  });
}
function collections(app, student) {
  const { rows, record, memberGroups } = core(), owners = new Set(), memberships = memberGroups(app, student);
  for (const access of rows(app, 'story_settings', 'enabled = true')) {
    const owner = access.getString('owner');
    if (collectionAccess(app, student, owner, memberships)) owners.add(owner);
  }
  return [...owners].sort().map(owner => {
    const points = totalPoints(app, owner, student.id), teacher = record(app, 'teachers', owner);
    const controls = require(`${__hooks}/story_participants_lib.js`).control(app, owner, student.id);
    const overrides = controls ? core().json(controls, 'artifact_overrides', {}) : {};
    const unlocks = new Map(rows(app, 'story_artifact_unlocks', 'owner = {:o} && student = {:s} && revoked = false', { o: owner, s: student.id }).map(a => [a.getString('artifact_key'), a]));
    const artifacts = catalog(app, owner).filter(a => a.getBool('active') || unlocks.has(a.getString('key'))).map(a => ({ ...view(a), manual_state: overrides[a.getString('key')] || '', unlocked: unlocks.has(a.getString('key')),
      earned_threshold: unlocks.get(a.getString('key'))?.getInt('threshold') ?? null, awarded_at: unlocks.get(a.getString('key'))?.getString('awarded_at') || '',
      unlock_id: unlocks.get(a.getString('key'))?.id || '', seen_at: unlocks.get(a.getString('key'))?.getString('seen_at') || '' }));
    const notices = rows(app, 'story_awards', 'story.owner = {:o} && student = {:s} && revoked = false && notice_points > 0', { o: owner, s: student.id })
      .filter(a => !a.getString('notice_seen_at') || Date.parse(a.getString('notice_seen_at')) + 86400000 > Date.now())
      .map(a => ({ id: a.id, story: a.getString('story'), story_title: a.getString('story_title'), points: a.getInt('notice_points'), seen_at: a.getString('notice_seen_at'),
        // Что принял учитель: решение или (вручную) короткий ответ — для подписи у ученика.
        kind: rows(app, 'story_submissions', 'story = {:s} && student = {:u} && kind = "solution" && status = "correct"', { s: a.getString('story'), u: student.id }).length ? 'solution' : 'answer' }));
    return { owner, teacher_name: teacher.getString('name') || 'Твой учитель', points, artifacts, notices };
  });
}
function seen(app, auth, body) {
  const { student, record } = core(); student(auth);
  const unlockIds = body.unlock_ids ?? [], noticeIds = body.notice_ids ?? [];
  if (![unlockIds, noticeIds].every(ids => Array.isArray(ids) && ids.length <= 500 && ids.every(id => typeof id === 'string' && /^[a-z0-9]{15}$/.test(id)))) throw new BadRequestError('Некорректный список наград');
  const now = new Date().toISOString();
  for (const [name, ids, field] of [['story_artifact_unlocks', unlockIds, 'seen_at'], ['story_awards', noticeIds, 'notice_seen_at']]) {
    for (const id of new Set(ids)) {
      const row = record(app, name, id);
      const owner = name === 'story_awards' ? record(app, 'stories', row.getString('story')).getString('owner') : row.getString('owner');
      if (row.getString('student') !== auth.id || row.getBool('revoked') || !collectionAccess(app, auth, owner)) throw new NotFoundError();
      // Повторный просмотр, в том числе с другого устройства, не продлевает сутки.
      if (!row.getString(field)) { row.set(field, now); app.save(row); }
    }
  }
  return { collections: collections(app, auth), server_time: now };
}
function save(e) {
  const { teacher, text, record, revision, uploaded, rows, audit } = core(); teacher(e.auth);
  let body;
  try { body = JSON.parse(e.requestInfo().body.metadata); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); } catch { throw new BadRequestError('Не удалось прочитать артефакт'); }
  const files = uploaded(e, 'image');
  if (files.length > 1) throw new BadRequestError('Выберите одно изображение');
  let result;
  e.app.runInTransaction(app => {
    let row = body.id ? record(app, 'story_artifacts', body.id) : null;
    if (row?.getString('owner') && row.getString('owner') !== e.auth.id) throw new NotFoundError();
    const shared = row && !row.getString('owner');
    if (shared && rows(app, 'story_artifacts', 'owner = {:o} && key = {:k}', { o: e.auth.id, k: row.getString('key') }).length) throw new BadRequestError('Каталог изменился. Обновите страницу.');
    revision(row, body.revision);
    const threshold = Number(body.threshold);
    if (typeof body.threshold !== 'number' || !Number.isInteger(threshold) || threshold < 1 || threshold > 1000000 || typeof body.active !== 'boolean') throw new BadRequestError('Порог — целое число от 1 до 1 000 000 баллов');
    const existing = Boolean(row), key = row?.getString('key'), builtin = row?.getString('builtin_key') || '';
    if (shared || !row) row = new Record(app.findCollectionByNameOrId('story_artifacts'));
    row.load({ owner: e.auth.id, title: text(body.title, 120, true), description: text(body.description || '', 2000), threshold, active: body.active, builtin_key: builtin, revision: Number(body.revision) + 1 });
    row.set('key', key || row.id || $security.randomString(15).toLowerCase());
    if (body.remove_image === true) row.set('image', '');
    if (files.length) row.set('image', files[0]);
    if (!row.getString('builtin_key') && !files.length && (!row.getString('image') || body.remove_image === true)) throw new BadRequestError('Добавьте изображение артефакта');
    if (!existing && rows(app, 'story_artifacts', 'owner = {:o}', { o: e.auth.id }).length >= 100) throw new BadRequestError('В каталоге может быть до 100 своих артефактов');
    app.save(row); audit(app, e.auth, row, 'Артефакт: ' + row.getString('title'), existing && !shared ? 'update' : 'create');
    const students = new Set(rows(app, 'story_awards', 'story.owner = {:o}', { o: e.auth.id }).map(a => a.getString('student')));
    for (const a of rows(app, 'story_artifact_unlocks', 'owner = {:o}', { o: e.auth.id })) students.add(a.getString('student'));
    for (const a of rows(app, 'story_participant_controls', 'owner = {:o}', { o: e.auth.id })) students.add(a.getString('student'));
    for (const id of students) syncProgress(app, e.auth.id, id);
    result = view(row);
  });
  return result;
}
function serve(e) {
  const { record, teacher, student } = core(), row = record(e.app, 'story_artifacts', e.request.pathValue('id'));
  if (e.auth?.collection().name === 'teachers') { teacher(e.auth); if (row.getString('owner') && row.getString('owner') !== e.auth.id) throw new NotFoundError(); }
  else { student(e.auth); if (!row.getString('owner') || !collectionAccess(e.app, e.auth, row.getString('owner'))) throw new NotFoundError(); }
  const filename = e.request.pathValue('filename');
  if (!filename || /[\\/]/.test(filename) || row.getString('image') !== filename) throw new NotFoundError();
  const fs = e.app.newFilesystem();
  try {
    const key = row.baseFilesPath() + '/' + filename; if (!fs.exists(key)) throw new NotFoundError();
    e.response.header().set('Cache-Control', 'private, no-store'); e.response.header().set('X-Content-Type-Options', 'nosniff');
    return fs.serve(e.response, e.request, key, filename);
  } finally { fs.close(); }
}
module.exports = { catalog, view, totalPoints, syncProgress, collectionAccess, collections, seen, save, serve };
