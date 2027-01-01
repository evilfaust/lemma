import { averageOf } from '../../../../utils/dailyResults';
import { testsCount } from '../../../../utils/dailyDesk';

const mean = value => (value === null ? 'средний пока неизвестен' : `средний ${value}%`);

/** Лента тестов: «Все вместе», дальше от новых к старым. */
export default function TestStrip({ tests, period, scope, onScope }) {
  return <div className="dr-strip" role="group" aria-label="Тесты">
    <button type="button" aria-pressed={!scope} onClick={() => onScope('')}><b>Все вместе</b><span>{testsCount(period.length)}</span><span>{mean(averageOf(period))}</span></button>
    {tests.map(test => {
      const done = test.submitted.filter(row => !row.student.left).length;
      return <button type="button" key={test.id} aria-pressed={scope === test.id} onClick={() => onScope(test.id)}>
        <b>{test.when}</b>
        <span>{test.cancelled ? `сдали ${done}` : done >= test.need ? 'сдали все' : <>сдали <em>{done} из {test.need}</em></>}</span>
        <span>{test.cancelled ? 'отменён' : test.open ? 'ещё решают' : mean(averageOf([test]))}</span>
      </button>;
    })}
  </div>;
}
