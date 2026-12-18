import { useEffect, useState } from 'react';
import { Button } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { TRAINERS, trainerPath } from '../../../utils/lab/trainers';

// Без импорта тренажёров: карточка живёт в стартовом чанке кабинета,
// генераторы туда тянуть незачем (числа уровней — из лёгкого реестра).
const levelsDone = (p) => Object.keys(p?.best || {}).length;
const starsOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.stars || 0), 0);

function status(t, p) {
  const run = Object.entries(p?.run || {})[0];
  if (run) return { text: `Уровень ${run[0]}: задание ${run[1].taskNo + 1} из ${t.tasksPerLevel}`, action: 'Продолжить' };
  if (levelsDone(p)) return { text: `Пройдено уровней: ${levelsDone(p)} из ${t.levelCount} · ★ ${starsOf(p)}`, action: 'Открыть' };
  return { text: `${t.levelCount} уровней по ${t.tasksPerLevel} заданий`, action: p?.tasks ? 'Открыть' : 'Начать' };
}

// Карточки тренажёров на главной ученика. Нет класса с тренажёром — блока
// нет; хука на сервере нет (404) — тоже: обычный кабинет работает как прежде.
export default function StudentTrainersFeed({ studentId, onPresence }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!api.getMyLabTrainers) return undefined;
    api.getMyLabTrainers()
      .then(res => {
        if (!alive) return;
        setData(res);
        onPresence?.(TRAINERS.some(t => res?.trainers?.[t.key]?.enabled));
      })
      .catch(e => { if (e?.status && e.status !== 404) console.warn('[lab-trainer] Не удалось загрузить тренажёры', e.status); });
    return () => { alive = false; };
  }, [studentId, onPresence]);
  const open = TRAINERS.filter(t => data?.trainers?.[t.key]?.enabled);
  if (!open.length) return null;
  return (
    <section className="sh-section" aria-label={open.length > 1 ? 'Тренажёры' : 'Тренажёр'}>
      <div className="sh-section-head"><h2 className="sh-section-title">{open.length > 1 ? 'Тренажёры' : 'Тренажёр'}</h2></div>
      <div className="sh-card sh-list">
      {open.map(t => {
        const st = status(t, data.trainers[t.key].progress);
        return (
          <div className="sh-todo" key={t.key}>
            <div className="sh-todo-main">
              <div className="sh-todo-title">{t.title}</div>
              <div className="sh-todo-due">{st.text}</div>
            </div>
            <Button size="small" className="sh-btn" href={trainerPath(t.key)} aria-label={`${st.action}: ${t.title}`}>{st.action}</Button>
          </div>
        );
      })}
      </div>
    </section>
  );
}
