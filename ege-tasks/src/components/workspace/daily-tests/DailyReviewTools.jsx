import { useState } from 'react';
import { Alert, Button, DatePicker, Input, InputNumber, Modal, Space } from 'antd';
import DailyFileLink from '../../shared/DailyFileLink';
import ResultAnswerEditor from '../../results/ResultAnswerEditor';
import MathRenderer from '../../MathRenderer';
import { dailyMoscow, dailyRecordId } from '../../../utils/dailyTests';
import { dailyMediaMarkdown } from '../../../utils/dailyTestMedia';

const iso = value => value?.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';
/**
 * part: 'answers' — ручная проверка письменных заданий (вкладка «Ответы»);
 * 'followup' — пересдача и повторение (вкладка «Попытки и зачёт»); без part — всё.
 */
export default function DailyReviewTools({ review, canEdit, busy, mutate, part, start, onDismiss }) {
  const showAnswers = part !== 'followup', showFollowup = part !== 'answers';
  const prepare = action => ({ action, id: dailyRecordId(), opens_at: dailyMoscow(), deadline: dailyMoscow().add(1, 'day') });
  const assignment = review.assignment, graded = assignment.state === 'submitted' && assignment.grading_state === 'graded';
  const [child, setChild] = useState(() => (canEdit && graded && showFollowup && ['retake', 'practice'].includes(start) ? prepare(start) : null)), [marks, setMarks] = useState({});
  const manual = (review.assignment.entry_mode === 'score' || review.assignment.credit_kind ? [] : review.tasks).filter(task => task.grading_mode === 'manual');
  return <>
    {showFollowup && <>
    <p>{review.test.purpose === 'retake' ? 'Отдельная пересдача. Первый результат сохранён.' : review.test.purpose === 'practice' ? 'Персональное повторение по ошибкам.' : ''}</p>
    {canEdit && graded && <Space wrap>
      {['retake', 'practice'].map(action => <Button key={action} disabled={busy} onClick={() => setChild(prepare(action))}>
        {action === 'retake' ? 'Подготовить пересдачу' : 'Повторение по ошибкам'}
      </Button>)}
    </Space>}
    {!!review.related?.length && <Alert type="info" message={`Связанных пересдач и повторений: ${review.related.length}`} description={review.related.map(test => test.title).join('; ')} />}
    </>}
    {showAnswers && manual.map(task => {
      const previous = assignment.results?.find(r => r.key === task.key);
      const value = marks[task.key] || { score: previous?.score ?? null, comment: assignment.feedback?.[task.key] || '' };
      return <section className="edt-task" key={task.key}><b>Письменное задание {task.number} · максимум {task.max_score}</b>
        {task.solution_md && <><p>Решение</p><MathRenderer text={dailyMediaMarkdown(task.solution_md, review.file_token)} /></>}
        {task.criteria_md && <><p>Критерии</p><MathRenderer text={dailyMediaMarkdown(task.criteria_md, review.file_token)} /></>}
        {(review.files || []).filter(file => file.key === task.key).map(file => <p key={file.id}><DailyFileLink file={file} /></p>)}
        {canEdit && assignment.state === 'submitted' && <Space direction="vertical" style={{ width: '100%' }}>
          <ResultAnswerEditor showAnswer={false} commentMultiline mark={value.score} maxScore={task.max_score} comment={value.comment}
            markLabel={`Балл за задание ${task.number}`} commentLabel={`Комментарий к заданию ${task.number}`}
            onMark={score => setMarks(old => ({ ...old, [task.key]: { ...value, score } }))}
            onComment={comment => setMarks(old => ({ ...old, [task.key]: { ...value, comment } }))} />
        </Space>}
      </section>;
    })}
    {showAnswers && canEdit && manual.length > 0 && assignment.state === 'submitted' && <Button type="primary" disabled={busy} onClick={() => mutate('grade', {
      id: assignment.id, revision: assignment.revision, marks: manual.map(t => ({ key: t.key,
        score: (marks[t.key] || {}).score ?? assignment.results?.find(r => r.key === t.key)?.score ?? null,
        comment: (marks[t.key] || {}).comment ?? assignment.feedback?.[t.key] ?? '' })),
    })}>Сохранить проверку</Button>}
    {showFollowup && <Modal title={child?.action === 'retake' ? 'Отдельная пересдача' : 'Персональное повторение'} open={!!child} confirmLoading={busy} onCancel={() => { if (busy) return; setChild(null); onDismiss?.(); }}
      okText="Создать черновик" onOk={() => child && mutate(child.action, { id: child.id, assignment: assignment.id, opens_at: iso(child.opens_at), deadline: iso(child.deadline) }, () => setChild(null))}>
      <p>{child?.action === 'retake' ? 'Новая попытка с тем же вариантом. Первый результат остаётся в журнале и исходной динамике.' : 'Новые задачи банка по номерам с потерей баллов и соответствующим подтемам. Черновик нужно просмотреть и опубликовать.'}</p>
      <p>Открытие, МСК</p><DatePicker aria-label="Открытие повторной работы" showTime format="DD.MM.YYYY HH:mm" value={child?.opens_at} allowClear={false} onChange={opens_at => opens_at && setChild(old => ({ ...old, opens_at }))} />
      <p>Срок, МСК</p><DatePicker aria-label="Срок повторной работы" showTime format="DD.MM.YYYY HH:mm" value={child?.deadline} allowClear={false} onChange={deadline => deadline && setChild(old => ({ ...old, deadline }))} />
    </Modal>}
  </>;
}
