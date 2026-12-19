import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Drawer, Empty, List, Spin, Switch, Tag, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { groupHeatmapAnswers, heatmapRemediationSelection } from '../../utils/heatmapBreakdown';
import MathRenderer from '../MathRenderer';
import TaskStatementRenderer from '../TaskStatementRenderer';
import ClassRemediationModal from '../worksheet/ClassRemediationModal';

const { Text } = Typography;

function AnswerValue({ value, tone, latex = false }) {
  return (
    <span className={`eh-answer-value eh-answer-value--${tone}`}>
      {tone === 'skipped' ? 'Ответ пропущен' : latex ? <MathRenderer text={`$${value}$`} /> : <code>{value}</code>}
    </span>
  );
}

function ExpectedAnswer({ value, latex }) {
  return (
    <div className="eh-answer-line">
      <Text strong>Верный ответ</Text>
      <AnswerValue value={value} tone="expected" latex={latex} />
    </div>
  );
}

function TaskDetails({ id }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const task = await api.getTask(id);
      if (!task) throw new Error('Задача недоступна');
      const images = /!\[[^\]]*\]\(/.test(task.statement_md || '') ? await api.getTaskImages(id) : null;
      if (active) setRecord({ task, images: images?.condition || [] });
    })().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [id]);

  if (error) return <Alert type="warning" showIcon message="Не удалось открыть задачу" />;
  if (!record) return <Spin size="small" />;

  return (
    <>
      <TaskStatementRenderer text={record.task.statement_md} images={record.images} />
      {record.task.image_url || record.task.image ? (
        <img className="eh-task-image" src={api.getTaskImageUrl(record.task)} alt="Рисунок к задаче" />
      ) : null}
    </>
  );
}

function TaskToggle({ entry }) {
  const [expanded, setExpanded] = useState(false);
  if (!entry.taskId && !entry.statement && !entry.statementMd && !entry.instruction) return null;
  return (
    <>
      <Button size="small" onClick={() => setExpanded(value => !value)} aria-expanded={expanded}>
        {expanded ? 'Скрыть задачу' : 'Открыть задачу'} {entry.code}
      </Button>
      {expanded && (entry.taskId ? <TaskDetails id={entry.taskId} /> : (
        <>
          {entry.instruction && <Text type="secondary">{entry.instruction}</Text>}
          {entry.statementMd && <MathRenderer text={entry.statementMd} />}
          {entry.statement && <MathRenderer text={`$${entry.statement}$`} />}
        </>
      ))}
    </>
  );
}

function AnswerDetails({ entry, workTitle }) {
  const submitted = entry.date ? new Date(entry.date.replace(' ', 'T')) : null;
  const date = submitted && !Number.isNaN(submitted.valueOf()) ? submitted.toLocaleDateString('ru-RU') : null;
  const context = [workTitle, entry.variant != null ? `Вариант ${entry.variant}` : null, date].filter(Boolean).join(' · ');
  const tone = entry.skipped ? 'skipped' : entry.correct ? 'correct' : 'error';

  return (
    <div className="eh-answer">
      <div className="eh-answer-top">
        <Text type="secondary">{context}</Text>
        {entry.correct ? <Tag color="success">{entry.skipped ? 'Зачтено' : 'Верно'}</Tag> : entry.skipped ? <Tag color="warning">Пропуск</Tag> : <Tag color="error">Ошибка</Tag>}
      </div>
      <div className="eh-answer-comparison">
        <div className="eh-answer-line">
          <Text strong>Ответ ученика</Text>
          <AnswerValue value={entry.given} tone={tone} latex={entry.givenIsLatex} />
        </div>
        {entry.expected != null && entry.expected !== '' && (
          <ExpectedAnswer value={entry.expected} latex={entry.expectedIsLatex} />
        )}
      </div>
      <TaskToggle entry={entry} />
    </div>
  );
}

