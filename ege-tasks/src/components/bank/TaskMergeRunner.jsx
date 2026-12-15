import { useRef, useState } from 'react';
import { Alert, Button, Modal, Popconfirm, Progress, Space, Table, Tag, Typography, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import {
  MERGE_BATCH_SIZE, MERGE_CODE_LABELS, chunkGroups, failureText, parseMergePlan, planStats, summarizeMerge,
} from '../../utils/taskMergeRun';

const { Text, Paragraph } = Typography;
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

/**
 * Слияние дублей по плану (только superadmin). План — JSON из отчёта по дублям.
 * Сначала «Проверить» (сервер всё выполняет и откатывает), потом «Слить».
 * Партии по 25 групп, каждая группа на сервере — своя транзакция.
 */
export default function TaskMergeRunner({ open, onClose, onMerged }) {
  const [plan, setPlan] = useState(null);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [running, setRunning] = useState(null); // 'dry' | 'apply'
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const stopRef = useRef(false);

  const reset = () => { setResult(null); setProgress(0); };

  const readFile = (file) => {
    const read = typeof file.text === 'function' ? file.text() : new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
    read.then((text) => {
      try {
        setPlan(parseMergePlan(text));
        setParseError('');
      } catch (e) {
        setPlan(null);
        setParseError(e.message);
      }
      setFileName(file.name);
      reset();
    });
    return false;
  };

  const run = async (dryRun) => {
    if (!plan?.length) return;
    stopRef.current = false;
    setRunning(dryRun ? 'dry' : 'apply');
    reset();
    const batches = chunkGroups(plan, MERGE_BATCH_SIZE);
    const label = `${new Date().toISOString().slice(0, 10)} ${fileName}`.slice(0, 100);
    const all = [];
    let error = '';
    for (let i = 0; i < batches.length; i += 1) {
      if (stopRef.current) break;
      try {
        const res = await api.mergeTaskGroups({ groups: batches[i], dryRun, batch: label });
        all.push(...(res.results || []));
      } catch (e) {
        error = e?.response?.error || e?.message || 'Ошибка запроса';
        break;
      }
      setProgress(Math.round(((i + 1) / batches.length) * 100));
    }
    setResult({ dryRun, results: all, summary: summarizeMerge(all), stopped: stopRef.current, error });
    setRunning(null);
    if (!dryRun && all.some((r) => r.ok)) onMerged?.();
  };

  const download = () => {
    const blob = new Blob([JSON.stringify(result.results, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `task-merge-${result.dryRun ? 'check' : 'result'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const stats = plan ? planStats(plan) : null;
  const s = result?.summary;

  return (
    <Modal
      open={open}
      title="Слияние дублей задач по плану"
      width={860}
      onCancel={running ? undefined : onClose}
      closable={!running}
      maskClosable={false}
      footer={running
        ? <Button onClick={() => { stopRef.current = true; }}>Остановить после текущей партии</Button>
        : <Button onClick={onClose}>Закрыть</Button>}
      destroyOnHidden
    >
      <Paragraph type="secondary">
        Копии каждой группы сливаются в остающуюся задачу: ссылки из работ, листков и тестов и ответы
        учеников переходят на неё, код копии записывается в её прежние коды, копия удаляется.
        Журнал слияний — коллекция <Text code>task_merges</Text>. Перед слиянием сделайте бэкап базы.
      </Paragraph>

      <Upload.Dragger accept=".json,application/json" showUploadList={false} beforeUpload={readFile} disabled={!!running}>
        <p className="ant-upload-drag-icon"><InboxOutlined /></p>
        <p className="ant-upload-text">{fileName || 'Файл плана (merge-groups-*.json)'}</p>
        {stats && <p className="ant-upload-hint">Групп: {fmt(stats.groups)} · копий уйдёт: {fmt(stats.losers)}</p>}
      </Upload.Dragger>
      {parseError && <Alert style={{ marginTop: 12 }} type="error" showIcon message={parseError} />}

      <Space style={{ marginTop: 16 }} wrap>
        <Button disabled={!plan || !!running} loading={running === 'dry'} onClick={() => run(true)}>
          Проверить без изменений
        </Button>
        <Popconfirm
          title="Слить дубли?"
          description={`Удалится ${fmt(stats?.losers)} задач-копий. Бэкап базы сделан?`}
          okText="Слить"
          okButtonProps={{ danger: true }}
          cancelText="Отмена"
          onConfirm={() => run(false)}
          disabled={!plan || !!running}
        >
          <Button type="primary" danger disabled={!plan || !!running} loading={running === 'apply'}>Слить</Button>
        </Popconfirm>
      </Space>

      {(running || result) && <Progress style={{ marginTop: 16 }} percent={progress} status={running ? 'active' : undefined} />}

      {result && (
        <div style={{ marginTop: 8 }}>
          {result.error && <Alert type="error" showIcon message={`Прогон прерван: ${result.error}`} style={{ marginBottom: 12 }} />}
          {result.stopped && <Alert type="warning" showIcon message="Остановлено вручную" style={{ marginBottom: 12 }} />}
          <Paragraph>
            <Text strong>{result.dryRun ? 'Проверка (ничего не изменено):' : 'Готово:'}</Text>{' '}
            {result.dryRun ? 'слились бы' : 'слито'} {fmt(s.byCode.ok || 0)} групп, {result.dryRun ? 'ушло бы' : 'удалено'} копий: {fmt(s.losers)};
            решение или критерии перенесены в {fmt(s.filled)}.
          </Paragraph>
          <Space wrap style={{ marginBottom: 12 }}>
            {Object.entries(s.byCode).map(([code, n]) => (
              <Tag key={code} color={code === 'ok' ? 'green' : 'orange'}>{MERGE_CODE_LABELS[code] || code}: {fmt(n)}</Tag>
            ))}
            <Button size="small" onClick={download}>Скачать отчёт (.json)</Button>
          </Space>
          {s.failed.length > 0 && (
            <Table
              size="small"
              rowKey={(r) => r.winner}
              dataSource={s.failed}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              columns={[
                { title: 'Остающаяся', dataIndex: 'winner', width: 150, render: (v) => <Text code>{v}</Text> },
                { title: 'Копии', dataIndex: 'losers', width: 170, render: (v) => v.map((id) => <div key={id}><Text code>{id}</Text></div>) },
                { title: 'Почему не слита', render: (_, r) => failureText(r) },
              ]}
            />
          )}
        </div>
      )}
    </Modal>
  );
}
