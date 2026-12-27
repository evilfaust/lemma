import { useMemo, useState } from 'react';
import { Button, Dropdown, Segmented, Switch, Tooltip } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Chip } from '../../ui';
import { PACE, PACE_LABEL, PACE_TONE, lastActivityLabel } from '../campaignProgress';
import { STATE_LABEL, scoreText } from './workStateText';
import './campaignBoard.css';

const PHASE = {
  now: { tone: 'blue', text: 'идёт' },
  after: { tone: 'neutral', text: 'закончился' },
};

const FILTERS = [
  { key: 'all', label: 'Все' },
  { key: PACE.NOT_STARTED, label: 'Не приступили' },
  { key: PACE.BEHIND, label: 'Отстают' },
  { key: PACE.DONE, label: 'Сдали всё' },
];

// Больше строк в клетке — таблица перестаёт читаться; остальное в панели клетки.
const LINES = 4;

/**
 * Таблица «ученик × этап»: в клетке — работы ученика с результатом. Нажатие на
 * клетку открывает её целиком, «+» в шапке — добавить работу всем или выбранным.
 */
export default function CampaignBoard({
  board, progress, onOpenCell, onOpenStudent, onAddShared, onAddPersonal, onToggleReviewed,
}) {
  const [filter, setFilter] = useState('all');
  const paceOf = (id) => progress.byStudent[id]?.pace;
  const counts = progress.totals.pace;
  // Чего нет, того и в фильтре нет.
  const filters = FILTERS.filter((f) => f.key === 'all' || counts[f.key] > 0);
  const active = filters.some((f) => f.key === filter) ? filter : 'all';
  const rows = useMemo(
    () => (active === 'all' ? board.rows : board.rows.filter((r) => progress.byStudent[r.student.id]?.pace === active)),
    [active, board.rows, progress],
  );

  return (
    <>
      {filters.length > 1 && (
        <Segmented
          size="small" value={active} onChange={setFilter} style={{ margin: '0 0 10px' }}
          options={filters.map((f) => ({
            value: f.key, label: `${f.label} ${f.key === 'all' ? board.rows.length : counts[f.key]}`,
          }))}
        />
      )}
      <div className="vb-scroll">
        <table className="vb-table">
          <thead>
            <tr>
              <th className="vb-student">Ученик</th>
              {board.columns.map((c) => (
                <th key={c.key} className={c.phase === 'now' && c.stage ? 'vb-col--now' : undefined}>
                  <div className="vb-head">
                    <div className="vb-head__text">
                      <span className="vb-head__name">{c.name}</span>
                      {c.label && <span className="vb-head__dates">{c.label}</span>}
                      <span className="vb-head__meta">
                        {c.stage && PHASE[c.phase] && <Chip tone={PHASE[c.phase].tone} dot={false}>{PHASE[c.phase].text}</Chip>}
                        {c.total > 0 && <span>сдали {c.done} из {c.total}</span>}
                      </span>
                    </div>
                    <Dropdown
                      trigger={['click']}
                      menu={{ items: [
                        { key: 'some', label: 'Работу выбранным ученикам', onClick: () => onAddPersonal({ week: c.week }) },
                        { key: 'all', label: 'Общую работу всему классу', onClick: () => onAddShared(c.week) },
                      ] }}
                    >
                      <Button size="small" type="text" icon={<PlusOutlined />} aria-label={`Добавить в «${c.name}»`} />
                    </Dropdown>
                  </div>
                </th>
              ))}
              <th className="vb-reviewed">Проверено</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ student, program, cells }) => (
              <tr key={student.id}>
                <th className="vb-student" scope="row">
                  <button type="button" className="vb-name" onClick={() => onOpenStudent(student.id)}>{student.name}</button>
                  <StudentMeta fact={progress.byStudent[student.id]} pace={paceOf(student.id)} program={program} />
                </th>
                {board.columns.map((c) => (
                  <Cell
                    key={c.key} cell={cells[c.key]}
                    label={`${student.name}, ${c.name}`}
                    onOpen={() => (cells[c.key].works.length
                      ? onOpenCell({ studentId: student.id, columnKey: c.key })
                      : onAddPersonal({ week: c.week, studentIds: [student.id] }))}
                  />
                ))}
                <td className="vb-reviewed">
                  {program && (
                    <Switch
                      size="small" checked={!!program.reviewed_at} aria-label={`Проверено: ${student.name}`}
                      onChange={() => onToggleReviewed(student.id)}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function StudentMeta({ fact, pace, program }) {
  // Без программы кабинет ученика каникулы не показывает — даже общее задание.
  if (!program) return <div className="vb-meta">программы нет, задание не видит</div>;
  if (!fact?.works) return <div className="vb-meta">работ нет</div>;
  const activity = lastActivityLabel(fact.lastActivity);
  const title = [
    fact.expected != null && `К сегодня должно быть сдано: ${fact.expected}`,
    fact.quality != null && `Верно ${fact.correct} из ${fact.answered} задач`,
    activity && `Решал: ${activity} (${dayjs(fact.lastActivity).format('D MMMM, HH:mm')})`,
  ].filter(Boolean);
  return (
    <Tooltip title={title.length ? title.map((t) => <div key={t}>{t}</div>) : null}>
      <div className="vb-meta">
        <span>{fact.done} из {fact.works}{fact.quality != null && ` · ${Math.round(fact.quality * 100)}%`}</span>
        <Chip tone={PACE_TONE[pace]}>{PACE_LABEL[pace]}{fact.behindBy > 0 && pace === PACE.BEHIND ? ` на ${fact.behindBy}` : ''}</Chip>
      </div>
    </Tooltip>
  );
}

function Cell({ cell, label, onOpen }) {
  const { works } = cell;
  return (
    <td className="vb-cell">
      <button type="button" className={`vb-cell__open${works.length ? '' : ' vb-cell__open--empty'}`} onClick={onOpen}
        aria-label={works.length ? `Открыть: ${label}` : `Добавить работу: ${label}`}>
        {!works.length && <PlusOutlined />}
        {works.slice(0, LINES).map((w) => (
          <span key={w.key} className={`vb-work vb-work--${w.state}`} title={`${w.title} — ${STATE_LABEL[w.state]}`}>
            <span className="vb-work__dot" aria-hidden />
            <span className="vb-work__title">{w.title}</span>
            <span className="vb-work__score">{scoreText(w)}</span>
          </span>
        ))}
        {works.length > LINES && <span className="vb-more">ещё {works.length - LINES}</span>}
      </button>
    </td>
  );
}
