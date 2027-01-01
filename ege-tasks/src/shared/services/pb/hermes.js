import { pb } from './client.js';

const ROOT = '/api/lemma/hermes-jobs';

/** Поручения Гермесу (3.9.650). Права и черновик проверяет хук hermes_jobs.pb.js. */
export const hermesApi = {
  /** { available, seen, job } — можно ли поручать по этой работе и чем кончилось прошлое поручение. */
  getHermesJob(work) {
    return pb.send(ROOT, { method: 'GET', query: { work }, requestKey: null });
  },
  createHermesJob({ work, sessions, wishes }) {
    return pb.send(ROOT, { method: 'POST', body: { work, sessions, wishes }, requestKey: null });
  },
  /** Черновик → работа без выдачи: ученики её не видят. */
  acceptHermesJob(id, { title, tasks }) {
    return pb.send(`${ROOT}/${encodeURIComponent(id)}`, { method: 'POST', body: { action: 'accept', title, tasks }, requestKey: null });
  },
  dismissHermesJob(id) {
    return pb.send(`${ROOT}/${encodeURIComponent(id)}`, { method: 'POST', body: { action: 'dismiss' }, requestKey: null });
  },
};
