/**
 * Проверка краткого ответа ученика — ОДНО правило для обычных тестов,
 * РНО и домашних тестов (ЕДТ), v3.9.536.
 *
 * Блок между метками answer-core дословно скопирован в
 * pocketbase/pb_hooks/work_answer_check_lib.js (сервер: РНО и ЕДТ).
 * Совпадение текста и поведения сверяет __tests__/answerCheckerShared.test.js.
 * Правишь правило — правь обе копии.
 *
 * Правила:
 * - число — только целиком числовая строка: «12xyz» и «5 см» неверны;
 * - запятая или точка; типографский минус (−, –, —); «3.» и «1,5.» — как число;
 * - разряды через пробел: «1 000», «12 345,5»;
 * - дроби: 1/2, 2 1/3, \frac{1}{2}, 2\dfrac{1}{3}; LaTeX-обёртка $…$, {,}, «x = 5»;
 * - буква единственного пункта не мешает: «б) 60.» = «60»;
 * - сравнение по значению с допуском 1e-6: 0,5 = 1/2;
 * - эталон с ведущим нулём («0412») или задание «последовательность цифр»
 *   (options.sequence) — строго посимвольно, пробелы не учитываются;
 * - промежутки и несколько чисел — по смыслу: «[2;+∞)» = «[2; беск)» = «x ≥ 2»,
 *   «-1; 0» = «0; -1» у уравнений (answerSet);
 * - прочий нечисловой ответ — как текст без учёта регистра, ё = е;
 * - альтернативы эталона через «|».
 *
 * Тренировки из генераторов проверяются отдельно, по точному значению
 * (utils/drillAnswer.js: корни, π, «нет корней»); на общих числовых случаях
 * их результат сверяет тот же тест.
 */

// <answer-core>
const ANSWER_DASHES = /[−‒–—﹣－]/g;
const ANSWER_SPACES = /[\s    ]+/g;
const ANSWER_NUM = '\\d+(?:[.,]\\d+)?';
const ANSWER_DECIMAL = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
const ANSWER_FRACTION = new RegExp(`^([+-]?)(${ANSWER_NUM})/([+-]?${ANSWER_NUM})$`);
const ANSWER_MIXED = /^([+-]?)(\d+) (\d+)\/(\d+)$/;
const ANSWER_TEX_FRAC = new RegExp(`^([+-]?)(\\d+)?\\\\[dt]?frac\\{([+-]?${ANSWER_NUM})\\}\\{([+-]?${ANSWER_NUM})\\}$`);
// «б) 60»: у задач второй части эталон записан с буквой пункта. Убираем её, только
// если пункт один: «а) да; б) нет» остаётся как есть.
const ANSWER_ITEM = /^[абвгabc]\) *(?=[^ ])(?!.*[абвгabc]\))/i;

/** Убирает оформление ответа: букву единственного пункта, $…$, «x =», {,}, LaTeX-пробелы, разные минусы и пробелы. */
function cleanAnswer(raw) {
  return String(raw ?? '')
    .replace(ANSWER_SPACES, ' ').trim()
    .replace(ANSWER_ITEM, '')
    .replace(/^\$+|\$+$/g, '').trim()
    .replace(/^[a-zA-Zху]\s*=\s*/, '')
    .replace(/\{,\}/g, ',')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(ANSWER_DASHES, '-')
    .replace(ANSWER_SPACES, ' ').trim();
}

function answerNumber(text) {
  return Number(String(text).replace(',', '.'));
}

/**
 * Числовое значение ответа; NaN — ответ не число (или не только число).
 * @param {string} raw
 * @returns {number}
 */
