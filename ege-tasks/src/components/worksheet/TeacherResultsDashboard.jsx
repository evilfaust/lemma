import { lazy, Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Table, Tag, Button, Space, Typography, Spin, Empty, Modal, Popconfirm, App, Popover, Select, Switch, Tooltip, Alert, Input } from 'antd';
import { ReloadOutlined, SwapOutlined, CheckCircleOutlined, CloseCircleOutlined, CheckOutlined, CloseOutlined, DeleteOutlined, EditOutlined, EyeOutlined, TrophyOutlined, FileExcelOutlined, HeatMapOutlined, RedoOutlined } from '@ant-design/icons';
import { regradeAnswer } from '../../utils/answerChecker';
import { api } from '../../services/pocketbase';
import { pickRetakeVariant, mcVariantKey } from '../../utils/retakeVariant';
import MathRenderer from '../MathRenderer';
import ClassRemediationModal from './ClassRemediationModal';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';
import { drillAnswerRows, setDrillAnswerCorrect, editDrillAnswer, answerModeOf } from '../../utils/drillTest';
import { hiddenState } from '../../utils/resultsVisibility';
import { useOptionalAuth } from '../../contexts/AuthContext';
import ResultsExportModal from './ResultsExportModal';
import AttemptsSetting from './AttemptsSetting';
import RemediationSetting from './RemediationSetting';
import { remediationOf, remediationScore, remediationAnswer } from '../../utils/workRemediation';
import AttemptTiming from './AttemptTiming';
import RetakeModal from './RetakeModal';
import { retakeCandidates } from '../../utils/attemptRetake';
import ResultAnswerEditor, { ResultCorrectness, ResultGiven } from '../results/ResultAnswerEditor';
import { taskPositions } from '../../utils/resultsExport';

const { Text } = Typography;
const PB_URL = PB_BASE_URL;
const WorkHeatmap = lazy(() => import('../heatmap/WorkHeatmap'));

/**
 * Панель результатов учителя.
 * Таблица попыток учеников с возможностью просмотра ответов, ручного зачёта и выдачи нового варианта.
 *
 * sessionId — id одной выдачи ИЛИ массив id (режим «все выдачи»). Массив нужен
 * потому, что у одной работы легко десяток выдач: летняя/каникулярная программа
 * создаёт персональную ссылку каждому ученику, и результаты по работе оказываются
 * размазаны по сессиям — в разрезе одной выдачи учитель видит пусто.
 * sessionLabels — подписи выдач (id → строка) для колонки «Из выдачи».
 */
