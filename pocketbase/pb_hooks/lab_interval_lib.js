// Тренажёр «Метод интервалов» (лаборатория, v3.9.573).
// CommonJS: исполняется и PocketBase/Goja, и Node-тестами
// (ege-tasks/src/__tests__/labIntervalServer.test.js).
//
// Задания генерирует и проверяет браузер ученика (как тренировки генераторов);
// сервер хранит прогресс и решает, кому тренажёр открыт.
// 🚨 scoreTask / starsFor / applyTaskResult — копия
// ege-tasks/src/utils/lab/intervalGame.js; копии сверяет тест.

const STEP_KEYS = ['roots', 'order', 'mult', 'fill', 'signs', 'roofs', 'answer'];
const TASKS_PER_LEVEL = 5;
const LEVEL_COUNT = 10;
const LIVES = 3;
const LOG_LIMIT = 40;

function fail(status, message, extra) {
  const e = new Error(message);
  e.status = status;
  if (extra) e.extra = extra;
  throw e;
}
function json(record, key) { return JSON.parse(record.getString(key) || 'null'); }
function all(app, collection, filter, params) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const page = app.findRecordsByFilter(collection, filter, '', 500, offset, params || {});
    for (const r of page) rows.push(r);
    if (page.length < 500) return rows;
  }
}

// ─── Очки и прогресс (копия intervalGame.js) ─────────────────────────────────
const totalErrors = (errors) => Object.values(errors || {}).reduce((s, n) => s + n, 0);

function scoreTask(errors, streak) {
  streak = streak || 0;
  if (errors >= LIVES) return { points: 0, streak: 0, failed: true };
  if (errors === 0) { const next = streak + 1; return { points: 100 + 10 * (next - 1), streak: next, failed: false }; }
  return { points: [100, 70, 40][errors], streak: 0, failed: false };
}

const starsFor = (levelErrors) => (levelErrors <= 1 ? 3 : levelErrors <= 4 ? 2 : 1);

function emptyProgress() {
  return { v: 1, best: {}, run: {}, steps: {}, tasks: 0, clean: 0, failed: 0, log: [] };
}

function applyTaskResult(progress, payload, now) {
  now = now || new Date().toISOString();
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  const level = payload.level;
  const run = p.run[level] || { taskNo: 0, score: 0, lvErr: 0, streak: 0 };
  if (payload.taskNo !== run.taskNo) fail(409, 'Прогресс изменился на другом устройстве');
  const errors = {};
  for (const k of STEP_KEYS) if (payload.errors && payload.errors[k]) errors[k] = payload.errors[k];
  const total = totalErrors(errors);
  const sc = scoreTask(total, run.streak);
  const shown = STEP_KEYS.filter(k => (payload.shown || []).indexOf(k) >= 0);
  for (const k of STEP_KEYS.filter(k => (payload.steps || []).indexOf(k) >= 0)) {
    const st = p.steps[k] || { tasks: 0, errors: 0, shown: 0 };
    st.tasks += 1;
    st.errors += errors[k] || 0;
    st.shown += shown.indexOf(k) >= 0 ? 1 : 0;
    p.steps[k] = st;
  }
  p.tasks += 1;
  if (total === 0) p.clean += 1;
  if (sc.failed) p.failed += 1;
  p.log = [{ level, taskNo: run.taskNo, tex: payload.tex, errors: total, byStep: errors, shown, failed: sc.failed, points: sc.points, at: now }].concat(p.log).slice(0, LOG_LIMIT);

  const next = { taskNo: run.taskNo + 1, score: run.score + sc.points, lvErr: run.lvErr + total, streak: sc.streak };
  let levelDone = null;
  if (next.taskNo >= TASKS_PER_LEVEL) {
    const stars = starsFor(next.lvErr);
    const old = p.best[level] || { stars: 0, score: 0, passes: 0 };
    levelDone = { stars, score: next.score, errors: next.lvErr, newBest: next.score > old.score, record: Math.max(old.score, next.score) };
    p.best[level] = { stars: Math.max(old.stars, stars), score: Math.max(old.score, next.score), passes: (old.passes || 0) + 1, at: now };
    delete p.run[level];
  } else p.run[level] = next;
  p.updatedAt = now;
  return { progress: p, outcome: Object.assign({}, sc, { levelDone }) };
}

