import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import StereoCanvas from './StereoCanvas';
import { clampCamera } from '../../utils/stereo/camera';
import { prettyName } from '../../utils/stereo/bodies';
import { coordNumber } from '../../utils/stereo/coords';
import { pickPoint } from '../../utils/stereo/render';
import { FLAT_CAMERA, flatModel, flatTargets } from '../../utils/stereo/flat';
import {
  netCamera, netContent, netModel, netPath, netVariants,
} from '../../utils/stereo/net';

const OPEN_MS = 1500;
const ease = (t) => t * t * (3 - 2 * t);
const stopKeys = (e) => e.stopPropagation(); // буквы не должны выбирать инструмент редактора

/** Плоскость отдельно, в натуральной форме: крутится только в своей плоскости. */
function FlatPane({ model, target, onTarget, ...canvas }) {
  const targets = useMemo(() => flatTargets(model), [model]);
  const [whole, setWhole] = useState(true); // вся плоскость или только сама грань
  const full = useMemo(() => flatModel(model, target), [model, target]);
  const flat = useMemo(() => (whole ? full : flatModel(model, target, { whole: false })), [whole, full, model, target]);
  const [camera, setCamera] = useState(FLAT_CAMERA);
  useEffect(() => setCamera(FLAT_CAMERA), [target]);
  const turn = useCallback((c) => setCamera({ ...c, pitch: 90 }), []);
  const groups = [['Сечения и плоскости', true], ['Грани', false]]
    .map(([label, section]) => [label, targets.filter((t) => t.section === section)])
    .filter(([, list]) => list.length);
  return (
    <>
      {flat ? (
        <StereoCanvas
          model={flat}
          camera={camera}
          onCameraChange={turn}
          onDoubleClick={() => setCamera(FLAT_CAMERA)}
          ariaLabel="Вынесенная плоскость в натуральной форме"
          {...canvas}
        />
      ) : <div className="stereo-side__empty">Этой плоскости на чертеже сейчас нет</div>}
      <div className="stereo-side__bar">
        <select aria-label="Какую плоскость вынести" value={flat ? target : ''} onChange={(e) => onTarget(e.target.value)} onKeyDown={stopKeys}>
          {!flat && <option value="" disabled>Выберите плоскость</option>}
          {groups.map(([label, list]) => (
            <optgroup key={label} label={label}>
              {list.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </optgroup>
          ))}
        </select>
        {full?.outside && (
          <label className="stereo-side__check">
            <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
            Вся плоскость
          </label>
        )}
      </div>
    </>
  );
}

/** Развёртка: раскрывается от тела, на ней можно провести отрезок. */
function NetPane({ model, camera, showValues, ...canvas }) {
  const variants = netVariants(model.body);
  const [kind, setKind] = useState(variants[0].key);
  const [t, setT] = useState(0);
  const [turned, setTurned] = useState(null); // ракурс, который выбрали сами
  const [picked, setPicked] = useState([]);
  const raf = useRef(0);
  const timer = useRef(0);
  const { plan } = variants.find((v) => v.key === kind) || variants[0];
  const content = useMemo(() => netContent(model, plan), [model, plan]);
  const path = useMemo(() => (picked.length === 2 ? netPath(model, plan, content, picked) : null), [model, plan, content, picked]);
  const shown = useMemo(() => netModel(model, plan, content, ease(t), path?.whole ? path : null), [model, plan, content, t, path]);

  const stop = useCallback(() => { cancelAnimationFrame(raf.current); clearTimeout(timer.current); }, []);
  const play = useCallback((to) => {
    stop();
    setTurned(null);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setT(to); return; }
    let prev = null;
    const tick = (now) => {
      const step = prev == null ? 0 : (now - prev) / OPEN_MS;
      prev = now;
      setT((cur) => (to > cur ? Math.min(to, cur + step) : Math.max(to, cur - step)));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    // Кадры могли не идти (вкладка в фоне) — в конце всё равно ставим итог
    timer.current = setTimeout(() => { cancelAnimationFrame(raf.current); setT(to); }, OPEN_MS + 300);
  }, [stop]);
  useEffect(() => { play(1); return stop; }, [play, stop]);

  const own = useMemo(() => {
    const end = netCamera(plan);
    const k = ease(t);
    const dYaw = ((end.yaw - camera.yaw + 540) % 360) - 180;
    return clampCamera({
      yaw: camera.yaw + dYaw * k, pitch: camera.pitch + (end.pitch - camera.pitch) * k, zoom: 1,
    }, { allowBelow: true });
  }, [plan, t, camera]);

  const pick = ({ x, y, frame }) => {
    const key = pickPoint(frame, x, y, 16);
    if (!key) return;
    setPicked((list) => (list.length === 1 && list[0] !== key ? [list[0], key] : [key]));
  };
  const highlight = useMemo(() => ({ points: new Set(picked), lines: new Set() }), [picked]);
  let hint = 'Кликните по двум точкам — проведём между ними отрезок';
  if (picked.length === 1) hint = 'Теперь вторая точка';
  if (path) {
    const name = `${prettyName(path.from)}${prettyName(path.to)}`;
    if (!path.whole) hint = `Отрезок ${name} выходит за развёртку — выберите другую копию точки${variants.length > 1 ? ' или другую развёртку' : ''}`;
    else if (showValues) hint = `Путь ${name} по поверхности: ${coordNumber(path.length).plain}${coordNumber(path.length).plain.includes('√') ? ` ≈ ${String(Math.round(path.length * 100) / 100).replace('.', ',')}` : ''}`;
    else hint = `Путь ${name} по поверхности — сложите развёртку и посмотрите на теле`;
  }

  return (
    <>
      <StereoCanvas
        model={shown}
        camera={turned || own}
        onCameraChange={setTurned}
        onClick={pick}
        onDoubleClick={() => setTurned(null)}
        highlight={highlight}
        ariaLabel="Развёртка тела"
        allowBelow
        {...canvas}
      />
      <div className="stereo-side__hint" role="status">{hint}</div>
      <div className="stereo-side__bar">
        <Button size="small" onClick={() => play(t > 0.5 ? 0 : 1)}>{t > 0.5 ? 'Сложить' : 'Развернуть'}</Button>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(t * 100)}
          aria-label="Насколько развёрнуто"
          onChange={(e) => { stop(); setTurned(null); setT(Number(e.target.value) / 100); }}
        />
        {variants.length > 1 && (
          <select aria-label="Вид развёртки" value={kind} onChange={(e) => { setKind(e.target.value); setPicked([]); setTurned(null); }} onKeyDown={stopKeys}>
            {variants.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
          </select>
        )}
      </div>
    </>
  );
}

/**
 * Второе окно рядом с чертежом: вынесенная плоскость или развёртка. Живёт
 * только на этом экране — в шаги построения и в эфир не попадает, но
 * пересчитывается вместе с чертежом (точку двигают — меняется и здесь).
 * @param aside — { type: 'flat', key } | { type: 'net' }
 */
export default function StereoSidePane({
  model, camera, aside, onAside, showHidden, wheelZoom,
}) {
  const canvas = { showHidden, wheelZoom };
  return (
    <div className="stereo-side">
      {aside.type === 'net'
        ? <NetPane key={model.body.spec.kind} model={model} camera={camera} showValues={showHidden} {...canvas} />
        : <FlatPane model={model} target={aside.key} onTarget={(key) => onAside({ type: 'flat', key })} {...canvas} />}
      <Button
        className="stereo-side__close"
        size="small"
        type="text"
        icon={<CloseOutlined />}
        onClick={() => onAside(null)}
        aria-label="Закрыть второе окно"
      />
    </div>
  );
}
