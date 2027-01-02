import { useState } from 'react';
import { App, Collapse, Form, Modal, Radio, Select } from 'antd';
import BulkToGeometry from '../geometry/BulkToGeometry';
import { TOPIC_SELECT, topicOptionLabel } from '../shared/topicSelect';
import { api } from '../../services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { DIFFICULTIES } from '../../utils/taskDesk';

/** Что поменять у всех отмеченных: пустые поля не трогаем. */
export default function BulkEditModal({ tasks, topics, subtopics, tags, sources, onClose, onChanged, onMoved }) {
  const { message } = App.useApp();
  const { hasSection, canDelete } = useAuth();
  const [form, setForm] = useState({ tags: [], tagMode: 'add', difficulty: null, source: null, topic: null, subtopic: [] });
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const patch = {
    // «tags+» дописывает теги на сервере, не зная прежних.
    ...(form.tags.length ? { [form.tagMode === 'replace' ? 'tags' : 'tags+']: form.tags } : {}),
    ...(form.difficulty ? { difficulty: form.difficulty } : {}),
    ...(form.source ? { source: form.source } : {}),
    // Подтемы — только выбранной темы, прежние вместе с ней и уходят.
    ...(form.topic ? { topic: form.topic, subtopic: form.subtopic } : {}),
  };

  const save = async () => {
    setSaving(true);
    const changed = [];
    for (const { id } of tasks) {
      try { changed.push(await api.updateTask(id, patch)); } catch { /* причину уже записал updateTask */ }
    }
    setSaving(false);
    onChanged(changed);
    if (changed.length === tasks.length) {
      message.success(`Изменено задач: ${changed.length}`);
      onClose();
    } else {
      message.error(`Изменено ${changed.length} из ${tasks.length}. Нажмите «Изменить» ещё раз`, 6);
    }
  };

  return (
    <Modal open title={`Изменить отмеченные: ${tasks.length}`} onCancel={() => { if (!saving) onClose(); }} onOk={save}
      okText="Изменить" cancelText="Отмена" confirmLoading={saving} okButtonProps={{ disabled: !Object.keys(patch).length }}>
      <Form layout="vertical" disabled={saving}>
        <Form.Item label="Теги">
          <Select mode="multiple" aria-label="Теги" placeholder="Не менять" value={form.tags} optionFilterProp="label"
            onChange={(value) => set({ tags: value })} options={tags.map(({ id, title }) => ({ value: id, label: title }))} />
          {form.tags.length > 0 && (
            <Radio.Group style={{ marginTop: 8 }} value={form.tagMode} onChange={(event) => set({ tagMode: event.target.value })}
              options={[{ value: 'add', label: 'Добавить к прежним' }, { value: 'replace', label: 'Заменить прежние' }]} />
          )}
        </Form.Item>
        <Form.Item label="Сложность">
          <Select aria-label="Сложность" placeholder="Не менять" allowClear value={form.difficulty} onChange={(value) => set({ difficulty: value || null })}
            options={DIFFICULTIES.slice(1).map((name, i) => ({ value: String(i + 1), label: `${i + 1}, ${name}` }))} />
        </Form.Item>
        <Form.Item label="Источник">
          <Select aria-label="Источник" placeholder="Не менять" allowClear showSearch value={form.source} onChange={(value) => set({ source: value || null })}
            options={sources.map((value) => ({ value, label: value }))} />
        </Form.Item>
        <Form.Item label="Перенести в тему" extra={form.topic ? 'Коды задач сменятся на коды этой темы, прежние подтемы снимутся.' : null}>
          <Select aria-label="Тема" placeholder="Не менять" allowClear optionFilterProp="label" value={form.topic}
            onChange={(value) => set({ topic: value || null, subtopic: [] })}
            options={topics.map((topic) => ({ value: topic.id, label: topicOptionLabel(topic) }))} {...TOPIC_SELECT} />
        </Form.Item>
        {form.topic && (
          <Form.Item label="Подтемы">
            <Select mode="multiple" aria-label="Подтемы" placeholder="Без подтемы" optionFilterProp="label" value={form.subtopic}
              onChange={(value) => set({ subtopic: value })}
              options={subtopics.filter((sub) => sub.topic === form.topic).map((sub) => ({ value: sub.id, label: sub.name || sub.title }))} {...TOPIC_SELECT} />
          </Form.Item>
        )}
      </Form>
      {hasSection('geometry') && (
        <Collapse ghost items={[{
          key: 'geometry', label: 'Перенести в раздел «Геометрия»',
          children: <BulkToGeometry taskIds={tasks.map(({ id }) => id)} canDelete={canDelete} busy={saving} onDone={onMoved} />,
        }]} />
      )}
    </Modal>
  );
}
