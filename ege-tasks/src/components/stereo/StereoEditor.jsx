import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, App, Button, Checkbox, Dropdown, Form, Input, Modal, Segmented, Space, Tooltip,
} from 'antd';
import {
  CodeSandboxOutlined, DeleteOutlined, DownloadOutlined, PlusOutlined, RedoOutlined, UndoOutlined,
  EditOutlined, LeftOutlined, RightOutlined, PlayCircleOutlined, FileTextOutlined, BookOutlined,
  QuestionOutlined, CodeOutlined, OrderedListOutlined, PictureOutlined, RobotOutlined,
} from '@ant-design/icons';
import { WorkspacePageHeader } from '../workspace/ui';
import StereoSectionView from './StereoSectionView';
import StereoLivePanel from './StereoLivePanel';
import StereoTextModal from './StereoTextModal';
import StereoDraftModal from './StereoDraftModal';
import StereoHelpModal from './StereoHelpModal';
import StereoLibrary from './StereoLibrary';
import RenamePointModal from './RenamePointModal';
import useStereoLive from '../../hooks/useStereoLive';
import { useOptionalAuth } from '../../contexts/AuthContext';
import {
  evaluateScene, removeOpCascade,
  parseCommand, describeOp, DEFAULT_CAMERA, SCHOOL_CAMERA, DEFAULT_BODY, BODY_KINDS, bodyTitle,
  TOOLS, toolHint, toolClick, contextActions, finishPending,
  chooseHit, lineHitParam, snapPosition, pickPoint, pickLine, pickFace, pickPoly, pickCircle, pickCircleTarget, cameraFacing,
  renderStereo, stereoSvgString, isTeachingNotice,
  prettyName, draggableOp, lineOfOp, dragPosition, setOpPosition, dragOpPatch, setOpFields,
  facePointAt, faceDragTarget, dragFacePosition, newOpId,
  POINT_COLORS, setPointColors, setLineColors, setSegmentColors, setPolyColors, applyColorCommand, renamePoint,
  setPointsHidden, setLinesHidden, setBodyHidden, applyHideCommand,
  opToCommand, editStepCommand, measureKey, measurePoints, lengthLabelText, FRAME_OPS,
  applySlider, bodyShapeKey, bestView, appendOp, expandSection,
} from '../../utils/stereo';
import { copyPng, downloadBlob, svgToPngBlob } from '../../utils/drawingImage';
import { plural } from '../../utils/plural';
import { takeStereoOpenRequest } from '../../utils/stereo/dsl';
import StereoMeasures from './StereoMeasures';
import StereoSlider from './StereoSlider';
import StereoToolRail from './StereoToolRail';
import StereoContextMenu from './StereoContextMenu';
import StereoBodiesForm from './StereoBodiesForm';
import StereoDimensionInput from './StereoDimensionInput';
import './stereo.css';

const DRAFT_KEY = 'stereo.editor.v1';

/**
 * Сцена из черновика, библиотеки или карточки задачи: у каждого шага — id
 * (на нём держатся удаление, подписи и эфир), оформление (цвета, скрытые
 * точки) сохраняется, показ по шагам (upTo) — нет.
 */
function withOpIds(src) {
  const { upTo, ...rest } = src;
  const ops = src.ops.filter((o) => o && typeof o === 'object').map((o) => (o.id ? o : { ...o, id: newOpId() }));
  return { ...rest, ops };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d?.scene?.body || !Array.isArray(d.scene.ops)) return null;
    const scene = withOpIds(d.scene);
    evaluateScene(scene); // битый черновик не должен ронять страницу
    return { ...d, scene };
  } catch {
    return null;
  }
}

/** Цвет объекта по ответу инструмента «Цвет» ('' — не покрашен). */
const colorOf = (sc, t) => (t.poly ? sc.polyColors?.[t.poly]
  : t.segment ? sc.segmentColors?.[t.segment]
    : t.line ? sc.lineColors?.[t.line] : sc.colors?.[t.name]) || '';
/** Скрыт ли объект — по ответу инструмента «Скрыть». Точку может прятать и само тело. */
const isHidden = (sc, t, model) => (t.name
  ? !!model.points[t.name]?.concealed
  : !!(t.segment ? sc.hiddenSegments : sc.hiddenLines)?.includes(t.segment || t.line));

const PICTURE = { width: 900, height: 720 };

const CAMERA_PRESETS = [
  { key: 'book', label: 'Как в учебнике', cam: DEFAULT_CAMERA },
  { key: 'school', label: 'Школьный', cam: SCHOOL_CAMERA, hint: 'Передняя грань — ровный квадрат, как рисуют в тетради' },
  { key: 'front', label: 'Спереди', cam: { yaw: 0, pitch: 0, zoom: 1 } },
  { key: 'top', label: 'Сверху', cam: { yaw: 0, pitch: 90, zoom: 1 } },
];

function buildHit(frame, x, y, back, model, tool) {
  const point = pickPoint(frame, x, y);
  const lh = pickLine(frame, x, y);
  let line = null;
  if (lh) {
    const { t, pxPerUnit } = lineHitParam(lh, frame.project);
    line = {
      id: lh.line.id, ref: lh.line.ref, ...snapPosition(t, pxPerUnit),
      pos: lh.pos, p: lh.line.p, u: lh.line.u, distance: lh.distance,
    };
  }
  const face = pickFace(frame, x, y, { back });
  const poly = pickPoly(frame, x, y);
  const circleTarget = tool === 'intersect' ? pickCircleTarget(frame, x, y, 6, true) : null;
  return {
    point,
    line,
    circle: tool === 'erase' ? pickCircle(frame, x, y) : null,
    circleTarget: circleTarget ? { ...circleTarget, x, y, project: frame.project } : null,
    poly: poly ? { id: poly.id } : null,
    face: face ? {
      id: face.id, verts: face.verts, surface: face.surface, center: face.center,
      pos: model ? facePointAt(model, frame, face.id, x, y) : null,
    } : null,
    // Луч взгляда под курсором: точка в пустоту (чертёж без тела), в лист
    ray: frame.unproject ? frame.unproject(x, y) : null,
    shift: !!back,
  };
}

/**
 * Редактор стереочертежа (этап 1 — без эфира). План — STEREO_LIVE_PLAN.md.
 * Учитель строит кликами или строкой команд; журнал шагов справа.
 */
/**
 * @param statement    — условие задачи, для которой чертёж (окно «По условию»)
 * @param embedded     — редактор внутри окна (задача, геометрия): без эфира,
 *                       без черновика страницы, с кнопкой «применить»
 * @param initialScene — сцена для правки (открытый блок ```stereo)
 * @param initialCamera
 * @param onApply      — (scene, camera, { color }) → вставить/обновить чертёж
 * @param applyLabel
 */
