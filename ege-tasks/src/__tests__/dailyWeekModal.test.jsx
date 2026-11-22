import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { hybridTheme } from '../theme/hybrid';
import DailyWeekModal from '../components/workspace/daily-tests/DailyWeekModal';
vi.mock('../components/workspace/daily-tests/DailyGeneratorConfig', () => ({ default: ({ config, onChange }) => <button onClick={() => onChange({ ...config, 1: 'generator' })}>Настроить генератор первого номера</button> }));
const saved = vi.fn(), mondayChanged = vi.fn();
const initial = [23, 25, 27].map((day, i) => ({ id: `day${i}`, title: `ЕДТ · ${day}.11`, opens_at: `2026-11-${day}T08:00:00+03:00`, deadline: `2026-11-${day + 1}T22:00:00+03:00`, recipients: null, strict_deadline: false }));
const students = [{ id: 'a', name: 'Первый ученик' }, { id: 'b', name: 'Второй ученик' }];
function Fixture({ exam = 'base', busy = false, drafts: supplied = initial, editId = '', tests = [], assignments = [] }) {
  const [drafts, setDrafts] = useState(() => structuredClone(supplied));
  const [mode, setMode] = useState(exam === 'base' ? 'editor' : 'generate');
  const [config, setConfig] = useState({ templateWork: '', variantCount: 1, avoidDays: 28, sameDifficulty: true, sameSubtopics: false, avoidModels: false, generatorConfig: {} });
  return <ConfigProvider theme={hybridTheme}><DailyWeekModal {...{ drafts, setDrafts, mode, editId, busy, tests, assignments }}
    series={{ title: 'Математика', group_name: '12У', exam_type: exam }} students={students} works={[{ id: 'w', title: 'Образец' }]}
    monday="2026-11-23" onMondayChange={mondayChanged} onModeChange={setMode} config={config}
    onConfigChange={(field, value) => setConfig(prev => ({ ...prev, [field]: value }))} onCancel={vi.fn()}
    onSave={() => saved({ drafts, config, mode })} /></ConfigProvider>;
}
const headers = () => [...document.querySelectorAll('.dw-days .ant-collapse-header')];
beforeEach(() => { vi.clearAllMocks(); });
it('открывает первый день, сохраняет правку другого дня после сворачивания и смены режима', () => {
  render(<Fixture />);
  expect(screen.getAllByRole('textbox', { name: 'Название теста' })).toHaveLength(1);
  fireEvent.click(headers()[1]);
  const inputs = screen.getAllByRole('textbox', { name: 'Название теста' });
  fireEvent.change(inputs[1], { target: { value: 'Индивидуальная среда' } });
  fireEvent.click(headers()[1]);
  fireEvent.click(screen.getByRole('radio', { name: 'Подобрать из банка' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Редактор базы' }));
  fireEvent.click(screen.getByRole('button', { name: 'Создать черновики недели' }));
  expect(saved.mock.calls[0][0].drafts[1]).toMatchObject({ id: 'day1', title: 'Индивидуальная среда' });
  expect(saved.mock.calls[0][0].drafts.map(x => x.id)).toEqual(['day0', 'day1', 'day2']);
});
it('добавляет день с раскрытием, сохраняет остальные даты и не даёт удалить последний', () => {
  render(<Fixture drafts={[initial[0]]} />);
  expect(screen.getByRole('button', { name: 'Убрать из недели' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Добавить тест' }));
  expect(headers()).toHaveLength(2); expect(headers()[1]).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Создать черновики недели' }));
  const rows = saved.mock.calls[0][0].drafts;
  expect(rows[0]).toEqual(initial[0]);
  expect(rows[1]).toMatchObject({ opens_at: '2026-11-24T08:00:00+03:00', deadline: '2026-11-25T22:00:00+03:00' });
  expect(rows[1].id).not.toBe('day0');
  fireEvent.click(screen.getAllByRole('button', { name: 'Убрать из недели' })[0]);
  expect(headers()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Убрать из недели' })).toBeDisabled();
});
it('сохраняет параметры всех четырёх способов подготовки, включая генераторы', async () => {
  render(<Fixture />); expect(screen.getAllByRole('radio')).toHaveLength(4);
  fireEvent.click(screen.getByRole('radio', { name: 'Подобрать из банка' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Вариантов на тест' }), { target: { value: '2' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Период без повторов' }), { target: { value: '14' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Только подтемы образца' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Исключать похожие модели с другими числами' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Банк и генераторы' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Настроить генератор первого номера' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновики' }));
  expect(saved.mock.calls[0][0]).toMatchObject({ mode: 'mixed', config: { variantCount: 2, avoidDays: 14, sameDifficulty: true, sameSubtopics: true, avoidModels: true, generatorConfig: { 1: 'generator' } } });
  fireEvent.click(screen.getByRole('radio', { name: 'Из сохранённых работ' }));
  expect(screen.getByRole('combobox', { name: 'Сохранённая работа' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Работа-образец' })).not.toBeInTheDocument();
});
it('раскрывает день с пустыми получателями до прежнего сообщения о валидации', () => {
  render(<Fixture drafts={initial.map((d, i) => ({ ...d, recipients: i === 2 ? [] : null }))} />);
  expect(headers()[2]).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Создать черновики недели' }));
  expect(headers()[2]).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('combobox', { name: 'Получатели теста' })).toBeInTheDocument();
});
it('нагрузка учитывает назначения, черновики, освобождения и выбранных получателей', () => {
  const tests = [
    { id: 'old', state: 'published', opens_at: initial[0].opens_at },
    { id: 'draft', state: 'draft', opens_at: initial[0].opens_at, recipients: ['a'] },
    { id: 'cancelled', state: 'cancelled', opens_at: initial[0].opens_at },
  ];
  render(<Fixture tests={tests} assignments={[{ test: 'old', student: 'a' }, { test: 'old', student: 'b', exempt: true }]} />);
  expect(screen.queryByText('Первый ученик: 5')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Нагрузка учеников/ }));
  expect(screen.getByText('Первый ученик: 5')).toBeInTheDocument();
  expect(screen.getByText('Второй ученик: 3')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Весь класс' }));
  expect(screen.getByRole('combobox', { name: 'Получатели теста' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Закрыть приём по сроку' }));
  fireEvent.click(screen.getByRole('button', { name: 'Создать черновики недели' }));
  expect(saved.mock.calls[0][0].drafts[0]).toMatchObject({ recipients: ['a', 'b'], strict_deadline: true });
});
it('профилю доступны прежние два режима, редактирование одного теста не показывает подготовку недели', () => {
  const { unmount } = render(<Fixture exam="profile" />);
  expect(screen.getAllByRole('radio')).toHaveLength(2);
  expect(screen.queryByRole('radio', { name: 'Банк и генераторы' })).not.toBeInTheDocument();
  unmount(); render(<Fixture editId="day0" drafts={[initial[0]]} />);
  expect(screen.getByRole('dialog')).toHaveTextContent('Даты и получатели');
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Добавить тест' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Убрать из недели' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Сохранить черновики' })).toBeVisible();
});
it('во время сохранения блокирует изменение параметров и повторное сохранение', () => {
  render(<Fixture busy />);
  expect(screen.getByRole('textbox', { name: 'Название теста' })).toBeDisabled();
  expect(screen.getByRole('spinbutton', { name: 'Вариантов на класс' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Добавить тест' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Создать черновики недели/ }));
  expect(saved).not.toHaveBeenCalled();
});
