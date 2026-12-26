import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import StereoSectionView from './StereoSectionView';
import { evaluateScene } from '../../utils/stereo/scene';
import { DEFAULT_CAMERA, clampCamera } from '../../utils/stereo/camera';
import { describeOp } from '../../utils/stereo/commands';
import { initialManualStep, sceneOfRoom } from '../../utils/stereo/room';
import './stereo.css';
import { CabinetLink } from '../../student/pwa/InstallApp';
import BootSpinner from '../../student/pwa/BootSpinner';

// Планиметрический чертёж лежит в той же коллекции (kind = 'planim') и
// открывается по той же ссылке — у него свой холст, грузится только по нужде.
const StudentPlanimManual = lazy(() => import('../planim/StudentPlanimManual'));

/**
 * Пошаговое пособие: student.oipav.ru/s/<id> — сохранённый чертёж, который
 * учитель открыл ученикам. Ученик листает шаги (◀ ▶ или стрелки) и крутит
 * чертёж сам; строить здесь нечего — строить он учится в тетради.
 */
export default function StudentStereoManual({ id }) {
  const [rec, setRec] = useState(undefined); // undefined — грузим, null — недоступно

  useEffect(() => {
    let alive = true;
    setRec(undefined);
    api.getPublicStereoScene(id)
      .then((r) => alive && setRec(r))
      .catch(() => alive && setRec(null));
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    if (rec?.kind === 'planim' && rec.title) document.title = `${rec.title} — Lemma`;
  }, [rec]);

  if (rec?.kind === 'planim') {
    return <Suspense fallback={<BootSpinner />}><StudentPlanimManual rec={rec} /></Suspense>;
  }
  return <StereoManualPlayer key={rec?.id || 'empty'} rec={rec} />;
}

export function StereoManualPlayer({ rec, title = rec?.title, navigation, unavailable }) {
  const [step, setStep] = useState(0);
  const [camera, setCamera] = useState(() => (
    rec?.camera ? clampCamera({ ...DEFAULT_CAMERA, ...rec.camera }) : DEFAULT_CAMERA
  ));
  const [flashStep, setFlashStep] = useState(null);
  const scene = sceneOfRoom(rec);
  const first = initialManualStep(scene);
  const total = (scene?.ops.length || 0) - first;
  const model = useMemo(() => {
    if (!scene) return null;
    try { return evaluateScene(scene, { upTo: first + step }); } catch { return null; }
  }, [scene, first, step]);

  const go = (k) => {
    const n = Math.max(0, Math.min(total, k));
    setStep(n);
    setFlashStep(n > 0 ? first + n - 1 : null);
  };

  useEffect(() => {
    if (flashStep == null) return undefined;
    const t = setTimeout(() => setFlashStep(null), 1800);
    return () => clearTimeout(t);
  }, [flashStep]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(step + 1);
      if (e.key === 'ArrowLeft') go(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (title) document.title = `${title} — Lemma`;
  }, [title]);

  const current = step > 0 && model ? model.steps[first + step - 1] : null;

  return (
    <div className="ssb">
      <header className="ssb__head ssb__head--manual">
        <CabinetLink />
        <span className="ssb__brand">{title || 'Lemma · Стереометрия'}</span>
        {total > 0 && <span className="ssb__off">шаг {step} из {total}</span>}
      </header>

      {navigation}
      {rec?.note && step === 0 && <div className="ssb__banner">{rec.note}</div>}
      <main className="ssb__stage">
        {model ? (
          <StereoSectionView
            model={model}
            camera={camera}
            onCameraChange={setCamera}
            sideViews
            flashStep={flashStep}
            className="ssb__canvas"
            ariaLabel="Чертёж — его можно поворачивать"
          />
        ) : (
          <div className="ssb__empty">
            {rec === undefined
              ? <div className="ssb__spinner" aria-hidden />
              : unavailable || (
                <>
                  <p><b>Пособие недоступно</b></p>
                  <p>Учитель закрыл ссылку или удалил чертёж.</p>
                </>
              )}
          </div>
        )}
      </main>

      {model && (
        <footer className="ssb__foot ssb__foot--manual">
          <button type="button" className="ssb__nav" onClick={() => go(step - 1)} disabled={step <= 0} aria-label="Предыдущий шаг">◀</button>
          <div className="ssb__step">
            {current
              ? <>Шаг {step}: {describeOp(current.op, model.opsById)}</>
              : `${first ? 'Исходные данные на чертеже.' : 'Сначала — само тело.'} Покрутите его и листайте шаги ▶`}
            {current?.op.note && <span className="ssb__note">{current.op.note}</span>}
          </div>
          <button type="button" className="ssb__nav" onClick={() => go(step + 1)} disabled={step >= total} aria-label="Следующий шаг">▶</button>
        </footer>
      )}
    </div>
  );
}
