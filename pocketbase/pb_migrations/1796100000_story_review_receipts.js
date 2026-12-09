/// <reference path="../pb_data/types.d.ts" />
// Только добавочное поле: когда ученик увидел проверку учителя. Ответы,
// статусы и начисления не меняются; у старых проверок поле пустое.
migrate(app => {
  const submissions = app.findCollectionByNameOrId('story_submissions');
  submissions.fields.add(new DateField({ name: 'review_seen_at' }));
  app.save(submissions);
  // Проверки старше недели считаем увиденными: в истории они видны, но
  // карточка на главной не всплывает задним числом.
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().replace('T', ' ');
  app.db().newQuery("UPDATE story_submissions SET review_seen_at = reviewed_at WHERE reviewer != '' AND reviewed_at != '' AND reviewed_at < {:t}").bind({ t: weekAgo }).execute();
}, app => {
  const submissions = app.findCollectionByNameOrId('story_submissions');
  submissions.fields.removeByName('review_seen_at');
  app.save(submissions);
});
