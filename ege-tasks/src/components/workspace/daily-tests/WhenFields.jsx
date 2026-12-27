import { Checkbox } from 'antd';
import { WEEKDAYS, addDays, dayText, momentText, mondayOf, plural, weekDays } from '../../../utils/dailyDesk';
import { dailyMoscow } from '../../../utils/dailyTests';

const LATER = [[0, 'в тот же день'], [1, 'на следующий день'], [2, 'через 2 дня'], [3, 'через 3 дня'], [5, 'через 5 дней'], [7, 'через неделю']];

const short = day => `${dayText(`${day}T12:00:00+03:00`)}, ${WEEKDAYS[dailyMoscow(`${day}T12:00:00+03:00`).day()]}`;

export function DeadlineDays({ value, onChange }) {
  const options = LATER.some(([days]) => days === value) ? LATER : [...LATER, [value, `через ${value} ${plural(value, 'день', 'дня', 'дней')}`]];
  return <select aria-label="Когда сдавать" value={value} onChange={event => onChange(Number(event.target.value))}>
    {options.map(([days, label]) => <option key={days} value={days}>{label}</option>)}
  </select>;
}

export function DayButtons({ value, onChange }) {
  return <div className="hw-days" role="group" aria-label="Дни недели">{[1, 2, 3, 4, 5, 6, 7].map(day => <button type="button" key={day} aria-pressed={value.includes(day)}
    onClick={() => onChange(value.includes(day) ? value.filter(item => item !== day) : [...value, day].sort((a, b) => a - b))}>{WEEKDAYS[day % 7]}</button>)}</div>;
}

/**
 * Даты теста: один тест или несколько за неделю (single — только один).
 * calendar: { events, failed } — каникулы; opened — тест уже открылся, меняется только срок.
 */
export default function WhenFields({ value, onChange, slots, problem, warnings, calendar, single = false, opened = false }) {
  const set = more => onChange({ ...value, ...more });
  const week = !single && value.mode === 'week';
  const moveDay = day => day && set({ day, ...(day >= value.due ? { due: addDays(day, value.deadline_days ?? 1) } : {}) });
  const quiet = !(calendar?.events || []).some(event => event.kind === 'holiday');
  return <>
    {!single && <div className="hw-seg" role="group" aria-label="Сколько тестов">
      <button type="button" aria-pressed={!week} onClick={() => set({ mode: 'one' })}>Один тест</button>
      <button type="button" aria-pressed={week} onClick={() => set({ mode: 'week' })}>Несколько за неделю</button>
    </div>}
    {week ? <>
      <div className="hw-fields">
        <label>Неделя с <input type="date" value={value.monday} onChange={event => event.target.value && set({ monday: mondayOf(event.target.value) })} /></label>
        <DayButtons value={value.weekdays} onChange={weekdays => set({ weekdays })} />
      </div>
      <div className="hw-fields">
        <label>Открыть в <input type="time" value={value.opens_time} onChange={event => set({ opens_time: event.target.value })} /></label>
        <span className="hw-pair"><label>Сдать <DeadlineDays value={value.deadline_days} onChange={deadline_days => set({ deadline_days })} /></label>
          <label>до <input type="time" aria-label="Время сдачи" value={value.deadline_time} onChange={event => set({ deadline_time: event.target.value })} /></label></span>
      </div>
      <ul className="hw-slots">{weekDays(value, calendar?.events || []).map(({ day, holiday }) => {
        const slot = slots.find(item => item.opens_at.startsWith(day));
        return <li key={day} className={holiday ? 'is-off' : ''}><b>{short(day)}</b> {holiday ? `${holiday}, пропускаем` : slot && Number.isFinite(Date.parse(slot.deadline)) ? `сдать до ${momentText(slot.deadline)}` : ''}</li>;
      })}</ul>
    </> : <div className="hw-fields">
      <span className="hw-pair"><label>Открыть <input type="date" value={value.day} disabled={opened} onChange={event => moveDay(event.target.value)} /></label>
        <label>в <input type="time" aria-label="Время открытия" value={value.opens_time} disabled={opened} onChange={event => set({ opens_time: event.target.value })} /></label></span>
      <span className="hw-pair"><label>Сдать до <input type="date" value={value.due} onChange={event => event.target.value && set({ due: event.target.value })} /></label>
        <label>в <input type="time" aria-label="Время сдачи" value={value.deadline_time} onChange={event => set({ deadline_time: event.target.value })} /></label></span>
    </div>}
    <Checkbox className="hw-check" checked={value.strict} onChange={event => set({ strict: event.target.checked })}>После срока сдать нельзя</Checkbox>
    {problem ? <p className="hw-bad">{problem}</p> : warnings.map(text => <p className="hw-warn" key={text}>{text}</p>)}
    {!opened && calendar?.failed && <p className="hw-note">Школьный календарь не загрузился: каникулы проверьте сами.</p>}
    {!single && calendar && !calendar.failed && quiet && <p className="hw-note">Каникулы в школьном календаре не отмечены, поэтому даты проверьте сами. Отметите — эти дни будут пропускаться.</p>}
  </>;
}
