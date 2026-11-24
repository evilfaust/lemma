import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkStudentRelease, sealStudentRelease, runStudentRegressions, STUDENT_ORIGIN, STUDENT_REGRESSIONS } from '../../studentRelease.mjs';

const temporary = [];
afterEach(() => temporary.splice(0).forEach(p => rmSync(p, { recursive: true, force: true })));
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'lemma-release-guard-')); temporary.push(dir);
  const baseline = join(dir, 'baseline'), release = join(dir, 'release');
  const put = (name, value) => {
    mkdirSync(join(baseline, name, '..'), { recursive: true });
    writeFileSync(join(baseline, name), typeof value === 'string' ? value : JSON.stringify(value));
  };
  put('package.json', { version: '1.0.0' }); put('CHANGELOG.md', '## [1.0.0]');
  put('raspberry/deploy-student-to-vps.sh', '# deploy');
  put('ege-tasks/src/task.jsx', 'светлая подложка');
  STUDENT_REGRESSIONS.forEach(n => put(`ege-tasks/src/__tests__/${n}`, 'регрессионная проверка'));
  put('ege-tasks/dist/version.json', { version: '1.0.0', releaseId: '1.0.0-001' });
  put('published-verification.json', { origin: STUDENT_ORIGIN, htmlMatches: true,
    expected: { releaseId: '1.0.0-001' }, published: { releaseId: '1.0.0-001' } });
  cpSync(baseline, release, { recursive: true });
  writeFileSync(join(release, 'package.json'), JSON.stringify({ version: '1.0.1' }));
  writeFileSync(join(release, 'CHANGELOG.md'), '## [1.0.1]');
  return { baseline, release, put };
}

describe('защита ученического релиза от отката опубликованных функций', () => {
  it('не повторяет успешные тесты; изменение кода, зависимостей и --force требуют нового прогона', () => {
    const { release } = fixture();
    mkdirSync(join(release, 'ege-tasks/node_modules'), { recursive: true });
    const lock = join(release, 'ege-tasks/node_modules/.package-lock.json');
    writeFileSync(lock, '{}');
    let calls = 0;
    const run = () => { calls++; return { status: 0 }; };
    expect(runStudentRegressions(release, { run }).cached).toBe(false);
    expect(runStudentRegressions(release, { run }).cached).toBe(true);
    expect(calls).toBe(1);
    writeFileSync(join(release, 'ege-tasks/src/task.jsx'), 'правка');
    expect(runStudentRegressions(release, { run }).cached).toBe(false);
    writeFileSync(lock, '{"changed":true}');
    expect(runStudentRegressions(release, { run }).cached).toBe(false);
    expect(runStudentRegressions(release, { run, force: true }).cached).toBe(false);
    expect(calls).toBe(4);
  });
  it('не использует неуспешный прогон и обнаруживает правку во время тестов', () => {
    const { release } = fixture();
    mkdirSync(join(release, 'ege-tasks/node_modules'), { recursive: true });
    writeFileSync(join(release, 'ege-tasks/node_modules/.package-lock.json'), '{}');
    expect(runStudentRegressions(release, { run: () => ({ status: 1 }) }).status).toBe(1);
    expect(runStudentRegressions(release, { run: () => ({ status: 0 }) }).cached).toBe(false);
    expect(() => runStudentRegressions(release, { force: true, run: () => {
      writeFileSync(join(release, 'ege-tasks/src/task.jsx'), 'параллельная правка'); return { status: 0 };
    } })).toThrow(/во время тестов/);
    expect(runStudentRegressions(release, { run: () => ({ status: 0 }) }).cached).toBe(false);
    expect(runStudentRegressions(release, { force: true, run: () => ({ status: 1 }) }).status).toBe(1);
    expect(runStudentRegressions(release, { run: () => ({ status: 0 }) }).cached).toBe(false);
  });
  it('не принимает учительскую базу вместо ученического production', () => {
    const { baseline, release, put } = fixture();
    put('published-verification.json', { origin: 'https://l.oipav.ru', htmlMatches: true,
      expected: { releaseId: '1.0.0-001' }, published: { releaseId: '1.0.0-001' } });
    expect(() => sealStudentRelease(release, baseline, [])).toThrow(/именно student/);
  });
  it('останавливает потерю старой функции вне заявленного состава', () => {
    const { baseline, release } = fixture();
    writeFileSync(join(release, 'ege-tasks/src/task.jsx'), 'старый код без подложки');
    expect(() => sealStudentRelease(release, baseline, [])).toThrow(/Незаявленные изменения.*task.jsx/);
  });
  it('обнаруживает правку исходников или тестов после проверки состава', () => {
    const { baseline, release } = fixture();
    sealStudentRelease(release, baseline, []);
    expect(checkStudentRelease(release, '1.0.0-001').version).toBe('1.0.1');
    writeFileSync(join(release, `ege-tasks/src/__tests__/${STUDENT_REGRESSIONS[0]}`), 'проверка удалена');
    expect(() => checkStudentRelease(release, '1.0.0-001')).toThrow(/после seal/);
  });
  it('не разрешает публикацию поверх изменившегося production', () => {
    const { baseline, release } = fixture();
    sealStudentRelease(release, baseline, []);
    expect(() => checkStudentRelease(release, '1.0.0-002')).toThrow(/Устаревшая основа/);
  });
  it('сверяет последнюю запись истории с версией пакета, а не наличие старой записи', () => {
    const { baseline, release } = fixture();
    writeFileSync(join(release, 'CHANGELOG.md'), '## [1.0.2]\n\n## [1.0.1]');
    expect(() => sealStudentRelease(release, baseline, [])).toThrow(/Последняя версия CHANGELOG/);
  });
  it('не разрешает пропустить регрессионные проверки или подменить сборку', () => {
    const { baseline, release } = fixture();
    const test = `ege-tasks/src/__tests__/${STUDENT_REGRESSIONS[0]}`;
    rmSync(join(release, test));
    expect(() => sealStudentRelease(release, baseline, [test])).toThrow(/обязательный регрессионный тест/);
    cpSync(join(baseline, test), join(release, test));
    sealStudentRelease(release, baseline, []);
    expect(() => checkStudentRelease(release, '1.0.0-001', true)).toThrow(/Версия сборки/);
  });
  it('сохраняет полный состав разрешённой правки и защищает базовый исходник', () => {
    const { baseline, release } = fixture();
    sealStudentRelease(baseline, baseline, []);
    writeFileSync(join(baseline, 'ege-tasks/src/task.jsx'), 'изменённая база');
    expect(() => sealStudentRelease(release, baseline, [])).toThrow(/базового релиза изменились/);
  });
});
