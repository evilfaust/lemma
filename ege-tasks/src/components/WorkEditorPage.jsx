import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, Button, Empty, Modal, Result, Spin } from 'antd';
import WorkEditor from './WorkEditor';
import { api } from '../services/pocketbase';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import useLeaveGuard from '../hooks/useLeaveGuard';
import useVariantHistory from '../hooks/useVariantHistory';
import { getWorkClass, workClassFields } from '../utils/workClass';
import { copyWorkFolder } from '../utils/workFolders';
import { variantOrder } from '../utils/variantOrder';
import { composition, metaPatch, readVariant, workMeta } from '../utils/workEditor';

const variantRecord = (workId, { number, tasks }) => ({
  work: workId, number, tasks: tasks.map(t => t.id), order: variantOrder(tasks),
});

/**
 * Работа со всеми задачами вариантов. Любой сбой — исключение: недогруженный
 * вариант нельзя ни показать полным, ни тем более сохранить. `lost` — сколько
 * задач удалили из самого банка: их уже нет нигде.
 */
async function readWork(workId) {
  const [work, records, attemptCount, sessions] = await Promise.all([
    api.getWork(workId, { strict: true }),
    api.getVariantsByWork(workId, { strict: true }),
    api.getAttemptsCountByWork(workId),
    api.getSessionsByWork(workId, { strict: true }),
  ]);
  if (!work) return null;
  const missing = [...new Set(records.flatMap(r => readVariant(r).missing))];
  const extra = missing.length ? await api.getTasksByIds(missing, { strict: true }) : [];
  const byId = new Map(extra.map(t => [t.id, t]));
  const read = records.map(r => readVariant(r, byId));
  return {
    work,
    variants: read.map(({ number, tasks }) => ({ number, tasks })),
    lost: read.filter(v => v.missing.length).map(v => ({ number: v.number, count: v.missing.length })),
    attemptCount,
    sessions: sessions || [],
  };
}

/**
 * Страница редактора работы: загрузка, сохранение и вопрос перед уходом;
 * сам экран — WorkEditor. Без workId ведёт в «Мои работы».
 */
