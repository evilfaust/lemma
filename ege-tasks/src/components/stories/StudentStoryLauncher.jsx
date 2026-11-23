import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import { storyIsOpen } from '../../utils/stories';
import { StoryImage } from './StoryAssets';
import './studentStories.css';

const StudentStoryViewer = lazy(() => import('./StudentStoryViewer'));
export default function StudentStoryLauncher({ studentId }) {
  const [data, setData] = useState({ items: [], offset: 0 }), [open, setOpen] = useState(false);
  const refresh = useCallback(async () => {
    if (typeof api.getMyStories !== 'function') return;
    const value = await api.getMyStories();
    setData({ items: value.items || [], offset: Date.parse(value.server_time) - Date.now() || 0 });
  }, [studentId]);
  useEffect(() => { setData({ items: [], offset: 0 }); setOpen(false); }, [studentId]);
  useEffect(() => {
    let active = true, busy = false;
    const load = async () => {
      if (busy || document.hidden || typeof api.getMyStories !== 'function') return;
      busy = true;
      try { const value = await api.getMyStories(); if (active) setData({ items: value.items || [], offset: Date.parse(value.server_time) - Date.now() || 0 }); }
      catch (error) { if (active && [401, 403, 404].includes(error?.status)) { setData({ items: [], offset: 0 }); setOpen(false); } }
      finally { busy = false; }
    };
    load();
    const interval = setInterval(load, open ? 15000 : 60000);
    window.addEventListener('focus', load); document.addEventListener('visibilitychange', load);
    return () => { active = false; clearInterval(interval); window.removeEventListener('focus', load); document.removeEventListener('visibilitychange', load); };
  }, [studentId, open]);
  const items = data.items.filter(story => storyIsOpen(story, Date.now() + data.offset));
  useEffect(() => { if (!items.length) setOpen(false); }, [items.length]);
  if (!items.length) return null;
  const first = items[0];
  return <>
    <button type="button" className="student-stories-ring" aria-label={`Сторис учителя: ${items.length}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span className="student-stories-thumb"><StoryImage record={first} field={first.poster ? 'poster' : 'media'} alt="Превью сторис" /></span><span className="student-stories-count">{items.length}</span>
    </button>
    {open && <Suspense fallback={<span role="status">Открываем сторис…</span>}><StudentStoryViewer stories={items} studentId={studentId} offset={data.offset} onClose={() => setOpen(false)} onRefresh={refresh} /></Suspense>}
  </>;
}
