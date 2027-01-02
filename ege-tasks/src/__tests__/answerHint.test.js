import { describe, expect, it } from 'vitest';
import { answerHint } from '../utils/answerHint';
import { checkTaskAnswer } from '../utils/answerChecker';

const number = 'Найдите значение выражения.';
const set = 'Выберите верные утверждения и запишите в ответе их номера.';
const match = 'Установите соответствие. А) 1 Б) 2 В) 3 Г) 4';
const sequence = 'В ответе запишите последовательность цифр.';
const hint = (statement, answer, more) => answerHint({ statement, answer, ...more });

describe('подсказка о проверке ответа', () => {
  it.each(['0,5', '$-\\dfrac{1}{4}$', '3.', '2 300 000', 'мусор|7'])('число: %s', (answer) => {
    expect(hint(number, answer)).toEqual({ text: 'Проверится сам, как число.' });
  });
  it('с нуля — посимвольно', () => expect(hint(number, '05').text).toMatch(/символ в символ/));
  it('соответствие, номера и последовательность', () => {
    expect(hint(match, '2431').text).toMatch(/под каждой буквой/);
    expect(hint(set, '13|31').text).toMatch(/в любом порядке/);
    expect(hint(set, '113').text).toMatch(/в этом порядке/);
    expect(hint(sequence, '2|1').text).toMatch(/в этом порядке/);
  });

  it('номера через запятую: ответ «подряд» не совпадёт, а с подсказанным — совпадёт', () => {
    expect(checkTaskAnswer('13', { statement_md: set, answer: '1, 3' }).isCorrect).toBe(false);
    for (const [statement, answer, given] of [[set, '1, 3', '31'], [match, '2; 4; 3; 1', '2431']]) {
      const { warn, fix } = hint(statement, answer);
      expect(warn).toBe(true);
      expect(checkTaskAnswer(given, { statement_md: statement, answer: fix }).isCorrect).toBe(true);
      expect(hint(statement, fix).warn).toBeFalsy();
    }
  });
  it('цифр не столько, сколько букв', () => {
    expect(hint(match, '243')).toEqual({ warn: true, text: 'В условии 4 буквы, а в ответе 3 цифры.' });
  });

  it('промежуток и несколько корней: говорит, что проверится', () => {
    expect(hint('Решите неравенство $x>2$.', '(2;+∞)').text).toMatch(/промежуток в любой записи/);
    expect(hint('Решите уравнение.', '-3; 5').text).toMatch(/числа через «;»/);
  });
  it('не число: предупреждает там, где без числа нельзя', () => {
    expect(hint(number, '5 см')).toMatchObject({ warn: false, text: expect.stringMatching(/домашний тест/) });
    expect(hint(number, '5 см', { homeTest: true }).warn).toBe(true);
    expect(hint(number, 'б) $4\\sqrt{3}$', { part2: true }).text).not.toMatch(/домашний тест/);
  });
  it('пусто: у второй части молчит, без условия — тоже', () => {
    expect(hint(number, ' ').text).toMatch(/Без ответа/);
    expect(hint(number, '', { homeTest: true }).warn).toBe(true);
    expect(hint(number, '', { part2: true })).toBeNull();
    expect(hint('', '5')).toBeNull();
  });
});
