import { Checkbox } from 'antd';

const LISTED = 8; // столько задач называем по коду, остальные — числом

/** Что случится с отмеченными: свободные, стоящие в работах, решённые учениками. */
export default function BulkDeleteSummary({ free, used, answered, onWithUsed }) {
  return (
    <>
      {free.length > 0 && <p>Нигде не стоят, будут удалены: {free.length}.</p>}
      {used.length > 0 && (
        <>
          <p>Стоят в работах и на листах: {used.length}.</p>
          <ul style={{ paddingLeft: 18, margin: '0 0 12px' }}>
            {used.slice(0, LISTED).map(({ task, places }) => <li key={task.id}>{task.code || 'без кода'}: {places.join(', ')}</li>)}
            {used.length > LISTED && <li>и ещё {used.length - LISTED}</li>}
          </ul>
          {onWithUsed
            ? <Checkbox onChange={(e) => onWithUsed(e.target.checked)}>Удалить и их: исчезнут отовсюду, где стоят</Checkbox>
            : <p>Они исчезнут отовсюду, где стоят.</p>}
        </>
      )}
      {answered.length > 0 && <p style={{ marginTop: 12 }}>Решали ученики, останутся: {answered.length}.</p>}
      <p style={{ marginTop: 12 }}>Удаление нельзя отменить.</p>
    </>
  );
}
