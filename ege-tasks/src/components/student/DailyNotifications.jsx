import { useEffect, useState } from 'react';
import { Alert, Button, Space } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { dailyError } from '../../utils/dailyTests';

export default function DailyNotifications({ studentId, onOpen }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  useEffect(() => {
    let cancelled = false; setData(null); setError('');
    const load = () => api.getDailyTestNotifications().then(value => { if (!cancelled) setData(value); }).catch(err => { if (!cancelled) setError(dailyError(err)); });
    load(); const timer = setInterval(load, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [studentId, reload]);
  if (error) return <Alert type="warning" message="Не удалось загрузить уведомления" description={error} action={<Button onClick={() => setReload(v => v + 1)}>Повторить</Button>} />;
  const unread = data?.items.filter(item => !item.read) || [];
  if (!unread.length) return null;
  return <section className="student-edt-notes" aria-label="Уведомления домашних тестов"><h2>Уведомления · {unread.length}</h2>
    {unread.slice(0, 10).map(item => <p key={item.key}><Button type="link" onClick={() => onOpen(item.assignment)}>{item.text}</Button></p>)}
    <Space><Button onClick={async () => {
      try { await api.readDailyTestNotifications(unread.slice(0, 500).map(item => item.key)); setReload(v => v + 1); }
      catch (err) { setError(dailyError(err)); }
    }}>Отметить прочитанными</Button></Space>
  </section>;
}
