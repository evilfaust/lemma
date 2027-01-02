import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Input, InputNumber, Modal, Select, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { loadExternalWeaknessData, loadStudentPractice } from '../../../hooks/useStudentWeaknessProfile';
import useStatementImages from '../../../hooks/useStatementImages';
import { plural } from '../../../utils/todayDesk';
import { PanelTask } from '../../work-editor/Panel';
import '../../work-editor/workEditor.css';
import { byDifficulty, isWeak, practiceTopics, reasonText } from './practicePick';
import { createPicker, loadTakenTaskIds } from './practiceSource';
import { addPickedWorkItem } from './buildProgram';
import { folderNote, loadPersonalFolder } from './personalWork';
import './practice.css';

/** С чего начинается окно: слабые темы по порядку, задач на каждую. */
const START = { topics: 3, tasks: 4 };

const resultText = (row) => {
  const parts = [];
  if (row.attempts) parts.push(`верно ${row.correct} из ${row.attempts}`);
  if (row.mistakes.length) parts.push(`${row.mistakes.length} ${plural(row.mistakes.length, 'ошибка не исправлена', 'ошибки не исправлены', 'ошибок не исправлено')}`);
  return parts.join(' · ') || 'не решал';
};

/**
 * Работа над ошибками одному ученику (v3.9.660): темы с числом задач слева,
 * подобранные задачи справа — видно, почему взята каждая, любую можно
 * заменить или убрать до создания работы.
 *
 * blocks — общие задания класса, items — пункты программы (их задачи не
 * повторяем); getProgram — программа ученика, нет — создаёт. campaign —
 * задание класса: по нему папка в «Моих работах».
 */
