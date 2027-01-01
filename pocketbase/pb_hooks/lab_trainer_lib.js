// Тренажёры лаборатории (каркас v3.9.576): «Метод интервалов», «Исследование
// функции» и следующие. CommonJS: исполняется и PocketBase/Goja, и
// Node-тестами (ege-tasks/src/__tests__/labTrainerServer.test.js).
//
// Задания генерирует и проверяет браузер ученика (как тренировки генераторов);
// сервер хранит прогресс (запись на пару «ученик + тренажёр») и решает, кому
// тренажёр открыт (включение по классам, отдельно для каждого тренажёра).
// 🚨 TRAINERS сверяется с ege-tasks/src/utils/lab/trainers.js и шагами
// модулей тренажёров; scoreTask / starsFor / applyTaskResult — копия
// ege-tasks/src/utils/lab/trainerGame.js. Копии сверяет тест.

const TRAINERS = {
  interval: { title: 'Метод интервалов', steps: ['roots', 'order', 'mult', 'fill', 'signs', 'roofs', 'answer'], levels: 10, tasks: 5 },
  derivgraph: { title: 'График функции и производная', steps: ['look', 'mark', 'trait', 'value'], levels: 9, tasks: 5 },
  extremum: { title: 'Исследование функции', steps: ['deriv', 'zeros', 'signs', 'extrema', 'pick', 'value'], levels: 9, tasks: 5 },
  base18: { title: 'Числа и неравенства', steps: ['estimate', 'bounds', 'shade', 'match'], levels: 10, tasks: 5 },
  wordprob: { title: 'Текстовые задачи', steps: ['unknown', 'cell', 'eq', 'solve', 'value'], levels: 10, tasks: 5 },
  trigeq: { title: 'Тригонометрические уравнения: №13 а', steps: ['form', 'troots', 'keep', 'series', 'answer'], levels: 9, tasks: 5 },
  roots: { title: 'Отбор корней на окружности', steps: ['series', 'arc', 'pick', 'values'], levels: 8, tasks: 5 },
  expeq: { title: 'Показательные уравнения и неравенства', steps: ['factor', 'base', 'sign', 'roots', 'answer'], levels: 10, tasks: 5 },
  expsub: { title: 'Показательные: №13 а и №15', steps: ['subst', 'troots', 'keep', 'back', 'tsol', 'answer'], levels: 10, tasks: 5 },
  lognum: { title: 'Логарифм числа', steps: ['common', 'bpow', 'npow', 'value'], levels: 8, tasks: 5 },
  logprop: { title: 'Свойства логарифмов', steps: ['sum', 'power', 'base', 'spot', 'value'], levels: 9, tasks: 5 },
  logeq: { title: 'Логарифмические уравнения', steps: ['odz', 'reduce', 'roots', 'check', 'answer'], levels: 9, tasks: 5 },
  logineq: { title: 'Логарифмические неравенства', steps: ['odz', 'sign', 'reduce', 'answer'], levels: 7, tasks: 5 },
  logeq13: { title: 'Логарифмические уравнения: №13 а', steps: ['odz', 'subst', 'troots', 'back', 'roots', 'check', 'answer'], levels: 7, tasks: 5 },
  logineq15: { title: 'Логарифмические неравенства: №15', steps: ['odz', 'reduce', 'subst', 'tsol', 'method', 'answer'], levels: 6, tasks: 5 },
};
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
function trainerOf(key) {
  const cfg = Object.prototype.hasOwnProperty.call(TRAINERS, key) ? TRAINERS[key] : null;
  if (!cfg) fail(404, 'Тренажёр не найден');
  return cfg;
}

// ─── Очки и прогресс (копия trainerGame.js) ──────────────────────────────────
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

