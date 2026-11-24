import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal, Form, Input, Select, Switch, Tabs, Button, Space, Upload, message,
  Divider, Typography, Alert, Segmented, Collapse, InputNumber, Popconfirm,
} from 'antd';
import {
  UploadOutlined, DeleteOutlined, ScissorOutlined,
  CameraOutlined, DownloadOutlined,
} from '@ant-design/icons';
import CropModal from '../shared/CropModal';
import { api } from '../../services/pocketbase';
import GeoGebraApplet from '../GeoGebraApplet';
import LatexField from '../shared/LatexField';
import useFieldInserts from '../../hooks/useFieldInserts';
import { dataUrlToFile } from '../../utils/cropImage';
import { tdfHasGaps } from '../../utils/tdfMarkup';
import { TDF_TYPE_OPTIONS } from './tdfTypes';
import TdfText from './TdfText';
import MathText from '../shared/MathText';
import TDFMarkupToolbar from './TDFMarkupToolbar';
import FieldInsertToolbar from '../shared/FieldInsertToolbar';
import TDFItemBody from './TDFItemBody';
import TdfDrawing from './TdfDrawing';
import { tdfItemLayout } from '../../utils/tdfContent';
import './TDFSheetFlow.css';

const { Text } = Typography;
const { TextArea } = Input;


async function remoteToDataUrl(url) {
  const blob = await fetch(url).then(r => r.blob());
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.readAsDataURL(blob);
  });
}

// Оборачивает GeoGebra getBase64(callback) в Promise
function getGgbBase64(api) {
  return new Promise(resolve => api.getBase64(resolve));
}

