import { useState, useEffect, useCallback, useRef, Fragment } from 'react';
import { Modal, Button, InputNumber, Input, Space, Spin, Alert, Tag, Empty, Tooltip, Segmented, Checkbox, App } from 'antd';
import { ReloadOutlined, SaveOutlined, SwapOutlined, PlusOutlined, EditOutlined, LockOutlined, UnlockOutlined } from '@ant-design/icons';
import MathRenderer from '../MathRenderer';
import TaskSelectModal from '../TaskSelectModal';
import TaskEditModal from '../TaskEditModal';
import VectorIndexNote from './VectorIndexNote';
import { dailyLocalTask } from '../../utils/dailyTestEditor';
import { api } from '../../services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { useReferenceData } from '../../contexts/ReferenceDataContext';

const PDF_SERVICE_URL = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';

const SIM_PRESETS = {
  template: { label: 'Тот же шаблон', min_cos: 0.85, max_cos: 0.995, note: 'Сначала задачи из одного семейства с другим ответом, затем ближайшие по условию.' },
  balanced: { label: 'Сбалансировано', min_cos: 0.85, max_cos: 0.995, note: 'Подбор в той же теме по условию и структуре задачи.' },
  different: { label: 'Другой сюжет', min_cos: 0.70, max_cos: 0.90, target_cos: 0.80, note: 'Подбор вне семейства образца. Приоритет у той же подтемы; при неполной разметке используется общая тема.' },
};
const SIM_PRESET_OPTIONS = Object.entries(SIM_PRESETS).map(([value, p]) => ({ value, label: p.label }));
const DEFAULT_SETTINGS = { count: 2, simPreset: 'balanced', avoidPrevious: true, strictStructure: false, excludeSameAnswer: false };
const MATCH_LABELS = { family: 'Одно семейство', condition: 'По условию', subtopic: 'Та же подтема', topic: 'Только общая тема' };

function parallelRequest(taskIds, excluded, history, rejected, options) {
  const { min_cos, max_cos, target_cos } = SIM_PRESETS[options.simPreset];
  return {
    task_ids: taskIds, count: options.count, mode: options.simPreset, min_cos, max_cos, target_cos,
    strict_structure: options.strictStructure,
    exclude_same_answer: options.excludeSameAnswer,
    reject_pairs: rejected,
    exclude_task_ids: [...new Set([
      ...excluded,
      ...(options.avoidPrevious ? history.flatMap(f => f.taskIds) : []),
    ])],
  };
}

