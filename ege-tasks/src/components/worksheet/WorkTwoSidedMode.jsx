import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Button, Input, InputNumber, Segmented, Select, Space, Switch, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import {
  FIGURE_SIZES, SECTION_KINDS, SECTION_SIDES, buildSheet, layoutSections, normalizeLayout,
} from '../../utils/twoSidedSheet';
import WorkTwoSidedPrint from './WorkTwoSidedPrint';

const { Text } = Typography;
const FONT_OPTIONS = [9, 10, 10.5, 11, 11.5, 12, 13, 14];
const plain = (md) => String(md || '').replace(/[*_$]/g, '');
const imageOf = (task) => task.figureUrl || (task.has_image ? api.getTaskImageUrl(task) : null);

function sectionName(section, index) {
  if (section.title) return plain(section.title);
  const nos = section.items.map((it) => it.no);
  if (!nos.length) return `Раздел ${index + 1}`;
  return nos.length > 1 ? `Задачи ${nos[0]}–${nos.at(-1)}` : `Задача ${nos[0]}`;
}

/** Настройки двустороннего листа и сам лист. Раскладка — своя у каждой работы. */
export default function WorkTwoSidedMode({
  variants, workTitle, classLabel, raw, onChange, saveState, showKey, onShowKey,
}) {
  const [only, setOnly] = useState('all');
  const [copies, setCopies] = useState(1);
  const [plan, setPlan] = useState(null);
  const sheets = useMemo(() => variants.map((v) => buildSheet(v, { imageOf })), [variants]);
  const sections = useMemo(() => layoutSections(sheets), [sheets]);
  const layout = useMemo(() => normalizeLayout(raw, sections), [raw, sections]);
  const indexes = useMemo(() => {
    const filled = sheets.map((_, i) => i).filter((i) => variants[i].tasks?.length);
    return filled.includes(only) ? [only] : filled;
  }, [sheets, variants, only]);

  // Панель чертежа и границы шлют правку функцией: к моменту отправки (рука
  // остановилась, окно закрылось) раскладка могла уже измениться
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const edit = useCallback((change) => {
    const next = change(layoutRef.current);
    if (next === layoutRef.current) return;
    layoutRef.current = next;
    onChange(next);
  }, [onChange]);
  const patch = (p) => onChange({ ...layout, ...p });
  const patchSection = (index, p) => patch({ sections: layout.sections.map((s, i) => (i === index ? { ...s, ...p } : s)) });
  const hasFigure = useCallback(
    (index) => sheets.some((s) => s.sections[index] && (s.figure || s.sections[index].figure)), [sheets],
  );
  const papers = plan ? plan.sheetsPerSet * copies : 0;

  return (
    <>
      <div className="no-print" style={{ marginBottom: 16 }}>
        <Text type="secondary">
          Один вариант — один лист А4: ученик решает прямо на нём, с двух сторон. Раскладка одна на все варианты.
          Щёлкните по чертежу на листе, чтобы повернуть его или изменить размер. Место между заданиями меняется
          перетаскиванием границ.
        </Text>
        <Space wrap style={{ display: 'flex', marginTop: 10 }}>
          <Input
            aria-label="Заголовок листа"
            value={layout.title}
            placeholder={workTitle}
            onChange={(e) => patch({ title: e.target.value })}
            style={{ width: 400, maxWidth: '100%' }}
          />
          <Space size={6}>
            <Text>Кегль:</Text>
            <Select aria-label="Кегль листа" value={layout.fontSize} onChange={(fontSize) => patch({ fontSize })} style={{ width: 90 }}
              options={FONT_OPTIONS.map((pt) => ({ value: pt, label: `${String(pt).replace('.', ',')} pt` }))} />
          </Space>
          <Space size={6}>
            <Text>Стереочертежи:</Text>
            <Segmented aria-label="Вид стереочертежей" value={layout.view} onChange={(view) => patch({ view })}
              options={[{ value: 'school', label: 'Как в тетради' }, { value: 'own', label: 'Как в задаче' }]} />
            {Object.keys(layout.views).length > 0 && (
              <Button size="small" type="link" style={{ padding: 0 }} onClick={() => patch({ views: {} })}>Сбросить свои ракурсы</Button>
            )}
          </Space>
        </Space>

        <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
          {sections.map((section, i) => {
            const place = layout.sections[i];
            const name = sectionName(section, i);
            return (
              <Space wrap key={i} size={8}>
                <Text strong ellipsis={{ tooltip: name }} style={{ display: 'inline-block', width: 260, maxWidth: '100%' }}>{name}</Text>
                <Segmented size="small" aria-label={`Сторона: ${name}`} value={place.side} options={SECTION_SIDES}
                  onChange={(side) => patchSection(i, { side })} />
                <Select size="small" aria-label={`Вид: ${name}`} value={place.kind} options={SECTION_KINDS} style={{ width: 230 }}
                  onChange={(kind) => patchSection(i, { kind })} />
                {place.kind !== 'grid' && hasFigure(i) && (
                  <Space size={6}>
                    <Text type="secondary">{place.below ? 'Чертёж под списком:' : 'Чертёж справа:'}</Text>
                    <Segmented size="small" aria-label={`Чертёж: ${name}`} value={place.size ? undefined : place.figure} options={FIGURE_SIZES}
                      onChange={(figure) => patchSection(i, { figure, size: undefined })} />
                    {place.size && place.figure !== 'none' && <Text type="secondary">{Math.round(place.size)} мм</Text>}
                  </Space>
                )}
              </Space>
            );
          })}
        </div>

        <Space wrap style={{ display: 'flex', marginTop: 12 }} size={14}>
          {[
            ['showName', 'Фамилия, имя'], ['showClass', 'Класс'], ['showDate', 'Дата'], ['nameOnBack', 'Фамилия и на обороте'],
            ['showFooter', 'Нижний колонтитул'],
          ].map(([key, label]) => (
            <Space size={6} key={key}>
              <Switch size="small" aria-label={label} checked={layout[key]} onChange={(value) => patch({ [key]: value })} />
              <Text>{label}</Text>
            </Space>
          ))}
          <Space size={6}>
            <Switch size="small" aria-label="Ключ учителя" checked={showKey} onChange={onShowKey} />
            <Text>Ключ учителя</Text>
          </Space>
          {onChange && raw && Object.keys(raw).length > 1 && (
            <Button size="small" type="link" style={{ padding: 0 }} onClick={() => onChange({})}>Вернуть раскладку по умолчанию</Button>
          )}
        </Space>

        <Space wrap style={{ display: 'flex', marginTop: 12 }}>
          {variants.length > 1 && (
            <Select aria-label="Какие варианты печатать" value={only} onChange={setOnly} style={{ width: 190 }}
              options={[{ value: 'all', label: 'Все варианты' }, ...sheets.map((s, i) => ({ value: i, label: `Только вариант ${s.number}` }))]} />
          )}
          <Space size={6}>
            <Text>{indexes.length > 1 ? 'Комплектов:' : 'Копий:'}</Text>
            <InputNumber aria-label="Число копий" min={1} max={40} precision={0} value={copies}
              onChange={(v) => setCopies(Math.min(40, Math.max(1, Math.round(Number(v)) || 1)))} style={{ width: 72 }} />
          </Space>
          {plan && (
            <Text type="secondary">
              Ученикам листов: {papers}{plan.keyPages ? ` · ключ — страниц: ${plan.keyPages}` : ''}
              {plan.duplex ? ' · в окне печати включите двустороннюю печать, переплёт по длинному краю' : ' · оборот пуст, печать односторонняя'}
            </Text>
          )}
        </Space>
        {saveState && (
          <Text type={saveState === 'failed' ? 'danger' : 'secondary'} style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
            {saveState === 'failed' ? 'Раскладка не сохранилась в работе. Напечатать можно, но в следующий раз её придётся настроить снова.'
              : saveState === 'saving' ? 'Сохраняем раскладку…' : 'Раскладка сохранена в работе'}
          </Text>
        )}
        {plan?.overflow.length > 0 && (
          <Alert type="warning" showIcon style={{ marginTop: 8 }}
            message={`Не помещается на страницу: ${plan.overflow.map((o) => `${o.isKey ? 'ключ, ' : ''}вариант ${o.number} (${o.side === 'front' ? 'лицо' : 'оборот'})`).join(', ')}`}
            description="Перенесите раздел на другую сторону, уменьшите кегль или чертёж." />
        )}
      </div>
      <WorkTwoSidedPrint sheets={sheets} layout={layout} indexes={indexes} title={layout.title.trim() || workTitle}
        classLabel={classLabel} copies={copies} showKey={showKey} onPlan={setPlan} onLayout={edit} />
    </>
  );
}
