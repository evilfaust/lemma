import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';

const api = vi.hoisted(() => ({ getMyLessons:vi.fn(), getRecentStudentAttempts:vi.fn(), getMyStereoFeed:vi.fn(), getMyDailyTestSummary:vi.fn(), getLessonClassmates:vi.fn(), getMyStories:vi.fn(), getStoryMedia:vi.fn() }));
vi.mock('../shared/services/pocketbase',()=>({api,default:{}}));
import StudentHome from '../components/student/StudentHome';

const story={id:'story',state:'published',expires_at:'2099-01-01T00:00:00Z',title:'Сторис',media:'cover.png',media_kind:'image'};
const response=items=>({items,server_time:new Date().toISOString()});
let styles;
beforeEach(()=>{
  Object.values(api).forEach(fn=>fn.mockReset());
  api.getMyLessons.mockResolvedValue(null);api.getRecentStudentAttempts.mockResolvedValue([]);api.getMyStereoFeed.mockResolvedValue(null);
  api.getMyDailyTestSummary.mockResolvedValue({has_tests:false});api.getLessonClassmates.mockResolvedValue({students:[]});
  api.getMyStories.mockResolvedValue(response([]));api.getStoryMedia.mockResolvedValue(new Blob(['image'],{type:'image/png'}));
  vi.stubGlobal('URL',class extends URL{static createObjectURL=vi.fn(()=>'blob:story');static revokeObjectURL=vi.fn();});
  styles=document.createElement('style');
  styles.textContent=['src/StudentApp.css','src/components/student/studentHome.css','src/components/stories/studentStories.css'].map(p=>readFileSync(p,'utf8')).join('\n');
  document.head.append(styles);
});
afterEach(()=>{cleanup();styles.remove();vi.unstubAllGlobals();vi.restoreAllMocks();});
const home=()=>render(<StudentHome student={{id:'student',name:'Олег Павлюченко',avatar_badge:'crown'}} isDark={false} onToggleTheme={vi.fn()} onLogout={vi.fn()} onChangePassword={vi.fn()} go={vi.fn()} hasSummer={false} />);

describe('профиль и асинхронный кружок сторис в шапке',()=>{
  it('оставляет профиль последним и сохраняет его фокус при появлении и исчезновении сторис',async()=>{
    let resolveStories;api.getMyStories.mockImplementationOnce(()=>new Promise(resolve=>{resolveStories=resolve;}));
    home();const profile=screen.getByRole('button',{name:'Профиль'}),actions=profile.parentElement;
    profile.focus();expect(actions.lastElementChild).toBe(profile);
    await act(async()=>resolveStories(response([story])));
    const ring=await screen.findByRole('button',{name:'Сторис учителя: 1'});
    expect(ring.nextElementSibling).toBe(profile);expect(actions.lastElementChild).toBe(profile);
    expect(profile).toHaveFocus();expect(screen.getByRole('img',{name:'Корона'})).toBeInTheDocument();
    await act(async()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Сторис учителя: 1'})).not.toBeInTheDocument());
    expect(screen.getByRole('button',{name:'Профиль'})).toBe(profile);expect(actions.lastElementChild).toBe(profile);
    fireEvent.click(profile);expect(await screen.findByRole('menuitem',{name:/Мой аватар/})).toBeInTheDocument();
  });
  it('сохраняет квадратный профиль, размер нажатия и пространство под самый высокий элемент',async()=>{
    api.getMyStories.mockResolvedValue(response([story]));home();
    const ring=await screen.findByRole('button',{name:'Сторис учителя: 1'}),profile=screen.getByRole('button',{name:'Профиль'});
    const avatarStyle=getComputedStyle(profile),actionsStyle=getComputedStyle(profile.parentElement),ringStyle=getComputedStyle(ring);
    expect(avatarStyle.width).toBe(avatarStyle.height);expect(parseFloat(avatarStyle.height)).toBeGreaterThanOrEqual(44);
    expect(actionsStyle.alignItems).toBe('center');
    expect(parseFloat(actionsStyle.minHeight)).toBeGreaterThanOrEqual(parseFloat(ringStyle.height));
    const themeStyle=getComputedStyle(screen.getByRole('button',{name:'Тёмная тема'}));
    expect(parseFloat(themeStyle.width)).toBeGreaterThanOrEqual(44);expect(themeStyle.height).toBe(themeStyle.width);
    const thumbStyle=getComputedStyle(ring.firstElementChild);
    expect(ringStyle.boxSizing).toBe('border-box');expect(thumbStyle.boxSizing).toBe('border-box');
    expect(parseFloat(thumbStyle.width)+parseFloat(ringStyle.paddingLeft)+parseFloat(ringStyle.paddingRight)).toBeLessThanOrEqual(parseFloat(ringStyle.width));
  });
});
