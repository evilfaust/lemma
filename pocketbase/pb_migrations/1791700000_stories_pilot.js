/// <reference path="../pb_data/types.d.ts" />
// Изолированный пилот. Нет начальных настроек, адресатов или публикаций:
// отсутствие настройки всегда означает запрет показа.
migrate(app => {
  const relation = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect, cascadeDelete: false });
  const text = (name, max = 500) => ({ name, type: 'text', max });
  const bool = name => ({ name, type: 'bool' });
  const number = name => ({ name, type: 'number', min: 0, onlyInt: true });
  const date = name => ({ name, type: 'date' });
  const select = (name, values) => ({ name, type: 'select', values, maxSelect: 1, required: true });
  const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const file = (name, mimeTypes, maxSize, maxSelect = 1) => ({ name, type: 'file', protected: true, mimeTypes, maxSize, maxSelect });
  const create = (name, fields, indexes = []) => app.save(new Collection({
    name, type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [...fields, { name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }], indexes,
  }));
  create('story_settings', [relation('owner', 'teachers'), bool('enabled'), relation('groups', 'teaching_groups', 100), number('revision')], [
    'CREATE UNIQUE INDEX idx_story_settings_owner ON story_settings (owner)',
  ]);
  create('stories', [
    relation('owner', 'teachers'), text('title', 200), text('caption', 2000),
    select('state', ['draft', 'published', 'closed']), relation('groups', 'teaching_groups', 100),
    { name: 'recipients', type: 'json', hidden: true, maxSize: 262144 },
    file('media', [...imageTypes, 'video/mp4', 'video/webm'], 20 * 1024 * 1024),
    file('poster', imageTypes, 2 * 1024 * 1024),
    select('media_kind', ['image', 'video']), bool('sound_enabled'), number('duration'),
    date('expires_at'), date('published_at'), bool('answer_enabled'), bool('solution_enabled'),
    { ...text('expected_answer', 100), hidden: true },
    select('reward_key', ['orbit', 'spark', 'eureka', 'detective', 'architect', 'master']),
    select('award_mode', ['either', 'solution']), number('points'), number('revision'),
  ], ['CREATE INDEX idx_stories_owner_state ON stories (owner, state)']);
  create('story_submissions', [
    relation('story', 'stories'), relation('student', 'students'), text('student_name', 200),
    select('kind', ['answer', 'solution']), text('answer', 100), text('comment', 2000),
    file('photos', imageTypes, 8 * 1024 * 1024, 3),
    select('status', ['pending', 'correct', 'incorrect', 'clarify']), text('feedback', 1000),
    relation('reviewer', 'teachers'), date('submitted_at'), date('reviewed_at'), number('revision'), number('attempts'),
  ], ['CREATE UNIQUE INDEX idx_story_submission_kind ON story_submissions (story, student, kind)']);
  create('story_awards', [
    relation('story', 'stories'), relation('student', 'students'), text('student_name', 200),
    text('story_title', 200), text('key', 30), text('note', 500), bool('special'), bool('revoked'),
    number('points'), date('awarded_at'), relation('awarded_by', 'teachers'),
  ], ['CREATE UNIQUE INDEX idx_story_award ON story_awards (story, student, key, special)']);
}, app => {
  // Откат с данными пилота — только по отдельному решению с бэкапом.
  for (const name of ['story_awards', 'story_submissions', 'stories', 'story_settings']) app.delete(app.findCollectionByNameOrId(name));
});
