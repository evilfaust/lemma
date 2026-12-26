/// <reference path="../pb_data/types.d.ts" />
// Рейтинг экзамена / зачёта в журнале класса (v3.9.618): сумма баллов по
// частям, место ученика, общий список на несколько классов.
//
// journal_blocks.rating — настройка, а не результат (сумма и место считаются
// из отметок при показе, в базу не пишутся):
//   { on, key, skip: [id колонок], cuts: { "5": 18.5, "4": 15.5, "3": 9.5 },
//     classes: [{ group, name }] }
//   key — общий у экзаменов разных классов, связанных в один рейтинг.
//
// 🚨 Аддитивно: одно необязательное поле. Отметки, колонки и правила не
// тронуты: чужой класс по-прежнему виден только тому, кто его ведёт.

migrate((app) => {
  const blocks = app.findCollectionByNameOrId("journal_blocks");
  blocks.fields.add(new JSONField({
    "id": "json_jblk_rating",
    "name": "rating",
    "maxSize": 8000,
    "required": false,
    "presentable": false,
    "hidden": false,
    "system": false,
  }));
  app.save(blocks);
  console.log("[1796700000] journal_blocks: rating — рейтинг экзамена");
}, (app) => {
  try {
    const blocks = app.findCollectionByNameOrId("journal_blocks");
    blocks.fields.removeById("json_jblk_rating");
    app.save(blocks);
  } catch (e) {
    console.log("[1796700000] откат:", e?.message);
  }
});
