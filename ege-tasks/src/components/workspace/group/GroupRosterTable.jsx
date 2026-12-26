import { useNavigate } from 'react-router-dom';
import { Button, Progress, Table, Typography } from 'antd';
import { DisconnectOutlined, EditOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import StudentAvatar from '../../students/StudentAvatar';
import useIsMobile from '../../../hooks/useIsMobile';
import { Chip, groupHex } from '../ui';

const { Text } = Typography;
const dash = <Text type="secondary">—</Text>;
const initialsOf = (name) => (name || '?').replace(/[«»"]/g, '').trim().split(/\s+/)
  .map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

const attendanceHint = (a) => [
  a.absent ? `без причины: ${a.absent}` : '', a.excused ? `по уважительной: ${a.excused}` : '', a.late ? `опозданий: ${a.late}` : '',
].filter(Boolean).join(', ') || 'без пропусков';

/**
 * Состав класса с посещаемостью и результатами в одной таблице (v3.9.617):
 * раньше это были список учеников и отдельная таблица «Успеваемость».
 * На телефоне числа уходят под имя — листать таблицу вбок не нужно.
 */
export default function GroupRosterTable({ students, desk, avatarToken, elsewhere, canEdit, onEdit, onUnlink }) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const att = (s) => desk.attendance.byStudent.get(s.id);
  const perf = (s) => desk.performance.get(s.id);
  const share = (s) => { const a = att(s); return a ? a.present / a.marked : -1; };

  const columns = [
    {
      title: 'Ученик',
      key: 'name',
      sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'),
      render: (_, s) => {
        const hex = groupHex(s.id || s.name);
        const a = att(s);
        const p = perf(s);
        return (
          <div className="gd-student">
            <StudentAvatar student={s} size={32} preview imageToken={avatarToken} initials={initialsOf(s.name)}
              fallbackStyle={{ color: hex.base, background: hex.soft, fontSize: 12, fontWeight: 600 }} />
            <div className="gd-student__main">
              <button type="button" className="gd-student__name" onClick={() => navigate(`/app/students/${s.id}`)}>{s.name || '—'}</button>
              <div className="ws-roster__sub">
                {s.external
                  ? <Chip tone="amber" dot={false}>без аккаунта</Chip>
                  : (s.username && <Text type="secondary" style={{ fontSize: 12 }}>@{s.username}</Text>)}
                {s.student_class && <Chip tone="neutral" dot={false}>{s.student_class}</Chip>}
                {elsewhere(s.id).length > 0 && <Chip tone="violet" dot={false}>ещё: {elsewhere(s.id).join(', ')}</Chip>}
              </div>
              {isMobile && (a || p?.finished > 0) && (
                <div className="gd-student__nums">
                  {[a && `на уроках ${a.present} из ${a.marked}`, p?.finished > 0 && `сдано ${p.finished}, средний ${p.avgPercent}%`]
                    .filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          </div>
        );
      },
    },
    ...(isMobile ? [] : [
      {
        title: 'На уроках',
        key: 'attendance',
        width: 130,
        sorter: (a, b) => share(a) - share(b),
        render: (_, s) => {
          const a = att(s);
          return a ? <span title={attendanceHint(a)}><b>{a.present}</b> из {a.marked}</span> : dash;
        },
      },
      {
        title: 'Сдано',
        key: 'finished',
        width: 85,
        sorter: (a, b) => (perf(a)?.finished || 0) - (perf(b)?.finished || 0),
        render: (_, s) => perf(s)?.finished || dash,
      },
      {
        title: 'Средний',
        key: 'avg',
        width: 140,
        sorter: (a, b) => (perf(a)?.finished ? perf(a).avgPercent : -1) - (perf(b)?.finished ? perf(b).avgPercent : -1),
        render: (_, s) => (perf(s)?.finished
          ? <Progress percent={perf(s).avgPercent} size="small" status="normal" format={(x) => `${x}%`} />
          : dash),
      },
      {
        title: 'Последняя работа',
        key: 'last',
        sorter: (a, b) => new Date(perf(a)?.lastAt || 0) - new Date(perf(b)?.lastAt || 0),
        render: (_, s) => {
          const p = perf(s);
          return p?.lastAt ? (
            <div className="gd-lastwork">
              <Text ellipsis={{ tooltip: p.lastTitle }}>{p.lastTitle || 'Работа'}</Text>
              <small>{dayjs(p.lastAt).format('D MMM')}</small>
            </div>
          ) : dash;
        },
      },
    ]),
    ...(canEdit ? [{
      title: '',
      key: 'actions',
      width: 84,
      align: 'right',
      render: (_, s) => (
        <span className="gd-student__actions">
          <Button size="small" type="text" icon={<EditOutlined />} title="Изменить профиль, доступ, статус" onClick={() => onEdit(s)} />
          <Button size="small" type="text" danger icon={<DisconnectOutlined />} title={s.external ? 'Убрать' : 'Отвязать'} onClick={() => onUnlink(s)} />
        </span>
      ),
    }] : []),
  ];

  return (
    <Table size="small" rowKey="id" columns={columns} dataSource={students} pagination={false}
      showHeader={!isMobile} scroll={isMobile ? undefined : { x: 820 }} />
  );
}
