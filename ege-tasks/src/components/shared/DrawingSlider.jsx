import { useMemo, useRef, useState } from 'react';
import { Button, Select, Slider } from 'antd';

const show = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Ползунок редактора чертежей (стереометрия и планиметрия): точка едет по
 * линии или меняется размер, а всё построенное перестраивается следом. Одно
 * движение — одна запись в «Отменить».
 * @param getTargets — (scene) => [{ key, group, label, value, min, max, step, unit? }]
 * @param groups — [[ключ, подпись]]
 * @param onStart, onChange(key, value), onEnd
 */
export default function DrawingSlider({
  getTargets, groups, openLabel, emptyText, scene, disabled, onStart, onChange, onEnd,
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const targets = useMemo(() => (open ? getTargets(scene) : []), [open, scene, getTargets]);
  const target = targets.find((t) => t.key === picked) || targets[0];
  // Границы держим, пока ползунок едет: иначе шкала меняется под рукой
  const moving = useRef(null);
  if (!open) {
    return <Button size="small" onClick={() => setOpen(true)} style={{ alignSelf: 'flex-start' }}>{openLabel}</Button>;
  }
  const range = moving.current?.key === target?.key ? moving.current : target;
  return (
    <div className="stereo-slider" role="group" aria-label="Ползунок">
      <div className="stereo-slider__head">
        <strong>Ползунок</strong>
        <Button size="small" type="text" onClick={() => setOpen(false)}>Свернуть</Button>
      </div>
      {!target ? <span>{emptyText}</span> : (
        <>
          <Select
            size="small"
            aria-label="Что двигать"
            value={target.key}
            onChange={setPicked}
            options={groups.map(([key, label]) => ({
              label, options: targets.filter((t) => t.group === key).map((t) => ({ value: t.key, label: t.label })),
            })).filter((g) => g.options.length)}
          />
          <div className="stereo-slider__row">
            <Slider
              min={range.min}
              max={range.max}
              step={range.step}
              value={target.value}
              disabled={disabled}
              tooltip={{ formatter: null }}
              ariaLabelForHandle={target.label}
              onChange={(v) => {
                if (moving.current?.key !== target.key) { moving.current = target; onStart(); }
                onChange(target.key, v);
              }}
              onChangeComplete={() => {
                if (!moving.current) return;
                moving.current = null;
                onEnd();
              }}
            />
            <output>{show(target.value)}{target.unit || ''}</output>
          </div>
        </>
      )}
    </div>
  );
}
