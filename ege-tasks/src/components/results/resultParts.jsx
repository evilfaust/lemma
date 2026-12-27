import MathRenderer from '../MathRenderer';
import ResultAnswerEditor from './ResultAnswerEditor';
import { drillStatementMd } from '../../utils/drillTest';
import { anyTaskOf, shortName, statementLead, taskOf, topicOf } from '../../utils/workResults';

/** Ответ { text, math }: формула — через KaTeX, остальное — текстом. */
export function AnswerText({ value }) {
  if (!value?.text) return '—';
  return value.math ? <MathRenderer text={value.text} /> : value.text;
}

/** Ответ ученика; у теста A/B/C/D — с буквой варианта. */
export function GivenText({ item }) {
  if (!item.options) return <AnswerText value={item.full} />;
  return <>{item.text}. <AnswerText value={item.full} /></>;
}

/** О чём задание — одной строкой: тема, начало условия или формула. */
export function TaskLead({ results, conditions, position, variant }) {
  const topic = topicOf(results, position);
  if (topic) return topic;
  const task = (variant === undefined ? null : taskOf(results, position, variant)) || anyTaskOf(results, position);
  if (!task) return null;
  const lead = statementLead(task.statement || conditions.get(task.taskId)?.text);
  if (lead) return lead;
  if (task.question) return <MathRenderer text={drillStatementMd({ question: task.question }).replace(/\$\$/g, '$')} />;
  return task.code || null;
}

/** Поле правки ответа: у теста — выбор варианта, иначе ввод. */
export function AnswerEdit({ item, value, onChange, onSave, onCancel, busy }) {
  // Esc отменяет правку и не доходит до панели: иначе закрылась бы и она.
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onCancel();
  };
  return (
    <span onKeyDown={onKeyDown}>
      <ResultAnswerEditor
        inline editing type={item.options ? 'choice' : 'short'} choices={item.options}
        value={value} onChange={onChange} onSave={onSave} busy={busy} onCancel={onCancel}
        label="Исправленный ответ"
      />
    </span>
  );
}

/** Начало строки таблицы и тепловой карты: имя, вариант, балл. */
export function RowHead({ row, narrow, withVariants, onStudent }) {
  return (
    <>
      <th className="wr-nm" scope="row">
        <button type="button" onClick={() => onStudent(row.attempt)} title={row.name}>
          {narrow ? shortName(row.name) : row.name}
        </button>
      </th>
      {withVariants && !narrow && (
        <td className="wr-vr" title={row.variant ? `Вариант ${row.variant}` : undefined}>{row.variant ? `В${row.variant}` : ''}</td>
      )}
      <td className="wr-sc" title={row.retried ? `До и после работы над ошибками: ${row.scoreText}` : `${row.score} из ${row.total}`}>
        {row.score}{!narrow && row.pct != null && <small>{row.pct}%</small>}
      </td>
    </>
  );
}
