/// <reference path="../pb_data/types.d.ts" />
// Существующие РНО становятся текущими результатами. Исходные снимки и
// время/статус первоначальной сдачи сохраняются. Повторный запуск безопасен.
migrate((app) => {
  const checker = require(`${__hooks}/work_answer_check_lib.js`);
  const attempts = app.findRecordsByFilter('attempts', 'remediation != null', '', 0);
  for (const attempt of attempts) {
    let r;
    try { r = JSON.parse(attempt.getString('remediation') || 'null'); } catch (_) { continue; }
    if (!r?.submitted_at || !r.answers || r.applied) continue;
    const rows = app.findRecordsByFilter('attempt_answers', 'attempt = {:id}', '', 0, 0, { id: attempt.id });
    const byTask = Object.fromEntries(rows.map(row => [row.getString('task'), row]));
    if (rows.length !== attempt.getInt('total') || Object.keys(byTask).length !== rows.length
      || Object.keys(r.answers).some(id => !byTask[id]) || !Number.isFinite(r.score)) {
      throw new Error('Неполный состав РНО: ' + attempt.id);
    }
    // У первых выпусков снимок может отсутствовать: создаём до любых правок.
    r.original_answers = r.original_answers || {};
    for (const row of rows) {
      const id = row.getString('task');
      if (!r.original_answers[id]) r.original_answers[id] = {
        answer_raw: row.getString('answer_raw'), is_correct: row.getBool('is_correct'),
      };
    }
    for (const id of Object.keys(r.answers)) {
      const row = byTask[id], retry = r.answers[id];
      row.set('answer_raw', retry.answer_raw);
      row.set('is_correct', retry.is_correct);
      const normalized = checker.normalizeAnswer(retry.answer_raw);
      row.set('answer_normalized', Number.isFinite(normalized) ? normalized : 0);
      app.save(row);
    }
    r.applied = true;
    attempt.set('score', r.score);
    attempt.set('remediation', r);
    app.save(attempt);
  }
}, () => {
  // Не восстанавливаем старые баллы: после перехода учитель мог их изменить.
});
