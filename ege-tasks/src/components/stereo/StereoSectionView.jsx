import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'antd';
import { ScissorOutlined } from '@ant-design/icons';
import StereoCanvas from './StereoCanvas';
import StereoSectionMotion from './StereoSectionMotion';
import StereoSidePane from './StereoSidePane';
import { cameraBasis, clampCamera } from '../../utils/stereo/camera';
import { describeOp } from '../../utils/stereo/commands';
import { flatTargets } from '../../utils/stereo/flat';
import { canUnfold } from '../../utils/stereo/net';
import { sectionCuts, splitSection } from '../../utils/stereo/splitSection';
import { add, dot, len, mul, norm, sub } from '../../utils/stereo/vec3';

/** Показываем грань разреза под углом, чтобы был виден объём части. */
function cutCamera(n, camera) {
  const { toViewer, right } = cameraBasis(camera);
  const tangent = sub(toViewer, mul(n, dot(toViewer, n)));
  const dir = add(n, mul(norm(len(tangent) > 1e-6 ? tangent : right), 0.85));
  return clampCamera({
    yaw: Math.atan2(dir.x, -dir.y) * 180 / Math.PI,
    pitch: Math.atan2(dir.z, Math.hypot(dir.x, dir.y)) * 180 / Math.PI,
    zoom: 1,
  }, { allowBelow: true });
}

/**
 * Локальные режимы просмотра, без операций в журнале: раздвинуть части
 * сечением, вынести плоскость рядом, показать развёртку.
 * @param sideViews — показывать «Вынести плоскость» и «Развёртку»
 * @param aside, onAside — второе окно, если им управляют снаружи (редактор)
 * @param onShare — что сейчас во втором окне, для эфира (null — закрыто)
 * @param teacherAside — второе окно учителя (sideOfRoom). Пока он ведёт
 *   (allowSplit = false), показываем ровно его; отпустил или сказал «Смотрите
 *   отсюда» — оно остаётся у ученика своим: можно крутить и закрыть
 */
