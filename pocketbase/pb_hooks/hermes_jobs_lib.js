// Очередь поручений Гермесу. Единственный вид — remediation: работа над ошибками
// по выбранной работе. Агент получает задачи, где ошибались, и сводку неверных
// ответов; имён, классов и названия работы в поручении нет. Результат — черновик:
// работа появляется только после «Создать работу» у учителя, выдач не создаётся.
const { validId, audit, workFolderPath } = require('./hermes_training_lib.js');
const { ownedWork, orderIds } = require('./hermes_works_lib.js');
const { byIds } = require('./hermes_journal_lib.js');
const { variantPositions, firstTry, latestRows, parse } = require('./hermes_answers_lib.js');

const SEEN = 'lemma_hermes_jobs_seen';
const STALE_MS = 15 * 60 * 1000;
const MAX_TRIES = 2;
const MAX_SOURCES = 10;
const MAX_TASKS = 30;
const MAX_EXCLUDE = 5000;

const text = (value, max) => (typeof value === 'string' ? Array.from(value.trim()).slice(0, max).join('') : '');
const stamp = ms => new Date(ms).toISOString().replace('T', ' ');

/** Поручать может только учитель, чьим ключом работает Гермес. */
function canAssign(auth) {
  return !!auth && validId($os.getenv('LEMMA_HERMES_TRAINING_OWNER')) &&
    auth.id === $os.getenv('LEMMA_HERMES_TRAINING_OWNER') && ['editor', 'superadmin'].includes(auth.getString('role'));
}

function requireAssign(auth) {
  if (!canAssign(auth)) throw new ForbiddenError('Поручения Гермесу доступны только его владельцу.');
}

function ownJob(app, ownerId, id) {
  const job = validId(id) && app.findRecordsByFilter('hermes_jobs', 'id = {:id} && owner = {:owner}', '', 1, 0, { id, owner: ownerId })[0];
  if (!job) throw new NotFoundError('Поручение не найдено.');
  return job;
}

function publicJob(job) {
  return {
    id: job.id, status: job.getString('status'), error: job.getString('error'),
    wishes: (parse(job, 'params') || {}).wishes || '', result: parse(job, 'result'),
    created: job.getString('created'), created_work: job.getString('created_work'),
  };
}

/** Зависшее поручение возвращается в очередь, после второй попытки — ошибка. */
function releaseStale(app, now) {
  const rows = app.findRecordsByFilter('hermes_jobs', 'status = "running" && claimed_at < {:t}', '', 50, 0, { t: stamp(now - STALE_MS) });
  for (const job of rows) {
    const again = job.getInt('tries') < MAX_TRIES;
    job.set('status', again ? 'queued' : 'failed');
    job.set('claim', '');
    job.set('error', again ? '' : 'Гермес взял поручение и не ответил.');
    app.save(job);
  }
}

function state(app, auth, workId) {
  if (!canAssign(auth) || !validId(workId)) return { available: false };
  const work = app.findRecordsByFilter('works', 'id = {:id} && owner = {:owner}', '', 1, 0, { id: workId, owner: auth.id })[0];
  if (!work) return { available: false };
  releaseStale(app, Date.now());
  const job = app.findRecordsByFilter('hermes_jobs', 'work = {:work} && owner = {:owner} && status != "dismissed"',
    '-created', 1, 0, { work: workId, owner: auth.id })[0];
  return { available: true, seen: $app.store().get(SEEN) || null, job: job ? publicJob(job) : null };
}

/** Где ошиблись: последняя сдача каждого ученика, ответы — до работы над ошибками. */
function mistakes(app, work, sessionIds) {
  const sessions = app.findRecordsByFilter('work_sessions', 'work = {:w}', '', 0, 0, { w: work.id })
    .filter(s => !sessionIds.length || sessionIds.includes(s.id));
  const latest = new Map();
  for (const attempt of byIds(app, 'attempts', 'session', sessions.map(s => s.id))) {
    const drill = parse(attempt, 'drill_answers');
    if (!['submitted', 'corrected'].includes(attempt.getString('status')) || (Array.isArray(drill) && drill.length)) continue;
    const who = attempt.getString('student') || `имя:${attempt.getString('student_name').trim().toLowerCase() || attempt.id}`;
    const when = a => a.getString('submitted_at') || a.getString('created');
    if (!latest.has(who) || when(attempt) > when(latest.get(who))) latest.set(who, attempt);
  }
  const attempts = [...latest.values()];
  const variants = new Map(app.findRecordsByFilter('variants', 'work = {:w}', '', 0, 0, { w: work.id }).map(v => [v.id, v]));
  const rows = new Map();
  for (const row of latestRows(byIds(app, 'attempt_answers', 'attempt', attempts.map(a => a.id)))) {
    if (!rows.has(row.getString('attempt'))) rows.set(row.getString('attempt'), new Map());
    rows.get(row.getString('attempt')).set(row.getString('task'), row);
  }
  const stats = new Map();
  for (const attempt of attempts) {
    const answers = rows.get(attempt.id);
    if (!answers) continue; // бумажный балл без ответов по заданиям
    const expected = Object.keys(variantPositions(variants.get(attempt.getString('variant'))));
    for (const taskId of new Set([...expected, ...answers.keys()])) {
      if (!taskId) continue;
      const row = answers.get(taskId);
      const first = row ? firstTry(attempt, row).first : null;
      const stat = stats.get(taskId) || { of: 0, wrong: 0, given: new Map() };
      stat.of += 1;
      if (!first || !first.is_correct) {
        stat.wrong += 1;
        // У теста A/B/C/D в ответе буква варианта: вне листа она ничего не говорит.
        // 🚨 У обычной работы mc_variant = 0, а не пусто.
        if (attempt.getInt('mc_variant') > 0) { stats.set(taskId, stat); continue; }
        const given = text(first ? String(first.answer_raw ?? '') : '', 80);
        stat.given.set(given, (stat.given.get(given) || 0) + 1);
      }
      stats.set(taskId, stat);
    }
  }
  return {
    students: [...new Set(attempts.map(a => a.getString('student')).filter(Boolean))],
    sources: [...stats.entries()].filter(([, s]) => s.wrong > 0)
      .sort(([, a], [, b]) => b.wrong / b.of - a.wrong / a.of || b.wrong - a.wrong),
    variantTasks: [...variants.values()].flatMap(orderIds),
  };
}