export default function PracticeModal({ open, student, group, campaign = null, periods = [], week = null, blocks = [], items = [], getProgram, onClose, onDone }) {
  const { message } = App.useApp();
  const { topics, egeBaseTopics, subtopics } = useReferenceData();
  const [status, setStatus] = useState('loading'); // loading | ready | failed
  const [rows, setRows] = useState([]);
  const [picks, setPicks] = useState([]); // { task, reason, topicId }
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [noSimilar, setNoSimilar] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [place, setPlace] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const picker = useRef(null);
  const rejected = useRef([]); // заменённые и убранные второй раз не предлагаем

  const subtopicById = useMemo(() => new Map((subtopics || []).map((s) => [s.id, s])), [subtopics]);
  const images = useStatementImages(useMemo(() => picks.map((p) => p.task), [picks]), open);

  const find = async (current, topicId, count) => {
    const found = await picker.current.pick(topicId, count, [...current.map((p) => p.task), ...rejected.current]);
    setNoSimilar(picker.current.similarFailed);
    return found.map((p) => ({ ...p, topicId }));
  };

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    (async () => {
      setStatus('loading');
      setPicks([]); setNoSimilar(false); setNote('');
      setTitle('Работа над ошибками');
      setPlace(week || 0);
      rejected.current = [];
      try {
        const [{ profile, history }, exclude] = await Promise.all([
          loadExternalWeaknessData().catch(() => null).then((external) => loadStudentPractice({ student, external: external || { taskResults: [], exams: [] }, egeBaseTopics })),
          loadTakenTaskIds({ blocks, items }),
        ]);
        if (!alive) return;
        const list = practiceTopics({ profile, history, topicsById: new Map((topics || []).map((t) => [t.id, t])) })
          .filter((r) => r.attempts || r.mistakes.length);
        picker.current = createPicker({ history, exclude });
        let first = [];
        for (const row of list.filter(isWeak).slice(0, START.topics)) first = [...first, ...await find(first, row.topicId, START.tasks)];
        if (!alive) return;
        setRows(list);
        setPicks(first);
        setStatus('ready');
      } catch (error) {
        console.error('Practice load:', error);
        if (alive) setStatus('failed');
      }
    })();
    return () => { alive = false; };
    // Список пунктов во время работы окна может перечитаться — подбор не сбрасываем.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student?.id, attempt]);

  const change = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      message.error('Не удалось подобрать задачи. Попробуйте ещё раз');
    } finally {
      setBusy(false);
    }
  };

  const setCount = (topicId, value) => {
    const count = value || 0;
    const own = picks.filter((p) => p.topicId === topicId);
    if (count === own.length) return;
    if (count < own.length) {
      const keep = new Set(own.slice(0, count));
      setPicks(picks.filter((p) => p.topicId !== topicId || keep.has(p)));
      return;
    }
    change(async () => {
      const found = await find(picks, topicId, count - own.length);
      if (found.length < count - own.length) message.info('Больше подходящих задач в этой теме нет');
      if (found.length) setPicks([...picks, ...found]);
    });
  };
  const drop = (pick) => {
    rejected.current.push(pick.task);
    setPicks(picks.filter((p) => p !== pick));
  };
  const another = (pick) => change(async () => {
    const [found] = await find(picks, pick.topicId, 1);
    if (!found) { message.info('Других подходящих задач в этой теме нет'); return; }
    rejected.current.push(pick.task);
    setPicks(picks.map((p) => (p === pick ? found : p)));
  });

  const create = async () => {
    setSaving(true);
    try {
      const [program, folder] = [await getProgram(), await loadPersonalFolder(campaign)];
      const ids = [...new Set(picks.map((p) => p.topicId))];
      await addPickedWorkItem({
        programId: program.id, week: place || null, student, gradeNum: Number(group?.grade) || 10,
        tasks: byDifficulty(picks).map((p) => p.task), title: title.trim(), folder, description: note.trim(),
        topicId: ids.length === 1 ? ids[0] : null,
      });
      message.success(`Работа добавлена ученику. ${folderNote(folder)}`, 6);
      onDone();
      onClose();
    } catch (error) {
      console.error('Practice create:', error);
      message.error('Не удалось создать работу. Подобранные задачи остались на экране');
    } finally {
      setSaving(false);
    }
  };

  const labelOf = new Map(rows.map((r) => [r.topicId, r.label]));
  const shown = rows.filter((r) => picks.some((p) => p.topicId === r.topicId));
  const total = picks.length;

  return (
    <Modal
      open={open} onCancel={onClose} width={1120} destroyOnHidden maskClosable={false} style={{ top: 24 }}
      title={`Подобрать задачи · ${student?.name || ''}`}
      footer={(
        <div className="pr-foot">
          <span>{total ? `${total} ${plural(total, 'задача', 'задачи', 'задач')}` : 'Задачи не выбраны'}</span>
          <Button onClick={onClose}>Отмена</Button>
          <Button type="primary" disabled={!total || !title.trim() || busy || status !== 'ready'} loading={saving} onClick={create}>Создать работу</Button>
        </div>
      )}
    >
      {status === 'loading' && <div className="pr-state"><Spin /><p>Смотрю, где ученик ошибался…</p></div>}
      {status === 'failed' && (
        <div className="pr-state"><p>Не удалось прочитать результаты ученика.</p><Button onClick={() => setAttempt((n) => n + 1)}>Повторить</Button></div>
      )}
      {status === 'ready' && !rows.length && (
        <div className="pr-state"><p>Ученик ещё ничего не решал — подбирать не по чему. Добавьте готовую работу или задачи по теме.</p></div>
      )}
      {status === 'ready' && rows.length > 0 && (
        <div className="pr we">
          <section className="pr-topics" aria-label="Темы">
            <p className="pr-hint">Сверху — где получается хуже всего. Число справа — сколько задач взять.</p>
            {rows.map((r) => (
              <div key={r.topicId} className={`pr-topic${isWeak(r) ? ' is-weak' : ''}`}>
                <div><b>{r.label}</b><small>{resultText(r)}</small></div>
                <InputNumber size="small" min={0} max={20} disabled={busy} aria-label={`Сколько задач: ${r.label}`}
                  value={picks.filter((p) => p.topicId === r.topicId).length} onChange={(v) => setCount(r.topicId, v)} />
              </div>
            ))}
          </section>
          <section className="pr-work" aria-label="Работа">
            <div className="pr-fields">
              <label>Название для ученика<Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>
              <label>Этап
                <Select value={place} onChange={setPlace} aria-label="Этап"
                  options={[...periods.map((p) => ({ value: p.week, label: p.label ? `${p.name} · ${p.label}` : p.name })), { value: 0, label: 'На всё время' }]} />
              </label>
              <label className="is-wide">Пояснение ученику<Input value={note} maxLength={1000} placeholder="Например: сначала повтори формулы приведения" onChange={(e) => setNote(e.target.value)} /></label>
            </div>
            {noSimilar && <p className="we-warn">Сервис похожих задач не ответил — задачи взяты по подтемам ошибок.</p>}
            {!total && <p className="pr-hint">Поставьте число задач у нужных тем.</p>}
            {shown.map((r) => (
              <div key={r.topicId}>
                <h3>{labelOf.get(r.topicId)}</h3>
                {picks.filter((p) => p.topicId === r.topicId).map((p) => (
                  <PanelTask key={p.task.id} task={p.task} subtopics={subtopicById} images={images.get(p.task.id)} note={reasonText(p.reason)}
                    action={(
                      <span className="we-ac">
                        <button type="button" disabled={busy} onClick={() => another(p)}>Другая</button>
                        <button type="button" disabled={busy} onClick={() => drop(p)}>Убрать</button>
                      </span>
                    )} />
                ))}
              </div>
            ))}
          </section>
        </div>
      )}
    </Modal>
  );
}
