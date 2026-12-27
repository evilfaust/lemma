import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, App, Button, Card, Checkbox, DatePicker, Form, Input, List, Modal, Select, Space,
  Spin, Tag, Tooltip, Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined, RightOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { WorkspacePageHeader, EmptyState, GroupChip, Chip } from '../ui';
import { groupSelectLabel } from './groupLabel';
import { buildGroupLineage } from '../../../utils/yearRollover';
import { useAuth } from '../../../contexts/AuthContext';
import { deleteCampaignCascade, loadCampaignDeletePlan } from './campaignDelete';

const { Text } = Typography;

const STATUS_COLOR = { draft: 'default', issued: 'blue', archived: 'default' };
const STATUS_LABEL = { draft: 'Черновик', issued: 'Выдано', archived: 'Архив' };

function CampaignCard({ campaign, successor, onClick, onDelete }) {
  const group = campaign.expand?.group;
  const actions = [<RightOutlined key="go" style={{ color: '#bbb' }} />];
  if (onDelete) {
    actions.unshift(
      <Tooltip key="del" title="Удалить кампанию">
        <Button
          type="text"
          size="small"
          danger
          icon={<DeleteOutlined />}
          aria-label="Удалить кампанию"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
        />
      </Tooltip>,
    );
  }
  return (
    <List.Item
      className="ws-clickable"
      style={{ padding: '12px 16px', cursor: 'pointer' }}
      onClick={onClick}
      actions={actions}
    >
      <List.Item.Meta
        title={
          <Space>
            <Text strong>{campaign.title || '(без названия)'}</Text>
            <Tag color={STATUS_COLOR[campaign.status] || 'default'}>
              {STATUS_LABEL[campaign.status] || campaign.status}
            </Tag>
          </Space>
        }
        description={
          <Space wrap size={4}>
            {campaign.season && <Chip tone="violet">{campaign.season}</Chip>}
            {campaign.year && <Text type="secondary">{campaign.year}</Text>}
            {group && <GroupChip id={group.id}>{group.name}</GroupChip>}
            {/* Класс перевели на новый год — подсказываем, где искать этих ребят сейчас. */}
            {successor && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                → <GroupChip id={successor.id}>{successor.name}</GroupChip>
              </Text>
            )}
            {campaign.deadline && (
              <Text type="secondary">
                до {dayjs(campaign.deadline).format('D MMM')}
              </Text>
            )}
          </Space>
        }
      />
    </List.Item>
  );
}

function CreateCampaignModal({ open, groups, onClose, onCreate }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleOk = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      const { range, ...rest } = values;
      const data = {
        ...rest,
        deadline: values.deadline ? values.deadline.toISOString() : null,
        year: values.year || new Date().getFullYear(),
        // Даты каникул — в template_config рядом с блоками общего задания.
        template_config: range?.[0] && range?.[1]
          ? { blocks: [], startDate: range[0].format('YYYY-MM-DD'), endDate: range[1].format('YYYY-MM-DD') }
          : { blocks: [] },
      };
      await onCreate(data);
      form.resetFields();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Новая кампания"
      okText="Создать"
      cancelText="Отмена"
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}
        initialValues={{ year: new Date().getFullYear() }}
      >
        <Form.Item name="title" label="Название" rules={[{ required: true, message: 'Укажите название' }]}>
          <Input placeholder="Летнее задание 10А 2026" maxLength={300} />
        </Form.Item>
        <Form.Item name="season" label="Сезон / повод">
          <Input placeholder="Лето, Зима, Майские праздники…" maxLength={80} />
        </Form.Item>
        <Form.Item name="group" label="Группа / класс">
          <Select
            allowClear
            placeholder="Выберите группу"
            options={groups.map((g) => ({ value: g.id, label: groupSelectLabel(g) }))}
          />
        </Form.Item>
        <Form.Item name="year" label="Учебный год">
          <Select options={[0, 1, 2].map((d) => {
            const y = new Date().getFullYear() + d;
            return { value: y, label: String(y) };
          })} />
        </Form.Item>
        <Form.Item
          name="deadline"
          label="Дедлайн"
          extra="Ученик увидит срок в своём задании"
        >
          <DatePicker style={{ width: '100%' }} placeholder="Выберите дату" format="D MMMM YYYY" />
        </Form.Item>
        <Form.Item
          name="range"
          label="Каникулы"
          extra="Этапы со своими датами задаются внутри кампании. Не задано — от сегодня до дедлайна"
        >
          <DatePicker.RangePicker style={{ width: '100%' }} format="D MMMM YYYY" />
        </Form.Item>
        <Form.Item name="instructions" label="Инструкция для учеников">
          <Input.TextArea rows={3} placeholder="Общее описание задания, пожелания… Ученик увидит её в начале задания" maxLength={2000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// Подтверждение удаления: сначала считаем, что уйдёт вместе с кампанией.
function DeleteCampaignModal({ campaign, onClose, onDeleted }) {
  const { message } = App.useApp();
  const [plan, setPlan] = useState(null);
  const [planError, setPlanError] = useState(false);
  const [withWorks, setWithWorks] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!campaign) return undefined;
    let alive = true;
    setPlan(null);
    setPlanError(false);
    setWithWorks(true);
    loadCampaignDeletePlan(api, campaign.id)
      .then((p) => { if (alive) setPlan(p); })
      .catch(() => { if (alive) setPlanError(true); });
    return () => { alive = false; };
  }, [campaign]);

  const handleOk = async () => {
    if (!plan) return;
    setDeleting(true);
    try {
      await deleteCampaignCascade(api, campaign.id, plan, { withWorks });
      message.success('Кампания удалена');
      onDeleted(campaign.id);
    } catch {
      message.error('Не удалось удалить кампанию');
    } finally {
      setDeleting(false);
    }
  };

  const programs = plan?.programIds.length || 0;
  const works = plan?.workIds.length || 0;
  const sessions = plan?.sessionIds.length || 0;
  const kept = plan?.keptWorkIds.length || 0;
  const removable = works + sessions > 0;

  return (
    <Modal
      open={!!campaign}
      title={`Удалить кампанию «${campaign?.title || 'без названия'}»?`}
      okText="Удалить"
      okButtonProps={{ danger: true, disabled: !plan }}
      cancelText="Отмена"
      onOk={handleOk}
      onCancel={deleting ? undefined : onClose}
      confirmLoading={deleting}
      destroyOnHidden
    >
      {planError ? (
        <Alert type="error" showIcon message="Не удалось проверить программы кампании — удаление недоступно. Попробуйте ещё раз" />
      ) : !plan ? (
        <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Text>
            {programs
              ? `Вместе с кампанией удалятся программы учеников: ${programs}.`
              : 'Программ учеников в кампании нет.'}
          </Text>
          {removable && (
            <Checkbox checked={withWorks} onChange={(e) => setWithWorks(e.target.checked)}>
              Удалить и результаты учеников по этим программам
              {works > 0 ? `, собранные для них работы: ${works}` : ''}
              {sessions > 0 ? `, выдачи остальных работ: ${sessions}` : ''}
            </Checkbox>
          )}
          {removable && withWorks && kept > 0 && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Работы, которые вы выбрали сами или выдавали кому-то ещё, останутся в «Моих работах»: {kept}.
            </Text>
          )}
          {removable && !withWorks && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Работы и результаты останутся в «Моих работах», прежние ссылки продолжат открываться.
            </Text>
          )}
          <Text type="secondary" style={{ fontSize: 12 }}>
            Работы общего задания и их выдачи классу не удаляются — это ваши работы
            из «Моих работ».
          </Text>
          <Text type="danger">Действие нельзя отменить.</Text>
        </Space>
      )}
    </Modal>
  );
}

