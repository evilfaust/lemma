import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Alert, App, Button, Checkbox, Input, InputNumber, Segmented, Select, Space, Tooltip,
} from 'antd';
import {
  DeleteOutlined, DownloadOutlined, PlusOutlined, UndoOutlined, EditOutlined, LeftOutlined,
  RightOutlined, PlayCircleOutlined, FileTextOutlined, QuestionOutlined, ExpandOutlined, RedoOutlined,
  BorderInnerOutlined, RadiusSettingOutlined, BookOutlined, CodeOutlined, EyeOutlined, EyeInvisibleOutlined,
  PrinterOutlined, ZoomInOutlined, ZoomOutOutlined,
} from '@ant-design/icons';
import { WorkspacePageHeader } from '../workspace/ui';
import PlanimCanvas from './PlanimCanvas';
import PlanimTextModal from './PlanimTextModal';
import PlanimHelpModal from './PlanimHelpModal';
import PlanimFigureModal from './PlanimFigureModal';
import PlanimMarkTextModal from './PlanimMarkTextModal';
import PlanimProperties from './PlanimProperties';
import PlanimTransformPanel from './PlanimTransformPanel';
import PlanimPrintPreview from './PlanimPrintPreview';
import DrawingSlider from '../shared/DrawingSlider';
import StereoLibrary from '../stereo/StereoLibrary';
import { useOptionalAuth } from '../../contexts/AuthContext';
import {
  evaluateScene, tryAppendOps, removeOpCascade, applyAction,
  parseCommand, describeOp, opToCommand, editStepCommand, stepOfTarget, freeOrigin, figureOps, figureVertexCount, nextFreeNames,
  TOOLS, toolHint, toolClick, finishPending, chooseHit,
  pickPoint, pickLines, pickCircle, pickPoly, pickLabel, pickMarkText, pickMark, pickCurve, gridStep, HIDEABLE_OPS,
  setMarkTextPosition, setMarkText, markTextOf,
  draggableOp, dragTarget, dragPosition, setOpPosition, labelAngleAt, snapPosition, snapWorld,
  setPointColors, setSegStyles, setOpStyle, setLabelAngle, setHidden, newOpId, renamePoint, normalizePointName, segKey,
  POINT_COLORS, planimFrame, planimSvgString, clampView,
  sliderTargets, applySlider, SLIDER_GROUPS, TRANSFORM_KINDS, SIZED_MODES, CIRCLE_MODES, VECTOR_MODES, setPlay, playable,
} from '../../utils/planim';
import {
  selectionAt, targetForStep, selectionTitle, updateObject, previewConstruction, snapCaption, measureInfo,
} from '../../utils/planim/workspace';
import { transformSelection, selectionClosure } from '../../utils/planim/transform';
import '../stereo/stereo.css';
import './planim.css';

const DRAFT_KEY = 'planim.editor.v1';
const GROUP_TOOLS_KEY = 'planim.groupTools.v1';
const GROUPS = [...new Set(TOOLS.map((t) => t.group))];
// Подписи групп на узкой полосе слева.
const GROUP_SHORT = {
  Точки: 'Точки', Линии: 'Линии', Построения: 'Постр.', Окружности: 'Окружн.', Пометки: 'Пометки', Оформление: 'Вид',
};
const EMPTY = { ops: [] };
const optionsOf = (dict) => Object.entries(dict).map(([value, label]) => ({ value, label }));
const TRANSFORM_OPTIONS = optionsOf(TRANSFORM_KINDS);
const WEIGHT_OPTIONS = [{ value: 'bold', label: 'Толстая' }, { value: 'thin', label: 'Тонкая' }];

function withIds(scene) {
  const ops = (scene?.ops || []).filter((o) => o && typeof o === 'object').map((o) => (o.id ? o : { ...o, id: newOpId() }));
  return { ...scene, ops };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!Array.isArray(d?.scene?.ops)) return null;
    const scene = withIds(d.scene);
    evaluateScene(scene); // битый черновик не должен ронять страницу
    return { ...d, scene };
  } catch {
    return null;
  }
}

/** Что под курсором: точка, линии, окружность, заливка и место на плоскости. */
function buildHit(frame, x, y, { shift = false, alt = false } = {}) {
  const point = pickPoint(frame, x, y);
  const hits = pickLines(frame, x, y);
  const toLine = (h) => {
    const t = ((h.pos.x - h.line.p.x) * h.line.u.x + (h.pos.y - h.line.p.y) * h.line.u.y)
      / (h.line.u.x * h.line.u.x + h.line.u.y * h.line.u.y);
    const px = Math.hypot(h.line.u.x, h.line.u.y) * frame.scale;
    return { id: h.line.id, ref: h.line.ref, ...snapPosition(t, px), pos: h.pos, p: h.line.p, u: h.line.u };
  };
  const line = hits[0] ? toLine(hits[0]) : null;
  // Вторая линия в перекрестье — не лежащая на той же прямой.
  const second = hits[0] && hits.slice(1).find((h) => {
    const a = hits[0].line.u;
    const b = h.line.u;
    return Math.abs(a.x * b.y - a.y * b.x) > 1e-9 * Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
  });
  const c = pickCircle(frame, x, y);
  const poly = pickPoly(frame, x, y);
  const raw = frame.toWorld(x, y);
  return {
    point,
    line,
    line2: second ? toLine(second) : null,
    circle: c ? { id: c.circle.id, ref: c.circle.ref, angle: c.angle } : null,
    poly: poly ? { id: poly.id } : null,
    pos: snapWorld(raw, alt ? 0 : gridStep(frame.scale) / 2),
    raw,
    shift,
    free: alt,
  };
}

/**
 * Редактор планиметрических чертежей. План — PLANIM_PLAN.md.
 * Учитель строит кликами или строкой команд; журнал шагов справа.
 *
 * @param embedded     — редактор внутри окна (задача, теория, геометрия): без
 *                       черновика страницы, с кнопкой «применить»
 * @param initialScene — сцена для правки (открытый блок ```planim)
 * @param onApply      — (scene, { color, grid }) → вставить/обновить чертёж
 */
