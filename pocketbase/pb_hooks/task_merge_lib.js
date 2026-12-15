/**
 * Слияние дублей задач банка (хук task_merge.pb.js).
 *
 * Копия (loser) сливается в остающуюся задачу (winner): все ссылки на копию
 * переходят на winner, ответы учеников — тоже, код копии уходит в
 * winner.old_codes, теги и подтемы объединяются, пустое решение/критерии/
 * разбор берутся у копии. После проверки «ссылок на копию не осталось» копия
 * удаляется (её собственные картинки условия уходят каскадом).
 *
 * Модуль чистый: БД — через адаптер
 *   db.rows(sql, params) → массив объектов (SELECT должен вернуть одну
 *                           колонку `data` с json_group_array(json_object(…)))
 *   db.run(sql, params)  → выполнить запись
 * Параметры — в синтаксисе PocketBase `{:name}`. Удаление записи и журнал
 * делает хук (удаление через приложение: каскады и файлы).
 *
 * Где лежат ссылки на задачу, модуль узнаёт из `_collections` (schemaFrom):
 * relation-поля на tasks и все json-поля. id записей PocketBase — 15 случайных
 * символов, поэтому замена id подстрокой в JSON безопасна.
 */

var TASK_COLUMNS = ['id', 'code', 'old_codes', 'topic', 'subtopic', 'tags', 'difficulty',
  'statement_md', 'answer', 'solution_md', 'explanation_md', 'criteria_md', 'source', 'year',
  'image', 'sdamgia_id', 'sdamgia_url', 'exam_part', 'max_score', 'context', 'created', 'updated'];
// Пустое у остающейся — берём у первой копии, где заполнено.
var FILL_FIELDS = ['solution_md', 'explanation_md', 'criteria_md', 'sdamgia_id', 'sdamgia_url', 'max_score', 'context'];
// Картинки этих ролей переезжают вместе с перенесённым полем.
var ROLE_FIELD = { solution: 'solution_md', criteria: 'criteria_md' };
// Одиночные связи, где две копии в одной «паре» — конфликт (один ответ
// попытки на задачу, один пункт листка).
var PAIR_KEYS = { attempt_answers: 'attempt', listok_items: 'sheet' };
// Связь, где дубль членства просто снимается.
var DROP_DUP = { task_family_members: 'family' };
// Сами задачи, журнал слияний и картинки задач — не «чужие ссылки».
var SKIP_COLLECTIONS = { tasks: 1, task_merges: 1, audit_log: 1 };
var ID_RE = /^[a-z0-9]{15}$/;

function MergeError(code, message, details) {
  var e = new Error(message);
  e.mergeCode = code;
  e.details = details || null;
  return e;
}

