/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const students = app.findCollectionByNameOrId("students");
  const image = {
    type: "file",
    maxSelect: 1,
    maxSize: 2 * 1024 * 1024,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    protected: true,
  };
  students.fields.add(new Field({ ...image, name: "avatar", thumbs: ["192x192"] }));
  students.fields.add(new Field({ ...image, name: "avatar_badge_image", thumbs: ["96x0"] }));
  students.fields.add(new Field({
    name: "avatar_badge",
    type: "select",
    maxSelect: 1,
    values: ["crown", "star", "medal", "fire", "rocket", "sparkles"],
  }));
  app.save(students);
}, (app) => {
  const students = app.findCollectionByNameOrId("students");
  for (const name of ["avatar", "avatar_badge_image", "avatar_badge"]) {
    students.fields.removeByName(name);
  }
  app.save(students);
});
