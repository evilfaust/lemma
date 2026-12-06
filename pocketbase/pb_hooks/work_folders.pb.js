/// <reference path="../pb_data/types.d.ts" />

routerAdd('POST', '/api/lemma/work-folders', e => {
  const owner = e.auth;
  const role = owner.getString('role');
  const isSuperAdmin = role === 'superadmin';
  const sections = JSON.parse(owner.getString('allowed_sections') || 'null');
  if (!isSuperAdmin && (role !== 'editor' || !Array.isArray(sections) || !sections.includes('works'))) {
    throw new ForbiddenError('Для управления папками нужны права редактора раздела «Мои работы».');
  }

  const { action, from, path } = e.requestInfo().body;
  const { checkFolderPath, createFolder, listFolders } = require(`${__hooks}/hermes_training_lib.js`);
  const { moveFolder, deleteFolder } = require(`${__hooks}/hermes_workspace_lib.js`);
  let result;
  e.app.runInTransaction(app => {
    switch (action) {
      case 'create': {
        checkFolderPath(path);
        const parent = JSON.stringify(path.slice(0, -1));
        if (path.length > 1 && !listFolders(app, owner.id, isSuperAdmin).some(item => JSON.stringify(item) === parent)) {
          throw new BadRequestError('Родительская папка отсутствует. Обновите список.');
        }
        result = createFolder(app, owner, path);
        break;
      }
      case 'move':
        result = moveFolder(app, owner, { save: true, from, to: path }, { includeUnowned: isSuperAdmin, hermes: false });
        createFolder(app, owner, path);
        if (from.length > 1) createFolder(app, owner, from.slice(0, -1));
        break;
      case 'delete':
        result = deleteFolder(app, owner, from, isSuperAdmin);
        if (result.to.length) createFolder(app, owner, result.to);
        break;
      default:
        throw new BadRequestError('Неизвестное действие с папкой.');
    }
    result.paths = app.findRecordsByFilter('work_folders', 'owner = {:owner}', 'path', 0, 0, { owner: owner.id })
      .map(folder => JSON.parse(folder.getString('path')));
  });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));
