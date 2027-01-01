// Эфир стереочертежа: чистая логика комнаты (без сети).
//
// Комната = запись stereo_rooms: { code, scene, camera, pulse, notice, live }.
// Учитель пишет в неё, ученик читает. Здесь — код ссылки, разбор того, что
// изменилось между двумя версиями записи (что вспыхнуть, куда повернуть,
// что показать), и плавный поворот камеры.

import { clampCamera } from './camera';

export const STUDENT_ORIGIN = 'https://student.oipav.ru';

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** «10А» → «10a», «11 Б профиль» → «11b-profil». Пусто → «room». */
export function roomCodeFromName(name) {
  const lat = String(name || '')
    .toLowerCase()
    .replace(/[а-яё]/g, (c) => TRANSLIT[c] ?? '')
    .replace(/(\d)\s+([a-z])(?![a-z])/g, '$1$2') // «10 а» → «10a», но «11 профиль» — через дефис
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/g, '');
  return lat || 'room';
}

/** Код, набранный руками, — к виду, который примет база. */
export const normalizeRoomCode = roomCodeFromName;

/** Кандидаты на свободный код: 10a, 10a-2, 10a-3… */
export function codeCandidates(base, count = 8) {
  const b = normalizeRoomCode(base);
  const out = [b];
  for (let k = 2; out.length < count; k++) out.push(`${b.slice(0, 21)}-${k}`);
  return out;
}

