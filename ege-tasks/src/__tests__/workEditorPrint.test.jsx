// «Распечатать» в «Моих работах» (v3.9.621): ?print=1 открывает сразу печатный
// лист, закрыли его — снова список. Из редактора лист закрывается в редактор.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const { api } = vi.hoisted(() => ({
  api: new Proxy({}, { get: () => () => Promise.resolve([]) }),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics: [], tags: [], subtopics: [] }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true }), useOptionalAuth: () => ({ canEdit: true }) }));
vi.mock('../hooks/useWorkClassGroups', () => ({ default: () => [] }));
vi.mock('../components/worksheet/WorkPrintPreview', () => ({
  default: ({ onClose }) => <button onClick={onClose}>Закрыть лист</button>,
}));
vi.mock('../components/worksheet/WorkLessonLinks', () => ({ default: () => null }));

const { default: WorkEditor } = await import('../components/WorkEditor');
const work = { id: 'w1', title: 'Логарифмы' };
const open = (search, props) => render(
  <App><MemoryRouter initialEntries={[`/app/works/w1/edit${search}`]}><Routes>
    <Route path="/app/works" element={<p>Список работ</p>} />
    <Route path="*" element={<WorkEditor work={work} meta={{ title: work.title, workClass: null, topic: null, timeLimit: null }} variants={[]} setVariants={() => {}} sessions={[]} {...props} />} />
  </Routes></MemoryRouter></App>,
);
afterEach(cleanup);

it('из списка — сразу лист, после него — список', async () => {
  open('?print=1');
  fireEvent.click(await screen.findByRole('button', { name: 'Закрыть лист' }));
  expect(await screen.findByText('Список работ')).toBeTruthy();
});

it('если с листа поправили работу — остаётся редактор, чтобы сохранить', async () => {
  open('?print=1', { dirty: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Закрыть лист' }));
  expect(screen.queryByText('Список работ')).toBeNull();
  expect(screen.getByDisplayValue('Логарифмы')).toBeTruthy();
});

it('без метки в адресе открывается редактор', () => {
  open('');
  expect(screen.queryByRole('button', { name: 'Закрыть лист' })).toBeNull();
});
