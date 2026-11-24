// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyRelease } from '../../verifyRelease.mjs';

const temporary = [];
afterEach(() => temporary.splice(0).forEach(p => rmSync(p, { recursive: true, force: true })));
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'lemma-verify-')); temporary.push(root);
  mkdirSync(join(root, 'ege-tasks/dist/assets'), { recursive: true });
  const files = new Map([
    ['version.json', JSON.stringify({ version: '1.0.1', releaseId: 'new' })],
    ['student.html', '<html><script src="/assets/entry.js"></script></html>'],
    ['assets/entry.js', 'import("./lazy.js")'], ['assets/lazy.js', 'lazy'], ['assets/style.css', 'body{}'],
  ]);
  for (const [name, content] of files) writeFileSync(join(root, 'ege-tasks/dist', name), content);
  const calls = [];
  const overrides = new Map();
  const fetcher = async url => {
    const name = new URL(url).pathname.slice(1); calls.push(name);
    const content = overrides.get(name) ?? files.get(name);
    return new Response(content, { status: content == null ? 404 : 200, headers: {
      'content-type': name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html',
    } });
  };
  return { root, origin: 'https://student.oipav.ru', fetcher, files, calls, overrides };
}

describe('проверка публикации без повторного скачивания неизменных чанков', () => {
  it('первый аудит полный, следующий проверяет точки входа и изменённые файлы', async () => {
    const f = fixture();
    const baseline = await verifyRelease(f);
    expect(baseline).toMatchObject({ mode: 'full', checkedAssets: 3, reusedAssets: 0 });
    f.calls.length = 0;
    const incremental = await verifyRelease({ ...f, baseline });
    expect(incremental).toMatchObject({ mode: 'incremental', checkedAssets: 2, reusedAssets: 1 });
    expect(f.calls).not.toContain('assets/lazy.js');
    expect(f.calls).toContain('assets/entry.js');
    expect(incremental.assets).toEqual(baseline.assets);
    writeFileSync(join(f.root, 'ege-tasks/dist/assets/lazy.js'), 'changed');
    f.overrides.set('assets/lazy.js', 'changed');
    expect((await verifyRelease({ ...f, baseline })).checkedAssets).toBe(3);
    expect((await verifyRelease({ ...f, baseline, full: true })).checkedAssets).toBe(3);
  });
  it('отчёт другого домена или неподтверждённый отчёт не разрешает пропуск файлов', async () => {
    const f = fixture();
    const baseline = await verifyRelease(f);
    await expect(verifyRelease({ ...f, baseline: { ...baseline, origin: 'https://l.oipav.ru' } })).rejects.toThrow(/этого домена/);
    await expect(verifyRelease({ ...f, baseline: { ...baseline, htmlMatches: false } })).rejects.toThrow(/этого домена/);
  });
  it('обнаруживает неверный HTML, версию и отсутствующий/подменённый чанк', async () => {
    const f = fixture();
    f.overrides.set('student.html', '<html>old</html>');
    await expect(verifyRelease(f)).rejects.toThrow(/HTML не совпал/);
    f.overrides.clear(); f.overrides.set('version.json', '{"releaseId":"old"}');
    await expect(verifyRelease(f)).rejects.toThrow(/версия не совпала/);
    f.overrides.clear(); f.overrides.set('assets/lazy.js', '<html>fallback</html>');
    await expect(verifyRelease(f)).rejects.toThrow(/Чанк не совпал/);
    f.overrides.clear(); f.files.delete('assets/lazy.js');
    await expect(verifyRelease(f)).rejects.toThrow(/HTTP 404/);
  });
  it('обнаруживает неверный MIME и параллельную смену релиза', async () => {
    const f = fixture();
    const wrongMime = async url => {
      const response = await f.fetcher(url);
      if (url.includes('/assets/')) response.headers.set('content-type', 'text/html');
      return response;
    };
    await expect(verifyRelease({ ...f, fetcher: wrongMime })).rejects.toThrow(/Неверный MIME/);
    let versions = 0;
    const changedVersion = async url => {
      if (url.includes('/version.json') && ++versions === 2) return new Response('{"version":"1.0.2","releaseId":"other"}');
      return f.fetcher(url);
    };
    await expect(verifyRelease({ ...f, fetcher: changedVersion })).rejects.toThrow(/во время проверки/);
  });
});
