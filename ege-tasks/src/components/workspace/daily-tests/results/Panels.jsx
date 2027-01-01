import { useEffect, useRef } from 'react';
import { Button, Drawer } from 'antd';
import EditorMenu from '../../../work-editor/EditorMenu';
import { answerGroups, answerWords, canAccept, numberStat, percent, studentAverage, studentNumber } from '../../../../utils/dailyResults';
import { momentText, testsCount } from '../../../../utils/dailyDesk';
import { Condition, Given, Right } from './parts';
import { missingText } from './OneTest';
import useConditions from './useConditions';

const WORK = { done: 'вовремя', late: 'после срока', unknown: 'срок неизвестен', debt: 'не сдан в срок', new: 'ещё не начат', started: 'решает', exempt: 'освобождение', blocked: 'ждёт допуска', none: 'не назначен' };
const WARN = new Set(['late', 'debt', 'blocked']);
const numbered = (model, number) => `№ ${number}${model.topics.get(number) ? `. ${model.topics.get(number)}` : ''}`;
const subtopicsOf = (model, tasks) => [...new Set(tasks.flatMap(task => task?.subtopics || []).map(id => model.subtopics[id]).filter(Boolean))].join('; ');
const taskOf = (test, variant, number) => test.variants.find(item => item.number === variant)?.tasks.find(task => task.number === number);
const numbersOf = (model, test) => model.numbers.filter(number => test.variants.some(variant => variant.tasks.some(task => task.number === number)));

/** Тесты слева направо от ранних к поздним: верно, неверно, не было. */
function Squares({ list }) {
  return <span className="dr-squares">{[...list].reverse().map(({ test, cell }) => {
    const known = cell && !cell.pending, text = `${test.label}: ${known ? (cell.correct ? 'верно' : answerWords(cell)) : cell ? 'ждёт проверки' : 'нет сдачи'}`;
    return <i key={test.id} className={known ? (cell.correct ? 'is-ok' : 'is-e1') : 'is-none'} title={text} role="img" aria-label={text}>{known ? (cell.correct ? '✓' : '✗') : '–'}</i>;
  })}</span>;
}

/** Номер во всех тестах. */
function NumberBody({ model, tests, number, open, onScope }) {
  const people = model.students.map(student => ({ student, ...studentNumber(tests, student.id, number) })).filter(item => item.of)
    .sort((a, b) => b.bad / b.of - a.bad / a.of || b.bad - a.bad || a.student.name.localeCompare(b.student.name, 'ru'));
  return <>
    <h3>В каждом тесте</h3>
    {tests.map(test => { const { ok, of } = numberStat([test], number), subtopics = subtopicsOf(model, test.variants.map(variant => taskOf(test, variant.number, number)));
      return <div className="dr-line" key={test.id}><div><button type="button" className="dr-open" onClick={() => { onScope(test.id); open({ kind: 'task', test: test.id, number }); }}>{test.label}</button>{subtopics && <div className="dr-note">{subtopics}</div>}</div>
        <span>{of ? `решили ${ok} из ${of}` : 'сдач пока нет'}</span></div>; })}
    {people.length > 0 && <><h3>У каждого ученика</h3><p className="dr-note">Слева более ранние тесты. Нажмите на имя, чтобы увидеть его ответы.</p>
      {people.map(item => <div className="dr-line" key={item.student.id}><button type="button" className="dr-open" onClick={() => open({ kind: 'studentNumber', id: item.student.id, number })}>{item.student.name}</button><Squares list={item.list} /></div>)}</>}
  </>;
}

/** Один номер у одного ученика: условие и ответ в каждом тесте. */
function StudentNumberBody({ model, tests, id, number, conditions, open }) {
  const list = studentNumber(tests, id, number).list.filter(item => item.cell);
  return <>
    {list.map(({ test, row, cell }) => <article className="dr-one" key={test.id}>
      <header><button type="button" className="dr-open" onClick={() => open({ kind: 'work', id, test: test.id })}>{test.label}</button><span>{subtopicsOf(model, [cell.task])}</span></header>
      <Condition conditions={conditions} test={test} variant={row.variant} />
      <p>Ответ: <Given cell={cell} />{!cell.correct && !cell.written && <>, верно <b className="is-right"><Right task={cell.task} /></b></>}</p>
    </article>)}
    {!list.length && <p className="dr-note">Этого номера в сданных тестах нет.</p>}
    <Button onClick={() => open({ kind: 'student', id })}>Всё об ученике</Button>
  </>;
}

