// Дополнительные настройки. Отсутствие JSON сохраняет прежнее поведение общего флага.
migrate(app => {
  const series = app.findCollectionByNameOrId('daily_test_series');
  series.fields.add(new Field({ name: 'result_tool_config', type: 'json', maxSize: 4096, hidden: true }));
  app.save(series);
}, () => { throw new Error('Настройки доступа к новым операциям сохраняются при откате к совместимому коду'); });
