import { memo } from 'react';
import { Button, Checkbox, Skeleton } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import MathRenderer from '../MathRenderer';
import { rewriteImageUrls } from '../TaskStatementRenderer';
import { StatementText } from '../work-editor/Statement';
import { splitSideFigure } from '../print-sheet/sideFigure';
import { api } from '../../services/pocketbase';
import { firstPicture, rowText, scoreTone } from '../../utils/taskDesk';
import { plural } from '../../utils/plural';

export const shortDate = (value) => {
  const day = dayjs(value);
  // Год — только у давних: осень и зима одного учебного года и так понятны.
  return day.isValid() ? day.format(dayjs().diff(day, 'month') < 10 ? 'D MMM' : 'D MMM YYYY') : '';
};

/** «11 БАЗА: верно 1 из 5, 18 ноя · в 4 работах». */
export function Fate({ entry, score, group }) {
  return (
    <span className="td-fate">
      {group ? (
        score ? <span className={`is-${scoreTone(score)}`}>{group}: верно {score.c} из {score.n}, {shortDate(score.at)}</span> : <span>{group}: не решали</span>
      ) : entry.solved > 0 && <span>решали {entry.solved}, верно {entry.correct}</span>}
      <span>{entry.works ? `в ${entry.works} ${plural(entry.works, 'работе', 'работах', 'работах')}` : 'нигде не стояла'}</span>
    </span>
  );
}

// «18.» — начало нумерованного списка, а не ответ: точку в конце снимаем.
const Answer = ({ task }) => (String(task.answer ?? '').trim()
  ? <span className="td-answer"><small>Ответ</small> <MathRenderer text={String(task.answer).trim().replace(/^(-?\d+)\.$/, '$1')} /></span>
  : <span className="td-answer is-weak">нет ответа</span>);

const Thumb = memo(function Thumb({ picture, md }) {
  const { figure } = splitSideFigure(md, { externalImage: Boolean(picture) });
  const drawing = figure?.md || firstPicture(md);
  if (!picture && !drawing) return null;
  return <div className="td-thumb" aria-hidden="true">{picture ? <img src={picture} alt="" loading="lazy" /> : <MathRenderer text={drawing} />}</div>;
});

/**
 * Задача в списке или карточкой. Нажатие открывает её справа, «Редактировать» —
 * сразу окно правки; галочка — общая «Подборка» учителя. `more` — сколько таких же
 * задач с другими числами свёрнуто под этой строкой (поиск по смыслу).
 */
function DeskTask({ entry, task, images, subtitle, cards, current, marked, score, group, more = 0, unfolded, twin, groupKey, onUnfold, onOpen, onMark, onEdit }) {
  const open = () => onOpen(entry.id);
  const check = onMark && (
    <Checkbox checked={marked} aria-label={`Отметить ${entry.code}`} onClick={(event) => event.stopPropagation()}
      onChange={(event) => onMark(entry, event.target.checked)} />
  );
  const code = <button type="button" className="td-code" onClick={(event) => { event.stopPropagation(); open(); }}>{entry.code || 'без кода'}</button>;
  const edit = onEdit && (
    <Button size="small" icon={<EditOutlined />} aria-label={`Редактировать ${entry.code}`} disabled={!task || task.gone}
      onClick={(event) => { event.stopPropagation(); onEdit(entry.id); }}>Редактировать</Button>
  );
  const fate = <Fate entry={entry} score={score} group={group} />;
  const same = more > 0 && (
    <button type="button" className="td-same" aria-expanded={Boolean(unfolded)} onClick={(event) => { event.stopPropagation(); onUnfold(groupKey); }}>
      {unfolded ? 'Свернуть такие же' : `и ещё ${more} ${plural(more, 'такая же', 'такие же', 'таких же')}`}
    </button>
  );
  const look = `${current ? ' is-current' : ''}${twin ? ' is-twin' : ''}`;
  const md = task ? rewriteImageUrls(task.statement_md || '', images) : '';
  const picture = task ? api.getTaskImageUrl(task) : '';
  const wait = !task && <Skeleton active title={false} paragraph={{ rows: 2 }} />;
  const gone = task?.gone && <p className="td-muted">Задачу уже удалили из банка.</p>;

  if (cards) {
    return (
      <article className={`td-card${look}`} data-task={entry.id} onClick={open}>
        <header>{check}{code}<span className="td-sub">{subtitle}</span></header>
        {wait || gone || <div className="td-text we-stm"><StatementText md={task.statement_md || ''} picture={picture} images={images} /></div>}
        <footer>{task && !gone && <Answer task={task} />}{fate}{same}{edit}</footer>
      </article>
    );
  }
  return (
    <article className={`td-row${look}`} data-task={entry.id} onClick={open}>
      {check}
      <div className="td-main">
        <header>{code}<span className="td-sub">{subtitle}</span>{task && !gone && <Answer task={task} />}</header>
        {wait || gone || <div className="td-text td-clamp"><MathRenderer text={rowText(md)} /></div>}
        <footer>{fate}{same}{edit}</footer>
      </div>
      {task && !gone && <Thumb picture={picture} md={md} />}
    </article>
  );
}

export default memo(DeskTask);
