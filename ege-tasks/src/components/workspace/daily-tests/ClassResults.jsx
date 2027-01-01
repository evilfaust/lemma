import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Modal, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import useIsMobile from '../../../hooks/useIsMobile';
import EditorMenu from '../../work-editor/EditorMenu';
import { dailyError, dailyRecordId } from '../../../utils/dailyTests';
import { acceptBody, awaitingRows, buildDailyResults, hasRecent, periodTests } from '../../../utils/dailyResults';
import { momentText } from '../../../utils/dailyDesk';
import DailySeriesTools from './DailySeriesTools';
import DailyAssignmentModal from './DailyAssignmentModal';
import DailyCoverage from './DailyCoverage';
import AllTests from './results/AllTests';
import OneTest from './results/OneTest';
import Panels from './results/Panels';
import TestStrip from './results/TestStrip';
import { Seg } from './results/parts';
import './dailyTests.css';
import './results/dailyResults.css';

const PERIODS = [['recent', 'Последние 3'], ['all', 'С начала года']];
const DRAFT = { retake: 'Пересдача готова черновиком: проверьте и опубликуйте её в списке тестов', practice: 'Работа над ошибками готова черновиком: проверьте и опубликуйте её в списке тестов' };

/** Результаты одного класса: лента тестов, таблицы «по номерам» и «по тестам», ответы одного теста. */
export default function ClassResults({ seriesId, assignmentId, classes, canEdit, now, onSwitch, onAssignmentShown, onSettings, onBack }) {
  const { message } = App.useApp();
  const narrow = useIsMobile();
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState('all'), [scope, setScope] = useState(''), [view, setView] = useState('number'), [sort, setSort] = useState('name');
  const [panel, setPanel] = useState(null), [coverage, setCoverage] = useState(false);
  const [review, setReview] = useState(null), [reviewLoading, setReviewLoading] = useState(false);
  const turn = useRef(0), reviewTurn = useRef(0), accepting = useRef(false);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try { const result = await api.getDailyTestResults(seriesId); if (mine === turn.current) { setData(result); setError(''); } } catch (err) { if (mine === turn.current) setError(dailyError(err)); }
  }, [seriesId]);
  useEffect(() => {
    setData(null); setError(''); setPeriod('all'); setScope(''); setPanel(null); setReview(null); setCoverage(false); load();
    return () => { turn.current += 1; reviewTurn.current += 1; };
  }, [load]);

  const mutate = async (action, body, after) => {
    setBusy(true);
    try { const result = await api.manageDailyTests(action, body); after?.(result); await load(); message.success(DRAFT[action] || 'Сохранено'); } catch (err) { message.error(dailyError(err)); } finally { setBusy(false); }
  };
  const showReview = useCallback(async (assignment, start = null) => {
    const mine = ++reviewTurn.current;
    setReviewLoading(true); setReview({ assignment, start });
    try { const result = await api.getDailyTestReview(assignment.id); if (mine === reviewTurn.current) setReview({ ...result, start }); }
    catch (err) { if (mine === reviewTurn.current) { setReview(null); message.error(dailyError(err)); } } finally { if (mine === reviewTurn.current) setReviewLoading(false); }
  }, [message]);
  const closeReview = () => { reviewTurn.current += 1; setReview(null); };
  /** «Засчитать»: ученики по очереди — у каждого своя ревизия; сбой одного не отменяет остальных. */
  const accept = async (rows, number) => {
    if (accepting.current) return;
    accepting.current = true; setBusy(true);
    const failed = [];
    for (const row of rows) {
      try { await api.manageDailyTests('edit_answers', acceptBody(row, number, dailyRecordId())); } catch (err) { failed.push([row.student.name, dailyError(err)]); }
    }
    await load();
    if (!failed.length) message.success('Засчитано, баллы пересчитаны');
    else message.error(`Не засчитано: ${failed.map(([student]) => student).join(', ')}. ${failed[0][1]}`);
    accepting.current = false; setBusy(false);
  };
  // Ссылка из зачёта или журнала открывает работу ученика один раз.
  useEffect(() => {
    if (!assignmentId || !data) return;
    const found = data.assignments.find(item => item.id === assignmentId);
    onAssignmentShown();
    if (found) showReview(found); else message.warning('Эта работа ученика не нашлась');
  }, [assignmentId, data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Минуты хватает: «сейчас» меняет только состояния «идёт» и «не сдан».
  const minute = Math.floor(now / 60000);
  const model = useMemo(() => (data ? buildDailyResults(data, Math.max(minute * 60000, Date.parse(data.server_now) || 0)) : null), [data, minute]);
  const series = data?.series;
  const listed = classes.flatMap(group => (group.series || []).map(item => ({ id: item.id, name: `${group.name}${group.open || !group.year ? '' : `, ${group.year}`}` })));
  const name = listed.find(item => item.id === seriesId)?.name || series?.group_name || 'класс';
  const shown = model ? periodTests(model.tests, period) : [], strip = model ? (period === 'recent' ? shown : model.tests) : [];
  const test = strip.find(item => item.id === scope) || null, waiting = model ? awaitingRows(model) : [];

  return <div className="hw-results dr">
    <button type="button" className="hw-back" onClick={onBack}>‹ Домашние тесты</button>
    <DailySeriesTools series={series} canEdit={canEdit} busy={busy} mutate={mutate}>{({ show }) => <>
      <header className="dr-head"><h1 className="hw-h1">Результаты: {name}</h1>
        {series && <EditorMenu label="Ещё о результатах" button="Ещё" className="hw-swap" items={[
          { label: 'Все работы класса с баллами', run: () => show('results') },
          { label: 'Какие подтемы уже были', run: () => setCoverage(true) },
          { label: 'Проверить прежние попытки', run: () => show('history') },
          canEdit && 'line', canEdit && { label: 'Настройки домашних тестов', run: () => onSettings(series.group) },
        ]} />}</header>
      {(listed.length > 1 || (model && hasRecent(model.tests))) && <div className="dr-filters">
        {listed.length > 1 && <div className="hw-filter" role="group" aria-label="Класс">{listed.map(item => <button type="button" key={item.id} aria-pressed={item.id === seriesId} onClick={() => onSwitch(item.id)}>{item.name}</button>)}</div>}
        {model && hasRecent(model.tests) && <Seg label="Период" value={period} onChange={setPeriod} options={PERIODS} />}
      </div>}
      {error && <Alert type="error" showIcon className="hw-alert" message={data ? 'Не удалось обновить: показано то, что загрузилось раньше' : 'Не удалось загрузить результаты'} description={error} action={<Button onClick={load}>Повторить</Button>} />}
      {!data ? !error && <div className="hw-wait"><Spin /></div> : <>
        {waiting.length > 0 && <div className="dr-wait"><span>Ждут проверки: {waiting.slice(0, 5).map(item => `${item.name} (${item.where})`).join(', ')}{waiting.length > 5 && ` и ещё ${waiting.length - 5}`}</span>
          {canEdit && <Button onClick={() => showReview(waiting[0].assignment, { tab: waiting[0].assignment.needs_review ? 'attempts' : 'answers' })}>Проверить</Button>}</div>}
        {!model.tests.length ? <div className="hw-empty is-row"><b>{model.next ? `Первый тест откроется ${momentText(model.next.opens_at)}` : 'Этому классу тесты ещё не выдавали'}</b><Button onClick={onBack}>К списку тестов</Button></div> : <>
          <TestStrip tests={strip} period={shown} scope={test?.id || ''} onScope={setScope} />
          {test ? <OneTest model={model} test={test} sort={sort} onSort={setSort} narrow={narrow} open={setPanel} />
            : <AllTests model={model} tests={shown} view={view} onView={setView} sort={sort} onSort={setSort} narrow={narrow} open={setPanel} onScope={setScope} />}
        </>}
      </>}
    </>}</DailySeriesTools>
    {model && <Panels panel={panel} model={model} tests={shown} series={series} canEdit={canEdit} busy={busy} narrow={narrow} locked={!!review} open={setPanel} onClose={() => setPanel(null)}
      onScope={setScope} review={showReview} onAccept={accept} />}
    {coverage && series && <Modal open title="Какие подтемы уже были" width={820} footer={null} onCancel={() => setCoverage(false)}><DailyCoverage seriesId={series.id} refreshKey={data.server_now} /></Modal>}
    {review && <DailyAssignmentModal key={review.assignment?.id} review={review} start={review.start} loading={reviewLoading} now={now} canEdit={canEdit} busy={busy} mutate={mutate} onClose={closeReview} />}
  </div>;
}
