import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Spin } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { dailyError } from '../../utils/dailyTests';
import TeacherResultsDashboard from '../worksheet/TeacherResultsDashboard';

const RelatedResultsTable = lazy(() => import('./RelatedResultsTable'));

/** Экран результатов + окно «Эта работа в других выдачах» (выдачи и домашние тесты). */
export default function ResultWorkspace(props) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const sourceKey = Array.isArray(props.sessionId) ? props.sessionId.join(',') : props.sessionId;

  useEffect(() => {
    seq.current += 1;
    setOpen(false);
    setData(null);
    return () => { seq.current += 1; };
  }, [sourceKey]);

  const load = async () => {
    const id = ++seq.current;
    setOpen(true);
    setError('');
    setData(null);
    try {
      const result = await api.getRelatedResults('session', Array.isArray(props.sessionId) ? props.sessionId[0] : props.sessionId);
      if (id === seq.current) setData(result);
    } catch (e) {
      if (id === seq.current) setError(dailyError(e));
    }
  };

  return (
    <>
      <TeacherResultsDashboard {...props} onRelated={load} />
      <Modal
        open={open} title="Результаты работы во всех выдачах" width="95%" footer={null} destroyOnHidden
        onCancel={() => { seq.current += 1; setOpen(false); }}
      >
        {error ? <Alert type="error" message={error} action={<Button onClick={load}>Повторить</Button>} />
          : data ? <Suspense fallback={<Spin />}><RelatedResultsTable rows={data.results} title={data.source.title} /></Suspense>
            : <Spin />}
      </Modal>
    </>
  );
}
