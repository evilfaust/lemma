const lib = require('./daily_tests_lib.js');
function capture(app, test) {
  const snapshot = lib.json(test, 'snapshot', {}), cache = new Map();
  const fs = app.newFilesystem();
  try {
    const copy = (url, role) => {
      if (!url || /^data:/i.test(url)) return url;
      if (cache.has(role + url)) return cache.get(role + url);
      let file;
      const local = String(url).match(/^(?:https:\/\/(?:task-ege|student|l)\.oipav\.ru)?\/api\/files\/([a-zA-Z0-9_]+)\/([a-z0-9]{15})\/([^?#]+)(?:[?#].*)?$/);
      if (local) {
        const collection = app.findCollectionByNameOrId(local[1]);
        const source = lib.record(app, collection.id, local[2]);
        const name = decodeURIComponent(local[3]);
        if (/[\\/]/.test(name) || name === '.' || name === '..') throw new BadRequestError('Некорректное имя картинки');
        if (collection.name === 'daily_test_assets' && source.getString('test') === test.id && source.getString('role') === role) return url;
        file = fs.getReuploadableFile(collection.id + '/' + source.id + '/' + name, false);
      } else if (/^https:\/\/(?:[a-z0-9-]+\.)?sdamgia\.ru\//i.test(url)) {
        file = $filesystem.fileFromURL(url, 10);
      } else throw new BadRequestError('Не удалось архивировать внешнюю картинку. Сначала перенесите её в банк Lemma: ' + String(url).slice(0, 120));
      const asset = lib.create(app, 'daily_test_assets', { test: test.id, source: url, role, file });
      const result = '/api/files/' + asset.collection().id + '/' + asset.id + '/' + encodeURIComponent(asset.getString('file'));
      cache.set(role + url, result); return result;
    };
    const markdown = (text, role) => String(text || '').replace(/(!\[[^\]]*\]\()([^\s)]+)(\))/g, (_, a, url, b) => a + copy(url, role) + b);
    for (const v of snapshot.variants || []) for (const t of v.tasks) {
      try {
        t.statement_md = markdown(t.statement_md, 'condition');
        if (t.image) t.image = copy(t.image, 'condition');
        for (const field of ['solution_md', 'criteria_md']) if (t[field]) t[field] = markdown(t[field], 'teacher');
      } catch (error) {
        throw new BadRequestError(`Не удалось сохранить рисунки задания №${t.number} (вариант ${v.number}): ${error.message || String(error)}`);
      }
    }
    test.set('snapshot', snapshot); app.save(test);
  } finally { fs.close(); }
}

function upload(e) {
  let result;
  const body = e.requestInfo().body;
  e.app.runInTransaction(app => {
    const a = lib.ownedAssignment(app, e.auth, body.assignment);
    const test = lib.record(app, 'daily_tests', a.getString('test'));
    if (a.getString('state') !== 'started' || lib.availability(test, a, Date.now()) !== 'open') throw new ForbiddenError('Загружать решение можно только в начатую открытую работу');
    const task = lib.json(test, 'snapshot', {}).variants.find(v => v.number === a.getInt('variant'))?.tasks.find(t => t.key === String(body.key));
    if (!task || task.grading_mode !== 'manual') throw new BadRequestError('Файлы принимаются только к письменному заданию');
    const files = e.findUploadedFiles('file');
    if (files.length !== 1) throw new BadRequestError('Выберите один файл (фото или PDF, до 10 МБ)');
    if (lib.rows(app, 'daily_test_uploads', 'assignment = {:a}', { a: a.id }).length >= 30) throw new BadRequestError('Не более 30 файлов на работу');
    const record = lib.create(app, 'daily_test_uploads', { assignment: a.id, task_key: task.key, file: files[0] });
    result = require('./daily_tests_extended_lib.js').fileView(record);
  });
  return e.json(200, { file: result });
}
function removeUpload(app, auth, id) {
  const file = lib.record(app, 'daily_test_uploads', id);
  const a = lib.ownedAssignment(app, auth, file.getString('assignment'));
  const test = lib.record(app, 'daily_tests', a.getString('test'));
  if (a.getString('state') !== 'started' || lib.availability(test, a, Date.now()) !== 'open') throw new ForbiddenError('После сдачи или закрытия менять файлы нельзя');
  app.delete(file); return { ok: true };
}
function guard(e) {
  // В штатном файловом API PB проверяет token на копии RequestInfo;
  // e.auth в download-хуке остаётся исходным (обычно пустым).
  const auth = e.fileField ? e.app.findAuthRecordByToken(e.requestInfo().query.token, 'file') : e.auth;
  if (auth?.collection().name === 'teachers') {
    lib.teacher(auth);
    const test = e.record.collection().name === 'daily_test_assets' ? e.record.getString('test')
      : lib.record(e.app, 'daily_test_assignments', e.record.getString('assignment')).getString('test');
    lib.testAccess(e.app, auth, test);
  }
  return e.next();
}
module.exports = { capture, upload, removeUpload, guard };