const TeacherResultsDashboard = ({ sessionId, sessionLabels = null, sessionsVersion, onSessionsChange, initialExpandedAttemptId = null }) => {
  const { message } = App.useApp();
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedAnswers, setExpandedAnswers] = useState({});
  const [achievements, setAchievements] = useState([]);
  const [achievementsLoading, setAchievementsLoading] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualAttempt, setManualAttempt] = useState(null);
  const [manualRandomAchievementId, setManualRandomAchievementId] = useState(undefined);
  const [manualUnlockedAchievementIds, setManualUnlockedAchievementIds] = useState([]);
  const [mcTestError, setMcTestError] = useState(false);
  const [mcTestReload, setMcTestReload] = useState(0);
  const [mcTestData, setMcTestData] = useState(null); // данные MC-теста для отображения текста опций
  const [classRemOpen, setClassRemOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [heatmapSessionKey, setHeatmapSessionKey] = useState(null);
  const [retakeOpen, setRetakeOpen] = useState(false);
  const [sessionRecords, setSessionRecords] = useState([]); // выдачи: флаг results_hidden, название работы
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [expandedRows, setExpandedRows] = useState([]);
  const [focusedAttempt, setFocusedAttempt] = useState(null);
  const [answerEdit, setAnswerEdit] = useState(null); // { id, value } — правка ответа ученика
  const [answerSaving, setAnswerSaving] = useState(false);
  const auth = useOptionalAuth();
  const canEdit = auth ? auth.canEdit : true;
  const writeLock = useRef(false);

  const sessionIds = useMemo(
    () => (Array.isArray(sessionId) ? sessionId.filter(Boolean) : sessionId ? [sessionId] : []),
    [sessionId]
  );
  const primarySessionId = sessionIds[0] || null;
  const multiSession = sessionIds.length > 1;

  const normalizeAchievementId = useCallback((value) => {
    if (!value) return undefined;
    if (typeof value === 'string') return value || undefined;
    if (typeof value === 'object' && typeof value.id === 'string') return value.id;
    return undefined;
  }, []);

  const normalizeAchievementIds = useCallback((value) => {
    if (!value) return [];

    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object' && typeof item.id === 'string') return item.id;
          return null;
        })
        .filter(Boolean);
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
          return parsed
            .map((item) => (typeof item === 'string' ? item : item?.id))
            .filter(Boolean);
        }
      } catch (_) {
        if (value.trim()) return [value.trim()];
      }
    }

    return [];
  }, []);

  const loadAttempts = useCallback(async () => {
    if (sessionIds.length === 0) return;
    setLoading(true);
    try {
      const data = multiSession
        ? await api.getAttemptsBySessionsFull(sessionIds)
        : await api.getAttemptsBySession(primarySessionId);
      setAttempts(data);
    } catch (err) {
      console.error('Error loading attempts:', err);
    }
    setLoading(false);
  }, [sessionIds, multiSession, primarySessionId]);

  useEffect(() => {
    loadAttempts();
    const interval = setInterval(loadAttempts, 15000);
    return () => clearInterval(interval);
  }, [loadAttempts]);

  // Загружаем MC-тест для сессии (если есть), чтобы отображать текст опций вместо индексов
  useEffect(() => {
    if (!primarySessionId) return;
    let cancelled = false; setMcTestError(false); setMcTestData(null);
    const loadMCTest = async () => {
      try {
        const session = await api.getSession(primarySessionId);
        if (cancelled) return;
        const mcTestId = session?.mc_test || session?.trig_mc_test;
        if (!mcTestId) { setMcTestData(null); return; }
        const mcTest = session.trig_mc_test ? await api.getResultTestData('trig', mcTestId) : await api.getMCTest(mcTestId);
        if (!mcTest || !Array.isArray(mcTest.variants)) throw new Error('Снимок вариантов недоступен');
        if (!cancelled) setMcTestData(mcTest);
      } catch (_) { if (!cancelled) setMcTestError(true); }
    };
    loadMCTest();
    return () => { cancelled = true; };
  }, [primarySessionId, mcTestReload]);

  // Выдачи целиком — переключатель «результаты ученикам» и название для выгрузки
  const sessionKey = sessionIds.join(',');
  useEffect(() => {
    if (!sessionKey) return undefined;
    let cancelled = false;
    api.getSessionsByIds(sessionKey.split(',')).then((list) => {
      if (!cancelled) setSessionRecords(list || []);
    });
    return () => { cancelled = true; };
  }, [sessionKey, sessionsVersion]);

  // Учитель поменял «Несколько попыток» здесь — запись выдачи обновляем на
  // месте и сообщаем панели выдачи (там тот же выключатель).
  const handleAttemptsSaved = (updated) => {
    const byId = new Map((updated || []).map((s) => [s.id, s]));
    setSessionRecords((prev) => prev.map((s) => (byId.has(s.id) ? { ...s, ...byId.get(s.id) } : s)));
    onSessionsChange?.(updated || []);
  };

  const resultsHidden = hiddenState(sessionRecords);

  // Результаты по умолчанию видны ученику сразу; закрыть можно вручную (v3.9.321)
  const handleResultsVisibility = async (visible) => {
    setVisibilitySaving(true);
    try {
      const updated = await api.setSessionsResultsHidden(sessionIds, !visible);
      const byId = new Map(updated.map((s) => [s.id, s]));
      setSessionRecords((prev) => prev.map((s) => (byId.has(s.id) ? { ...s, results_hidden: byId.get(s.id).results_hidden } : s)));
      if (visible) message.success('Результаты открыты — ученики видят баллы и ответы');
      else message.info('Результаты скрыты — ученики видят только «работа сдана»');
    } catch (err) {
      console.error('Error toggling results visibility:', err);
      message.error(err?.code === 'NO_FIELD'
        ? 'Скрытие результатов ещё не включено на сервере (нужна миграция базы)'
        : 'Не удалось изменить видимость результатов');
    }
    setVisibilitySaving(false);
  };

  const loadAchievements = useCallback(async () => {
    setAchievementsLoading(true);
    try {
      const data = await api.getAchievements();
      setAchievements(data);
    } catch (err) {
      console.error('Error loading achievements:', err);
      message.error('Ошибка загрузки достижений');
    }
    setAchievementsLoading(false);
  }, [message]);

  useEffect(() => {
    loadAchievements();
  }, [loadAchievements]);

  const loadAnswers = async (attemptId) => {
    if (expandedAnswers[attemptId]) return;
    try {
      const answers = await api.getAttemptAnswers(attemptId);
      setExpandedAnswers(prev => ({ ...prev, [attemptId]: answers }));
    } catch (err) {
      console.error('Error loading answers:', err);
    }
  };

  // Перезагрузить ответы для конкретной попытки (после зачёта)
  const reloadAnswers = async (attemptId) => {
    try {
      const answers = await api.getAttemptAnswers(attemptId);
      setExpandedAnswers(prev => ({ ...prev, [attemptId]: answers }));
    } catch (err) {
      console.error('Error reloading answers:', err);
    }
  };

  // Засчитать ответ вручную
  useEffect(() => {
    if (!initialExpandedAttemptId || focusedAttempt === initialExpandedAttemptId || !attempts.some(a => a.id === initialExpandedAttemptId)) return;
    setExpandedRows([initialExpandedAttemptId]); setFocusedAttempt(initialExpandedAttemptId);
    const attempt = attempts.find(a => a.id === initialExpandedAttemptId);
    if (!Array.isArray(attempt.drill_answers)) loadAnswers(initialExpandedAttemptId);
  }, [initialExpandedAttemptId, sessionKey, attempts, focusedAttempt]);

  const handleAcceptAnswer = async (answer, attemptId) => {
    if (!canEdit || writeLock.current) return; writeLock.current = true; setAnswerSaving(true);
    try {
      await api.updateAttemptAnswer(answer.id, { is_correct: true });

      // Пересчитать score
      const attempt = attempts.find(a => a.id === attemptId);
      if (attempt) {
        const newScore = (attempt.score || 0) + 1;
        await api.updateAttempt(attemptId, { score: newScore });
        setAttempts(prev => prev.map(a =>
          a.id === attemptId ? { ...a, score: newScore } : a
        ));
      }

      // Обновить ответы в развёрнутой строке
      await reloadAnswers(attemptId);
      message.success('Ответ засчитан');
    } catch (err) {
      console.error('Error accepting answer:', err);
      message.error('Ошибка при зачёте ответа');
    } finally { writeLock.current = false; setAnswerSaving(false); }
  };

  // Исправить сам ответ (неверно распознанный бланк, описка при вводе):
  // ответ перепроверяется по эталону, балл попытки сдвигается на разницу.
  const handleSaveAnswerEdit = async (answer, attemptId, options) => {
    if (!answerEdit || answerEdit.id !== answer.id) return;
    const patch = options ? { answer_raw: String(answerEdit.value ?? ''), answer_normalized: Number(answerEdit.value) || 0, is_correct: answerEdit.value !== '' && !!options[Number(answerEdit.value)]?.is_correct } : regradeAnswer(answerEdit.value, answer.expand?.task?.answer);
    if (patch.answer_raw === (answer.answer_raw || '').trim()) {
      setAnswerEdit(null);
      return;
    }
    if (!canEdit || writeLock.current) return; writeLock.current = true;
    setAnswerSaving(true);
    try {
      await api.updateAttemptAnswer(answer.id, patch);

      const delta = (patch.is_correct ? 1 : 0) - (answer.is_correct ? 1 : 0);
      const attempt = attempts.find(a => a.id === attemptId);
      if (attempt && delta !== 0) {
        const newScore = Math.max(0, (attempt.score || 0) + delta);
        await api.updateAttempt(attemptId, { score: newScore });
        setAttempts(prev => prev.map(a =>
          a.id === attemptId ? { ...a, score: newScore } : a
        ));
      }

      await reloadAnswers(attemptId);
      setAnswerEdit(null);
      message.success(patch.is_correct ? 'Ответ исправлен — верно' : 'Ответ исправлен — неверно');
    } catch (err) {
      console.error('Error editing answer:', err);
      message.error('Не удалось исправить ответ');
    }
    writeLock.current = false; setAnswerSaving(false);
  };

  // Тренировка из генератора (v3.9.296): ответы лежат в самой попытке
  const handleDrillEdit = async (attempt, key) => {
    if (!answerEdit || answerEdit.id !== `${attempt.id}:${key}`) return;
    if (!canEdit || writeLock.current) return; writeLock.current = true; setAnswerSaving(true);
    try {
      const patch = editDrillAnswer(attempt, mcTestData, key, answerEdit.value);
      await api.updateAttempt(attempt.id, patch); setAttempts(old => old.map(a => a.id === attempt.id ? { ...a, ...patch } : a));
      setAnswerEdit(null); message.success('Ответ тренировки исправлен');
    } catch (error) { message.error(error?.message || 'Не удалось исправить ответ'); }
    finally { writeLock.current = false; setAnswerSaving(false); }
  };

  const handleDrillToggle = async (attempt, key, correct) => {
    if (!canEdit || writeLock.current) return; writeLock.current = true; setAnswerSaving(true);
    try {
      const patch = setDrillAnswerCorrect(attempt.drill_answers, key, correct);
      await api.updateAttempt(attempt.id, patch);
      setAttempts(prev => prev.map(a => (a.id === attempt.id ? { ...a, ...patch } : a)));
      if (correct) message.success('Ответ засчитан');
      else message.info('Зачёт отменён');
    } catch (err) {
      console.error('Error toggling drill answer:', err);
      message.error('Не удалось сохранить');
    } finally { writeLock.current = false; setAnswerSaving(false); }
  };

  // Отменить зачёт (снять галочку)
  const handleRejectAnswer = async (answer, attemptId) => {
    if (!canEdit || writeLock.current) return; writeLock.current = true; setAnswerSaving(true);
    try {
      await api.updateAttemptAnswer(answer.id, { is_correct: false });

      const attempt = attempts.find(a => a.id === attemptId);
      if (attempt) {
        const newScore = Math.max(0, (attempt.score || 0) - 1);
        await api.updateAttempt(attemptId, { score: newScore });
        setAttempts(prev => prev.map(a =>
          a.id === attemptId ? { ...a, score: newScore } : a
        ));
      }

      await reloadAnswers(attemptId);
      message.info('Зачёт отменён');
    } catch (err) {
      console.error('Error rejecting answer:', err);
      message.error('Ошибка при отмене зачёта');
    } finally { writeLock.current = false; setAnswerSaving(false); }
  };

  // Новая попытка ученику от его попытки: та же выдача, другой вариант.
  // `cache` — выдачи/попытки/тесты, уже прочитанные в этой пачке (выдача
  // «тем, кто ниже порога» создаёт попытки десятку учеников подряд).
  const createRetake = async (attempt, cache = {}) => {
    // Новый вариант выдаём в той же сессии, где ученик писал: в режиме
    // «все выдачи» попытки приходят из разных выдач одной работы.
    const attemptSessionId = attempt.session || primarySessionId;
    cache.sessions ||= {};
    cache.attempts ||= {};
    cache.variants ||= {};
    if (!(attemptSessionId in cache.sessions)) {
      cache.sessions[attemptSessionId] = await api.getSession(attemptSessionId);
      cache.attempts[attemptSessionId] = await api.getAttemptsBySession(attemptSessionId);
    }
    const session = cache.sessions[attemptSessionId];
    if (!session) throw new Error('Выдача не найдена');
    const allAttempts = cache.attempts[attemptSessionId];
    const base = {
      session: attemptSessionId,
      student_name: attempt.student_name,
      device_id: attempt.device_id,
      student: attempt.student || null, // Копируем student из предыдущей попытки
      status: 'started',
      score: 0,
    };

    let created;
    let label;
    // Тест A/B/C/D: записей `variants` у него нет — варианты лежат в
    // самом тесте, попытка хранит номер в `mc_variant`. Раньше ветки не
    // было: по пустому `session.work` находились варианты без работы
    // (остатки удалённых работ), попытка уходила с чужим вариантом, и
    // ученик вместо теста видел вечную загрузку.
    if (session.mc_test) {
      const vkey = `mc:${session.mc_test}`;
      if (!cache.variants[vkey]) cache.variants[vkey] = (await api.getMCTest(session.mc_test))?.variants || [];
      const mcVariants = cache.variants[vkey];
      const number = pickRetakeVariant(
        mcVariants.map((v) => String(v.number)), allAttempts, attempt, mcVariantKey,
      );
      const chosen = mcVariants.find((v) => String(v.number) === number);
      if (!chosen) throw new Error('В тесте нет вариантов');
      created = await api.createAttempt({
        ...base,
        mc_variant: Number(chosen.number),
        total: (chosen.tasks || []).length,
      });
      label = chosen.number;
    } else {
      const vkey = `w:${session.work}`;
      if (!cache.variants[vkey]) cache.variants[vkey] = await api.getVariantsByWork(session.work);
      const allVariants = cache.variants[vkey];
      if (allVariants.length === 0) throw new Error('В работе нет вариантов');
      const chosenVariantId = pickRetakeVariant(
        allVariants.map((v) => v.id), allAttempts, attempt, (a) => a.variant,
      );
      const chosenVariant = allVariants.find(v => v.id === chosenVariantId);
      const taskList = chosenVariant.expand?.tasks || [];
      created = await api.createAttempt({
        ...base,
        variant: chosenVariantId,
        total: taskList.length,
      });
      label = chosenVariant.number;
    }
    // Следующему ученику пачки вариант подбирается с учётом только что выданных
    allAttempts.push(created);
    return { created, label };
  };

  // Выдать другой вариант
  const handleNewVariant = async (attempt) => {
    Modal.confirm({
      title: 'Выдать другой вариант?',
      content: `Ученику ${attempt.student_name} будет назначен новый вариант. Текущая попытка сохранится.`,
      okText: 'Да, выдать',
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          const { label } = await createRetake(attempt);
          message.success(`Ученику ${attempt.student_name} назначен Вариант ${label}`);
          loadAttempts();
        } catch (err) {
          console.error('Error assigning new variant:', err);
          message.error(err?.message?.startsWith('В ') ? err.message : 'Ошибка при назначении варианта');
        }
      },
    });
  };

  // «Ещё попытка тем, кто ниже порога» — пачкой, по одной на ученика
  const handleIssueRetakes = async (list) => {
    const cache = {};
    let ok = 0;
    for (const a of list) {
      try {
        await createRetake(a, cache);
        ok++;
      } catch (err) {
        console.error('Error issuing retake:', err);
      }
    }
    if (ok === list.length) message.success(`Ещё одна попытка выдана: ${ok}`);
    else message.warning(`Выдано ${ok} из ${list.length} — остальным не получилось, попробуйте ещё раз`);
    loadAttempts();
  };

  const openManualAchievementsModal = (attempt) => {
    setManualAttempt(attempt);
    setManualRandomAchievementId(normalizeAchievementId(attempt.achievement));
    setManualUnlockedAchievementIds(normalizeAchievementIds(attempt.unlocked_achievements));
    setManualModalOpen(true);
  };

  const handleManualAchievementsSave = async () => {
    if (!manualAttempt) return;
    setManualSaving(true);
    try {
      const updated = await api.updateAttempt(manualAttempt.id, {
        achievement: manualRandomAchievementId || null,
        unlocked_achievements: manualUnlockedAchievementIds,
      });

      setAttempts((prev) => prev.map((a) => (
        a.id === manualAttempt.id
          ? {
            ...a,
            ...updated,
            achievement: manualRandomAchievementId || null,
            unlocked_achievements: manualUnlockedAchievementIds,
          }
          : a
      )));

      message.success('Ачивки обновлены');
      setManualModalOpen(false);
      setManualAttempt(null);
    } catch (err) {
      console.error('Error updating manual achievements:', err);
      message.error('Ошибка при сохранении ачивок');
    }
    setManualSaving(false);
  };

  const randomAchievementOptions = useMemo(() => {
    const base = achievements
      .filter((a) => a.type === 'random')
      .map((a) => ({
        value: a.id,
        label: `${a.title}${a.rarity ? ` (${a.rarity})` : ''}`,
      }));

    if (!manualRandomAchievementId) return base;
    if (base.some((o) => o.value === manualRandomAchievementId)) return base;

    const fallback = achievements.find((a) => a.id === manualRandomAchievementId);
    if (fallback) {
      return [...base, {
        value: fallback.id,
        label: `${fallback.title}${fallback.rarity ? ` (${fallback.rarity})` : ''}`,
      }];
    }

    return [...base, { value: manualRandomAchievementId, label: `${manualRandomAchievementId} (не найдено)` }];
  }, [achievements, manualRandomAchievementId]);

  const conditionAchievementOptions = useMemo(() => {
    const base = achievements
      .filter((a) => a.type === 'condition')
      .map((a) => ({
        value: a.id,
        label: a.title,
      }));

    const missingSelected = manualUnlockedAchievementIds.filter(
      (id) => !base.some((o) => o.value === id)
    );
    if (missingSelected.length === 0) return base;

    const extra = missingSelected.map((id) => {
      const fallback = achievements.find((a) => a.id === id);
      return {
        value: id,
        label: fallback?.title || `${id} (не найдено)`,
      };
    });

    return [...base, ...extra];
  }, [achievements, manualUnlockedAchievementIds]);

  const achievementById = useMemo(() => {
    const map = new Map();
    achievements.forEach((a) => map.set(a.id, a));
    return map;
  }, [achievements]);

  const manualIssuedItems = useMemo(() => {
    const items = [];
    if (manualRandomAchievementId) {
      const ach = achievementById.get(manualRandomAchievementId);
      items.push({
        id: manualRandomAchievementId,
        title: ach?.title || manualRandomAchievementId,
        type: 'random',
      });
    }

    manualUnlockedAchievementIds.forEach((id) => {
      const ach = achievementById.get(id);
      items.push({
        id,
        title: ach?.title || id,
        type: 'condition',
      });
    });

    return items;
  }, [manualRandomAchievementId, manualUnlockedAchievementIds, achievementById]);

  const statusMap = {
    started: { color: 'default', text: 'Начат' },
    submitted: { color: 'blue', text: 'Отправлен' },
    corrected: { color: 'green', text: 'Исправлен' },
  };

  const issueNumberByAttemptId = useMemo(() => {
    const grouped = {};
    attempts.forEach((attempt) => {
      const key = `${attempt.session}:${attempt.device_id}`;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(attempt);
    });

    const result = {};
    Object.values(grouped).forEach((group) => {
      group
        .sort((a, b) => new Date(a.created) - new Date(b.created))
        .forEach((attempt, index) => {
          result[attempt.id] = index + 1;
        });
    });

    return result;
  }, [attempts]);

  const columns = [
    {
      title: 'Ученик',
      dataIndex: 'student_name',
      key: 'student_name',
      width: 160,
    },
    ...(multiSession ? [{
      title: 'Из выдачи',
      key: 'sessionLabel',
      width: 170,
      render: (_, record) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {sessionLabels?.[record.session] || record.session}
        </Text>
      ),
    }] : []),
    {
      title: 'Вариант',
      key: 'variant',
      width: 80,
      render: (_, record) => record.expand?.variant?.number || '—',
    },
    {
      title: 'Выдача',
      key: 'issueNumber',
      width: 95,
      render: (_, record) => issueNumberByAttemptId[record.id] || 1,
    },
    {
      title: 'Результат',
      key: 'score',
      width: 100,
      render: (_, record) => {
        if (record.status === 'started') return <Text type="secondary">—</Text>;
        return <Text strong title={remediationOf(record) ? 'Первоначальный балл / текущий балл после РНО (с учётом проверки учителя)' : undefined}>
          {remediationOf(record) ? `${remediationScore(record)} из ${record.total}` : `${record.score} / ${record.total}`}
        </Text>;
      },
    },
    {
      title: 'Время',
      key: 'timing',
      width: 215,
      render: (_, record) => <AttemptTiming attempt={record} />,
    },
    {
      title: 'Статус',
      key: 'status',
      width: 110,
      render: (_, record) => {
        const s = statusMap[record.status] || { color: 'default', text: record.status };
        return <Tag color={s.color}>{s.text}</Tag>;
      },
    },
    {
      title: '',
      key: 'actions',
      width: 120,
      render: (_, record) => (
        <Space size={4}>
          <Button
            type="text"
            icon={<TrophyOutlined />}
            onClick={() => openManualAchievementsModal(record)}
            title="Выдать ачивки вручную"
            size="small"
          />
          <Button
            type="text"
            icon={<SwapOutlined />}
            onClick={() => handleNewVariant(record)}
            title="Другой вариант"
            size="small"
          />
          <Popconfirm
            title="Удалить попытку?"
            description="Все ответы этой попытки будут удалены."
            okText="Удалить"
            cancelText="Отмена"
            onConfirm={async () => {
              try {
                await api.deleteAttempt(record.id);
                setAttempts(prev => prev.filter(a => a.id !== record.id));
                setExpandedAnswers(prev => {
                  const next = { ...prev };
                  delete next[record.id];
                  return next;
                });
                message.success('Попытка удалена');
              } catch (err) {
                message.error('Ошибка при удалении попытки');
              }
            }}
          >
            <Button
              type="text"
              icon={<DeleteOutlined />}
              danger
              size="small"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  // Expandable: ответы по задачам с кнопкой «Засчитать»
  const renderDrillAnswers = (record) => {
    const rows = drillAnswerRows(record, mcTestData);
    if (!rows.length) return <Text type="secondary">Нет ответов</Text>;
    const columns = [
      {
        title: '№', key: 'pos', width: 48,
        render: (_, r) => <Tag style={{ minWidth: 28, textAlign: 'center', fontWeight: 600 }}>{r.position ?? '—'}</Tag>,
      },
      {
        title: 'Задание', key: 'question',
        render: (_, r) => (r.statement ? <MathRenderer text={r.statement} />
          : r.question ? <MathRenderer text={`$${r.question}$`} /> : '—'),
      },
      {
        title: 'Ответ ученика', key: 'given', width: 160,
        render: (_, r) => {
          const variant = (mcTestData?.variants || []).find(v => String(v.number) === String(record.mc_variant ?? record.variant));
          const task = variant?.tasks?.find(t => t.key === r.key), id = `${record.id}:${r.key}`, raw = record.drill_answers.find(a => a.key === r.key)?.given;
          return <ResultAnswerEditor inline type={answerModeOf(mcTestData) === 'choice' ? 'choice' : 'short'} choices={task?.options} originalValue={raw == null ? '' : String(raw)} canEdit={canEdit && !!task}
            value={answerEdit?.id === id ? answerEdit.value : raw == null ? '' : String(raw)} display={<ResultGiven value={r.given} latex={r.givenIsLatex} />}
            editing={answerEdit?.id === id} busy={answerSaving} label="Исправленный ответ" onStart={() => setAnswerEdit({ id, value: raw == null ? '' : String(raw) })}
            onChange={value => setAnswerEdit({ id, value })} onSave={() => handleDrillEdit(record, r.key)} onCancel={() => setAnswerEdit(null)} />;
        },
      },
      {
        title: 'Правильный', key: 'answer', width: 120,
        render: (_, r) => (r.answer ? <MathRenderer text={`$${r.answer}$`} /> : '—'),
      },
      {
        title: 'Результат', key: 'is_correct', width: 130,
        render: (_, r) => <ResultCorrectness correct={r.is_correct} canEdit={canEdit} busy={answerSaving} onAccept={() => handleDrillToggle(record, r.key, true)} onReject={() => handleDrillToggle(record, r.key, false)} />,
      },
    ];
    return <Table columns={columns} dataSource={rows} rowKey="id" pagination={false} size="small" />;
  };

  const expandedRowRender = (record) => {
    if (Array.isArray(record.drill_answers)) return renderDrillAnswers(record);
    const answers = expandedAnswers[record.id];
    if (!answers) return <Spin size="small" />;

    if (answers.length === 0) {
      return <Text type="secondary">Нет ответов</Text>;
    }

    // Строим карту taskId → options[] из MC-теста (для отображения текста вместо индекса)
    const mcOptionsMap = {};
    if (mcTestData) {
      const variantNumber = record.mc_variant ?? record.variant;
      const variantData = (mcTestData.variants || []).find(
        v => String(v.number) === String(variantNumber)
      );
      if (variantData) {
        (variantData.tasks || []).forEach(t => {
          const tid = t.task_id || t.id;
          if (tid && Array.isArray(t.options)) mcOptionsMap[tid] = t.options;
        });
      }
    }

    const positions = taskPositions(record);
    const positionOf = (answer) => positions[answer.task || answer.expand?.task?.id];
    const orderedAnswers = [...answers].sort((a, b) =>
      (positionOf(a) ?? Infinity) - (positionOf(b) ?? Infinity)
    );

    const answerColumns = [
      {
        title: 'Задача',
        key: 'task',
        width: 200,
        render: (_, a) => {
          const task = a.expand?.task;
          const hasContent = Boolean(task?.statement_md || task?.image || task?.image_url);
          const pos = positionOf(a);

          return (
            <Space size={6}>
              {pos != null && (
                <Tag style={{ minWidth: 28, textAlign: 'center', fontWeight: 600 }}>{pos}</Tag>
              )}
              <Text>{task?.code || '—'}</Text>
              {hasContent && (
                <Popover
                  trigger="click"
                  placement="rightTop"
                  title={`Условие ${task?.code || ''}`}
                  overlayStyle={{ maxWidth: 560 }}
                  content={(
                    <div style={{ maxWidth: 520, maxHeight: 420, overflow: 'auto' }}>
                      {task?.statement_md ? (
                        <MathRenderer text={task.statement_md} />
                      ) : (
                        <Text type="secondary">Текст условия отсутствует</Text>
                      )}
                      {(task?.image_url || task?.image) && (
                        <img
                          src={task.image_url || `${PB_URL}/api/files/tasks/${task.id}/${task.image}`}
                          alt=""
                          style={{ maxWidth: '100%', marginTop: 8, borderRadius: 8 }}
                        />
                      )}
                    </div>
                  )}
                >
                  <Button type="text" size="small" icon={<EyeOutlined />} style={{ padding: 0 }} />
                </Popover>
              )}
            </Space>
          );
        },
      },
      {
        title: 'Ответ ученика',
        key: 'answer_raw',
        width: 200,
        render: (_, a) => {
          const taskId = a.expand?.task?.id || a.task;
          const options = mcOptionsMap[taskId];
          const isChoice = sessionRecords.some(s => s.mc_test || s.trig_mc_test) || (record.mc_variant !== undefined && record.mc_variant !== null && record.mc_variant !== '');
          const chosen = options && a.answer_raw !== '' && a.answer_raw != null ? options[Number(a.answer_raw)] : null;


          return <ResultAnswerEditor inline type={options ? 'choice' : 'short'} choices={options} originalValue={a.answer_raw || ''} canEdit={canEdit && (!isChoice || !!options)} display={remediationAnswer(record, a) ?? (options ? <ResultGiven value={chosen?.text || a.answer_raw} latex={!!chosen} /> : undefined)} value={answerEdit?.id === a.id ? answerEdit.value : a.answer_raw || ''}
            editing={answerEdit?.id === a.id} label="Исправленный ответ" busy={answerSaving}
            onChange={value => setAnswerEdit({ id: a.id, value })} onStart={() => setAnswerEdit({ id: a.id, value: a.answer_raw || '' })}
            onSave={() => handleSaveAnswerEdit(a, record.id, options)} onCancel={() => setAnswerEdit(null)} />;
        },
      },
      {
        title: 'Правильный',
        key: 'correct',
        width: 120,
        render: (_, a) => a.expand?.task?.answer || '—',
      },
      {
        title: 'Результат',
        key: 'is_correct',
        width: 120,
        render: (_, a) => <><ResultCorrectness correct={a.is_correct} canEdit={canEdit} busy={answerSaving} onAccept={() => handleAcceptAnswer(a, record.id)} onReject={() => handleRejectAnswer(a, record.id)} /><span>{record.remediation?.answers?.[a.task] && ' · после РНО'}</span></>,
      },
    ];

    return (
      <Table
        columns={answerColumns}
        dataSource={orderedAnswers}
        rowKey="id"
        pagination={false}
        size="small"
      />
    );
  };

  const hasRetakeCandidates = retakeCandidates(attempts, 101).length > 0;
  const hasFinished = attempts.some((a) => a.status === 'submitted' || a.status === 'corrected');

  if (loading && attempts.length === 0) {
    return <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;
  }

  return (
    <div>
      {/* На узком экране кнопки уходят под заголовок, а не сжимают его в столбик */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        flexWrap: 'wrap', gap: 8, marginBottom: 12,
      }}>
        <Text strong style={{ whiteSpace: 'nowrap' }}>Попытки учеников ({attempts.length})</Text>
        <Space size={6} wrap>
          {canEdit && sessionRecords.length > 0 && (
            <Tooltip title="По умолчанию ученик видит результат сразу после сдачи. Выключите, чтобы показать его позже — например, после проверки всего класса.">
              <Space size={6} className="trd-visibility">
                <Text type="secondary" style={{ fontSize: 13 }}>Результаты ученикам</Text>
                <Switch
                  size="small"
                  checked={resultsHidden === 'none'}
                  loading={visibilitySaving}
                  onChange={handleResultsVisibility}
                  checkedChildren="видны"
                  unCheckedChildren="скрыты"
                  aria-label="Результаты ученикам"
                />
              </Space>
            </Tooltip>
          )}
          {canEdit && sessionRecords.length > 0 && (
            <Space wrap><AttemptsSetting sessions={sessionRecords} onSaved={handleAttemptsSaved} /><RemediationSetting sessions={sessionRecords} onSaved={handleAttemptsSaved} /></Space>
          )}
          {canEdit && hasRetakeCandidates && (
            <Tooltip title="Новая попытка с другим вариантом — только тем, у кого лучший результат ниже порога">
              <Button size="small" icon={<RedoOutlined />} onClick={() => setRetakeOpen(true)}>
                Ещё попытка…
              </Button>
            </Tooltip>
          )}
          <Button
            size="small"
            icon={<FileExcelOutlined />}
            disabled={!hasFinished}
            onClick={() => setExportOpen(true)}
          >
            Excel
          </Button>
          <Button size="small" icon={<HeatMapOutlined />} disabled={!hasFinished} onClick={() => setHeatmapSessionKey(sessionKey)}>
            Тепловая карта
          </Button>
          {attempts.length > 0 && !mcTestData && (
            <Button size="small" onClick={() => setClassRemOpen(true)}>
              🩹 Работа над ошибками класса
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            onClick={loadAttempts}
            loading={loading}
            size="small"
          >
            Обновить
          </Button>
        </Space>
      </div>

      {resultsHidden !== 'none' && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={resultsHidden === 'all'
            ? 'Результаты скрыты от учеников: они видят, что работа сдана, но не баллы и не ответы.'
            : 'Результаты скрыты в части выдач этой работы.'}
          action={canEdit ? (
            <Button size="small" loading={visibilitySaving} onClick={() => handleResultsVisibility(true)}>
              Открыть результаты
            </Button>
          ) : null}
        />
      )}

      <ResultsExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        attempts={attempts}
        mcTest={mcTestData}
        sessions={sessionRecords}
        sessionLabels={multiSession ? sessionLabels : null}
      />

      {heatmapSessionKey === sessionKey && (
        <Modal open width={1280} title="Тепловая карта по заданиям" footer={null}
          onCancel={() => setHeatmapSessionKey(null)}
        >
          <Suspense fallback={<Spin size="small" />}>
            <WorkHeatmap attempts={attempts} mcTest={mcTestData} sessions={sessionRecords} />
          </Suspense>
        </Modal>
      )}

      <RetakeModal
        open={retakeOpen}
        onClose={() => setRetakeOpen(false)}
        attempts={attempts}
        onIssue={handleIssueRetakes}
        closed={sessionRecords.length > 0 && sessionRecords.every((s) => s.is_open === false)}
      />

      {classRemOpen && (
        <ClassRemediationModal open onClose={() => setClassRemOpen(false)} attempts={attempts} />
      )}

      {mcTestError && <Alert type="warning" message="Не удалось загрузить снимок вариантов. Правка ответов теста временно недоступна." action={<Button onClick={() => setMcTestReload(v => v + 1)}>Повторить загрузку</Button>} />}
      {attempts.length === 0 ? (
        <Empty description="Пока нет ни одной попытки" />
      ) : (
        <Table
          columns={columns}
          dataSource={attempts}
          rowKey="id"
          size="small"
          pagination={false}
          expandable={{
            expandedRowRender,
            expandedRowKeys: expandedRows,
            onExpand: (expanded, record) => {
              setExpandedRows(old => expanded ? [...new Set([...old, record.id])] : old.filter(id => id !== record.id));
              if (expanded && !Array.isArray(record.drill_answers)) loadAnswers(record.id);
            },
          }}
          scroll={{ x: 600 }}
        />
      )}

      <Modal
        title={manualAttempt ? `Ачивки: ${manualAttempt.student_name}` : 'Ручная выдача ачивок'}
        open={manualModalOpen}
        onCancel={() => setManualModalOpen(false)}
        onOk={handleManualAchievementsSave}
        okText="Сохранить"
        cancelText="Отмена"
        confirmLoading={manualSaving}
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Text type="secondary">Уже выдано</Text>
          {manualIssuedItems.length === 0 ? (
            <Text type="secondary">Пока ничего не выдано</Text>
          ) : (
            <Space wrap>
              {manualIssuedItems.map((item) => (
                <Tag key={`${item.type}:${item.id}`} color={item.type === 'random' ? 'gold' : 'blue'}>
                  {item.title}
                </Tag>
              ))}
            </Space>
          )}

          <Text type="secondary">Случайный значок (achievement)</Text>
          <Select
            allowClear
            showSearch
            placeholder="Выберите значок для выдачи"
            style={{ width: '100%' }}
            loading={achievementsLoading}
            options={randomAchievementOptions}
            value={manualRandomAchievementId}
            onChange={(value) => setManualRandomAchievementId(value)}
            optionFilterProp="label"
          />

          <Text type="secondary">Разблокированные достижения (unlocked_achievements)</Text>
          <Select
            mode="multiple"
            showSearch
            placeholder="Выберите достижения для выдачи"
            style={{ width: '100%' }}
            loading={achievementsLoading}
            options={conditionAchievementOptions}
            value={manualUnlockedAchievementIds}
            onChange={(value) => setManualUnlockedAchievementIds(value)}
            optionFilterProp="label"
          />
        </Space>
      </Modal>
    </div>
  );
};

export default TeacherResultsDashboard;
