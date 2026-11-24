import { currentAnswer, originalAnswer, remediationOf } from '../../utils/workRemediation';

/** Текущий ответ не наследует зачёркивание первоначального. */
export default function RemediationAnswerHistory({ attempt, answer }) {
  if (!remediationOf(attempt)?.answers?.[answer.task]) return null;
  const original = originalAnswer(attempt, answer), current = currentAnswer(attempt, answer);
  return <div className="remediation-answer-history">
    <div className="remediation-original">Первоначально: <del>{original.answer_raw || '(пусто)'}</del></div>
    <div className={current.is_correct ? 'correct-badge' : 'remediation-incorrect'}>
      {current.is_correct ? '✓' : '✗'} После РНО: <strong>{current.answer_raw || '(пусто)'}</strong>
      {' · '}{current.is_correct ? 'верно' : 'неверно'}
    </div>
  </div>;
}
