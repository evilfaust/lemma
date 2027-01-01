/// <reference path="../pb_data/types.d.ts" />

// Раздел «Гермес» (3.9.652): переписка владельца с Гермесом из Lemma.
// Писать можно только через хук hermes_chat.pb.js, читает свои записи владелец.
migrate((app) => {
  const teachers = app.findCollectionByNameOrId('teachers');
  const own = '@request.auth.collectionName = "teachers" && owner = @request.auth.id';
  const closed = { type: 'base', listRule: own, viewRule: own, createRule: null, updateRule: null, deleteRule: null };
  const owner = { name: 'owner', type: 'relation', required: true, collectionId: teachers.id, maxSelect: 1, cascadeDelete: true };
  const stamps = [
    { name: 'created', type: 'autodate', onCreate: true },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ];
  const chats = new Collection({
    ...closed,
    name: 'hermes_chats',
    fields: [
      owner,
      { name: 'title', type: 'text', max: 200 },
      // Пришёл ответ, который ещё не открывали.
      { name: 'unread', type: 'bool' },
      ...stamps,
    ],
    indexes: ['CREATE INDEX idx_hermes_chats_owner ON hermes_chats (owner, updated)'],
  });
  app.save(chats);
  app.save(new Collection({
    ...closed,
    name: 'hermes_messages',
    fields: [
      owner,
      { name: 'chat', type: 'relation', required: true, collectionId: chats.id, maxSelect: 1, cascadeDelete: true },
      // Порядок в переписке: у вопроса и ответа время создания совпадает.
      { name: 'seq', type: 'number', onlyInt: true, min: 0 },
      { name: 'role', type: 'select', required: true, maxSelect: 1, values: ['user', 'assistant'] },
      { name: 'status', type: 'select', required: true, maxSelect: 1,
        values: ['sent', 'queued', 'running', 'ready', 'failed', 'stopped'] },
      { name: 'text', type: 'text', max: 60000 },
      // [{ type: 'work' | 'group' | 'student', id, title }]
      { name: 'attachments', type: 'json', maxSize: 10000 },
      // [{ title, grade, level, variants: [[{ id, code }]], missing: [code], created_work }]
      { name: 'drafts', type: 'json', maxSize: 100000 },
      { name: 'error', type: 'text', max: 500 },
      // Ключ выдачи: ответ принимается только от того запуска, который забрал вопрос.
      { name: 'claim', type: 'text', max: 64, hidden: true },
      { name: 'claimed_at', type: 'date' },
      { name: 'tries', type: 'number', onlyInt: true, min: 0 },
      ...stamps,
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_hermes_messages_chat ON hermes_messages (chat, seq)',
      'CREATE INDEX idx_hermes_messages_status ON hermes_messages (status, created)',
    ],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('hermes_messages'));
  app.delete(app.findCollectionByNameOrId('hermes_chats'));
});
