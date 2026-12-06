/// <reference path="../pb_data/types.d.ts" />

// По ученической ссылке запись works читается без авторизации.
onRecordEnrich((e) => {
  const auth = e.requestInfo.auth;
  const owner = e.record.getString('owner');
  if (auth?.collection().name === 'teachers'
    && (!owner || auth.id === owner || auth.getString('role') === 'superadmin')) {
    e.record.unhide('folder_path');
  }
  e.next();
}, 'works');

onRecordUpdateRequest((e) => {
  const body = e.requestInfo().body;
  const folder = e.record.getString('folder');
  if (Object.prototype.hasOwnProperty.call(body, 'folderPath')) {
    const path = body.folderPath;
    if (path !== null && (!Array.isArray(path) || path.length < 2 || path[0] !== folder
      || path.some(name => typeof name !== 'string' || !name.trim() || Array.from(name).length > 100))) {
      throw new BadRequestError('Некорректный путь к папке работы');
    }
    e.record.set('folder_path', path);
  } else if (folder !== e.record.original().getString('folder')) {
    // Старый учительский фронт меняет только верхнюю папку.
    e.record.set('folder_path', null);
  }
  e.next();
}, 'works');
