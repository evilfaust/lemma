/**
 * Варианты ответа теста A/B/C/D для задач «как в бланке» (ЕГЭ база, v3.9.598):
 * ответ — число или запись соответствия «2413». Условие — текст с чертежом,
 * правила для формул (`distractorGenerator`) его не видят, поэтому неверные
 * ответы строятся от самого ответа: в его масштабе и в его области (вероятность
 * не больше 1, площадь не отрицательна, соответствие — перестановка 1–4).
 */
import { hashStringToSeed, shuffleOptionsWithSeed } from './distractorGenerator';
import { plainAnswerLatex } from './drillTest';

const MAX_DECIMALS = 4;

/** «2413», «1234» — каждая цифра 1–4 по разу. */
export const isMatchingAnswer = (answer) => /^[1-4]{4}$/.test(answer) && new Set(answer).size === 4;

function permutations(s) {
  if (s.length <= 1) return [s];
  return [...s].flatMap((c, i) => permutations(s.slice(0, i) + s.slice(i + 1)).map(p => c + p));
}

/** Ближе всего — одна перестановка соседних букв: так путают на экзамене. */
function matchingDistractors(answer, count) {
  const swaps = [];
  for (let i = 0; i < 3; i++) {
    swaps.push(answer.slice(0, i) + answer[i + 1] + answer[i] + answer.slice(i + 2));
  }
  const rest = permutations('1234').filter(p => p !== answer && !swaps.includes(p));
  return [...swaps, ...rest].slice(0, count);
}

const decimalsOf = (text) => (text.split(',')[1] || '').length;

function formatNumber(value, decimals) {
  const fixed = value.toFixed(Math.min(decimals, MAX_DECIMALS));
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return trimmed.replace('.', ',').replace(/^-0$/, '0');
}

function numericDistractors(answer, count) {
  const value = Number(answer.replace(',', '.'));
  if (!Number.isFinite(value)) return [];
  const decimals = decimalsOf(answer);
  const magnitude = value === 0 ? 1 : 10 ** Math.floor(Math.log10(Math.abs(value)));
  // Шаг — в масштабе ответа: 6 → 7 и 5, 125 → 135 и 115, 0,96 → 0,97 и 0,95
  const unit = Math.max(magnitude / 10, 10 ** -decimals);
  const probability = value > 0 && value < 1;
  const candidates = [
    value + unit, value - unit, value * 2, value / 2, value + 2 * unit, value - 2 * unit,
    probability ? 1 - value : value * 10, value / 10, value * 1.5, value + 3 * unit, -value,
  ];
  const allowed = (x) => (probability ? x > 0 && x < 1 : value >= 0 ? x >= 0 : true);
  const out = [];
  const seen = new Set([formatNumber(value, decimals)]);
  for (const c of candidates) {
    if (!Number.isFinite(c) || !allowed(c)) continue;
    // Знаков после запятой — как у ответа, у половины — на один больше
    const text = formatNumber(c, Number.isInteger(c * 10 ** decimals) ? decimals : decimals + 1);
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= count) break;
  }
  return out;
}

/**
 * Варианты ответа: [{ text (LaTeX), is_correct }], верный — на случайном месте
 * (сид от условия: тот же лист даёт тот же порядок).
 */
export function blankAnswerOptions(answer, count = 4, seedText = '') {
  const plain = String(answer ?? '').trim().replace(/\{,\}/g, ',');
  const wrong = isMatchingAnswer(plain)
    ? matchingDistractors(plain, count - 1)
    : numericDistractors(plain, count - 1);
  const options = [
    { text: plainAnswerLatex(plain), is_correct: true },
    ...wrong.map(text => ({ text: plainAnswerLatex(text), is_correct: false })),
  ];
  return shuffleOptionsWithSeed(options, hashStringToSeed(`${seedText}|${plain}`));
}
