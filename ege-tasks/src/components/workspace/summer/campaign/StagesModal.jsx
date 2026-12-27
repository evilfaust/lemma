import { useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Input, Modal, Popconfirm, Space, Tooltip, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { parseDate } from '../../../../shared/utils/vacationProgram';
import { nextStageNumber, stagesError, suggestStages } from '../../../../shared/utils/vacationStages';
import { plural } from '../../../../utils/plural';

const { Text } = Typography;

/**
 * Этапы кампании: название и даты. Номер этапа (`n`) учителю не показываем и не
 * меняем — на него ссылаются уже разложенные работы.
 *
 * counts — Map номер → сколько работ лежит (этап с работами не удалить: сначала
 * перенести). onSave(stages) → false, если не сохранилось: окно остаётся открытым.
 */
export default function StagesModal({ open, campaign, range, counts, shared, personal, onClose, onSave }) {
  const [stages, setStages] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const saved = campaign?.template_config?.stages || [];

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStages(saved.length ? saved.map((s) => ({ ...s })) : suggestStages({ ...range, shared, personal }));
    // Только при открытии: фоновое обновление страницы не должно стирать набранное.
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (n, data) => { setError(null); setStages((list) => list.map((s) => (s.n === n ? { ...s, ...data } : s))); };
  const add = () => setStages((list) => {
    const last = list.reduce((m, s) => (s.endDate > m ? s.endDate : m), '');
    const from = last ? dayjs(last).add(1, 'day') : dayjs(range.startDate);
    const end = dayjs(range.endDate);
    return [...list, {
      n: nextStageNumber(list, [...counts.keys()]), title: '',
      startDate: from.format('YYYY-MM-DD'), endDate: (end.isBefore(from) ? from : end).format('YYYY-MM-DD'),
    }];
  });

  const save = async (next) => {
    const problem = stagesError(next);
    if (problem) { setError(problem); return; }
    setSaving(true);
    const ok = await onSave(next.map((s) => ({ ...s, title: s.title.trim() })));
    setSaving(false);
    if (ok === false) setError('Не удалось сохранить. Проверьте связь и попробуйте ещё раз');
    else onClose();
  };

  const deadline = parseDate(campaign?.deadline);
  const lastDay = stages.reduce((m, s) => (s.endDate > m ? s.endDate : m), '');
  const afterDeadline = deadline && lastDay && dayjs(lastDay).isAfter(dayjs(deadline), 'day');

  return (
    <Modal
      open={open} title="Этапы кампании" width={660} onCancel={saving ? undefined : onClose}
      footer={[
        saved.length > 0 && (
          <Popconfirm key="weeks" title="Вернуться к неделям?" okText="Вернуться" cancelText="Отмена"
            description="Работы останутся, но разложатся по неделям каникул." onConfirm={() => save([])}>
            <Button type="link" disabled={saving} style={{ float: 'left' }}>Убрать этапы</Button>
          </Popconfirm>
        ),
        <Button key="cancel" disabled={saving} onClick={onClose}>Отмена</Button>,
        <Button key="ok" type="primary" loading={saving} disabled={!stages.length} onClick={() => save(stages)}>Сохранить</Button>,
      ]}
    >
      <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
        Ученики увидят задание по этим этапам, а работы каждого этапа нужно сдать до его последнего дня.
      </Text>
      {stages.map((s) => {
        const count = counts.get(s.n) || 0;
        return (
          <div key={s.n} className="vb-stage">
            <Input value={s.title} maxLength={80} placeholder="Например: Общая часть" aria-label="Название этапа"
              onChange={(e) => patch(s.n, { title: e.target.value })} />
            <DatePicker.RangePicker
              format="D MMM YYYY" allowClear={false}
              value={[dayjs(s.startDate), dayjs(s.endDate)]}
              onChange={(r) => r && patch(s.n, { startDate: r[0].format('YYYY-MM-DD'), endDate: r[1].format('YYYY-MM-DD') })}
            />
            <Tooltip title={count ? `В этапе ${count} ${plural(count, 'работа', 'работы', 'работ')} — сначала перенесите` : 'Удалить этап'}>
              <Button type="text" icon={<DeleteOutlined />} disabled={count > 0} aria-label="Удалить этап"
                onClick={() => setStages((list) => list.filter((x) => x.n !== s.n))} />
            </Tooltip>
          </div>
        );
      })}
      <Button size="small" icon={<PlusOutlined />} onClick={add}>Добавить этап</Button>
      <Space direction="vertical" size={8} style={{ width: '100%', marginTop: 12 }}>
        {afterDeadline && (
          <Alert type="warning" showIcon
            message={`Срок кампании — ${dayjs(deadline).format('D MMMM')}, раньше конца последнего этапа. Поправьте его в «Настройках»`} />
        )}
        {error && <Alert type="error" showIcon message={error} />}
      </Space>
    </Modal>
  );
}