function normalizeAnswer(raw) {
  let s = cleanAnswer(raw);
  if (!s) return NaN;
  const mixed = ANSWER_MIXED.exec(s);
  if (mixed) {
    if (Number(mixed[4]) === 0) return NaN;
    const value = Number(mixed[2]) + Number(mixed[3]) / Number(mixed[4]);
    return mixed[1] === '-' ? -value : value;
  }
  s = s.replace(/(\d) (?=\d{3}(?:\D|$))/g, '$1')
    .replace(/ *([+\-/{}]) */g, '$1')
    .replace(/(\d)\.$/, '$1');
  const tex = ANSWER_TEX_FRAC.exec(s);
  if (tex) {
    const den = answerNumber(tex[4]);
    if (den === 0) return NaN;
    const value = (tex[2] ? Number(tex[2]) : 0) + answerNumber(tex[3]) / den;
    return tex[1] === '-' ? -value : value;
  }
  const fraction = ANSWER_FRACTION.exec(s);
  if (fraction) {
    const den = answerNumber(fraction[3]);
    if (den === 0) return NaN;
    const value = answerNumber(fraction[2]) / den;
    return fraction[1] === '-' ? -value : value;
  }
  return ANSWER_DECIMAL.test(s) ? answerNumber(s) : NaN;
}

function answerText(raw) {
  return cleanAnswer(raw).toLowerCase().replace(/ё/g, 'е').replace(/\.$/, '');
}

// Что записывают в ответ — по условию задачи. Соответствие: таблица «А | Б | В»
// или слова о ней; выбор: «номера верных утверждений», «один набор номеров».
const ANSWER_MATCH = /соответствующ[а-яё]+ +буквам|каждой +букв|установите +соответстви|ставьте +в +соответствие|в +первом +перечне +соответству|\|[ *$]*[аa][ *$)]*\|[ *$]*[бb][ *$)]*\|[ *$]*[вbc][ *$)]*\|/i;
const ANSWER_SEQUENCE = /последовательност[ьи].{0,30}цифр|набор.{0,20}цифр/i;
const ANSWER_SET = /набор +(?:номеров|маршрутов)|выберите +(?:все +)?(?:верные +)?утверждения|(?:укажите|запишите|выпишите|перечислите|выберите)[^.!?]{0,40} номера|номера +(?:всех +)?(?:выбранн|верн|правильн)/i;

/**
 * Вид ответа: 'match' — цифры под буквами, 'set' — номера в любом порядке,
 * 'sequence' — цифры в заданном порядке, 'number' — число или текст.
 */
function answerFormat(statement) {
  const text = String(statement ?? '').replace(ANSWER_SPACES, ' ');
  if (ANSWER_MATCH.test(text)) return 'match';
  if (ANSWER_SEQUENCE.test(text)) return 'sequence';
  return ANSWER_SET.test(text) ? 'set' : 'number';
}

// Порядок корней не важен, если о нём не спросили.
const ANSWER_ROOTS = /уравнени|корн|при +(?:каких|всех)/i;

const ANSWER_LETTERS = ['аa', 'бb', 'вbc', 'гcd', 'дde', 'еef'];

/** «2, 4, 3, 1», «2-4-3-1», «А2 Б4 В3 Г1», «1 и 3» → одни цифры; '' — записано что-то ещё. */
function answerDigits(raw) {
  let text = cleanAnswer(raw).toLowerCase().replace(/[ ,;.:()|/и]+/g, '');
  if (/^-|-$|--/.test(text)) return '';
  text = text.replace(/-/g, '');
  if (/^(?:[а-еa-f]\d)+$/.test(text)) {
    for (let i = 0; i < text.length; i += 2) if (!ANSWER_LETTERS[i / 2]?.includes(text[i])) return '';
    text = text.replace(/\D/g, '');
  }
  return /^\d+$/.test(text) ? text : '';
}

// Ответ не числом: промежутки («[-2/3;+∞)», «x ≥ -2/3») и несколько чисел («-1; 0»).
const ANSWER_INF = /^(?:∞|беск[а-яё.]*|inf[a-z]*|[oо]{2}|00)$/;
const ANSWER_UNION = /∪|\bu\b|или|и/g;
const ANSWER_POINT = /^[\d√π+\-*/., ]+$/;

