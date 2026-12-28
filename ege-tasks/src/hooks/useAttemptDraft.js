import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { draftAnswers, editDraft, hasUnsaved, mergeDrafts, packDraft, readDraft } from '../utils/attemptDraft';
import { noteServerTime, serverNow } from '../utils/sessionDeadline';

const SAVE_MS = 2000;
const RETRY_MS = 10000;

function readLocal(key) {
  try { return readDraft(JSON.parse(localStorage.getItem(key) || 'null')); } catch { return {}; }
}
function writeLocal(key, map) {
  try { localStorage.setItem(key, JSON.stringify(packDraft(map))); } catch { /* приватный режим, нет места */ }
}

/**
 * Ответы начатой попытки: сразу на устройство, раз в 2 секунды — в попытку на
 * сервер; введённое на другом устройстве подхватывается при опросе выдачи.
 *
 * saveState: idle — вводить ещё не начали · saving · saved · failed (ответы на
 * устройстве, отправка повторяется сама).
 * pause() — остановить запись на время сдачи, resume() — вернуть.
 *
 * 🚨 Экран монтировать с key={attempt.id}: черновик читается один раз.
 */
export default function useAttemptDraft(attempt, storageKey) {
  const id = attempt?.id;
  const [draft, setDraft] = useState(() => mergeDrafts(readLocal(storageKey), readDraft(attempt?.draft)));
  const [saveState, setSaveState] = useState(() => (Object.keys(readDraft(attempt?.draft)).length ? 'saved' : 'idle'));
  const latest = useRef(draft);
  const onServer = useRef(readDraft(attempt?.draft));
  const timer = useRef(null);
  const request = useRef(null);
  const paused = useRef(false);

  const save = useCallback(async (options) => {
    clearTimeout(timer.current);
    timer.current = null;
    if (!id || paused.current || request.current || !hasUnsaved(latest.current, onServer.current)) return;
    const sent = latest.current;
    setSaveState('saving');
    let wait = SAVE_MS;
    try {
      request.current = api.updateAttempt(id, { draft: packDraft(sent) }, options);
      const saved = await request.current;
      noteServerTime(saved?.updated);
      onServer.current = mergeDrafts(onServer.current, sent);
      setSaveState('saved');
    } catch {
      wait = RETRY_MS;
      setSaveState('failed');
    }
    request.current = null;
    // Пока сохраняли, ученик мог вписать ещё.
    if (!paused.current && !timer.current && hasUnsaved(latest.current, onServer.current)) timer.current = setTimeout(save, wait);
  }, [id]);

  const schedule = useCallback(() => {
    if (!timer.current && !paused.current) timer.current = setTimeout(save, SAVE_MS);
  }, [save]);

  const commit = useCallback((next) => {
    latest.current = next;
    setDraft(next);
    writeLocal(storageKey, next);
  }, [storageKey]);

  const setAnswer = useCallback((taskId, value) => {
    commit(editDraft(latest.current, taskId, value, serverNow()));
    schedule();
  }, [commit, schedule]);

  // Черновик попытки перечитан: взять новое с другого устройства, дослать своё.
  useEffect(() => {
    const server = readDraft(attempt?.draft);
    onServer.current = server;
    if (hasUnsaved(server, latest.current)) commit(mergeDrafts(latest.current, server));
    if (hasUnsaved(latest.current, server)) schedule();
  }, [attempt?.draft, commit, schedule]);

  // Свернули приложение или закрывают вкладку — не ждём двух секунд.
  useEffect(() => {
    paused.current = false;
    const onHide = () => { if (document.visibilityState === 'hidden') save({ keepalive: true }); };
    const onOnline = () => save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      clearTimeout(timer.current);
      timer.current = null;
      paused.current = true;
    };
  }, [save]);

  const pause = useCallback(async () => {
    paused.current = true;
    clearTimeout(timer.current);
    timer.current = null;
    await Promise.resolve(request.current).catch(() => {});
  }, []);
  const resume = useCallback(() => {
    paused.current = false;
    if (hasUnsaved(latest.current, onServer.current)) schedule();
  }, [schedule]);
  const forget = useCallback(() => {
    try { localStorage.removeItem(storageKey); } catch { /* приватный режим */ }
  }, [storageKey]);

  const answers = useMemo(() => draftAnswers(draft), [draft]);
  return { answers, setAnswer, saveState, pause, resume, forget };
}
