import { averageOf, badTone, numberStat, orderStudents, overviewOf, percent, studentAverage, studentNumber, weakNumbers } from '../../../../utils/dailyResults';
import { plural } from '../../../../utils/dailyDesk';
import { shortName } from '../../../../utils/workResults';
import { Names, Seg } from './parts';

export const SORTS = [['name', 'По алфавиту'], ['score', 'По результату']];
const VIEWS = [['number', 'По номерам'], ['test', 'По тестам']];
const PLACEHOLDER = { debt: 'не сдан', new: 'не начат', started: 'решает', exempt: 'освобождение', blocked: 'ждёт допуска', none: '–' };
const TONE = { done: 'is-plain', unknown: 'is-plain', late: 'is-late', debt: 'is-debt', new: 'is-wait', started: 'is-wait', blocked: 'is-wait', exempt: 'is-none', none: 'is-none' };
const share = value => (value === null ? '–' : `${value}%`);

function NumberTable({ model, tests, rows, narrow, open }) {
  return <>
    <div className="dr-legend"><span><i className="is-ok" />всегда верно</span><span><i className="is-e1">1</i>в скольких тестах ошибся; чем чаще, тем темнее</span><span><i className="is-e4">5</i>почти всегда</span></div>
    <div className="dr-table"><table>
      <thead><tr><th className="dr-name" scope="col">Решили, %</th><th className="dr-score" scope="col">средний</th>
        {model.numbers.map(number => { const { ok, of } = numberStat(tests, number), value = percent(ok, of);
          return <th key={number} className="dr-col" scope="col"><button type="button" className={`dr-num${value !== null && value < 50 ? ' is-low' : ''}`} title={model.topics.get(number)}
            aria-label={`Номер ${number}, решили ${share(value)}`} onClick={() => open({ kind: 'number', number })}>{number}<small>{value ?? '–'}</small></button></th>; })}
      </tr></thead>
      <tbody>{rows.map(student => <tr key={student.id}>
        <th className="dr-name" scope="row"><button type="button" title={student.name} onClick={() => open({ kind: 'student', id: student.id })}>{narrow ? shortName(student.name) : student.name}</button></th>
        <td className="dr-score">{share(studentAverage(tests, student.id))}</td>
        {model.numbers.map(number => { const { of, bad } = studentNumber(tests, student.id, number), text = `№ ${number}: верно ${of - bad} из ${of}`;
          return <td key={number}>{of > 0 && <button type="button" className={`dr-cell ${badTone(bad, of)}`} title={text} aria-label={`${student.name}, ${text}`} onClick={() => open({ kind: 'studentNumber', id: student.id, number })}>{bad || ''}</button>}</td>; })}
      </tr>)}</tbody>
    </table></div>
  </>;
}

function TestTable({ tests, rows, narrow, open, onScope }) {
  const max = Math.max(0, ...tests.flatMap(test => test.submitted.map(row => row.max)));
  return <>
    <div className="dr-legend"><span><i className="is-plain">15</i>верных ответов{max > 0 && ` из ${max}`}</span><span><i className="is-late">15</i>сдал после срока</span><span><i className="is-debt" />не сдан</span></div>
    <div className="dr-table is-tests"><table>
      <thead><tr><th className="dr-name" scope="col">Ученик</th><th className="dr-score" scope="col">средний</th>
        {tests.map(test => <th key={test.id} className="dr-col" scope="col"><button type="button" className="dr-num" title={test.title} onClick={() => onScope(test.id)}>{test.label}<small>{test.open ? 'идёт' : `средний ${share(averageOf([test]))}`}</small></button></th>)}
      </tr></thead>
      <tbody>{rows.map(student => <tr key={student.id}>
        <th className="dr-name" scope="row"><button type="button" title={student.name} onClick={() => open({ kind: 'student', id: student.id })}>{narrow ? shortName(student.name) : student.name}</button></th>
        <td className="dr-score">{share(studentAverage(tests, student.id))}</td>
        {tests.map(test => { const row = test.rows.get(student.id);
          return <td key={test.id}>{row && <button type="button" className={`dr-cell ${TONE[row.status]}`} aria-label={`${student.name}, ${test.name}: ${row.submitted ? `${row.score} из ${row.max}${row.status === 'late' ? ', после срока' : ''}` : PLACEHOLDER[row.status]}`}
            onClick={() => open({ kind: 'work', id: student.id, test: test.id })}>{row.submitted ? <>{row.score}{row.review ? <small>проверить</small> : row.status === 'late' && <small>поздно</small>}</> : PLACEHOLDER[row.status]}</button>}</td>; })}
      </tr>)}</tbody>
    </table></div>
  </>;
}