/** Ученик по всем тестам. */
function StudentBody({ model, tests, id, open, review }) {
  const numbers = model.numbers.map(number => ({ number, ...studentNumber(tests, id, number) })).filter(item => item.of);
  const weak = numbers.filter(item => item.bad > 1 && item.bad / item.of >= 0.5).sort((a, b) => b.bad / b.of - a.bad / a.of || b.bad - a.bad), good = numbers.filter(item => !item.bad);
  const extras = model.extras.filter(item => item.assignment.student === id && item.opened);
  return <>
    <h3>Тесты</h3>
    {tests.map(test => { const row = test.rows.get(id); if (!row) return null;
      return <div className="dr-line is-three" key={test.id}><button type="button" className="dr-open" onClick={() => open({ kind: 'work', id, test: test.id })}>{test.label}</button>
        <span className={WARN.has(row.status) ? 'is-warn' : undefined}>{row.review ? 'ждёт проверки' : WORK[row.status]}</span><strong>{row.submitted ? `${row.score} из ${row.max}` : '–'}</strong></div>; })}
    {extras.length > 0 && <><h3>Пересдачи и повторения</h3>{extras.map(item => <div className="dr-line is-three" key={item.assignment.id}>
      <button type="button" className="dr-open" onClick={() => review(item.assignment)}>{item.test.title || (item.purpose === 'retake' ? 'Пересдача' : 'Повторение')}</button><span>{WORK[item.status]}</span>
      <strong>{item.assignment.state === 'submitted' ? `${item.assignment.score} из ${item.assignment.max_score}` : '–'}</strong></div>)}</>}
    <h3>Чаще ошибается, чем решает</h3>
    {weak.length ? weak.map(item => <div className="dr-line" key={item.number}><button type="button" className="dr-open" onClick={() => open({ kind: 'studentNumber', id, number: item.number })}>{numbered(model, item.number)}</button><Squares list={item.list} /></div>)
      : <p className="dr-note">Таких номеров нет.</p>}
    {good.length > 0 && <><h3>Всегда верно</h3><div className="dr-chips">{good.map(item => <button type="button" key={item.number} title={model.topics.get(item.number)} aria-label={`№ ${item.number}`} onClick={() => open({ kind: 'studentNumber', id, number: item.number })}>{item.number}</button>)}</div></>}
  </>;
}

