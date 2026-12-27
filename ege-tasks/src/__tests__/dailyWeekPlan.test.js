import { describe, expect, it } from 'vitest';
import { generatorNumbers, planPayload } from '../utils/dailyWeekPlan';

describe('план номеров домашнего теста', () => {
  const plan = { 1: { subtopics: ['b', 'a', 'a'] }, 2: { subtopics: [] }, 7: { subtopics: ['c'], generator: 'gen.7' }, 9: { generator: '' } };
  it('на сервер уходят только суженные номера, подтемы без повторов и по порядку', () => {
    expect(planPayload(plan)).toEqual({ 1: { subtopics: ['a', 'b'] }, 7: { subtopics: ['c'], generator: 'gen.7' } });
    expect(planPayload(undefined)).toEqual({});
  });
  it('номера с генератором — по возрастанию', () => {
    expect(generatorNumbers({ 12: { generator: 'x' }, 3: { generator: 'y' }, 5: {} })).toEqual([3, 12]);
    expect(generatorNumbers(null)).toEqual([]);
  });
});
