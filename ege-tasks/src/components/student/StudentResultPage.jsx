import { useState, useEffect } from 'react';
import { Typography, Spin, Button } from 'antd';
import { ArrowLeftOutlined, CheckCircleOutlined, TrophyOutlined } from '@ant-design/icons';
import MathRenderer from '../MathRenderer';
import { api } from '../../services/pocketbase';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';
import AchievementBadge from './AchievementBadge';
import StudentRemediation from './StudentRemediation';
import { currentScore, currentAnswer, remediationOf } from '../../utils/workRemediation';
import RemediationAnswerHistory from './RemediationAnswerHistory';
import { drillResultAnswers, drillGivenOption } from '../../utils/drillTest';
import { sessionResultsHidden, HIDDEN_RESULTS_NOTE } from '../../utils/resultsVisibility';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import { studentAnswersInTaskOrder } from '../../utils/studentAnswerOrder';
import { moodForPercent } from '../../utils/lemMascot';
import LemMascot from './LemMascot';
import { backFromResult } from '../../utils/studentResultLink';

// «Назад» — как в прежнем разборе «Прогресса» (тот же вид, класс sp-back-btn)
const ResultBackButton = () => (
  <div className="student-result-back">
    <button type="button" className="sp-back-btn" onClick={() => backFromResult()}>
      <ArrowLeftOutlined /> Назад
    </button>
  </div>
);

const { Title, Text } = Typography;

const PB_URL = PB_BASE_URL;

/**
 * Страница результатов ученика.
 */
