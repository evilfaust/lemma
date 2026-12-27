import { useState } from 'react';
import { Link } from 'react-router-dom';
import { App, Button, Dropdown, Popconfirm } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Chip, GroupChip } from '../../ui';
import { plural } from '../../../../utils/plural';
import { campaignNotes, mainAction, menuStatuses, showsProgress, statusOf } from './homeModel';

const SHOWN = 4; // имён в строке; остальные — по нажатию
const dayMonth = (d) => dayjs(d).locale('ru').format('D MMMM');

function People({ students, campaignId }) {
  const [all, setAll] = useState(false);
  const shown = all ? students : students.slice(0, SHOWN);
  return (
    <>
      {shown.map((s, i) => (
        <span key={s.id}>
          {i > 0 && ', '}
          <Link className="vh-person" to={`/app/summer/${s.id}?campaign=${campaignId}`}>{s.name}</Link>
        </span>
      ))}
      {students.length > shown.length && (
        <button type="button" className="vh-link" onClick={() => setAll(true)}>
          и ещё {students.length - shown.length}
        </button>
      )}
    </>
  );
}

function Notes({ notes, campaignId }) {
  if (!notes.length) return null;
  return (
    <ul className="vh-notes">
      {notes.map((n) => (
        <li key={n.key} className={`vh-note vh-note--${n.tone}`}>
          <span className="vh-note__text">{n.text}{n.students ? ` (${n.students.length})` : ''}</span>
          {n.students && <span>: <People students={n.students} campaignId={campaignId} /></span>}
        </li>
      ))}
    </ul>
  );
}

function stageMeta(stage, studentsCount) {
  if (!stage.total) return 'работ нет';
  if (stage.phase === 'before' && !stage.done) {
    return stage.total < studentsCount ? `работы у ${stage.total} из ${studentsCount}` : 'работы у всех';
  }
  return `сдали ${stage.done} из ${stage.total}`;
}

function Stages({ stages, studentsCount }) {
  return (
    <ol className="vh-stages">
      {stages.map((s) => (
        <li key={s.key} className={`vh-stage vh-stage--${s.phase}`} aria-current={s.phase === 'now' ? 'step' : undefined}>
          <span className="vh-stage__name">{s.name}</span>
          <span className="vh-stage__meta">{s.label}</span>
          <span className={`vh-stage__meta${s.total ? '' : ' vh-stage__meta--empty'}`}>{stageMeta(s, studentsCount)}</span>
        </li>
      ))}
    </ol>
  );
}

function Numbers({ row, summary }) {
  const { totals, students, programs, itemsCount, blocksCount } = summary;
  if (showsProgress(row, summary)) {
    const pct = Math.round((totals.done / totals.works) * 100);
    const reviewed = students.filter((s) => programs[s.id]?.reviewed_at).length;
    return (
      <div className="vh-progress">
        <div className="vh-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Сдано работ">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span>
          Сдано <b>{totals.done}</b> из <b>{totals.works}</b>
          {totals.quality != null && <> · верно {Math.round(totals.quality * 100)}%</>}
          {reviewed > 0 && <> · проверено {reviewed} из {students.length}</>}
        </span>
      </div>
    );
  }
  if (!students.length) return row.campaign.group ? <div className="vh-numbers">В классе нет учеников с аккаунтом</div> : null;
  const withProgram = students.filter((s) => programs[s.id]).length;
  return (
    <div className="vh-numbers">
      <span>Программы: <b>{withProgram}</b> из <b>{students.length}</b></span>
      <span>Общее задание: <b>{blocksCount || 'нет'}</b></span>
      <span>Личных работ: <b>{itemsCount || 'нет'}</b></span>
    </div>
  );
}

function issueText(summary) {
  if (!summary) return 'Ученики сразу увидят общее задание и свои программы.';
  const without = summary.students.filter((s) => !summary.programs[s.id]).length;
  return `Ученики сразу увидят общее задание и свои программы.${without
    ? ` У ${without} ${plural(without, 'ученика', 'учеников', 'учеников')} программы нет — им задание не откроется.` : ''}`;
}

const HIDE_TEXT = 'Ученики перестанут видеть это задание. Работы и результаты останутся.';

/**
 * Задание на главной. compact — строка в «Прошедших»: без этапов и списков.
 * onStatus(row, status) и onRetry(campaign) — действия страницы.
 */
