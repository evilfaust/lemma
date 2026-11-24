import { lazy, Suspense, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Space, Spin, Table, Tag } from 'antd';
import { dailyPerformedDate } from '../../utils/dailyTests';
import { resultRows, resultsCsv, resultTableData, resultState, RESULT_SOURCES } from '../../utils/resultAdapters';
import { remediationOf, remediationScore } from '../../utils/workRemediation';
import { downloadXlsx } from '../../utils/xlsxWriter';
const TeacherResultsDashboard = lazy(() => import('../worksheet/TeacherResultsDashboard'));
export default function RelatedResultsTable({ rows: input, title = 'Связанные результаты' }) {
  const [search, setSearch] = useState(''), [source, setSource] = useState(''), [delivery, setDelivery] = useState(''), [variant, setVariant] = useState(''), [detail, setDetail] = useState(null);
  const rows = resultRows(input);
  const shown = rows.filter(a => (!source || a.source === source) && (!delivery || a.delivery === delivery) && (!variant || String(a.variant) === variant)
    && `${a.student_name} ${a.title} ${a.group_names.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([resultsCsv(shown)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'связанные-результаты.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <>
    <Alert type="info" message={title} description="Показаны все исходные попытки с их максимумами. Зачёт ссылается на выполнение; две строки назначений не означают два самостоятельных решения. Состав обычной работы мог изменяться после создания снимка ЕДТ." />
    <Space wrap style={{ marginBlock: 12 }}><Input aria-label="Поиск связанных результатов" placeholder="Ученик, класс или выдача" value={search} onChange={e => setSearch(e.target.value)} />
      <Select aria-label="Источник результата" value={source || undefined} allowClear placeholder="Все источники" onChange={v => setSource(v || '')} style={{ minWidth: 175 }} options={Object.entries(RESULT_SOURCES).map(([value, label]) => ({ value, label }))} />
      <Select aria-label="Выдача результатов" value={delivery || undefined} allowClear placeholder="Все выдачи" onChange={v => setDelivery(v || '')} style={{ minWidth: 175 }} options={[...new Map(rows.map(a => [a.delivery, { value: a.delivery, label: a.title }])).values()]} />
      <Select aria-label="Вариант результатов" value={variant || undefined} allowClear placeholder="Все варианты" onChange={v => setVariant(v || '')} style={{ minWidth: 140 }} options={[...new Set(rows.map(a => String(a.variant || '')).filter(Boolean))].map(value => ({ value, label: `Вариант ${value}` }))} />
      <Button onClick={exportCsv} disabled={!shown.length}>Выгрузить CSV</Button>
      <Button disabled={!shown.length} onClick={() => { const data = resultTableData(shown); downloadXlsx([{ name: 'Результаты', rows: [data.header.map(v => ({ v, s: 'header' })), ...data.rows], freeze: { row: 1, col: 1 }, autoFilter: `A1:Q${data.rows.length + 1}`, cols: [24, 20, 20, 28, 12, 25, 10, 10, 10, 22, 25, 20, 25, 20, 25, 25, 45] }], 'Связанные результаты'); }}>Выгрузить Excel</Button></Space>
    <p>Строк: {shown.length} · исходных выполнений: {new Set(shown.filter(a => a.state === 'submitted').map(a => a.execution)).size}. Средние по разным шкалам здесь не смешиваются.</p>
    <Table size="small" rowKey="rowKey" dataSource={shown} scroll={{ x: 1000 }} columns={[
      { title: 'Ученик', dataIndex: 'student_name' }, { title: 'Класс', render: (_, a) => a.group_names.join(', ') || '—' }, { title: 'Выдача', dataIndex: 'title' },
      { title: 'Источник', render: (_, a) => <>{RESULT_SOURCES[a.source]}{a.credit_kind && ' · зачёт'}{a.entry_mode === 'score' && ' · только общий балл'}{a.results_hidden && <Tag>Скрыто от ученика</Tag>}</> },
      { title: 'Вариант', render: (_, a) => a.variant || '—' }, { title: 'Выполнено', render: (_, a) => a.state === 'submitted' ? dailyPerformedDate(a) : '—' },
      { title: 'Результат', render: (_, a) => a.percent === null ? resultState(a) : <>{`${remediationOf(a) ? `${remediationScore(a)} из ${a.max_score}` : `${a.score}/${a.max_score}`} · ${a.percent}%`}{(a.exempt || ['draft', 'cancelled'].includes(a.test_state)) && <Tag>{resultState(a)}</Tag>}</> },
      { title: 'Действия', render: (_, a) => a.link.kind === 'session' ? <Button type="link" onClick={() => setDetail(a.link)}>Открыть выполнение</Button> : <Space direction="vertical"><a href={`/app/daily-tests?series=${a.link.series}&assignment=${a.link.id}`}>Открыть выполнение</a>{a.group_ids?.[0] && <a href={`/app/journal?group=${a.group_ids[0]}`}>В журнал</a>}</Space> },
    ]} />
    <Modal open={!!detail} width="95%" title="Исходное выполнение" footer={null} onCancel={() => setDetail(null)} destroyOnHidden>
      {detail && <Suspense fallback={<Spin />}><TeacherResultsDashboard sessionId={detail.id} initialExpandedAttemptId={detail.attempt} /></Suspense>}
    </Modal>
  </>;
}
