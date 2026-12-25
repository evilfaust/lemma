// Забытый эфир стереочертежа: три часа без единого изменения комнаты — урок
// давно кончился, «в эфире» у учеников висеть не должно (в декабре 2026 комната
// простояла включённой двое суток). Часы — только серверные: на телефоне
// ученика они могут врать.
const STALE_MS = 3 * 60 * 60 * 1000;

/** Граница в формате дат PocketBase (пробел вместо T, иначе сравнение строк врёт). */
function cutoff(nowMs) {
  return new Date(nowMs - STALE_MS).toISOString().replace("T", " ");
}

/** Выключить протухшие эфиры; комната и чертёж остаются. */
function closeStale(app, nowMs) {
  const rooms = app.findRecordsByFilter("stereo_rooms", "live = true && updated < {:cut}", "updated", 100, 0, { cut: cutoff(nowMs) });
  let closed = 0;
  for (const room of rooms) {
    room.set("live", false);
    app.save(room);
    closed += 1;
  }
  return closed;
}

module.exports = { STALE_MS, cutoff, closeStale };
