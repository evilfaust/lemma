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

export function StudentTaskCard({ number, filled, statement, children, id, className = '' }) {
  return <section id={id} tabIndex={id ? -1 : undefined} className={`task-item${filled ? ' task-item--filled' : ''} ${className}`}>
    <div className="task-number">Задача {number}</div>
    <div className="task-statement">{statement}</div>
    {children}
  </section>;
}
