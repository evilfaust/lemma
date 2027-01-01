# Поручения Lemma для Гермеса

Кнопка «Поручить Гермесу» в результатах работы кладёт поручение в `hermes_jobs`; `lemma_jobs.py` забирает его,
один раз спрашивает Гермеса и возвращает черновик. Вид поручения один — `remediation` (работа над ошибками).

- Наружу ничего не открыто: скрипт сам обращается к Lemma раз в 15 секунд. Нет поручений — модель не запускается.
- Гермес работает в профиле `lemma` с пустым списком наборов: ни терминала, ни файлов, ни сети. Тексты задач — чужие,
  поэтому инструменты не включать. Проверка: в `state.db` профиля у последней сессии `"tools": []`.
- Запрос выполняет уже работающий бот (`hermes-telegram` обслуживает все профили). При первом поручении после
  перезапуска его память растёт (01.01.2027 — до 570 МБ при пределе 950), дальше почти не меняется.
- В запросе нет имён учеников, названия работы и папки. Пожелание учителя уходит как написано.
- Кнопку видит только учитель из `LEMMA_HERMES_TRAINING_OWNER`.

## Установка

Сервер: `pb_migrations/1797100000_hermes_jobs.js`, `pb_hooks/hermes_jobs.pb.js`, `pb_hooks/hermes_jobs_lib.js`, перезапуск.

Компьютер Гермеса:

1. `hermes profile create lemma --no-skills --no-alias`, затем `profile.config.yaml` → `~/.hermes/profiles/lemma/config.yaml`.
   `.env` профиля опустошить: Гермес копирует туда ключи, поручениям они не нужны.
2. `lemma_jobs.py` → `~/.hermes/lemma-jobs/`, `lemma-jobs.service` → `~/.config/systemd/user/`.
3. `systemctl --user daemon-reload && systemctl --user enable --now lemma-jobs`.

Ключ — прежний `~/.config/hermes/lemma-training.key`. Журнал: `journalctl --user -u lemma-jobs`.
Выключить: `systemctl --user disable --now lemma-jobs` — поручения останутся в очереди.

Тест всего пути: `POCKETBASE_BIN=… node pocketbase/tests/hermes-jobs.integration.mjs`.
