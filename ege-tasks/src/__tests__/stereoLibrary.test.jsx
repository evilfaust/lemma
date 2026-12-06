import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { manualLink, manualIdFromPath } from '../utils/stereo';

const mockApi = vi.hoisted(() => ({
  getStereoScenes: vi.fn(),
  getStereoScene: vi.fn(),
  createStereoScene: vi.fn(),
  updateStereoScene: vi.fn(),
  deleteStereoScene: vi.fn(),
  getPublicStereoScene: vi.fn(),
  getCubeManualAssignment: vi.fn(),
  saveCubeManualAssignment: vi.fn(),
  getAssignedCubeManuals: vi.fn(),
  getTeachingGroups: vi.fn(),
  getStudents: vi.fn(),
}));
vi.mock('../shared/services/pocketbase', () => ({ api: mockApi, default: {} }));

// eslint-disable-next-line import/first
import StereoLibrary from '../components/stereo/StereoLibrary';
// eslint-disable-next-line import/first
import StudentStereoManual from '../components/stereo/StudentStereoManual';
import StudentCubeManualSet from '../components/stereo/StudentCubeManualSet';
import { manualSetIdFromPath } from '../utils/stereo/manualSetLink';

const cube = { kind: 'cube', a: 4 };
const ops = [
  { id: 'a', type: 'pointOnLine', name: 'M', ref: ['A', 'A1'], t: 0.5, ratio: [1, 1], note: 'середина бокового ребра' },
  { id: 'b', type: 'pointOnLine', name: 'N', ref: ['C', 'C1'], t: 0.5, ratio: [1, 1] },
  { id: 'c', type: 'segment', ref: ['M', 'N'] },
];

describe('ссылки пособия', () => {
  it('адрес и разбор', () => {
    expect(manualLink('abcdefghijklmno').short).toBe('student.oipav.ru/s/abcdefghijklmno');
    expect(manualIdFromPath('/s/abcdefghijklmno')).toBe('abcdefghijklmno');
    expect(manualIdFromPath('/student/s/abcdefghijklmno/')).toBe('abcdefghijklmno');
    expect(manualIdFromPath('/s/short')).toBeNull();
    expect(manualIdFromPath('/b/10a')).toBeNull();
  });
});