function applyTaskResult(progress, payload, cfg, now) {
  now = now || new Date().toISOString();
  const keys = cfg.steps;
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  const level = payload.level;
  const run = p.run[level] || { taskNo: 0, score: 0, lvErr: 0, streak: 0 };
  if (payload.taskNo !== run.taskNo) fail(409, 'Прогресс изменился на другом устройстве');
  const errors = {};
  for (const k of keys) if (payload.errors && payload.errors[k]) errors[k] = payload.errors[k];
  const total = totalErrors(errors);
  const sc = scoreTask(total, run.streak);
  const shown = keys.filter(k => (payload.shown || []).indexOf(k) >= 0);
  for (const k of keys.filter(k => (payload.steps || []).indexOf(k) >= 0)) {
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
  if (next.taskNo >= cfg.tasks) {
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
function cleanPayload(body, cfg) {
  const keys = cfg.steps;
  const level = body && body.level;
  if (!Number.isInteger(level) || level < 1 || level > cfg.levels) fail(400, 'Неизвестный уровень');
  if (!Number.isInteger(body.taskNo) || body.taskNo < 0 || body.taskNo >= cfg.tasks) fail(400, 'Неизвестный номер задания');
  if (typeof body.tex !== 'string' || !body.tex || body.tex.length > 1500) fail(400, 'Нет условия задания');
  const errors = {};
  const raw = body.errors && typeof body.errors === 'object' ? body.errors : {};
  for (const k of Object.keys(raw)) {
    if (keys.indexOf(k) < 0) fail(400, 'Неизвестный шаг');
    const n = raw[k];
    if (!Number.isInteger(n) || n < 0 || n > 50) fail(400, 'Некорректное число ошибок');
    if (n) errors[k] = n;
  }
  const list = (v) => {
    if (v == null) return [];
    if (!Array.isArray(v) || v.some(k => keys.indexOf(k) < 0)) fail(400, 'Некорректный список шагов');
    return keys.filter(k => v.indexOf(k) >= 0);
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

/** Ключи тренажёров, открытых ученику. */
function enabledTrainers(app, stud) {
  const rows = all(app, 'lab_trainer_classes', 'enabled = true');
  if (!rows.length) return [];
  const lineage = studentGroupLineage(app, stud);
  const out = [];
  for (const r of rows) {
    const key = r.getString('trainer');
    if (TRAINERS[key] && out.indexOf(key) < 0 && lineage.indexOf(r.getString('group')) >= 0) out.push(key);
  }
  return out;
}

// ─── Прогресс ────────────────────────────────────────────────────────────────
function progressRecord(app, studentId, trainer) {
  return app.findRecordsByFilter('lab_trainer_progress', 'student = {:s} && trainer = {:t}', '', 1, 0, { s: studentId, t: trainer })[0] || null;
}
function readProgress(app, studentId, trainer) {
  const r = progressRecord(app, studentId, trainer);
  return r ? json(r, 'state') : emptyProgress();
}
function writeProgress(app, studentId, trainer, state) {
  let r = progressRecord(app, studentId, trainer);
  if (!r) {
    r = new Record(app.findCollectionByNameOrId('lab_trainer_progress'));
    r.set('student', studentId);
    r.set('trainer', trainer);
  }
  r.set('state', state);
  app.save(r);
}

function audit(app, auth, group, text) {
  const row = new Record(app.findCollectionByNameOrId('audit_log'));
  row.set('teacher_id', auth.id); row.set('teacher_name', auth.getString('name') || auth.getString('username'));
  row.set('action', 'update'); row.set('collection_name', 'lab_trainer_classes');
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
/**
 * action — что сделать; fixed — ключ тренажёра для старых адресов
 * /api/lab-interval/* (иначе берётся из пути {trainer}).
 */
function route(app, c, action, fixed) {
  try {
    const info = c.requestInfo(), auth = info.auth, body = info.body || {};
    const key = () => {
      const k = fixed || c.request.pathValue('trainer') || body.trainer;
      trainerOf(k);
      return k;
    };
    if (action === 'teacherClasses') {
      teacher(auth);
      const classes = [];
      for (const r of all(app, 'lab_trainer_classes', 'enabled = true')) {
        const trainer = r.getString('trainer');
        if (!TRAINERS[trainer] || (fixed && trainer !== fixed)) continue;
        let group;
        try { group = app.findRecordById('teaching_groups', r.getString('group')); } catch (_) { continue; }
        if (!groupAccess(auth, group)) continue;
        classes.push({ group: group.id, trainer, name: group.getString('name'), year: group.getString('year'), updated: r.getString('updated') });
      }
      return c.json(200, { classes });
    }
    if (action === 'setClass') {
      let result;
      app.runInTransaction(tx => {
        editor(auth);
        const trainer = key();
        const group = groupById(tx, body.group);
        if (!groupAccess(auth, group)) fail(403, 'Нет доступа к классу');
        if (group.getString('kind') === 'course') fail(400, 'Тренажёр включается для классов, а не для курсов');
        if (typeof body.enabled !== 'boolean') fail(400, 'Не указано, включить или выключить');
        let r = tx.findRecordsByFilter('lab_trainer_classes', 'group = {:g} && trainer = {:t}', '', 1, 0, { g: group.id, t: trainer })[0];
        if (!r) {
          r = new Record(tx.findCollectionByNameOrId('lab_trainer_classes'));
          r.set('group', group.id);
          r.set('trainer', trainer);
        }
        r.set('owner', auth.id);
        r.set('enabled', body.enabled);
        tx.save(r);
        audit(tx, auth, group, `Тренажёр «${TRAINERS[trainer].title}» ${body.enabled ? 'включён' : 'выключен'}: ${group.getString('name')}`);
        result = { group: group.id, trainer, enabled: body.enabled };
      });
      return c.json(200, result);
    }
    if (action === 'teacherProgress') {
      teacher(auth);
      const trainer = key();
      const group = groupById(app, c.request.pathValue('group'));
      if (!groupAccess(auth, group)) fail(404, 'Класс не найден');
      const students = [];
      for (const id of groupStudentIds(app, group.id)) {
        const r = progressRecord(app, id, trainer);
        if (r) students.push({ id, progress: json(r, 'state') });
      }
      return c.json(200, { students });
    }
    if (action === 'myAll') {
      const stud = student(auth);
      const open = enabledTrainers(app, stud);
      const trainers = {};
      for (const k of Object.keys(TRAINERS)) {
        const enabled = open.indexOf(k) >= 0;
        trainers[k] = { enabled, progress: enabled ? readProgress(app, stud.id, k) : null };
      }
      return c.json(200, { trainers });
    }
    if (action === 'my') {
      const stud = student(auth);
      const trainer = key();
      const enabled = enabledTrainers(app, stud).indexOf(trainer) >= 0;
      return c.json(200, { enabled, progress: enabled ? readProgress(app, stud.id, trainer) : null });
    }
    if (action === 'task' || action === 'restart') {
      let result;
      app.runInTransaction(tx => {
        const stud = student(auth);
        const trainer = key(), cfg = TRAINERS[trainer];
        if (enabledTrainers(tx, stud).indexOf(trainer) < 0) fail(403, 'Тренажёр не включён для твоего класса');
        const current = readProgress(tx, stud.id, trainer);
        if (action === 'task') {
          const payload = cleanPayload(body, cfg);
          let out;
          try { out = applyTaskResult(current, payload, cfg); }
          catch (e) { if (e.status === 409) fail(409, e.message, { progress: current }); throw e; }
          writeProgress(tx, stud.id, trainer, out.progress);
          result = out;
        } else {
          const level = body.level;
          if (!Number.isInteger(level) || level < 1 || level > cfg.levels) fail(400, 'Неизвестный уровень');
          const next = JSON.parse(JSON.stringify(current));
          delete next.run[level];
          writeProgress(tx, stud.id, trainer, next);
          result = { progress: next };
        }
      });
      return c.json(200, result);
    }
    fail(404, 'Маршрут не найден');
  } catch (err) {
    if (!err.status) console.error('[lab-trainer] ' + String(err));
    const payload = { error: err.status ? err.message : 'Не удалось выполнить действие. Попробуй ещё раз' };
    if (err.extra) Object.assign(payload, err.extra);
    return c.json(err.status || 500, payload);
  }
}

module.exports = {
  TRAINERS, LIVES, LOG_LIMIT, scoreTask, starsFor, emptyProgress, applyTaskResult,
  cleanPayload, teacher, editor, student, groupAccess, studentGroupLineage, enabledTrainers, groupStudentIds, route,
};
