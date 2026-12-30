import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Modal, Form, Input, InputNumber, Button, Space, Popconfirm, Spin, Alert, App, Tooltip, Tag, Collapse } from 'antd';
import {
  CopyOutlined, SaveOutlined, DeleteOutlined, ExclamationCircleOutlined, PlusOutlined, ExportOutlined, LeftOutlined, ReloadOutlined, RightOutlined,
} from '@ant-design/icons';
import LatexPanel from './task-editor/LatexPanel';
import TaskEditorPreview, { scoreText } from './task-editor/TaskEditorPreview';
import TaskPicture from './task-editor/TaskPicture';
import TaskProperties, { EXAM_TYPES } from './task-editor/TaskProperties';
import TaskEditorToolbar from './task-editor/TaskEditorToolbar';
import TaskStanding from './task-editor/TaskStanding';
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
import { api } from '../services/pocketbase';
import { useAuth } from '../contexts/AuthContext';
import { useImageUpload } from '../hooks';
import useEditorWindow from '../hooks/useEditorWindow';
import useTaskRepairs from '../hooks/useTaskRepairs';
import useToolUndo from '../hooks/useToolUndo';
import { answerHint } from '../utils/answerHint';
import { taskToGeometryRecord } from '../utils/taskToGeometry';
import {
  hasPicture, hasTaskChanges, imagePatch, saveErrorText, taskFormValues, taskPatch, toolValues, withCreated,
} from '../utils/taskEditor';

const NO_IMAGES = { condition: [], solution: [], criteria: [] };
// Одна и та же пустая ссылка на все рендеры: новый [] каждый раз — новый список.
const NONE = [];

/**
 * @param onSave — (id | null, данные): сбой пробросить, окно покажет его само
 * @param onCopied — (копия): что делать с задачей из «Сохранить копией»; без него кнопки нет
 * @param nav — { label, prev, next }: соседи в списке, из которого открыли окно
 *   (taskNav). prev и next меняют task сами, могут вернуть промис
 */
