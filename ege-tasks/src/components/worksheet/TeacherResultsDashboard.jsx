import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Drawer, Empty, Image, Segmented, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import { useOptionalAuth } from '../../contexts/AuthContext';
import useExpectedStudents from '../../hooks/useExpectedStudents';
import useIsMobile from '../../hooks/useIsMobile';
import useResultTasks from '../../hooks/useResultTasks';
import useWorkResults from '../../hooks/useWorkResults';
import { HEAT_ORDERS, buildHeat, canHeat, fixSelection } from '../../utils/resultsHeat';
import { retakeCandidates } from '../../utils/attemptRetake';
import { attemptTimingText } from '../../utils/attemptTiming';
import { issueRetake } from '../../utils/issueRetake';
import { isFinishedAttempt, studentKey } from '../../utils/resultsExport';
import { hiddenState } from '../../utils/resultsVisibility';
import { plural } from '../../utils/todayDesk';
import { attemptRow, solvedOf, sortRows, toDiscuss, topicOf, variantOf, worstVariant } from '../../utils/workResults';
import AwardsModal from '../results/AwardsModal';
import HermesJob from '../results/HermesJob';
import RemediationDialog from '../results/RemediationDialog';
import ResultsHeader from '../results/ResultsHeader';
import ResultsHeat, { HeatLegend } from '../results/ResultsHeat';
import ResultsMatrix, { MatrixLegend } from '../results/ResultsMatrix';
import { ResultsSummary, ToDiscuss } from '../results/ResultsSummary';
import StudentPanel from '../results/StudentPanel';
import TaskPanel from '../results/TaskPanel';
import ClassRemediationModal from './ClassRemediationModal';
import ResultsExportModal from './ResultsExportModal';
import RetakeModal from './RetakeModal';
import '../results/workResults.css';

const TYPING = 'input, textarea, select, [contenteditable="true"], [role="combobox"]';

