/** Общая разметка обычных тестов, тренировок и ЕДТ. Темы — в StudentApp.css. */
export function StudentTestProgress({ answered, total }) {
  const percent = total ? Math.round(answered / total * 100) : 0;
  return <div className="student-test-progress">
    <div className="student-test-progress-bar" role="progressbar" aria-label="Заполненные задания"
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
      <div className="student-test-progress-fill" style={{ width: `${percent}%` }} />
    </div>
    <div className="student-test-progress-text"><span>Отвечено: {answered} из {total}</span><span>{percent}%</span></div>
  </div>;
}

/** mark — итог задания рядом с номером: { tone: 'right' | 'wrong' | 'part' | 'none', text }. */
export function StudentTaskCard({ number, filled, mark, statement, children, id, className = '' }) {
  return <section id={id} tabIndex={id ? -1 : undefined} className={`task-item${filled ? ' task-item--filled' : ''}${mark ? ` task-item--${mark.tone}` : ''} ${className}`}>
    <div className="task-number">Задача {number}</div>
    {mark && <span className={`task-mark is-${mark.tone}`}>{mark.text}</span>}
    <div className="task-statement">{statement}</div>
    {children}
  </section>;
}

/** Перед сдачей: сколько заполнено и какие номера остались без ответа. */
export function SubmitSummary({ tasks, empty, note }) {
  return <>
    <p>Заполнено {tasks.length - empty.length} из {tasks.length} заданий.</p>
    {!!empty.length && <p><b>Без ответа: {empty.map(number => `№${number}`).join(', ')}.</b></p>}
    <p>{note}</p>
  </>;
}
