import { Button } from 'antd';
import { draftProgress } from '../../utils/attemptDraft';
import { plural } from '../../utils/todayDesk';
import { AnswerText, GivenText, TaskLead } from './resultParts';

const HOW_MANY = { 2: 'двоих', 3: 'троих', 4: 'четверых', 5: 'пятерых' };

/** Сколько заданий заполнено у того, кто ещё решает. */
const filledText = (attempt) => {
  const progress = draftProgress(attempt);
  return progress ? ` (заполнено ${progress.filled}${progress.total ? ` из ${progress.total}` : ''})` : '';
};

function Names({ list, onStudent }) {
  return list.map((x, i) => (
    <span key={x.attempt?.id || `${x.name}-${i}`}>
      {x.attempt ? <button type="button" onClick={() => onStudent(x.attempt)}>{x.name}</button> : x.name}
      {filledText(x.attempt)}
      {i < list.length - 1 ? ', ' : ''}
    </span>
  ));
}

/** Сколько сдали, средний результат и кого не хватает. */
export function ResultsSummary({ summary: { count, avg, min, max }, missing, failed, onRetry, onStudent }) {
  const lines = [
    ['Начали, но не сдали', missing.started, true],
    ['На уроке были, но не сдали', missing.present, true],
    ['Получили ещё попытку, пока не сдали', missing.retaking],
    ['Не были на уроке', missing.absent],
    [missing.present.length || missing.absent.length ? 'Не сдали, посещаемость не отмечена' : 'Не сдали', missing.unknown],
  ].filter(([, list]) => list.length);
  return (
    <>
      {count > 0 && (
        <p className="wr-sum">
          {plural(count, 'Сдал', 'Сдали', 'Сдали')} <b>{missing.total ? `${count} из ${missing.total}` : `${count} ${plural(count, 'ученик', 'ученика', 'учеников')}`}</b>
          {avg != null && <>, {count > 1 ? 'средний результат' : 'результат'} <b>{avg}%</b></>}
          {count > 1 && min !== max && <>, от {min}% до {max}%</>}
        </p>
      )}
      {lines.map(([label, list, urgent]) => (
        <p key={label} className="wr-miss">{urgent ? <b>{label}:</b> : `${label}:`} <Names list={list} onStudent={onStudent} /></p>
      ))}
      {failed && <p className="wr-miss">Не удалось узнать, кто ещё не сдал. <Button type="link" size="small" onClick={onRetry}>Повторить</Button></p>}
    </>
  );
}

function Remark({ item }) {
  const { common, blank } = item;
  if (common) {
    return (
      <>
        одинаковый ответ <i><GivenText item={common.item} /></i> у {HOW_MANY[common.count] || `${common.count} учеников`}
        {common.right && <>, верный — <AnswerText value={common.right} /></>}
      </>
    );
  }
  return blank ? `${blank} не ${plural(blank, 'ответил', 'ответили', 'ответили')}` : 'все ошиблись по-разному';
}

/** «Что разобрать с классом»: самые трудные задания. */
export function ToDiscuss({ list, results, conditions, onOpen }) {
  if (!list.length) return null;
  return (
    <>
      <h2 className="wr-tt">Что разобрать с классом</h2>
      <div className="wr-todo">
        {list.map((x) => (
          <button key={x.position} type="button" onClick={() => onOpen(x.position)}>
            <span className="wr-todo-n">№ {x.position}</span>
            <span className="wr-todo-t"><TaskLead results={results} conditions={conditions} position={x.position} /></span>
            <span className="wr-todo-k">{x.solved ? `${plural(x.solved, 'решил', 'решили', 'решили')} ${x.solved}` : 'никто'} из {x.of}</span>
            <span className="wr-todo-w"><Remark item={x} /></span>
            <span className="wr-todo-g" aria-hidden="true">›</span>
          </button>
        ))}
      </div>
    </>
  );
}
