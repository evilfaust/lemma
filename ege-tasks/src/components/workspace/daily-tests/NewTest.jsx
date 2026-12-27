import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Select } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { dailyError } from '../../../utils/dailyTests';
import { DEFAULT_AVOID_DAYS, planPayload } from '../../../utils/dailyWeekPlan';
import {
  chosenCount, cleanPlan, dayText, defaultWhen, generatorPlan, groupsPayload, groupsProblem, lastGroups, lastPlanOf, packItems, planText, samePlan,
  slotsOf, studentsOf, takenDays, testsCount, usualOf, whenProblem, whenWarnings,
} from '../../../utils/dailyDesk';
import { generatorsOf, useBaseNumbers } from './baseNumbers';
import { generatePlanTasks } from './weekGeneration';
import GroupsField from './GroupsField';
import WhenFields from './WhenFields';
import PlanNumbers from './PlanNumbers';

const PERIODS = [0, 14, 28, 60, 90, 180];
const VARIANTS = [1, 2, 3, 4, 5, 6];

// Недособранная форма переживает уход на другой экран приложения.
let unfinished = null;
export const forgetUnfinished = () => { unfinished = null; };

/**
 * Новый домашний тест: кому, когда, что внутри. Собирается черновик —
 * ученики его не видят, пока учитель не опубликует.
 * onBuilt(tests, { editor }) — созданные записи всех классов.
 */
