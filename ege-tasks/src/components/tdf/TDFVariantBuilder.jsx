import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Button, Space, Spin, message, Modal, Form, Input, InputNumber,
  Popconfirm, Checkbox, Divider, Tooltip, Typography, Select, Segmented, Collapse,
} from 'antd';
import {
  ArrowLeftOutlined, PlusOutlined, EditOutlined, DeleteOutlined,
  PrinterOutlined, HolderOutlined, UnorderedListOutlined, CopyOutlined,
  KeyOutlined, ProfileOutlined, ArrowUpOutlined, ArrowDownOutlined, FileTextOutlined,
} from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import TDFPrintView from './TDFPrintView';
import MathText from '../shared/MathText';
import TDFSheetFlow from './TDFSheetFlow';
import { WorkspacePageHeader, EmptyState, Chip } from '../workspace/ui';
import { tdfTypeShort, tdfTypeTone, tdfTypeLabel } from './tdfTypes';
import { readFlowSettings, normalizeFlowSettings } from '../../utils/tdfFlowSheet';
import { tdfDrawing, tdfQuestionSettings, tdfVariantSettings, tdfVariantItems } from '../../utils/tdfContent';
import { tdfItemHasGaps } from '../../utils/tdfMarkup';
import './tdf.css';

const { Text } = Typography;

const ITEMS = ['пункт', 'пункта', 'пунктов'];
const VARIANTS = ['вариант', 'варианта', 'вариантов'];

const plural = (n, forms) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return forms[1];
  return forms[2];
};

const QUESTION_OPTIONS = [
  { value: 'auto', label: 'Как выбран режим листа' },
  { value: 'headers', label: 'Вопрос и место для ответа' },
  { value: 'gaps', label: 'С пропусками' },
  { value: 'drawing', label: 'Заготовка чертежа и ответ' },
  { value: 'full', label: 'Целиком — образец' },
];

function QuestionControls({ item, index, count, question, onChange, onMove, onRemove }) {
  return (
    <>
      <div className="tdf-variant-editor__item-head">
        <HolderOutlined />
        <span>{index + 1}. <MathText text={item.name || 'Без названия'} /></span>
      </div>
      <Space size={0} style={{ marginBottom: 8 }}>
        <Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={!index}
          aria-label={`Поднять задание ${index + 1}`} onClick={() => onMove(-1)} />
        <Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={index === count - 1}
          aria-label={`Опустить задание ${index + 1}`} onClick={() => onMove(1)} />
        <Button size="small" type="text" icon={<DeleteOutlined />}
          aria-label={`Убрать задание ${index + 1}`} onClick={onRemove} />
      </Space>
      <div className="tdf-variant-editor__settings">
        <label>
          Вид задания
          <Select aria-label={`Вид задания ${index + 1}`} value={question.mode}
            onChange={mode => onChange({ mode })} options={QUESTION_OPTIONS} />
        </label>
        {['auto', 'headers', 'drawing'].includes(question.mode) && (
          <label>
            Место для ответа, мм
            <InputNumber aria-label={`Место для ответа ${index + 1}`} min={10} max={160} step={5}
              value={question.answerMm} placeholder="Авто" onChange={answerMm => onChange({ answerMm })} />
          </label>
        )}
        {question.mode === 'drawing' && !tdfDrawing(item, true).exists && (
          <Text type="warning">Заготовка ещё не добавлена в пункт ТДФ. На листе останется место для ответа.</Text>
        )}
        {question.mode === 'gaps' && item.type !== 'geometry_formula' && !tdfItemHasGaps(item) && (
          <Text type="warning">Пропуски ещё не отмечены: этот пункт напечатается целиком.</Text>
        )}
      </div>
    </>
  );
}

