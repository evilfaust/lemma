import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Modal, Form, Select, Input, InputNumber, Button, Space, Popconfirm, Spin, Divider, Alert, Segmented, Upload, App, Tooltip, Tag, Collapse, Row, Col } from 'antd';
import { EditOutlined, SaveOutlined, DeleteOutlined, ExclamationCircleOutlined, PlusOutlined, LinkOutlined, HighlightOutlined, UploadOutlined, ScissorOutlined, CloseCircleOutlined, ExportOutlined, TableOutlined, ReloadOutlined, ClearOutlined, SettingOutlined, ThunderboltOutlined, ToolOutlined } from '@ant-design/icons';
import TaskStatementRenderer from './TaskStatementRenderer';
import TaskEditorPreview from './task-editor/TaskEditorPreview';
import TaskEditorToolbar from './task-editor/TaskEditorToolbar';
import './task-editor/taskEditor.css';
import RefreshFromSdamgiaModal from './RefreshFromSdamgiaModal';
import SimilarTasksPanel from './SimilarTasksPanel';
import TaskBasketButton from './task-basket/TaskBasketButton';
import GeoGebraDrawingPanel from './GeoGebraDrawingPanel';
import CropModal from './shared/CropModal';
import LatexField from './shared/LatexField';
import useFieldInserts from '../hooks/useFieldInserts';
import { generateTaskCode } from '../utils/taskCodeGenerator';
import { oldCodesOf } from '../utils/taskCode';
import { TOPIC_SELECT, topicOptionLabel } from './shared/topicSelect';
import { dataUrlToFile } from '../utils/cropImage';
import { api, aiHeaders } from '../services/pocketbase';
import { useAuth } from '../contexts/AuthContext';
import { useImageUpload } from '../hooks';
import useEditorWindow from '../hooks/useEditorWindow';
import { parseMatchingTask } from '../utils/parseMatchingTask';
import { taskToGeometryRecord } from '../utils/taskToGeometry';
import {
  hasPicture, hasTaskChanges, imagePatch, pickSource, saveErrorText, taskFormValues, taskPatch, withCreated,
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

const { Option } = Select;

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
  const [creatingTag, setCreatingTag] = useState(false);
  // Справочники — из пропсов, плюс созданное прямо в окне. Они обновляются в
  // фоне, поэтому форму от них не заполняем (раньше это сбрасывало правки).
  const [created, setCreated] = useState({ tags: [], topics: [], subtopics: [] });
  const tags = useMemo(() => withCreated(allTags, created.tags), [allTags, created.tags]);
  const topics = useMemo(() => withCreated(allTopics, created.topics), [allTopics, created.topics]);
  const subtopics = useMemo(() => withCreated(allSubtopics, created.subtopics), [allSubtopics, created.subtopics]);
  const addCreated = (kind, record) => setCreated((prev) => ({ ...prev, [kind]: [...prev[kind], record] }));
  const [creatingTopic, setCreatingTopic] = useState(false);
  const [creatingSubtopic, setCreatingSubtopic] = useState(false);
  const [newTopicNumber, setNewTopicNumber] = useState(null);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newSubtopicName, setNewSubtopicName] = useState('');

  // Контекст: undefined — не выбирали, берём по теме задачи; null — «Все темы».
  const [pickedExamType, setPickedExamType] = useState(undefined);
  const [parametersOpen, setParametersOpen] = useState(false);
  // Все поля, и те, что сейчас не на экране (ссылка на рисунок).
  const formValues = Form.useWatch([], { form, preserve: true });
  const selectedTopicId = formValues?.topic;
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) || null;
  const filteredSubtopics = subtopics.filter((item) => item.topic === selectedTopicId);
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

  const img = useImageUpload('url');
  // Что сделали с рисунком: null — ничего, 'upload' | 'drawing' | 'url' — новый,
  // 'removed' — убрали. Вкладка (img.imageSource) — только выбор инструмента.
  const [imageChange, setImageChange] = useState(null);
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
  // Модал «Перепарсить с Решу ЕГЭ» (Уровень 2). Он подставляет выбранное в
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
        message.info('LLM не нашёл что исправить — поля уже корректны');
      } else {
        message.success(`Поля обновлены (${changedCount}). Не забудь «Сохранить».`);
      }
    } catch (e) {
      if (openingRef.current === opening) message.error(`Ошибка LLM-fix: ${e.message}`);
    } finally {
      setLatexFixLoading(false);
    }
  };

  const isCreateMode = !task;

  const EXAM_TYPE_OPTIONS = [
    { value: 'ege_base',    label: 'ЕГЭ базовый' },
    { value: 'ege_profile', label: 'ЕГЭ профильный' },
    { value: 'oge',         label: 'ОГЭ (9 кл.)' },
    { value: 'mordkovich',  label: 'Мордкович' },
    { value: 'oral',        label: 'Устный счёт' },
    { value: 'vpr',         label: 'ВПР' },
    { value: 'trig',        label: 'Тригонометрия' },
    { value: 'other',       label: 'Прочее' },
  ];

  const filteredTopicsList = useMemo(() => {
    if (!selectedExamType) return topics;
    return topics.filter(t => t.exam_type === selectedExamType);
  }, [topics, selectedExamType]);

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

  const normalizeTitle = (value) => (value || '').trim().toLowerCase();

  const handleCreateTag = async (newTagTitle) => {
    if (!newTagTitle?.trim()) return;
    const trimmedTitle = newTagTitle.trim();
    const existingTag = tags.find(t => t.title.toLowerCase() === trimmedTitle.toLowerCase());
    if (existingTag) {
      message.warning(`Тег "${trimmedTitle}" уже существует`);
      return existingTag.id;
    }
    setCreatingTag(true);
    try {
      const colors = ['#f50', '#2db7f5', '#87d068', '#108ee9', '#faad14', '#722ed1', '#eb2f96', '#52c41a'];
      const randomColor = colors[Math.floor(Math.random() * colors.length)];
      const newTag = await api.createTag({ title: trimmedTitle, color: randomColor });
      addCreated('tags', newTag);
      message.success(`Тег "${trimmedTitle}" создан`);
      return newTag.id;
    } catch (error) {
      console.error('Error creating tag:', error);
      message.error('Ошибка при создании тега');
      return null;
    } finally {
      setCreatingTag(false);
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
    if (task?.image && !task.image_url) img.setImageSource('upload');
    setImageChange(null);
    setCriteriaOverride(null);
    setMaxScoreOverride(null);
    setReviewOverride(null);
    setSaveError('');
    if (!filled || filled.task?.id !== task?.id) {
      openingRef.current += 1;
      inserts.resetCarets();
      setPickedExamType(undefined);
      setParametersOpen(!task);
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

  const handleCreateTopic = async () => {
    const trimmedTitle = (newTopicTitle || '').trim();
    if (!trimmedTitle) { message.warning('Введите название темы'); return; }

    const isEgeType = selectedExamType === 'ege_base' || selectedExamType === 'ege_profile';
    if (isEgeType && (newTopicNumber == null || newTopicNumber === '')) {
      message.warning('Укажите номер ЕГЭ'); return;
    }

    if (newTopicNumber != null && newTopicNumber !== '') {
      const existingByNumber = topics.find(t => String(t.ege_number) === String(newTopicNumber));
      if (existingByNumber) {
        message.warning(`Тема с номером ${newTopicNumber} уже существует`);
        form.setFieldValue('topic', existingByNumber.id);
        handleTopicChange(existingByNumber.id);
        return;
      }
    }
    const existingByTitle = topics.find(t => normalizeTitle(t.title) === normalizeTitle(trimmedTitle));
    if (existingByTitle) {
      message.warning(`Тема "${trimmedTitle}" уже существует`);
      form.setFieldValue('topic', existingByTitle.id);
      handleTopicChange(existingByTitle.id);
      return;
    }

    setCreatingTopic(true);
    try {
      const topicPayload = { title: trimmedTitle };
      if (newTopicNumber != null && newTopicNumber !== '') {
        topicPayload.ege_number = Number(newTopicNumber);
        topicPayload.order = Number(newTopicNumber);
      }
      if (selectedExamType) topicPayload.exam_type = selectedExamType;
      const newTopic = await api.createTopic(topicPayload);
      addCreated('topics', newTopic);
      message.success(`Тема "${trimmedTitle}" создана`);
      setNewTopicTitle('');
      setNewTopicNumber(null);
      form.setFieldValue('topic', newTopic.id);
      handleTopicChange(newTopic.id);
    } catch (error) {
      console.error('Error creating topic:', error);
      message.error('Ошибка при создании темы');
    } finally {
      setCreatingTopic(false);
    }
  };

  const handleCreateSubtopic = async () => {
    const topicId = form.getFieldValue('topic');
    if (!topicId) { message.warning('Сначала выберите тему'); return; }
    const trimmedName = (newSubtopicName || '').trim();
    if (!trimmedName) { message.warning('Введите название подтемы'); return; }

    const existing = subtopics.find(st => st.topic === topicId && normalizeTitle(st.name) === normalizeTitle(trimmedName));
    if (existing) {
      message.warning(`Подтема "${trimmedName}" уже существует`);
      form.setFieldValue('subtopic', existing.id);
      return;
    }

    setCreatingSubtopic(true);
    try {
      const newSubtopic = await api.createSubtopic({ name: trimmedName, topic: topicId });
      addCreated('subtopics', newSubtopic);
      message.success(`Подтема "${trimmedName}" создана`);
      setNewSubtopicName('');
      form.setFieldValue('subtopic', newSubtopic.id);
    } catch (error) {
      console.error('Error creating subtopic:', error);
      message.error('Ошибка при создании подтемы');
    } finally {
      setCreatingSubtopic(false);
    }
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
        // Поля параметров остаются в форме, даже когда панель свёрнута.
        // При ошибке раскрываем её, чтобы обязательные поля были доступны.
        if (error.errorFields.some(({ name }) => ['topic', 'difficulty'].includes(name[0]))) setParametersOpen(true);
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
      message.warning('Не удалось распознать структуру — попробуйте кнопку «AI»');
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
        message.warning('AI не смог распознать структуру задачи.');
        return;
      }
      applyConversionResult(result, ctx);
      message.success('Таблица построена через AI');
    } catch {
      message.error('Ошибка при обращении к AI. Проверьте подключение.');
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

  return (
    <>
    <Modal
      className="task-edit-modal"
      title={
        <Space wrap>
          {isCreateMode ? <PlusOutlined /> : <EditOutlined />}
          <span>
            {isCreateMode
              ? `Создание новой задачи${generatedCode ? ` — будет ≈ ${generatedCode}` : ''}`
              : `Редактирование задачи ${task?.code}`
            }
          </span>
          {isCreateMode && generatingCode && <Spin size="small" />}
          {!isCreateMode && oldCodesOf(task).length > 0 && (
            <Tooltip title="Прежние коды задачи — по ним её находит поиск (старые распечатки)">
              <Tag>прежде: {oldCodesOf(task).join(', ')}</Tag>
            </Tooltip>
          )}
          {/* Бейджи и ссылки для задач из «Решу ЕГЭ» (часть 2) */}
          {task?.exam_part === 2 && <Tag color="purple">Часть 2</Tag>}
          {(maxScoreOverride ?? task?.max_score) != null && <Tag color="gold">{maxScoreOverride ?? task.max_score} б.</Tag>}
          {(reviewOverride ?? task?.latex_needs_review) && <Tag color="warning">⚠ Проверить LaTeX</Tag>}
          {task?.sdamgia_url && (
            <Button
              type="link"
              size="small"
              icon={<ExportOutlined />}
              href={task.sdamgia_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Решу ЕГЭ (id {task.sdamgia_id})
            </Button>
          )}
          {/* Кнопка LLM-fix LaTeX — для уже сохранённых задач.
              Берёт текущее из формы, прогоняет через /latex-fix, подставляет
              результат в форму. Учитель сохраняет обычной кнопкой Save. */}
          {!isCreateMode && aiEnabled && (
            <Button
              size="small"
              type="default"
              icon={<ToolOutlined />}
              loading={latexFixLoading}
              onClick={handleLatexFix}
              title="Прогнать текст задачи через LLM, чтобы починить разметку LaTeX"
            >
              Исправить LaTeX
            </Button>
          )}
          {!localOnly && !isCreateMode && task?.sdamgia_url && (
            <Button
              size="small"
              type="default"
              icon={<ReloadOutlined />}
              onClick={openRefresh}
              title="Скачать задачу с «Решу ЕГЭ» заново, сравнить с формой и подставить выбранное"
            >
              Перепарсить с Решу ЕГЭ
            </Button>
          )}
        </Space>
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
                  <Button danger icon={<DeleteOutlined />} loading={deleting}>Удалить</Button>
                </Popconfirm>
              )}
              <Tooltip title="Скопировать задачу в базу геометрических задач">
                <Button icon={<ExportOutlined />} loading={copyingToGeo} onClick={handleCopyToGeometry}>
                  В геометрию
                </Button>
              </Tooltip>
            </Space>
          ) : <div />}
          <Space>
            {dirty && !saveError && <span className="task-editor-unsaved">Есть несохранённые правки</span>}
            <Button onClick={requestClose} disabled={loading}>Отмена</Button>
            <Button type="primary" icon={isCreateMode ? <PlusOutlined /> : <SaveOutlined />} loading={loading}
              onClick={handleSave} title="Ctrl+S, на Mac ⌘S">
              {isCreateMode ? 'Создать' : 'Сохранить'}
            </Button>
          </Space>
        </div>
      }
    >
      {!isCreateMode && (
        <Alert
          className="task-editor-warning"
          type="warning"
          showIcon
          message={localOnly ? "Изменения сохранятся только в черновике домашнего теста." : "Изменения будут применены ко всем работам, где используется эта задача."}
          description={editDescription}
        />
      )}
      <Form form={form} layout="vertical" className="task-editor-form">
        <div className="task-editor-parameters-bar">
          <Form.Item noStyle shouldUpdate>
            {() => {
              const { subtopic, difficulty } = form.getFieldsValue();
              const chosen = subtopics.filter(item => [subtopic].flat().includes(item.id));
              const context = EXAM_TYPE_OPTIONS.find(item => item.value === selectedExamType);
              return (
                <div className="task-editor-summary">
                  {context && <Tag color="blue">{context.label}</Tag>}
                  {selectedTopic ? <Tag>{topicOptionLabel(selectedTopic)}</Tag> : <span className="task-editor-muted">Выберите тему задачи</span>}
                  {chosen.map(item => <Tag key={item.id}>{item.name}</Tag>)}
                  {difficulty && <Tag>Сложность {difficulty}</Tag>}
                </div>
              );
            }}
          </Form.Item>
          <Button hidden={localOnly} icon={<SettingOutlined />} onClick={() => setParametersOpen(open => !open)}
            aria-expanded={parametersOpen} aria-controls="task-editor-parameters">
            Параметры
          </Button>
        </div>
        <div id="task-editor-parameters" className="task-editor-parameters" hidden={localOnly || !parametersOpen}>
          <Row gutter={[16, 0]}>
            {/* Уровень сложности */}
            <Col xs={24} sm={12} lg={6}>
            <Form.Item name="difficulty" label="Уровень сложности" rules={[{ required: true, message: 'Выберите уровень сложности' }]}>
              <Select>
                <Option value="1">1 - Базовый</Option>
                <Option value="2">2 - Средний</Option>
                <Option value="3">3 - Повышенный</Option>
                <Option value="4">4 - Высокий</Option>
                <Option value="5">5 - Олимпиадный</Option>
              </Select>
            </Form.Item>
            </Col>

            {/* Контекст */}
            <Col xs={24} sm={12} lg={6}>
            <Form.Item label="Контекст">
              <Select
                placeholder="Все темы"
                allowClear
                value={selectedExamType}
                onChange={(val) => {
                  setPickedExamType(val || null);
                  form.setFieldsValue({ topic: undefined, subtopic: undefined });
                }}
              >
                {EXAM_TYPE_OPTIONS.map(o => (
                  <Option key={o.value} value={o.value}>{o.label}</Option>
                ))}
              </Select>
            </Form.Item>
            </Col>

            {/* Тема — широкая колонка: длинные названия (v3.9.399) */}
            <Col xs={24} lg={12}>
            <Form.Item name="topic" label="Тема" rules={[{ required: true, message: 'Выберите тему' }]}>
              <Select
                placeholder="Выберите тему"
                optionFilterProp="children"
                onChange={handleTopicChange}
                {...TOPIC_SELECT}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Divider style={{ margin: '8px 0' }} />
                    <div style={{ padding: '0 8px 8px' }}>
                      <Space style={{ display: 'flex' }}>
                        {(selectedExamType === 'ege_base' || selectedExamType === 'ege_profile' || !selectedExamType) && (
                          <InputNumber placeholder="№ ЕГЭ" min={0} style={{ width: 100 }} value={newTopicNumber} onChange={setNewTopicNumber} />
                        )}
                        <Input placeholder="Новая тема" value={newTopicTitle} onChange={(e) => setNewTopicTitle(e.target.value)} />
                        <Button type="text" icon={<PlusOutlined />} loading={creatingTopic} onClick={handleCreateTopic}>Добавить</Button>
                      </Space>
                    </div>
                  </>
                )}
              >
                {filteredTopicsList.map(topic => (
                  <Option key={topic.id} value={topic.id}>{topicOptionLabel(topic)}</Option>
                ))}
              </Select>
            </Form.Item>
            </Col>

            {/* Подтема */}
            <Col xs={24} lg={12}>
            <Form.Item name="subtopic" label="Подтема">
              <Select
                placeholder="Выберите подтему"
                allowClear
                optionFilterProp="children"
                disabled={!selectedTopicId}
                {...TOPIC_SELECT}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Divider style={{ margin: '8px 0' }} />
                    <div style={{ padding: '0 8px 8px' }}>
                      <Space style={{ display: 'flex' }}>
                        <Input placeholder="Новая подтема" value={newSubtopicName} onChange={(e) => setNewSubtopicName(e.target.value)} />
                        <Button type="text" icon={<PlusOutlined />} loading={creatingSubtopic} onClick={handleCreateSubtopic} disabled={!selectedTopicId}>Добавить</Button>
                      </Space>
                    </div>
                  </>
                )}
              >
                {filteredSubtopics.map(st => (
                  <Option key={st.id} value={st.id}>{st.name}</Option>
                ))}
              </Select>
            </Form.Item>
            </Col>

            {/* Источник */}
            <Col xs={24} sm={12} lg={8}>
            <Form.Item name="source" label="Источник" getValueFromEvent={pickSource}
              getValueProps={value => ({ value: value ? [value] : [] })}>
              <Select placeholder="Выберите или введите источник" allowClear showSearch mode="tags" maxTagCount={1}>
                {allSources.map(s => (<Option key={s} value={s}>{s}</Option>))}
              </Select>
            </Form.Item>
            </Col>

            {/* Год */}
            <Col xs={24} sm={12} lg={4}>
            <Form.Item name="year" label="Год">
              <Select placeholder="Выберите год" allowClear showSearch>
                {allYears.map(y => (<Option key={y} value={y}>{y}</Option>))}
              </Select>
            </Form.Item>
            </Col>

            {/* Теги */}
            <Col xs={24} sm={24} lg={12}>
            <Form.Item name="tags" label="Теги" help="Введите название нового тега и нажмите Enter для создания">
              <Select
                mode="tags"
                placeholder="Выберите или создайте теги"
                allowClear
                showSearch
                loading={creatingTag}
                optionFilterProp="children"
                onSelect={async (value) => {
                  const isExistingTag = tags.some(t => t.id === value);
                  if (!isExistingTag) {
                    const newTagId = await handleCreateTag(value);
                    const currentTags = form.getFieldValue('tags') || [];
                    if (newTagId) {
                      form.setFieldValue('tags', currentTags.map(t => t === value ? newTagId : t));
                    } else {
                      form.setFieldValue('tags', currentTags.filter(t => t !== value));
                    }
                  }
                }}
              >
                {tags.map(tag => (<Option key={tag.id} value={tag.id}>{tag.title}</Option>))}
              </Select>
            </Form.Item>
            </Col>
          </Row>
        </div>
        <div className="task-editor-columns">
          <section className="task-editor-content" aria-label="Редактирование содержимого">
            <div className="task-editor-section-heading">
              <h3>Содержание</h3>
              <Tooltip title="Код — подсветка LaTeX/markdown, поиск и замена Ctrl+F / Ctrl+H">
                <Segmented
                  value={fieldMode}
                  onChange={toggleCodeEditor}
                  options={[{ value: 'plain', label: 'Текст' }, { value: 'code', label: 'Код' }]}
                />
              </Tooltip>
            </div>
            {/* Текст задания */}
            <Form.Item
              name="statement_md"
              label={
                <span className="task-editor-field-label">
                  <span className="task-editor-field-title">Условие</span>
                  <TaskEditorToolbar
                    tools={inserts} field="statement_md" rootsLabel="условие" label="Инструменты условия"
                    conversions={(
                      <>
                        <Tooltip title="Распознать таблицу из выделенного текста или всего условия. Мгновенно, без сети">
                          <Button size="small" type="text" icon={<TableOutlined />} onClick={handleConvertHeuristic}>
                            Текст в таблицу
                          </Button>
                        </Tooltip>
                        {aiEnabled && (
                          <Tooltip title="Распознать таблицу из текста с помощью ИИ — для нестандартных форматов">
                            <Button size="small" type="text" className="task-editor-tool-ai" icon={<ThunderboltOutlined />}
                              loading={convertingTable} onClick={handleConvertAI}>
                              Таблица с ИИ
                            </Button>
                          </Tooltip>
                        )}
                      </>
                    )}
                    extraProcessing={(
                      <Tooltip title="Исправить разметку корней сразу в ответе и решении. Мгновенно, без сети">
                        <Button size="small" type="text" icon={<ClearOutlined />}
                          onClick={() => inserts.fixRootsIn(['answer', 'solution_md'], 'ответ+решение')}>
                          Корни: ответ и решение
                        </Button>
                      </Tooltip>
                    )}
                  />
                </span>
              }
              rules={[{ required: isCreateMode, message: 'Введите текст задания' }]}
            >
              <LatexField
                ref={statementTextAreaRef}
                mode={fieldMode}
                rows={4}
                placeholder="Введите текст задания..."
                onTextChange={setPreviewStatement}
                onCaret={inserts.onCaret('statement_md')}
                onImageFiles={inserts.onImageFiles('statement_md')}
              />
            </Form.Item>

            {/* Изображение */}
            <Form.Item label="Рисунок к условию" className="task-editor-image-field">
              {attachedImageUrl && (
                <div className="task-editor-attachment">
                  <img src={attachedImageUrl} alt="Прикреплённый рисунок" />
                  <span className="task-editor-attachment-name">
                    {img.uploadedFile?.name || 'Изображение прикреплено'}
                  </span>
                  {imageChanged && hasPicture(task) && (
                    <Button size="small" onClick={() => changeImage(null)}>Вернуть прежний</Button>
                  )}
                  <Tooltip title="Удалить изображение из задачи">
                    <Button size="small" danger icon={<CloseCircleOutlined />}
                      onClick={() => changeImage(hasPicture(task) ? 'removed' : null)}>Удалить</Button>
                  </Tooltip>
                </div>
              )}

              {/* Уведомление о том, что изображение будет удалено */}
              {imageChange === 'removed' && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10,
                  padding: '6px 10px', background: '#fff1f0', borderRadius: 6,
                  border: '1px solid #ffa39e', fontSize: 12,
                }}>
                  <span style={{ color: '#ff4d4f', flex: 1 }}>
                    ✕ Изображение будет удалено при сохранении
                  </span>
                  <Button size="small" onClick={() => changeImage(null)}>Отменить</Button>
                </div>
              )}

              <Segmented
                value={img.imageSource}
                onChange={img.setImageSource}
                options={[
                  { value: 'url', label: 'По ссылке', icon: <LinkOutlined /> },
                  { value: 'upload', label: 'Загрузить', icon: <UploadOutlined /> },
                  { value: 'drawing', label: 'Нарисовать', icon: <HighlightOutlined /> },
                ]}
                style={{ marginBottom: 12 }}
              />

              {img.imageSource === 'url' && (
                <Form.Item name="image_url" noStyle>
                  <Input placeholder="https://example.com/image.png" onChange={() => changeImage('url')} />
                </Form.Item>
              )}

              {img.imageSource === 'upload' && (
                <div>
                  <Space wrap>
                    <Upload
                      accept="image/*"
                      maxCount={1}
                      showUploadList={false}
                      beforeUpload={(file) => {
                        changeImage('upload');
                        img.setUploadedFile(file);
                        const reader = new FileReader();
                        reader.onload = (e) => img.setUploadPreviewUrl(e.target.result);
                        reader.readAsDataURL(file);
                        return false;
                      }}
                    >
                      <Button icon={<UploadOutlined />}>Выбрать файл</Button>
                    </Upload>
                    <Button
                      icon={<ScissorOutlined />}
                      disabled={!img.uploadPreviewUrl}
                      onClick={() => img.setCropModalOpen(true)}
                    >
                      Обрезать
                    </Button>
                  </Space>
                  {img.uploadedFile && (
                    <div style={{ marginTop: 4, fontSize: 12, color: '#888' }}>{img.uploadedFile.name}</div>
                  )}
                </div>
              )}

              {img.imageSource === 'drawing' && (
                <GeoGebraDrawingPanel
                  imageDataUrl={img.drawingImageDataUrl}
                  onImageChange={(data) => { changeImage(data ? 'drawing' : null); img.setDrawingImageDataUrl(data); }}
                />
              )}
            </Form.Item>

            {/* Ответ */}
            <Form.Item
              name="answer"
              label={
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  Ответ
                  <Tooltip title="Чинит битые корни в этом поле. Мгновенно, без сети.">
                    <Button
                      size="small"
                      type="text"
                      className="task-editor-answer-tool"
                      icon={<ClearOutlined />}
                      onClick={() => inserts.fixRootsIn(['answer'], 'ответ')}
                      style={{ fontWeight: 400 }}
                    >
                      Исправить корни
                    </Button>
                  </Tooltip>
                </span>
              }
            >
              <Input placeholder="Введите ответ..." onChange={(e) => setPreviewAnswer(e.target.value)} />
            </Form.Item>

            {/* Решение */}
            <Form.Item
              name="solution_md"
              label={
                <span className="task-editor-field-label">
                  <span className="task-editor-field-title">Решение <span className="task-editor-optional">необязательно</span></span>
                  <TaskEditorToolbar tools={inserts} field="solution_md" rootsLabel="решение" label="Инструменты решения" />
                </span>
              }
            >
              <LatexField
                ref={solutionTextAreaRef}
                mode={fieldMode}
                rows={5}
                placeholder="Введите решение задачи..."
                onTextChange={setPreviewSolution}
                onCaret={inserts.onCaret('solution_md')}
                onImageFiles={inserts.onImageFiles('solution_md')}
              />
            </Form.Item>

            {/* Критерии оценивания + max_score — только для задач части 2.
                После LLM-fix используем criteriaOverride, до сохранения task
                не меняется, но превью обновлено. */}
            {(() => {
              const currentCriteria = criteriaOverride ?? task?.criteria_md;
              if (!currentCriteria && task?.exam_part !== 2) return null;
              return (
                <Collapse
                  ghost
                  style={{ marginBottom: 16 }}
                  items={[{
                    key: 'criteria',
                    label: (
                      <Space>
                        <strong>Критерии оценивания</strong>
                        {(maxScoreOverride ?? task?.max_score) != null && <Tag color="gold">{maxScoreOverride ?? task.max_score} б.</Tag>}
                        {task?.exam_part === 2 && <Tag color="purple">Часть 2</Tag>}
                        {criteriaOverride != null && criteriaOverride !== task?.criteria_md && (
                          <Tag color="processing">⚡ Изменено — сохраните</Tag>
                        )}
                      </Space>
                    ),
                    children: currentCriteria ? (
                      <div style={{ padding: 12, background: '#fffbe6', borderRadius: 4, border: '1px solid #ffe58f' }}>
                        <TaskStatementRenderer text={currentCriteria} images={taskImages.criteria} />
                      </div>
                    ) : (
                      <Alert type="info" message="Критерии не загружены" />
                    ),
                  }]}
                />
              );
            })()}

            {/* Похожие задачи (sqlite-vec) — только для сохранённых задач */}
            {!isCreateMode && task?.id && (
              <Collapse
                ghost
                style={{ marginBottom: 16 }}
                items={[{
                  key: 'similar',
                  label: <strong>🔎 Похожие задачи</strong>,
                  children: visible && <SimilarTasksPanel key={task.id} taskId={task.id} allowBasket={canEdit && !task.isDraft} />,
                }]}
              />
            )}
          </section>
          <TaskEditorPreview
            code={task?.code || generatedCode}
            statement={previewStatement}
            answer={previewAnswer}
            solution={previewSolution}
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

    {/* Модал «Перепарсить с Решу ЕГЭ» — вне основного Modal чтобы избежать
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
