import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  filterDailyColumns, isDailyControlColumn, isDailyJournalColumn, keepForDailyFilter, normalizeDailyFilter,
  readDailyFilter, writeDailyFilter,
} from '../utils/journalDailyFilter';
import JournalDailyFilter, { useJournalDailyFilter } from '../components/workspace/journal/JournalDailyFilter';

// Этап 4 DAILY_TESTS_REDESIGN.md: «Все / Без домашних тестов / Только домашние тесты».

const work = { key: 'w:1', title: 'Контрольная' };
const manual = { id: 'm1', title: 'Устный счёт', source: 'manual' };
const virtualDaily = { key: 'd:t1', dailyTestId: 't1', title: 'ЕДТ №1' };
const storedDaily = { id: 'c2', title: 'ЕДТ №2', source: 'manual', ref: { type: 'daily_test', id: 't2' } };
const relationDaily = { id: 'c3', title: 'ЕДТ №3', daily_test: 't3' };
const control = { id: 'c4', title: 'ЕДТ №4 (контрольный)', ref: { type: 'daily_test', id: 't4', control: true } };
const columns = [work, manual, virtualDaily, storedDaily, relationDaily, control];
const titles = list => list.map(c => c.title);

beforeEach(() => localStorage.clear());

describe('чистая логика фильтра', () => {
  it('узнаёт колонки ЕДТ во всех формах и контрольные', () => {
    expect(columns.map(isDailyJournalColumn)).toEqual([false, false, true, true, true, true]);
    expect(columns.map(isDailyControlColumn)).toEqual([false, false, false, false, false, true]);
    expect(isDailyControlColumn({ ref: { control: true } })).toBe(false);
  });

  it('три режима; контрольный виден и без домашних тестов', () => {
    expect(titles(filterDailyColumns(columns, 'all'))).toEqual(titles(columns));
    expect(titles(filterDailyColumns(columns, 'no_daily'))).toEqual(['Контрольная', 'Устный счёт', 'ЕДТ №4 (контрольный)']);
    expect(titles(filterDailyColumns(columns, 'only_daily'))).toEqual(['ЕДТ №1', 'ЕДТ №2', 'ЕДТ №3', 'ЕДТ №4 (контрольный)']);
    expect(keepForDailyFilter(virtualDaily, 'мусор')).toBe(true);
    expect(normalizeDailyFilter(undefined)).toBe('all');
  });

  it('выбор хранится по классу, «Все» не хранится', () => {
    writeDailyFilter('g1', 'no_daily');
    writeDailyFilter('g2', 'only_daily');
    expect(readDailyFilter('g1')).toBe('no_daily');
    expect(readDailyFilter('g2')).toBe('only_daily');
    expect(readDailyFilter('g3')).toBe('all');
    writeDailyFilter('g1', 'all');
    expect(localStorage.getItem('journal.dailyFilter.g1')).toBeNull();
    localStorage.setItem('journal.dailyFilter.g4', 'чужое');
    expect(readDailyFilter('g4')).toBe('all');
    expect(readDailyFilter(null)).toBe('all');
  });
});

function Journal({ groupId, cols }) {
  const filter = useJournalDailyFilter(groupId, cols);
  return <>
    <JournalDailyFilter {...filter} />
    <ul>{cols.filter(filter.keep).map(c => <li key={c.title}>{c.title}</li>)}</ul>
  </>;
}
const shown = () => screen.queryAllByRole('listitem').map(li => li.textContent);

describe('переключатель над журналом', () => {
  it('скрывает и оставляет колонки ЕДТ, помнит выбор класса при смене', () => {
    const { rerender } = render(<Journal groupId="g1" cols={columns} />);
    expect(shown()).toHaveLength(6);
    fireEvent.click(screen.getByText('Без домашних тестов'));
    expect(shown()).toEqual(['Контрольная', 'Устный счёт', 'ЕДТ №4 (контрольный)']);
    rerender(<Journal groupId="g2" cols={columns} />);
    expect(shown()).toHaveLength(6);
    fireEvent.click(screen.getByText('Только домашние тесты'));
    expect(shown()).toEqual(['ЕДТ №1', 'ЕДТ №2', 'ЕДТ №3', 'ЕДТ №4 (контрольный)']);
    rerender(<Journal groupId="g1" cols={columns} />);
    expect(shown()).toEqual(['Контрольная', 'Устный счёт', 'ЕДТ №4 (контрольный)']);
  });

  it('в классе без домашних тестов переключателя нет и сохранённый выбор не прячет колонки', () => {
    writeDailyFilter('g5', 'only_daily');
    render(<Journal groupId="g5" cols={[work, manual]} />);
    expect(screen.queryByText('Без домашних тестов')).not.toBeInTheDocument();
    expect(shown()).toEqual(['Контрольная', 'Устный счёт']);
  });
});