/** Работа ученика в одном тесте: ошибки, «Засчитать», срок и другие действия. */
function WorkBody({ model, row, series, canEdit, busy, open, review, onAccept }) {
  const { test, assignment } = row, show = start => review(assignment, start);
  const flags = series.tools_enabled ? series.tool_flags || {} : { manual: false, attempts: false, credits: false };
  const task = number => open({ kind: 'task', test: test.id, number, me: row.student.id });
  const history = [{ label: 'Ответы и ручная проверка', run: () => show({ tab: 'answers' }) }, { label: 'История попыток', run: () => show({ tab: 'attempts' }) }];
  if (!assignment) return <p className="dr-box">Тест этому ученику не назначен. Добавить ученика можно в списке тестов: «Ещё» у нужного теста.</p>;
  if (!row.submitted) {
    const text = { debt: 'Тест не сдан в срок и считается долгом.', exempt: 'Освобождение: тест не входит в долг и средний результат.', blocked: 'Попытка закрыта. Новый допуск выдаётся отдельно.' }[row.status]
      || `${missingText(row, numbersOf(model, test).length)}.${test.accepting ? ` Приём до ${momentText(assignment.deadline || test.deadline)}.` : ''}`;
    const fresh = assignment.state === 'assigned' && !assignment.attempt_blocked && row.status !== 'exempt';
    return <>
      <p className="dr-box">{text}{assignment.exempt && assignment.reason ? ` Причина: ${assignment.reason}.` : ''}</p>
      {canEdit && !test.cancelled ? <div className="dr-actions">
        {row.status === 'blocked' && flags.attempts !== false && <Button type="primary" onClick={() => show({ tab: 'attempts', open: 'reopen_attempt' })}>Разрешить начать заново</Button>}
        {row.status === 'exempt' ? <Button type="primary" onClick={() => show({ tab: 'deadline', exempt: false })}>Назначить снова</Button>
          : row.status !== 'blocked' && <Button type="primary" onClick={() => show({ tab: 'deadline' })}>Продлить срок</Button>}
        {row.status !== 'exempt' && <Button onClick={() => show({ tab: 'deadline', exempt: true })}>Освободить</Button>}
        {fresh && flags.manual !== false && <Button onClick={() => show({ tab: 'attempts', open: 'record_attempt' })}>Внести с бумаги</Button>}
        {fresh && flags.credits !== false && <Button onClick={() => show({ tab: 'attempts', open: 'credit_attempt' })}>Зачесть другую работу</Button>}
      </div> : <Button onClick={() => show({ tab: 'answers' })}>Ответы и история</Button>}
    </>;
  }
  const cells = [...(row.cells?.values() || [])].sort((a, b) => a.number - b.number), accept = canEdit && canAccept(row, series);
  const pending = cells.filter(cell => cell.pending), wrong = cells.filter(cell => !cell.correct && !cell.pending), right = cells.filter(cell => cell.correct);
  const graded = canEdit && assignment.grading_state === 'graded' && !test.cancelled && !row.student.left;
  return <>
    <div className="dr-actions">
      {row.review && canEdit && <Button type="primary" onClick={() => show({ tab: assignment.needs_review ? 'attempts' : 'answers' })}>Проверить</Button>}
      {graded && row.score < row.max && <Button onClick={() => show({ tab: 'attempts', open: 'practice' })}>Работа над ошибками</Button>}
      {graded && <Button onClick={() => show({ tab: 'attempts', open: 'retake' })}>Ещё попытка</Button>}
      <EditorMenu label="Ещё о работе ученика" button="Ещё" className="hw-swap" placement="bottomLeft" items={[...history,
        canEdit && !test.cancelled && 'line', canEdit && !test.cancelled && { label: 'Срок и освобождение', run: () => show({ tab: 'deadline' }) },
        canEdit && !test.cancelled && !assignment.credit_kind && flags.manual !== false && { label: 'Исправить ответы и баллы', run: () => show({ tab: 'attempts', open: 'edit_answers' }) }]} />
    </div>
    {assignment.credit_kind && <p className="dr-box is-calm">Зачтено по другой работе{assignment.needs_review ? '. Она изменилась, зачёт нужно пересмотреть.' : ', поэтому в средний результат не входит второй раз.'}</p>}
    {!row.cells && <p className="dr-note">Внесён только общий балл, ответов по заданиям нет.</p>}
    {pending.length > 0 && <><h3>Ждут проверки: {pending.length}</h3><div className="dr-chips is-wait">{pending.map(cell => <button type="button" key={cell.key} onClick={() => task(cell.number)}>{cell.number}</button>)}</div></>}
    {row.cells && <h3>Ошибки: {wrong.length}</h3>}
    {wrong.map(cell => <div className="dr-error" key={cell.key}><button type="button" className="dr-open" aria-label={`Задание ${cell.number}`} onClick={() => task(cell.number)}>{cell.number}</button>
      <div><Given cell={cell} />{!cell.written && <>, верно <b className="is-right"><Right task={cell.task} /></b></>}</div>
      {accept && !cell.written && <Button size="small" disabled={busy} aria-label={`Засчитать задание ${cell.number}`} onClick={() => onAccept([row], cell.number)}>Засчитать</Button>}
      <small>{model.topics.get(cell.number)}</small></div>)}
    {right.length > 0 && <><h3>Верно: {right.length}</h3><div className="dr-chips">{right.map(cell => <button type="button" key={cell.key} title={model.topics.get(cell.number)} aria-label={`№ ${cell.number}`} onClick={() => task(cell.number)}>{cell.number}</button>)}</div></>}
  </>;
}

/** Задание одного теста: условие, ответ и кто как ответил. */
function TaskBody({ test, number, me, conditions, series, canEdit, busy, open, onAccept }) {
  const mine = test.rows.get(me)?.variant;
  const variants = test.variants.filter(variant => taskOf(test, variant.number, number)).sort((a, b) => Number(b.number === mine) - Number(a.number === mine) || a.number - b.number);
  return <>
    {variants.map(variant => { const task = taskOf(test, variant.number, number);
      return <section key={variant.number}>{variants.length > 1 && <h3>Вариант {variant.number}</h3>}
        <Condition conditions={conditions} test={test} variant={variant.number} />
        {!task.manual && <p className="dr-key">Ответ: <b><Right task={task} /></b></p>}
        {answerGroups(test, number, variant.number).map(group => {
          const allowed = canEdit && !group.cell.correct && !group.cell.pending && !group.cell.written ? group.rows.filter(row => canAccept(row, series)) : [];
          return <div key={group.key} className={`dr-group ${group.cell.pending ? '' : group.cell.correct ? 'is-right' : group.cell.blank ? '' : 'is-wrong'}`}><b>{answerWords(group.cell)}</b>
            <div>{group.rows.map((row, index) => <span key={row.student.id}>{index > 0 && ', '}<button type="button" className={`dr-open${row.student.id === me ? ' is-me' : ''}`} onClick={() => open({ kind: 'work', id: row.student.id, test: test.id })}>{row.student.name}</button></span>)}</div>
            {allowed.length > 0 && <Button size="small" disabled={busy} onClick={() => onAccept(allowed, number)}>{allowed.length < 2 ? 'Засчитать' : allowed.length === 2 ? 'Засчитать обоим' : `Засчитать всем ${allowed.length}`}</Button>}</div>; })}
      </section>; })}
    <p className="dr-after"><Button onClick={() => open({ kind: 'number', number })}>Как решают № {number} во всех тестах</Button></p>
  </>;
}

