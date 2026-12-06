import { expect, it } from 'vitest';
import { aggregateTaskErrors } from '../utils/repeatedErrors';

it('считает последнюю запись по задаче и отправляет только агрегаты выбранных работ', () => {
  const attempts = [{ id: 'a', session: 's1' }, { id: 'b', session: 's2' }];
  const sessions = new Map([['s1', 'work1'], ['s2', 'work2']]);
  const answers = [
    { attempt: 'a', task: 'task', is_correct: false, updated: '2026-11-13' },
    { attempt: 'a', task: 'task', is_correct: true, updated: '2026-11-14' },
    { attempt: 'b', task: 'task', is_correct: false },
    { attempt: 'other', task: 'task', is_correct: false },
  ];
  expect(aggregateTaskErrors(answers, attempts, sessions, ['work1', 'work2']))
    .toEqual([{ task_id: 'task', total: 2, wrong: 1, work_indexes: [1] }]);
});
