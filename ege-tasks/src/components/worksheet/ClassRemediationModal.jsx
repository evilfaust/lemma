import { useState, useEffect, useCallback, useMemo } from 'react';
import { Modal, Button, Space, Spin, Alert, Tag, Checkbox, Select, Input, Typography, App } from 'antd';
import { api } from '../../services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import MathRenderer from '../MathRenderer';

const PDF_SERVICE_URL = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';
const EMPTY_ATTEMPTS = [];
const buildStudentUrl = (sessionId) => {
  const base = import.meta.env.VITE_STUDENT_URL || `${window.location.origin}/student`;
  return `${base}/${sessionId}`;
};

/**
 * C4 фаза 3 — «работа над ошибками» для класса.
 * Агрегирует провалы по всем попыткам сессии → частые ошибки (≥ порога) →
 * подбор похожих → создание работы + сессии для класса.
 */
export default function ClassRemediationModal({ open, onClose, attempts = EMPTY_ATTEMPTS, classNumber, workTitle, selection }) {
  const { message } = App.useApp();
  const { canEdit } = useAuth();
  const [loading, setLoading] = useState(false);
  const [agg, setAgg] = useState([]); // [{taskId, code, statement, fail, total, rate}]
  const [threshold, setThreshold] = useState(40);
  const [selectedFailIds, setSelectedFailIds] = useState(() => new Set(selection?.tasks.map(task => task.taskId)));
  const [recipientKeys, setRecipientKeys] = useState(() => new Set(selection?.recipients.map(student => student.key)));
  const [similar, setSimilar] = useState(null);
  const [selectedSimilarIds, setSelectedSimilarIds] = useState(new Set());
  const [loadingSimilar, setLoadingSimilar] = useState(false);
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState(null);

  const [attemptIds] = useState(() => attempts.map(attempt => attempt.id).filter(Boolean));
  const loadAgg = useCallback(async () => {
    const ids = attemptIds;
    if (!ids.length) { setAgg([]); return; }
    setLoading(true);
    try {
      const answers = await api.getAttemptAnswersByAttemptsDetailed(ids);
      const map = new Map();
      for (const ans of answers) {
        const task = ans.expand?.task;
        if (!task) continue;
        const m = map.get(task.id) || { taskId: task.id, code: task.code, statement: (task.statement_md || '').replace(/\s+/g, ' ').slice(0, 140), fail: 0, total: 0 };
        m.total += 1;
        if (!ans.is_correct) m.fail += 1;
        map.set(task.id, m);
      }
      const rows = [...map.values()]
        .map((m) => ({ ...m, rate: Math.round((m.fail / m.total) * 100) }))
        .filter((m) => m.total >= 2)
        .sort((a, b) => b.rate - a.rate);
      setAgg(rows);
    } catch (e) {
      message.error(`Не удалось загрузить ответы: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [attemptIds, message]);

  useEffect(() => {
    if (!open) return;
    setSimilar(null); setSelectedSimilarIds(new Set()); setResult(null);
    if (selection) {
      setTitle(`Работа над ошибками — ${selection.title}`);
      return;
    }
    setTitle(`Работа над ошибками класса${workTitle ? ` — ${workTitle}` : ''}`);
    loadAgg();
  }, [open, loadAgg, workTitle, selection]);

  // частые ошибки по порогу
  const frequent = useMemo(() => agg.filter((m) => m.rate >= threshold), [agg, threshold]);
  useEffect(() => {
    if (!selection) setSelectedFailIds(new Set(frequent.map((m) => m.taskId)));
  }, [frequent, selection]);

  const recipients = selection?.recipients.filter(student => recipientKeys.has(student.key)) || [];
  const visibleTasks = selection
    ? selection.tasks.filter(task => recipients.some(student => task.affected.has(student.key)))
    : frequent;
  const selectedOriginalIds = visibleTasks.filter(task => selectedFailIds.has(task.taskId)).map(task => task.taskId);
  const taskIds = [...new Set([...selectedOriginalIds, ...selectedSimilarIds])];
  const editingLocked = creating || Boolean(draft);

  const clearSimilar = () => { setSimilar(null); setSelectedSimilarIds(new Set()); };

  const loadSimilar = async () => {
    const ids = selectedOriginalIds;
    if (!ids.length) return;
    setLoadingSimilar(true);
    try {
      const res = await fetch(`${PDF_SERVICE_URL}/remediation`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ failed_task_ids: ids, per_task: 2 }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`Сервис ответил ${res.status}`);
      const data = await res.json();
      setSimilar(data);
      setSelectedSimilarIds(new Set((data.all || []).map((t) => t.task_id)));
      if (!data.all?.length) message.info('Похожих задач не нашлось');
    } catch (e) {
      message.error(`Подбор не удался: ${e.message}`);
    } finally {
      setLoadingSimilar(false);
    }
  };

  const createWork = async () => {
    if (!canEdit || creating || !taskIds.length || (selection && !recipients.length)) return;
    setCreating(true);
    try {
      const work = draft?.work || await api.createWork({ title: title || 'Работа над ошибками класса', ...(classNumber ? { class: classNumber } : {}) });
      if (!draft?.variantCreated) {
        setDraft({ work, variantCreated: false });
        await api.createVariant({ work: work.id, number: 1, tasks: taskIds, order: taskIds.map((id, i) => ({ taskId: id, position: i })) });
        setDraft({ work, variantCreated: true });
      }
      const session = await api.createSession({ work: work.id, is_open: true, achievements_enabled: true, student_title: 'Работа над ошибками' });
      setResult({ work, session, recipients });
      message.success(selection ? 'Работа создана' : 'Работа для класса создана');
    } catch (e) {
      message.error(`Не удалось создать: ${e.message}`);
    } finally {
      setCreating(false);
    }
  };

  const total = taskIds.length;

  return (
    <Modal
      open={open} onCancel={onClose} width={760}
      zIndex={selection ? 1200 : undefined}
      title={selection ? 'Работа над ошибками' : '🩹 Работа над ошибками класса'}
      footer={result ? [
        <Button key="c" onClick={onClose}>Закрыть</Button>,
      ] : [
        <Button key="c" disabled={creating} onClick={onClose}>Отмена</Button>,
        canEdit && <Button key="ok" type="primary" loading={creating}
          disabled={total === 0 || loadingSimilar || (selection && !recipients.length)} onClick={createWork}
        >{draft && !creating ? 'Повторить получение ссылки' : selection ? 'Создать и получить ссылку' : 'Создать работу'} ({total})</Button>,
      ]}
      closable={!creating} maskClosable={!creating} keyboard={!creating}
    >
      {result ? (
        <div>
          <Alert type="success" showIcon
            message={selection ? 'Работа создана. Передайте ссылку выбранным ученикам.' : 'Работа создана и открыта для класса'}
            style={{ marginBottom: 12 }}
          />
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{result.work.title}</div>
          {selection && <div style={{ marginBottom: 8 }}>{result.recipients.map(student => student.name).join(', ')}</div>}
          <Input readOnly value={buildStudentUrl(result.session.id)}
            addonAfter={<a onClick={() => { navigator.clipboard.writeText(buildStudentUrl(result.session.id)); message.success('Скопировано'); }}>копировать</a>} />
        </div>
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
      ) : (
        <div>
          {draft && !creating && <Alert type="warning" message="Работа уже создана. Повторите получение ссылки." style={{ marginBottom: 12 }} />}
          {selection ? (
            <div style={{ marginBottom: 12 }}>
              <Typography.Text strong>Ученики ({recipients.length} выбрано)</Typography.Text>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginTop: 4 }}>
                {selection.recipients.map(student => (
                  <Checkbox key={student.key} checked={recipientKeys.has(student.key)} disabled={loadingSimilar || editingLocked}
                    onChange={event => {
                      const checked = event.target.checked;
                      setRecipientKeys(previous => {
                        const next = new Set(previous);
                        if (checked) next.add(student.key);
                        else next.delete(student.key);
                        return next;
                      });
                      clearSimilar();
                    }}
                  >{student.name}</Checkbox>
                ))}
              </div>
            </div>
          ) : <Space style={{ marginBottom: 12 }}>
            <span>Порог «часто проваливают»:</span>
            <Select value={threshold} onChange={value => { setThreshold(value); clearSimilar(); }} disabled={loadingSimilar || editingLocked} style={{ width: 110 }}
              options={[30, 40, 50, 60, 70].map((v) => ({ value: v, label: `≥ ${v}%` }))} />
            <span style={{ color: '#888' }}>задач: {frequent.length}</span>
          </Space>}

          {!selection && agg.length === 0 && <Alert type="info" message="Нет данных по ответам (или это MC-тест без привязки к задачам)." />}
          {selection && !recipients.length && <Alert type="info" message="Выберите учеников для работы над ошибками." />}

          {visibleTasks.length > 0 && (
            <>
              <Typography.Text strong>{selection ? 'Задачи из тепловой карты' : 'Частые ошибки класса'} ({selectedOriginalIds.length} выбрано)</Typography.Text>
              <div style={{ maxHeight: 200, overflow: 'auto', margin: '6px 0 14px' }}>
                {visibleTasks.map((m) => (
                  <label key={m.taskId} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                    <Checkbox aria-label={m.code || `Задача ${m.taskId}`} checked={selectedFailIds.has(m.taskId)} disabled={loadingSimilar || editingLocked}
                      onChange={(e) => {
                        setSelectedFailIds((p) => { const n = new Set(p); e.target.checked ? n.add(m.taskId) : n.delete(m.taskId); return n; });
                        clearSimilar();
                      }}
                    />
                    <span style={{ minWidth: 56, color: '#888' }}>{m.code || 'Задача без кода'}</span>
                    <Tag color="red">{m.rate}% ({m.fail}/{m.total})</Tag>
                    {m.statement && <span style={{ flex: 1, overflow: 'hidden', fontSize: 12 }}><MathRenderer text={m.statement} /></span>}
                  </label>
                ))}
              </div>

              <Space style={{ marginBottom: 8 }}>
                <Button loading={loadingSimilar} disabled={selectedOriginalIds.length === 0 || editingLocked} onClick={loadSimilar}>
                  🩹 Подобрать похожие для отработки
                </Button>
                {similar && <span style={{ color: '#888' }}>{selectedSimilarIds.size} похожих выбрано</span>}
              </Space>

              {similar?.groups?.map((g) => g.picks.length > 0 && (
                <div key={g.source.task_id} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 12, color: '#999' }}>к задаче {g.source.code || '—'}:</div>
                  {g.picks.map((p) => (
                    <label key={p.task_id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '2px 0' }}>
                      <Checkbox checked={selectedSimilarIds.has(p.task_id)} disabled={editingLocked} onChange={(e) => setSelectedSimilarIds((s) => { const n = new Set(s); e.target.checked ? n.add(p.task_id) : n.delete(p.task_id); return n; })} />
                      <span style={{ minWidth: 56, color: '#888' }}>{p.code || '—'}</span>
                      <Tag>{p.pct}%</Tag>
                      <span style={{ flex: 1, overflow: 'hidden', fontSize: 12 }}><MathRenderer text={p.statement} /></span>
                    </label>
                  ))}
                </div>
              ))}

              <div style={{ marginTop: 12 }}>
                <Input addonBefore="Название" value={title} disabled={editingLocked} onChange={(e) => setTitle(e.target.value)} />
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
