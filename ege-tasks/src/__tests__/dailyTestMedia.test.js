import { describe, expect, it } from 'vitest';
import { dailyFileUrl, dailyMediaMarkdown } from '../utils/dailyTestMedia';
import { PB_BASE_URL } from '../shared/services/pocketbaseUrl';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { modelKey } = require('../../../pocketbase/pb_hooks/daily_tests_extended_lib.js');

describe('медиа и модели ЕДТ', () => {
  it('авторизует только файловые ссылки своего backend', () => {
    expect(dailyFileUrl('/api/files/assets/record/image.png', 'secret')).toBe(PB_BASE_URL + '/api/files/assets/record/image.png?token=secret');
    expect(dailyFileUrl('https://example.org/image.png', 'secret')).toBe('https://example.org/image.png');
    expect(dailyFileUrl(PB_BASE_URL + '.evil.test/api/files/a', 'secret')).not.toContain('token');
    expect(dailyMediaMarkdown('![Чертёж](/api/files/assets/r/i.png)', 'secret')).toContain('token=secret');
  });
  it('распознаёт числовые вариации, сохраняя различия текста и математических знаков', () => {
    expect(modelKey('У Пети 12,5 кг яблок')).toBe(modelKey('У Пети 40 кг яблок'));
    expect(modelKey('x+2=7')).not.toBe(modelKey('x-2=7'));
    expect(modelKey('Купили 5 яблок')).not.toBe(modelKey('Купили 5 билетов'));
  });
});
