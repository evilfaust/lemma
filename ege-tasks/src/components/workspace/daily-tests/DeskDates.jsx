import { useMemo, useState } from 'react';
import { Input, Modal } from 'antd';
import WhenFields from './WhenFields';
import GroupsField from './GroupsField';
import { dailyRecordId } from '../../../utils/dailyTests';
import {
  defaultWhen, groupsPayload, groupsProblem, isAutoTitle, slotsOf, takenDays, testTitle, usualOf, whenOf, whenProblem, whenWarnings,
} from '../../../utils/dailyDesk';

const TITLES = { late: 'новая дата', draft: 'даты и ученики', plan: 'даты', live: 'срок сдачи', past: 'срок сдачи' };

/**
 * Даты, срок, название и получатели готового теста (copy — такой же тест другому классу).
 * onSave(действие, тело) → true, если сохранилось.
 */
export default function DeskDates({ row, copy = false, overview, calendar, now, busy, onSave, onClose }) {
  const draft = copy || row.state === 'draft', opened = !copy && row.state === 'published' && Date.parse(row.opens_at) <= now;
  const skip = copy ? [] : row.ids;
  const [groups, setGroups] = useState(() => (copy ? [] : row.classes.map(group => ({ id: group.id, recipients: group.test.recipients }))));
  const [when, setWhen] = useState(() => {
    if (!copy && row.phase !== 'late') return whenOf(row);
    return defaultWhen(now, usualOf(row.classes), calendar.events, { mode: 'one', taken: copy ? undefined : takenDays(overview.tests, row.classes.map(group => group.id), skip) });
  });
  const [title, setTitle] = useState(() => (isAutoTitle(row.raw_title, row.opens_at) ? '' : row.raw_title));
  const [id] = useState(dailyRecordId);
  const [asked, setAsked] = useState(false);
  const slots = useMemo(() => slotsOf(when), [when]);
  const [slot] = slots;
  // Срок уже открывшегося теста: прошедшая дата открытия — не ошибка.
  const dateProblem = opened ? (!Number.isFinite(Date.parse(slot.deadline)) ? 'Укажите дату и время' : Date.parse(slot.deadline) <= Date.parse(row.opens_at)
    ? 'Срок сдачи должен быть позже открытия' : Date.parse(slot.deadline) <= now && Date.parse(slot.deadline) !== Date.parse(row.deadline) ? 'Новый срок уже прошёл' : '') : whenProblem(slots, now);
  const classProblem = draft ? groupsProblem(overview.classes, groups) : '';
  const chosen = overview.classes.filter(group => groups.some(item => item.id === group.id));
  const warnings = opened ? [] : whenWarnings(slots, { now, events: calendar.events, tests: overview.tests, classes: chosen, skip });

  const save = async () => {
    if (dateProblem || classProblem) { setAsked(true); return; }
    const body = { title: title.trim() || testTitle(slot.opens_at), opens_at: opened ? row.opens_at : slot.opens_at, deadline: slot.deadline, strict_deadline: when.strict };
    if (copy) await onSave('pack_copy', { from: row.ids[0], id, ...body, groups: groupsPayload(groups) });
    else await onSave('pack_edit', { ids: row.ids, ...body, ...(draft ? { groups: groupsPayload(groups) } : {}) });
  };

  return <Modal open width={660} title={copy ? `${row.title}: повторить для другого класса` : `${row.title}: ${TITLES[row.phase]}`} onCancel={() => !busy && onClose()}
    okText={copy ? 'Создать черновик' : 'Сохранить'} cancelText="Отмена" confirmLoading={busy} onOk={save}>
    <div className="hw hw-dialog">
      <WhenFields single opened={opened} value={when} onChange={setWhen} slots={slots} problem={dateProblem} warnings={warnings} calendar={calendar} />
      <label className="hw-title">Название <Input value={title} maxLength={200} placeholder={Number.isFinite(Date.parse(slot.opens_at)) ? testTitle(slot.opens_at) : ''} onChange={event => setTitle(event.target.value)} /></label>
      {draft ? <><h3>Кому</h3><GroupsField classes={overview.classes} value={groups} onChange={setGroups} /></>
        : <p className="hw-note">Тест уже выдан: классы не меняются. Для другого класса есть «Повторить».</p>}
      {asked && classProblem && <p className="hw-bad" role="alert">{classProblem}</p>}
    </div>
  </Modal>;
}
