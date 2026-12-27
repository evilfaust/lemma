import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Modal, Form, Input, Button, Space, Popconfirm, Spin, Alert, App, Tooltip, Tag, Collapse } from 'antd';
import { SaveOutlined, DeleteOutlined, ExclamationCircleOutlined, PlusOutlined, ExportOutlined, ReloadOutlined } from '@ant-design/icons';
import TaskEditorPreview, { scoreText } from './task-editor/TaskEditorPreview';
import TaskPicture from './task-editor/TaskPicture';
import TaskProperties, { EXAM_TYPES } from './task-editor/TaskProperties';
import TaskEditorToolbar from './task-editor/TaskEditorToolbar';
import './task-editor/taskEditor.css';
import RefreshFromSdamgiaModal from './RefreshFromSdamgiaModal';
import SimilarTasksPanel from './SimilarTasksPanel';
import TaskBasketButton from './task-basket/TaskBasketButton';
import CropModal from './shared/CropModal';
import LatexField from './shared/LatexField';
import useFieldInserts from '../hooks/useFieldInserts';
import { generateTaskCode } from '../utils/taskCodeGenerator';
import { oldCodesOf } from '../utils/taskCode';
import { topicOptionLabel } from './shared/topicSelect';
import { dataUrlToFile } from '../utils/cropImage';
import { api, aiHeaders } from '../services/pocketbase';
import { useAuth } from '../contexts/AuthContext';
import { useImageUpload } from '../hooks';
import useEditorWindow from '../hooks/useEditorWindow';
import { parseMatchingTask } from '../utils/parseMatchingTask';
import { taskToGeometryRecord } from '../utils/taskToGeometry';
import {
  hasPicture, hasTaskChanges, imagePatch, saveErrorText, taskFormValues, taskPatch, withCreated,
} from '../utils/taskEditor';

const DEFINE_API_BASE = import.meta.env.VITE_DEFINE_API_URL?.replace('/define', '') || 'https://l.oipav.ru';

// URL pdf-service (та же логика, что в TaskImporter): VITE override или
// production-домен через window.location.hostname, fallback на localhost:3001.
const PDF_SERVICE_URL = (() => {
  const envUrl = import.meta.env.VITE_PDF_SERVICE_URL;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    if (window.location.hostname.includes('localhost')) return 'http://localhost:3001';
    // Прод через nginx proxy /pdf на тот же домен
    return `${window.location.protocol}//${window.location.hostname}/pdf`;
  }
  return 'http://localhost:3001';
})();

const NO_IMAGES = { condition: [], solution: [], criteria: [] };
// Одна и та же пустая ссылка на все рендеры: новый [] каждый раз — новый список.
const NONE = [];

