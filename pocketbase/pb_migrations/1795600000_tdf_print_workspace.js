/// <reference path="../pb_data/types.d.ts" />
// Печатная мастерская ТДФ. Только добавление необязательных полей.
// Существующие записи, файлы, GeoGebra и правила доступа не меняются.
migrate((app) => {
  const items = app.findCollectionByNameOrId('tdf_items');
  for (const name of ['drawing_md', 'drawing_control_md']) {
    if (!items.fields.getByName(name)) items.fields.add(new TextField({ name, max: 100000 }));
  }
  if (!items.fields.getByName('print_layout')) {
    items.fields.add(new JSONField({ name: 'print_layout', maxSize: 4096 }));
  }
  app.save(items);
  const variants = app.findCollectionByNameOrId('tdf_variants');
  if (!variants.fields.getByName('item_settings')) {
    variants.fields.add(new JSONField({ name: 'item_settings', maxSize: 200000 }));
  }
  if (!variants.fields.getByName('print_settings')) {
    variants.fields.add(new JSONField({ name: 'print_settings', maxSize: 4096 }));
  }
  app.save(variants);
}, () => {
  // Поля с пользовательскими построениями при откате не удаляем.
});
