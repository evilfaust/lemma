import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../shared/services/pocketbase';
import { clampCamera } from '../utils/stereo/camera';

const ROOM_KEY = 'stereo.roomId';

/**
 * Эфир стереочертежа — сторона учителя.
 *
 * Держит список комнат и выбранную комнату; пока идёт эфир, каждое изменение
 * сцены уходит в запись комнаты. Записи идут ОЧЕРЕДЬЮ: пока летит одна,
 * следующие правки сливаются в одну (последняя версия сцены побеждает) —
 * ученик не получит журнал «из прошлого» из-за гонки запросов.
 *
 * rooms === null — коллекции нет (миграция не применена): эфир недоступен,
 * редактор работает как раньше.
 *
 * «Все смотрят сюда» (lead): пока включено, ракурс учителя уходит в эфир
 * непрерывно (не чаще раза в LEAD_MS, последний — всегда), а у учеников
 * вращение заблокировано. Флаг живёт в той же записи: camera.lead. Вместе с
 * ракурсом едет и второе окно учителя (вынос, развёртка): camera.side.
 */
export const LEAD_MS = 120;
const RETRY_MAX_MS = 15000;

/** Сбой связи или сервера — повторим; отказ (4xx: нет прав, нет комнаты) повтор не исправит. */
const isTemporary = (e) => {
  const status = Number(e?.status) || 0;
  return status < 400 || status >= 500 || status === 408 || status === 429;
};

const camPatch = (camera, on, side) => ({
  camera: { ...clampCamera(camera), seq: Date.now(), lead: !!on, ...(side ? { side } : {}) },
});