export default function CampaignRow({ row, successor, entry, compact = false, canDelete, busy, onStatus, onCopy, onDelete, onRetry }) {
  const { modal } = App.useApp();
  const { campaign } = row;
  const summary = entry?.data || null;
  const group = campaign.expand?.group;
  const status = statusOf(row);
  const main = mainAction(row);
  const notes = campaignNotes(row, summary);
  const visible = campaign.status === 'issued'; // сейчас открыто ученикам

  const menuStatus = (item) => {
    const hides = visible && item.status !== 'issued';
    if (!hides && item.status !== 'issued') { onStatus(row, item.status); return; }
    modal.confirm({
      title: item.status === 'issued' ? 'Выдать задание классу?' : `${item.label}?`,
      content: item.status === 'issued' ? issueText(summary) : HIDE_TEXT,
      okText: item.status === 'issued' ? 'Выдать' : item.label,
      cancelText: 'Отмена',
      onOk: () => onStatus(row, item.status),
    });
  };
  const items = [
    ...menuStatuses(row).map((s) => ({ key: s.status, label: s.label, onClick: () => menuStatus(s) })),
    { key: 'copy', label: 'Такое же для другого класса', onClick: () => onCopy(campaign) },
    ...(canDelete ? [{ type: 'divider' }, { key: 'delete', danger: true, label: 'Удалить', onClick: () => onDelete(campaign) }] : []),
  ];

  return (
    <article className={`vh-card${compact ? ' vh-card--compact' : ''}`} aria-label={campaign.title || 'Без названия'}>
      <div className="vh-card__head">
        <div className="vh-card__names">
          <h3 className="vh-card__title">
            <Link to={`/app/summer/campaign/${campaign.id}`}>{campaign.title || '(без названия)'}</Link>
          </h3>
          {group && <GroupChip id={group.id} name={group.name} />}
          {/* Класс перевели на новый год — где эти ребята сейчас. */}
          {successor && <span className="vh-successor">сейчас <GroupChip id={successor.id} name={successor.name} /></span>}
        </div>
        <div className="vh-card__actions">
          {main && (
            <Popconfirm
              title={main.status === 'issued' ? 'Выдать задание классу?' : 'Убрать в архив?'}
              description={(
                <div style={{ maxWidth: 300 }}>
                  {main.status === 'issued' ? issueText(summary) : visible ? HIDE_TEXT : 'Работы и результаты останутся.'}
                </div>
              )}
              okText={main.status === 'issued' ? 'Выдать' : 'В архив'}
              cancelText="Отмена"
              onConfirm={() => onStatus(row, main.status)}
            >
              <Button type={row.kind === 'draft' ? 'primary' : 'default'} size={compact ? 'small' : 'middle'} loading={busy}
                disabled={main.status === 'issued' && !campaign.group}
                title={main.status === 'issued' && !campaign.group ? 'Сначала выберите класс в настройках задания' : undefined}
              >
                {main.label}
              </Button>
            </Popconfirm>
          )}
          <Dropdown menu={{ items }} trigger={['click']} placement="bottomRight">
            <Button type="text" size={compact ? 'small' : 'middle'} icon={<MoreOutlined />} aria-label="Ещё действия" />
          </Dropdown>
        </div>
      </div>

      <div className="vh-card__when">
        <Chip tone={status.tone}>{status.text}</Chip>
        <span>{row.label}</span>
        {row.deadline && row.deadline.getTime() !== row.end.getTime() && <span>сдать до {dayMonth(row.deadline)}</span>}
        {compact && summary && showsProgress(row, summary) && (
          <span>сдано {summary.totals.done} из {summary.totals.works}</span>
        )}
      </div>

      {!compact && summary?.stages.length > 0 && <Stages stages={summary.stages} studentsCount={summary.students.length} />}
      {!compact && summary && <Numbers row={row} summary={summary} />}
      {!compact && !entry && <div className="vh-numbers" aria-busy="true">Считаю сданное…</div>}
      {entry?.status === 'failed' && (
        <div className="vh-numbers">
          Не удалось прочитать работы и результаты.
          <button type="button" className="vh-link" onClick={() => onRetry(campaign)}>Повторить</button>
        </div>
      )}
      <Notes notes={notes} campaignId={campaign.id} />
    </article>
  );
}
