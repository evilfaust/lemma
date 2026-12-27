import { useState } from 'react';
import { Button } from 'antd';
import { Chip, EmptyState, groupTone } from '../ui';
import EditorMenu from '../../work-editor/EditorMenu';
import { dailyMoscow } from '../../../utils/dailyTests';
import { WEEKDAYS, deskSections, dayText, plural, removeLabel, rowNote } from '../../../utils/dailyDesk';
import { mainAction, rowMenu } from './deskMenu';

const PAST_SHOWN = 12;
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Классы теста; у выданного — сколько сдали. */
export function ClassChips({ row, counts = false }) {
  return <span className="hw-chips">{row.classes.map(group => <Chip key={group.test.id} tone={groupTone(group)} dot={false}>
    <b>{group.name}</b>{counts && <span> {group.test.submitted} из {group.test.assigned - group.test.exempt}</span>}
  </Chip>)}</span>;
}

function DeskRow({ row, now, canEdit, busy, act }) {
  const day = dailyMoscow(row.opens_at), main = mainAction(row, canEdit);
  const issued = row.phase === 'live' || row.phase === 'past';
  const auto = row.title === `Тест ${dayText(row.opens_at)}`;
  return <article className={`hw-row is-${row.phase}`} aria-label={`${row.title}: ${row.classes.map(group => group.name).join(', ')}`}>
    <div className="hw-date"><b>{day.date()}</b><span>{MONTHS[day.month()]}, {WEEKDAYS[day.day()]}</span></div>
    <div className="hw-body">
      <div className="hw-line">
        <ClassChips row={row} counts={issued} />
        {row.student && <span className="hw-own">{row.purpose === 'retake' ? 'Пересдача' : 'Повторение'}: {row.student}</span>}
        {!auto && <span className="hw-own">{row.title}</span>}
        {row.review > 0 && <button type="button" className="hw-link is-strong" onClick={() => act('results', row)}>На проверку: {row.review}</button>}
      </div>
      <p>{rowNote(row, now)}</p>
    </div>
    {row.phase === 'live' ? <div className="hw-progress">
      <i><u style={{ width: `${row.assigned ? row.submitted / row.assigned * 100 : 0}%` }} /></i>
      <span>{plural(row.submitted, 'Сдал', 'Сдали', 'Сдали')} {row.submitted} из {row.assigned}</span>
    </div> : <div className="hw-progress" />}
    <Button className={main.tone === 'accent' ? 'hw-accent' : ''} type={main.tone === 'primary' ? 'primary' : 'default'} disabled={busy} onClick={() => act(main.name, row)}>{main.label}</Button>
    <EditorMenu label={`Ещё: ${row.title}`} items={rowMenu(row, { act, canEdit })} />
  </article>;
}

/** Все тесты учителя: что идёт, что готовится, что прошло. */
export default function DeskList({ rows, classes, group, onGroup, now, canEdit, busy, act }) {
  const [allPast, setAllPast] = useState(false);
  const open = new Set(classes.filter(item => item.open).map(item => item.id));
  // Прошлогодние классы — только по своей кнопке.
  const shown = group ? rows : rows.filter(row => row.classes.some(item => open.has(item.id)));
  const sections = deskSections(shown, group);
  const filters = classes.filter(item => item.open || rows.some(row => row.classes.some(other => other.id === item.id)));
  const name = classes.find(item => item.id === group)?.name;
  return <>
    {filters.length > 1 && <div className="hw-filter" role="group" aria-label="Класс">
      <button type="button" aria-pressed={!group} onClick={() => onGroup('')}>Все классы</button>
      {filters.map(item => <button type="button" key={item.id} aria-pressed={group === item.id} onClick={() => onGroup(item.id)}>
        {item.name}{!item.open && item.year && <small>{item.year}</small>}
      </button>)}
    </div>}
    {!sections.length && <div className="hw-empty"><EmptyState title={name ? `У класса ${name} домашних тестов ещё не было` : 'Тестов пока нет'}
      description="Тест собирается из банка и генераторов по всем номерам базы, проверяется сам"
      cta={canEdit && (!group || open.has(group)) ? 'Собрать тест' : undefined} onCta={() => act('new', null)} /></div>}
    {sections.map(section => {
      const cut = section.phase === 'past' && !allPast ? section.rows.slice(0, PAST_SHOWN) : section.rows;
      return <section key={section.phase} className="hw-section">
        <h2>{section.title}
          {canEdit && section.phase === 'late' && section.rows.length > 1 && <button type="button" className="hw-link" disabled={busy}
            onClick={() => act('removeAll', section.rows)}>{removeLabel(section.rows.length)}</button>}
        </h2>
        <div className="hw-rows">{cut.map(row => <DeskRow key={row.key} {...{ row, now, canEdit, busy, act }} />)}</div>
        {cut.length < section.rows.length && <button type="button" className="hw-link hw-more" onClick={() => setAllPast(true)}>Показать ещё {section.rows.length - cut.length}</button>}
      </section>;
    })}
  </>;
}
