import { Button, Spin } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import { subtopicName } from '../../utils/workEditor';
import Statement from './Statement';
import { SolvedNote } from './TaskCard';

/** Панель справа; на телефоне — во весь экран. */
export default function Panel({ title, subtitle, onClose, top, children }) {
  return (
    <aside className="we-panel" aria-label={title}>
      <header>
        <div><h2>{title}</h2><p>{subtitle}</p></div>
        <button type="button" className="we-close" aria-label="Закрыть панель" onClick={onClose}><CloseOutlined /></button>
      </header>
      {top}
      <div className="we-panel-body">{children}</div>
    </aside>
  );
}

/** Задача в панели: условие с ответом, справа — действие или отметка. */
export function PanelTask({ task, subtopics, images, solved, solvedMany, note, action, faded }) {
  return (
    <div className={`we-item${faded ? ' is-in' : ''}`}>
      <div className="we-th">
        <span className="we-code">{task.code}</span>
        <span className="we-type">{subtopicName(task, subtopics)}</span>
        <span className="we-item-r">{action}</span>
      </div>
      {note && <div className="we-warn is-quiet">{note}</div>}
      <SolvedNote entry={solved} many={solvedMany} />
      <Statement task={task} images={images} answer />
    </div>
  );
}

/** Низ списка: ждём, сбой с «Повторить», пусто или «Показать ещё». */
export function ListState({ status, count, total, empty, onRetry, onMore }) {
  if (status === 'failed') {
    return <div className="we-state" role="alert">Не загрузилось — нет связи. <button type="button" className="we-link" onClick={onRetry}>Повторить</button></div>;
  }
  if (status === 'loading') return <div className="we-state"><Spin /></div>;
  if (!count) return <div className="we-state">{empty}</div>;
  if (count < total) return <div className="we-state"><Button loading={status === 'more'} onClick={onMore}>Показать ещё</Button></div>;
  return null;
}
