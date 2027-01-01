import { pb } from './client';

const root = '/api/lemma/daily-tests';
export const dailyTestsApi = {
  getDailyHistoryEvent(id) { return pb.send(`${root}/history-event`, { method: 'GET', query: { id } }); },
  getDailyHistoryPlan(series) { return pb.send(`${root}/history-plan`, { method: 'GET', query: { series } }); },
  getDailyLibrary(id = '') { return pb.send(`${root}/library`, { method: 'GET', query: id ? { id } : {} }); },
  getDailyCreditSources(assignment) { return pb.send(`${root}/credit-sources`, { method: 'GET', query: { assignment } }); },
  getDailyTestFileToken() { return pb.files.getToken(); },
  getDailyTestCoverage(series, { from = '', to = '' } = {}) {
    return pb.send(`${root}/coverage`, { method: 'GET', query: { series, from, to } });
  },
  getDailyTestTemplate(work) {
    return pb.send(`${root}/template`, { method: 'GET', query: { work } });
  },
  getDailyTestNotifications() {
    return pb.send(`${root}/notifications`, { method: 'GET' });
  },
  readDailyTestNotifications(keys) {
    return pb.send(`${root}/notifications`, { method: 'POST', body: { keys } });
  },
  uploadDailyTestFile(assignment, key, file, epoch) {
    const body = new FormData();
    if (epoch !== undefined) body.append('epoch', String(epoch));
    body.append('assignment', assignment); body.append('key', key); body.append('file', file);
    return pb.send(`${root}/upload`, { method: 'POST', body });
  },
  removeDailyTestFile(id, epoch) {
    return pb.send(`${root}/remove-upload`, { method: 'POST', body: { id, ...(epoch !== undefined ? { epoch } : {}) } });
  },
  getDailyTests(series = '') {
    return pb.send(root, { method: 'GET', query: series ? { series } : {} });
  },
  /** Все классы учителя и их тесты со сводкой — экран «Домашние тесты» (3.9.627). */
  async getDailyTestsOverview() {
    const result = await pb.send(`${root}/overview`, { method: 'GET' });
    if (!Array.isArray(result?.classes) || !Array.isArray(result?.tests)) throw new Error('Не удалось получить список домашних тестов');
    return result;
  },
  /** Ответы всех учеников класса по выданным тестам — экран «Результаты». */
  async getDailyTestResults(series) {
    const result = await pb.send(`${root}/results`, { method: 'GET', query: { series } });
    if (result?.series?.id !== series || !['tests', 'assignments', 'students'].every(field => Array.isArray(result[field]))) throw new Error('Не удалось получить результаты класса');
    return result;
  },
  /** Условия одного номера во всех выданных тестах класса. */
  getDailyTestConditions(series, number) {
    return pb.send(`${root}/results`, { method: 'GET', query: { series, number } });
  },
  getDailyTestPreview(test) {
    return pb.send(`${root}/preview`, { method: 'GET', query: { test } });
  },
  getDailyTestReview(assignment) {
    return pb.send(`${root}/review`, { method: 'GET', query: { assignment } });
  },
  getDailyTestJournal(group) {
    return pb.send(`${root}/journal`, { method: 'GET', query: { group } });
  },
  manageDailyTests(action, data) {
    return pb.send(`${root}/manage`, { method: 'POST', body: { ...data, action } });
  },
  getMyDailyTests(assignment = '') {
    return pb.send(`${root}/my`, { method: 'GET', query: assignment ? { assignment } : {} });
  },
  // Главная спрашивает сводку из двух мест (кнопка раздела и карточки «Сделать»):
  // одновременные вызовы делят один запрос.
  getMyDailyTestSummary() {
    if (!summaryPending) summaryPending = loadMySummary().finally(() => { summaryPending = null; });
    return summaryPending;
  },
  saveDailyTestAttempt(action, data) {
    return pb.send(`${root}/attempt`, { method: 'POST', body: { ...data, action } });
  },
};

let summaryPending = null;
async function loadMySummary() {
  const result = await pb.send(`${root}/my`, { method: 'GET', query: { summary: '1' } });
  if (typeof result?.has_tests === 'boolean') return result;
  // Совместимость с уже установленным backend 3.9.490, который ещё
  // возвращает полный собственный список вместо короткой сводки.
  if (Array.isArray(result?.items)) return { has_tests: result.items.some(item => item.availability !== 'cancelled') };
  throw new Error('Не удалось проверить наличие домашних тестов');
}
