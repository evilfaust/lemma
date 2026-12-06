import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App, Calendar, ConfigProvider, DatePicker } from 'antd';
import dayjs from 'dayjs';
import AppLocaleProvider from '../shared/components/AppLocaleProvider';

describe('единая локаль календарей Lemma', () => {
  it('показывает понедельник первым и правильно выбирает дату в календаре с временем', () => {
    const onChange = vi.fn();
    render(<AppLocaleProvider><App><DatePicker open showTime value={dayjs('2026-11-24T22:00:00').locale('en')}
      onChange={onChange} /></App></AppLocaleProvider>);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map(header => header.textContent.toLowerCase())).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']);
    const firstRow = table.querySelector('tbody tr');
    expect([...firstRow.querySelectorAll('td')].map(cell => cell.getAttribute('title'))).toEqual([
      '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
    ]);
    expect(screen.getByRole('button', { name: 'Выбрать месяц' })).toHaveTextContent('Ноя');
    fireEvent.click(table.querySelector('[title="2026-11-25"]'));
    fireEvent.click(screen.getByRole('button', { name: 'ОК' }));
    expect(onChange.mock.calls[0][0].format('YYYY-MM-DD HH:mm')).toBe('2026-11-25 22:00');
  });
  it('сохраняет понедельник и локаль в диапазонах под вложенным провайдером темы', () => {
    render(<AppLocaleProvider><ConfigProvider theme={{ token: { colorPrimary: '#123456' } }}>
      <App><DatePicker.RangePicker open value={[dayjs('2026-11-23'), dayjs('2026-11-27')]} /></App>
    </ConfigProvider></AppLocaleProvider>);
    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(2);
    for (const table of tables) {
      expect(within(table).getAllByRole('columnheader').map(header => header.textContent.toLowerCase())).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']);
    }
  });
  it('использует понедельник и во встроенном календаре Ant Design', () => {
    render(<AppLocaleProvider><Calendar fullscreen={false} value={dayjs('2026-11-24')} /></AppLocaleProvider>);
    expect(screen.getAllByRole('columnheader').map(header => header.textContent.toLowerCase())).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']);
    expect(dayjs('2026-11-01').startOf('week').format('YYYY-MM-DD')).toBe('2026-10-26');
  });
});
