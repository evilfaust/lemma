/// <reference path="../pb_data/types.d.ts" />

// Темы используют связь journal_columns.block. Состав редактируется
// транзакционно через /api/lemma/journal-topics.
const BLOCK_KIND_REQUEST = '(@request.body.kind:isset = false || @request.body.kind != "topic")';
const COLUMN_TOPIC_REQUEST = '(@request.body.block:isset = false || @request.body.block = "" || @request.body.block.kind != "topic")';
const COLUMN_TOPIC_UPDATE = '(@request.body.block:isset = false || @request.body.block = block || ((block = "" || block.kind != "topic") && ' + COLUMN_TOPIC_REQUEST + '))';
const append = (rule, condition) => rule + ' && ' + condition;
const remove = (rule, condition) => rule.replace(' && ' + condition, '');

migrate((app) => {
  const blocks = app.findCollectionByNameOrId('journal_blocks');
  blocks.fields.getByName('kind').values = ['intensive', 'credit', 'exam', 'topic'];
  blocks.createRule = append(blocks.createRule, BLOCK_KIND_REQUEST);
  blocks.updateRule = append(append(blocks.updateRule, 'kind != "topic"'), BLOCK_KIND_REQUEST);
  blocks.deleteRule = append(blocks.deleteRule, 'kind != "topic"');
  app.save(blocks);

  const columns = app.findCollectionByNameOrId('journal_columns');
  columns.createRule = append(columns.createRule, COLUMN_TOPIC_REQUEST);
  columns.updateRule = append(columns.updateRule, COLUMN_TOPIC_UPDATE);
  app.save(columns);
}, (app) => {
  const columns = app.findCollectionByNameOrId('journal_columns');
  columns.createRule = remove(columns.createRule, COLUMN_TOPIC_REQUEST);
  columns.updateRule = remove(columns.updateRule, COLUMN_TOPIC_UPDATE);
  app.save(columns);

  const blocks = app.findCollectionByNameOrId('journal_blocks');
  for (const topic of app.findRecordsByFilter('journal_blocks', 'kind = "topic"', '', 0, 0)) {
    // Связь необязательная, удаление темы освобождает колонки и их отметки.
    app.delete(topic);
  }
  blocks.fields.getByName('kind').values = ['intensive', 'credit', 'exam'];
  blocks.createRule = remove(blocks.createRule, BLOCK_KIND_REQUEST);
  blocks.updateRule = remove(remove(blocks.updateRule, BLOCK_KIND_REQUEST), 'kind != "topic"');
  blocks.deleteRule = remove(blocks.deleteRule, 'kind != "topic"');
  app.save(blocks);
});
