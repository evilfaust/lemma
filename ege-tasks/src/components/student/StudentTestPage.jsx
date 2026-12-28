import { useCallback } from 'react';
import { Input } from 'antd';
import { StudentTaskCard } from './StudentTestLayout';
import StudentAttemptScreen from './StudentAttemptScreen';
import MathRenderer from '../MathRenderer';
import useAttemptSolving from '../../hooks/useAttemptSolving';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';
import { checkTaskAnswer } from '../../utils/answerChecker';
import { isFilledValue } from '../../utils/attemptDraft';

/**
 * Страница прохождения обычной работы: задачи варианта с полями для ответов.
 */
const StudentTestPage = ({ studentSession }) => {
  const { attempt, tasks } = studentSession;

  const grade = useCallback((answers) => {
    const records = tasks.map((task) => {
      const raw = answers[task.id] || '';
      const { isCorrect, normalized } = checkTaskAnswer(raw, task);
      return {
        attempt: attempt.id,
        task: task.id,
        answer_raw: raw,
        answer_normalized: isNaN(normalized) ? 0 : normalized,
        is_correct: isCorrect,
      };
    });
    return { score: records.filter(r => r.is_correct).length, records };
  }, [attempt?.id, tasks]);

  const solving = useAttemptSolving(studentSession, { storagePrefix: 'ege_student_answers_', grade });
  const { answers, setAnswer } = solving;

  return (
    <StudentAttemptScreen studentSession={studentSession} solving={solving} note=" После отправки изменить ответы нельзя.">
      {tasks.map((task, idx) => (
        <StudentTaskCard key={task.id} number={idx + 1} filled={isFilledValue(answers[task.id])} statement={<>
          <MathRenderer text={task.statement_md} answerBoxes />
          {(task.image_url || task.image) && (
            <img
              src={task.image_url || `${PB_BASE_URL}/api/files/tasks/${task.id}/${task.image}`}
              alt=""
              style={{ maxWidth: '100%', marginTop: 8, borderRadius: 12 }}
            />
          )}
        </>}>
          <Input
            className="task-answer-input"
            placeholder="Ответ"
            inputMode="text"
            type="text"
            maxLength={500}
            value={answers[task.id] || ''}
            onChange={e => setAnswer(task.id, e.target.value)}
          />
        </StudentTaskCard>
      ))}
    </StudentAttemptScreen>
  );
};

export default StudentTestPage;
