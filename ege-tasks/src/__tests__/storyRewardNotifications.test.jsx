import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import StoryRewardCards from '../components/stories/StoryRewardCards';
import AchievementGallery from '../components/student/AchievementGallery';
import { recentStoryRewards } from '../utils/storyArtifacts';

const { api } = vi.hoisted(() => ({ api: {
  getAuthStudent: vi.fn(), getMyStoryAwards: vi.fn(), seeStoryAwards: vi.fn(),
  getAchievements: vi.fn(), getAttemptsByStudentAll: vi.fn(), getAttemptsByDeviceAll: vi.fn(),
} }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));
const now = Date.parse('2026-11-25T10:00:00Z');
const artifact = { id:'seed',key:'dawn_seed',builtin_key:'dawn_seed',title:'Семя рассвета',description:'Внутри спит открытие',threshold:30,active:true,unlocked:true,unlock_id:'unlock',seen_at:'' };
const collection = () => ({ owner:'teacher',teacher_name:'Мария',points:30,artifacts:[artifact,{...artifact,key:'next',title:'Перо озарения',threshold:60,unlocked:false,unlock_id:''}],notices:[{id:'notice',kind:'solution',story_title:'Найди x',points:20,seen_at:''}] });
const response = collections => ({ collections,server_time:new Date(now).toISOString() });
const received = () => ({ ...collection(),artifacts:collection().artifacts.map(a=>({...a,seen_at:new Date(now).toISOString()})),notices:collection().notices.map(n=>({...n,seen_at:new Date(now).toISOString()})) });
beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear(); localStorage.clear();
  vi.spyOn(Date,'now').mockReturnValue(now);
  api.getAuthStudent.mockReturnValue({id:'student'});
  api.getMyStoryAwards.mockResolvedValue(response([collection()]));
  api.seeStoryAwards.mockImplementation(async()=>{
    const value=response([received()]); api.getMyStoryAwards.mockResolvedValue(value); return value;
  });
  api.getAchievements.mockResolvedValue([]); api.getAttemptsByStudentAll.mockResolvedValue([]); api.getAttemptsByDeviceAll.mockResolvedValue([]);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe('вручение наград сторис',()=>{
  it('показывает вручение по нажатию, сохраняет карточку после него и открывает коллекцию',async()=>{
    const onOpenCollection=vi.fn(); render(<StoryRewardCards studentId="student" onOpenCollection={onOpenCollection} />);
    fireEvent.click(await screen.findByRole('button',{name:'Посмотреть награду'}));
    expect(await screen.findByText('Внутри спит открытие')).toBeInTheDocument();
    await waitFor(()=>expect(api.seeStoryAwards).toHaveBeenCalledWith(['unlock'],['notice']));
    expect(await screen.findByRole('button',{name:'Посмотреть ещё раз'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Продолжить'}));
    fireEvent.click(screen.getByRole('button',{name:'Посмотреть ещё раз'}));
    fireEvent.click(await screen.findByRole('button',{name:'В коллекцию'}));
    expect(onOpenCollection).toHaveBeenCalledOnce();
  });
  it('оставляет непросмотренное без ограничения и убирает просмотренное ровно через 24 часа',()=>{
    expect(recentStoryRewards([collection()],now+30*86400000)).toHaveLength(1);
    expect(recentStoryRewards([received()],now+86400000-1)).toHaveLength(1);
    expect(recentStoryRewards([received()],now+86400000)).toHaveLength(0);
    const revoked={...collection(),artifacts:collection().artifacts.map(a=>({...a,unlocked:false})),notices:[]};
    expect(recentStoryRewards([revoked],now)).toHaveLength(0);
  });
  it('после повторного входа показывает уже вручённое и получает просмотр с сервера',async()=>{
    api.getMyStoryAwards.mockResolvedValue(response([received()]));
    render(<StoryRewardCards studentId="student" />);
    expect(await screen.findByRole('button',{name:'Посмотреть ещё раз'})).toBeInTheDocument();
    expect(api.seeStoryAwards).not.toHaveBeenCalled();
  });
  it('показывает начисление без нового артефакта и объединяет проверки одного учителя',async()=>{
    api.getMyStoryAwards.mockResolvedValue(response([{...collection(),artifacts:[],notices:[{id:'a',kind:'solution',points:20,story_title:'Первая'},{id:'b',kind:'solution',points:30,story_title:'Вторая'}]}]));
    render(<StoryRewardCards studentId="student" />);
    expect(await screen.findByText('Решение принято')).toBeInTheDocument();
    expect(screen.getByText('Мария · +50 баллов')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Посмотреть награду'}));
    expect(api.seeStoryAwards).toHaveBeenCalledWith([],['a','b']);
  });
  it('убирает карточку и открытый просмотр после отзыва доступа',async()=>{
    render(<StoryRewardCards studentId="student" />);
    fireEvent.click(await screen.findByRole('button',{name:'Посмотреть награду'}));
    await screen.findByRole('button',{name:'Посмотреть ещё раз'});
    api.getMyStoryAwards.mockResolvedValue(response([]));
    await act(async()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Посмотреть ещё раз'})).not.toBeInTheDocument());
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('при ошибке сохранения оставляет награду непросмотренной и позволяет повторить',async()=>{
    api.seeStoryAwards.mockRejectedValueOnce(new Error('Нет связи'));
    render(<StoryRewardCards studentId="student" />);
    fireEvent.click(await screen.findByRole('button',{name:'Посмотреть награду'}));
    fireEvent.click(await screen.findByRole('button',{name:'Повторить'}));
    expect(await screen.findByRole('button',{name:'Посмотреть ещё раз'})).toBeInTheDocument();
  });
  it('сразу убирает награду при отказе доступа во время вручения',async()=>{
    api.seeStoryAwards.mockRejectedValueOnce(Object.assign(new Error('Нет доступа'),{status:404}));
    render(<StoryRewardCards studentId="student" />);
    fireEvent.click(await screen.findByRole('button',{name:'Посмотреть награду'}));
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Посмотреть награду'})).not.toBeInTheDocument());
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
describe('переход к артефактам в шапке достижений',()=>{
  it('виден и выключен при закрытом доступе, даже если достижений пока нет',async()=>{
    api.getMyStoryAwards.mockResolvedValue(response([]));
    render(<AchievementGallery studentSession={{attempt:null}} />);
    expect(await screen.findByRole('button',{name:'Артефакты'})).toBeDisabled();
    expect(screen.getByText('Пока недоступны')).toBeInTheDocument();
  });
  it('включён без активной сторис, прокручивает и фокусирует коллекцию; отключается после отзыва',async()=>{
    const scroll=vi.fn(); const original=HTMLElement.prototype.scrollIntoView; HTMLElement.prototype.scrollIntoView=scroll;
    try {
      render(<AchievementGallery studentSession={{attempt:null}} />);
      const jump=await screen.findByRole('button',{name:'Артефакты'});
      await waitFor(()=>expect(jump).toBeEnabled()); fireEvent.click(jump);
      expect(scroll).toHaveBeenCalledWith(expect.objectContaining({block:'start'}));
      expect(screen.getByLabelText('Коллекция артефактов')).toHaveFocus();
      api.getMyStoryAwards.mockResolvedValue(response([]));
      await act(async()=>window.dispatchEvent(new Event('focus')));
      await waitFor(()=>expect(jump).toBeDisabled());
    } finally { HTMLElement.prototype.scrollIntoView=original; }
  });
});
