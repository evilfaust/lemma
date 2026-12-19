import { describe, it, expect, vi } from 'vitest';
import katex from 'katex';
import { EGE_BASE_GENERATORS, generatorsForTopic, generateEgeBaseTask, generatedChartSpec } from '../utils/egeBaseGeneratedTasks';
import { makeChartTask, CHART_CATEGORIES } from '../utils/chartReadingTasks';
import { parseChartSpec, docToChart } from '../utils/chartSpec';
import { parseCoordPlot, coordPlotSvg } from '../utils/coordPlot';
import { buildEgeBaseVariants } from '../utils/buildEgeBaseVariants';
import { EGE_BASE_6_TYPES } from '../utils/egeBase6Tasks';
import { evalAlg } from './helpers/algTexEval';
import { parseStereoBlock } from '../utils/stereo/dsl';
import { parsePlanimBlock } from '../utils/planim';

const topics = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20].map(n => ({ id: `topic${n}`, exam_type: 'ege_base', ege_number: n }));
const subtopics = [...new Map(EGE_BASE_GENERATORS.filter(g => g.number !== 6)
  .map(g => [`${g.number}:${g.subtopic}`, g])).values()]
  .map((g, i) => ({ id: `sub${i}`, topic: `topic${g.number}`, name: g.subtopic }));
subtopics.push(...[
  'Выбор варианта из двух возможных',
  'Выбор варианта из трех возможных',
  'Выбор варианта из четырех возможных',
  'Подбор комплекта или комбинации',
].map((name, i) => ({ id: `sub6-${i}`, topic: 'topic6', name })));
const argsFor = g => ({ topic: topics.find(t => t.ege_number === g.number), subtopics, generatorId: g.id });

