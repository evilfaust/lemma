import { useEffect, useRef } from 'react';
import { Button } from 'antd';

/**
 * Маркер конца частично отрисованного списка (v3.9.555): когда он подходит к
 * экрану (с запасом `margin`), вызывает `onMore`. Кнопка — на случай, если
 * IntersectionObserver нет (старый браузер, тесты) или прокрутки не случилось.
 *
 * Родитель обязан менять `key` после каждой порции: свежий наблюдатель сразу
 * сообщает текущее пересечение, и на высоком экране порции догружаются
 * подряд, пока маркер не уйдёт за край.
 */
export default function LoadMoreSentinel({ onMore, label = 'Показать ещё', margin = '800px' }) {
  const ref = useRef(null);
  const onMoreRef = useRef(onMore);
  onMoreRef.current = onMore;

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        onMoreRef.current?.();
      }
    }, { rootMargin: margin });
    observer.observe(node);
    return () => observer.disconnect();
  }, [margin]);

  return (
    <div ref={ref} className="wm-load-more">
      <Button onClick={() => onMoreRef.current?.()}>{label}</Button>
    </div>
  );
}
