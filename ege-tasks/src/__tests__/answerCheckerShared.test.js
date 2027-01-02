// Сторож общей проверки краткого ответа (v3.9.536): обычные тесты, РНО и
// домашние тесты (ЕДТ) проверяются ОДНИМ правилом — utils/answerChecker.js
// на фронте и его копией pocketbase/pb_hooks/work_answer_check_lib.js на сервере.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { answerFormat, checkAnswer, checkTaskAnswer } from '../utils/answerChecker';
import { checkDrillAnswer } from '../utils/drillAnswer';

const require = createRequire(import.meta.url);
const server = require('../../../pocketbase/pb_hooks/work_answer_check_lib.js');
const daily = require('../../../pocketbase/pb_hooks/daily_test_answer_lib.js');

const core = (path) => {
  const text = readFileSync(new URL(path, import.meta.url), 'utf8');
  const match = /\/\/ <answer-core>[\s\S]*?\/\/ <\/answer-core>/.exec(text);
  expect(match, `нет блока answer-core в ${path}`).toBeTruthy();
  return match[0];
};

// [ответ ученика, эталон, верно?]
const CASES = [
  ['8', '8', true], ['9', '8', false],
  ['1,5', '1.5', true], ['1.5', '1,5', true], ['3.', '3', true], ['1,5.', '1.5', true],
  ['−3', '-3', true], ['–3', '-3', true], ['-.5', '-0,5', true],
  ['1 000', '1000', true], ['12 345,5', '12345.5', true], ['2 3', '2', false],
  ['0,5', '1/2', true], ['2 1/3', '7/3', true], ['1,5', '$\\frac{3}{2}$', true],
  ['10.25', '$10\\dfrac{1}{4}$', true], ['-0,75', '$-\\frac{3}{4}$', true],
  ['5', '$x = 5$', true], ['x=5', '5', true],
  ['12xyz', '12', false], ['5 см', '5', false], ['--3/2', '1.5', false],
  ['1/0', '0', false], ['NaN', '1', false], ['Infinity', '1', false], ['', '0', false], ['   ', '8', false],
  ['412', '0412', false], ['0412', '0412', true], ['12', '012', false],
  ['3', '2|3', true], ['4', '3|3,0', false],
  ['Да', 'да', true], ['ещё', 'еще', true], ['Нет Решений', 'нет решений', true], ['yes', 'нет', false],
  ['0', '0', true], ['8', '', false],
  // Буква единственного пункта («б) 60.» у задач второй части).
  ['60', 'б) 60.', true], ['61', 'б) 60.', false], ['б) 60', 'б)\u202f\u202f60.', true], ['б) 60', '60', true],
  ['4,95', 'б)  4,95.', true], ['49', 'б)  $49$', true], ['120/17', 'б) $\\frac{120}{17}$', true],
  ['3√10', 'б)  $3\\sqrt{10}$', true], ['1:4', 'б) $1:4$', true], ['18', 'a) 18', true],
  ['да', 'а) да; б) нет', false], ['нет', 'а) да; б) нет', false], ['а) да; б) нет', 'а) да; б) нет.', true],
  ['20', 'а) да; б) да; в) 20.', false], ['б)', 'б) 5', false], ['б', 'б', true],
];

describe('общая проверка ответа: фронт и сервер', () => {
  it('блок answer-core одинаков в обеих копиях', () => {
    expect(core('../../../pocketbase/pb_hooks/work_answer_check_lib.js'))
      .toBe(core('../utils/answerChecker.js'));
  });

  it.each(CASES)('«%s» ↔ «%s» = %s', (raw, correct, expected) => {
    expect(checkAnswer(raw, correct).isCorrect).toBe(expected);
    expect(server.checkAnswer(raw, correct)).toEqual(checkAnswer(raw, correct));
    expect(daily.check(raw, { answer: correct, statement_md: 'Найдите значение выражения.' })).toBe(expected);
  });

  it('старый вызов sequence: true работает', () => {
    expect(checkAnswer('4 1 3 2', '4132', { sequence: true }).isCorrect).toBe(true);
    expect(checkAnswer('41320', '4132', { sequence: true }).isCorrect).toBe(false);
  });

  it('старый вызов с числовым допуском работает', () => {
    expect(checkAnswer('0.333', '1/3', 0.001).isCorrect).toBe(true);
    expect(checkAnswer('0.333', '1/3').isCorrect).toBe(false);
  });
});

