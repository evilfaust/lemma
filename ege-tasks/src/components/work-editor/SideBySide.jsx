import { plural } from '../../utils/todayDesk';
import { mismatchedRows, subtopicName } from '../../utils/workEditor';
import EditorMenu from './EditorMenu';
import Statement from './Statement';

/** Варианты колонками: задания одной строки должны быть одного типа. */
export default function SideBySide({ variants, marked, subtopics, imagesByTask, answers, onReplace, onMoveRow, variantItems }) {
  const rows = Math.max(0, ...variants.map(v => v.tasks.length));
  const odd = new Set(marked ? mismatchedRows(variants) : []);
  const width = 56 + variants.length * (variants.length > 2 ? 300 : 340);
  return (
    <div className="we-side">
      <table style={{ minWidth: width }}>
        <thead>
          <tr>
            <th className="we-side-no" aria-label="Номер задания" />
            {variants.map((v, k) => (
              <th key={v.number}>
                Вариант {v.number}<small>{v.tasks.length} {plural(v.tasks.length, 'задача', 'задачи', 'задач')}</small>
                <EditorMenu className="we-side-more" label={`Действия с вариантом ${v.number}`} items={variantItems(k)} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i} data-row={i}>
              <th className="we-side-no">
                {i + 1}
                <span className="we-mv">
                  <button type="button" disabled={i === 0} title="Выше во всех вариантах" aria-label={`Задание ${i + 1} выше во всех вариантах`} onClick={() => onMoveRow(i, i - 1)}>↑</button>
                  <button type="button" disabled={i === rows - 1} title="Ниже во всех вариантах" aria-label={`Задание ${i + 1} ниже во всех вариантах`} onClick={() => onMoveRow(i, i + 1)}>↓</button>
                </span>
              </th>
              {variants.map((v, k) => {
                const task = v.tasks[i];
                if (!task) return <td key={v.number}><span className="we-only">нет задачи</span></td>;
                return (
                  <td key={v.number}>
                    <div className="we-th">
                      <span className="we-code">{task.code}</span>
                      <span className={`we-type${odd.has(i) ? ' is-odd' : ''}`}>{subtopicName(task, subtopics)}</span>
                      <span className="we-ac">
                        <button type="button" aria-label={`Заменить задание ${i + 1} в варианте ${v.number}`} onClick={() => onReplace(k, i)}>Заменить</button>
                      </span>
                    </div>
                    <Statement task={task} images={imagesByTask.get(task.id)} answer={answers} />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
