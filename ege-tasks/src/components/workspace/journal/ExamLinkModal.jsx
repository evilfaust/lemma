import { useEffect, useState } from 'react';
import { Alert, App, Input, Modal, Radio, Select, Spin, Typography } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dayOf, isExamBlock, shortDay } from '../../../utils/classJournal';
import {
  copyExamColumns, mapSkip, mergeClasses, newRatingKey, ratingOf, titleForGroup,
} from '../../../utils/examRating';
import { rosterOf } from './useExamRatings';

const { Text } = Typography;
const NEW = 'new';

/**
 * Связать экзамен с другим классом (v3.9.618): завести там такой же (части и
 * шкалы копируются, отметки — нет) или взять уже заведённый. У связанных
 * экзаменов общий `rating.key`, части и границы оценок.
 *
 * entry — запись useExamRatings, columns — записи колонок экзамена по порядку.
 * onDone({ block, updated, target, created }) — block — свой блок с новым рейтингом.
 */
export default function ExamLinkModal({ open, entry, group, groups = [], columns = [], onCancel, onDone }) {
  const { message } = App.useApp();
  const [targetId, setTargetId] = useState(null);
  const [info, setInfo] = useState(null); // { students, exams, failed }
  const [choice, setChoice] = useState(NEW);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const block = entry?.block;
  const target = groups.find((g) => g.id === targetId) || null;

  useEffect(() => { if (open) { setTargetId(null); setInfo(null); setChoice(NEW); } }, [open, block?.id]);

  useEffect(() => {
    if (!open || !target || !block) return undefined;
    let alive = true;
    setInfo(null);
    setTitle(titleForGroup(block.title, group?.name, target.name));
    (async () => {
      try {
        const [students, blocks] = await Promise.all([rosterOf(target), api.getJournalBlocks(target.id)]);
        if (!alive) return;
        const exams = blocks.filter((b) => isExamBlock(b));
        setInfo({ students: students.length, exams });
        // Экзамен того же дня скорее всего и есть этот — второго не заводим.
        setChoice(exams.find((b) => dayOf(b.date_from) === dayOf(block.date_from))?.id || NEW);
      } catch (e) {
        console.error('target class load failed', e);
        if (alive) setInfo({ students: 0, exams: [], failed: true });
      }
    })();
    return () => { alive = false; };
  }, [open, targetId, block?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const createExam = async (rating) => {
    const { specs, skipped } = copyExamColumns(columns);
    const rec = await api.createJournalBlock({
      group: target.id, kind: block.kind, title: title.trim(),
      date_from: block.date_from, date_to: block.date_to, rating,
    });
    const made = [];
    try {
      if (rec.rating?.key !== rating.key) throw new Error('no-rating-field');
      for (const { sourceId, data } of specs) {
        const col = await api.createJournalColumn({ ...data, group: target.id, source: 'manual', block: rec.id });
        made.push({ sourceId, id: col.id });
      }
      const skip = made.filter((c) => entry.rating.skip.includes(c.sourceId)).map((c) => c.id);
      if (skip.length) await api.updateJournalBlock(rec.id, { rating: { ...rating, skip } });
    } catch (e) {
      // Половина экзамена хуже, чем ничего: только что созданное (без отметок) убираем.
      for (const c of made) await api.deleteJournalColumn(c.id).catch(() => {});
      await api.deleteJournalBlock(rec.id).catch(() => {});
      throw e;
    }
    return skipped;
  };

  const submit = async () => {
    if (!target || !info || info.failed || saving) return;
    setSaving(true);
    try {
      const existing = info.exams.find((b) => b.id === choice) || null;
      const key = entry.rating.key || newRatingKey();
      const oldKey = existing ? ratingOf(existing)?.key : '';
      // У выбранного экзамена уже может быть своя пара — берём её в рейтинг тоже.
      const theirs = oldKey && oldKey !== key
        ? (await api.getLinkedExams([oldKey], target.id)).filter((e) => e.block.id !== block.id) : [];
      const classes = mergeClasses(
        entry.rating.classes,
        [{ group: group.id, name: group.name }, { group: target.id, name: target.name }],
        theirs.map((e) => ({ group: e.group.id, name: e.group.name })),
      );
      const common = { on: true, key, cuts: entry.rating.cuts, classes };
      let skipped = [];
      if (existing) {
        const theirColumns = (await api.getJournalColumns(target.id)).filter((c) => c.block === existing.id);
        const rec = await api.updateJournalBlock(existing.id, {
          rating: { ...common, skip: mapSkip(entry.rating.skip, columns, theirColumns) },
        });
        if (rec.rating?.key !== key) throw new Error('no-rating-field');
      } else {
        skipped = await createExam({ ...common, skip: [] });
      }
      const own = await api.updateJournalBlock(block.id, { rating: { ...common, skip: entry.rating.skip } });
      for (const e of theirs) {
        await api.updateJournalBlock(e.block.id, {
          rating: { ...common, skip: mapSkip(entry.rating.skip, columns, e.columns) },
        });
      }
      // Прежним классам рейтинга — только новый состав.
      for (const e of entry.linked) {
        await api.updateJournalBlock(e.block.id, { rating: { ...e.block.rating, classes } });
      }
      onDone({ block: own, target, created: !existing, students: info.students, skipped });
    } catch (e) {
      console.error('exam link failed', e);
      message.error(e?.message === 'no-rating-field'
        ? 'На сервере ещё нет рейтинга (миграция 1796700000)'
        : [403, 404].includes(e?.status) ? `Нет прав на экзамен класса «${target.name}»` : 'Не удалось связать экзамены');
    } finally {
      setSaving(false);
    }
  };

  const linkedIds = new Set((entry?.linked || []).map((e) => e.group.id));
  return (
    <Modal
      open={open}
      title="Добавить класс в рейтинг"
      okText={choice === NEW ? 'Завести экзамен' : 'Связать'}
      cancelText="Отмена"
      confirmLoading={saving}
      okButtonProps={{ disabled: !target || !info || info.failed || (choice === NEW && !title.trim()) }}
      onOk={submit}
      onCancel={onCancel}
      destroyOnHidden
    >
      <div className="cjr-link">
        <label className="cjr-link__label">
          Класс
          <Select
            value={targetId}
            onChange={setTargetId}
            placeholder="Кто ещё сдавал этот экзамен"
            showSearch
            optionFilterProp="label"
            options={groups.filter((g) => !linkedIds.has(g.id)).map((g) => ({ value: g.id, label: g.name }))}
            notFoundContent="Других классов этого года нет"
            aria-label="Класс для рейтинга"
          />
        </label>
        {target && !info && <Spin />}
        {info?.failed && <Alert type="error" showIcon message="Не удалось прочитать журнал этого класса" />}
        {info && !info.failed && (
          <>
            <Radio.Group value={choice} onChange={(e) => setChoice(e.target.value)}>
              <Radio value={NEW}>Завести такой же экзамен</Radio>
              {info.exams.map((b) => (
                <Radio key={b.id} value={b.id}>Связать с «{b.title}»{b.date_from ? `, ${shortDay(dayOf(b.date_from))}` : ''}</Radio>
              ))}
            </Radio.Group>
            {choice === NEW ? (
              <label className="cjr-link__label">
                Название
                <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
                <Text type="secondary" style={{ fontWeight: 400 }}>Части, шкалы и границы скопируются. Отметки — нет.</Text>
              </label>
            ) : (
              <Text type="secondary">Части сведутся по названиям, границы оценок станут общими. Отметки не изменятся.</Text>
            )}
            {!info.students && (
              <Alert
                type="info" showIcon
                message={`В классе «${target.name}» нет учеников`}
                description={<>Их можно внести списком, без аккаунтов: <a href={`/app/groups/${target.id}?tab=students`} target="_blank" rel="noreferrer">карточка класса</a> → «Вручную».</>}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
