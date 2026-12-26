import { Fragment } from 'react';
import { Button, Dropdown } from 'antd';
import { EditOutlined, MoreOutlined, PushpinFilled } from '@ant-design/icons';
import WorkClassTag from '../worksheet/WorkClassTag';

const scoreTone = score => (score >= 80 ? 'good' : score >= 60 ? 'fair' : 'weak');

export function FateLine({ parts }) {
  return (
    <div className="wm-row-fate">
      {parts.map((part, i) => (
        <Fragment key={part.text}>
          {i > 0 && ' · '}
          <span className={part.tone && `is-${part.tone}`}>{part.text}</span>
        </Fragment>
      ))}
    </div>
  );
}

function Pick({ checked, label, onChange }) {
  return (
    <input type="checkbox" className="wm-row-pick" aria-label={label} checked={checked}
      onClick={event => event.stopPropagation()} onChange={event => onChange(event.target.checked)} />
  );
}

/**
 * Работа — одна строка: класс, название, где давали и сдали ли, средний балл и
 * одна кнопка. Остальные действия подписаны в «⋯». Раскрытие — нажатием на строку.
 */
export default function WorkRow({
  work, title, classValue, groupsById, parts, score, nested, expanded, picked,
  give, menu, onToggle, onPick, onResults, onEdit, children,
}) {
  const stop = event => event.stopPropagation();
  const name = title || work.title?.trim() || 'Без названия';
  return (
    <div id={`work-${work.id}`} className="wm-item">
      <div className={`wm-row${nested ? ' wm-row--nested' : ''}${expanded ? ' wm-row--open' : ''}`} onClick={onToggle}>
        {onPick && <Pick checked={picked} label={`Выбрать «${name}»`} onChange={onPick} />}
        <span className="wm-row-class"><WorkClassTag value={classValue} groupsById={groupsById} /></span>
        <div className="wm-row-main">
          <button type="button" className="wm-row-title" aria-expanded={expanded}>
            {work.is_pinned && <PushpinFilled className="wm-row-pin" aria-label="Закреплена" />}{name}
          </button>
          <FateLine parts={parts} />
        </div>
        {score != null && <div className={`wm-row-score is-${scoreTone(score)}`}>{score}%<small>средний</small></div>}
        {give && (
          <div className="wm-row-action" onClick={stop}>
            <Dropdown trigger={['click']} placement="bottomRight" rootClassName="wm-menu" menu={give}>
              <Button className="wm-give">Выдать</Button>
            </Dropdown>
          </div>
        )}
        {onResults && (
          <div className="wm-row-action" onClick={stop}><Button onClick={onResults}>Результаты</Button></div>
        )}
        <div className="wm-row-icons" onClick={stop}>
          {onEdit && <Button type="text" icon={<EditOutlined />} aria-label="Редактировать" title="Редактировать" onClick={onEdit} />}
          <Dropdown trigger={['click']} placement="bottomRight" rootClassName="wm-menu" menu={menu}>
            <Button type="text" icon={<MoreOutlined />} aria-label="Все действия" title="Все действия" />
          </Dropdown>
        </div>
      </div>
      {children}
    </div>
  );
}

/** Личные работы учеников одной кампании — одной строкой. */
export function WorkGroupRow({ name, classValue, groupsById, parts, total, open, picked, onPick, onToggle }) {
  return (
    <div className="wm-row" onClick={onToggle}>
      {onPick && <Pick checked={picked} label={`Выбрать все: ${name}`} onChange={onPick} />}
      <span className="wm-row-class"><WorkClassTag value={classValue} groupsById={groupsById} /></span>
      <div className="wm-row-main">
        <div className="wm-row-title">{name}</div>
        <FateLine parts={parts} />
      </div>
      <div className="wm-row-action">
        <Button aria-expanded={open} aria-label={`${open ? 'Свернуть' : 'Показать'}: ${name}`}>
          {open ? 'Свернуть' : `Показать ${total}`}
        </Button>
      </div>
      <div className="wm-row-icons" />
    </div>
  );
}
