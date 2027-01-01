import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Select, Space } from 'antd';
import { POINT_COLORS, prettyName, segKey, lineRefPretty, FIGURE_KINDS, TRANSFORM_KINDS, isAngleParam, playable } from '../../utils/planim';
import { constrainedFigure } from '../../utils/planim/constraints';

function Field({ label, children }) {
  return <label className="planim-property"><span>{label}</span>{children}</label>;
}

const REGIONS = [{ value: 'arc', label: 'Дуга' }, { value: 'sector', label: 'Сектор' }, { value: 'segment', label: 'Круговой сегмент' }];

export default function PlanimProperties({
  selection, scene, model, measures = [], focusName = 0,
  onApply, onAction, onDelete, onCommand, onSelectFigure, onTransform, onDuplicate, onResetLabel,
}) {
  const nameRef = useRef(null);
  const op = scene.ops.find((o) => o.id === selection?.opId);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [vertex, setVertex] = useState(null);
  const side = selection?.kind === 'line' && Array.isArray(selection.ref) ? selection.ref : null;
  const sideKey = side ? segKey(...side) : null;
  const style = sideKey ? scene.segStyles?.[sideKey] : null;
  const signature = JSON.stringify({ op, style, color: op?.name && scene.colors?.[op.name], hidden: op?.name && scene.hidden?.includes(op.name), play: op?.name && scene.play?.includes(op.name) });
  useEffect(() => {
    if (!op) { setDraft(null); return; }
    setDraft({
      ...op,
      mode: op.d != null ? 'distance' : op.ratio ? 'ratio' : 'fraction',
      ratioA: op.ratio?.[0] ?? 1, ratioB: op.ratio?.[1] ?? 1,
      color: sideKey ? style?.color || '' : op.name ? scene.colors?.[op.name] || '' : op.color || '',
      hidden: sideKey ? !!style?.hide || !!op.hidden : op.name ? !!scene.hidden?.includes(op.name) : !!op.hidden,
      dash: sideKey ? !!style?.dash : !!op.dash,
      weight: (sideKey ? style?.weight : op.weight) || '',
      hatch: !!op.hatch,
      play: !!(op.name && scene.play?.includes(op.name)),
      textA: Array.isArray(op.text) ? op.text[0] : '', textB: Array.isArray(op.text) ? op.text[1] : '',
    });
    setError('');
    setVertex(op.pts?.[0] || null);
  }, [signature, selection?.id, selection?.opId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Двойной клик по точке: курсор сразу в поле имени.
  useEffect(() => {
    if (!focusName) return undefined;
    const t = setTimeout(() => { nameRef.current?.focus?.(); nameRef.current?.select?.(); }, 0);
    return () => clearTimeout(t);
  }, [focusName, draft != null]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!op || !draft) return (
    <div className="planim-property-empty">
      <strong>Выберите объект на чертеже</strong>
      <p>Его параметры, оформление и подходящие построения появятся здесь.</p>
      <p>Вкладка «Объекты» поможет выбрать скрытый объект или целую фигуру. Правый клик по объекту — быстрые действия, Delete — удалить выбранное.</p>
    </div>
  );

  const patch = (values) => { setDraft((d) => ({ ...d, ...values })); setError(''); };
  const index = scene.ops.indexOf(op);
  const before = scene.ops.slice(0, index).filter((o) => o.name && model.points[o.name]).map((o) => ({ value: o.name, label: prettyName(o.name) }));
  const number = (key, label, opts = {}) => (
    <Field label={label}>
      <InputNumber aria-label={label} value={draft[key]} onChange={(value) => patch({ [key]: value })} {...opts} />
    </Field>
  );
  const pointSelect = (label, value, change) => (
    <Field key={label} label={label}>
      <Select aria-label={label} value={value} options={before} onChange={change} showSearch optionFilterProp="label" />
    </Field>
  );
  const pairFields = (key, labels = ['Первая точка', 'Вторая точка']) => Array.isArray(draft[key]) && (
    <div className="planim-property-row">
      {draft[key].map((name, i) => pointSelect(labels[i] || `Точка ${i + 1}`, name, (value) => {
        patch({ [key]: draft[key].map((n, k) => (k === i ? value : n)) });
      }))}
    </div>
  );
  const textField = (key, label, ref) => (
    <Field label={label}>
      <Input ref={ref} aria-label={label} value={draft[key] || ''} onChange={(e) => patch({ [key]: e.target.value })} />
    </Field>
  );
  const geometry = selection.kind !== 'line' || ['segment', 'line', 'ray', 'vector'].includes(op.type);
  const submit = () => {
    const values = {};
    const numericKeys = op.type === 'point' || op.type === 'text' ? ['x', 'y']
      : ['pointOnCircle', 'inclined'].includes(op.type) ? ['angle'] : [];
    for (const key of numericKeys) {
      if (draft[key] == null || !Number.isFinite(Number(draft[key]))) { setError('Заполните числовые поля'); return; }
      values[key] = Number(draft[key]);
    }
    if (op.type === 'pointOnLine' && draft.mode === 'distance') {
      if (!(draft.d > 0)) { setError('Расстояние должно быть больше нуля'); return; }
      Object.assign(values, { d: draft.d, t: undefined, ratio: undefined });
    } else if (op.type === 'pointOnLine') {
      values.d = undefined;
      if (draft.mode === 'ratio' && Array.isArray(op.ref)) {
        if (!(draft.ratioA > 0) || !(draft.ratioB > 0)) { setError('Обе части отношения должны быть больше нуля'); return; }
        values.ratio = [draft.ratioA, draft.ratioB];
        values.t = draft.ratioA / (draft.ratioA + draft.ratioB);
      } else {
        if (draft.t == null || !Number.isFinite(Number(draft.t))) { setError('Укажите долю на прямой'); return; }
        values.t = Number(draft.t);
        values.ratio = undefined;
      }
    }
    if (geometry) {
      for (const key of ['ref', 'from', 'through', 'of', 'pts']) if (op[key] != null) values[key] = draft[key];
    }
    if (op.type === 'circle') {
      if (['cr', 'ina'].includes(draft.circle.k) && (!(draft.circle.r > 0) || !Number.isFinite(draft.circle.r))) {
        setError('Радиус должен быть больше нуля'); return;
      }
      values.circle = draft.circle;
    }
    if (op.type === 'angle') Object.assign(values, { label: draft.auto ? '' : draft.label || '', auto: draft.auto || undefined, ext: draft.ext || undefined, arcs: draft.arcs || 1, right: !!draft.right });
    if (op.type === 'bisector') values.ext = draft.ext || undefined;
    if (op.type === 'metric') Object.assign(values, { what: draft.what, auto: draft.auto || 'exact' });
    if (op.type === 'image') {
      if (draft.tr.k === 'rotate' && !Number.isFinite(draft.tr.angle)) { setError('Укажите угол поворота'); return; }
      if (draft.tr.k === 'scale' && !(Number.isFinite(draft.tr.ratio) && draft.tr.ratio !== 0)) { setError('Коэффициент — число, не равное нулю'); return; }
      values.tr = draft.tr;
    }
    if (op.pts?.length === 2 && ['arc', 'arcMid', 'arcLabel'].includes(op.type)) values.other = draft.other || undefined;
    if (op.type === 'arc' && op.pts) values.region = draft.region || 'arc';
    if (op.type === 'arcLabel') Object.assign(values, { what: draft.what || 'deg', auto: draft.auto || undefined, text: draft.auto ? undefined : String(draft.text || '').trim() });
    if (op.type === 'arcLabel' && !values.auto && !values.text) { setError('Введите текст подписи'); return; }
    if (op.type === 'lineLabel') {
      if (!draft.text?.trim()) { setError('Введите имя прямой'); return; }
      values.text = draft.text.trim();
    }
    if (op.type === 'equation') values.form = draft.form || undefined;
    if (op.type === 'ratio') {
      const pair = [draft.textA, draft.textB].map((v) => String(v || '').trim());
      if (pair.some(Boolean) && !pair.every(Boolean)) { setError('Заполните обе части отношения — или оставьте обе пустыми'); return; }
      Object.assign(values, { text: pair[0] ? pair : undefined, unit: !pair[0] && draft.unit?.trim() ? draft.unit.trim() : undefined });
    }
    if (op.type === 'measure') values.dim = draft.dim || undefined;
    if (op.type === 'arc' && !op.pts) {
      if (![draft.start, draft.end].every((v) => v != null && Number.isFinite(v))) { setError('Укажите углы дуги'); return; }
      Object.assign(values, { start: draft.start, end: draft.end, clockwise: !!draft.clockwise, region: draft.region || 'arc' });
    }
    if (op.figure && selection.kind === 'polygon') values.figure = draft.figure;
    if (op.name) values.labelHidden = !!draft.labelHidden;
    if (op.type === 'tick' || op.type === 'parmark') values.n = draft.n || 1;
    if (op.type === 'axes') {
      const step = draft.step == null || draft.step === '' ? 0 : Number(draft.step);
      if (!Number.isFinite(step) || step < 0) { setError('Шаг делений — число не меньше нуля'); return; }
      values.step = step || undefined;
      values.numbers = draft.numbers === false ? false : undefined;
    }
    if (op.type === 'measure' && draft.auto) Object.assign(values, { auto: draft.auto, text: undefined });
    else if (op.type === 'text' || op.type === 'measure') {
      if (op.type === 'measure') values.auto = undefined;
      if (!draft.text?.trim()) { setError('Введите текст подписи'); return; }
      values.text = draft.text.trim();
    }
    const result = onApply({ patch: values, name: op.name ? draft.name : null, style: { color: draft.color, hidden: draft.hidden, dash: draft.dash, weight: draft.weight, hatch: draft.hatch, play: draft.play } });
    if (result?.error) setError(result.error);
  };
  const pos = op.name ? model.points[op.name]?.pos : null;
  const circle = op.type === 'circle' ? model.circles.find((c) => c.id === op.id) : null;
  const triangle = op.type === 'polygon' && selection.kind === 'polygon' && op.pts?.length === 3;
  const polygon = op.type === 'polygon' && selection.kind === 'polygon';
  const canColor = op.name || side || ['circle', 'fill', 'arc', 'locus'].includes(op.type);
  const canWeight = side || ['circle', 'arc'].includes(op.type);
  const canHatch = op.type === 'fill' || (op.type === 'arc' && draft.region && draft.region !== 'arc');
  return (
    <section className="planim-properties" aria-label="Свойства объекта">
      <strong>{side ? `Свойства отрезка ${lineRefPretty(side)}` : op.name ? `Точка ${prettyName(op.name)}` : ({
        circle: 'Свойства окружности', angle: 'Свойства угла', measure: 'Подпись отрезка', axes: 'Координатные оси', vector: 'Вектор',
        text: 'Надпись', tick: 'Отметки равенства', polygon: 'Свойства фигуры', metric: 'Площадь или периметр', parmark: 'Стрелки параллельных', tangentLine: 'Касательная', bisector: 'Биссектриса', fill: 'Заливка', arc: 'Дуга и область круга',
        inclined: 'Прямая под углом', eqLine: 'Прямая по уравнению', ratio: 'Отношение отрезков', arcLabel: 'Подпись дуги', lineLabel: 'Имя прямой', coords: 'Координаты точек', vecCoords: 'Координаты вектора', equation: 'Уравнение', locus: 'След точки',
      }[op.type] || 'Свойства построения')}</strong>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {op.name && textField('name', 'Имя точки', nameRef)}
        {(op.type === 'point' || op.type === 'text') && <div className="planim-property-row">{number('x', 'Координата X')}{number('y', 'Координата Y')}</div>}
        {op.name && constrainedFigure(scene, op.name) && <div className="stereo-cmd-help">Вершина связанной фигуры: при перемещении сохраняется её тип. Размеры можно изменить, выбрав всю фигуру.</div>}
        {op.figure && selection.kind === 'polygon' && <div className="planim-property-section">
          <strong>{FIGURE_KINDS[op.figure.kind]?.label} · связанные размеры</strong>
          {(FIGURE_KINDS[op.figure.kind]?.params || []).map((param) => <Field key={param.key} label={param.label}>
            <InputNumber aria-label={`Размер фигуры: ${param.label}`} min={0.001} max={isAngleParam(param.key) ? 179.999 : undefined} disabled={param.key === 'n'} value={draft.figure[param.key]} onChange={(value) => patch({ figure: { ...draft.figure, [param.key]: value } })} />
          </Field>)}
          <div className="stereo-cmd-help">Углы и зависимости сохраняются. Вершины можно тянуть мышью, всю фигуру — за внутреннюю область.</div>
        </div>}
        {op.name && op.type !== 'point' && pos && <div className="stereo-cmd-help">Координаты: {Number(pos.x.toFixed(3))}; {Number(pos.y.toFixed(3))}. Зависят от построения.</div>}
        {op.type === 'pointOnLine' && (
          <>
            {pairFields('ref')}
            {Array.isArray(op.ref) && <Field label="Способ задания"><Select aria-label="Способ задания точки" value={draft.mode} onChange={(mode) => patch({ mode })} options={[{ value: 'fraction', label: 'Доля от первой точки' }, { value: 'ratio', label: 'Отношение частей' }, { value: 'distance', label: 'Расстояние от первой точки' }]} /></Field>}
            {draft.mode === 'ratio' && Array.isArray(op.ref)
              ? <div className="planim-property-row">{number('ratioA', 'Первая часть', { min: 0.001 })}{number('ratioB', 'Вторая часть', { min: 0.001 })}</div>
              : draft.mode === 'distance' ? number('d', 'Расстояние', { min: 0.001, step: 0.5 }) : number('t', 'Доля на прямой', { step: 0.1 })}
            {draft.mode !== 'distance' && <div className="stereo-cmd-help">0 — первая точка, 1 — вторая. Значения вне этого диапазона задают продолжение.</div>}
          </>
        )}
        {op.type === 'pointOnCircle' && number('angle', 'Положение на окружности, °', { step: 15 })}
        {geometry && ['segment', 'line', 'ray', 'foot', 'parallel', 'perp', 'measure', 'inclined', 'equation', 'lineLabel', 'vecCoords'].includes(op.type) && pairFields('ref')}
        {op.type === 'inclined' && <>{number('angle', op.ref ? 'Угол к прямой, °' : 'Угол к горизонтали, °', { step: 15 })}<div className="stereo-cmd-help">Больше нуля — против часовой стрелки.</div></>}
        {geometry && op.type === 'vector' && pairFields('ref', ['Начало', 'Конец'])}
        {op.type === 'axes' && <>
          {number('step', 'Деления через', { min: 0, step: 1 })}
          <Checkbox checked={draft.numbers !== false} disabled={!(draft.step > 0)} onChange={(e) => patch({ numbers: e.target.checked })}>Числа у делений</Checkbox>
          <div className="stereo-cmd-help">0 — оси без делений: только стрелки и буквы x, y, O. Оси проходят через начало координат и растут вместе с чертежом.</div>
        </>}
        {geometry && op.from && pointSelect('Из точки', draft.from, (from) => patch({ from }))}
        {geometry && op.through && pointSelect('Через точку', draft.through, (through) => patch({ through }))}
        {op.type === 'locus' && <>{pointSelect('Рисует точка', draft.of, (of) => patch({ of }))}{pointSelect('Едет точка', draft.by, (by) => patch({ by }))}</>}
        {geometry && op.of && op.type !== 'locus' && pointSelect('Образ точки', draft.of, (of) => patch({ of }))}
        {op.type === 'image' && <>
          <div className="stereo-cmd-help">{TRANSFORM_KINDS[op.tr.k]}</div>
          {op.tr.o && pointSelect('Центр преобразования', draft.tr.o, (o) => patch({ tr: { ...draft.tr, o } }))}
          {op.tr.k === 'rotate' && <Field label="Угол поворота, °"><InputNumber aria-label="Угол поворота" value={draft.tr.angle} onChange={(angle) => patch({ tr: { ...draft.tr, angle } })} /></Field>}
          {op.tr.k === 'rotate' && <div className="stereo-cmd-help">Больше нуля — против часовой стрелки.</div>}
          {op.tr.k === 'scale' && <Field label="Коэффициент"><InputNumber aria-label="Коэффициент гомотетии" step={0.5} value={draft.tr.ratio} onChange={(ratio) => patch({ tr: { ...draft.tr, ratio } })} /></Field>}
          {Array.isArray(op.tr.ref) && <div className="planim-property-row">{draft.tr.ref.map((name, i) => pointSelect(`${op.tr.k === 'shift' ? 'Вектор' : 'Ось'}: точка ${i + 1}`, name, (v) => patch({ tr: { ...draft.tr, ref: draft.tr.ref.map((n, k) => (k === i ? v : n)) } })))}</div>}
        </>}
        {['metric', 'centroid', 'coords', 'arc', 'arcMid', 'arcLabel'].includes(op.type) && op.pts && pairFields('pts', op.pts.map((_, i) => `${['metric', 'centroid'].includes(op.type) ? 'Вершина' : op.type === 'coords' ? 'Точка' : 'Конец дуги'} ${i + 1}`))}
        {['arc', 'arcMid', 'arcLabel'].includes(op.type) && op.pts && <Checkbox checked={!!draft.other} onChange={(e) => patch({ other: e.target.checked })}>Большая дуга</Checkbox>}
        {op.type === 'metric' && <>
          <Field label="Что подписать"><Select aria-label="Что подписать" value={draft.what} onChange={(what) => patch({ what })} options={[{ value: 'area', label: 'Площадь S' }, { value: 'perimeter', label: op.circle ? 'Длина окружности C' : 'Периметр P' }]} /></Field>
          <Checkbox checked={draft.auto === 'dec'} onChange={(e) => patch({ auto: e.target.checked ? 'dec' : 'exact' })}>Десятичной дробью</Checkbox>
        </>}
        {['angle', 'bisector'].includes(op.type) && pairFields('pts', ['Сторона угла: точка', 'Вершина угла', 'Вторая сторона: точка'])}
        {op.type === 'circle' && (
          <>
            {draft.circle.o && pointSelect('Центр окружности', draft.circle.o, (o) => patch({ circle: { ...draft.circle, o } }))}
            {Array.isArray(draft.circle.pts) && <div className="planim-property-row">{draft.circle.pts.map((name, i) => pointSelect(`Окружность: точка ${i + 1}`, name, (v) => patch({ circle: { ...draft.circle, pts: draft.circle.pts.map((n, k) => (k === i ? v : n)) } })))}</div>}
            {['cr', 'ina'].includes(draft.circle.k) && <Field label="Радиус"><InputNumber aria-label="Радиус" min={0.001} value={draft.circle.r} onChange={(r) => patch({ circle: { ...draft.circle, r } })} /></Field>}
            {draft.circle.k === 'cp' && pointSelect('Точка на окружности', draft.circle.a, (a) => patch({ circle: { ...draft.circle, a } }))}
            {circle && <div className="stereo-cmd-help">Фактический радиус: {Number(circle.r.toFixed(3))}</div>}
          </>
        )}
        {['angle', 'bisector'].includes(op.type) && <Checkbox checked={!!draft.ext} onChange={(e) => patch({ ext: e.target.checked })}>Внешний угол при этой вершине</Checkbox>}
        {op.type === 'angle' && <><Checkbox checked={!!draft.auto} onChange={(e) => patch({ auto: e.target.checked ? 'exact' : undefined })}>Настоящая величина</Checkbox>{!draft.auto && textField('label', 'Подпись угла')}{number('arcs', 'Количество дуг', { min: 1, max: 3, precision: 0 })}<Checkbox checked={!!draft.right} onChange={(e) => patch({ right: e.target.checked })}>Значок прямого угла</Checkbox><div className="stereo-cmd-help">Подпись и значок оформляют угол; геометрия от них не меняется.</div></>}
        {op.type === 'arc' && op.pts && <Field label="Область"><Select aria-label="Вид области круга" value={draft.region || 'arc'} onChange={(region) => patch({ region })} options={REGIONS} /></Field>}
        {op.type === 'arcLabel' && <>
          <Field label="Что подписать"><Select aria-label="Что подписать" value={draft.what || 'deg'} onChange={(what) => patch({ what })} options={[{ value: 'deg', label: 'Градусная мера' }, { value: 'len', label: 'Длина дуги' }]} /></Field>
          <Checkbox checked={!!draft.auto} onChange={(e) => patch({ auto: e.target.checked ? 'exact' : undefined })}>Настоящая величина</Checkbox>
          {!draft.auto && textField('text', 'Текст подписи')}
        </>}
        {op.type === 'lineLabel' && textField('text', 'Имя прямой')}
        {op.type === 'equation' && !op.circle && <Checkbox checked={draft.form === 'general'} onChange={(e) => patch({ form: e.target.checked ? 'general' : undefined })}>Общий вид: ax + by + c = 0</Checkbox>}
        {op.type === 'ratio' && <>
          <div className="planim-property-row">{textField('textA', 'Первый отрезок')}{textField('textB', 'Второй отрезок')}</div>
          {!draft.textA && !draft.textB && textField('unit', 'Буква части')}
          <div className="stereo-cmd-help">Пустые поля — отношение настоящих длин. С буквой x подписи станут 2x и 3x.</div>
        </>}
        {op.type === 'arc' && !op.pts && <>
          <Field label="Область"><Select aria-label="Вид области круга" value={draft.region || 'arc'} onChange={(region) => patch({ region })} options={REGIONS} /></Field>
          <div className="planim-property-row">{number('start', 'Начальный угол, °')}{number('end', 'Конечный угол, °')}</div>
          <Checkbox checked={!!draft.clockwise} onChange={(e) => patch({ clockwise: e.target.checked })}>По часовой стрелке</Checkbox>
          <div className="stereo-cmd-help">0° — вправо, 90° — вверх. Радиус и центр следуют исходной окружности.</div>
        </>}
        {op.type === 'measure' && <Checkbox checked={!!draft.auto} onChange={(e) => patch({ auto: e.target.checked ? 'exact' : undefined })}>Настоящая длина</Checkbox>}
        {op.type === 'measure' && draft.auto && <Checkbox checked={draft.auto === 'dec'} onChange={(e) => patch({ auto: e.target.checked ? 'dec' : 'exact' })}>Десятичной дробью</Checkbox>}
        {((op.type === 'measure' && !draft.auto) || op.type === 'text') && textField('text', 'Текст подписи')}
        {op.type === 'measure' && <Checkbox checked={!!draft.dim} onChange={(e) => patch({ dim: e.target.checked })}>Размерная стрелка</Checkbox>}
        {op.type === 'measure' && <div className="stereo-cmd-help">{draft.auto ? 'Число считается по чертежу и меняется вместе с ним.' : 'Подпись не задаёт длину отрезка. Можно написать число, x или формулу.'}</div>}
        {['tick', 'parmark'].includes(op.type) && number('n', op.type === 'tick' ? 'Количество штрихов' : 'Количество стрелок', { min: 1, max: 3, precision: 0 })}
        <div className="planim-property-section">
          <Checkbox checked={draft.hidden} disabled={!!side && op.type === 'polygon' && op.hidden} onChange={(e) => patch({ hidden: e.target.checked })}>Скрыть {side ? 'отрезок' : op.name ? 'точку и букву' : 'объект'}</Checkbox>
          {op.name && <Checkbox checked={!!draft.labelHidden} onChange={(e) => patch({ labelHidden: e.target.checked })}>Скрыть только букву</Checkbox>}
          {side && op.type === 'polygon' && op.hidden && <div className="stereo-cmd-help">Скрыт весь контур. Нажмите «Выбрать фигуру», чтобы показать его.</div>}
          {playable(scene, op.name) && <Checkbox checked={draft.play} onChange={(e) => patch({ play: e.target.checked })}>Ученик может двигать (ползунок в пособии)</Checkbox>}
          {canHatch && <Checkbox checked={draft.hatch} onChange={(e) => patch({ hatch: e.target.checked })}>Штриховка</Checkbox>}
          {canWeight && <Field label="Толщина"><Select aria-label="Толщина линии" value={draft.weight} onChange={(weight) => patch({ weight })} options={[{ value: '', label: 'Обычная' }, { value: 'bold', label: 'Толстая' }, { value: 'thin', label: 'Тонкая' }]} /></Field>}
          {(side || ['circle', 'arc', 'locus'].includes(op.type)) && <Checkbox checked={draft.dash} onChange={(e) => patch({ dash: e.target.checked })}>Пунктир</Checkbox>}
          {canColor && <Field label="Цвет"><Select aria-label="Цвет объекта" value={draft.color} onChange={(color) => patch({ color })} options={[{ value: '', label: 'По умолчанию' }, ...POINT_COLORS.map((c) => ({ value: c.key, label: c.label }))]} /></Field>}
        </div>
        {error && <div className="stereo-cmd-error" role="alert">{error}</div>}
        <Button type="primary" htmlType="submit" block>Применить свойства</Button>
      </form>
      {op.name && scene.labelAngles?.[op.name] != null && onResetLabel && (
        <Button size="small" onClick={() => onResetLabel(op.name)}>Вернуть букве место по умолчанию</Button>
      )}
      {measures.length > 0 && (
        <div className="planim-property-section planim-measures" aria-label="Размеры объекта">
          <strong>Размеры <span className="planim-measures__note">видите только вы</span></strong>
          <ul>{measures.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {(op.name || side || polygon || op.type === 'circle') && (
        <div className="planim-property-section">
          <strong>Построить</strong>
          {triangle && <Field label="Из вершины"><Select aria-label="Вершина построения" value={vertex} onChange={setVertex} options={op.pts.map((n) => ({ value: n, label: prettyName(n) }))} /></Field>}
          <Space wrap size={6}>
            {(op.name || side || triangle) && ['altitude', 'median', 'perp', 'parallel'].filter((k) => !triangle || ['altitude', 'median'].includes(k)).map((key) => <Button size="small" key={key} onClick={() => onAction(key, { vertex })}>{{ altitude: 'Высота', median: 'Медиана', perp: 'Перпендикуляр', parallel: 'Параллельная' }[key]}</Button>)}
            {side && <><Button size="small" onClick={() => onAction('mid')}>Середина</Button><Button size="small" onClick={() => onAction('measure')}>Подпись длины</Button><Button size="small" onClick={() => onAction('tick')}>Штрихи равенства</Button></>}
            {triangle && <><Button size="small" onClick={() => onAction('bisector', { vertex })}>Биссектриса</Button><Button size="small" onClick={() => onAction('circum')}>Описанная окружность</Button><Button size="small" onClick={() => onAction('incircle')}>Вписанная окружность</Button><Button size="small" onClick={() => onAction('excircle', { vertex })}>Вневписанная окружность</Button><Button size="small" onClick={() => onAction('ortho')}>Ортоцентр</Button><Button size="small" onClick={() => onAction('centroid')}>Центроид</Button></>}
            {polygon && <><Button size="small" onClick={() => onAction('area')}>Площадь</Button><Button size="small" onClick={() => onAction('perimeter')}>Периметр</Button></>}
            {(op.name || side || polygon) && <Button size="small" onClick={() => onAction('transform')}>Симметрия, поворот…</Button>}
            {op.type === 'circle' && <><Button size="small" onClick={() => onAction('tangent')}>Касательные</Button><Button size="small" onClick={() => onAction('arc')}>Дуга</Button><Button size="small" onClick={() => onAction('sector')}>Сектор</Button><Button size="small" onClick={() => onAction('circularSegment')}>Сегмент круга</Button></>}
          </Space>
        </div>
      )}
      <Space wrap size={6}>
        <Button size="small" onClick={onTransform}>Преобразовать</Button>
        <Button size="small" onClick={onDuplicate}>Копировать</Button>
        {side && op.type === 'polygon' && <Button size="small" onClick={onSelectFigure}>Выбрать фигуру {op.pts.map(prettyName).join('')}</Button>}
        <Button size="small" onClick={onCommand}>Изменить командой</Button>
        <Button size="small" danger onClick={onDelete}>Удалить {side && op.type === 'polygon' ? 'контур фигуры' : 'объект'}</Button>
      </Space>
    </section>
  );
}
