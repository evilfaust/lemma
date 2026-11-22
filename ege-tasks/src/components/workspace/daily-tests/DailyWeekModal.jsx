import { lazy, Suspense, useState } from 'react';
import { Alert, Button, Checkbox, Collapse, ConfigProvider, DatePicker, Input, InputNumber, Modal, Segmented, Select, Space, Spin, Tag, Tooltip, theme } from 'antd';
import { DeleteOutlined, InfoCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { dailyMoscow, dailyRecordId } from '../../../utils/dailyTests';
import './dailyWeekModal.css';

const DailyGeneratorConfig = lazy(() => import('./DailyGeneratorConfig'));
const pickerIso = value => value?.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';
const weekdays = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
const dayTitle = value => new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Moscow',
}).format(new Date(value));

function DraftFields({ item, onChange, works, students, showWork }) {
  const change = (field, value) => onChange({ ...item, [field]: value });
  const replacing = !!item.source_work && item.work !== item.source_work;
  const workLabel = replacing ? 'Работа для замены состава' : item.content_origin === 'bank' ? 'Работа-образец'
    : item.content_origin === 'editor' ? 'Исходная работа / образец' : 'Сохранённая работа';
  return <div className="dw-day-fields">
    <label className="dw-field">Название теста<Input aria-label="Название теста" value={item.title} maxLength={200} onChange={e => change('title', e.target.value)} /></label>
    <label className="dw-field">Открытие, МСК<DatePicker aria-label="Открытие теста" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" allowClear={false}
      value={dailyMoscow(item.opens_at)} onChange={value => value && change('opens_at', pickerIso(value))} /></label>
    <label className="dw-field">Сдать до, МСК<DatePicker aria-label="Срок сдачи теста" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" allowClear={false}
      value={dailyMoscow(item.deadline)} onChange={value => value && change('deadline', pickerIso(value))} /></label>
    {showWork && <label className="dw-field dw-full">{workLabel}<Select aria-label={workLabel} showSearch optionFilterProp="label" value={item.work || undefined}
      placeholder="Полный вариант базового ЕГЭ" options={works.map(work => ({ value: work.id, label: work.title }))} onChange={value => change('work', value)} />
      {replacing ? <small>При сохранении задания выбранной работы заменят текущий состав теста.</small>
        : item.content_origin === 'bank' ? <small><Tag color="blue">По образцу</Tag>Ученики получат отдельный тест с подобранными заданиями. Указанная работа служит образцом.</small>
        : item.content_origin === 'editor' ? <small>Состав теста сохранён отдельно и мог быть изменён в редакторе ЕДТ.</small> : null}
    </label>}
    <div className="dw-recipients dw-full">
      <div className="dw-inline"><span>Получатели</span>
        <Checkbox checked={item.recipients == null} onChange={e => change('recipients', e.target.checked ? null : students.map(student => student.id))}>Весь класс</Checkbox>
        <Checkbox checked={!!item.strict_deadline} onChange={e => change('strict_deadline', e.target.checked)}>Закрыть приём по сроку</Checkbox>
      </div>
      {item.recipients != null && <Select aria-label="Получатели теста" mode="multiple" showSearch optionFilterProp="label" placeholder="Выберите учеников"
        value={item.recipients} onChange={value => change('recipients', value)} options={students.map(student => ({ value: student.id, label: student.name }))} />}
      <small>{item.recipients == null ? 'Состав будет зафиксирован при публикации' : `Выбрано учеников: ${item.recipients.length}`}</small>
    </div>
  </div>;
}