const TABLE = 'Запишите в ответ цифры.\n\n| А | Б | В | Г |\n| --- | --- | --- | --- |\n|  |  |  |  |';
const CHOICE = 'В ответе запишите номера выбранных утверждений без пробелов, запятых и других дополнительных символов.';

describe('вид ответа по условию задачи', () => {
  it.each([
    [TABLE, 'match'], ['| A | Б | В | Г |', 'match'], ['|А|Б|В|Г|', 'match'], ['| А) | Б) | В) |', 'match'], ['| $A$ | $B$ | $C$ | $D$ |', 'match'],
    ['расположив их в порядке, соответствующем буквам: А Б В Г', 'match'], ['В таблице под каждой буквой укажите соответствующий номер.', 'match'],
    [CHOICE, 'set'], ['Укажите номера верных утверждений.', 'set'], ['Выберите утверждения, которые верны при указанных условиях.', 'set'],
    ['В ответе укажите какой-нибудь один набор номеров билетов без пробелов.', 'set'],
    ['Перенесите в ответ последовательность четырёх цифр.', 'sequence'],
    ['В ответе укажите номер правильного варианта.', 'number'], ['Найдите трёхзначное число, кратное 11.', 'number'],
    ['Аня купила 25 номеров журнала.', 'number'], ['Найдите $x$.', 'number'], ['', 'number'], [undefined, 'number'],
  ])('«%s» → %s', (statement, format) => {
    expect(answerFormat(statement)).toBe(format);
    expect(server.answerFormat(statement)).toBe(format);
  });

  // [условие, ответ ученика, эталон, верно?]
  it.each([
    ...['2431', '2 4 3 1', '2,4,3,1', '2, 4, 3, 1', '2;4;3;1', '2-4-3-1', '2.4.3.1', 'А2 Б4 В3 Г1', 'а-2, б-4, в-3, г-1', 'A) 2 B) 4 C) 3 D) 1']
      .map(raw => [TABLE, raw, '2431', true]),
    [TABLE, '2413', '2431', false], [TABLE, '243', '2431', false], [TABLE, '24310', '2431', false], [TABLE, 'Б2 А4 В3 Г1', '2431', false],
    [TABLE, '-2431', '2431', false], [TABLE, 'не знаю', '2431', false], [TABLE, '3241', '3241.', true],
    ...['13', '31', '1, 3', '3 1', '1 и 3', '1;3'].map(raw => [CHOICE, raw, '13', true]),
    [CHOICE, '1', '13', false], [CHOICE, '113', '13', false], [CHOICE, '134', '13', false], [CHOICE, '14', '13', false],
    [CHOICE, '421', '235|124', true], [CHOICE, '325', '235|124', true], [CHOICE, '135', '235|124', false],
    ['последовательность из трёх цифр', '1 3 2', '132', true], ['последовательность из трёх цифр', '123', '132', false],
    ['Найдите значение выражения.', '20.8', '20,8', true], ['Найдите значение выражения.', '31', '13', false], ['Найдите значение выражения.', '1,3', '13', false],
  ])('%s: «%s» ↔ «%s» = %s', (statement_md, raw, answer, expected) => {
    const task = { statement_md, answer };
    expect(checkTaskAnswer(raw, task).isCorrect).toBe(expected);
    expect(server.checkTaskAnswer(raw, task)).toEqual(checkTaskAnswer(raw, task));
    expect(daily.check(raw, task)).toBe(expected);
  });
});