export default function WorkEditorPage({ initialWorkId = null }) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const teacherId = useOptionalAuth()?.teacher?.id;
  const { topics, tags, subtopics, years, sources } = useReferenceData();
  const [status, setStatus] = useState('loading'); // loading | ready | missing | failed
  const [work, setWork] = useState(null);
  const [meta, setMeta] = useState(null);
  const [saved, setSaved] = useState([]);
  const [lost, setLost] = useState([]);
  const [attemptCount, setAttemptCount] = useState(0);
  const [sessions, setSessions] = useState([]);
  const [saving, setSaving] = useState(false);
  const { variants, canUndo, change, undo, patch, reset } = useVariantHistory();
  const request = useRef(0);

  const parametersDirty = useMemo(() => Boolean(work && meta && Object.keys(metaPatch(work, meta)).length), [work, meta]);
  const compositionDirty = useMemo(() => composition(variants) !== composition(saved), [variants, saved]);
  const dirty = status === 'ready' && (parametersDirty || compositionDirty);
  const hasAttempts = attemptCount > 0;
  const guard = useLeaveGuard(dirty);

  useEffect(() => {
    if (!initialWorkId) navigate('/app/works', { replace: true });
  }, [initialWorkId, navigate]);

  const load = useCallback(async (workId) => {
    const current = ++request.current;
    setStatus('loading');
    try {
      const data = await readWork(workId);
      if (current !== request.current) return;
      if (!data) { setStatus('missing'); return; }
      setWork(data.work);
      setMeta(workMeta(data.work));
      reset(data.variants);
      setSaved(data.variants);
      setLost(data.lost);
      setAttemptCount(data.attemptCount);
      setSessions(data.sessions);
      setStatus('ready');
    } catch (error) {
      console.error('Error loading work details:', error);
      if (current === request.current) setStatus('failed');
    }
  }, [reset]);

  useEffect(() => { if (initialWorkId) load(initialWorkId); }, [initialWorkId, load]);

  // Приём открыли в редакторе — список выдач уже другой.
  const reloadSessions = useCallback(async () => {
    try {
      setSessions(await api.getSessionsByWork(initialWorkId, { strict: true }) || []);
    } catch { /* старый список лучше пустого */ }
  }, [initialWorkId]);

  // Задачу поправили или удалили в самом банке: это не правка состава работы.
  const patchTasks = useCallback((fn) => { patch(fn); setSaved(fn); }, [patch]);

  const checked = () => {
    if (!meta.title.trim()) {
      message.warning('Введите название работы');
      return false;
    }
    const { workClass } = meta;
    if (workClass && typeof workClass === 'object' && !workClass.label.trim()) {
      message.warning('Введите название метки класса');
      return false;
    }
    return true;
  };

  /** Записать в эту же работу: true — записано. */
  const saveHere = async () => {
    // Пока редактор открыт, ученики могли начать первую попытку.
    if (compositionDirty) {
      const attempts = attemptCount || await api.getAttemptsCountByWork(work.id);
      if (attempts > 0) {
        setAttemptCount(attempts);
        message.warning('У работы есть попытки. Сохраните изменённый состав как новую работу.');
        return false;
      }
    }

    const data = metaPatch(work, meta);
    if (Object.keys(data).length) {
      const updated = await api.updateWork(work.id, data);
      const topic = meta.topic === (work.topic || null) ? work.expand?.topic : topics.find(t => t.id === meta.topic);
      setWork({ ...work, ...data, ...updated, expand: { ...work.expand, topic } });
    }

    if (compositionDirty) {
      const existing = await api.getVariantsByWorks([work.id], { fields: 'id,number', strict: true });
      const byNumber = new Map(existing.map(v => [v.number, v]));
      // Сначала записываем всё новое, и только потом убираем лишнее: сбой
      // посередине не оставит работу без варианта.
      await Promise.all(variants.map((variant) => {
        const record = variantRecord(work.id, variant);
        const old = byNumber.get(variant.number);
        return old ? api.updateVariant(old.id, record) : api.createVariant(record);
      }));
      const kept = new Set(variants.map(v => v.number));
      await Promise.all(existing.filter(v => !kept.has(v.number)).map(v => api.deleteVariant(v.id)));
      setSaved(variants);
      setLost([]);
    }
    return true;
  };

  /** Новая работа из того, что на экране, в той же папке. Возвращает её id. */
  const saveNew = async (title) => {
    const created = await api.createWork({
      title,
      ...workClassFields(meta.workClass ?? getWorkClass(work)),
      topic: meta.topic,
      time_limit: meta.timeLimit,
      archived: false,
      ...copyWorkFolder(work, teacherId),
      ...(work.print_layout ? { print_layout: work.print_layout } : {}),
    });
    try {
      await Promise.all(variants.map(variant => api.createVariant(variantRecord(created.id, variant))));
    } catch (error) {
      // Работа без части вариантов хуже, чем никакой.
      await api.deleteWork(created.id).catch(() => {});
      throw error;
    }
    return created.id;
  };

  const guarded = async (action) => {
    if (saving || !checked()) return false;
    setSaving(true);
    try {
      return await action();
    } catch (error) {
      console.error('Error saving work:', error);
      message.error('Не удалось сохранить. Правки остались на экране — попробуйте ещё раз');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openWork = (id) => {
    guard.allow();
    navigate(`/app/works/${id}/edit`);
  };

  // Работу уже сдавали и состав изменён — правки идут в новую работу.
  const requiresCopy = hasAttempts && compositionDirty;
  const save = () => guarded(async () => {
    if (!requiresCopy) {
      const ok = await saveHere();
      if (ok) message.success('Сохранено');
      return ok;
    }
    const id = await saveNew(meta.title.trim());
    message.success('Правки сохранены новой работой, прежняя и её результаты не изменились');
    openWork(id);
    return false; // дальше — уже другая работа
  });

  const makeCopy = () => guarded(async () => {
    const id = await saveNew(`${meta.title.trim()} (копия)`);
    message.success(dirty ? 'Копия создана вместе с правками, исходная работа не изменилась' : 'Копия создана — вы в ней');
    openWork(id);
    return true;
  });

  const saveAndLeave = async () => {
    const ok = await guarded(async () => (requiresCopy ? Boolean(await saveNew(meta.title.trim())) : saveHere()));
    if (ok) guard.leave();
    else guard.stay();
  };

  if (status === 'missing') return <Empty description="Работа не найдена. Откройте её из списка «Мои работы»." />;
  if (status === 'failed') {
    return (
      <Result status="warning" title="Работа не загрузилась"
        subTitle="Нет связи с сервером. Сама работа на месте."
        extra={<Button type="primary" onClick={() => load(initialWorkId)}>Повторить</Button>} />
    );
  }
  if (status === 'loading' || !work) {
    return <div style={{ display: 'grid', placeItems: 'center', minHeight: 320 }}><Spin size="large" /></div>;
  }

  return (
    <>
      <WorkEditor
        key={work.id}
        work={work}
        meta={meta}
        onMeta={next => setMeta(prev => ({ ...prev, ...next }))}
        variants={variants}
        setVariants={change}
        patchTasks={patchTasks}
        canUndo={canUndo}
        onUndo={undo}
        lost={lost}
        hasAttempts={hasAttempts}
        attemptCount={attemptCount}
        compositionDirty={compositionDirty}
        dirty={dirty}
        saving={saving}
        onSave={save}
        onCopy={makeCopy}
        onWorkChange={next => setWork(prev => ({ ...prev, ...next }))}
        sessions={sessions}
        onSessionsChange={reloadSessions}
        topics={topics}
        tags={tags}
        subtopics={subtopics}
        years={years}
        sources={sources}
      />
      <Modal
        open={guard.pending}
        title="Сохранить правки в работе?"
        onCancel={guard.stay}
        width={460}
        footer={[
          <Button key="stay" onClick={guard.stay} disabled={saving}>Остаться</Button>,
          <Button key="drop" danger onClick={guard.leave} disabled={saving}>Не сохранять</Button>,
          <Button key="save" type="primary" onClick={saveAndLeave} loading={saving}>{requiresCopy ? 'Сохранить как новую' : 'Сохранить'}</Button>,
        ]}
      >
        {requiresCopy
          ? 'Работу уже сдавали, поэтому изменённый состав сохранится новой работой в той же папке.'
          : 'Без сохранения они пропадут.'}
      </Modal>
    </>
  );
}
