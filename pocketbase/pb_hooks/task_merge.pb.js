/// <reference path="../pb_data/types.d.ts" />

/**
 * POST /api/tasks/merge — слияние дублей задач банка.
 *
 * Body: {
 *   groups: [{ winner: id, losers: [id…], force?: bool }],  // до 50 групп
 *   dryRun?: bool,   // всё выполнить и откатить: точный отчёт без изменений
 *   batch?: string   // метка партии для журнала (например «2026-12-15 auto»)
 * }
 * Ответ: { ok, dryRun, results: [{ winner, losers, ok, code?, error?, details?,
 *          moved?, filled?, movedImages? }], ms }
 *
 * Каждая группа — своя транзакция: ошибка одной группы (две копии в одном
 * варианте, картинка копии нужна снимку теста…) откатывает только её.
 * Логика — task_merge_lib.js (тест ege-tasks/src/__tests__/taskMerge.test.js),
 * журнал — коллекция task_merges (снимок удалённой записи), audit_log — по
 * строке на удалённую копию.
 *
 * Только superadmin (или superuser). 🚨 Обработчик не видит переменных внешней
 * области файла — всё объявлено внутри.
 */
routerAdd("POST", "/api/tasks/merge", (c) => {
  const lib = require(`${__hooks}/task_merge_lib.js`);
  const started = Date.now();
  const MAX_GROUPS = 50;
  const DRY = "__task_merge_dry_run__";

  const adapter = (app) => ({
    rows: (sql, params) => {
      const row = new DynamicModel({ data: "" });
      app.db().newQuery(sql).bind(params || {}).one(row);
      return JSON.parse(row.data || "[]");
    },
    run: (sql, params) => { app.db().newQuery(sql).bind(params || {}).execute(); },
  });

  const info = c.requestInfo();
  const auth = info.auth;
  if (!auth) return c.json(401, { error: "Требуется вход учителя" });
  const isSuperuser = auth.collection().name === "_superusers";
  if (!isSuperuser && !(auth.collection().name === "teachers" && auth.getString("role") === "superadmin")) {
    return c.json(403, { error: "Сливать задачи может только superadmin" });
  }
  const actorId = auth.id;
  const actorName = isSuperuser ? "superuser" : (auth.getString("name") || auth.getString("username") || "?");

  const body = info.body || {};
  const groups = Array.isArray(body.groups) ? body.groups : [];
  const dryRun = body.dryRun === true;
  const batch = String(body.batch || "").slice(0, 100);
  if (!groups.length) return c.json(400, { error: "Пустой список групп" });
  if (groups.length > MAX_GROUPS) return c.json(400, { error: "Не больше " + MAX_GROUPS + " групп за раз" });

  let schema;
  try {
    schema = lib.schemaFrom(adapter($app).rows(
      "SELECT json_group_array(json_object('id', id, 'name', name, 'type', type, 'fields', fields)) AS data FROM _collections"
    ));
  } catch (err) {
    return c.json(500, { error: "Не удалось прочитать схему: " + String(err) });
  }

  const results = [];
  for (const g of groups) {
    const winner = String((g && g.winner) || "");
    const losers = Array.isArray(g && g.losers) ? g.losers.map(String) : [];
    let res = null;
    let failure = null;
    try {
      $app.runInTransaction((tx) => {
        try {
          res = lib.mergeGroup(adapter(tx), {
            winner: winner, losers: losers, schema: schema, force: g.force === true,
            now: new DateTime().string(),
          });
          if (dryRun) throw new Error(DRY);

          const journalCol = tx.findCollectionByNameOrId("task_merges");
          const auditCol = tx.findCollectionByNameOrId("audit_log");
          for (const j of res.journal) {
            const rec = new Record(journalCol);
            rec.set("winner", j.winner);
            rec.set("loser", j.loser);
            rec.set("loser_code", j.loser_code);
            rec.set("snapshot", j.snapshot);
            rec.set("moved", res.moved);
            rec.set("batch", batch);
            rec.set("merged_by", actorId);
            tx.save(rec);

            const audit = new Record(auditCol);
            audit.set("teacher_id", actorId);
            audit.set("teacher_name", actorName);
            audit.set("action", "delete");
            audit.set("collection_name", "tasks");
            audit.set("record_id", j.loser);
            audit.set("record_summary", ("слияние дублей: " + (j.loser_code || j.loser) + " → "
              + (res.winnerCode || res.winner) + " (" + res.winner + ")").slice(0, 500));
            tx.save(audit);
          }
          for (const id of res.losers) tx.delete(tx.findRecordById("tasks", id));
        } catch (inner) {
          // Ошибка теряет свои поля, проходя через Go, — запоминаем её здесь.
          failure = inner;
          throw inner;
        }
      });
      results.push({ winner: winner, losers: losers, ok: true, moved: res.moved, filled: res.filled, movedImages: res.movedImages });
    } catch (err) {
      if (failure && failure.message === DRY && res) {
        results.push({ winner: winner, losers: losers, ok: true, dryRun: true, moved: res.moved, filled: res.filled, movedImages: res.movedImages });
      } else {
        const e = failure || err;
        results.push({ winner: winner, losers: losers, ok: false, code: e.mergeCode || "error",
          error: String((e && e.message) || e), details: e.details || null });
      }
    }
  }

  return c.json(200, {
    ok: results.every((r) => r.ok),
    dryRun: dryRun,
    merged: dryRun ? 0 : results.filter((r) => r.ok).reduce((n, r) => n + r.losers.length, 0),
    results: results,
    ms: Date.now() - started,
  });
});
