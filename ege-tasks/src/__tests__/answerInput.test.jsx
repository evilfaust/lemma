// Поле ответа ученика (v3.9.660): подсказка — по условию, кнопки вставляют в место курсора.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AnswerInput from '../components/student/AnswerInput';
import { answerInputKind } from '../utils/answerInputHelp';

describe('answerInputKind', () => {
  it('различает неравенство, уравнение и обычное число', () => {
    expect(answerInputKind('Решите неравенство $x^2>4$.')).toBe('range');
    expect(answerInputKind('Решите уравнение $x^2=4$.')).toBe('roots');
    expect(answerInputKind('Найдите площадь треугольника.')).toBeNull();
    expect(answerInputKind('Решите неравенство. В ответе укажите наибольшее целое решение.')).toBeNull();
  });
});

function Field({ statement }) {
  const [value, setValue] = useState('');
  return <AnswerInput statement={statement} value={value} label="Ответ" onChange={setValue} />;
}

it('кнопки вставляют скобку и бесконечность туда, где курсор', () => {
  render(<Field statement="Решите неравенство $x>7$." />);
  const input = screen.getByLabelText('Ответ');
  fireEvent.change(input, { target: { value: '7;)' } });
  input.setSelectionRange(2, 2);
  fireEvent.click(screen.getByText('+∞'));
  expect(input.value).toBe('7;+∞)');
  input.setSelectionRange(0, 0);
  fireEvent.click(screen.getByText('('));
  expect(input.value).toBe('(7;+∞)');
});

it('у обычной задачи ни кнопок, ни подсказки', () => {
  render(<Field statement="Найдите число." />);
  expect(screen.queryByRole('group')).toBeNull();
});
