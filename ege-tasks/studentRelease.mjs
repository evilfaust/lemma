import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const STUDENT_ORIGIN = 'https://student.oipav.ru';
export const STUDENT_REGRESSIONS = [
  'studentDrawingTheme.test.jsx', 'studentProgressTheme.test.jsx', 'studentAvatarUpload.test.jsx',
  'studentDailyTests.test.jsx', 'studentDrillTest.test.jsx', 'studentTaskOrder.test.jsx',
  'studentRelease.test.js', 'verifyRelease.test.js', 'dailyTests.test.js', 'dailyTestSummary.test.js',
  'achievementGallery.test.jsx', 'AchievementBadge.test.jsx', 'achievementEngine.test.js',
  'storyPresentation.test.jsx', 'studentStories.test.jsx', 'stories.test.js', 'storiesApi.test.js', 'storyArtifacts.test.jsx', 'storyRewardNotifications.test.jsx', 'studentHeaderActions.test.jsx',
  'studentLessonsRedesign.test.jsx', 'studentWeek.test.jsx', 'studentLessons.test.js',
  'remediationDiscovery.test.jsx', 'remediationDiscoveryApi.test.js', 'remediationNavigation.test.jsx',
  'lessonClassmates.test.jsx', 'attemptRetake.test.jsx', 'studentRemediation.test.jsx', 'remediationProgress.test.jsx',
];
const MANIFEST = 'student-release-source.json';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };

