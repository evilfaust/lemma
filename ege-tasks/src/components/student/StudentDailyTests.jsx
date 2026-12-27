import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Modal, Empty, Input, Segmented, Spin, Tag, theme } from 'antd';
import { ArrowLeftOutlined, CalendarOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import MathRenderer from '../MathRenderer';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { DAILY_LABELS, dailyDate, dailyPerformedDate, dailyError, dailyMoscow, dailyStatus, dailyTaskMark } from '../../utils/dailyTests';
import { answerCells, isAnswerFilled } from '../../utils/answerCells';
import AnswerField from './AnswerField';
import DailyNotifications from './DailyNotifications';
import DailyFileLink from '../shared/DailyFileLink';
import { dailyFileUrl, dailyMediaMarkdown } from '../../utils/dailyTestMedia';
import { StudentTaskCard, StudentTestProgress, SubmitSummary } from './StudentTestLayout';
import StudentDailyRemediation, { DailyRemediationAnswer, DailyRemediationBanner } from './StudentDailyRemediation';
import './studentDailyTests.css';

const draftKey = (student, assignment, epoch = 0) => `lemma.edt.${student}.${assignment}${epoch ? '.' + epoch : ''}`;
const safeRead = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const writeDraft = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* Серверное сохранение остаётся доступно. */ } };