async function requestParallel(payload, signal) {
  const response = await fetch(`${PDF_SERVICE_URL}/parallel-variants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (!response.ok) throw new Error(`Сервис ответил ${response.status}`);
  return response.json();
}

function cosColor(cos) {
  if (cos == null) return 'default';
  if (cos >= 0.97) return 'red';
  if (cos >= 0.9) return 'orange';
  return 'gold';
}

const TaskCell = ({ t, onPick, onEdit, editing, onToggleLock, full }) => {
  if (!t || t.missing) {
    return (
      <div style={{ height: '100%', boxSizing: 'border-box', padding: 8, border: '1px dashed #ffccc7', borderRadius: 6, background: '#fff2f0', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span style={{ color: '#cf1322' }}>нет подходящей замены</span>
        {onPick && <Button size="small" icon={<PlusOutlined />} onClick={onPick}>Выбрать</Button>}
      </div>
    );
  }
  const imageUrl = full && (t.image || t.image_url)
    ? api.getTaskImageUrl({ ...t, id: t.task_id, collectionName: 'tasks' })
    : '';
  return (
    <div style={{ height: '100%', boxSizing: 'border-box', padding: 8, border: '1px solid #f0f0f0', borderRadius: 6, background: '#fafafa', fontSize: 12 }}>
      <Space size={4} style={{ marginBottom: 4, width: '100%', justifyContent: 'space-between' }}>
        <Space size={4} wrap>
          <span style={{ color: '#888' }}>{t.code}</span>
          <Tag style={{ margin: 0 }}>{t.answer || '—'}</Tag>
          {t.cos != null ? (
            <Tooltip title={`похоже на образец, cos ${t.cos}`}>
              <Tag color={cosColor(t.cos)} style={{ margin: 0 }}>{Math.round(t.cos * 100)}%</Tag>
            </Tooltip>
          ) : t.manual ? <Tag color="blue" style={{ margin: 0 }}>вручную</Tag> : null}
          {MATCH_LABELS[t.match] && <Tag style={{ margin: 0 }}>{MATCH_LABELS[t.match]}</Tag>}
          {t.same_answer && (
            <Tooltip title="Ответ совпадает с образцом — по нему списывание не отличить. Замените, если это важно.">
              <Tag color="volcano" style={{ margin: 0 }}>тот же ответ</Tag>
            </Tooltip>
          )}
          {t.off_spec && (
            <Tooltip title="Структурно задача отличается от образца (форма ответа, объём условия, таблица/чертёж). Взята потому, что более подходящей в базе не нашлось.">
              <Tag color="gold" style={{ margin: 0 }}>иная структура</Tag>
            </Tooltip>
          )}
          {t.solve_rate != null && (
            <Tooltip title="Доля верных ответов учеников по этой задаче — параллели подбираются сопоставимой трудности">
              <Tag style={{ margin: 0, color: '#666' }}>решают {Math.round(t.solve_rate * 100)}%</Tag>
            </Tooltip>
          )}
        </Space>
        <Space size={0}>
          {onToggleLock && (
            <Tooltip title={t.locked ? 'Открепить задачу' : 'Сохранить задачу при повторном подборе'}>
              <Button size="small" type="text" aria-label={t.locked ? 'Открепить задачу' : 'Закрепить задачу'}
                aria-pressed={Boolean(t.locked)} icon={t.locked ? <LockOutlined /> : <UnlockOutlined />} onClick={onToggleLock} />
            </Tooltip>
          )}
          {onEdit && (
            <Tooltip title="Редактировать задачу (починить LaTeX и т.п.)">
              <Button size="small" type="text" loading={editing} icon={<EditOutlined />} onClick={onEdit} />
            </Tooltip>
          )}
          {onPick && (
            <Tooltip title="Заменить задачу вручную">
              <Button size="small" type="text" aria-label="Подобрать замену" icon={<SwapOutlined />} onClick={onPick} />
            </Tooltip>
          )}
        </Space>
      </Space>
      <div style={{ overflow: 'hidden' }}><MathRenderer text={t.statement} /></div>
      {imageUrl && <img src={imageUrl} alt="Рисунок к условию" style={{ display: 'block', maxWidth: '100%', maxHeight: 280 }} />}
    </div>
  );
};

function ParallelCandidatesModal({ target, onCancel, onChoose, onBrowse }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [reject, setReject] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    requestParallel(target.payload, request.signal)
      .then(data => {
        if (request.signal.aborted) return;
        if (!Array.isArray(data.candidates)) throw new Error('Список кандидатов недоступен');
        setPreview(data);
      })
      .catch(e => { if (!request.signal.aborted) setError(e.message); });
    return () => request.abort();
  }, [target]);

  return (
    <Modal open width={930} onCancel={onCancel} styles={{ body: { maxHeight: '65vh', overflowY: 'auto' } }}
      title={`Задание №${target.pos + 1} · параллель ${target.vi + 1}`}
      footer={[
        <Button key="bank" onClick={() => onBrowse(reject)}>Выбрать из банка</Button>,
        <Button key="close" onClick={onCancel}>Закрыть</Button>,
      ]}>
      {target.currentId && (
        <Checkbox checked={reject} onChange={e => setReject(e.target.checked)} style={{ marginBottom: 12 }}>
          Запомнить текущую пару как неподходящую при замене
        </Checkbox>
      )}
      {!preview && !error && <Spin />}
      {error && <Alert showIcon type="error" message={error} />}
      {preview && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))', gap: 12, alignItems: 'start' }}>
          {preview.source && !preview.source.missing && (
            <section aria-label="Задание образца">
              <strong>Образец</strong>
              <TaskCell t={preview.source} full />
            </section>
          )}
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            {preview.candidates.length === 0 && <Empty description="С текущими настройками кандидатов нет" />}
            {preview.candidates.map(task => (
              <section key={task.task_id} aria-label={task.code || 'Кандидат'}>
                <TaskCell t={task} full />
                <Button size="small" onClick={() => onChoose(task, reject)} style={{ marginTop: 4 }}>Выбрать и закрепить</Button>
              </section>
            ))}
          </Space>
        </div>
      )}
    </Modal>
  );
}

/**
 * A4 — семейство параллельных вариантов «по образцу».
 * Берёт базовый набор задач и подбирает параллели (тот же тип, другие числа).
 *
 * @param {boolean} open
 * @param {function} onClose
 * @param {Array} baseTasks - [{id, code, ...}] базовый вариант
 * @param {string[]} excludeTaskIds - задачи, которые нельзя выдавать в параллели
 *        (остальные варианты той же работы — иначе «дубль» повторит вариант 2 оригинала)
 */
export default function ParallelVariantsModal({ open, onClose, baseTasks = [], baseWorkId = null, baseTitle = '', classNumber = null, examLevel, classMarker, excludeTaskIds = [], onOpenWork, onApply }) {
  const { message, modal } = App.useApp();
  const { canEdit } = useAuth();
  const { topics, tags, subtopics, years, sources } = useReferenceData();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const changeSetting = (key, value) => setSettings(prev => ({ ...prev, [key]: value }));
  const { count, simPreset, avoidPrevious, strictStructure, excludeSameAnswer } = settings;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [resultSettings, setResultSettings] = useState(null);
  const requestRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null); // [{id, role, title}] после создания работ
  const [title, setTitle] = useState('');
  const [pickTarget, setPickTarget] = useState(null); // { vi, pos } — какую ячейку заполняем
  const [editTask, setEditTask] = useState(null); // полная задача для TaskEditModal
  const [editingId, setEditingId] = useState(null); // task_id, пока грузим полную задачу

  const [rejectPairs, setRejectPairs] = useState({}); // baseTaskId → [отвергнутые вручную]
  const [families, setFamilies] = useState([]); // прошлые семейства A4 по этим задачам
  const [historyReady, setHistoryReady] = useState(false);
  const [historyWarning, setHistoryWarning] = useState(false);

  // Массивы-пропы пересоздаются на каждом рендере родителя.
  const localEdits = useRef(new Map());
  const editorInput = useRef(null); editorInput.current = { onApply, baseTasks };
  const baseKey = baseTasks.map(t => t.id).filter(Boolean).join(',');
  const excludeKey = excludeTaskIds.filter(Boolean).join(',');

  const settingsChanged = resultSettings !== settings;
  const missingCells = result?.variants.flat().filter(t => !t?.task_id || t.missing).length ?? 0;
  const missingBase = result?.base.some(t => !t?.task_id || t.missing);
  const canSave = result?.base.length > 0 && !missingBase && !missingCells && !settingsChanged && !loading;

  // Патч одной задачи (по task_id) во всём семействе — образец + все параллели.
  const patchFamilyTask = (taskId, patch) => {
    setResult((prev) => {
      if (!prev) return prev;
      const fix = (cell) => (cell && cell.task_id === taskId ? { ...cell, ...patch } : cell);
      return { ...prev, base: prev.base.map(fix), variants: prev.variants.map((v) => v.map(fix)) };
    });
  };

  // Открыть редактор: подтянуть полную задачу из БД.
  const handleEdit = async (taskId) => {
    if (!taskId) return;
    setEditingId(taskId);
    try {
      const full = onApply ? localEdits.current.get(taskId) || baseTasks.find(task => task.id === taskId) || await api.getTask(taskId) : await api.getTask(taskId);
      if (!full) throw new Error('not found');
      setEditTask(onApply ? { ...full, image: '', image_url: full.image_url || (full.image ? api.getTaskImageUrl(full) : '') } : full);
    } catch {
      message.error('Не удалось загрузить задачу');
    } finally {
      setEditingId(null);
    }
  };

  // Сохранить правки задачи и сразу обновить карточки семейства.
  const handleSaveEdit = async (taskId, values) => {
    if (onApply) {
      const updated = await dailyLocalTask(editTask, values);
      localEdits.current.set(taskId, updated);
      patchFamilyTask(taskId, { answer: updated.answer, statement: updated.statement_md });
      setEditTask(null); return;
    }
    await api.updateTask(taskId, values);
    patchFamilyTask(taskId, {
      code: values.code,
      answer: values.answer,
      statement: (values.statement_md || '').replace(/\s+/g, ' ').slice(0, 160),
    });
    setEditTask(null);
    message.success('Задача обновлена');
  };

  // Удалить задачу из базы; в семействе ячейка станет «нет замены».
  const handleDeleteEdit = async (taskId) => {
    const finish = () => { patchFamilyTask(taskId, { missing: true, task_id: null }); setEditTask(null); message.success('Задача удалена'); };
    try {
      await api.deleteTask(taskId);
      finish();
    } catch (error) {
      if (error?.status === 400) {
        modal.confirm({
          title: 'Задача используется в работах',
          content: 'Задача входит в варианты или другие работы. Удалить её отовсюду и убрать из базы?',
          okText: 'Удалить', okButtonProps: { danger: true }, cancelText: 'Отмена',
          onOk: async () => { await api.forceDeleteTask(taskId); finish(); },
        });
      } else {
        message.error('Ошибка при удалении задачи');
      }
    }
  };

  // все задачи, уже занятые в семействе (образец + все параллели) — чтобы не повторять
  const usedIds = (() => {
    const s = new Set(excludeTaskIds);
    if (avoidPrevious) families.forEach(f => f.taskIds.forEach(id => s.add(id)));
    if (result) {
      result.base.forEach((t) => t && !t.missing && s.add(t.task_id));
      result.variants.forEach((v) => v.forEach((t) => t && !t.missing && s.add(t.task_id)));
    }
    return [...s];
  })();

  const openCandidates = (vi, pos) => {
    const payload = parallelRequest(baseKey.split(','), usedIds, families, rejectPairs, settings);
    setPickTarget({
      vi, pos, payload: { ...payload, candidate_position: pos },
      currentId: result.variants[vi][pos]?.task_id,
    });
  };

  const updateCell = (vi, pos, update) => {
    setResult(prev => ({
      ...prev,
      variants: prev.variants.map((variant, v) => v === vi
        ? variant.map((cell, p) => p === pos ? update(cell) : cell)
        : variant),
    }));
  };

  const chooseCandidate = (task, rejectCurrent = pickTarget?.rejectCurrent) => {
    if (!pickTarget || !task.task_id) return;
    const { vi, pos, currentId } = pickTarget;
    if (usedIds.includes(task.task_id)) {
      message.warning('Эта задача уже занята или исключена.');
      return;
    }
    const baseId = result?.base?.[pos]?.task_id;
    if (rejectCurrent && currentId && baseId) {
      setRejectPairs((prev) => ({
        ...prev,
        [baseId]: [...new Set([...(prev[baseId] || []), currentId])],
      }));
      if (!onApply) api.markRejectedParallel(baseId, currentId).then(family => {
        if (!family) message.warning('Отклонение учтено в этом подборе. Записать его в историю не удалось.');
      });
    }
    updateCell(vi, pos, () => ({
      ...task, statement: (task.statement || '').replace(/\s+/g, ' ').slice(0, 160), locked: true,
    }));
    setPickTarget(null);
  };

  const generate = useCallback(async (base, excluded, history, rejected, options, locked = []) => {
    const ids = base ? base.split(',') : [];
    if (ids.length === 0) return;
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true); setError(null);
    try {
      const payload = parallelRequest(ids, excluded ? excluded.split(',') : [], history, rejected, options);
      const preview = await requestParallel({ ...payload, locked_cells: locked }, request.signal);
      if (!request.signal.aborted) {
        if (locked.length && preview.locks_dropped == null) throw new Error('Сервис подбора пока не поддерживает закрепление задач');
        if (editorInput.current.onApply) preview.base = preview.base.map(cell => {
          const task = localEdits.current.get(cell.task_id) || editorInput.current.baseTasks.find(t => t.id === cell.task_id);
          return task ? { ...cell, statement: task.statement_md, answer: task.answer } : cell;
        });
        setResult(preview);
        setResultSettings(options);
      }
    } catch (e) {
      if (!request.signal.aborted) {
        setError(e.message);
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, []);

  const regenerate = () => {
    const locked = result?.variants.slice(0, count).flatMap((cells, variant) =>
      cells.flatMap((cell, position) => cell?.locked && !cell.missing
        ? [{ variant, position, task_id: cell.task_id }]
        : [])
    );
    generate(baseKey, excludeKey, families, rejectPairs, settings, locked);
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    localEdits.current.clear();
    setTitle(baseTitle || 'Вариант');
    setSettings(DEFAULT_SETTINGS);
    setResult(null);
    setCreated(null);
    setPickTarget(null);
    setEditTask(null);
    setFamilies([]);
    setError(null);
    setHistoryReady(false);
    setHistoryWarning(false);
    const ids = baseKey ? baseKey.split(',') : [];
    setLoading(ids.length > 0);
    if (ids.length) {
      Promise.allSettled([api.getVariantFamiliesByTasks(ids), api.getRejectedParallels(ids)]).then(([past, pairs]) => {
        if (cancelled) return;
        const list = past.status === 'fulfilled' ? past.value : [];
        const rejected = pairs.status === 'fulfilled' ? pairs.value : {};
        setHistoryWarning(past.status === 'rejected' || pairs.status === 'rejected');
        setFamilies(list);
        setRejectPairs(rejected);
        setHistoryReady(true);
        generate(baseKey, excludeKey, list, rejected, DEFAULT_SETTINGS);
      });
    }
    return () => {
      cancelled = true;
      requestRef.current?.abort();
    };
  }, [open, baseKey, excludeKey, baseTitle, baseWorkId, generate]);

  const applyToDraft = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const ids = [...new Set([...result.base, ...result.variants.flat()].map(task => task.task_id))];
      const hydrated = new Map(await Promise.all(ids.map(async id => [id, localEdits.current.get(id) || baseTasks.find(task => task.id === id) || await api.getTask(id)])));
      if ([...hydrated.values()].some(task => !task)) throw new Error('Задача больше недоступна');
      await onApply([result.base, ...result.variants].map((tasks, index) => ({ number: index + 1, tasks: tasks.map(cell => hydrated.get(cell.task_id)) })));
    } catch (err) { message.error(err.message || 'Не удалось применить варианты'); } finally { setSaving(false); }
  };

  // Создать работы в «Мои работы»: оригинал + дубль 1..N, связать в variant_family.
  const createWorks = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    const createdIds = []; // для отката, если оборвёмся на середине семейства
    try {
      const mkVariant = (workId, ids) =>
        api.createVariant({ work: workId, number: 1, tasks: ids, order: ids.map((id, i) => ({ taskId: id, position: i })) });
      const works = [];
      const classFields = {
        ...(classNumber ? { class: classNumber } : {}),
        ...(examLevel ? { exam_level: examLevel } : {}),
        ...(classMarker ? { class_marker: classMarker } : {}),
      };

      // 1) оригинал — переиспользуем исходную работу, либо создаём из образца
      const baseIds = result.base.map(t => t.task_id);
      if (baseWorkId) {
        // Исходную работу не переименовываем — показываем её настоящее название.
        works.push({ id: baseWorkId, role: 'оригинал', title: baseTitle || 'исходная работа' });
      } else {
        const w = await api.createWork({ title: `${title} — оригинал`, ...classFields });
        createdIds.push(w.id);
        await mkVariant(w.id, baseIds);
        works.push({ id: w.id, role: 'оригинал', title: w.title });
      }

      // 2) параллели → дубль N
      for (let i = 0; i < result.variants.length; i++) {
        const ids = result.variants[i].map(t => t.task_id);
        const w = await api.createWork({ title: `${title} — дубль ${i + 1}`, ...classFields });
        createdIds.push(w.id);
        await mkVariant(w.id, ids);
        works.push({ id: w.id, role: `дубль ${i + 1}`, title: w.title });
      }

      // 3) запись связи на уровне задач (variant_family)
      try {
        await api.markVariantFamily(result.base, result.variants, title);
      } catch {
        message.warning('Работы созданы. Связь с образцом сохранить не удалось.');
      }

      setCreated(works);
      message.success(`Создано работ: ${createdIds.length}`);
    } catch (e) {
      // Полусемейство хуже, чем ничего: пользователь не поймёт, какие дубли
      // созданы, а какие нет. Убираем всё, что успели создать этим запуском.
      const rollback = await Promise.allSettled(createdIds.map(id => api.deleteWork(id)));
      const partial = rollback.some(item => item.status === 'rejected' && item.reason?.status !== 404);
      message.error(partial
        ? `Не удалось создать комплект: ${e.message}. Проверьте оставшиеся работы в разделе «Мои работы».`
        : `Не удалось создать комплект: ${e.message}.`);
    } finally {
      setSaving(false);
    }
  };

  const cols = result ? 1 + result.variants.length : 1;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      width={Math.min(360 * cols, 1200)}
      title="🧬 Параллельные варианты (по образцу)"
      footer={[
        canEdit && result && !created && (
          <Button key="save" type="primary" icon={<SaveOutlined />} disabled={!canSave} loading={saving} onClick={onApply ? applyToDraft : createWorks}>
            {onApply ? 'Применить варианты к ЕДТ' : 'Создать работы в «Мои работы»'}
          </Button>
        ),
        <Button key="close" onClick={onClose} disabled={saving}>Закрыть</Button>,
      ]}
    >
      {created ? (
        <div>
          <Alert type="success" showIcon style={{ marginBottom: 12 }}
            message={`Создано работ: ${created.length - (baseWorkId ? 1 : 0)}. Они доступны в разделе «Мои работы».`} />
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            {created.map((w) => (
              <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: '#fafafa', border: '1px solid #f0f0f0', borderRadius: 6 }}>
                <Tag color={w.role === 'оригинал' ? 'gold' : 'blue'}>{w.role}</Tag>
                <span style={{ flex: 1 }}>{w.title}</span>
                {onOpenWork && <Button size="small" onClick={() => { onOpenWork(w.id); onClose(); }}>Открыть</Button>}
              </div>
            ))}
          </Space>
        </div>
      ) : (
      <>
      <Alert
        type="info" showIcon style={{ marginBottom: 12 }}
        message="Подбор ищет задачи той же темы для каждой позиции образца. Проверьте, что задания сопоставимы по способу решения и сложности."
      />
      {historyWarning && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message="Часть истории подбора недоступна. В комплекте могут встретиться задачи из прошлых параллелей или ранее отклонённые задачи." />
      )}
      {families.length > 0 && (
        <Alert
          type="info" showIcon style={{ marginBottom: 12 }}
          message={`Для этих задач параллели уже создавались (${families.length === 1 ? 'семейство' : 'семейств'}: ${families.length}${families[0]?.label ? `, «${families[0].label}»` : ''}).`}
          description={
            <Checkbox checked={avoidPrevious} disabled={loading || saving} onChange={e => changeSetting('avoidPrevious', e.target.checked)}>
              Не предлагать задачи из прошлых параллелей ({[...new Set(families.flatMap((f) => f.taskIds))].length} шт.)
            </Checkbox>
          }
        />
      )}

      <Space style={{ marginBottom: 12, width: '100%' }} wrap>
        <span>Название:</span>
        <Input value={title} disabled={saving} onChange={(e) => setTitle(e.target.value)} style={{ width: 220 }} placeholder="Название работ" />
        <span>Параллелей:</span>
        <InputNumber min={1} max={5} precision={0} value={count} disabled={loading || saving} onChange={v => changeSetting('count', v ?? DEFAULT_SETTINGS.count)} />
        <span>Режим подбора</span>
        <Segmented options={SIM_PRESET_OPTIONS} value={simPreset} disabled={loading || saving} onChange={v => changeSetting('simPreset', v)} />
        <Button icon={<ReloadOutlined />} aria-label="Подобрать комплект" disabled={!historyReady || saving} loading={loading}
          onClick={regenerate}>Подобрать</Button>
      </Space>
      <div style={{ marginBottom: 8, color: 'var(--ant-color-text-secondary, #595959)' }}>{SIM_PRESETS[simPreset].note}</div>
      <Space style={{ marginBottom: 12 }} wrap>
        <Checkbox checked={strictStructure} disabled={loading || saving}
          onChange={e => changeSetting('strictStructure', e.target.checked)}>
          Только совместимая структура
        </Checkbox>
        <Checkbox checked={excludeSameAnswer} disabled={loading || saving}
          onChange={e => changeSetting('excludeSameAnswer', e.target.checked)}>
          Исключить совпадающие ответы с образцом
        </Checkbox>
      </Space>

      {loading && <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>}
      {!loading && error && <Alert type="error" showIcon message={error} />}
      {!loading && result?.locks_dropped > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message={`Не удалось сохранить закрепление для ${result.locks_dropped} задач. Проверьте обновлённый комплект.`} />
      )}
      {!loading && result && settingsChanged && (
        <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Настройки изменились. Нажмите «Подобрать», чтобы обновить комплект." />
      )}
      {!loading && missingBase && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }} message="В образце есть задачи, недоступные в банке. Обновите исходный вариант." />
      )}
      {!loading && missingCells > 0 && (
        <Alert
          type="warning" showIcon style={{ marginBottom: 12 }}
          message={`Пустых ячеек: ${missingCells}. Заполните их вручную или измените настройки и запустите подбор снова.`}
          description={<VectorIndexNote alwaysShow />}
        />
      )}

      {!loading && result && (
        <div style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(225px, 1fr))`, columnGap: 10, rowGap: 6, alignItems: 'stretch' }}>
          {/* Шапка колонок */}
          <div style={{ fontWeight: 600, marginBottom: 2, textAlign: 'center' }}>Образец</div>
          {result.variants.map((_, vi) => (
            <div key={`h${vi}`} style={{ fontWeight: 600, marginBottom: 2, textAlign: 'center', color: '#1890ff' }}>
              Параллель {vi + 1}
            </div>
          ))}

          {/* Строки задач: каждая позиция образца + параллели в одной grid-строке */}
          {result.base.map((bt, i) => (
            <Fragment key={i}>
              <TaskCell
                t={bt}
                onEdit={canEdit && !saving && !bt?.missing && bt?.task_id ? () => handleEdit(bt.task_id) : undefined}
                editing={editingId === bt?.task_id}
              />
              {result.variants.map((variant, vi) => {
                const cell = variant[i];
                return (
                  <TaskCell
                    key={vi}
                    t={cell}
                    onPick={saving || settingsChanged ? undefined : () => openCandidates(vi, i)}
                    onToggleLock={saving || !cell?.task_id || cell.missing ? undefined
                      : () => updateCell(vi, i, task => ({ ...task, locked: !task.locked }))}
                    onEdit={canEdit && !saving && !cell?.missing && cell?.task_id ? () => handleEdit(cell.task_id) : undefined}
                    editing={editingId === cell?.task_id}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
        </div>
      )}

      {!loading && !baseKey && <Empty description="Нет задач в образце" />}
      </>
      )}

      {open && pickTarget && !pickTarget.fromBank && (
        <ParallelCandidatesModal target={pickTarget} onCancel={() => setPickTarget(null)}
          onChoose={chooseCandidate}
          onBrowse={rejectCurrent => setPickTarget(prev => ({ ...prev, rejectCurrent, fromBank: true }))} />
      )}
      <TaskSelectModal
        visible={open && Boolean(pickTarget?.fromBank)}
        onCancel={() => setPickTarget(null)}
        onSelect={task => chooseCandidate({ task_id: task.id, code: task.code, answer: task.answer, statement: task.statement_md, manual: true })}
        excludeIds={usedIds}
        initialFilters={pickTarget && result?.base[pickTarget.pos]?.topic
          ? { topic: result.base[pickTarget.pos].topic } : null}
      />

      {editTask && (
        <TaskEditModal
          task={editTask}
          visible={!!editTask}
          onClose={() => setEditTask(null)}
          onSave={handleSaveEdit}
          onDelete={onApply ? undefined : handleDeleteEdit}
          localOnly={!!onApply}
          editDescription={onApply ? "Правки сохранятся только в черновике ЕДТ." : undefined}
          allTags={tags || []}
          allSources={sources || []}
          allYears={years || []}
          allSubtopics={subtopics || []}
          allTopics={topics || []}
        />
      )}
    </Modal>
  );
}
