import { Form, Input, Modal, Select } from 'antd';

/** Новая серия: название и класс; тест — полный вариант базы. */
export default function DailySeriesCreateModal({ open, groups, busy, mutate, onCreated, onClose }) {
  const [form] = Form.useForm();
  return <Modal title="Новая серия домашних тестов" open={open} onCancel={onClose} confirmLoading={busy}
    onOk={() => form.validateFields().then(values => mutate('create_series', { ...values, exam_type: 'base' }, result => { form.resetFields(); onCreated(result.series.id); }))}>
    <Form form={form} layout="vertical" initialValues={{ title: 'ЕДТ · Математика, база', exam_type: 'base' }}>
      <Form.Item name="title" label="Название серии" rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
      <Form.Item name="group" label="Класс" rules={[{ required: true }]}><Select options={groups.map(g => ({ value: g.id, label: `${g.name}${g.year ? ` · ${g.year}` : ''}` }))} /></Form.Item>
    </Form>
    <p className="edt-muted">Тест — полный вариант базового ЕГЭ (21 задание). Начальное расписание: понедельник, среда, пятница в 08:00; срок — следующий день в 22:00 МСК. Даты каждого теста можно изменить.</p>
  </Modal>;
}
