import { useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import { CUBE_MANUAL_GROUPS, cubeManual } from '../../utils/stereo/cubeManuals';
import { CUBE_MANUAL_SET_TITLE } from '../../utils/stereo/manualSetLink';
import { StereoManualPlayer } from './StudentStereoManual';

export default function StudentCubeManualSet({ id }) {
  const [access, setAccess] = useState('loading');
  const [index, setIndex] = useState(0);
  const manual = useMemo(() => access === 'allowed' ? cubeManual(index) : null, [access, index]);

  useEffect(() => {
    let alive = true;
    api.getAssignedCubeManuals(id).then((record) => {
      if (alive) setAccess(record ? 'allowed' : 'denied');
    }).catch(() => { if (alive) setAccess('error'); });
    return () => { alive = false; };
  }, [id]);

  return (
    <StereoManualPlayer
      key={manual ? index : 'unavailable'}
      rec={access === 'loading' ? undefined : manual}
      title={CUBE_MANUAL_SET_TITLE}
      navigation={manual && (
        <label className="ssb__manual-set-picker">
          <span>Построение</span>
          <select
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {CUBE_MANUAL_GROUPS.map(({ label, options }) => (
              <optgroup key={label} label={label}>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      unavailable={access === 'error' ? <p>Не удалось загрузить подборку. Обновите страницу.</p>
        : <p>Подборка недоступна для этого аккаунта. Проверьте, под каким логином вошли.</p>}
    />
  );
}
