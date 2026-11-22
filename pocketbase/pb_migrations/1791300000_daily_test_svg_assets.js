// SVG используется в рисунках банка, в том числе в старых файлах с .png.
// Тип проверяется по содержимому. Расширяем только архив материалов ЕДТ;
// разрешения и типы ученических вложений сохраняются.
migrate(app => {
  const collection = app.findCollectionByNameOrId('daily_test_assets');
  const field = collection.fields.getByName('file');
  field.mimeTypes = [...new Set([...field.mimeTypes, 'image/svg+xml'])];
  app.save(collection);
}, app => {
  const collection = app.findCollectionByNameOrId('daily_test_assets');
  const field = collection.fields.getByName('file');
  field.mimeTypes = field.mimeTypes.filter(type => type !== 'image/svg+xml');
  app.save(collection);
});