/** Итог задания от клиента: только известные поля и разумные числа. */
function cleanPayload(body) {
  const level = body && body.level;
  if (!Number.isInteger(level) || level < 1 || level > LEVEL_COUNT) fail(400, 'Неизвестный уровень');
  if (!Number.isInteger(body.taskNo) || body.taskNo < 0 || body.taskNo >= TASKS_PER_LEVEL) fail(400, 'Неизвестный номер задания');
  if (typeof body.tex !== 'string' || !body.tex || body.tex.length > 1500) fail(400, 'Нет условия задания');
  const errors = {};
  const raw = body.errors && typeof body.errors === 'object' ? body.errors : {};
  for (const k of Object.keys(raw)) {
    if (STEP_KEYS.indexOf(k) < 0) fail(400, 'Неизвестный шаг');
    const n = raw[k];
    if (!Number.isInteger(n) || n < 0 || n > 50) fail(400, 'Некорректное число ошибок');
    if (n) errors[k] = n;
  }
  const list = (v) => {
    if (v == null) return [];
    if (!Array.isArray(v) || v.some(k => STEP_KEYS.indexOf(k) < 0)) fail(400, 'Некорректный список шагов');
    return STEP_KEYS.filter(k => v.indexOf(k) >= 0);
  };
  return { level, taskNo: body.taskNo, tex: body.tex, errors, shown: list(body.shown), steps: list(body.steps) };
}

// ─── Права ───────────────────────────────────────────────────────────────────
function teacher(auth) {
  if (!auth || auth.collection().name !== 'teachers') fail(401, 'Нужен вход учителя');
  const sections = json(auth, 'allowed_sections') || [];
  if (auth.getString('role') !== 'superadmin' && (!Array.isArray(sections) || sections.indexOf('lab') < 0)) fail(403, 'Нет доступа к лаборатории');
  return auth;
}
function editor(auth) {
  teacher(auth);
  if (auth.getString('role') === 'viewer') fail(403, 'Недостаточно прав для изменения');
}
function student(auth) {
  if (!auth || auth.collection().name !== 'students') fail(401, 'Нужен вход ученика');
  return auth;
}
/** Класс учителя: свой, со-ведение или superadmin. */
function groupAccess(auth, group) {
  if (auth.getString('role') === 'superadmin') return true;
  return group.getString('owner') === auth.id || group.getStringSlice('co_teachers').indexOf(auth.id) >= 0;
}
function groupById(app, id) {
  try { return app.findRecordById('teaching_groups', String(id || '')); }
  catch (_) { return fail(404, 'Класс не найден'); }
}

// ─── Кому открыт тренажёр ────────────────────────────────────────────────────
/**
 * Классы ученика (указатель + членства active/transferred) и их
 * предшественники по prev_group: класс, включённый в прошлом году, остаётся
 * включённым и после перевода (п. 14 корневого CLAUDE.md).
 */
function studentGroupLineage(app, stud) {
  const start = [];
  const add = (id) => { if (id && start.indexOf(id) < 0) start.push(id); };
  add(stud.getString('teaching_group'));
  for (const m of all(app, 'group_memberships', "student = {:s} && (status = 'active' || status = 'transferred')", { s: stud.id })) add(m.getString('group'));
  const out = [];
  for (const id of start) {
    let g = id;
    for (let hop = 0; g && hop < 12 && out.indexOf(g) < 0; hop++) {
      out.push(g);
      try { g = app.findRecordById('teaching_groups', g).getString('prev_group'); }
      catch (_) { g = ''; }
    }
  }
  return out;
}

function enabledGroupIds(app) {
  return all(app, 'lab_interval_classes', 'enabled = true').map(r => r.getString('group'));
}

function isEnabledFor(app, stud) {
  const enabled = enabledGroupIds(app);
  if (!enabled.length) return false;
  return studentGroupLineage(app, stud).some(id => enabled.indexOf(id) >= 0);
}

// ─── Прогресс ────────────────────────────────────────────────────────────────
function progressRecord(app, studentId) {
  return app.findRecordsByFilter('lab_interval_progress', 'student = {:s}', '', 1, 0, { s: studentId })[0] || null;
}
function readProgress(app, studentId) {
  const r = progressRecord(app, studentId);
  return r ? json(r, 'state') : emptyProgress();
}
function writeProgress(app, studentId, state) {
  let r = progressRecord(app, studentId);
  if (!r) {
    r = new Record(app.findCollectionByNameOrId('lab_interval_progress'));
    r.set('student', studentId);
  }
  r.set('state', state);
  app.save(r);
}

function audit(app, auth, group, text) {
  const row = new Record(app.findCollectionByNameOrId('audit_log'));
  row.set('teacher_id', auth.id); row.set('teacher_name', auth.getString('name') || auth.getString('username'));
  row.set('action', 'update'); row.set('collection_name', 'lab_interval_classes');
  row.set('record_id', group.id); row.set('record_summary', text.slice(0, 500)); app.save(row);
}