function create(app, auth, body) {
  requireAssign(auth);
  const work = ownedWork(app, auth, body.work);
  const sessions = Array.isArray(body.sessions) ? body.sessions.filter(validId).slice(0, 200) : [];
  const active = app.findRecordsByFilter('hermes_jobs', 'work = {:work} && owner = {:owner} && (status = "queued" || status = "running")',
    '-created', 1, 0, { work: work.id, owner: auth.id })[0];
  if (active) return publicJob(active); // второе нажатие не создаёт второго поручения
  if (!mistakes(app, work, sessions).sources.length) throw new BadRequestError('В сданных работах нет ошибок по заданиям из банка.');
  const job = new Record(app.findCollectionByNameOrId('hermes_jobs'));
  job.load({ owner: auth.id, kind: 'remediation', work: work.id, status: 'queued', tries: 0,
    params: { sessions, wishes: text(body.wishes, 500) } });
  app.save(job);
  audit(app, auth, job, `Поручение Гермесу: работа над ошибками · ${work.getString('title')}`);
  return publicJob(job);
}

/** Условие без адресов картинок: агенту они не нужны, а длину раздувают. */
const plain = md => md.replace(/!\[[^\]]*\]\([^)]*\)/g, '[рисунок]').slice(0, 3000);

/** Задачи, которые эти ученики уже решали в любых работах: предлагать их снова незачем. */
function alreadySolved(app, students) {
  const row = new DynamicModel({ data: '' });
  app.db().newQuery(`SELECT coalesce(json_group_array(task), '[]') AS data FROM (
    SELECT DISTINCT aa.task AS task FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt
    WHERE aa.task != '' AND a.student IN (SELECT value FROM json_each({:students})) LIMIT ${MAX_EXCLUDE})`)
    .bind({ students: JSON.stringify(students) }).one(row);
  return JSON.parse(row.data || '[]');
}

function brief(app, job) {
  const work = app.findRecordById('works', job.getString('work'));
  const params = parse(job, 'params') || {};
  const { students, sources, variantTasks } = mistakes(app, work, params.sessions || []);
  const top = sources.slice(0, MAX_SOURCES);
  const tasks = new Map(byIds(app, 'tasks', 'id', top.map(([id]) => id)).map(t => [t.id, t]));
  const exclude = new Set([...variantTasks, ...alreadySolved(app, students)]);
  return {
    grade: work.getInt('class') || null,
    wishes: params.wishes || '',
    exclude: [...exclude].filter(Boolean),
    sources: top.filter(([id]) => tasks.has(id)).map(([id, stat]) => {
      const task = tasks.get(id);
      return {
        id, code: task.getString('code'), statement: plain(task.getString('statement_md')), answer: task.getString('answer'),
        wrong: stat.wrong, of: stat.of,
        given: [...stat.given.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([answer, count]) => ({ answer, count })),
      };
    }),
  };
}

function claim(app, owner) {
  const now = Date.now();
  $app.store().set(SEEN, now);
  let job = null;
  app.runInTransaction(tx => {
    releaseStale(tx, now);
    job = tx.findRecordsByFilter('hermes_jobs', 'owner = {:owner} && status = "queued"', 'created', 1, 0, { owner: owner.id })[0] || null;
    if (!job) return;
    job.set('status', 'running');
    job.set('claim', $security.randomString(40));
    job.set('claimed_at', stamp(now));
    job.set('tries', job.getInt('tries') + 1);
    tx.save(job);
  });
  if (!job) return { job: null };
  try {
    const data = brief(app, job);
    if (!data.sources.length) throw new BadRequestError('Ошибок больше нет: результаты изменились.');
    return { job: { id: job.id, kind: job.getString('kind'), claim: job.getString('claim'), brief: data } };
  } catch (error) {
    job.set('status', 'failed');
    job.set('error', text(String(error.message || error), 300));
    app.save(job);
    return { job: null };
  }
}

