// Данные пилота доступны только через эти серверные проверки. Records API и
// штатные файловые URL закрыты независимо от прав на другие разделы Lemma.
// Только для чтения условий старых черновиков; значки больше не выдаются.
const LEGACY_REWARD_KEYS = ['orbit', 'spark', 'eureka', 'detective', 'architect', 'master'];
function rows(app, collection, filter = '', params = {}, sort = 'id') {
  const result = [];
  for (let offset = 0; ; offset += 500) {
    const page = app.findRecordsByFilter(collection, filter, sort, 500, offset, params);
    result.push(...page);
    if (page.length < 500) return result;
  }
}
function record(app, collection, id) {
  if (typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id)) throw new BadRequestError('Некорректный идентификатор');
  try { return app.findRecordById(collection, id); } catch { throw new NotFoundError('Запись недоступна'); }
}
function json(row, field, fallback) { return JSON.parse(row.getString(field) || 'null') ?? fallback; }
function create(app, name, data) { const row = new Record(app.findCollectionByNameOrId(name)); row.load(data); app.save(row); return row; }
function uploaded(e, field) {
  try { return e.findUploadedFiles(field); }
  catch (error) { if (String(error).includes('http: no such file')) return []; throw error; }
}
function teacher(auth) {
  if (!auth || auth.collection().name !== 'teachers') throw new UnauthorizedError();
  if (auth.getString('role') !== 'superadmin' && (auth.getString('role') !== 'editor' || !auth.getStringSlice('allowed_sections').includes('workspace'))) throw new ForbiddenError('Нет права управлять сторис');
}
function student(auth) { if (!auth || auth.collection().name !== 'students') throw new UnauthorizedError(); }
function canGroup(auth, group) {
  return !group.getBool('archived') && !group.getBool('completed') && (auth.getString('role') === 'superadmin'
    || group.getString('owner') === auth.id || group.getStringSlice('co_teachers').includes(auth.id));
}
// Свои группы: владелец или со-ведущий. Superadmin может работать и с чужими,
// но в списках по умолчанию видит только свои и уже настроенные для сторис.
function ownGroup(auth, group) { return group.getString('owner') === auth.id || group.getStringSlice('co_teachers').includes(auth.id); }
function visibleGroups(app, auth, all = false) {
  const configured = new Set(settings(app, auth.id)?.getStringSlice('groups') || []);
  for (const story of rows(app, 'stories', 'owner = {:o}', { o: auth.id })) for (const id of story.getStringSlice('groups')) configured.add(id);
  const superadmin = auth.getString('role') === 'superadmin';
  return rows(app, 'teaching_groups').filter(g => canGroup(auth, g) && (ownGroup(auth, g) || (superadmin && (all || configured.has(g.id)))));
}
function groupAccess(app, auth, id) {
  const group = record(app, 'teaching_groups', id);
  if (!canGroup(auth, group)) throw new ForbiddenError('Нет доступа к группе');
  return group;
}
function owned(app, auth, id) { teacher(auth); const row = record(app, 'stories', id); if (row.getString('owner') !== auth.id) throw new NotFoundError(); return row; }
function settings(app, owner) { return rows(app, 'story_settings', 'owner = {:o}', { o: owner })[0] || null; }
function settingsView(row) { return { enabled: row?.getBool('enabled') || false, groups: row?.getStringSlice('groups') || [], revision: row?.getInt('revision') || 0 }; }
function revision(row, value) { if (!Number.isInteger(Number(value)) || Number(value) !== (row?.getInt('revision') || 0)) throw new BadRequestError('Данные изменились. Обновите страницу и повторите действие.'); }
function text(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new BadRequestError('Проверьте текстовые поля');
  return value.trim();
}
function ids(value) { if (!Array.isArray(value) || value.length > 100 || value.some(id => typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id))) throw new BadRequestError('Выберите группы'); return [...new Set(value)]; }
function audit(app, auth, row, summary, action = 'update') {
  create(app, 'audit_log', { teacher_id: auth.id, teacher_name: auth.getString('name') || auth.getString('username'), action,
    collection_name: row.collection().name, record_id: row.id, record_summary: summary.slice(0, 500) });
}
function activeStudent(row) { return !row.getBool('external') && ['', 'active'].includes(row.getString('status')); }
function roster(app, group) {
  const ids = new Set(rows(app, 'students', 'teaching_group = {:g}', { g: group.id }).filter(activeStudent).map(s => s.id));
  const collection = group.getString('kind') === 'course' ? 'course_members' : 'group_memberships';
  const filter = collection === 'course_members' ? 'course = {:g} && active = true' : 'group = {:g} && (status = "active" || status = "")';
  for (const member of rows(app, collection, filter, { g: group.id })) {
    try { const s = record(app, 'students', member.getString('student')); if (activeStudent(s)) ids.add(s.id); } catch { /* Удалённые ученики не входят в аудиторию. */ }
  }
  return [...ids];
}
function memberGroups(app, auth) {
  if (!activeStudent(auth)) return [];
  const result = new Set([auth.getString('teaching_group')].filter(Boolean));
  for (const m of rows(app, 'group_memberships', 'student = {:s} && (status = "active" || status = "")', { s: auth.id })) result.add(m.getString('group'));
  for (const m of rows(app, 'course_members', 'student = {:s} && active = true', { s: auth.id })) result.add(m.getString('course'));
  return [...result].filter(Boolean);
}
function allowed(app, auth, story, open = true, now = Date.now(), knownGroups) {
  student(auth);
  if (story.getString('state') === 'draft' || (open && (story.getString('state') !== 'published' || Date.parse(story.getString('expires_at')) <= now))) return false;
  if (!json(story, 'recipients', []).includes(auth.id)) return false;
  const s = settings(app, story.getString('owner'));
  if (!s?.getBool('enabled')) return false;
  const memberships = knownGroups || memberGroups(app, auth);
  const enabled = s.getStringSlice('groups');
  let owner;
  try { owner = record(app, 'teachers', story.getString('owner')); teacher(owner); } catch { return false; }
  return story.getStringSlice('groups').some(id => {
    if (!enabled.includes(id) || !memberships.includes(id)) return false;
    try { return canGroup(owner, record(app, 'teaching_groups', id)); } catch { return false; }
  });
}
function studentStory(app, auth, id, open = true) { const row = record(app, 'stories', id); if (!allowed(app, auth, row, open)) throw new NotFoundError('Сторис больше недоступна'); return row; }
function storyView(row, isTeacher = false) {
  const view = { id: row.id, title: row.getString('title'), caption: row.getString('caption'), state: row.getString('state'),
    media_kind: row.getString('media_kind'), media: row.getString('media'), poster: row.getString('poster'), duration: row.getInt('duration'),
    media_layout: json(row, 'media_layout', { fit: 'cover', scale: 1, x: 50, y: 50 }),
    sound_enabled: row.getBool('sound_enabled'), expires_at: row.getString('expires_at'), published_at: row.getString('published_at'),
    answer_enabled: row.getBool('answer_enabled'), solution_enabled: row.getBool('solution_enabled'), answer_attempt_limit: row.getString('expected_answer') ? 2 : 5,
    reward_key: row.getString('reward_key'), award_mode: row.getString('award_mode'), points: row.getInt('points'), revision: row.getInt('revision'),
    scoring_mode: row.getString('scoring_mode') || 'legacy', answer_points: row.getInt('answer_points'), solution_points: row.getInt('solution_points') };
  if (isTeacher) Object.assign(view, { groups: row.getStringSlice('groups'), expected_answer: row.getString('expected_answer'), recipients_count: json(row, 'recipients', []).length });
  return view;
}
function submissionView(row, isTeacher = false) {
  const view = { id: row.id, story: row.getString('story'), kind: row.getString('kind'), answer: row.getString('answer'), comment: row.getString('comment'),
    photos: row.getStringSlice('photos'), status: row.getString('status'), feedback: row.getString('feedback'), revision: row.getInt('revision'),
    attempts: row.getInt('attempts'), submitted_at: row.getString('submitted_at'), reviewed_at: row.getString('reviewed_at') };
  if (isTeacher) Object.assign(view, { student: row.getString('student'), student_name: row.getString('student_name'), reviewed_by_teacher: Boolean(row.getString('reviewer')) });
  return view;
}
function awardView(row) { return { id: row.id, story: row.getString('story'), story_title: row.getString('story_title'), key: row.getString('key'),
  note: row.getString('note'), special: row.getBool('special'), points: row.getInt('points'), awarded_at: row.getString('awarded_at') }; }
