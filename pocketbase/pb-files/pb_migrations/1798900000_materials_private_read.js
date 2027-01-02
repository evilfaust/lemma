/// <reference path="../pb_data/types.d.ts" />

// Аудит 02.01.2027: список материалов и папок был открыт всем, а в названиях
// есть имена учеников. Читать список может только вошедший в хранилище
// (`users`). Сами файлы по точной ссылке открываются, как раньше: на них
// ссылаются уроки, заметки и статьи теории.
migrate((app) => {
  const rule = '@request.auth.collectionName = "users"';
  for (const name of ['materials', 'folders']) {
    const collection = app.findCollectionByNameOrId(name);
    collection.listRule = rule;
    collection.viewRule = rule;
    app.save(collection);
  }
}, (app) => {
  for (const name of ['materials', 'folders']) {
    const collection = app.findCollectionByNameOrId(name);
    collection.listRule = '';
    collection.viewRule = '';
    app.save(collection);
  }
});