export default function useStereoLive({ scene, enabled = true }) {
  const [rooms, setRooms] = useState(undefined);
  const [roomId, setRoomId] = useState(() => {
    try { return localStorage.getItem(ROOM_KEY) || ''; } catch { return ''; }
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await api.getStereoRooms();
      setRooms(list);
      setError('');
    } catch (e) {
      setRooms([]);
      setError(e?.message || 'Не удалось загрузить комнаты');
    }
  }, [enabled]);

  useEffect(() => { reload(); }, [reload]);

  const room = useMemo(
    () => (Array.isArray(rooms) ? rooms.find((r) => r.id === roomId) || rooms[0] || null : null),
    [rooms, roomId],
  );
  const isLive = !!room?.live;

  const selectRoom = useCallback((id) => {
    setRoomId(id);
    try { localStorage.setItem(ROOM_KEY, id); } catch { /* приватный режим */ }
  }, []);

  // --- очередь записей ----------------------------------------------------------
  // Комната → несохранённая правка. Нет связи — правка остаётся здесь и уходит
  // повтором (1, 2, 4… до 15 с, а при появлении сети — сразу).
  const pendingRef = useRef(new Map());
  const inflightRef = useRef(false);
  const retryRef = useRef({ timer: 0, tries: 0 });
  const mountedRef = useRef(true);
  const liveRef = useRef(false);
  const roomRef = useRef(room);
  roomRef.current = room;

  const flush = useCallback(async () => {
    if (inflightRef.current || retryRef.current.timer) return;
    inflightRef.current = true;
    setSaving(true);
    try {
      while (pendingRef.current.size) {
        const [id, patch] = pendingRef.current.entries().next().value;
        pendingRef.current.delete(id);
        try {
          const rec = await api.updateStereoRoom(id, patch);
          retryRef.current.tries = 0;
          setRooms((list) => (Array.isArray(list) ? list.map((r) => (r.id === rec.id ? rec : r)) : list));
          // Сервер гасит забытый эфир (pb_hooks/stereo_live.pb.js) — сказать об этом.
          const closed = liveRef.current && rec.live === false && !('live' in patch) && !('live' in (pendingRef.current.get(id) || {}));
          setError(closed ? 'Эфир выключился сам: три часа без изменений. Нажмите «Начать эфир», чтобы продолжить' : '');
        } catch (e) {
          if (!isTemporary(e)) { setError(e?.message || 'Не удалось отправить в эфир'); continue; }
          // Более свежая правка, набранная за это время, главнее.
          pendingRef.current.set(id, { ...patch, ...(pendingRef.current.get(id) || {}) });
          setError('Нет связи — правки уйдут в эфир, как только она появится');
          if (!mountedRef.current) return;
          const wait = Math.min(RETRY_MAX_MS, 1000 * 2 ** retryRef.current.tries);
          retryRef.current.tries += 1;
          retryRef.current.timer = setTimeout(() => { retryRef.current.timer = 0; flush(); }, wait);
          return;
        }
      }
    } finally {
      inflightRef.current = false;
      setSaving(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const retryNow = () => {
      clearTimeout(retryRef.current.timer);
      retryRef.current = { timer: 0, tries: 0 };
      flush();
    };
    window.addEventListener('online', retryNow);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', retryNow);
      clearTimeout(retryRef.current.timer);
      retryRef.current.timer = 0;
    };
  }, [flush]);

  const queue = useCallback((patch) => {
    const id = roomRef.current?.id;
    if (!id) return;
    pendingRef.current.set(id, { ...(pendingRef.current.get(id) || {}), ...patch });
    flush();
  }, [flush]);

  // Сцена в эфире — за каждым изменением.
  liveRef.current = isLive;
  useEffect(() => {
    if (liveRef.current && scene) queue({ scene });
  }, [scene, queue]);

  const seq = () => Date.now();

  // --- «Все смотрят сюда» ------------------------------------------------------
  const [lead, setLeadState] = useState(false);
  const leadRef = useRef(false);
  leadRef.current = lead && isLive;
  const leadTimer = useRef(0);
  const leadLast = useRef(0);
  const leadCam = useRef(null);
  const sideRef = useRef(null); // второе окно учителя: вынос или развёртка

  const sendLead = useCallback(() => {
    clearTimeout(leadTimer.current);
    leadTimer.current = 0;
    if (!leadRef.current || !leadCam.current) return;
    leadLast.current = Date.now();
    queue(camPatch(leadCam.current, true, sideRef.current));
  }, [queue]);

  // Вид учителя — в эфир, пока ведёт: сразу, если давно не слали, иначе
  // одним отложенным (последний вид не теряется).
  const scheduleLead = useCallback(() => {
    const wait = LEAD_MS - (Date.now() - leadLast.current);
    if (wait <= 0) sendLead();
    else if (!leadTimer.current) leadTimer.current = setTimeout(sendLead, wait);
  }, [sendLead]);
  const streamCamera = useCallback((camera) => {
    if (!leadRef.current) return;
    leadCam.current = camera;
    scheduleLead();
  }, [scheduleLead]);
  const streamSide = useCallback((side) => {
    sideRef.current = side;
    if (leadRef.current) scheduleLead();
  }, [scheduleLead]);

  const setLead = useCallback((on, camera) => {
    setLeadState(!!on);
    leadRef.current = !!on && liveRef.current;
    clearTimeout(leadTimer.current);
    leadTimer.current = 0;
    leadCam.current = camera;
    leadLast.current = Date.now();
    if (liveRef.current) queue(camPatch(camera, on, sideRef.current));
  }, [queue]);

  // Эфир закончился — вести больше некого.
  useEffect(() => { if (!isLive) setLeadState(false); }, [isLive]);
  useEffect(() => () => clearTimeout(leadTimer.current), []);

  const start = useCallback((camera) => {
    setLeadState(false);
    queue({ live: true, scene, ...camPatch(camera, false, sideRef.current) });
  }, [queue, scene]);
  const stop = useCallback(() => {
    setLeadState(false);
    queue({ live: false });
  }, [queue]);
  const pushCamera = useCallback((camera) => {
    if (liveRef.current) queue(camPatch(camera, leadRef.current, sideRef.current));
  }, [queue]);
  const pushPulse = useCallback((target) => {
    if (liveRef.current) queue({ pulse: { points: target.points || [], lines: target.lines || [], seq: seq() } });
  }, [queue]);
  const pushNotice = useCallback((text) => {
    if (liveRef.current) queue({ notice: { text: String(text).slice(0, 300), seq: seq() } });
  }, [queue]);

  const createRoom = useCallback(async ({ code, title, group }) => {
    const rec = await api.createStereoRoom({ code, title, group, scene });
    setRooms((list) => [rec, ...(Array.isArray(list) ? list : [])]);
    selectRoom(rec.id);
    return rec;
  }, [scene, selectRoom]);

  // Классы эфира: правка сразу, мимо очереди сцены (поле своё, гонки за
  // журнал нет). До миграции 1787500000 поля нет — панель выбор не показывает.
  const setGroups = useCallback(async (groups) => {
    const id = roomRef.current?.id;
    if (!id) return;
    const rec = await api.updateStereoRoom(id, { groups });
    setRooms((list) => (Array.isArray(list)
      ? list.map((r) => (r.id === id ? { ...r, groups: rec.groups } : r))
      : list));
  }, []);

  const deleteRoom = useCallback(async (id) => {
    pendingRef.current.delete(id);
    await api.deleteStereoRoom(id);
    setRooms((list) => (Array.isArray(list) ? list.filter((r) => r.id !== id) : list));
  }, []);

  return {
    rooms, room, isLive, saving, error,
    selectRoom, reload, createRoom, deleteRoom, setGroups,
    start, stop, pushCamera, pushPulse, pushNotice,
    isLeading: lead && isLive, setLead, streamCamera, streamSide,
  };
}
