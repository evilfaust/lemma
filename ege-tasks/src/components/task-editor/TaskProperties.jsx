import { useState } from 'react';
import { App, Button, Divider, Form, Input, InputNumber, Select, Space } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import { pickSource } from '../../utils/taskEditor';
import { TOPIC_SELECT, topicOptionLabel } from '../shared/topicSelect';

export const EXAM_TYPES = [
  { value: 'ege_base', label: 'ЕГЭ базовый' },
  { value: 'ege_profile', label: 'ЕГЭ профильный' },
  { value: 'oge', label: 'ОГЭ (9 кл.)' },
  { value: 'mordkovich', label: 'Мордкович' },
  { value: 'oral', label: 'Устный счёт' },
  { value: 'vpr', label: 'ВПР' },
  { value: 'trig', label: 'Тригонометрия' },
  { value: 'other', label: 'Прочее' },
];

const DIFFICULTIES = [
  { value: '1', label: '1 · базовый' },
  { value: '2', label: '2 · средний' },
  { value: '3', label: '3 · повышенный' },
  { value: '4', label: '4 · высокий' },
  { value: '5', label: '5 · олимпиадный' },
];
const TAG_COLORS = ['#f50', '#2db7f5', '#87d068', '#108ee9', '#faad14', '#722ed1', '#eb2f96', '#52c41a'];

const sameTitle = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
const byText = { showSearch: true, optionFilterProp: 'label' };

/** Список с полем «добавить своё» внизу. */
const withAdder = (adder) => (menu) => (
  <>
    {menu}
    <Divider style={{ margin: '8px 0' }} />
    <div style={{ padding: '0 8px 8px' }}><Space wrap>{adder}</Space></div>
  </>
);

/**
 * Свойства задачи одной строкой: каждое — чип-список, правится щелчком.
 * Поля всегда на экране, поэтому незаполненную тему видно сразу.
 */
