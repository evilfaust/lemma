import { useEffect } from 'react';
import { Button, InputNumber } from 'antd';
import WorkClassTag from '../worksheet/WorkClassTag';
import WorkLessonLinks, { fmtLessonLabel } from '../worksheet/WorkLessonLinks';
import { DELIVERIES } from '../../utils/lessonItems';
import { plural } from '../../utils/todayDesk';
import { dayText, volumeText } from '../../utils/worksRows';
import EditorMenu from './EditorMenu';

function TitleField({ value, onChange }) {
  return (
    <h1 className="we-title">
      <span className="we-title-box" data-value={`${value} `}>
        <textarea rows={1} aria-label="Название работы" value={value} spellCheck={false}
          onChange={e => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      </span>
    </h1>
  );
}

function TimeField({ value, onChange }) {
  return (
    <EditorMenu className="we-link" placement="bottomLeft" label="Время на работу"
      button={value ? `${value} ${plural(value, 'минута', 'минуты', 'минут')}` : 'без ограничения времени'}>
      {close => (
        <div className="we-time">
          <InputNumber aria-label="Время на работу, минут" min={1} max={300} precision={0} value={value} placeholder="—" autoFocus
            onChange={onChange} onPressEnter={close} />
          <span>минут на работу</span>
          {value ? <button type="button" className="we-link" onClick={() => { onChange(null); close(); }}>без ограничения</button> : null}
        </div>
      )}
    </EditorMenu>
  );
}

// Уроки работы: один — датой, несколько — числом; список и открепление — в меню.
function Lessons({ linked, openPicker, detach, busy, onLinked }) {
  const count = linked.length;
  const group = linked.find(l => l.lesson.group)?.lesson.group || null;
  useEffect(() => { onLinked({ count, group }); }, [count, group, onLinked]);
  if (!linked.length) return null;
  const text = linked.length === 1 ? `урок ${dayText(linked[0].lesson.date_plan)}`
    : `${linked.length} ${plural(linked.length, 'урок', 'урока', 'уроков')}`;
  return (
    <span>
      <EditorMenu className="we-link" placement="bottomLeft" wide button={text}>
        {close => (
          <>
            {linked.map(({ lesson, item }) => (
              <div key={lesson.id} className="we-lesson">
                <span>{fmtLessonLabel(lesson)}<small>{DELIVERIES[item.deliver || 'none']?.label}</small></span>
                <button type="button" className="we-link" disabled={busy} onClick={() => { close(); detach(lesson); }}>открепить</button>
              </div>
            ))}
            <hr />
            <button type="button" onClick={() => { close(); openPicker(); }}>Прикрепить к другому уроку…</button>
          </>
        )}
      </EditorMenu>
    </span>
  );
}

const handedText = (done, attempts) => (done
  ? (done === 1 ? 'сдал 1 ученик' : `сдали ${done}`)
  : `${attempts} ${plural(attempts, 'попытка', 'попытки', 'попыток')}`);

export default function EditorHeader({
  work, meta, onMeta, variants, workClass, classGroups, onClass, done, attemptCount, sessions, lessonCount, pick, onLinked,
  onWorkChange, onSessionOpened, onBack, onResults, actions,
}) {
  const sizes = variants.map(v => v.tasks.length);
  const volume = volumeText({ variants: variants.length, tasks_min: Math.min(...sizes), tasks_max: Math.max(...sizes) });
  const given = attemptCount > 0 || lessonCount > 0;
  return (
    <>
      <button type="button" className="we-back" onClick={onBack}>‹ Мои работы</button>
      <div className="we-hd">
        <div className="we-hd-t">
          <TitleField value={meta.title} onChange={title => onMeta({ title })} />
          <div className="we-meta">
            <span>
              <button type="button" className={workClass ? 'we-class' : 'we-link'} title="Сменить класс" onClick={onClass}>
                {workClass ? <WorkClassTag value={workClass} groupsById={classGroups} /> : 'указать класс'}
              </button>
            </span>
            {volume && <span>{volume}</span>}
            <span><TimeField value={meta.timeLimit} onChange={timeLimit => onMeta({ timeLimit: timeLimit || null })} /></span>
            <WorkLessonLinks workId={work.id} workTitle={work.title} pick={pick}
              onWorkChange={onWorkChange} onSessionOpened={onSessionOpened}
              render={links => <Lessons {...links} onLinked={onLinked} />} />
            {attemptCount > 0 && <span><button type="button" className="we-link is-res" onClick={onResults}>{handedText(done, attemptCount)}</button></span>}
            {!given && <span>{sessions.some(s => s.is_open) ? 'приём открыт, ответов пока нет' : 'ещё не выдавали'}</span>}
          </div>
        </div>
        <div className="we-hd-r">{actions}</div>
      </div>
      {attemptCount > 0 && (
        <p className="we-lock">Работу уже сдавали. Если поменяете задачи, правки сохранятся новой работой, а эта и её результаты останутся как есть.</p>
      )}
    </>
  );
}

export function SaveButton({ dirty, requiresCopy, saving, onSave, className }) {
  const text = !dirty ? 'Сохранено' : requiresCopy ? 'Сохранить как новую' : 'Сохранить';
  return <Button className={className} type={dirty ? 'primary' : 'default'} disabled={!dirty} loading={saving} onClick={onSave}>{text}</Button>;
}
