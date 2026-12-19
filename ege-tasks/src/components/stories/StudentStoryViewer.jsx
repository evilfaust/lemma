import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CameraOutlined, CloseOutlined, EyeOutlined, LeftOutlined, MessageOutlined, MutedOutlined, PauseOutlined, PlayCircleOutlined, RightOutlined, SoundOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { STORY_STATUS, storyMediaStyle, storyCanResubmit, storyError, storyIsOpen, storyRemaining, validateStoryPhotos, compressStoryPhoto } from '../../utils/stories';
import { storySubmissionSummary } from '../../utils/storyReplies';
import { useStoryAsset } from './StoryAssets';
import LemMascot from '../student/LemMascot';
import './studentStories.css';

export default function StudentStoryViewer({ stories, studentId, offset = 0, startId = '', onClose, onRefresh }) {
  const [id, setId] = useState(stories.some(s => s.id === startId) ? startId : stories[0]?.id), [paused, setPaused] = useState(false), [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0), [loaded, setLoaded] = useState(false), [broken, setBroken] = useState(false);
  const [composer, setComposer] = useState(''), [answer, setAnswer] = useState(''), [comment, setComment] = useState(''), [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [noticeLem, setNoticeLem] = useState(false), [local, setLocal] = useState({});
  const [clock, setClock] = useState(Date.now());
  const root = useRef(null), video = useRef(null), input = useRef(null), opener = useRef(document.activeElement), controls = useRef({});
  const composerReturn = useRef(''), viewed = useRef(new Set()), streamRetry = useRef(0), resumeAt = useRef(0);
  const [streamRefresh, setStreamRefresh] = useState(0);
  // «Рассмотреть задание»: шапка и низ убираются. hold — пока палец на экране,
  // sticky — по кнопке в шапке до тапа по кадру или Escape.
  const [peek, setPeek] = useState(''), [captionOpen, setCaptionOpen] = useState(false), [captionLong, setCaptionLong] = useState(false);
  const holdTimer = useRef(0), holdUsed = useRef(false), captionRef = useRef(null), peekButton = useRef(null);
  const index = stories.findIndex(s => s.id === id), story = stories[index];
  const closed = !story || !storyIsOpen(story, clock + offset);
  const asset = useStoryAsset(closed ? null : story, 'media', '', streamRefresh);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const currentSubmission = story && (local[`${story.id}-${composer}`] || story.submissions?.find(s => s.kind === composer));
  useBlockAppReload(Boolean(composer) || busy);
  const close = () => {
    if (peek) { endPeek(); return; }
    if (busy) return;
    if (composer && (answer || comment || photos.length) && !window.confirm('Закрыть сторис? Неотправленные данные будут потеряны.')) return;
    onClose();
  };
  function endPeek() {
    const wasSticky = peek === 'sticky';
    setPeek('');
    if (wasSticky) requestAnimationFrame(() => peekButton.current?.focus());
  }
  function holdStart(e) {
    holdUsed.current = false;
    if (composer || busy || peek === 'sticky' || e.button > 0) return;
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => { holdUsed.current = true; setPeek('hold'); }, 280);
  }
  function holdEnd() {
    clearTimeout(holdTimer.current);
    setPeek(p => p === 'hold' ? '' : p);
  }
  // Отпущенный после удержания палец — не «следующая сторис»; тап в режиме
  // просмотра возвращает подписи, а не листает.
  function mediaClickCapture(e) {
    if (!holdUsed.current && peek !== 'sticky') return;
    e.preventDefault(); e.stopPropagation();
    holdUsed.current = false;
    if (peek === 'sticky') endPeek();
  }
  useEffect(() => () => clearTimeout(holdTimer.current), []);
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
    setProgress(0); setLoaded(false); setBroken(false); setPaused(Boolean(reducedMotion)); setMuted(true); setComposer('');
    setPeek(''); setCaptionOpen(false);
    streamRetry.current = 0; resumeAt.current = 0;
  }, [id]);
  // Учителю видно, кто открыл сторис. Отметка — один раз за показ.
  useEffect(() => {
    if (!story || closed || story.viewed || viewed.current.has(story.id) || typeof api.recordStoryView !== 'function') return;
    viewed.current.add(story.id);
    api.recordStoryView(story.id).catch(() => viewed.current.delete(story.id));
  }, [story?.id, closed]);
  // Ссылка на видео живёт несколько минут: при сбое берём новую и продолжаем с того же места.
  function videoFailed(e) {
    if (streamRetry.current < 1) { streamRetry.current += 1; resumeAt.current = e.currentTarget.currentTime || 0; setStreamRefresh(n => n + 1); return; }
    setBroken(true); setPaused(true);
  }
  function videoLoaded(e) {
    if (resumeAt.current) { e.currentTarget.currentTime = resumeAt.current; resumeAt.current = 0; }
    setLoaded(true);
  }
  useEffect(() => {
    if (composer) { composerReturn.current = composer; (input.current || root.current?.querySelector('[data-story-composer] button'))?.focus(); }
    else if (composerReturn.current) { root.current?.querySelector(`[data-story-compose="${composerReturn.current}"]`)?.focus(); composerReturn.current = ''; }
  }, [composer]);
  // В каждой сторис — задание, поэтому сами они не перелистываются: фото
  // остаётся на экране, пока ученик не перейдёт дальше, видео замирает в конце.
  useEffect(() => {
    if (!story) { onClose(); return undefined; }
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [story?.id]);
  useEffect(() => { if (loaded && story?.media_kind !== 'video') setProgress(100); }, [loaded, story?.id]);
  useEffect(() => {
    if (!video.current) return;
    if (paused || composer || closed || peek === 'hold') video.current.pause();
    else video.current.play()?.catch(() => setPaused(true));
  }, [paused, composer, closed, peek, asset.url]);
  // Подпись — одной строкой; «ещё» появляется, только если она не влезла.
  useLayoutEffect(() => {
    const el = captionRef.current;
    if (!el || captionOpen) return;
    setCaptionLong(el.scrollWidth > el.clientWidth + 1);
  }, [story?.id, story?.caption, captionOpen]);
  useEffect(() => { if (closed) { setPaused(true); setComposer(''); } }, [closed]);
  async function submit(e) {
    e.preventDefault(); if (busy || closed) return;
    setBusy(true); setError('');
    try {
      let ready = photos;
      if (composer === 'solution') {
        ready = await Promise.all(photos.map(photo => compressStoryPhoto(photo)));
        const problem = validateStoryPhotos(ready); if (problem) { setError(problem); return; }
      }
      const result = await api.submitStory({ story: story.id, kind: composer, answer, comment, photos: ready, revision: currentSubmission?.revision || 0 });
      setLocal(previous => ({ ...previous, [`${story.id}-${composer}`]: result }));
      // Ответ принят или ушёл учителю — Лем благодарит (v3.9.587); за неверный — нет.
      setNoticeLem(result.status !== 'incorrect');
      setNotice(result.status === 'correct' ? (story.scoring_mode === 'cumulative'
        ? `Верно! +${Math.max(0, result.points_delta || 0)} баллов.${result.unlocked_artifacts?.length ? ` Получен артефакт: ${result.unlocked_artifacts.map(a => a.title).join(', ')}.` : story.solution_enabled && composer === 'answer' ? ` За принятое решение — ещё ${story.solution_points} баллов.` : ''}`
        : story.award_mode === 'solution' && composer === 'answer' ? 'Ответ верный. Для начисления баллов пришли решение.' : `Верно! +${Math.max(0, result.points_delta || 0)} баллов.`)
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
  const framed = story.media_layout?.fit === 'contain';
  const summary = storySubmissionSummary(story, local);
  const hasSound = story.media_kind === 'video' && story.sound_enabled;
  return createPortal(<div ref={root} tabIndex={-1} className={`student-story-viewer${framed ? ' ssv--framed' : ''}${peek ? ' is-peek' : ''}`} role="dialog" aria-modal="true" aria-label="Сторис учителя">
    <header className="ssv-header" aria-hidden={Boolean(composer)}><div className="ssv-segments" aria-label={`История ${index + 1} из ${stories.length}`}>{stories.map((s, i) => <span key={s.id}><span style={{ width: `${i < index ? 100 : i === index ? progress : 0}%` }} /></span>)}</div>
      <div className="ssv-author"><span className="ssv-avatar">{story.teacher_name?.[0] || 'У'}</span><div><b>{story.teacher_name || 'Твой учитель'}</b><small>{remaining}</small></div>
        <button type="button" ref={peekButton} disabled={Boolean(composer)} onClick={() => { setPeek('sticky'); root.current?.focus(); }} aria-label="Рассмотреть задание" title="Рассмотреть задание (или удерживай палец на экране)"><EyeOutlined aria-hidden="true" /></button>
        {hasSound && <button type="button" aria-label={muted ? 'Включить звук' : 'Выключить звук'} aria-pressed={!muted} onClick={() => setMuted(v => !v)}>{muted ? <MutedOutlined aria-hidden="true" /> : <SoundOutlined aria-hidden="true" />}</button>}
        {story.media_kind === 'video' && <button type="button" disabled={Boolean(composer)} onClick={() => setPaused(v => !v)} aria-label={paused ? 'Продолжить сторис' : 'Пауза'}>{paused ? <PlayCircleOutlined aria-hidden="true" /> : <PauseOutlined aria-hidden="true" />}</button>}
        <button type="button" data-story-close onClick={close} aria-label="Закрыть сторис" disabled={busy}><CloseOutlined aria-hidden="true" /></button>
      </div>
    </header>
    <>
      <div className="ssv-media" aria-hidden={Boolean(composer)} onPointerDown={holdStart} onPointerUp={holdEnd} onPointerCancel={holdEnd} onPointerLeave={holdEnd} onClickCapture={mediaClickCapture} onContextMenu={e => e.preventDefault()}>
        {asset.url && !broken && (story.media_kind === 'video' ? <video key={id} ref={video} style={storyMediaStyle(story.media_layout)} src={asset.url} playsInline autoPlay muted={muted || !story.sound_enabled} preload="auto" onLoadedData={videoLoaded} onTimeUpdate={e => setProgress(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration * 100 : 0)} onEnded={() => setPaused(true)} onError={videoFailed} /> : <img style={storyMediaStyle(story.media_layout)} src={asset.url} alt={story.caption || story.title} draggable={false} onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />)}
        {(!loaded || asset.error || broken) && <span className="ssv-loading" role="status">{asset.error || (broken ? 'Не удалось показать медиафайл' : 'Загружаем сторис…')}</span>}
        {!composer && <><button type="button" className="ssv-prev" disabled={index === 0} onClick={() => navigate(-1)} aria-label="Предыдущая сторис"><LeftOutlined aria-hidden="true" /></button><button type="button" className="ssv-next" onClick={() => navigate(1)} aria-label="Следующая сторис"><RightOutlined aria-hidden="true" /></button></>}
      </div>
      <footer className="ssv-footer" aria-hidden={Boolean(composer)}>
        <div className={`ssv-caption${captionOpen ? ' is-open' : ''}`}>
          {story.caption && <div className="ssv-caption-row"><p ref={captionRef}>{story.caption}</p>{(captionLong || captionOpen) && <button type="button" className="ssv-more" aria-expanded={captionOpen} onClick={() => setCaptionOpen(v => !v)}>{captionOpen ? 'Свернуть' : 'ещё'}</button>}</div>}
          <div className="ssv-meta"><span className="ssv-reward">{story.scoring_mode === 'cumulative'
            ? <>{story.answer_enabled ? `Ответ: ${story.answer_points}` : ''}{story.answer_enabled && story.solution_enabled ? ' · ' : ''}{story.solution_enabled ? `Решение: ${story.answer_points + story.solution_points}` : ''} баллов{story.earned_points ? ` · Получено ${story.earned_points}` : ''}</>
            : <>{story.points} баллов{story.award_mode === 'solution' ? ' за принятое решение' : ' за верный ответ или решение'}</>}</span>
            {summary.length > 0 && <ul className="ssv-my-status" aria-label="Мои отправки">{summary.map((item, i) => <li key={item.kind || i} className={`ssv-my-status--${item.status}`}><b>{item.text}</b></li>)}</ul>}
          </div>
          {summary.filter(item => item.feedback).map((item, i) => <p key={item.kind || i} className="ssv-feedback">Учитель: {item.feedback}</p>)}
        </div>
        {closed ? <p role="status">Приём ответов завершён</p> : <div className="ssv-answer-actions">{story.answer_enabled && <button type="button" data-story-compose="answer" onClick={() => openComposer('answer')}><MessageOutlined aria-hidden="true" /> Отправить ответ</button>}{story.solution_enabled && <button type="button" data-story-compose="solution" onClick={() => openComposer('solution')}><CameraOutlined aria-hidden="true" /> Отправить решение</button>}</div>}
      </footer>
    </>
    {notice && !composer && <div className={`ssv-notice${noticeLem ? ' ssv-notice--lem' : ''}`} role="status">{noticeLem && <LemMascot pose="gratitude" size={64} className="ssv-notice-lem" animate />}<span>{notice}</span></div>}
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