export default function PlanimEditor({
  embedded = false, initialScene = null, initialColor = false, initialGrid = false,
  onApply, applyLabel = 'Вставить',
} = {}) {
  const { modal } = App.useApp();
  const panelId = useId();
  const draft = useMemo(() => {
    if (!embedded) return loadDraft();
    return initialScene ? { scene: withIds(initialScene) } : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [applyColor, setApplyColor] = useState(initialColor);
  const [applyGrid, setApplyGrid] = useState(initialGrid);
  const [scene, setSceneRaw] = useState(() => draft?.scene || EMPTY);
  // Отмена — по истории сцен: откатывает и шаги, и перемещения точек.
  const historyRef = useRef([]);
  const futureRef = useRef([]);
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

  const [view, setView] = useState(null); // null — вписать (холст вернёт посчитанный вид)
  const [showGrid, setShowGrid] = useState(() => draft?.showGrid !== false);
  const [tool, setTool] = useState('move');
  // Полоса инструментов слева: кнопка на группу, состав группы — во всплывающей
  // панели. Группа помнит последний выбранный инструмент.
  const [flyout, setFlyout] = useState(null);
  const [groupTools, setGroupTools] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GROUP_TOOLS_KEY));
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(GROUP_TOOLS_KEY, JSON.stringify(groupTools)); } catch { /* приватный режим */ }
  }, [groupTools]);
  const railRef = useRef(null);
  useEffect(() => {
    if (!flyout) return undefined;
    const close = (e) => { if (!railRef.current?.contains(e.target)) setFlyout(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [flyout]);
  const [panelTab, setPanelTab] = useState('properties');
  const [focusName, setFocusName] = useState(0);
  const [ctxMenu, setCtxMenu] = useState(null); // { x, y, target } — меню по правому клику
  const ctxMenuRef = useRef(null);
  ctxMenuRef.current = ctxMenu;
  const flyoutRef = useRef(null);
  flyoutRef.current = flyout;
  const deleteRef = useRef(null); // Delete — удалить выбранное (ставится ниже, когда известен выбор)
  useEffect(() => {
    if (!ctxMenu) return undefined;
    const close = (e) => { if (!e.target.closest?.('.planim-ctxmenu')) setCtxMenu(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [ctxMenu]);
  const [selection, setSelection] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [transformOpen, setTransformOpen] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [candidatesAt, setCandidatesAt] = useState(null);
  const [candidateAdd, setCandidateAdd] = useState(false);
  const [previewHit, setPreviewHit] = useState(null);
  const [pending, setPending] = useState([]);
  const [hover, setHover] = useState(null);
  const [hoverMovable, setHoverMovable] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [notice, setNotice] = useState(null);
  const [flashStep, setFlashStep] = useState(null);
  const [cmd, setCmd] = useState('');
  const cmdRef = useRef(null);
  const [cmdError, setCmdError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [figureOpen, setFigureOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  // Подпись: { create: true, at } — новая надпись, { opId } — правка готовой
  const [markTarget, setMarkTarget] = useState(null);
  const [paintColor, setPaintColor] = useState('red');
  const [toolOpts, setToolOpts] = useState({ arcs: 1, angleLabel: '', ticks: 1, measureText: '', angleLive: false, external: false, tripoint: 'ortho', transform: 'axis', rotateAngle: 90, scaleRatio: 2,
    sized: 'line', sizedAngle: 30, sizedLength: 3, sizedLength2: 3, circleMode: 'through', circleRadius: 2, vecops: 'sum',
    radiusKind: 'r', radiusText: '', ratioText: '', lineLabel: '', weight: 'bold', hatch: false, measureDim: false, altitudeLabel: false, bigArc: false, arcLabel: false,
  });
  const [libOpen, setLibOpen] = useState(false);
  const auth = useOptionalAuth();
  // Открытый из библиотеки чертёж и «подпись» сохранённого состояния — по ней
  // видно, есть ли несохранённые изменения.
  const [currentDoc, setCurrentDoc] = useState(() => draft?.doc || null);
  const [savedSig, setSavedSig] = useState(() => draft?.savedSig || '');

  const model = useMemo(() => evaluateScene(scene), [scene]);
  // Пошаговый показ: null — всё построение, число — сколько шагов видно.
  const [viewStep, setViewStep] = useState(null);
  const replay = viewStep != null;
  const shownModel = useMemo(
    () => (replay ? evaluateScene(scene, { upTo: viewStep }) : model),
    [replay, scene, viewStep, model],
  );
  const [editNote, setEditNote] = useState(null); // { opId, text }
  // Правка шага командой: { opId, text, error }. Шаг заменяется на месте.
  const [editCmd, setEditCmd] = useState(null);
  const stepsRef = useRef(null);

  // Черновик переживает перезагрузку страницы.
  useEffect(() => {
    if (embedded) return undefined;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ scene, showGrid, doc: currentDoc, savedSig }));
      } catch { /* приватный режим */ }
    }, 300);
    return () => clearTimeout(t);
  }, [scene, showGrid, currentDoc, savedSig, embedded]);

  const sceneSig = useMemo(() => JSON.stringify(scene), [scene]);
  const dirty = currentDoc ? sceneSig !== savedSig : scene.ops.length > 0;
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
  const showNotice = useCallback((type, text) => {
    clearTimeout(noticeTimer.current);
    setNotice({ type, text });
    noticeTimer.current = setTimeout(() => setNotice(null), type === 'error' ? 8000 : 5000);
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  /** Добавить операции в журнал; ошибка — объяснение вместо шага. */
  const commit = useCallback((ops, { quiet = false, after = [] } = {}) => {
    const r = tryAppendOps(sceneRef.current, ops);
    if (!r.ok) {
      if (!quiet) showNotice('error', r.error);
      return r;
    }
    // У составной команды — оформление новых шагов (пунктир сторон параллелограмма).
    setScene(after.reduce((sc, style) => applyAction(sc, style).scene || sc, r.scene));
    setFlashStep(r.scene.ops.length - 1);
    if (r.note) showNotice('info', r.note);
    return r;
  }, [setScene, showNotice]);

  const undo = useCallback(() => {
    setPending([]);
    setEditCmd(null);
    setPreviewHit(null);
    setCandidates([]);
    const prev = historyRef.current.pop();
    const current = sceneRef.current;
    // Черновик после перезагрузки истории не имеет — снимаем последний шаг.
    const next = prev || (current.ops.length ? { ...current, ops: current.ops.slice(0, -1) } : current);
    if (next === current) return;
    futureRef.current.push(current);
    sceneRef.current = next;
    setSceneRaw(next);
  }, []);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(sceneRef.current);
    sceneRef.current = next;
    setSceneRaw(next);
    setPending([]);
    setEditCmd(null);
    setPreviewHit(null);
    setCandidates([]);
  }, []);

  const chooseSelection = useCallback((target) => {
    setSelection(target);
    setSelectedIds(target ? [target.opId] : []);
    setTransformOpen(false);
    setCandidates([]);
    setPanelTab('properties');
  }, []);

  /** Точка — в свойства справа, курсор в поле имени (двойной клик по точке). */
  const selectPoint = useCallback((name) => {
    const opId = stepOfTarget(evaluateScene(sceneRef.current), { kind: 'point', name });
    if (!opId) return;
    chooseSelection({ kind: 'point', name, opId });
    setFocusName((n) => n + 1);
  }, [chooseSelection]);

  const toggleSelection = useCallback((target) => {
    setSelectedIds((ids) => ids.includes(target.opId) ? ids.filter((id) => id !== target.opId) : [...ids, target.opId]);
    setSelection(target);
    setTransformOpen(true);
  }, []);

  // --- перемещение точек и букв -------------------------------------------------
  const getDragTarget = useCallback((pt, frame) => {
    if (replay) return null;
    const name = pickPoint(frame, pt.x, pt.y);
    if (tool === 'move' && selectedIds.length > 1) {
      const targets = selectionAt(frame, model, pt.x, pt.y);
      const closure = new Set(selectionClosure(sceneRef.current, selectedIds).map((op) => op.id));
      const target = targets.find((t) => closure.has(t.opId));
      if (target) return { kind: 'group', opIds: selectedIds, at: frame.toWorld(pt.x, pt.y) };
    }
    if (name) {
      const op = draggableOp(sceneRef.current, name);
      return op ? dragTarget(model, op) : null;
    }
    // Подпись пометки тянется в любом инструменте: короткий клик по ней
    // остаётся кликом инструмента, сдвиг — перетаскивание.
    const mark = pickMarkText(frame, pt.x, pt.y);
    if (mark) {
      return {
        kind: 'mark', name: null, opId: mark.opId,
        grab: { dx: pt.x - mark.x, dy: pt.y - (mark.y - 5) },
      };
    }
    if (tool !== 'move') return null;
    const label = pickLabel(frame, pt.x, pt.y);
    if (label) return { kind: 'label', name: label.name, label };
    const targets = selectionAt(frame, model, pt.x, pt.y);
    const target = targets.find((t) => selectedIds.includes(t.opId)) || targets[0];
    return target ? { kind: 'group', opIds: selectedIds.includes(target.opId) ? selectedIds : [target.opId], at: frame.toWorld(pt.x, pt.y) } : null;
  }, [model, replay, tool, selectedIds]);

  const droppedRef = useRef(false);
  const dragBaseRef = useRef(null);
  const handleDrag = useCallback(({ phase, x, y, frame, target, altKey }) => {
    if (phase === 'start') {
      dragBaseRef.current = sceneRef.current;
      pushHistory(sceneRef.current);
      setPending([]);
      setPreviewHit(null);
      setCandidates([]);
      if (target.kind === 'group') {
        setSelectedIds(target.opIds);
        const first = evaluateScene(sceneRef.current).steps.find((s) => s.op.id === target.opIds[0]);
        if (first) setSelection(targetForStep(first));
        setTransformOpen(target.opIds.length > 1);
        setPanelTab('properties');
      }
      if (target.opId) setSelection(target.kind === 'mark'
        ? { kind: 'mark', id: target.opId, opId: target.opId }
        : { kind: 'point', name: target.name, opId: target.opId });
      setDragging(target.name || '#mark'); // у подписи имени нет — курсор всё равно «тащу»
      return;
    }
    if (phase === 'end') {
      droppedRef.current = true;
      setDragging(null);
      dragBaseRef.current = null;
      return;
    }
    let next;
    if (target.kind === 'group') {
      const pos = frame.toWorld(x, y);
      const result = transformSelection(dragBaseRef.current, target.opIds, { dx: pos.x - target.at.x, dy: pos.y - target.at.y });
      if (result.error) return;
      next = result.scene;
    } else if (target.kind === 'mark') {
      // Центр подписи — там, где его держит курсор (с поправкой на место захвата).
      next = setMarkTextPosition(sceneRef.current, target.opId, frame.toWorld(x - target.grab.dx, y - target.grab.dy));
    } else if (target.kind === 'label') {
      next = setLabelAngle(sceneRef.current, target.name, labelAngleAt(target.label, x, y));
    } else {
      const pos = dragPosition(target, frame, x, y, { step: altKey ? 0 : gridStep(frame.scale) / 2 });
      if (!pos) return;
      next = setOpPosition(sceneRef.current, target.opId, pos);
    }
    sceneRef.current = next;
    setSceneRaw(next);
  }, [pushHistory]);

  // --- ползунок -----------------------------------------------------------------
  // Всё движение считается от сцены, с которой его начали: одна запись в истории.
  const slideBase = useRef(null);
  const startSlide = () => {
    slideBase.current = sceneRef.current;
    pushHistory(sceneRef.current);
    setPending([]);
    setPreviewHit(null);
    setDragging('#slider');
  };
  const slide = (key, value) => {
    const next = applySlider(slideBase.current || sceneRef.current, key, value);
    if (!next) return; // такой фигуры нет — остаёмся на последней возможной
    sceneRef.current = next;
    setSceneRaw(next);
  };
  const endSlide = () => {
    slideBase.current = null;
    droppedRef.current = true;
    setDragging(null);
  };

  // После сдвига точки часть построений могла перестать строиться
  // (прямые стали параллельны) — говорим об этом сразу.
  useEffect(() => {
    if (dragging || !droppedRef.current) return;
    droppedRef.current = false;
    const broken = model.steps.filter((st) => !st.ok);
    if (broken.length) showNotice('error', `Шаг ${broken[0].index + 1} теперь не строится: ${broken[0].error}`);
  }, [dragging, model, showNotice]);

  const selectTool = useCallback((key) => {
    setTool(key);
    const group = TOOLS.find((t) => t.key === key)?.group;
    if (group && key !== 'move') setGroupTools((g) => (g[group] === key ? g : { ...g, [group]: key }));
    setFlyout(null);
    setCtxMenu(null);
    setPending([]);
    setHover(null);
    setPreviewHit(null);
    setCandidates([]);
  }, []);

  // --- правка шага командой ---------------------------------------------------
  // Клик «Правкой» / двойной клик по объекту / кнопка в журнале → команда шага
  // открывается в журнале на месте; Enter заменяет шаг, дальнейшие пересчитываются.
  const startStepEdit = useCallback((opId) => {
    const sc = sceneRef.current;
    const idx = sc.ops.findIndex((o) => o.id === opId);
    const text = idx >= 0 ? opToCommand(sc.ops[idx]) : '';
    if (!text) { showNotice('error', 'Этот шаг командой не выражается — его можно только удалить'); return; }
    setEditNote(null);
    setPanelTab('steps');
    setPending([]);
    setEditCmd({ opId, text, error: '' });
    setFlashStep(idx);
    setTimeout(() => {
      stepsRef.current?.querySelector(`[data-op-id="${opId}"]`)?.scrollIntoView?.({ block: 'nearest' });
    }, 0);
  }, [showNotice]);

  // Скрыть / показать всё, что нарисовал шаг (глаз в журнале, «Скрыть» по объекту).
  const toggleStepHidden = useCallback((opId) => {
    const sc = sceneRef.current;
    const op = sc.ops.find((o) => o.id === opId);
    if (!op || !HIDEABLE_OPS.has(op.type)) return;
    setScene(setOpStyle(sc, [opId], { hidden: !op.hidden }));
  }, [setScene]);

  const applyStepEdit = () => {
    if (!editCmd) return;
    const res = editStepCommand(sceneRef.current, editCmd.opId, editCmd.text);
    if (res.error) { setEditCmd({ ...editCmd, error: res.error }); return; }
    setScene(res.scene);
    setEditCmd(null);
    setPending([]);
    const idx = res.scene.ops.findIndex((o) => o.id === editCmd.opId);
    if (idx >= 0) setFlashStep(idx);
    if (res.broken.length) {
      showNotice('error', `После правки не строятся шаги ${res.broken.join(', ')} — поправьте их или верните как было (Ctrl+Z)`);
    }
  };

  /** Подпись — в окно правки; у площади и периметра правится не текст, а свойства. */
  const openMark = useCallback((opId) => {
    if (sceneRef.current.ops.find((o) => o.id === opId)?.type === 'metric') chooseSelection({ kind: 'mark', id: opId, opId });
    else setMarkTarget({ opId });
  }, [chooseSelection]);

  // --- клики по чертежу -----------------------------------------------------
  const handleClick = useCallback(({ x, y, frame, shiftKey, altKey, ctrlKey, metaKey }) => {
    setPreviewHit(null);
    setCtxMenu(null);
    if (replay) return;
    if (tool === 'move' || tool === 'edit') {
      const targets = selectionAt(frame, model, x, y);
      if (targets.length > 1) {
        setCandidates(targets);
        setCandidatesAt({ x, y });
        setCandidateAdd(!!(shiftKey || ctrlKey || metaKey));
        return;
      }
      if (targets[0] && (shiftKey || ctrlKey || metaKey)) { toggleSelection(targets[0]); setPanelTab('properties'); }
      else chooseSelection(targets[0] || null);
      return;
    }
    const curve = pickCurve(frame, x, y);
    if (curve && ['hide', 'color', 'dash', 'weight'].includes(tool)) {
      const op = sceneRef.current.ops.find((o) => o.id === curve.id);
      const patch = tool === 'hide' ? { hidden: !op.hidden } : tool === 'dash' ? { dash: !op.dash } : tool === 'weight' ? { weight: op.weight === toolOpts.weight ? '' : toolOpts.weight } : { color: op.color === paintColor ? '' : paintColor };
      setScene(setOpStyle(sceneRef.current, [op.id], patch));
      return;
    }
    if (tool === 'text') {
      const mark = pickMarkText(frame, x, y);
      if (mark) { openMark(mark.opId); return; }
    }
    // «Скрыть» по пометке (подпись, дуга угла, штрихи) — её шаг целиком.
    if (tool === 'hide' && !pickPoint(frame, x, y)) {
      const mark = pickMarkText(frame, x, y) || pickMark(frame, x, y);
      if (mark) { toggleStepHidden(mark.opId); return; }
    }
    const hit = buildHit(frame, x, y, { shift: shiftKey, alt: altKey });
    const r = toolClick(tool, pending, hit, model, toolOpts);
    if (r.edit) { startStepEdit(r.edit.opId); return; }
    if (r.textAt) { setMarkTarget({ create: true, at: r.textAt }); return; }
    if (r.error) showNotice('error', r.error);
    let ok = true;
    if (r.ops?.length) ok = commit(r.ops, { after: r.after }).ok;
    setPending(ok ? r.pending : []);
    if (r.rename) selectPoint(r.rename.name);
    const sc = sceneRef.current;
    if (r.paint) {
      // Повторный клик тем же цветом снимает выделение.
      if (r.paint.name) {
        setScene(setPointColors(sc, [r.paint.name], sc.colors?.[r.paint.name] === paintColor ? '' : paintColor));
      } else if (r.paint.segment) {
        const cur = sc.segStyles?.[r.paint.segment]?.color;
        setScene(setSegStyles(sc, [r.paint.segment], { color: cur === paintColor ? '' : paintColor }));
      } else {
        const id = r.paint.circle || r.paint.poly;
        const cur = sc.ops.find((o) => o.id === id)?.color;
        setScene(setOpStyle(sc, [id], { color: cur === paintColor ? '' : paintColor }));
      }
    }
    if (r.hide) {
      if (r.hide.name) {
        setScene(setHidden(sc, [r.hide.name], !(sc.hidden || []).includes(r.hide.name)));
      } else if (r.hide.segment) {
        setScene(setSegStyles(sc, [r.hide.segment], { hide: !sc.segStyles?.[r.hide.segment]?.hide }));
      } else if (r.hide.opId) {
        toggleStepHidden(r.hide.opId);
      }
    }
    if (r.weight) {
      const { segment, circle } = r.weight;
      const cur = segment ? sc.segStyles?.[segment]?.weight : sc.ops.find((o) => o.id === circle)?.weight;
      const weight = cur === toolOpts.weight ? '' : toolOpts.weight;
      setScene(segment ? setSegStyles(sc, [segment], { weight }) : setOpStyle(sc, [circle], { weight }));
    }
    if (r.dash) {
      if (r.dash.segment) {
        setScene(setSegStyles(sc, [r.dash.segment], { dash: !sc.segStyles?.[r.dash.segment]?.dash }));
      } else if (r.dash.circle) {
        setScene(setOpStyle(sc, [r.dash.circle], { dash: !sc.ops.find((o) => o.id === r.dash.circle)?.dash }));
      }
    }
  }, [tool, pending, model, toolOpts, commit, showNotice, replay, paintColor, setScene, startStepEdit, toggleStepHidden, chooseSelection, toggleSelection, selectPoint, openMark]);

  const handleHover = useCallback(({ x, y, frame, altKey }) => {
    if (replay || dragging) return;
    setPreviewHit(buildHit(frame, x, y, { alt: altKey }));
    const over = pickPoint(frame, x, y);
    setHoverMovable(!!(over && draggableOp(sceneRef.current, over))
      || (!over && !!pickMarkText(frame, x, y))
      || (tool === 'move' && !over && !!pickLabel(frame, x, y)));
    if (['hide', 'color', 'dash', 'weight'].includes(tool)) {
      const curve = pickCurve(frame, x, y);
      if (curve) { setHover({ kind: 'curve', id: curve.id, opId: curve.id }); return; }
    }
    if (tool === 'move' || tool === 'edit') {
      const target = selectionAt(frame, model, x, y)[0] || null;
      setHover(target);
      return;
    }
    const target = chooseHit(tool, pending, buildHit(frame, x, y, { alt: altKey }), toolOpts);
    setHover(target?.kind !== 'empty' ? target : null);
  }, [tool, pending, model, replay, dragging, toolOpts]);

  const activeSelection = useMemo(() => {
    const op = scene.ops.find((o) => o.id === selection?.opId);
    if (!op) return null;
    if (selection.kind === 'point') return { ...selection, name: op.name };
    if (selection.kind === 'line') {
      const line = model.lines.find((l) => l.id === selection.id);
      return line ? { ...selection, ref: line.ref } : null;
    }
    return selection;
  }, [selection, scene, model]);
  const preview = useMemo(() => (
    replay || dragging ? null : previewConstruction(scene, tool, pending, previewHit, toolOpts)
  ), [scene, tool, pending, previewHit, toolOpts, replay, dragging]);

  const highlight = useMemo(() => {
    const points = new Set();
    const lines = new Set();
    const circles = new Set();
    const polys = new Set();
    const curves = new Set();
    const groupTargets = !replay ? model.steps.filter((s) => selectedIds.includes(s.op.id)).map(targetForStep) : [];
    for (const p of [...pending, hover, ...groupTargets, ...(!replay && activeSelection ? [activeSelection] : [])].filter(Boolean)) {
      if (p.kind === 'point') points.add(p.opId ? model.steps.find((s) => s.op.id === p.opId)?.op.name : p.name);
      if (p.kind === 'line') lines.add(p.id);
      if (p.kind === 'circle') circles.add(p.id);
      if (p.kind === 'poly') polys.add(p.id);
      if (p.kind === 'curve') curves.add(p.id);
      if (p.kind === 'polygon') for (const line of model.lines) {
        if (model.steps[line.step]?.op.id === p.opId) lines.add(line.id);
      }
    }
    if (dragging) points.add(dragging);
    const marks = new Set([hover, activeSelection, ...groupTargets].filter((t) => t?.kind === 'mark' && !replay).map((t) => t.opId));
    return { points, lines, circles, polys, curves, marks };
  }, [pending, hover, dragging, activeSelection, model, replay, selectedIds]);

  // --- пошаговый показ ----------------------------------------------------------
  const stepsTotal = scene.ops.length;
  const goStep = useCallback((k) => {
    const n = Math.max(0, Math.min(stepsTotal, k));
    setViewStep(n);
    setPending([]);
    setPreviewHit(null);
    setCandidates([]);
    setPanelTab('steps');
    if (n > 0) setFlashStep(n - 1);
  }, [stepsTotal]);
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

  // --- клавиатура -----------------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !typing) {
        e.preventDefault();
        if (replay) return;
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !typing) {
        e.preventDefault();
        if (!replay) redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        setLibOpen(true);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && (ctxMenuRef.current || flyoutRef.current)) {
        setCtxMenu(null);
        setFlyout(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !replay && deleteRef.current) {
        e.preventDefault();
        deleteRef.current();
        return;
      }
      if (e.key === 'Escape') {
        if (replay) exitReplay();
        else if (pending.length) setPending([]);
        else { chooseSelection(null); selectTool('move'); }
        setPreviewHit(null);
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
        const r = finishPending(tool, pending);
        setPending(r.pending);
        if (r.ops) commit(r.ops);
        return;
      }
      const t = TOOLS.find((x) => e.code === (/^\d$/.test(x.hot) ? `Digit${x.hot}` : `Key${x.hot}`));
      if (t) selectTool(t.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, pending, undo, redo, selectTool, commit, replay, exitReplay, goStep, viewStep, chooseSelection]);

  // --- масштаб ----------------------------------------------------------------
  const zoom = (k) => setView((v) => (v ? clampView({ ...v, scale: v.scale * k }) : v));

  // --- строка команд ----------------------------------------------------------
  const runCommand = () => {
    const r = parseCommand(cmd, model);
    if (r.error) { setCmdError(r.error); return; }
    setCmdError('');
    if (r.action === 'undo') { undo(); setCmd(''); return; }
    if (r.action) {
      const res = applyAction(scene, r);
      if (res.error) { setCmdError(res.error); return; }
      setScene(res.scene);
      setCmd('');
      return;
    }
    const res = commit(r.ops || [r.op], { quiet: true, after: r.after });
    if (!res.ok) { setCmdError(res.error); return; }
    setCmd('');
  };

  // --- подписи на чертеже ------------------------------------------------------
  const markOp = markTarget?.opId ? scene.ops.find((o) => o.id === markTarget.opId) : null;
  const liveTextOf = (op) => [...model.measures, ...model.texts].find((t) => t.id === op.id)?.text
    || model.angles.find((a) => a.id === op.id)?.label || '';
  const markModal = useMemo(() => {
    if (!markTarget) return null;
    if (markTarget.create) return { kind: 'text', text: '', create: true };
    if (!markOp) return null;
    return {
      kind: markOp.type,
      // Живая подпись хранит не текст, а правило — показываем посчитанное.
      text: markOp.auto ? liveTextOf(markOp) : markTextOf(markOp),
      live: !!markOp.auto,
      moved: markOp.type !== 'text' && !!markOp.at,
    };
  }, [markTarget, markOp, model]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyMarkText = (text) => {
    const value = String(text || '').trim();
    const target = markTarget;
    setMarkTarget(null);
    if (!target) return;
    if (target.create) {
      if (value) commit([{ id: newOpId(), type: 'text', x: target.at.x, y: target.at.y, text: value }]);
      return;
    }
    const op = sceneRef.current.ops.find((o) => o.id === target.opId);
    if (!op) return;
    if (op.type === 'metric' || (op.auto && value === liveTextOf(op))) return;
    if (!value && op.type !== 'angle') { deleteStep(op.id); return; }
    setScene(setMarkText(sceneRef.current, op.id, value));
  };

  const makeMarkLive = () => {
    const opId = markTarget?.opId;
    setMarkTarget(null);
    const res = opId && updateObject(sceneRef.current, opId, { auto: 'exact', text: undefined, label: undefined });
    if (res?.scene) setScene(res.scene);
  };

  // --- журнал -----------------------------------------------------------------
  const deleteStep = (opId) => {
    const { scene: next, removed } = removeOpCascade(scene, opId);
    if (removed.length <= 1) { setScene(next); setPending([]); return; }
    modal.confirm({
      title: `Удалить шагов: ${removed.length}?`,
      content: 'Следом за этим шагом уйдут построения, которые на него опираются.',
      okText: 'Удалить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => { setScene(next); setPending([]); },
    });
  };

  const clearAll = () => {
    if (!scene.ops.length) return;
    modal.confirm({
      title: 'Очистить чертёж?',
      content: 'Все шаги будут удалены (вернуть — Ctrl+Z).',
      okText: 'Очистить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => { setScene(EMPTY); setPending([]); setViewStep(null); },
    });
  };

  // --- новый чертёж / фигура ------------------------------------------------------
  const applyFigure = ({ spec, add }) => {
    const base = add ? model : evaluateScene(EMPTY);
    const names = nextFreeNames(base, figureVertexCount(spec) || 0, 'free');
    const r = figureOps(spec, names, add ? freeOrigin(model) : { x: 0, y: 0 });
    if (r.error) { showNotice('error', r.error); return; }
    const done = () => {
      setPending([]);
      setViewStep(null);
      setView(null);
      setFigureOpen(false);
    };
    if (add) { commit(r.ops); done(); return; }
    const start = () => {
      setScene({ ops: r.ops });
      setCurrentDoc(null);
      setSavedSig('');
      done();
    };
    if (!scene.ops.length) { start(); return; }
    modal.confirm({
      title: 'Новый чертёж',
      content: 'Текущие построения будут удалены (вернуть — Ctrl+Z).',
      okText: 'Начать заново',
      cancelText: 'Отмена',
      onOk: start,
    });
  };

  const downloadSvg = () => {
    const frame = planimFrame(scene, { size: { width: 900, height: 720 }, grid: applyGrid });
    const blob = new Blob([planimSvgString(frame, { crop: true })], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'planim.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hint = toolHint(tool, pending, toolOpts);
  const patchOpts = (patch) => setToolOpts((o) => ({ ...o, ...patch }));
  // Другой способ того же инструмента — другие клики: набранное сбрасывается.
  const switchMode = (patch) => { patchOpts(patch); setPending([]); setPreviewHit(null); };
  const hasStyles = !!(scene.colors || scene.segStyles || scene.ops.some((o) => o.color));

  const applyProperties = ({ patch, name, style }) => {
    if (!activeSelection || replay) return { error: 'Сначала выберите объект' };
    const current = sceneRef.current;
    const op = current.ops.find((o) => o.id === activeSelection.opId);
    const result = updateObject(current, op.id, patch);
    if (result.error) return result;
    let next = result.scene;
    let pointName = op.name;
    if (pointName) {
      const renamed = renamePoint(next, pointName, normalizePointName(name));
      if (renamed.error) return renamed;
      next = renamed.scene;
      pointName = normalizePointName(name);
    }
    if (activeSelection.kind === 'line' && Array.isArray(activeSelection.ref)) {
      // У самостоятельного отрезка форма могла поменять его концы.
      const ref = ['segment', 'line', 'ray', 'vector'].includes(op.type) ? patch.ref || op.ref : activeSelection.ref;
      next = setSegStyles(next, [segKey(...ref)], { color: style.color, dash: style.dash, hide: style.hidden, weight: style.weight });
      if (!style.hidden && op.hidden && op.type !== 'polygon') next = setOpStyle(next, [op.id], { hidden: false });
      setSelection({ ...activeSelection, ref });
    } else if (pointName) {
      next = setPointColors(next, [pointName], style.color);
      next = setHidden(next, [pointName], style.hidden);
      if (playable(next, pointName)) next = setPlay(next, [pointName], style.play);
      setSelection({ ...activeSelection, name: pointName });
    } else {
      next = setOpStyle(next, [op.id], style);
    }
    setScene(next);
    setPending([]);
    setPreviewHit(null);
    return { scene: next };
  };

  const constructionFromSelection = (key, { vertex } = {}) => {
    const op = scene.ops.find((o) => o.id === activeSelection?.opId);
    if (!op || replay) return;
    const command1 = (text) => {
      const result = parseCommand(text, model);
      if (result.error) { showNotice('error', result.error); return; }
      commit(result.ops || [result.op]);
    };
    if (key === 'area' || key === 'perimeter') { command1(`${key === 'area' ? 'площадь' : 'периметр'} ${op.pts.join('')}`); return; }
    if (key === 'transform') {
      const names = activeSelection.kind === 'polygon' ? op.pts : op.name ? [op.name] : activeSelection.ref;
      selectTool('transform');
      setPending(names.map((name) => ({ kind: 'point', name })));
      return;
    }
    if (activeSelection.kind === 'polygon' && op.pts?.length === 3) {
      const opposite = op.pts.filter((n) => n !== vertex);
      const command = key === 'circum' ? `описанная ${op.pts.join('')}`
        : key === 'incircle' ? `вписанная ${op.pts.join('')}`
          : key === 'ortho' || key === 'centroid' ? `${key === 'ortho' ? 'ортоцентр' : 'центроид'} ${op.pts.join('')}`
          : key === 'excircle' ? `вневписанная ${opposite[0]}${vertex}${opposite[1]}`
          : key === 'bisector' ? `биссектриса ${opposite[0]}${vertex}${opposite[1]}`
            : `${key === 'altitude' ? 'высота' : 'медиана'} ${vertex} ${opposite.join('')}`;
      command1(command);
      return;
    }
    let target = activeSelection;
    if (target.kind === 'point') target = { kind: 'point', name: op.name };
    if (target.kind === 'line') {
      const line = model.lines.find((l) => l.id === target.id);
      if (!line) return;
      target = { ...target, pos: { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 } };
    }
    if (['mid', 'measure', 'tick'].includes(key)) {
      if (key === 'measure' && Array.isArray(target.ref)) {
        const existing = model.steps.find((s) => s.op.type === 'measure' && segKey(...s.op.ref) === segKey(...target.ref));
        if (existing) { chooseSelection(targetForStep(existing)); return; }
      }
      const result = toolClick(key, [], { line: target }, model, toolOpts);
      if (result.error) showNotice('error', result.error);
      if (result.ops) commit(result.ops);
      return;
    }
    selectTool(key);
    setPending([target]);
  };

  const activeIds = selectedIds.filter((id) => scene.ops.some((o) => o.id === id));
  const applyTransformation = (options) => {
    const result = transformSelection(sceneRef.current, activeIds, options);
    if (result.error) return result;
    setScene(result.scene);
    setPending([]);
    setPreviewHit(null);
    if (options.copy) {
      setSelectedIds(result.ids);
      const step = evaluateScene(result.scene).steps.find((s) => s.op.id === result.ids[result.ids.length - 1]);
      if (step) setSelection(targetForStep(step));
    }
    return result;
  };
  const applyGroupStyle = (patch) => {
    let next = sceneRef.current;
    for (const id of activeIds) {
      const op = next.ops.find((o) => o.id === id);
      if (!op) continue;
      if (op.name) {
        if ('hidden' in patch) next = setHidden(next, [op.name], patch.hidden);
        if ('color' in patch) next = setPointColors(next, [op.name], patch.color);
      } else {
        next = setOpStyle(next, [id], patch);
        for (const line of model.lines.filter((l) => model.steps[l.step]?.op.id === id && Array.isArray(l.ref))) {
          next = setSegStyles(next, [segKey(...line.ref)], { ...('dash' in patch ? { dash: patch.dash } : {}), ...('color' in patch ? { color: patch.color } : {}) });
        }
      }
    }
    setScene(next);
  };
  const deleteGroup = () => {
    let next = sceneRef.current; let total = 0;
    for (const id of activeIds) {
      const result = removeOpCascade(next, id); next = result.scene; total += result.removed.length;
    }
    modal.confirm({ title: `Удалить шагов: ${total}?`, content: 'Выбранные объекты будут удалены вместе с зависимыми построениями. Действие можно отменить.', okText: 'Удалить', cancelText: 'Отмена', okButtonProps: { danger: true }, onOk: () => { setScene(next); chooseSelection(null); } });
  };
  deleteRef.current = activeIds.length > 1 ? deleteGroup
    : activeSelection ? () => { deleteStep(activeSelection.opId); chooseSelection(null); } : null;

  const hoverInfo = !replay && (tool === 'move' || tool === 'edit') && hover ? measureInfo(model, hover).slice(0, 3).join(' · ') : '';
  const currentGroup = TOOLS.find((t) => t.key === tool)?.group;
  const groupTool = (group) => {
    const remembered = TOOLS.find((t) => t.key === groupTools[group] && t.group === group);
    return remembered || TOOLS.find((t) => t.group === group && t.key !== 'move');
  };
  const stageHeight = embedded ? 'clamp(380px, 62vh, 720px)' : 'clamp(420px, 70vh, 820px)';

  // --- меню по правому клику ------------------------------------------------------
  const ctxOp = ctxMenu?.target ? scene.ops.find((o) => o.id === ctxMenu.target.opId) : null;
  const ctxHidden = ctxOp ? (ctxOp.name ? !!scene.hidden?.includes(ctxOp.name) : !!ctxOp.hidden) : false;
  const ctxItems = ctxMenu ? (ctxOp ? [
    { key: 'props', label: 'Свойства', run: () => chooseSelection(ctxMenu.target) },
    opToCommand(ctxOp) && { key: 'cmd', label: 'Изменить командой', run: () => startStepEdit(ctxOp.id) },
    (ctxOp.name || HIDEABLE_OPS.has(ctxOp.type)) && {
      key: 'hide',
      label: ctxHidden ? 'Показать' : 'Скрыть',
      run: () => {
        if (ctxOp.name) setScene(setHidden(sceneRef.current, [ctxOp.name], !ctxHidden));
        else toggleStepHidden(ctxOp.id);
      },
    },
    ctxOp.name && scene.labelAngles?.[ctxOp.name] != null && {
      key: 'label', label: 'Букву — на место по умолчанию', run: () => setScene(setLabelAngle(sceneRef.current, ctxOp.name, null)),
    },
    { key: 'note', label: 'Подпись к шагу', run: () => { setPanelTab('steps'); setEditNote({ opId: ctxOp.id, text: ctxOp.note || '' }); } },
    { key: 'del', label: 'Удалить', danger: true, run: () => deleteStep(ctxOp.id) },
  ] : [
    { key: 'fit', label: 'Вписать чертёж в окно', run: () => setView(null) },
    { key: 'text', label: 'Надпись здесь', run: () => setMarkTarget({ create: true, at: ctxMenu.world }) },
    { key: 'grid', label: showGrid ? 'Скрыть сетку' : 'Показать сетку', run: () => setShowGrid((v) => !v) },
  ]).filter(Boolean) : [];

  const toolOptions = (
    <>
      {tool === 'angle' && (
        <div className="planim-toolopts">
          <span>Дуг:</span>
          <Segmented size="small" value={toolOpts.arcs} onChange={(arcs) => patchOpts({ arcs })} options={[1, 2, 3]} />
          <Checkbox checked={toolOpts.external} onChange={(e) => patchOpts({ external: e.target.checked })}>Внешний</Checkbox>
          <Checkbox checked={toolOpts.angleLive} onChange={(e) => patchOpts({ angleLive: e.target.checked })}>Величина</Checkbox>
          <Input
            size="small"
            disabled={toolOpts.angleLive}
            value={toolOpts.angleLabel}
            onChange={(e) => patchOpts({ angleLabel: e.target.value })}
            placeholder="подпись: 30, α, ?"
            aria-label="Подпись угла"
            allowClear
          />
        </div>
      )}
      {['arc', 'sector', 'circularSegment'].includes(tool) && (
        <div className="planim-toolopts">
          <Checkbox checked={!!toolOpts.clockwise} onChange={(e) => patchOpts({ clockwise: e.target.checked })}>По часовой стрелке</Checkbox>
          <Tooltip title="Если концы дуги — точки на окружности">
            <Checkbox checked={toolOpts.arcLabel} onChange={(e) => patchOpts({ arcLabel: e.target.checked })}>Градусная мера</Checkbox>
          </Tooltip>
        </div>
      )}
      {tool === 'arcmid' && <div className="planim-toolopts"><Checkbox checked={toolOpts.bigArc} onChange={(e) => patchOpts({ bigArc: e.target.checked })}>Большей дуги</Checkbox></div>}
      {tool === 'altitude' && <div className="planim-toolopts"><Checkbox checked={toolOpts.altitudeLabel} onChange={(e) => patchOpts({ altitudeLabel: e.target.checked })}>Подписать длину</Checkbox></div>}
      {tool === 'sized' && (
        <div className="planim-toolopts">
          <Select size="small" aria-label="Что построить" style={{ minWidth: 200 }} value={toolOpts.sized} onChange={(sized) => switchMode({ sized })} options={optionsOf(SIZED_MODES)} />
          {['line', 'ray', 'segment'].includes(toolOpts.sized) && <InputNumber size="small" aria-label="Угол к прямой" addonAfter="°" step={15} value={toolOpts.sizedAngle} onChange={(v) => patchOpts({ sizedAngle: v ?? 30 })} />}
          {['segment', 'along', 'two'].includes(toolOpts.sized) && <InputNumber size="small" aria-label={toolOpts.sized === 'two' ? 'Расстояние от первой точки' : 'Длина'} addonBefore={toolOpts.sized === 'two' ? '1-е' : 'длина'} min={0.1} step={0.5} value={toolOpts.sizedLength} onChange={(v) => patchOpts({ sizedLength: v || 3 })} />}
          {toolOpts.sized === 'two' && <InputNumber size="small" aria-label="Расстояние от второй точки" addonBefore="2-е" min={0.1} step={0.5} value={toolOpts.sizedLength2} onChange={(v) => patchOpts({ sizedLength2: v || 3 })} />}
        </div>
      )}
      {tool === 'circle' && (
        <div className="planim-toolopts">
          <Select size="small" aria-label="Как задать окружность" style={{ minWidth: 170 }} value={toolOpts.circleMode} onChange={(circleMode) => switchMode({ circleMode })} options={optionsOf(CIRCLE_MODES)} />
          {['radius', 'angle'].includes(toolOpts.circleMode) && <InputNumber size="small" aria-label="Радиус новой окружности" addonBefore="R" min={0.1} step={0.5} value={toolOpts.circleRadius} onChange={(v) => patchOpts({ circleRadius: v || 2 })} />}
        </div>
      )}
      {tool === 'vecops' && <div className="planim-toolopts"><Segmented size="small" value={toolOpts.vecops} onChange={(vecops) => switchMode({ vecops })} options={optionsOf(VECTOR_MODES)} /></div>}
      {tool === 'radius' && (
        <div className="planim-toolopts">
          <Segmented size="small" value={toolOpts.radiusKind} onChange={(radiusKind) => patchOpts({ radiusKind })} options={[{ value: 'r', label: 'Радиус' }, { value: 'd', label: 'Диаметр' }]} />
          <Input size="small" value={toolOpts.radiusText} onChange={(e) => patchOpts({ radiusText: e.target.value })} placeholder="подпись: R, 5 — пусто: настоящая" aria-label="Подпись радиуса" allowClear />
        </div>
      )}
      {tool === 'ratio' && <div className="planim-toolopts"><Input size="small" value={toolOpts.ratioText} onChange={(e) => patchOpts({ ratioText: e.target.value })} placeholder="2:3, x (будет 2x и 3x) — пусто: по чертежу" aria-label="Отношение" allowClear /></div>}
      {tool === 'linelabel' && <div className="planim-toolopts"><Input size="small" value={toolOpts.lineLabel} onChange={(e) => patchOpts({ lineLabel: e.target.value })} placeholder="имя: a, b, m" aria-label="Имя прямой" allowClear /></div>}
      {tool === 'weight' && <div className="planim-toolopts"><Segmented size="small" value={toolOpts.weight} onChange={(weight) => patchOpts({ weight })} options={WEIGHT_OPTIONS} /></div>}
      {tool === 'fill' && <div className="planim-toolopts"><Checkbox checked={toolOpts.hatch} onChange={(e) => patchOpts({ hatch: e.target.checked })}>Штриховка</Checkbox></div>}
      {tool === 'bisector' && (
        <div className="planim-toolopts">
          <Checkbox checked={toolOpts.external} onChange={(e) => patchOpts({ external: e.target.checked })}>Внешнего угла</Checkbox>
        </div>
      )}
      {tool === 'tripoint' && (
        <div className="planim-toolopts">
          <Segmented size="small" value={toolOpts.tripoint} onChange={(tripoint) => patchOpts({ tripoint })} options={[{ value: 'ortho', label: 'Ортоцентр' }, { value: 'centroid', label: 'Центроид (медианы)' }]} />
        </div>
      )}
      {tool === 'transform' && (
        <div className="planim-toolopts">
          <Select size="small" aria-label="Преобразование" style={{ minWidth: 190 }} value={toolOpts.transform} onChange={(transform) => patchOpts({ transform })} options={TRANSFORM_OPTIONS} />
          {toolOpts.transform === 'rotate' && <InputNumber size="small" aria-label="Угол поворота" addonAfter="°" step={15} value={toolOpts.rotateAngle} onChange={(rotateAngle) => patchOpts({ rotateAngle: rotateAngle ?? 90 })} />}
          {toolOpts.transform === 'scale' && <InputNumber size="small" aria-label="Коэффициент гомотетии" addonBefore="k" step={0.5} value={toolOpts.scaleRatio} onChange={(scaleRatio) => patchOpts({ scaleRatio: scaleRatio || 2 })} />}
        </div>
      )}
      {(tool === 'tick' || tool === 'parmark') && (
        <div className="planim-toolopts">
          <span>{tool === 'tick' ? 'Штрихов:' : 'Стрелок:'}</span>
          <Segmented size="small" value={toolOpts.ticks} onChange={(ticks) => patchOpts({ ticks })} options={[1, 2, 3]} />
        </div>
      )}
      {tool === 'measure' && (
        <div className="planim-toolopts">
          <Input
            size="small"
            value={toolOpts.measureText}
            onChange={(e) => patchOpts({ measureText: e.target.value })}
            placeholder="подпись: 5, x, sqrt(3) — пусто: настоящая длина"
            aria-label="Подпись отрезка"
            allowClear
          />
          <Checkbox checked={toolOpts.measureDim} onChange={(e) => patchOpts({ measureDim: e.target.checked })}>Размерная стрелка</Checkbox>
        </div>
      )}
      {tool === 'color' && (
        <div className="stereo-palette planim-toolopts" role="radiogroup" aria-label="Цвет">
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
            disabled={!hasStyles}
            onClick={() => setScene((sc) => {
              let next = setPointColors(sc, Object.keys(sc.colors || {}), '');
              next = setSegStyles(next, Object.keys(next.segStyles || {}), { color: '' });
              return setOpStyle(next, next.ops.filter((o) => o.color).map((o) => o.id), { color: '' });
            })}
          >
            Снять все
          </Button>
        </div>
      )}
    </>
  );

  return (
    <div className={embedded ? 'stereo-embedded planim-workspace' : 'planim-workspace'}>
      {embedded ? (
        <div className="stereo-embedded__bar">
          <Space wrap size={6}>
            <Button icon={<PlusOutlined />} onClick={() => setFigureOpen(true)}>Фигура</Button>
            <Tooltip title="Взять чертёж из библиотеки (или сохранить туда)">
              <Button icon={<BookOutlined />} onClick={() => setLibOpen(true)}>Библиотека</Button>
            </Tooltip>
            <Tooltip title="Чертёж текстом — и обратно">
              <Button icon={<FileTextOutlined />} onClick={() => setTextOpen(true)}>Текст</Button>
            </Tooltip>
            <Button icon={<PrinterOutlined />} onClick={() => setPrintPreviewOpen(true)} disabled={!scene.ops.length}>Вид на бумаге</Button>
          </Space>
          <Space wrap size={10}>
            <Checkbox checked={applyGrid} onChange={(e) => setApplyGrid(e.target.checked)}>
              Клетчатый фон
            </Checkbox>
            <Tooltip title="Без галочки чертёж чёрно-белый — так он печатается на листах">
              <Checkbox checked={applyColor} onChange={(e) => setApplyColor(e.target.checked)}>
                Цветной
              </Checkbox>
            </Tooltip>
            <Button
              type="primary"
              disabled={!scene.ops.length}
              onClick={() => onApply?.(scene, { color: applyColor, grid: applyGrid })}
            >
              {applyLabel}
            </Button>
          </Space>
        </div>
      ) : (
        <WorkspacePageHeader
          icon={<RadiusSettingOutlined />}
          accent="teal"
          title="Планиметрия"
          subtitle={currentDoc
            ? `«${currentDoc.title}»${dirty ? ' · есть несохранённые изменения' : ''}`
            : 'Чертежи для задач и теории: треугольники, окружности, высоты, углы'}
          extra={(
            <Space wrap>
              <Tooltip title="Сохранённые чертежи и пособия для учеников (Ctrl+S)">
                <Button icon={<BookOutlined />} onClick={() => setLibOpen(true)}>Библиотека</Button>
              </Tooltip>
              <Button icon={<PlusOutlined />} onClick={() => setFigureOpen(true)}>Новый чертёж</Button>
              <Tooltip title="Блок ```planim для задачи или теории — и обратно">
                <Button icon={<FileTextOutlined />} onClick={() => setTextOpen(true)}>Текст</Button>
              </Tooltip>
              <Tooltip title="Картинка для печати или для доски">
                <Button icon={<DownloadOutlined />} onClick={downloadSvg}>SVG</Button>
              </Tooltip>
              <Button icon={<PrinterOutlined />} onClick={() => setPrintPreviewOpen(true)} disabled={!scene.ops.length}>Вид на бумаге</Button>
            </Space>
          )}
        />
      )}

      <div className="planim-editor">
        <nav className="planim-rail" ref={railRef} aria-label="Инструменты">
          <button
            type="button"
            className={`planim-rail__btn${tool === 'move' ? ' is-active' : ''}`}
            aria-pressed={tool === 'move'}
            aria-label="Выбор и перемещение (V)"
            title="Выбор и перемещение (V)"
            onClick={() => selectTool('move')}
          >
            <span className="planim-rail__glyph">↖</span>
            <span className="planim-rail__label">Выбор</span>
          </button>
          {GROUPS.map((group) => {
            const shown = currentGroup === group ? TOOLS.find((t) => t.key === tool) : groupTool(group);
            const open = flyout === group;
            return (
              <div className="planim-rail__group" key={group}>
                <button
                  type="button"
                  className={`planim-rail__btn${currentGroup === group && tool !== 'move' ? ' is-active' : ''}`}
                  aria-label={group}
                  aria-haspopup="true"
                  aria-expanded={open}
                  title={`${group}: ${shown.label}${shown.hot ? ` (${shown.hot})` : ''}`}
                  disabled={replay}
                  onClick={() => {
                    if (open) { setFlyout(null); return; }
                    selectTool(shown.key);
                    setFlyout(group);
                  }}
                >
                  <span className="planim-rail__glyph">{shown.glyph}</span>
                  <span className="planim-rail__label">{GROUP_SHORT[group] || group}</span>
                  <span className="planim-rail__more" aria-hidden="true" />
                </button>
                {open && (
                  <div className="planim-flyout" role="toolbar" aria-label={`Инструменты: ${group}`}>
                    <div className="planim-flyout__title">{group}</div>
                    {TOOLS.filter((t) => t.group === group && t.key !== 'move').map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        className={`planim-flyout__tool${tool === t.key ? ' is-active' : ''}`}
                        aria-pressed={tool === t.key}
                        onClick={() => selectTool(t.key)}
                      >
                        <span className="planim-rail__glyph">{t.glyph}</span>
                        <span className="planim-flyout__name">{t.label}</span>
                        {t.hot && <kbd>{t.hot}</kbd>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="planim-main">
          <div className="planim-contextbar" aria-label="Подсказка и настройки инструмента">
            {/* Высота строки постоянна: подсказка — первая строчка, состояние — вторая
                (место зарезервировано), иначе холст под строкой прыгает при наведении. */}
            <div className="planim-contextbar__info">
              {(() => {
                const text = replay ? `Показ по шагам: ${viewStep} из ${stepsTotal} · ← → листать · Esc — выйти` : hint;
                return <span className="planim-contextbar__hint" role="status" title={typeof text === 'string' ? text : undefined}>{text}</span>;
              })()}
              <div className="planim-contextbar__status">
                {preview?.error && <span className="planim-preview-error" role="status" title={preview.error}>{preview.error}</span>}
                {previewHit && !replay && ['point', 'segment', 'line', 'ray', 'vector', 'circle', 'polygon'].includes(tool) && (
                  <span className="planim-snap-hint">{snapCaption(previewHit)}</span>
                )}
                {hoverInfo && <span className="planim-measure-hint" title={`${hoverInfo} — настоящие размеры, видите только вы`}>{hoverInfo}</span>}
                {pending.length > 0 && (
                  <Button size="small" className="planim-contextbar__reset" onClick={() => { setPending([]); setPreviewHit(null); }}>Сбросить выбор (Esc)</Button>
                )}
              </div>
            </div>
            {!replay && toolOptions}
            <div className="planim-contextbar__actions">
              <Tooltip title="Отменить (Ctrl+Z)"><Button size="small" icon={<UndoOutlined />} onClick={undo} disabled={replay || (!scene.ops.length && !historyRef.current.length)} aria-label="Отменить" /></Tooltip>
              <Tooltip title="Повторить (Ctrl+Shift+Z / Ctrl+Y)"><Button size="small" icon={<RedoOutlined />} onClick={redo} disabled={replay || !futureRef.current.length} aria-label="Повторить" /></Tooltip>
              <span className="planim-contextbar__sep" />
              <Tooltip title="Уменьшить"><Button size="small" icon={<ZoomOutOutlined />} onClick={() => zoom(1 / 1.25)} aria-label="Уменьшить" /></Tooltip>
              <Tooltip title="Увеличить"><Button size="small" icon={<ZoomInOutlined />} onClick={() => zoom(1.25)} aria-label="Увеличить" /></Tooltip>
              <Tooltip title="Вписать чертёж в окно (или двойной клик по пустому месту)">
                <Button size="small" icon={<ExpandOutlined />} onClick={() => setView(null)} aria-label="Вписать" />
              </Tooltip>
              <Tooltip title="Сетка редактора: к ней прилипают свободные точки (с Alt — свободно). В чертёж задачи не попадает">
                <Button
                  size="small"
                  icon={<BorderInnerOutlined />}
                  type={showGrid ? 'primary' : 'default'}
                  ghost={showGrid}
                  onClick={() => setShowGrid((v) => !v)}
                  aria-label="Сетка"
                  aria-pressed={showGrid}
                />
              </Tooltip>
            </div>
          </div>

          <div className="stereo-editor__stage planim-stage" style={{ height: stageHeight }}>
            {candidates.length > 1 && (
              <div
                className="planim-candidates"
                aria-label="Выбор объекта под курсором"
                style={candidatesAt ? { left: Math.max(8, candidatesAt.x + 12), top: Math.max(8, candidatesAt.y + 12) } : undefined}
              >
                <strong>Какой объект выбрать?</strong>
                {candidates.map((target) => <Button size="small" key={`${target.kind}:${target.id}`} onClick={() => { if (candidateAdd) { toggleSelection(target); setCandidates([]); setPanelTab('properties'); } else chooseSelection(target); }}>{selectionTitle(target, model)}</Button>)}
                <Button type="text" size="small" onClick={() => setCandidates([])}>Закрыть</Button>
              </div>
            )}
            {ctxMenu && ctxItems.length > 0 && (
              <div className="planim-ctxmenu" role="menu" aria-label="Действия с объектом" style={{ left: ctxMenu.x, top: ctxMenu.y }}>
                {ctxOp && <div className="planim-ctxmenu__title">{selectionTitle(ctxMenu.target, model)}</div>}
                {ctxItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    className={item.danger ? 'is-danger' : undefined}
                    onClick={() => { setCtxMenu(null); item.run(); }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            <PlanimCanvas
              model={shownModel}
              showHidden={!replay}
              view={view}
              onViewChange={setView}
              onClick={handleClick}
              onHover={handleHover}
              onLeave={() => { setPreviewHit(null); setHover(null); setHoverMovable(false); }}
              preview={preview?.model ? preview : null}
              onContextMenu={({ x, y, frame }) => {
                if (replay) return;
                const target = selectionAt(frame, model, x, y)[0] || null;
                setCandidates([]);
                setFlyout(null);
                setCtxMenu({ x, y, target, world: frame.toWorld(x, y) });
              }}
              onDoubleClick={({ x, y, frame }) => {
                // Двойной клик по точке — её свойства справа (курсор в имени),
                // по подписи — её текст; по линии, окружности, заливке — правка
                // шага командой; по пустому месту — вписать.
                if (replay) return;
                const name = pickPoint(frame, x, y);
                const mark = name ? null : pickMarkText(frame, x, y);
                if (name) { selectPoint(name); return; }
                if (mark) { openMark(mark.opId); return; }
                const curve = pickCurve(frame, x, y);
                if (curve) { startStepEdit(curve.id); return; }
                const hit = buildHit(frame, x, y);
                const target = chooseHit('edit', [], hit);
                const opId = target ? stepOfTarget(model, target) : null;
                if (opId) startStepEdit(opId);
                else if (tool === 'move') setView(null);
              }}
              highlight={highlight}
              flashStep={flashStep}
              showGrid={showGrid}
              cursor={dragging ? 'grabbing' : hoverMovable ? 'move' : (tool === 'move' || tool === 'edit') && hover ? 'pointer' : tool === 'move' ? 'grab' : 'crosshair'}
              getDragTarget={getDragTarget}
              onDrag={handleDrag}
            />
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

          {scene.ops.length > 0 && (
            <div className="planim-slider">
              <DrawingSlider
                getTargets={sliderTargets}
                groups={SLIDER_GROUPS}
                openLabel="Ползунок: точка, размер, поворот"
                emptyText="Двигать нечего: поставьте точку на отрезок или окружность, постройте фигуру с размерами"
                scene={scene}
                disabled={replay}
                onStart={startSlide}
                onChange={slide}
                onEnd={endSlide}
              />
            </div>
          )}

          <div className="planim-cmdline">
            <Space.Compact style={{ width: '100%' }}>
              <Input
                ref={cmdRef}
                value={cmd}
                onChange={(e) => { setCmd(e.target.value); if (cmdError) setCmdError(''); }}
                onPressEnter={runCommand}
                placeholder="Команда: треугольник ABC 5 6 7 · H = высота B AC · вектор AB · оси 1"
                allowClear
                status={cmdError ? 'error' : undefined}
                aria-label="Строка команд"
                prefix={<CodeOutlined />}
              />
              <Tooltip title="Справка: инструменты, команды, клавиши (?)">
                <Button icon={<QuestionOutlined />} onClick={() => setHelpOpen(true)} aria-label="Справка по командам" />
              </Tooltip>
            </Space.Compact>
            {cmdError
              ? <div className="stereo-cmd-error">{cmdError}</div>
              : (
                <div className="stereo-cmd-help">
                  <code>M = медиана B AC</code> · <code>X = AC ∩ BD</code> · <code>O = описанная ABC</code> ·
                  {' '}<code>D = симметрия B AC</code> · <code>длина AB</code> · <code>угол ABC 30</code> · <code>равны AB BC</code> · <code>след K по M</code> · <code>вектор AB</code> · <code>оси 1</code>
                </div>
              )}
          </div>
        </div>

        <aside className="planim-panel" aria-label="Свойства, объекты и шаги">
          <div className="planim-panel-tabs" role="tablist" aria-label="Панель редактора">
            {[['properties', 'Свойства'], ['steps', `Шаги${stepsTotal ? ` · ${stepsTotal}` : ''}`], ['objects', 'Объекты']].map(([key, label]) => (
              <button key={key} type="button" role="tab" id={`${panelId}-tab-${key}`} aria-selected={panelTab === key} aria-controls={`${panelId}-panel-${key}`} onClick={() => setPanelTab(key)}>{label}</button>
            ))}
          </div>
          <div className="planim-panel__body">
            <div id={panelId + '-panel-properties'} role="tabpanel" aria-labelledby={panelId + '-tab-properties'} hidden={panelTab !== 'properties'}>
              {replay ? <div className="planim-property-empty">Завершите показ по шагам, чтобы изменить чертёж.</div> : transformOpen && activeIds.length ? (
                <PlanimTransformPanel scene={scene} model={model} ids={activeIds} onApply={applyTransformation} onStyle={applyGroupStyle} onDelete={deleteGroup} onClose={() => chooseSelection(null)} />
              ) : (
                <PlanimProperties
                  key={activeSelection?.opId || 'empty'}
                  selection={activeSelection} scene={scene} model={model}
                  measures={measureInfo(model, activeSelection)}
                  focusName={focusName}
                  onApply={applyProperties} onAction={constructionFromSelection}
                  onDelete={() => activeSelection && deleteStep(activeSelection.opId)}
                  onCommand={() => activeSelection && startStepEdit(activeSelection.opId)}
                  onResetLabel={(name) => setScene(setLabelAngle(sceneRef.current, name, null))}
                  onSelectFigure={() => chooseSelection({ kind: 'polygon', id: activeSelection.opId, opId: activeSelection.opId })}
                  onTransform={() => setTransformOpen(true)}
                  onDuplicate={() => { const result = applyTransformation({ copy: true, dx: 2, dy: 1 }); if (result.error) showNotice('error', result.error); else setTransformOpen(true); }}
                />
              )}
            </div>
            <div id={panelId + '-panel-objects'} role="tabpanel" aria-labelledby={panelId + '-tab-objects'} hidden={panelTab !== 'objects'}>
              <div className="stereo-cmd-help">Выберите объект или отметьте несколько. На холсте — Shift+клик. Скрытые объекты также доступны.</div>
              {activeIds.length > 0 && <Button size="small" onClick={() => { setTransformOpen(true); setPanelTab('properties'); }}>Изменить выбранное ({activeIds.length})</Button>}
              <ul className="planim-object-list">
                {panelTab === 'objects' && model.steps.map((step) => (
                  <li key={step.op.id}>
                    <Checkbox aria-label={`Выбрать объект: ${describeOp(step.op)}`} checked={activeIds.includes(step.op.id)} disabled={replay} onChange={() => toggleSelection(targetForStep(step))} />
                    <button type="button" className={activeSelection?.opId === step.op.id ? 'is-active' : ''} disabled={replay} onClick={() => chooseSelection(targetForStep(step))}>
                      <span>{describeOp(step.op)}</span>{!step.ok && <span className="stereo-cmd-error">{step.error}</span>}
                      {(step.op.hidden || scene.hidden?.includes(step.op.name)) && <span className="stereo-cmd-help">Скрыт</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div id={panelId + '-panel-steps'} role="tabpanel" aria-labelledby={panelId + '-tab-steps'} hidden={panelTab !== 'steps'}>
              <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 6 }}>
                <strong>Шаги построения</strong>
                <Tooltip title="Очистить чертёж">
                  <Button size="small" icon={<DeleteOutlined />} onClick={clearAll} disabled={!scene.ops.length} aria-label="Очистить чертёж" />
                </Tooltip>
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
                      Показать по шагам
                    </Button>
                  )}
                </div>
              )}
              {model.steps.length === 0 ? (
                <div className="stereo-cmd-help">
                  Пока пусто. Начните с готовой фигуры («{embedded ? 'Фигура' : 'Новый чертёж'}»), наберите команду под чертежом или
                  выберите инструмент слева и кликайте по листу — точки появятся сами.
                </div>
              ) : (
                <ol className="stereo-steps" ref={stepsRef}>
                  {model.steps.map((st) => (
                    <li
                      key={st.op.id || st.index}
                      data-op-id={st.op.id}
                      className={[
                        'stereo-step',
                        flashStep === st.index ? 'is-flash' : '',
                        st.op.hidden ? 'is-hidden' : '',
                        replay && st.index >= viewStep ? 'is-future' : '',
                        activeSelection?.opId === st.op.id ? 'is-selected' : '',
                      ].filter(Boolean).join(' ')}
                      onClick={() => {
                        if (replay) { goStep(st.index + 1); return; }
                        setFlashStep(st.index);
                        setSelection(targetForStep(st));
                        setSelectedIds([st.op.id]);
                        setTransformOpen(false);
                      }}
                    >
                      <span className="stereo-step__no">{st.index + 1}</span>
                      <span
                        className="stereo-step__text"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (!replay) startStepEdit(st.op.id);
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
                        ) : describeOp(st.op)}
                        {!st.ok && <div className="stereo-cmd-error">{st.error}</div>}
                        {editNote && editNote.opId === st.op.id ? (
                          <Input
                            size="small"
                            autoFocus
                            value={editNote.text}
                            maxLength={300}
                            placeholder="Подпись к шагу"
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditNote({ ...editNote, text: e.target.value })}
                            onPressEnter={(e) => e.target.blur()}
                            onBlur={saveNote}
                            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditNote(null); } }}
                          />
                        ) : st.op.note && <div className="stereo-step__note">{st.op.note}</div>}
                      </span>
                      <Tooltip title={opToCommand(st.op) ? 'Изменить построение — команда шага (или двойной клик)' : 'Этот шаг командой не выражается'}>
                        <Button
                          className="stereo-step__del"
                          size="small"
                          type="text"
                          icon={<CodeOutlined />}
                          disabled={replay || !opToCommand(st.op)}
                          onClick={(e) => { e.stopPropagation(); startStepEdit(st.op.id); }}
                          aria-label="Изменить построение"
                        />
                      </Tooltip>
                      {HIDEABLE_OPS.has(st.op.type) && (
                        <Tooltip title={st.op.hidden ? 'Показать на чертеже' : 'Скрыть на чертеже (построения на нём останутся)'}>
                          <Button
                            className={`stereo-step__del${st.op.hidden ? ' is-on' : ''}`}
                            size="small"
                            type="text"
                            icon={st.op.hidden ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                            onClick={(e) => { e.stopPropagation(); toggleStepHidden(st.op.id); }}
                            aria-label={st.op.hidden ? 'Показать шаг' : 'Скрыть шаг'}
                            aria-pressed={!!st.op.hidden}
                          />
                        </Tooltip>
                      )}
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
        </aside>
      </div>

      <PlanimMarkTextModal
        target={markModal}
        onClose={() => setMarkTarget(null)}
        onApply={applyMarkText}
        onDelete={markTarget?.opId ? () => { setMarkTarget(null); deleteStep(markTarget.opId); } : null}
        onReset={markTarget?.opId ? () => {
          setScene(setMarkTextPosition(sceneRef.current, markTarget.opId, null));
          setMarkTarget(null);
        } : null}
        onLive={makeMarkLive}
      />
      <PlanimFigureModal
        open={figureOpen}
        onClose={() => setFigureOpen(false)}
        canAdd={scene.ops.length > 0}
        onApply={applyFigure}
      />
      <PlanimPrintPreview open={printPreviewOpen} onClose={() => setPrintPreviewOpen(false)} scene={scene} grid={applyGrid} initialColor={applyColor} />
      <StereoLibrary
        kind="planim"
        open={libOpen}
        onClose={() => setLibOpen(false)}
        scene={scene}
        currentDoc={currentDoc}
        dirty={dirty}
        canEdit={!!auth?.canEdit}
        onSaved={onSaved}
        onOpen={(rec) => {
          const sc = withIds(Array.isArray(rec.scene?.ops) ? rec.scene : EMPTY);
          setScene(sc);
          setCurrentDoc({ id: rec.id, title: rec.title });
          setSavedSig(JSON.stringify(sc));
          setPending([]);
          setViewStep(null);
          setView(null);
        }}
      />
      <PlanimHelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onInsert={(text) => {
          setCmd(text);
          setCmdError('');
          setTimeout(() => cmdRef.current?.focus(), 0);
        }}
      />
      <PlanimTextModal
        open={textOpen}
        onClose={() => setTextOpen(false)}
        scene={scene}
        onLoad={(sc, { color, grid }) => {
          setScene(withIds(sc));
          setApplyColor(!!color);
          setApplyGrid(!!grid);
          setPending([]);
          setViewStep(null);
          setView(null);
        }}
      />
    </div>
  );
}
