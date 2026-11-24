import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CameraOutlined, CloseOutlined, LeftOutlined, MessageOutlined, PauseOutlined, PlayCircleOutlined, RightOutlined, SoundOutlined, TrophyOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { STORY_REWARDS, STORY_STATUS, storyCanResubmit, storyError, storyIsOpen, storyRemaining, validateStoryPhotos } from '../../utils/stories';
import { useStoryAsset } from './StoryAssets';
import StoryBadge from './StoryBadge';
import './studentStories.css';

const StoryBoard = lazy(() => import('./StoryBoard'));
export default function StudentStoryViewer({ stories, studentId, offset = 0, onClose, onRefresh }) {
  const [id, setId] = useState(stories[0]?.id), [paused, setPaused] = useState(false), [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0), [loaded, setLoaded] = useState(false), [broken, setBroken] = useState(false);
  const [composer, setComposer] = useState(''), [board, setBoard] = useState(false), [answer, setAnswer] = useState(''), [comment, setComment] = useState(''), [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [local, setLocal] = useState({});
  const [clock, setClock] = useState(Date.now());
  const root = useRef(null), video = useRef(null), input = useRef(null), opener = useRef(document.activeElement), elapsed = useRef(0), controls = useRef({});
  const composerReturn = useRef('');
  const index = stories.findIndex(s => s.id === id), story = stories[index];
  const closed = !story || !storyIsOpen(story, clock + offset);
  const asset = useStoryAsset(closed ? null : story);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const currentSubmission = story && (local[`${story.id}-${composer}`] || story.submissions?.find(s => s.kind === composer));
  useBlockAppReload(Boolean(composer) || busy);
  const close = () => {
    if (busy) return;
    if (composer && (answer || comment || photos.length) && !window.confirm('Закрыть сторис? Неотправленные данные будут потеряны.')) return;
    onClose();
  };
  function navigate(direction) {
    if (composer || busy) return;
    const next = index + direction;
    if (next < 0 || next >= stories.length) { if (direction > 0) onClose(); return; }
    setId(stories[next].id); setAnswer(''); setComment(''); setPhotos([]); setNotice(''); setError('');
  }
  controls.current = { navigate, close };
  useEffect(() => {
    const bodyOverflow = document.body.style.overflow;
    const app = document.getElementById('root'), previousInert = app?.inert;
    if (app) app.inert = true;
    document.body.style.overflow = 'hidden';
    root.current?.querySelector('[data-story-close]')?.focus();
    const keydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); controls.current.close(); }
      if (e.key === 'Tab') {
        const area = root.current?.querySelector('[data-story-composer]') || root.current;
        const nodes = [...(area?.querySelectorAll('button,input,textarea') || [])].filter(node => !node.disabled && node.getClientRects().length);
        const first = nodes[0], last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = bodyOverflow; if (app) app.inert = previousInert; document.removeEventListener('keydown', keydown); opener.current?.focus?.(); };
  }, []);
  useEffect(() => {
    elapsed.current = 0; setProgress(0); setLoaded(false); setBroken(false); setPaused(Boolean(reducedMotion)); setMuted(true); setComposer(''); setBoard(false);
  }, [id]);
  useEffect(() => {
    if (composer) { composerReturn.current = composer; (input.current || root.current?.querySelector('[data-story-composer] button'))?.focus(); }
    else if (composerReturn.current) { root.current?.querySelector(`[data-story-compose="${composerReturn.current}"]`)?.focus(); composerReturn.current = ''; }
  }, [composer]);
  useEffect(() => {
    if (!story) { onClose(); return undefined; }
    const interval = setInterval(() => {
      setClock(Date.now());
      if (!paused && !composer && !board && loaded && !document.hidden && story.media_kind !== 'video') {
        elapsed.current += 100; setProgress(Math.min(100, elapsed.current / 300));
        if (elapsed.current >= 30000) { elapsed.current = 0; controls.current.navigate(1); }
      }
    }, 100);
    return () => clearInterval(interval);
  }, [story?.id, paused, composer, board, loaded]);
  useEffect(() => {
    if (!video.current) return;
    if (paused || composer || board || closed) video.current.pause();
    else video.current.play()?.catch(() => setPaused(true));
  }, [paused, composer, board, closed, asset.url]);
  useEffect(() => { if (closed) { setPaused(true); setComposer(''); } }, [closed]);
  async function submit(e) {
    e.preventDefault(); if (busy || closed) return;
    if (composer === 'solution') { const problem = validateStoryPhotos(photos); if (problem) { setError(problem); return; } }
    setBusy(true); setError('');
    try {
      const result = await api.submitStory({ story: story.id, kind: composer, answer, comment, photos, revision: currentSubmission?.revision || 0 });
      setLocal(previous => ({ ...previous, [`${story.id}-${composer}`]: result }));
      setNotice(result.status === 'correct' ? (story.scoring_mode === 'cumulative'
        ? `Верно! +${Math.max(0, result.points_delta || 0)} баллов.${result.unlocked_artifacts?.length ? ` Получен артефакт: ${result.unlocked_artifacts.map(a => a.title).join(', ')}.` : story.solution_enabled && composer === 'answer' ? ` За принятое решение — ещё ${story.solution_points} баллов.` : ''}`
        : story.award_mode === 'solution' && composer === 'answer' ? 'Ответ верный. Для награды пришли решение.' : `Верно! Твоя награда — «${STORY_REWARDS[story.reward_key]?.title}».`)
        : result.status === 'incorrect' ? (result.attempts < 2 ? 'Пока неверно. Осталась одна попытка.' : 'Попытки закончились.') : 'Отправлено учителю на проверку');
      setComposer(''); setAnswer(''); setComment(''); setPhotos([]); await onRefresh().catch(() => {});
    } catch (err) { setError(storyError(err)); if ([401, 403, 404].includes(err?.status)) onRefresh().catch(() => {}); }
    finally { setBusy(false); }
  }
  function openComposer(kind) {
    const previous = local[`${story.id}-${kind}`] || story.submissions?.find(s => s.kind === kind);
    setComposer(kind); setAnswer(previous?.answer || ''); setComment(previous?.comment || ''); setPhotos([]); setError('');
  }
  if (!story) return null;
  const remaining = storyRemaining(story, clock + offset);
  return createPortal(<div ref={root} className="student-story-viewer" role="dialog" aria-modal="true" aria-label="Сторис учителя">
    <header className="ssv-header" aria-hidden={Boolean(composer)}><div className="ssv-segments" aria-label={`История ${index + 1} из ${stories.length}`}>{stories.map((s, i) => <span key={s.id}><span style={{ width: `${i < index ? 100 : i === index ? progress : 0}%` }} /></span>)}</div>
      <div className="ssv-author"><span className="ssv-avatar">{story.teacher_name?.[0] || 'У'}</span><div><b>{story.teacher_name || 'Твой учитель'}</b><small>{remaining}</small></div>
        <button type="button" disabled={Boolean(composer)} onClick={() => setPaused(v => !v)} aria-label={paused ? 'Продолжить сторис' : 'Пауза'}>{paused ? <PlayCircleOutlined aria-hidden="true" /> : <PauseOutlined aria-hidden="true" />}</button>
        <button type="button" data-story-close onClick={close} aria-label="Закрыть сторис" disabled={busy}><CloseOutlined aria-hidden="true" /></button>
      </div>
    </header>
    {board ? <section className="ssv-board"><button type="button" onClick={() => setBoard(false)}>‹ К сторис</button><h2>Доска почёта</h2><Suspense fallback={<span>Загружаем…</span>}><StoryBoard storyId={story.id} studentId={studentId} /></Suspense></section> : <>
      <div className="ssv-media" aria-hidden={Boolean(composer)}>
        {asset.url && !broken && (story.media_kind === 'video' ? <video key={id} ref={video} src={asset.url} playsInline autoPlay muted={muted || !story.sound_enabled} preload="auto" onLoadedData={() => setLoaded(true)} onTimeUpdate={e => setProgress(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration * 100 : 0)} onEnded={() => navigate(1)} onError={() => { setBroken(true); setPaused(true); }} /> : <img src={asset.url} alt={story.caption || story.title} onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />)}
        {(!loaded || asset.error || broken) && <span className="ssv-loading" role="status">{asset.error || (broken ? 'Не удалось показать медиафайл' : 'Загружаем сторис…')}</span>}
        {!composer && <><button type="button" className="ssv-prev" disabled={index === 0} onClick={() => navigate(-1)} aria-label="Предыдущая сторис"><LeftOutlined aria-hidden="true" /></button><button type="button" className="ssv-next" onClick={() => navigate(1)} aria-label="Следующая сторис"><RightOutlined aria-hidden="true" /></button></>}
      </div>
      <div className="ssv-caption"><p>{story.caption}</p><span className="ssv-reward">{story.scoring_mode === 'cumulative'
        ? <>{story.answer_enabled ? `Ответ: ${story.answer_points}` : ''}{story.answer_enabled && story.solution_enabled ? ' · ' : ''}{story.solution_enabled ? `Решение: ${story.answer_points + story.solution_points}` : ''} баллов{story.earned_points ? ` · Получено ${story.earned_points}` : ''}</>
        : <><StoryBadge rewardKey={story.reward_key} small />{STORY_REWARDS[story.reward_key]?.title} · {story.points} очков</>}</span></div>
      <footer className="ssv-footer" aria-hidden={Boolean(composer)}><div className="ssv-extra-actions"><button type="button" onClick={() => setBoard(true)} disabled={Boolean(composer)}><TrophyOutlined aria-hidden="true" /> Доска почёта</button>{story.media_kind === 'video' && story.sound_enabled && <button type="button" aria-label={muted ? 'Включить звук' : 'Выключить звук'} aria-pressed={!muted} onClick={() => setMuted(v => !v)}><SoundOutlined aria-hidden="true" /> {muted ? 'Без звука' : 'Со звуком'}</button>}</div>
        {closed ? <p role="status">Приём ответов завершён</p> : <div className="ssv-answer-actions">{story.answer_enabled && <button type="button" data-story-compose="answer" onClick={() => openComposer('answer')}><MessageOutlined aria-hidden="true" /> Отправить ответ</button>}{story.solution_enabled && <button type="button" data-story-compose="solution" onClick={() => openComposer('solution')}><CameraOutlined aria-hidden="true" /> Отправить решение</button>}</div>}
      </footer>
    </>}
    {notice && !composer && <div className="ssv-notice" role="status">{notice}</div>}
    {composer && !closed && <div className="ssv-composer-backdrop"><section className="ssv-composer" data-story-composer aria-label={composer === 'answer' ? 'Отправить ответ' : 'Отправить решение'}>
      <div className="ssv-composer-title"><h2>{composer === 'answer' ? 'Твой ответ' : 'Твоё решение'}</h2><button type="button" disabled={busy} onClick={() => setComposer('')} aria-label="Закрыть отправку"><CloseOutlined aria-hidden="true" /></button></div>
      {currentSubmission && <p>{STORY_STATUS[currentSubmission.status]}{currentSubmission.feedback ? ` · ${currentSubmission.feedback}` : ''}</p>}
      {currentSubmission?.status === 'correct' ? <p>Верный результат уже принят.</p> : !storyCanResubmit(currentSubmission, composer === 'answer' && story.answer_attempt_limit === 2) ? <p>Попытки закончились.</p> : <form onSubmit={submit}>
        {composer === 'answer' ? <label>Ответ<input ref={input} value={answer} onChange={e => setAnswer(e.target.value)} maxLength={100} required disabled={busy} autoComplete="off" /></label> : <><label>Фотографии решения · от 1 до 3<input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => setPhotos(Array.from(e.target.files || []))} disabled={busy} /></label><label>Комментарий<textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} disabled={busy} /></label></>}
        {error && <p role="alert" className="ssv-error">{error}</p>}<button type="submit" className="ssv-send" disabled={busy}>{busy ? 'Отправляем…' : composer === 'answer' ? 'Отправить ответ' : 'Отправить решение'}</button>
        <small>{composer === 'answer' ? `Осталось попыток: ${(story.answer_attempt_limit || 5) - (currentSubmission?.attempts || 0)}. ` : ''}{remaining}.</small>
      </form>}
    </section></div>}
  </div>, document.body);
}
