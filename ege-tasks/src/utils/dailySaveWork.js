/**
 * «Сохранить как работу» для домашнего теста (этап 5 DAILY_TESTS_REDESIGN.md).
 * Чистые правила окна: id новой работы, папки, подписи. Саму работу пишет сервер.
 */

export const DAILY_WORK_FOLDER = 'Домашние тесты';
export const FOLDER_MAX = 100;

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** id работы создаёт окно: повтор запроса после сбоя сети не плодит вторую работу. */
export function newWorkId(random = Math.random) {
  let id = '';
  for (let i = 0; i < 15; i += 1) id += ALPHABET[Math.floor(random() * ALPHABET.length) % ALPHABET.length];
  return id;
}

/** Верхние папки «Моих работ» для подсказки, по алфавиту; папка ЕДТ — первой. */
export function workFolderOptions(works = []) {
  const names = new Set();
  for (const work of works) {
    const name = typeof work?.folder === 'string' ? work.folder.trim() : '';
    if (name) names.add(name);
  }
  names.delete(DAILY_WORK_FOLDER);
  return [DAILY_WORK_FOLDER, ...[...names].sort((a, b) => a.localeCompare(b, 'ru'))];
}

export function normalizeFolder(value) {
  return String(value ?? '').trim();
}

export function folderError(value) {
  return Array.from(normalizeFolder(value)).length > FOLDER_MAX ? `Название папки — до ${FOLDER_MAX} символов` : '';
}

/** Сколько заданий войдёт в работу при выбранном режиме карточек. */
export function saveWorkSummary(preview, withCards) {
  if (!preview) return '';
  const { tasks = 0, cards = 0, variants = 1 } = preview;
  const per = variants > 1 ? ` · вариантов: ${variants}` : '';
  if (!cards) return `Все задания из банка задач${per}`;
  return withCards
    ? `Задания банка и ${cards} нов. карточ${cards === 1 ? 'ка' : 'ки'} банка${per}`
    : `${tasks - cards} из ${tasks} заданий: задания генераторов не войдут${per}`;
}
