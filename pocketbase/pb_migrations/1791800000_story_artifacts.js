/// <reference path="../pb_data/types.d.ts" />
// Добавочная схема: опубликованные сторис и их начисления не пересчитываются.
migrate(app => {
  const rel = (name, collection) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect: 1, cascadeDelete: false });
  const text = (name, max) => ({ name, type: 'text', max });
  const num = name => ({ name, type: 'number', min: 0, max: 1000000, onlyInt: true });
  const col = (name, fields, indexes) => app.save(new Collection({ name, type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [...fields, { name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }], indexes }));
  const stories = app.findCollectionByNameOrId('stories');
  stories.fields.add(new SelectField({ name: 'scoring_mode', values: ['legacy', 'cumulative'], maxSelect: 1 }));
  stories.fields.add(new NumberField(num('answer_points'))); stories.fields.add(new NumberField(num('solution_points'))); app.save(stories);
  col('story_artifacts', [rel('owner', 'teachers'), text('key', 50), text('title', 120), text('description', 2000), num('threshold'), num('revision'),
    text('builtin_key', 50), { name: 'active', type: 'bool' },
    { name: 'image', type: 'file', protected: true, maxSelect: 1, maxSize: 4 * 1024 * 1024, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] }],
  ['CREATE UNIQUE INDEX idx_story_artifact_owner_key ON story_artifacts (owner, key)']);
  col('story_artifact_unlocks', [rel('owner', 'teachers'), rel('student', 'students'), text('artifact_key', 50), num('threshold'),
    { name: 'awarded_at', type: 'date' }, { name: 'revoked', type: 'bool' }],
  ['CREATE UNIQUE INDEX idx_story_artifact_unlock ON story_artifact_unlocks (owner, student, artifact_key)']);
  const catalog = [
    ['dawn_seed', 'Семя рассвета', 30, 'Внутри спит открытие, которому предстоит изменить целый мир.'],
    ['insight_feather', 'Перо озарения', 60, 'Оставляет огненный след там, где рождается новая мысль.'],
    ['depths_lantern', 'Фонарь глубин', 100, 'Чем глубже исследователь погружается в неизвестное, тем ярче свет.'],
    ['echo_shell', 'Раковина эха', 150, 'Хранит отголоски вопросов, на которые ещё предстоит ответить.'],
    ['twilight_prism', 'Призма сумерек', 210, 'Разделяет привычное на грани, которых прежде никто не замечал.'],
    ['impossible_compass', 'Компас невозможного', 280, 'Его стрелка поворачивается, когда кто-то находит неожиданный путь.'],
    ['worlds_mirror', 'Зеркало иных миров', 360, 'Показывает возможность, которую ты ещё не заметил.'],
    ['infinity_knot', 'Узел бесконечности', 450, 'Сплетён из мыслей, которые однажды оказались связаны.'],
    ['eternal_sands', 'Пески вечности', 550, 'Каждая песчинка помнит мгновение, потраченное на поиск ответа.'],
    ['horizon_key', 'Ключ горизонта', 660, 'Открывает двери, которые прежде казались частью стены.'],
    ['harmony_scales', 'Весы гармонии', 800, 'Замирают, когда каждый довод находит своё точное место.'],
    ['origin_coffer', 'Ларец первоистока', 950, 'Берегёт простую идею, из которой вырастает множество открытий.'],
    ['supernova_heart', 'Сердце сверхновой', 1120, 'Хранит силу открытия, расколовшего прежние представления о возможном.'],
    ['constellation_sphere', 'Сфера созвездий', 1310, 'Соединяет отдельные искры знаний в карту целого мира.'],
    ['final_crown', 'Корона последней тайны', 1500, 'Достаётся тому, кто за разгаданной тайной умеет увидеть следующую.'],
  ];
  for (const [key, title, threshold, description] of catalog) {
    const row = new Record(app.findCollectionByNameOrId('story_artifacts'));
    row.load({ key, title, threshold, description, builtin_key: key, active: true, revision: 1 }); app.save(row);
  }
  // Старая история сохраняет прежние баллы; накопленные результаты открывают
  // новую коллекцию без изменения старых наград, доступов и публикаций.
  const totals = arrayOf(new DynamicModel({ owner: '', student: '', points: 0 }));
  app.db().newQuery('SELECT s.owner, a.student, SUM(a.points) AS points FROM story_awards a JOIN stories s ON s.id = a.story WHERE a.revoked = 0 GROUP BY s.owner, a.student').all(totals);
  for (const total of totals) for (const [key, , threshold] of catalog) {
    if (total.points < threshold) continue;
    const row = new Record(app.findCollectionByNameOrId('story_artifact_unlocks'));
    row.load({ owner: total.owner, student: total.student, artifact_key: key, threshold, awarded_at: new Date().toISOString(), revoked: false }); app.save(row);
  }
}, () => { throw new Error('Откат коллекции артефактов требует отдельного плана сохранения истории и свежего бэкапа.'); });
