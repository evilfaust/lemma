# Система авторизации (v3.9.29+)

Документ описывает архитектуру авторизации учителей в Lemma.
Кратко — в корневом `CLAUDE.md` → раздел `Authorization`.

## Архитектура

### Роли

| Роль | Что может |
|------|-----------|
| **superadmin** | Всё. Управление пользователями, журнал действий, все секции автоматически. |
| **editor** | Создавать/редактировать/удалять контент в доступных секциях. |
| **viewer** | Просматривать, использовать генераторы, печатать, экспортировать в PDF. Не может создавать/удалять. |

### Секции (`ALL_SECTIONS`)

Определены в `ege-tasks/src/contexts/AuthContext.jsx`:

| Ключ | Что входит |
|------|-----------|
| `tasks` | Все задачи + Аналитика |
| `worksheets` | Рабочие листы (генератор, ЕГЭ, контрольные, тесты A/B/C/D) |
| `gamification` | QR, пиксель-арт, шифровки, маршруты, марафон, кроссворд |
| `works` | Мои работы + Редактор работ |
| `students` | Прогресс, тепловая карта, достижения |
| `geometry` | Геометрия (задачи, темы) |
| `tdf` | ТДФ + карточки + формулы |
| `trig` | Тригонометрические генераторы |
| `arith` | Устный счёт |
| `theory` | Теория |
| `lab` | Лаборатория (Excalidraw; эксперимент «Метод интервалов» — editor+) |
| `import` | Импорт задач (только editor+) |
| `admin` | Управление пользователями (только superadmin) |

Если у editor/viewer нет ключа секции в `allowed_sections` — соответствующие пункты меню скрыты. superadmin видит всё автоматически.

### Уровни защиты

```
┌─────────────────────────────────────────────────────────┐
│ Уровень 1: ProtectedRoute (App.jsx)                     │
│  • Не залогинен → /login                                │
│  • requireSuperAdmin → /app/tasks если не superadmin    │
│  • requireEdit → /app/tasks если viewer                 │
│  • requireSection → /app/tasks если нет секции          │
├─────────────────────────────────────────────────────────┤
│ Уровень 2: Фильтрация меню (AppLayout)                  │
│  • section: '...' → скрыто если !hasSection(...)        │
│  • editOnly: true → скрыто если !canEdit                │
│  • Группа без видимых детей → группа скрыта             │
├─────────────────────────────────────────────────────────┤
│ Уровень 3: Скрытие кнопок (компоненты)                  │
│  • {canEdit && <Button>...} вокруг create/edit          │
│  • {canDelete && <Button danger>...} вокруг delete      │
├─────────────────────────────────────────────────────────┤
│ Уровень 4: PocketBase rules                             │
│  • teachers/audit_log — защищены rule'ами               │
│  • students и персональные данные — закрыты (v3.9.120)  │
│  • tasks/works и прочий контент — читаются анонимно     │
└─────────────────────────────────────────────────────────┘
```

**Состояние уровня 4 (проверено 23.08.2026 запросом к проду):**

- `students` — закрыты, анонимный запрос возвращает пустой список (мультиучительство, этап 4).
- `tasks`, `works` и остальной контент — **читаются анонимно**: `GET /api/collections/tasks/records`
  отдаёт записи без токена. Для контента это сознательная договорённость приватной платформы,
  но помнить об этом надо: viewer может через DevTools получить то, что UI ему не показывает.
- Правила ~35 коллекций переписаны миграцией `1783300000_multiteacher_rules.js` (down = снапшот).

## Мультиучительство (v3.9.117–120, в проде с 03.07.2026)

Данные учителей изолированы друг от друга — авторизация теперь не только про роли,
но и про владельца.

- **`owner`** (relation → `teachers`) добавлен в 15 коллекций миграцией `1783100000`,
  существующим записям проставлен владелец.
- Фронтенд: `withOwner()` проставляет владельца при создании, `andOwner()` подмешивает
  фильтр в списки (`shared/services/pb/client.js`). Superadmin видит всё.
- Ученики привязываются к учителю при добавлении в группу (claim); аналитика скоупится
  по `student.owner`. Этап 5 — передача учеников между учителями и массовое создание
  ученических аккаунтов в карточке группы.
- **`ai_enabled`** (миграция `1783200000`) — тумблер «ИИ» в `UserManager`. Гейтит
  LLM-кнопки в UI (`useAuth().aiEnabled`) и запросы к backend helper: `/latex-fix`
  и `/scan-blank` возвращают 401 без токена учителя (env `REQUIRE_TEACHER_AI_AUTH=1`).

## Коллекции PocketBase

### `teachers` (auth)

```
{
  id, username (unique, login identity), password (min 8),
  email (system, не используется), name,
  role: "superadmin" | "editor" | "viewer",
  allowed_sections: json[],
  created, updated
}
```

**Rules:**
- listRule: `@request.auth.collectionName = "teachers" && @request.auth.role = "superadmin"`
- viewRule: `... && (id = @request.auth.id || @request.auth.role = "superadmin")`
- createRule: только superadmin
- updateRule: superadmin или сам учитель
- deleteRule: только superadmin

Самостоятельная регистрация невозможна (createRule требует superadmin).

### `audit_log` (base)

```
{
  id, teacher_id (text), teacher_name (text),
  action: "create" | "update" | "delete",
  collection_name (text), record_id (text),
  record_summary (text, max 500),
  created
}
```

**Rules:**
- list/view: только superadmin
- create: любой залогиненный учитель
- update/delete: запрещены (иммутабельный лог)

**Зачем `teacher_id` как text, не relation:** при удалении учителя лог его действий сохраняется.

## Frontend: основные точки

| Файл | Назначение |
|------|-----------|
| `src/contexts/AuthContext.jsx` | Provider + `useAuth()` |
| `src/components/auth/LoginPage.jsx` | Форма входа |
| `src/components/auth/ProtectedRoute.jsx` | Защита маршрутов |
| `src/components/auth/UserMenu.jsx` | Блок пользователя в шапке |
| `src/components/auth/UserManager.jsx` | CRUD учителей |
| `src/components/auth/AuditLogPage.jsx` | Журнал действий |
| `src/components/auth/CanEdit.jsx` | `<CanEdit>` / `<CanDelete>` / `<SuperAdminOnly>` |
| `src/shared/services/pocketbase.js` | `_logAudit()`, `getAuditLog`, `createTeacher`, etc. |

## Первый администратор

После применения миграций войдите в панель PocketBase под суперпользователем
и создайте запись в коллекции `teachers`. Укажите имя пользователя, задайте
уникальный пароль и выберите роль `superadmin`. Для входа в учительский
интерфейс используйте эту запись.

## Правила для будущих фич

1. Новый пункт меню → обязательно `section`, при необходимости `editOnly: true`
2. Новый редактор → роут под `<ProtectedRoute requireEdit />`
3. Новый мутирующий API-метод → `_logAudit('action', 'collection', id, summary)` после успеха
4. Новая кнопка create/edit/delete → `{canEdit && ...}` или `<CanEdit>`
5. Новая секция → добавить в `ALL_SECTIONS` (AuthContext) + `SECTION_LABELS` (UserManager)
