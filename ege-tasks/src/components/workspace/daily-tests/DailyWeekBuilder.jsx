import { useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Collapse, ConfigProvider, DatePicker, Input, InputNumber, Modal, Select, Space, Tag } from 'antd';
import { DeleteOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { generatorsForTopic } from '../../../utils/egeBaseGeneratedTasks';
import { dailyError, dailyMoscow } from '../../../utils/dailyTests';
import {
  DEFAULT_AVOID_DAYS, WEEK_MAX_TESTS, addWeekDay, nextMonday, planSummary, shiftWeek, weekDrafts, weekProblem, weekRequest,
} from '../../../utils/dailyWeekPlan';
import { generatePlanTasks } from './weekGeneration';
import './dailyWeekBuilder.css';

const pickerIso = value => value.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';
const WEEKDAYS = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];

/** Темы базы по номерам 1–21 (первая действующая тема номера). */
export function useBaseNumbers() {
  const { egeBaseTopics = [], subtopics = [] } = useReferenceData();
  return useMemo(() => {
    const byNumber = new Map();
    for (const topic of egeBaseTopics) {
      const number = Number(topic.ege_number);
      if (!topic.archived && number >= 1 && number <= 21 && !byNumber.has(number)) byNumber.set(number, topic);
    }
    return Array.from({ length: 21 }, (_, index) => {
      const topic = byNumber.get(index + 1) || null;
      return { number: index + 1, topic, subtopics: topic ? subtopics.filter(item => item.topic === topic.id) : [] };
    });
  }, [egeBaseTopics, subtopics]);
}

function DayRow({ item, onChange, onRemove, removable }) {
  const opens = dailyMoscow(item.opens_at);
  const change = (field, value) => onChange({ ...item, [field]: value });
  return <div className="dwb-day">
    <span className="dwb-day-tile" aria-hidden="true"><small>{WEEKDAYS[opens.day()]}</small><b>{opens.format('DD')}</b></span>
    <Input aria-label="Название теста" value={item.title} maxLength={200} onChange={e => change('title', e.target.value)} />
    <DatePicker aria-label="Открытие теста" showTime={{ format: 'HH:mm' }} format="DD.MM HH:mm" allowClear={false}
      value={opens} onChange={value => value && change('opens_at', pickerIso(value))} />
    <DatePicker aria-label="Срок сдачи теста" showTime={{ format: 'HH:mm' }} format="DD.MM HH:mm" allowClear={false}
      value={dailyMoscow(item.deadline)} onChange={value => value && change('deadline', pickerIso(value))} />
    <Button aria-label={`Убрать ${item.title}`} icon={<DeleteOutlined aria-hidden="true" />} disabled={!removable} onClick={onRemove} />
  </div>;
}

function NumberRow({ row, entry, onChange }) {
  const { topic, subtopics, number } = row;
  const selected = entry?.subtopics || [];
  const generators = topic ? generatorsForTopic({ ...topic, exam_type: 'ege_base' }, subtopics, selected) : [];
  const generator = generators.some(item => item.id === entry?.generator) ? entry.generator : '';
  return <div className={`dwb-number${selected.length || generator ? ' is-narrowed' : ''}`}>
    <b className="dwb-number-no">{number}</b>
    <span className="dwb-number-title" title={topic?.title}>{topic?.title || 'Нет темы в банке'}</span>
    <Select aria-label={`Подтемы задания ${number}`} mode="multiple" allowClear placeholder="Весь номер" maxTagCount="responsive"
      disabled={!topic} value={selected} optionFilterProp="label"
      options={subtopics.map(item => ({ value: item.id, label: item.name }))}
      onChange={value => onChange({ subtopics: value, generator: '' })} />
    <Select aria-label={`Источник задания ${number}`} disabled={!generators.length} value={generator}
      options={[{ value: '', label: 'Банк задач' }, ...generators.map(item => ({ value: item.id, label: `Генератор: ${item.label}` }))]}
      onChange={value => onChange({ subtopics: selected, generator: value })} />
  </div>;
}

/**
 * «Собрать неделю»: даты тестов, подтемы у номеров → черновики с подобранными
 * задачами. Проверка и публикация — DailyWeekReview (onBuilt).
 */
