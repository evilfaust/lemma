// Окна каникулярного задания (v3.9.660): подбор по ошибкам и правка работы на месте.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../services/pocketbase';
import PracticeModal from '../components/workspace/summer/PracticeModal';
import WorkTasksDrawer from '../components/workspace/summer/WorkTasksDrawer';

const { referenceData, practice, similar } = vi.hoisted(() => ({
  referenceData: {
    topics: [{ id: 't1', title: 'Проценты', exam_type: 'ege_base', ege_number: 15 }], egeBaseTopics: [], subtopics: [], tags: [], years: [], sources: [],
  },
  practice: { loadExternalWeaknessData: vi.fn(async () => null), loadStudentPractice: vi.fn() },
  similar: { postSimilar: vi.fn() },
}));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => referenceData }));
vi.mock('../hooks/useStudentWeaknessProfile', () => practice);
vi.mock('../utils/similarService', () => similar);

const task = (n) => ({ id: `task${n}`, code: `Б15-00${n}`, topic: 't1', statement_md: `Условие номер ${n}`, answer: String(n) });
const student = { id: 's1', name: 'Иванов Иван' };
const show = (ui) => render(<App><MemoryRouter>{ui}</MemoryRouter></App>);

beforeEach(() => {
  vi.restoreAllMocks();
  practice.loadExternalWeaknessData.mockResolvedValue(null);
  practice.loadStudentPractice.mockResolvedValue({
    profile: [{ topicId: 't1', status: 'red', attempts: 5, correct: 1, title: 'Проценты' }],
    history: { seen: new Set(['task1']), mistakes: new Map([['t1', [{ id: 'task1', code: 'Б15-001', subtopics: [] }]]]) },
  });
  similar.postSimilar.mockImplementation(async (url) => (url === '/remediation'
    ? { groups: [{ source: { task_id: 'task1', code: 'Б15-001' }, picks: [{ task_id: 'task2' }] }] } : { pairs: [], items: [] }));
  for (const [name, value] of Object.entries({
    getProgramItems: [], getTasks: [1, 2, 3, 4, 5, 6].map(task), getCampaignPrograms: {}, getCampaignProgramItems: [], getAttemptsBySessions: [],
    createWork: { id: 'new' }, createVariant: {}, createSession: { id: 'ns' }, createProgramItem: { id: 'ni' }, updateVariant: {}, updateSession: {}, updateProgramItem: {},
    getWork: { id: 'w', title: 'Личная работа · Иванов Иван · Этап' }, getAttemptsCountByWork: 0, getSessionsByWork: [{ id: 'ses' }],
    getVariantsByWork: [{ id: 'v1', number: 1, tasks: ['task1', 'task2'], order: [], expand: { tasks: [task(1), task(2)] } }],
    getVariantsByWorks: [{ id: 'v1', number: 1, work: 'w', tasks: [] }], getTasksByIds: [],
  })) vi.spyOn(api, name).mockResolvedValue(value);
});

describe('PracticeModal', () => {
  it('подбирает по ошибке, решённое не даёт, создаёт работу с именем в папке задания', async () => {
    const onDone = vi.fn();
    show(<PracticeModal open student={student} group={{ grade: 11 }} campaign={{ id: 'c', title: '11 БАЗА (зима)' }} getProgram={async () => ({ id: 'p' })} onClose={() => {}} onDone={onDone} />);
    await screen.findByText('Условие номер 2');
    expect(screen.queryByText('Условие номер 1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Создать работу' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.createWork.mock.calls[0][0]).toMatchObject({ title: 'Личная работа · Иванов Иван · Работа над ошибками', folder: '11 БАЗА (зима)' });
    expect(api.createSession.mock.calls[0][0].student_title).toBe('Работа над ошибками');
  });

  it('результаты не прочитались — не «ничего не решал»', async () => {
    practice.loadStudentPractice.mockRejectedValue(new Error('сеть'));
    show(<PracticeModal open student={student} getProgram={vi.fn()} onClose={() => {}} onDone={() => {}} />);
    await screen.findByText('Не удалось прочитать результаты ученика.');
  });
});

describe('WorkTasksDrawer', () => {
  const item = { id: 'i', session: 'ses', title: 'Этап', params: { workId: 'w' } };
  const open = (onChanged = vi.fn()) => {
    show(<WorkTasksDrawer target={{ item }} student={student} campaign={null} onClose={() => {}} onChanged={onChanged} />);
    return onChanged;
  };

  it('убрать задачу и переименовать — одной кнопкой', async () => {
    const onChanged = open();
    await screen.findByText('Условие номер 2');
    fireEvent.click(screen.getByLabelText('Убрать задачу 1'));
    fireEvent.change(screen.getByLabelText('Название для ученика'), { target: { value: 'Проценты' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.updateVariant).toHaveBeenCalledWith('v1', expect.objectContaining({ tasks: ['task2'] }));
    expect(api.updateSession).toHaveBeenCalledWith('ses', { student_title: 'Проценты' });
    expect(api.createWork).not.toHaveBeenCalled();
  });

  it('ученик начал — состав заперт, пояснение править можно', async () => {
    api.getAttemptsBySessions.mockResolvedValue([{ id: 'a', session: 'ses' }]);
    open();
    await screen.findByText(/Ученик уже начал эту работу/);
    expect(screen.queryByLabelText('Убрать задачу 1')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Добавить задачи' })).toBeNull();
    expect(screen.getByLabelText('Изменить задачу 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Пояснение ученику')).toBeEnabled();
  });
});
