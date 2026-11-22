import { useEffect, useState } from 'react';
import { Alert, Button, Spin, Table } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dailyError } from '../../../utils/dailyTests';

export default function DailyCoverage({ seriesId, period, refreshKey }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [reload, setReload] = useState(0);
  const from = period?.[0]?.format('YYYY-MM-DD') || '', to = period?.[1]?.format('YYYY-MM-DD') || '';
  useEffect(() => {
    let cancelled = false; setLoading(true); setError('');
    api.getDailyTestCoverage(seriesId, { from, to }).then(value => { if (!cancelled) setData(value); })
      .catch(err => { if (!cancelled) setError(dailyError(err)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [seriesId, from, to, refreshKey, reload]);
  return loading ? <Spin /> : error ? <Alert type="error" message={error} action={<Button onClick={() => setReload(v => v + 1)}>Повторить</Button>} /> : data && <>
    <p>Тестов в периоде: {data.tests}. Условий без подтемы: {data.untagged}. Черновики учитываются как план; отменённые тесты исключены.</p>
    <Table rowKey="id" dataSource={data.items} pagination={{ pageSize: 20 }} columns={[
      { title: 'Подтема', dataIndex: 'title' }, { title: 'Задач в вариантах', dataIndex: 'tasks' },
      { title: 'Тестов', dataIndex: 'tests' }, { title: 'Получателей', dataIndex: 'recipients' },
      { title: 'Покрытие', render: (_, row) => row.tasks ? 'Включена' : 'Ещё не включена' },
    ]} />
  </>;
}
