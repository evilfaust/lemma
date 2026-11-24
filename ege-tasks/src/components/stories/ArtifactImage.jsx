import { useEffect, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import { ARTIFACT_ART } from '../../utils/storyArtifacts';
import './artifacts.css';

export default function ArtifactImage({ artifact, decorative = false }) {
  const [state, setState] = useState({ key: '', url: '', failed: false });
  const key = `${artifact.id}/${artifact.image || ''}`;
  useEffect(() => {
    if (!artifact.image) return undefined;
    let active = true, url = ''; const controller = new AbortController();
    setState({ key, url: '', failed: false });
    api.getStoryArtifactImage(artifact, { signal: controller.signal }).then(blob => {
      if (active) { url = URL.createObjectURL(blob); setState({ key, url, failed: false }); }
    }).catch(() => { if (active && !controller.signal.aborted) setState({ key, url: '', failed: true }); });
    return () => { active = false; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [key]);
  const art = ARTIFACT_ART[artifact.builtin_key];
  const description = decorative ? {} : { role: 'img', 'aria-label': artifact.title };
  if (artifact.image) return <div className="artifact-image" {...description} aria-hidden={decorative || undefined}>
    {state.key === key && state.url ? <img src={state.url} alt="" /> : <span className="artifact-image-status">{state.key === key && state.failed ? 'Изображение недоступно' : 'Загрузка…'}</span>}
  </div>;
  if (!art) return <div className="artifact-image" {...description} aria-hidden={decorative || undefined}><span className="artifact-image-status">Нет изображения</span></div>;
  const [sheet, index] = art, rows = sheet === 'first' ? 2 : 3;
  return <div className="artifact-image artifact-image--atlas" {...description} aria-hidden={decorative || undefined} style={{
    backgroundImage: `url(/artifacts/${sheet}.png)`, backgroundSize: `300% ${rows * 100}%`,
    backgroundPosition: `${index % 3 * 50}% ${Math.floor(index / 3) / (rows - 1) * 100}%`,
  }} />;
}
