import { useState } from 'react';
import { Checkbox, Modal } from 'antd';
import { DayButtons, DeadlineDays } from './WhenFields';
import { usualOf } from '../../../utils/dailyDesk';

const seriesOf = group => (group.series || []).find(item => item.exam_type === 'base' && item.state === 'active') || (group.series || []).find(item => item.exam_type === 'base');
const TOOLS = [['manual', 'Исправлять ответы и баллы вручную'], ['attempts', 'Удалять, возвращать и давать новую попытку'], ['credits', 'Засчитывать другую работу']];
const ALL = { manual: true, attempts: true, credits: true };
/** Общий выключатель и три отдельных — для учителя это просто три галочки. */
const toolsOf = series => (series && !series.tools_enabled ? { manual: false, attempts: false, credits: false } : { ...ALL, ...(series?.tool_settings || {}) });
const stateOf = group => {
  const series = seriesOf(group);
  return { when: usualOf([group]), remediation: series?.remediation !== false, library: !!series?.save_to_library, tools: toolsOf(series) };
};

/** Обычные дни и время класса, работа над ошибками и что разрешено делать с результатами. */
export default function DeskSettings({ classes, first, busy, run, onClose }) {
  const open = classes.filter(group => group.open);
  const [id, setId] = useState(open.some(group => group.id === first) ? first : open[0]?.id);
  const group = open.find(item => item.id === id);
  const [form, setForm] = useState(() => (group ? stateOf(group) : null));
  const [error, setError] = useState('');
  const pick = next => { setId(next.id); setForm(stateOf(next)); setError(''); };
  const when = more => { setError(''); setForm({ ...form, when: { ...form.when, ...more } }); };

  const save = async () => {
    const { weekdays, opens_time, deadline_time, deadline_days, strict } = form.when;
    if (!weekdays.length) return setError('Выберите хотя бы один день');
    if (!opens_time || !deadline_time) return setError('Укажите время');
    if (!deadline_days && deadline_time <= opens_time) return setError('Срок сдачи должен быть позже открытия');
    const saved = await run('class_schedule', { group: id, schedule: { weekdays, opens_time, deadline_time, deadline_days, strict } }, { quiet: true });
    if (!saved) return undefined;
    const { series } = saved, before = { ...ALL, ...series.tool_settings }, wanted = TOOLS.some(([key]) => form.tools[key]);
    const steps = [
      form.remediation !== (series.remediation !== false) && ['series_remediation', { id: series.id, enabled: form.remediation }],
      form.library !== !!series.save_to_library && ['series_library', { id: series.id, enabled: form.library }],
      wanted !== !!series.tools_enabled && ['series_tools', { id: series.id, enabled: wanted }],
      wanted && TOOLS.some(([key]) => form.tools[key] !== before[key]) && ['series_tool_settings', { id: series.id, settings: form.tools, expected_settings: before }],
    ].filter(Boolean);
    for (const [action, body] of steps) if (!await run(action, body, { quiet: true })) return undefined;
    return onClose(true);
  };

  return <Modal open width={620} title="Настройки домашних тестов" okText="Сохранить" cancelText="Отмена" confirmLoading={busy} okButtonProps={{ disabled: !group }}
    onOk={save} onCancel={() => !busy && onClose()}>
    {!group ? <p>Классов этого учебного года пока нет.</p> : <div className="hw hw-dialog">
      {open.length > 1 && <div className="hw-seg" role="group" aria-label="Класс">{open.map(item => <button type="button" key={item.id} aria-pressed={item.id === id} onClick={() => pick(item)}>{item.name}</button>)}</div>}
      <h3>Обычные дни и время</h3>
      <p className="hw-note">Подставятся в новый тест этого класса. Уже собранные тесты не изменятся.</p>
      <div className="hw-fields"><DayButtons value={form.when.weekdays} onChange={weekdays => when({ weekdays })} /></div>
      <div className="hw-fields"><label>Открыть в <input type="time" value={form.when.opens_time} onChange={event => when({ opens_time: event.target.value })} /></label>
        <span className="hw-pair"><label>Сдать <DeadlineDays value={form.when.deadline_days} onChange={deadline_days => when({ deadline_days })} /></label>
          <label>до <input type="time" aria-label="Время сдачи" value={form.when.deadline_time} onChange={event => when({ deadline_time: event.target.value })} /></label></span></div>
      <Checkbox className="hw-check" checked={form.when.strict} onChange={event => when({ strict: event.target.checked })}>После срока сдать нельзя</Checkbox>
      <h3>После сдачи</h3>
      <div className="hw-stack">
        <Checkbox checked={form.remediation} onChange={event => setForm({ ...form, remediation: event.target.checked })}>Ученики могут исправить ошибки</Checkbox>
        <Checkbox checked={form.library} onChange={event => setForm({ ...form, library: event.target.checked })}>Сохранять опубликованные тесты в «Мои работы»</Checkbox>
      </div>
      <h3>Что можно делать с результатами</h3>
      <div className="hw-stack">{TOOLS.map(([key, label]) => <Checkbox key={key} checked={form.tools[key]} onChange={event => setForm({ ...form, tools: { ...form.tools, [key]: event.target.checked } })}>{label}</Checkbox>)}</div>
      {error && <p className="hw-bad" role="alert">{error}</p>}
    </div>}
  </Modal>;
}
