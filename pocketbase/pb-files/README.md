# pb-files — файловое хранилище учителя

Отдельный экземпляр PocketBase для библиотеки материалов учителя.

## Создание коллекций

Запустите скрипты из этого каталога, указав URL своего экземпляра
PocketBase и данные его суперпользователя.

```bash
PB_URL=http://127.0.0.1:8090 SU_EMAIL="$PB_ADMIN_EMAIL" SU_PASS="$PB_ADMIN_PASSWORD" ./bootstrap-materials.sh
PB_URL=http://127.0.0.1:8090 SU_EMAIL="$PB_ADMIN_EMAIL" SU_PASS="$PB_ADMIN_PASSWORD" USER_EMAIL="$PB_FILES_USER_EMAIL" ./bootstrap-users-auth.sh
PB_URL=http://127.0.0.1:8090 SU_EMAIL="$PB_ADMIN_EMAIL" SU_PASS="$PB_ADMIN_PASSWORD" ./bootstrap-folders.sh
```

- **`materials`** (base) — файлы: `title, file (≤500MB), original_name, category
  (textbook|worksheet|generated|methodical|reference|other), subject, tags, size,
  mime, lesson_ids, note_ids, description, folder→folders (опц.)`. Read публичный,
  write — логин `users`.
- **`folders`** (base, v3.9.72, `bootstrap-folders.sh`) — иерархия папок Библиотеки:
  `name, parent→folders (self-relation, опц.)`. Явный id коллекции `pbcfilesfolders`.
  Read публичный, write — логин `users`. Удаление папки: PB вычищает ссылки →
  подпапки и файлы оказываются в корне. Фронт работает и БЕЗ этой коллекции
  (listFolders → 404 → null → UI прячет папки).
- **`users`** (auth) — логин фронта (identity=email, токен 60 дней). Запись в
  `materials` закрыта под него. Управление юзерами — только суперюзер.

## Фронт

Клиент `ege-tasks/src/shared/services/pb/filesClient.js` (`pbFiles`, env
`VITE_PB_FILES_URL`). Раздел «Библиотека» — `components/workspace/MaterialsLibrary.jsx`.
Прикрепление к урокам/заметкам — `MaterialPickerModal.jsx` (пишет в
`lessons.materials` / `teacher_notes.links` как `{type:'material', id, title, url}`).