/** Ссылка для доски (без протокола) и полная. */
export function roomLink(code, origin = STUDENT_ORIGIN) {
  const full = `${origin.replace(/\/+$/, '')}/b/${code}`;
  return { full, short: full.replace(/^https?:\/\//, '') };
}

/** Код комнаты из адреса ученика: /b/10a или /student/b/10a. */
export function roomCodeFromPath(pathname) {
  const m = /^\/(?:student\/)?b\/([a-z0-9-]+)\/?$/i.exec(String(pathname || ''));
  return m ? m[1].toLowerCase() : null;
}

/** Ссылка на пособие ученика: student.oipav.ru/s/<id>. */
export function manualLink(id, origin = STUDENT_ORIGIN) {
  const full = `${origin.replace(/\/+$/, '')}/s/${id}`;
  return { full, short: full.replace(/^https?:\/\//, '') };
}

/** Id пособия из адреса ученика: /s/<id> или /student/s/<id>. */
export function manualIdFromPath(pathname) {
  const m = /^\/(?:student\/)?s\/([a-z0-9]{15})\/?$/.exec(String(pathname || ''));
  return m ? m[1] : null;
}

/** Ошибка построения, которую стоит показать классу («скрещиваются»). */
export function isTeachingNotice(text) {
  return /скрещиваются|параллельн|лежит в плоскости|совпадают|не пересекает тело/.test(String(text || ''));
}

const seqOf = (v) => (v && Number.isFinite(Number(v.seq)) ? Number(v.seq) : 0);

/** Учитель ведёт («Все смотрят сюда»): ученик следит за ракурсом и сам не крутит. */
export function isRoomLead(room) {
  return !!(room?.live && room?.camera?.lead);
}

/**
 * Второе окно учителя (вынос плоскости или развёртка): едет вместе с ракурсом,
 * в camera.side, — ученик видит его, пока учитель ведёт, и по «Смотрите отсюда».
 * @returns {{ type:'flat', key, whole, camera } | { type:'net', kind, t, picked, camera } | null}
 */
export function sideOfRoom(room) {
  const s = room?.camera?.side;
  const camera = s?.camera ? clampCamera(s.camera, { allowBelow: true }) : null;
  if (s?.type === 'flat' && typeof s.key === 'string') return { type: 'flat', key: s.key, whole: s.whole !== false, camera };
  if (s?.type !== 'net') return null;
  return {
    type: 'net',
    kind: String(s.kind || ''),
    t: Math.min(1, Math.max(0, Number(s.t) || 0)),
    picked: (Array.isArray(s.picked) ? s.picked : []).slice(0, 2).map(String),
    camera,
  };
}

/**
 * Что изменилось в комнате между версиями записи — для ученика.
 * @returns {{ flashStep: number|null, camera: object|null, lead: boolean, pulse: object|null, notice: string|null, reset: boolean }}
 */
export function roomChanges(prev, next) {
  const out = { flashStep: null, camera: null, lead: false, pulse: null, notice: null, reset: false };
  if (!next) return out;
  out.lead = isRoomLead(next);
  const ops0 = prev?.scene?.ops || [];
  const ops1 = next.scene?.ops || [];
  const sameBody = JSON.stringify(prev?.scene?.body || null) === JSON.stringify(next.scene?.body || null);
  if (prev && !sameBody) out.reset = true;
  // Новый шаг — если видимая часть журнала выросла, а прежняя не поменялась
  // (учитель добавил шаг или «перемотал» показ вперёд).
  const shown = (sc) => {
    const ops = sc?.ops || [];
    return Number.isFinite(sc?.upTo) ? Math.min(ops.length, sc.upTo) : ops.length;
  };
  const n0 = shown(prev?.scene);
  const n1 = shown(next.scene);
  if (prev && sameBody && n1 > n0 && ops0.slice(0, n0).every((op, i) => op.id === ops1[i]?.id)) {
    out.flashStep = n1 - 1;
  }
  if (seqOf(next.camera) > seqOf(prev?.camera)) out.camera = clampCamera(next.camera);
  // Пульс и подсказку показываем только «вживую»: ученик, открывший эфир
  // позже, не должен получить вчерашнее «скрещиваются».
  if (prev && seqOf(next.pulse) > seqOf(prev.pulse)) out.pulse = next.pulse;
  if (prev && seqOf(next.notice) > seqOf(prev.notice) && next.notice?.text) out.notice = String(next.notice.text);
  return out;
}

/** Промежуточная камера: yaw — по кратчайшей дуге. */
export function interpolateCamera(a, b, k, opts) {
  let dy = ((b.yaw - a.yaw) % 360 + 540) % 360 - 180;
  if (!Number.isFinite(dy)) dy = 0;
  return clampCamera({
    yaw: a.yaw + dy * k,
    pitch: a.pitch + (b.pitch - a.pitch) * k,
    zoom: (a.zoom || 1) + ((b.zoom || 1) - (a.zoom || 1)) * k,
    // Между школьным и обычным видом промежуточного нет — он встаёт в конце
    school: k >= 1 ? b.school : a.school && b.school,
  }, opts);
}

/**
 * Шаг «догонялки» за ракурсом учителя: камера каждый кадр проходит долю
 * пути 1 − e^(−dt/τ). Обновления приходят 5–8 раз в секунду, и так поворот
 * выглядит плавным, а не рывками от точки к точке.
 * @returns {{ camera, done: boolean }} done — догнали (камера = цель)
 */
export function chaseCamera(cur, target, dtMs, tauMs = 90, opts = undefined) {
  const t = clampCamera(target, opts);
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  const next = interpolateCamera(cur, t, k, opts);
  const dYaw = Math.abs(((t.yaw - next.yaw) % 360 + 540) % 360 - 180);
  const done = dYaw < 0.05 && Math.abs(t.pitch - next.pitch) < 0.05 && Math.abs(t.zoom - next.zoom) < 0.002;
  return { camera: done ? t : next, done };
}

/** Сцена из записи комнаты: пустая или битая → null. */
export function sceneOfRoom(room) {
  const s = room?.scene;
  if (!s || typeof s !== 'object' || !s.body || !Array.isArray(s.ops)) return null;
  return s;
}

/** Данные пособия — начальные операции, отмеченные в порядке построения. */
export function initialManualStep(scene) {
  const ops = scene?.ops || [];
  const first = ops.findIndex((op) => op?.given !== true);
  return first < 0 ? ops.length : first;
}
