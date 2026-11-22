import { pb } from './client';
export const resultsApi = {
  getResultTestData(kind, id) { return pb.send('/api/lemma/results/test', { method: 'GET', query: { kind, id } }); },
  async getRelatedResults(kind, id) {
    const result = await pb.send('/api/lemma/results', { method: 'GET', query: { kind, id } });
    if (result?.requested?.kind !== kind || result.requested.id !== id || !Array.isArray(result.results)) throw new Error('Не удалось получить полный список связанных результатов');
    return result;
  },
};
