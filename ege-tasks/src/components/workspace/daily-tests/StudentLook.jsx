import { useMemo, useRef, useState } from 'react';
import MathRenderer from '../../MathRenderer';
import AnswerField from '../../student/AnswerField';
import { StudentTaskCard, StudentTestProgress } from '../../student/StudentTestLayout';
import { answerCells, isAnswerFilled } from '../../../utils/answerCells';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../utils/dailyTestMedia';
import '../../student/studentTestCard.css';
import '../../student/studentDailyTests.css';

/** Тест на телефоне ученика: те же карточки и поля ответа, что в его приложении. Введённое никуда не уходит. */
export default function StudentLook({ title, tasks, fileToken }) {
  const [answers, setAnswers] = useState({});
  const screen = useRef(null);
  const cells = useMemo(() => Object.fromEntries(tasks.map(task => [task.key, task.response_type === 'written' ? null : answerCells(task.statement_md)])), [tasks]);
  const filled = task => isAnswerFilled(answers[task.key], cells[task.key]);
  const go = key => {
    const card = screen.current?.querySelector(`[data-look="${key}"]`);
    if (card) screen.current.scrollTo({ top: card.offsetTop - 12, behavior: 'smooth' });
  };
  return <div className="hw-phone"><div className="hw-screen" ref={screen} tabIndex={0} role="region" aria-label="Экран ученика"><div className="student-app"><div className="student-edt">
    <h3>{title}</h3>
    <StudentTestProgress answered={tasks.filter(filled).length} total={tasks.length} />
    <nav className="student-edt-task-nav" aria-label="Номера на экране ученика">{tasks.map(task => <button type="button" key={task.key} className={filled(task) ? 'is-answered' : ''} onClick={() => go(task.key)}>{task.number}</button>)}</nav>
    {tasks.map(task => <div key={task.key} data-look={task.key}><StudentTaskCard number={task.number} filled={filled(task)} className="student-edt-task"
      statement={<><MathRenderer text={dailyMediaMarkdown(cells[task.key]?.text ?? task.statement_md, fileToken)} answerBoxes />
        {task.show_image && task.image && <img src={dailyFileUrl(task.image, fileToken)} alt={`Чертёж к заданию ${task.number}`} />}</>}>
      <div className="student-edt-answer"><span>Ваш ответ</span><AnswerField cells={cells[task.key]} label={`Ответ ученика на задание ${task.number}`} value={answers[task.key] || ''}
        onChange={value => setAnswers(prev => ({ ...prev, [task.key]: value }))} /></div>
    </StudentTaskCard></div>)}
  </div></div></div></div>;
}
