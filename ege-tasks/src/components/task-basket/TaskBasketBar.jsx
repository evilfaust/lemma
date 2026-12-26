import { useMemo, useState } from 'react';
import { Button, Modal, Popconfirm, Space, Tag, theme, Typography } from 'antd';
import { FileAddOutlined, ShoppingOutlined } from '@ant-design/icons';
import useTaskBasket from '../../hooks/useTaskBasket';
import { groupBasketTasks } from '../../utils/taskBasketWork';
import TaskBasketWorkModal from './TaskBasketWorkModal';

const SHOWN = 8;
const labelOf = item => item.code || item.id;

export default function TaskBasketBar({ topics, onOpenWorkEditor }) {
  const basket = useTaskBasket();
  const { token } = theme.useToken();
  const [listOpen, setListOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const groups = useMemo(() => groupBasketTasks(basket.items), [basket.items]);

  if (!basket.items.length && !listOpen && !draft) return null;

  function tag(item) {
    return (
      <Tag key={item.id} closable onClose={event => {
        event.preventDefault();
        basket.remove([item.id]);
      }}>
        {labelOf(item)}
      </Tag>
    );
  }

  return (
    <>
      {basket.items.length > 0 && (
        <div className="task-basket-bar" style={{
          position: 'sticky', bottom: 0, zIndex: 20, marginTop: 16, padding: '10px 14px',
          background: token.colorBgElevated, border: `1px solid ${token.colorBorder}`,
          borderRadius: token.borderRadiusLG, boxShadow: token.boxShadowSecondary,
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        }}>
          <Button
            type="text"
            icon={<ShoppingOutlined />}
            aria-label={`Подборка (${basket.items.length})`}
            onClick={() => setListOpen(true)}
          >
            Подборка ({basket.items.length})
          </Button>
          <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', rowGap: 4 }}>
            {basket.items.slice(0, SHOWN).map(tag)}
            {basket.items.length > SHOWN && (
              <Typography.Text type="secondary">и ещё {basket.items.length - SHOWN}</Typography.Text>
            )}
          </div>
          <Button type="primary" icon={<FileAddOutlined />} aria-label="Создать работу" onClick={() => setDraft(groups)}>
            Создать работу
          </Button>
        </div>
      )}
      <Modal
        open={listOpen}
        title={`Подборка (${basket.items.length})`}
        onCancel={() => setListOpen(false)}
        footer={<Space>
          <Popconfirm title="Очистить подборку?" okText="Очистить" cancelText="Отмена" onConfirm={basket.clear}>
            <Button danger disabled={!basket.items.length}>Очистить</Button>
          </Popconfirm>
          <Button onClick={() => setListOpen(false)}>Закрыть</Button>
        </Space>}
      >
        <Space direction="vertical">
          {groups.map(([source, ...similar]) => (
            <Space key={source.id} wrap size={2}>
              {tag(source)}
              {similar.length > 0 && <Typography.Text type="secondary">Похожие</Typography.Text>}
              {similar.map(tag)}
            </Space>
          ))}
          {!groups.length && <Typography.Text type="secondary">Подборка пуста</Typography.Text>}
        </Space>
      </Modal>
      {draft && (
        <TaskBasketWorkModal
          groups={draft}
          topics={topics}
          onClose={() => setDraft(null)}
          onCreated={(workId, usedIds) => {
            basket.remove(usedIds);
            setDraft(null);
            onOpenWorkEditor?.(workId);
          }}
        />
      )}
    </>
  );
}
