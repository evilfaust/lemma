import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { CabinetLink } from '../../../student/pwa/InstallApp';
import { useBlockAppReload } from '../../../student/pwa/useAppUpdate';
import IntervalTrainer from './IntervalTrainer';
import './intervalLab.css';

/** Ученик: тренажёр с прогрессом на сервере (student.oipav.ru/student/lab-interval). */
export default function StudentIntervalLab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  useBlockAppReload(playing);

  const load = useCallback(async () => {
    setError('');
    try { setData(await api.getMyLabInterval()); }
    catch (e) { setError(e.status === 404 ? 'Тренажёр ещё не подключён на сервере.' : e.message || 'Не удалось загрузить тренажёр.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const setProgress = useCallback((progress) => setData(d => ({ ...d, progress })), []);
  const saveTask = useCallback((payload) => api.saveLabIntervalTask(payload), []);
  const restart = useCallback(async (level) => (await api.restartLabIntervalLevel(level)).progress, []);

  return (
    <main className="li-page li-page--trainer">
      <CabinetLink />
      {error && <Alert style={{ margin: '16px 0' }} type="error" showIcon message={error} action={<Button onClick={load}>Повторить</Button>} />}
      {!data && !error && <div style={{ padding: 40, textAlign: 'center' }}><Spin /></div>}
      {data && !data.enabled && (
        <section className="li-panel" style={{ marginTop: 16 }}>
          <h2>Тренажёр пока закрыт</h2>
          <p>Учитель ещё не включил «Метод интервалов» для твоего класса. Когда включит, тренажёр появится на главной.</p>
        </section>
      )}
      {data?.enabled && (
        <IntervalTrainer progress={data.progress} onProgress={setProgress} onTaskDone={saveTask} onRestart={restart} onPlaying={setPlaying} />
      )}
    </main>
  );
}
