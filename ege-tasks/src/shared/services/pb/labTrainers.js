// Тренажёры лаборатории (метод интервалов, исследование функции, …).
// Хук: pb_hooks/lab_trainer.pb.js; trainer — ключ из utils/lab/trainers.js.
import { pb } from './client';

const base = '/api/lab-trainer';
const enc = encodeURIComponent;

async function request(path, method = 'GET', body) {
  try {
    return await pb.send(`${base}${path}`, { method, body, requestKey: null });
  } catch (err) {
    if (err.response?.error) err.message = err.response.error;
    throw err;
  }
}

export const labTrainersApi = {
  /** Классы учителя, где включены тренажёры: { classes: [{ group, trainer, name, year }] } */
  getLabTrainerClasses: () => request('/teacher'),
  setLabTrainerClass: (trainer, group, enabled) => request('/teacher/class', 'POST', { trainer, group, enabled }),
  /** Прогресс учеников класса: { students: [{ id, progress }] } */
  getLabTrainerProgress: (trainer, groupId) => request(`/teacher/progress/${enc(trainer)}/${enc(groupId)}`),
  /** Ученик, все тренажёры сразу: { trainers: { [key]: { enabled, progress } } } */
  getMyLabTrainers: () => request('/my'),
  /** Ученик, один тренажёр: { enabled, progress } */
  getMyLabTrainer: (trainer) => request(`/my/${enc(trainer)}`),
  saveLabTrainerTask: (trainer, payload) => request(`/my/${enc(trainer)}/task`, 'POST', payload),
  restartLabTrainerLevel: (trainer, level) => request(`/my/${enc(trainer)}/restart`, 'POST', { level }),
};
