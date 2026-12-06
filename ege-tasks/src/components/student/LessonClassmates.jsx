import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { DownOutlined, TeamOutlined, ZoomInOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { firstNameOf } from '../../utils/studentAddress';
import StudentAvatar from '../students/StudentAvatar';
import './lessonClassmates.css';

const EMPTY = [];
const imageKey = (student, field) => `${student.id}/${field}/${student[field]}`;
const AvatarPreview = lazy(() => import('./ClassmateAvatarPreview'));
const TONES = [
  ['#edf0fa', '#65749e'], ['#f4eef7', '#92729f'],
  ['#eaf4f0', '#5f8b7c'], ['#fbf1e8', '#a0805e'],
];

// Запрашиваем только видимые миниатюры, с авторизацией в заголовке.
// Blob передаётся общему StudentAvatar: его object URL очищается при уходе.
function usePhotos(lessonId, students) {
  const cache = useRef({});
  const [photos, setPhotos] = useState({});
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    for (const student of students) {
      for (const field of ['avatar', 'avatar_badge_image']) {
        if (!student[field]) continue;
        const key = imageKey(student, field);
        if (cache.current[key]) continue;
        api.getLessonClassmateImage(lessonId, student.id, field, student[field], { signal: controller.signal })
          .then(blob => {
            if (!active) return;
            cache.current[key] = blob;
            setPhotos(prev => ({ ...prev, [key]: blob }));
          })
          .catch(() => { /* Нет связи/фото удалено — остаются инициалы. */ });
      }
    }
    return () => { active = false; controller.abort(); };
  }, [lessonId, students]);
  return photos;
}

