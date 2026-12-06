import { useState } from 'react';
import { Button, Dropdown, Modal } from 'antd';
import { DownOutlined, SettingOutlined } from '@ant-design/icons';

/** Редкие операции серии; открытие меню не меняет её настройки. */
export default function DailySeriesMenu({ series, canEdit, busy, show, mutate }) {
  const [confirmArchive, setConfirmArchive] = useState(false);
  const archived = series.state === 'archived';
  const items = [
    ...(canEdit ? [{ key: 'settings', label: 'Настроить инструменты результатов' }] : []),
    { key: 'history', label: 'Проверить историю прежних попыток' },
    ...(canEdit ? [
      { type: 'divider' },
      { key: 'library', label: series.save_to_library ? 'Выключить автосохранение в мои работы' : 'Сохранять опубликованные в мои работы' },
      { key: 'tools', label: series.tools_enabled ? 'Выключить инструменты результатов' : 'Включить инструменты результатов' },
      { key: 'remediation', label: series.remediation === false ? 'Разрешить работу над ошибками' : 'Запретить работу над ошибками' },
      { type: 'divider' },
      { key: 'archive', label: archived ? 'Восстановить серию' : 'Архивировать серию', danger: !archived },
    ] : []),
  ];
  const onClick = ({ key }) => {
    if (busy) return;
    if (key === 'history' || (key === 'settings' && canEdit)) show(key);
    if (!canEdit) return;
    if (key === 'library') mutate('series_library', { id: series.id, enabled: !series.save_to_library });
    if (key === 'tools') mutate('series_tools', { id: series.id, enabled: !series.tools_enabled });
    // РНО включена по умолчанию; у backend до 3.9.538 поля нет — считаем включённой.
    if (key === 'remediation') mutate('series_remediation', { id: series.id, enabled: series.remediation === false });
    if (key === 'archive') setConfirmArchive(true);
  };
  return <>
    <Dropdown trigger={['click']} placement="bottomRight" overlayClassName="edt-series-dropdown" disabled={busy} menu={{ items, onClick }}>
      <Button icon={<SettingOutlined aria-hidden="true" />} disabled={busy}>Настройки серии <DownOutlined aria-hidden="true" /></Button>
    </Dropdown>
    <Modal open={confirmArchive} title={archived ? 'Вернуть серию из архива?' : 'Архивировать серию?'}
      onCancel={() => !busy && setConfirmArchive(false)} confirmLoading={busy} cancelButtonProps={{ disabled: busy }}
      okText={archived ? 'Восстановить' : 'Архивировать'}
      onOk={() => canEdit && !busy && mutate('series_state', { id: series.id, state: archived ? 'active' : 'archived' }, () => setConfirmArchive(false))}>
      История и выданные тесты сохранятся. Новые выдачи доступны после восстановления.
    </Modal>
  </>;
}