export default function NewTest({ overview, calendar, now, first, onBuilt, onBack }) {
  const { message } = App.useApp();
  const { subtopics = [] } = useReferenceData();
  const numbers = useBaseNumbers();
  const { classes, tests } = overview;
  const start = () => {
    const known = new Set(classes.filter(group => group.open && group.students.length).map(group => group.id));
    if (unfinished && !first) return { ...unfinished, groups: unfinished.groups.filter(item => known.has(item.id)) };
    const ids = first && known.has(first) ? [first] : lastGroups(overview);
    const chosen = classes.filter(group => ids.includes(group.id)), last = lastPlanOf(chosen);
    return {
      groups: ids.map(id => ({ id, recipients: null })), when: defaultWhen(now, usualOf(chosen), calendar.events, { taken: takenDays(tests, ids) }), dated: false,
      kind: 'plan', plan: null, days: last?.days ?? DEFAULT_AVOID_DAYS, varied: true, variants: 1, works: [],
    };
  };
  const [form, setForm] = useState(start);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [works, setWorks] = useState(null), [worksError, setWorksError] = useState('');
  const request = useRef({ key: '', body: null });
  const set = more => { setError(''); setForm(prev => ({ ...prev, ...more })); };
  useEffect(() => { unfinished = form; }, [form]);

  const ids = form.groups.map(item => item.id);
  const chosen = classes.filter(group => ids.includes(group.id));
  // Состав прошлого теста: пока учитель ничего не выбрал сам, он идёт за классами.
  const last = lastPlanOf(chosen);
  const lastPlan = useMemo(() => (last ? cleanPlan(last.plan, numbers, generatorsOf) : null), [last, numbers]);
  const makers = useMemo(() => generatorPlan(numbers.filter(row => generatorsOf(row).length).map(row => row.number)), [numbers]);
  const plan = form.plan || lastPlan || {};
  const presets = [
    lastPlan && !samePlan(lastPlan, {}) && !samePlan(lastPlan, makers) && ['Как в прошлый раз', lastPlan],
    ['Из банка', {}],
    ['Из генераторов, где они есть', makers],
  ].filter(Boolean);

  const slots = useMemo(() => slotsOf(form.when, calendar.events), [form.when, calendar.events]);
  const dateProblem = whenProblem(slots, now);
  const warnings = whenWarnings(slots, { now, events: calendar.events, tests, classes: chosen });
  const total = chosen.reduce((sum, group) => sum + chosenCount(group, form.groups.find(item => item.id === group.id).recipients), 0);

  const changeGroups = groups => {
    const next = classes.filter(group => groups.some(item => item.id === group.id));
    const nextIds = groups.map(item => item.id);
    // Даты подсказывает класс, пока их не меняли руками.
    set({ groups, ...(form.dated ? {} : { when: defaultWhen(now, usualOf(next), calendar.events, { mode: form.when.mode, taken: takenDays(tests, nextIds) }) }) });
  };

  useEffect(() => {
    if (form.kind !== 'work' || works) return undefined;
    let alive = true;
    setWorksError('');
    api.getWorks({ strict: true }).then(list => { if (alive) setWorks(list); }).catch(err => { if (alive) setWorksError(dailyError(err)); });
    return () => { alive = false; };
  }, [form.kind, works]);
  const workOf = index => form.works[index] || form.works[0] || '';

  const body = async () => {
    const items = packItems(slots, form.when.strict), groups = groupsPayload(form.groups);
    if (form.kind !== 'plan') {
      return ['pack_create', { groups, source: form.kind, variants_count: form.variants, items: items.map((item, index) => ({ ...item, ...(form.kind === 'work' ? { work: workOf(index) } : {}) })) }];
    }
    const varied = slots.length > 1 && form.varied;
    const generated = await generatePlanTasks({ plan, topics: numbers.map(row => row.topic).filter(Boolean), subtopics, tests: slots.length, variants: form.variants, varied: slots.length === 1 || form.varied });
    return ['generate_week', { groups, items, plan: planPayload(plan), variants_count: form.variants, avoid_days: form.days, ...(varied ? { avoid_models: true } : {}), ...(Object.keys(generated).length ? { generated } : {}) }];
  };

  const submit = async () => {
    const problem = groupsProblem(classes, form.groups) || dateProblem || (form.kind === 'work' && slots.some((_, index) => !workOf(index)) ? 'Выберите работу' : '');
    if (problem) return setError(problem);
    setBusy(true); setError('');
    const key = JSON.stringify([form, slots, plan]);
    try {
      let result = null;
      for (let attempt = 1; !result; attempt += 1) {
        // Повтор после обрыва связи шлёт то же самое: второй комплект тестов не появится.
        if (request.current.key !== key || !request.current.body) request.current = { key, body: await body() };
        try { result = await api.manageDailyTests(...request.current.body); } catch (err) {
          const refused = err?.status >= 400 && err.status < 500;
          if (refused) request.current = { key: '', body: null };
          // Генератор случайно повторил недавнюю задачу — просто собрать заново.
          if (!refused || attempt >= 4 || !/генератор повторил/i.test(dailyError(err))) throw err;
        }
      }
      unfinished = null;
      message.success(slots.length === 1 ? 'Черновик готов' : `Готовы черновики: ${slots.length}`);
      await onBuilt(result.tests, { editor: form.kind === 'blank' });
    } catch (err) { setError(dailyError(err)); setBusy(false); }
    return undefined;
  };

  const many = slots.length > 1;
  return <div className="hw-narrow">
    <button type="button" className="hw-back" onClick={onBack}>‹ Домашние тесты</button>
    <h1 className="hw-h1">Новый тест</h1>
    <section className="hw-step"><h2>Кому</h2><div>
      <GroupsField classes={classes} value={form.groups} onChange={changeGroups} />
      <p className="hw-note">{chosen.length > 1 ? 'Задачи у классов одинаковые, результаты — отдельно по каждому.' : 'Можно отметить несколько классов сразу.'}</p>
    </div></section>
    <section className="hw-step"><h2>Когда</h2><div>
      <WhenFields value={form.when} onChange={when => set({ when, dated: true })} slots={slots} problem={dateProblem} warnings={warnings} calendar={calendar} />
    </div></section>
    <section className="hw-step"><h2>Что внутри</h2><div>
      <div className="hw-seg is-wrap" role="group" aria-label="Из чего собрать">
        {presets.map(([label, value]) => <button type="button" key={label} aria-pressed={form.kind === 'plan' && samePlan(plan, value)} onClick={() => set({ kind: 'plan', plan: value })}>{label}</button>)}
        <button type="button" aria-pressed={form.kind === 'work'} onClick={() => set({ kind: 'work' })}>Готовая работа</button>
        <button type="button" aria-pressed={form.kind === 'blank'} onClick={() => set({ kind: 'blank' })}>Собрать самому</button>
      </div>
      {form.kind === 'plan' && <>
        <p className="hw-sum">{planText(plan)}. Нажмите на номер, чтобы выбрать темы или источник.</p>
        <PlanNumbers numbers={numbers} plan={plan} onChange={value => set({ plan: value })} />
        <div className="hw-fields">
          <label>Не повторять задачи <select value={form.days} onChange={event => set({ days: Number(event.target.value) })}>
            {[...new Set([...PERIODS, form.days])].sort((a, b) => a - b).map(days => <option key={days} value={days}>{days ? `за последние ${days} дней` : 'только внутри этих тестов'}</option>)}
          </select></label>
          <label>Вариантов <select value={form.variants} onChange={event => set({ variants: Number(event.target.value) })}>{VARIANTS.map(count => <option key={count}>{count}</option>)}</select></label>
        </div>
        {many && <Checkbox className="hw-check" checked={form.varied} onChange={event => set({ varied: event.target.checked })}>В каждом тесте недели — другие типы задач</Checkbox>}
      </>}
      {form.kind === 'work' && (worksError ? <Alert type="error" showIcon message={worksError} action={<Button size="small" onClick={() => { setWorksError(''); setWorks(null); set({ kind: 'plan' }); }}>Закрыть</Button>} />
        : <div className="hw-stack is-works">{slots.map((slot, index) => <label key={slot.opens_at}>{many && <b>{dayText(slot.opens_at)}</b>}
          <Select showSearch optionFilterProp="label" loading={!works} placeholder="Выберите работу" aria-label={many ? `Работа на ${dayText(slot.opens_at)}` : 'Работа'}
            value={workOf(index) || undefined} options={(works || []).map(work => ({ value: work.id, label: work.title }))}
            onChange={value => set({ works: slots.map((_, i) => (i === index ? value : form.works[i] || '')) })} /></label>)}
          <p className="hw-note">Подойдёт работа по базе с ответами у всех задач. Варианты и порядок задач сохранятся.</p></div>)}
      {form.kind === 'blank' && <p className="hw-sum">Откроется редактор вариантов: задачи подберёте сами по каждому номеру.</p>}
    </div></section>
    <div className="hw-foot"><span className={error ? 'hw-bad' : ''} role={error ? 'alert' : undefined}>{error || <>{testsCount(slots.length)} для {studentsOf(total)}. Они ничего не увидят, пока вы не опубликуете.</>}</span>
      <Button type="primary" loading={busy} onClick={submit}>{form.kind === 'plan' ? 'Подобрать задачи' : 'Создать черновик'}</Button></div>
  </div>;
}
