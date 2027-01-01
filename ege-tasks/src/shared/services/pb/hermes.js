import { pb } from './client.js';

const ROOT = '/api/lemma/hermes-jobs';
const CHAT = '/api/lemma/hermes-chat';
const chatAction = (id, body) => pb.send(`${CHAT}/${encodeURIComponent(id)}`, { method: 'POST', body, requestKey: null });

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

  // Раздел «Гермес» (3.9.652): переписка. Ответы действий — { seen, chat, messages }.
  async isHermesAvailable() {
    return (await pb.send(CHAT, { method: 'GET', query: { check: 1 }, requestKey: null })).available === true;
  },
  /** { available, seen, chats, jobs } */
  getHermesOverview() {
    return pb.send(CHAT, { method: 'GET', requestKey: null });
  },
  getHermesChat(id) {
    return pb.send(`${CHAT}/${encodeURIComponent(id)}`, { method: 'GET', requestKey: null });
  },
  /** Вопрос; без chat — новая переписка. attachments: [{ type: 'work' | 'group' | 'student', id }]. */
  sendHermesMessage({ chat, text, attachments }) {
    return pb.send(CHAT, { method: 'POST', body: { chat, text, attachments }, requestKey: null });
  },
  stopHermes: (chat) => chatAction(chat, { action: 'stop' }),
  retryHermes: (chat) => chatAction(chat, { action: 'retry' }),
  renameHermesChat: (chat, title) => chatAction(chat, { action: 'rename', title }),
  removeHermesChat: (chat) => chatAction(chat, { action: 'remove' }),
  /** Черновик из ответа → работа без выдачи. */
  acceptHermesDraft: (chat, { message, draft, title, tasks }) => chatAction(chat, { action: 'accept', message, draft, title, tasks }),
};
