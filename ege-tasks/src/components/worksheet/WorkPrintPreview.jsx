import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Input, InputNumber, Segmented, Select, Space, Switch, Tooltip, Typography } from 'antd';
import { ArrowLeftOutlined, PrinterOutlined, TableOutlined } from '@ant-design/icons';
import useStatementImages from '../../hooks/useStatementImages';
import { printPaged } from '../../utils/printPage';
import { rewriteImageUrls } from '../TaskStatementRenderer';
import PrintSheet from '../print-sheet/PrintSheet';
import { hasFigure } from '../print-sheet/SheetTask';
import AppearanceSection from './oral-generator/AppearanceSection';
import WorkSideBySidePrint from './WorkSideBySidePrint';
import WorkCopiesPrint from './WorkCopiesPrint';
import WorkTwoSidedMode from './WorkTwoSidedMode';
import SheetFigureLayer from './SheetFigureLayer';
import { dropFigureSizes, normalizeFigures, variantsWithFigures } from '../../utils/sheetFigures';
import { isTwoSided, savedLayout } from '../../utils/twoSidedSheet';
import { COPIES_FONT_OPTIONS, COPIES_PER_PAGE_OPTIONS, normalizePerPage, normalizeVariantMode } from '../../utils/workCopies';
import { SheetLineSpacingControl, sheetOptions } from '../trig/sheetOptions';
import { SIDE_PAIRINGS, normalizePairing, sidePagesHint } from '../../utils/workSideLayout';
import { KIM_IMAGE_SIZE_OPTIONS } from '../../utils/kimImageSize';

const { Text } = Typography;

// Оформление учитель выбирает один раз — живёт в браузере. Тексты шапки
// (заголовок, подзаголовок, класс) — свои у каждой работы и сюда не пишутся.
const LS_KEY = 'workPrint.v2';
// Чертёж в полосе: «По месту» — вписан в долю высоты полосы (по умолчанию),
// S–XL — общая шкала листа.
const SIDE_FIGURE_OPTIONS = [{ value: 'fit', label: 'По месту' }, ...KIM_IMAGE_SIZE_OPTIONS];
const SIDE_ALIGN_OPTIONS = [
  { value: 'left', label: 'слева' },
  { value: 'center', label: 'по центру' },
  { value: 'right', label: 'справа' },
];
const PER_WORK_META = ['title', 'subtitle', 'classLabel'];

