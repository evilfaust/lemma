/**
 * Генераторы ЕГЭ базы → тест для учеников (v3.9.598). Сторож: задание любого
 * генератора номера базы выдаётся онлайн — условие (текст с чертежом) доходит
 * до ученика, «Вписать ответ» засчитывает ответ, записанный как в бланке, а
 * «Тест A/B/C/D» даёт четыре разных варианта, верный — ровно один.
 */
import { describe, it, expect } from 'vitest';
import { getSheetGenerator } from '../utils/sheetRegistry';
import { statementTasks } from '../utils/generatedStatement';
import { STEREO_EXAM_ENTRIES } from '../utils/egeBaseStereoEntries';
import { makeStereoExamTask } from '../utils/egeBaseStereoTasks';
import {
  drillVariants, drillStudentTasks, uncheckableItems, drillStatementMd, gradeDrill, INPUT_GENERATORS,
} from '../utils/drillTest';
import { blankAnswerOptions, isMatchingAnswer } from '../utils/drillOptions';
import { canCheckByValue, checkDrillAnswer } from '../utils/drillAnswer';
import { GENERATOR_LABELS } from '../components/trig/TrigMCSaveModal';

const TEXT_GENERATORS = [
  'everyday_math', 'units_match', 'formula_calc', 'probability', 'table_choice', 'grid_area',
  'applied_geometry', 'planimetry', 'percent_calc', 'base18_matching', 'word_problems',
];
const MODEL_GENERATORS = ['chart_reading', 'graph_derivative'];

function sheetOf(type) {
  const reg = getSheetGenerator(type);
  const categories = Object.fromEntries(Object.keys(reg.categoryLabels).map(k => [k, true]));
  const tasks = reg.generate({
    categories, categoryCounts: {}, questionsCount: Math.min(Object.keys(categories).length, 30), variantsCount: 1,
  });
  return MODEL_GENERATORS.includes(type) ? statementTasks(tasks) : tasks;
}

const plain = (latex) => String(latex).replace(/\{,\}/g, ',');

function checkSheet(tasksData) {
  const [variant] = drillVariants(tasksData);
  expect(variant.tasks.length).toBeGreaterThan(0);
  expect(uncheckableItems(tasksData)).toEqual([]);
  variant.tasks.forEach((item, i) => {
    const task = tasksData[0][i];
    expect(item.statement).toBe(task.statement_md);
    expect(item.answer).not.toMatch(/\d,\d/); // LaTeX: 0{,}96
    // Ученик пишет ответ как в бланке — засчитывается
    expect(canCheckByValue(item.answer)).toBe(true);
    expect(checkDrillAnswer(plain(item.answer), item.answer)).toBe(true);

    const options = blankAnswerOptions(item.answer, 4, item.statement);
    expect(options).toHaveLength(4);
    expect(options.filter(o => o.is_correct)).toHaveLength(1);
    expect(new Set(options.map(o => o.text)).size).toBe(4);
    for (const wrong of options.filter(o => !o.is_correct)) {
      expect(checkDrillAnswer(plain(wrong.text), item.answer)).toBe(false);
      if (isMatchingAnswer(plain(item.answer))) expect(isMatchingAnswer(plain(wrong.text))).toBe(true);
    }
  });
}

describe('генераторы ЕГЭ базы выдаются тестом', () => {
  it.each([...TEXT_GENERATORS, ...MODEL_GENERATORS])('%s', (type) => {
    expect(INPUT_GENERATORS.has(type)).toBe(true);
    expect(GENERATOR_LABELS[type]).toBeTruthy();
    for (let round = 0; round < 3; round++) checkSheet(sheetOf(type));
  });

  it('стереометрия первой части (№11, №13)', () => {
    expect(INPUT_GENERATORS.has('stereo_part1')).toBe(true);
    const tasks = STEREO_EXAM_ENTRIES.map(makeStereoExamTask).filter(Boolean);
    expect(tasks.length).toBeGreaterThan(10);
    checkSheet([tasks]);
    expect(tasks.every(t => t.statement_md.includes('```stereo'))).toBe(true);
  });

  it('чертёж-модель превращается в условие с блоком ```chart/```plot', () => {
    expect(sheetOf('chart_reading')[0].every(t => /```chart/.test(t.statement_md))).toBe(true);
    expect(sheetOf('graph_derivative')[0].every(t => /```plot|`plot:/.test(t.statement_md))).toBe(true);
  });
});

describe('текстовое задание в тренировке', () => {
  const tasksData = [[
    { statement_md: 'Найдите $\\sin A$.\n\n```planim\nA B C\n```', answer: '0,96' },
    { exprLatex: '2+2', resultLatex: '4' },
  ]];

  it('у ученика — условие как есть, формула — блоком под строкой задания', () => {
    const variant = drillVariants(tasksData, 'Вычислите:')[0];
    const tasks = drillStudentTasks(variant, { variantNumber: 1 });
    expect(tasks[0].statement_md).toBe(tasksData[0][0].statement_md);
    expect(tasks[0].answer).toBe('0{,}96');
    expect(tasks[1].statement_md).toBe('Вычислите:\n\n$$2+2$$');
    expect(drillStatementMd({ instruction: 'Решите:' })).toBe('Решите:');
  });

  it('ответ «0,96» и «0.96» засчитываются', () => {
    const tasks = drillStudentTasks(drillVariants(tasksData)[0], { variantNumber: 1 });
    const graded = gradeDrill(tasks, { [tasks[0].id]: '0.96', [tasks[1].id]: '4' }, 'input');
    expect(graded.score).toBe(2);
  });
});

describe('варианты ответа «как в бланке»', () => {
  it('вероятность остаётся между 0 и 1, площадь — неотрицательной', () => {
    for (const answer of ['0{,}96', '0{,}05', '0{,}5']) {
      for (const o of blankAnswerOptions(answer, 4, answer)) {
        const v = Number(plain(o.text).replace(',', '.'));
        expect(v > 0 && v < 1).toBe(true);
      }
    }
    for (const o of blankAnswerOptions('6', 4, 's')) expect(Number(plain(o.text))).toBeGreaterThanOrEqual(0);
  });

  it('у соответствия — другие перестановки 1–4, верный ответ не всегда первым', () => {
    const firsts = new Set();
    for (let i = 0; i < 20; i++) {
      const options = blankAnswerOptions('2413', 4, `задача ${i}`);
      expect(options.every(o => isMatchingAnswer(o.text))).toBe(true);
      firsts.add(options.findIndex(o => o.is_correct));
    }
    expect(firsts.size).toBeGreaterThan(1);
  });

  it('тот же лист — тот же порядок', () => {
    expect(blankAnswerOptions('125', 4, 'x')).toEqual(blankAnswerOptions('125', 4, 'x'));
  });
});