export default function DailyWeekBuilder({ series, students, onBuilt, onCancel }) {
  const { message } = App.useApp();
  const numbers = useBaseNumbers();
  const { subtopics: allSubtopics = [] } = useReferenceData();
  const [monday, setMonday] = useState(nextMonday);
  const [drafts, setDrafts] = useState(() => weekDrafts(monday, series?.schedule));
  const [plan, setPlan] = useState({});
  const [recipients, setRecipients] = useState(null);
  const [strictDeadline, setStrictDeadline] = useState(false);
  const [avoidDays, setAvoidDays] = useState(DEFAULT_AVOID_DAYS);
  const [avoidModels, setAvoidModels] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const problem = weekProblem(drafts, recipients) || (numbers.some(row => !row.topic) ? 'В банке есть не все темы базы с 1 по 21' : '');

  const changeMonday = day => {
    if (!day) return;
    const value = day.format('YYYY-MM-DD');
    setDrafts(prev => shiftWeek(prev, monday, value));
    setMonday(value);
  };
  const build = async () => {
    if (problem || busy) return;
    setBusy(true); setError('');
    try {
      const topics = numbers.map(row => row.topic);
      const generated = await generatePlanTasks({ plan, topics, subtopics: allSubtopics, count: drafts.length });
      const result = await api.manageDailyTests('generate_week', weekRequest({
        series: series.id, drafts, plan, recipients, strictDeadline, avoidDays, avoidModels, generated,
      }));
      message.success(`Черновики недели собраны: ${result.tests.length}`);
      onBuilt(result.tests);
    } catch (err) { setError(dailyError(err)); }
    finally { setBusy(false); }
  };

  return <ConfigProvider componentDisabled={busy}>
    <Modal open centered width={1120} className="daily-week-builder" onCancel={() => !busy && onCancel()} closable={!busy}
      maskClosable={false} keyboard={!busy}
      title={<div>Собрать неделю<p className="dwb-subtitle">{[series?.title, series?.group_name].filter(Boolean).join(' · ')}</p></div>}
      footer={<div className="dwb-footer">
        <span>{problem || `Тестов: ${drafts.length} · ${planSummary(plan)}. Ученики увидят тесты после публикации.`}</span>
        <Space><Button disabled={busy} onClick={onCancel}>Отмена</Button>
          <Button type="primary" icon={<ThunderboltOutlined aria-hidden="true" />} loading={busy} disabled={!!problem} onClick={build}>Подобрать задачи</Button></Space>
      </div>}>
      {error && <Alert className="dwb-error" type="error" showIcon message="Неделя не собрана" description={error} />}
      <section className="dwb-section" aria-label="Даты недели">
        <div className="dwb-heading"><h3>1. Даты</h3>
          <label className="dwb-inline">Неделя с понедельника
            <DatePicker aria-label="Понедельник недели" allowClear={false} format="DD.MM.YYYY" disabledDate={day => day.day() !== 1}
              value={dailyMoscow(`${monday}T00:00:00+03:00`)} onChange={changeMonday} /></label>
        </div>
        <div className="dwb-days-head" aria-hidden="true"><span /><span>Название</span><span>Открытие, МСК</span><span>Сдать до, МСК</span><span /></div>
        {drafts.map(item => <DayRow key={item.id} item={item} removable={drafts.length > 1}
          onChange={next => setDrafts(prev => prev.map(old => old.id === next.id ? next : old))}
          onRemove={() => setDrafts(prev => prev.filter(old => old.id !== item.id))} />)}
        <div className="dwb-row">
          <Button icon={<PlusOutlined aria-hidden="true" />} disabled={drafts.length >= WEEK_MAX_TESTS} onClick={() => setDrafts(addWeekDay)}>Добавить тест</Button>
          <Checkbox checked={recipients == null} onChange={e => setRecipients(e.target.checked ? null : students.map(student => student.id))}>Весь класс</Checkbox>
          <Checkbox checked={strictDeadline} onChange={e => setStrictDeadline(e.target.checked)}>Закрыть приём по сроку</Checkbox>
        </div>
        {recipients != null && <Select className="dwb-recipients" aria-label="Получатели недели" mode="multiple" showSearch optionFilterProp="label"
          placeholder="Выберите учеников" value={recipients} onChange={setRecipients}
          options={students.map(student => ({ value: student.id, label: student.name }))} />}
      </section>
      <section className="dwb-section" aria-label="Номера варианта">
        <div className="dwb-heading"><h3>2. Что отрабатываем</h3>
          <Space size={4}><Tag>{planSummary(plan)}</Tag>
            <Button size="small" type="link" disabled={!Object.keys(plan).length} onClick={() => setPlan({})}>Весь номер у всех</Button></Space>
        </div>
        <p className="dwb-hint">У каждого номера — весь номер или выбранные подтемы. Lemma подберёт по одной задаче на тест без повторов.
          Генератор даёт новые задачи вместо банка.</p>
        <div className="dwb-numbers">
          {numbers.map(row => <NumberRow key={row.number} row={row} entry={plan[row.number]}
            onChange={entry => setPlan(prev => ({ ...prev, [row.number]: entry }))} />)}
        </div>
      </section>
      <Collapse className="dwb-extra" items={[{ key: 'extra', label: 'Дополнительно', children: <div className="dwb-row">
        <label className="dwb-inline">Без повторов, дней
          <InputNumber aria-label="Период без повторов" min={0} max={365} precision={0} value={avoidDays} onChange={value => setAvoidDays(value ?? 0)} /></label>
        <Checkbox checked={avoidModels} onChange={e => setAvoidModels(e.target.checked)}>Исключать похожие модели с другими числами</Checkbox>
        <small className="dwb-hint">Учитываются тесты этого класса и прошлого года, включая черновики.</small>
      </div> }]} />
    </Modal>
  </ConfigProvider>;
}