export default function StereoSectionView({
  model, camera, children, allowSplit = true, resetKey, onSplit,
  sideViews = false, aside: asideProp, onAside, onShare, teacherAside = null, ...canvasProps
}) {
  const cuts = useMemo(() => (allowSplit ? sectionCuts(model) : []), [model, allowSplit]);
  const stageRef = useRef(null);
  const [selectedView, setSelection] = useState(null);
  const [transition, setMotion] = useState(null);
  const selection = allowSplit && selectedView && selectedView.model === model && selectedView.resetKey === resetKey ? selectedView : null;
  const motion = allowSplit && transition && transition.model === model && transition.resetKey === resetKey ? transition : null;
  const finishMotion = useCallback(() => setMotion(null), []);
  useEffect(() => {
    setSelection(null);
    finishMotion();
  }, [model, allowSplit, resetKey, finishMotion]);

  const [ownAside, setOwnAside] = useState(null);
  const setAside = onAside || setOwnAside;
  const views = sideViews && (allowSplit || !!teacherAside);
  const targets = useMemo(() => (views ? flatTargets(model) : []), [views, model]);
  const unfoldable = useMemo(() => views && canUnfold(model), [views, model]);
  // Плоскости учителя на чертеже может уже не быть — тогда окна нет
  const taught = teacherAside && (teacherAside.type === 'net' ? unfoldable : targets.some((t) => t.key === teacherAside.key))
    ? teacherAside : null;
  const taughtRef = useRef(taught);
  taughtRef.current = taught;
  useEffect(() => { setOwnAside(taughtRef.current); }, [allowSplit, resetKey]);
  const mine = onAside ? asideProp : ownAside;
  const wanted = views && !selection && !motion ? (allowSplit ? mine : taught) : null;
  const aside = wanted && (wanted.type === 'net' ? unfoldable : targets.length) ? wanted : null;
  const closed = !aside;
  useEffect(() => { if (closed) onShare?.(null); }, [closed, onShare]);

  const stackedLayout = () => getComputedStyle(stageRef.current).getPropertyValue('--stereo-split-stacked').trim() === '1';

  const selectCut = (cut, stacked = stackedLayout()) => {
    const parts = splitSection(model, cut);
    const initialCameras = [cutCamera(cut.n, camera), cutCamera(mul(cut.n, -1), camera)];
    const { right, up } = cameraBasis(camera);
    const screenAxis = stacked ? mul(up, -1) : right;
    // Каждая часть едет к ближайшей стороне, без обмена местами в движении.
    if (dot(sub(parts[0].center, parts[1].center), screenAxis) > 0) {
      parts.reverse();
      initialCameras.reverse();
    }
    return { id: cut.polygon.id, model, resetKey, parts, initialCameras, cameras: initialCameras };
  };

  const setPartCamera = (index, nextCamera) => {
    setSelection((current) => current && {
      ...current, cameras: current.cameras.map((c, i) => (i === index ? nextCamera : c)),
    });
  };

  const toggle = () => {
    if (motion) return;
    const opening = !selection;
    const stacked = stackedLayout();
    const selected = selection || selectCut(cuts.at(-1), stacked);
    const stage = stageRef.current;
    const rect = stage.getBoundingClientRect();
    const viewport = { width: Math.round(rect.width), height: Math.round(rect.height) };
    if (Math.min(viewport.width, viewport.height) >= 80
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMotion({ ...selected, camera, viewport, stacked, opening });
    }
    setAside(null);
    if (opening) onSplit?.();
    setSelection(opening ? selected : null);
  };

  return (
    <div className="stereo-section-view">
      <div ref={stageRef} className="stereo-section-view__stage" aria-busy={motion ? true : undefined}>
        {selection ? (
          <div key={selection.id} className="stereo-section-view__parts">
            {selection.parts.map((part, i) => (
              <StereoCanvas
                key={i}
                model={part}
                camera={selection.cameras[i]}
                onCameraChange={(nextCamera) => setPartCamera(i, nextCamera)}
                onDoubleClick={() => setPartCamera(i, selection.initialCameras[i])}
                ariaLabel={i ? 'Вторая часть тела' : 'Первая часть тела'}
                showHidden={canvasProps.showHidden}
                wheelZoom={canvasProps.wheelZoom}
                allowBelow
              />
            ))}
          </div>
        ) : (
          <div className={aside ? 'stereo-section-view__parts' : 'stereo-section-view__whole'}>
            <div className="stereo-section-view__main">
              <StereoCanvas model={model} camera={camera} {...canvasProps} />
              {children?.(false)}
            </div>
            {aside && (
              <StereoSidePane
                model={model}
                camera={camera}
                aside={aside}
                onAside={setAside}
                onShare={onShare}
                led={!allowSplit}
                showHidden={canvasProps.showHidden}
                wheelZoom={canvasProps.wheelZoom}
              />
            )}
          </div>
        )}
        {selection && children?.(true)}
        {motion && <StereoSectionMotion motion={motion} showHidden={canvasProps.showHidden} onFinish={finishMotion} />}
      </div>
      {allowSplit && (cuts.length > 0 || targets.length > 0 || unfoldable) && (
        <div className="stereo-section-view__controls">
          {cuts.length > 0 && (
            <Button
              size="small"
              icon={<ScissorOutlined />}
              onClick={toggle}
              aria-disabled={Boolean(motion)}
            >
              {selection ? 'Соединить части' : 'Раздвинуть части'}
            </Button>
          )}
          {!selection && targets.length > 0 && (
            <Button
              size="small"
              type={aside?.type === 'flat' ? 'primary' : 'default'}
              aria-pressed={aside?.type === 'flat'}
              onClick={() => setAside(aside?.type === 'flat' ? null : { type: 'flat', key: targets[0].key })}
            >
              Вынести плоскость
            </Button>
          )}
          {!selection && unfoldable && (
            <Button
              size="small"
              type={aside?.type === 'net' ? 'primary' : 'default'}
              aria-pressed={aside?.type === 'net'}
              onClick={() => setAside(aside?.type === 'net' ? null : { type: 'net' })}
            >
              Развёртка
            </Button>
          )}
          {selection && cuts.length > 1 && (
            <select
              aria-label="Секущая плоскость"
              value={selection.id}
              disabled={Boolean(motion)}
              onChange={(e) => setSelection(selectCut(cuts.find(({ polygon }) => polygon.id === e.target.value)))}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {cuts.map(({ polygon }) => (
                <option key={polygon.id} value={polygon.id}>
                  {polygon.step + 1}. {describeOp(model.opsById[polygon.id], model.opsById)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
