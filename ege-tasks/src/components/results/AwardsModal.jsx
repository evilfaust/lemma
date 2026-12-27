import { useEffect, useMemo, useState } from 'react';
import { App, Modal, Select, Space, Typography } from 'antd';
import { api } from '../../services/pocketbase';

const { Text } = Typography;

const idOf = (value) => (typeof value === 'string' ? value : value?.id) || undefined;

// В старых записях список лежит строкой JSON или одним id.
function idsOf(value) {
  if (Array.isArray(value)) return value.map(idOf).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(idOf).filter(Boolean) : [];
  } catch { return [value.trim()]; }
}

/** Награды попытки вручную: случайный значок и достижения. Рисовать, пока окно открыто. */
export default function AwardsModal({ attempt, onClose, onSaved }) {
  const { message } = App.useApp();
  const [list, setList] = useState(null);
  const [badge, setBadge] = useState(() => idOf(attempt.achievement));
  const [unlocked, setUnlocked] = useState(() => idsOf(attempt.unlocked_achievements));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let on = true;
    Promise.resolve(api.getAchievements()).then((data) => { if (on) setList(data || []); }).catch((err) => {
      console.error('Error loading achievements:', err);
      if (on) { setList([]); message.error('Не удалось загрузить достижения'); }
    });
    return () => { on = false; };
  }, [message]);

  const options = useMemo(() => {
    const of = (type, chosen, labelOf) => {
      const base = (list || []).filter((a) => a.type === type);
      const known = new Set(base.map((a) => a.id));
      const extra = chosen.filter((id) => !known.has(id)).map((id) => (list || []).find((a) => a.id === id) || { id, title: `${id} (не найдено)` });
      return [...base, ...extra].map((a) => ({ value: a.id, label: labelOf(a) }));
    };
    return {
      random: of('random', badge ? [badge] : [], (a) => `${a.title}${a.rarity ? ` (${a.rarity})` : ''}`),
      condition: of('condition', unlocked, (a) => a.title),
    };
  }, [list, badge, unlocked]);

  const save = async () => {
    setSaving(true);
    try {
      const patch = { achievement: badge || null, unlocked_achievements: unlocked };
      onSaved(attempt.id, patch, await api.updateAttempt(attempt.id, patch));
      message.success('Награды сохранены');
      onClose();
    } catch (err) {
      console.error('Error saving awards:', err);
      message.error('Не удалось сохранить награды');
      setSaving(false);
    }
  };

  return (
    <Modal open title={`Награды: ${attempt.student_name}`} onCancel={onClose} onOk={save} okText="Сохранить" cancelText="Отмена" confirmLoading={saving}>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Text type="secondary">Случайный значок</Text>
        <Select
          allowClear showSearch optionFilterProp="label" placeholder="Выберите значок" style={{ width: '100%' }}
          aria-label="Случайный значок" loading={!list} options={options.random} value={badge} onChange={setBadge}
        />
        <Text type="secondary">Достижения</Text>
        <Select
          mode="multiple" showSearch optionFilterProp="label" placeholder="Выберите достижения" style={{ width: '100%' }}
          aria-label="Достижения" loading={!list} options={options.condition} value={unlocked} onChange={setUnlocked}
        />
      </Space>
    </Modal>
  );
}
