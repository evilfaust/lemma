import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
import DailyAttemptTools from '../components/workspace/daily-tests/DailyAttemptTools';
const review = (extra = {}) => ({ tools_enabled: true, assignment: { id: 'a', revision: 4, state: 'assigned', max_score: 3 },
  tasks: [{ key: '1', number: 1, statement_md: 'Условие', max_score: 1 }, { key: '14', number: 14, statement_md: 'Доказательство', max_score: 2, grading_mode: 'manual' }], ...extra });
const show = (value, mutate = vi.fn(), extra = {}) => { render(<App><DailyAttemptTools review={value} canEdit busy={false} mutate={mutate} {...extra} /></App>); return mutate; };
describe('ручное управление выполнением ЕДТ', () => {
  it('передаёт исходные ответы, отдельный ручной балл, ревизию и устойчивый ID операции', async () => {
    const mutate = show(review()); fireEvent.click(screen.getByRole('button', { name: 'Внести вручную' }));
    const dialog = await screen.findByRole('dialog'); const save = within(dialog).getByRole('button', { name: 'Сохранить' }); expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Ответ ученика 1' }), { target: { value: '0,5' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Ручной балл 1' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Основание изменения результата' }), { target: { value: 'Бумажная работа' } });
    fireEvent.click(save); fireEvent.click(save);
    const body = mutate.mock.calls[0][1]; expect(body).toMatchObject({ id: 'a', revision: 4, mode: 'answers', responses: { 1: '0,5' }, time_precision: 'unknown', reason: 'Бумажная работа', marks: [{ key: '1', score: 1 }, { key: '14', score: null }] });
    expect(body.request_id).toMatch(/^[a-z0-9]{15}$/); expect(mutate.mock.calls[1][1].request_id).toBe(body.request_id);
  });
  it('общий нулевой балл не требует выдуманных ответов и даты', async () => {
    const mutate = show(review()); fireEvent.click(screen.getByRole('button', { name: 'Внести вручную' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Режим ручного ввода' }));
    fireEvent.click(await screen.findByText('Только общий балл', { selector: '.ant-select-item-option-content' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Общий балл' }), { target: { value: '0' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Основание изменения результата' }), { target: { value: 'Бумажная контрольная' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Сохранить' }));
    expect(mutate.mock.calls[0][1]).toMatchObject({ mode: 'score', score: 0, responses: {}, time_precision: 'unknown' });
    expect(screen.queryByRole('textbox', { name: 'Ответ ученика 1' })).not.toBeInTheDocument();
  });
  it('изменение письменного текста снимает прежний ручной балл этого задания', () => {
    const mutate = show(review({ assignment: { id: 'a', state: 'submitted', revision: 5, responses: { 14: 'Прежнее' }, results: [{ key: '14', score: 2 }] } }));
    fireEvent.click(screen.getByRole('button', { name: 'Исправить ответы и баллы' }));
    expect(screen.getByRole('spinbutton', { name: 'Ручной балл 14' })).toHaveValue('2');
    fireEvent.change(screen.getByRole('textbox', { name: 'Ответ ученика 14' }), { target: { value: 'Новое' } });
    expect(screen.getByRole('spinbutton', { name: 'Ручной балл 14' })).toHaveValue('');
    fireEvent.change(screen.getByRole('textbox', { name: 'Основание изменения результата' }), { target: { value: 'Исправлена опечатка' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Сохранить' }));
    expect(mutate.mock.calls[0][1].marks.find(m => m.key === '14').score).toBeNull();
  });
  it('не предлагает восстановить отозванный зачёт и не даёт изменять результаты читателю', () => {
    show(review({ attempts: [{ id: 'old', status: 'annulled', credit_kind: 'daily' }] }), vi.fn(), { canEdit: false });
    expect(screen.queryByRole('button', { name: 'Восстановить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Внести вручную' })).not.toBeInTheDocument();
  });
});