// Умолчания хранят лицо прежнего режима печати работы: компактная шапка с
// ФИО и датой, «N задач на лист» (остаток высоты листа делится между задачами
// под решение), чистое место без рамки и клетки, без строки «Ответ», ключ
// ответов учителю последней страницей.
export const WORK_PRINT_DEFAULTS = {
  printLayout: 'sheet',
  sideFontSize: 10,
  sideHideTaskPrefixes: true,
  sideLineSpacing: 1,
  sideTaskSeparators: true,
  sideShowName: true,
  sideShowDate: true,
  sideShowClass: true,
  // «Вертикальные полосы»: слева и справа — два разных варианта или один
  // дважды; чертёж «по месту» — доля высоты полосы на задачу;
  // «по высоте» раздаёт свободное место между задачами.
  sidePairing: 'pairs',
  sideFigureSize: 'fit',
  sideSpread: false,
  sideFigureAlign: 'left',
  // «Копии на листе»: один вариант несколько раз на A4 с линией отреза.
  copiesPerPage: 'auto',
  copiesVariant: 'each',
  copiesFontSize: 11,
  copiesHideTaskPrefixes: false,
  copiesSeparators: true,
  copiesSpread: true,
  copiesAnswerLine: false,
  copiesFigureSize: 's',
  copiesFigurePlacement: 'right',
  copiesCutLines: true,
  copiesShowName: true,
  copiesShowClass: false,
  copiesShowDate: true,
  headerMode: 'compact',
  columns: 1,
  margins: 'narrow',
  pageFormat: 'a4',
  figureSize: 'm',
  showFigures: true,
  figurePlacement: 'below',
  fontScale: 1,
  fontFamily: 'sans',
  italic: false,
  answerStyle: 'none',
  solutionSpace: 'fit',
  solutionFill: 'blank',
  solutionFrame: false,
  gridTone: 'light', // если включат клетку — серая, как в ТДФ
  tasksPerPage: 4,
  fitFigures: true,
  showFooter: true,
  showTaskCode: false,
  hideTaskPrefixes: false,
  showStudentInfo: true,
  showAnswersInline: false,
  showAnswersPage: true,
  variantLabel: 'Вариант',
  showVariantLabel: null, // null — авто: «Вариант N» при нескольких вариантах
  meta: {
    eyebrow: '',
    duration: null,
    dateLabel: '',
    instruction: '',
    notesTitle: 'Дополнительная информация',
    notes: '',
    footerNote: '',
    showClassField: true,
    showTasksCount: true,
  },
};

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return WORK_PRINT_DEFAULTS;
    return {
      ...WORK_PRINT_DEFAULTS, ...raw, meta: { ...WORK_PRINT_DEFAULTS.meta, ...(raw.meta || {}) },
      sideLineSpacing: sheetOptions({ lineSpacing: raw.sideLineSpacing }).lineSpacing,
      // Прежний общий тумблер переносим в три независимых поля только один раз.
      sideShowName: raw.sideShowName ?? raw.showStudentInfo ?? true,
      sideShowDate: raw.sideShowDate ?? raw.showStudentInfo ?? true,
      sideShowClass: raw.sideShowClass ?? raw.showStudentInfo ?? true,
      copiesPerPage: normalizePerPage(raw.copiesPerPage),
      sidePairing: normalizePairing(raw.sidePairing),
      sideFigureAlign: SIDE_ALIGN_OPTIONS.some(o => o.value === raw.sideFigureAlign) ? raw.sideFigureAlign : 'left',
      sideFigureSize: SIDE_FIGURE_OPTIONS.some(o => o.value === raw.sideFigureSize)
        ? raw.sideFigureSize : WORK_PRINT_DEFAULTS.sideFigureSize,
    };
  } catch {
    return WORK_PRINT_DEFAULTS;
  }
}

function saveSettings(cfg) {
  try {
    const meta = { ...cfg.meta };
    PER_WORK_META.forEach((k) => delete meta[k]);
    localStorage.setItem(LS_KEY, JSON.stringify({ ...cfg, meta }));
  } catch { /* приватное окно — оформление просто не запомнится */ }
}

/**
 * Печать сохранённой работы из редактора — лист Генератора (движок
 * print-sheet) с той же панелью «Оформление»: пагинация по реальной высоте,
 * чертежи ```planim / ```stereo строятся под место на бумаге, ```plot,
 * ```numline, ```chart, поле в клетку, галереи — как в Генераторе.
 *
 * Своё у этого режима: «N задач на лист» с чистым местом для решения по
 * умолчанию, рамка решения и курсив — по выбору, переход в «Рабочий лист»
 * (клетка), правка и замена задачи прямо с листа. Размер и место чертежа,
 * выбранные на листе у отдельной задачи, уходят в работу (`variants.order`)
 * и сохраняются вместе с ней.
 *
 * @param {object} work — работа (нужен title)
 * @param {Array} variants — [{ number, tasks }]
 * @param {Function} onClose
 * @param {Function} [onOpenWorksheet] — «Рабочий лист» в клетку
 * @param {Function} [onEditTask] — (task) => void
 * @param {Function} [onReplaceTask] — (variantIndex, taskIndex, task) => void
 * @param {Function} [onSetTaskOption] — (variantIndex, taskIndex, key, value) => void
 * @param {Function} [onSaveLayout] — (print_layout) => Promise: раскладка двустороннего
 *   листа — своя у работы (works.print_layout), а не в браузере
 */
