// Переписка владельца с Гермесом. Вопрос ставит в очередь пустой ответ; агент забирает
// его вместе с историей и возвращает текст. Гермес в Lemma ничего не меняет: работу из
// черновика создаёт учитель кнопкой, выдачи при этом нет.
const { validId, audit } = require('./hermes_training_lib.js');
const { ownedWork } = require('./hermes_works_lib.js');
const { byIds } = require('./hermes_journal_lib.js');
const { parse } = require('./hermes_answers_lib.js');
const { canAssign, SEEN } = require('./hermes_jobs_lib.js');
const { parseReply, chatTitle, cut } = require('./hermes_chat_text.js');

const STALE_MS = 10 * 60 * 1000;
const MAX_TRIES = 2;
const MAX_TEXT = 4000;
const MAX_ATTACHMENTS = 5;
const MAX_HISTORY = 30;
const MAX_MESSAGES = 200;

const stamp = ms => new Date(ms).toISOString().replace('T', ' ');
const isPending = message => ['queued', 'running'].includes(message.getString('status'));

function requireOwner(auth) {
  if (!canAssign(auth)) throw new ForbiddenError('Раздел «Гермес» доступен только его владельцу.');
}

function ownChat(app, auth, id) {
  requireOwner(auth);
  const chat = validId(id) && app.findRecordsByFilter('hermes_chats', 'id = {:id} && owner = {:owner}', '', 1, 0, { id, owner: auth.id })[0];
  if (!chat) throw new NotFoundError('Переписка не найдена.');
  return chat;
}

const messagesOf = (app, chatId) => app.findRecordsByFilter('hermes_messages', 'chat = {:chat}', 'seq', 0, 0, { chat: chatId });

function publicMessage(message) {
  return {
    id: message.id, role: message.getString('role'), status: message.getString('status'), text: message.getString('text'),
    attachments: parse(message, 'attachments') || [], drafts: parse(message, 'drafts') || [],
    error: message.getString('error'), created: message.getString('created'), updated: message.getString('updated'),
  };
}

function publicChat(app, chat) {
  return {
    seen: $app.store().get(SEEN) || null,
    chat: { id: chat.id, title: chat.getString('title') },
    messages: messagesOf(app, chat.id).map(publicMessage),
  };
}

/** Агент взял вопрос и пропал: ещё одна попытка, потом — ошибка. */
function releaseStale(app, now) {
  const rows = app.findRecordsByFilter('hermes_messages', 'status = "running" && claimed_at < {:t}', '', 20, 0, { t: stamp(now - STALE_MS) });
  for (const message of rows) {
    const again = message.getInt('tries') < MAX_TRIES;
    message.set('status', again ? 'queued' : 'failed');
    message.set('claim', '');
    message.set('error', again ? '' : 'Гермес взял вопрос и не ответил.');
    app.save(message);
  }
}

function overview(app, auth) {
  if (!canAssign(auth)) return { available: false };
  const busy = new Set(app.findRecordsByFilter('hermes_messages', 'owner = {:owner} && (status = "queued" || status = "running")', '', 0, 0,
    { owner: auth.id }).map(m => m.getString('chat')));
  const jobs = app.findRecordsByFilter('hermes_jobs', 'owner = {:owner} && status != "dismissed"', '-created', 30, 0, { owner: auth.id });
  const works = new Map(byIds(app, 'works', 'id', [...new Set(jobs.map(j => j.getString('work')))]).map(w => [w.id, w.getString('title')]));
  return {
    available: true,
    seen: $app.store().get(SEEN) || null,
    chats: app.findRecordsByFilter('hermes_chats', 'owner = {:owner}', '-updated', 200, 0, { owner: auth.id }).map(chat => ({
      id: chat.id, title: chat.getString('title'), unread: chat.getBool('unread'), busy: busy.has(chat.id), updated: chat.getString('updated'),
    })),
    jobs: jobs.map(job => ({
      id: job.id, status: job.getString('status'), error: job.getString('error'), created: job.getString('created'),
      work: job.getString('work'), title: works.get(job.getString('work')) || 'Работа', created_work: job.getString('created_work'),
    })),
  };
}

function open(app, auth, id) {
  const chat = ownChat(app, auth, id);
  releaseStale(app, Date.now());
  if (chat.getBool('unread')) {
    // Прямой запрос: app.save сдвинул бы updated, и прочитанная переписка всплыла бы наверх.
    app.db().newQuery('UPDATE hermes_chats SET unread = 0 WHERE id = {:id}').bind({ id: chat.id }).execute();
  }
  return publicChat(app, chat);
}