function answerBound(text) {
  const s = text.trim();
  const sign = /^[+-]/.test(s) ? s[0] : '';
  if (ANSWER_INF.test(s.slice(sign.length).trim())) return sign === '-' ? '-∞' : '∞';
  const value = normalizeAnswer(s);
  if (!Number.isNaN(value)) return String(Math.round(value * 1e6) / 1e6);
  return ANSWER_POINT.test(s) ? s.replace(/ /g, '') : '';
}

/** «x ≥ 2», «0 < x ≤ 1», «1 > x» → «[2;∞)», «(0;1]», «(-∞;1)»; null — не неравенство с x. */
function answerInequality(text) {
  const parts = text.split(/(<=|>=|<|>)/).map(part => part.trim());
  const at = parts.findIndex((part, i) => i % 2 === 0 && /^[a-zх]$/.test(part));
  if (at < 0 || (parts.length !== 3 && !(parts.length === 5 && at === 2 && parts[1][0] === parts[3][0]))) return null;
  let low = '(-∞';
  let high = '∞)';
  for (const i of [at - 1, at + 1]) {
    if (i < 0 || i >= parts.length) continue;
    const bound = answerBound(parts[i < at ? i - 1 : i + 1]);
    if (!bound) return null;
    const closed = parts[i].length === 2;
    if ((parts[i][0] === '<') === (i < at)) low = (closed ? '[' : '(') + bound;
    else high = bound + (closed ? ']' : ')');
  }
  return `${low};${high}`;
}

/** Ответ → { ranges, points }; null — записано что-то ещё. */
function answerSet(raw) {
  let s = cleanAnswer(raw).toLowerCase()
    .replace(/\$|\\left|\\right/g, '').replace(/\\infty/g, '∞').replace(/\\cup/g, '∪')
    .replace(/\\(?:leqslant|leq|le)(?![a-z])|≤|⩽|=</g, '<=').replace(/\\(?:geqslant|geq|ge)(?![a-z])|≥|⩾|=>/g, '>=')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√$1').replace(/\\([{}])/g, '$1')
    .replace(ANSWER_SPACES, ' ').trim().replace(/\.$/, '').replace(/^[a-zх] *(?:∈|\\in(?![a-z])) */, '');
  if (!s) return null;
  const ranges = [];
  if (/[<>]/.test(s)) {
    for (const part of s.replace(ANSWER_UNION, ';').split(/;|,(?!\d)/)) {
      const range = part.trim() && answerInequality(part.trim());
      if (!range) return null;
      ranges.push(range);
    }
    return { ranges, points: [] };
  }
  let broken = false;
  s = s.replace(/([[(])([^[\](){}]*)([\])])/g, (all, open, body, close) => {
    const ends = body.split(body.includes(';') ? ';' : ',').map(answerBound);
    if (ends.length !== 2 || !ends[0] || !ends[1]) broken = true;
    ranges.push(`${ends[0][0] === '-' && ends[0][1] === '∞' ? '(' : open}${ends.join(';')}${ends[1] === '∞' ? ')' : close}`);
    return ';';
  }).replace(/\{([^{}]*)\}/g, ';$1;');
  if (broken) return null;
  s = s.replace(ANSWER_UNION, ';').replace(/[a-zх] ?_?\{?\d?\}? *= */g, '');
  const split = [/;/, /, +/, /,/, / /].find(rule => rule.test(s));
  const points = (split ? s.split(new RegExp(split.source, 'g')) : [s]).map(part => part.trim()).filter(Boolean).map(answerBound);
  return points.every(Boolean) && (points.length || ranges.length) ? { ranges, points } : null;
}