export default function VacationCampaignList() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [campaigns, setCampaigns] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const { canDelete } = useAuth();

  const load = async () => {
    setLoading(true);
    try {
      const [c, g] = await Promise.all([api.getCampaigns(), api.getTeachingGroups({ allYears: true })]);
      setCampaigns(c);
      setGroups(g);
    } catch {
      message.error('Не удалось загрузить кампании');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreate = async (data) => {
    try {
      const rec = await api.createCampaign(data);
      message.success('Кампания создана');
      navigate(`/app/summer/campaign/${rec.id}`);
    } catch {
      message.error('Не удалось создать кампанию');
    }
  };

  // Класс после перевода на новый учебный год — это новая запись группы
  // (`prev_group` ведёт на прошлогоднюю). Кампания остаётся на старой, поэтому
  // показываем, где эти ребята учатся сейчас.
  const successorOf = useCallback(
    (groupId) => buildGroupLineage(groups, groupId).descendants.at(-1) || null,
    [groups],
  );

  // Разбиваем кампании по годам для группировки
  const byYear = useMemo(() => {
    const map = new Map();
    for (const c of campaigns) {
      const y = c.year || 0;
      if (!map.has(y)) map.set(y, []);
      map.get(y).push(c);
    }
    return [...map.entries()].sort(([a], [b]) => b - a);
  }, [campaigns]);

  return (
    <div>
      <WorkspacePageHeader
        accent="violet"
        icon={<TeamOutlined />}
        title="Каникулярные задания"
        subtitle="Кампании для классов и индивидуальные программы"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
            Новая кампания
          </Button>
        }
      />

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>
      ) : campaigns.length === 0 ? (
        <EmptyState
          title="Кампаний пока нет"
          description="Создайте кампанию, чтобы выдать каникулярное задание классу или отдельному ученику."
          action={<Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>Создать первую</Button>}
        />
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={16}>
          {byYear.map(([year, items]) => (
            <Card
              key={year}
              size="small"
              title={<Text type="secondary" style={{ fontSize: 13 }}>{year || 'Без года'}</Text>}
              styles={{ body: { padding: 0 } }}
            >
              <List
                dataSource={items}
                renderItem={(c) => (
                  <CampaignCard
                    key={c.id}
                    campaign={c}
                    successor={c.group ? successorOf(c.group) : null}
                    onClick={() => navigate(`/app/summer/campaign/${c.id}`)}
                    onDelete={canDelete ? () => setToDelete(c) : null}
                  />
                )}
              />
            </Card>
          ))}
        </Space>
      )}

      {/* Быстрый переход к индивидуальным программам (без кампании) */}
      {!loading && (
        <Card
          size="small"
          style={{ marginTop: 16 }}
          styles={{ body: { padding: '10px 16px' } }}
        >
          <Space>
            <UserOutlined style={{ color: '#999' }} />
            <Text type="secondary">Индивидуальные программы (без кампании)</Text>
            <Button size="small" type="link" onClick={() => navigate('/app/summer/individual')}>
              Перейти →
            </Button>
          </Space>
        </Card>
      )}

      <DeleteCampaignModal
        campaign={toDelete}
        onClose={() => setToDelete(null)}
        onDeleted={(id) => {
          setToDelete(null);
          setCampaigns((list) => list.filter((c) => c.id !== id));
        }}
      />

      <CreateCampaignModal
        open={modalOpen}
        groups={groups}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreate}
      />
    </div>
  );
}