describe('прототипы базового ЕГЭ', () => {
  it('не подмешивает профильные производные и непроверенные тригонометрические типы', () => {
    expect([...new Set(EGE_BASE_GENERATORS.map(g => g.number))].sort((a,b)=>a-b)).toEqual([1,2,3,4,5,6,7,9,10,11,12,13,14,15,16,17,18,20]);
    expect(EGE_BASE_GENERATORS.filter(g => g.id.startsWith('graph:')).map(g => g.id)).toEqual([
      'graph:f_tangent_match', 'graph:f_sign_match', 'graph:b_interval_match',
      'graph:b_tangent_graphs', 'graph:b_linear_slope', 'graph:b_char_match',
    ]);
    expect(EGE_BASE_GENERATORS.some(g => g.id === 'logEquation:logAsBase')).toBe(false);
    expect(EGE_BASE_GENERATORS.filter(g => g.id.startsWith('trig:')).map(g => g.id)).toEqual(['trig:identity_sc', 'trig:identity_tg', 'trig:standardAngles']);
    expect(EGE_BASE_GENERATORS.filter(g => g.id.startsWith('trigNumeric:')).map(g => g.id)).toEqual(['trigNumeric:reductionRatio', 'trigNumeric:complementaryProduct', 'trigNumeric:standardAngles']);
    expect(generatorsForTopic({ ...topics[0], exam_type: 'ege_profile' }, subtopics)).toEqual([]);
  });
  it('подтемы ищутся только внутри нужной темы; нет подтемы — нет генерации', async () => {
    const g = EGE_BASE_GENERATORS[0];
    expect(generatorsForTopic(argsFor(g).topic, [])).toEqual([]);
    expect(generatorsForTopic(argsFor(g).topic, subtopics, ['missing'])).toEqual([]);
    await expect(generateEgeBaseTask({ ...argsFor(g), subtopics: subtopics.map(s=>({...s,topic:'wrong'})) })).rejects.toThrow('подходящего генератора');
  });
  it.each(EGE_BASE_GENERATORS.map(g => [g.id, g]))('%s: условие, тема/подтема, ответ в бланк и чертёж', async (_id, g) => {
    const used = new Set();
    for (let i=0; i<3; i++) {
      const task = await generateEgeBaseTask({ ...argsFor(g), used });
      expect(task.topic).toBe(`topic${g.number}`);
      expect(task.subtopic).toEqual([subtopics.find(s=>s.topic===task.topic && s.name===g.subtopic).id]);
      expect(task).not.toHaveProperty('code'); expect(task).not.toHaveProperty('id');
      expect(task.answer).toMatch(/^-?\d+(,\d+)?$/); expect(task.statement_md).not.toMatch(/undefined|NaN/);
      if (g.number === 2 || g.number === 7 || g.number === 18) { expect(task.answer).toMatch(/^[1-4]{4}$/); expect(new Set(task.answer).size).toBe(4); expect(task.statement_md).toContain('|'); }
      for (const m of task.statement_md.matchAll(/```(chart|plot|stereo|planim)\n([\s\S]*?)\n```/g)) {
        if(m[1]==='chart') expect(parseChartSpec(m[2]).errors).toEqual([]);
        else if(m[1]==='stereo') expect(parseStereoBlock(m[2]).errors).toEqual([]);
        else if(m[1]==='planim') expect(parsePlanimBlock(m[2]).errors).toEqual([]);
        else { const model=parseCoordPlot(m[2]); expect(model.errors).toEqual([]); expect(coordPlotSvg(model)).toContain('<svg'); }
      }
      for (const m of task.statement_md.matchAll(/(?<!\$)\$(?!\$)([^$]+)\$/g)) expect(()=>katex.renderToString(m[1], { throwOnError:true })).not.toThrow();
    }
    expect(used.size).toBe(3);
  });
  it.each(CHART_CATEGORIES)('%s: chart DSL сохраняет данные и подписи', cat => {
    // Движок может отклонить все случайные наборы за один вызов.
    let task = makeChartTask(cat);
    for (let i = 0; !task && i < 20; i++) task = makeChartTask(cat);
    expect(task).toBeTruthy();
    const {doc,errors} = parseChartSpec(generatedChartSpec(task.chart)); expect(errors).toEqual([]);
    const back=docToChart(doc), original=JSON.parse(JSON.stringify(task.chart));
    expect(back.y).toMatchObject({min:original.y.min || 0,max:original.y.max || 0,grid:original.y.grid});
    expect(back.x.groups || []).toEqual(original.x.groups || []); expect(back.y.unit).toBe(original.y.unit);
    if(original.type==='bar') { expect(back.bars).toEqual(original.bars); expect(back.x.ticks).toEqual(original.x.ticks); }
    else { expect(back.series.map(s=>s.points)).toEqual(original.series.map(s=>s.points));
      for(const tick of original.x.ticks) expect(back.x.ticks).toContainEqual(tick);
    }
  });
});
const bankSlot = { topicId:'topic3', source:'bank', subtopics:[], difficulty:[], tags:[] };
const genSlot = { topicId:'topic14', source:'generated', generatorId:'decimal:trickFraction', subtopics:[], difficulty:[], tags:[] };
function fakeApi() { let id=0; return { getTasks:vi.fn(async()=>[1,2,3].map(n=>({id:`bank${n}`,topic:'topic3',difficulty:'2'}))), createTask:vi.fn(async data=>({...data,id:`new${++id}`,code:`Б14-${id}`})) }; }
const build = (api, extra={})=>buildEgeBaseVariants({slots:[bankSlot,genSlot],topics,subtopics,variantsCount:3,variantsMode:'different',api,...extra});
describe('сборка черновика смешанного варианта',()=>{
  it('генерирует квадратный корень для подтемы «Иррациональные уравнения» в №17', async () => {
    const api = fakeApi();
    const topic = topics.find(t => t.ege_number === 17);
    const subtopic = subtopics.find(s => s.topic === topic.id && s.name === 'Иррациональные уравнения');
    const generatorId = 'irrationalEquation:squareConstant';
    expect(generatorsForTopic(topic, subtopics, [subtopic.id]).map(g => g.id)).toEqual([generatorId]);

    const slot17 = { ...genSlot, topicId: topic.id, generatorId, subtopics: [subtopic.id] };
    const variants = await build(api, { slots: [bankSlot, genSlot, slot17] });
    const generated = variants.map(v => v.tasks[2]);
    expect(new Set(generated.map(task => task.statement_md)).size).toBe(3);
    for (const task of generated) {
      expect(task).toMatchObject({ topic: topic.id, subtopic: [subtopic.id] });
      expect(task.answer).toMatch(/^-?\d+(,\d+)?$/);
      const [, left, right] = task.statement_md.match(/\$(\\sqrt\{[^}]+\}) = (\d+)\$/);
      const x = Number(task.answer.replace(',', '.'));
      expect(evalAlg(left, { x })).toBe(Number(right));
    }
  });

  it.each([
    ['draw', 'Классическое определение вероятности'],
    ['complement', 'Классическое определение вероятности'],
    ['schedule', 'Классическое определение вероятности'],
    ['opponent', 'Классическое определение вероятности'],
    ['dice', 'Классическое определение вероятности'],
    ['independent', 'Теоремы о вероятностях событий'],
    ['maze', 'Теоремы о вероятностях событий'],
  ])('подключает №5 (%s) к полному варианту с ответом через запятую', async (type, name) => {
    const api = fakeApi();
    const topic = topics.find(t => t.ege_number === 5);
    const subtopic = subtopics.find(s => s.topic === topic.id && s.name === name);
    const slot5 = { ...genSlot, topicId: topic.id, generatorId: `probability:${type}`, subtopics: [subtopic.id] };
    const variants = await build(api, { slots: [bankSlot, slot5, genSlot] });
    expect(variants.every(v => v.tasks[1].topic === topic.id && v.tasks[1].subtopic[0] === subtopic.id)).toBe(true);
    expect(variants.every(v => /^0,\d{1,4}$/.test(v.tasks[1].answer))).toBe(true);
    expect(new Set(variants.map(v => v.tasks[1].statement_md)).size).toBe(3);
  });
  it('сохраняет №1 в своём слоте и сопоставляет тип с выбранной подтемой', async () => {
    const api = fakeApi();
    const topic = topics.find(t => t.ege_number === 1);
    const subtopic = subtopics.find(s => s.topic === topic.id && s.name === 'Округление с недостатком');
    const slot1 = { ...genSlot, topicId: topic.id, generatorId: 'everyday:shelves', subtopics: [subtopic.id] };
    const variants = await build(api, { slots: [slot1, bankSlot, genSlot] });
    expect(variants.every(v => v.tasks[0].topic === topic.id && v.tasks[0].subtopic[0] === subtopic.id)).toBe(true);
    expect(new Set(variants.map(v => v.tasks[0].statement_md)).size).toBe(3);
  });
  it('использует выбранную подтему №1 с мягкими переносами из каталога', async () => {
    const api = fakeApi();
    const topic = topics.find(t => t.ege_number === 1);
    const imported = { id: 'imported-down', name: 'Округ\u00adле\u00adние с недостатком', topic: topic.id };
    const topicSubtopics = [imported, ...subtopics];
    const slot1 = { ...genSlot, topicId: topic.id, generatorId: 'everyday:promo', subtopics: [imported.id] };
    const unfiltered = generatorsForTopic(topic, topicSubtopics).find(g => g.id === slot1.generatorId);
    expect(unfiltered.subtopicId).not.toBe(imported.id);
    const variants = await build(api, { slots: [slot1, bankSlot], subtopics: topicSubtopics });
    expect(variants.map(v => v.tasks[0].subtopic)).toEqual(Array.from({ length: 3 }, () => [imported.id]));
  });
  it.each(Object.keys(EGE_BASE_6_TYPES))('подключает №6 (%s) к полному варианту через реальную подтему', async type => {
    const api = fakeApi();
    const slot6 = { ...genSlot, topicId: 'topic6', generatorId: `table:${type}` };
    const variants = await build(api, { slots: [bankSlot, slot6, genSlot] });
    const generated = variants.map(variant => variant.tasks[1]);
    expect(variants.map(variant => variant.tasks.map(task => task.topic))).toEqual(
      Array.from({ length: 3 }, () => ['topic3', 'topic6', 'topic14']),
    );
    expect(new Set(generated.map(task => task.statement_md)).size).toBe(3);
    for (const task of generated) {
      expect(task.source).toContain(`table:${type}`);
      expect(task.statement_md).toContain('| --- |');
    }
  });
  it('повторно собирает варианты без записи в банк и сохраняет порядок слотов', async () => {
    const api = fakeApi();
    const first = await build(api);
    const next = await build(api);
    const drafts = [...first, ...next].map(variant => variant.tasks[1]);
    expect(api.createTask).not.toHaveBeenCalled();
    expect(drafts.every(task => task.isDraft)).toBe(true);
    expect(new Set(drafts.map(task => task.id)).size).toBe(6);
    expect(new Set(next.map(variant => variant.tasks[1].statement_md)).size).toBe(3);
    next.forEach(variant => expect(variant.tasks.map(task => task.topic)).toEqual(['topic3', 'topic14']));
  });
  it.each(['same','shuffled'])('%s использует один набор черновиков без записи в банк',async mode=>{
    const api=fakeApi(),variants=await build(api,{variantsMode:mode}); expect(api.createTask).not.toHaveBeenCalled(); expect(variants).toHaveLength(3);
    variants.forEach(v=>{
      expect(v.tasks.map(t=>t.id)).toEqual(variants[0].tasks.map(t=>t.id));
      expect(v.tasks.map(t=>t.topic)).toEqual(['topic3','topic14']);
    });
  });
  it('фиксация приоритетнее генерации',async()=>{
    const api=fakeApi(),pin={id:'pin',topic:'topic14'}; const variants=await build(api,{slots:[bankSlot,{...genSlot,pinnedTask:pin}]});
    expect(api.createTask).not.toHaveBeenCalled(); expect(api.getTasks).toHaveBeenCalledTimes(1); expect(variants.every(v=>v.tasks[1]===pin)).toBe(true);
  });
  it('пустой банк не сдвигает нумерацию и не вызывает запись',async()=>{
    const api=fakeApi();api.getTasks.mockResolvedValue([]); await expect(build(api)).rejects.toThrow('№3');expect(api.createTask).not.toHaveBeenCalled();
  });
  it('не генерирует в неподдерживаемую подтему',async()=>{
    const api=fakeApi();await expect(build(api,{slots:[{...genSlot,subtopics:['bad']}]})).rejects.toThrow('Выберите подходящий тип'); expect(api.createTask).not.toHaveBeenCalled();
  });
});
