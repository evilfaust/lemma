import { useMemo, useState } from 'react';
import { App, Button, Select, Space } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { CUBE_MANUAL_GROUPS, cubeManual } from '../../utils/stereo/cubeManuals';
import { CUBE_MANUAL_SET_TITLE } from '../../utils/stereo/manualSetLink';
import { initialManualStep } from '../../utils/stereo/room';
import StereoStepsModal from './StereoStepsModal';
import CubeManualAssignment from './CubeManualAssignment';

export default function CubeManualCatalog({ list, canEdit, onSaved }) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const manual = useMemo(() => cubeManual(index), [index]);
  const { title, note, source, scene, camera } = manual;
  const saved = list?.some((item) => item.title === title);

  const save = async () => {
    setSaving(true);
    try {
      const record = await api.createStereoScene({ title, note, scene, camera });
      onSaved(record);
      message.success('Пособие сохранено в библиотеку');
    } catch (error) {
      message.error(error?.message || 'Не удалось сохранить пособие');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Button block onClick={() => setOpen(true)}>{CUBE_MANUAL_SET_TITLE}</Button>
        {canEdit && <Button block onClick={() => setAssigning(true)}>Назначить подборку классу или ученику</Button>}
      </Space>
      {assigning && <CubeManualAssignment onClose={() => setAssigning(false)} />}
      <StereoStepsModal
        open={open}
        onClose={() => setOpen(false)}
        title="Сечения куба"
        scene={scene}
        camera={camera}
        firstStep={initialManualStep(scene)}
        header={(
          <>
            <div onKeyDown={(event) => event.stopPropagation()}>
              <Select
                aria-label="Пособие по сечениям куба"
                style={{ width: '100%' }}
                value={index}
                options={CUBE_MANUAL_GROUPS}
                onChange={setIndex}
                disabled={saving}
              />
            </div>
            <p>{note}{source && <small> · {source}</small>}</p>
          </>
        )}
        footer={canEdit && (
          <Button disabled={saved || !list} loading={saving} onClick={save}>
            {saved ? 'Уже в библиотеке' : 'Сохранить в мою библиотеку'}
          </Button>
        )}
      />
    </>
  );
}