/** Ученики класса: членства любого статуса + указатель (как getStudentsByGroup). */
function groupStudentIds(app, groupId) {
  const ids = [];
  const add = (id) => { if (id && ids.indexOf(id) < 0) ids.push(id); };
  for (const m of all(app, 'group_memberships', 'group = {:g}', { g: groupId })) add(m.getString('student'));
  for (const s of all(app, 'students', 'teaching_group = {:g}', { g: groupId })) add(s.id);
  return ids;
}

// ─── Маршруты ────────────────────────────────────────────────────────────────
function route(app, c, action) {
  try {
    const info = c.requestInfo(), auth = info.auth, body = info.body || {};
    if (action === 'teacherClasses') {
      teacher(auth);
      const classes = [];
      for (const r of all(app, 'lab_interval_classes', 'enabled = true')) {
        let group;
        try { group = app.findRecordById('teaching_groups', r.getString('group')); } catch (_) { continue; }
        if (!groupAccess(auth, group)) continue;
        classes.push({ group: group.id, name: group.getString('name'), year: group.getString('year'), updated: r.getString('updated') });
      }
      return c.json(200, { classes });
    }
    if (action === 'setClass') {
      let result;
      app.runInTransaction(tx => {
        editor(auth);
        const group = groupById(tx, body.group);
        if (!groupAccess(auth, group)) fail(403, 'Нет доступа к классу');
        if (group.getString('kind') === 'course') fail(400, 'Тренажёр включается для классов, а не для курсов');
        if (typeof body.enabled !== 'boolean') fail(400, 'Не указано, включить или выключить');
        let r = tx.findRecordsByFilter('lab_interval_classes', 'group = {:g}', '', 1, 0, { g: group.id })[0];
        if (!r) {
          r = new Record(tx.findCollectionByNameOrId('lab_interval_classes'));
          r.set('group', group.id);
        }
        r.set('owner', auth.id);
        r.set('enabled', body.enabled);
        tx.save(r);
        audit(tx, auth, group, (body.enabled ? 'Тренажёр «Метод интервалов» включён: ' : 'Тренажёр «Метод интервалов» выключен: ') + group.getString('name'));
        result = { group: group.id, enabled: body.enabled };
      });
      return c.json(200, result);
    }
    if (action === 'teacherProgress') {
      teacher(auth);
      const group = groupById(app, c.request.pathValue('group'));
      if (!groupAccess(auth, group)) fail(404, 'Класс не найден');
      const ids = groupStudentIds(app, group.id);
      const students = [];
      for (const id of ids) {
        const r = progressRecord(app, id);
        if (r) students.push({ id, progress: json(r, 'state') });
      }
      return c.json(200, { students });
    }
    if (action === 'my') {
      const stud = student(auth);
      const enabled = isEnabledFor(app, stud);
      return c.json(200, { enabled, progress: enabled ? readProgress(app, stud.id) : null });
    }
    if (action === 'task' || action === 'restart') {
      let result;
      app.runInTransaction(tx => {
        const stud = student(auth);
        if (!isEnabledFor(tx, stud)) fail(403, 'Тренажёр не включён для твоего класса');
        const current = readProgress(tx, stud.id);
        if (action === 'task') {
          const payload = cleanPayload(body);
          let out;
          try { out = applyTaskResult(current, payload); }
          catch (e) { if (e.status === 409) fail(409, e.message, { progress: current }); throw e; }
          writeProgress(tx, stud.id, out.progress);
          result = out;
        } else {
          const level = body.level;
          if (!Number.isInteger(level) || level < 1 || level > LEVEL_COUNT) fail(400, 'Неизвестный уровень');
          const next = JSON.parse(JSON.stringify(current));
          delete next.run[level];
          writeProgress(tx, stud.id, next);
          result = { progress: next };
        }
      });
      return c.json(200, result);
    }
    fail(404, 'Маршрут не найден');
  } catch (err) {
    if (!err.status) console.error('[lab-interval] ' + String(err));
    const payload = { error: err.status ? err.message : 'Не удалось выполнить действие. Попробуй ещё раз' };
    if (err.extra) Object.assign(payload, err.extra);
    return c.json(err.status || 500, payload);
  }
}

module.exports = {
  STEP_KEYS, TASKS_PER_LEVEL, LEVEL_COUNT, scoreTask, starsFor, emptyProgress, applyTaskResult,
  cleanPayload, teacher, editor, student, groupAccess, studentGroupLineage, isEnabledFor, groupStudentIds, route,
};