/** Вложение — ссылка на запись; название берём из базы, а не от клиента. */
function attachment(app, auth, { type, id } = {}) {
  if (!validId(id)) throw new BadRequestError('Вложение не найдено.');
  if (type === 'work') return { type, id, title: ownedWork(app, auth, id).getString('title') };
  const collection = { group: 'teaching_groups', student: 'students' }[type];
  const record = collection && app.findRecordsByFilter(collection, 'id = {:id}', '', 1, 0, { id })[0];
  if (!record) throw new BadRequestError('Вложение не найдено.');
  if (type === 'group') {
    const mine = record.getString('owner') === auth.id || record.getStringSlice('co_teachers').includes(auth.id);
    if (!mine) throw new BadRequestError('Это не ваш класс.');
    return { type, id, title: record.getString('name') };
  }
  const own = record.getString('owner');
  if (own && own !== auth.id) throw new BadRequestError('Это не ваш ученик.');
  return { type, id, title: record.getString('name') || record.getString('username') };
}

function addMessage(app, chat, values) {
  const message = new Record(app.findCollectionByNameOrId('hermes_messages'));
  message.load({ owner: chat.getString('owner'), chat: chat.id, tries: 0, ...values });
  app.save(message);
  return message;
}

function send(app, auth, body) {
  requireOwner(auth);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) throw new BadRequestError('Напишите вопрос.');
  if (Array.from(text).length > MAX_TEXT) throw new BadRequestError(`Вопрос длиннее ${MAX_TEXT} знаков. Разбейте его на части.`);
  const raw = Array.isArray(body.attachments) ? body.attachments : [];
  if (raw.length > MAX_ATTACHMENTS) throw new BadRequestError(`Не больше ${MAX_ATTACHMENTS} вложений.`);
  const attachments = raw.map(item => attachment(app, auth, item || {}));
  let chat;
  let seq = 0;
  if (body.chat) {
    chat = ownChat(app, auth, body.chat);
    const before = messagesOf(app, chat.id);
    if (before.some(isPending)) throw new BadRequestError('Гермес ещё отвечает на прошлый вопрос.');
    if (before.length >= MAX_MESSAGES) throw new BadRequestError('Переписка стала слишком длинной. Начните новую.');
    seq = before.length ? before[before.length - 1].getInt('seq') + 1 : 0;
  } else {
    chat = new Record(app.findCollectionByNameOrId('hermes_chats'));
    chat.load({ owner: auth.id, title: chatTitle(text), unread: false });
  }
  app.save(chat); // обновляет updated: переписка поднимается в списке
  addMessage(app, chat, { seq, role: 'user', status: 'sent', text, attachments });
  addMessage(app, chat, { seq: seq + 1, role: 'assistant', status: 'queued' });
  return publicChat(app, chat);
}

function stop(app, auth, id) {
  const chat = ownChat(app, auth, id);
  for (const message of messagesOf(app, chat.id).filter(isPending)) {
    message.set('status', 'stopped');
    message.set('claim', '');
    app.save(message);
  }
  return publicChat(app, chat);
}

function retry(app, auth, id) {
  const chat = ownChat(app, auth, id);
  const all = messagesOf(app, chat.id);
  const last = all[all.length - 1]; // не pop(): на списке из Go он обнуляет сам элемент
  if (last && ['failed', 'stopped'].includes(last.getString('status'))) {
    last.load({ status: 'queued', error: '', claim: '', tries: 0 });
    app.save(last);
  }
  return publicChat(app, chat);
}

function rename(app, auth, id, body) {
  const chat = ownChat(app, auth, id);
  const title = cut(body.title, 200).replace(/\s+/g, ' ');
  if (!title) throw new BadRequestError('Укажите название.');
  chat.set('title', title);
  app.save(chat);
  return publicChat(app, chat);
}

function remove(app, auth, id) {
  const chat = ownChat(app, auth, id);
  app.delete(chat);
  return { id };
}

