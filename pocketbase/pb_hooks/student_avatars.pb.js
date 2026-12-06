/// <reference path="../pb_data/types.d.ts" />

onRecordCreateRequest((e) => {
  if (e.record.getUnsavedFiles("avatar")?.length) {
    throw new ForbiddenError("Аватар загружается после входа в кабинет.");
  }
  if (e.record.getString("avatar_badge") || e.record.getUnsavedFiles("avatar_badge_image")?.length) {
    throw new ForbiddenError("Значок назначается учителем после создания ученика.");
  }
  e.next();
}, "students");

onRecordUpdate((e) => {
  // PocketBase сохраняет запись целиком. Подхватываем параллельные изменения
  // фотографий и значков в той же транзакции, где пишем новую запись.
  const app = e.app;
  const record = e.record;
  const original = record.original();
  const unchanged = (field) => record.getString(field) === original.getString(field)
    && !record.getUnsavedFiles(field)?.length;
  app.runInTransaction((tx) => {
    const latest = tx.findRecordById("students", record.id);
    if (unchanged("avatar")) record.set("avatar", latest.get("avatar"));
    if (unchanged("avatar_badge") && unchanged("avatar_badge_image")) {
      record.set("avatar_badge", latest.get("avatar_badge"));
      record.set("avatar_badge_image", latest.get("avatar_badge_image"));
    }
    e.app = tx;
    try {
      e.next();
    } finally {
      e.app = app;
    }
  });
}, "students");

onRecordUpdateRequest((e) => {
  // У несохранённой загрузки имя ещё не попало в значение поля.
  const original = e.record.original();
  const badge = e.record.getString("avatar_badge");
  const image = e.record.getString("avatar_badge_image");
  const uploaded = e.record.getUnsavedFiles("avatar_badge_image")?.length;
  const changed = badge !== original.getString("avatar_badge")
    || image !== original.getString("avatar_badge_image") || uploaded;

  if (changed) {
    const role = e.auth?.getString("role");
    const canAssign = e.hasSuperuserAuth()
      || (e.auth?.collection().name === "teachers" && (role === "editor" || role === "superadmin"));
    // Право учителя менять конкретного ученика проверяет updateRule коллекции.
    if (!canAssign) throw new ForbiddenError("Значок может изменить только учитель.");
    if (badge && (image || uploaded)) throw new BadRequestError("Выберите один значок для аватара.");
  }
  e.next();
}, "students");
