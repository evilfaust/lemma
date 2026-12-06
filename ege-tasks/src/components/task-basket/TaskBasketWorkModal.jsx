import { useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Form, Input, InputNumber, Modal, Select, Space, Spin, Table, Typography } from 'antd';
import { EyeOutlined, PlusOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import TaskStatementRenderer from '../TaskStatementRenderer';
import { TOPIC_SELECT, topicOptionLabel } from '../shared/topicSelect';
import { basketWorkVariants, MAX_BASKET_VARIANTS, setBasketCell, suggestBasketRows } from '../../utils/taskBasketWork';

export default function TaskBasketWorkModal({ groups, topics, onClose, onCreated }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [count, setCount] = useState(() => Math.min(MAX_BASKET_VARIANTS, Math.max(1, ...groups.map(group => group.length))));
  const [allRows, setRows] = useState(() => suggestBasketRows(groups, MAX_BASKET_VARIANTS));
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const workId = useRef(null);
  const inFlight = useRef(false);
  const options = useMemo(() => groups.flat().map(({ id, code }) => ({ value: id, label: code || id })), [groups]);
  const rows = allRows.map(row => row.slice(0, count));
  const variants = basketWorkVariants(rows, count);
  const usedIds = variants.flatMap(variant => variant.tasks.map(task => task.id));
  const hasEmptyVariant = variants.some(variant => !variant.tasks.length);
  const hasGaps = rows.some(row => row.some(Boolean) && row.some(id => !id));
  const previewImage = preview?.task ? api.getTaskImageUrl(preview.task) : '';

  async function openPreview(id) {
    setPreview({ id });
    const [task, images] = await Promise.all([api.getTask(id), api.getTaskImages(id)]);
    setPreview(current => current?.id === id ? { id, task, images } : current);
  }

  async function save(values) {
    if (inFlight.current || hasEmptyVariant) return;
    const work = {
      title: values.title.trim(),
      topic: values.topic || '',
      time_limit: values.time_limit || 0,
    };
    workId.current ??= Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 15);
    inFlight.current = true;
    setSaving(true);
    try {
      const saved = await api.createWorkFromBasket(workId.current, work, variants);
      message.success('Работа создана');
      onCreated(saved.id, usedIds);
    } catch (error) {
      message.error(error.response?.message || 'Не удалось создать работу');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const columns = [
    { key: 'position', title: '№', width: 54, render: (_, row) => row.index + 1 },
    ...variants.map(({ number }, index) => ({
      key: number,
      title: `Вариант ${number}`,
      width: 170,
      render: (_, { cells, index: rowIndex }) => (
        <Space.Compact style={{ width: '100%' }}>
          <Select
            aria-label={`Задание ${rowIndex + 1}, вариант ${number}`}
            showSearch
            optionFilterProp="label"
            allowClear
            options={options}
            value={cells[index] ?? undefined}
            placeholder="Из подборки"
            disabled={saving}
            onChange={id => setRows(prev => setBasketCell(prev, rowIndex, index, id ?? null))}
            style={{ width: '100%' }}
          />
          {cells[index] && (
            <Button
              title="Открыть условие"
              aria-label={`Открыть условие задания ${rowIndex + 1}, вариант ${number}`}
              icon={<EyeOutlined />}
              onClick={() => openPreview(cells[index])}
            />
          )}
        </Space.Compact>
      ),
    })),
  ];

  return (
    <>
      <Modal
        open
        title="Создать работу из подборки"
        width={Math.min(1160, 320 + count * 150)}
        onCancel={() => { if (!inFlight.current) onClose(); }}
        onOk={() => form.submit()}
        okText="Создать работу"
        cancelText="Отмена"
        confirmLoading={saving}
        okButtonProps={{ disabled: hasEmptyVariant }}
      >
        <Form form={form} layout="vertical" disabled={saving} onFinish={save}>
          <Form.Item name="title" label="Название работы" rules={[{ required: true, whitespace: true, message: 'Введите название' }]}>
            <Input placeholder="Самостоятельная работа" />
          </Form.Item>
          <Form.Item name="topic" label="Тема">
            <Select
              options={(topics || []).map(topic => ({ label: topicOptionLabel(topic), value: topic.id }))}
              showSearch optionFilterProp="label" allowClear {...TOPIC_SELECT}
            />
          </Form.Item>
          <Space wrap align="start">
            <Form.Item name="time_limit" label="Время выполнения, мин">
              <InputNumber min={1} max={300} precision={0} />
            </Form.Item>
            <Form.Item label="Число вариантов" htmlFor="task-basket-variant-count">
              <Select
                id="task-basket-variant-count"
                value={count}
                options={Array.from({ length: MAX_BASKET_VARIANTS }, (_, i) => ({ value: i + 1, label: i + 1 }))}
                onChange={setCount}
                style={{ width: 120 }}
              />
            </Form.Item>
          </Space>
        </Form>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Space wrap>
            <Button disabled={saving} onClick={() => setRows(suggestBasketRows(groups, MAX_BASKET_VARIANTS))}>
              Разложить по похожести
            </Button>
            <Button
              icon={<PlusOutlined />}
              disabled={saving || rows.some(row => row.every(id => !id))}
              onClick={() => setRows(prev => [...prev, Array(MAX_BASKET_VARIANTS).fill(null)])}
            >
              Добавить позицию
            </Button>
            <Typography.Text type="secondary">В работе {usedIds.length} из {options.length} задач</Typography.Text>
          </Space>
          <Table
            size="small" bordered pagination={false}
            scroll={{ x: 54 + count * 170, y: 360 }}
            columns={columns}
            dataSource={rows.map((cells, index) => ({ key: index, cells, index }))}
          />
          {hasEmptyVariant && <Alert type="info" message="Добавьте хотя бы одну задачу в каждый вариант или уменьшите число вариантов." />}
          {hasGaps && <Typography.Text type="secondary">При сохранении пустые ячейки пропускаются, задачи в каждом варианте нумеруются подряд.</Typography.Text>}
        </Space>
      </Modal>
      {preview && (
        <Modal open title={preview.task?.code || 'Условие задачи'} onCancel={() => setPreview(null)} footer={null}>
          {preview.task === undefined && <Spin />}
          {preview.task === null && <Alert type="warning" message="Не удалось загрузить задачу." />}
          {preview.task && (
            <>
              <TaskStatementRenderer text={preview.task.statement_md} images={preview.images?.condition} inline={false} />
              {previewImage && (
                <img alt="Рисунок к задаче" src={previewImage} style={{ maxWidth: '100%' }} />
              )}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
