import { PB_BASE_URL } from '../shared/services/pocketbaseUrl';

// Токен передаётся только нашему файловому API, не внешним картинкам.
export function dailyFileUrl(url, token) {
  if (!url) return '';
  const absolute = url.startsWith('/') ? PB_BASE_URL + url : url;
  if (!token || !absolute.startsWith(PB_BASE_URL + '/api/files/')) return absolute;
  const value = new URL(absolute); value.searchParams.set('token', token); return value.toString();
}
export function dailyMediaMarkdown(text, token) {
  return String(text || '').replace(/(!\[[^\]]*\]\()([^\s)]+)(\))/g, (_, a, url, b) => a + dailyFileUrl(url, token) + b);
}