/** Черновик → работа без выдачи. Взять можно только предложенные задачи. */
function accept(app, auth, id, body) {
  const chat = ownChat(app, auth, id);
  const message = messagesOf(app, chat.id).find(m => m.id === body.message);
  const drafts = message ? parse(message, 'drafts') || [] : [];
  const draft = Number.isInteger(body.draft) ? drafts[body.draft] : null;
  if (!draft) throw new NotFoundError('Черновик не найден.');
  if (draft.created_work) return publicChat(app, chat); // повтор после обрыва связи
  const title = cut(body.title, 250).replace(/\s+/g, ' ');
  const wanted = Array.isArray(body.tasks) ? body.tasks : [];
  const variants = draft.variants.map(tasks => tasks.map(t => t.id).filter(taskId => wanted.includes(taskId))).filter(tasks => tasks.length);
  if (!title || !variants.length) throw new BadRequestError('Оставьте хотя бы одну задачу и укажите название.');
  const all = [...new Set(variants.flat())];
  if (byIds(app, 'tasks', 'id', all).length !== all.length) throw new BadRequestError('Часть задач уже удалена из банка. Попросите Гермеса заменить их.');
  const work = new Record(app.findCollectionByNameOrId('works'));
  work.load({
    owner: auth.id, title, class: draft.grade || 0, exam_level: draft.level || '', archived: false, show_open: false, source: 'Гермес · переписка',
  });
  app.save(work);
  variants.forEach((tasks, index) => {
    const variant = new Record(app.findCollectionByNameOrId('variants'));
    variant.load({ work: work.id, number: index + 1, tasks, order: tasks.map((taskId, position) => ({ taskId, position })) });
    app.save(variant);
  });
  draft.created_work = work.id;
  message.set('drafts', drafts);
  app.save(message);
  audit(app, auth, work, `${title}: из черновика Гермеса (${all.length} задач)`);
  return publicChat(app, chat);
}

function claim(app, owner) {
  const now = Date.now();
  $app.store().set(SEEN, now);
  let message = null;
  app.runInTransaction(tx => {
    releaseStale(tx, now);
    message = tx.findRecordsByFilter('hermes_messages', 'owner = {:owner} && status = "queued"', 'created', 1, 0, { owner: owner.id })[0] || null;
    if (!message) return;
    message.load({ status: 'running', claim: $security.randomString(40), claimed_at: stamp(now), tries: message.getInt('tries') + 1 });
    tx.save(message);
  });
  if (!message) return { message: null };
  const history = messagesOf(app, message.getString('chat'))
    .filter(m => m.getInt('seq') < message.getInt('seq') && ['sent', 'ready'].includes(m.getString('status')))
    .slice(-MAX_HISTORY)
    .map(m => ({
      role: m.getString('role'), text: m.getString('text'), attachments: parse(m, 'attachments') || [],
      drafts: (parse(m, 'drafts') || []).map(d => ({ title: d.title, created: !!d.created_work, variants: d.variants.map(v => v.map(t => t.code)) })),
    }));
  return { message: { id: message.id, claim: message.getString('claim'), history } };
}

function claimed(app, owner, { id, claim: key }) {
  const message = validId(id) && app.findRecordsByFilter('hermes_messages', 'id = {:id} && owner = {:owner}', '', 1, 0, { id, owner: owner.id })[0];
  if (!message || message.getString('status') !== 'running' || typeof key !== 'string' || !key || message.getString('claim') !== key) {
    throw new BadRequestError('Вопрос уже остановлен или передан заново.');
  }
  return message;
}

/** Коды задач → записи банка. Чего в банке нет, учитель увидит отдельной строкой. */
function resolveDraft(app, draft) {
  const codes = [...new Set(draft.variants.flat())];
  const found = new Map(byIds(app, 'tasks', 'code', codes).map(task => [task.getString('code'), task.id]));
  return {
    title: draft.title || 'Работа', grade: draft.grade, level: draft.level,
    variants: draft.variants.map(list => list.filter(code => found.has(code)).map(code => ({ id: found.get(code), code }))).filter(list => list.length),
    missing: codes.filter(code => !found.has(code)),
  };
}

function settle(app, message, values) {
  message.load({ claim: '', ...values });
  app.save(message);
  const chat = app.findRecordById('hermes_chats', message.getString('chat'));
  chat.set('unread', true);
  app.save(chat);
}

function finish(app, owner, body) {
  app.runInTransaction(tx => {
    const message = claimed(tx, owner, body);
    const reply = parseReply(typeof body.text === 'string' ? cut(body.text, 50000) : '');
    const drafts = reply.drafts.map(draft => resolveDraft(tx, draft)).filter(draft => draft.variants.length || draft.missing.length);
    if (!reply.text && !drafts.length) throw new BadRequestError('Пустой ответ.');
    settle(tx, message, { status: 'ready', error: '', text: reply.text, drafts });
  });
  return { id: body.id, status: 'ready' };
}

function fail(app, owner, body) {
  app.runInTransaction(tx => {
    settle(tx, claimed(tx, owner, body), { status: 'failed', error: cut(body.error, 300) || 'Гермес не смог ответить.' });
  });
  return { id: body.id, status: 'failed' };
}

module.exports = { allowed: canAssign, overview, open, send, stop, retry, rename, remove, accept, claim, finish, fail };
