import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, App, Button, Skeleton, Spin } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { WorkspacePageHeader } from '../ui';
import { dailyError } from '../../../utils/dailyTests';
import { addDays, at, dayKey, deskRows } from '../../../utils/dailyDesk';
import DeskList from './DeskList';
import '../../work-editor/workEditor.css';
import './desk.css';

const NewTest = lazy(() => import('./NewTest'));
const TestReview = lazy(() => import('./TestReview'));
const ClassResults = lazy(() => import('./ClassResults'));
const TestEditor = lazy(() => import('./TestEditor'));
const DeskDates = lazy(() => import('./DeskDates'));
const DeskSettings = lazy(() => import('./DeskSettings'));
const RemoveTest = lazy(() => import('./RemoveTest'));
const DailyAddParticipantsModal = lazy(() => import('./DailyAddParticipantsModal'));
const DailySaveWorkModal = lazy(() => import('./DailySaveWorkModal'));

const wait = <div className="hw-wait"><Spin /></div>;
const NO_EVENTS = { events: [], failed: false };

/**
 * «Домашние тесты»: список всех тестов учителя и работа с ними.
 * Экран выбирает адрес, поэтому «Назад» браузера возвращает к списку:
 *   ?new · ?test=<id,…>[&look] · ?edit=<id> · ?series=<id>[&assignment=<id>]
 * Один тест нескольких классов — по записи на класс с общим `pack`.
 */
