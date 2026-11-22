import { lazy, Suspense, useMemo, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Space, Spin, Table } from 'antd';
import { dailyPerformedDate } from '../../utils/dailyTests';
import { dailyLibraryResults, dailyResultsCsv, DAILY_RESULT_SOURCES } from '../../utils/dailyLibraryResults';
const TeacherResultsDashboard = lazy(() => import('./TeacherResultsDashboard'));

export default function DailyLibraryResults({ detail }) {
  const [search, setSearch] = useState(''), [source, setSource] = useState(''), [session, setSession] = useState('');
  const rows = useMemo(() => dailyLibraryResults(detail), [detail]);
  const shown = rows.filter(a => (!source || a.source === source) && `${a.student_name} ${a.title}`.toLowerCase().includes(search.toLowerCase()));
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([dailyResultsCsv(shown)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'результаты-домашней-работы.csv'; link.click(); URL.revokeObjectURL(url);
  };
  return <>
    <Alert type="info" message="Связанные выдачи и исходные выполнения" description="Показаны все попытки с исходными максимумами. Зачёт ссылается на выполнение; строки назначений не считаются новыми решениями. Состав обычной работы мог меняться после создания снимка ЕДТ." />
    <Space wrap style={{ marginBlock: 12 }}><Input aria-label="Поиск связанных результатов" placeholder="Ученик или выдача" value={search} onChange={e => setSearch(e.target.value)} />
      <Select aria-label="Источник результата" value={source || undefined} allowClear placeholder="Все источники" onChange={value => setSource(value || '')} style={{ minWidth: 180 }} options={Object.entries(DAILY_RESULT_SOURCES).map(([value, label]) => ({ value, label }))} />
      <Button onClick={exportCsv} disabled={!shown.length}>Выгрузить CSV</Button></Space>
    <Table size="small" rowKey="rowKey" dataSource={shown} scroll={{ x: 850 }} columns={[
      { title: 'Ученик', dataIndex: 'student_name' }, { title: 'Выдача', dataIndex: 'title' },
      { title: 'Источник', render: (_, a) => <>{DAILY_RESULT_SOURCES[a.source]}{a.credit_kind && ' · зачёт'}{a.entry_mode === 'score' && ' · только общий балл'}</> },
      { title: 'Вариант', dataIndex: 'variant' }, { title: 'Выполнено', render: (_, a) => a.state === 'submitted' ? dailyPerformedDate(a) : '—' },
      { title: 'Результат', render: (_, a) => a.state === 'submitted' ? a.grading_state === 'graded' ? `${a.score}/${a.max_score}${a.percent === null ? '' : ` · ${a.percent}%`}` : a.needs_review ? 'Пересмотреть зачёт' : 'Ожидает проверки' : a.attempt_blocked ? 'Ожидает допуска' : a.state === 'started' ? 'Начат' : 'Не сдан' },
      { title: 'Действия', render: (_, a) => a.session ? <Button type="link" onClick={() => setSession(a.session)}>Открыть выполнение</Button> : <a href={`/app/daily-tests?series=${a.series}&assignment=${a.id}`}>Открыть выполнение</a> },
    ]} />
    <Modal open={!!session} width="95%" title="Результаты исходной обычной выдачи" footer={null} onCancel={() => setSession('')} destroyOnHidden>
      {session && <Suspense fallback={<Spin />}><TeacherResultsDashboard sessionId={session} /></Suspense>}
    </Modal>
  </>;
}
