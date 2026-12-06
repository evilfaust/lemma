import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, DatePicker, Drawer, Space, Spin, Tabs, Tag, theme } from 'antd';
import { CalendarOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { EmptyState, WorkspacePageHeader } from '../ui';
import { dailyError, dailyMoscow, dailySummary } from '../../../utils/dailyTests';
import DailySeriesTools from './DailySeriesTools';
import DailySeriesContext from './DailySeriesContext';
import DailySeriesCreateModal from './DailySeriesCreateModal';
import DailyScheduleTab from './DailyScheduleTab';
import DailyProgressTab, { awaitingReview } from './DailyProgressTab';
import DailyAnalyticsTab from './DailyAnalyticsTab';
import DailyPreviewModal from './DailyPreviewModal';
import DailyAssignmentModal from './DailyAssignmentModal';
import DailyAddParticipantsModal from './DailyAddParticipantsModal';
import DailySavedWeek from './DailySavedWeek';
import './dailyTests.css';

const DailyTestVariantEditor = lazy(() => import('./DailyTestVariantEditor'));
const DailyWeekBuilder = lazy(() => import('./DailyWeekBuilder'));
const DailyWeekReview = lazy(() => import('./DailyWeekReview'));
const DailySaveWorkModal = lazy(() => import('./DailySaveWorkModal'));

const dayOf = value => dailyMoscow(value).format('YYYY-MM-DD');

/**
 * «Домашние тесты» (ЕДТ): серия класса и три вкладки — Неделя (расписание,
 * «Собрать неделю»), Выполнение (на проверку, ученики × тесты), Аналитика
 * (результаты, покрытие подтем). Части — в соседних файлах; здесь данные,
 * запись (mutate) и какое окно открыто.
 */
export default function DailyTestsPage() {
  const { canEdit } = useAuth();
  const { token } = theme.useToken();
  const { message, modal } = App.useApp();
  const [data, setData] = useState({ series: [], tests: [], assignments: [], students: [] });
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('series') || '');
  const [groups, setGroups] = useState([]), [works, setWorks] = useState([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [period, setPeriod] = useState(null), [selectedRows, setSelectedRows] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [savedWeek, setSavedWeek] = useState(null); // { editTest? } — «Из сохранённой работы» / «Даты и получатели»
  const [builderOpen, setBuilderOpen] = useState(false), [reviewIds, setReviewIds] = useState(null);
  const [editor, setEditor] = useState(null), [editorSaving, setEditorSaving] = useState(false);
  const [preview, setPreview] = useState(null), [previewLoading, setPreviewLoading] = useState(false);
  const [review, setReview] = useState(null), [reviewLoading, setReviewLoading] = useState(false);
  const [addTest, setAddTest] = useState(null);
  const [saveWorkTest, setSaveWorkTest] = useState(null);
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
    try { setReview(await api.getDailyTestReview(assignment.id)); }
    catch (err) { setReview(null); message.error(dailyError(err)); }
    finally { setReviewLoading(false); }
  };
  // Ссылка ?assignment=<id> (из зачёта, уведомления) открывает окно назначения один раз.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('assignment');
    const found = id && !review && data.assignments.find(a => a.id === id);
    if (!found) return;
    const url = new URL(window.location.href); url.searchParams.delete('assignment');
    window.history.replaceState(null, '', url.pathname + url.search);
    showReview(found);
  }, [data.assignments]);

  const serverNow = now + (data.clock_offset || 0);
  const visibleTests = data.tests.filter(test => !period || (dayOf(test.opens_at) >= period[0].format('YYYY-MM-DD') && dayOf(test.opens_at) <= period[1].format('YYYY-MM-DD')));
  const stats = dailySummary(visibleTests, data.assignments, serverNow);
  const pending = awaitingReview(data.assignments).length;
  const canPrepare = series && series.state !== 'archived' && canEdit;
  const disabled = busy || loading || !!error;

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
        <DailySeriesContext allSeries={data.series} series={series} selected={selected} showArchived={showArchived} onShowArchived={setShowArchived}
          canEdit={canEdit} busy={busy} loading={loading} show={show} mutate={mutate}
          onSelect={value => { setSelected(value); setSelectedRows([]); setSavedWeek(null); setAddTest(null); }} />
        {loading ? <Spin /> : error ? null : !series ? <EmptyState title="Создайте серию для класса" description="Создайте серию для класса и нажмите «Собрать неделю»: Lemma подберёт три теста по выбранным номерам и подтемам." /> : <>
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
                {canPrepare && series.exam_type === 'base' && <>
                  <Button disabled={disabled} onClick={() => setSavedWeek({})}>Из сохранённой работы</Button>
                  <Button type="primary" icon={<CalendarOutlined aria-hidden="true" />} disabled={disabled} onClick={() => setBuilderOpen(true)}>Собрать неделю</Button>
                </>}
                {canPrepare && series.exam_type !== 'base' && <Button type="primary" icon={<CalendarOutlined aria-hidden="true" />} disabled={disabled} onClick={() => setSavedWeek({})}>Подготовить неделю</Button>}
              </div>
            </div>
          </>} items={[
            { key: 'week', label: 'Неделя', children: <DailyScheduleTab series={series} tests={visibleTests} totalTests={data.tests.length} assignments={data.assignments}
              now={serverNow} canEdit={canEdit} busy={busy} selectedRows={selectedRows} onSelectRows={setSelectedRows} mutate={mutate}
              onPreview={showPreview} onReview={setReviewIds} onEditor={openEditor} onDates={test => setSavedWeek({ editTest: test })} onAddParticipants={setAddTest} onSaveWork={setSaveWorkTest} /> },
            { key: 'progress', label: <span>Выполнение{pending > 0 && <>{' '}<Tag color="purple" className="edt-tab-badge">на проверку: {pending}</Tag></>}</span>,
              children: <DailyProgressTab tests={visibleTests} allTests={data.tests} students={students} assignments={data.assignments} now={serverNow} onReview={showReview} /> },
            { key: 'analytics', label: 'Аналитика', children: <DailyAnalyticsTab seriesId={series.id} period={period} refreshKey={data.server_now}
              onOpenAssignment={id => { const assignment = data.assignments.find(row => row.id === id); if (assignment) showReview(assignment); }} /> },
          ]} />
        </>}
      </>}
    </DailySeriesTools>
    <DailySeriesCreateModal open={seriesOpen} groups={groups} busy={busy} mutate={mutate} onClose={() => setSeriesOpen(false)}
      onCreated={id => { setSeriesOpen(false); setSelected(id); }} />
    <Drawer title={editor?.test.title || 'Редактор варианта ЕДТ'} open={!!editor} onClose={closeEditor} closable={!editorSaving} width="100%" destroyOnClose maskClosable={false} keyboard={false}>
      {editor && <Suspense fallback={<Spin />}><DailyTestVariantEditor key={editor.test.id} data={editor} onSavingChange={setEditorSaving} onSaved={() => { setEditor(null); load(); }} /></Suspense>}
    </Drawer>
    {savedWeek && series && <DailySavedWeek key={savedWeek.editTest?.id || 'week'} series={series} editTest={savedWeek.editTest} students={students} works={works}
      tests={data.tests} assignments={data.assignments} busy={busy} mutate={mutate} onClose={() => setSavedWeek(null)} />}
    {builderOpen && series && <Suspense fallback={null}><DailyWeekBuilder series={series} students={students}
      onCancel={() => setBuilderOpen(false)} onBuilt={tests => { setBuilderOpen(false); setReviewIds(tests.map(test => test.id)); load(); }} /></Suspense>}
    {reviewIds && <Suspense fallback={null}><DailyWeekReview key={reviewIds.join(',')} testIds={reviewIds} canEdit={canEdit}
      onOpenEditor={id => { setReviewIds(null); openEditor(id); }}
      onPublished={() => { setReviewIds(null); load(); }} onClose={() => { setReviewIds(null); load(); }} /></Suspense>}
    {saveWorkTest && <Suspense fallback={null}><DailySaveWorkModal key={saveWorkTest.id} test={saveWorkTest} onClose={() => setSaveWorkTest(null)} /></Suspense>}
    {addTest && <DailyAddParticipantsModal key={addTest.id} test={addTest} students={students} assignments={data.assignments} busy={busy} mutate={mutate} onClose={() => setAddTest(null)} />}
    <DailyPreviewModal preview={preview} loading={previewLoading} canEdit={canEdit} editable={series?.exam_type === 'base'} busy={busy} onEdit={openEditor} onClose={() => setPreview(null)} />
    {review && <DailyAssignmentModal key={review.assignment?.id} review={review} loading={reviewLoading} now={serverNow} canEdit={canEdit} busy={busy}
      mutate={mutate} onClose={() => setReview(null)} />}
  </div>;
}
