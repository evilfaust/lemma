import { resultRows, resultsCsv, RESULT_SOURCES } from './resultAdapters';
export function dailyLibraryResults(detail) {
  if (Array.isArray(detail.results)) return resultRows(detail.results);
  const tests = new Map((detail.tests || []).map(t => [t.id, t]));
  return resultRows([...(detail.assignments || []).map(a => ({ ...a, record_kind: 'daily', source: a.result_source === 'teacher' ? 'paper' : 'daily',
    title: tests.get(a.test)?.title || '', usage: tests.get(a.test)?.usage || 'homework', series: tests.get(a.test)?.series || '', test_state: tests.get(a.test)?.state })),
  ...(detail.source_results || []).map(a => ({ ...a, record_kind: 'ordinary' }))]);
}
export const DAILY_RESULT_SOURCES = RESULT_SOURCES;
export const dailyResultsCsv = resultsCsv;
