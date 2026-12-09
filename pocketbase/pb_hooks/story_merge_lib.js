// Слияние двух аккаунтов ученика: история сторис переезжает на оставшийся
// аккаунт. Без этого удаление донора обнуляло ссылки — ответы, баллы,
// артефакты и просмотры пропадали из кабинета и рейтинга.
// Вызывается из merge_students.pb.js внутри его транзакции.
function list(app, collection, filter, params) {
  try { return app.findRecordsByFilter(collection, filter, '', 0, 0, params); }
  catch (err) { if (String(err).includes('no rows') || String(err).includes('Missing') || String(err).includes('not found')) return []; throw err; }
}
function has(app, collection) { try { app.findCollectionByNameOrId(collection); return true; } catch { return false; } }
function count(app, from) {
  const result = {};
  for (const name of ['story_submissions', 'story_awards', 'story_artifact_unlocks', 'story_participant_controls', 'story_views'])
    if (has(app, name)) result[name] = list(app, name, 'student = {:id}', { id: from }).length;
  return result;
}
const RANK = { correct: 3, pending: 2, clarify: 2, incorrect: 1 };
// Из двух отправок одного вида на одну сторис остаётся «лучшая»: верная,
// затем проверенная учителем, затем более поздняя.
function better(a, b) {
  const r = (RANK[a.getString('status')] || 0) - (RANK[b.getString('status')] || 0);
  if (r) return r > 0 ? a : b;
  const t = Number(Boolean(a.getString('reviewer'))) - Number(Boolean(b.getString('reviewer')));
  if (t) return t > 0 ? a : b;
  return String(a.getString('submitted_at')) >= String(b.getString('submitted_at')) ? a : b;
}
function merge(app, from, to) {
  if (!has(app, 'stories')) return { moved: {}, dropped: {} };
  const target = app.findRecordById('students', to), name = target.getString('name');
  const moved = {}, dropped = {}, stories = new Set(), owners = new Set();
  const bump = (bag, key) => { bag[key] = (bag[key] || 0) + 1; };
  const move = (row, collection, extra = {}) => { row.set('student', to); for (const k in extra) row.set(k, extra[k]); app.save(row); bump(moved, collection); };
  const drop = (row, collection) => { app.delete(row); bump(dropped, collection); };

  for (const row of list(app, 'story_submissions', 'student = {:id}', { id: from })) {
    stories.add(row.getString('story'));
    const clash = list(app, 'story_submissions', 'student = {:to} && story = {:s} && kind = {:k}', { to, s: row.getString('story'), k: row.getString('kind') })[0];
    if (clash) {
      if (better(row, clash) === row) { drop(clash, 'story_submissions'); move(row, 'story_submissions', { student_name: name }); }
      else drop(row, 'story_submissions');
    } else move(row, 'story_submissions', { student_name: name });
  }
  for (const row of list(app, 'story_awards', 'student = {:id}', { id: from })) {
    stories.add(row.getString('story'));
    const clash = list(app, 'story_awards', 'student = {:to} && story = {:s} && key = {:k} && special = {:sp}', { to, s: row.getString('story'), k: row.getString('key'), sp: row.getBool('special') })[0];
    // Баллы за сторис пересчитываются ниже по объединённым отправкам.
    if (clash) drop(row, 'story_awards'); else move(row, 'story_awards', { student_name: name });
  }
  if (has(app, 'story_artifact_unlocks')) for (const row of list(app, 'story_artifact_unlocks', 'student = {:id}', { id: from })) {
    owners.add(row.getString('owner'));
    const clash = list(app, 'story_artifact_unlocks', 'student = {:to} && owner = {:o} && artifact_key = {:k}', { to, o: row.getString('owner'), k: row.getString('artifact_key') })[0];
    if (!clash) { move(row, 'story_artifact_unlocks'); continue; }
    // Остаётся действующая выдача, из двух действующих — более ранняя.
    const keepDonor = (clash.getBool('revoked') && !row.getBool('revoked')) || (clash.getBool('revoked') === row.getBool('revoked') && row.getString('awarded_at') && row.getString('awarded_at') < clash.getString('awarded_at'));
    if (keepDonor) { drop(clash, 'story_artifact_unlocks'); move(row, 'story_artifact_unlocks'); } else drop(row, 'story_artifact_unlocks');
  }
  if (has(app, 'story_participant_controls')) for (const row of list(app, 'story_participant_controls', 'student = {:id}', { id: from })) {
    owners.add(row.getString('owner'));
    // Ручная правка учителя у оставшегося аккаунта главнее.
    const clash = list(app, 'story_participant_controls', 'student = {:to} && owner = {:o}', { to, o: row.getString('owner') })[0];
    if (clash) drop(row, 'story_participant_controls'); else move(row, 'story_participant_controls');
  }
  if (has(app, 'story_views')) for (const row of list(app, 'story_views', 'student = {:id}', { id: from })) {
    const clash = list(app, 'story_views', 'student = {:to} && story = {:s}', { to, s: row.getString('story') })[0];
    if (!clash) { move(row, 'story_views'); continue; }
    if (row.getString('first_seen') && (!clash.getString('first_seen') || row.getString('first_seen') < clash.getString('first_seen'))) clash.set('first_seen', row.getString('first_seen'));
    if (row.getString('last_seen') > clash.getString('last_seen')) clash.set('last_seen', row.getString('last_seen'));
    app.save(clash); drop(row, 'story_views');
  }
  // Адресаты сторис хранятся списком id: донор заменяется оставшимся аккаунтом.
  const holders = arrayOf(new DynamicModel({ id: '' }));
  app.db().newQuery('SELECT id FROM stories WHERE recipients LIKE {:p}').bind({ p: '%"' + from + '"%' }).all(holders);
  for (const h of holders) {
    const story = app.findRecordById('stories', h.id), recipients = JSON.parse(story.getString('recipients') || '[]');
    const next = [...new Set(recipients.map(id => id === from ? to : id))];
    story.set('recipients', next); app.save(story); bump(moved, 'stories.recipients');
  }
  const lib = require(`${__hooks}/stories_lib.js`);
  for (const id of stories) {
    let story; try { story = app.findRecordById('stories', id); } catch { continue; }
    owners.add(story.getString('owner'));
    lib.syncAward(app, story, target, '');
  }
  if (has(app, 'story_artifact_unlocks')) {
    const artifacts = require(`${__hooks}/story_artifacts_lib.js`);
    for (const owner of owners) if (owner) artifacts.syncProgress(app, owner, to);
  }
  return { moved, dropped };
}
module.exports = { merge, count };