describe('библиотека', () => {
  beforeEach(() => Object.values(mockApi).forEach((f) => f.mockReset()));
  const props = (over = {}) => ({
    open: true, onClose: vi.fn(), scene: { body: cube, ops }, camera: { yaw: 1, pitch: 2, zoom: 1 },
    currentDoc: null, dirty: true, onOpen: vi.fn(), onSaved: vi.fn(), canEdit: true, ...over,
  });

  it('без миграции — подсказка', async () => {
    mockApi.getStereoScenes.mockResolvedValue(null);
    render(<AntApp><StereoLibrary {...props()} /></AntApp>);
    await act(async () => {});
    expect(screen.getByText(/появится после обновления базы/)).toBeTruthy();
  });

  it('сохранить новый — с ракурсом; открыть ученикам', async () => {
    mockApi.getStereoScenes.mockResolvedValue([{ id: 'abcdefghijklmno', title: 'Сечение куба', public: false, updated: '2026-09-27 10:00:00.000Z' }]);
    mockApi.createStereoScene.mockResolvedValue({ id: 'zzzzzzzzzzzzzzz', title: 'Новый' });
    mockApi.updateStereoScene.mockResolvedValue({});
    const p = props();
    render(<AntApp><StereoLibrary {...p} /></AntApp>);
    await act(async () => {});
    fireEvent.change(screen.getByPlaceholderText(/Название, например/), { target: { value: 'Новый' } });
    await act(async () => { fireEvent.click(screen.getByText('Сохранить')); });
    expect(mockApi.createStereoScene).toHaveBeenCalledWith({ title: 'Новый', scene: p.scene, camera: p.camera });
    expect(p.onSaved).toHaveBeenCalledWith({ id: 'zzzzzzzzzzzzzzz', title: 'Новый' });

    await act(async () => { fireEvent.click(screen.getByRole('switch')); });
    expect(mockApi.updateStereoScene).toHaveBeenCalledWith('abcdefghijklmno', { public: true });
    expect(screen.getByLabelText('Скопировать ссылку')).toBeTruthy();
  });

  it('открыть сохранённый без несохранённых изменений — сразу', async () => {
    mockApi.getStereoScenes.mockResolvedValue([{ id: 'abcdefghijklmno', title: 'Сечение куба', updated: '' }]);
    mockApi.getStereoScene.mockResolvedValue({ id: 'abcdefghijklmno', title: 'Сечение куба', scene: { body: cube, ops } });
    const p = props({ dirty: false });
    render(<AntApp><StereoLibrary {...p} /></AntApp>);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByText('Сечение куба')); });
    expect(p.onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'abcdefghijklmno' }));
  });

  it('готовое пособие сохраняется в библиотеку со сценой и условием', async () => {
    mockApi.getStereoScenes.mockResolvedValue([]);
    mockApi.createStereoScene.mockImplementation(async (data) => ({
      ...data, id: 'abcdefghijklmno', public: false, groups: [],
    }));
    render(<AntApp><StereoLibrary {...props()} /></AntApp>);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Сечения куба · 15 построений' }));
    expect(screen.getByText(/Данные точки/)).toBeTruthy();
    expect(mockApi.createStereoScene).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Сохранить в мою библиотеку' })); });
    expect(mockApi.createStereoScene).toHaveBeenCalledOnce();
    expect(mockApi.createStereoScene).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Сечения куба · 01. Две точки на одной грани',
      note: expect.stringContaining('Постройте сечение MPR'),
      scene: expect.objectContaining({ ops: expect.arrayContaining([expect.objectContaining({ name: 'P', given: true })]) }),
    }));
    expect(screen.getByRole('button', { name: 'Уже в библиотеке' })).toBeDisabled();
    expect(mockApi.updateStereoScene).not.toHaveBeenCalled();
  });

  it('учитель назначает общий комплект классу и отдельному ученику', async () => {
    mockApi.getStereoScenes.mockResolvedValue([]);
    mockApi.getCubeManualAssignment.mockResolvedValue(null);
    mockApi.getTeachingGroups.mockResolvedValue([{ id: 'group', name: '10 А' }]);
    mockApi.getStudents.mockResolvedValue([{ id: 'student', name: 'Ученик', username: 'login' }]);
    mockApi.saveCubeManualAssignment.mockImplementation(async (_, draft) => ({ id: 'abcdefghijklmno', ...draft }));
    render(<AntApp><StereoLibrary {...props()} /></AntApp>);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Назначить подборку классу или ученику' })); });
    const save = screen.getByRole('button', { name: 'Сохранить адресатов' });
    expect(save).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Классы' }));
    fireEvent.click(screen.getByText('10 А'));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Отдельные ученики' }));
    fireEvent.click(screen.getByText('Ученик · login'));
    await act(async () => { fireEvent.click(save); });
    expect(mockApi.saveCubeManualAssignment).toHaveBeenCalledWith(undefined, { groups: ['group'], students: ['student'] });
    const link = screen.getByRole('searchbox', { name: 'Ссылка на подборку' });
    expect(link).toHaveValue('https://student.oipav.ru/student/stereo-set/abcdefghijklmno');
    expect(manualSetIdFromPath(new URL(link.value).pathname)).toBe('abcdefghijklmno');
    expect(mockApi.createStereoScene).not.toHaveBeenCalled();
    expect(mockApi.updateStereoScene).not.toHaveBeenCalled();
  });
});