export default function DailyTestsPage() {
  const { canEdit: roleCanEdit } = useAuth();
  const { message, modal } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [overview, setOverview] = useState(null), [error, setError] = useState('');
  const [calendar, setCalendar] = useState(null);
  const [tick, setTick] = useState(Date.now());
  const [busy, setBusy] = useState(false), busyRef = useRef(false);
  const [group, setGroup] = useState('');
  const [dialog, setDialog] = useState(null); // { name, row }
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const result = await api.getDailyTestsOverview();
      if (mine === turn.current) { setOverview({ ...result, offset: Date.parse(result.server_now) - Date.now() || 0 }); setTick(Date.now()); setError(''); }
      return true;
    } catch (err) { if (mine === turn.current) setError(dailyError(err)); return false; }
  }, []);
  useEffect(() => {
    let alive = true;
    const today = dayKey(Date.now());
    // Каникулы нужны только датам: сбой календаря страницу не останавливает.
    api.getSchoolEvents({ from: today, to: addDays(today, 365), strict: true })
      .then(events => { if (alive) setCalendar({ events: events || [], failed: false }); }).catch(() => { if (alive) setCalendar({ events: [], failed: true }); });
    const timer = setInterval(() => setTick(Date.now()), 30000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  const view = params.has('new') ? 'new' : params.get('edit') ? 'edit' : params.get('test') ? 'test' : params.get('series') ? 'results' : 'list';
  const go = useCallback((next, options) => { setParams(next, options); window.scrollTo({ top: 0 }); }, [setParams]);
  const toList = () => go({});
  // Каждый экран открываем по свежим данным: их могли поменять редактор или коллега.
  useEffect(() => { load(); }, [view, load]);

  const now = tick + (overview?.offset || 0);
  const canEdit = roleCanEdit && overview?.can_edit !== false;
  const rows = useMemo(() => (overview ? deskRows(overview, now) : []), [overview, now]);

  /** Действие на сервере; null — не получилось (причина уже показана). */
  const run = useCallback(async (action, body, { done = 'Сохранено', quiet = false } = {}) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(true);
    try {
      const result = await api.manageDailyTests(action, body);
      await load();
      if (!quiet) message.success(done);
      return result;
    } catch (err) { message.error(dailyError(err)); load(); return null; } finally { busyRef.current = false; setBusy(false); }
  }, [load, message]);

  const act = (name, row) => {
    if (name === 'new') return go({ new: '1' });
    if (name === 'open') return go({ test: row.ids[0] });
    if (name === 'look') return go({ test: row.ids[0], look: '1' });
    if (name === 'editor') return go({ edit: row.ids[0] });
    if (name === 'results') return go({ series: (row.classes.find(item => item.id === group) || row.classes[0]).test.series });
    if (name === 'intake') return run('pack_intake', { ids: row.ids, closed: !row.intake_closed }, { done: row.intake_closed ? 'Приём открыт' : 'Приём закрыт' });
    if (name === 'withdraw') return run('pack_withdraw', { ids: row.ids }, { done: 'Тест снова в черновиках' });
    if (name === 'removeAll' || (name === 'remove' && row.state !== 'published')) {
      const list = name === 'removeAll' ? row : [row], drafts = list.every(item => item.state === 'draft');
      return modal.confirm({ title: list.length > 1 ? `Удалить черновики: ${list.length}?` : `Удалить «${list[0].title}»?`, okText: 'Удалить', okButtonProps: { danger: true }, cancelText: 'Не удалять',
        content: drafts ? 'Ученики их не видели. Задачи банка останутся.' : 'Вместе с ответами и результатами. Вернуть нельзя.',
        onOk: async () => { if (await run('delete', { ids: list.flatMap(item => item.ids), confirmed: true }, { done: list.length > 1 ? 'Черновики удалены' : 'Удалено' }) && view !== 'list') toList(); } });
    }
    return setDialog({ name, row });
  };

  const publish = async list => {
    const soon = list.every(row => Date.parse(row.opens_at) > now);
    const text = list.length > 1 ? (soon ? 'Тесты опубликованы и откроются сами' : 'Тесты опубликованы') : soon ? 'Тест опубликован и откроется сам' : 'Тест опубликован, ученики уже могут решать';
    if (await run('publish', { ids: list.flatMap(row => row.ids) }, { done: text })) toList();
  };
  const built = async (tests, { editor } = {}) => {
    const ids = [...new Map(tests.map(test => [test.pack || test.id, test.id])).values()];
    await load();
    go(editor && ids.length === 1 ? { edit: ids[0] } : { test: ids.join(',') }, { replace: true });
  };
  const saveDialog = async (action, body) => {
    const done = action === 'delete' ? 'Тест удалён' : action === 'pack_cancel' ? 'Тест отменён' : action === 'pack_copy' ? 'Черновик готов: проверьте и опубликуйте' : action === 'add_participants' ? 'Тест выдан' : 'Сохранено';
    const result = await run(action, body, { done });
    if (!result) return;
    setDialog(null);
    if (action === 'pack_copy') go({ test: result.tests[0].id });
    if (action === 'delete' && view === 'test') toList();
  };

  const wanted = (params.get('test') || '').split(',').filter(Boolean);
  const chosen = wanted.map(id => rows.find(row => row.ids.includes(id))).filter((row, index, list) => row && list.indexOf(row) === index);
  const dialogRow = dialog?.row && (rows.find(row => row.ids.includes(dialog.row.ids[0])) || dialog.row);

  let content;
  if (view === 'results') {
    content = <ClassResults seriesId={params.get('series')} assignmentId={params.get('assignment') || ''} classes={overview?.classes || []} canEdit={canEdit} now={now}
      onSwitch={id => go({ series: id }, { replace: true })} onAssignmentShown={() => setParams({ series: params.get('series') }, { replace: true })}
      onSettings={id => setDialog({ name: 'settings', group: id })} onBack={toList} />;
  } else if (!overview) {
    content = error ? null : <Skeleton active paragraph={{ rows: 6 }} />;
  } else if (view === 'new' && canEdit) {
    content = calendar ? <NewTest overview={overview} calendar={calendar} now={now} first={params.get('class') || ''} onBuilt={built} onBack={toList} /> : wait;
  } else if (view === 'edit' && canEdit) {
    content = <TestEditor testId={params.get('edit')} onDone={() => go({ test: params.get('edit') }, { replace: true })} />;
  } else if (view === 'test') {
    content = chosen.length ? <TestReview key={wanted.join()} rows={chosen} look={params.has('look')} now={now} canEdit={canEdit} busy={busy} act={act} onPublish={publish} onBack={toList}
      onLook={look => setParams({ test: wanted.join(), ...(look ? { look: '1' } : {}) }, { replace: true })} />
      : <div className="hw-empty is-row"><b>Этого теста уже нет: его удалили или он принадлежит другому учителю</b><Button onClick={toList}>К списку тестов</Button></div>;
  } else {
    content = <div className="hw-list">
      <WorkspacePageHeader title="Домашние тесты" icon={<CalendarOutlined aria-hidden="true" />} extra={canEdit && <>
        <Button onClick={() => setDialog({ name: 'settings', group })}>Настройки</Button>
        <Button type="primary" onClick={() => go({ new: '1', ...(group ? { class: group } : {}) })}>Новый тест</Button></>} />
      <DeskList rows={rows} classes={overview.classes} group={group} onGroup={setGroup} now={now} canEdit={canEdit} busy={busy}
        act={(name, row) => (name === 'new' ? go({ new: '1', ...(group ? { class: group } : {}) }) : act(name, row))} />
    </div>;
  }

  return <div className="hw">
    {error && view !== 'results' && <Alert type="error" showIcon className="hw-alert" message={overview ? 'Не удалось обновить: показано то, что загрузилось раньше' : 'Не удалось загрузить домашние тесты'}
      description={error} action={<Button onClick={load}>Повторить</Button>} />}
    <Suspense fallback={wait}>{content}</Suspense>
    <Suspense fallback={null}>
      {dialogRow && ['dates', 'copy'].includes(dialog.name) && calendar !== null && <DeskDates key={`${dialog.name}-${dialogRow.key}`} row={dialogRow} copy={dialog.name === 'copy'} overview={overview} calendar={calendar || NO_EVENTS}
        now={now} busy={busy} onSave={saveDialog} onClose={() => setDialog(null)} />}
      {dialogRow && dialog.name === 'students' && <DailyAddParticipantsModal row={dialogRow} now={now} busy={busy} onSave={saveDialog} onClose={() => setDialog(null)} />}
      {dialogRow && dialog.name === 'remove' && <RemoveTest row={dialogRow} busy={busy} onSave={saveDialog} onClose={() => setDialog(null)} />}
      {dialogRow && dialog.name === 'save' && <DailySaveWorkModal test={{ id: dialogRow.ids[0], title: dialogRow.title }} onClose={() => setDialog(null)} />}
      {dialog?.name === 'settings' && overview && <DeskSettings classes={overview.classes} first={dialog.group} busy={busy} run={run} onClose={saved => { setDialog(null); if (saved) message.success('Настройки сохранены'); }} />}
    </Suspense>
  </div>;
}
