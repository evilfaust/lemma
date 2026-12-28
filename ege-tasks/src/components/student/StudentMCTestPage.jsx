import { useCallback } from 'react';
import { Button, Typography, Radio, Input } from 'antd';
import { StudentTaskCard } from './StudentTestLayout';
import StudentAttemptScreen from './StudentAttemptScreen';
import MathRenderer from '../MathRenderer';
import useAttemptSolving from '../../hooks/useAttemptSolving';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';
import { isFilledValue } from '../../utils/attemptDraft';
import { gradeDrill } from '../../utils/drillTest';

const { Text } = Typography;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Оборачивает текст опции в $...$ если это LaTeX без делимитеров.
 * Нужно для тригонометрических тестов, где опции хранятся как сырой LaTeX.
 */
function wrapOptionText(text) {
  if (!text) return '';
  if (text.includes('$') || text.includes('\\(') || text.includes('\\[')) return text;
  if (/\\[a-zA-Z]|[_^{]/.test(text)) return `$${text}$`;
  return text;
}

/**
 * Страница прохождения теста с выбором ответа (MC).
 */
const StudentMCTestPage = ({ studentSession }) => {
  const { attempt, variant, tasks, variantError } = studentSession;
  // Тренировка из генератора (v3.9.296): ответы — в attempts.drill_answers;
  // в режиме «Вписать ответ» вместо вариантов — поле ввода
  const isDrill = !!variant?.drill;
  const isInput = isDrill && variant?.answerMode === 'input';
  // Ответы с корнями и π (тригонометрия): на телефоне этих знаков нет — кнопки.
  // Решается на весь тест, а не на задание, — иначе кнопка подсказывала бы ответ.
  const symbolKeys = isInput && (tasks || []).some(t => /\\sqrt|\\pi/.test(t.answer || ''));

  const grade = useCallback((answers) => {
    if (isDrill) {
      const { score, drill_answers: drillAnswers } = gradeDrill(tasks, answers, isInput ? 'input' : 'choice');
      return { score, drillAnswers };
    }
    const records = tasks.map((task) => {
      const chosen = answers[task.id];
      const picked = typeof chosen === 'number';
      return {
        attempt: attempt.id,
        task: task.id,
        answer_raw: picked ? String(chosen) : '',
        answer_normalized: picked ? chosen : 0,
        is_correct: picked && !!task.mc_options?.[chosen]?.is_correct,
      };
    });
    return { score: records.filter(r => r.is_correct).length, records };
  }, [attempt?.id, isDrill, isInput, tasks]);

  const solving = useAttemptSolving(studentSession, { storagePrefix: 'ege_student_mc_answers_', grade });
  const { answers, setAnswer } = solving;

  if (variantError && !variant) {
    return (
      <div className="student-test">
        <Text type="danger">{variantError}</Text>
      </div>
    );
  }

  return (
    <StudentAttemptScreen studentSession={studentSession} solving={solving}>
      {tasks.map((task, idx) => {
        const value = answers[task.id];
        const opts = task.mc_options || [];
        return (
          <StudentTaskCard key={task.id} number={idx + 1} filled={isFilledValue(value)} statement={<>
              <MathRenderer text={task.statement_md} />
              {(task.image_url || task.image) && (
                <img
                  src={task.image_url || `${PB_BASE_URL}/api/files/tasks/${task.id}/${task.image}`}
                  alt=""
                  style={{ maxWidth: '100%', marginTop: 8, borderRadius: 12 }}
                />
              )}
            </>}>
            {isInput ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Input
                  className="task-answer-input"
                  placeholder={symbolKeys ? 'Ответ: 7/9, √3/2 или 5π/6' : 'Ответ: число, дробь 7/9 или 2 1/3'}
                  inputMode="text"
                  type="text"
                  maxLength={500}
                  value={value || ''}
                  onChange={e => setAnswer(task.id, e.target.value)}
                />
                {symbolKeys && ['√', 'π'].map(sym => (
                  <Button key={sym} onClick={() => setAnswer(task.id, `${value || ''}${sym}`)}>{sym}</Button>
                ))}
              </div>
            ) : (
              <Radio.Group
                value={answers[task.id]}
                onChange={(e) => setAnswer(task.id, e.target.value)}
                style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}
              >
                {opts.map((opt, oi) => (
                  <Radio
                    key={oi}
                    value={oi}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: '1px solid var(--ant-color-border, #d9d9d9)',
                      background: answers[task.id] === oi ? 'var(--ant-color-primary-bg, #e6f4ff)' : 'transparent',
                      margin: 0,
                      alignItems: 'flex-start',
                    }}
                  >
                    <strong style={{ marginRight: 8 }}>{LETTERS[oi]}.</strong>
                    <MathRenderer text={wrapOptionText(opt.text || '')} />
                  </Radio>
                ))}
              </Radio.Group>
            )}
          </StudentTaskCard>
        );
      })}
    </StudentAttemptScreen>
  );
};

export default StudentMCTestPage;
