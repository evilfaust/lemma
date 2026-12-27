import { useState } from 'react';
import { Switch } from 'antd';
import MathRenderer from '../MathRenderer';
import TaskStatementRenderer from '../TaskStatementRenderer';

export const scoreText = (n) => {
  const last = n % 10;
  const teen = n % 100 > 10 && n % 100 < 20;
  return `${n} ${!teen && last === 1 ? 'балл' : !teen && last > 1 && last < 5 ? 'балла' : 'баллов'}`;
};

const Detail = ({ title, note, children }) => (
  <section className="task-editor-preview-detail">
    <h4>{title}{note && <span className="task-editor-muted"> · {note}</span>}</h4>
    {children}
  </section>
);

/**
 * Живой предпросмотр: условие, рисунок, ответ и решение, а у задач второй
 * части — ещё критерии и максимальный балл.
 */
export default function TaskEditorPreview({
  code, statement, answer, solution, criteria, maxScore, part2, imageUrl, images,
}) {
  const [showDetails, setShowDetails] = useState(true);

  return (
    <aside className="task-editor-preview" aria-label="Предпросмотр задачи">
      <div className="task-editor-preview-head">
        <h3>Предпросмотр {code && <span className="task-editor-muted">{code}</span>}</h3>
        <label className="task-editor-preview-toggle">
          <span>{part2 ? 'Ответ, решение, критерии' : 'Ответ и решение'}</span>
          <Switch size="small" checked={showDetails} onChange={setShowDetails}
            aria-label="Показывать ответ и решение" />
        </label>
      </div>
      <div className="task-statement task-editor-preview-statement">
        {statement ? (
          <TaskStatementRenderer text={statement} images={images.condition} answerBoxes />
        ) : (
          <p className="task-editor-muted">Введите условие — здесь появится задача.</p>
        )}
      </div>
      {imageUrl && <img className="task-editor-preview-image" src={imageUrl} alt="Рисунок к условию" />}
      {showDetails && (
        <>
          <Detail title="Ответ">
            {answer ? <MathRenderer text={answer} /> : <span className="task-editor-muted">Пока не указан</span>}
          </Detail>
          {(solution || part2) && (
            <Detail title="Решение">
              {solution ? (
                <div className="task-statement"><TaskStatementRenderer text={solution} images={images.solution} /></div>
              ) : <span className="task-editor-muted">Пока не написано</span>}
            </Detail>
          )}
          {(criteria || part2) && (
            <Detail title="Критерии" note={maxScore ? `максимум ${scoreText(maxScore)}` : null}>
              {criteria ? (
                <div className="task-statement"><TaskStatementRenderer text={criteria} images={images.criteria} /></div>
              ) : <span className="task-editor-muted">Не загружены</span>}
            </Detail>
          )}
        </>
      )}
    </aside>
  );
}
