/// <reference path="../pb_data/types.d.ts" />
// Блок «Каникулы» в журнале класса (v3.9.663).
//
//   journal_blocks.kind      + 'vacation';
//   journal_blocks.campaign  — каникулярное задание, из которого блок берёт
//                              работы, даты и название. Удалили задание —
//                              ссылка пустеет, блок с отметками остаётся;
//   journal_blocks.settings  — { thresholds: {5,4,3}, hidden }.
//
// Блок виден в журнале и без записи (его собирает клиент из задания); запись
// появляется с первым итогом, своей колонкой или настройкой. Индекс не даёт
// двум вкладкам завести по блоку на одно задание.
//
// 🚨 Аддитивно: значение select и два необязательных поля. Правила не тронуты.

const KINDS_OLD = ["intensive", "credit", "exam", "topic"];
const INDEX = "CREATE UNIQUE INDEX `idx_jblk_campaign` ON `journal_blocks` (`campaign`) WHERE `campaign` != ''";

migrate((app) => {
  const blocks = app.findCollectionByNameOrId("journal_blocks");
  blocks.fields.getByName("kind").values = [...KINDS_OLD, "vacation"];
  blocks.fields.add(new RelationField({
    "id": "rel_jblk_campaign",
    "name": "campaign",
    "collectionId": app.findCollectionByNameOrId("vacation_campaigns").id,
    "cascadeDelete": false,
    "minSelect": 0,
    "maxSelect": 1,
    "required": false,
    "presentable": false,
    "hidden": false,
    "system": false,
  }));
  blocks.fields.add(new JSONField({
    "id": "json_jblk_settings",
    "name": "settings",
    "maxSize": 4000,
    "required": false,
    "presentable": false,
    "hidden": false,
    "system": false,
  }));
  blocks.indexes = [...blocks.indexes, INDEX];
  app.save(blocks);
  console.log("[1797300000] журнал: блок «Каникулы» (journal_blocks.campaign, settings)");
}, (app) => {
  // Итоги и свои колонки остаются — блок становится зачётом.
  app.db().newQuery("UPDATE journal_blocks SET kind = 'credit' WHERE kind = 'vacation'").execute();
  const blocks = app.findCollectionByNameOrId("journal_blocks");
  blocks.indexes = blocks.indexes.filter((i) => !i.includes("idx_jblk_campaign"));
  blocks.fields.removeById("rel_jblk_campaign");
  blocks.fields.removeById("json_jblk_settings");
  blocks.fields.getByName("kind").values = KINDS_OLD;
  app.save(blocks);
});