export default function TDFItemModal({ open, item, setId, onClose, onSaved, nextOrder }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [isSectionHeader, setIsSectionHeader] = useState(false);
  const [itemType, setItemType] = useState(null);

  // Prep drawing
  const [drawingDataUrl, setDrawingDataUrl] = useState(null);
  const [drawingFile, setDrawingFile]       = useState(null);
  const [cropPrepOpen, setCropPrepOpen]     = useState(false);
  const ggbApiPrepRef = useRef(null);
  const [savingPrepPng, setSavingPrepPng]   = useState(false);

  // Control drawing
  const [ctrlDataUrl, setCtrlDataUrl]       = useState(null);
  const [ctrlFile, setCtrlFile]             = useState(null);
  const [cropCtrlOpen, setCropCtrlOpen]     = useState(false);
  const ggbApiCtrlRef = useRef(null);
  const [savingCtrlPng, setSavingCtrlPng]   = useState(false);
  const [loadingEtalon, setLoadingEtalon]   = useState(false);

  // GeoGebra initial state (только для монтирования)
  const [prepInitialBase64, setPrepInitialBase64] = useState('');
  const [ctrlInitialBase64, setCtrlInitialBase64] = useState('');

  // Preview
  const [formulationPreview, setFormulationPreview] = useState('');
  const [notationPreview, setNotationPreview]       = useState('');

  const [previewMode, setPreviewMode] = useState('etalon');
  const formulationRef = useRef(null);
  const notationRef = useRef(null);
  const drawingRef = useRef(null);
  const controlRef = useRef(null);
  const [drawingMd, setDrawingMd] = useState('');
  const [controlMd, setControlMd] = useState('');
  // Вставки в поля пункта: разметка ТДФ + общие конструкторы (график,
  // таблица, числовая прямая, планиметрия) — тот же хук, что у задач.
  const inserts = useFieldInserts({
    form,
    fields: {
      drawing_md: { ref: drawingRef, setPreview: setDrawingMd },
      drawing_control_md: { ref: controlRef, setPreview: setControlMd },
      formulation_md: { ref: formulationRef, setPreview: setFormulationPreview },
      short_notation_md: { ref: notationRef, setPreview: setNotationPreview },
    },
  });

  const [activeTab, setActiveTab] = useState('fields');
  const [drawingSubTab, setDrawingSubTab] = useState('prep');

  // onApiReady — стабильные колбэки для GeoGebraApplet (не пересоздаются)
  const onPrepApiReady = useCallback((a) => { ggbApiPrepRef.current = a; }, []);
  const onCtrlApiReady = useCallback((a) => { ggbApiCtrlRef.current = a; }, []);

  // Высота апплета — максимум доступного пространства модалки.
  // Фиксируется при монтировании, GeoGebra не reflowит при resize.
  const [appletHeight] = useState(() => {
    if (typeof window === 'undefined') return 520;
    return Math.max(440, window.innerHeight - 360);
  });

  const isEdit = !!item;
  const isGeoFormula = itemType === 'geometry_formula';

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setDrawingFile(null);
    setCtrlFile(null);
    ggbApiPrepRef.current = null;
    ggbApiCtrlRef.current = null;
    setDrawingDataUrl(item?.drawing_image ? api.getTdfItemDrawingUrl(item) : null);
    setCtrlDataUrl(item?.drawing_image_control ? api.getTdfItemControlDrawingUrl(item) : null);
    setDrawingMd(item?.drawing_md || '');
    setControlMd(item?.drawing_control_md || '');

    if (item) {
      const isHeader = !!item.is_section_header;
      const type = item.type || undefined;
      setIsSectionHeader(isHeader);
      setItemType(type);
      form.setFieldsValue({
        is_section_header:      isHeader,
        section_title:          item.section_title || '',
        type,
        name:                   item.name || '',
        question_md:            item.question_md || '',
        formulation_md:         item.formulation_md || '',
        short_notation_md:      item.short_notation_md || '',
        formula_control_hidden: item.formula_control_hidden ?? true,
        drawing_md: item.drawing_md || '',
        drawing_control_md: item.drawing_control_md || '',
        print_layout: tdfItemLayout(item),
      });
      setFormulationPreview(item.formulation_md || '');
      setNotationPreview(item.short_notation_md || '');

      // GeoGebra initial state для апплетов
      setPrepInitialBase64(item.geogebra_base64 || '');
      setCtrlInitialBase64(item.geogebra_base64_control || '');

      // Prep PNG
      if (item.drawing_image) {
        remoteToDataUrl(api.getTdfItemDrawingUrl(item))
          .then(dataUrl => { if (alive) setDrawingDataUrl(dataUrl); })
          .catch(() => { if (alive) setDrawingDataUrl(api.getTdfItemDrawingUrl(item)); });
      } else {
        setDrawingDataUrl(null);
      }

      // Control PNG
      if (item.drawing_image_control) {
        remoteToDataUrl(api.getTdfItemControlDrawingUrl(item))
          .then(dataUrl => { if (alive) setCtrlDataUrl(dataUrl); })
          .catch(() => { if (alive) setCtrlDataUrl(api.getTdfItemControlDrawingUrl(item)); });
      } else {
        setCtrlDataUrl(null);
      }
    } else {
      setIsSectionHeader(false);
      setItemType(null);
      form.resetFields();
      form.setFieldsValue({ formula_control_hidden: true, print_layout: tdfItemLayout(null) });
      setFormulationPreview('');
      setNotationPreview('');
      setDrawingDataUrl(null); setDrawingFile(null);
      setCtrlDataUrl(null);   setCtrlFile(null);
      setPrepInitialBase64('');
      setCtrlInitialBase64('');
    }
    setActiveTab('fields');
    setDrawingSubTab('prep');
    return () => { alive = false; };
  }, [open, item]);

  // ── Prep handlers ─────────────────────────────────────────────────────────
  const handleSavePrepPng = useCallback(async () => {
    const api = ggbApiPrepRef.current;
    if (!api?.getPNGBase64) { message.warning('GeoGebra ещё не загружена'); return; }
    setSavingPrepPng(true);
    try {
      const raw = api.getPNGBase64(2, false, 300);
      if (!raw) { message.warning('Нарисуйте что-нибудь в GeoGebra'); return; }
      const dataUrl = raw.startsWith('data:image/') ? raw : `data:image/png;base64,${raw}`;
      setDrawingDataUrl(dataUrl);
      setDrawingFile(await dataUrlToFile(dataUrl, 'drawing.png'));
      message.success('PNG подготовки сохранён');
    } catch { message.error('Ошибка экспорта PNG'); }
    finally { setSavingPrepPng(false); }
  }, []);

  const handleUploadPrep = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => { setDrawingDataUrl(e.target.result); setDrawingFile(file); };
    reader.readAsDataURL(file);
    return false;
  };
  const handleCroppedPrep = async (url) => {
    setDrawingDataUrl(url);
    setDrawingFile(await dataUrlToFile(url, 'drawing.png'));
    setCropPrepOpen(false);
  };

  // ── Control handlers ──────────────────────────────────────────────────────
  const handleLoadEtalon = useCallback(() => {
    const prepApi = ggbApiPrepRef.current;
    const ctrlApi = ggbApiCtrlRef.current;
    if (!prepApi?.getBase64) { message.warning('Сначала откройте вкладку Подготовка и дождитесь загрузки GeoGebra'); return; }
    if (!ctrlApi?.setBase64) { message.warning('GeoGebra на вкладке Контроль ещё не загружена'); return; }
    setLoadingEtalon(true);
    prepApi.getBase64((b64) => {
      if (!b64) { message.warning('Эталонный чертёж пуст — нарисуйте что-нибудь на вкладке Подготовка'); setLoadingEtalon(false); return; }
      ctrlApi.setBase64(b64);
      setLoadingEtalon(false);
      message.success('Эталонный чертёж загружен в GeoGebra контроля');
    });
  }, []);

  const handleSaveCtrlPng = useCallback(async () => {
    const api = ggbApiCtrlRef.current;
    if (!api?.getPNGBase64) { message.warning('GeoGebra ещё не загружена'); return; }
    setSavingCtrlPng(true);
    try {
      const raw = api.getPNGBase64(2, false, 300);
      if (!raw) { message.warning('Нарисуйте что-нибудь в GeoGebra'); return; }
      const dataUrl = raw.startsWith('data:image/') ? raw : `data:image/png;base64,${raw}`;
      setCtrlDataUrl(dataUrl);
      setCtrlFile(await dataUrlToFile(dataUrl, 'drawing_control.png'));
      message.success('PNG контроля сохранён');
    } catch { message.error('Ошибка экспорта PNG'); }
    finally { setSavingCtrlPng(false); }
  }, []);

  const handleUploadCtrl = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => { setCtrlDataUrl(e.target.result); setCtrlFile(file); };
    reader.readAsDataURL(file);
    return false;
  };
  const handleCroppedCtrl = async (url) => {
    setCtrlDataUrl(url);
    setCtrlFile(await dataUrlToFile(url, 'drawing_control.png'));
    setCropCtrlOpen(false);
  };

  // ── Save ──────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    try {
      await form.validateFields();
      const values = form.getFieldsValue(true);
      setSaving(true);

      const formData = new FormData();
      const fields = {
        tdf_set:           setId,
        is_section_header: !!values.is_section_header,
        order:             item?.order ?? nextOrder,
        print_layout: JSON.stringify(tdfItemLayout({ print_layout: values.print_layout })),
      };

      if (values.is_section_header) {
        fields.section_title = values.section_title || '';
      } else {
        fields.drawing_md = values.drawing_md || '';
        fields.drawing_control_md = values.drawing_control_md || '';
        fields.type              = values.type || '';
        fields.name              = values.name || '';
        fields.question_md       = values.question_md || '';
        fields.formulation_md    = values.formulation_md || '';
        fields.short_notation_md = values.short_notation_md || '';
        if (values.type === 'geometry_formula') {
          fields.formula_control_hidden = !!values.formula_control_hidden;
        }
      }

      Object.entries(fields).forEach(([k, v]) => formData.append(k, v));

      // Prep PNG
      if (drawingFile) {
        formData.append('drawing_image', drawingFile);
      } else if (!drawingDataUrl && item?.drawing_image) {
        formData.append('drawing_image', '');
      }

      // GeoGebra XML — сохраняем для обоих чертежей, чтобы их можно было
      // открыть и продолжить редактировать
      {
        if (ggbApiPrepRef.current?.getBase64) {
          const b64 = await getGgbBase64(ggbApiPrepRef.current);
          if (b64) formData.append('geogebra_base64', b64);
        }
        if (ggbApiCtrlRef.current?.getBase64) {
          const b64 = await getGgbBase64(ggbApiCtrlRef.current);
          if (b64) formData.append('geogebra_base64_control', b64);
        }

        // Control PNG
        if (ctrlFile) {
          formData.append('drawing_image_control', ctrlFile);
        } else if (!ctrlDataUrl && item?.drawing_image_control) {
          formData.append('drawing_image_control', '');
        }
      }

      const saved = isEdit
        ? await api.updateTdfItem(item.id, formData)
        : await api.createTdfItem(formData);

      message.success(isEdit ? 'Пункт обновлён' : 'Пункт добавлен');
      onSaved(saved, !isEdit);
    } catch (err) {
      if (err?.errorFields) return;
      console.error('[TDFItemModal] save error:', err);
      message.error('Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  // ── Geometry formula drawing panel ────────────────────────────────────────
  const renderGeometryFormulaDrawing = () => {
    const prepSubTab = (
      <div>
        {/* PNG preview */}
        {drawingDataUrl && (
          <div style={{ marginBottom: 12, padding: 8, background: '#fafafa', borderRadius: 6, textAlign: 'center' }}>
            <img src={drawingDataUrl} alt="подготовка"
              style={{ maxWidth: '100%', maxHeight: 70, objectFit: 'contain' }} />
            <div style={{ marginTop: 8 }}>
              <Space size="small">
                <Button size="small" icon={<ScissorOutlined />} onClick={() => setCropPrepOpen(true)}>Кадрировать</Button>
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => { setDrawingDataUrl(null); setDrawingFile(null); }}>
                  Удалить PNG
                </Button>
              </Space>
            </div>
          </div>
        )}

        {/* GeoGebra */}
        <GeoGebraApplet
          appName="geometry"
          readOnly={false}
          initialBase64={prepInitialBase64}
          onApiReady={onPrepApiReady}
          height={appletHeight}
        />

        <div style={{ marginTop: 10 }}>
          <Space wrap>
            <Button type="primary" icon={<CameraOutlined />} onClick={handleSavePrepPng} loading={savingPrepPng}>
              Сохранить PNG
            </Button>
            <Divider type="vertical" />
            <Upload accept="image/png,image/jpeg,image/webp" beforeUpload={handleUploadPrep} showUploadList={false}>
              <Button icon={<UploadOutlined />}>Загрузить PNG вручную</Button>
            </Upload>
          </Space>
        </div>

        <CropModal open={cropPrepOpen} onCancel={() => setCropPrepOpen(false)}
          onCropped={handleCroppedPrep} imageUrl={drawingDataUrl}
          title="Кадрирование (подготовка)" emptyMessage="Нет изображения" messageApi={message} />
      </div>
    );

    const ctrlSubTab = (
      <div>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Подготовка заготовки для опросника"
          description={
            <>
              1. Нажмите <b>«Загрузить эталонный чертёж»</b> — копия из GeoGebra подготовки появится здесь.<br />
              2. Удалите нужные элементы (подписи, числа, буквы).<br />
              3. Нажмите <b>«Сохранить PNG»</b> — контрольный чертёж готов.
            </>
          }
        />

        <Button
          type="default"
          icon={<DownloadOutlined />}
          onClick={handleLoadEtalon}
          loading={loadingEtalon}
          style={{ marginBottom: 12 }}
        >
          Загрузить эталонный чертёж
        </Button>

        {/* PNG preview */}
        {ctrlDataUrl && (
          <div style={{ marginBottom: 12, padding: 8, background: '#fff2f0', border: '1px solid #ffccc7', borderRadius: 6, textAlign: 'center' }}>
            <img src={ctrlDataUrl} alt="контроль"
              style={{ maxWidth: '100%', maxHeight: 70, objectFit: 'contain' }} />
            <div style={{ marginTop: 8 }}>
              <Space size="small">
                <Button size="small" icon={<ScissorOutlined />} onClick={() => setCropCtrlOpen(true)}>Кадрировать</Button>
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => { setCtrlDataUrl(null); setCtrlFile(null); }}>
                  Удалить PNG
                </Button>
              </Space>
            </div>
          </div>
        )}

        {/* GeoGebra */}
        <GeoGebraApplet
          appName="geometry"
          readOnly={false}
          initialBase64={ctrlInitialBase64}
          onApiReady={onCtrlApiReady}
          height={appletHeight}
        />

        <div style={{ marginTop: 10 }}>
          <Space wrap>
            <Button type="primary" icon={<CameraOutlined />} onClick={handleSaveCtrlPng} loading={savingCtrlPng}>
              Сохранить PNG
            </Button>
            <Divider type="vertical" />
            <Upload accept="image/png,image/jpeg,image/webp" beforeUpload={handleUploadCtrl} showUploadList={false}>
              <Button icon={<UploadOutlined />}>Загрузить PNG вручную</Button>
            </Upload>
          </Space>
        </div>

        <CropModal open={cropCtrlOpen} onCancel={() => setCropCtrlOpen(false)}
          onCropped={handleCroppedCtrl} imageUrl={ctrlDataUrl}
          title="Кадрирование (контроль)" emptyMessage="Нет изображения" messageApi={message} />
      </div>
    );

    return (
      <Tabs
        type="card"
        activeKey={drawingSubTab}
        onChange={setDrawingSubTab}
        destroyInactiveTabPane={false}
        items={[
          {
            key: 'prep',
            label: 'Эталон (полный чертёж)',
            forceRender: true,
            children: prepSubTab,
          },
          {
            key: 'ctrl',
            label: 'Опросник (заготовка чертежа)',
            forceRender: true,
            children: ctrlSubTab,
          },
        ]}
      />
    );
  };

  // ── Живой предпросмотр пункта (эталон / с пропусками) ─────────────────────
  const showLivePreview = !isSectionHeader;
  const layoutValue = Form.useWatch('print_layout', { form, preserve: true });
  const hideFormulaValue = Form.useWatch('formula_control_hidden', { form, preserve: true });
  const nameValue = Form.useWatch('name', form);
  const hasGaps = tdfHasGaps(formulationPreview) || tdfHasGaps(notationPreview);
  const previewItem = {
    ...item, id: item?.id || 'draft', type: itemType,
    formulation_md: formulationPreview, short_notation_md: notationPreview,
    formula_control_hidden: hideFormulaValue,
    drawing_md: drawingMd, drawing_control_md: controlMd,
    drawing_image: drawingDataUrl ? 'preview' : '',
    drawing_image_control: ctrlDataUrl ? 'preview' : '',
    _drawingUrl: drawingDataUrl, _controlDrawingUrl: ctrlDataUrl,
    print_layout: layoutValue,
  };
  const livePreview = (
    <div className="tdf-item-grid__preview">
      <div className="tdf-item-preview__bar">
        <Segmented
          size="small"
          value={previewMode}
          onChange={setPreviewMode}
          options={[{ value: 'etalon', label: 'Эталон' }, { value: 'gaps', label: 'С пропусками' }]}
        />
        <Text type="secondary" style={{ fontSize: 12 }}>как на «Листе»</Text>
      </div>
      <div className="tdf-item-preview__sheet">
        {nameValue && <div className="tdf-item-preview__name"><MathText text={nameValue} /></div>}
        <TDFItemBody item={previewItem} view={previewMode} widthMm={100} />
      </div>
      {previewMode === 'gaps' && !isGeoFormula && !hasGaps && (formulationPreview || notationPreview) && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 8 }}
          message="В пункте нет пропусков"
          description="На «Листе с пропусками» он напечатается целиком или местом для записи — как выбрано в настройках листа. Выделите слово и нажмите «Пропуск [[ ]]»."
        />
      )}
    </div>
  );

  // ── Tabs ──────────────────────────────────────────────────────────────────
  const tabItems = [
    {
      key: 'fields',
      label: 'Содержание',
      children: (
        <div className={showLivePreview ? 'tdf-item-grid' : undefined}>
        <div className="tdf-item-grid__form">
          <Form.Item name="is_section_header" valuePropName="checked" label="Тип строки">
            <Switch
              checked={isSectionHeader}
              onChange={setIsSectionHeader}
              checkedChildren="Заголовок раздела"
              unCheckedChildren="Пункт ТДФ"
            />
          </Form.Item>

          {isSectionHeader ? (
            <Form.Item name="section_title" label="Название раздела"
              rules={[{ required: true, message: 'Введите название' }]}>
              <Input placeholder="Например: Признаки параллельности двух прямых" />
            </Form.Item>
          ) : (
            <>
              <Form.Item name="type" label="Тип">
                <Select options={TDF_TYPE_OPTIONS} placeholder="Выберите тип" allowClear
                  onChange={val => setItemType(val)} />
              </Form.Item>
              <Form.Item name="name" label={isGeoFormula ? 'Название формулы' : 'Название / тема'}>
                <Input placeholder={isGeoFormula ? 'Например: Площадь трапеции' : 'Например: Признак 1 (накрест лежащие углы)'} />
              </Form.Item>
              <Form.Item
                name="question_md"
                label="Вопрос для опросника и печатных карточек"
                extra="Необязательно. Вместо названия пункта на бланке можно напечатать конкретный вопрос."
              >
                <Input placeholder="Свой вопрос вместо названия" />
              </Form.Item>
              {isGeoFormula ? (
                <>
                  <Form.Item
                    name="short_notation_md"
                    label="Формула(-ы) (LaTeX, каждая с новой строки)"
                    extra="Если формул несколько — пишите каждую на отдельной строке. В контрольном варианте отобразится отдельный слот «X = ___» для каждой."
                  >
                    <TextArea rows={3}
                      placeholder={'Например (две формулы для трапеции):\n$S = \\dfrac{a+b}{2} \\cdot h$\n$S = m \\cdot h$'}
                      onChange={e => setNotationPreview(e.target.value)} />
                  </Form.Item>
                  <Form.Item name="formula_control_hidden" valuePropName="checked" label="Скрывать формулу в контроле">
                    <Switch checkedChildren="Скрыта" unCheckedChildren="Видна" />
                  </Form.Item>
                </>
              ) : (
                <>
                  <TDFMarkupToolbar inserts={inserts} form={form} field="formulation_md" />
                  <Form.Item
                    name="formulation_md"
                    label="Формулировка"
                    extra="LaTeX: $x^2$. Пропуск для листа — [[слово]] (и внутри формулы). Блоки ```свойства, ```соответствие, ```plot пропуск — кнопками выше."
                  >
                    <LatexField
                      ref={formulationRef}
                      rows={8}
                      placeholder="Полная формулировка теоремы/определения. Поддерживается LaTeX: $x^2$"
                      onTextChange={setFormulationPreview}
                      onCaret={inserts.onCaret('formulation_md')}
                    />
                  </Form.Item>
                  <TDFMarkupToolbar inserts={inserts} form={form} field="short_notation_md" />
                  <Form.Item name="short_notation_md" label="Краткая запись">
                    <LatexField
                      ref={notationRef}
                      rows={3}
                      placeholder="Символьная запись. Например: $\angle 1 = \angle 2 \Rightarrow a \parallel b$"
                      onTextChange={setNotationPreview}
                      onCaret={inserts.onCaret('short_notation_md')}
                    />
                  </Form.Item>
                </>
              )}
            </>
          )}
        </div>
        {showLivePreview && livePreview}
        </div>
      ),
    },
    {
      key: 'drawing',
      label: isGeoFormula ? 'Чертежи' : 'Чертёж',
      disabled: isSectionHeader,
      children: (
        <div>
          <div className="tdf-native-drawings">
            {[
              { field: 'drawing_md', label: 'Эталонный чертёж', ref: drawingRef, update: setDrawingMd },
              { field: 'drawing_control_md', label: 'Заготовка для опросника', ref: controlRef, update: setControlMd },
            ].map(({ field, label, ref, update }) => (
              <div key={field}>
                <h3>{label}</h3>
                <div className="tdf-native-drawings__tools">
                  <FieldInsertToolbar tools={inserts} field={field} items={['planim', 'stereo', 'plot', 'chart', 'numline']} compact />
                </div>
                <Form.Item name={field} label="Чертёж" extra="Создайте рисунок кнопкой редактора. Для правки поставьте курсор внутрь его блока и снова откройте редактор.">
                  <LatexField ref={ref} rows={8} onTextChange={update} onCaret={inserts.onCaret(field)} placeholder="Планиметрия, стереометрия или график" />
                </Form.Item>
                <TdfDrawing item={{ id: 'drawing-preview', drawing_md: field === 'drawing_md' ? drawingMd : controlMd }} widthMm={80} />
              </div>
            ))}
          </div>
          <Popconfirm title="Заменить заготовку копией эталонного чертежа?" disabled={!controlMd.trim()} onConfirm={() => { form.setFieldValue('drawing_control_md', drawingMd); setControlMd(drawingMd); }}>
            <Button disabled={!drawingMd.trim()} onClick={() => { if (!controlMd.trim()) { form.setFieldValue('drawing_control_md', drawingMd); setControlMd(drawingMd); } }}>Скопировать эталон в заготовку</Button>
          </Popconfirm>
          <p className="tdf-workspace-hint">Эталон и заготовка редактируются независимо. В опросник попадает только заготовка.</p>
          <Collapse key={`${item?.id || 'new'}:${open}`} items={[{ key: 'legacy', label: 'Изображения и GeoGebra — существующие чертежи, загрузка и кадрирование', children: renderGeometryFormulaDrawing() }]} />
        </div>
      ),
    },
    {
      key: 'preview',
      label: 'Предпросмотр',
      disabled: isSectionHeader,
      children: (
        <div style={{ overflowX: 'auto' }}>
          <table className="tdf-preview-table">
            <thead><tr>{(isGeoFormula
              ? ['Подготовка (полный чертёж)', 'Формула', 'Контроль (заготовка)']
              : ['Формулировка', 'Чертёж', 'Краткая запись']).map(title => <th key={title}>{title}</th>)}
            </tr></thead>
            <tbody><tr>
              <td>{isGeoFormula ? <TdfDrawing item={previewItem} /> : <TdfText md={formulationPreview} seed={item?.id || ''} />}</td>
              <td>{isGeoFormula ? <TdfText md={notationPreview} seed={item?.id || ''} /> : <TdfDrawing item={previewItem} />}</td>
              <td>{isGeoFormula ? <TdfDrawing item={previewItem} control /> : <TdfText md={notationPreview} seed={item?.id || ''} />}</td>
            </tr></tbody>
          </table>
        </div>
      ),
    },
    {
      key: 'layout',
      label: 'Вёрстка',
      children: (
        <div className="tdf-item-grid">
          <div>
            {!isSectionHeader && <>
              <Form.Item name={['print_layout', 'position']} label="Расположение чертежа на листе">
                <Select options={[{ value: 'right', label: 'Справа от текста' }, { value: 'above', label: 'Над текстом' }, { value: 'below', label: 'Под текстом' }]} />
              </Form.Item>
              <Form.Item name={['print_layout', 'drawingPercent']} label="Ширина чертежа, %" extra="Пусто — общий размер, выбранный для листа.">
                <InputNumber min={20} max={80} step={5} />
              </Form.Item>
            </>}
            <Form.Item name={['print_layout', 'pageBreakBefore']} valuePropName="checked" label="Начинать с новой страницы (лист потоком)">
              <Switch />
            </Form.Item>
            <p className="tdf-workspace-hint">Настройки расположения действуют на листе потоком. Таблица-конспект сохраняет выбранные колонки.</p>
          </div>
          {showLivePreview && livePreview}
        </div>
      ),
    },
  ];

  return (
    <Modal
      title={isEdit
        ? (isSectionHeader ? 'Редактировать раздел' : 'Редактировать пункт ТДФ')
        : (isSectionHeader ? 'Новый раздел' : 'Новый пункт ТДФ')}
      open={open}
      maskClosable={false}
      onCancel={onClose}
      onOk={handleSave}
      confirmLoading={saving}
      okText="Сохранить"
      cancelText="Отмена"
      width="98vw"
      style={{ top: 8, maxWidth: 1600 }}
      styles={{ body: { height: 'calc(100vh - 130px)', overflowY: 'auto', padding: '12px 16px' } }}
    >
      <Form form={form} layout="vertical">
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} style={{ height: '100%' }} />
      </Form>
      {inserts.modals}
    </Modal>
  );
}
