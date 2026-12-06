import { useMemo, useState } from 'react';
import { Alert, Button, InputNumber, Modal, Select, Space, Switch, Table, Typography } from 'antd';
import { CheckSquareOutlined, SwapOutlined } from '@ant-design/icons';
import { WEIGHT_OPTIONS, buildGrid, formatNumber } from '../../../utils/classJournal';
import { isDailyControlColumn } from '../../../utils/journalDailyFilter';
import {
  controlDefaults, controlPatch, creditTargets, planDailyCredit,
} from '../../../utils/dailyJournalActions';

/**
 * Этап 5 DAILY_TESTS_REDESIGN.md в журнале: пункты меню колонки домашнего теста
 * и их окна. Журнал только передаёт данные и способы записи.
 */
export function dailyMenuItems(col, { manage, writable }) {
  if (!col?.dailyTestId) return [];
  const items = [];
  if (manage) items.push({ key: 'daily-control', icon: <CheckSquareOutlined />, label: isDailyControlColumn(col) ? 'Контрольный тест ✓…' : 'Отметить контрольным…' });
  if (writable) items.push({ key: 'daily-credit', icon: <SwapOutlined />, label: 'Зачесть за работу…' });
  return items;
}
export const DAILY_MENU_KEYS = new Set(['daily-control', 'daily-credit']);

function ControlModal({ column, onSave, onClose }) {
  const [form, setForm] = useState(() => controlDefaults(column));
  const [saving, setSaving] = useState(false);
  const was = isDailyControlColumn(column);
  const set = patch => setForm(prev => ({ ...prev, ...patch }));
  const save = async () => {
    setSaving(true);
    try { await onSave(column, controlPatch(column, form)); onClose(); }
    catch { /* Ошибку показал журнал — окно остаётся открытым. */ }
    finally { setSaving(false); }
  };
  return <Modal open title={`Контрольный тест · ${column.title}`} onCancel={saving ? undefined : onClose} destroyOnHidden
    okText="Сохранить" onOk={save} confirmLoading={saving} cancelButtonProps={{ disabled: saving }}>
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Space><Switch checked={form.control} onChange={control => set({ control })} />
        <span>Контрольный: оценка идёт в средний и видна в режиме «Без домашних тестов»</span></Space>
      {form.control && <>
        <div>
          <Typography.Text strong>Пороги оценок, % выполнения</Typography.Text>
          <Space wrap style={{ display: 'flex', marginTop: 6 }}>
            {[['t5', '«5» от'], ['t4', '«4» от'], ['t3', '«3» от']].map(([key, label]) => <Space key={key} size={4}>
              <span>{label}</span>
              <InputNumber min={0} max={100} value={form[key]} onChange={value => set({ [key]: value ?? 0 })} style={{ width: 72 }} aria-label={label} />
            </Space>)}
          </Space>
        </div>
        <div>
          <Typography.Text strong>Вес в среднем</Typography.Text>
          <Select style={{ display: 'block', width: 180, marginTop: 6 }} value={form.weight} onChange={weight => set({ weight })}
            options={WEIGHT_OPTIONS.map(w => ({ value: w, label: w === 1 ? 'обычный ×1' : `×${formatNumber(w)}` }))} aria-label="Вес в среднем" />
        </div>
      </>}
      {!form.control && was && <Alert type="info" showIcon message="Тест снова станет обычным домашним: скроется в режиме «Без домашних тестов». Пороги и вес сохранятся." />}
    </Space>
  </Modal>;
}

function CreditModal({ column, columns, students, marksIndex, onlineCells, attendance, onWrite, onClose }) {
  const targets = useMemo(() => creditTargets(columns), [columns]);
  const [targetKey, setTargetKey] = useState(null);
  const [saving, setSaving] = useState(false);
  const target = targets.find(col => col.key === targetKey) || null;
  const plan = useMemo(() => {
    if (!target) return [];
    const grid = buildGrid(students, [column, target], marksIndex, onlineCells, { mode: 'raw', views: false, attendance });
    return planDailyCredit(grid.rows.filter(row => !row.student.former).map(row => ({ student: row.student, daily: row.cells[0], target: row.cells[1] })),
      { dailyColumn: column, targetColumn: target });
  }, [target, column, students, marksIndex, onlineCells, attendance]);
  const writes = plan.filter(row => row.write);
  const apply = async () => {
    setSaving(true);
    try { await onWrite(writes.map(row => ({ col: target, student: row.student, value: row.value, comment: row.comment }))); onClose(); }
    catch { /* Ошибку показал журнал — окно остаётся открытым. */ }
    finally { setSaving(false); }
  };
  return <Modal open width={720} title={`Зачесть за работу · ${column.title}`} onCancel={saving ? undefined : onClose} destroyOnHidden
    footer={[<Button key="cancel" onClick={onClose} disabled={saving}>Отмена</Button>,
      <Button key="ok" type="primary" loading={saving} disabled={!writes.length} onClick={apply}>Зачесть · {writes.length}</Button>]}>
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        Ученикам без своего результата в выбранной работе журнал поставит отметку по результату домашнего теста
        (в шкале работы) с комментарием-источником. Свои результаты не меняются.
      </Typography.Paragraph>
      <Select showSearch style={{ width: '100%' }} placeholder="Работа класса" value={targetKey} onChange={setTargetKey}
        optionFilterProp="label" aria-label="Работа класса"
        options={targets.map(col => ({ value: col.key, label: `${col.title}${col.day ? ` · ${col.day.split('-').reverse().join('.')}` : ''}${col.hidden ? ' (скрыта)' : ''}` }))} />
      {target && <Table size="small" pagination={false} rowKey={row => row.student.id} dataSource={plan} scroll={{ y: 360 }}
        columns={[
          { title: 'Ученик', render: (_, row) => row.student.name },
          { title: 'ЕДТ', width: 80, render: (_, row) => (row.pct == null ? '—' : `${formatNumber(Math.round(row.pct))} %`) },
          { title: 'В работу', width: 220, render: (_, row) => (row.write ? <b>{row.value}</b> : <Typography.Text type="secondary">{row.reason}</Typography.Text>) },
        ]} />}
      {target && !writes.length && <Alert type="info" showIcon message="Зачитывать некому: у всех есть свой результат или нет результата домашнего теста." />}
    </Space>
  </Modal>;
}

/** Окно выбранного действия: { key, col } или null. */
export default function JournalDailyActions({ action, onClose, onSaveControl, ...rest }) {
  if (!action?.col) return null;
  if (action.key === 'daily-control') return <ControlModal key={action.col.key} column={action.col} onSave={onSaveControl} onClose={onClose} />;
  if (action.key === 'daily-credit') return <CreditModal key={action.col.key} column={action.col} onClose={onClose} {...rest} />;
  return null;
}
