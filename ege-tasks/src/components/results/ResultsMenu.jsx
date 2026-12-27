import { useState } from 'react';
import { Button, Drawer, Popover } from 'antd';
import AttemptsSetting from '../worksheet/AttemptsSetting';
import RemediationSetting from '../worksheet/RemediationSetting';

/** Меню «Действия» экрана результатов: на телефоне — шторка снизу. */
export default function ResultsMenu({ narrow, sessions, visible, canRetake, canFixClass, canEdit, onRetake, onFixClass, onVisibility, onSessionsSaved, onRelated }) {
  const [open, setOpen] = useState(false);
  const run = (action) => () => { setOpen(false); action(); };
  const settings = canEdit && sessions.length > 0;
  const actions = canEdit && (canRetake || canFixClass || settings);
  if (!actions && !onRelated) return null;

  const content = (
    <div className="wr-menu">
      {canEdit && canRetake && <button type="button" onClick={run(onRetake)}>Ещё попытка…<small>тем, у кого результат ниже порога</small></button>}
      {canEdit && canFixClass && <button type="button" onClick={run(onFixClass)}>Задачи на ошибки класса</button>}
      {settings && <button type="button" onClick={run(() => onVisibility(!visible))}>{visible ? 'Скрыть' : 'Показать'} результаты ученикам</button>}
      {settings && (
        <>
          <hr />
          <div className="wr-set"><AttemptsSetting label="Разрешить несколько попыток" sessions={sessions} onSaved={onSessionsSaved} /></div>
          <div className="wr-set"><RemediationSetting label="Ученики исправляют ошибки сами" sessions={sessions} onSaved={onSessionsSaved} /></div>
        </>
      )}
      {onRelated && <>{actions && <hr />}<button type="button" onClick={run(onRelated)}>Эта работа в других выдачах</button></>}
    </div>
  );
  const trigger = <Button aria-expanded={open} onClick={narrow ? () => setOpen(true) : undefined}>Действия</Button>;

  if (narrow) {
    return (
      <>
        {trigger}
        <Drawer rootClassName="wr-sheet" placement="bottom" height="auto" open={open} onClose={() => setOpen(false)} closable={false} title={null}>
          {content}
        </Drawer>
      </>
    );
  }
  return (
    <Popover trigger="click" placement="bottomRight" arrow={false} open={open} onOpenChange={setOpen} content={content} styles={{ body: { padding: 5, border: '1px solid var(--rule)' } }}>
      {trigger}
    </Popover>
  );
}