/** Тот же ответ другой записью. Числа по порядку, если вопрос не про корни (anyOrder). */
function sameAnswerSet(studentRaw, correctRaw, anyOrder) {
  const expected = answerSet(correctRaw);
  const given = expected && answerSet(studentRaw);
  if (!given) return false;
  const free = anyOrder || expected.ranges.length > 0;
  const line = item => `${[...item.ranges].sort().join(' ')}|${(free ? [...item.points].sort() : item.points).join(' ')}`;
  return line(expected) === line(given);
}

/**
 * Сравнивает ответ ученика с эталоном.
 * @param {string} studentRaw — ответ ученика
 * @param {string} correctRaw — эталон, альтернативы через «|»
 * @param {{ format?: string, sequence?: boolean, anyOrder?: boolean, epsilon?: number } | number} [options] —
 *   format из answerFormat; sequence: true = 'sequence'; число = допуск (старый вызов)
 * @returns {{ isCorrect: boolean, normalized: number }}
 */
function checkAnswer(studentRaw, correctRaw, options) {
  const opts = typeof options === 'number' ? { epsilon: options } : (options || {});
  const epsilon = opts.epsilon ?? 1e-6;
  const format = opts.format || (opts.sequence ? 'sequence' : 'number');
  const normalized = normalizeAnswer(studentRaw);
  const student = cleanAnswer(studentRaw);
  if (!student || !correctRaw) return { isCorrect: false, normalized };
  const isCorrect = String(correctRaw).split('|').some(alternative => {
    const expected = cleanAnswer(alternative);
    if (!expected) return false;
    const digits = expected.replace(/ /g, '').replace(/\.$/, '');
    if (format !== 'number' && /^\d+$/.test(digits)) {
      const given = answerDigits(studentRaw);
      // Номера различны — порядок не важен; повтор или 0 значит, что это не номера.
      const anyOrder = format === 'set' && !/0/.test(digits) && new Set(digits).size === digits.length;
      return anyOrder ? [...given].sort().join('') === [...digits].sort().join('') : given === digits;
    }
    if (/^0\d/.test(expected)) return student.replace(/ /g, '') === expected.replace(/ /g, '');
    const value = normalizeAnswer(alternative);
    if (!Number.isNaN(value) && !Number.isNaN(normalized)) return Math.abs(value - normalized) <= epsilon;
    return Number.isNaN(value) && (answerText(studentRaw) === answerText(alternative)
      || sameAnswerSet(studentRaw, alternative, opts.anyOrder));
  });
  return { isCorrect, normalized };
}

/** Проверка по задаче: вид ответа берётся из её условия. */
function checkTaskAnswer(studentRaw, task) {
  const statement = String(task?.statement_md ?? '');
  return checkAnswer(studentRaw, task?.answer, {
    format: answerFormat(statement),
    anyOrder: ANSWER_ROOTS.test(statement) && !/поряд/i.test(statement),
  });
}
// </answer-core>

export { cleanAnswer, normalizeAnswer, checkAnswer, checkTaskAnswer, answerFormat, answerDigits, answerSet };

/**
 * Поля attempt_answers после того, как учитель исправил ответ ученика
 * (неверно распознанный бланк, описка при ручном вводе). Ответ проверяется
 * заново тем же правилом, что у ученика; прежний ручной зачёт не переносится —
 * засчитать новый ответ вручную можно отдельно.
 *
 * @param {string} raw — исправленный ответ
 * @param {{ answer: string, statement_md?: string }} task — задача
 * @returns {{ answer_raw: string, answer_normalized: number, is_correct: boolean }}
 */
export function regradeAnswer(raw, task) {
  const answer = String(raw ?? '').trim();
  const { isCorrect, normalized } = answer
    ? checkTaskAnswer(answer, task)
    : { isCorrect: false, normalized: NaN };
  return {
    answer_raw: answer,
    answer_normalized: Number.isNaN(normalized) ? 0 : normalized,
    is_correct: isCorrect,
  };
}
