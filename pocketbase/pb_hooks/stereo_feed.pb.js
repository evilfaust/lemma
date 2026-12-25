/// <reference path="../pb_data/types.d.ts" />

/**
 * Эфир и чертежи в личном кабинете ученика (v3.9.283).
 *
 *   GET /api/stereo/my  →  { rooms: [{ code, title, updated }],
 *                            scenes: [{ id, title, note, kind, updated }],
 *                            works: [{ id, title, class, updated }],
 *                            shows: [{ id, title, class, updated }],
 *                            manualSets: [{ id }] }
 *
 * rooms  — эфиры, которые идут СЕЙЧАС (live = true) и адресованы классам ученика;
 * scenes — открытые пособия (public = true), отмеченные классами ученика;
 * works  — открытые геометрические работы (geometry_works.public, v3.9.284),
 *          отмеченные классами ученика; открываются по /w/<id> (только условия).
 * shows  — обычные работы в режиме показа условий (works.show_open, v3.9.306),
 *          отмеченные классами ученика (works.show_groups); открываются по
 *          /r/<id> — только условия, без выдачи и ответов.
 *
 * Почему хук, а не правила коллекций: классы ученика надо собрать из
 * group_memberships, а их ученик читать не может (там заметки учителя).
 * Классы ученика = указатель students.teaching_group
 *                + членства active / transferred (переведённый с классом на
 *                  новый год видит адресованное прошлогоднему классу — п. 14
 *                  CLAUDE.md; ушедший из класса — уже нет)
 *                + курсы (course_members, active != false).
 * Журнал шагов (scene) не отдаётся: пособие ученик открывает по /s/<id>,
 * эфир — по /b/<код>; обе ссылки и без кабинета открыты всем.
 *
 * ВАЖНО: обработчики хуков не видят переменные внешней области файла.
 */

routerAdd("GET", "/api/stereo/my", (c) => {
  const auth = c.requestInfo().auth;
  if (!auth || auth.collection().name !== "students") {
    return c.json(401, { error: "Нужен вход ученика" });
  }
  const sid = auth.id;
  const manualSetsLib = require(`${__hooks}/stereo_manual_sets_lib.js`);
  const ids = manualSetsLib.studentGroups($app, auth);
  const manualSets = manualSetsLib.assignedManualSets($app, sid, ids).map((r) => ({ id: r.id }));
  if (!ids.length) return c.json(200, { rooms: [], scenes: [], works: [], shows: [], tests: [], manualSets });

  // Мульти-relation — только через .id: `groups ?= x` в PB 0.36 молча пуст.
  const params = {};
  ids.forEach((id, i) => { params["g" + i] = id; });
  const anyOf = (field) => ids.map((id, i) => field + ".id ?= {:g" + i + "}").join(" || ");

  const find = (collection, filter, sort, limit, field) => {
    try {
      return $app.findRecordsByFilter(collection, filter + " && (" + anyOf(field || "groups") + ")", sort, limit, 0, params);
    } catch (err) {
      console.warn("[stereo-feed] " + collection + ": " + String(err));
      return [];
    }
  };

  // Забытый эфир гасит stereo_live.pb.js раз в 10 минут; до этого в кабинет не отдаём.
  params.cut = require(`${__hooks}/stereo_live_lib.js`).cutoff(Date.now());
  const rooms = [];
  for (const r of find("stereo_rooms", "live = true && updated >= {:cut}", "-updated", 20)) {
    rooms.push({ code: r.getString("code"), title: r.getString("title"), updated: r.getString("updated") });
  }
  const scenes = [];
  for (const r of find("stereo_scenes", "public = true", "-updated", 300)) {
    scenes.push({
      id: r.id,
      title: r.getString("title"),
      note: r.getString("note"),
      kind: r.getString("kind"),
      updated: r.getString("updated"),
    });
  }
  const works = [];
  for (const r of find("geometry_works", "public = true", "-updated", 100)) {
    works.push({
      id: r.id,
      title: r.getString("title"),
      class: r.getInt("class") || null,
      updated: r.getString("updated"),
    });
  }
  const shows = [];
  for (const r of find("works", "show_open = true", "-updated", 100, "show_groups")) {
    shows.push({
      id: r.id,
      title: r.getString("title"),
      class: r.getInt("class") || null,
      updated: r.getString("updated"),
    });
  }
  const tests = require(`${__hooks}/group_tests_lib.js`).assignedTests($app, ids, sid);
  return c.json(200, { rooms: rooms, scenes: scenes, works: works, shows: shows, tests: tests, manualSets });
});