// Сохраняем весь исходник фронтенда, включая тесты и сборочные скрипты.
// Окружение с секретами, зависимости и результат сборки в манифест не входят.
export function sourceHashes(root) {
  const result = {};
  function walk(name) {
    const file = join(root, name);
    if (!existsSync(file)) return;
    for (const entry of readdirSync(file, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (['node_modules', 'dist', '.git', '.DS_Store', 'CLAUDE.md', 'CLAUDE.MD', 'AGENTS.md'].includes(entry.name)
        || entry.name.startsWith('.env')) continue;
      const child = `${name}/${entry.name}`;
      requireThat(!entry.isSymbolicLink(), `Исходник не должен быть внешней ссылкой: ${child}`);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) result[child] = sha(readFileSync(join(root, child)));
    }
  }
  walk('ege-tasks');
  for (const name of ['package.json', 'raspberry/deploy-student-to-vps.sh']) {
    requireThat(existsSync(join(root, name)), `Отсутствует ${name}`);
    result[name] = sha(readFileSync(join(root, name)));
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function requireRegressions(root) {
  for (const name of STUDENT_REGRESSIONS) {
    requireThat(existsSync(join(root, 'ege-tasks/src/__tests__', name)), `Отсутствует обязательный регрессионный тест ${name}`);
  }
}

function version(root) {
  const value = json(join(root, 'package.json')).version;
  const latest = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').match(/^## \[([^\]]+)\]/m)?.[1];
  requireThat(latest === value, 'Последняя версия CHANGELOG не совпадает с package.json');
  return value;
}

export function sealStudentRelease(root, baseline, allowedPaths) {
  requireThat(Array.isArray(allowedPaths) && allowedPaths.every(p => typeof p === 'string'), 'Список изменений должен быть массивом путей');
  const verified = json(join(baseline, 'published-verification.json'));
  const meta = json(join(baseline, 'ege-tasks/dist/version.json'));
  requireThat(verified.origin === STUDENT_ORIGIN && verified.htmlMatches === true
    && verified.published?.releaseId === meta.releaseId && verified.expected?.releaseId === meta.releaseId,
  'Основой должен быть проверенный релиз именно student.oipav.ru, а не учительского сайта');
  if (existsSync(join(baseline, MANIFEST))) {
    const sealedBase = json(join(baseline, MANIFEST));
    requireThat(sealedBase.version === meta.version && sealedBase.sourceSha256 === sha(JSON.stringify(sourceHashes(baseline))),
      'Исходники базового релиза изменились после их фиксации');
  }
  requireRegressions(root);
  const before = sourceHashes(baseline), after = sourceHashes(root);
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(p => before[p] !== after[p]).sort();
  const allowed = new Set([...allowedPaths, 'package.json', 'CHANGELOG.md']);
  const unexpected = changed.filter(p => !allowed.has(p));
  requireThat(!unexpected.length, `Незаявленные изменения относительно ученического production: ${unexpected.join(', ')}`);
  const manifest = { schema: 1, origin: STUDENT_ORIGIN, version: version(root), baselineReleaseId: meta.releaseId,
    baselineRoot: resolve(baseline), changes: changed, source: after, sourceSha256: sha(JSON.stringify(after)) };
  writeFileSync(join(root, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export function checkStudentRelease(root, liveReleaseId, built = false) {
  requireThat(existsSync(join(root, MANIFEST)), 'Нет student-release-source.json: подготовьте и зафиксируйте состав релиза командой seal');
  const manifest = json(join(root, MANIFEST));
  requireThat(manifest.schema === 1 && manifest.origin === STUDENT_ORIGIN, 'Неверное происхождение ученического релиза');
  requireThat(manifest.baselineReleaseId === liveReleaseId, `Устаревшая основа: ${manifest.baselineReleaseId}; в production ${liveReleaseId}`);
  requireThat(manifest.version === version(root), 'Версия изменилась после фиксации исходников');
  requireRegressions(root);
  const actual = sourceHashes(root);
  requireThat(manifest.sourceSha256 === sha(JSON.stringify(actual))
    && JSON.stringify(manifest.source) === JSON.stringify(actual), 'Исходники или тесты изменились после seal: пересмотрите состав и повторите подготовку');
  if (built) requireThat(json(join(root, 'ege-tasks/dist/version.json')).version === manifest.version, 'Версия сборки не совпадает с исходниками');
  return manifest;
}

// Повторный запуск того же набора в неизменной релизной копии не нужен.
// Отпечаток охватывает ВСЕ исходники/тесты/настройки и установленные зависимости.
export function regressionFingerprint(root) {
  const installed = join(root, 'ege-tasks/node_modules/.package-lock.json');
  if (!existsSync(installed)) return null; // нет сведений о зависимостях — запускаем всегда
  return sha(JSON.stringify({ source: sourceHashes(root), node: process.version,
    dependencies: sha(readFileSync(installed)), tests: STUDENT_REGRESSIONS, root: resolve(root) }));
}

export function runStudentRegressions(root, { force = false, run = spawnSync } = {}) {
  requireRegressions(root);
  const fingerprint = regressionFingerprint(root);
  const directory = join(root, 'ege-tasks/node_modules/.cache/lemma-release');
  const receipt = join(directory, 'student-regressions.json');
  let cached;
  try { cached = json(receipt); } catch { /* первый запуск или неполная запись */ }
  if (!force && fingerprint && cached?.fingerprint === fingerprint && cached?.passed === true) {
    return { cached: true, status: 0 };
  }
  rmSync(receipt, { force: true });
  const result = run('npm', ['test', '--', ...STUDENT_REGRESSIONS.map(p => `src/__tests__/${p}`)],
    { cwd: join(root, 'ege-tasks'), stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) return { cached: false, status: result.status ?? 1 };
  requireThat(regressionFingerprint(root) === fingerprint, 'Исходники или зависимости изменились во время тестов');
  if (fingerprint) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(receipt, JSON.stringify({ fingerprint, passed: true, checkedAt: new Date().toISOString() }) + '\n');
  }
  return { cached: false, status: 0 };
}

const ownPath = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === ownPath) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [command, first, second] = process.argv.slice(2);
  try {
    if (command === 'seal') {
      requireThat(first && second, 'Использование: seal <каталог текущего ученического релиза> <JSON со списком изменённых путей>');
      const result = sealStudentRelease(root, resolve(first), json(resolve(second)));
      console.log(`Состав ${result.version} сохранён: ${result.changes.length} изменений относительно ${result.baselineReleaseId}`);
    } else if (command === 'check') {
      requireThat(first, 'Нужен releaseId текущего ученического production');
      const result = checkStudentRelease(root, first, second === '--built');
      console.log(`Исходники ${result.version} совпадают с сохранённым составом; основа ${first}`);
    } else if (command === 'test') {
      const result = runStudentRegressions(root, { force: first === '--force' });
      if (result.cached) console.log('Обязательные тесты уже прошли для этих исходников и зависимостей — повтор не нужен');
      process.exitCode = result.status;
    } else throw new Error('Команды: seal, check, test');
  } catch (error) {
    console.error(`Выкладка ученика остановлена: ${error.message}`);
    process.exitCode = 1;
  }
}
