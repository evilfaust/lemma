import { STUDENT_ORIGIN } from './room';

export const CUBE_MANUAL_COUNT = 15;
export const CUBE_MANUAL_SET_TITLE = `Сечения куба · ${CUBE_MANUAL_COUNT} построений`;
export const manualSetPath = (id) => `/student/stereo-set/${encodeURIComponent(id)}`;
export const manualSetLink = (id) => STUDENT_ORIGIN + manualSetPath(id);

export function manualSetIdFromPath(pathname) {
  return /^\/student\/stereo-set\/([a-z0-9]{15})\/?$/.exec(pathname)?.[1] || null;
}
