import { useEffect, useMemo, useState } from 'react';
import { makeProjector } from '../../utils/stereo/camera';
import { renderStereo } from '../../utils/stereo/render';
import { StereoFrame } from './StereoCanvas';

const DURATION_MS = 480;
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

const projector = (model, camera, viewport) => makeProjector(camera, {
  ...viewport, center: model.viewCenter || model.center, radius: model.radius || model.body.size / 2,
});

function layoutParts(viewport, stacked) {
  const { width, height } = viewport;
  const half = ((stacked ? height : width) - 1) / 2;
  return [0, half + 1].map((offset) => ({
    x: stacked ? 0 : offset,
    y: stacked ? offset : 0,
    width: stacked ? width : Math.round(half),
    height: stacked ? Math.round(half) : height,
  }));
}

/** Обе модели начинают в общей проекции и приходят в свои окна и ракурсы. */
export default function StereoSectionMotion({ motion, showHidden, onFinish }) {
  const { model, camera, parts, cameras, viewport, stacked, opening } = motion;
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / DURATION_MS));
      if (t >= 1) {
        onFinish();
        return;
      }
      setProgress(t);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [onFinish]);

  const { joinedFrame, joined, endpoints } = useMemo(() => {
    const joined = projector(model, camera, viewport);
    const tiles = layoutParts(viewport, stacked);
    const endpoints = parts.map((part, i) => {
      const tile = tiles[i];
      const split = projector(part, cameras[i], tile);
      return {
        tile,
        start: joined.project(part.center),
        end: { x: tile.x + split.cx, y: tile.y + split.cy },
        scale: split.scale,
        baseScale: projector(part, { zoom: 1 }, viewport).scale,
      };
    });
    return { joinedFrame: renderStereo(model, camera, viewport, { showHidden }), joined, endpoints };
  }, [model, camera, viewport, stacked, parts, cameras, showHidden]);

  const t = ease(opening ? progress : 1 - progress);
  const partOpacity = ease(Math.min(1, t / 0.18));
  return (
    <svg
      className="stereo-section-view__motion"
      width={viewport.width}
      height={viewport.height}
      viewBox={`0 0 ${viewport.width} ${viewport.height}`}
      aria-hidden="true"
    >
      {partOpacity < 1 && <g opacity={1 - partOpacity}><StereoFrame frame={joinedFrame} /></g>}
      {partOpacity > 0 && parts.map((part, i) => {
        const { tile, start, end, scale, baseScale } = endpoints[i];
        const target = cameras[i];
        const yawDelta = ((target.yaw - camera.yaw + 540) % 360) - 180;
        const partFrame = renderStereo(part, {
          yaw: camera.yaw + yawDelta * t,
          pitch: mix(camera.pitch, target.pitch, t),
          zoom: mix(joined.scale, scale, t) / baseScale,
        }, viewport, { showHidden });
        const x = mix(start.x, end.x, t) - joined.cx;
        const y = mix(start.y, end.y, t) - joined.cy;
        const clipX = tile.x * t;
        const clipY = tile.y * t;
        const clipW = mix(viewport.width, tile.width, t);
        const clipH = mix(viewport.height, tile.height, t);
        return (
          <svg
            key={i}
            x={clipX}
            y={clipY}
            width={clipW}
            height={clipH}
            viewBox={`${clipX} ${clipY} ${clipW} ${clipH}`}
            overflow="hidden"
          >
            <g transform={`translate(${x} ${y})`} opacity={partOpacity}>
              <StereoFrame frame={partFrame} />
            </g>
          </svg>
        );
      })}
    </svg>
  );
}
