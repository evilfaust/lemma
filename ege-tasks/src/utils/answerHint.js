/**
 * Проверится ли ответ задачи сам — подсказка под полем «Ответ» в окне правки.
 * Правило проверки живёт в answerChecker.js, здесь — только объяснение словами.
 */
import { answerDigits, answerFormat, answerSet, cleanAnswer, normalizeAnswer } from './answerChecker';
import { answerCells } from './answerCells';
import { plural } from './plural';

const count = (n, ...forms) => `${n} ${plural(n, ...forms)}`;
const compact = (value) => cleanAnswer(value).replace(/ /g, '').replace(/\.$/, '');
const isNumber = (value) => !Number.isNaN(normalizeAnswer(value));

// Номера через запятую или точку с запятой: «1, 3», «2;4». Ученик пишет их
// подряд («13»), и такой эталон с его ответом не совпадёт.
const LISTED = /^[1-9](?:\s*[,;.\s]\s*[1-9])+\.?$/;

/**
 * @param {{ statement?: string, answer?: string, part2?: boolean, homeTest?: boolean }} task
 *   homeTest — задача в черновике домашнего теста: без проверяемого ответа тест не сохранить.
 * @returns {null | { text: string, warn?: boolean, fix?: string }} warn — верный
 *   ответ ученика не засчитается, fix — ответ в том виде, в котором засчитается.
 */
export function answerHint({ statement = '', answer = '', part2 = false, homeTest = false }) {
  if (!String(statement).trim()) return null;
  const options = String(answer).split('|').filter((item) => cleanAnswer(item));
  if (!options.length) return part2 ? null : { warn: homeTest, text: 'Без ответа онлайн-проверка ничего не засчитает.' };

  const format = answerFormat(statement);
  if (format !== 'number') {
    const digits = options.map(compact);
    if (digits.every((item) => /^\d+$/.test(item))) {
      const letters = answerCells(statement)?.letters || [];
      if (letters.length && digits.some((item) => item.length !== letters.length)) {
        const wrong = digits.find((item) => item.length !== letters.length);
        return { warn: true, text: `В условии ${count(letters.length, 'буква', 'буквы', 'букв')}, а в ответе ${count(wrong.length, 'цифра', 'цифры', 'цифр')}.` };
      }
      if (format === 'match') return { text: 'Проверится сам: по цифре под каждой буквой.' };
      const anyOrder = format === 'set' && digits.every((item) => !item.includes('0') && new Set(item).size === item.length);
      return { text: anyOrder ? 'Проверится сам: номера в любом порядке.' : 'Проверится сам: цифры в этом порядке.' };
    }
    if (options.every((item) => LISTED.test(cleanAnswer(item)) || /^\d+$/.test(compact(item)))) {
      const fix = options.map(answerDigits).join('|');
      return { warn: true, fix, text: `Ученик запишет номера подряд, и такой ответ не совпадёт. Нужно ${fix}.` };
    }
  }

  const numbers = options.filter(isNumber);
  if (numbers.length) {
    const exact = numbers.every((item) => /^0\d/.test(cleanAnswer(item)));
    return { text: exact ? 'Проверится сам: символ в символ, вместе с нулём в начале.' : 'Проверится сам, как число.' };
  }
  const sets = homeTest ? [] : options.map(answerSet).filter(Boolean);
  if (sets.length) {
    return { text: sets.some((item) => item.ranges.length)
      ? 'Проверится сам: промежуток в любой записи, например «x > 2» вместо «(2;+∞)».'
      : 'Проверится сам: числа через «;».' };
  }
  if (part2) return { text: 'Не число: само засчитается только при точно такой же записи.' };
  return { warn: homeTest, text: 'Не число: засчитается только точно такая же запись, а в домашний тест задача не попадёт.' };
}