function Results({
  sessionIds, sessionLabels, sessionsVersion, onSessionsChange, initialExpandedAttemptId,
  title, extra, showMissing, onRelated,
}) {
  const { message, modal } = App.useApp();
  const auth = useOptionalAuth();
  const canEdit = auth ? auth.canEdit : true;
  const narrow = useIsMobile();
  const data = useWorkResults(sessionIds, sessionsVersion);
  const { attempts, answers, results, sessions, test } = data;
  const conditions = useResultTasks(results);
  const expected = useExpectedStudents({ sessions, attempts, enabled: showMissing });

  const [view, setView] = useState('answers'); // answers | heat
  const [sort, setSort] = useState('name');
  const [heatOrder, setHeatOrder] = useState('easy');
  const [panel, setPanel] = useState(null); // { kind: 'task', position, variant, attemptId? } | { kind: 'student', attemptId }
  const [opened, setOpened] = useState(null);
  const [dialog, setDialog] = useState(null); // export | retake | remediation | class | fix | awards | photo
  const [fix, setFix] = useState(null); // кому и какие задачи отработать — снимок на момент нажатия

  const mappable = canHeat(results);
  const heat = useMemo(() => (view === 'heat' && mappable ? buildHeat(results, heatOrder) : null), [view, mappable, results, heatOrder]);
  const rows = useMemo(() => heat?.rows || sortRows(results.rows, sort), [heat, results.rows, sort]);
  const discuss = useMemo(() => toDiscuss(results), [results]);
  const multi = sessionIds.length > 1;
  const hidden = hiddenState(sessions);

  const openStudent = (attempt) => setPanel({ kind: 'student', attemptId: attempt.id });
  const openTask = (position, row, variant) => setPanel({
    kind: 'task', position, attemptId: row?.id || null, variant: row ? row.variant : variant ?? worstVariant(results, position),
  });
  const close = () => setPanel(null);

  // Открыли результаты ради одной попытки — показываем её сразу.
  useEffect(() => {
    if (!initialExpandedAttemptId || opened === initialExpandedAttemptId || !attempts.some((a) => a.id === initialExpandedAttemptId)) return;
    setOpened(initialExpandedAttemptId);
    setPanel({ kind: 'student', attemptId: initialExpandedAttemptId });
  }, [initialExpandedAttemptId, opened, attempts]);

  // ── Панель ─────────────────────────────────────────────────────────────
  const attempt = panel?.attemptId ? attempts.find((a) => a.id === panel.attemptId) || null : null;
  const row = attempt && isFinishedAttempt(attempt)
    ? results.rows.find((r) => r.id === attempt.id)
      || attemptRow(attempt, answers.get(attempt.id), test.data)
    : null;
  const isTask = panel?.kind === 'task';
  const isStudent = panel?.kind === 'student' && !!attempt;
  const siblings = attempt ? attempts.filter((a) => studentKey(a) === studentKey(attempt))
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
    .map((a, i) => ({ attempt: a, label: isFinishedAttempt(a) ? `Попытка ${i + 1}: ${a.score || 0} из ${a.total || 0}` : `Попытка ${i + 1}: не сдана` })) : [];
  const place = attempt ? rows.findIndex((r) => r.key === studentKey(attempt)) : -1;

  const step = (by) => {
    if (isTask) { // на карте задания идут в её порядке
      const position = heat ? heat.positions[heat.positions.indexOf(panel.position) + by] : panel.position + by;
      return position >= 1 && position <= results.taskCount ? () => openTask(position) : null;
    }
    const next = place < 0 ? null : rows[place + by];
    return next ? () => openStudent(next.attempt) : null;
  };
  const prev = panel && step(-1);
  const next = panel && step(1);

  useEffect(() => {
    if (!panel || dialog) return undefined;
    const onKey = (e) => {
      const go = { ArrowLeft: prev, ArrowRight: next }[e.key];
      if (!go || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest?.(TYPING)) return;
      e.preventDefault();
      go();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Правка ─────────────────────────────────────────────────────────────
  const accept = (list, position) => data.write(async () => {
    let done = 0;
    for (const r of list) {
      try {
        await data.saveCell(r.id, r.cells[position], { correct: true });
        done += 1;
      } catch (err) { console.error('Error accepting answer:', err); }
    }
    if (!done) message.error('Не удалось засчитать ответ');
    else if (done < list.length) message.warning(`Засчитано ${done} из ${list.length}. Остальным не получилось, попробуйте ещё раз`);
    else message.success(done === 1 ? 'Ответ засчитан' : `Ответ засчитан ${done} ${plural(done, 'ученику', 'ученикам', 'ученикам')}`);
  });

  const reject = (r, position) => data.write(async () => {
    try {
      await data.saveCell(r.id, r.cells[position], { correct: false });
      message.info('Зачёт отменён');
    } catch (err) {
      console.error('Error rejecting answer:', err);
      message.error('Не удалось отменить зачёт');
    }
  });

  // → true, если поле правки можно закрыть.
  const edit = (r, position, value) => data.write(async () => {
    try {
      const saved = await data.saveCell(r.id, r.cells[position], { value });
      if (saved) message.success(saved.correct ? 'Ответ исправлен — верно' : 'Ответ исправлен — неверно');
      return true;
    } catch (err) {
      console.error('Error editing answer:', err);
      message.error('Не удалось исправить ответ');
      return false;
    }
  });

  const submitDraft = async (a, content) => {
    const done = await data.write(async () => {
      try {
        const sent = await data.submitDraft(a.id, content);
        if (sent) message.success(`Работа принята: ${sent.score} из ${sent.total}`);
        else message.info('Ученик уже отправил работу сам');
        return true;
      } catch (err) {
        console.error('Error submitting draft:', err);
        message.error('Не удалось принять работу. Проверьте связь и попробуйте ещё раз');
        return false;
      }
    });
    if (done) data.reload();
  };

  // ── Попытки ────────────────────────────────────────────────────────────
  const retakeOne = (a) => modal.confirm({
    title: 'Выдать другой вариант?',
    content: `${a.student_name}: новая попытка с другим вариантом. Нынешняя сохранится.`,
    okText: 'Да, выдать',
    cancelText: 'Отмена',
    onOk: async () => {
      try {
        const number = await issueRetake(a);
        message.success(`${a.student_name}: назначен вариант ${number}`);
        data.reload();
      } catch (err) {
        console.error('Error assigning new variant:', err);
        message.error(err?.message?.startsWith('В') ? err.message : 'Не удалось выдать вариант');
      }
    },
  });

  const retakeMany = async (list) => {
    const cache = {};
    let done = 0;
    for (const a of list) {
      try { await issueRetake(a, cache); done += 1; } catch (err) { console.error('Error issuing retake:', err); }
    }
    if (done === list.length) message.success(`Ещё одна попытка выдана: ${done}`);
    else message.warning(`Выдано ${done} из ${list.length} — остальным не получилось, попробуйте ещё раз`);
    data.reload();
  };

  const removeOne = (a) => modal.confirm({
    title: 'Удалить попытку?',
    content: 'Все ответы этой попытки будут удалены.',
    okText: 'Удалить',
    okButtonProps: { danger: true },
    cancelText: 'Отмена',
    onOk: async () => {
      try {
        await api.deleteAttempt(a.id);
        close();
        data.removeAttempt(a.id);
        message.success('Попытка удалена');
      } catch (err) {
        console.error('Error deleting attempt:', err);
        message.error('Не удалось удалить попытку');
      }
    },
  });

  // ── Выдача ─────────────────────────────────────────────────────────────
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const changeVisibility = async (visible) => {
    setVisibilitySaving(true);
    try {
      data.patchSessions(await api.setSessionsResultsHidden(sessionIds, !visible));
      if (visible) message.success('Результаты открыты — ученики видят баллы и ответы');
      else message.info('Результаты скрыты — ученики видят только «работа сдана»');
    } catch (err) {
      console.error('Error toggling results visibility:', err);
      message.error(err?.code === 'NO_FIELD'
        ? 'Скрытие результатов ещё не включено на сервере (нужна миграция базы)'
        : 'Не удалось изменить видимость результатов');
    }
    setVisibilitySaving(false);
  };
  const sessionsSaved = (updated) => { data.patchSessions(updated); onSessionsChange?.(updated || []); };

  if (!data.ready) {
    return data.failed ? (
      <Alert type="error" showIcon message="Не удалось загрузить результаты. Проверьте связь." action={<Button size="small" onClick={data.reload}>Повторить</Button>} />
    ) : <div className="wr-wait"><Spin /></div>;
  }

  const count = results.summary.count;
  // Выдачи разных работ в одном окне Гермесу не поручить: ошибки собираются по работе.
  const work = sessions.length && sessions.every((s) => s.work === sessions[0].work) ? sessions[0].work : '';
  const cellsShown = results.rows.some((r) => r.cells);
  const waiting = !cellsShown && !data.answersFailed && test.state !== 'failed';
  const answersState = data.answersFailed ? 'Ответы не загрузились.'
    : test.state === 'failed' ? 'Ответы появятся, когда загрузится снимок вариантов.'
      : waiting ? 'Загружаем ответы…' : 'Ответов в этой попытке нет.';
  const topic = isTask ? topicOf(results, panel.position) : '';
  const solved = isTask ? solvedOf(results, panel.position) : null;
  const current = isTask && panel.attemptId ? { id: panel.attemptId, position: panel.position } : null;

  return (
    <div className="wr">
      <ResultsHeader
        title={title} extra={extra} narrow={narrow} results={results} attempts={attempts} lessons={expected.lessons}
        hermes={canEdit && work && count > 0 ? <HermesJob key={work} work={work} sessionIds={sessionIds} /> : null}
        sessions={sessions} canEdit={canEdit} resultsVisible={hidden === 'none'}
        canRetake={retakeCandidates(attempts, 101).length > 0}
        onExport={() => setDialog('export')} onRetake={() => setDialog('retake')} onRemediation={() => setDialog('remediation')}
        onVisibility={changeVisibility} onSessionsSaved={sessionsSaved} onRelated={onRelated}
      />

      {data.failed && (
        <Alert
          className="wr-alert" type="warning" showIcon
          message={`Нет связи: показаны результаты на ${data.loadedAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}.`}
          action={<Button size="small" onClick={data.reload}>Повторить</Button>}
        />
      )}
      {data.answersFailed && !data.failed && (
        <Alert className="wr-alert" type="warning" showIcon message="Ответы учеников загрузились не полностью." action={<Button size="small" onClick={data.reload}>Повторить</Button>} />
      )}
      {test.state === 'failed' && (
        <Alert
          className="wr-alert" type="warning" showIcon
          message="Не удалось загрузить снимок вариантов. Правка ответов теста временно недоступна."
          action={<Button size="small" onClick={data.reloadTest}>Повторить загрузку</Button>}
        />
      )}
      {hidden !== 'none' && (
        <div className="wr-hidden" role="status">
          {hidden === 'all'
            ? 'Ученики пока видят только «работа сдана», без баллов и ответов.'
            : 'Результаты скрыты от учеников в части выдач этой работы.'}
          {canEdit && <Button size="small" loading={visibilitySaving} onClick={() => changeVisibility(true)}>Показать результаты</Button>}
        </div>
      )}

      <ResultsSummary summary={results.summary} missing={expected.missing} failed={expected.failed} onRetry={expected.reload} onStudent={openStudent} />

      {count === 0 ? (
        <Empty className="wr-empty" description="Пока никто не сдал" />
      ) : (
        <>
          <ToDiscuss list={discuss} results={results} conditions={conditions.tasks} onOpen={openTask} />
          <div className="wr-mh">
            {mappable ? (
              <Segmented
                className="wr-view" value={heat ? 'heat' : 'answers'} onChange={setView} aria-label="Вид таблицы"
                options={[{ value: 'answers', label: 'Ответы' }, { value: 'heat', label: 'Тепловая карта' }]}
              />
            ) : <h2>Ответы</h2>}
            {heat ? <HeatLegend heat={heat} /> : cellsShown && <MatrixLegend />}
            {waiting && <Spin size="small" />}
            {heat ? (
              <Segmented
                className="wr-order is-heat" size="small" value={heatOrder} onChange={setHeatOrder} aria-label="Порядок карты"
                options={HEAT_ORDERS}
              />
            ) : (
              <Segmented
                className="wr-order" size="small" value={sort} onChange={setSort} aria-label="Порядок учеников"
                options={[{ value: 'name', label: 'По фамилии' }, { value: 'score', label: 'По баллу' }]}
              />
            )}
          </div>
          {heat ? (
            <ResultsHeat
              results={results} heat={heat} narrow={narrow} current={current}
              onStudent={openStudent} onTask={openTask} onCell={(r, position) => openTask(position, r)}
            />
          ) : (
            <ResultsMatrix
              results={results} rows={rows} narrow={narrow} current={current}
              onStudent={openStudent} onTask={(position) => openTask(position)} onCell={(r, position) => openTask(position, r)}
            />
          )}
        </>
      )}

      <Drawer
        rootClassName="wr-pn" open={isTask || isStudent} onClose={close} width={narrow ? '100%' : 480}
        keyboard={!dialog} closable={false} destroyOnHidden
        title={isTask ? (
          <>
            <h2>Задание {panel.position}</h2>
            <p>{topic ? `${topic} · ` : ''}{solved.solved ? `${plural(solved.solved, 'решил', 'решили', 'решили')} ${solved.solved}` : 'не решил никто'} из {solved.of}</p>
          </>
        ) : isStudent && (
          <>
            <h2>{attempt.student_name || 'Без имени'}</h2>
            <p>
              {[
                row && `${row.scoreText} из ${row.total}${row.pct == null ? '' : `, ${row.pct}%`}`,
                variantOf(attempt) && `вариант ${variantOf(attempt)}`,
                attemptTimingText(attempt),
                multi && sessionLabels?.[attempt.session],
              ].filter(Boolean).join(' · ')}
            </p>
          </>
        )}
        extra={(
          <>
            <button type="button" className="wr-ic" disabled={!prev} onClick={prev || undefined} aria-label={isTask ? 'Предыдущее задание' : 'Предыдущий ученик'}>‹</button>
            <button type="button" className="wr-ic" disabled={!next} onClick={next || undefined} aria-label={isTask ? 'Следующее задание' : 'Следующий ученик'}>›</button>
            <button type="button" className="wr-ic" onClick={close} aria-label="Закрыть">×</button>
          </>
        )}
      >
        {isTask && (
          <TaskPanel
            key={panel.position}
            results={results} conditions={conditions} position={panel.position} variant={panel.variant} row={row}
            canEdit={canEdit} saving={data.saving}
            onVariant={(variant) => setPanel({ kind: 'task', position: panel.position, variant, attemptId: null })}
            onStudent={openStudent} onAccept={accept} onReject={reject} onEdit={edit}
            fixCount={canEdit ? fixSelection(results, panel.position).recipients.length : 0}
            onFix={() => { setFix(fixSelection(results, panel.position)); setDialog('fix'); }}
          />
        )}
        {isStudent && (
          <StudentPanel
            key={attempt.id}
            results={results} conditions={conditions} attempt={attempt} row={row} siblings={siblings}
            answersState={answersState} canEdit={canEdit} saving={data.saving} photo={!!attempt.blank_photo}
            onAttempt={openStudent} onTask={(r, position) => openTask(position, r)} onAccept={accept} onEdit={edit}
            onPhoto={() => setDialog('photo')} onRetake={() => retakeOne(attempt)}
            onAwards={() => setDialog('awards')} onDelete={() => removeOne(attempt)}
            onSubmitDraft={submitDraft}
          />
        )}
        {dialog === 'fix' && <ClassRemediationModal open onClose={() => setDialog(null)} selection={fix} />}
        {dialog === 'awards' && attempt && <AwardsModal attempt={attempt} onClose={() => setDialog(null)} onSaved={data.patchAttempt} />}
        {dialog === 'photo' && attempt && (
          <Image
            alt="" style={{ display: 'none' }} src={api.getBlankPhotoUrl(attempt)}
            preview={{ visible: true, onVisibleChange: (open) => { if (!open) setDialog(null); } }}
          />
        )}
      </Drawer>

      <ResultsExportModal
        open={dialog === 'export'} onClose={() => setDialog(null)} attempts={attempts} mcTest={test.data}
        sessions={sessions} sessionLabels={multi ? sessionLabels : null}
      />
      <RetakeModal
        open={dialog === 'retake'} onClose={() => setDialog(null)} attempts={attempts} onIssue={retakeMany}
        closed={sessions.length > 0 && sessions.every((s) => s.is_open === false)}
      />
      {dialog === 'remediation' && (
        <RemediationDialog
          sessions={sessions} rows={results.rows} canFixClass={count > 0 && test.state === 'none'}
          onFixClass={() => setDialog('class')} onSaved={sessionsSaved} onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'class' && <ClassRemediationModal open onClose={() => setDialog(null)} attempts={attempts} />}
    </div>
  );
}

/**
 * Экран результатов работы: что разобрать с классом, таблица ответов, панели
 * задания и ученика (v3.9.622).
 *
 * sessionId — id одной выдачи ИЛИ массив id (режим «все выдачи»): каникулярная
 * программа создаёт ссылку каждому ученику, и результаты одной работы
 * размазаны по выдачам. sessionLabels — подписи выдач (id → строка).
 * showMissing={false} — не показывать, кто не сдал (страница уже пишет об этом).
 */
export default function TeacherResultsDashboard({
  sessionId, sessionLabels = null, sessionsVersion, onSessionsChange, initialExpandedAttemptId = null,
  title = null, extra = null, showMissing = true, onRelated = null,
}) {
  const key = (Array.isArray(sessionId) ? sessionId : [sessionId]).filter(Boolean).join(',');
  const sessionIds = useMemo(() => key.split(',').filter(Boolean), [key]);
  if (!sessionIds.length) return <Empty description="Работа ещё не выдана — результатов нет" />;
  return (
    <Results
      key={key} sessionIds={sessionIds} sessionLabels={sessionLabels} sessionsVersion={sessionsVersion}
      onSessionsChange={onSessionsChange} initialExpandedAttemptId={initialExpandedAttemptId}
      title={title} extra={extra} showMissing={showMissing} onRelated={onRelated}
    />
  );
}
