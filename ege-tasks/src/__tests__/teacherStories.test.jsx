import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => ({ getStoryManagement: vi.fn(), saveStorySettings: vi.fn(), getStoryMedia: vi.fn(), manageStory: vi.fn(), reviewStorySubmission: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const auth = vi.hoisted(() => ({ isSuperAdmin: false }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
import StoryReview from '../components/workspace/stories/StoryReview';
import StoriesPage from '../components/workspace/stories/StoriesPage';
const fixture = () => ({ settings: { enabled: false, groups: [], revision: 0 }, groups: [{ id: 'group1', name: 'Пилот', count: 2 }, { id: 'group2', name: '11 А', count: 24 }], stories: [], submissions: [], awards: [] });
beforeEach(() => { auth.isSuperAdmin = false; Object.values(api).forEach(fn => fn.mockReset()); api.getStoryManagement.mockResolvedValue(fixture()); api.saveStorySettings.mockImplementation(async values => ({ ...values, revision: values.revision + 1 })); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('группы коллег у superadmin', () => {
  it('обычному учителю переключатель не показывается', async () => {
    render(<App><StoriesPage /></App>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Доступ' }));
    await screen.findByRole('switch', { name: 'Доступ: Пилот' });
    expect(screen.queryByRole('switch', { name: 'Показать группы коллег' })).not.toBeInTheDocument();
    expect(api.getStoryManagement).toHaveBeenCalledWith('', { allGroups: false });
  });
  it('superadmin запрашивает чужие группы только по переключателю и видит пометку', async () => {
    auth.isSuperAdmin = true;
    api.getStoryManagement.mockImplementation(async (_, { allGroups }) => ({ ...fixture(), groups: allGroups ? [...fixture().groups, { id: 'g3', name: '9 Б', count: 20, own: false }] : fixture().groups }));
    render(<App><StoriesPage /></App>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Доступ' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Показать группы коллег' }));
    await waitFor(() => expect(api.getStoryManagement).toHaveBeenLastCalledWith('', { allGroups: true }));
    expect(await screen.findByText(/группа коллеги/)).toBeInTheDocument();
  });
});
describe('пилот сторис учителя', () => {
  it('показывает выключенный доступ и не включает группы при открытии страницы', async () => {
    render(<App><StoriesPage /></App>);
    await screen.findByText('Ученикам ничего не показывается');
    fireEvent.click(screen.getByRole('tab', { name: 'Доступ' }));
    expect(await screen.findByRole('switch', { name: 'Показывать сторис ученикам' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Доступ: Пилот' })).not.toBeChecked(); expect(api.saveStorySettings).not.toHaveBeenCalled();
  });
  it('включает только явно выбранную группу, сохраняя общий выключатель', async () => {
    render(<App><StoriesPage /></App>); await screen.findByText('Ученикам ничего не показывается');
    fireEvent.click(screen.getByRole('tab', { name: 'Доступ' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Доступ: Пилот' }));
    await waitFor(() => expect(api.saveStorySettings).toHaveBeenCalledWith({ enabled: false, groups: ['group1'], revision: 0 }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Доступ: Пилот' })).toBeChecked());
    expect(screen.getByRole('switch', { name: 'Доступ: 11 А' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Показывать сторис ученикам' })).not.toBeChecked();
  });
  it('не подтверждает локально настройку, которую сервер отклонил', async () => {
    api.saveStorySettings.mockRejectedValue(new Error('Нет права управлять сторис'));
    render(<App><StoriesPage /></App>); await screen.findByText('Ученикам ничего не показывается');
    fireEvent.click(screen.getByRole('tab', { name: 'Доступ' })); fireEvent.click(await screen.findByRole('switch', { name: 'Показывать сторис ученикам' }));
    expect(await screen.findByText('Нет права управлять сторис')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Показывать сторис ученикам' })).not.toBeChecked();
  });
  it('предлагает редактировать опубликованные и завершённые сторис', async () => {
    api.getStoryManagement.mockResolvedValue({...fixture(),stories:[{id:'published',title:'Опубликованная',state:'published',groups:[],expires_at:'2099-01-01T00:00:00Z'},{id:'closed',title:'Завершённая',state:'closed',groups:[],expires_at:'2099-01-01T00:00:00Z'}]});
    render(<App><StoriesPage /></App>);
    await screen.findByText('Опубликованная');
    expect(screen.getAllByRole('button',{name:'Редактировать'})).toHaveLength(2);
    expect(screen.queryByRole('button',{name:'Посмотреть'})).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button',{name:'Редактировать'})[0]);
    expect(await screen.findByRole('button',{name:'Сохранить изменения'})).toBeInTheDocument();
  });
  it('не предлагает прежние особые награды при проверке верного решения', () => {
    render(<App><StoryReview submission={{id:'reply',status:'correct',kind:'answer',answer:'24',photos:[],student_name:'Ученик'}} story={{title:'Задача'}} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    expect(screen.queryByRole('button',{name:'Выдать особую награду'})).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Верно · начислить баллы'})).toBeInTheDocument();
  });

});