const TaskEditModal = ({ task, visible, onClose, onSave, onDelete, editDescription, localOnly = false, allTags = NONE, allSources = NONE, allYears = NONE, allSubtopics = NONE, allTopics = NONE }) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copyingToGeo, setCopyingToGeo] = useState(false);
  const [previewStatement, setPreviewStatement] = useState('');
  const [previewAnswer, setPreviewAnswer] = useState('');
  const [previewSolution, setPreviewSolution] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatingCode, setGeneratingCode] = useState(false);
  // Справочники — из пропсов, плюс созданное прямо в окне. Они обновляются в
  // фоне, поэтому форму от них не заполняем (раньше это сбрасывало правки).
  const [created, setCreated] = useState({ tags: [], topics: [], subtopics: [] });
  const tags = useMemo(() => withCreated(allTags, created.tags), [allTags, created.tags]);
  const topics = useMemo(() => withCreated(allTopics, created.topics), [allTopics, created.topics]);
  const subtopics = useMemo(() => withCreated(allSubtopics, created.subtopics), [allSubtopics, created.subtopics]);
  const addCreated = (kind, record) => setCreated((prev) => ({ ...prev, [kind]: [...prev[kind], record] }));

  // Экзамен: undefined — не выбирали, берём по теме задачи; null — «Все темы».
  const [pickedExamType, setPickedExamType] = useState(undefined);
  const [activeField, setActiveField] = useState('statement_md'); // куда вставляет панель инструментов
  // Все поля, и те, что сейчас не на экране (ссылка на рисунок).
  const formValues = Form.useWatch([], { form, preserve: true });
  const selectedTopicId = formValues?.topic;
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) || null;
  const selectedExamType = pickedExamType !== undefined ? pickedExamType
    : (task && topics.find((topic) => topic.id === task.topic)?.exam_type) || null;

  // Расширенный редактор (CodeMirror) для условия и решения — выбор учителя,
  // запоминается в localStorage. Грузится лениво, только при включении.
  const [codeEditor, setCodeEditor] = useState(() => {
    try { return localStorage.getItem('taskEditor.codeMode') === '1'; } catch { return false; }
  });
  const toggleCodeEditor = useCallback(() => {
    setCodeEditor((prev) => {
      const next = !prev;
      try { localStorage.setItem('taskEditor.codeMode', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const fieldMode = codeEditor ? 'code' : 'plain';

  const img = useImageUpload();
  // Что сделали с рисунком: null — ничего, 'upload' | 'drawing' | 'url' — новый,
  // 'removed' — убрали. Раскрытый инструмент (imageTool) — ещё не правка.
  const [imageChange, setImageChange] = useState(null);
  const [imageTool, setImageTool] = useState(null);
  const [convertingTable, setConvertingTable] = useState(false);
  const statementTextAreaRef = useRef(null);
  const solutionTextAreaRef = useRef(null);
  // Вставка в поля: таблицы, числовая прямая, графики, клетка, стереочертёж,
  // починка корней — общий хук с редактором геометрических задач.
  const inserts = useFieldInserts({
    form,
    fields: {
      statement_md: { ref: statementTextAreaRef, setPreview: setPreviewStatement },
      solution_md: { ref: solutionTextAreaRef, setPreview: setPreviewSolution },
      answer: { setPreview: setPreviewAnswer },
    },
  });

  // Картинки задачи из коллекции task_images, сгруппированы по ролям.
  // Используются для подмены ![image](внешний_url) на локальный в превью.
  const [taskImages, setTaskImages] = useState(NO_IMAGES);
  const imagesOf = useRef(null); // чьи картинки ждём: ответ по прошлой задаче не берём
  const loadTaskImages = (id) => {
    imagesOf.current = id;
    api.getTaskImages(id).catch(() => NO_IMAGES).then((images) => {
      if (imagesOf.current === id) setTaskImages(images);
    });
  };

  // LLM-fix состояние: loading + локальный override critериев (поле не в форме,
  // а в task — после fix храним новую версию здесь, при handleSave передаём в API).
  const [latexFixLoading, setLatexFixLoading] = useState(false);
  const { aiEnabled, canEdit } = useAuth(); // ИИ-тумблер: гейт LLM-кнопок
  const [criteriaOverride, setCriteriaOverride] = useState(null);
  // Окно «Сверить с «Решу»». Оно подставляет выбранное в
  // форму; балл и флаг «⚠ Проверить LaTeX» не в форме — держим их тут, как
  // критерии, и отдаём при сохранении.
  const [refreshModalOpen, setRefreshModalOpen] = useState(false);
  const [refreshCurrent, setRefreshCurrent] = useState(null);
  const [maxScoreOverride, setMaxScoreOverride] = useState(null);
  const [reviewOverride, setReviewOverride] = useState(null);

  // Задача, которой заполнена форма: с ней и сравниваем, есть ли правки.
  const [filled, setFilled] = useState(null);
  const picture = {
    kind: imageChange === 'upload' || imageChange === 'drawing' ? 'file' : imageChange,
    url: formValues?.image_url,
  };
  const extra = { criteria: criteriaOverride, maxScore: maxScoreOverride, review: reviewOverride };
  const dirty = Boolean(visible && filled && formValues)
    && hasTaskChanges(filled.task, { values: formValues, picture, ...extra });
  const [asking, setAsking] = useState(false); // вопрос «Сохранить правки?»
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const footerRef = useRef(null);
  const openingRef = useRef(0); // номер открытия: ответ ИИ по прошлой задаче в эту не пишем

  const requestClose = () => {
    if (savingRef.current) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  const openRefresh = () => {
    const values = form.getFieldsValue();
    setRefreshCurrent({
      statement_md: values.statement_md || '',
      answer: values.answer || '',
      solution_md: values.solution_md || '',
      criteria_md: criteriaOverride ?? task?.criteria_md ?? '',
      max_score: maxScoreOverride ?? task?.max_score ?? null,
    });
    setRefreshModalOpen(true);
  };

  const applyRefresh = (fields, { needsReview, imagesReloaded }) => {
    if ('statement_md' in fields) { form.setFieldValue('statement_md', fields.statement_md); setPreviewStatement(fields.statement_md); }
    if ('solution_md' in fields) { form.setFieldValue('solution_md', fields.solution_md); setPreviewSolution(fields.solution_md); }
    if ('answer' in fields) { form.setFieldValue('answer', fields.answer); setPreviewAnswer(fields.answer); }
    if ('criteria_md' in fields) setCriteriaOverride(fields.criteria_md);
    if ('max_score' in fields) setMaxScoreOverride(fields.max_score);
    if (needsReview != null) setReviewOverride(needsReview);
    if (imagesReloaded && task?.id) loadTaskImages(task.id);
    const n = Object.keys(fields).length;
    if (n) message.success(`С «Решу» подставлено полей: ${n}. Проверьте и сохраните задачу.`);
    else if (imagesReloaded) message.success('Картинки перезагружены');
  };

  /**
   * Прогнать текущие statement/solution/criteria через /latex-fix и
   * автоматически подставить результат в форму. Сохранение делает учитель
   * обычной кнопкой Save — это даёт ему возможность вручную доправить или
   * откатить.
   */
  const handleLatexFix = async () => {
    setLatexFixLoading(true);
    const opening = openingRef.current;
    try {
      const values = form.getFieldsValue();
      const fields = [
        ['statement_md', values.statement_md, (v) => { form.setFieldValue('statement_md', v); setPreviewStatement(v); }],
        ['solution_md',  values.solution_md,  (v) => { form.setFieldValue('solution_md', v);  setPreviewSolution(v); }],
        ['criteria_md',  criteriaOverride ?? task?.criteria_md, (v) => setCriteriaOverride(v)],
      ];
      let changedCount = 0;
      let busyCount = 0;
      for (const [field, text, setter] of fields) {
        if (!text || !String(text).trim()) continue;
        const role = field.replace('_md', '');
        const resp = await fetch(`${PDF_SERVICE_URL}/latex-fix`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...aiHeaders() },
          body: JSON.stringify({ text, role }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(`${field}: ${err.error || resp.status}`);
        }
        const data = await resp.json();
        if (openingRef.current !== opening) return;
        if (data.text && data.text !== text) {
          // Поле правили, пока ИИ отвечал, — набранное важнее его ответа.
          if (field !== 'criteria_md' && form.getFieldValue(field) !== text) { busyCount++; continue; }
          setter(data.text);
          changedCount++;
        }
      }
      if (busyCount) {
        message.warning('Текст изменили, пока ИИ отвечал: ваши правки оставлены. Запустите ещё раз.');
      } else if (changedCount === 0) {
        message.info('ИИ не нашёл, что исправить');
      } else {
        message.success(`ИИ исправил полей: ${changedCount}. Проверьте и сохраните задачу.`);
      }
    } catch (e) {
      if (openingRef.current === opening) message.error(`Не получилось исправить LaTeX: ${e.message}`);
    } finally {
      setLatexFixLoading(false);
    }
  };

  const isCreateMode = !task;

  // Функция генерации кода задачи
  const handleGenerateCode = async (topicId) => {
    if (!topicId) return;
    setGeneratingCode(true);
    try {
      const topic = (Array.isArray(topics) ? topics : []).find(t => t.id === topicId) || null;
      const code = await generateTaskCode(topicId, topic);
      setGeneratedCode(code);
    } catch (error) {
      console.error('[TaskEditModal] Error generating code:', error);
      message.error(`Ошибка при генерации кода: ${error.message}`);
    } finally {
      setGeneratingCode(false);
    }
  };

  // Форма заполняется при открытии и смене задачи. Та же задача пришла заново
  // (список перечитали в фоне) — обновляем, только если правок нет.
  useEffect(() => {
    if (!visible) {
      openingRef.current += 1;
      setFilled(null);
      setAsking(false);
      return;
    }
    if (dirty && filled.task?.id === task?.id) return;
    const next = taskFormValues(task);
    if (!task) form.resetFields();
    form.setFieldsValue(next);
    setPreviewStatement(next.statement_md);
    setPreviewAnswer(next.answer);
    setPreviewSolution(next.solution_md);
    img.resetImage();
    setImageChange(null);
    setImageTool(null);
    setCriteriaOverride(null);
    setMaxScoreOverride(null);
    setReviewOverride(null);
    setSaveError('');
    if (!filled || filled.task?.id !== task?.id) {
      openingRef.current += 1;
      inserts.resetCarets();
      setPickedExamType(undefined);
      setActiveField('statement_md');
      setGeneratedCode('');
      setTaskImages(NO_IMAGES);
      // Картинки task_images — для подмены адресов в предпросмотре.
      if (task) loadTaskImages(task.id);
      else imagesOf.current = null;
    }
    setFilled({ task });
  }, [task, visible]);

  const handleTopicChange = (topicId) => {
    form.setFieldValue('subtopic', undefined);
    if (isCreateMode) handleGenerateCode(topicId);
  };

  /** true — сохранено (окно закрылось). Сбой виден в окне, правки остаются. */
  const handleSave = async () => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setLoading(true);
    setSaveError('');
    try {
      // У снимка домашнего теста параметров на экране нет — проверять нечего.
      await form.validateFields(localOnly ? ['statement_md'] : undefined);
      const file = imageChange === 'drawing' ? dataUrlToFile(img.drawingImageDataUrl) : img.uploadedFile;
      // Код присваивает сервер (хук task_codes.pb.js, v3.9.397): новая задача
      // уходит без кода, при смене темы код меняется там же.
      await onSave(task ? task.id : null, taskPatch(task, {
        values: form.getFieldsValue(true), picture: { ...picture, file }, ...extra,
      }));
      onClose();
      return true;
    } catch (error) {
      if (error?.errorFields) {
        form.scrollToField(error.errorFields[0]?.name, { block: 'center' });
        setSaveError('Заполните отмеченные поля.');
      } else {
        console.error('Error saving task:', error);
        setSaveError(`${saveErrorText(error)} Правки остались в окне, попробуйте ещё раз.`);
      }
      return false;
    } finally {
      savingRef.current = false;
      setLoading(false);
    }
  };

  const saveAndClose = async () => {
    await handleSave();
    setAsking(false);
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    try {
      setDeleting(true);
      // false — задачу не удалили (решали ученики, передумали): окно остаётся.
      if (await onDelete(task.id) === false) return;
      message.success('Задача удалена');
      onClose();
    } catch (error) {
      console.error('Error deleting task:', error);
      message.error('Ошибка при удалении задачи');
    } finally {
      setDeleting(false);
    }
  };

  // Вспомогательная: достаёт выделенный текст условия (или весь)
  const getSourceText = useCallback(() => {
    const el = statementTextAreaRef.current?.resizableTextArea?.textArea;
    const fullValue = form.getFieldValue('statement_md') || '';
    // В режиме «Код» textarea нет — выделение сообщает сам редактор.
    const caret = el ? null : inserts.fieldCaret('statement_md');
    const selStart = el?.selectionStart ?? caret?.start ?? 0;
    const selEnd = el?.selectionEnd ?? caret?.end ?? 0;
    const hasSelection = selStart !== selEnd;
    return {
      fullValue,
      selStart,
      selEnd,
      hasSelection,
      sourceText: hasSelection ? fullValue.slice(selStart, selEnd) : fullValue,
    };
  }, [form, inserts.fieldCaret]);

  // Применяет результат конвертации в поле
  const applyConversionResult = useCallback((result, { fullValue, selStart, selEnd, hasSelection }) => {
    const newValue = hasSelection
      ? fullValue.slice(0, selStart) + result + fullValue.slice(selEnd)
      : result;
    form.setFieldValue('statement_md', newValue);
    setPreviewStatement(newValue);
  }, [form]);

  // Кнопка 1: эвристика
  const handleConvertHeuristic = useCallback(() => {
    const ctx = getSourceText();
    if (!ctx.sourceText.trim()) return;
    const result = parseMatchingTask(ctx.sourceText);
    if (result) {
      applyConversionResult(result, ctx);
      message.success('Таблица построена');
    } else {
      message.warning('Не удалось распознать структуру — попробуйте «Починить → Таблица с ИИ»');
    }
  }, [getSourceText, applyConversionResult, message]);

  // Кнопка 2: LLM
  const handleConvertAI = useCallback(async () => {
    const ctx = getSourceText();
    if (!ctx.sourceText.trim()) return;
    const opening = openingRef.current;
    setConvertingTable(true);
    try {
      const resp = await fetch(`${DEFINE_API_BASE}/parse-matching`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...aiHeaders() },
        body: JSON.stringify({ text: ctx.sourceText }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const result = data.markdown || '';
      if (openingRef.current !== opening) return;
      if ((form.getFieldValue('statement_md') || '') !== ctx.fullValue) {
        message.warning('Условие изменили, пока ИИ отвечал: ваши правки оставлены. Запустите ещё раз.');
        return;
      }
      if (!result) {
        message.warning('ИИ не смог распознать структуру задачи.');
        return;
      }
      applyConversionResult(result, ctx);
      message.success('Таблица построена с ИИ');
    } catch {
      message.error('Ошибка при обращении к ИИ. Проверьте подключение.');
    } finally {
      setConvertingTable(false);
    }
  }, [form, getSourceText, applyConversionResult, message]);

  const handleCopyToGeometry = async () => {
    setCopyingToGeo(true);
    try {
      const values = form.getFieldsValue();
      // Свежие значения формы поверх записи: копируется то, что видит учитель.
      const merged = {
        ...task,
        statement_md: values.statement_md || task.statement_md || '',
        solution_md: values.solution_md || task.solution_md || '',
        answer: values.answer || task.answer || '',
        source: values.source ?? task.source,
        difficulty: values.difficulty || task.difficulty,
        year: values.year || task.year,
      };

      // Следующий свободный GEO-код (раньше — «число задач + 1»: грузило весь
      // банк МЦНМО и давало код, которого нет в нумерации своих задач)
      const code = await api.getNextGeometryCode();
      if (!code) throw new Error('Не удалось получить код геометрической задачи');

      const grouped = await api.getTaskImages(task.id);
      const { record, drawingUrl } = taskToGeometryRecord(merged, {
        code,
        note: `*Аналогична задаче ${task.code}.*`,
        topicTitle: task.expand?.topic?.title || '',
        legacyImageUrl: api.getTaskImageUrl(task),
        images: Object.values(grouped).flat(),
        imageUrlOf: (rec) => api.getTaskImageRecordUrl(rec),
      });

      // Копируем чертёж задачи, если он есть
      if (drawingUrl) {
        try {
          const resp = await fetch(drawingUrl);
          const blob = await resp.blob();
          const ext = blob.type.includes('png') ? 'png' : 'jpg';
          record.geogebra_image_base64 = new File([blob], `${code}.${ext}`, { type: blob.type });
          record.drawing_view = 'image';
        } catch {
          message.warning('Не удалось скопировать изображение — задача создана без чертежа');
        }
      }

      const created = await api.createGeometryTask(record);
      message.success(`Задача скопирована в геометрию как ${created.code}`);
    } catch (error) {
      console.error('Error copying to geometry:', error);
      message.error('Ошибка при копировании в геометрию');
    } finally {
      setCopyingToGeo(false);
    }
  };

  const handleCropped = (croppedDataUrl) => {
    img.setUploadPreviewUrl(croppedDataUrl);
    img.setUploadedFile(dataUrlToFile(croppedDataUrl, img.uploadedFile?.name || 'image.png'));
    img.setCropModalOpen(false);
  };

  useEditorWindow({ open: visible, dirty, anchor: footerRef, onClose: requestClose, onSave: handleSave });

  /** Последнее действие с рисунком отменяет предыдущие; null — вернуть как было. */
  const changeImage = (kind) => {
    setImageChange(kind);
    if (kind !== 'upload') { img.setUploadedFile(null); img.setUploadPreviewUrl(''); }
    if (kind !== 'drawing') img.setDrawingImageDataUrl(null);
    if (kind !== 'url') form.setFieldValue('image_url', kind === 'removed' ? '' : task?.image_url || '');
  };
  const imageChanged = Object.keys(imagePatch(task, picture)).length > 0;
  const attachedImageUrl = imageChange === 'upload' ? img.uploadPreviewUrl
    : imageChange === 'drawing' ? img.drawingImageDataUrl
    : imageChange === 'removed' ? ''
    : api.getTaskImageUrl(task && { ...task, image_url: imageChange === 'url' ? formValues?.image_url?.trim() : task.image_url })
      || (!task && formValues?.image_url) || '';

  const pickFile = (file) => {
    changeImage('upload');
    img.setUploadedFile(file);
    const reader = new FileReader();
    reader.onload = (e) => img.setUploadPreviewUrl(e.target.result);
    reader.readAsDataURL(file);
  };
  const pictureName = imageChange === 'upload' ? img.uploadedFile?.name
    : imageChange === 'drawing' ? 'чертёж из GeoGebra'
    : imageChange === 'url' || !task?.image ? 'по ссылке' : 'прикреплён';

  const criteria = criteriaOverride ?? task?.criteria_md;
  const maxScore = maxScoreOverride ?? task?.max_score;
  const exam = EXAM_TYPES.find((item) => item.value === selectedExamType);

  // «Починить» — всё, что правит уже набранный текст.
  const repairs = [
    {
      key: 'roots', label: 'Битые корни', hint: 'Условие, ответ и решение. Мгновенно, без сети',
      onClick: () => inserts.fixRootsIn(['statement_md', 'answer', 'solution_md'], 'условие, ответ, решение'),
    },
    {
      key: 'table', label: 'Текст в таблицу', hint: 'Выделенное в условии или всё условие. Мгновенно, без сети',
      onClick: handleConvertHeuristic,
    },
    aiEnabled && {
      key: 'table-ai', label: 'Таблица с ИИ', hint: 'Если обычный способ не распознал таблицу', onClick: handleConvertAI,
    },
    aiEnabled && !isCreateMode && {
      key: 'latex-ai', label: 'Исправить LaTeX с ИИ', hint: 'Условие, решение и критерии', onClick: handleLatexFix,
    },
  ].filter(Boolean);

  const fieldProps = (name) => ({
    className: `task-editor-field${activeField === name ? ' is-active' : ''}`,
    onFocusCapture: () => setActiveField(name),
  });

  return (
    <>
    <Modal
      className="task-edit-modal"
      title={
        <div className="task-editor-head">
          <span>{isCreateMode ? 'Новая задача' : `Задача ${task?.code || ''}`}</span>
          {isCreateMode && generatedCode && <span className="task-editor-muted">код будет ≈ {generatedCode}</span>}
          {isCreateMode && generatingCode && <Spin size="small" />}
          {!isCreateMode && oldCodesOf(task).length > 0 && (
            <Tooltip title="Прежние коды задачи — по ним её находит поиск (старые распечатки)">
              <span className="task-editor-muted">прежде {oldCodesOf(task).join(', ')}</span>
            </Tooltip>
          )}
          {task?.exam_part === 2 && <Tag color="purple">Часть 2{maxScore ? ` · ${scoreText(maxScore)}` : ''}</Tag>}
          {(reviewOverride ?? task?.latex_needs_review) && <Tag color="warning">Проверить LaTeX</Tag>}
          {task?.sdamgia_url && (
            <span className="task-editor-head-actions">
              <Button type="link" size="small" icon={<ExportOutlined />} href={task.sdamgia_url} target="_blank" rel="noopener noreferrer">
                Решу ЕГЭ, id {task.sdamgia_id}
              </Button>
              {!localOnly && (
                <Button size="small" icon={<ReloadOutlined />} onClick={openRefresh}
                  title="Скачать задачу с «Решу ЕГЭ» заново, сравнить с формой и подставить выбранное">
                  Сверить с «Решу»
                </Button>
              )}
            </span>
          )}
        </div>
      }
      open={visible}
      onCancel={requestClose}
      keyboard={false}
      width="100vw"
      style={{ top: 0, paddingBottom: 0, maxWidth: '100vw', margin: 0 }}
      styles={{ content: { borderRadius: 0 } }}
      footer={
        <div className="task-editor-footer" ref={footerRef}>
          {saveError && <Alert className="task-editor-save-error" type="error" showIcon message="Не сохранено" description={saveError} />}
          {!localOnly && !isCreateMode ? (
            <Space wrap>
              {canEdit && visible && <TaskBasketButton task={task} />}
              <Tooltip title="Скопировать задачу в базу геометрических задач">
                <Button icon={<ExportOutlined />} loading={copyingToGeo} onClick={handleCopyToGeometry}>
                  В геометрию
                </Button>
              </Tooltip>
              {onDelete && (
                <Popconfirm
                  title="Удаление задачи"
                  description={`Вы уверены, что хотите удалить задачу ${task?.code}?`}
                  onConfirm={handleDelete}
                  okText="Удалить"
                  cancelText="Отмена"
                  okButtonProps={{ danger: true }}
                  icon={<ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />}
                >
                  <Button type="text" danger icon={<DeleteOutlined />} loading={deleting}>Удалить</Button>
                </Popconfirm>
              )}
            </Space>
          ) : <div />}
          <Space wrap>
            {dirty && !saveError ? <span className="task-editor-unsaved">Есть несохранённые правки</span>
              : !isCreateMode && !localOnly && !saveError && (
                <span className="task-editor-muted">Правка дойдёт до всех работ с этой задачей</span>
              )}
            <Button onClick={requestClose} disabled={loading}>Отмена</Button>
            <Button type="primary" icon={isCreateMode ? <PlusOutlined /> : <SaveOutlined />} loading={loading}
              onClick={handleSave} title="Ctrl+S, на Mac ⌘S">
              {isCreateMode ? 'Создать' : 'Сохранить'}
            </Button>
          </Space>
        </div>
      }
    >
      {!isCreateMode && (localOnly || editDescription) && (
        <Alert
          className="task-editor-warning"
          type="warning"
          showIcon
          message={localOnly ? 'Изменения сохранятся только в черновике домашнего теста.' : 'Правка дойдёт до всех работ с этой задачей.'}
          description={editDescription}
        />
      )}
      <Form form={form} layout="vertical" className="task-editor-form">
        {localOnly ? (
          <div className="task-props">
            {exam && <Tag>{exam.label}</Tag>}
            {selectedTopic && <Tag>{topicOptionLabel(selectedTopic)}</Tag>}
            {subtopics.filter((item) => [task?.subtopic].flat().includes(item.id)).map((item) => <Tag key={item.id}>{item.name}</Tag>)}
            {task?.difficulty && <Tag>Сложность {task.difficulty}</Tag>}
          </div>
        ) : (
          <TaskProperties
            form={form} topics={topics} subtopics={subtopics} tags={tags} sources={allSources} years={allYears}
            examType={selectedExamType} onExamType={setPickedExamType} onTopic={handleTopicChange} onCreated={addCreated}
          />
        )}
        <div className="task-editor-columns">
          <section className="task-editor-content" aria-label="Редактирование содержимого">
            <TaskEditorToolbar
              tools={inserts} field={activeField} onField={setActiveField}
              repairs={repairs} repairing={latexFixLoading || convertingTable}
              mode={fieldMode} onMode={toggleCodeEditor}
            />
            <div className="task-editor-fields">
              <div {...fieldProps('statement_md')}>
                <Form.Item name="statement_md" label="Условие"
                  rules={[{ required: isCreateMode, message: 'Введите текст задания' }]}>
                  <LatexField
                    ref={statementTextAreaRef}
                    mode={fieldMode}
                    rows={4}
                    grow
                    placeholder="Введите текст задания..."
                    onTextChange={setPreviewStatement}
                    onCaret={inserts.onCaret('statement_md')}
                    onImageFiles={inserts.onImageFiles('statement_md')}
                  />
                </Form.Item>
              </div>

              <TaskPicture
                url={attachedImageUrl} name={pictureName} change={imageChange} changed={imageChanged} had={hasPicture(task)}
                tool={imageTool} onTool={setImageTool} onChange={changeImage} onFile={pickFile}
                onCrop={img.uploadPreviewUrl ? () => img.setCropModalOpen(true) : null}
                drawing={img.drawingImageDataUrl}
                onDrawing={(data) => { changeImage(data ? 'drawing' : null); img.setDrawingImageDataUrl(data); }}
              />

              <Form.Item name="answer" label="Ответ">
                <Input placeholder="Введите ответ..." onChange={(e) => setPreviewAnswer(e.target.value)} />
              </Form.Item>

              <div {...fieldProps('solution_md')}>
                <Form.Item name="solution_md" label="Решение">
                  <LatexField
                    ref={solutionTextAreaRef}
                    mode={fieldMode}
                    rows={5}
                    grow
                    placeholder="Введите решение задачи..."
                    onTextChange={setPreviewSolution}
                    onCaret={inserts.onCaret('solution_md')}
                    onImageFiles={inserts.onImageFiles('solution_md')}
                  />
                </Form.Item>
              </div>

              {/* Похожие задачи (sqlite-vec) — только для сохранённых задач */}
              {!isCreateMode && task?.id && (
                <Collapse
                  ghost
                  items={[{
                    key: 'similar',
                    label: 'Похожие задачи',
                    children: visible && <SimilarTasksPanel key={task.id} taskId={task.id} allowBasket={canEdit && !task.isDraft} />,
                  }]}
                />
              )}
            </div>
          </section>
          <TaskEditorPreview
            code={task?.code || generatedCode}
            statement={previewStatement}
            answer={previewAnswer}
            solution={previewSolution}
            criteria={criteria}
            maxScore={maxScore}
            part2={task?.exam_part === 2}
            imageUrl={attachedImageUrl}
            images={taskImages}
          />
        </div>
      </Form>

      <CropModal
        open={img.cropModalOpen}
        onCancel={() => img.setCropModalOpen(false)}
        onCropped={handleCropped}
        imageUrl={img.uploadPreviewUrl}
        title="Обрезка изображения"
        messageApi={message}
      />
    </Modal>

    {/* Окно «Сверить с «Решу»» — вне основного Modal чтобы избежать
        конфликтов z-index и focus-trap. */}
    {task && task.sdamgia_url && (
      <RefreshFromSdamgiaModal
        task={task}
        current={refreshCurrent}
        images={taskImages}
        open={refreshModalOpen}
        onClose={() => setRefreshModalOpen(false)}
        onApply={applyRefresh}
      />
    )}

    <Modal
      open={asking}
      title={task ? 'Сохранить правки в задаче?' : 'Сохранить новую задачу?'}
      onCancel={() => setAsking(false)}
      width={460}
      footer={[
        <Button key="stay" onClick={() => setAsking(false)} disabled={loading}>Продолжить правку</Button>,
        <Button key="drop" danger onClick={onClose} disabled={loading}>Не сохранять</Button>,
        <Button key="save" type="primary" autoFocus onClick={saveAndClose} loading={loading}>Сохранить</Button>,
      ]}
    >
      Без сохранения они пропадут.
    </Modal>

    {/* Конструкторы чертежей — вне основного Modal (focus-trap). */}
    {inserts.modals}
    </>
  );
};

export default TaskEditModal;
