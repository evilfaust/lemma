/// <reference path="../pb_data/types.d.ts" />

// Имена и аватарки только для учеников доступного урока. Правила чтения
// students/lesson_attendance и штатных защищённых файлов не расширяем.
routerAdd('GET', '/api/lessons/{lessonId}/classmates', (e) => {
  const lib = require(`${__hooks}/lesson_classmates_lib.js`);
  const { lesson, students } = lib.context(e.app, e.auth, e.request.pathValue('lessonId'));
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, lib.project(e.app, lesson, students));
});

// Изображения запрашиваются с Authorization; токен не помещается в URL.
// На КАЖДОМ запросе перепроверяем урок, членство и актуальное имя файла.
routerAdd('GET', '/api/lessons/{lessonId}/classmates/{studentId}/{field}/{filename}', (e) => {
  const lib = require(`${__hooks}/lesson_classmates_lib.js`);
  const { students } = lib.context(e.app, e.auth, e.request.pathValue('lessonId'), e.request.pathValue('studentId'));
  const student = students[0];
  const field = e.request.pathValue('field');
  const filename = e.request.pathValue('filename');
  if (!student || !['avatar', 'avatar_badge_image'].includes(field)
    || !filename || student.getString(field) !== filename) throw new NotFoundError();

  const fs = e.app.newFilesystem();
  try {
    const size = field === 'avatar' ? '192x192' : '96x0';
    const original = student.baseFilesPath() + '/' + filename;
    if (!fs.exists(original)) throw new NotFoundError();
    // Штатный путь PB: миниатюры удаляются вместе с исходным аватаром.
    const thumb = student.baseFilesPath() + '/thumbs_' + filename + '/' + size + '_' + filename;
    const full = field === 'avatar' && e.requestInfo().query['original'] === '1';
    let key = full ? original : thumb;
    if (!full && !fs.exists(thumb)) {
      try { fs.createThumb(original, thumb, size); }
      catch { key = original; } // Как штатные файлы PB: если ресайз невозможен, отдаём оригинал.
    }
    e.response.header().set('Cache-Control', 'private, no-store');
    e.response.header().set('X-Content-Type-Options', 'nosniff');
    return fs.serve(e.response, e.request, key, filename);
  } finally {
    fs.close();
  }
});