export default function StereoEditor({
  embedded = false, initialScene = null, initialCamera = null, initialColor = false, statement = '',
  onApply, applyLabel = 'Вставить',
} = {}) {
  const { modal, message } = App.useApp();
  const draft = useMemo(() => {
    if (!embedded) return loadDraft();
    return initialScene ? { scene: initialScene, camera: initialCamera || DEFAULT_CAMERA } : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [applyColor, setApplyColor] = useState(initialColor);
  const [scene, setSceneRaw] = useState(() => draft?.scene || { body: DEFAULT_BODY, ops: [] });
  // Отмена — по истории сцен: откатывает и шаги, и перемещения точек.
  const historyRef = useRef([]);
  const futureRef = useRef([]); // отменённое — для «Повторить»; новое действие его стирает
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const pushHistory = useCallback((prev) => {
    historyRef.current = [...historyRef.current.slice(-99), prev];
    futureRef.current = [];
  }, []);
  const setScene = useCallback((next) => {
    const prev = sceneRef.current;
    const value = typeof next === 'function' ? next(prev) : next;
    if (value === prev) return;
    pushHistory(prev);
    sceneRef.current = value;
    setSceneRaw(value);
  }, [pushHistory]);
  const [dragging, setDragging] = useState(null);
  const [sliding, setSliding] = useState(false);
  const [aside, setAside] = useState(null); // второе окно: вынос плоскости или развёртка
  const [hoverMovable, setHoverMovable] = useState(false);
  const [camera, setCamera] = useState(() => draft?.camera || DEFAULT_CAMERA);
  const [tool, setTool] = useState('rotate');
  const [pending, setPending] = useState([]);
  const [circleMode, setCircleMode] = useState('through');
  const [circleRadius, setCircleRadius] = useState('');
  // Точка по длине, сумма/разность стрелок, сечение сразу или построением
  const [pointLength, setPointLength] = useState('');
  const [vectorSign, setVectorSign] = useState('+');
  const [bySteps, setBySteps] = useState(false);
  const [hover, setHover] = useState(null);
  const [notice, setNotice] = useState(null);
  const [flashStep, setFlashStep] = useState(null);
  const [cmd, setCmd] = useState('');
  const cmdRef = useRef(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cmdError, setCmdError] = useState('');
  const [bodyOpen, setBodyOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const [paintColor, setPaintColor] = useState('red');
  // Оформление отметки угла, поставленной инструментом «Угол»: подпись и дуги.
  const [angleLabel, setAngleLabel] = useState('');
  const [angleArcs, setAngleArcs] = useState(1);
  // Подпись длины, поставленная инструментом «Длина»: текст и вид.
  const [lengthText, setLengthText] = useState('');
  const [lengthDim, setLengthDim] = useState(false);
  // Система координат для «Координат», «Уравнения» и «Нормали» (id шага осей)
  const [frameId, setFrameId] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [ctxMenu, setCtxMenu] = useState(null); // правый клик: { x, y, actions }
  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);
  // Измерения — только учителю: не шаги, в сцену и эфир не попадают.
  const [measures, setMeasures] = useState([]);
  const [measureHover, setMeasureHover] = useState(null);
  const addMeasure = useCallback((m) => {
    setMeasures((list) => [m, ...list.filter((x) => measureKey(x) !== measureKey(m))].slice(0, 30));
  }, []);
  // Открытый из библиотеки чертёж и «подпись» сохранённого состояния — по ней
  // видно, есть ли несохранённые изменения.
  const [currentDoc, setCurrentDoc] = useState(() => draft?.doc || null);
  const [savedSig, setSavedSig] = useState(() => draft?.savedSig || '');
  const [bodyForm] = Form.useForm();
  const bodiesRef = useRef(null);

  const model = useMemo(() => evaluateScene(scene), [scene]);
  const bodySpec = model.body.spec;
  const bodyList = bodySpec.kind === 'group' ? bodySpec.parts : bodySpec.kind === 'space' ? [] : [bodySpec];
  // Новое тело — прежние измерения и второе окно ни к чему; изменился только
  // размер (ползунок) — всё остаётся и пересчитывается.
  const bodySig = bodyShapeKey(scene.body);
  useEffect(() => { setMeasures([]); setAside(null); }, [bodySig]);
  // Пошаговый показ: null — всё построение, число — сколько шагов видно.
  const [viewStep, setViewStep] = useState(null);
  const replay = viewStep != null;
  const shownModel = useMemo(
    () => (replay ? evaluateScene(scene, { upTo: viewStep }) : model),
    [replay, scene, viewStep, model],
  );
  const liveScene = useMemo(() => (replay ? { ...scene, upTo: viewStep } : scene), [replay, scene, viewStep]);
  const [editNote, setEditNote] = useState(null); // { opId, text }
  const auth = useOptionalAuth();
  const live = useStereoLive({ scene: liveScene, enabled: !embedded && !!auth?.canEdit });
  // «Все смотрят сюда»: каждый поворот учителя — в эфир (хук сам решает, ведёт ли).
  const { streamCamera } = live;
  useEffect(() => { streamCamera(camera); }, [camera, streamCamera]);
  const [pulse, setPulse] = useState(null);

  // Черновик переживает перезагрузку страницы.
  useEffect(() => {
    if (embedded) return undefined; // в окне задачи черновик страницы не трогаем
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ scene, camera, doc: currentDoc, savedSig }));
      } catch { /* приватный режим */ }
    }, 300);
    return () => clearTimeout(t);
  }, [scene, camera, currentDoc, savedSig, embedded]);

  const sceneSig = useMemo(() => JSON.stringify(scene), [scene]);
  const dirty = currentDoc ? sceneSig !== savedSig : scene.ops.length > 0 || model.hiddenBodies.size > 0;

  // «Открыть в стереоредакторе» из карточки задачи: построение приходит через
  // sessionStorage. Несохранённый черновик молча не затираем — переспрос.
  useEffect(() => {
    if (embedded) return;
    const req = takeStereoOpenRequest();
    if (!req) return;
    const apply = () => {
      const sc = withOpIds(req.scene);
      setScene(sc);
      setCamera(req.camera ? { ...DEFAULT_CAMERA, ...req.camera } : DEFAULT_CAMERA);
      setCurrentDoc(null);
      setSavedSig('');
      setPending([]);
      setViewStep(null);
    };
    if (!dirty) { apply(); return; }
    modal.confirm({
      title: 'Открыть построение задачи?',
      content: 'В редакторе есть несохранённый чертёж — он будет заменён. Сохранить его можно в библиотеку (кнопка «Библиотека»).',
      okText: 'Открыть',
      cancelText: 'Оставить мой чертёж',
      onOk: apply,
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onSaved = useCallback((doc, { keepDirty = false } = {}) => {
    setCurrentDoc(doc);
    if (!keepDirty) setSavedSig(doc ? JSON.stringify(sceneRef.current) : '');
  }, []);

  useEffect(() => {
    if (flashStep == null) return undefined;
    const t = setTimeout(() => setFlashStep(null), 1800);
    return () => clearTimeout(t);
  }, [flashStep]);

  const noticeTimer = useRef(null);
  const { pushNotice, pushPulse } = live;
  const showNotice = useCallback((type, text) => {
    clearTimeout(noticeTimer.current);
    setNotice({ type, text });
    noticeTimer.current = setTimeout(() => setNotice(null), type === 'error' ? 8000 : 5000);
    // «Скрещиваются» — момент урока: в эфире его видит весь класс.
    if (type === 'error' && isTeachingNotice(text)) pushNotice(text);
  }, [pushNotice]);

  const pulseTimer = useRef(null);
  const attention = useCallback((target) => {
    clearTimeout(pulseTimer.current);
    setPulse({ points: new Set(target.points), lines: new Set(target.lines), key: Date.now() });
    pulseTimer.current = setTimeout(() => setPulse(null), 3000);
    pushPulse(target);
  }, [pushPulse]);
  useEffect(() => () => clearTimeout(pulseTimer.current), []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  /** Добавить операцию в журнал; ошибка — объяснение вместо шага. */
  const commit = useCallback((op, { quiet = false } = {}) => {
    const r = appendOp(scene, op);
    if (!r.ok) {
      if (!quiet) showNotice('error', r.error);
      return r;
    }
    setScene(r.scene);
    setFlashStep(r.scene.ops.length - 1);
    if (r.note) showNotice('info', r.note);
    return r;
  }, [scene, showNotice]);

  const undo = useCallback(() => {
    setPending([]);
    const current = sceneRef.current;
    // Черновик после перезагрузки истории не имеет — снимаем последний шаг.
    const prev = historyRef.current.pop()
      || (current.ops.length ? { ...current, ops: current.ops.slice(0, -1) } : null);
    if (!prev) return;
    futureRef.current.push(current);
    sceneRef.current = prev;
    setSceneRaw(prev);
  }, []);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    setPending([]);
    historyRef.current.push(sceneRef.current);
    sceneRef.current = next;
    setSceneRaw(next);
  }, []);

  // --- перемещение точек ------------------------------------------------------
  const getDragTarget = useCallback((pt, frame) => {
    if (replay) return null;
    const name = pickPoint(frame, pt.x, pt.y);
    const op = name ? draggableOp(sceneRef.current, name) : null;
    if (!op) return null;
    if (op.type === 'pointOnFace') {
      const ft = faceDragTarget(model, op);
      return ft ? { ...ft, name, opId: op.id } : null;
    }
    // Точка без тела, на поверхности или окружности тела вращения
    if (op.type === 'freePoint' || op.type === 'pointOnBody' || op.type === 'pointOnCircle') {
      return { kind: 'patch', name, opId: op.id };
    }
    const line = lineOfOp(model, op);
    if (!line) return null;
    return { kind: 'line', name, opId: op.id, line, onSegment: op.t >= 0 && op.t <= 1 };
  }, [model, replay]);

  const droppedRef = useRef(false);
  const handleDrag = useCallback(({
    phase, x, y, frame, target, shiftKey,
  }) => {
    if (phase === 'start') {
      pushHistory(sceneRef.current);
      setPending([]);
      setDragging(target.name);
      return;
    }
    if (phase === 'end') {
      droppedRef.current = true;
      setDragging(null);
      return;
    }
    if (target.kind === 'patch') {
      const op = sceneRef.current.ops.find((o) => o.id === target.opId);
      const patch = op ? dragOpPatch(model, op, frame, x, y, { shiftKey }) : null;
      if (!patch) return;
      const next = setOpFields(sceneRef.current, target.opId, patch);
      sceneRef.current = next;
      setSceneRaw(next);
      return;
    }
    const pos = target.kind === 'face'
      ? dragFacePosition(target, frame, x, y, model.body.size)
      : dragPosition(target.line, frame.project, x, y, { onSegment: target.onSegment });
    if (!pos) return;
    const next = setOpPosition(sceneRef.current, target.opId, pos);
    sceneRef.current = next;
    setSceneRaw(next);
  }, [pushHistory, model]);

  // После сдвига точки часть построений могла перестать строиться
  // (пересечение стало параллельным) — говорим об этом сразу.
  useEffect(() => {
    if (dragging || sliding || !droppedRef.current) return;
    droppedRef.current = false;
    const broken = model.steps.filter((st) => !st.ok);
    if (broken.length) {
      showNotice('error', `Шаг ${broken[0].index + 1} теперь не строится: ${broken[0].error}`);
    }
  }, [dragging, sliding, model, showNotice]);

  // Ползунок: подписи и размеры считаются от сцены, с которой начали двигать.
  const slideBase = useRef(null);
  const startSlide = () => {
    slideBase.current = sceneRef.current;
    pushHistory(sceneRef.current);
    setPending([]);
    setSliding(true);
  };
  const slide = (key, value) => {
    const next = applySlider(slideBase.current || sceneRef.current, key, value);
    sceneRef.current = next;
    setSceneRaw(next);
  };
  const endSlide = () => {
    slideBase.current = null;
    droppedRef.current = true;
    setSliding(false);
  };

  const selectTool = useCallback((key) => {
    setTool(key);
    setPending([]);
    setHover(null);
  }, []);

  // Систем несколько — шаг запоминает выбранную; одна — выбирать нечего.
  const frames = model.frames || [];
  const frameTool = FRAME_OPS.includes(tool);
  const activeFrame = frames.length > 1 ? (frames.find((f) => f.id === frameId) || frames[frames.length - 1]).id : null;

  // --- оформление -------------------------------------------------------------
  // Скрыть точку, кусок прямой или прямую целиком; скрытое — вернуть.
  const toggleHidden = useCallback((target) => {
    const sc = sceneRef.current;
    if (target.name) setScene(setPointsHidden(sc, [target.name], !isHidden(sc, target, model)));
    else if (target.segment) setScene(setLinesHidden(sc, [target.segment], !isHidden(sc, target, model), 'hiddenSegments'));
    else if (target.line) setScene(setLinesHidden(sc, [target.line], !isHidden(sc, target, model), 'hiddenLines'));
  }, [setScene, model]);
  // Покрасить; тем же цветом ещё раз — снять.
  const togglePaint = useCallback((target, color) => {
    const sc = sceneRef.current;
    const next = colorOf(sc, target) === color ? '' : color;
    if (target.poly) setScene(setPolyColors(sc, [target.poly], next));
    else if (target.segment) setScene(setSegmentColors(sc, [target.segment], next));
    else if (target.line) setScene(setLineColors(sc, [target.line], next));
    else setScene(setPointColors(sc, [target.name], next));
  }, [setScene]);

  // --- клики по чертежу -----------------------------------------------------
  const handleClick = useCallback(({ x, y, frame, shiftKey }) => {
    if (tool === 'rotate' || (replay && tool !== 'attention' && tool !== 'view' && tool !== 'extract' && tool !== 'measure')) return;
    const r = toolClick(tool, pending, buildHit(frame, x, y, shiftKey, model, tool), model, {
      circleMode, circleRadius, frame: activeFrame, pointLength, vectorSign, bySteps,
    });
    if (r.error) showNotice('error', r.error);
    setPending(r.pending);
    if (['angleMark', 'angle', 'dihedral'].includes(r.op?.type)) {
      const op = { ...r.op };
      if (angleLabel.trim()) op.label = angleLabel.trim().slice(0, 12);
      if (angleArcs > 1) op.arcs = angleArcs;
      commit(op);
    } else if (r.op?.type === 'lengthMark') {
      const text = lengthLabelText(lengthText);
      if (!text) showNotice('error', 'Впишите подпись в поле над чертежом: 4, √17, h, a√3');
      else commit(lengthDim ? { ...r.op, text, dim: true } : { ...r.op, text });
    } else if (r.op) commit(r.op);
    if (r.hide) toggleHidden(r.hide);
    if (r.attention) attention(r.attention);
    if (r.rename) setRenameTarget(r.rename.name);
    if (r.erase) deleteStep(r.erase.opId);
    if (r.measure) addMeasure(r.measure);
    if (r.view) {
      // Вид перпендикулярно плоскости — и сразу обратно к вращению.
      setCamera((c) => cameraFacing(r.view.normal, c));
      selectTool('rotate');
    }
    if (r.extract) {
      setAside({ type: 'flat', key: r.extract });
      selectTool('rotate');
    }
    if (r.paint) togglePaint(r.paint, paintColor);
  }, [tool, pending, model, commit, showNotice, attention, replay, paintColor, toggleHidden, togglePaint, selectTool, addMeasure, angleLabel, angleArcs, lengthText, lengthDim, circleMode, circleRadius, activeFrame, pointLength, vectorSign, bySteps]);

  // --- пошаговый показ ----------------------------------------------------------
  const stepsTotal = scene.ops.length;
  const goStep = useCallback((k) => {
    const n = Math.max(0, Math.min(stepsTotal, k));
    setViewStep(n);
    setPending([]);
    if (n > 0) setFlashStep(n - 1);
  }, [stepsTotal]);
  // Отменили шаг во время показа — показ не может стоять дальше последнего.
  useEffect(() => { setViewStep((v) => (v > stepsTotal ? stepsTotal : v)); }, [stepsTotal]);
  const exitReplay = useCallback(() => setViewStep(null), []);

  const saveNote = () => {
    if (!editNote) return;
    const text = editNote.text.trim().slice(0, 300);
    setScene((sc) => ({
      ...sc,
      ops: sc.ops.map((o) => {
        if (o.id !== editNote.opId) return o;
        const next = { ...o };
        if (text) next.note = text; else delete next.note;
        return next;
      }),
    }));
    setEditNote(null);
  };

  const hoverKey = useRef('');
  const handleHover = useCallback(({ x, y, frame }) => {
    const over = pickPoint(frame, x, y);
    setHoverMovable(!!(over && draggableOp(sceneRef.current, over)));
    if (tool === 'rotate') {
      if (hoverKey.current) { hoverKey.current = ''; setHover(null); }
      return;
    }
    const target = chooseHit(tool, pending, buildHit(frame, x, y, false, null, tool));
    const key = target ? `${target.kind}:${target.name || target.id}` : '';
    if (key !== hoverKey.current) {
      hoverKey.current = key;
      setHover(target);
    }
  }, [tool, pending]);

  const highlight = useMemo(() => {
    const points = new Set();
    const lines = new Set();
    const faces = new Set();
    const polys = new Set();
    for (const p of [...pending, hover].filter(Boolean)) {
      if (p.kind === 'point') points.add(p.name);
      if (p.kind === 'line' || p.kind === 'circle') lines.add(p.id);
      if (p.kind === 'face') faces.add(p.id);
      if (p.kind === 'poly') polys.add(p.id);
    }
    if (dragging) points.add(dragging);
    const hovered = measureHover && measures.find((m) => m.id === measureHover);
    if (hovered) measurePoints(hovered, model).forEach((n) => points.add(n));
    return { points, lines, faces, polys };
  }, [pending, hover, dragging, measureHover, measures, model]);

  const completePending = useCallback(() => {
    const r = finishPending(tool, pending, model, circleMode);
    setPending(r.pending);
    if (r.op) commit(r.op);
    return Boolean(r.op);
  }, [tool, pending, model, circleMode, commit]);

  // --- клавиатура -----------------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !typing) {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        setLibOpen(true);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (replay) exitReplay(); else selectTool('rotate');
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (replay && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        goStep(viewStep + (e.key === 'ArrowRight' ? 1 : -1));
        return;
      }
      if (e.key === 'Enter') {
        if (completePending()) e.preventDefault();
        return;
      }
      const t = TOOLS.find((x) => e.code === `Key${x.hot}` || e.code === `Digit${x.hot}`);
      if (t) selectTool(t.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, selectTool, replay, exitReplay, goStep, viewStep, completePending]);

  // --- строка команд ----------------------------------------------------------
  const runCommand = () => {
    const r = parseCommand(cmd, model);
    if (r.error) { setCmdError(r.error); return; }
    setCmdError('');
    if (r.action === 'undo') { undo(); setCmd(''); return; }
    if (r.action === 'measure') { addMeasure(r.measure); setCmd(''); return; }
    if (r.action === 'color') {
      const res = applyColorCommand(scene, r);
      if (res.error) { setCmdError(res.error); return; }
      setScene(res.scene);
      setCmd('');
      return;
    }
    if (r.action === 'hide') {
      const res = applyHideCommand(scene, r);
      if (res.error) { setCmdError(res.error); return; }
      setScene(res.scene);
      setCmd('');
      return;
    }
    if (r.action === 'rename') {
      const res = renamePoint(scene, r.from, r.to);
      if (res.error) { setCmdError(res.error); return; }
      setScene(res.scene);
      setCmd('');
      return;
    }
    const res = commit(r.op, { quiet: true });
    if (!res.ok) {
      setCmdError(res.error);
      if (isTeachingNotice(res.error)) pushNotice(res.error);
      return;
    }
    if (r.hint) showNotice('info', r.hint);
    setCmd('');
  };

  // Готовое сечение → его построение: шаги встают перед ним, одной записью истории.
  const buildSection = (opId) => {
    const r = expandSection(sceneRef.current, opId);
    if (r.error) { showNotice('error', r.error); return; }
    setScene(r.scene);
    setPending([]);
    showNotice('info', `Сечение построено: добавлено ${r.count} ${plural(r.count, 'шаг', 'шага', 'шагов')}. «Показать по шагам» — листать построение, Ctrl+Z — убрать`);
  };

  // --- журнал -----------------------------------------------------------------
  // Сцену берём из sceneRef: удаление зовёт и инструмент «Удалить» из
  // запомненного обработчика клика.
  const deleteStep = (opId) => {
    const { scene: next, removed } = removeOpCascade(sceneRef.current, opId);
    if (removed.length <= 1) { setScene(next); setPending([]); return; }
    modal.confirm({
      title: `Удалить ${removed.length} ${plural(removed.length, 'шаг', 'шага', 'шагов')}?`,
      content: 'Следом за этим шагом уйдут построения, которые на него опираются.',
      okText: 'Удалить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => { setScene(next); setPending([]); },
    });
  };

  // Правка шага командой: шаг заменяется на месте, дальнейшие пересчитываются.
  const [editCmd, setEditCmd] = useState(null); // { opId, text, error }
  const startStepEdit = (op) => {
    setEditNote(null);
    setEditCmd({ opId: op.id, text: opToCommand(op, model.opsById), error: '' });
  };
  const applyStepEdit = () => {
    if (!editCmd) return;
    const res = editStepCommand(sceneRef.current, editCmd.opId, editCmd.text);
    if (res.error) { setEditCmd({ ...editCmd, error: res.error }); return; }
    setScene(res.scene);
    setEditCmd(null);
    setPending([]);
    if (res.broken.length) {
      showNotice('error', `После правки не строятся шаги ${res.broken.join(', ')} — поправьте их или верните как было (Ctrl+Z)`);
    }
  };

  const clearAll = () => {
    if (!scene.ops.length) return;
    modal.confirm({
      title: 'Очистить построения?',
      content: 'Тело останется, все шаги будут удалены.',
      okText: 'Очистить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => { setScene((s) => ({ ...s, ops: [] })); setPending([]); },
    });
  };

  // --- тело -------------------------------------------------------------------
  const openBody = () => setBodyOpen(true);
  const applyBody = async () => {
    await bodyForm.validateFields();
    const body = bodiesRef.current.spec();
    if (!body) return;
    const apply = () => {
      setScene({ body, ops: [] });
      setCurrentDoc(null);
      setSavedSig('');
      setCamera(DEFAULT_CAMERA);
      setPending([]);
      setBodyOpen(false);
    };
    if (!scene.ops.length) { apply(); return; }
    modal.confirm({
      title: 'Новый чертёж',
      content: 'Текущие построения будут удалены.',
      okText: 'Начать заново',
      cancelText: 'Отмена',
      onOk: apply,
    });
  };

  const loadFromText = (sc, cam) => {
    setScene(sc);
    setCamera(cam);
    setPending([]);
    setViewStep(null);
  };

  // Картинка чертежа: скрытых точек и величин, которые видит только учитель, на ней нет.
  const pictureSvg = () => stereoSvgString(renderStereo(model, camera, PICTURE), { crop: true });
  const savePicture = async (kind) => {
    try {
      if (kind === 'svg') {
        downloadBlob(new Blob([pictureSvg()], { type: 'image/svg+xml' }), 'stereo.svg');
      } else if (kind === 'png') {
        downloadBlob(await svgToPngBlob(pictureSvg()), 'stereo.png');
      } else {
        await copyPng(svgToPngBlob(pictureSvg()));
        message.success('Картинка скопирована — вставьте её в документ или сообщение');
      }
    } catch (e) {
      message.error(e.userText || 'Не получилось сделать картинку — скачайте SVG');
    }
  };
  const pictureMenu = {
    items: [
      { key: 'copy', label: 'Скопировать картинку' },
      { key: 'png', label: 'Скачать PNG' },
      { key: 'svg', label: 'Скачать SVG' },
    ],
    onClick: ({ key }) => savePicture(key),
  };

  const lookBest = () => {
    const view = bestView([model]);
    if (view) setCamera((c) => ({ ...DEFAULT_CAMERA, zoom: c.zoom || 1, ...view }));
    else showNotice('info', 'Лучшего ракурса не нашлось — поверните чертёж мышью');
  };

  const hint = toolHint(tool, pending, circleMode);

  // --- правый клик --------------------------------------------------------------
  // Чертёж изменился или повернулся — меню уже не о том месте.
  useEffect(() => { setCtxMenu(null); }, [scene, camera, replay]);
  const openCtxMenu = ({ x, y, frame }) => {
    setCtxMenu(null);
    if (replay) return;
    const actions = contextActions(model, buildHit(frame, x, y, false, model, 'erase'));
    if (actions) setCtxMenu({ x, y, actions });
  };
  const ctxTitle = ({ kind, name, segment, polyId, erase }) => {
    if (kind === 'point') return `Точка ${prettyName(name)}`;
    if (segment) return `Отрезок ${segment.map(prettyName).join('')}`;
    if (kind === 'line') return 'Прямая';
    const op = model.opsById[polyId] || model.opsById[erase?.opId];
    if (op) return describeOp(op, model.opsById);
    return kind === 'face' ? 'Грань' : 'Плоскость';
  };
  const ctxItems = (a) => {
    const step = a.erase && model.opsById[a.erase.opId];
    return [
      a.hide && !a.hide.line && {
        key: 'hide',
        label: `${isHidden(scene, a.hide, model) ? 'Показать' : 'Скрыть'}${a.segment ? ' отрезок' : ''}`,
        run: () => toggleHidden(a.hide),
      },
      a.hideLine && {
        key: 'hideLine',
        label: `${isHidden(scene, a.hideLine, model) ? 'Показать' : 'Скрыть'} прямую целиком`,
        run: () => toggleHidden(a.hideLine),
      },
      a.rename && { key: 'rename', label: 'Переименовать', run: () => setRenameTarget(a.rename.name) },
      step?.type === 'section' && { key: 'steps', label: 'Построить по шагам', run: () => buildSection(step.id) },
      a.view && { key: 'view', label: 'Посмотреть прямо', run: () => setCamera((c) => cameraFacing(a.view.normal, c)) },
      a.extract && { key: 'extract', label: 'Вынести рядом', run: () => setAside({ type: 'flat', key: a.extract }) },
      a.erase && { key: 'erase', label: 'Удалить', danger: true, run: () => deleteStep(a.erase.opId) },
    ].filter(Boolean);
  };

  // Настройки выбранного инструмента — в строке над чертежом, рядом с подсказкой.
  const toolOptions = (
    <>
      {tool === 'point' && (
        <div className="stereo-angle-style" aria-label="Точка по длине">
          <span>Расстояние от конца:</span>
          <StereoDimensionInput
            size="small"
            aria-label="Расстояние от конца отрезка"
            placeholder="на глаз; или 3, 2√3"
            value={pointLength}
            allowClear
            onChange={(e) => setPointLength(e.target.value)}
          />
          {pointLength.trim() && <span className="stereo-cmd-help">от того конца, к которому ближе клик</span>}
        </div>
      )}

      {tool === 'section' && (
        <div className="stereo-angle-style">
          <Segmented
            size="small"
            aria-label="Как строить сечение"
            value={bySteps ? 'steps' : 'once'}
            options={[{ value: 'once', label: 'Сразу' }, { value: 'steps', label: 'По шагам' }]}
            onChange={(v) => setBySteps(v === 'steps')}
          />
          {bySteps && <span className="stereo-cmd-help">следы и параллельные — отдельными шагами</span>}
        </div>
      )}

      {tool === 'vector' && pending[0]?.kind === 'line' && (
        <div className="stereo-angle-style">
          <Segmented
            size="small"
            aria-label="Что построить из двух векторов"
            value={vectorSign}
            options={[{ value: '+', label: 'Сумма' }, { value: '-', label: 'Разность' }]}
            onChange={setVectorSign}
          />
        </div>
      )}

      {tool === 'circle' && (
        <div className="stereo-angle-style">
          <Segmented
            size="small"
            aria-label="Способ построения окружности"
            value={circleMode}
            options={[
              { value: 'through', label: 'Через три точки' },
              { value: 'center', label: 'По центру' },
              { value: 'radius', label: 'По радиусу' },
            ]}
            onChange={(mode) => {
              setCircleMode(mode);
              setPending([]);
            }}
          />
          {circleMode === 'radius' && (
            <StereoDimensionInput
              size="small"
              aria-label="Радиус окружности"
              placeholder="Например, 2√3"
              value={circleRadius}
              onChange={(e) => setCircleRadius(e.target.value)}
            />
          )}
          {circleMode === 'center' && pending.length === 2 && (
            <Button size="small" onClick={completePending}>Горизонтальная окружность</Button>
          )}
        </div>
      )}

      {tool === 'color' && (
        <div className="stereo-palette" role="radiogroup" aria-label="Цвет точек, прямых и сечений">
          {POINT_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={paintColor === c.key}
              aria-label={c.label}
              title={c.label}
              className={`stereo-palette__swatch${paintColor === c.key ? ' is-active' : ''}`}
              style={{ background: c.hex }}
              onClick={() => setPaintColor(c.key)}
            />
          ))}
          <Button
            size="small"
            type="text"
            disabled={!scene.colors && !scene.lineColors && !scene.segmentColors && !scene.polyColors}
            onClick={() => setScene((sc) => setPolyColors(
              setSegmentColors(
                setLineColors(
                  setPointColors(sc, Object.keys(sc.colors || {}), ''),
                  Object.keys(sc.lineColors || {}),
                  '',
                ),
                Object.keys(sc.segmentColors || {}),
                '',
              ),
              Object.keys(sc.polyColors || {}),
              '',
            ))}
          >
            Снять все
          </Button>
        </div>
      )}

      {(tool === 'angle' || tool === 'dihedral') && (
        <div className="stereo-angle-style" aria-label="Оформление угла">
          <span>Подпись:</span>
          {['', 'α', 'β', 'γ', 'φ'].map((l) => (
            <Button
              key={l || 'none'}
              size="small"
              type={angleLabel === l ? 'primary' : 'default'}
              onClick={() => setAngleLabel(l)}
              style={{ fontFamily: l ? "'Times New Roman', serif" : undefined, fontStyle: l ? 'italic' : undefined }}
            >
              {l || 'нет'}
            </Button>
          ))}
          <Input
            size="small"
            value={['', 'α', 'β', 'γ', 'φ'].includes(angleLabel) ? '' : angleLabel}
            placeholder="своя"
            maxLength={12}
            onChange={(e) => setAngleLabel(e.target.value)}
            style={{ width: 64 }}
            aria-label="Своя подпись угла"
          />
          <span>Дуги:</span>
          <Segmented
            size="small"
            value={angleArcs}
            onChange={setAngleArcs}
            options={[1, 2, 3].map((n) => ({ value: n, label: '◠'.repeat(n) }))}
          />
        </div>
      )}

      {frameTool && (
        <div className="stereo-angle-style" aria-label="Система координат">
          {frames.length === 0 && (
            <>
              <span>Нужна система координат:</span>
              <Button size="small" onClick={() => selectTool('axes')}>Построить оси</Button>
            </>
          )}
          {frames.length === 1 && <span>Система с началом {prettyName(frames[0].center)}</span>}
          {frames.length > 1 && (
            <>
              <span>Система координат:</span>
              <Segmented
                size="small"
                value={activeFrame}
                onChange={setFrameId}
                options={frames.map((f, i) => ({
                  value: f.id,
                  label: `${i + 1}: начало ${prettyName(f.center)}`,
                }))}
              />
            </>
          )}
          {tool === 'coords' && frames.length > 0 && (
            <Button
              size="small"
              disabled={replay}
              onClick={() => commit({ id: newOpId(), type: 'coords', all: true, ...(activeFrame ? { frame: activeFrame } : {}) })}
            >
              Все точки
            </Button>
          )}
        </div>
      )}

      {tool === 'length' && (
        <div className="stereo-angle-style" aria-label="Подпись длины">
          <span>Подпись:</span>
          <Input
            size="small"
            value={lengthText}
            placeholder="4, √17, h, a√3"
            maxLength={16}
            onChange={(e) => setLengthText(e.target.value)}
            style={{ width: 120 }}
            aria-label="Подпись длины"
          />
          <Button size="small" onClick={() => setLengthText((t) => `${t}√`)} title="Корень">√</Button>
          <Segmented
            size="small"
            value={lengthDim ? 'dim' : 'text'}
            onChange={(v) => setLengthDim(v === 'dim')}
            options={[{ value: 'text', label: 'у отрезка' }, { value: 'dim', label: '↔ стрелкой' }]}
          />
        </div>
      )}
    </>
  );

  return (
    <div className={`stereo-editor-wrap${embedded ? ' stereo-embedded' : ''}`}>
      {embedded ? (
        <div className="stereo-embedded__bar">
          <Space wrap size={6}>
            <Button icon={<PlusOutlined />} onClick={openBody}>Тело</Button>
            <Tooltip title="Взять чертёж из библиотеки">
              <Button icon={<BookOutlined />} onClick={() => setLibOpen(true)}>Библиотека</Button>
            </Tooltip>
            <Tooltip title="Чертёж текстом — и обратно">
              <Button icon={<FileTextOutlined />} onClick={() => setTextOpen(true)}>Текст</Button>
            </Tooltip>
            {auth?.aiEnabled && (
              <Tooltip title="Вставьте условие задачи — ИИ составит чертёж, вы проверите">
                <Button icon={<RobotOutlined />} onClick={() => setDraftOpen(true)}>По условию</Button>
              </Tooltip>
            )}
            <Dropdown menu={pictureMenu} trigger={['click']}>
              <Button icon={<PictureOutlined />} aria-label="Картинка" title="Скопировать или скачать картинку" />
            </Dropdown>
            <span className="stereo-cmd-help">{bodyTitle(scene.body)}</span>
          </Space>
          <Space wrap size={10}>
            <Checkbox checked={applyColor} onChange={(e) => setApplyColor(e.target.checked)}>
              Цветной (иначе ч/б — для печати)
            </Checkbox>
            <Button type="primary" onClick={() => onApply?.(scene, camera, { color: applyColor })}>
              {applyLabel}
            </Button>
          </Space>
        </div>
      ) : (
      <WorkspacePageHeader
        icon={<CodeSandboxOutlined />}
        accent="violet"
        title="Стереометрия"
        subtitle={currentDoc
          ? `«${currentDoc.title}»${dirty ? ' · есть несохранённые изменения' : ''} · ${bodyTitle(scene.body)}`
          : `${bodyTitle(scene.body)} · построения вживую`}
        extra={(
          <Space wrap>
            <Tooltip title="Сохранённые чертежи и пособия для учеников (Ctrl+S)">
              <Button icon={<BookOutlined />} onClick={() => setLibOpen(true)}>Библиотека</Button>
            </Tooltip>
            <Button icon={<PlusOutlined />} onClick={openBody}>Новый чертёж</Button>
            <Tooltip title="Блок ```stereo для задачи или теории — и обратно">
              <Button icon={<FileTextOutlined />} onClick={() => setTextOpen(true)}>Текст</Button>
            </Tooltip>
            {auth?.aiEnabled && (
              <Tooltip title="Вставьте условие задачи — ИИ составит чертёж, вы проверите">
                <Button icon={<RobotOutlined />} onClick={() => setDraftOpen(true)}>По условию</Button>
              </Tooltip>
            )}
            <Dropdown menu={pictureMenu} trigger={['click']}>
              <Button icon={<DownloadOutlined />}>Картинка</Button>
            </Dropdown>
          </Space>
        )}
      />
      )}

      <div className="stereo-editor">
        <StereoToolRail tool={tool} onSelect={selectTool} live={live.isLive} replay={replay} />

        <div className="stereo-editor__main">
          <div className="stereo-editor__bar" aria-label="Подсказка и настройки инструмента">
            {/* Высота постоянна: иначе чертёж прыгал бы при смене инструмента. */}
            <div className="stereo-editor__info">
              <span className="stereo-editor__hint" title={replay ? undefined : hint}>
                {replay ? `Показ по шагам: ${viewStep} из ${stepsTotal} · ← → листать · Esc — выйти` : hint}
              </span>
              <div className="stereo-editor__opts">
                {pending.length > 0 && (
                  <Button size="small" onClick={() => setPending([])}>Сбросить выбор (Esc)</Button>
                )}
                {!replay && toolOptions}
              </div>
            </div>
            <Space size={4} className="stereo-editor__undo">
              <Tooltip title="Отменить последний шаг (Ctrl+Z)">
                <Button size="small" icon={<UndoOutlined />} onClick={undo} disabled={!scene.ops.length && !historyRef.current.length} aria-label="Отменить" />
              </Tooltip>
              <Tooltip title="Повторить отменённое (Ctrl+Shift+Z или Ctrl+Y)">
                <Button size="small" icon={<RedoOutlined />} onClick={redo} disabled={!futureRef.current.length} aria-label="Повторить" />
              </Tooltip>
            </Space>
          </div>
          <div
            className="stereo-editor__stage"
            style={{ height: embedded ? 'clamp(360px, 56vh, 720px)' : 'clamp(400px, 64vh, 820px)' }}
          >
            <StereoSectionView
              model={shownModel}
              camera={camera}
              onCameraChange={setCamera}
              onClick={handleClick}
              onHover={handleHover}
              onDoubleClick={({ x, y, frame }) => {
                // Двойной клик по точке — переименовать; по пустому месту — сброс ракурса.
                const name = pickPoint(frame, x, y);
                if (name) setRenameTarget(name);
                else if (tool === 'rotate') setCamera(DEFAULT_CAMERA);
              }}
              onContextMenu={openCtxMenu}
              highlight={highlight}
              flashStep={flashStep}
              pulse={pulse}
              showHidden
              cursor={dragging ? 'grabbing' : hoverMovable ? 'move' : tool === 'rotate' ? 'grab' : 'crosshair'}
              getDragTarget={getDragTarget}
              onDrag={handleDrag}
              sideViews
              aside={aside}
              onAside={setAside}
              onShare={live.streamSide}
            >
              {(split) => !split && (
                <>
                  <div className="stereo-editor__camera">
                    {CAMERA_PRESETS.map((p) => (
                      <Button key={p.key} size="small" title={p.hint} onClick={() => setCamera(p.cam)}>{p.label}</Button>
                    ))}
                    <Button size="small" title="Подобрать поворот: точки не сливаются, сечение не видно ребром" onClick={lookBest}>Удачный</Button>
                    <Tooltip title="Кликните по грани или сечению — взгляд встанет перпендикулярно ей (выносной чертёж)">
                      <Button
                        size="small"
                        type={tool === 'view' ? 'primary' : 'default'}
                        onClick={() => selectTool(tool === 'view' ? 'rotate' : 'view')}
                      >
                        ⊥ На плоскость
                      </Button>
                    </Tooltip>
                  </div>
                  {ctxMenu && (
                    <StereoContextMenu
                      key={`${ctxMenu.x}:${ctxMenu.y}`}
                      at={ctxMenu}
                      title={ctxTitle(ctxMenu.actions)}
                      color={ctxMenu.actions.paint ? colorOf(scene, ctxMenu.actions.paint) : undefined}
                      wholeLine={!!ctxMenu.actions.segment}
                      onColor={(c, { whole }) => togglePaint((whole && ctxMenu.actions.paintLine) || ctxMenu.actions.paint, c)}
                      items={ctxItems(ctxMenu.actions)}
                      onClose={closeCtxMenu}
                    />
                  )}
                </>
              )}
            </StereoSectionView>
            {notice && (
              <div className="stereo-editor__notice">
                <Alert
                  type={notice.type === 'error' ? 'warning' : 'info'}
                  showIcon
                  message={notice.text}
                  closable
                  onClose={() => setNotice(null)}
                />
              </div>
            )}
          </div>

          <div className="stereo-editor__cmd">
            <Space.Compact style={{ width: '100%' }}>
              <Input
                ref={cmdRef}
                value={cmd}
                onChange={(e) => { setCmd(e.target.value); if (cmdError) setCmdError(''); }}
                onPressEnter={runCommand}
                placeholder="Команда: M на AA1 1:2 · MN · X = MN ∩ AC"
                allowClear
                status={cmdError ? 'error' : undefined}
                aria-label="Строка команд"
              />
              <Tooltip title="Справка: инструменты, команды, клавиши (?)">
                <Button icon={<QuestionOutlined />} onClick={() => setHelpOpen(true)} aria-label="Справка по командам" />
              </Tooltip>
            </Space.Compact>
            {cmdError
              ? <div className="stereo-cmd-error">{cmdError}</div>
              : (
                <div className="stereo-cmd-help">
                  <code>M на AA1, AM = 3</code> · <code>прямая K || AB</code> · <code>угол AB1 BC1</code> ·
                  {' '}<code>след MN ABCD</code> · <code>сечение MND по шагам</code> ·
                  {' '}<code>грань AA1C1C</code> · <code>переименовать M K</code>
                </div>
              )}
          </div>
        </div>

        <div className="stereo-editor__panel">
          {!embedded && <StereoLivePanel live={live} camera={camera} />}
          {bodyList.length > 0 && (
            <Space direction="vertical" size={4} role="group" aria-label="Тела на чертеже">
              <strong>Тела на чертеже</strong>
              <Space wrap size={[12, 4]}>
                {bodyList.map((part, i) => (
                  <Checkbox
                    key={i}
                    checked={!model.hiddenBodies.has(i)}
                    onChange={(e) => setScene((sc) => setBodyHidden(sc, i, !e.target.checked))}
                  >
                    {i + 1}. {BODY_KINDS[part.kind].label}
                  </Checkbox>
                ))}
              </Space>
            </Space>
          )}
          {(scene.ops.length > 0 || bodyList.length > 0) && (
            <StereoSlider scene={scene} disabled={replay} onStart={startSlide} onChange={slide} onEnd={endSlide} />
          )}
          {(measures.length > 0 || tool === 'measure') && (
            <StereoMeasures
              model={model}
              measures={measures}
              onRemove={(id) => setMeasures((list) => list.filter((m) => m.id !== id))}
              onClear={() => setMeasures([])}
              onHover={setMeasureHover}
            />
          )}

          <div>
            <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong>Шаги построения</strong>
              <Space size={4}>
                <Tooltip title="Очистить построения">
                  <Button size="small" icon={<DeleteOutlined />} onClick={clearAll} disabled={!scene.ops.length} />
                </Tooltip>
              </Space>
            </Space>
            {stepsTotal > 0 && (
              <div className="stereo-replay">
                {replay ? (
                  <>
                    <Button size="small" icon={<LeftOutlined />} onClick={() => goStep(viewStep - 1)} disabled={viewStep <= 0} aria-label="Предыдущий шаг" />
                    <span className="stereo-replay__pos">Шаг {viewStep} из {stepsTotal}</span>
                    <Button size="small" icon={<RightOutlined />} onClick={() => goStep(viewStep + 1)} disabled={viewStep >= stepsTotal} aria-label="Следующий шаг" />
                    <Button size="small" onClick={exitReplay}>Всё построение</Button>
                  </>
                ) : (
                  <Button size="small" icon={<PlayCircleOutlined />} onClick={() => goStep(0)} block>
                    Показать по шагам{live.isLive ? ' (ученики увидят то же)' : ''}
                  </Button>
                )}
              </div>
            )}
            {model.steps.length === 0 ? (
              <div className="stereo-cmd-help">
                Пока пусто. Выберите инструмент слева или напишите команду —
                новые точки и прямые появятся на чертеже.
              </div>
            ) : (
              <ol className="stereo-steps">
                {model.steps.map((st) => (
                  <li
                    key={st.op.id || st.index}
                    className={[
                      'stereo-step',
                      flashStep === st.index ? 'is-flash' : '',
                      replay && st.index >= viewStep ? 'is-future' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => (replay ? goStep(st.index + 1) : setFlashStep(st.index))}
                  >
                    <span className="stereo-step__no">{st.index + 1}</span>
                    <span
                      className="stereo-step__text"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (opToCommand(st.op, model.opsById)) startStepEdit(st.op);
                      }}
                    >
                      {editCmd && editCmd.opId === st.op.id ? (
                        <>
                          <Input
                            size="small"
                            autoFocus
                            className="stereo-step__cmd"
                            aria-label="Команда шага"
                            value={editCmd.text}
                            status={editCmd.error ? 'error' : undefined}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditCmd({ ...editCmd, text: e.target.value, error: '' })}
                            onPressEnter={applyStepEdit}
                            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditCmd(null); } }}
                          />
                          {editCmd.error
                            ? <div className="stereo-cmd-error">{editCmd.error}</div>
                            : <div className="stereo-cmd-help">Enter — заменить шаг, Esc — отмена</div>}
                        </>
                      ) : describeOp(st.op, model.opsById)}
                      {/* Величина угла — только учителю: ученикам в эфир не уходит. */}
                      {st.ok && st.created.value && (
                        <Tooltip
                          title={FRAME_OPS.includes(st.op.type)
                            ? 'Подписано на чертеже — видно и ученикам'
                            : 'Видно только вам — на чертёж и ученикам не попадает'}
                        >
                          <span className="stereo-step__value">{st.created.value}</span>
                        </Tooltip>
                      )}
                      {!st.ok && <div className="stereo-cmd-error">{st.error}</div>}
                      {editNote && editNote.opId === st.op.id ? (
                        <Input
                          size="small"
                          autoFocus
                          value={editNote.text}
                          maxLength={300}
                          placeholder="Подпись к шагу — её увидят ученики"
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setEditNote({ ...editNote, text: e.target.value })}
                          onPressEnter={(e) => e.target.blur()}
                          onBlur={saveNote}
                          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditNote(null); } }}
                        />
                      ) : st.op.note && <div className="stereo-step__note">{st.op.note}</div>}
                    </span>
                    {st.op.type === 'section' && st.ok && !replay && (
                      <Tooltip title="Построить это сечение по шагам">
                        <Button
                          className="stereo-step__del"
                          size="small"
                          type="text"
                          icon={<OrderedListOutlined />}
                          onClick={(e) => { e.stopPropagation(); buildSection(st.op.id); }}
                          aria-label="Построить сечение по шагам"
                        />
                      </Tooltip>
                    )}
                    <Tooltip title={opToCommand(st.op, model.opsById) ? 'Изменить команду шага (или двойной клик)' : 'Этот шаг текстом не выражается'}>
                      <Button
                        className="stereo-step__del"
                        size="small"
                        type="text"
                        icon={<CodeOutlined />}
                        disabled={!opToCommand(st.op, model.opsById)}
                        onClick={(e) => { e.stopPropagation(); startStepEdit(st.op); }}
                        aria-label="Изменить команду шага"
                      />
                    </Tooltip>
                    <Tooltip title="Подпись к шагу">
                      <Button
                        className="stereo-step__del"
                        size="small"
                        type="text"
                        icon={<EditOutlined />}
                        onClick={(e) => { e.stopPropagation(); setEditNote({ opId: st.op.id, text: st.op.note || '' }); }}
                        aria-label="Подпись к шагу"
                      />
                    </Tooltip>
                    <Button
                      className="stereo-step__del"
                      size="small"
                      type="text"
                      icon={<DeleteOutlined />}
                      onClick={(e) => { e.stopPropagation(); deleteStep(st.op.id); }}
                      aria-label="Удалить шаг"
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>

      <RenamePointModal
        name={renameTarget}
        scene={scene}
        onClose={() => setRenameTarget(null)}
        onApply={(next) => {
          setScene(next);
          setRenameTarget(null);
          setPending([]);
        }}
      />

      <StereoLibrary
        open={libOpen}
        onClose={() => setLibOpen(false)}
        scene={scene}
        camera={camera}
        currentDoc={currentDoc}
        dirty={dirty}
        canEdit={!!auth?.canEdit}
        onSaved={onSaved}
        onOpen={(rec) => {
          const sc = rec.scene?.body && Array.isArray(rec.scene.ops)
            ? withOpIds(rec.scene)
            : { body: DEFAULT_BODY, ops: [] };
          setScene(sc);
          setCamera(rec.camera ? { ...DEFAULT_CAMERA, ...rec.camera } : DEFAULT_CAMERA);
          setCurrentDoc({ id: rec.id, title: rec.title });
          setSavedSig(JSON.stringify(sc));
          setPending([]);
          setViewStep(null);
        }}
      />

      <StereoHelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onInsert={(text) => {
          setCmd(text);
          setCmdError('');
          setTimeout(() => cmdRef.current?.focus(), 0);
        }}
      />
      <StereoDraftModal
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        statement={statement}
        onLoad={loadFromText}
      />
      <StereoTextModal
        open={textOpen}
        onClose={() => setTextOpen(false)}
        scene={scene}
        camera={camera}
        onLoad={loadFromText}
      />

      <Modal
        title="Новый чертёж"
        open={bodyOpen}
        onOk={applyBody}
        onCancel={() => setBodyOpen(false)}
        okText="Создать"
        cancelText="Отмена"
        width={760}
        destroyOnHidden
      >
        <StereoBodiesForm ref={bodiesRef} form={bodyForm} body={scene.body} />
      </Modal>
    </div>
  );
}
