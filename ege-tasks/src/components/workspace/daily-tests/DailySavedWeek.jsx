import { useState } from 'react';
import { App } from 'antd';
import { dailyDate, dailyMoscow, dailyRecordId, dailyWeekSlots } from '../../../utils/dailyTests';
import { nextMonday } from '../../../utils/dailyWeekPlan';
import DailyWeekModal from './DailyWeekModal';
import { pickerIso } from './dailyPicker';

const weekOf = (monday, series) => dailyWeekSlots(monday, series?.schedule)
  .map(slot => ({ ...slot, id: dailyRecordId(), title: `ЕДТ · ${dailyDate(slot.opens_at).slice(0, 5)}` }));

/**
 * Неделя из сохранённых работ (база) / подбор по работе-образцу (профиль)
 * или «Даты и получатели» одного черновика (editTest). Держит своё состояние;
 * запись — через mutate страницы, после успеха onClose.
 */
export default function DailySavedWeek({ series, editTest, students, works, tests, assignments, busy, mutate, onClose }) {
  const { message } = App.useApp();
  const base = series?.exam_type === 'base';
  const [monday, setMonday] = useState(() => nextMonday());
  const [drafts, setDrafts] = useState(() => editTest ? [{ ...editTest, work: editTest.source_work }] : weekOf(monday, series));
  const [generate, setGenerate] = useState(!base);
  const [config, setConfig] = useState({ templateWork: null, variantCount: 1, avoidDays: 28, sameDifficulty: true, sameSubtopics: false, avoidModels: false });
  const editId = editTest?.id || '';

  const changeMonday = day => {
    if (!day) return;
    const value = day.format('YYYY-MM-DD');
    const shift = dailyMoscow(`${value}T00:00:00+03:00`).diff(dailyMoscow(`${monday}T00:00:00+03:00`), 'day');
    setMonday(value);
    setDrafts(prev => prev.map(item => ({ ...item, opens_at: pickerIso(dailyMoscow(item.opens_at).add(shift, 'day')),
      deadline: pickerIso(dailyMoscow(item.deadline).add(shift, 'day')), title: `ЕДТ · ${dailyMoscow(item.opens_at).add(shift, 'day').format('DD.MM')}` })));
  };
  const save = () => {
    const automatic = !editId && generate && !base;
    if (automatic && drafts.length > 6) { message.error('При подборе из банка можно подготовить до шести тестов за один раз'); return; }
    if (drafts.some(item => Array.isArray(item.recipients) && !item.recipients.length)) {
      message.error('Выберите хотя бы одного получателя для каждого теста'); return;
    }
    if ((automatic && !config.templateWork) || drafts.some(item => (!automatic && !editId && !item.work) || !item.title.trim() || Date.parse(item.deadline) <= Date.parse(item.opens_at))) {
      message.error('Укажите работу, название и срок позже открытия для каждого теста'); return;
    }
    if (editId) { mutate('edit_draft', { ...drafts[0], id: editId }, onClose); return; }
    if (!automatic) { mutate('prepare', { series: series.id, items: drafts }, onClose); return; }
    mutate('generate_week', { series: series.id, items: drafts, template: config.templateWork, variants_count: config.variantCount, avoid_days: config.avoidDays,
      same_difficulty: config.sameDifficulty, same_subtopics: config.sameSubtopics, ...(config.avoidModels ? { avoid_models: true } : {}) }, onClose);
  };

  return <DailyWeekModal editId={editId} drafts={drafts} setDrafts={setDrafts} series={series}
    students={students} works={works} tests={tests} assignments={assignments} busy={busy} monday={monday}
    mode={generate ? 'generate' : 'saved'} modes={base ? ['saved'] : ['generate', 'saved']} onModeChange={mode => setGenerate(mode !== 'saved')}
    config={config} onConfigChange={(field, value) => setConfig(prev => ({ ...prev, [field]: value }))}
    onMondayChange={changeMonday} onCancel={() => !busy && onClose()} onSave={save} />;
}
