// Серверная копия правила проверки краткого ответа (РНО, домашние тесты).
// Блок answer-core дословно совпадает с ege-tasks/src/utils/answerChecker.js —
// это сверяет __tests__/answerCheckerShared.test.js. Правишь правило — правь обе копии.

// <answer-core>
const ANSWER_DASHES = /[−‒–—﹣－]/g;
const ANSWER_SPACES = /[\s    ]+/g;
const ANSWER_NUM = '\\d+(?:[.,]\\d+)?';
const ANSWER_DECIMAL = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
const ANSWER_FRACTION = new RegExp(`^([+-]?)(${ANSWER_NUM})/([+-]?${ANSWER_NUM})$`);
const ANSWER_MIXED = /^([+-]?)(\d+) (\d+)\/(\d+)$/;
const ANSWER_TEX_FRAC = new RegExp(`^([+-]?)(\\d+)?\\\\[dt]?frac\\{([+-]?${ANSWER_NUM})\\}\\{([+-]?${ANSWER_NUM})\\}$`);

/** Убирает оформление ответа: $…$, «x =», {,}, LaTeX-пробелы, разные минусы и пробелы. */
function cleanAnswer(raw) {
  return String(raw ?? '')
    .replace(ANSWER_SPACES, ' ').trim()
    .replace(/^\$+|\$+$/g, '').trim()
    .replace(/^[a-zA-Z]\s*=\s*/, '')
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

/**
 * Сравнивает ответ ученика с эталоном.
 * @param {string} studentRaw — ответ ученика
 * @param {string} correctRaw — эталон, альтернативы через «|»
 * @param {{ sequence?: boolean, epsilon?: number } | number} [options] — число = допуск (старый вызов)
 * @returns {{ isCorrect: boolean, normalized: number }}
 */
function checkAnswer(studentRaw, correctRaw, options) {
  const opts = typeof options === 'number' ? { epsilon: options } : (options || {});
  const epsilon = opts.epsilon ?? 1e-6;
  const normalized = normalizeAnswer(studentRaw);
  const student = cleanAnswer(studentRaw);
  if (!student || !correctRaw) return { isCorrect: false, normalized };
  const isCorrect = String(correctRaw).split('|').some(alternative => {
    const expected = cleanAnswer(alternative);
    if (!expected) return false;
    if (opts.sequence || /^0\d/.test(expected)) {
      return student.replace(/ /g, '') === expected.replace(/ /g, '');
    }
    const value = normalizeAnswer(alternative);
    if (!Number.isNaN(value) && !Number.isNaN(normalized)) return Math.abs(value - normalized) <= epsilon;
    return Number.isNaN(value) && answerText(studentRaw) === answerText(alternative);
  });
  return { isCorrect, normalized };
}
// </answer-core>

module.exports = { cleanAnswer, normalizeAnswer, checkAnswer };
