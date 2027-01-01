// Разбор ответа Гермеса в переписке: обезвреживание разметки и черновики работ.
// Без базы и сети — тест ege-tasks/src/__tests__/hermesChatText.test.js.

const OUR_LINK = /^https:\/\/(l|student|task-ege)\.oipav\.ru(\/|$)/;
const LEVELS = { база: 'base', базовый: 'base', профиль: 'profile', профильный: 'profile', школа: 'school', огэ: 'school' };
const MAX_DRAFTS = 3;
const MAX_VARIANTS = 6;
const MAX_TASKS = 40;

const cut = (value, max) => Array.from(String(value ?? '').trim()).slice(0, max).join('');

/**
 * 🚨 Картинка с чужого адреса загрузилась бы сама и могла бы унести в адресе данные
 * учеников: Гермес читает чужие тексты, и его могли об этом «попросить». Поэтому
 * картинок в ответе нет, а ссылки живые только на Lemma. Команды LaTeX с адресами —
 * тоже: KaTeX у нас с trust: true и загрузил бы \includegraphics или фон \htmlStyle.
 */
function safeText(source) {
  return String(source ?? '')
    .replace(/\\(?:includegraphics|href|url|html[a-z]*)/gi, ' ')
    .replace(/!+(?=\[)/g, '')
    .replace(/^ {0,3}\[[^\]\n]+\]:[^\n]*$/gm, '') // определения ссылок «[1]: адрес»
    .replace(/\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?[^)\n]*\)/g, (match, label, url) => (
      OUR_LINK.test(url) ? `[${label}](${url})` : `${label} (${url.replace(/^[a-z]+:\/*/i, '')})`))
    .replace(/<(https?:[^>\s]+)>/gi, '$1')
    .replace(/https?:\/\/[^\s)\]}>"'`]+/gi, url => (OUR_LINK.test(url) ? url : url.replace(/^https?:\/+/i, '')))
    .replace(/(^|[^\w/.])www\./gim, '$1');
}

/** Строки «поле: значение» одного блока → черновик или null. */
function parseDraft(body) {
  const draft = { title: '', grade: 0, level: '', variants: [] };
  for (const line of body.split('\n')) {
    const match = line.match(/^\s*([а-яё]+)(?:\s+\d+)?\s*:\s*(.*)$/i);
    if (!match) continue;
    const name = match[1].toLowerCase();
    const value = match[2].trim();
    if (name === 'название') draft.title = cut(value, 200);
    else if (name === 'класс') draft.grade = Math.min(11, Number((value.match(/\d+/) || [0])[0]));
    else if (name === 'уровень') draft.level = LEVELS[value.toLowerCase()] || '';
    else if ((name === 'вариант' || name === 'задачи') && draft.variants.length < MAX_VARIANTS) {
      const codes = [...new Set(value.toUpperCase().split(/[\s,;]+/).filter(code => /^[А-ЯЁA-Z][А-ЯЁA-Z\d.]{0,8}-\d{1,6}$/.test(code)))];
      if (codes.length) draft.variants.push(codes.slice(0, MAX_TASKS));
    }
  }
  return draft.variants.length ? draft : null;
}

/** Ответ модели → { text, drafts }: блоки ```работа вынимаются из текста. */
function parseReply(source) {
  const drafts = [];
  const text = String(source ?? '').replace(/\r/g, '').replace(/^[ \t]*```[ \t]*работа[ \t]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gim, (match, body) => {
    const draft = drafts.length < MAX_DRAFTS ? parseDraft(body) : null;
    if (draft) drafts.push(draft);
    return '';
  });
  return { text: safeText(text).replace(/\n{3,}/g, '\n\n').trim(), drafts };
}

/** Название переписки — начало первого вопроса. */
function chatTitle(text) {
  const line = String(text).replace(/\s+/g, ' ').trim();
  return Array.from(line).length > 60 ? `${cut(line, 59).replace(/[\s,.;:—–-]+$/, '')}…` : line;
}

module.exports = { safeText, parseReply, chatTitle, cut };