export default function WorkPrintPreview({
  work, variants = [], loadStatementImages = true, onClose, onOpenWorksheet, onEditTask, onReplaceTask, onSetTaskOption,
  onSaveLayout,
}) {
  const workTitle = work?.title || 'Контрольная работа';
  const [cfg, setCfg] = useState(() => {
    const saved = loadSettings();
    return { ...saved, meta: { ...saved.meta, title: workTitle, subtitle: '', classLabel: '' } };
  });

  const patch = (p) => setCfg((prev) => {
    const next = { ...prev, ...(typeof p === 'function' ? p(prev) : p) };
    saveSettings(next);
    return next;
  });
  const setter = (key) => (value) => patch({ [key]: value });
  const patchMeta = (p) => patch((prev) => ({ meta: { ...prev.meta, ...p } }));

  // Те же связки, что в Генераторе: «N на лист» живёт только в одной колонке,
  // а половина листа — только с компактной шапкой.
  const setColumns = (value) => patch({
    columns: value,
    ...(value > 1 && cfg.solutionSpace === 'fit' ? { solutionSpace: 'none' } : {}),
  });
  const setPageFormat = (value) => patch({
    pageFormat: value,
    ...(value === 'half' && cfg.headerMode === 'full' ? { headerMode: 'compact' } : {}),
  });

  const allTasks = useMemo(() => variants.flatMap(v => v.tasks || []), [variants]);
  const imagesByTask = useStatementImages(allTasks, loadStatementImages);
  const sheetVariants = useMemo(() => variants.map((v, vi) => ({
    number: v.number || vi + 1,
    tasks: (v.tasks || []).map((t) => {
      const images = imagesByTask.get(t.id);
      return images ? { ...t, statement_md: rewriteImageUrls(t.statement_md, images) } : t;
    }),
  })), [variants, imagesByTask]);

  // ── Раскладка, которая живёт в самой работе: двусторонний лист и чертежи ──
  const [layout, setLayout] = useState(() => work?.print_layout || null);
  const twoSided = isTwoSided(layout);
  const [saveState, setSaveState] = useState('');
  const pending = useRef({ timer: null, value: null });
  const saveLayoutRef = useRef(onSaveLayout);
  saveLayoutRef.current = onSaveLayout;
  const mounted = useRef(true);
  const flushLayout = useCallback(async () => {
    const { timer, value } = pending.current;
    clearTimeout(timer);
    pending.current = { timer: null, value: null };
    if (!value || !saveLayoutRef.current) return;
    let state = 'saved';
    try { await saveLayoutRef.current(value); } catch { state = 'failed'; }
    if (mounted.current && !pending.current.value) setSaveState(state);
  }, []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; flushLayout(); }; }, [flushLayout]);
  const layoutRef = useRef(layout);
  const changeLayout = (next, on = true) => {
    // Двусторонний лист о настройках чертежей других режимов не знает — не теряем
    const kept = next?.figures || layoutRef.current?.figures;
    const value = savedLayout({ ...next, ...(kept ? { figures: kept } : {}) }, on);
    layoutRef.current = value;
    setLayout(value);
    if (!onSaveLayout) return;
    setSaveState('saving');
    clearTimeout(pending.current.timer);
    pending.current = { value, timer: setTimeout(flushLayout, 700) };
  };
  const figureMode = ['side', 'copies'].includes(cfg.printLayout) ? cfg.printLayout : 'sheet';
  const rawFigures = layout?.figures;
  const figures = useMemo(() => normalizeFigures(rawFigures), [rawFigures]);
  const markedVariants = useMemo(() => variantsWithFigures(sheetVariants, figures, figureMode), [sheetVariants, figures, figureMode]);
  const changeFigures = (change) => {
    const raw = layoutRef.current;
    const prev = normalizeFigures(raw?.figures);
    const next = change(prev);
    if (JSON.stringify(next) !== JSON.stringify(prev)) changeLayout({ ...raw, figures: next }, isTwoSided(raw));
  };
  // S/M/L/XL у задачи — выбор заново: личные миллиметры её чертежей уступают
  const setTaskFigureSize = (vi, ti, value) => {
    const id = variants[vi]?.tasks?.[ti]?.id;
    if (id) changeFigures((all) => dropFigureSizes(all, id, figureMode));
    onSetTaskOption(vi, ti, 'kimImageSize', value);
  };
  const setMode = (value) => {
    if (value === 'twoSided') { changeLayout(layout); return; }
    if (twoSided) changeLayout(layout, false);
    patch({ printLayout: value });
  };

  const [copiesPlan, setCopiesPlan] = useState(null);
  const copiesVariant = normalizeVariantMode(cfg.copiesVariant, variants.length);
  const editFromSheet = onEditTask
    ? (t) => { const full = variants.flatMap((v) => v.tasks || []).find((x) => x.id === t.id); if (full) onEditTask(full); }
    : undefined;

  const tasksCount = Math.max(0, ...variants.map((v) => v.tasks?.length || 0));
  const empty = !variants.some((v) => v.tasks?.length);
  const hasDrawings = useMemo(() => allTasks.some(hasFigure), [allTasks]);

  return (
    <div className="work-print">
      <div className="no-print">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 12 }}>
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={onClose}>Назад к редактору</Button>
            {onOpenWorksheet && (
              <Tooltip title="Печать рабочего листа в клетку — поля для решения от руки">
                <Button icon={<TableOutlined />} onClick={onOpenWorksheet}>Рабочий лист</Button>
              </Tooltip>
            )}
            <Text type="secondary">
              {variants.length > 1 ? `Вариантов: ${variants.length} · ` : ''}задач в варианте: {tasksCount}
            </Text>
          </Space>
          <Space wrap>
            <Text type="secondary" style={{ fontSize: 12 }}>PDF — через «Печать» → «Сохранить как PDF»</Text>
            <Button
              type="primary"
              icon={<PrinterOutlined />}
              disabled={empty}
              // Поля задаёт сам лист (padding .ps-page), поэтому @page нулевой.
              onClick={() => printPaged({ size: 'A4 portrait', margin: '0' })}
            >
              Печать
            </Button>
          </Space>
        </div>

        <Space wrap style={{ marginBottom: 12 }}>
          <Text>Режим печати:</Text>
          <Segmented
            aria-label="Режим печати"
            value={twoSided ? 'twoSided' : cfg.printLayout}
            onChange={setMode}
            options={[
              { value: 'sheet', label: 'Обычный лист' },
              { value: 'twoSided', label: 'Двусторонний лист' },
              { value: 'side', label: 'Вертикальные полосы' },
              { value: 'copies', label: 'Копии на листе' },
            ]}
          />
        </Space>

        {twoSided ? null : cfg.printLayout === 'copies' ? (
          <div style={{ marginBottom: 16 }}>
            <Text type="secondary">
              Вариант несколько раз на А4 полосами одной высоты — линии отреза на всех листах в одних местах.
              «Авто» кладёт столько копий, сколько помещается самый длинный вариант.
            </Text>
            <Space wrap style={{ display: 'flex', marginTop: 10 }}>
              <Input
                aria-label="Заголовок работы"
                value={cfg.meta.title}
                onChange={(e) => patchMeta({ title: e.target.value })}
                style={{ width: 340, maxWidth: '100%' }}
              />
              <Space size={6}>
                <Text>Копий на листе:</Text>
                <Segmented
                  aria-label="Копий на листе"
                  value={cfg.copiesPerPage}
                  onChange={setter('copiesPerPage')}
                  options={[{ value: 'auto', label: 'Авто' }, ...COPIES_PER_PAGE_OPTIONS.map((k) => ({ value: k, label: String(k) }))]}
                />
              </Space>
              {variants.length > 1 && (
                <Space size={6}>
                  <Text>Варианты:</Text>
                  <Select
                    aria-label="Какие варианты печатать"
                    value={copiesVariant}
                    onChange={setter('copiesVariant')}
                    style={{ width: 250 }}
                    options={[
                      { value: 'each', label: 'Каждый вариант — свой лист' },
                      { value: 'mix', label: 'Вперемешку на листе' },
                      ...variants.map((v, i) => ({ value: i, label: `Только вариант ${v.number || i + 1}` })),
                    ]}
                  />
                </Space>
              )}
            </Space>
            <Space wrap style={{ display: 'flex', marginTop: 10 }}>
              <Space size={6}>
                <Text>Кегль:</Text>
                <Select
                  aria-label="Кегль копий"
                  value={cfg.copiesFontSize}
                  onChange={setter('copiesFontSize')}
                  style={{ width: 84 }}
                  options={COPIES_FONT_OPTIONS.map((pt) => ({ value: pt, label: `${pt} pt` }))}
                />
              </Space>
              <Segmented
                aria-label="Шрифт копий"
                value={cfg.fontFamily}
                onChange={setter('fontFamily')}
                options={[{ value: 'sans', label: 'Без засечек' }, { value: 'serif', label: 'С засечками' }]}
              />
              <Space size={6}>
                <Text>Чертёж:</Text>
                <Segmented
                  aria-label="Размер чертежа"
                  value={cfg.copiesFigureSize}
                  onChange={setter('copiesFigureSize')}
                  options={[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }]}
                />
                <Segmented
                  aria-label="Место чертежа"
                  value={cfg.copiesFigurePlacement}
                  onChange={setter('copiesFigurePlacement')}
                  options={[{ value: 'right', label: 'справа' }, { value: 'below', label: 'под условием' }]}
                />
              </Space>
            </Space>
            <Space wrap style={{ display: 'flex', marginTop: 10 }}>
              {[
                ['copiesCutLines', 'Линии отреза'],
                ['copiesSpread', 'Место между задачами'],
                ['copiesSeparators', 'Разделять задачи'],
                ['copiesAnswerLine', 'Строка «Ответ»'],
                ['copiesHideTaskPrefixes', 'Скрыть вступления'],
                ['copiesShowName', 'Фамилия, имя'],
                ['copiesShowClass', 'Класс'],
                ['copiesShowDate', 'Дата'],
                ['showAnswersPage', 'Ответы учителю'],
              ].map(([key, label]) => (
                <Space size={6} key={key}>
                  <Switch size="small" aria-label={label} checked={cfg[key]} onChange={setter(key)} />
                  <Text>{label}</Text>
                </Space>
              ))}
            </Space>
            {copiesPlan && (
              <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
                По {copiesPlan.perPage} на листе · высота полосы {Math.round(copiesPlan.copyMm)} мм · листов: {copiesPlan.pages}
              </Text>
            )}
            {copiesPlan?.overflow.length > 0 && (
              <Alert
                type="warning"
                showIcon
                style={{ marginTop: 8 }}
                message={`Вариант не помещается в полосу при ${copiesPlan.perPage} на листе`}
                description={cfg.copiesPerPage === 'auto'
                  ? 'Вариант длиннее листа — уменьшите кегль или чертёж.'
                  : 'Выберите меньше копий на листе, «Авто» или уменьшите кегль.'}
              />
            )}
          </div>
        ) : cfg.printLayout === 'side' ? (
          <div style={{ marginBottom: 16 }}>
            <Text type="secondary">
              Лист А4 режется вдоль на две полосы, в каждой — вариант целиком. Если вариант не помещается в полосу, он уменьшается целиком.
            </Text>
            <Space wrap style={{ display: 'flex', marginTop: 10 }}>
              <Input
                aria-label="Заголовок работы"
                value={cfg.meta.title}
                onChange={(e) => patchMeta({ title: e.target.value })}
                style={{ width: 340, maxWidth: '100%' }}
              />
              {variants.length > 1 && (
                <Space size={6}>
                  <Text>Слева и справа:</Text>
                  <Segmented
                    aria-label="Слева и справа"
                    value={cfg.sidePairing}
                    onChange={setter('sidePairing')}
                    options={SIDE_PAIRINGS}
                  />
                </Space>
              )}
              <Space size={6}>
                <Text>Чертёж:</Text>
                <Segmented
                  aria-label="Размер чертежа в полосе"
                  value={cfg.sideFigureSize}
                  onChange={setter('sideFigureSize')}
                  options={SIDE_FIGURE_OPTIONS}
                />
                <Segmented
                  aria-label="Выравнивание чертежа"
                  value={cfg.sideFigureAlign}
                  onChange={setter('sideFigureAlign')}
                  options={SIDE_ALIGN_OPTIONS}
                />
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Растянуть по высоте" checked={cfg.sideSpread} onChange={setter('sideSpread')} />
                <Text>Задачи по всей высоте</Text>
              </Space>
            </Space>
            <Text type="secondary" style={{ display: 'block', marginTop: 6 }}>
              {sidePagesHint(variants.length, cfg.sidePairing)}
            </Text>
            <Space wrap style={{ display: 'flex', marginTop: 10 }}>
              <Space size={6}>
                <Text>Кегль:</Text>
                <InputNumber aria-label="Кегль компактного листа" min={8} max={14} value={cfg.sideFontSize} onChange={(v) => { if (v != null) patch({ sideFontSize: v }); }} addonAfter="пт" />
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Скрыть вступления" checked={cfg.sideHideTaskPrefixes} onChange={setter('sideHideTaskPrefixes')} />
                <Text>Скрыть вступления</Text>
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Разделять примеры" checked={cfg.sideTaskSeparators} onChange={setter('sideTaskSeparators')} />
                <Text>Разделять примеры</Text>
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Поле ФИО" checked={cfg.sideShowName} onChange={setter('sideShowName')} />
                <Text>ФИО</Text>
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Поле класса" checked={cfg.sideShowClass} onChange={setter('sideShowClass')} />
                <Text>Класс</Text>
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Поле даты" checked={cfg.sideShowDate} onChange={setter('sideShowDate')} />
                <Text>Дата</Text>
              </Space>
              <Space size={6}>
                <Switch size="small" aria-label="Ответы учителю" checked={cfg.showAnswersPage} onChange={setter('showAnswersPage')} />
                <Text>Ответы учителю</Text>
              </Space>
            </Space>
            <div style={{ width: 360, maxWidth: '100%', marginTop: 8 }}>
              <SheetLineSpacingControl value={cfg.sideLineSpacing} onChange={setter('sideLineSpacing')} />
            </div>
          </div>
        ) : <AppearanceSection
          outputMode="sheet"
          defaultOpen
          allowCryptogram={false}
          columns={cfg.columns}
          setColumns={setColumns}
          margins={cfg.margins}
          setMargins={setter('margins')}
          pageFormat={cfg.pageFormat}
          setPageFormat={setPageFormat}
          figureSize={cfg.figureSize}
          setFigureSize={setter('figureSize')}
          showFigures={cfg.showFigures}
          setShowFigures={setter('showFigures')}
          figurePlacement={cfg.figurePlacement}
          setFigurePlacement={setter('figurePlacement')}
          headerMode={cfg.headerMode}
          setHeaderMode={setter('headerMode')}
          sheetMeta={cfg.meta}
          patchSheetMeta={patchMeta}
          answerStyle={cfg.answerStyle}
          setAnswerStyle={setter('answerStyle')}
          solutionSpace={cfg.solutionSpace}
          setSolutionSpace={setter('solutionSpace')}
          solutionFill={cfg.solutionFill}
          setSolutionFill={setter('solutionFill')}
          solutionFrame={cfg.solutionFrame}
          setSolutionFrame={setter('solutionFrame')}
          gridTone={cfg.gridTone}
          setGridTone={setter('gridTone')}
          tasksPerPage={cfg.tasksPerPage}
          setTasksPerPage={setter('tasksPerPage')}
          fitFigures={cfg.fitFigures}
          setFitFigures={setter('fitFigures')}
          fontScale={cfg.fontScale}
          setFontScale={setter('fontScale')}
          fontFamily={cfg.fontFamily}
          setFontFamily={setter('fontFamily')}
          italic={cfg.italic}
          setItalic={setter('italic')}
          showFooter={cfg.showFooter}
          setShowFooter={setter('showFooter')}
          showTaskCode={cfg.showTaskCode}
          setShowTaskCode={setter('showTaskCode')}
          hideTaskPrefixes={cfg.hideTaskPrefixes}
          setHideTaskPrefixes={setter('hideTaskPrefixes')}
          showStudentInfo={cfg.showStudentInfo}
          setShowStudentInfo={setter('showStudentInfo')}
          showAnswersInline={cfg.showAnswersInline}
          setShowAnswersInline={setter('showAnswersInline')}
          showAnswersPage={cfg.showAnswersPage}
          setShowAnswersPage={setter('showAnswersPage')}
          variantLabel={cfg.variantLabel}
          setVariantLabel={setter('variantLabel')}
          showVariantLabel={cfg.showVariantLabel}
          setShowVariantLabel={setter('showVariantLabel')}
          variantsCount={variants.length}
          tasksCount={tasksCount}
        />}

        {!twoSided && !empty && hasDrawings && (
          <Space wrap size={8} style={{ display: 'flex', margin: '8px 0 12px' }}>
            <Text type="secondary">Щёлкните по чертежу на листе, чтобы изменить его размер, а стереочертёж — ещё и повернуть.</Text>
            {Object.keys(figures).length > 0 && (
              <>
                <Button size="small" type="link" style={{ padding: 0 }} onClick={() => changeFigures(() => ({}))}>Сбросить настройки чертежей</Button>
                {!onSaveLayout && <Text type="secondary">Настройки действуют, пока открыта печать.</Text>}
                {onSaveLayout && saveState === 'saved' && <Text type="secondary">Сохранено в работе</Text>}
              </>
            )}
            {onSaveLayout && saveState === 'failed' && <Text type="danger">Настройка чертежей не сохранилась в работе — проверьте связь и измените её ещё раз.</Text>}
          </Space>
        )}
      </div>

      {empty ? (
        <Text type="secondary">В работе нет задач для печати.</Text>
      ) : twoSided ? (
        <WorkTwoSidedMode
          variants={sheetVariants}
          workTitle={workTitle}
          classLabel={work?.class ? String(work.class) : ''}
          raw={layout}
          onChange={changeLayout}
          saveState={onSaveLayout ? saveState : ''}
          showKey={cfg.showAnswersPage}
          onShowKey={setter('showAnswersPage')}
        />
      ) : (
        <SheetFigureLayer variants={sheetVariants} mode={figureMode} figures={figures} onChange={changeFigures}
          warning={cfg.printLayout === 'copies' && copiesPlan?.overflow.length > 0
            ? 'Вариант не помещается в полосу: последние задачи обрежутся. Уменьшите чертёж или число копий на листе.' : ''}>
          {cfg.printLayout === 'copies' ? (
            <WorkCopiesPrint
              variants={markedVariants}
              title={cfg.meta.title || workTitle}
              // В поле «Класс» — само значение: «Класс 8», а не «Класс 8 класс».
              classLabel={cfg.meta.classLabel || (work?.class ? String(work.class) : '')}
              perPage={cfg.copiesPerPage}
              variantMode={copiesVariant}
              fontSize={cfg.copiesFontSize}
              fontFamily={cfg.fontFamily}
              hideTaskPrefixes={cfg.copiesHideTaskPrefixes}
              taskSeparators={cfg.copiesSeparators}
              spread={cfg.copiesSpread}
              answerLine={cfg.copiesAnswerLine}
              figureSize={cfg.copiesFigureSize}
              figurePlacement={cfg.copiesFigurePlacement}
              cutLines={cfg.copiesCutLines}
              showName={cfg.copiesShowName}
              showClass={cfg.copiesShowClass}
              showDate={cfg.copiesShowDate}
              showVariantLabel={cfg.showVariantLabel}
              showAnswersPage={cfg.showAnswersPage}
              onEditTask={editFromSheet}
              onPlan={setCopiesPlan}
            />
          ) : cfg.printLayout === 'side' ? (
            <WorkSideBySidePrint
              variants={markedVariants}
              title={cfg.meta.title || workTitle}
              classLabel={cfg.meta.classLabel || (work?.class ? `${work.class} класс` : '')}
              fontSize={cfg.sideFontSize}
              hideTaskPrefixes={cfg.sideHideTaskPrefixes}
              lineSpacing={cfg.sideLineSpacing}
              taskSeparators={cfg.sideTaskSeparators}
              showName={cfg.sideShowName}
              showClass={cfg.sideShowClass}
              showDate={cfg.sideShowDate}
              showAnswersPage={cfg.showAnswersPage}
              pairing={cfg.sidePairing}
              figureSize={cfg.sideFigureSize}
              spread={cfg.sideSpread}
              figureAlign={cfg.sideFigureAlign}
              showVariantLabel={cfg.showVariantLabel}
              onEditTask={editFromSheet}
            />
          ) : (
            <PrintSheet
              variants={markedVariants}
              variantLabel={cfg.variantLabel || 'Вариант'}
              headerMode={cfg.headerMode}
              layout="workbook"
              columns={cfg.columns}
              margins={cfg.margins}
              pageFormat={cfg.pageFormat}
              showAnswersPage={cfg.showAnswersPage}
              meta={{
                ...cfg.meta,
                title: cfg.meta.title || workTitle,
                showStudentFields: cfg.showStudentInfo,
                showVariant: cfg.showVariantLabel,
              }}
              options={{
                answerStyle: cfg.answerStyle,
                solutionSpace: cfg.solutionSpace,
                solutionFill: cfg.solutionFill,
                solutionFrame: cfg.solutionFrame,
                gridTone: cfg.gridTone,
                tasksPerPage: cfg.tasksPerPage,
                fitFigures: cfg.fitFigures,
                hideTaskPrefixes: cfg.hideTaskPrefixes,
                showTaskCode: cfg.showTaskCode,
                showAnswersInline: cfg.showAnswersInline,
                fontScale: cfg.fontScale,
                fontFamily: cfg.fontFamily,
                italic: cfg.italic,
                showFooter: cfg.showFooter,
                figureSize: cfg.figureSize,
                showFigures: cfg.showFigures,
                figurePlacement: cfg.figurePlacement,
              }}
              editing={{
                // Правят исходную задачу работы, а не копию с подменёнными картинками.
                onEditTask: onEditTask
                  ? (t) => { const full = variants.flatMap((v) => v.tasks || []).find((x) => x.id === t.id); if (full) onEditTask(full); }
                  : undefined,
                onReplaceTask: onReplaceTask
                  ? (vi, ti) => { const full = variants[vi]?.tasks?.[ti]; if (full) onReplaceTask(vi, ti, full); }
                  : undefined,
                onSetFigureSize: onSetTaskOption ? setTaskFigureSize : undefined,
                onSetFigurePlacement: onSetTaskOption ? (vi, ti, v) => onSetTaskOption(vi, ti, 'figurePlacement', v) : undefined,
                onSetShowFigure: onSetTaskOption ? (vi, ti, v) => onSetTaskOption(vi, ti, 'showFigure', v) : undefined,
                onSetSolutionSpace: onSetTaskOption ? (vi, ti, v) => onSetTaskOption(vi, ti, 'solutionSpace', v) : undefined,
              }}
            />
          )}
        </SheetFigureLayer>
      )}
    </div>
  );
}