function CoverageMatrix({ items, variants }) {
  return (
    <div className="tdf-coverage">
      <table>
        <thead><tr><th scope="col">Пункт ТДФ</th>{variants.map(v => <th scope="col" key={v.id}>№ {v.number}</th>)}</tr></thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id}>
              <th scope="row"><MathText text={item.name || 'Без названия'} /></th>
              {variants.map(v => {
                const included = (v.item_ids || []).includes(item.id);
                return <td key={v.id} aria-label={included ? 'Входит' : 'Не входит'}>{included ? '●' : '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TDFVariantBuilder({ setId, onBack, onOpenMaterial }) {
  const [tdfSet, setTdfSet] = useState(null);
  const [allItems, setAllItems] = useState([]);   // весь конспект, включая заголовки разделов
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);

  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [itemSettings, setItemSettings] = useState({});
  const [sheetSettings, setSheetSettings] = useState(() => readFlowSettings());
  const [previewKind, setPreviewKind] = useState('headers');
  const [itemQuery, setItemQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [variantForm] = Form.useForm();
  const draftNumber = Form.useWatch('number', variantForm);
  const draftTitle = Form.useWatch('title', variantForm);
  const [dragItemId, setDragItemId] = useState(null);
  const [expanded, setExpanded] = useState(null);   // id раскрытого варианта

  // { variant, mode: 'blank' | 'key' } — бланк ученику или ключ учителю.
  const [printTarget, setPrintTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [set, items, vars] = await Promise.all([
        api.getTdfSet(setId),
        api.getTdfItems(setId),
        api.getTdfVariants(setId),
      ]);
      setTdfSet(set);
      setAllItems(items);
      setVariants(vars);
    } catch {
      message.error('Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [setId]);

  useEffect(() => { loadData(); }, [loadData]);

  const realItems = useMemo(() => allItems.filter(i => !i.is_section_header), [allItems]);
  const itemById = useMemo(() => Object.fromEntries(realItems.map(i => [i.id, i])), [realItems]);

  /**
   * Покрытие эталона: в скольких вариантах встречается каждый пункт. По нему
   * видно и забытые пункты, и те, что учитель спрашивает в каждом варианте.
   */
  const usage = useMemo(() => {
    const counts = {};
    for (const v of variants) {
      for (const id of (v.item_ids || [])) counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }, [variants]);

  const uncovered = useMemo(
    () => realItems.filter(i => !usage[i.id]),
    [realItems, usage]
  );

  const openCreateVariant = () => {
    setEditingVariant(null);
    setSelectedItemIds([]);
    setItemSettings({});
    setSheetSettings({ ...readFlowSettings(), mode: 'headers' });
    setItemQuery('');
    setPreviewKind('headers');
    variantForm.resetFields();
    variantForm.setFieldsValue({ number: Math.max(0, ...variants.map(v => v.number || 0)) + 1 });
    setVariantModalOpen(true);
  };

  const openEditVariant = (variant) => {
    setEditingVariant(variant);
    setSelectedItemIds(variant.item_ids || []);
    setItemSettings(tdfVariantSettings(variant.item_ids || [], variant.item_settings));
    setSheetSettings(normalizeFlowSettings({ ...readFlowSettings(), ...variant.print_settings, mode: variant.print_settings?.mode || 'headers' }));
    setItemQuery('');
    setPreviewKind('headers');
    variantForm.setFieldsValue({ number: variant.number, title: variant.title || '' });
    setVariantModalOpen(true);
  };

  const handleSaveVariant = async () => {
    try {
      const values = await variantForm.validateFields();
      if (!selectedItemIds.length) { message.warning('Выберите хотя бы один пункт'); return; }
      if (variants.some(v => v.id !== editingVariant?.id && v.number === values.number)) { message.warning('Вариант с таким номером уже существует'); return; }
      setSaving(true);
      const data = {
        tdf_set: setId,
        number: values.number,
        title: values.title || '',
        item_ids: selectedItemIds,
        item_settings: tdfVariantSettings(selectedItemIds, itemSettings),
        print_settings: normalizeFlowSettings(sheetSettings),
      };
      if (editingVariant) {
        await api.updateTdfVariant(editingVariant.id, data);
        message.success('Вариант обновлён');
      } else {
        await api.createTdfVariant(data);
        message.success('Вариант создан');
      }
      setVariantModalOpen(false);
      loadData();
    } catch (err) {
      if (err?.errorFields) return;
      message.error('Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateVariant = async (v) => {
    try {
      await api.createTdfVariant({
        tdf_set: setId,
        number: Math.max(0, ...variants.map(x => x.number || 0)) + 1,
        title: v.title || '',
        item_ids: v.item_ids || [],
        item_settings: tdfVariantSettings(v.item_ids || [], v.item_settings),
        print_settings: v.print_settings || {},
      });
      message.success('Вариант скопирован');
      loadData();
    } catch {
      message.error('Ошибка копирования');
    }
  };

  const handleDeleteVariant = async (id) => {
    try {
      await api.deleteTdfVariant(id);
      message.success('Вариант удалён');
      loadData();
    } catch {
      message.error('Ошибка удаления');
    }
  };

  const toggleItem = (id) => {
    setSelectedItemIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const onDrop = (targetId) => {
    if (!dragItemId || dragItemId === targetId) { setDragItemId(null); return; }
    const newIds = [...selectedItemIds];
    const fromIdx = newIds.indexOf(dragItemId);
    const toIdx = newIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) { setDragItemId(null); return; }
    newIds.splice(fromIdx, 1);
    newIds.splice(toIdx, 0, dragItemId);
    setSelectedItemIds(newIds);
    setDragItemId(null);
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>;

  if (printTarget) {
    const { variant, mode } = printTarget;
    const variantItems = tdfVariantItems(allItems, variant.item_ids);
    if (mode === 'sheet' || mode === 'written' || mode === 'written-key') {
      return (
        <TDFSheetFlow
          tdfSet={tdfSet}
          items={variantItems}
          itemSettings={variant.item_settings}
          initialSettings={variant.print_settings}
          initialMode={mode === 'written-key' ? 'etalon' : (variant.print_settings?.mode || 'headers')}
          fixedMode={mode === 'written-key'}
          persistSettings={false}
          variantNumber={variant.number}
          variantTitle={variant.title}
          onBack={() => setPrintTarget(null)}
        />
      );
    }
    return (
      <TDFPrintView
        tdfSet={tdfSet}
        items={variantItems}
        mode={mode}
        variantNumber={variant.number}
        variantTitle={variant.title}
        onBack={() => setPrintTarget(null)}
      />
    );
  }

  return (
    <div style={{ padding: 24, maxWidth: 1360, margin: '0 auto' }}>
      <WorkspacePageHeader
        icon={<UnorderedListOutlined />}
        accent="violet"
        title={`Варианты опроса: ${tdfSet?.title || ''}`}
        subtitle={`${variants.length} ${plural(variants.length, VARIANTS)} · в эталоне ${realItems.length} ${plural(realItems.length, ITEMS)} · задействовано ${realItems.length - uncovered.length}`}
        extra={
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={onBack}>К наборам</Button>
            {onOpenMaterial && <Button icon={<FileTextOutlined />} onClick={onOpenMaterial}>Эталонный ТДФ</Button>}
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreateVariant} disabled={realItems.length === 0}>
              Новый вариант
            </Button>
          </Space>
        }
      />

      {uncovered.length > 0 && variants.length > 0 && (
        <div className="tdf-statbar">
          <span style={{ color: 'var(--c-amber)' }}>
            Ни в один вариант не вошли <b>{uncovered.length}</b> {plural(uncovered.length, ITEMS)}:
          </span>
          <span style={{ color: 'var(--ink-3)' }}>
            <MathText text={uncovered.slice(0, 6).map(i => i.name || '—').join(' · ')} />
            {uncovered.length > 6 && ` и ещё ${uncovered.length - 6}`}
          </span>
        </div>
      )}

      {variants.length === 0 ? (
        <EmptyState
          title="Вариантов ещё нет"
          description="Выберите пункты эталона, задайте вид задания и место для письменного ответа. Готовый вариант и ключ печатаются на листах."
          cta={realItems.length ? 'Собрать первый вариант' : undefined}
          ctaIcon={<PlusOutlined />}
          onCta={openCreateVariant}
        />
      ) : (
        <>
        <Collapse className="no-print" items={[{
          key: 'coverage', label: 'Покрытие материала по вариантам',
          children: <CoverageMatrix items={realItems} variants={variants} />,
        }]} />
        <div className="tdf-list" style={{ marginTop: 16 }}>
          {variants.map(v => {
            const varItems = (v.item_ids || []).map(id => itemById[id]).filter(Boolean);
            const open = expanded === v.id;
            return (
              <div key={v.id}>
                <div className="tdf-item" onClick={() => setExpanded(open ? null : v.id)}>
                  <span className="tdf-item__cls">№{v.number}</span>

                  <div className="tdf-item__main">
                    <div className="tdf-item__name">{v.title || `Вариант ${v.number}`}</div>
                    <div className="tdf-item__meta">
                      <span><b>{varItems.length}</b> {plural(varItems.length, ITEMS)}</span>
                      <span className="tdf-item__sep">·</span>
                      <span><MathText text={varItems.slice(0, 3).map(i => i.name || '—').join(' · ')} />
                        {varItems.length > 3 && ` и ещё ${varItems.length - 3}`}</span>
                    </div>
                  </div>

                  <div className="tdf-item__actions" onClick={e => e.stopPropagation()}>
                    <Button size="small" icon={<PrinterOutlined />} onClick={() => setPrintTarget({ variant: v, mode: 'written' })}>
                      Опросник
                    </Button>
                    <Tooltip title="Прежний бланк-таблица с колонками и настройкой заполнения страницы">
                      <Button size="small" icon={<ProfileOutlined />} onClick={() => setPrintTarget({ variant: v, mode: 'blank' })}>
                        Бланк-таблица
                      </Button>
                    </Tooltip>
                    <Tooltip title="Тот же состав с формулировками и чертежами — по нему учитель проверяет ответы">
                      <Button size="small" icon={<KeyOutlined />} onClick={() => setPrintTarget({ variant: v, mode: 'written-key' })}>
                        Ключ
                      </Button>
                    </Tooltip>
                    <Tooltip title="Ключ к бланку-таблице"><Button size="small" type="text" icon={<KeyOutlined />} onClick={() => setPrintTarget({ variant: v, mode: 'key' })}>Ключ-таблица</Button></Tooltip>
                    <Button size="small" type="text" icon={<EditOutlined />} aria-label={`Редактировать вариант ${v.number}`} onClick={() => openEditVariant(v)} />
                    <Tooltip title="Дублировать вариант">
                      <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => handleDuplicateVariant(v)} />
                    </Tooltip>
                    <Popconfirm
                      title="Удалить вариант?"
                      onConfirm={() => handleDeleteVariant(v.id)}
                      okText="Удалить" cancelText="Отмена" okButtonProps={{ danger: true }}
                    >
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  </div>
                </div>

                {open && varItems.length > 0 && (
                  <div className="tdf-item__expand">
                    <ol>
                      {varItems.map(item => (
                        <li key={item.id}>
                          {item.type && (
                            <Chip tone={tdfTypeTone(item.type)} title={tdfTypeLabel(item.type)} style={{ marginRight: 5 }}>
                              {tdfTypeShort(item.type)}
                            </Chip>
                          )}
                          <MathText text={item.name || '—'} />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </>
      )}

      <Modal
        title={editingVariant ? `Вариант ${editingVariant.number}` : 'Новый вариант'}
        open={variantModalOpen}
        onOk={handleSaveVariant}
        onCancel={() => setVariantModalOpen(false)}
        confirmLoading={saving}
        maskClosable={false}
        destroyOnHidden
        okText="Сохранить"
        cancelText="Отмена"
        width="96vw"
        style={{ top: 20 }}
        styles={{ body: { maxHeight: '80vh', overflowY: 'auto' } }}
      >
        <Form form={variantForm} layout="inline" style={{ marginBottom: 14 }}>
          <Form.Item name="number" label="Номер" rules={[{ required: true }]}>
            <InputNumber min={1} style={{ width: 90 }} />
          </Form.Item>
          <Form.Item name="title" label="Подзаголовок">
            <Input placeholder="Необязательно" style={{ width: 280 }} />
          </Form.Item>
        </Form>

        <Divider orientation="left" style={{ margin: '8px 0 12px' }}>
          Состав варианта — выбрано {selectedItemIds.length}
        </Divider>

        <div className="tdf-variant-editor">
          <div className="tdf-variant-editor__column">
            <Text strong>Пункты эталона</Text>
            <Input.Search aria-label="Поиск пункта" placeholder="Найти пункт" value={itemQuery} onChange={e => setItemQuery(e.target.value)} style={{ margin: '10px 0' }} />
            <div className="tdf-variant-editor__scroll">
              {allItems.filter(it => it.is_section_header || !itemQuery.trim() || `${it.name || ''} ${it.formulation_md || ''}`.toLowerCase().includes(itemQuery.trim().toLowerCase())).map(it => it.is_section_header
                ? <div className="tdf-outline__row--section" key={it.id}>{it.section_title}</div>
                : <div key={it.id} style={{ padding: '8px 0' }}><Checkbox checked={selectedItemIds.includes(it.id)} onChange={() => toggleItem(it.id)}><MathText text={it.name || 'Без названия'} /></Checkbox>{usage[it.id] > 0 && <Text type="secondary"> ×{usage[it.id]}</Text>}</div>)}
            </div>
          </div>
          <div className="tdf-variant-editor__column">
            <Text strong>Порядок и вид задания</Text>
            <p className="tdf-workspace-hint">Эталон не меняется. Эти настройки относятся только к этому варианту и листу потоком.</p>
            <div className="tdf-variant-editor__scroll">
              {!selectedItemIds.length && <Text type="secondary">Отметьте пункты слева</Text>}
              {selectedItemIds.map((id, idx) => {
                const it = itemById[id];
                if (!it) return null;
                const question = tdfQuestionSettings(itemSettings[id]);
                const patchQuestion = patch => setItemSettings(prev => ({ ...prev, [id]: { ...question, ...patch } }));
                const move = offset => setSelectedItemIds(prev => {
                  const next = [...prev];
                  [next[idx], next[idx + offset]] = [next[idx + offset], next[idx]];
                  return next;
                });
                return (
                  <div key={id} className="tdf-variant-editor__item" draggable
                    onDragStart={() => setDragItemId(id)} onDragEnd={() => setDragItemId(null)}
                    onDragOver={e => e.preventDefault()} onDrop={() => onDrop(id)}>
                    <QuestionControls item={it} index={idx} count={selectedItemIds.length} question={question}
                      onChange={patchQuestion} onMove={move} onRemove={() => toggleItem(id)} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="tdf-variant-editor__column tdf-variant-editor__preview">
            <Text strong>Предпросмотр листов</Text>
            <div className="tdf-workspace__switch" style={{ marginTop: 10 }}><Segmented value={previewKind} onChange={setPreviewKind} options={[{ value: 'headers', label: 'Опросник' }, { value: 'etalon', label: 'Ключ учителя' }]} /></div>
            <div className="tdf-sheet-preview">
              <TDFSheetFlow
                key={`${editingVariant?.id || 'new'}:${variantModalOpen}:${previewKind}`}
                embedded allowPrint={false} persistSettings={false}
                variantNumber={draftNumber} variantTitle={draftTitle}
                initialSettings={sheetSettings} fixedMode={previewKind === 'etalon'}
                onSettingsChange={next => setSheetSettings(prev => ({
                  ...next, mode: previewKind === 'etalon' ? prev.mode : next.mode,
                }))}
                tdfSet={tdfSet} items={tdfVariantItems(allItems, selectedItemIds)}
                itemSettings={itemSettings}
                initialMode={previewKind === 'etalon' ? 'etalon' : sheetSettings.mode}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
