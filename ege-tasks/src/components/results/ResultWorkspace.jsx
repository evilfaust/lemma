import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Spin } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { dailyError } from '../../utils/dailyTests';
import TeacherResultsDashboard from '../worksheet/TeacherResultsDashboard';
const RelatedResultsTable = lazy(() => import('./RelatedResultsTable'));
export default function ResultWorkspace(props) {
  const [open, setOpen] = useState(false), [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const sourceKey = Array.isArray(props.sessionId) ? props.sessionId.join(',') : props.sessionId;
  useEffect(() => { seq.current++; setOpen(false); setData(null); return () => { seq.current++; }; }, [sourceKey]);
  const load = async () => {
    const id = ++seq.current; setOpen(true); setLoading(true); setError(''); setData(null);
    try { const result = await api.getRelatedResults('session', Array.isArray(props.sessionId) ? props.sessionId[0] : props.sessionId); if (id === seq.current) setData(result); }
    catch (e) { if (id === seq.current) setError(dailyError(e)); } finally { if (id === seq.current) setLoading(false); }
  };
  return <><Button onClick={load} style={{ marginBottom: 12 }}>Все связанные выдачи и домашние тесты</Button><TeacherResultsDashboard {...props} />
    <Modal open={open} title="Результаты работы во всех выдачах" width="95%" footer={null} onCancel={() => { seq.current++; setOpen(false); }} destroyOnHidden>
      {loading ? <Spin /> : error ? <Alert type="error" message={error} action={<Button onClick={load}>Повторить</Button>} /> : data && <Suspense fallback={<Spin />}><RelatedResultsTable rows={data.results} title={data.source.title} /></Suspense>}
    </Modal></>;
}