export default function TaskProperties({
  form, topics, subtopics, tags, sources, years, examType, onExamType, onTopic, onCreated,
}) {
  const { message } = App.useApp();
  const topicId = Form.useWatch('topic', form);
  const subtopic = Form.useWatch('subtopic', form);
  const [busy, setBusy] = useState(null); // 'topic' | 'subtopic' | 'tag'
  const [newTopic, setNewTopic] = useState({ number: null, title: '' });
  const [newSubtopic, setNewSubtopic] = useState('');

  const chooseTopic = (id) => {
    form.setFieldValue('topic', id);
    onTopic(id);
  };

  /** Создать запись справочника; null — не получилось, об этом уже сказано. */
  const create = async (kind, what, request) => {
    setBusy(kind);
    try {
      const record = await request();
      onCreated(`${kind}s`, record);
      message.success(`${what.name} «${what.title}» ${what.done}`);
      return record;
    } catch (error) {
      console.error(`Error creating ${kind}:`, error);
      message.error(what.failed);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const addTopic = async () => {
    const title = newTopic.title.trim();
    const { number } = newTopic;
    if (!title) { message.warning('Введите название темы'); return; }
    if (number == null && ['ege_base', 'ege_profile'].includes(examType)) {
      message.warning('Укажите номер задания');
      return;
    }
    // Номера заданий у экзаменов свои: №12 есть и в базе, и в профиле.
    const known = topics.find((t) => (!examType || t.exam_type === examType)
      && ((number != null && String(t.ege_number) === String(number)) || sameTitle(t.title, title)));
    if (known) {
      message.warning(`Такая тема уже есть: ${topicOptionLabel(known)}`);
      chooseTopic(known.id);
      return;
    }
    const record = await create('topic', { name: 'Тема', title, done: 'создана', failed: 'Ошибка при создании темы' },
      () => api.createTopic({
        title,
        ...(number != null && { ege_number: Number(number), order: Number(number) }),
        ...(examType && { exam_type: examType }),
      }));
    if (!record) return;
    setNewTopic({ number: null, title: '' });
    chooseTopic(record.id);
  };

  const addSubtopic = async () => {
    const name = newSubtopic.trim();
    if (!name) { message.warning('Введите название подтемы'); return; }
    const known = subtopics.find((s) => s.topic === topicId && sameTitle(s.name, name));
    if (known) message.warning(`Подтема «${name}» уже существует`);
    const record = known || await create('subtopic', { name: 'Подтема', title: name, done: 'создана', failed: 'Ошибка при создании подтемы' },
      () => api.createSubtopic({ name, topic: topicId }));
    if (!record) return;
    if (!known) setNewSubtopic('');
    form.setFieldValue('subtopic', record.id);
  };

  // Набранного тега в справочнике нет — создаём и ставим вместо текста его id.
  const addTag = async (value) => {
    if (tags.some((tag) => tag.id === value)) return;
    const title = value.trim();
    const known = tags.find((tag) => sameTitle(tag.title, title));
    const record = known || (title && await create('tag', { name: 'Тег', title, done: 'создан', failed: 'Ошибка при создании тега' },
      () => api.createTag({ title, color: TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)] })));
    const chosen = (form.getFieldValue('tags') || []).map((id) => (id === value ? record?.id : id)).filter(Boolean);
    form.setFieldValue('tags', [...new Set(chosen)]);
  };

  const chip = (caption) => ({
    variant: 'filled', 'aria-label': caption, prefix: <span className="task-prop-caption">{caption}</span>,
  });
  // У новой темы экзамен может быть другим — выбранная в списке есть всегда.
  const topicOptions = topics.filter((t) => !examType || t.exam_type === examType || t.id === topicId);

  return (
    <div className="task-props" role="group" aria-label="Свойства задачи">
      <Select
        {...chip('Экзамен')} className="task-prop" placeholder="любой" allowClear popupMatchSelectWidth={false}
        value={examType} options={EXAM_TYPES}
        onChange={(value) => {
          onExamType(value || null);
          form.setFieldsValue({ topic: undefined, subtopic: undefined });
        }}
      />
      <Form.Item name="topic" rules={[{ required: true, message: 'Выберите тему' }]}>
        <Select
          {...chip('Тема')} className="task-prop task-prop--wide" placeholder="выберите" optionFilterProp="label"
          options={topicOptions.map((t) => ({ value: t.id, label: topicOptionLabel(t) }))}
          onChange={onTopic} {...TOPIC_SELECT}
          popupRender={withAdder(
            <>
              {(!examType || examType === 'ege_base' || examType === 'ege_profile') && (
                <InputNumber placeholder="№" min={0} style={{ width: 72 }} value={newTopic.number}
                  onChange={(number) => setNewTopic((prev) => ({ ...prev, number }))} />
              )}
              <Input placeholder="Новая тема" value={newTopic.title} onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => { const title = e.target.value; setNewTopic((prev) => ({ ...prev, title })); }} />
              <Button type="text" icon={<PlusOutlined />} loading={busy === 'topic'} onClick={addTopic}>Добавить</Button>
            </>,
          )}
        />
      </Form.Item>
      <Form.Item name="subtopic">
        <Select
          {...chip('Подтема')} className="task-prop task-prop--wide" placeholder="нет" allowClear optionFilterProp="label"
          // Изредка у задачи две подтемы — тогда видно и можно убрать каждую.
          mode={Array.isArray(subtopic) && subtopic.length > 1 ? 'multiple' : undefined}
          disabled={!topicId}
          options={subtopics.filter((s) => s.topic === topicId).map((s) => ({ value: s.id, label: s.name }))}
          {...TOPIC_SELECT}
          popupRender={withAdder(
            <>
              <Input placeholder="Новая подтема" value={newSubtopic} onKeyDown={(e) => e.stopPropagation()}
                onChange={(e) => setNewSubtopic(e.target.value)} />
              <Button type="text" icon={<PlusOutlined />} loading={busy === 'subtopic'} onClick={addSubtopic}>Добавить</Button>
            </>,
          )}
        />
      </Form.Item>
      <Form.Item name="difficulty" rules={[{ required: true, message: 'Выберите сложность' }]}>
        <Select {...chip('Сложность')} className="task-prop" placeholder="выберите" popupMatchSelectWidth={false} options={DIFFICULTIES} />
      </Form.Item>
      <Form.Item name="source" getValueFromEvent={pickSource} getValueProps={(value) => ({ value: value ? [value] : [] })}>
        <Select
          {...chip('Источник')} className="task-prop task-prop--list" mode="tags" placeholder="нет" popupMatchSelectWidth={360}
          {...byText} options={sources.map((s) => ({ value: s, label: s }))}
        />
      </Form.Item>
      <Form.Item name="year">
        <Select {...chip('Год')} className="task-prop" placeholder="нет" allowClear popupMatchSelectWidth={false}
          {...byText} options={years.map((y) => ({ value: y, label: String(y) }))} />
      </Form.Item>
      <Form.Item name="tags">
        <Select
          {...chip('Теги')} className="task-prop task-prop--list" mode="tags" placeholder="добавить" popupMatchSelectWidth={320}
          loading={busy === 'tag'} {...byText} options={tags.map((tag) => ({ value: tag.id, label: tag.title }))}
          onSelect={addTag}
        />
      </Form.Item>
    </div>
  );
}
