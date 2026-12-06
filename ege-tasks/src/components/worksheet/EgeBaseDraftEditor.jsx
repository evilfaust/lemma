import { Form, Input, Modal } from 'antd';

export default function EgeBaseDraftEditor({ task, onSave, onCancel }) {
  const [form] = Form.useForm();
  return (
    <Modal open title="Редактировать черновик задачи" onCancel={onCancel} onOk={() => form.submit()}
      okText="Применить" cancelText="Отмена" width={720}>
      <Form form={form} layout="vertical" initialValues={task} onFinish={onSave}>
        <Form.Item name="statement_md" label="Условие (Markdown и LaTeX)"
          rules={[{ required: true, whitespace: true, message: 'Введите условие' }]}>
          <Input.TextArea autoSize={{ minRows: 5, maxRows: 14 }} />
        </Form.Item>
        <Form.Item name="answer" label="Ответ" rules={[{ required: true, whitespace: true, message: 'Введите ответ' }]}>
          <Input />
        </Form.Item>
      </Form>
    </Modal>
  );
}
