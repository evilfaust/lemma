import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Space, Spin, Table } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dailyError, dailyRecordId } from '../../../utils/dailyTests';
import RelatedResultsTable from '../../results/RelatedResultsTable';
const names = { manual: 'Ручной ввод и исправления', attempts: 'Удаление, восстановление и новый допуск', credits: 'Зачёт другой работы' };
export default function DailySeriesTools({ series, canEdit, busy, mutate, children }) {
  const [mode, setMode] = useState(''), [settings, setSettings] = useState({}), [expectedSettings, setExpectedSettings] = useState({}), [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState([]), [reason, setReason] = useState(''), [confirmed, setConfirmed] = useState(false), [requestId, setRequestId] = useState('');
  const request = useRef(0);
  const close = () => { request.current++; setMode(''); };
  useEffect(() => { request.current++; setMode(''); return () => { request.current++; }; }, [series?.id]);
  const show = async next => {
    const id = ++request.current; setMode(next); setData(null); setError(''); setConfirmed(false); setReason(''); setRequestId(dailyRecordId()); setSelected([]);
    if (next === 'settings') { const original = { manual: true, attempts: true, credits: true, ...series.tool_settings }; setSettings(original); setExpectedSettings(original); return; }
    setLoading(true);
    try { const result = next === 'history' ? await api.getDailyHistoryPlan(series.id) : await api.getRelatedResults('daily_series', series.id);
      if (id === request.current) { setData(result); if (next === 'history') setSelected(result.items.filter(a => a.decision === 'ready').slice(0, 100).map(a => a.id)); }
    } catch (e) { if (id === request.current) setError(dailyError(e)); } finally { if (id === request.current) setLoading(false); }
  };
  if (!series) return children ? children({ show: () => {} }) : null;
  return <>
    {children ? children({ show }) : <Space wrap>
    {canEdit && <Button disabled={busy} onClick={() => show('settings')}>Настроить инструменты результатов</Button>}
    <Button disabled={busy} onClick={() => show('history')}>Проверить историю прежних попыток</Button>
    <Button disabled={busy} onClick={() => show('results')}>Все результаты серии</Button>
    </Space>}
    <Modal open={!!mode} title={mode === 'settings' ? 'Инструменты результатов серии' : mode === 'history' ? 'История прежних выполнений' : 'Все результаты серии'} width={mode === 'settings' ? 600 : '95%'} onCancel={close} footer={null} destroyOnHidden>
      {mode === 'settings' ? <><Alert type="info" message="Общий выключатель серии сохраняется. Каждую группу операций можно отключить отдельно; просмотр истории и обычная сдача ученика продолжают работать." />
        <Space direction="vertical" style={{ marginBlock: 16 }}>{Object.entries(names).map(([key, label]) => <Checkbox key={key} checked={settings[key]} onChange={e => setSettings(old => ({ ...old, [key]: e.target.checked }))}>{label}</Checkbox>)}</Space>
        <Button type="primary" loading={busy} onClick={() => mutate('series_tool_settings', { id: series.id, settings, expected_settings: expectedSettings }, close)}>Сохранить настройки</Button></>
        : loading ? <Spin /> : error ? <Alert type="error" message={error} action={<Button onClick={() => show(mode)}>Повторить проверку</Button>} /> : data && (mode === 'results' ? <RelatedResultsTable rows={data.results} title={series.title} /> : <>
          <Alert type="info" message="Предварительная проверка ничего не меняет" description={`Готово к переносу: ${data.summary.ready}. Уже согласовано: ${data.summary.captured}. Не начинались: ${data.summary.none}. Нужна ручная проверка: ${data.summary.conflict}. Неоднозначные записи автоматически не переносятся.`} />
          <Table size="small" rowKey="id" dataSource={data.items} rowSelection={canEdit ? { selectedRowKeys: selected, onChange: setSelected, getCheckboxProps: a => ({ disabled: a.decision !== 'ready' }) } : undefined}
            columns={[{ title: 'Ученик', dataIndex: 'student_name' }, { title: 'Результат', render: (_, a) => a.state === 'submitted' ? `${a.score}/${a.max_score}` : 'Не сдан' }, { title: 'Файлы', dataIndex: 'files' }, { title: 'Заключение', dataIndex: 'reason' }]} />
          {canEdit && <><p>Сохраняются выбранные существующие выполнения. Ответы, оценки, сроки, ревизии и ключи журнала не меняются. За один раз — до 100 записей.</p>
            <Input.TextArea aria-label="Основание переноса истории" value={reason} maxLength={4000} onChange={e => setReason(e.target.value)} placeholder="Основание переноса истории" />
            <Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)}>Подтверждаю перенос выбранных однозначных записей по этому предварительному отчёту</Checkbox>
            <Button type="primary" loading={busy} disabled={!confirmed || !reason.trim() || !selected.length || selected.length > 100} onClick={() => mutate('history_apply', { series: series.id, request_id: requestId, reason: reason.trim(), confirmed, items: data.items.filter(a => selected.includes(a.id)).map(a => ({ id: a.id, fingerprint: a.fingerprint })) }, close)}>Сохранить историю выбранных записей</Button></>}
        </>)}
    </Modal>
  </>;
}
