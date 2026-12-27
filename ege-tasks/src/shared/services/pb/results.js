import { pb } from './client';
import { getFullListByOr } from './chunked';
export const resultsApi = {
  getResultTestData(kind, id) { return pb.send('/api/lemma/results/test', { method: 'GET', query: { kind, id } }); },
  // Условия задач для экрана результатов. Ошибку бросает.
  getResultTasks(ids) {
    return getFullListByOr('tasks', 'id', ids, {
      fields: 'id,collectionId,collectionName,statement_md,image,image_url', requestKey: null,
    });
  },
  async getRelatedResults(kind, id) {
    const result = await pb.send('/api/lemma/results', { method: 'GET', query: { kind, id } });
    if (result?.requested?.kind !== kind || result.requested.id !== id || !Array.isArray(result.results)) throw new Error('Не удалось получить полный список связанных результатов');
    return result;
  },
};