/** «Все вместе»: сводка, слабые номера, ученики по номерам и по тестам. */
export default function AllTests({ model, tests, view, onView, sort, onSort, narrow, open, onScope }) {
  const students = model.students.filter(student => tests.some(test => test.rows.has(student.id)));
  const total = overviewOf(tests, students), weak = weakNumbers(tests, model.numbers, students);
  const person = id => open({ kind: 'student', id });
  const rows = orderStudents(students, sort, student => studentAverage(tests, student.id));
  return <>
    {total.need > 0 && <p className="dr-sum">Сдано <b>{total.submitted} из {total.need}</b>{total.onTime !== null && <>, вовремя <b>{total.onTime}%</b></>}{total.average !== null && <>, средний результат <b>{total.average}%</b></>}</p>}
    {total.debts.length > 0 && <p className="dr-miss"><b>Не сдали в срок:</b> {total.debts.map((item, index) => <span key={item.student.id}>{index > 0 && ', '}
      <button type="button" onClick={() => person(item.student.id)}>{item.student.name}</button> ({[...item.tests].reverse().map(test => test.label).join(', ')})</span>)}</p>}
    {total.late.length > 0 && <p className="dr-miss">Сдают с опозданием: {total.late.map((item, index) => <span key={item.student.id}>{index > 0 && ', '}
      <button type="button" onClick={() => person(item.student.id)}>{item.student.name}</button> ({item.tests.length} {plural(item.tests.length, 'раз', 'раза', 'раз')})</span>)}</p>}
    {total.open.map(test => <p className="dr-miss" key={test.id}>Ещё решают {test.name}: <Names rows={test.waiting} onOpen={person} /></p>)}
    {total.blocked.length > 0 && <p className="dr-miss">Ждут нового допуска: {total.blocked.map((row, index) => <span key={row.assignment.id}>{index > 0 && ', '}
      <button type="button" onClick={() => open({ kind: 'work', id: row.student.id, test: row.test.id })}>{row.student.name}</button> ({row.test.label})</span>)}</p>}
    {weak.length > 0 && <><h2 className="dr-h2">Слабые номера</h2><div className="dr-todo">{weak.map(item => <button type="button" key={item.number} onClick={() => open({ kind: 'number', number: item.number })}>
      <b>№ {item.number}</b><span>{model.topics.get(item.number)}</span><i>решили {percent(item.ok, item.of)}%</i>
      <small>{item.never.length ? `Ни разу: ${item.never.map(student => student.name).join(', ')}` : item.everyone ? 'Каждый хотя бы раз решил' : ''}</small><u aria-hidden="true">›</u></button>)}</div></>}
    <div className="dr-bar"><h2>Ученики</h2><Seg label="Вид таблицы" value={view} onChange={onView} options={VIEWS} /><div className="dr-right"><Seg label="Порядок" value={sort} onChange={onSort} options={SORTS} /></div></div>
    {view === 'number' ? <NumberTable model={model} tests={tests} rows={rows} narrow={narrow} open={open} /> : <TestTable tests={tests} rows={rows} narrow={narrow} open={open} onScope={onScope} />}
  </>;
}
