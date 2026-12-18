import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { CabinetLink } from '../../../student/pwa/InstallApp';
import { useBlockAppReload } from '../../../student/pwa/useAppUpdate';
import { trainerByKey } from '../../../utils/lab/trainers';
import { loadTrainer } from './loadTrainer';
import TrainerShell from './TrainerShell';

/** Ученик: тренажёр с прогрессом на сервере (student.oipav.ru/student/lab/<ключ>). */
export default function StudentTrainerLab({ trainer }) {
  const info = trainerByKey(trainer);
  const [data, setData] = useState(null);
  const [mod, setMod] = useState(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  useBlockAppReload(playing);

  const load = useCallback(async () => {
    setError('');
    try {
      const [res, m] = await Promise.all([api.getMyLabTrainer(trainer), loadTrainer(trainer)]);
      setMod(() => m);
      setData(res);
    } catch (e) { setError(e.status === 404 ? 'Тренажёр ещё не подключён на сервере.' : e.message || 'Не удалось загрузить тренажёр.'); }
  }, [trainer]);
  useEffect(() => { load(); }, [load]);

  const setProgress = useCallback((progress) => setData(d => ({ ...d, progress })), []);
  const saveTask = useCallback((payload) => api.saveLabTrainerTask(trainer, payload), [trainer]);
  const restart = useCallback(async (level) => (await api.restartLabTrainerLevel(trainer, level)).progress, [trainer]);

  return (
    <main className="sh ivt-page">
      <div className="ivt-page-top"><CabinetLink /></div>
      {error && <Alert style={{ marginTop: 12 }} type="error" showIcon message={error} action={<Button size="small" onClick={load}>Повторить</Button>} />}
      {!data && !error && <div className="ivt-page-wait"><Spin /></div>}
      {data && !data.enabled && (
        <section className="sh-section">
          <div className="sh-empty">
            <b>Тренажёр пока закрыт</b>. Учитель ещё не включил «{info?.title}» для твоего класса — когда включит, тренажёр появится на главной.
          </div>
        </section>
      )}
      {data?.enabled && mod && (
        <TrainerShell mod={mod} progress={data.progress} onProgress={setProgress} onTaskDone={saveTask} onRestart={restart} onPlaying={setPlaying} />
      )}
    </main>
  );
}
