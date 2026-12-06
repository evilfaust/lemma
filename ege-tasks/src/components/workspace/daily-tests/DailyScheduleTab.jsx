import { Button, Popconfirm, Space, Table } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import { SectionCard } from '../ui';
import { dailyDate } from '../../../utils/dailyTests';
import DailyStatus from './DailyStatus';

const DELETE_DESCRIPTION = 'Будут безвозвратно удалены тест, все назначения, ответы, результаты, история попыток, файлы и колонка журнала с отметками. Сохранённые работы и отдельные пересдачи останутся. Связанные зачёты потребуют пересмотра.';
const BULK_DELETE_DESCRIPTION = 'Будут безвозвратно удалены выбранные тесты, все их назначения, ответы, результаты, история попыток, файлы и колонки журнала с отметками. Сохранённые работы и отдельные пересдачи останутся. Связанные зачёты потребуют пересмотра.';
const originLabel = test => test.content_origin === 'editor' ? 'Редактор ЕДТ' : test.content_origin === 'bank' ? 'Подбор из банка' : test.source_title || 'Сохранённая работа';

/**
 * Вкладка «Неделя»: расписание тестов серии с действиями над черновиками
 * и опубликованными тестами, пакетные публикация/проверка/удаление.
 */
export default function DailyScheduleTab({ series, tests, totalTests, assignments, now, canEdit, busy, selectedRows, onSelectRows, mutate,
  onPreview, onReview, onEditor, onDates, onAddParticipants, onSaveWork }) {
  const visibleIds = new Set(tests.map(test => test.id));
  const selectedDrafts = selectedRows.filter(id => tests.some(test => test.id === id && test.state === 'draft' && test.variants_count !== 0));
  const selectedDeletable = selectedRows.filter(id => tests.some(test => test.id === id && test.can_delete));
  const columns = [
    { title: 'Тест', dataIndex: 'title', key: 'title', render: (value, test) => <><Button type="link" onClick={() => onPreview(test.id)}>{value}</Button>
      <small className="edt-muted">{test.variants_count === 0 ? 'Вариант ещё не собран · ' : test.variants_count ? `${test.variants_count} вар. · ${originLabel(test)} · ` : ''}№{test.sequence}{test.purpose === 'retake' ? ' · пересдача' : test.purpose === 'practice' ? ' · повторение' : ''}</small></> },
    { title: 'Открытие, МСК', dataIndex: 'opens_at', key: 'opens', render: dailyDate },
    { title: 'Сдать до, МСК', dataIndex: 'deadline', key: 'deadline', render: (value, test) => <>{dailyDate(value)}<small className="edt-muted">{test.strict_deadline ? 'Строгий срок' : 'Можно сдать позже'}</small></> },
    { title: 'Состояние', key: 'state', render: (_, test) => <DailyStatus test={test} now={now} /> },
    { title: 'Получатели', key: 'recipients', render: (_, test) => test.state === 'draft'
      ? test.recipients == null ? 'Весь класс' : `Выбрано: ${test.recipients.length}`
      : `${assignments.filter(a => a.test === test.id).length} уч.` },
    { title: 'Сдано', key: 'progress', render: (_, test) => {
      const assigned = assignments.filter(a => a.test === test.id && !a.exempt);
      return test.state === 'draft' ? '—' : `${assigned.filter(a => a.state === 'submitted').length}/${assigned.length}`;
    } },
    ...(canEdit ? [{ title: 'Действия', key: 'actions', render: (_, test) => <Space wrap>
      {test.state === 'draft' && <>
        {test.variants_count === 1 && <Button size="small" type="primary" disabled={busy} onClick={() => onReview([test.id])}>Проверить и заменить</Button>}
        {series.exam_type === 'base' && <Button size="small" type={test.variants_count === 1 ? 'default' : 'primary'} disabled={busy} onClick={() => onEditor(test.id)}>{test.variants_count === 0 ? 'Собрать вариант' : 'Открыть в редакторе'}</Button>}
        <Button size="small" disabled={busy} onClick={() => onDates(test)}>Даты и получатели</Button>
        <Popconfirm title="Опубликовать тест?" description="Тест получат выбранные ученики. Если указан весь класс — его текущий состав. Варианты будут закреплены."
          onConfirm={() => mutate('publish', { ids: [test.id] })}><Button size="small" disabled={busy || test.variants_count === 0}>Опубликовать</Button></Popconfirm>
      </>}
      {test.state === 'published' && <>
        <Button size="small" disabled={busy} onClick={() => mutate('save_library', { id: test.id })}>{test.library_work ? 'Состав в каталоге ЕДТ' : 'В каталог ЕДТ'}</Button>
        <Button size="small" disabled={busy} onClick={() => mutate('capture_assets', { id: test.id })}>Сохранить картинки</Button>
        <Button size="small" disabled={busy} onClick={() => mutate('intake', { id: test.id, closed: !test.intake_closed })}>{test.intake_closed ? 'Открыть приём' : 'Закрыть приём'}</Button>
        <Button size="small" disabled={busy} onClick={() => onAddParticipants(test)}>Добавить учеников</Button>
      </>}
      {test.state !== 'cancelled' && test.variants_count > 0 && onSaveWork && <Button size="small" disabled={busy} onClick={() => onSaveWork(test)}>Сохранить как работу</Button>}
      {test.state !== 'cancelled' && <Popconfirm title="Отменить тест?" description="Назначения и результаты сохранятся, долг учитываться не будет."
        onConfirm={() => mutate('cancel', { id: test.id })}><Button size="small" danger disabled={busy}>Отменить</Button></Popconfirm>}
      {test.can_delete && <Popconfirm title="Удалить тест навсегда?" description={DELETE_DESCRIPTION}
        okText="Удалить" okButtonProps={{ danger: true }} onConfirm={() => mutate('delete', { ids: [test.id], confirmed: true })}><Button size="small" danger disabled={busy}>Удалить</Button></Popconfirm>}
    </Space> }] : []),
  ];

  return <SectionCard title="Расписание тестов" meta="Время по Москве">
    {canEdit && selectedRows.length > 0 && <Space wrap>
      {selectedDrafts.length > 0 && selectedDrafts.length <= 6 && <Button disabled={busy} onClick={() => onReview(selectedDrafts)}>Проверить выбранные · {selectedDrafts.length}</Button>}
      {selectedDrafts.length > 0 && <Popconfirm title={`Опубликовать выбранные черновики (${selectedDrafts.length})?`} onConfirm={() => mutate('publish', { ids: selectedDrafts })}>
        <Button type="primary" disabled={busy || selectedDrafts.length > 12}>Опубликовать выбранные · {selectedDrafts.length}</Button>
      </Popconfirm>}
      {selectedDeletable.length > 0 && <Popconfirm title={`Удалить выбранные тесты (${selectedDeletable.length}) навсегда?`}
        description={BULK_DELETE_DESCRIPTION}
        okText="Удалить" okButtonProps={{ danger: true }} onConfirm={() => mutate('delete', { ids: selectedDeletable, confirmed: true })}>
        <Button danger disabled={busy || selectedDeletable.length > 12}>Удалить выбранные · {selectedDeletable.length}</Button>
      </Popconfirm>}
    </Space>}
    <Table rowKey="id" dataSource={[...tests].reverse()} columns={columns}
      locale={{ emptyText: <div className="edt-schedule-empty"><CalendarOutlined aria-hidden="true" />
        <strong>{totalTests ? 'За выбранный период тестов нет' : 'В серии пока нет тестов'}</strong>
        <span>{totalTests ? 'Измените или сбросьте период открытия.' : canEdit && series.state !== 'archived' ? 'Нажмите «Собрать неделю», чтобы создать первые черновики.' : 'В этой серии ещё не подготовлены тесты.'}</span>
      </div> }} scroll={{ x: 1000 }} pagination={{ pageSize: 12 }}
      rowSelection={canEdit ? { selectedRowKeys: selectedRows, onChange: keys => onSelectRows(keys.filter(id => visibleIds.has(id))),
        getCheckboxProps: test => ({ disabled: busy || (test.state !== 'draft' && !test.can_delete) }) } : undefined} />
  </SectionCard>;
}