describe('подборка для ученика', () => {
  beforeEach(() => mockApi.getAssignedCubeManuals.mockReset());

  it('все построения по одной ссылке, при смене исходные данные и нумерация сбрасываются', async () => {
    mockApi.getAssignedCubeManuals.mockResolvedValue({ id: 'abcdefghijklmno' });
    render(<StudentCubeManualSet id="abcdefghijklmno" />);
    await act(async () => {});
    expect(mockApi.getAssignedCubeManuals).toHaveBeenCalledWith('abcdefghijklmno');
    expect(screen.getAllByRole('option')).toHaveLength(15);
    expect(screen.getByRole('group', { name: 'Сечения из задач на площадь' })).toBeTruthy();
    expect(screen.getByText('шаг 0 из 4')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Следующий шаг'));
    expect(screen.getByText('шаг 1 из 4')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Построение'), { target: { value: '9' } });
    expect(screen.getByText('шаг 0 из 16')).toBeTruthy();
    expect(screen.getByText(/Найдите единственную пару данных точек/)).toBeTruthy();
    expect(screen.getByLabelText('Предыдущий шаг')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Построение'), { target: { value: '14' } });
    expect(screen.getByText('шаг 0 из 13')).toBeTruthy();
    expect(screen.getByText(/В единичном кубе K, L и M/)).toBeTruthy();
    expect(mockApi.getAssignedCubeManuals).toHaveBeenCalledOnce();
  });

  it('постороннему по ссылке построения не показываются', async () => {
    mockApi.getAssignedCubeManuals.mockResolvedValue(null);
    render(<StudentCubeManualSet id="abcdefghijklmno" />);
    await act(async () => {});
    expect(screen.getByText(/Подборка недоступна/)).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});

describe('пособие ученика', () => {
  beforeEach(() => Object.values(mockApi).forEach((f) => f.mockReset()));

  it('листаем шаги с подписями', async () => {
    mockApi.getPublicStereoScene.mockResolvedValue({
      id: 'abcdefghijklmno', title: 'Сечение куба', scene: { body: cube, ops }, camera: { yaw: 30, pitch: 20, zoom: 1 },
    });
    render(<StudentStereoManual id="abcdefghijklmno" />);
    await act(async () => {});
    expect(screen.getByText('Сечение куба')).toBeTruthy();
    expect(screen.getByText('шаг 0 из 3')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Следующий шаг'));
    expect(screen.getByText('середина бокового ребра')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('шаг 3 из 3')).toBeTruthy();
    expect(screen.getByLabelText('Следующий шаг').disabled).toBe(true);
  });

  it('закрытая ссылка', async () => {
    mockApi.getPublicStereoScene.mockResolvedValue(null);
    render(<StudentStereoManual id="abcdefghijklmno" />);
    await act(async () => {});
    expect(screen.getByText('Пособие недоступно')).toBeTruthy();
  });

  it('показывает исходные точки с условием и считает только шаги решения', async () => {
    mockApi.getPublicStereoScene.mockResolvedValue({
      id: 'abcdefghijklmno', title: 'Готовое построение', note: 'Постройте сечение.',
      scene: { body: cube, ops: [
        { ...ops[0], given: true },
        { ...ops[1], given: true },
        { ...ops[2], note: 'Соединим точки на грани.' },
      ] },
    });
    render(<StudentStereoManual id="abcdefghijklmno" />);
    await act(async () => {});
    expect(screen.getByText('шаг 0 из 1')).toBeTruthy();
    expect(screen.getByText('Постройте сечение.')).toBeTruthy();
    expect(screen.getByLabelText('Предыдущий шаг')).toBeDisabled();
    expect(screen.queryByText('середина бокового ребра')).toBeNull();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('шаг 1 из 1')).toBeTruthy();
    expect(screen.getByText('Соединим точки на грани.')).toBeTruthy();
    expect(screen.getByLabelText('Следующий шаг')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Предыдущий шаг'));
    expect(screen.getByText('Постройте сечение.')).toBeTruthy();
    expect(screen.getByLabelText('Предыдущий шаг')).toBeDisabled();
  });

  it('режим разреза доступен со шага, на котором появилось сечение', async () => {
    mockApi.getPublicStereoScene.mockResolvedValue({
      id: 'abcdefghijklmno',
      scene: { body: cube, ops: [{ id: 'cut', type: 'section', pts: ['A', 'C', 'C1'] }] },
    });
    render(<StudentStereoManual id="abcdefghijklmno" />);
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /Раздвинуть части/ })).toBeNull();
    fireEvent.click(screen.getByLabelText('Следующий шаг'));
    fireEvent.click(screen.getByRole('button', { name: /Раздвинуть части/ }));
    expect(screen.getByRole('img', { name: 'Вторая часть тела' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Предыдущий шаг'));
    expect(screen.queryByRole('img', { name: 'Вторая часть тела' })).toBeNull();
  });
});
