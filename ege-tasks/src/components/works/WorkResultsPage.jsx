import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Empty, Select, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import { sessionLabelsOf } from '../../utils/sessionLabels';
import ResultWorkspace from '../results/ResultWorkspace';
import './works.css';

const ALL = 'all';

/** Результаты работы или теста на своей странице; выдачи — все сразу или одна. */
export default function WorkResultsPage({ workId, testId, onBack }) {
  const [state, setState] = useState({ status: 'loading' });
  const [students, setStudents] = useState({});
  const [picked, setPicked] = useState(ALL);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let on = true;
    setState({ status: 'loading' });
    (async () => {
      try {
        const [source, sessions] = await Promise.all(testId
          ? [api.getMCTest(testId), api.getSessionsByMCTest(testId, { strict: true })]
          : [api.getWork(workId), api.getSessionsByWork(workId, { strict: true })]);
        if (!source) throw new Error('Работа не прочиталась');
        if (on) setState({ status: 'ready', source, sessions });
      } catch (err) {
        console.error('Error loading work results page:', err);
        if (on) setState({ status: 'failed' });
      }
    })();
    return () => { on = false; };
  }, [workId, testId, turn]);

  const sessions = useMemo(() => state.sessions || [], [state.sessions]);
  // Кому адресована личная выдача: без ответа останутся номера и даты.
  useEffect(() => {
    if (sessions.length < 2) return undefined;
    let on = true;
    api.getSessionStudentMap(sessions.map((s) => s.id)).then((map) => { if (on) setStudents(map || {}); });
    return () => { on = false; };
  }, [sessions]);

  const labels = useMemo(() => sessionLabelsOf(sessions, students), [sessions, students]);
  const sessionId = useMemo(() => (picked === ALL ? sessions.map((s) => s.id) : picked), [picked, sessions]);
  const sessionsChanged = useCallback((updated) => {
    const byId = new Map(updated.map((s) => [s.id, s]));
    setState((prev) => ({ ...prev, sessions: prev.sessions.map((s) => (byId.has(s.id) ? { ...s, ...byId.get(s.id) } : s)) }));
  }, []);

  return (
    <div className="wm-results-page">
      <button type="button" className="wm-results-back" onClick={onBack}>← Мои работы</button>
      {state.status === 'loading' && <div className="wm-wait"><Spin /></div>}
      {state.status === 'failed' && (
        <Alert type="error" showIcon message="Не удалось открыть результаты. Проверьте связь." action={<Button size="small" onClick={() => setTurn((n) => n + 1)}>Повторить</Button>} />
      )}
      {state.status === 'ready' && (sessions.length ? (
        <ResultWorkspace
          sessionId={sessionId} sessionLabels={labels} onSessionsChange={sessionsChanged}
          title={state.source.title || 'Без названия'}
          extra={sessions.length > 1 ? (
            <Select
              aria-label="Выдача" value={picked} onChange={setPicked} style={{ width: 260 }}
              options={[
                { value: ALL, label: `Все выдачи (${sessions.length})` },
                ...sessions.map((s) => ({ value: s.id, label: `${labels[s.id]}${s.is_open ? ' · приём открыт' : ''}` })),
              ]}
            />
          ) : null}
        />
      ) : <Empty description="Работа ещё не выдана — результатов нет" />)}
    </div>
  );
}
