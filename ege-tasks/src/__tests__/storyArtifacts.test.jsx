import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { existsSync, readFileSync } from 'node:fs';
import { ARTIFACT_ART, artifactProgress } from '../utils/storyArtifacts';

const api = vi.hoisted(() => ({ getMyStoryAwards:vi.fn(), getAuthStudent:vi.fn(), getStoryArtifactImage:vi.fn(), saveStoryArtifact:vi.fn(), saveStory:vi.fn(), manageStory:vi.fn(), getMyStories:vi.fn(), submitStory:vi.fn(), getStoryMedia:vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload:vi.fn() }));
import StoryAwardCollection from '../components/stories/StoryAwardCollection';
import ArtifactEditor from '../components/workspace/stories/ArtifactEditor';
import ArtifactManager from '../components/workspace/stories/ArtifactManager';
import ArtifactImage from '../components/stories/ArtifactImage';
import StudentStoryViewer from '../components/stories/StudentStoryViewer';
import StoryEditor from '../components/workspace/stories/StoryEditor';

const artifact = { id:'seed', key:'dawn_seed', builtin_key:'dawn_seed', title:'Семя рассвета', description:'Внутри спит открытие', threshold:30, active:true, revision:1, image:'' };
const second = { ...artifact,id:'feather',key:'insight_feather',builtin_key:'insight_feather',title:'Перо озарения',threshold:60 };
const collection = () => ({ owner:'teacher',teacher_name:'Мария',points:10,artifacts:[{...artifact,unlocked:false},{...second,unlocked:false}] });
beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.getAuthStudent.mockReturnValue({ id:'student' });
  api.getMyStoryAwards.mockResolvedValue({ items:[],collections:[collection()] });
  api.getStoryArtifactImage.mockResolvedValue(new Blob(['image'],{type:'image/png'}));
  api.getStoryMedia.mockResolvedValue(new Blob(['image'],{type:'image/png'}));
  vi.stubGlobal('URL',class extends URL { static createObjectURL=vi.fn(()=> 'blob:artifact'); static revokeObjectURL=vi.fn(); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('накопительная коллекция ученика', () => {
  it('показывает будущие предметы и недостающие баллы до первой награды', async () => {
    render(<App><StoryAwardCollection /></App>);
    expect(await screen.findByText('Артефакты')).toBeInTheDocument();
    expect(screen.getByText('20 баллов')).toBeInTheDocument();
    expect(screen.getByText(/Получено 0 из 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:/Впереди.*Семя рассвета/}));
    expect(await screen.findByText('Внутри спит открытие')).toBeInTheDocument();
    expect(screen.getByText(/Откроется на 30 баллах/)).toBeInTheDocument();
  });
  it('показывает неполученные предметы серыми, сохраняя текстовый статус и серый крупный просмотр', async () => {
    const {container}=render(<App><StoryAwardCollection /></App>);
    await screen.findByText('Артефакты');
    expect(container.querySelector('.artifact-image--atlas').style.backgroundPosition).toBe('0% 0%');
    expect(container.querySelectorAll('.artifact-card--locked')).toHaveLength(2);
    const css=readFileSync('src/components/stories/artifacts.css','utf8');
    expect(css).toMatch(/\.artifact-card--locked \.artifact-image, \.artifact-detail--locked \.artifact-image\s*\{\s*filter:grayscale\(1\)/);
    fireEvent.click(screen.getByRole('button',{name:/Впереди.*Семя рассвета/}));
    expect(document.querySelector('.artifact-detail--locked')).toBeInTheDocument();
    expect(api.getMyStories).not.toHaveBeenCalled();
  });
  it('обновляет полученный артефакт при возвращении в приложение и не показывает баллы как старый значок', async () => {
    render(<App><StoryAwardCollection /></App>); await screen.findByText('Артефакты');
    api.getMyStoryAwards.mockResolvedValue({items:[{id:'points',key:'story_points',points:30}],collections:[{...collection(),points:30,artifacts:[{...artifact,unlocked:true,awarded_at:'2026-11-24T09:00:00Z'},second]}]});
    await act(async()=>window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText(/Получено 1 из 2/)).toBeInTheDocument();
    expect(screen.queryByText('Награды за сторис')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.artifact-card--unlocked')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button',{name:/Получено.*Семя рассвета/}));
    expect(await screen.findByText('Получено 24.11.2026')).toBeInTheDocument();
    expect(document.querySelector('.artifact-detail--locked')).not.toBeInTheDocument();
  });
  it('разделяет накопления разных учителей и полностью скрывает прежние значки', async () => {
    api.getMyStoryAwards.mockResolvedValue({items:[{id:'old',key:'eureka',story_title:'Старая задача',special:true}],collections:[collection(),{...collection(),owner:'teacher2',teacher_name:'Анна',points:40}]});
    render(<App><StoryAwardCollection /></App>);
    expect(await screen.findByText(/Мария · Получено/)).toBeInTheDocument();
    expect(screen.getByText(/Анна · Получено/)).toBeInTheDocument(); expect(screen.queryByText('Эврика')).not.toBeInTheDocument(); expect(screen.queryByText('Награды за сторис')).not.toBeInTheDocument();
  });
  it('убирает коллекцию и открытый просмотр после отзыва доступа, восстанавливает после включения', async () => {
    render(<App><StoryAwardCollection /></App>); await screen.findByText('Артефакты');
    fireEvent.click(screen.getByRole('button',{name:/Впереди.*Семя рассвета/}));
    expect(await screen.findByText('Внутри спит открытие')).toBeInTheDocument();
    api.getMyStoryAwards.mockResolvedValue({items:[{id:'old',key:'orbit'}],collections:[]});
    await act(async()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(screen.queryByText('Артефакты')).not.toBeInTheDocument());
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Орбита')).not.toBeInTheDocument();
    api.getMyStoryAwards.mockResolvedValue({collections:[collection()]});
    await act(async()=>window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText('Артефакты')).toBeInTheDocument();
  });
  it('показывает ошибку с повтором, затем восстанавливает коллекцию', async () => {
    api.getMyStoryAwards.mockRejectedValueOnce(new Error('Нет связи'));
    render(<App><StoryAwardCollection /></App>);
    fireEvent.click(await screen.findByRole('button',{name:'Повторить'}));
    expect(await screen.findByText('Артефакты')).toBeInTheDocument();
  });
  it('считает промежуток до следующего порога и завершённую коллекцию',()=>{
    expect(artifactProgress({...collection(),points:45,artifacts:[{...artifact,unlocked:true},second]})).toMatchObject({remaining:15,percent:50});
    expect(artifactProgress({...collection(),points:45,artifacts:[second,{...artifact,threshold:999,earned_threshold:30,unlocked:true}]})).toMatchObject({remaining:15,percent:50});
    expect(artifactProgress({...collection(),artifacts:[{...artifact,unlocked:true}]})).toMatchObject({next:undefined,percent:100});
  });
});
describe('редактор артефактов', () => {
  it('открывает редактирование существующей награды из каталога', async()=>{
    render(<App><ArtifactManager artifacts={[artifact]} onSaved={vi.fn()} /></App>);
    fireEvent.click(screen.getByRole('button',{name:'Редактировать: Семя рассвета'}));
    expect(await screen.findByLabelText('Название')).toHaveValue('Семя рассвета');
  });
  it('сохраняет изменения порога, легенды и состояния с исходной ревизией',async()=>{
    api.saveStoryArtifact.mockResolvedValue({...artifact,revision:2}); const saved=vi.fn();
    render(<App><ArtifactEditor artifact={artifact} onClose={vi.fn()} onSaved={saved} /></App>);
    fireEvent.change(screen.getByLabelText('Название'),{target:{value:'Искра открытия'}});
    fireEvent.change(screen.getByLabelText('Легенда'),{target:{value:'Новая легенда'}});
    fireEvent.change(screen.getByLabelText('Порог открытия · баллы'),{target:{value:'45'}});
    fireEvent.click(screen.getByRole('switch',{name:'Доступен для получения'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить артефакт'}));
    await waitFor(()=>expect(api.saveStoryArtifact).toHaveBeenCalledWith({id:'seed',revision:1,title:'Искра открытия',description:'Новая легенда',threshold:45,active:false,remove_image:false},null));
    expect(saved).toHaveBeenCalled();
  });
  it('требует изображение для нового предмета и отправляет выбранный файл',async()=>{
    api.saveStoryArtifact.mockResolvedValue({id:'custom'});
    render(<App><ArtifactEditor artifact={null} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    fireEvent.change(screen.getByLabelText('Название'),{target:{value:'Мой артефакт'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить артефакт'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Добавьте изображение'); expect(api.saveStoryArtifact).not.toHaveBeenCalled();
    const file=new File(['photo'],'mine.png',{type:'image/png'});
    fireEvent.change(screen.getByLabelText('Изображение'),{target:{files:[file]}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить артефакт'}));
    await waitFor(()=>expect(api.saveStoryArtifact).toHaveBeenCalledWith(expect.objectContaining({id:'',revision:0,title:'Мой артефакт'}),file));
  });
  it('отклоняет SVG и сохраняет введённые поля при серверном конфликте',async()=>{
    api.saveStoryArtifact.mockRejectedValue(new Error('Данные изменились'));
    render(<App><ArtifactEditor artifact={artifact} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    fireEvent.change(screen.getByLabelText('Изображение'),{target:{files:[new File(['<svg/>'],'bad.svg',{type:'image/svg+xml'})]}});
    expect(await screen.findByRole('alert')).toHaveTextContent('JPG, PNG или WebP');
    fireEvent.change(screen.getByLabelText('Название'),{target:{value:'Сохранить мою правку'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить артефакт'}));
    expect(await screen.findByText('Данные изменились')).toBeInTheDocument(); expect(screen.getByLabelText('Название')).toHaveValue('Сохранить мою правку');
  });
  it('возвращает исходную иллюстрацию и освобождает скачанные файлы',async()=>{
    const original={...artifact,image:'custom.png'};
    const {unmount}=render(<App><ArtifactEditor artifact={original} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    await waitFor(()=>expect(api.getStoryArtifactImage).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button',{name:'Вернуть исходную иллюстрацию'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить артефакт'}));
    await waitFor(()=>expect(api.saveStoryArtifact).toHaveBeenCalledWith(expect.objectContaining({remove_image:true}),null));
    unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:artifact');
  });
});
describe('баллы в редакторе сторис',()=>{
  const draft={id:'draft',revision:4,state:'draft',title:'Задача',media:'task.png',media_kind:'image',expires_at:'2099-01-01T00:00:00Z',groups:[]};
  const setup=()=>render(<App><StoryEditor initial={draft} groups={[]} settings={{enabled:false,groups:[]}} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
  it('сохраняет выбранные баллы и накопительный режим вместо прежней прямой награды',async()=>{
    api.saveStory.mockResolvedValue({...draft,revision:5}); setup();
    fireEvent.change(screen.getByLabelText('Баллы за верный ответ'),{target:{value:'15'}});
    fireEvent.change(screen.getByLabelText('Дополнительно за принятое решение'),{target:{value:'25'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить черновик'}));
    await waitFor(()=>expect(api.saveStory).toHaveBeenCalledWith(expect.objectContaining({id:'draft',revision:4,scoring_mode:'cumulative',answer_points:15,solution_points:25}),undefined,undefined));
  });
  it('просит заполнить очищенное поле баллов до отправки',async()=>{
    setup(); fireEvent.change(screen.getByLabelText('Баллы за верный ответ'),{target:{value:''}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить черновик'}));
    expect(await screen.findByText('Баллы за ответ и решение — целые числа от 1 до 100')).toBeInTheDocument(); expect(api.saveStory).not.toHaveBeenCalled();
  });
});
describe('редактирование опубликованной сторис', () => {
  const publication = {id:'published',revision:7,state:'published',title:'Исходное название',caption:'Исходная подпись',media:'task.png',media_kind:'image',expires_at:'2099-01-01T00:00:45Z',groups:['group1'],recipients_count:2,expected_answer:'24',answer_enabled:true,solution_enabled:true,scoring_mode:'cumulative',answer_points:15,solution_points:25,sound_enabled:false};
  const setup = (initial=publication) => { const onSaved=vi.fn(); render(<App><StoryEditor initial={initial} groups={[{id:'group1',name:'Класс',count:3}]} settings={{enabled:false,groups:[]}} onClose={vi.fn()} onSaved={onSaved} /></App>); return onSaved; };
  it('сохраняет правку публикации с ревизией без повторной публикации и потери точности срока', async () => {
    api.saveStory.mockResolvedValue({...publication,revision:8}); const onSaved=setup();
    fireEvent.change(screen.getByDisplayValue('Исходное название'),{target:{value:'Новое название'}});
    fireEvent.change(screen.getByDisplayValue('Исходная подпись'),{target:{value:'Новая подпись'}});
    fireEvent.click(screen.getByRole('checkbox',{name:'Разрешить исходную аудиодорожку'}));
    expect(screen.getByRole('checkbox',{name:'Короткий ответ'})).toBeDisabled();
    expect(screen.getByLabelText('Баллы за верный ответ')).toBeDisabled();
    expect(screen.getByDisplayValue('24')).toBeDisabled();
    expect(screen.queryByRole('button',{name:'Сохранить и опубликовать'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить изменения'}));
    await waitFor(()=>expect(api.saveStory).toHaveBeenCalledWith({id:'published',revision:7,title:'Новое название',caption:'Новая подпись',sound_enabled:true,media_layout:{fit:'cover',scale:1,x:50,y:50},expires_at:publication.expires_at,duration:0},undefined,undefined));
    expect(api.manageStory).not.toHaveBeenCalled(); expect(onSaved).toHaveBeenCalled();
  });
  it('даёт изменить срок завершённой сторис, не переоткрывая её', async () => {
    api.saveStory.mockResolvedValue({...publication,state:'closed',revision:8}); setup({...publication,state:'closed'});
    fireEvent.change(screen.getByDisplayValue('2099-01-01T03:00'),{target:{value:'2099-01-02T18:30'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить изменения'}));
    await waitFor(()=>expect(api.saveStory).toHaveBeenCalledWith(expect.objectContaining({expires_at:'2099-01-02T15:30:00.000Z'}),undefined,undefined));
    expect(api.manageStory).not.toHaveBeenCalled();
  });
  it('сохраняет введённую правку при конфликте ревизии', async () => {
    api.saveStory.mockRejectedValue(new Error('Данные изменились')); setup();
    fireEvent.change(screen.getByDisplayValue('Исходное название'),{target:{value:'Моя правка'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить изменения'}));
    expect(await screen.findByText('Данные изменились')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Моя правка')).toBeEnabled();
  });
  it('редактирует старую публикацию без перевода её начислений в новый режим', async () => {
    api.saveStory.mockResolvedValue({...publication,scoring_mode:'legacy'}); setup({...publication,scoring_mode:'legacy',points:10});
    expect(screen.getByText('Прежние условия: 10 баллов')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить изменения'}));
    await waitFor(()=>expect(api.saveStory).toHaveBeenCalled());
    expect(api.saveStory.mock.calls[0][0]).not.toHaveProperty('scoring_mode');
  });
});
describe('изображения и сообщение о начислении',()=>{
  it('не оставляет предыдущую картинку после замены имени файла',async()=>{
    const {rerender}=render(<ArtifactImage artifact={{...artifact,image:'old.png'}} />);
    await waitFor(()=>expect(document.querySelector('img')).toHaveAttribute('src','blob:artifact'));
    api.getStoryArtifactImage.mockImplementation(()=>new Promise(()=>{}));
    rerender(<ArtifactImage artifact={{...artifact,image:'new.png'}} />);
    expect(document.querySelector('img')).not.toBeInTheDocument(); expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
  it('имеет 15 иллюстраций в двух атласах с точной геометрией ячеек',()=>{
    expect(Object.keys(ARTIFACT_ART)).toHaveLength(15);
    expect(Object.values(ARTIFACT_ART).filter(([sheet])=>sheet==='first')).toHaveLength(6);
    expect(Object.values(ARTIFACT_ART).filter(([sheet])=>sheet==='second')).toHaveLength(9);
    const first=readFileSync('public/artifacts/first.png'), second=readFileSync('public/artifacts/second.png');
    expect(first.readUInt32BE(16)/first.readUInt32BE(20)).toBe(3/2);
    expect(second.readUInt32BE(16)).toBe(second.readUInt32BE(20));
  });
  // Скрипт деплоя вне Git (raspberry/ в .gitignore): в чистом worktree выпуска его нет.
  it.skipIf(!existsSync('../raspberry/deploy-student-to-vps.sh'))('публикует иллюстрации штатным ученическим скриптом до HTML и версии',()=>{
    const script=readFileSync('../raspberry/deploy-student-to-vps.sh','utf8');
    const loop=script.match(/for d in ([^;]+); do/), page=script.indexOf('"$DIST/student.html"');
    expect(loop?.[1].split(/\s+/)).toContain('artifacts');
    expect(page).toBeGreaterThan(loop.index);
  });
  it('показывает серверные баллы и открытый артефакт после верного ответа',async()=>{
    api.submitStory.mockResolvedValue({status:'correct',revision:1,attempts:1,points_delta:10,story_points:10,unlocked_artifacts:[artifact]});
    const story={id:'story',state:'published',expires_at:'2099-01-01T00:00:00Z',media:'task.png',media_kind:'image',answer_enabled:true,solution_enabled:true,answer_points:10,solution_points:20,scoring_mode:'cumulative',submissions:[]};
    render(<StudentStoryViewer stories={[story]} studentId="student" onClose={vi.fn()} onRefresh={vi.fn().mockResolvedValue()} />);
    fireEvent.click(screen.getByRole('button',{name:'Отправить ответ'})); fireEvent.change(screen.getByLabelText('Ответ'),{target:{value:'24'}});
    fireEvent.click(screen.getByRole('button',{name:'Отправить ответ'}));
    expect(await screen.findByText(/Верно! \+10 баллов.*Получен артефакт: Семя рассвета/)).toBeInTheDocument();
    expect(api.submitStory.mock.calls[0][0]).not.toHaveProperty('points');
  });
});
