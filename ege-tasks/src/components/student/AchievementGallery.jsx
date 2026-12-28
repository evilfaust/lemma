import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { Spin, Progress, Select, Empty, Modal, theme } from 'antd';
import { TrophyOutlined, LockOutlined, CheckCircleFilled, ExpandOutlined, GiftOutlined, BarChartOutlined, MessageOutlined } from '@ant-design/icons';
import { ownAttempts } from '../../utils/ownAttempts';
import { api } from '../../services/pocketbase';
import { getPreviouslyEarnedBadgeIds, getPreviouslyUnlockedIds } from '../../utils/achievementEngine';
import AchievementBadge from './AchievementBadge';

import './achievementGallery.css';
const StoryRanking = lazy(() => import('../stories/StoryRanking'));
const StoryAwardCollection = lazy(() => import('../stories/StoryAwardCollection'));
const StoryRepliesPage = lazy(() => import('../stories/StoryRepliesPage'));

/**
 * Галерея всех достижений студента
 */
const AchievementGallery = ({ studentSession }) => {
  const { attempt } = studentSession;
  const { token } = theme.useToken();
  const [ranking, setRanking] = useState(false);
  const rankingOpener = useRef(null), repliesOpener = useRef(null);
  // «Все мои ответы» с главной открывает историю сразу (флаг на одну навигацию).
  const [replies, setReplies] = useState(() => {
    const key = `lemma-story-replies-jump:${api.getAuthStudent()?.id}`;
    if (!sessionStorage.getItem(key)) return false;
    sessionStorage.removeItem(key); return true;
  });
  const artifactSection = useRef(null);
  const [artifactsAvailable, setArtifactsAvailable] = useState(false);
  const scrollToArtifacts = () => {
    artifactSection.current?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    artifactSection.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const key = `lemma-artifacts-jump:${api.getAuthStudent()?.id}`;
    if (artifactsAvailable && sessionStorage.getItem(key)) { sessionStorage.removeItem(key); scrollToArtifacts(); }
  }, [artifactsAvailable]);
  const [preview, setPreview] = useState(null);
  const [previewImageFailed, setPreviewImageFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [allAchievements, setAllAchievements] = useState([]);
  const [allUserAttempts, setAllUserAttempts] = useState([]);
  const [filterType, setFilterType] = useState('all');
  const [filterRarity, setFilterRarity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const achievements = await api.getAchievements();
        setAllAchievements(achievements);

        const student = api.getAuthStudent();
        const deviceId = localStorage.getItem('ege_device_id');

        let allAttempts = [];
        if (student) {
          const [studentAttemptsAll, deviceAttemptsAll] = await Promise.all([
            api.getAttemptsByStudentAll(student.id),
            deviceId ? api.getAttemptsByDeviceAll(deviceId) : Promise.resolve([]),
          ]);
          const byId = new Map();
          [...studentAttemptsAll, ...ownAttempts(deviceAttemptsAll, student.id)].forEach((a) => byId.set(a.id, a));
          allAttempts = Array.from(byId.values());
        } else if (deviceId) {
          allAttempts = ownAttempts(await api.getAttemptsByDeviceAll(deviceId), null);
        }
        setAllUserAttempts(allAttempts);
      } catch (err) {
        console.error('Error loading achievements gallery:', err);
      }
      setLoading(false);
    };

    load();
  }, []);

  // Ачивки из последней попытки (только что сданной)
  const lastAttemptEarnedIds = useMemo(() => {
    const ids = new Set();
    if (attempt?.achievement) ids.add(attempt.achievement);
    if (Array.isArray(attempt?.unlocked_achievements)) {
      attempt.unlocked_achievements.forEach(id => ids.add(id));
    }
    return ids;
  }, [attempt?.achievement, attempt?.unlocked_achievements]);

  const earnedBadgeIdsTotal = useMemo(() => {
    const ids = getPreviouslyEarnedBadgeIds(allUserAttempts);
    return new Set(ids);
  }, [allUserAttempts]);

  const unlockedAchievementIdsTotal = useMemo(() => {
    const ids = getPreviouslyUnlockedIds(allUserAttempts);
    return new Set(ids);
  }, [allUserAttempts]);

  const totalEarnedIds = useMemo(
    () => new Set([...earnedBadgeIdsTotal, ...unlockedAchievementIdsTotal, ...lastAttemptEarnedIds]),
    [earnedBadgeIdsTotal, unlockedAchievementIdsTotal, lastAttemptEarnedIds]
  );

  const filteredAchievements = useMemo(() => {
    let filtered = allAchievements;
    if (filterType !== 'all') filtered = filtered.filter(a => a.type === filterType);
    if (filterRarity !== 'all') filtered = filtered.filter(a => a.type === 'random' && a.rarity === filterRarity);
    if (filterStatus === 'earned') filtered = filtered.filter(a => totalEarnedIds.has(a.id));
    if (filterStatus === 'locked') filtered = filtered.filter(a => !totalEarnedIds.has(a.id));
    return filtered;
  }, [allAchievements, filterType, filterRarity, filterStatus, totalEarnedIds]);

  const totalCount = allAchievements.length;
  const earnedCountTotal = allAchievements.filter(a => totalEarnedIds.has(a.id)).length;
  const percentageTotal = totalCount > 0 ? (earnedCountTotal / totalCount) * 100 : 0;

  const lastBadge = allAchievements.find(a => a.id === attempt?.achievement)
    || attempt?.expand?.achievement
    || allAchievements.find(a => lastAttemptEarnedIds.has(a.id))
    || null;
  const openPreview = (achievement) => {
    setPreviewImageFailed(false);
    setPreview(achievement);
  };
  const statusOf = (achievement) => !totalEarnedIds.has(achievement.id)
    ? 'Не получено'
    : lastAttemptEarnedIds.has(achievement.id) ? 'За последний тест' : 'Получено';
  const palette = {
    '--ag-text': token.colorText,
    '--ag-muted': token.colorTextSecondary,
    '--ag-surface': token.colorBgContainer,
    '--ag-subtle': token.colorFillAlter,
    '--ag-border': token.colorBorder,
    '--ag-accent': token.colorPrimary,
    '--ag-soft': token.colorPrimaryBg,
    '--ag-accent-text': token.colorPrimaryText,
    '--ag-success': token.colorSuccessText,
    '--ag-success-bg': token.colorSuccessBg,
    '--ag-success-border': token.colorSuccessBorder,
    '--ag-rare-bg': token.colorInfoBg,
    '--ag-rare-text': token.colorInfoText,
    '--ag-legendary-bg': token.colorWarningBg,
    '--ag-legendary-text': token.colorWarningText,
  };

  if (replies) return <div className="achievement-gallery" style={palette}><Suspense fallback={<Spin />}><StoryRepliesPage studentId={api.getAuthStudent()?.id} onBack={() => { setReplies(false); requestAnimationFrame(() => repliesOpener.current?.focus()); }} /></Suspense></div>;

  if (loading) {
    return <div className="ag-loading" role="status" aria-label="Загружаем достижения"><Spin size="large" /></div>;
  }

  if (ranking) return <div className="achievement-gallery" style={palette}><Suspense fallback={<Spin />}><StoryRanking onBack={() => { setRanking(false); requestAnimationFrame(() => rankingOpener.current?.focus()); }} /></Suspense></div>;

  return (
    <div className="achievement-gallery achievement-gallery--collection" style={palette}>
      <header className="ag-header">
        <div className="ag-header-title"><h1>Достижения</h1><p>Твоя коллекция побед</p></div>
        <nav className="ag-story-links" aria-label="Сторис и награды">
          <button type="button" className="ag-artifacts-jump" disabled={!artifactsAvailable} onClick={scrollToArtifacts}
            aria-label="Артефакты" aria-describedby={!artifactsAvailable ? 'artifacts-unavailable' : undefined}>
            <GiftOutlined aria-hidden="true" /><span>Артефакты</span><small id={!artifactsAvailable ? 'artifacts-unavailable' : undefined}>{artifactsAvailable ? 'К коллекции ↓' : 'Пока недоступны'}</small>
          </button>
          <button type="button" ref={rankingOpener} className="ag-artifacts-jump" disabled={!artifactsAvailable} onClick={() => setRanking(true)} aria-label="Рейтинг участников">
            <BarChartOutlined aria-hidden="true" /><span>Рейтинг</span><small>{artifactsAvailable ? 'Баллы' : 'Пока недоступен'}</small>
          </button>
          <button type="button" ref={repliesOpener} className="ag-artifacts-jump" disabled={!artifactsAvailable} onClick={() => setReplies(true)} aria-label="Мои ответы на сторис">
            <MessageOutlined aria-hidden="true" /><span>Мои ответы</span><small>{artifactsAvailable ? 'Проверка' : 'Нет доступа'}</small>
          </button>
        </nav>
      </header>

      <section className="ag-summary" aria-label="Прогресс коллекции">
        <div className="ag-summary-copy">
          <span>Собрано</span>
          <p><strong>{earnedCountTotal}</strong> из {totalCount}</p>
          <Progress percent={percentageTotal} showInfo={false} strokeColor={token.colorPrimary} trailColor={token.colorBorderSecondary} />
          <span>{totalCount > 0 && earnedCountTotal === totalCount ? 'Все достижения получены!' : `Ещё ${totalCount - earnedCountTotal} впереди`}</span>
        </div>
        <Progress type="circle" percent={Math.round(percentageTotal)} size={80} strokeWidth={8}
          strokeColor={token.colorPrimary} trailColor={token.colorBorderSecondary}
          format={percent => <span className="ag-summary-ring"><TrophyOutlined aria-hidden="true" /><span>{percent}%</span></span>} />
      </section>

      <div className="ag-latest">
        <TrophyOutlined aria-hidden="true" />
        <div><strong>За последний тест</strong><span>{lastBadge ? lastBadge.title : 'Нет новых достижений'}</span></div>
        {lastBadge && <button type="button" className="ag-latest-open" onClick={() => openPreview(lastBadge)}
          aria-label={`Рассмотреть последнюю награду «${lastBadge.title}»`} aria-haspopup="dialog"><ExpandOutlined aria-hidden="true" /></button>}
      </div>

      <div className="ag-filters">
        <div className="ag-status-tabs" role="group" aria-label="Статус достижений">
          {[
            ['all', 'Все', null],
            ['earned', 'Получено', earnedCountTotal],
            ['locked', 'Не получено', totalCount - earnedCountTotal],
          ].map(([value, label, count]) => (
            <button type="button" key={value} aria-label={count === null ? label : `${label} ${count}`} aria-pressed={filterStatus === value} onClick={() => setFilterStatus(value)}>
              <span>{label}</span>{count !== null && <span className="ag-count">{count}</span>}
            </button>
          ))}
        </div>
        <div className="ag-selects">
          <Select aria-label="Тип достижений" value={filterType} onChange={value => { setFilterType(value); setFilterRarity('all'); }}
            options={[{ value: 'all', label: 'Все типы' }, { value: 'random', label: 'Случайные' }, { value: 'condition', label: 'За условия' }]} />
          <Select aria-label="Редкость достижений" value={filterRarity} disabled={filterType === 'condition'}
            onChange={value => { setFilterRarity(value); if (value !== 'all') setFilterType('random'); }}
            options={[{ value: 'all', label: 'Любая редкость' }, { value: 'common', label: 'Обычные' }, { value: 'rare', label: 'Редкие' }, { value: 'legendary', label: 'Легендарные' }]} />
        </div>
      </div>

      <div className="ag-collection-heading">
        <h2>Коллекция</h2><span aria-live="polite">Показано {filteredAchievements.length} из {totalCount}</span>
      </div>
      {filteredAchievements.length === 0 ? <Empty description="Нет достижений по выбранным фильтрам" /> : (
        <div className="achievement-grid">
          {filteredAchievements.map(achievement => {
            const earned = totalEarnedIds.has(achievement.id);
            const current = earned && lastAttemptEarnedIds.has(achievement.id);
            return (
              <article key={achievement.id} className={`ag-card${earned ? ' ag-card--earned' : ''}${current ? ' ag-card--current' : ''}`}>
                <span className="ag-card-status">{earned ? <CheckCircleFilled aria-hidden="true" /> : <LockOutlined aria-hidden="true" />}{statusOf(achievement)}</span>
                <AchievementBadge achievement={achievement} size="medium" showDetails locked={!earned} />
                <button type="button" className="ag-card-open" onClick={() => openPreview(achievement)}
                  aria-label={`Рассмотреть достижение «${achievement.title}»`} aria-haspopup="dialog" />
              </article>
            );
          })}
        </div>
      )}
      <div ref={artifactSection} className="ag-artifacts-section" tabIndex={-1} aria-label="Коллекция артефактов">
        <Suspense fallback={null}><StoryAwardCollection onAccessChange={setArtifactsAvailable} /></Suspense>
      </div>
      <Modal open={!!preview} centered footer={null} onCancel={() => setPreview(null)} width={480}
        title={preview ? `Достижение · ${preview.title}` : 'Достижение'} rootClassName="achievement-preview" destroyOnHidden>
        {preview && <div className="ag-preview-content" style={palette}>
          <div className="ag-preview-image">
            {preview.icon && !previewImageFailed
              ? <img src={`/achievements/${preview.icon}`} alt={preview.title} onError={() => setPreviewImageFailed(true)} />
              : <TrophyOutlined aria-label="Изображение достижения недоступно" />}
          </div>
          <p className="ag-preview-status">{statusOf(preview)}</p>
          {preview.description && <p>{preview.description}</p>}
          {preview.type === 'random' && <span className={`ag-preview-rarity ag-preview-rarity--${preview.rarity}`}>
            {({ common: 'Обычный', rare: 'Редкий', legendary: 'Легендарный' })[preview.rarity]}
          </span>}
        </div>}
      </Modal>
    </div>
  );
};

export default AchievementGallery;
