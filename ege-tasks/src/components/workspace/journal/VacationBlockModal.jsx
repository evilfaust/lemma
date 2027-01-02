import { useEffect } from 'react';
import { Button, Form, InputNumber, Modal, Popconfirm, Segmented, Select, Space, Typography } from 'antd';
import { DeleteOutlined } from '@ant-design/icons';
import { WEIGHT_OPTIONS, normalizeThresholds } from '../../../utils/classJournal';

const { Text } = Typography;

const TOTAL_SCALES = [
  { value: 'grade', label: 'Оценка 2–5' },
  { value: 'pass', label: 'Зачёт / незачёт' },
];
const weightOptions = [
  ...WEIGHT_OPTIONS.map((w) => ({ value: w, label: `×${String(w).replace('.', ',')}` })),
  { value: 0, label: 'не входит' },
];

/**
 * Настройка блока «Каникулы» (v3.9.663): чем ставится итог, его вес в среднем и
 * пороги подсказки. Работы, даты и название приходят из каникулярного задания.
 * total — колонка «Итог» (бывает ещё без записи), hasMarks — итоги уже стоят.
 * onSave({ scale, weight, no_avg, thresholds }). onDelete — только у блока, чьё
 * задание удалено: обычный блок вернулся бы из задания сам.
 */
export default function VacationBlockModal({ open, block, total, hasMarks = false, saving = false, onCancel, onSave, onDelete }) {
  const [form] = Form.useForm();
  const scale = Form.useWatch('scale', form);

  useEffect(() => {
    if (!open) return;
    const t = normalizeThresholds(block?.settings?.thresholds);
    const w = Number(total?.weight);
    form.setFieldsValue({
      scale: total?.scale === 'pass' ? 'pass' : 'grade',
      weight: total?.no_avg ? 0 : WEIGHT_OPTIONS.includes(w) ? w : 1,
      t5: t[5], t4: t[4], t3: t[3],
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, block?.id]);

  const submit = async () => {
    const v = await form.validateFields();
    onSave({
      scale: v.scale, weight: v.weight || 1, no_avg: !v.weight,
      thresholds: { 5: v.t5, 4: v.t4, 3: v.t3 },
    });
  };
  const below = (name) => ({ getFieldValue }) => ({
    validator: (_, value) => (value < getFieldValue(name) ? Promise.resolve() : Promise.reject(new Error('Порог должен быть ниже предыдущего'))),
  });

  return (
    <Modal
      open={open}
      title="Каникулы в журнале"
      onCancel={onCancel}
      destroyOnHidden
      width={560}
      footer={(
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onDelete && (
            <Popconfirm
              title="Удалить блок?"
              description={<div style={{ maxWidth: 280 }}>Колонки и отметки останутся в журнале обычными колонками.</div>}
              okText="Удалить"
              okButtonProps={{ danger: true }}
              cancelText="Отмена"
              onConfirm={onDelete}
            >
              <Button danger icon={<DeleteOutlined />}>Удалить блок</Button>
            </Popconfirm>
          )}
          <span style={{ flex: 1 }} />
          <Button onClick={onCancel}>Отмена</Button>
          <Button type="primary" loading={saving} onClick={submit}>Сохранить</Button>
        </div>
      )}
    >
      <Form form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 13 }}>
          «{block?.title}». {block?.campaignId
            ? 'Работы, даты и название берутся из каникулярного задания и обновляются сами.'
            : 'Каникулярное задание удалено, остались итоги и ваши колонки.'}
          {' '}В средний за год идёт только «Итог».
        </Text>
        <Space wrap size={[24, 0]} align="start">
          <Form.Item name="scale" label="Чем ставить итог" extra={hasMarks ? 'Итоги уже стоят, шкалу не поменять.' : undefined}>
            <Segmented options={TOTAL_SCALES} disabled={hasMarks} />
          </Form.Item>
          <Form.Item name="weight" label="Вес в среднем за год">
            <Select options={weightOptions} style={{ width: 130 }} disabled={scale === 'pass'} />
          </Form.Item>
        </Space>
        <Form.Item
          label="Какую оценку подсказывать, % верных"
          extra="Считается от всех заданных задач: несданная работа — ноль. Ниже порога «3» журнал подскажет «2» или незачёт."
          style={{ marginBottom: 0 }}
        >
          <Space wrap size={[12, 8]} align="start">
            {[['t5', 5], ['t4', 4], ['t3', 3]].map(([name, grade], i, list) => (
              <Form.Item
                key={name}
                name={name}
                style={{ marginBottom: 0 }}
                dependencies={i ? [list[i - 1][0]] : []}
                rules={[{ required: true, message: 'Укажите порог' }, ...(i ? [below(list[i - 1][0])] : [])]}
              >
                <InputNumber min={0} max={100} addonBefore={`«${grade}» от`} addonAfter="%" style={{ width: 150 }} aria-label={`Порог оценки ${grade}`} />
              </Form.Item>
            ))}
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  );
}