export default function StudentDailyTests({ student, onSolvingChange }) {
  const [modal, modalContext] = Modal.useModal();
  const { token } = theme.useToken();
  const [items, setItems] = useState(null), [item, setItem] = useState(null);
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('assignment') || '');
  const [filter, setFilter] = useState('todo'), [error, setError] = useState('');
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [submitting, setSubmitting] = useState(false);
  const [responses, setResponses] = useState({}), [dirty, setDirty] = useState(false), [savedAt, setSavedAt] = useState('');
  const [uploading, setUploading] = useState(false), [fixing, setFixing] = useState(false);
  const [conflict, setConflict] = useState(false), [restore, setRestore] = useState(null);
  const [offset, setOffset] = useState(0), [now, setNow] = useState(Date.now());
  const itemRef = useRef(null), responsesRef = useRef({}), dirtyRef = useRef(false), sequence = useRef(Promise.resolve());
  const request = useRef(0);
  const active = !item?.attempt_blocked && item?.state === 'started' && !['closed', 'cancelled', 'exempt'].includes(item?.availability);
  useBlockAppReload(active);
  useEffect(() => { onSolvingChange?.(active || fixing); return () => onSolvingChange?.(false); }, [active, fixing, onSolvingChange]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    const warn = event => { if (dirtyRef.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', warn); };
  }, []);
  const markDirty = value => { dirtyRef.current = value; setDirty(value); };
  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true); setError('');
    try {
      const result = await api.getMyDailyTests(selected);
      if (id !== request.current) return;
      setOffset(Date.parse(result.server_now) - Date.now());
      if (!selected) { setItems(result.items); setItem(null); itemRef.current = null; }
      else {
        const current = result.item;
        itemRef.current = current; setItem(current);
        let answers = current.responses || {};
        const local = safeRead(draftKey(student.id, current.id, current.epoch));
        setRestore(null); setConflict(false); setSavedAt('');
        const canRestore = current.state === 'started' && current.availability === 'open';
        if (canRestore && local?.responses && local.revision === current.revision) {
          answers = local.responses; markDirty(true);
        } else {
          markDirty(false);
          if (canRestore && local?.responses) setRestore(local.responses);
          else if (current.state === 'submitted') writeDraft(draftKey(student.id, current.id, current.epoch), null);
        }
        responsesRef.current = answers; setResponses(answers);
      }
    } catch (err) { if (id === request.current) setError(dailyError(err)); }
    finally { if (id === request.current) setLoading(false); }
  }, [selected, student.id]);
  useEffect(() => { load(); return () => { request.current++; }; }, [load]);
  // На списке проверяем открытия/закрытия и сдачи с другого устройства.
  useEffect(() => {
    if (selected) return undefined;
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [selected, load]);

  const flush = useCallback((action = 'save') => {
    const task = sequence.current.catch(() => {}).then(async () => {
      const current = itemRef.current;
      if (!current || current.state !== 'started' || (action === 'save' && !dirtyRef.current)) return;
      const answers = { ...responsesRef.current };
      setSaving(true);
      try {
        const result = await api.saveDailyTestAttempt(action, { id: current.id, revision: current.revision, responses: answers, ...(current.epoch !== undefined ? { epoch: current.epoch } : {}) });
        if (itemRef.current?.id !== current.id) return;
        itemRef.current = result.item; setItem(result.item); setOffset(Date.parse(result.server_now) - Date.now());
        const stillDirty = action !== 'submit' && JSON.stringify(responsesRef.current) !== JSON.stringify(answers);
        markDirty(stillDirty); setSavedAt(dailyDate(result.server_now)); setError(''); setConflict(false);
        writeDraft(draftKey(student.id, current.id, current.epoch), stillDirty ? { revision: result.item.revision, responses: responsesRef.current } : null);
      } catch (err) {
        if ([403, 409].includes(err?.status)) setConflict(true);
        setError(dailyError(err)); throw err;
      } finally { setSaving(false); }
    });
    sequence.current = task;
    return task;
  }, [student.id]);
  useEffect(() => {
    if (!dirty || !active || conflict) return undefined;
    const timer = setTimeout(() => { flush().catch(() => {}); }, 900);
    return () => clearTimeout(timer);
  }, [responses, dirty, active, conflict, flush]);

  const navigate = id => {
    setSelected(id); setItem(null); itemRef.current = null; setError(''); markDirty(false); setFixing(false);
    const url = new URL(window.location.href);
    url.searchParams.set('v', 'daily-tests');
    if (id) url.searchParams.set('assignment', id); else url.searchParams.delete('assignment');
    window.history.replaceState(null, '', url.pathname + url.search);
    window.scrollTo(0, 0);
  };
  const back = async () => {
    try { if (dirtyRef.current) await flush(); navigate(''); }
    catch { modal.confirm({ title: 'Вернуться к списку без сохранения на сервере?', content: 'Копия ответов останется на этом устройстве. Она ещё не отправлена учителю.',
      okText: 'К списку', cancelText: 'Остаться', onOk: () => navigate('') }); }
  };
  const start = async () => {
    setSubmitting(true); setError('');
    try {
      const result = await api.saveDailyTestAttempt('start', { id: item.id, ...(item.epoch !== undefined ? { epoch: item.epoch } : {}) });
      itemRef.current = result.item; setItem(result.item); responsesRef.current = result.item.responses || {}; setResponses(responsesRef.current);
    } catch (err) { setError(dailyError(err)); }
    finally { setSubmitting(false); }
  };
  const submit = () => modal.confirm({
    title: 'Сдать домашний тест?',
    content: <SubmitSummary tasks={item.tasks || []} empty={(item.tasks || []).filter(task => !isAnswered(task, responsesRef.current)).map(task => task.number)}
      note="После сдачи изменить ответы и файлы нельзя." />,
    okText: 'Сдать тест', cancelText: 'Продолжить решать',
    onOk: async () => { setSubmitting(true); try { await flush('submit'); } finally { setSubmitting(false); } },
  });
  const changeAnswer = (key, value) => {
    const next = { ...responsesRef.current, [key]: value };
    responsesRef.current = next; setResponses(next); markDirty(true); setSavedAt('');
    writeDraft(draftKey(student.id, item.id, item.epoch), { revision: itemRef.current.revision, responses: next });
  };
  const effectiveNow = now + offset;
  const status = item ? dailyStatus({ ...item, state: 'published' }, item, effectiveNow) : '';
  const canSolve = active && !['closed', 'cancelled', 'exempt'].includes(status) && !conflict;
  // Клетки А–Г вместо пустой таблицы в условии: ученик пишет цифры прямо под буквами.
  const cells = useMemo(() => Object.fromEntries((item?.tasks || [])
    .filter(task => task.response_type !== 'written').map(task => [task.key, answerCells(task.statement_md)])), [item?.tasks]);
  const isAnswered = (task, answers = responses) => isAnswerFilled(answers[task.key], cells[task.key])
    || (task.response_type === 'written' && (item?.files || []).some(file => file.key === task.key));
  const countAnswered = (answers = responses) => (item?.tasks || []).filter(task => isAnswered(task, answers)).length;
  const answeredCount = countAnswered();
  const firstUnanswered = item?.tasks?.findIndex(task => !isAnswered(task)) ?? -1;
  const markOf = task => item?.state === 'submitted' ? dailyTaskMark(item, task) : null;
  const goToTask = index => {
    const target = document.getElementById(`daily-task-${index}`);
    target?.scrollIntoView?.({ block: 'start' });
    target?.focus({ preventScroll: true });
  };

  return <main className="student-edt student-test" style={{
    '--edt-text': token.colorText, '--edt-muted': token.colorTextSecondary,
    '--edt-surface': token.colorBgContainer, '--edt-border': token.colorBorderSecondary,
    '--edt-success-bg': token.colorSuccessBg, '--edt-success': token.colorSuccessText,
    '--edt-warning': token.colorWarningText, '--edt-error-bg': token.colorErrorBg, '--edt-error': token.colorErrorText,
    '--edt-warning-bg': token.colorWarningBg,
  }}>
    {modalContext}
    <header className={`student-edt-head${selected ? ' student-test-header' : ''}`}><div><h1>{selected ? item?.title || 'Домашний тест' : 'Домашние тесты'}</h1>
      <p>{selected ? item?.series_title : 'Математика · расписание и история сдач'}</p></div>
      <Button icon={selected ? <ArrowLeftOutlined /> : <ReloadOutlined />} onClick={selected ? back : load} disabled={submitting || uploading || fixing}>{selected ? 'К списку' : 'Обновить'}</Button>
    </header>
    {error && <Alert type="error" showIcon message={error} description={dirty ? 'Несохранённые ответы остаются на этом устройстве.' : undefined}
      action={<Button onClick={conflict || !dirty ? load : () => flush().catch(() => {})}>{conflict ? 'Открыть актуальную версию' : dirty ? 'Повторить сохранение' : 'Обновить'}</Button>} />}
    {loading ? <Spin /> : selected && item && fixing ? <StudentDailyRemediation item={item} student={student} modal={modal}
      onCancel={() => setFixing(false)}
      onDone={next => { itemRef.current = next; setItem(next); responsesRef.current = next.responses || {}; setResponses(responsesRef.current); setFixing(false); window.scrollTo(0, 0); }} />
      : selected && item ? <>
      <div className="student-edt-meta"><Tag>{DAILY_LABELS[status]}</Tag>{status === 'scheduled' && <span>Откроется {dailyDate(item.opens_at)} МСК</span>}<span>Сдать до {dailyDate(item.deadline)} МСК</span>
        {item.reason && <span>{item.reason}</span>}</div>
      {item.needs_review && <Alert type="info" message="Учитель уточняет зачёт другой работы" description="Назначение остаётся сданным. Повторно решать тест сейчас не нужно." />}
      {item.attempt_blocked && <Alert type="warning" message="Попытка закрыта учителем. Новый допуск выдаётся отдельно." />}
      {status === 'scheduled' && <Alert type="info" message={`Тест откроется ${dailyDate(item.opens_at)} МСК`} action={<Button onClick={load}>Проверить доступность</Button>} />}
      {['closed', 'cancelled', 'exempt'].includes(status) && <Alert type="info" message={DAILY_LABELS[status]} description={item.reason} />}
      {item.purpose === 'retake' && <Alert type="info" message="Отдельная пересдача: первый результат сохранён в истории" />}
      {item.purpose === 'practice' && <Alert type="info" message="Персональное повторение по ошибкам" />}
      {item.state === 'assigned' && ['available', 'overdue'].includes(status) && <div className="student-edt-intro student-test-header"><p>У вас одна зачётная попытка. Можно прерываться и продолжать работу; ответы сохраняются автоматически.</p>
        <Button type="primary" size="large" loading={submitting} onClick={start}>Начать тест</Button></div>}
      {restore && <Alert type="warning" message="На этом устройстве есть другая несохранённая версия ответов" description="Сейчас показаны ответы с сервера. Восстановление заменит их копией с этого устройства."
        action={<Button onClick={() => { responsesRef.current = restore; setResponses(restore); markDirty(true); setSavedAt(''); writeDraft(draftKey(student.id, item.id, item.epoch), { revision: itemRef.current.revision, responses: restore }); setRestore(null); }}>Восстановить копию</Button>} />}
      {item.state === 'submitted' && <div className="student-edt-result" role="status"><b>{item.grading_state === 'graded' ? `${item.score} из ${item.max_score}` : 'Ожидает проверки'}</b>
        <span>{item.result_source === 'teacher' ? 'Внесено учителем' : item.result_source === 'credit' ? 'Зачтено по другой работе' : 'Сдано'}{item.result_source !== 'teacher' && item.result_source !== 'credit' ? ` ${dailyDate(item.submitted_at)} МСК` : ` · выполнено: ${dailyPerformedDate(item)}`}</span>{item.entry_mode === 'score' && <span>Учителем внесён общий балл; ответов по заданиям нет.</span>}{item.timeliness === 'unknown' && <span>Срок выполнения не уточнён</span>}</div>}
      {item.state === 'submitted' && <DailyRemediationBanner item={item} onStart={() => { setFixing(true); window.scrollTo(0, 0); }} />}
      {item.state !== 'assigned' && !['score', 'marks'].includes(item.entry_mode) && !!item.tasks?.length && <>
        {item.state === 'started' && <StudentTestProgress answered={answeredCount} total={item.tasks.length} />}
        <nav className="student-edt-task-nav" aria-label="Перейти к заданию">
          {item.tasks.map((task, index) => {
            const mark = markOf(task), done = isAnswered(task);
            return <Button key={task.key} size="small"
              className={mark ? `is-${mark.tone}` : done ? 'is-answered' : ''}
              aria-label={`Задание ${task.number}: ${mark ? mark.text.toLowerCase() : done ? 'заполнено' : 'без ответа'}`}
              onClick={() => goToTask(index)}>{task.number}{mark?.sign && <span aria-hidden="true"> {mark.sign}</span>}</Button>;
          })}
        </nav>
        {canSolve && <p className="student-edt-hint">Ответы сохраняются автоматически. Можно вернуться к тесту позже. Для отправки учителю нажмите «Сдать тест».</p>}
      </>}
      {item.state !== 'assigned' && item.tasks?.map((task, index) => <StudentTaskCard
        key={task.key} id={`daily-task-${index}`} number={task.number} filled={!markOf(task) && isAnswered(task)} mark={markOf(task)} className="student-edt-task"
        statement={<><MathRenderer text={dailyMediaMarkdown(cells[task.key]?.text ?? task.statement_md, item.file_token)} answerBoxes />
          {task.show_image && task.image && <img src={dailyFileUrl(task.image, item.file_token)} alt={`Чертёж к заданию ${task.number}`} />}</>}>
        {item.state === 'submitted' && (item.entry_mode === 'score' || (item.entry_mode === 'marks' && !responses[task.key])) ? <p className="student-edt-hint">Ответ по этому заданию не записан</p> : <div className={`student-edt-answer${task.response_type === 'written' ? ' student-edt-answer--written' : ''}`}>
          <span>{task.response_type === 'written' ? 'Решение (текст и/или файлы)' : 'Ваш ответ'}</span>
          {task.response_type === 'written' ? <Input.TextArea className="task-answer-input" aria-label={`Ответ на задание ${task.number}`} value={responses[task.key] || ''} maxLength={20000} autoSize={{ minRows: 4, maxRows: 20 }} disabled={!canSolve || submitting || uploading} onChange={event => changeAnswer(task.key, event.target.value)} /> : <AnswerField cells={cells[task.key]} label={`Ответ на задание ${task.number}`} value={responses[task.key] || ''}
            disabled={!canSolve || submitting || uploading} onChange={value => changeAnswer(task.key, value)} />}
        </div>}
        {(item.files || []).filter(file => file.key === task.key).map(file => <div className="student-edt-file" key={file.id}><DailyFileLink file={file} />{canSolve && <Button danger size="small" disabled={uploading || submitting} onClick={async () => {
          setUploading(true); try { if (dirtyRef.current) await flush(); await api.removeDailyTestFile(file.id, item.epoch); await load(); } catch (err) { setError(dailyError(err)); } finally { setUploading(false); }
        }}>Убрать файл</Button>}</div>)}
        {canSolve && task.response_type === 'written' && <label className="student-edt-upload">Фото или PDF (до 10 МБ)<input aria-label={`Файл решения задания ${task.number}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={uploading || submitting} onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
          setUploading(true); try { if (dirtyRef.current) await flush(); await (item.epoch === undefined ? api.uploadDailyTestFile(item.id, task.key, file) : api.uploadDailyTestFile(item.id, task.key, file, item.epoch)); await load(); } catch (err) { setError(dailyError(err)); } finally { setUploading(false); }
        }} /></label>}
        {item.state === 'submitted' && <DailyRemediationAnswer item={item} taskKey={task.key} />}
        {item.feedback?.[task.key] && <p>Комментарий учителя: {item.feedback[task.key]}</p>}
      </StudentTaskCard>)}
      {item.state === 'started' && <footer className="student-edt-submit">
        <div className="student-edt-submit-status" role="status">{uploading ? 'Загружаем файл…' : saving ? 'Сохраняем ответы…' : dirty ? 'Есть несохранённые ответы' : savedAt ? `Сохранено ${savedAt}` : 'Ответы сохранены'}
          {status === 'overdue' && <small>Срок прошёл. Тест можно сдать с опозданием.</small>}
        </div>
        <p>Заполнено {answeredCount} из {item.tasks?.length || 0} заданий</p>
        {canSolve && firstUnanswered >= 0 && <Button type="link" onClick={() => goToTask(firstUnanswered)}>К первому заданию без ответа</Button>}
        <Button type="primary" size="large" block loading={submitting} disabled={!canSolve || uploading} onClick={submit}>Сдать тест</Button>
        {dirty && <Button block onClick={() => flush().catch(() => {})} disabled={conflict || saving || !canSolve || uploading || submitting}>Сохранить</Button>}
      </footer>}
    </> : !selected && items ? <>
      <Segmented block value={filter} onChange={setFilter} options={[{ label: 'Сделать', value: 'todo' }, { label: 'Впереди', value: 'upcoming' }, { label: 'Сданные', value: 'done' }, { label: 'Все', value: 'all' }]} />
      {(() => {
        const shown = items.filter(row => {
          const s = dailyStatus({ ...row, state: 'published' }, row, effectiveNow);
          return filter === 'all' || (filter === 'done' ? row.state === 'submitted' : filter === 'upcoming' ? s === 'scheduled'
            : !['scheduled', 'submitted', 'submitted_late', 'awaiting_review', 'submitted_unknown_time', 'exempt', 'cancelled'].includes(s));
        }).sort((a, b) => filter === 'done' || filter === 'all' ? Date.parse(b.opens_at) - Date.parse(a.opens_at) : Date.parse(a.deadline) - Date.parse(b.deadline));
        return shown.length ? <div className="student-edt-list">{shown.map(row => {
          const s = dailyStatus({ ...row, state: 'published' }, row, effectiveNow);
          return <article className={`student-edt-card${s === 'overdue' ? ' is-overdue' : ''}`} key={row.id}>
            <div><small>{row.series_title} · №{row.sequence}</small><h2>{row.title}</h2><Tag>{DAILY_LABELS[s]}</Tag>
              <p><CalendarOutlined /> {dailyMoscow(row.opens_at).format('dd, DD.MM')} · до {dailyDate(row.deadline)} МСК</p>
              {s === 'scheduled' && <p>Откроется {dailyDate(row.opens_at)} МСК</p>}
              {row.state === 'submitted' && <p>{row.grading_state === 'graded' ? `${row.score} из ${row.max_score}` : 'Результат появится после проверки'}</p>}
              {row.remediation?.available && <Tag color="blue">Можно исправить ошибки</Tag>}</div>
            <Button type={['available', 'started', 'overdue'].includes(s) ? 'primary' : 'default'} onClick={() => navigate(row.id)}>
              {row.state === 'submitted' ? 'Результат' : s === 'started' || (s === 'overdue' && row.state === 'started') ? 'Продолжить' : s === 'available' || s === 'overdue' ? 'Открыть тест' : 'Подробнее'}
            </Button>
          </article>;
        })}</div> : <Empty description={items.length ? 'В этом разделе пока нет тестов' : 'Здесь появятся тесты, которые назначит учитель'} />;
      })()}
      <DailyNotifications studentId={student.id} onOpen={navigate} />
    </> : null}
  </main>;
}
