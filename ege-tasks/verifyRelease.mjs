import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const requireThat = (value, message) => { if (!value) throw new Error(message); };

// По сети проверяем новые/изменённые чанки и точки входа. Остальные хеши
// наследуются из отчёта проверенного релиза ТОГО ЖЕ домена. --full — полный аудит.
export async function verifyRelease({ root, origin, baseline = null, full = false, fetcher = fetch }) {
  origin = new URL(origin).origin;
  const dist = join(root, 'ege-tasks/dist');
  const expected = json(join(dist, 'version.json'));
  const page = origin === 'https://student.oipav.ru' ? 'student.html' : 'index.html';
  const html = readFileSync(join(dist, page));
  const previous = new Map();
  if (baseline && !full) {
    requireThat(baseline.origin === origin && baseline.htmlMatches === true
      && baseline.published?.releaseId && baseline.published.releaseId === baseline.expected?.releaseId
      && Array.isArray(baseline.assets), 'Отчёт основы не подтверждает релиз этого домена');
    for (const asset of baseline.assets) previous.set(asset.name, asset);
  }
  async function get(name) {
    const response = await fetcher(`${origin}/${name}`, {
      headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(30000),
    });
    requireThat(response.ok, `HTTP ${response.status}: ${name}`);
    return { bytes: Buffer.from(await response.arrayBuffer()), type: response.headers.get('content-type') || '' };
  }
  const version = async () => JSON.parse((await get(`version.json?release=${encodeURIComponent(expected.releaseId)}`)).bytes);
  const published = await version();
  requireThat(published.releaseId === expected.releaseId && published.version === expected.version, 'Опубликованная версия не совпала');
  const pageResult = await get(`${page}?release=${encodeURIComponent(expected.releaseId)}`);
  requireThat(pageResult.bytes.equals(html), 'Опубликованный HTML не совпал');
  requireThat(pageResult.type.includes('text/html'), 'Неверный MIME HTML');
  const entries = new Set([...html.toString().matchAll(/(?:src|href)=["']\/?assets\/([^"']+\.(?:js|css))["']/g)].map(m => m[1]));
  const assets = [];
  function walk(relative = '') {
    for (const entry of readdirSync(join(dist, 'assets', relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(name);
      else if (/\.(js|css)$/.test(name)) {
        const bytes = readFileSync(join(dist, 'assets', name));
        assets.push({ name, bytes: bytes.length, sha256: hash(bytes) });
      }
    }
  }
  walk();
  requireThat(entries.size > 0 && [...entries].every(name => assets.some(a => a.name === name)), 'В HTML отсутствует корректная точка входа');
  // Один CSS проверяется даже если он ленивый и не указан непосредственно в HTML.
  const css = assets.find(a => a.name.endsWith('.css'));
  if (css) entries.add(css.name);
  const pending = assets.filter(asset => {
    const old = previous.get(asset.name);
    return full || entries.has(asset.name) || old?.sha256 !== asset.sha256 || old?.bytes !== asset.bytes;
  });
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, pending.length) }, async () => {
    while (next < pending.length) {
      const asset = pending[next++];
      const result = await get(`assets/${asset.name}`);
      requireThat(hash(result.bytes) === asset.sha256, `Чанк не совпал: ${asset.name}`);
      requireThat(asset.name.endsWith('.js') ? /javascript|ecmascript/.test(result.type) : result.type.includes('text/css'),
        `Неверный MIME: ${asset.name}`);
    }
  }));
  const after = await version();
  requireThat(after.releaseId === expected.releaseId && after.version === expected.version, 'Версия изменилась во время проверки');
  return { origin, expected, published, htmlMatches: true, mode: baseline && !full ? 'incremental' : 'full',
    baselineReleaseId: baseline && !full ? baseline.published.releaseId : null,
    checkedAssets: pending.length, reusedAssets: assets.length - pending.length,
    assets: assets.sort((a, b) => a.name.localeCompare(b.name)), checkedAt: new Date().toISOString() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : null;
  try {
    const root = option('--root') ? resolve(option('--root')) : fileURLToPath(new URL('../', import.meta.url));
    const origin = option('--origin');
    requireThat(['https://student.oipav.ru', 'https://l.oipav.ru'].includes(origin), 'Укажите --origin https://student.oipav.ru или https://l.oipav.ru');
    const baselinePath = option('--baseline');
    const result = await verifyRelease({ root, origin, baseline: baselinePath ? json(resolve(baselinePath)) : null, full: args.includes('--full') });
    writeFileSync(join(root, 'published-verification.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(`${result.published.releaseId}: HTML и ${result.checkedAssets} JS/CSS проверены по сети; ${result.reusedAssets} неизменных файлов — по отчёту основы`);
  } catch (error) {
    console.error(`Проверка релиза не пройдена: ${error.message}`);
    process.exitCode = 1;
  }
}
