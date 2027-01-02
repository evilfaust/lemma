/**
 * Чистая логика хука student_names.pb.js (аудит 02.01.2027): убрать имена
 * учеников из названия работы, которое читают без входа учителя.
 *
 * CommonJS — так его подключает JSVM PocketBase. Тесты —
 * ege-tasks/src/__tests__/studentNames.test.js (через createRequire).
 */

const WORD = /[A-Za-zА-Яа-яЁё]+(?:-[A-Za-zА-Яа-яЁё]+)*/g;
const CAPITAL = /^[A-ZА-ЯЁ]/;
const PERSONAL = /^(Личная работа) · [^·]+(?: · ([\s\S]+))?$/;

function norm(word) {
  return word.toLowerCase().replace(/ё/g, 'е');
}

/** Список имён («Фамилия Имя») → словари: по чему узнаём и что снимаем рядом. */
function buildIndex(names) {
  const main = {};
  const any = {};
  for (const name of names) {
    const words = (String(name || '').match(WORD) || []).map(norm).filter((w) => w.length > 2);
    if (!words.length) continue;
    main[words[0]] = true;
    for (const w of words) any[w] = true;
  }
  return { main, any };
}

/**
 * Название без имён. Узнаём по фамилии (первому слову имени в списке) с большой
 * буквы; вместе с ней уходят соседние слова имени. «Устный счёт от Иванова» —
 * подпись автора, которую учитель поставил для учеников, — остаётся.
 */
function redactNames(title, index) {
  const text = String(title || '');
  const personal = PERSONAL.exec(text);
  if (personal) return personal[2] || personal[1];

  const words = [];
  let m;
  WORD.lastIndex = 0;
  while ((m = WORD.exec(text))) {
    words.push({ text: m[0], key: norm(m[0]), from: m.index, to: m.index + m[0].length, capital: CAPITAL.test(m[0]) });
  }
  const near = (a, b) => a && b && /^\s+$/.test(text.slice(a.to, b.from));
  const named = (w) => w && w.capital && index.any[w.key] === true;
  words.forEach((w, i) => {
    if (!w.capital || index.main[w.key] !== true) return;
    let a = i;
    let b = i;
    while (near(words[a - 1], words[a]) && named(words[a - 1])) a -= 1;
    while (near(words[b], words[b + 1]) && named(words[b + 1])) b += 1;
    // Часть названия, где кроме имени ничего нет: «— Некрасова Софья».
    let l = a;
    let r = b;
    while (near(words[l - 1], words[l]) && words[l - 1].capital) l -= 1;
    while (near(words[r], words[r + 1]) && words[r + 1].capital) r += 1;
    const before = text.slice(0, words[l].from);
    const after = text.slice(words[r].to);
    if (r - l < 3 && /(^|[·—–(,]\s*)$/.test(before) && /^\s*($|[·—–),])/.test(after)) { a = l; b = r; }
    const prev = words[a - 1];
    if (prev && prev.key === 'от' && near(prev, words[a])) return;
    for (let k = a; k <= b; k += 1) words[k].cut = true;
  });
  if (!words.some((w) => w.cut)) return text;

  // «Иванов и Полина 11 марта» — вместе с именем уходит и второе, через «и».
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (w.key !== 'и' || !words[i - 1] || !words[i - 1].cut || !near(words[i - 1], w)) return;
    if (!near(w, next) || !next.capital) return;
    w.cut = true;
    next.cut = true;
  });
  let out = '';
  let pos = 0;
  for (const w of words) {
    if (!w.cut) continue;
    out += text.slice(pos, w.from);
    pos = w.to;
  }
  out = (out + text.slice(pos))
    .replace(/\([\s,.]*\)/g, ' ')
    .replace(/(\s[·—–-])(?:\s+[·—–-])+(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.:;)])/g, '$1')
    .replace(/^[\s·—–,.:;-]+|[\s·—–,:;-]+$/g, '');
  return out || 'Работа';
}

module.exports = { buildIndex, redactNames };
