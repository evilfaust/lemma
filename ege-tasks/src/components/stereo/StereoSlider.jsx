import { useMemo, useRef, useState } from 'react';
import { Button, Select, Slider } from 'antd';
import { sliderTargets } from '../../utils/stereo/slider';

const GROUPS = [['point', 'Точки'], ['size', 'Размеры тела']];
const show = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Ползунок редактора: точка едет по отрезку или меняется размер тела, а всё
 * построенное перестраивается следом. Одно движение — одна запись в «Отменить».
 * @param onStart, onChange(key, value), onEnd
 */
export default function StereoSlider({
  scene, disabled, onStart, onChange, onEnd,
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const targets = useMemo(() => (open ? sliderTargets(scene) : []), [open, scene]);
  const target = targets.find((t) => t.key === picked) || targets[0];
  // Границы держим, пока ползунок едет: иначе шкала меняется под рукой
  const moving = useRef(null);
  if (!open) {
    return <Button size="small" onClick={() => setOpen(true)} style={{ alignSelf: 'flex-start' }}>Ползунок: точка или размер</Button>;
  }
  const range = moving.current?.key === target?.key ? moving.current : target;
  return (
    <div className="stereo-slider" role="group" aria-label="Ползунок">
      <div className="stereo-slider__head">
        <strong>Ползунок</strong>
        <Button size="small" type="text" onClick={() => setOpen(false)}>Свернуть</Button>
      </div>
      {!target ? <span>Поставьте точку на ребро — её можно будет двигать</span> : (
        <>
          <Select
            size="small"
            aria-label="Что двигать"
            value={target.key}
            onChange={setPicked}
            options={GROUPS.map(([key, label]) => ({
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
            <output>{show(target.value)}</output>
          </div>
        </>
      )}
    </div>
  );
}
