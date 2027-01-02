import { solvedText } from '../../utils/workEditor';
import EditorMenu from './EditorMenu';
import Statement from './Statement';

/** Решал ли класс эту задачу: янтарным — если решала хотя бы треть. */
export function SolvedNote({ entry, many }) {
  if (!entry) return null;
  return <div className={`we-warn${many ? '' : ' is-quiet'}`}>Решали: {solvedText(entry)}</div>;
}

export default function TaskCard({ task, at, subtopic, twins, solved, solvedMany, images, answers, onGo, onEdit, onReplace, onRemove, menu, onMenu }) {
  return (
    <article className="we-task" data-at={at} data-task={task.id} aria-label={`Задача ${at + 1}`}>
      <div className="we-no">{at + 1}</div>
      <div>
        <div className="we-th">
          <span className="we-code">{task.code}</span>
          <span className="we-type">{subtopic}</span>
          <span className="we-ac">
            <button type="button" onClick={onEdit} aria-label={`Изменить задачу ${at + 1}`}>Изменить</button>
            {onReplace && <button type="button" onClick={onReplace} aria-label={`Заменить задачу ${at + 1}`}>Заменить</button>}
            {onRemove && <button type="button" onClick={onRemove} aria-label={`Убрать задачу ${at + 1}`}>Убрать</button>}
            {onRemove && <EditorMenu className="is-more" label={`Ещё действия с задачей ${at + 1}`} items={menu} onOpen={onMenu} />}
          </span>
        </div>
        {twins.map(({ same, numbers }) => (
          <div key={numbers.join()} className="we-warn">
            {same ? 'Та же задача, что' : 'Почти такая же, как'}{' '}
            {numbers.map((n, i) => <span key={n}>{i > 0 && ', '}<button type="button" onClick={() => onGo(n - 1)}>№ {n}</button></span>)}
          </div>
        ))}
        <SolvedNote entry={solved} many={solvedMany} />
        <Statement task={task} images={images} answer={answers} />
      </div>
    </article>
  );
}
