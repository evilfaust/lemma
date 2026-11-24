// Только дополнительные поля. Просмотр награды не меняет начисление баллов.
migrate(app => {
  const unlocks = app.findCollectionByNameOrId('story_artifact_unlocks');
  unlocks.fields.add(new DateField({ name: 'seen_at' }));
  app.save(unlocks);
  const awards = app.findCollectionByNameOrId('story_awards');
  awards.fields.add(new DateField({ name: 'notice_at' }));
  awards.fields.add(new DateField({ name: 'notice_seen_at' }));
  awards.fields.add(new NumberField({ name: 'notice_points', min: 0, onlyInt: true }));
  app.save(awards);
}, () => { throw new Error('Откат просмотров наград требует отдельного плана сохранения истории.'); });
