// Тренажёр «Метод интервалов» (лаборатория). Хук: pb_hooks/lab_interval.pb.js.
import { pb } from './client';

const base = '/api/lab-interval';

async function request(path, method = 'GET', body) {
  try {
    return await pb.send(`${base}${path}`, { method, body, requestKey: null });
  } catch (err) {
    if (err.response?.error) err.message = err.response.error;
    throw err;
  }
}

export const labIntervalsApi = {
  /** Классы учителя, где тренажёр включён: { classes: [{ group, name, year }] } */
  getLabIntervalClasses: () => request('/teacher'),
  setLabIntervalClass: (group, enabled) => request('/teacher/class', 'POST', { group, enabled }),
  /** Прогресс учеников класса: { students: [{ id, progress }] } */
  getLabIntervalProgress: (groupId) => request(`/teacher/progress/${encodeURIComponent(groupId)}`),
  /** Ученик: { enabled, progress } */
  getMyLabInterval: () => request('/my'),
  saveLabIntervalTask: (payload) => request('/my/task', 'POST', payload),
  restartLabIntervalLevel: (level) => request('/my/restart', 'POST', { level }),
};
