import { dailyDate, dailyMoscow } from './dailyTests';

/**
 * РНО и карточки главной в домашних тестах (этап 3 DAILY_TESTS_REDESIGN.md).
 * Чистая логика без сети. Право на РНО решает сервер
 * (`pb_hooks/daily_test_remediation_lib.js`): здесь только показ того, что он прислал.
 */

/** Задания РНО: только ошибочные, с исходным номером и прежним ответом. */
export function dailyRemediationTasks(item) {
  const keys = new Set(item?.remediation?.keys || []);
  return (item?.tasks || []).filter(task => keys.has(task.key))
    .map(task => ({ ...task, previous: item.responses?.[task.key] || '' }));
}

/** Строка итога «было → стало» после РНО; null — РНО не сдавалась. */
export function dailyRemediationSummary(remediation) {
  const done = remediation?.submitted || (remediation?.submitted_at ? remediation : null);
  if (!done) return null;
  const total = done.keys?.length || 0;
  return {
    text: `После работы над ошибками: ${done.score} из ${done.max_score} (было ${done.original_score})`,
    fixed: `Исправлено ${done.fixed} из ${total}`,
    date: dailyDate(done.submitted_at),
  };
}

/** Ответ ученика по заданию с учётом РНО: «первый → исправленный». */
export function dailyRemediationAnswer(remediation, key, current = '') {
  const done = remediation?.submitted || (remediation?.submitted_at ? remediation : null);
  if (!done || !(done.keys || []).includes(key)) return null;
  const first = done.original_responses?.[key] || '';
  const retry = done.answers?.[key] || {};
  return { first: first || 'пусто', retry: retry.answer ?? current ?? '', correct: !!retry.correct };
}

const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};

function dueLabel(deadline, now) {
  const due = dailyMoscow(deadline), today = dailyMoscow(now);
  if (!due.isValid()) return 'Без срока';
  if (due.valueOf() <= now) return `Срок истёк · ${due.format('DD.MM HH:mm')} МСК`;
  if (due.format('YYYY-MM-DD') === today.format('YYYY-MM-DD')) return `Сегодня до ${due.format('HH:mm')} МСК`;
  return `Сдать до ${due.format('dd, DD.MM HH:mm')} МСК`;
}

/**
 * Карточки домашних тестов для «Сделать» на главной: открытые и просроченные
 * несданные тесты (по сроку), затем предложения РНО. summary — ответ
 * `/api/lemma/daily-tests/my?summary=1`; у старого backend полей нет — пусто.
 */
export function dailyHomeRows(summary, now = Date.now()) {
  const due = (Array.isArray(summary?.due) ? summary.due : [])
    .filter(row => row?.id && row.state !== 'submitted')
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .map(row => {
      const overdue = Date.parse(row.deadline) <= now;
      return { key: 'due:' + row.id, id: row.id, kind: 'test', title: row.title || 'Домашний тест',
        sub: row.purpose === 'retake' ? 'Пересдача' : row.purpose === 'practice' ? 'Повторение по ошибкам' : row.series_title || 'Домашний тест',
        due: dueLabel(row.deadline, now), overdue, action: row.state === 'started' ? 'Продолжить' : 'Начать' };
    });
  const fixes = (Array.isArray(summary?.remediation) ? summary.remediation : [])
    .filter(row => row?.id && row.errors > 0)
    .map(row => ({ key: 'fix:' + row.id, id: row.id, kind: 'remediation', title: row.title || 'Домашний тест',
      sub: `Работа над ошибками · ${row.errors} ${plural(row.errors, 'задание', 'задания', 'заданий')}`,
      due: `Результат ${row.score} из ${row.max_score}`, overdue: false, action: 'Исправить' }));
  return [...due, ...fixes];
}
