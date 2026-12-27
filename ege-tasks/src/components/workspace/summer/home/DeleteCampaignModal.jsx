import { useEffect, useState } from 'react';
import { Alert, App, Checkbox, Modal, Space, Spin, Typography } from 'antd';
import { api } from '../../../../shared/services/pocketbase';
import { deleteCampaignCascade, loadCampaignDeletePlan } from '../campaignDelete';

const { Text } = Typography;

// Подтверждение удаления: сначала считаем, что уйдёт вместе с кампанией.
export default function DeleteCampaignModal({ campaign, onClose, onDeleted }) {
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
      message.success('Задание удалено');
      onDeleted(campaign.id);
    } catch {
      message.error('Не удалось удалить задание');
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
      title={`Удалить «${campaign?.title || 'без названия'}»?`}
      okText="Удалить"
      okButtonProps={{ danger: true, disabled: !plan }}
      cancelText="Отмена"
      onOk={handleOk}
      onCancel={deleting ? undefined : onClose}
      confirmLoading={deleting}
      destroyOnHidden
    >
      {planError ? (
        <Alert type="error" showIcon message="Не удалось проверить программы учеников — удаление недоступно. Попробуйте ещё раз" />
      ) : !plan ? (
        <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Text>
            {programs
              ? `Вместе с заданием удалятся программы учеников: ${programs}.`
              : 'Программ учеников в нём нет.'}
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
