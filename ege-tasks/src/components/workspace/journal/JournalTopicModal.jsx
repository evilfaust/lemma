import { useState } from 'react';
import { Button, Checkbox, Input, Modal, Typography } from 'antd';
import { EyeInvisibleOutlined, MobileOutlined, SearchOutlined } from '@ant-design/icons';
import { shortDay } from '../../../utils/classJournal';

const searchText = (text) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е');

export default function JournalTopicModal({ topic, candidates, canDissolve, saving, onSave, onCancel, onDissolve }) {
  const [title, setTitle] = useState(topic?.title || '');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set(
    topic ? candidates.filter((column) => column.topicId === topic.id).map((column) => column.key) : [],
  ));

  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  const found = candidates.filter((column) => {
    const text = searchText([column.title, column.category, shortDay(column.day), column.day].join(' '));
    return words.every((word) => text.includes(word));
  });
  const allFoundSelected = found.length > 0 && found.every((column) => selected.has(column.key));

  const changeSelection = (columns, checked) => setSelected((previous) => {
    const next = new Set(previous);
    for (const { key } of columns) {
      if (checked) next.add(key);
      else next.delete(key);
    }
    return next;
  });

  const save = () => onSave(title.trim(), candidates.filter((column) => selected.has(column.key)));

  return (
    <Modal
      open
      title={topic ? 'Состав темы' : 'Объединить работы в тему'}
      okText="Сохранить тему"
      cancelText="Отмена"
      confirmLoading={saving}
      okButtonProps={{ disabled: !title.trim() || !candidates.some((column) => selected.has(column.key)) }}
      cancelButtonProps={{ disabled: saving }}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      onOk={save}
      onCancel={onCancel}
      footer={(_, { OkBtn, CancelBtn }) => (
        <div className="cj-topic-modal__footer">
          {canDissolve && <Button type="text" disabled={saving} onClick={onDissolve}>Расформировать тему</Button>}
          <div><CancelBtn /><OkBtn /></div>
        </div>
      )}
    >
      <label className="cj-topic-modal__label">
        Название темы
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например, Четырёхугольники" maxLength={200} disabled={saving} />
      </label>
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Найти по названию или дате"
        aria-label="Поиск работ по названию или дате"
        disabled={saving}
      />
      <div className="cj-topic-modal__tools">
        <Typography.Text type="secondary" aria-live="polite">Выбрано: {selected.size}</Typography.Text>
        <Button
          size="small" type="link" disabled={saving || found.length === 0}
          onClick={() => changeSelection(found, !allFoundSelected)}
        >
          {allFoundSelected ? 'Снять выбор с найденных' : 'Выбрать все найденные'}
        </Button>
      </div>
      <ul className="cj-topic-modal__list" aria-label="Работы в журнале">
        {found.map((column) => (
          <li key={column.key}>
            <Checkbox
              checked={selected.has(column.key)} disabled={saving}
              onChange={(event) => changeSelection([column], event.target.checked)}
            >
              <span>{column.title}</span>
              <span className="cj-topic-modal__meta">
                {shortDay(column.day) || 'Без даты'}
                {column.online && <MobileOutlined aria-label="Онлайн-работа" />}
                {column.hidden && <EyeInvisibleOutlined aria-label="Скрытая колонка" />}
              </span>
            </Checkbox>
          </li>
        ))}
        {found.length === 0 && <li className="cj-topic-modal__empty">{query ? 'Работы не найдены' : 'Нет доступных работ'}</li>}
      </ul>
    </Modal>
  );
}
