// Сторож общей проверки краткого ответа (v3.9.536): обычные тесты, РНО и
// домашние тесты (ЕДТ) проверяются ОДНИМ правилом — utils/answerChecker.js
// на фронте и его копией pocketbase/pb_hooks/work_answer_check_lib.js на сервере.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../utils/answerChecker';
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
];

describe('общая проверка ответа: фронт и сервер', () => {
  it('блок answer-core одинаков в обеих копиях', () => {
    expect(core('../../../pocketbase/pb_hooks/work_answer_check_lib.js'))
      .toBe(core('../utils/answerChecker.js'));
  });

  it.each(CASES)('«%s» ↔ «%s» = %s', (raw, correct, expected) => {
    expect(checkAnswer(raw, correct).isCorrect).toBe(expected);
    expect(server.checkAnswer(raw, correct)).toEqual(checkAnswer(raw, correct));
    expect(daily.check(raw, correct)).toBe(expected);
  });

  it('«последовательность цифр» сравнивается посимвольно, без учёта пробелов', () => {
    expect(daily.check('4 1 3 2', '4132', 'sequence')).toBe(true);
    expect(daily.check('41320', '4132', 'sequence')).toBe(false);
    expect(daily.check('123.0', '123', 'sequence')).toBe(false);
    expect(checkAnswer('4 1 3 2', '4132', { sequence: true }).isCorrect).toBe(true);
  });

  it('старый вызов с числовым допуском работает', () => {
    expect(checkAnswer('0.333', '1/3', 0.001).isCorrect).toBe(true);
    expect(checkAnswer('0.333', '1/3').isCorrect).toBe(false);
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
