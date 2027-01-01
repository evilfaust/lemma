import { Button, Spin } from 'antd';
import { AnswerText } from '../../../results/resultParts';
import { StatementText } from '../../../work-editor/Statement';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../../utils/dailyTestMedia';
import { answerWords, rightOf } from '../../../../utils/dailyResults';

const NO_IMAGES = [];

export const Seg = ({ value, onChange, options, label }) => <div className="hw-seg" role="group" aria-label={label}>
  {options.map(([key, text]) => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}</div>;

/** Имена через запятую — каждое открывает ученика. */
export const Names = ({ rows, onOpen }) => rows.map((row, index) => <span key={row.student.id}>{index > 0 && ', '}<button type="button" onClick={() => onOpen(row.student.id)}>{row.student.name}</button></span>);

/** Условие задачи этого теста; пока грузится — колесо, не загрузилось — повтор. */
export function Condition({ conditions, test, variant }) {
  if (conditions.error) return <p className="dr-note">Условие не загрузилось. <Button type="link" size="small" onClick={conditions.reload}>Повторить</Button></p>;
  if (!conditions.items) return <div className="dr-stm"><Spin size="small" /></div>;
  const item = conditions.items.find(one => one.test === test.id && one.variant === variant);
  if (!item) return <p className="dr-note">Условие не сохранилось.</p>;
  return <div className="dr-stm"><StatementText md={dailyMediaMarkdown(item.statement_md, conditions.token)} images={NO_IMAGES} picture={item.show_image && item.image ? dailyFileUrl(item.image, conditions.token) : ''} /></div>;
}

export const Right = ({ task }) => <AnswerText value={rightOf(task)} />;

/** Ответ ученика в панели; после работы над ошибками — «прежний → новый». */
export function Given({ cell }) {
  const tone = cell.pending ? '' : cell.correct ? 'is-right' : cell.blank ? 'is-empty' : 'is-wrong';
  return <>{cell.before !== null && <span className="dr-before">{cell.before || 'нет ответа'} → </span>}<b className={tone}>{answerWords(cell)}</b></>;
}
