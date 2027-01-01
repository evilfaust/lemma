import { Alert, Button, Segmented, Select, Switch } from 'antd';
import { ExperimentOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { WorkspacePageHeader, Chip } from '../../workspace/ui';
import { TRAINER_TRACKS, trainerSections } from '../../../utils/lab/trainers';
import { useTrainerClasses } from './useTrainerClasses';
import TrainerFigure from './TrainerFigure';
import './trainersHome.css';

const SHOWN = 3;
function classNames(rows, groups) {
  const names = rows.map(c => (groups.some(g => g.id === c.group) || !c.year ? c.name : `${c.name} (${c.year})`));
  return names.length > SHOWN ? `${names.slice(0, SHOWN).join(', ')} и ещё ${names.length - SHOWN}` : names.join(', ');
}

function TrainerCard({ t, tone, group, classes, canEdit }) {
  const { groups, enabled, busy, toggle, isOn } = classes;
  const link = (extra = '') => `?t=${t.key}${group ? `&g=${group.id}` : ''}${extra}`;
  const key = group && `${t.key}:${group.id}`, on = !!group && isOn(t.key, group.id);
  const open = enabled.filter(c => c.trainer === t.key);
  return (
    <article className={`th-card is-${tone}`}>
      <div className="th-figure"><TrainerFigure trainer={t.key} /></div>
      <div className="th-body">
        <h3 className="th-title">
          {t.n && <span className="th-n">{t.n}</span>}
          <Link to={link()}>{t.title}</Link>
        </h3>
        <div className="th-marks">
          {t.marks.map(m => <Chip key={m.text} tone={tone} dot={false}>{m.text}</Chip>)}
          {t.advanced && <Chip tone="amber" dot={false}>Продвинутый</Chip>}
        </div>
        <p className="th-about">{t.about}</p>
        <div className="th-foot">
          {group ? (
            <label className="th-switch">
              <Switch size="small" checked={on} loading={busy === key} disabled={!canEdit || (!!busy && busy !== key)}
                onChange={v => toggle(t.key, group, v)} aria-label={`«${t.title}» для ${group.name}`} />
              {on ? `Открыт: ${group.name}` : `Закрыт: ${group.name}`}
            </label>
          ) : (
            <span className={open.length ? 'th-open' : 'th-closed'}>
              {groups && (open.length ? `Открыт: ${classNames(open, groups)}` : 'Классам не открыт')}
            </span>
          )}
          <span className="th-size">{t.levelCount} уровней</span>
          <Link className="th-try" to={link('&tab=try')} aria-label={`Попробовать: ${t.title}`}><PlayCircleOutlined aria-hidden /> Попробовать</Link>
        </div>
      </div>
    </article>
  );
}

/** Главная раздела: все тренажёры карточками по темам, отбор по части экзамена и классу. */
export default function TrainersHome({ params, setParams }) {
  const { canEdit } = useAuth();
  const classes = useTrainerClasses();
  const { groups, error, setError, load } = classes;
  const track = TRAINER_TRACKS.some(t => t.key === params.get('track')) ? params.get('track') : '';
  const group = groups?.find(g => g.id === params.get('g')) || null;
  const set = (name, value) => setParams(prev => {
    const next = new URLSearchParams(prev);
    if (value) next.set(name, value); else next.delete(name);
    return next;
  }, { replace: true });

  return (
    <div className="th-page">
      <WorkspacePageHeader icon={<ExperimentOutlined />} accent="violet" title="Тренажёры"
        subtitle="Ученик решает по шагам, на каждой ошибке видит объяснение. Вы открываете тренажёр классу и видите, кто где ошибается." />
      <div className="th-filters">
        <Segmented value={track} onChange={v => set('track', v)} aria-label="Часть экзамена"
          options={[{ label: 'Все', value: '' }, ...TRAINER_TRACKS.map(t => ({ label: t.title, value: t.key }))]} />
        <Select className="th-class" value={group?.id || ''} onChange={v => set('g', v)} loading={!groups && !error} disabled={!groups}
          aria-label="Класс" options={[{ label: 'Все классы', value: '' }, ...(groups || []).map(g => ({ label: g.name, value: g.id }))]} />
        {groups?.length > 0 && !group && <span className="th-hint">Выберите класс — тренажёры можно будет открыть ему прямо здесь</span>}
      </div>
      {error && (
        <Alert className="th-alert" type="error" showIcon message={error}
          {...(groups ? { closable: true, onClose: () => setError('') } : { action: <Button size="small" onClick={load}>Повторить</Button> })} />
      )}
      {trainerSections(track || null).map(s => (
        <section key={s.key} className="th-section" aria-labelledby={`th-${s.key}`}>
          <div className="th-head"><h2 id={`th-${s.key}`}>{s.title}</h2>{s.note && <span>{s.note}</span>}</div>
          <div className="th-grid">
            {s.trainers.map(t => <TrainerCard key={t.key} t={t} tone={s.tone} group={group} classes={classes} canEdit={canEdit} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
