/// <reference path="../pb_data/types.d.ts" />

/**
 * Забытый эфир выключается сам: каждые 10 минут гасим комнаты stereo_rooms,
 * которые не менялись три часа (правило — stereo_live_lib.js). Ученический
 * экран узнаёт об этом опросом, учитель — из ответа на следующую правку.
 *
 * ВАЖНО: обработчики хуков не видят переменные внешней области файла.
 */
cronAdd("stereo_live_close", "*/10 * * * *", () => {
  try {
    const closed = require(`${__hooks}/stereo_live_lib.js`).closeStale($app, Date.now());
    if (closed) console.log("[stereo-live] выключено забытых эфиров: " + closed);
  } catch (err) {
    console.warn("[stereo-live] " + String(err));
  }
});