function ClassmateAvatar({ student, photos, size }) {
  const tone = TONES[Array.from(student.id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TONES.length];
  return <span className="lc-avatar-tone" style={{ '--lc-avatar-bg': tone[0], '--lc-avatar-ink': tone[1] }}><StudentAvatar
    student={{ ...student, name: firstNameOf(student.name) }}
    size={size}
    photo={photos[imageKey(student, 'avatar')] || ''}
    badgeImage={photos[imageKey(student, 'avatar_badge_image')] || ''}
  /></span>;
}

function ClassmatesPanel({ lessonId, studentId }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('auto');
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expandedPhoto, setExpandedPhoto] = useState(null);
  const loaded = useRef(false);

  useEffect(() => {
    let active = true;
    let busy = false;
    const controller = new AbortController();
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const next = await api.getLessonClassmates(lessonId, { signal: controller.signal });
        if (active) { setData(next); setError(false); loaded.current = true; }
      } catch (err) {
        if (!active) return;
        setError(true);
        // При отзыве доступа старый список не остаётся на экране.
        if ([401, 403, 404].includes(err?.status)) { setData(null); loaded.current = false; }
      } finally { busy = false; }
    };
    const refreshVisible = () => { if (!document.hidden) load(); };
    if (!loaded.current || open) load();
    if (open) {
      const timer = window.setInterval(refreshVisible, 30000);
      window.addEventListener('focus', refreshVisible);
      document.addEventListener('visibilitychange', refreshVisible);
      return () => {
        active = false; controller.abort(); window.clearInterval(timer);
        window.removeEventListener('focus', refreshVisible);
        document.removeEventListener('visibilitychange', refreshVisible);
      };
    }
    return () => { active = false; controller.abort(); };
  }, [lessonId, open, retry]);

  const students = data?.students || EMPTY;
  const present = useMemo(() => students.filter(student => student.present), [students]);
  const tab = filter === 'auto' ? (data?.attendance_started ? 'present' : 'all') : filter;
  const shown = tab === 'all' ? students : present;
  const preview = useMemo(() => (data?.attendance_started ? present : students).slice(0, 3), [data?.attendance_started, present, students]);
  const visible = open ? shown : preview;
  const photos = usePhotos(lessonId, visible);
  // Обновление ростера/замена фото/отзыв доступа закрывают старую фотографию.
  const expandedStudent = students.find(student => student.id === expandedPhoto?.id && student.avatar === expandedPhoto?.filename);
  useEffect(() => {
    if (expandedPhoto && !expandedStudent) setExpandedPhoto(null);
  }, [expandedPhoto, expandedStudent]);
  const duplicates = useMemo(() => {
    const counts = new Map();
    for (const student of students) {
      const name = firstNameOf(student.name).toLocaleLowerCase('ru');
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return counts;
  }, [students]);
  const label = student => {
    const first = firstNameOf(student.name) || 'Ученик';
    return duplicates.get(first.toLocaleLowerCase('ru')) > 1
      ? `${first} ${student.name.trim().split(/\s+/)[0]}` : first;
  };

  return (
    <section className="lc" aria-label="Одноклассники на уроке">
      <button type="button" className="lc-toggle" aria-expanded={open} aria-controls={panelId}
        onClick={() => { setExpandedPhoto(null); setOpen(value => !value); }}>
        <span className="lc-preview" aria-hidden="true">
          {preview.length ? preview.map(student => <ClassmateAvatar key={student.id} student={student} photos={photos} size={30} />)
            : <TeamOutlined className="lc-team" />}
        </span>
        <span className="lc-heading">
          <span className="lc-title">Кто сегодня с нами{data?.attendance_started ? ` · ${present.length}` : ''}</span>
          {(!data?.attendance_started || error) && <span className="lc-subtitle">
            {error ? 'Список сейчас недоступен' : !data ? 'Загружаем список группы…'
              : 'Учитель ещё отмечает присутствующих'}
          </span>}
        </span>
        <DownOutlined className={`lc-chevron${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>

      <div id={panelId} hidden={!open}>
        {open && <div className="lc-content">
          {error && <div className="lc-message" role="status">
            {data ? 'Не удалось обновить список. Показаны последние данные.' : 'Не удалось загрузить список группы.'}
            <button type="button" className="lc-retry" onClick={() => setRetry(value => value + 1)}>Повторить</button>
          </div>}
          {!data && !error && <div className="lc-message" role="status">Загружаем одноклассников…</div>}
          {data && <>
            <div className="lc-tabs" role="group" aria-label="Кого показать">
              <button type="button" aria-pressed={tab === 'present'} onClick={() => setFilter('present')}>
                На уроке <span>{present.length}</span>
              </button>
              <button type="button" aria-pressed={tab === 'all'} onClick={() => setFilter('all')}>
                Вся группа <span>{students.length}</span>
              </button>
            </div>
            {shown.length ? <ul className="lc-grid" aria-label={tab === 'all' ? 'Вся группа' : 'На уроке'}>
              {shown.map(student => <li key={student.id} className={`lc-person${student.id === studentId ? ' is-self' : ''}`} title={student.name}>
                {student.avatar ? <button type="button" className="lc-avatar-button"
                  aria-label={`Увеличить аватарку: ${label(student)}`}
                  onClick={() => setExpandedPhoto({ id: student.id, filename: student.avatar })}>
                  <ClassmateAvatar student={student} photos={photos} size={56} />
                  <ZoomInOutlined className="lc-zoom-hint" aria-hidden="true" />
                </button> : <span className="lc-avatar-static"><ClassmateAvatar student={student} photos={photos} size={56} /></span>}
                <span className="lc-name">{label(student)}</span>
                {student.id === studentId && <span className="lc-self">Это ты</span>}
              </li>)}
            </ul> : <div className="lc-message">
              {tab === 'present' ? (data.attendance_started ? 'Присутствующих пока нет.' : 'Учитель ещё отмечает присутствующих.') : 'В группе пока нет учеников.'}
            </div>}
            <p className="lc-footnote">Присутствие отмечает учитель</p>
          </>}
        </div>}
      </div>
      {expandedStudent && open && <Suspense fallback={null}>
        <AvatarPreview lessonId={lessonId} student={expandedStudent}
          thumbnail={photos[imageKey(expandedStudent, 'avatar')]}
          onClose={() => setExpandedPhoto(null)} />
      </Suspense>}
    </section>
  );
}

export default function LessonClassmates({ lessonId, studentId }) {
  // При смене урока/аккаунта старый список и фотографии сразу размонтируются.
  return <ClassmatesPanel key={`${lessonId}:${studentId}`} lessonId={lessonId} studentId={studentId} />;
}
