import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'antd';
import { ScissorOutlined } from '@ant-design/icons';
import StereoCanvas from './StereoCanvas';
import StereoSectionMotion from './StereoSectionMotion';
import { cameraBasis, clampCamera } from '../../utils/stereo/camera';
import { describeOp } from '../../utils/stereo/commands';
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

/** Раздвижение — локальный режим просмотра модели, без операций в журнале. */
export default function StereoSectionView({
  model, camera, children, allowSplit = true, resetKey, onSplit, ...canvasProps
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
        ) : <StereoCanvas model={model} camera={camera} {...canvasProps} />}
        {children?.(Boolean(selection))}
        {motion && <StereoSectionMotion motion={motion} showHidden={canvasProps.showHidden} onFinish={finishMotion} />}
      </div>
      {cuts.length > 0 && (
        <div className="stereo-section-view__controls">
          <Button
            size="small"
            icon={<ScissorOutlined />}
            onClick={toggle}
            aria-disabled={Boolean(motion)}
          >
            {selection ? 'Соединить части' : 'Раздвинуть части'}
          </Button>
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