function claimedJob(app, owner, { id, claim: key }) {
  const job = ownJob(app, owner.id, id);
  if (job.getString('status') !== 'running' || typeof key !== 'string' || !key || job.getString('claim') !== key) {
    throw new BadRequestError('Поручение уже отменено или передано заново.');
  }
  return job;
}

/** Черновик агента: только задачи банка с ответом, без повторов и без задач самой работы. */
function checkResult(app, work, raw) {
  const groups = Array.isArray(raw?.groups) ? raw.groups.slice(0, MAX_SOURCES) : [];
  const used = new Set(app.findRecordsByFilter('variants', 'work = {:w}', '', 0, 0, { w: work.id }).flatMap(orderIds));
  const wanted = groups.flatMap(g => [g?.source, ...(Array.isArray(g?.tasks) ? g.tasks.map(t => t?.id) : [])]).filter(validId);
  const found = new Map(byIds(app, 'tasks', 'id', [...new Set(wanted)]).map(t => [t.id, t]));
  const clean = [];
  let count = 0;
  for (const group of groups) {
    if (!found.has(group?.source)) continue;
    const tasks = [];
    for (const item of Array.isArray(group.tasks) ? group.tasks : []) {
      const task = found.get(item?.id);
      if (!task || used.has(task.id) || !task.getString('answer').trim() || count >= MAX_TASKS) continue;
      used.add(task.id);
      count += 1;
      tasks.push({ id: task.id, why: text(item.why, 300) });
    }
    clean.push({ source: group.source, mistake: text(group.mistake, 500), tasks });
  }
  if (!count) throw new BadRequestError('В черновике нет ни одной подходящей задачи банка.');
  return { title: text(raw.title, 200), summary: text(raw.summary, 1500), groups: clean.filter(g => g.tasks.length || g.mistake) };
}

function finish(app, owner, body) {
  let result;
  app.runInTransaction(tx => {
    const job = claimedJob(tx, owner, body);
    job.set('result', checkResult(tx, tx.findRecordById('works', job.getString('work')), body.result));
    job.set('status', 'ready');
    job.set('claim', '');
    job.set('error', '');
    tx.save(job);
    result = { id: job.id, status: 'ready' };
  });
  return result;
}

function fail(app, owner, body) {
  const job = claimedJob(app, owner, body);
  job.set('status', 'failed');
  job.set('claim', '');
  job.set('error', text(body.error, 300) || 'Гермес не смог выполнить поручение.');
  app.save(job);
  return { id: job.id, status: 'failed' };
}

function dismiss(app, auth, id) {
  requireAssign(auth);
  const job = ownJob(app, auth.id, id);
  if (job.getString('status') !== 'accepted') {
    job.set('status', 'dismissed');
    job.set('claim', '');
    app.save(job);
  }
  return publicJob(job);
}

function accept(app, auth, id, body) {
  requireAssign(auth);
  const job = ownJob(app, auth.id, id);
  if (job.getString('status') === 'accepted') return publicJob(job); // повтор после обрыва связи
  if (job.getString('status') !== 'ready') throw new BadRequestError('Черновик ещё не готов или уже убран.');
  const offered = (parse(job, 'result')?.groups || []).flatMap(g => g.tasks.map(t => t.id));
  const chosen = Array.isArray(body.tasks) ? offered.filter(taskId => body.tasks.includes(taskId)) : [];
  const title = text(body.title, 250).replace(/\s+/g, ' ');
  if (!chosen.length || !title) throw new BadRequestError('Оставьте хотя бы одну задачу и укажите название.');
  if (byIds(app, 'tasks', 'id', chosen).length !== chosen.length) {
    throw new BadRequestError('Часть задач уже удалена из банка. Поручите подбор заново.');
  }
  const source = ownedWork(app, auth, job.getString('work'));
  const path = workFolderPath(source);
  const work = new Record(app.findCollectionByNameOrId('works'));
  work.load({
    owner: auth.id, title, class: source.getInt('class'), exam_level: source.getString('exam_level'),
    topic: source.getString('topic'), archived: false, show_open: false, source: 'Гермес · работа над ошибками',
    folder: path[0] || '', folder_path: path.length > 1 ? path : null,
  });
  app.save(work);
  const variant = new Record(app.findCollectionByNameOrId('variants'));
  variant.load({ work: work.id, number: 1, tasks: chosen, order: chosen.map((taskId, position) => ({ taskId, position })) });
  app.save(variant);
  job.set('status', 'accepted');
  job.set('created_work', work.id);
  app.save(job);
  audit(app, auth, work, `${title}: из черновика Гермеса (${chosen.length} задач)`);
  return publicJob(job);
}

module.exports = { state, create, accept, dismiss, claim, finish, fail, canAssign, SEEN };