function AnswerBucket({ answer }) {
  const { entry, people } = answer;
  const tone = entry.skipped ? 'skipped' : entry.correct ? 'correct' : 'error';
  return (
    <details className="eh-bucket">
      <summary>
        <AnswerValue value={entry.given} tone={tone} latex={entry.givenIsLatex} />
        {entry.skipped && entry.correct && <Text type="secondary">Зачтено</Text>}
        <span className="eh-bucket-count">{people.size} уч.</span>
      </summary>
      <ul>{[...people].map(([key, name]) => <li key={key}>{name}</li>)}</ul>
    </details>
  );
}

function ColumnBreakdown({ groups, errorsOnly }) {
  const visible = groups.map(group => ({
    ...group, answers: group.answers.filter(({ entry }) => !errorsOnly || !entry.correct),
  })).filter(group => group.answers.length);

  if (!visible.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={errorsOnly ? 'Ошибок и пропусков нет' : 'Нет данных'} />;

  return (
    <div className="eh-breakdown">
      {visible.map(({ key, task, answers }, index) => (
        <section key={key} className="eh-breakdown-task" aria-label={task.code ? `Задача ${task.code}` : `Задача ${index + 1}`}>
          <div className="eh-answer-comparison">
            <Text strong>{task.code || `Задача ${index + 1}`}</Text>
            {task.expected != null && task.expected !== '' && <ExpectedAnswer value={task.expected} latex={task.expectedIsLatex} />}
          </div>
          <TaskToggle entry={task} />
          <div className="eh-buckets">
            {answers.map(answer => <AnswerBucket key={answer.key} answer={answer} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function HeatmapDetails({ details, workTitleBySession, onClose }) {
  const [errorsOnly, setErrorsOnly] = useState(!details.studentName);
  const [remediationOpen, setRemediationOpen] = useState(false);
  const canEdit = useOptionalAuth()?.canEdit;
  const groups = useMemo(() => groupHeatmapAnswers(details.rows, details.column.key), [details]);
  const selection = useMemo(() => heatmapRemediationSelection(groups, details.column.title), [groups, details.column.title]);
  const rows = details.rows.flatMap(row => {
    const cell = row.cells.get(details.column.key);
    if (!cell || (errorsOnly && cell.correct === cell.total)) return [];
    return [{ ...row, cell }];
  });

  return (
    <Drawer open zIndex={1100} width="min(100%, 600px)" keyboard={!remediationOpen} onClose={onClose}
      title={details.studentName ? `${details.studentName} · ${details.column.title}` : details.column.title}
    >
      <div className="eh-breakdown-toolbar">
        <label className="eh-switch">
          <Switch aria-label="Ошибки и пропуски" size="small" checked={errorsOnly} onChange={setErrorsOnly} /> Ошибки и пропуски
        </label>
        {canEdit && selection.tasks.length > 0 && (
          <Button size="small" type="primary" onClick={() => setRemediationOpen(true)}>Собрать работу над ошибками</Button>
        )}
      </div>
      {!details.studentName && <Text type="secondary">Учеников с данными: {details.column.studentCount}</Text>}
      {details.studentName ? (
        <List dataSource={rows} locale={{ emptyText: errorsOnly ? 'Ошибок и пропусков нет' : 'Нет данных' }}
          rowKey="key"
          renderItem={row => (
            <List.Item className="eh-detail-item">
              <Text strong>{row.name}</Text>
              {row.cell.entries.filter(entry => !errorsOnly || !entry.correct).map(entry => (
                <AnswerDetails key={`${entry.attemptId}:${entry.id}`} entry={entry} workTitle={workTitleBySession?.get(entry.sessionId)} />
              ))}
            </List.Item>
          )}
        />
      ) : <ColumnBreakdown groups={groups} errorsOnly={errorsOnly} />}
      {remediationOpen && <ClassRemediationModal open selection={selection} onClose={() => setRemediationOpen(false)} />}
    </Drawer>
  );
}
