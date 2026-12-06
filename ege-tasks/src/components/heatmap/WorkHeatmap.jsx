import { useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import { isFinishedAttempt } from '../../utils/resultsExport';
import HeatmapReport from './HeatmapReport';

export default function WorkHeatmap({ attempts, mcTest, sessions }) {
  const [snapshot] = useState(() => attempts.filter(isFinishedAttempt));
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    const ids = snapshot.filter(attempt => !Array.isArray(attempt.drill_answers)).map(attempt => attempt.id);
    const answers = ids.length ? api.getAnswersForHeatmap(ids) : Promise.resolve([]);
    answers.then(list => {
      if (active) setResult({ answers: list });
    }).catch(() => {
      if (active) setResult({ error: true });
    });
    return () => { active = false; };
  }, [snapshot, request]);

  if (!result) return <div role="status" className="eh-loading"><Spin /> Загружаем ответы</div>;
  if (result.error) {
    return <Alert type="error" showIcon message="Не удалось загрузить ответы"
      action={<Button size="small" onClick={() => { setResult(null); setRequest(value => value + 1); }}>Повторить</Button>}
    />;
  }

  return <HeatmapReport data={{
    attempts: snapshot,
    answers: result.answers,
    workTitleBySession: new Map(sessions.map(session => [session.id, session.title || session.expand?.work?.title])),
  }} mcTest={mcTest} />;
}