/**
 * Боковая панель результатов. panel: { kind: number | student | studentNumber | work | task, id, test, number, me }.
 * Данные — из живой модели: после «Засчитать» панель пересчитывается на месте.
 */
export default function Panels({ panel, model, tests, series, canEdit, busy, narrow, locked, open, onClose, onScope, review, onAccept }) {
  const body = useRef(null);
  const withText = panel && ['task', 'studentNumber'].includes(panel.kind);
  const conditions = useConditions(series.id, withText ? panel.number : 0);
  const key = panel ? [panel.kind, panel.id, panel.test, panel.number].join('|') : '';
  useEffect(() => { body.current?.closest('.ant-drawer-body')?.scrollTo?.(0, 0); }, [key]);

  const student = model.students.find(item => item.id === panel?.id), test = model.tests.find(item => item.id === panel?.test), row = student && test?.rows.get(student.id);
  let view = null;
  if (panel?.kind === 'number') {
    const { ok, of } = numberStat(tests, panel.number);
    view = { title: numbered(model, panel.number), note: of ? `Верных ответов ${ok} из ${of}, это ${percent(ok, of)}%` : 'Сдач пока нет', numbers: model.numbers, body: <NumberBody model={model} tests={tests} number={panel.number} open={open} onScope={onScope} /> };
  } else if (panel?.kind === 'studentNumber' && student) {
    const { of, bad } = studentNumber(tests, student.id, panel.number), topic = model.topics.get(panel.number);
    view = { title: `${student.name}, № ${panel.number}`, note: `${topic ? `${topic}. ` : ''}Верно ${of - bad} из ${of}`, numbers: model.numbers, body: <StudentNumberBody model={model} tests={tests} id={student.id} number={panel.number} conditions={conditions} open={open} /> };
  } else if (panel?.kind === 'student' && student) {
    const average = studentAverage(tests, student.id), done = tests.filter(item => item.rows.get(student.id)?.submitted).length;
    view = { title: student.name, note: done ? `Сдано: ${testsCount(done)}${average === null ? '' : `, средний результат ${average}%`}` : 'Сданных тестов пока нет', body: <StudentBody model={model} tests={tests} id={student.id} open={open} review={review} /> };
  } else if (panel?.kind === 'work' && row) {
    view = { title: student.name, note: `${test.title}${row.submitted ? `, ${row.score} из ${row.max}${row.pct === null ? '' : ` (${row.pct}%)`}, ${row.review ? 'ждёт проверки' : WORK[row.status]}` : ''}`,
      extra: <Button size="small" onClick={() => open({ kind: 'student', id: student.id })}>Все тесты</Button>, body: <WorkBody model={model} row={row} series={series} canEdit={canEdit} busy={busy} open={open} review={review} onAccept={onAccept} /> };
  } else if (panel?.kind === 'task' && test) {
    const { ok, of } = numberStat([test], panel.number);
    view = { title: numbered(model, panel.number), note: `${test.title}, ${of ? `решили ${ok} из ${of}` : 'сдач пока нет'}`, numbers: numbersOf(model, test),
      body: <TaskBody test={test} number={panel.number} me={panel.me} conditions={conditions} series={series} canEdit={canEdit} busy={busy} open={open} onAccept={onAccept} /> };
  }
  const index = view?.numbers ? view.numbers.indexOf(panel.number) : -1;
  const step = (shift, label, sign) => { const next = view.numbers[index + shift];
    return <button type="button" className="dr-ic" disabled={next === undefined} aria-label={label} onClick={() => open({ ...panel, number: next })}>{sign}</button>; };
  return <Drawer rootClassName="dr-panel" open={!!view} onClose={onClose} width={narrow ? '100%' : 480} closable={false} keyboard={!locked} destroyOnHidden
    title={view && <><h2>{view.title}</h2><p>{view.note}</p></>}
    extra={view && <>{view.extra}{view.numbers && <>{step(-1, 'Предыдущий номер', '‹')}{step(1, 'Следующий номер', '›')}</>}<button type="button" className="dr-ic" onClick={onClose} aria-label="Закрыть">×</button></>}>
    <div ref={body}>{view?.body}</div>
  </Drawer>;
}
