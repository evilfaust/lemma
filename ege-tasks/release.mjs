// Выпуск фронтендов Lemma: прод = коммит из origin/main.
//
//   node ege-tasks/release.mjs guard <teacher|student> [--adopt]
//   node ege-tasks/release.mjs prepare [--skip-tests]   → последняя строка stdout: путь к dist
//   node ege-tasks/release.mjs verify <teacher|student> <dist>
//
// Защита от регрессии 3.9.489 (RELEASE_AUDIT_2026-11-21.md): в version.json
// каждой сборки записан коммит. Новый выпуск разрешён, только если опубликованный
// коммит — предок выпускаемого, т.е. всё уже выложенное есть в его истории.
// Сборка идёт в отдельном worktree чистого коммита: незакоммиченные правки
// рабочего каталога (свои и параллельных сессий) в прод не попадают.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, symlinkSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const APPS = {
  teacher: { origin: 'https://l.oipav.ru', page: 'index.html' },
  student: { origin: 'https://student.oipav.ru', page: 'student.html' },
};
const CACHE = join(homedir(), '.cache', 'lemma-release');
const KEEP = 3;
const MARKER = '.release.json';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };
const short = c => (c || '').slice(0, 9);

/** Решение «можно ли выкладывать HEAD поверх прода». Чистая функция — под тестом. */
export function decideGuard({ live, head, pushed, isAncestor, adopt = false }) {
  if (!pushed) return { ok: false, reason: `Коммит ${short(head)} не в origin/main: сначала git push` };
  if (!live?.commit) {
    if (adopt) return { ok: true, mode: 'adopt' };
    return { ok: false, reason: `В проде ${live?.releaseId || '?'} нет коммита в version.json. `
      + 'Первый выпуск после сверки исходников — с --adopt (см. RELEASE_SAFETY.md)' };
  }
  if (live.commit === head) return { ok: true, mode: 'same' };
  if (!isAncestor) return { ok: false, reason: `Прод собран из ${short(live.commit)}, а этого коммита нет в истории `
    + `${short(head)}. Выкладка откатила бы опубликованное: влейте его (git merge/rebase) и повторите` };
  return { ok: true, mode: 'forward' };
}

function git(args, opts = {}) {
  const r = spawnSync('git', args, { encoding: 'utf8', ...opts });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

async function fetchLive(app, path, release) {
  const url = `${APPS[app].origin}/${path}${release ? `?release=${encodeURIComponent(release)}` : `?t=${Date.now()}`}`;
  const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) fail(`HTTP ${res.status}: ${url}`);
  return { bytes: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || '' };
}

export async function guard(app, { adopt = false } = {}) {
  const root = git(['rev-parse', '--show-toplevel']).out || fail('Не git-репозиторий');
  const head = git(['rev-parse', 'HEAD'], { cwd: root }).out;
  git(['fetch', '--quiet', 'origin'], { cwd: root });
  const pushed = git(['merge-base', '--is-ancestor', head, 'origin/main'], { cwd: root }).ok;
  const live = JSON.parse((await fetchLive(app, 'version.json')).bytes);
  const isAncestor = !!live.commit && git(['merge-base', '--is-ancestor', live.commit, head], { cwd: root }).ok;
  const decision = decideGuard({ live, head, pushed, isAncestor, adopt });
  if (!decision.ok) fail(decision.reason);
  const log = decision.mode === 'forward'
    ? git(['log', '--oneline', '--no-decorate', `${live.commit}..${head}`, '--', 'ege-tasks', 'package.json'], { cwd: root }).out
    : '';
  return { ...decision, head, live, log };
}

