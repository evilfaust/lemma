import { answerWords, cellText, cellTone, numberStat, orderStudents, testSummary, toDiscuss } from '../../../../utils/dailyResults';
import { momentText, students as studentsCount } from '../../../../utils/dailyDesk';
import { shortName } from '../../../../utils/workResults';
import { Names, Seg } from './parts';
import { SORTS } from './AllTests';

const filledText = (row, count) => (row.filled ? `, заполнено ${row.filled} из ${count}` : '');
/** Что стоит вместо ответов у того, кто не сдал. */
export function missingText(row, count) {
  if (row.status === 'debt') return `Тест не сдан в срок${filledText(row, count)}`;
  if (row.status === 'started') return `Решает${filledText(row, count)}`;
  return { new: 'Тест ещё не начат', exempt: 'Освобождение от теста', blocked: 'Попытка закрыта, ждёт нового допуска', none: 'Тест не назначен' }[row.status];
}

/** Один тест: кто сдал, что разобрать, ответы всего класса. */
export default function OneTest({ model, test, sort, onSort, narrow, open }) {
  const info = testSummary(test), discuss = toDiscuss(test, model.numbers);
  const person = id => open({ kind: 'work', id, test: test.id });
  const numbers = model.numbers.filter(number => test.variants.some(variant => variant.tasks.some(task => task.number === number)));
  const rows = orderStudents(test.list.map(row => row.student), sort, student => test.rows.get(student.id).pct).map(student => test.rows.get(student.id));
  const line = (label, list, strong) => list.length > 0 && <p className="dr-miss">{strong ? <b>{label}:</b> : `${label}:`} <Names rows={list} onOpen={person} /></p>;
  const withCells = test.submitted.filter(row => row.cells);
  const submitted = test.submitted.filter(row => !row.student.left).length;
  return <>
    <p className="dr-sum">{test.cancelled ? <>Тест отменён. Сдали <b>{submitted}</b></> : <>Сдали <b>{submitted} из {test.need}</b></>}
      {info.average !== null && <>, средний результат <b>{info.average}%</b>{test.submitted.length > 1 && `, от ${info.min}% до ${info.max}%`}</>}
      {test.accepting && test.open && <>. Приём <b>до {momentText(test.deadline)}</b></>}</p>
    {line('Не сдали в срок', info.debt, true)}{line('Решают сейчас', info.started)}{line('Ещё не начали', info.fresh)}{line('Сдали после срока', info.late)}
    {line('Ждут нового допуска', info.blocked)}{line('Освобождение', info.exempt)}{!test.cancelled && line('Тест не назначен', info.none)}
    {discuss.length > 0 && <><h2 className="dr-h2">Что разобрать</h2><div className="dr-todo">{discuss.map(item => <button type="button" key={item.number} onClick={() => open({ kind: 'task', test: test.id, number: item.number })}>
      <b>№ {item.number}</b><span>{model.topics.get(item.number)}</span><i>решили {item.ok} из {item.of}</i>
      <small>{item.blank ? `Без ответа ${item.blank} из ${item.of}` : item.common ? `${studentsCount(item.common.count)} с одинаковым ответом ${item.common.text}` : 'Ошибки разные'}</small><u aria-hidden="true">›</u></button>)}</div></>}
    <div className="dr-bar"><h2>Ответы</h2><div className="dr-right"><Seg label="Порядок" value={sort} onChange={onSort} options={SORTS} /></div></div>
    {withCells.length > 0 && <div className="dr-legend"><span><i className="is-ok" />верно</span><span><i className="is-bad">12</i>ошибка, внутри ответ ученика</span><span><i className="is-twin">12</i>так же ошибся кто-то ещё</span><span><i className="is-none">–</i>нет ответа</span>
      {test.submitted.some(row => row.review) && <span><i className="is-wait">?</i>ждёт проверки</span>}</div>}
    <div className="dr-table"><table>
      <thead><tr><th className="dr-name" scope="col">{withCells.length ? `Решили из ${withCells.length}` : 'Ученик'}</th><th className="dr-score" scope="col" aria-label="Балл" />
        {numbers.map(number => { const { ok, of } = numberStat([test], number);
          return <th key={number} className="dr-col" scope="col"><button type="button" className={`dr-num${of && ok / of < 0.5 ? ' is-low' : ''}`} title={model.topics.get(number)} aria-label={`Номер ${number}, решили ${ok} из ${of}`}
            onClick={() => open({ kind: 'task', test: test.id, number })}>{number}<small>{of ? ok : '–'}</small></button></th>; })}
      </tr></thead>
      <tbody>{[...rows.filter(row => row.submitted), ...rows.filter(row => !row.submitted)].map(row => <tr key={row.student.id} className={row.cells ? undefined : 'is-plain'}>
        <th className="dr-name" scope="row"><button type="button" title={row.student.name} onClick={() => person(row.student.id)}>{narrow ? shortName(row.student.name) : row.student.name}</button></th>
        {row.submitted && <td className="dr-score">{row.score}{row.pct !== null && <small>{row.pct}%</small>}</td>}
        {!row.cells ? <td colSpan={numbers.length + (row.submitted ? 0 : 1)}>{row.submitted ? 'Внесён только общий балл' : missingText(row, numbers.length)}</td>
          : numbers.map(number => { const cell = row.cells.get(number); if (!cell) return <td key={number} />;
            const text = cellText(cell), size = text.length > 4 ? ' is-l6' : text.length > 3 ? ' is-l5' : '';
            return <td key={number}><button type="button" className={`dr-cell is-${cellTone(test, row, cell)}${size}`} title={cell.written ? undefined : cell.text || undefined} aria-label={`${row.student.name}, № ${number}: ${cell.correct ? 'верно' : answerWords(cell)}`}
              onClick={() => open({ kind: 'task', test: test.id, number, me: row.student.id })}>{text}</button></td>; })}
      </tr>)}</tbody>
    </table></div>
  </>;
}
