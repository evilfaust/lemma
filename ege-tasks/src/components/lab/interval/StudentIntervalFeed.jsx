import { useEffect, useState } from 'react';
import { Button } from 'antd';
import { api } from '../../../shared/services/pocketbase';

// Числа — без импорта генератора: карточка живёт в стартовом чанке кабинета,
// ядро метода интервалов туда тянуть незачем (сверяет labIntervalStudent.test).
export const FEED_LEVEL_COUNT = 10;
export const FEED_TASKS_PER_LEVEL = 5;
const levelsDone = (p) => Object.keys(p?.best || {}).length;
const starsOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.stars || 0), 0);

export const INTERVAL_TRAINER_PATH = '/student/lab-interval';

// Карточка тренажёра на главной ученика. Нет класса с тренажёром — блока нет;
// хука на сервере нет (404) — тоже: обычный кабинет работает как прежде.
export default function StudentIntervalFeed({ studentId, onPresence }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!api.getMyLabInterval) return undefined;
    api.getMyLabInterval()
      .then(res => { if (alive) { setData(res); onPresence?.(!!res?.enabled); } })
      .catch(e => { if (e?.status && e.status !== 404) console.warn('[lab-interval] Не удалось загрузить тренажёр', e.status); });
    return () => { alive = false; };
  }, [studentId, onPresence]);
  if (!data?.enabled) return null;
  const p = data.progress;
  const run = Object.entries(p?.run || {})[0];
  const status = run
    ? `Уровень ${run[0]}: задание ${run[1].taskNo + 1} из ${FEED_TASKS_PER_LEVEL}`
    : levelsDone(p) ? `Пройдено уровней: ${levelsDone(p)} из ${FEED_LEVEL_COUNT} · ★ ${starsOf(p)}` : '10 уровней по 5 заданий';
  return (
    <section className="sh-section" aria-label="Тренажёр">
      <div className="sh-section-head"><h2 className="sh-section-title">Тренажёр</h2></div>
      <div className="sh-todo">
        <div className="sh-todo-main">
          <div className="sh-todo-title">Метод интервалов</div>
          <div className="sh-todo-due">{status}</div>
        </div>
        <Button size="small" className="sh-btn" href={INTERVAL_TRAINER_PATH}>{run ? 'Продолжить' : p?.tasks ? 'Открыть' : 'Начать'}</Button>
      </div>
    </section>
  );
}
