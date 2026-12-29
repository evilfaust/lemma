import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Segmented, Slider, Space, Switch, Typography } from 'antd';
import StereoCanvas from '../stereo/StereoCanvas';
import {
  bestView, evaluateScene, parseStereoBlock, sectionWidth,
} from '../../utils/stereo';
import { sheetFigure, stereoSpec } from '../../utils/twoSidedSheet';

import './figurePanel.css';

const { Text } = Typography;
// Уже этой доли радиуса тела сечение на бумаге — почти линия
const EDGE_ON = 0.2;

const sceneOf = (md, view, like) => {
  const spec = stereoSpec(sheetFigure(md, { view, key: !!like, like }));
  if (!spec) return null;
  const { scene, camera } = parseStereoBlock(spec);
  return { model: evaluateScene(scene), camera };
};

export function RangeRow({ label, value, auto, min, max, onChange, onAuto }) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <div>
      <div className="tss-panel-row">
        <Text>{label}</Text>
        <Text type="secondary">{Math.round(local)} мм{auto ? ' · авто' : ''}</Text>
        {!auto && <Button size="small" type="link" onClick={onAuto}>Авто</Button>}
      </div>
      <Slider aria-label={label} min={min} max={Math.max(min + 1, Math.floor(max))} value={local} tooltip={{ open: false }}
        onChange={setLocal} onChangeComplete={onChange} />
    </div>
  );
}

/** Ракурс: чертёж крутят мышью, на лист он уходит, когда рука остановилась. */
export function ViewEditor({ name, number, md, solution, view, own, ownNumbers, manyVariants, peers, pickFrom, onView, onDropOwn }) {
  const [only, setOnly] = useState(own);
  const [withSolution, setWithSolution] = useState(true);
  const shown = useMemo(
    () => (solution && withSolution ? sceneOf(solution, view, md) : sceneOf(md, view)), [md, solution, withSolution, view],
  );
  const [turning, setTurning] = useState(null);
  const pending = useRef(null);
  const latest = useRef(null);
  latest.current = (v) => onView(v, only);
  const flush = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { cam } = pending.current;
    pending.current = null;
    latest.current({ yaw: cam.yaw, pitch: cam.pitch });
  }, []);
  useEffect(() => flush, [flush]);
  useEffect(() => { if (!pending.current) setTurning(null); }, [view]);
  const turn = useCallback((cam) => {
    if (cam.school) return; // колёсико: масштаб на листе не меняем
    setTurning({ ...cam, zoom: 1 });
    clearTimeout(pending.current?.timer);
    pending.current = { cam, timer: setTimeout(flush, 250) };
  }, [flush]);
  const choose = (v) => { clearTimeout(pending.current?.timer); pending.current = null; setTurning(null); onView(v, only); };

  if (!shown) return null;
  const camera = turning || shown.camera;
  const narrow = solution ? sectionWidth(sceneOf(solution, view, md).model, camera) < EDGE_ON : false;
  const pickBest = () => {
    const list = pickFrom ? pickFrom() : only || !manyVariants ? [{ md, solution }] : peers;
    const found = bestView(list.map((p) => sceneOf(p.solution || p.md, 'own')?.model));
    if (found) choose(found);
  };
  const others = ownNumbers.filter((n) => n !== String(number));

  return (
    <>
      <div className="tss-panel-stage">
        <StereoCanvas model={shown.model} camera={camera} onCameraChange={turn} wheelZoom="modifier" ariaLabel={`Ракурс: ${name}`} />
      </div>
      <Text type={narrow ? 'warning' : 'secondary'} className="tss-panel-hint">
        {narrow ? 'Сечение видно почти ребром — поверните чертёж.' : 'Поверните чертёж мышью или пальцем.'}
      </Text>
      <Space wrap size={6}>
        <Button size="small" type={view === 'school' && !turning ? 'primary' : 'default'} onClick={() => choose('school')}>Как в тетради</Button>
        <Button size="small" type={view === 'own' && !turning ? 'primary' : 'default'} onClick={() => choose('own')}>Как в задаче</Button>
        <Button size="small" onClick={pickBest}>Подобрать</Button>
      </Space>
      {solution && (
        <div className="tss-panel-row">
          <Switch size="small" aria-label="Показать построение" checked={withSolution} onChange={setWithSolution} />
          <Text>Построение из решения — только здесь</Text>
        </div>
      )}
      {manyVariants && (
        <div>
          <Segmented size="small" block aria-label="Где менять ракурс" value={only ? 'one' : 'all'}
            options={[{ value: 'all', label: 'Во всех вариантах' }, { value: 'one', label: 'Только в этом' }]}
            onChange={(v) => { flush(); setOnly(v === 'one'); if (v === 'all' && own) onDropOwn(); }} />
          {others.length > 0 && (
            <Text type="secondary" className="tss-panel-hint">Свой ракурс у вариантов: {others.join(', ')}.</Text>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Панель чертежа двустороннего листа: ракурс, величина, место.
 * @param size — { value, auto, min, max, onChange(мм), onAuto }
 * @param toggle — { label, checked, onChange } — «во всю ширину» / «под списком»
 * @param view — props ViewEditor или null (чертёж не стерео)
 */
export default function TwoSidedFigurePanel({ name, size, toggle, view }) {
  return (
    <div className="tss-panel">
      <Text strong>Чертёж: {name}{view?.manyVariants ? ` · вариант ${view.number}` : ''}</Text>
      {view && <ViewEditor name={name} {...view} />}
      <RangeRow label="Высота чертежа" {...size} />
      {toggle && (
        <div className="tss-panel-row">
          <Switch size="small" aria-label={toggle.label} checked={toggle.checked} onChange={toggle.onChange} />
          <Text>{toggle.label}</Text>
        </div>
      )}
      <Text type="secondary" className="tss-panel-hint">Размер и место — одинаковые во всех вариантах.</Text>
    </div>
  );
}
