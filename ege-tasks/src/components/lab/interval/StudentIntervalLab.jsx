import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { CabinetLink } from '../../../student/pwa/InstallApp';
import { useBlockAppReload } from '../../../student/pwa/useAppUpdate';
import IntervalTrainer from './IntervalTrainer';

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
    <main className="sh ivt-page">
      <div className="ivt-page-top"><CabinetLink /></div>
      {error && <Alert style={{ marginTop: 12 }} type="error" showIcon message={error} action={<Button size="small" onClick={load}>Повторить</Button>} />}
      {!data && !error && <div className="ivt-page-wait"><Spin /></div>}
      {data && !data.enabled && (
        <section className="sh-section">
          <div className="sh-empty">
            <b>Тренажёр пока закрыт</b>. Учитель ещё не включил «Метод интервалов» для твоего класса — когда включит, тренажёр появится на главной.
          </div>
        </section>
      )}
      {data?.enabled && (
        <IntervalTrainer progress={data.progress} onProgress={setProgress} onTaskDone={saveTask} onRestart={restart} onPlaying={setPlaying} />
      )}
    </main>
  );
}
