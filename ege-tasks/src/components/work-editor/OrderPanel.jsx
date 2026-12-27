import Panel from './Panel';

/** Порядок задач стрелками — телефон, где списка слева нет. */
export default function OrderPanel({ variant, labels, onMove, onClose }) {
  const last = variant.tasks.length - 1;
  return (
    <Panel title="Порядок задач" subtitle={`вариант ${variant.number}`} onClose={onClose}>
      {variant.tasks.map((task, i) => (
        <div key={task.id} className="we-order">
          <b>{i + 1}</b><span>{labels[i]}</span>
          <button type="button" disabled={i === 0} aria-label={`Задача ${i + 1} выше`} onClick={() => onMove(i, i - 1)}>↑</button>
          <button type="button" disabled={i === last} aria-label={`Задача ${i + 1} ниже`} onClick={() => onMove(i, i + 1)}>↓</button>
        </div>
      ))}
    </Panel>
  );
}
