/// <reference path="../pb_data/types.d.ts" />

// Аудит 02.01.2027. Работа и выдача читаются без входа (ссылка ученика), а через
// expand открытых коллекций их названия перечислялись списком — вместе с именами
// учеников. Учителю и суперпользователю название приходит как есть, остальным —
// без имён. Правила коллекций и сами записи не меняются.
onRecordEnrich((e) => {
  const auth = e.requestInfo?.auth;
  const who = auth ? auth.collection().name : '';
  if (who !== 'teachers' && who !== '_superusers') {
    const lib = require(`${__hooks}/student_names_lib.js`);
    const store = $app.store();
    // Список имён держим минуту: записей в одном ответе бывают сотни.
    let cached = null;
    try { cached = JSON.parse(store.get('lemma_student_names') || 'null'); } catch (_) { cached = null; }
    if (!cached || cached.until < Date.now()) {
      const rows = arrayOf(new DynamicModel({ name: '' }));
      $app.db().select('name').from('students').all(rows);
      const names = [];
      for (const row of rows) names.push(row.name);
      cached = { until: Date.now() + 60000, index: lib.buildIndex(names) };
      store.set('lemma_student_names', JSON.stringify(cached));
    }
    for (const field of e.record.collection().name === 'works' ? ['title', 'source'] : ['student_title']) {
      const value = e.record.getString(field);
      if (!value) continue;
      const clean = lib.redactNames(value, cached.index);
      if (clean !== value) e.record.set(field, clean);
    }
  }
  e.next();
}, 'works', 'work_sessions');