function teacherData(app, auth, storyId, allGroups = false) {
  teacher(auth);
  const rosters = new Map(), rosterOf = group => { if (!rosters.has(group.id)) rosters.set(group.id, roster(app, group)); return rosters.get(group.id); };
  const groups = visibleGroups(app, auth, allGroups).map(g => ({ id: g.id, name: g.getString('name'), year: g.getString('year'), count: rosterOf(g).length, own: ownGroup(auth, g) }));
  if (storyId) owned(app, auth, storyId);
  const artifacts = require(`${__hooks}/story_artifacts_lib.js`), config = settings(app, auth.id);
  // Ученики, пришедшие в группы после публикации: учитель добавляет их кнопкой.
  const newcomers = story => {
    if (story.getString('state') !== 'published' || Date.parse(story.getString('expires_at')) <= Date.now() || !config?.getBool('enabled')) return 0;
    const current = new Set(json(story, 'recipients', [])), fresh = new Set();
    for (const id of story.getStringSlice('groups')) {
      if (!config.getStringSlice('groups').includes(id)) continue;
      let group; try { group = record(app, 'teaching_groups', id); } catch { continue; }
      if (!canGroup(auth, group)) continue;
      for (const s of rosterOf(group)) if (!current.has(s)) fresh.add(s);
    }
    return fresh.size;
  };
  return { settings: settingsView(settings(app, auth.id)), groups,
    participants: require(`${__hooks}/story_participants_lib.js`).teacherParticipants(app, auth),
    artifacts: artifacts.catalog(app, auth.id).map(artifacts.view),
    artifact_unlocks: rows(app, 'story_artifact_unlocks', 'owner = {:o} && revoked = false', { o: auth.id }, '-awarded_at').map(a => ({ id: a.id, key: a.getString('artifact_key'), student_name: record(app, 'students', a.getString('student')).getString('name'), threshold: a.getInt('threshold'), awarded_at: a.getString('awarded_at') })),
    stories: (() => {
      const views = new Map();
      for (const v of rows(app, 'story_views', 'story.owner = {:o}', { o: auth.id })) views.set(v.getString('story'), (views.get(v.getString('story')) || 0) + 1);
      return rows(app, 'stories', 'owner = {:o}', { o: auth.id }, '-created').map(s => ({ ...storyView(s, true), new_recipients: newcomers(s), views_count: views.get(s.id) || 0 }));
    })(),
    submissions: rows(app, 'story_submissions', storyId ? 'story = {:s} && story.owner = {:o}' : 'story.owner = {:o}', { s: storyId || '', o: auth.id }, '-submitted_at').map(s => submissionView(s, true)),
    awards: rows(app, 'story_awards', 'story.owner = {:o} && revoked = false && special = false', { o: auth.id }).map(a => ({ ...awardView(a), student: a.getString('student'), student_name: a.getString('student_name') })) };
}
function saveSettings(app, auth, body) {
  teacher(auth);
  let selected = ids(body.groups);
  if (typeof body.enabled !== 'boolean') throw new BadRequestError('Укажите состояние показа');
  let row = settings(app, auth.id); revision(row, body.revision);
  selected = selected.filter(id => {
    try { groupAccess(app, auth, id); return true; }
    catch (error) { if (row?.getStringSlice('groups').includes(id)) return false; throw error; }
  });
  if (!row) row = new Record(app.findCollectionByNameOrId('story_settings'));
  row.load({ owner: auth.id, enabled: body.enabled, groups: selected, revision: Number(body.revision) + 1 }); app.save(row);
  audit(app, auth, row, 'Доступ к сторис: ' + (body.enabled ? 'включён' : 'выключен') + '; групп: ' + selected.length);
  return settingsView(row);
}
function saveStory(e) {
  teacher(e.auth);
  let body;
  try { body = JSON.parse(e.requestInfo().body.metadata); } catch { throw new BadRequestError('Не удалось прочитать настройки'); }
  let result;
  const media = uploaded(e, 'media'), poster = uploaded(e, 'poster');
  if (media.length > 1 || poster.length > 1) throw new BadRequestError('Выберите один медиафайл и одну обложку');
  e.app.runInTransaction(app => {
    let row = body.id ? owned(app, e.auth, body.id) : null;
    revision(row, body.revision);
    const published = row && row.getString('state') !== 'draft';
    const expires = Date.parse(body.expires_at);
    if (!Number.isFinite(expires)) throw new BadRequestError('Укажите срок доступности');
    const wasNew = !row;
    if (!row) row = new Record(app.findCollectionByNameOrId('stories'));
    // При правке публикации обновляем только содержимое. Все зафиксированные
    // условия, получатели и исходное время публикации сохраняются буквально.
    if (!published) {
      const selected = ids(body.groups); selected.forEach(id => groupAccess(app, e.auth, id));
      if (!body.answer_enabled && !body.solution_enabled) throw new BadRequestError('Выберите способ отправки');
      const cumulative = body.scoring_mode === 'cumulative';
      if (!cumulative && (!LEGACY_REWARD_KEYS.includes(body.reward_key) || !['either', 'solution'].includes(body.award_mode))) throw new BadRequestError('Проверьте условия начисления баллов');
      if (!cumulative && body.award_mode === 'solution' && !body.solution_enabled) throw new BadRequestError('Для этих условий нужен приём решений');
      if (!cumulative && ![10, 20, 30].includes(Number(body.points))) throw new BadRequestError('Выберите 10, 20 или 30 очков');
      const answerPoints = body.answer_points === undefined ? 10 : Number(body.answer_points), solutionPoints = body.solution_points === undefined ? 20 : Number(body.solution_points);
      if (cumulative && [answerPoints, solutionPoints].some(n => !Number.isInteger(n) || n < 1 || n > 100)) throw new BadRequestError('Баллы за ответ и решение — целые числа от 1 до 100');
      row.load({ owner: e.auth.id, groups: selected, state: 'draft', answer_enabled: body.answer_enabled === true, solution_enabled: body.solution_enabled === true,
        expected_answer: text(body.expected_answer || '', 100), reward_key: cumulative ? 'spark' : body.reward_key, award_mode: cumulative ? 'either' : body.award_mode,
        points: cumulative ? answerPoints + solutionPoints : Number(body.points), scoring_mode: cumulative ? 'cumulative' : 'legacy', answer_points: answerPoints, solution_points: solutionPoints });
    }
    row.load({ title: text(body.title, 200, true), caption: text(body.caption || '', 2000), expires_at: new Date(expires).toISOString(),
      sound_enabled: body.sound_enabled === true, revision: Number(body.revision) + 1 });
    if (body.media_layout !== undefined) {
      const layout = body.media_layout;
      if (!layout || !['cover', 'contain'].includes(layout.fit) || typeof layout.scale !== 'number' || layout.scale < 1 || layout.scale > 2 || !Number.isFinite(layout.scale) || [layout.x, layout.y].some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100)) throw new BadRequestError('Проверьте масштаб и положение медиа');
      row.set('media_layout', { fit: layout.fit, scale: layout.scale, x: layout.x, y: layout.y });
    }
    if (media.length) {
      const name = String(media[0].originalName || media[0].name || '').toLowerCase();
      const kind = /\.(mp4|webm)$/.test(name) ? 'video' : 'image';
      if (kind === 'video' && (!poster.length || !Number.isFinite(Number(body.duration)) || Number(body.duration) <= 0 || Number(body.duration) > 60)) throw new BadRequestError('Видео — до 60 секунд, с обложкой');
      row.set('media', media[0]); row.set('media_kind', kind); row.set('duration', kind === 'video' ? Math.ceil(Number(body.duration)) : 0);
      row.set('poster', poster.length ? poster[0] : '');
    }
    if (!row.getString('media') && !media.length) throw new BadRequestError('Загрузите фото или короткое видео');
    app.save(row); audit(app, e.auth, row, (published ? 'Правка публикации: ' : 'Черновик сторис: ') + row.getString('title'), wasNew ? 'create' : 'update'); result = storyView(row, true);
  });
  return result;
}
function duplicateStory(app, auth, row) {
  const copy = new Record(app.findCollectionByNameOrId('stories'));
  const groups = row.getStringSlice('groups').filter(id => { try { groupAccess(app, auth, id); return true; } catch { return false; } });
  const answerPoints = row.getString('scoring_mode') === 'cumulative' ? row.getInt('answer_points') : 10;
  const solutionPoints = row.getString('scoring_mode') === 'cumulative' ? row.getInt('solution_points') : 20;
  // Копия — всегда черновик по текущим правилам: срок сутки, баллы накопительные.
  copy.load({ owner: auth.id, title: (row.getString('title') + ' · копия').slice(0, 200), caption: row.getString('caption'), state: 'draft', groups,
    media_kind: row.getString('media_kind'), sound_enabled: row.getBool('sound_enabled'), duration: row.getInt('duration'),
    expires_at: new Date(Date.now() + 86400000).toISOString(), answer_enabled: row.getBool('answer_enabled'), solution_enabled: row.getBool('solution_enabled'),
    expected_answer: row.getString('expected_answer'), reward_key: 'spark', award_mode: 'either', points: answerPoints + solutionPoints,
    scoring_mode: 'cumulative', answer_points: answerPoints, solution_points: solutionPoints, revision: 1 });
  const layout = json(row, 'media_layout', null); if (layout) copy.set('media_layout', layout);
  const fs = app.newFilesystem();
  try {
    for (const field of ['media', 'poster']) {
      const name = row.getString(field);
      if (name) copy.set(field, fs.getReuploadableFile(row.baseFilesPath() + '/' + name, false));
    }
    app.save(copy);
  } finally { fs.close(); }
  audit(app, auth, copy, 'Копия сторис: ' + copy.getString('title'), 'create');
  return storyView(copy, true);
}
// Исправить эталон опубликованной сторис и заново проверить автоматические
// ответы. Ответы, которые проверял учитель, не трогаем.
function recheckAnswers(app, auth, story) {
  let changed = 0;
  for (const s of rows(app, 'story_submissions', 'story = {:s} && kind = "answer" && reviewer = ""', { s: story.id })) {
    const status = normalizeAnswer(s.getString('answer')) === normalizeAnswer(story.getString('expected_answer')) ? 'correct' : 'incorrect';
    if (status === s.getString('status')) continue;
    s.load({ status, revision: s.getInt('revision') + 1 }); app.save(s); changed++;
    let student; try { student = record(app, 'students', s.getString('student')); } catch { continue; }
    syncAward(app, story, student, auth.id);
  }
  return changed;
}
function manage(app, auth, body) {
  const row = owned(app, auth, body.id); revision(row, body.revision);
  if (body.action === 'duplicate') return duplicateStory(app, auth, row);
  if (body.action === 'delete') {
    // Удалить можно черновик или сторис без единой отправки: баллы и история не теряются.
    const used = ['story_submissions', 'story_awards'].some(c => rows(app, c, 'story = {:s}', { s: row.id }).length);
    if (used) throw new BadRequestError('На эту сторис уже отвечали. Её можно только завершить — ответы и баллы сохранятся.');
    audit(app, auth, row, 'Удалена сторис: ' + row.getString('title'), 'delete');
    app.delete(row); return { id: row.id, deleted: true };
  }
  let rechecked = 0;
  if (body.action === 'add_recipients') {
    if (row.getString('state') !== 'published' || Date.parse(row.getString('expires_at')) <= Date.now()) throw new BadRequestError('Добавить учеников можно только в открытую сторис');
    const config = settings(app, auth.id);
    if (!config?.getBool('enabled')) throw new BadRequestError('Сначала включите показ во вкладке «Доступ»');
    const current = json(row, 'recipients', []), known = new Set(current), added = [];
    for (const id of row.getStringSlice('groups')) {
      if (!config.getStringSlice('groups').includes(id)) continue;
      for (const s of roster(app, groupAccess(app, auth, id))) if (!known.has(s)) { known.add(s); added.push(s); }
    }
    if (!added.length) throw new BadRequestError('Новых учеников в группах этой сторис нет');
    if (known.size > 5000) throw new BadRequestError('Нужны получатели: от 1 до 5000 учеников');
    row.set('recipients', [...current, ...added]);
    audit(app, auth, row, 'Сторис: добавлено учеников ' + added.length);
  } else if (body.action === 'fix_answer') {
    if (row.getString('state') === 'draft') throw new BadRequestError('В черновике ответ меняется в редакторе');
    if (!row.getString('expected_answer')) throw new BadRequestError('Ответы этой сторис проверяет учитель — эталона нет');
    row.set('expected_answer', text(body.expected_answer, 100, true));
    audit(app, auth, row, 'Сторис: исправлен верный ответ');
  } else if (body.action === 'publish') {
    if (row.getString('state') !== 'draft' || Date.parse(row.getString('expires_at')) <= Date.now()) throw new BadRequestError('Проверьте состояние и срок сторис');
    const config = settings(app, auth.id), selected = row.getStringSlice('groups');
    if (!config?.getBool('enabled') || !selected.length || selected.some(id => !config.getStringSlice('groups').includes(id))) throw new BadRequestError('Сначала разрешите выбранные группы во вкладке «Доступ»');
    const recipients = [...new Set(selected.flatMap(id => roster(app, groupAccess(app, auth, id))))];
    if (!recipients.length || recipients.length > 5000) throw new BadRequestError('Нужны получатели: от 1 до 5000 учеников');
    row.set('recipients', recipients); row.set('published_at', new Date().toISOString()); row.set('state', 'published');
  } else if (body.action === 'close') {
    if (row.getString('state') !== 'published') throw new BadRequestError('Эта сторис не опубликована');
    row.set('state', 'closed');
  } else throw new BadRequestError('Неизвестное действие');
  row.set('revision', row.getInt('revision') + 1); app.save(row);
  if (['publish', 'close'].includes(body.action)) audit(app, auth, row, 'Сторис: ' + body.action);
  if (body.action === 'fix_answer') rechecked = recheckAnswers(app, auth, row);
  return { ...storyView(row, true), ...(body.action === 'fix_answer' ? { rechecked } : {}) };
}
function myData(app, auth) {
  student(auth);
  const memberships = memberGroups(app, auth);
  // PB хранит дату с пробелом: ISO с T исключал ещё открытые сторис текущего дня.
  const stories = memberships.length ? rows(app, 'stories', 'state = "published" && expires_at > {:now}', { now: new Date().toISOString().replace('T', ' ') }, '-published_at')
    .filter(row => allowed(app, auth, row, true, Date.now(), memberships)) : [];
  // Всё по ученику — тремя запросами на весь список, а не по три на каждую сторис:
  // список опрашивается каждые 15–60 секунд у каждого ученика класса.
  const seen = new Set(rows(app, 'story_views', 'student = {:u}', { u: auth.id }).map(v => v.getString('story')));
  const points = new Map(), sent = new Map(), teachers = new Map();
  if (stories.length) {
    for (const a of rows(app, 'story_awards', 'student = {:u} && special = false && revoked = false', { u: auth.id })) points.set(a.getString('story'), (points.get(a.getString('story')) || 0) + a.getInt('points'));
    for (const sub of rows(app, 'story_submissions', 'student = {:u}', { u: auth.id })) { const list = sent.get(sub.getString('story')) || []; list.push(submissionView(sub)); sent.set(sub.getString('story'), list); }
  }
  const teacherName = id => { if (!teachers.has(id)) { let name = ''; try { name = record(app, 'teachers', id).getString('name'); } catch {} teachers.set(id, name || 'Твой учитель'); } return teachers.get(id); };
  return { items: stories.map(row => ({ ...storyView(row), viewed: seen.has(row.id), teacher_name: teacherName(row.getString('owner')),
    earned_points: points.get(row.id) || 0, submissions: sent.get(row.id) || [] })), server_time: new Date().toISOString() };
}
function normalizeAnswer(value) { return String(value).trim().toLowerCase().replace(/\s+/g, '').replace(/,/g, '.').replace(/[−–]/g, '-'); }
function syncAward(app, story, authStudent, teacherId = '') {
  const submissions = rows(app, 'story_submissions', 'story = {:s} && student = {:u}', { s: story.id, u: authStudent.id });
  const cumulative = story.getString('scoring_mode') === 'cumulative';
  const solution = submissions.some(s => s.getString('status') === 'correct' && s.getString('kind') === 'solution');
  const answer = submissions.some(s => s.getString('status') === 'correct' && s.getString('kind') === 'answer');
  const points = cumulative ? (solution ? story.getInt('answer_points') + story.getInt('solution_points') : answer ? story.getInt('answer_points') : 0) : story.getInt('points');
  const correct = cumulative ? points > 0 : submissions.some(s => s.getString('status') === 'correct' && (story.getString('award_mode') !== 'solution' || s.getString('kind') === 'solution'));
  let award = rows(app, 'story_awards', 'story = {:s} && student = {:u} && special = false', { s: story.id, u: authStudent.id })[0];
  const before = award && !award.getBool('revoked') ? award.getInt('points') : 0;
  if (!award && !correct) return { points_delta: 0, story_points: 0, unlocked_artifacts: [] };
  if (!award) award = new Record(app.findCollectionByNameOrId('story_awards'));
  award.load({ story: story.id, student: authStudent.id, student_name: authStudent.getString('name'), story_title: story.getString('title'),
    key: 'story_points', special: false, revoked: !correct, points, awarded_at: award.getString('awarded_at') || new Date().toISOString(), awarded_by: teacherId });
  const delta = (correct ? points : 0) - before;
  if (delta !== 0) award.load({ notice_at: teacherId && delta > 0 ? new Date().toISOString() : '', notice_points: teacherId && delta > 0 ? delta + (!award.getString('notice_seen_at') ? award.getInt('notice_points') : 0) : 0, notice_seen_at: '' });
  app.save(award);
  const progress = require(`${__hooks}/story_artifacts_lib.js`).syncProgress(app, story.getString('owner'), authStudent.id);
  return { points_delta: (correct ? points : 0) - before, story_points: correct ? points : 0, unlocked_artifacts: progress.unlocked };
}
function submit(e) {
  student(e.auth);
  const body = e.requestInfo().body, photos = uploaded(e, 'photos');
  let result;
  e.app.runInTransaction(app => {
    const story = studentStory(app, e.auth, body.story);
    const kind = body.kind;
    if (!['answer', 'solution'].includes(kind) || !story.getBool(kind + '_enabled')) throw new BadRequestError('Этот способ отправки недоступен');
    let row = rows(app, 'story_submissions', 'story = {:s} && student = {:u} && kind = {:k}', { s: story.id, u: e.auth.id, k: kind })[0];
    revision(row, body.revision);
    if (row?.getString('status') === 'correct') throw new BadRequestError('Верный результат уже принят');
    const attempts = row?.getInt('attempts') || 0;
    const automatic = kind === 'answer' && Boolean(story.getString('expected_answer'));
    // Ответ на просьбу учителя уточнить — не новая попытка.
    const clarifying = row?.getString('status') === 'clarify';
    if (!clarifying && attempts >= (automatic ? 2 : 5)) throw new BadRequestError('Попытки закончились');
    if (kind === 'solution' && (photos.length < 1 || photos.length > 3)) throw new BadRequestError('Приложите от 1 до 3 фотографий, до 8 МБ каждая');
    if (kind === 'answer' && photos.length) throw new BadRequestError('Для ответа не нужны фотографии');
    const answerValue = typeof body.answer === 'number' && Number.isFinite(body.answer) ? String(body.answer) : (body.answer ?? '');
    const answer = kind === 'answer' ? text(answerValue, 100, true) : '';
    const status = automatic ? (normalizeAnswer(answer) === normalizeAnswer(story.getString('expected_answer')) ? 'correct' : 'incorrect') : 'pending';
    if (!row) row = new Record(app.findCollectionByNameOrId('story_submissions'));
    const commentValue = typeof body.comment === 'number' && Number.isFinite(body.comment) ? String(body.comment) : (body.comment ?? '');
    row.load({ story: story.id, student: e.auth.id, student_name: e.auth.getString('name'), kind, answer, comment: text(commentValue, 2000),
      status, feedback: '', reviewer: '', review_seen_at: '', reviewed_at: automatic ? new Date().toISOString() : '', submitted_at: new Date().toISOString(), attempts: attempts + (clarifying ? 0 : 1), revision: Number(body.revision) + 1 });
    if (kind === 'solution') row.set('photos', photos);
    app.save(row); const score = syncAward(app, story, e.auth); result = { ...submissionView(row), ...score };
  });
  return result;
}
function review(app, auth, body) {
  teacher(auth);
  const row = record(app, 'story_submissions', body.id), story = owned(app, auth, row.getString('story'));
  revision(row, body.revision);
  if (!['correct', 'incorrect', 'clarify'].includes(body.status)) throw new BadRequestError('Укажите результат проверки');
  row.load({ status: body.status, feedback: text(body.feedback || '', 1000), reviewer: auth.id, reviewed_at: new Date().toISOString(), review_seen_at: '', revision: row.getInt('revision') + 1 });
  app.save(row); const score = syncAward(app, story, record(app, 'students', row.getString('student')), auth.id);
  audit(app, auth, row, 'Проверка сторис: ' + body.status); return { ...submissionView(row, true), ...score };
}
// История собственных ответов ученика — и по завершённым сторис: статус и
// комментарий учителя. Эталон, фото и условие сюда не входят. Видна, пока
// у учителя открыт доступ группе ученика, как и коллекция артефактов.
function replyAttention(row) {
  return Boolean(row.getString('reviewer')) && (['incorrect', 'clarify'].includes(row.getString('status')) || Boolean(row.getString('feedback')));
}
function myReplies(app, auth) {
  student(auth);
  const artifacts = require(`${__hooks}/story_artifacts_lib.js`), memberships = memberGroups(app, auth), now = Date.now();
  const stories = new Map(), teachers = new Map(), items = [];
  for (const row of app.findRecordsByFilter('story_submissions', 'student = {:u}', '-submitted_at', 200, 0, { u: auth.id })) {
    const storyId = row.getString('story');
    if (!stories.has(storyId)) {
      let story = null;
      try { story = app.findRecordById('stories', storyId); } catch { /* Удалённая сторис в истории не показывается. */ }
      stories.set(storyId, story && { row: story, open: allowed(app, auth, story, true, now, memberships) });
    }
    const entry = stories.get(storyId); if (!entry) continue;
    const owner = entry.row.getString('owner');
    if (!teachers.has(owner)) {
      let name = null;
      if (artifacts.collectionAccess(app, auth, owner, memberships)) { try { name = record(app, 'teachers', owner).getString('name') || 'Твой учитель'; } catch { name = null; } }
      teachers.set(owner, name);
    }
    if (teachers.get(owner) === null) continue;
    const kind = row.getString('kind');
    items.push({ id: row.id, story: storyId, story_title: entry.row.getString('title'), teacher_name: teachers.get(owner), kind,
      answer: row.getString('answer'), photos_count: row.getStringSlice('photos').length, status: row.getString('status'), feedback: row.getString('feedback'),
      attempts: row.getInt('attempts'), attempt_limit: kind === 'answer' && entry.row.getString('expected_answer') ? 2 : 5,
      submitted_at: row.getString('submitted_at'), reviewed_at: row.getString('reviewed_at'), teacher_reviewed: Boolean(row.getString('reviewer')),
      attention: replyAttention(row), seen_at: row.getString('review_seen_at'), open: entry.open });
  }
  return { items, server_time: new Date().toISOString() };
}
function seenReplies(app, auth, body) {
  student(auth);
  const ids = body.ids ?? [];
  if (!Array.isArray(ids) || ids.length > 200 || ids.some(id => typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id))) throw new BadRequestError('Некорректный список ответов');
  const artifacts = require(`${__hooks}/story_artifacts_lib.js`), memberships = memberGroups(app, auth), now = new Date().toISOString();
  for (const id of new Set(ids)) {
    const row = record(app, 'story_submissions', id);
    if (row.getString('student') !== auth.id || !row.getString('reviewer')) throw new NotFoundError();
    const story = record(app, 'stories', row.getString('story'));
    if (!artifacts.collectionAccess(app, auth, story.getString('owner'), memberships)) throw new NotFoundError();
    // Ревизию не меняем: отметка просмотра не мешает учителю, открывшему проверку.
    if (!row.getString('review_seen_at')) { row.set('review_seen_at', now); app.save(row); }
  }
  return myReplies(app, auth);
}
function myAwards(app, auth) { student(auth); return { items: [], collections: require(`${__hooks}/story_artifacts_lib.js`).collections(app, auth), server_time: new Date().toISOString() }; }
function board(app, auth, id, month) {
  const source = studentStory(app, auth, id, false);
  const seasonOf = row => new Date(Date.parse(row.getString('published_at')) + 3 * 3600000).toISOString().slice(0, 7);
  const season = month || seasonOf(source);
  if (!/^\d{4}-\d{2}$/.test(season)) throw new BadRequestError('Неверный сезон');
  const eligible = rows(app, 'stories', 'owner = {:o} && state != "draft"', { o: source.getString('owner') })
    .filter(s => seasonOf(s) === season && allowed(app, auth, s, false)
      && JSON.stringify(json(s, 'recipients', []).sort()) === JSON.stringify(json(source, 'recipients', []).sort()));
  const result = new Map();
  for (const story of eligible) {
    for (const s of rows(app, 'story_submissions', 'story = {:s}', { s: story.id })) {
      const id = s.getString('student');
      if (!result.has(id)) { const parts = s.getString('student_name').trim().split(/\s+/); result.set(id, { id, name: parts[1] || parts[0] || 'Ученик', points: 0, awards: [] }); }
    }
    for (const a of rows(app, 'story_awards', 'story = {:s} && revoked = false', { s: story.id })) {
      const item = result.get(a.getString('student')); if (!item) continue;
      item.points += a.getInt('points');
    }
  }
  const items = [...result.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'ru'));
  let rank = 0;
  items.forEach((item, i) => { if (!i || item.points !== items[i - 1].points) rank = i + 1; item.rank = rank; });
  return { season, items };
}
// Ученик открыл сторис. Первый просмотр запоминается, последний — не чаще раза в 10 минут.
function recordView(app, auth, id) {
  const story = studentStory(app, auth, id), now = new Date();
  const row = rows(app, 'story_views', 'story = {:s} && student = {:u}', { s: story.id, u: auth.id })[0];
  if (!row) { create(app, 'story_views', { story: story.id, student: auth.id, first_seen: now.toISOString(), last_seen: now.toISOString() }); return { viewed: true, first: true }; }
  if (now - Date.parse(row.getString('last_seen').replace(' ', 'T')) > 600000) { row.set('last_seen', now.toISOString()); app.save(row); }
  return { viewed: true, first: false };
}
// Кому адресована сторис: открыл ли, ответил ли. Только учителю-владельцу.
function audience(app, auth, id) {
  const story = owned(app, auth, id), recipients = json(story, 'recipients', []);
  const views = new Map(rows(app, 'story_views', 'story = {:s}', { s: story.id }).map(v => [v.getString('student'), v.getString('first_seen')]));
  const replied = new Set(rows(app, 'story_submissions', 'story = {:s}', { s: story.id }).map(s => s.getString('student')));
  const items = recipients.map(sid => {
    let name = 'Ученик удалён'; try { name = app.findRecordById('students', sid).getString('name') || 'Без имени'; } catch {}
    return { id: sid, name, viewed_at: views.get(sid) || '', replied: replied.has(sid) };
  }).sort((a, b) => Number(Boolean(a.viewed_at)) - Number(Boolean(b.viewed_at)) || a.name.localeCompare(b.name, 'ru'));
  return { id: story.id, recipients: items.length, viewed: items.filter(i => i.viewed_at).length, replied: items.filter(i => i.replied).length, items };
}
// Видео с поддержкой Range: тег <video> не умеет заголовок Authorization,
// поэтому доступ — по короткому файловому токену PocketBase в адресе.
function streamFile(e) {
  const token = e.requestInfo().query.token || '';
  let auth = null; try { auth = token ? e.app.findAuthRecordByToken(token, 'file') : null; } catch { auth = null; }
  if (!auth) throw new UnauthorizedError('Ссылка устарела');
  const name = auth.collection().name;
  if (name !== 'teachers' && name !== 'students') throw new UnauthorizedError();
  e.auth = auth;
  return serveFile(e);
}
function serveFile(e, submissionFile = false) {
  let row, field;
  if (submissionFile) {
    row = record(e.app, 'story_submissions', e.request.pathValue('id')); field = 'photos';
    if (e.auth?.collection().name === 'teachers') owned(e.app, e.auth, row.getString('story'));
    else { student(e.auth); if (row.getString('student') !== e.auth.id) throw new NotFoundError(); studentStory(e.app, e.auth, row.getString('story')); }
  } else {
    row = e.auth?.collection().name === 'teachers' ? owned(e.app, e.auth, e.request.pathValue('id')) : studentStory(e.app, e.auth, e.request.pathValue('id'));
    field = e.request.pathValue('field'); if (!['media', 'poster'].includes(field)) throw new NotFoundError();
  }
  const filename = e.request.pathValue('filename');
  if (/[\\/]/.test(filename) || !(field === 'photos' ? row.getStringSlice(field) : [row.getString(field)]).includes(filename)) throw new NotFoundError();
  const fs = e.app.newFilesystem();
  try {
    const key = row.baseFilesPath() + '/' + filename;
    if (!fs.exists(key)) throw new NotFoundError();
    e.response.header().set('Cache-Control', 'private, no-store'); e.response.header().set('X-Content-Type-Options', 'nosniff');
    return fs.serve(e.response, e.request, key, filename);
  } finally { fs.close(); }
}
module.exports = { teacherData, saveSettings, saveStory, manage, myData, submit, review, myAwards, myReplies, seenReplies, board, serveFile, streamFile, recordView, audience, syncAward, normalizeAnswer,
  rows, record, json, create, teacher, student, audit, text, revision, uploaded, allowed, memberGroups, settings, canGroup, ownGroup, visibleGroups, roster };