function run(cmd, args, cwd, env = {}) {
  // stdout занят путём к dist — вывод инструментов уводим в stderr.
  const r = spawnSync(cmd, args, { cwd, stdio: ['ignore', 2, 2], env: { ...process.env, ...env } });
  if (r.error) throw r.error;
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} — код ${r.status}`);
}

function prune(root) {
  if (!existsSync(CACHE)) return;
  const dirs = readdirSync(CACHE).map(name => join(CACHE, name))
    .filter(d => existsSync(join(d, '.git'))).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const d of dirs.slice(KEEP)) git(['worktree', 'remove', '--force', d], { cwd: root });
  git(['worktree', 'prune'], { cwd: root });
}

export function prepare({ skipTests = false } = {}) {
  const root = git(['rev-parse', '--show-toplevel']).out || fail('Не git-репозиторий');
  const head = git(['rev-parse', 'HEAD'], { cwd: root }).out;
  const dir = join(CACHE, head.slice(0, 12));
  const app = join(dir, 'ege-tasks');
  const dist = join(app, 'dist');
  const markerPath = join(dist, MARKER);
  if (existsSync(markerPath)) {
    const m = JSON.parse(readFileSync(markerPath, 'utf8'));
    if (m.commit === head && (m.tested || skipTests)) {
      console.error(`Сборка ${m.releaseId} из ${short(head)} уже готова — повторно не собираю`);
      return dist;
    }
  }
  if (!existsSync(dir)) {
    git(['worktree', 'prune'], { cwd: root });
    const r = git(['worktree', 'add', '--detach', dir, head], { cwd: root });
    if (!r.ok) fail(`git worktree add: ${r.err}`);
  }
  // Зависимости: тот же lock — ссылка на node_modules основного каталога, иначе npm ci.
  const lock = p => existsSync(p) ? readFileSync(p) : null;
  const mainModules = join(root, 'ege-tasks', 'node_modules');
  if (!existsSync(join(app, 'node_modules'))) {
    const same = lock(join(app, 'package-lock.json'))?.equals(lock(join(root, 'ege-tasks', 'package-lock.json')) || Buffer.alloc(0));
    if (same && existsSync(mainModules)) symlinkSync(mainModules, join(app, 'node_modules'), 'dir');
    else run('npm', ['ci'], app);
  }
  // Несекретные VITE_-настройки сборки лежат вне Git — берём из основного каталога.
  for (const name of readdirSync(join(root, 'ege-tasks')).filter(n => /^\.env(\.production)?(\.local)?$/.test(n))) {
    writeFileSync(join(app, name), readFileSync(join(root, 'ege-tasks', name)));
  }
  if (!skipTests) run('npm', ['test'], app);
  run('npm', ['run', 'build'], app, { LEMMA_COMMIT: head });
  const meta = JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8'));
  if (meta.commit !== head) fail('В version.json сборки нет коммита');
  writeFileSync(markerPath, JSON.stringify({ commit: head, releaseId: meta.releaseId, tested: !skipTests }) + '\n');
  prune(root);
  return dist;
}

/** Быстрая сверка после rsync: версия+коммит, HTML и его точки входа. */
export async function verify(app, dist) {
  const expected = JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8'));
  const live = JSON.parse((await fetchLive(app, 'version.json', expected.releaseId)).bytes);
  if (live.releaseId !== expected.releaseId || live.commit !== expected.commit) {
    fail(`В проде ${live.releaseId}, ожидалась ${expected.releaseId}`);
  }
  const html = readFileSync(join(dist, APPS[app].page));
  const page = await fetchLive(app, APPS[app].page, expected.releaseId);
  if (!page.bytes.equals(html)) fail('Опубликованный HTML не совпал со сборкой');
  const entries = [...new Set([...html.toString().matchAll(/(?:src|href)=["']\/?(assets\/[^"']+\.(?:js|css))["']/g)].map(m => m[1]))];
  if (!entries.length) fail('В HTML нет точек входа');
  for (const name of entries) {
    const got = await fetchLive(app, name);
    if (sha256(got.bytes) !== sha256(readFileSync(join(dist, name)))) fail(`Не совпал ${name}`);
  }
  return { releaseId: expected.releaseId, commit: expected.commit, entries: entries.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const flags = new Set(rest.filter(a => a.startsWith('--')));
  const [appName, distArg] = rest.filter(a => !a.startsWith('--'));
  const needApp = () => APPS[appName] || fail('Укажите приложение: teacher или student');
  try {
    if (command === 'guard') {
      needApp();
      const g = await guard(appName, { adopt: flags.has('--adopt') });
      console.error(`Прод ${g.live.releaseId} (${short(g.live.commit) || 'без коммита'}) → выпускаю ${short(g.head)} [${g.mode}]`);
      if (g.log) console.error(g.log.split('\n').map(l => `  ${l}`).join('\n'));
    } else if (command === 'prepare') {
      console.log(prepare({ skipTests: flags.has('--skip-tests') }));
    } else if (command === 'verify') {
      needApp();
      const v = await verify(appName, resolve(distArg || fail('Нужен путь к dist')));
      console.error(`✓ ${APPS[appName].origin}: ${v.releaseId} (${short(v.commit)}), HTML и ${v.entries} точек входа совпали`);
    } else fail('Команды: guard, prepare, verify');
  } catch (error) {
    console.error(`✗ Выпуск остановлен: ${error.message}`);
    process.exitCode = 1;
  }
}