const TaskEditModal = ({ task, visible, onClose, onSave, onDelete, onCopied, nav, editDescription, localOnly = false, allTags = NONE, allSources = NONE, allYears = NONE, allSubtopics = NONE, allTopics = NONE }) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  // Чем занято окно: 'save' | 'next' | 'copy' | 'move'; null — свободно.
  const [busy, setBusy] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [copyingToGeo, setCopyingToGeo] = useState(false);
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
  const [latexOpen, setLatexOpen] = useState(false);
  const statementTextAreaRef = useRef(null);
  const solutionTextAreaRef = useRef(null);
  const criteriaTextAreaRef = useRef(null);

  // «Отменить» для правок, которые сделал не учитель, а инструмент или ИИ.
  const history = useToolUndo({ now: toolValues(formValues), write: (values) => form.setFieldsValue(values) });
  const applyTool = (changes, label) => {
    const before = { ...form.getFieldsValue(true) };
    form.setFieldsValue(changes);
    history.record(before, changes, label);
  };
  const undoTool = () => {
    if (history.undo()) message.info('Вместе с правкой ушло и набранное после неё. «Вернуть» восстановит всё.');
  };
  // Вставка в поля: таблицы, числовая прямая, графики, клетка, стереочертёж,
  // починка корней — общий хук с редактором геометрических задач.
  const inserts = useFieldInserts({
    form,
    fields: {
      statement_md: { ref: statementTextAreaRef },
      solution_md: { ref: solutionTextAreaRef },
      criteria_md: { ref: criteriaTextAreaRef },
      answer: {},
    },
    onEdit: history.record,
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

  const { aiEnabled, canEdit } = useAuth(); // ИИ-тумблер: гейт LLM-кнопок
  const isCreateMode = !task;
  // Критерии и балл — у задач второй части и там, где они уже есть.
  const part2 = task?.exam_part === 2 || selectedTopic?.exam_part === 2;
  const withCriteria = part2 || Boolean(task?.criteria_md || formValues?.criteria_md);
  const maxScore = formValues?.max_score;
  const targetField = activeField === 'criteria_md' && !withCriteria ? 'statement_md' : activeField;

  // Окно «Сверить с «Решу»»: подставляет выбранное в форму.
  const [refreshModalOpen, setRefreshModalOpen] = useState(false);
  const [refreshCurrent, setRefreshCurrent] = useState(null);

  // Задача, которой заполнена форма: с ней и сравниваем, есть ли правки.
  const [filled, setFilled] = useState(null);
  const picture = {
    kind: imageChange === 'upload' || imageChange === 'drawing' ? 'file' : imageChange,
    url: formValues?.image_url,
  };
  const dirty = Boolean(visible && filled && formValues)
    && hasTaskChanges(filled.task, { values: formValues, picture });
  // Вопрос «Сохранить правки?»: { then } — куда шли, когда он возник.
  const [asking, setAsking] = useState(null);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const footerRef = useRef(null);
  const columnsRef = useRef(null);
  const openingRef = useRef(0); // номер открытия: ответ ИИ по прошлой задаче в эту не пишем
  const { repairs, repairing } = useTaskRepairs({
    form, inserts, openingRef, aiEnabled, isNew: isCreateMode, statementRef: statementTextAreaRef, apply: applyTool,
    fields: ['statement_md', 'answer', 'solution_md', ...(withCriteria ? ['criteria_md'] : [])],
  });

  // Пока окно занято, поля закрыты (набранное за это время пропало бы), а
  // потом курсор возвращается туда, где был.
  const focusRef = useRef(null);
  const occupy = (kind) => {
    savingRef.current = Boolean(kind);
    if (kind) focusRef.current = document.activeElement;
    setBusy(kind);
  };
  useEffect(() => {
    if (busy) return;
    if (visible && focusRef.current?.isConnected) focusRef.current.focus({ preventScroll: true });
    focusRef.current = null;
  }, [busy]);

  /** Уйти из задачи: then закрывает окно или открывает соседнюю. */
  const go = async (then) => {
    const moving = then();
    if (!moving?.then) return;
    occupy('move');
    try { await moving; } finally { occupy(null); }
  };
  const leave = (then) => {
    if (savingRef.current) return;
    if (dirty) setAsking({ then });
    else go(then);
  };
  const requestClose = () => leave(onClose);

  const openRefresh = () => {
    const { statement_md, answer, solution_md, criteria_md, max_score } = form.getFieldsValue(true);
    setRefreshCurrent({ statement_md, answer, solution_md, criteria_md, max_score });
    setRefreshModalOpen(true);
  };

  const applyRefresh = (fields, { needsReview, imagesReloaded }) => {
    applyTool({ ...fields, ...(needsReview != null ? { review: needsReview } : {}) }, 'сверка с «Решу»');
    if (imagesReloaded && task?.id) loadTaskImages(task.id);
    const n = Object.keys(fields).length;
    if (n) message.success(`С «Решу» подставлено полей: ${n}. Проверьте и сохраните задачу.`);
    else if (imagesReloaded) message.success('Картинки перезагружены');
  };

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
      setAsking(null);
      return;
    }
    if (dirty && filled.task?.id === task?.id) return;
    const next = taskFormValues(task);
    if (!task) form.resetFields();
    form.setFieldsValue(next);
    history.reset();
    img.resetImage();
    setImageChange(null);
    setImageTool(null);
    setSaveError('');
    if (!filled || filled.task?.id !== task?.id) {
      openingRef.current += 1;
      inserts.resetCarets();
      setPickedExamType(undefined);
      setActiveField('statement_md');
      setGeneratedCode('');
      setTaskImages(NO_IMAGES);
      // Соседнюю задачу читаем с начала, а не с места, где кончили прошлую.
      [columnsRef.current?.closest('.ant-modal-body'), ...(columnsRef.current?.children || []), ...(columnsRef.current?.querySelectorAll('.task-editor-fields, .task-editor-preview') || [])]
        .forEach((el) => { if (el) el.scrollTop = 0; });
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

  /**
   * Проверить поля, записать и уйти. Сбой виден в окне, правки остаются.
   * @param write — (данные) => Promise
   */
  const submit = async (kind, write, then) => {
    if (savingRef.current) return;
    occupy(kind);
    setSaveError('');
    try {
      // У снимка домашнего теста параметров на экране нет — проверять нечего.
      await form.validateFields(localOnly ? ['statement_md'] : undefined);
      const file = imageChange === 'drawing' ? dataUrlToFile(img.drawingImageDataUrl) : img.uploadedFile;
      await write(taskPatch(task, {
        values: form.getFieldsValue(true), picture: { ...picture, file }, part: selectedTopic?.exam_part,
      }));
      await then();
    } catch (error) {
      if (error?.errorFields) {
        form.scrollToField(error.errorFields[0]?.name, { block: 'center' });
        setSaveError('Заполните отмеченные поля.');
      } else {
        console.error('Error saving task:', error);
        setSaveError(`${saveErrorText(error)} Правки остались в окне, попробуйте ещё раз.`);
      }
    } finally {
      occupy(null);
    }
  };

  // Код присваивает сервер (хук task_codes.pb.js, v3.9.397): новая задача
  // уходит без кода, при смене темы код меняется там же.
  const save = (then = onClose, kind = 'save') => submit(kind, (patch) => onSave(task ? task.id : null, patch), then);

  /** «Сохранить и дальше»; без правок просто открывает следующую. */
  const saveAndNext = () => {
    if (!nav?.next || savingRef.current) return;
    if (dirty) save(nav.next, 'next');
    else go(nav.next);
  };

  /** Правки — в новую задачу, прежняя остаётся как была. */
  const saveCopy = () => submit('copy', async (patch) => {
    const { task: copy, lost } = await api.copyTask(task, patch);
    if (lost) message.warning(`Создана копия ${copy.code || ''}, но рисунков не перенеслось: ${lost}. Проверьте её.`, 8);
    else message.success(`Создана копия ${copy.code || ''}, прежняя задача не изменилась`);
    onCopied(copy);
  }, onClose);

  const saveFromQuestion = async () => {
    await save(asking.then);
    setAsking(null);
  };
  const dropFromQuestion = () => {
    setAsking(null);
    go(asking.then);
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

  useEditorWindow({ open: visible, dirty, anchor: footerRef, onClose: requestClose, onSave: () => save(), onNext: nav?.next && saveAndNext });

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

  const exam = EXAM_TYPES.find((item) => item.value === selectedExamType);
  const review = formValues?.review ?? task?.latex_needs_review;
  const hint = answerHint({ statement: formValues?.statement_md, answer: formValues?.answer, part2, homeTest: localOnly });

  // Ctrl+Z в поле, которое последним менял инструмент, — отмена его правки:
  // сам браузер после подстановки текста отменять уже нечего. «Код» умеет сам.
  const onFieldKey = (name) => (event) => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.code !== 'KeyZ') return;
    if (event.shiftKey ? !history.canRedoIn(name) : !history.canUndoIn(name)) return;
    event.preventDefault();
    if (event.shiftKey) history.redo();
    else undoTool();
  };
  const fieldProps = (name) => ({
    className: `task-editor-field${targetField === name ? ' is-active' : ''}`,
    onFocusCapture: () => setActiveField(name),
    onKeyDown: onFieldKey(name),
  });

  return (
    <>
    <Modal
      className="task-edit-modal"
      title={
        <div className="task-editor-head">
          <span>{isCreateMode ? 'Новая задача' : `Задача ${task?.code || ''}`}</span>
          {nav && (
            <span className="task-editor-nav">
              <Button type="text" size="small" icon={<LeftOutlined />} aria-label="Предыдущая задача" title="Предыдущая задача"
                disabled={!nav.prev || Boolean(busy)} onClick={() => leave(nav.prev)} />
              <span className="task-editor-muted">{nav.label}</span>
              <Button type="text" size="small" icon={<RightOutlined />} aria-label="Следующая задача" title="Следующая задача"
                disabled={!nav.next || Boolean(busy)} onClick={() => leave(nav.next)} />
            </span>
          )}
          {isCreateMode && generatedCode && <span className="task-editor-muted">код будет ≈ {generatedCode}</span>}
          {isCreateMode && generatingCode && <Spin size="small" />}
          {!isCreateMode && oldCodesOf(task).length > 0 && (
            <Tooltip title="Прежние коды задачи — по ним её находит поиск (старые распечатки)">
              <span className="task-editor-muted">прежде {oldCodesOf(task).join(', ')}</span>
            </Tooltip>
          )}
          {part2 && <Tag color="purple">Часть 2{maxScore ? ` · ${scoreText(maxScore)}` : ''}</Tag>}
          {review && <Tag color="warning">Проверить LaTeX</Tag>}
          {visible && !isCreateMode && !localOnly && !task.isDraft && <TaskStanding key={task.id} task={task} />}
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
              {canEdit && onCopied && !task.isDraft && (
                <Tooltip title={dirty ? 'Правки уйдут в новую задачу, прежняя останется как была'
                  : 'Сначала измените задачу: правки уйдут в копию, а прежняя останется как была'}>
                  <Button icon={<CopyOutlined />} loading={busy === 'copy'} disabled={!dirty || Boolean(busy)} onClick={saveCopy}>
                    Сохранить копией
                  </Button>
                </Tooltip>
              )}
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
            <Button onClick={requestClose} disabled={Boolean(busy)}>Отмена</Button>
            {nav && (
              <Button loading={busy === 'next'} disabled={!nav.next || Boolean(busy)} onClick={saveAndNext}
                title={nav.next ? 'Ctrl+Enter, на Mac ⌘Enter' : 'Это последняя задача'}>
                Сохранить и дальше
              </Button>
            )}
            <Button type="primary" icon={isCreateMode ? <PlusOutlined /> : <SaveOutlined />} loading={busy === 'save'} disabled={Boolean(busy)}
              onClick={() => save()} title="Ctrl+S, на Mac ⌘S">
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
      <Form form={form} layout="vertical" className="task-editor-form" {...(busy ? { inert: '' } : {})}>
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
        <div className="task-editor-columns" ref={columnsRef}>
          <section className="task-editor-content" aria-label="Редактирование содержимого">
            <TaskEditorToolbar
              tools={inserts} field={targetField} onField={setActiveField} withCriteria={withCriteria}
              repairs={repairs} repairing={repairing} history={history} onUndo={undoTool}
              mode={fieldMode} onMode={toggleCodeEditor}
              latexOpen={latexOpen} onLatex={() => setLatexOpen((shown) => !shown)}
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

              <div onKeyDown={onFieldKey('answer')}>
                <Form.Item name="answer" label="Ответ" extra={hint && (
                  <span className={hint.warn ? 'task-editor-hint is-warn' : 'task-editor-hint'}>
                    {hint.text}
                    {hint.fix && (
                      <Button type="link" size="small" onClick={() => applyTool({ answer: hint.fix }, 'запись ответа')}>Исправить</Button>
                    )}
                  </span>
                )}>
                  <Input placeholder="Введите ответ..." />
                </Form.Item>
              </div>

              <div {...fieldProps('solution_md')}>
                <Form.Item name="solution_md" label="Решение">
                  <LatexField
                    ref={solutionTextAreaRef}
                    mode={fieldMode}
                    rows={5}
                    grow
                    placeholder="Введите решение задачи..."
                    onCaret={inserts.onCaret('solution_md')}
                    onImageFiles={inserts.onImageFiles('solution_md')}
                  />
                </Form.Item>
              </div>

              {withCriteria && (
                <>
                  <div {...fieldProps('criteria_md')}>
                    <Form.Item name="criteria_md" label="Критерии">
                      <LatexField
                        ref={criteriaTextAreaRef}
                        mode={fieldMode}
                        rows={3}
                        grow
                        placeholder="За что сколько баллов..."
                        onCaret={inserts.onCaret('criteria_md')}
                        onImageFiles={inserts.onImageFiles('criteria_md')}
                      />
                    </Form.Item>
                  </div>
                  {!localOnly && (
                    <Form.Item name="max_score" label="Максимальный балл">
                      <InputNumber min={1} max={20} precision={0} placeholder="Не указан" />
                    </Form.Item>
                  )}
                </>
              )}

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
          <div className="task-editor-side">
            <TaskEditorPreview
              code={task?.code || generatedCode}
              statement={formValues?.statement_md}
              answer={formValues?.answer}
              solution={formValues?.solution_md}
              criteria={formValues?.criteria_md}
              maxScore={maxScore}
              part2={part2}
              imageUrl={attachedImageUrl}
              images={taskImages}
            />
            {latexOpen && (
              <LatexPanel onInsert={(tex) => inserts.insertLatex(targetField, tex)} onClose={() => setLatexOpen(false)} />
            )}
          </div>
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
      open={Boolean(asking)}
      title={task ? 'Сохранить правки в задаче?' : 'Сохранить новую задачу?'}
      onCancel={() => setAsking(null)}
      width={460}
      footer={[
        <Button key="stay" onClick={() => setAsking(null)} disabled={Boolean(busy)}>Продолжить правку</Button>,
        <Button key="drop" danger onClick={dropFromQuestion} disabled={Boolean(busy)}>Не сохранять</Button>,
        <Button key="save" type="primary" autoFocus onClick={saveFromQuestion} loading={Boolean(busy)}>Сохранить</Button>,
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
