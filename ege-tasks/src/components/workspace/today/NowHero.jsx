import { useMemo } from 'react';
import { CheckSquareOutlined, EditOutlined, FileOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { lessonProgress, lessonStartEnd } from '../lessonTime';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function dayWord(start, now) {
  if (dayjs(start).isSame(dayjs(now).add(1, 'day'), 'day')) return 'Завтра';
  return cap(dayjs(start).format('dddd, D MMMM'));
}

function eyebrow(phase, start, end, now) {
  if (phase === 'live') return `Идёт сейчас · до ${dayjs(end).format('HH:mm')}`;
  if (phase === 'close') return `Урок закончился в ${dayjs(end).format('HH:mm')}`;
  if (phase === 'next') return `Далее в ${dayjs(start).format('HH:mm')}`;
  return `На сегодня всё · ${dayWord(start, now)}`;
}

/**
 * «Что сейчас?» — главная карточка дня. Фаза — `dayPhase` (utils/todayDesk):
 * до урока — материалы и ДЗ к нему, на уроке — посещаемость, после — «Закрыть
 * урок», вечером — первый урок следующего учебного дня. Действие в каждой фазе
 * одно главное; остальное — рядом, тише.
 */
export default function NowHero({
  phase, lesson, now, homework = [], canEdit,
  onOpen, onMaterials, onNote, onClose, onCreate,
}) {
  const time = useMemo(() => (lesson ? lessonStartEnd(lesson) : null), [lesson]);

  if (!lesson) {
    return (
      <div className="td-hero">
        <div className="td-hero__glow" />
        <div className="td-hero__inner">
          <div className="td-hero__top"><span className="td-hero__eyebrow">Свободно</span></div>
          <div className="td-hero__topic">Ближайших уроков в календаре нет</div>
          {canEdit && (
            <div className="td-hero__actions">
              <button type="button" className="td-hero__btn td-hero__btn--primary" onClick={onCreate}>
                <PlusOutlined /> Запланировать урок
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const { start, end } = time;
  const live = phase === 'live';
  const mats = Array.isArray(lesson.materials) ? lesson.materials.length : 0;
  const group = lesson.expand?.group?.name;
  const topic = lesson.expand?.ktp_entry?.title || '';
  const pct = Math.max(0, Math.min(100, Math.round(lessonProgress(lesson, now) * 100)));
  const cls = (main) => `td-hero__btn td-hero__btn--${main ? 'primary' : 'ghost'}`;

  const attendance = (
    <button type="button" key="att" className={cls(live)} onClick={onOpen}>
      <CheckSquareOutlined /> Посещаемость
    </button>
  );
  const materials = (canEdit || mats > 0) && (
    <button type="button" key="mat" className={cls(phase === 'next' || phase === 'upcoming')}
      onClick={mats ? onOpen : onMaterials}>
      {mats ? <><FileOutlined /> Материалы · {mats}</> : <><PlusOutlined /> Материалы</>}
    </button>
  );
  const note = (
    <button type="button" key="note" className={cls(false)} onClick={onNote}><EditOutlined /> Заметка</button>
  );

  return (
    <div className="td-hero">
      <div className="td-hero__glow" />
      <div className="td-hero__inner">
        <div className="td-hero__top">
          <span className={`td-hero__pulse${live ? '' : ' td-hero__pulse--still'}`} />
          <span className="td-hero__eyebrow">{eyebrow(phase, start, end, now)}</span>
          <span className="td-hero__time">{dayjs(start).format('HH:mm')}–{dayjs(end).format('HH:mm')}</span>
        </div>

        <div className="td-hero__chiprow">
          {group && <span className="td-hero__group">{group}</span>}
          {topic && <span className="td-hero__subject">{lesson.title}</span>}
        </div>
        <div className="td-hero__topic">{topic || lesson.title || 'Урок'}</div>

        {phase !== 'close' && homework.length > 0 && (
          <div className="td-hero__hw">
            Задано к уроку: {homework.map(({ item }) => item.title || item.text || 'задание').join('; ')}
          </div>
        )}

        {live && (
          <div className="td-hero__progress">
            <div className="td-hero__progress-fill" style={{ width: `${pct}%` }} />
          </div>
        )}

        <div className="td-hero__actions">
          {phase === 'close' && canEdit ? (
            <>
              <button type="button" className={cls(true)} onClick={onClose}><CheckSquareOutlined /> Закрыть урок</button>
              {note}
            </>
          ) : live ? (
            <>
              {attendance}{materials}{note}
              {canEdit && (
                <button type="button" className="td-hero__btn td-hero__btn--text" onClick={onClose}>Закрыть урок →</button>
              )}
            </>
          ) : <>{materials}{note}</>}
        </div>
      </div>
    </div>
  );
}