describe('промежутки и несколько корней', () => {
  const INEQ = 'Решите неравенство.';
  const EQ = 'Решите уравнение.';
  it.each([
    ...['[-2/3;+∞)', '[-2/3; ∞)', '[-2/3;+беск)', '[-2/3;+бесконечность)', '[ -2/3 ; +оо )', '[-2/3;+oo)', '[-2/3;∞]', 'x>=-2/3', 'x ≥ −2/3', 'х≥-2/3', '-2/3 <= x', 'x∈[-2/3;+∞)', 'x ∈ [−2/3; +∞).']
      .map(raw => [INEQ, raw, '[-2/3;+∞)', true]),
    ...['(-2/3;+∞)', 'x>-2/3', 'x<=-2/3', '-2/3', '-2/3;+∞', '[2/3;+∞)', '(-∞;-2/3]', 'не знаю'].map(raw => [INEQ, raw, '[-2/3;+∞)', false]),
    ...['(-∞;2]', '(-∞,2]', '( - беск ; 2 ]', 'x<=2', 'x ⩽ 2', '2>=x', '(-бесконечность; 2]'].map(raw => [INEQ, raw, '(-∞;2]', true]),
    ...['[-0,5;2)', '[-1/2;2)', '-0,5<=x<2', '2 > x ≥ -1/2'].map(raw => [INEQ, raw, '[-1/2;2)', true]),
    [INEQ, '(1,2)', '(1;2)', true], [INEQ, '[1;2]', '(1;2)', false], [INEQ, '1;2', '(1;2)', false], [INEQ, '(2;1)', '(1;2)', false],
    [INEQ, '[1,5; 3)', '[1,5;3)', true], [INEQ, '[1;5;3)', '[1,5;3)', false],
    ...['(-∞;-1]∪[1;+∞)', '[1;∞) U (-∞;-1]', '(-∞;-1];[1;+∞)', 'x<=-1 или x>=1', 'x<=-1; x>=1'].map(raw => [INEQ, raw, '(-∞;-1] ∪ [1;+∞)', true]),
    [INEQ, '[1;+∞)', '(-∞;-1] ∪ [1;+∞)', false],
    [INEQ, '{0} ∪ [2;∞)', '$\\left\\{ 0 \\right\\} \\cup [ 2; + \\infty)$', true], [INEQ, '[2;∞)', '$\\{0\\} \\cup [2; + \\infty)$', false],
    ...['-1; 0', '-1;0', '0;-1', '0, -1', '-1,0', '-1 0', '−1 и 0', 'x1=-1, x2=0', 'x=-1; x=0', 'х = 0 или х = -1'].map(raw => [EQ, raw, '-1; 0', true]),
    ...['-1', '0', '1; 0', '-1; 0; 1', '(-1;0)'].map(raw => [EQ, raw, '-1; 0', false]),
    [EQ, '0,5; 2', '2; 1/2', true], [EQ, '√5; -√5', '$\\sqrt{5}$; $-\\sqrt{5}$', true], [EQ, 'х=5', '5', true],
    ['Найдите длины катетов.', '4; 3', '3; 4', false], ['Найдите длины катетов.', '3 и 4', '3; 4', true],
    ['Решите систему.', '(3; 1)', '(1; 3)', false], ['а) Можно ли? б) Найдите.', 'да', 'а) да; б) 9', false],
  ])('%s «%s» ↔ «%s» = %s', (statement_md, raw, answer, expected) => {
    const task = { statement_md, answer };
    expect(checkTaskAnswer(raw, task).isCorrect).toBe(expected);
    expect(server.checkTaskAnswer(raw, task)).toEqual(checkTaskAnswer(raw, task));
  });
});

describe('тренировки (drillAnswer) согласны на общих числовых случаях', () => {
  const NUMERIC = [
    ['8', '8'], ['9', '8'], ['1,5', '1.5'], ['-3', '-3'], ['0,5', '\\dfrac{1}{2}'],
    ['2 1/3', '\\dfrac{7}{3}'], ['7/3', '2\\dfrac{1}{3}'], ['-0,75', '-\\dfrac{3}{4}'], ['12', '1{,}2'],
  ];
  it.each(NUMERIC)('«%s» ↔ «%s»', (raw, latex) => {
    expect(checkDrillAnswer(raw, latex)).toBe(checkAnswer(raw, latex).isCorrect);
  });
});
