function core() { return require(`${__hooks}/stories_lib.js`); }
function artifacts() { return require(`${__hooks}/story_artifacts_lib.js`); }
function control(app, owner, student) { return core().rows(app, 'story_participant_controls', 'owner = {:o} && student = {:s}', { o: owner, s: student })[0] || null; }
function adjustment(app, owner, student) { return control(app, owner, student)?.getInt('adjustment') || 0; }
// publicGroups — рейтинг для ученика (только эти группы, без истории);
// без него — учительский список: свои и настроенные для сторис группы + история.
function participants(app, auth, publicGroups) {
  const { rows, canGroup, roster, record, json, visibleGroups } = core(), owner = auth.id;
  const groups = publicGroups ? rows(app, 'teaching_groups').filter(g => canGroup(auth, g) && publicGroups.includes(g.id)) : visibleGroups(app, auth);
  const people = new Map();
  const add = id => {
    if (!people.has(id)) { const s = record(app, 'students', id); people.set(id, { id, name: s.getString('name'), groups: [], automatic_points: 0, adjustment: 0, points: 0, revision: 0, note: '', artifact_overrides: {}, artifacts: [] }); }
    return people.get(id);
  };
  for (const g of groups) for (const id of roster(app, g)) add(id).groups.push({ id: g.id, name: g.getString('name') });
  const awards = rows(app, 'story_awards', 'story.owner = {:o} && revoked = false', { o: owner });
  const controls = rows(app, 'story_participant_controls', 'owner = {:o}', { o: owner });
  const unlocks = rows(app, 'story_artifact_unlocks', 'owner = {:o} && revoked = false', { o: owner });
  if (!publicGroups) {
    for (const a of [...awards, ...controls, ...unlocks, ...rows(app, 'story_submissions', 'story.owner = {:o}', { o: owner })]) add(a.getString('student'));
  }
  for (const a of awards) { const item = people.get(a.getString('student')); if (item) item.automatic_points += a.getInt('points'); }
  for (const c of controls) { const item = people.get(c.getString('student')); if (item) Object.assign(item, { adjustment: c.getInt('adjustment'), revision: c.getInt('revision'), note: c.getString('note'), artifact_overrides: json(c, 'artifact_overrides', {}) }); }
  const catalog = new Map(artifacts().catalog(app, owner).map(a => [a.getString('key'), artifacts().view(a)]));
  for (const a of unlocks) { const item = people.get(a.getString('student')), artifact = catalog.get(a.getString('artifact_key')); if (item && artifact) item.artifacts.push(artifact); }
  const items = [...people.values()].map(item => ({ ...item, points: Math.max(0, item.automatic_points + item.adjustment) })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'ru'));
  let rank = 0; items.forEach((item, i) => { if (!i || item.points !== items[i - 1].points) rank = i + 1; item.rank = rank; });
  return items;
}
function teacherParticipants(app, auth) { core().teacher(auth); return participants(app, auth); }
function ranking(app, auth) {
  const { student, rows, record, memberGroups, settings } = core(); student(auth);
  const memberships = memberGroups(app, auth);
  const collections = [];
  for (const access of rows(app, 'story_settings', 'enabled = true')) {
    const owner = access.getString('owner');
    if (!artifacts().collectionAccess(app, auth, owner, memberships)) continue;
    const teacher = record(app, 'teachers', owner);
    // Только общие с учеником разрешённые группы; ни ФИО, ни история ответов не выдаются.
    const groups = settings(app, owner).getStringSlice('groups').filter(id => memberships.includes(id));
    const items = participants(app, teacher, groups).map(item => ({ id: item.id, name: item.name.trim().split(/\s+/)[1] || item.name.trim().split(/\s+/)[0] || 'Ученик', points: item.points, rank: item.rank, artifacts: item.artifacts }));
    collections.push({ owner, teacher_name: teacher.getString('name') || 'Твой учитель', items });
  }
  return { collections };
}
function save(app, auth, body) {
  const { teacher, revision, text, create, audit } = core(); teacher(auth);
  const item = teacherParticipants(app, auth).find(p => p.id === body.student);
  if (!item) throw new NotFoundError('Ученик недоступен');
  let row = control(app, auth.id, item.id); revision(row, body.revision);
  if (body.expected_points !== item.points) throw new BadRequestError('Баллы изменились. Обновите список участников.');
  if (!Number.isInteger(body.points) || body.points < 0 || body.points > 1000000 || Math.abs(body.points - item.automatic_points) > 1000000) throw new BadRequestError('Баллы — целое число от 0 до 1 000 000');
  const overrides = body.artifact_overrides;
  const keys = new Set(artifacts().catalog(app, auth.id).map(a => a.getString('key')));
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides) || Object.keys(overrides).length > 115 || Object.keys(overrides).some(key => !keys.has(key) || !['granted', 'revoked'].includes(overrides[key]))) throw new BadRequestError('Проверьте ручные назначения артефактов');
  const note = text(body.note, 500, true);
  const data = { owner: auth.id, student: item.id, adjustment: body.points - item.automatic_points, artifact_overrides: overrides, note, revision: item.revision + 1 };
  if (row) { row.load(data); app.save(row); } else row = create(app, 'story_participant_controls', data);
  artifacts().syncProgress(app, auth.id, item.id);
  audit(app, auth, row, 'Ручные награды: ' + item.name + '; баллы ' + item.points + ' → ' + body.points + '; ' + note + '; артефакты ' + JSON.stringify(overrides));
  return teacherParticipants(app, auth).find(p => p.id === item.id);
}
module.exports = { control, adjustment, teacherParticipants, ranking, save };