export default function DailyWeekModal({ editId, drafts, setDrafts, series, students, works, tests, assignments, busy,
  monday, onMondayChange, mode, onModeChange, config, onConfigChange, onSave, onCancel }) {
  const { token } = theme.useToken();
  const [openDays, setOpenDays] = useState(() => [drafts[0].id]);
  const manual = mode === 'editor' && series?.exam_type === 'base';
  const automatic = mode === 'generate' || mode === 'mixed';
  const showWork = item => (!!editId && !!item.work) || (!editId && mode === 'saved');
  const limit = automatic ? 6 : 12;
  const set = field => value => onConfigChange(field, value);
  const submit = () => {
    if (busy) return;
    // Раскрываем проблемный день до прежней проверки/сообщения родителя.
    const invalid = drafts.find(item => (Array.isArray(item.recipients) && !item.recipients.length)
      || !item.title.trim() || Date.parse(item.deadline) <= Date.parse(item.opens_at)
      || (!editId && showWork(item) && !item.work));
    if (invalid) setOpenDays(keys => [...new Set([...keys, invalid.id])]);
    onSave();
  };
  const add = () => {
    if (busy || drafts.length >= limit) return;
    const last = [...drafts].sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at)).at(-1);
    const opens = dailyMoscow(last.opens_at).add(1, 'day');
    const item = { id: dailyRecordId(), title: `ЕДТ · ${opens.format('DD.MM')}`, opens_at: pickerIso(opens),
      deadline: pickerIso(dailyMoscow(last.deadline).add(1, 'day')), strict_deadline: false, recipients: null };
    setDrafts(prev => [...prev, item]);
    setOpenDays(keys => [...keys, item.id]);
  };
  const remove = id => {
    const remaining = drafts.filter(item => item.id !== id);
    if (!remaining.length || busy) return;
    setDrafts(remaining);
    setOpenDays(keys => { const next = keys.filter(key => key !== id); return next.length ? next : [remaining[0].id]; });
  };
  return <ConfigProvider componentDisabled={busy}>
    <Modal open centered width={1040} className="daily-week-modal" title={<div>
      <span>{editId ? 'Даты и получатели' : 'Подготовить неделю'}</span>
      <p className="dw-subtitle">{[series?.title, series?.group_name].filter(Boolean).join(' · ')}</p>
    </div>} onCancel={onCancel} closable={!busy} maskClosable={!busy} keyboard={!busy}
      style={{ '--dw-muted': token.colorTextTertiary, '--dw-border': token.colorBorderSecondary, '--dw-surface': token.colorBgContainer }}
      footer={<div className="dw-footer">
        <span>{editId ? 'Изменяются даты и получатели черновика.' : 'Создаются черновики. Ученики увидят тесты после публикации.'}</span>
        <Space><Button disabled={busy} onClick={onCancel}>Отмена</Button><Button type="primary" disabled={busy} loading={busy} onClick={submit}>
          {!editId && manual ? 'Создать черновики недели' : 'Сохранить черновики'}
        </Button></Space>
      </div>}>
      {!editId && <section className="dw-source" aria-label="Источник заданий">
        <h3>Источник заданий</h3>
        <Segmented block value={mode} onChange={onModeChange} options={[
          ...(series?.exam_type === 'base' ? [{ value: 'editor', label: 'Редактор базы' }] : []),
          { value: 'generate', label: 'Подобрать из банка' }, { value: 'saved', label: 'Из сохранённых работ' },
          ...(series?.exam_type === 'base' ? [{ value: 'mixed', label: 'Банк и генераторы' }] : []),
        ]} />
        {manual && <div className="dw-editor-config">
          <p>Для каждого дня появится отдельный черновик. Соберите и проверьте варианты в редакторе базы перед публикацией.</p>
          <label className="dw-field">Вариантов на класс<InputNumber aria-label="Вариантов на класс" min={1} max={30} precision={0} value={config.variantCount} onChange={value => onConfigChange('variantCount', value || 1)} /></label>
          <small>По умолчанию один общий вариант на день. Задания можно исправлять и заменять до публикации.</small>
        </div>}
        {automatic && <>
          <div className="dw-bank-fields">
            <label className="dw-field">Работа-образец<Select aria-label="Работа-образец" showSearch optionFilterProp="label" value={config.templateWork || undefined} onChange={set('templateWork')}
              options={works.map(work => ({ value: work.id, label: work.title }))} placeholder="Выберите полный вариант базы" /></label>
            <label className="dw-field">Вариантов на тест<InputNumber aria-label="Вариантов на тест" min={1} max={10} value={config.variantCount} onChange={set('variantCount')} /></label>
            <label className="dw-field">Без повторов, дней<InputNumber aria-label="Период без повторов" min={0} max={365} value={config.avoidDays} onChange={set('avoidDays')} /></label>
          </div>
          <div className="dw-options">
            <Checkbox checked={config.sameDifficulty} onChange={e => onConfigChange('sameDifficulty', e.target.checked)}>Сложность как в образце</Checkbox>
            <Checkbox checked={config.sameSubtopics} onChange={e => onConfigChange('sameSubtopics', e.target.checked)}>Только подтемы образца</Checkbox>
            <span className="dw-inline"><Checkbox checked={config.avoidModels} onChange={e => onConfigChange('avoidModels', e.target.checked)}>Исключать похожие модели с другими числами</Checkbox>
              <Tooltip title="Модель сравнивается по тексту без чисел. При нехватке разных условий пакет не сохранится."><button type="button" className="dw-help" aria-label="Как исключаются похожие модели"><InfoCircleOutlined aria-hidden="true" /></button></Tooltip>
            </span>
          </div>
          {mode === 'mixed' && <Suspense fallback={<Spin />}><DailyGeneratorConfig work={config.templateWork} config={config.generatorConfig} onChange={set('generatorConfig')} /></Suspense>}
          <Alert type="info" showIcon message="Задачи подбираются без повторов внутри пакета. Учитываются недавние выдачи и черновики класса, включая прошлый учебный год. Если задач не хватит, пакет не сохранится." />
        </>}
        {mode === 'saved' && <p className="dw-hint">Выберите сохранённую работу в карточке каждого дня. После подготовки проверьте варианты и опубликуйте тесты отдельно.</p>}
      </section>}
      <section className="dw-schedule" aria-label="Расписание недели">
        <div className="dw-schedule-heading"><h3>{editId ? 'Настройки теста' : 'Расписание недели'}</h3>
          {!editId && <label className="dw-monday">Понедельник<DatePicker aria-label="Понедельник недели" value={monday ? dailyMoscow(`${monday}T00:00:00+03:00`) : null}
            allowClear={false} format="DD.MM.YYYY" disabledDate={day => day.day() !== 1} onChange={onMondayChange} /></label>}
        </div>
        {editId && <p className="dw-hint">Здесь можно изменить название, даты и получателей. Задания теста открываются отдельно кнопкой «Редактировать варианты» в расписании.</p>}
        <Collapse className="dw-days" activeKey={openDays} onChange={setOpenDays} items={drafts.map(item => ({
          key: item.id,
          label: <div className="dw-day-heading"><span className="dw-day-tile" aria-hidden="true"><small>{weekdays[dailyMoscow(item.opens_at).day()]}</small><b>{dailyMoscow(item.opens_at).format('DD')}</b></span>
            <div className="dw-day-copy"><strong>{dayTitle(item.opens_at)}</strong><small>{item.title} · {dailyMoscow(item.opens_at).format('HH:mm')} → {dailyMoscow(item.deadline).format('DD.MM, HH:mm')}</small></div>
            <Tag>{item.recipients == null ? 'Весь класс' : `Выбрано: ${item.recipients.length}`}</Tag>
          </div>,
          extra: !editId && <Button aria-label="Убрать из недели" title={`Убрать ${item.title} из недели`} size="small" icon={<DeleteOutlined aria-hidden="true" />} disabled={busy || drafts.length === 1}
            onKeyDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); remove(item.id); }} />,
          children: <DraftFields item={item} works={works} students={students} showWork={showWork(item)} onChange={next => setDrafts(prev => prev.map(old => old.id === next.id ? next : old))} />,
        }))} />
        {!editId && <div className="dw-add-row"><Button icon={<PlusOutlined aria-hidden="true" />} disabled={busy || drafts.length >= limit} onClick={add}>Добавить тест</Button>
          <span>Тестов на неделю: {drafts.length}</span>
        </div>}
      </section>
      <Collapse className="dw-load" items={[{ key: 'load', label: <><strong>Нагрузка учеников</strong><span className="dw-load-hint">Проверить распределение тестов</span></>, children: <>
        <p className="dw-hint">Нагрузка после сохранения: действующие назначения и черновики в датах пакета, включая эту подготовку. Освобождения и отмены исключены.</p>
        <div className="dw-load-tags">{students.map(student => {
          const days = drafts.map(item => dailyMoscow(item.opens_at).format('YYYY-MM-DD')).sort();
          const from = days[0], to = days.at(-1);
          const existing = tests.filter(test => !drafts.some(item => item.id === test.id) && test.state !== 'cancelled'
            && dailyMoscow(test.opens_at).format('YYYY-MM-DD') >= from && dailyMoscow(test.opens_at).format('YYYY-MM-DD') <= to
            && (test.state === 'draft' ? test.recipients == null || test.recipients.includes(student.id)
              : assignments.some(a => a.test === test.id && a.student === student.id && !a.exempt))).length;
          const count = existing + drafts.filter(item => item.recipients == null || item.recipients.includes(student.id)).length;
          return <Tag key={student.id}>{student.name}: {count}</Tag>;
        })}</div>
      </> }]} />
    </Modal>
  </ConfigProvider>;
}
