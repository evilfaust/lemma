import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spin, App } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import WorkEditor from './WorkEditor';
import { api } from '../services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import { getWorkClass, workClassFields } from '../utils/workClass';
import { variantOrder, withOrderExtras } from '../utils/variantOrder';

function compositionSnapshot(variants) {
  return JSON.stringify(variants.map(variant => [variant.number, variantOrder(variant.tasks)]));
}

/**
 * Страница редактора работы: грузит работу по workId и рендерит WorkEditor
 * во всю ширину. Список работ — единственный, в «Мои работы» (WorkManager);
 * без workId страница редиректит туда (v3.9.70, левая панель-дубль удалена).
 */
const WorkEditorPage = ({ initialWorkId = null }) => {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const { topics, tags, subtopics, years, sources } = useReferenceData();
  const [workLoading, setWorkLoading] = useState(false);
  const [currentWork, setCurrentWork] = useState(null);
  const [variants, setVariants] = useState([]);
  const [attemptCount, setAttemptCount] = useState(0);
  const [sessions, setSessions] = useState([]);
  const [parametersDirty, setParametersDirty] = useState(false);
  const [savedComposition, setSavedComposition] = useState('[]');
  const composition = useMemo(() => compositionSnapshot(variants), [variants]);
  const compositionDirty = composition !== savedComposition;
  const dirty = parametersDirty || compositionDirty;

  // Без выбранной работы редактору нечего показывать — ведём в список.
  useEffect(() => {
    if (!initialWorkId) navigate('/app/works', { replace: true });
  }, [initialWorkId, navigate]);

  const markParametersDirty = useCallback(() => setParametersDirty(true), []);

  // Защита от закрытия/перезагрузки вкладки с несохранёнными правками.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const goToList = useCallback(() => {
    if (dirty) {
      modal.confirm({
        title: 'Несохранённые изменения',
        content: 'В работе есть несохранённые правки. Перейти к списку без сохранения? Изменения будут потеряны.',
        okText: 'Перейти без сохранения',
        okButtonProps: { danger: true },
        cancelText: 'Остаться',
        onOk: () => navigate('/app/works'),
      });
    } else {
      navigate('/app/works');
    }
  }, [dirty, modal, navigate]);

  const loadWorkDetails = useCallback(async (workId) => {
    if (!workId) return;
    setWorkLoading(true);
    try {
      const work = await api.getWork(workId);
      const variantsData = await api.getVariantsByWork(workId);

      const normalizedVariants = await Promise.all(variantsData.map(async (variant) => {
        let tasks = variant.expand?.tasks || [];
        if (tasks.length === 0 && Array.isArray(variant.tasks) && variant.tasks.length > 0) {
          const loaded = await Promise.all(variant.tasks.map(id => api.getTask(id)));
          tasks = loaded.filter(Boolean);
        }

        if (Array.isArray(variant.order) && variant.order.length > 0) {
          const entryById = new Map(variant.order.map(o => [o.taskId, o]));
          tasks = tasks
            .map(t => withOrderExtras(t, entryById.get(t.id)))
            .sort((a, b) => (entryById.get(a.id)?.position ?? 999) - (entryById.get(b.id)?.position ?? 999));
        }

        return {
          number: variant.number,
          tasks,
        };
      }));

      const attempts = await api.getAttemptsCountByWork(workId);
      const workSessions = await api.getSessionsByWork(workId);

      setCurrentWork(work);
      setVariants(normalizedVariants);
      setAttemptCount(attempts);
      setSessions(workSessions || []);
      setSavedComposition(compositionSnapshot(normalizedVariants));
      setParametersDirty(false);
    } catch (error) {
      console.error('Error loading work details:', error);
      message.error('Ошибка загрузки работы');
    } finally {
      setWorkLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialWorkId) {
      loadWorkDetails(initialWorkId);
    } else {
      setCurrentWork(null);
      setVariants([]);
      setSavedComposition('[]');
      setParametersDirty(false);
      setAttemptCount(0);
      setSessions([]);
    }
  }, [initialWorkId, loadWorkDetails]);

  // Приём открыли в редакторе: список выдач в «Результатах» — сразу с ней.
  const reloadSessions = useCallback(async () => {
    if (!initialWorkId) return;
    try {
      setSessions(await api.getSessionsByWork(initialWorkId, { strict: true }));
    } catch { /* старый список лучше пустого */ }
  }, [initialWorkId]);

  const handleSave = async (values) => {
    if (!currentWork) return;
    try {
      if (compositionDirty) {
        // Пока редактор открыт, ученики могли начать первую попытку.
        const latestAttemptCount = attemptCount || await api.getAttemptsCountByWork(currentWork.id);
        if (latestAttemptCount > 0) {
          setAttemptCount(latestAttemptCount);
          message.warning('У работы есть попытки. Сохраните изменённый состав как новую работу.');
          return;
        }
      }

      const currentClass = workClassFields(getWorkClass(currentWork));
      const nextClass = workClassFields(values.workClass);
      const nextTimeLimit = values.timeLimit || null;
      const nextTopic = values.topic || null;
      const patch = {
        ...(values.title !== (currentWork.title || 'Контрольная работа') ? { title: values.title } : {}),
        ...(nextTopic !== (currentWork.topic || null) ? { topic: nextTopic } : {}),
        ...(nextTimeLimit !== (currentWork.time_limit || null) ? { time_limit: nextTimeLimit } : {}),
        ...(JSON.stringify(nextClass) !== JSON.stringify(currentClass) ? nextClass : {}),
      };

      if (Object.keys(patch).length) {
        const updated = await api.updateWork(currentWork.id, patch);
        setCurrentWork({
          ...currentWork,
          ...updated,
          expand: { ...currentWork.expand, topic: nextTopic === currentWork.topic ? currentWork.expand?.topic : topics.find(topic => topic.id === nextTopic) },
        });
      }
      setParametersDirty(false);

      if (!compositionDirty) {
        message.success('Параметры сохранены');
        return;
      }

      // Для записи нужны только id и номера — полный список с expand задач
      // (сотни килобайт) здесь ни к чему.
      const existingVariants = await api.getVariantsByWorks([currentWork.id], { fields: 'id,number' });
      const existingByNumber = new Map(existingVariants.map(v => [v.number, v]));
      const incomingNumbers = new Set(variants.map(v => v.number));

      // Варианты независимы друг от друга — пишем их разом, а не по очереди.
      await Promise.all([
        ...variants.map((variant) => {
          const payload = {
            work: currentWork.id,
            number: variant.number,
            tasks: variant.tasks.map(t => t.id),
            order: variantOrder(variant.tasks),
          };
          const existing = existingByNumber.get(variant.number);
          return existing
            ? api.updateVariant(existing.id, payload)
            : api.createVariant(payload);
        }),
        ...existingVariants
          .filter(v => !incomingNumbers.has(v.number))
          .map(v => api.deleteVariant(v.id)),
      ]);

      message.success('Работа сохранена');
      setSavedComposition(composition);
      await loadWorkDetails(currentWork.id);
    } catch (error) {
      console.error('Error saving work:', error);
      message.error('Ошибка при сохранении работы');
    }
  };

  const handleSaveAsNew = async (values) => {
    if (!currentWork) return;
    try {
      const newWork = await api.createWork({
        title: values.title || currentWork.title || 'Контрольная работа',
        ...workClassFields(values.workClass),
        topic: values.topic || null,
        time_limit: values.timeLimit || null,
        archived: false,
      });

      await Promise.all(variants.map((variant) => api.createVariant({
        work: newWork.id,
        number: variant.number,
        tasks: variant.tasks.map(t => t.id),
        order: variantOrder(variant.tasks),
      })));

      message.success('Работа сохранена как новая');
      setParametersDirty(false);
      setSavedComposition(composition);
      navigate(`/app/works/${newWork.id}/edit`);
    } catch (error) {
      console.error('Error saving work as new:', error);
      message.error('Ошибка при сохранении работы');
    }
  };

  if (workLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 320 }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={goToList}>
          К списку работ
        </Button>
      </div>
      <WorkEditor
        work={currentWork}
        variants={variants}
        setVariants={setVariants}
        onSave={handleSave}
        onSaveAsNew={handleSaveAsNew}
        hasAttempts={attemptCount > 0}
        compositionDirty={compositionDirty}
        attemptCount={attemptCount}
        sessions={sessions}
        onSessionsChange={reloadSessions}
        dirty={dirty}
        onDirty={markParametersDirty}
        topics={topics}
        tags={tags}
        subtopics={subtopics}
        years={years}
        sources={sources}
      />
    </div>
  );
};

export default WorkEditorPage;
