import { describe, expect, it } from 'vitest';
import { answerCells, cellValues, isAnswerFilled, joinCells } from '../utils/answerCells';

describe('клетки ответа на соответствие', () => {
  it('пустая таблица уходит из условия, буквы — из неё', () => {
    const got = answerCells('Установите соответствие.\n\n| А | Б | В |\n| --- | --- | --- |\n|  |  |  |');
    expect(got).toEqual({ letters: ['А', 'Б', 'В'], text: 'Установите соответствие.' });
  });
  it('без таблицы — по подписанным пунктам, точкам или числу графиков', () => {
    const letters = text => answerCells(text)?.letters.join('');
    expect(letters('Установите соответствие.\nА) $x > 1$\nБ) $x < 1$\nВ) $x = 1$')).toBe('АБВ');
    expect(letters('Установите соответствие.\n| Б) | 1) 0,2 |\n| В) | 2) 5 |\n| Г) | 3) 1 |')).toBe('АБВГ');
    expect(letters('Поставьте в соответствие каждой точке $A$, $B$, $C$ и $D$ характеристики.')).toBe('ABCD');
    expect(letters('Каждому из четырёх графиков в первом перечне соответствует число.')).toBe('АБВГ');
  });
  it('не клетки: обычное задание, выбор номеров, неизвестное число букв', () => {
    expect(answerCells('Найдите $x$.')).toBeNull();
    expect(answerCells('В ответе запишите номера выбранных утверждений.')).toBeNull();
    expect(answerCells('Установите соответствие.')).toBeNull();
    expect(answerCells(undefined)).toBeNull();
  });
  it('ответ раскладывается по клеткам и собирается обратно', () => {
    expect(cellValues('', 3)).toEqual(['', '', '']);
    expect(cellValues('2_31', 4)).toEqual(['2', '', '3', '1']);
    expect(cellValues('2, 4, 3, 1', 4)).toEqual(['2', '4', '3', '1']);
    expect(cellValues('не знаю', 4)).toBeNull();
    expect(cellValues('24', 4)).toBeNull();
    expect(joinCells(['2', '', '3', '1'])).toBe('2_31');
    expect(joinCells(['', '', ''])).toBe('');
  });
  it('заполнено — когда заполнены все клетки', () => {
    const cells = { letters: ['А', 'Б'] };
    expect(isAnswerFilled('2_', cells)).toBe(false);
    expect(isAnswerFilled('24', cells)).toBe(true);
    expect(isAnswerFilled('a_1', null)).toBe(true);
    expect(isAnswerFilled('  ', null)).toBe(false);
  });
});