function norm(s) {
  return String(s == null ? '' : s).replace(/­/g, '').replace(/ /g, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

function q(name) { return '"' + String(name).replace(/"/g, '""') + '"'; }

function listOf(v) {
  if (Array.isArray(v)) return v.filter(Boolean).map(String);
  if (v == null || v === '') return [];
  if (typeof v === 'string') {
    var t = v.trim();
    if (t.charAt(0) === '[') {
      try { var a = JSON.parse(t); return Array.isArray(a) ? a.filter(Boolean).map(String) : []; } catch (_) { return []; }
    }
    return t ? [t] : [];
  }
  return [];
}

function union(a, b) {
  var out = a.slice();
  for (var i = 0; i < b.length; i++) if (out.indexOf(b[i]) < 0) out.push(b[i]);
  return out;
}

function filled(v) { return !(v == null || v === '' || v === 0 || (typeof v === 'string' && !v.trim())); }

/**
 * Где искать ссылки на задачи. rows — строки `_collections` ({id, name, type, fields}).
 */
function schemaFrom(rows) {
  var tasksRow = null;
  var parsed = rows.map(function (r) {
    var fields = typeof r.fields === 'string' ? JSON.parse(r.fields || '[]') : (r.fields || []);
    var row = { id: r.id, name: r.name, type: r.type, fields: fields };
    if (r.name === 'tasks') tasksRow = row;
    return row;
  });
  if (!tasksRow) throw new Error('нет коллекции tasks');
  var relations = [];
  var jsonFields = [];
  var taskMulti = {};
  parsed.forEach(function (c) {
    if (c.name === 'tasks') {
      c.fields.forEach(function (f) { if (f.type === 'relation') taskMulti[f.name] = Number(f.maxSelect) !== 1; });
    }
    if (c.type === 'view' || c.name.charAt(0) === '_' || SKIP_COLLECTIONS[c.name]) return;
    var hasUpdated = c.fields.some(function (f) { return f.name === 'updated'; });
    c.fields.forEach(function (f) {
      if (f.type === 'relation' && f.collectionId === tasksRow.id) {
        relations.push({ collection: c.name, field: f.name, multi: Number(f.maxSelect) !== 1,
          cascade: !!f.cascadeDelete, hasUpdated: hasUpdated });
      } else if (f.type === 'json') {
        jsonFields.push({ collection: c.name, field: f.name, hasUpdated: hasUpdated });
      }
    });
  });
  return { tasksId: tasksRow.id, relations: relations, json: jsonFields, taskMulti: taskMulti };
}

function inList(ids, prefix) {
  var params = {};
  var names = ids.map(function (id, i) { params[prefix + i] = id; return '{:' + prefix + i + '}'; });
  return { sql: names.join(', '), params: params };
}

function readTasks(db, ids) {
  var l = inList(ids, 't');
  var obj = TASK_COLUMNS.map(function (c) { return "'" + c + "', " + q(c); }).join(', ');
  var rows = db.rows('SELECT json_group_array(json_object(' + obj + ')) AS data FROM tasks WHERE id IN (' + l.sql + ')', l.params);
  var byId = {};
  rows.forEach(function (r) { byId[r.id] = r; });
  return byId;
}

function readImages(db, ids) {
  var l = inList(ids, 'i');
  return db.rows("SELECT json_group_array(json_object('id', id, 'task', task, 'role', role, 'order', \"order\", 'file', file)) AS data"
    + ' FROM task_images WHERE task IN (' + l.sql + ')', l.params);
}

/** Записи, где в одной строке оказались две задачи группы. */
function findConflicts(db, schema, ids) {
  var out = [];
  schema.relations.forEach(function (rel) {
    if (rel.collection === 'task_images') return;
    if (rel.multi) {
      var params = {};
      var cond = ids.map(function (id, i) { params['m' + i] = '"' + id + '"'; return 'instr(' + q(rel.field) + ', {:m' + i + '}) > 0'; }).join(' OR ');
      db.rows("SELECT json_group_array(json_object('id', id, 'v', " + q(rel.field) + ')) AS data FROM ' + q(rel.collection) + ' WHERE ' + cond, params)
        .forEach(function (r) {
          var hit = listOf(r.v).filter(function (t) { return ids.indexOf(t) >= 0; });
          var uniq = hit.filter(function (t, i) { return hit.indexOf(t) === i; });
          if (uniq.length > 1) out.push({ collection: rel.collection, field: rel.field, id: r.id });
        });
    } else if (PAIR_KEYS[rel.collection]) {
      var key = PAIR_KEYS[rel.collection];
      var l = inList(ids, 'p');
      db.rows('SELECT json_group_array(json_object(\'id\', k)) AS data FROM (SELECT ' + q(key) + ' AS k FROM ' + q(rel.collection)
        + ' WHERE ' + q(rel.field) + ' IN (' + l.sql + ') GROUP BY ' + q(key) + ' HAVING count(DISTINCT ' + q(rel.field) + ') > 1)', l.params)
        .forEach(function (r) { out.push({ collection: rel.collection, field: key, id: r.id }); });
    }
  });
  return out;
}

function countWhere(db, collection, where, params) {
  var r = db.rows("SELECT json_group_array(json_object('n', n)) AS data FROM (SELECT count(*) AS n FROM " + q(collection) + ' WHERE ' + where + ')', params);
  return r.length ? Number(r[0].n) || 0 : 0;
}

/** Где ещё упоминаются картинки удаляемой копии (снимки ЕДТ, тестов…). */
function imageRefs(db, schema, imageIds, dyingTasks) {
  var out = [];
  if (!imageIds.length) return out;
  var params = {};
  var any = function (col) {
    return imageIds.map(function (id, i) { params['g' + i] = id; return 'instr(' + q(col) + ', {:g' + i + '}) > 0'; }).join(' OR ');
  };
  schema.json.forEach(function (jf) {
    var n = countWhere(db, jf.collection, any(jf.field), params);
    if (n) out.push({ collection: jf.collection, field: jf.field, rows: n });
  });
  // Markdown остающихся задач (в том числе самой остающейся) не должен
  // ссылаться на файл, который уйдёт вместе с копией.
  var l = inList(dyingTasks, 'x');
  var md = ['statement_md', 'solution_md', 'criteria_md', 'explanation_md'].map(function (f) { return '(' + any(f) + ')'; }).join(' OR ');
  var n = countWhere(db, 'tasks', 'id NOT IN (' + l.sql + ') AND (' + md + ')', Object.assign({}, params, l.params));
  if (n) out.push({ collection: 'tasks', field: 'markdown', rows: n });
  return out;
}

/**
 * Слить группу. opts = { winner, losers, schema, now, force }.
 * Бросает MergeError (not_found / mismatch / topic / conflict / image_ref /
 * residue) — вызывающий откатывает транзакцию. Возвращает отчёт и записи
 * журнала; удаление копий (opts.deleteTask) — в самом конце.
 */
function mergeGroup(db, opts) {
  var winnerId = String(opts.winner || '');
  var losers = (opts.losers || []).map(String);
  var schema = opts.schema;
  var now = opts.now;
  if (!ID_RE.test(winnerId) || !losers.length || losers.some(function (id) { return !ID_RE.test(id); })) {
    throw MergeError('bad_request', 'Нужны id остающейся задачи и копий');
  }
  if (losers.indexOf(winnerId) >= 0 || losers.some(function (id, i) { return losers.indexOf(id) !== i; })) {
    throw MergeError('bad_request', 'id задач в группе повторяются');
  }
  var ids = [winnerId].concat(losers);
  var tasks = readTasks(db, ids);
  var missing = ids.filter(function (id) { return !tasks[id]; });
  if (missing.length) throw MergeError('not_found', 'Задачи не найдены: ' + missing.join(', '), { missing: missing });
  var W = tasks[winnerId];

  if (!opts.force) {
    var bad = losers.filter(function (id) {
      return norm(tasks[id].statement_md) !== norm(W.statement_md) || norm(tasks[id].answer) !== norm(W.answer);
    });
    if (bad.length) throw MergeError('mismatch', 'Текст или ответ отличается: ' + bad.join(', '), { tasks: bad });
    var other = losers.filter(function (id) { return tasks[id].topic !== W.topic; });
    if (other.length) throw MergeError('topic', 'Копии в другой теме: ' + other.join(', '), { tasks: other });
  }

  var conflicts = findConflicts(db, schema, ids);
  if (conflicts.length) throw MergeError('conflict', 'Две копии в одной записи', { records: conflicts });

  // ── Что переносится на остающуюся ─────────────────────────────────────
  var images = readImages(db, ids);
  var imgsOf = function (id, role) { return images.filter(function (im) { return im.task === id && im.role === role; }); };
  var patch = {};
  var donors = {};
  FILL_FIELDS.forEach(function (f) {
    if (filled(W[f])) return;
    for (var i = 0; i < losers.length; i++) {
      if (filled(tasks[losers[i]][f])) { patch[f] = tasks[losers[i]][f]; donors[f] = losers[i]; return; }
    }
  });
  var moveImages = [];
  Object.keys(ROLE_FIELD).forEach(function (role) {
    var donor = donors[ROLE_FIELD[role]];
    if (donor && !imgsOf(winnerId, role).length) moveImages = moveImages.concat(imgsOf(donor, role));
  });
  if (!imgsOf(winnerId, 'condition').length && !filled(W.image)) {
    for (var i = 0; i < losers.length; i++) {
      var cond = imgsOf(losers[i], 'condition');
      if (cond.length) { moveImages = moveImages.concat(cond); break; }
    }
  }
  var moveIds = moveImages.map(function (im) { return im.id; });
  // Старая картинка-файл живёт в самой записи задачи: перенести её нельзя,
  // она уйдёт вместе с копией. Если у остающейся рисунка нет вовсе — откладываем.
  var winnerHasPicture = filled(W.image) || imgsOf(winnerId, 'condition').length > 0
    || moveImages.some(function (im) { return im.role === 'condition'; });
  var legacyOnly = losers.filter(function (id) { return filled(tasks[id].image); });
  if (legacyOnly.length && !winnerHasPicture) {
    throw MergeError('image_lost', 'Картинка условия есть только у копии', { tasks: legacyOnly });
  }

  var oldCodes = listOf(W.old_codes);
  var tags = listOf(W.tags);
  var subtopic = listOf(W.subtopic);
  losers.forEach(function (id) {
    var t = tasks[id];
    oldCodes = union(oldCodes, listOf(t.old_codes));
    if (t.code && t.code !== W.code) oldCodes = union(oldCodes, [t.code]);
    tags = union(tags, listOf(t.tags));
    if (t.topic === W.topic) subtopic = union(subtopic, listOf(t.subtopic));
  });

  // ── Запись ─────────────────────────────────────────────────────────────
  var moved = {};
  var bump = function (key, n) { if (n) moved[key] = (moved[key] || 0) + n; };
  var setUpd = function (has) { return has ? ', updated = {:now}' : ''; };

  losers.forEach(function (L) {
    schema.relations.forEach(function (rel) {
      if (rel.collection === 'task_images') return;
      var key = rel.collection + '.' + rel.field;
      if (rel.multi) {
        var needle = '"' + L + '"';
        var n = countWhere(db, rel.collection, 'instr(' + q(rel.field) + ', {:n}) > 0', { n: needle });
        if (!n) return;
        db.run('UPDATE ' + q(rel.collection) + ' SET ' + q(rel.field) + ' = replace(' + q(rel.field) + ', {:n}, {:w})' + setUpd(rel.hasUpdated)
          + ' WHERE instr(' + q(rel.field) + ', {:n}) > 0', { n: needle, w: '"' + winnerId + '"', now: now });
        bump(key, n);
      } else {
        if (DROP_DUP[rel.collection]) {
          var k = q(DROP_DUP[rel.collection]);
          var d = countWhere(db, rel.collection, q(rel.field) + ' = {:l} AND ' + k + ' IN (SELECT ' + k + ' FROM ' + q(rel.collection) + ' WHERE ' + q(rel.field) + ' = {:w})', { l: L, w: winnerId });
          if (d) {
            db.run('DELETE FROM ' + q(rel.collection) + ' WHERE ' + q(rel.field) + ' = {:l} AND ' + k + ' IN (SELECT ' + k + ' FROM ' + q(rel.collection) + ' WHERE ' + q(rel.field) + ' = {:w})', { l: L, w: winnerId });
            bump(key + ':dropped', d);
          }
        }
        var c = countWhere(db, rel.collection, q(rel.field) + ' = {:l}', { l: L });
        if (!c) return;
        db.run('UPDATE ' + q(rel.collection) + ' SET ' + q(rel.field) + ' = {:w}' + setUpd(rel.hasUpdated) + ' WHERE ' + q(rel.field) + ' = {:l}', { l: L, w: winnerId, now: now });
        bump(key, c);
      }
    });
    schema.json.forEach(function (jf) {
      var key = jf.collection + '.' + jf.field;
      var n = countWhere(db, jf.collection, 'instr(' + q(jf.field) + ', {:l}) > 0', { l: L });
      if (!n) return;
      db.run('UPDATE ' + q(jf.collection) + ' SET ' + q(jf.field) + ' = replace(' + q(jf.field) + ', {:l}, {:w})' + setUpd(jf.hasUpdated)
        + ' WHERE instr(' + q(jf.field) + ', {:l}) > 0', { l: L, w: winnerId, now: now });
      bump(key, n);
    });
  });

  moveIds.forEach(function (imgId) {
    db.run('UPDATE task_images SET task = {:w}, updated = {:now} WHERE id = {:id}', { w: winnerId, id: imgId, now: now });
  });
  bump('task_images.moved', moveIds.length);

  var asField = function (name, list) {
    if (schema.taskMulti[name] === false) return list[0] || '';
    return JSON.stringify(list);
  };
  var sets = ['old_codes = {:old_codes}', 'tags = {:tags}', 'subtopic = {:subtopic}', 'updated = {:now}'];
  var params = { id: winnerId, now: now, old_codes: JSON.stringify(oldCodes), tags: asField('tags', tags), subtopic: asField('subtopic', subtopic) };
  Object.keys(patch).forEach(function (f) { sets.push(q(f) + ' = {:p_' + f + '}'); params['p_' + f] = patch[f]; });
  db.run('UPDATE tasks SET ' + sets.join(', ') + ' WHERE id = {:id}', params);

  // Картинки, которые уйдут вместе с копиями, не должны быть нужны где-то
  // ещё — проверяем уже после переноса полей (в остающуюся могло прийти
  // решение копии со ссылками на её файлы).
  var dying = images.filter(function (im) { return im.task !== winnerId && moveIds.indexOf(im.id) < 0; }).map(function (im) { return im.id; });
  var refs = imageRefs(db, schema, dying, losers);
  if (refs.length) throw MergeError('image_ref', 'Картинки копии используются в другом месте', { refs: refs });

  // ── Проверка: на копии больше ничто не ссылается ───────────────────────
  var residue = [];
  losers.forEach(function (L) {
    schema.relations.forEach(function (rel) {
      if (rel.collection === 'task_images') return;
      var n = rel.multi
        ? countWhere(db, rel.collection, 'instr(' + q(rel.field) + ', {:n}) > 0', { n: '"' + L + '"' })
        : countWhere(db, rel.collection, q(rel.field) + ' = {:l}', { l: L });
      if (n) residue.push({ collection: rel.collection, field: rel.field, task: L, rows: n });
    });
    schema.json.forEach(function (jf) {
      if (!moved[jf.collection + '.' + jf.field]) return;
      var n = countWhere(db, jf.collection, 'instr(' + q(jf.field) + ', {:l}) > 0', { l: L });
      if (n) residue.push({ collection: jf.collection, field: jf.field, task: L, rows: n });
    });
  });
  if (residue.length) throw MergeError('residue', 'После переноса остались ссылки на копию', { residue: residue });

  var journal = losers.map(function (L) {
    return {
      winner: winnerId,
      loser: L,
      loser_code: tasks[L].code || '',
      snapshot: { task: tasks[L], images: images.filter(function (im) { return im.task === L; }) },
    };
  });

  return {
    winner: winnerId,
    winnerCode: W.code || '',
    losers: losers,
    loserCodes: losers.map(function (L) { return tasks[L].code || ''; }),
    filled: Object.keys(patch),
    movedImages: moveIds,
    moved: moved,
    journal: journal,
  };
}

module.exports = { mergeGroup: mergeGroup, schemaFrom: schemaFrom, norm: norm, listOf: listOf, MergeError: MergeError };
