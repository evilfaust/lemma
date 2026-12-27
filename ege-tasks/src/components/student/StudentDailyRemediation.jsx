import { useState } from 'react';
import { Alert, Button } from 'antd';
import MathRenderer from '../MathRenderer';
import { api } from '../../shared/services/pocketbase';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { dailyError } from '../../utils/dailyTests';
import { dailyFileUrl, dailyMediaMarkdown } from '../../utils/dailyTestMedia';
import { dailyRemediationAnswer, dailyRemediationSummary, dailyRemediationTasks } from '../../utils/dailyRemediation';
import { answerCells, isAnswerFilled } from '../../utils/answerCells';
import AnswerField from './AnswerField';
import { StudentTaskCard, StudentTestProgress, SubmitSummary } from './StudentTestLayout';

/**
 * Работа над ошибками в домашнем тесте (этап 3 DAILY_TESTS_REDESIGN.md):
 * одна дополнительная сдача только ошибочных заданий. Проверяет сервер;
 * эталонов и решений ученик не видит — только свой прежний ответ и ✓/✗ после сдачи.
 */
const fixKey = (student, assignment) => `lemma.edt.fix.${student}.${assignment}`;
const readFix = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const writeFix = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* Ответы остаются на экране. */ } };

/** Предложение РНО и итог «было → стало» над заданиями сданного теста. */
export function DailyRemediationBanner({ item, onStart }) {
  const remediation = item?.remediation;
  const summary = dailyRemediationSummary(remediation);
  if (summary) return <Alert type="success" showIcon className="student-edt-fix-summary"
    message={summary.text} description={`${summary.fixed} · ${summary.date} МСК`} />;
  if (!remediation?.available || !remediation.keys?.length) return null;
  const count = remediation.keys.length;
  return <Alert type="info" showIcon className="student-edt-fix-offer" message="Можно исправить ошибки"
    description={`Заданий с ошибкой: ${count}. Ответить заново можно один раз; исправленный результат станет текущим.`}
    action={<Button type="primary" onClick={onStart}>Исправить ошибки</Button>} />;
}

/** Строка ответа сданного задания с учётом РНО: «первый → исправленный». */
export function DailyRemediationAnswer({ item, taskKey }) {
  const answer = dailyRemediationAnswer(item?.remediation, taskKey, item?.responses?.[taskKey]);
  if (!answer) return null;
  return <p className={`student-edt-fix-answer${answer.correct ? ' is-correct' : ' is-wrong'}`}>
    Первый ответ: {answer.first} → после исправления: {answer.retry || 'пусто'} {answer.correct ? '✓' : '✗'}
  </p>;
}

export default function StudentDailyRemediation({ item, student, modal, onDone, onCancel }) {
  const tasks = dailyRemediationTasks(item);
  const key = fixKey(student.id, item.id);
  const [answers, setAnswers] = useState(() => {
    const saved = readFix(key);
    return saved?.submittedAt === item.submitted_at && saved.answers ? saved.answers : {};
  });
  const [sending, setSending] = useState(false), [error, setError] = useState('');
  useBlockAppReload(true);
  const cells = Object.fromEntries(tasks.map(task => [task.key, answerCells(task.statement_md)]));
  const isFilled = task => isAnswerFilled(answers[task.key], cells[task.key]);
  const filled = tasks.filter(isFilled).length;
  const change = (taskKey, value) => {
    const next = { ...answers, [taskKey]: value };
    setAnswers(next);
    writeFix(key, { submittedAt: item.submitted_at, answers: next });
  };
  const send = async () => {
    setSending(true); setError('');
    try {
      const responses = Object.fromEntries(tasks.map(task => [task.key, answers[task.key] || '']));
      const result = await api.saveDailyTestAttempt('remediate', { id: item.id, responses, ...(item.epoch !== undefined ? { epoch: item.epoch } : {}) });
      writeFix(key, null);
      onDone(result.item);
    } catch (err) { setError(dailyError(err)); }
    finally { setSending(false); }
  };
  const confirm = () => modal.confirm({
    title: 'Отправить исправления?',
    content: <SubmitSummary tasks={tasks} empty={tasks.filter(task => !isFilled(task)).map(task => task.number)}
      note="Работу над ошибками можно сдать только один раз." />,
    okText: 'Отправить', cancelText: 'Продолжить', onOk: send,
  });
  return <section className="student-edt-fix" aria-label="Работа над ошибками">
    <div className="student-edt-intro student-test-header">
      <p>Работа над ошибками: только задания с ошибкой. Сравните с прежним ответом и решите заново.</p>
    </div>
    {error && <Alert type="error" showIcon message={error} />}
    <StudentTestProgress answered={filled} total={tasks.length} />
    {tasks.map((task, index) => <StudentTaskCard key={task.key} id={`daily-fix-${index}`} number={task.number}
      filled={isFilled(task)} className="student-edt-task"
      statement={<><MathRenderer text={dailyMediaMarkdown(cells[task.key]?.text ?? task.statement_md, item.file_token)} answerBoxes />
        {task.show_image && task.image && <img src={dailyFileUrl(task.image, item.file_token)} alt={`Чертёж к заданию ${task.number}`} />}</>}>
      <p className="student-edt-hint">Прежний ответ: {task.previous || 'пусто'}</p>
      <div className="student-edt-answer"><span>Новый ответ</span>
        <AnswerField cells={cells[task.key]} label={`Исправленный ответ на задание ${task.number}`} value={answers[task.key] || ''}
          disabled={sending} onChange={value => change(task.key, value)} />
      </div>
    </StudentTaskCard>)}
    <footer className="student-edt-submit">
      <p>Заполнено {filled} из {tasks.length} заданий</p>
      <Button type="primary" size="large" block loading={sending} onClick={confirm}>Отправить исправления</Button>
      <Button block disabled={sending} onClick={onCancel}>Вернуться к результату</Button>
    </footer>
  </section>;
}