const StudentResultPage = ({ studentSession, onNavigateToGallery }) => {
  const {
    attempt, tasks, session,
    passingScore = 0, retryEnabled = false, maxAttempts = 0,
    attemptsUsed = 0, attemptsLeft = 0, bestAttempt = null,
    canRetry = false, startRetry, issuedAttempt = null, error = null,
  } = studentSession;
  const [attemptAnswers, setAttemptAnswers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [remediating, setRemediating] = useState(false);
  const [resolvedAchievement, setResolvedAchievement] = useState(null);
  const [resolvedUnlocked, setResolvedUnlocked] = useState([]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await startRetry();
    } finally {
      setRetrying(false);
    }
  };

  // Тренировка из генератора (v3.9.296) хранит ответы в самой попытке; ключ
  // задания в них — тот же `id`, что у задания ученика (`v1-q3`)
  const drillAnswers = Array.isArray(attempt?.drill_answers) ? attempt.drill_answers : null;
  const isDrill = !!drillAnswers;

  useEffect(() => {
    if (!attempt) return;
    if (drillAnswers) {
      setAttemptAnswers(drillResultAnswers(drillAnswers));
      setLoading(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const answers = await api.getAttemptAnswers(attempt.id);
      if (!cancelled) { setAttemptAnswers(answers); setLoading(false); }
    };
    load();
    return () => { cancelled = true; };
  }, [attempt?.id, attempt?.status, attempt?.score, attempt?.remediation?.submitted_at, drillAnswers]);

  const currentAnswers = attemptAnswers.map(a => currentAnswer(attempt, a));
  const remediation = remediationOf(attempt);
  const wrongAnswers = studentAnswersInTaskOrder(
    currentAnswers.filter(a => !a.is_correct), tasks.map(task => task.id),
  );
  const reviewAnswers = remediation ? studentAnswersInTaskOrder(
    currentAnswers.filter(a => remediation.answers[a.task] || !a.is_correct), tasks.map(task => task.id),
  ) : wrongAnswers;
  const score = currentScore(attempt);
  const total = attempt?.total || tasks.length;
  const percentage = total > 0 ? (score / total) * 100 : 0;
  const scoreClass = percentage >= 70 ? 'good' : percentage >= 40 ? 'ok' : 'bad';
  const achievementsEnabled = session?.achievements_enabled || false;
  const testTitle = studentWorkTitle(session);

  useEffect(() => {
    let cancelled = false;
    const loadAchievements = async () => {
      if (!achievementsEnabled || !attempt) {
        setResolvedAchievement(null);
        setResolvedUnlocked([]);
        return;
      }

      // Если expand уже есть — используем его (данные с сервера после отправки теста)
      const expandedAchievement = attempt?.expand?.achievement;
      const expandedUnlocked = attempt?.expand?.unlocked_achievements;

      if (expandedAchievement && Array.isArray(expandedUnlocked)) {
        setResolvedAchievement(expandedAchievement);
        setResolvedUnlocked(expandedUnlocked);
        return;
      }

      // Иначе загружаем по ID (если данные обновились от учителя или через polling)
      const achievementId = typeof attempt?.achievement === 'string'
        ? attempt.achievement : attempt?.achievement?.id;
      const unlockedIds = Array.isArray(attempt?.unlocked_achievements)
        ? attempt.unlocked_achievements : [];

      const idsToLoad = [];
      if (achievementId) idsToLoad.push(achievementId);
      if (unlockedIds.length > 0) idsToLoad.push(...unlockedIds);

      if (idsToLoad.length === 0) {
        setResolvedAchievement(null);
        setResolvedUnlocked([]);
        return;
      }

      const loaded = await api.getAchievementsByIds(idsToLoad);
      if (cancelled) return;

      const byId = new Map(loaded.map((a) => [a.id, a]));
      setResolvedAchievement(achievementId ? byId.get(achievementId) || null : null);
      setResolvedUnlocked(unlockedIds.map((id) => byId.get(id)).filter(Boolean));
    };

    loadAchievements();
    return () => { cancelled = true; };
  }, [achievementsEnabled, attempt?.id, attempt?.achievement, attempt?.unlocked_achievements, attempt?.expand]);

  const hasAchievement = achievementsEnabled && !!resolvedAchievement;
  const hasUnlockedAchievements = achievementsEnabled && resolvedUnlocked.length > 0;

  // Попытки и «Пройти ещё раз» — общие для обычного результата и закрытого.
  const attemptsBlock = retryEnabled && (
    <div className="srp-attempts">
      <div className="srp-attempts-row">
        <span className="srp-attempts-label">
          Попытка <b>{attemptsUsed}</b> из {maxAttempts}
        </span>
        <span className={`srp-attempts-left ${attemptsLeft > 0 ? '' : 'srp-attempts-left--empty'}`}>
          {attemptsLeft > 0 ? `осталось ${attemptsLeft}` : 'попытки закончились'}
        </span>
      </div>
      <div className="srp-dots">
        {Array.from({ length: maxAttempts }, (_, i) => (
          <span
            key={i}
            className={`srp-dot ${i < attemptsUsed ? 'srp-dot--used' : 'srp-dot--free'}`}
          />
        ))}
      </div>
    </div>
  );
  const retryProblem = error && <p role="alert" className="srp-retry-problem">{error}</p>;
  const retryButton = canRetry && (<>
    <Button
      type="primary"
      size="large"
      block
      loading={retrying}
      onClick={handleRetry}
      className="srp-retry-btn"
    >
      Пройти ещё раз
    </Button>
    {retryProblem}
  </>);

  // Попытку выдал учитель — она уже создана и ждёт ученика (v3.9.380);
  // показывается и без «Нескольких попыток».
  const issuedBlock = issuedAttempt && (
    <div className="srp-status srp-status--neutral srp-issued">
      <div className="srp-issued-title">Учитель дал тебе ещё одну попытку</div>
      <div className="srp-issued-sub">Вариант будет другой. В зачёт пойдёт лучший результат.</div>
      <Button type="primary" size="large" block loading={retrying} onClick={handleRetry} className="srp-retry-btn">
        Начать попытку
      </Button>
      {retryProblem}
    </div>
  );

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 60 }}>
        <Spin size="large" />
      </div>
    );
  }

  // Учитель закрыл результаты выдачи (v3.9.321): ни балла, ни разбора ответов.
  if (sessionResultsHidden(session)) {
    return (
      <div className="student-result">
        <ResultBackButton />
        <div className="student-result-header">
          <Title level={4} className="student-result-title">Работа сдана</Title>
          <Text className="student-result-test-title">{testTitle}</Text>
          <Text className="student-result-meta">{attempt?.student_name}</Text>
        </div>
        <div className="student-result-score-card student-result-hidden">
          <LemMascot mood="submitted" seed={attempt?.id} size={120} className="student-result-lem" animate />
          <div className="student-result-score-label">
            Ответы приняты. {HIDDEN_RESULTS_NOTE}
          </div>
        </div>
        {/* Попытки — и при закрытых результатах (без баллов и зачёта):
            до v3.9.368 здесь пропадала кнопка «Пройти ещё раз». */}
        {issuedBlock}
        {retryEnabled && !issuedAttempt && (
          <div className="srp-status srp-status--neutral">
            {attemptsBlock}
            {retryButton}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="student-result">
      <ResultBackButton />
      <div className="student-result-header">
        <Title level={4} className="student-result-title">Результат</Title>
        <Text className="student-result-test-title">{testTitle}</Text>
        <Text className="student-result-meta">
          {attempt?.student_name}
          {attempt?.issueNumber ? ` · Выдача №${attempt.issueNumber}` : ''}
        </Text>
      </div>

      {/* Score card */}
      <div className="student-result-score-card">
        <LemMascot mood={moodForPercent(percentage)} seed={attempt?.id} size={130} className="student-result-lem" animate />
        <div className={`student-result-score-value ${scoreClass}`}>
          {score} из {total}
        </div>
        <div className="student-result-score-label">
          {Math.round(percentage)}% правильных ответов
        </div>
        <div className="student-result-score-bar">
          <div className={`student-result-score-bar-fill ${scoreClass}`} style={{ width: `${percentage}%` }} />
        </div>
      </div>

      {issuedBlock}

      {/* Зачёт / попытки */}
      {(passingScore > 0 || (retryEnabled && !issuedAttempt)) && (() => {
        const bestScore = bestAttempt?.id === attempt?.id ? score : bestAttempt ? currentScore(bestAttempt) : score;
        const bestTotal = bestAttempt?.total ?? total;
        const passed = passingScore > 0 && bestScore >= passingScore;
        const shortfall = Math.max(0, passingScore - bestScore);
        const mod = passingScore > 0 ? (passed ? 'pass' : 'fail') : 'neutral';
        const bestPct = bestTotal > 0 ? Math.min(100, (bestScore / bestTotal) * 100) : 0;
        const thresholdPct = bestTotal > 0 ? Math.min(100, (passingScore / bestTotal) * 100) : 0;
        return (
          <div className={`srp-status srp-status--${mod}`}>
            {/* Статус зачёта */}
            {passingScore > 0 && (
              <div className="srp-status-head">
                <div className="srp-status-icon">{passed ? '✓' : '✕'}</div>
                <div className="srp-status-texts">
                  <div className="srp-status-title">{passed ? 'Зачёт' : 'Не зачёт'}</div>
                  <div className="srp-status-sub">
                    {passed
                      ? `Лучший результат ${bestScore} из ${bestTotal} — порог пройден`
                      : `Лучший результат ${bestScore} из ${bestTotal}. До зачёта не хватает ${shortfall}`}
                  </div>
                </div>
              </div>
            )}

            {/* Прогресс с отметкой проходного балла */}
            {passingScore > 0 && (
              <div className="srp-bar-wrap">
                <div className="srp-bar">
                  <div className={`srp-bar-fill srp-bar-fill--${mod}`} style={{ width: `${bestPct}%` }} />
                  <div className="srp-bar-threshold" style={{ left: `${thresholdPct}%` }}>
                    <span className="srp-bar-threshold-flag">Порог {passingScore}</span>
                  </div>
                </div>
                <div className="srp-bar-caption">
                  <span>Лучший: <b>{bestScore}</b></span>
                  <span>Всего: {bestTotal}</span>
                </div>
              </div>
            )}

            {!issuedAttempt && attemptsBlock}

            {!issuedAttempt && retryButton}
          </div>
        );
      })()}

      {/* Summary */}
      <div className={`student-result-summary ${wrongAnswers.length === 0 ? 'student-result-summary--perfect' : ''}`}>
        {wrongAnswers.length === 0 ? (
          <><CheckCircleOutlined /> Все ответы верны!</>
        ) : (
          <Text type="secondary" style={{ fontSize: 16 }}>Ошибок: {wrongAnswers.length}</Text>
        )}
      </div>

      {/* Блок достижений */}
      {achievementsEnabled && (
        <>
          {/* Полученный случайный значок */}
          {hasAchievement && (
            <div className="achievement-section achievement-reveal">
              <div className="achievement-header">
                <Title level={3} className="achievement-section-title">Получен значок!</Title>
              </div>
              <AchievementBadge achievement={resolvedAchievement} size="large" showDetails animated animationDelay={300} />
            </div>
          )}

          {/* Разблокированные достижения */}
          {hasUnlockedAchievements && (
            <div className="unlocked-section achievement-reveal">
              <div className="achievement-header">
                <Title level={3} className="achievement-section-title">Новые достижения!</Title>
              </div>
              <div className="unlocked-achievements-grid">
                {resolvedUnlocked.map((ach, index) => (
                  <AchievementBadge key={ach.id} achievement={ach} size="medium" showDetails animated animationDelay={800 + index * 200} />
                ))}
              </div>
            </div>
          )}

          {/* Сообщение если значок не выдан (но результат >= 40%) */}
          {!hasAchievement && !hasUnlockedAchievements && percentage >= 40 && (
            <div className="achievement-section" style={{ textAlign: 'center', padding: '20px', background: '#f5f5f5', borderRadius: '12px', marginTop: '16px' }}>
              <Text type="secondary" style={{ fontSize: '14px' }}>
                {percentage >= 90
                  ? 'Все легендарные значки уже получены! Попробуйте разблокировать достижения за специальные условия.'
                  : percentage >= 70
                  ? 'Все редкие значки этого уровня уже получены! Стремитесь к результату 90%+ для легендарных значков.'
                  : 'Все обычные значки уже получены! Набирайте 70%+ для получения редких значков.'
                }
              </Text>
            </div>
          )}

          {/* Кнопка "Мои достижения" */}
          {onNavigateToGallery && (
            <div className="student-result-gallery-btn">
              <Button type="dashed" icon={<TrophyOutlined />} size="large" onClick={onNavigateToGallery}>
                Посмотреть мои достижения
              </Button>
            </div>
          )}
        </>
      )}

      <StudentRemediation key={attempt.id} studentSession={studentSession} wrongAnswers={wrongAnswers} onActiveChange={setRemediating}
        onSubmitted={result => setAttemptAnswers(rows => rows.map(a => result.answers[a.task] ? { ...a, ...result.answers[a.task] } : a))} />

      {/* Список ошибочных задач */}
      {reviewAnswers.length > 0 && !remediating && (
        <>
          <div className="student-result-errors-title">{remediation ? 'Ответы после РНО' : 'Ошибочные задачи'}</div>
          {reviewAnswers.map((answer, i) => {
            const task = tasks.find(t => t.id === answer.task) || answer.expand?.task;
            if (!task) return null;
            const mcOptions = task.mc_options;
            const selectedIndex = mcOptions ? parseInt(answer.answer_raw, 10) : NaN;
            // У тренировки в ответе — исходный номер варианта (`orig`), а
            // вписанный текст вариантом не является
            const selectedOption = isDrill
              ? drillGivenOption(task, answer.given)
              : (mcOptions && !isNaN(selectedIndex) ? mcOptions[selectedIndex] : null);
            const mcOptionText = selectedOption ? selectedOption.text : null;
            const displayAnswer = mcOptionText ?? (answer.answer_raw || '(пусто)');
            const isMcAnswer = mcOptionText !== null;
            return (
              <div key={answer.id} className={`error-task${answer.is_correct ? ' remediation-fixed' : ''}`} style={{ animationDelay: `${0.08 * i}s` }}>
                <div className="task-number">Задача {answer.taskNumber}</div>
                <div className="task-statement">
                  <MathRenderer text={task.statement_md} />
                  {(task.image_url || task.image) && (
                    <img src={task.image_url || `${PB_URL}/api/files/tasks/${task.id}/${task.image}`} alt="" style={{ maxWidth: '100%', marginTop: 8, borderRadius: 12 }} />
                  )}
                </div>
                {remediation?.answers[answer.task] ? <RemediationAnswerHistory attempt={attempt} answer={answer} /> : <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Text type="secondary">Ваш ответ: </Text>
                  <span className="wrong-badge">
                    {isMcAnswer ? <MathRenderer text={`$${displayAnswer}$`} /> : displayAnswer}
                  </span>
                </div>}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};

export default StudentResultPage;
