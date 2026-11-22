import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, DatePicker, Drawer, Form, Input, InputNumber, Modal, Popconfirm, Segmented, Select, Space, Spin, Table, Tabs, Tag, theme } from 'antd';
import { CalendarOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { EmptyState, SectionCard, WorkspacePageHeader } from '../ui';
import MathRenderer from '../../MathRenderer';
import { DAILY_LABELS, dailyDate, dailyError, dailyMoscow, dailyRecordId, dailyStatus, dailySummary, dailyWeekSlots } from '../../../utils/dailyTests';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../utils/dailyTestMedia';
import DailyReviewTools from './DailyReviewTools';
import DailyCreditTools from './DailyCreditTools';
import DailySeriesTools from './DailySeriesTools';
import DailySeriesMenu from './DailySeriesMenu';
import DailyAttemptTools from './DailyAttemptTools';
import './dailyTests.css';

const DailyTestVariantEditor = lazy(() => import('./DailyTestVariantEditor'));
const DailyCoverage = lazy(() => import('./DailyCoverage'));
const DailyGeneratorConfig = lazy(() => import('./DailyGeneratorConfig'));
const DailyTestsAnalytics = lazy(() => import('./DailyTestsAnalytics'));

const colorFor = state => ({ submitted: 'green', submitted_late: 'gold', overdue: 'red', started: 'blue', available: 'cyan', awaiting_review: 'purple' }[state]);
const pickerIso = value => value?.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';

function Status({ test, assignment, now }) {
  const state = dailyStatus(test, assignment, now);
  const label = !assignment ? ({ available: 'Приём открыт', overdue: 'Приём открыт · срок прошёл', closed: 'Приём закрыт' }[state] || DAILY_LABELS[state]) : DAILY_LABELS[state];
  return <Tag color={colorFor(state)}>{label}</Tag>;
}

function DraftFields({ item, onChange, works, students, showWork = true }) {
  const change = (name, value) => onChange({ ...item, [name]: value });
  const replacing = !!item.source_work && item.work !== item.source_work;
  const workLabel = replacing ? 'Работа для замены состава' : item.content_origin === 'bank' ? 'Работа-образец'
    : item.content_origin === 'editor' ? 'Исходная работа / образец' : 'Сохранённая работа';
  return <div className="edt-draft-fields">
    <label>Название<Input aria-label="Название теста" value={item.title} maxLength={200} onChange={e => change('title', e.target.value)} /></label>
    {showWork && <label>{workLabel}<Select aria-label={workLabel} showSearch optionFilterProp="label" value={item.work || undefined}
      placeholder="Полный вариант базового ЕГЭ" options={works.map(work => ({ value: work.id, label: work.title }))} onChange={value => change('work', value)} />
      {replacing ? <small className="edt-muted">При сохранении задания выбранной работы заменят текущий состав теста.</small>
        : item.content_origin === 'bank' ? <small className="edt-muted"><Tag color="blue">По образцу</Tag>Ученики получат отдельный тест с подобранными заданиями. Указанная работа служит образцом.</small>
        : item.content_origin === 'editor' ? <small className="edt-muted">Состав теста сохранён отдельно и мог быть изменён в редакторе ЕДТ.</small> : null}
    </label>}
    <label>Открытие, МСК<DatePicker aria-label="Открытие теста" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" allowClear={false}
      value={dailyMoscow(item.opens_at)} onChange={value => value && change('opens_at', pickerIso(value))} /></label>
    <label>Срок сдачи, МСК<DatePicker aria-label="Срок сдачи теста" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" allowClear={false}
      value={dailyMoscow(item.deadline)} onChange={value => value && change('deadline', pickerIso(value))} /></label>
    <Checkbox checked={!!item.strict_deadline} onChange={e => change('strict_deadline', e.target.checked)}>Закрыть приём по сроку</Checkbox>
    <div className="edt-recipients">
      <Checkbox checked={item.recipients == null} onChange={e => change('recipients', e.target.checked ? null : students.map(student => student.id))}>Весь класс</Checkbox>
      {item.recipients != null && <Select aria-label="Получатели теста" mode="multiple" showSearch optionFilterProp="label" placeholder="Выберите учеников"
        value={item.recipients} onChange={value => change('recipients', value)} options={students.map(student => ({ value: student.id, label: student.name }))} />}
      <small className="edt-muted">{item.recipients == null ? 'Состав будет зафиксирован при публикации' : `Выбрано учеников: ${item.recipients.length}`}</small>
    </div>
  </div>;
}

export default function DailyTestsPage() {
  const { canEdit } = useAuth();
  const { token } = theme.useToken();
  const { message, modal } = App.useApp();
  const [data, setData] = useState({ series: [], tests: [], assignments: [], students: [] });
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('series') || '');
  const [groups, setGroups] = useState([]), [works, setWorks] = useState([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [seriesOpen, setSeriesOpen] = useState(false), [seriesForm] = Form.useForm();
  const [drafts, setDrafts] = useState(null), [editId, setEditId] = useState('');
  const [monday, setMonday] = useState(null), [selectedRows, setSelectedRows] = useState([]);
  const [period, setPeriod] = useState(null);
  const [showArchived, setShowArchived] = useState(false), [mixed, setMixed] = useState(false), [generatorConfig, setGeneratorConfig] = useState({}), [avoidModels, setAvoidModels] = useState(false);
  const generatedCache = useRef(null);
  const [generate, setGenerate] = useState(true), [templateWork, setTemplateWork] = useState(null);
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorMode, setEditorMode] = useState(true), [editor, setEditor] = useState(null);
  const [variantCount, setVariantCount] = useState(1), [avoidDays, setAvoidDays] = useState(28);
  const [sameDifficulty, setSameDifficulty] = useState(true), [sameSubtopics, setSameSubtopics] = useState(false);
  const [preview, setPreview] = useState(null), [previewLoading, setPreviewLoading] = useState(false);
  const [review, setReview] = useState(null), [reviewLoading, setReviewLoading] = useState(false);
  const [participantForm] = Form.useForm();
  const [addTest, setAddTest] = useState(null), [addStudents, setAddStudents] = useState([]), [addDeadline, setAddDeadline] = useState(null);
  const requestId = useRef(0);
  const series = data.series.find(item => item.id === selected);
  const students = data.students || [];

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true); setError('');
    try {
      const result = await api.getDailyTests(selected);
      if (current !== requestId.current) return;
      setData({ ...result, clock_offset: Date.parse(result.server_now) - Date.now() || 0 }); setSelectedRows([]);
      if (!selected && result.series.length) setSelected(result.series[0].id);
    } catch (err) { if (current === requestId.current) setError(dailyError(err)); }
    finally { if (current === requestId.current) setLoading(false); }
  }, [selected]);
  useEffect(() => { load(); return () => { requestId.current++; }; }, [load]);
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getTeachingGroups({ allYears: true }), api.getWorks({ strict: true })])
      .then(([g, w]) => { if (!cancelled) { setGroups(g.filter(group => group.kind !== 'course' && !group.archived)); setWorks(w); } })
      .catch(err => { if (!cancelled) setError(dailyError(err)); });
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const mutate = async (action, body, after) => {
    setBusy(true);
    try {
      const result = await api.manageDailyTests(action, body);
      after?.(result); await load(); message.success('Сохранено');
    } catch (err) { message.error(dailyError(err)); }
    finally { setBusy(false); }
  };
  const openWeek = () => {
    const today = dailyMoscow();
    const nextMonday = today.add((8 - today.day()) % 7 || 7, 'day').format('YYYY-MM-DD');
    setMonday(nextMonday); setEditId(''); if (series?.exam_type !== 'base') setMixed(false);
    setDrafts(dailyWeekSlots(nextMonday, series?.schedule).map(slot => ({ ...slot, id: dailyRecordId(), title: `ЕДТ · ${dailyDate(slot.opens_at).slice(0, 5)}` })));
  };
  const saveDrafts = async () => {
    const manual = !editId && editorMode && series?.exam_type === 'base';
    const automatic = !editId && generate && !manual;
    if (automatic && drafts.length > 6) { message.error('При подборе из банка можно подготовить до шести тестов за один раз'); return; }
    if (drafts.some(item => Array.isArray(item.recipients) && !item.recipients.length)) {
      message.error('Выберите хотя бы одного получателя для каждого теста'); return;
    }
    if ((automatic && !templateWork) || drafts.some(item => (!automatic && !manual && !editId && !item.work) || !item.title.trim() || Date.parse(item.deadline) <= Date.parse(item.opens_at))) {
      message.error('Укажите работу, название и срок позже открытия для каждого теста'); return;
    }
    let generated;
    if (automatic && mixed) {
      setBusy(true);
      try {
        const signature = JSON.stringify({ templateWork, generatorConfig, count: variantCount, ids: drafts.map(d => d.id) });
        if (generatedCache.current?.signature === signature) generated = generatedCache.current.generated;
        else {
          const spec = await api.getDailyTestTemplate(templateWork);
          const { generateEgeBaseTask } = await import('../../../utils/egeBaseGeneratedTasks');
          generated = {}; const used = new Set(), usedModels = new Set();
          for (const topic of spec.topics) {
            const generatorId = generatorConfig[topic.ege_number];
            if (!generatorId || generatorId === 'bank') continue;
            generated[topic.ege_number] = [];
            for (let i = 0; i < drafts.length * variantCount; i++) generated[topic.ege_number].push(await generateEgeBaseTask({ topic, subtopics: spec.subtopics, generatorId, used, usedModels }));
          }
          generatedCache.current = { signature, generated };
        }
      } catch (err) { message.error(dailyError(err)); return; } finally { setBusy(false); }
    }
    mutate(editId ? 'edit_draft' : manual ? 'prepare_editor' : automatic ? 'generate_week' : 'prepare', editId ? { ...drafts[0], id: editId }
      : manual ? { series: selected, items: drafts, variants_count: variantCount }
      : automatic ? { series: selected, items: drafts, template: templateWork, variants_count: variantCount, avoid_days: avoidDays,
        same_difficulty: sameDifficulty, same_subtopics: sameSubtopics, ...(avoidModels ? { avoid_models: true } : {}), ...(generated ? { generated } : {}) } : { series: selected, items: drafts }, () => setDrafts(null));
  };
  const openEditor = async id => {
    setBusy(true);
    try {
      const result = await api.getDailyTestPreview(id);
      if (result.test.state !== 'draft') throw new Error('Редактировать можно только черновик');
      setPreview(null); setEditor(result);
    } catch (err) { message.error(dailyError(err)); } finally { setBusy(false); }
  };
  const closeEditor = () => !editorSaving && modal.confirm({ title: 'Закрыть редактор?', content: 'Несохранённые изменения будут потеряны. Для сохранения нажмите «Сохранить вариант в ЕДТ».', okText: 'Закрыть без сохранения', cancelText: 'Остаться', onOk: () => setEditor(null) });
  const showPreview = async id => {
    setPreviewLoading(true); setPreview({ snapshot: null });
    try { setPreview(await api.getDailyTestPreview(id)); }
    catch (err) { setPreview(null); message.error(dailyError(err)); }
    finally { setPreviewLoading(false); }
  };
  const showReview = async assignment => {
    setReviewLoading(true); setReview({ assignment });
    participantForm.setFieldsValue({ deadline: assignment.deadline ? dailyMoscow(assignment.deadline) : null, exempt: assignment.exempt, reason: '' });
    try { setReview(await api.getDailyTestReview(assignment.id)); }
    catch (err) { setReview(null); message.error(dailyError(err)); }
    finally { setReviewLoading(false); }
  };
  const serverNow = now + (data.clock_offset || 0);
  const visibleTests = data.tests.filter(test => !period || (dailyMoscow(test.opens_at).format('YYYY-MM-DD') >= period[0].format('YYYY-MM-DD')
    && dailyMoscow(test.opens_at).format('YYYY-MM-DD') <= period[1].format('YYYY-MM-DD')));
  const visibleIds = new Set(visibleTests.map(test => test.id));
  const selectedDrafts = selectedRows.filter(id => visibleTests.some(test => test.id === id && test.state === 'draft' && test.variants_count !== 0));
  const selectedDeletable = selectedRows.filter(id => visibleTests.some(test => test.id === id && test.can_delete));
  useEffect(() => { const id = new URLSearchParams(window.location.search).get('assignment'); if (id && !review && data.assignments.some(a => a.id === id)) { const url = new URL(window.location.href); url.searchParams.delete('assignment'); window.history.replaceState(null, '', url.pathname + url.search); showReview(data.assignments.find(a => a.id === id)); } }, [data.assignments]);
  const stats = dailySummary(visibleTests, data.assignments, serverNow);
  const roster = useMemo(() => {
    const students = new Map((data.students || []).map(student => [student.id, { ...student, byTest: {} }]));
    for (const assignment of data.assignments) {
      if (!visibleTests.some(test => test.id === assignment.test)) continue;
      if (!students.has(assignment.student)) students.set(assignment.student, { id: assignment.student, name: assignment.student_name, byTest: {} });
      students.get(assignment.student).byTest[assignment.test] = assignment;
    }
    return [...students.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [data.assignments, data.tests, data.students, period]);
  const publishedTests = visibleTests.filter(test => test.state !== 'draft');
  const progressColumns = [
    { title: 'Ученик', dataIndex: 'name', key: 'name', width: 210, fixed: 'left' },
    { title: 'Назначено', key: 'count', width: 100, render: (_, student) => publishedTests.filter(test => test.state === 'published' && student.byTest[test.id] && !student.byTest[test.id].exempt).length },
    ...publishedTests.map(test => ({ title: <><span>{test.title}</span><small className="edt-muted">до {dailyDate(test.deadline)}</small></>, key: test.id, width: 190,
      render: (_, student) => {
        const assignment = student.byTest[test.id];
        return assignment ? <button className="edt-cell" onClick={() => showReview(assignment)}>
          <Status test={test} assignment={assignment} now={serverNow} />
          {assignment.state === 'submitted' && <strong>{assignment.score}/{assignment.max_score}</strong>}
        </button> : <span className="edt-muted">Не назначен</span>;
      } })),
  ];
  const columns = [
    { title: 'Тест', dataIndex: 'title', key: 'title', render: (value, test) => <><Button type="link" onClick={() => showPreview(test.id)}>{value}</Button><small className="edt-muted">{test.variants_count === 0 ? 'Вариант ещё не собран · ' : test.variants_count ? `${test.variants_count} вар. · ${test.content_origin === 'editor' ? 'Редактор ЕДТ' : test.content_origin === 'bank' ? 'Подбор из банка' : test.source_title || 'Сохранённая работа'} · ` : ''}№{test.sequence}{test.purpose === 'retake' ? ' · пересдача' : test.purpose === 'practice' ? ' · повторение' : ''}</small></> },
    { title: 'Открытие, МСК', dataIndex: 'opens_at', key: 'opens', render: dailyDate },
    { title: 'Сдать до, МСК', dataIndex: 'deadline', key: 'deadline', render: (value, test) => <>{dailyDate(value)}<small className="edt-muted">{test.strict_deadline ? 'Строгий срок' : 'Можно сдать позже'}</small></> },
    { title: 'Состояние', key: 'state', render: (_, test) => <Status test={test} now={serverNow} /> },
    { title: 'Получатели', key: 'recipients', render: (_, test) => test.state === 'draft'
      ? test.recipients == null ? 'Весь класс' : `Выбрано: ${test.recipients.length}`
      : `${data.assignments.filter(a => a.test === test.id).length} уч.` },
    { title: 'Сдано', key: 'progress', render: (_, test) => {
      const assigned = data.assignments.filter(a => a.test === test.id && !a.exempt);
      return test.state === 'draft' ? '—' : `${assigned.filter(a => a.state === 'submitted').length}/${assigned.length}`;
    } },
    ...(canEdit ? [{ title: 'Действия', key: 'actions', render: (_, test) => <Space wrap>
      {test.state === 'draft' && <>
        {series.exam_type === 'base' && <Button size="small" type="primary" disabled={busy} onClick={() => openEditor(test.id)}>{test.variants_count === 0 ? 'Собрать вариант' : 'Редактировать варианты'}</Button>}
        <Button size="small" disabled={busy} onClick={() => { setEditId(test.id); setDrafts([{ ...test, work: test.source_work }]); }}>Даты и получатели</Button>
        <Popconfirm title="Опубликовать тест?" description="Тест получат выбранные ученики. Если указан весь класс — его текущий состав. Варианты будут закреплены."
          onConfirm={() => mutate('publish', { ids: [test.id] })}><Button size="small" disabled={busy || test.variants_count === 0}>Опубликовать</Button></Popconfirm>
      </>}
      {test.state === 'published' && <Button size="small" disabled={busy} onClick={() => mutate('save_library', { id: test.id })}>{test.library_work ? 'Состав сохранён в мои работы' : 'В мои работы'}</Button>}
      {test.state === 'published' && <Button size="small" disabled={busy} onClick={() => mutate('capture_assets', { id: test.id })}>Сохранить картинки</Button>}
      {test.state === 'published' && <Button size="small" disabled={busy} onClick={() => mutate('intake', { id: test.id, closed: !test.intake_closed })}>{test.intake_closed ? 'Открыть приём' : 'Закрыть приём'}</Button>}
      {test.state === 'published' && <Button size="small" disabled={busy} onClick={() => { setAddTest(test); setAddStudents([]); setAddDeadline(null); }}>Добавить учеников</Button>}
      {test.state !== 'cancelled' && <Popconfirm title="Отменить тест?" description="Назначения и результаты сохранятся, долг учитываться не будет."
        onConfirm={() => mutate('cancel', { id: test.id })}><Button size="small" danger disabled={busy}>Отменить</Button></Popconfirm>}
      {test.can_delete && <Popconfirm title="Удалить тест навсегда?" description="Будут безвозвратно удалены тест, все назначения, ответы, результаты, история попыток, файлы и колонка журнала с отметками. Сохранённые работы и отдельные пересдачи останутся. Связанные зачёты потребуют пересмотра."
        okText="Удалить" okButtonProps={{ danger: true }} onConfirm={() => mutate('delete', { ids: [test.id], confirmed: true })}><Button size="small" danger disabled={busy}>Удалить</Button></Popconfirm>}
    </Space> }] : []),
  ];

  return <div className="edt-page edt-page--organized" style={{
    '--edt-surface': token.colorBgContainer, '--edt-border': token.colorBorderSecondary,
    '--edt-ink': token.colorText, '--edt-muted': token.colorTextTertiary,
  }}>
    <WorkspacePageHeader title="Домашние тесты" subtitle="Математика · расписание, выдача и проверка" icon={<CalendarOutlined aria-hidden="true" />} extra={<Space>
      <Button icon={<ReloadOutlined aria-hidden="true" />} onClick={load}>Обновить</Button>
      {canEdit && <Button icon={<PlusOutlined aria-hidden="true" />} onClick={() => setSeriesOpen(true)}>Создать серию</Button>}
    </Space>} />
    {error && <Alert type="error" showIcon message="Не удалось загрузить данные" description={error} action={<Button onClick={load}>Повторить</Button>} />}
    <DailySeriesTools series={series} canEdit={canEdit} busy={busy} mutate={mutate}>
      {({ show }) => <>
    <section className="edt-series-context" aria-label="Выбор серии">
      <div className="edt-series-main">
        <label className="edt-series-select"><span>Серия</span>
          <Select aria-label="Серия домашних тестов" placeholder="Выберите серию" value={selected || undefined}
            onChange={value => { setSelected(value); setSelectedRows([]); setDrafts(null); setAddTest(null); }} disabled={busy || loading}
            options={data.series.filter(s => showArchived || s.state !== 'archived' || s.id === selected)
              .map(s => ({ value: s.id, label: `${s.state === 'archived' ? '[Архив] ' : ''}${s.title} · ${s.group_name}${s.year ? ` · ${s.year}` : ''}` }))} />
        </label>
        {series && <div className="edt-series-meta">
          <Tag>{series.group_name}</Tag>{series.year && <Tag>{series.year}</Tag>}
          <Tag color={series.state === 'archived' ? undefined : 'success'}>{series.state === 'archived' ? 'В архиве' : 'Активная'}</Tag>
        </div>}
        {series && <div className="edt-series-settings"><DailySeriesMenu key={series.id} series={series} canEdit={canEdit} busy={busy || loading} show={show} mutate={mutate} /></div>}
      </div>
      <div className="edt-series-links">
        <Checkbox checked={showArchived} onChange={e => setShowArchived(e.target.checked)}>Показывать архивные серии</Checkbox>
        <nav aria-label="Материалы серии"><a href="/app/works">Мои работы</a>
          {series && <a href={`/app/journal?group=${encodeURIComponent(series.group)}`}>Журнал класса</a>}
        </nav>
      </div>
    </section>
    {loading ? <Spin /> : error ? null : !series ? <EmptyState title="Создайте серию для класса" description="Создайте серию для класса, подготовьте даты недели и соберите варианты в редакторе базы." /> : <>
      <dl className="edt-summary" aria-label="Статистика назначений">
        <div><dt>Сдано</dt><dd>{stats.submitted} / {stats.required}</dd><small>из открытых назначений</small></div>
        <div><dt>Просрочено</dt><dd>{stats.overdue}</dd><small>и не сдано</small></div>
        <div><dt>Вовремя</dt><dd>{stats.due ? Math.round(stats.onTime / stats.due * 100) + '%' : '—'}</dd><small>среди назначений с истёкшим сроком</small></div>
        <div><dt>Средний результат</dt><dd>{stats.average === null ? '—' : stats.average + '%'}</dd><small>по сданным работам</small></div>
      </dl>
      <Tabs className="edt-views" renderTabBar={(props, DefaultTabBar) => <>
        <DefaultTabBar {...props} />
        <div className="edt-view-toolbar" role="group" aria-label="Период и действия серии">
          <DatePicker.RangePicker aria-label="Период открытия тестов" value={period} format="DD.MM.YYYY" placeholder={['Открытие с', 'Открытие по']}
            onChange={value => { setPeriod(value); setSelectedRows([]); }} />
          <div className="edt-view-actions">
            <Button disabled={busy} onClick={() => show('results')}>Результаты серии</Button>
            <a href="/app/worksheets/ege-variant">Собрать вариант базы</a>
            {series.state !== 'archived' && canEdit && <Button type="primary" icon={<CalendarOutlined aria-hidden="true" />} disabled={busy || loading || !!error} onClick={openWeek}>Подготовить неделю</Button>}
          </div>
        </div>
      </>} items={[
        { key: 'schedule', label: 'Расписание', children: <SectionCard title="Расписание тестов" meta="Время по Москве">
          {canEdit && selectedRows.length > 0 && <Space wrap>
            {selectedDrafts.length > 0 && <Popconfirm title={`Опубликовать выбранные черновики (${selectedDrafts.length})?`} onConfirm={() => mutate('publish', { ids: selectedDrafts })}>
              <Button type="primary" disabled={busy || selectedDrafts.length > 12}>Опубликовать выбранные · {selectedDrafts.length}</Button>
            </Popconfirm>}
            {selectedDeletable.length > 0 && <Popconfirm title={`Удалить выбранные тесты (${selectedDeletable.length}) навсегда?`}
              description="Будут безвозвратно удалены выбранные тесты, все их назначения, ответы, результаты, история попыток, файлы и колонки журнала с отметками. Сохранённые работы и отдельные пересдачи останутся. Связанные зачёты потребуют пересмотра."
              okText="Удалить" okButtonProps={{ danger: true }} onConfirm={() => mutate('delete', { ids: selectedDeletable, confirmed: true })}>
              <Button danger disabled={busy || selectedDeletable.length > 12}>Удалить выбранные · {selectedDeletable.length}</Button>
            </Popconfirm>}
          </Space>}
          <Table rowKey="id" dataSource={[...visibleTests].reverse()} columns={columns}
            locale={{ emptyText: <div className="edt-schedule-empty"><CalendarOutlined aria-hidden="true" />
              <strong>{data.tests.length ? 'За выбранный период тестов нет' : 'В серии пока нет тестов'}</strong>
              <span>{data.tests.length ? 'Измените или сбросьте период открытия.' : canEdit && series.state !== 'archived' ? 'Подготовьте неделю, чтобы создать первые черновики.' : 'В этой серии ещё не подготовлены тесты.'}</span>
            </div> }} scroll={{ x: 1000 }} pagination={{ pageSize: 12 }}
            rowSelection={canEdit ? { selectedRowKeys: selectedRows, onChange: keys => setSelectedRows(keys.filter(id => visibleIds.has(id))), getCheckboxProps: test => ({ disabled: busy || (test.state !== 'draft' && !test.can_delete) }) } : undefined} />
        </SectionCard> },
        { key: 'progress', label: 'Выполнение', children: <SectionCard title="Ученики × тесты" meta="Нажмите на ячейку для ответов, продления или освобождения">
          <Table rowKey="id" dataSource={roster} columns={progressColumns} scroll={{ x: Math.max(850, publishedTests.length * 190 + 310) }} pagination={{ pageSize: 30 }} />
        </SectionCard> },
        { key: 'checking', label: `На проверку (${data.assignments.filter(a => a.state === 'submitted' && a.grading_state === 'awaiting_review').length})`, children: <SectionCard title="Письменные решения"><Table rowKey="id" dataSource={data.assignments.filter(a => a.state === 'submitted' && a.grading_state === 'awaiting_review')} columns={[{ title: 'Ученик', dataIndex: 'student_name' }, { title: 'Тест', render: (_, a) => data.tests.find(t => t.id === a.test)?.title }, { title: 'Сдано', dataIndex: 'submitted_at', render: dailyDate }, { title: 'Действия', render: (_, a) => <Button onClick={() => showReview(a)}>Проверить</Button> }]} /></SectionCard> },
        { key: 'coverage', label: 'Покрытие подтем', children: <Suspense fallback={<Spin />}><DailyCoverage seriesId={series.id} period={period} refreshKey={data.server_now} /></Suspense> },
        { key: 'analytics', label: 'Аналитика', children: <Suspense fallback={<Spin />}><DailyTestsAnalytics key={series.id} seriesId={series.id} period={period} refreshKey={data.server_now}
          onOpenAssignment={id => { const assignment = data.assignments.find(row => row.id === id); if (assignment) showReview(assignment); }} /></Suspense> },
      ]} />
    </>}
      </>}
    </DailySeriesTools>
    <Modal title="Новая серия домашних тестов" open={seriesOpen} onCancel={() => setSeriesOpen(false)} confirmLoading={busy} onOk={() => seriesForm.validateFields().then(values =>
      mutate('create_series', { ...values }, result => { setSeriesOpen(false); seriesForm.resetFields(); setSelected(result.series.id); }))}>
      <Form form={seriesForm} layout="vertical" initialValues={{ title: 'ЕДТ · Математика, база', exam_type: 'base' }}>
        <Form.Item name="title" label="Название серии" rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
        <Form.Item name="exam_type" label="Экзамен"><Select options={[{ value: 'base', label: 'ЕГЭ, база · 21 задание' }, { value: 'profile', label: 'ЕГЭ, профиль · 20 заданий, письменная проверка' }]} /></Form.Item>
        <Form.Item name="group" label="Класс" rules={[{ required: true }]}><Select options={groups.map(g => ({ value: g.id, label: `${g.name}${g.year ? ` · ${g.year}` : ''}` }))} /></Form.Item>
      </Form>
      <p className="edt-muted">Начальное расписание: понедельник, среда, пятница в 08:00; срок — следующий день в 22:00 МСК. Даты каждого теста можно изменить.</p>
    </Modal>
    <Drawer title={editor?.test.title || 'Редактор варианта ЕДТ'} open={!!editor} onClose={closeEditor} closable={!editorSaving} width="100%" destroyOnClose maskClosable={false} keyboard={false}>
      {editor && <Suspense fallback={<Spin />}><DailyTestVariantEditor key={editor.test.id} data={editor} onSavingChange={setEditorSaving} onSaved={() => { setEditor(null); load(); }} /></Suspense>}
    </Drawer>
    <Modal title={editId ? 'Даты и получатели' : 'Подготовить неделю'} open={!!drafts} width={850} onCancel={() => !busy && setDrafts(null)} onOk={saveDrafts} confirmLoading={busy} okText={!editId && editorMode && series?.exam_type === 'base' ? "Создать черновики недели" : "Сохранить черновики"}>
      {!editId && <>
        <Segmented value={editorMode && series?.exam_type === 'base' ? 'editor' : !generate ? 'saved' : mixed ? 'mixed' : 'generate'} onChange={mode => { setEditorMode(mode === 'editor'); setGenerate(mode !== 'saved'); setMixed(mode === 'mixed'); }}
          options={[...(series?.exam_type === 'base' ? [{ value: 'editor', label: 'Редактор базы' }] : []), { value: 'generate', label: 'Подобрать из банка' }, { value: 'saved', label: 'Из сохранённых работ' }, ...(series?.exam_type === 'base' ? [{ value: 'mixed', label: 'Банк и генераторы' }] : [])]} />
        {editorMode && series?.exam_type === 'base' && <div className="edt-draft"><p>Для каждого дня появится отдельный черновик. Откройте «Собрать вариант», подберите первый вариант и при необходимости создайте похожие в знакомом редакторе базы.</p><label>Вариантов на класс<InputNumber aria-label="Вариантов на класс" min={1} max={30} precision={0} value={variantCount} onChange={v => setVariantCount(v || 1)} /></label><p className="edt-muted">По умолчанию один общий вариант на день. Задания можно исправлять и заменять до публикации.</p></div>}
        {generate && !(editorMode && series?.exam_type === 'base') && <div className="edt-draft-fields edt-draft">
          <label>Работа-образец<Select aria-label="Работа-образец" showSearch optionFilterProp="label" value={templateWork || undefined} onChange={setTemplateWork}
            options={works.map(work => ({ value: work.id, label: work.title }))} placeholder="Полный вариант базы, задающий состав" /></label>
          <label>Вариантов на каждый тест<InputNumber aria-label="Вариантов на тест" min={1} max={10} value={variantCount} onChange={setVariantCount} /></label>
          <label>Не повторять задачи последних дней<InputNumber aria-label="Период без повторов" min={0} max={365} value={avoidDays} onChange={setAvoidDays} /></label>
          <div><Checkbox checked={sameDifficulty} onChange={e => setSameDifficulty(e.target.checked)}>Сложность как в образце</Checkbox>
            <Checkbox checked={sameSubtopics} onChange={e => setSameSubtopics(e.target.checked)}>Только подтемы образца</Checkbox></div>
          <Checkbox checked={avoidModels} onChange={e => setAvoidModels(e.target.checked)}>Исключать похожие модели с другими числами</Checkbox>
          <small className="edt-muted">Модель сравнивается по тексту без чисел. При нехватке разных условий пакет не сохранится.</small>
          {mixed && <Suspense fallback={<Spin />}><DailyGeneratorConfig work={templateWork} config={generatorConfig} onChange={setGeneratorConfig} /></Suspense>}
          <p className="edt-muted">Задачи подбираются из банка без повторов внутри пакета. Учитываются недавние черновики и выдачи класса, включая прошлый учебный год. При нехватке подходящих задач пакет не сохраняется.</p>
        </div>}
      </>}
      {!editId && <label>Понедельник недели <DatePicker aria-label="Понедельник недели" value={monday ? dailyMoscow(`${monday}T00:00:00+03:00`) : null} allowClear={false} format="DD.MM.YYYY"
        disabledDate={day => day.day() !== 1} onChange={day => { if (!day) return; const value = day.format('YYYY-MM-DD'); setMonday(value);
          const shift = dailyMoscow(`${value}T00:00:00+03:00`).diff(dailyMoscow(`${monday}T00:00:00+03:00`), 'day');
          setDrafts(prev => prev.map(item => ({ ...item, opens_at: pickerIso(dailyMoscow(item.opens_at).add(shift, 'day')),
            deadline: pickerIso(dailyMoscow(item.deadline).add(shift, 'day')), title: `ЕДТ · ${dailyMoscow(item.opens_at).add(shift, 'day').format('DD.MM')}` }))); }} /></label>}
      <p>{editId ? 'Здесь можно изменить название, даты и получателей. Задания теста открываются отдельно кнопкой «Редактировать варианты» в расписании.' : editorMode && series?.exam_type === 'base' ? 'Сначала создайте даты недели. Затем соберите, проверьте и сохраните варианты каждого дня перед публикацией.' : generate ? 'Образец задаёт номера ЕГЭ и ограничения. После подбора просмотрите все варианты и опубликуйте тесты.' : 'Выберите сохранённую работу для каждого дня. После сохранения просмотрите варианты и опубликуйте тесты.'}</p>
      {drafts?.map((item, i) => <div className="edt-draft" key={item.id}>
        {!editId && <div className="edt-draft-heading"><b>Тест {i + 1}</b><Button size="small" danger disabled={busy || drafts.length === 1}
          onClick={() => setDrafts(prev => prev.filter(old => old.id !== item.id))}>Убрать из недели</Button></div>}
        <DraftFields item={item} works={works} students={students} showWork={(!!editId && !!item.work) || (!editId && !generate)}
          onChange={next => setDrafts(prev => prev.map((old, index) => index === i ? next : old))} />
      </div>)}
      {!editId && drafts && <>
        <Button icon={<PlusOutlined aria-hidden="true" />} disabled={busy || drafts.length >= (generate && !(editorMode && series?.exam_type === 'base') ? 6 : 12)} onClick={() => setDrafts(prev => {
          const last = [...prev].sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at)).at(-1);
          const opens = dailyMoscow(last.opens_at).add(1, 'day');
          return [...prev, { id: dailyRecordId(), title: `ЕДТ · ${opens.format('DD.MM')}`, opens_at: pickerIso(opens),
            deadline: pickerIso(dailyMoscow(last.deadline).add(1, 'day')), strict_deadline: false, recipients: null }];
        })}>Добавить тест</Button>
        <p className="edt-muted">Обычно — три теста. Для дополнительной практики добавьте тест и выберите нужных учеников; для меньшей нагрузки исключите ученика из отдельных тестов.</p>
      </>}
      {drafts && <div className="edt-load-summary"><b>Нагрузка после сохранения</b><p className="edt-muted">Число действующих назначений и черновиков в датах пакета, включая эту подготовку. Освобождения и отмены исключены.</p>
        {students.map(student => {
          const days = drafts.map(item => dailyMoscow(item.opens_at).format('YYYY-MM-DD')).sort();
          const from = days[0], to = days.at(-1);
          const existing = data.tests.filter(test => !drafts.some(item => item.id === test.id) && test.state !== 'cancelled'
            && dailyMoscow(test.opens_at).format('YYYY-MM-DD') >= from && dailyMoscow(test.opens_at).format('YYYY-MM-DD') <= to
            && (test.state === 'draft' ? test.recipients == null || test.recipients.includes(student.id)
              : data.assignments.some(a => a.test === test.id && a.student === student.id && !a.exempt))).length;
          const count = existing + drafts.filter(item => item.recipients == null || item.recipients.includes(student.id)).length;
          return <Tag key={student.id}>{student.name}: {count}</Tag>;
        })}
      </div>}
    </Modal>
    <Modal open={!!addTest} title={`Добавить учеников · ${addTest?.title || ''}`} onCancel={() => !busy && setAddTest(null)} confirmLoading={busy}
      okText="Назначить тест" okButtonProps={{ disabled: !addStudents.length }} onOk={() => mutate('add_participants', {
        id: addTest.id, students: addStudents, deadline: addDeadline ? pickerIso(addDeadline) : '',
      }, () => setAddTest(null))}>
      <p>Уже выданные варианты и ответы сохраняются. Для снятия обязанности используйте освобождение во вкладке «Выполнение».</p>
      <Select aria-label="Добавляемые ученики" mode="multiple" showSearch optionFilterProp="label" style={{ width: '100%' }} value={addStudents} onChange={setAddStudents}
        placeholder="Выберите учеников без назначения" options={students.filter(student => !data.assignments.some(a => a.test === addTest?.id && a.student === student.id))
          .map(student => ({ value: student.id, label: student.name }))} />
      <p>Индивидуальный срок, МСК (необязательно)</p>
      <DatePicker aria-label="Срок для добавляемых учеников" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" value={addDeadline} onChange={setAddDeadline} />
      <p className="edt-muted">Без изменения: {dailyDate(addTest?.deadline)}. {addTest?.intake_closed ? 'Приём закрыт — откройте его отдельно.' : 'Для теста с прошедшим сроком задайте новый срок при необходимости.'}</p>
    </Modal>
    <Modal open={!!preview} title={preview?.test?.title || 'Варианты теста'} width={900} onCancel={() => setPreview(null)} footer={<Space>{canEdit && series?.exam_type === 'base' && preview?.test?.state === 'draft' && <Button type="primary" disabled={busy} onClick={() => openEditor(preview.test.id)}>Редактировать варианты</Button>}<Button onClick={() => setPreview(null)}>Закрыть</Button></Space>}>
      {preview?.snapshot?.generation && <Alert type="info" showIcon message={`Подобрано из банка: ${preview.snapshot.variants.length} вариантов, без повторов за ${preview.snapshot.generation.report.avoided_days} дней`}
        description={`Работа-образец: ${preview.snapshot.source_title}. Для выдачи подготовлен отдельный тест с подобранными заданиями. Проверьте задания и ответы перед публикацией.`} />}
      {!previewLoading && preview?.snapshot?.variants?.length === 0 && <Alert type="info" message="Вариант ещё не собран" description="Нажмите «Редактировать варианты», чтобы подобрать и проверить задачи этого дня." />}
      {previewLoading ? <Spin /> : <Tabs items={(preview?.snapshot?.variants || []).map(variant => ({ key: String(variant.number), label: `Вариант ${variant.number}`,
        children: variant.tasks.map(task => <div className="edt-task" key={task.key}><b>№{task.number}</b><MathRenderer text={dailyMediaMarkdown(task.statement_md, preview?.file_token)} />
          {task.show_image && task.image && <img className="edt-task-image" src={dailyFileUrl(task.image, preview?.file_token)} alt="Чертёж к задаче" />}
          <p className="edt-muted">Ответ: {task.answer}</p></div>) }))} />}
    </Modal>
    <Modal open={!!review} title={review?.assignment?.student_name || 'Назначение'} width={850} onCancel={() => setReview(null)} footer={null}>
      {reviewLoading ? <Spin /> : review?.tasks && <>
        <p>{review.test.title} · вариант {review.assignment.variant} · <Status test={review.test} assignment={review.assignment} now={serverNow} /></p>
        <p>Срок: {dailyDate(review.assignment.deadline || review.test.deadline)} · Сдача: {dailyDate(review.assignment.submitted_at)}</p>
        {canEdit && <Form form={participantForm} layout="vertical" onFinish={values => mutate('participant', { id: review.assignment.id,
          deadline: values.deadline ? pickerIso(values.deadline) : '', exempt: !!values.exempt, reason: values.reason }, () => setReview(null))}>
          <Space wrap align="start"><Form.Item name="deadline" label="Индивидуальный срок, МСК"><DatePicker showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" /></Form.Item>
            <Form.Item name="exempt" valuePropName="checked" label="Обязательность"><Checkbox>Освобождён</Checkbox></Form.Item></Space>
          <Form.Item name="reason" label="Причина изменения" rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>Сохранить назначение</Button>
        </Form>}
        <DailyCreditTools key={'credit:' + review.assignment.id} review={review} canEdit={canEdit} busy={busy} mutate={(action, body, after) => mutate(action, body, result => { after?.(result); setReview(null); })} />
        <DailyAttemptTools key={'history:' + review.assignment.id} review={review} canEdit={canEdit} busy={busy} mutate={(action, body, after) => mutate(action, body, result => { after?.(result); setReview(null); })} />
        <DailyReviewTools key={review.assignment.id} review={review} canEdit={canEdit} busy={busy} mutate={(action, body, after) => mutate(action, body, result => { after?.(result); setReview(null); })} />
        <Table rowKey="key" pagination={false} dataSource={review.tasks} columns={[
          { title: '№', dataIndex: 'number', width: 50 },
          { title: 'Условие', dataIndex: 'statement_md', render: text => <MathRenderer text={dailyMediaMarkdown(text, review.file_token)} /> },
          { title: 'Ответ ученика', key: 'response', render: (_, task) => review.assignment.responses[task.key] || '—' },
          { title: 'Верный ответ', dataIndex: 'answer' },
          { title: 'Балл', key: 'score', render: (_, task) => review.assignment.results?.find(result => result.key === task.key)?.score ?? '—' },
        ]} />
      </>}
    </Modal>
  </div>;
}
