import { useEffect, useState } from 'react';
import { Spin } from 'antd';
import { api } from '../../shared/services/pocketbase';

export function useStoryAsset(record, field = 'media', filename = '', refresh = 0) {
  const [state, setState] = useState({ key: '', url: '', error: '' });
  const key = `${record?.id || ''}/${field}/${filename || record?.[field] || ''}/${refresh}`;
  useEffect(() => {
    if (!record?.id || (!filename && !record[field])) return undefined;
    const controller = new AbortController(); let url = '', active = true;
    setState({ key, url: '', error: '' });
    if (field === 'media' && !filename && record.media_kind === 'video' && typeof api.getStoryStreamUrl === 'function') {
      // Видео не скачиваем целиком: браузер сам дозапрашивает куски по ссылке.
      api.getStoryStreamUrl(record, field).then(stream => { if (active) setState({ key, url: stream, error: '' }); })
        .catch(error => { if (active) setState({ key, url: '', error: error.message || 'Файл недоступен' }); });
      return () => { active = false; };
    }
    const request = field === 'photos' ? api.getStorySolution(record, filename, { signal: controller.signal }) : api.getStoryMedia(record, field, { signal: controller.signal });
    request.then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob); setState({ key, url, error: '' });
    }).catch(error => { if (active && !controller.signal.aborted) setState({ key, url: '', error: error.message || 'Файл недоступен' }); });
    return () => { active = false; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [key]); // Ключ включает имя текущего файла: замена не оставляет прежнее изображение.
  return state.key === key ? state : { url: '', error: '' };
}
export function StoryImage({ record, field = 'poster', filename = '', alt = '', ...props }) {
  const { url, error } = useStoryAsset(record, field, filename);
  if (error) return <span role="status">{error}</span>;
  return url ? <img src={url} alt={alt} {...props} /> : <Spin size="small" aria-label="Загрузка изображения" />;
}
