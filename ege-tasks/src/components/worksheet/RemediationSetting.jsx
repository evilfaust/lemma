import { useRef, useState } from 'react';
import { App, Space, Switch, Typography } from 'antd';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { api } from '../../services/pocketbase';
import { remediationBlockReason } from '../../utils/remediationAvailability';

export default function RemediationSetting({ sessions = [], onSaved, disabled = false, compact = false, label = 'Работа над ошибками' }) {
  const { message } = App.useApp();
  const auth = useOptionalAuth();
  const canEdit = auth ? auth.canEdit : true;
  const [saving, setSaving] = useState(false), lock = useRef(false);
  const eligible = sessions.filter(s => s.work && !s.mc_test && !s.trig_mc_test);
  if (!eligible.length) return null;
  const mixed = eligible.some(s => !!s.allow_remediation !== !!eligible[0].allow_remediation);
  const save = async checked => {
    if (lock.current || disabled || !canEdit) return;
    lock.current = true; setSaving(true);
    const updated = [];
    try {
      for (const session of eligible) updated.push(await api.updateSession(session.id, { allow_remediation: checked }));
      message.success(checked ? 'Работа над ошибками разрешена' : 'Работа над ошибками отключена');
    } catch (err) { message.error(err.message || 'Не удалось сохранить РНО'); }
    finally { if (updated.length) onSaved?.(updated); lock.current = false; setSaving(false); }
  };
  const blocked = eligible.filter(s => s.allow_remediation).map(s => remediationBlockReason(s)).filter(Boolean);
  return <Space wrap>
    {!compact && <Typography.Text type="secondary">{label}</Typography.Text>}
    <Switch size="small" aria-label="Разрешать работу над ошибками" checked={eligible.every(s => s.allow_remediation)}
      disabled={disabled || !canEdit} loading={saving} onChange={save} />
    <Typography.Text type="secondary">{mixed ? 'В выдачах по-разному. ' : ''}Один повторный ответ на ошибочные задания</Typography.Text>
    {blocked.length > 0 && <Typography.Text type="warning" role="status">
      {eligible.length > 1 ? 'В части выдач РНО включена, но недоступна ученикам: ' : 'РНО включена, но недоступна ученикам: '}
      {[...new Set(blocked)].join(' ')} Откройте приём ответов, проверьте срок и видимость результатов в настройках выдачи.
    </Typography.Text>}
  </Space>;
}
