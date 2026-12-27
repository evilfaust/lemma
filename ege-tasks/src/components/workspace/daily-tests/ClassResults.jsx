import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, DatePicker, Spin, Tabs, Tag } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import EditorMenu from '../../work-editor/EditorMenu';
import { dailyError, dailyMoscow, dailySummary } from '../../../utils/dailyTests';
import { shownTitle } from '../../../utils/dailyDesk';
import DailySeriesTools from './DailySeriesTools';
import DailyProgressTab, { awaitingReview } from './DailyProgressTab';
import DailyAnalyticsTab from './DailyAnalyticsTab';
import DailyAssignmentModal from './DailyAssignmentModal';
import './dailyTests.css';

/** Тесты по датам, с названиями, как в списке. */
const named = tests => [...tests].sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at)).map(test => ({ ...test, title: shownTitle(test) }));
const dayOf = value => dailyMoscow(value).format('YYYY-MM-DD');

/** Результаты одного класса: кто сдал, что проверить, где теряют баллы. */
export default function ClassResults({ seriesId, assignmentId, classes, canEdit, now, onSwitch, onAssignmentShown, onSettings, onBack }) {
  const { message } = App.useApp();
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState(null);
  const [review, setReview] = useState(null), [reviewLoading, setReviewLoading] = useState(false);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try { const result = await api.getDailyTests(seriesId); if (mine === turn.current) { setData({ ...result, tests: named(result.tests) }); setError(''); } } catch (err) { if (mine === turn.current) setError(dailyError(err)); }
  }, [seriesId]);
  useEffect(() => { setData(null); setPeriod(null); setReview(null); load(); return () => { turn.current += 1; }; }, [load]);

  const mutate = async (action, body, after) => {
    setBusy(true);
    try { const result = await api.manageDailyTests(action, body); after?.(result); await load(); message.success('Сохранено'); } catch (err) { message.error(dailyError(err)); } finally { setBusy(false); }
  };
  const showReview = useCallback(async assignment => {
    setReviewLoading(true); setReview({ assignment });
    try { setReview(await api.getDailyTestReview(assignment.id)); } catch (err) { setReview(null); message.error(dailyError(err)); } finally { setReviewLoading(false); }
  }, [message]);
  // Ссылка из зачёта или журнала открывает работу ученика один раз.
  useEffect(() => {
    if (!assignmentId || !data) return;
    const found = data.assignments.find(item => item.id === assignmentId);
    onAssignmentShown();
    if (found) showReview(found); else message.warning('Эта работа ученика не нашлась');
  }, [assignmentId, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const series = data?.series.find(item => item.id === seriesId);
  const listed = classes.flatMap(group => (group.series || []).map(item => ({ id: item.id, name: `${group.name}${group.open || !group.year ? '' : `, ${group.year}`}` })));
  const name = listed.find(item => item.id === seriesId)?.name || series?.group_name || 'класс';
  const tests = (data?.tests || []).filter(test => !period || (dayOf(test.opens_at) >= period[0].format('YYYY-MM-DD') && dayOf(test.opens_at) <= period[1].format('YYYY-MM-DD')));
  const stats = data && dailySummary(tests, data.assignments, now), pending = data ? awaitingReview(data.assignments).length : 0;

  return <div className="hw-results">
    <button type="button" className="hw-back" onClick={onBack}>‹ Домашние тесты</button>
    <DailySeriesTools series={series} canEdit={canEdit} busy={busy} mutate={mutate}>{({ show }) => <>
      <header className="hw-head"><h1 className="hw-h1">Результаты: {name}</h1>
        {series && <EditorMenu label="Ещё о результатах" items={[
          { label: 'Все работы класса с баллами', run: () => show('results') },
          { label: 'Проверить прежние попытки', run: () => show('history') },
          canEdit && 'line', canEdit && { label: 'Настройки домашних тестов', run: () => onSettings(series.group) },
        ]} />}</header>
      {listed.length > 1 && <div className="hw-filter" role="group" aria-label="Класс">{listed.map(item => <button type="button" key={item.id} aria-pressed={item.id === seriesId} onClick={() => onSwitch(item.id)}>{item.name}</button>)}</div>}
      {error ? <Alert type="error" showIcon message="Не удалось загрузить результаты" description={error} action={<Button onClick={load}>Повторить</Button>} />
        : !data ? <div className="hw-wait"><Spin /></div> : !series ? <Alert type="warning" showIcon message="Результаты этого класса недоступны" /> : <div className="edt-page edt-page--organized hw-legacy">
          <dl className="edt-summary" aria-label="Итоги">
            <div><dt>Сдано</dt><dd>{stats.submitted} / {stats.required}</dd><small>из открытых работ</small></div>
            <div><dt>Просрочено</dt><dd>{stats.overdue}</dd><small>и не сдано</small></div>
            <div><dt>Вовремя</dt><dd>{stats.due ? `${Math.round(stats.onTime / stats.due * 100)}%` : '—'}</dd><small>среди тестов с истёкшим сроком</small></div>
            <div><dt>Средний результат</dt><dd>{stats.average === null ? '—' : `${stats.average}%`}</dd><small>по сданным работам</small></div>
          </dl>
          <Tabs className="edt-views" tabBarExtraContent={<DatePicker.RangePicker aria-label="Период открытия тестов" value={period} format="DD.MM.YYYY" placeholder={['Открытие с', 'по']} onChange={setPeriod} />} items={[
            { key: 'progress', label: <span>Кто сдал{pending > 0 && <> <Tag color="purple" className="edt-tab-badge">на проверку: {pending}</Tag></>}</span>,
              children: <DailyProgressTab tests={tests} allTests={data.tests} students={data.students} assignments={data.assignments} now={now} onReview={showReview} /> },
            { key: 'analytics', label: 'Ошибки и темы', children: <DailyAnalyticsTab seriesId={series.id} period={period} refreshKey={data.server_now}
              onOpenAssignment={id => { const found = data.assignments.find(item => item.id === id); if (found) showReview(found); }} /> },
          ]} />
        </div>}
    </>}</DailySeriesTools>
    {review && <DailyAssignmentModal key={review.assignment?.id} review={review} loading={reviewLoading} now={now} canEdit={canEdit} busy={busy} mutate={mutate} onClose={() => setReview(null)} />}
  </div>;
}
