import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { App, Dropdown } from 'antd';
import {
  CalendarOutlined, CaretDownOutlined, CaretUpOutlined, ClockCircleOutlined, DownOutlined, EditOutlined, EyeInvisibleOutlined, FlagOutlined, MobileOutlined,
  MoreOutlined, RightOutlined, TrophyOutlined,
} from '@ant-design/icons';
import {
  shortDay, headerSpans, formatAvg, formatNumber, GRADE_TONE, columnWeight, editText,
  startsBlockSection, viewBadge, roleLabel, blockKindLabel, isVacationBlock, PART_FORMAT_LABELS, periodLabel, isTopicBlock,
  journalColumnGroup, markKey, lastReachedColumn, localDay,
} from '../../../utils/classJournal';
import { groupHex } from '../ui';

/**
 * Сетка журнала: ученики × колонки, ввод как в таблице.
 *
 *   клик — выбрать клетку, двойной клик / Enter / F2 — править;
 *   цифра или буква — сразу ввод поверх; Enter — записать и вниз,
 *   Tab — вправо, Esc — отмена, Delete — очистить; Ctrl+V — вставить блок
 *   из Google Таблиц/Excel начиная с выбранной клетки; Ctrl+C — значение;
 *   Ctrl+Z — отменить последнюю правку.
 *
 * Запись — через `onCommit(c, r, raw)`: родитель разбирает ввод по шкале
 * колонки и возвращает текст ошибки (редактор остаётся открытым) или null.
 */

// Ширины продублированы в journal.css (scroll-padding, right у итогов).
const NAME_W = 190;
const COL_W = 84;
const TOPIC_W = 153;
const VACATION_W = 116; // каникулы, свёрнутые до итога: в шапке должно поместиться слово
const SUM_W = 56;

const SORT_TIP = 'Клик — сортировка: больше → меньше → по алфавиту. Пока вы вносите отметки, строки не переезжают';

function baseScaleLabel(col) {
  if (col.computed === 'place') return col.commonWith > 1 ? `классов: ${col.commonWith}` : 'в классе';
  if (col.computed) return 'баллы';
  if (col.vacationId) return col.vacationShared ? 'общая' : 'личная';
  if (col.online) return 'онлайн';
  switch (col.scale) {
    case 'points': return col.max_score ? `из ${formatNumber(col.max_score)}` : 'баллы';
    case 'grade': return '2–5';
    case 'pass': return 'зачёт';
    case 'percent': return '%';
    default: return '';
  }
}

// Свой вид колонки (v3.9.312) — «из 20 → оценка».
function scaleLabel(col) {
  const badge = viewBadge(col);
  return badge ? `${baseScaleLabel(col)} → ${badge}` : baseScaleLabel(col);
}

function blockKindLabelLower(block) {
  return blockKindLabel(block).toLowerCase();
}

function columnTip(col, block) {
  if (col.computed) {
    return [
      col.computed === 'sum' ? 'Сумма баллов по частям — считается сама' : 'Место по сумме — считается само',
      col.commonWith > 1 ? `общий рейтинг: классов — ${col.commonWith}` : 'рейтинг одного класса',
      'клик — открыть рейтинг',
    ].join('\n');
  }
  return [
    col.title,
    col.period ? `аттестация за ${periodLabel(col.period)}: в пустой клетке — средний за период; в средний за год не входит` : null,
    col.day && !col.period ? `дата ${shortDay(col.day)}` : null,
    block ? `${blockKindLabelLower(block)} «${block.title}» · ${roleLabel(block, col.role).toLowerCase()}` : null,
    block && col.format ? PART_FORMAT_LABELS[col.format].toLowerCase() : null,
    block && col.role !== 'total'
      ? (isVacationBlock(block) ? 'в средний за год идёт «Итог»' : `в средний за год ${blockKindLabelLower(block)} идёт итогом`) : null,
    col.category || null,
    col.lessonLabel ? `урок: ${col.lessonLabel} — «н» из посещаемости` : null,
    col.ref?.type === 'sheet' ? `лист генератора: «${col.ref.title || ''}»` : null,
    col.ref?.type === 'geometry_work' ? `работа по геометрии: «${col.ref.title || ''}»` : null,
    col.vacationId ? 'процент верных считается сам, несданная работа — ноль; «1/3» — сдано работ'
      : col.online ? (col.virtual ? 'онлайн-работа: результаты из попыток учеников' : 'онлайн-работа') : null,
    columnWeight(col) === 0 && !col.period ? 'не входит в средний' : columnWeight(col) !== 1 ? `вес ×${formatNumber(columnWeight(col))}` : null,
    col.note || null,
  ].filter(Boolean).join('\n');
}

// Границы интенсива в сетке: начало/конец интенсива и новый день внутри него.
function boundaryClass(columns, c) {
  const col = columns[c];
  const prev = columns[c - 1];
  if (startsBlockSection(columns, c)) return 'cj-sec';
  const group = journalColumnGroup(col);
  const previousGroup = journalColumnGroup(prev);
  if (prev && group !== previousGroup) return 'cj-edge';
  return '';
}

function cellClass(cell, selected, error, extra, gap, unsaved) {
  const cls = ['cj-cell'];
  if (unsaved) cls.push('is-unsaved');
  if (gap) cls.push('is-gap');
  if (extra) cls.push(extra);
  if (cell.tone) cls.push(`cj-t-${cell.tone}`);
  if (cell.textTone) cls.push(`cj-x-${cell.textTone}`);
  if (cell.retake) cls.push('cj-retake');
  if (selected) cls.push(error ? 'is-err' : 'is-sel');
  return cls.join(' ');
}

const Row = memo(function Row({
  r, row, columns, colClass, selC, edit, onOpenStudent, editorProps, onOpenTopicStudent, gaps, unsaved,
}) {
  const { student, cells, summary } = row;
  const avgTone = summary.avg != null ? GRADE_TONE[Math.round(summary.avg)] : null;
  return (
    <tr className={student.former ? 'cj-row--former' : undefined}>
      <td className="cj-name" title={student.name}>
        <button
          type="button"
          className="cj-name__link"
          title={`${student.name || ''}\nОтметки, долги и комментарии`}
          onClick={() => onOpenStudent?.(student)}
        >
          {student.name || '—'}
        </button>
        {student.former && <span className="cj-name__tag">выбыл</span>}
      </td>
      {columns.map((col, c) => {
        const cell = cells[c];
        const editing = edit && edit.c === c;
        const gap = !!col.id && !!gaps?.has(markKey(col.id, student.id));
        const lost = !!col.id && !!unsaved?.has(markKey(col.id, student.id));
        return (
          <td
            key={col.key}
            data-r={r}
            data-c={c}
            className={cellClass(cell, selC === c || editing, editing && edit.error, colClass[c], gap, lost)}
            title={editing ? edit.error || undefined
              : [lost ? 'Не сохранено на сервере' : null, cell.tip].filter(Boolean).join('\n') || (gap ? 'Нет отметки' : undefined)}
          >
            {col.topicSummary ? (
              <button
                type="button"
                className="cj-topic-progress"
                aria-label={`${student.name}, ${col.title}. ${cell.tip}`}
                onClick={() => onOpenTopicStudent?.(col.topicId, student)}
              >
                {cell.text}
              </button>
            ) : editing ? (
              <input
                {...editorProps}
                className={`cj-editor${edit.error ? ' is-err' : ''}`}
                value={edit.text}
                aria-label={`${student.name}, ${col.title}`}
                aria-invalid={!!edit.error}
              />
            ) : (
              <>
                {cell.attempts ? cell.attempts.map((t, i) => (
                  <span key={i} className={t.best ? 'cj-try cj-try--best' : 'cj-try'}>{t.text}</span>
                )) : cell.text}
                {cell.late && <ClockCircleOutlined className="cj-late" aria-label="после срока" />}
              </>
            )}
            {cell.kind === 'override' && <i className="cj-flag cj-flag--override" />}
            {cell.comment && <i className="cj-flag cj-flag--comment" />}
          </td>
        );
      })}
      <td className={`cj-sum cj-sum--avg${avgTone ? ` cj-t-${avgTone}` : ''}`}>
        {summary.avg != null ? formatAvg(summary.avg) : <span className="cj-none">—</span>}
      </td>
      <td
        className="cj-sum"
        title={summary.debts
          ? [
            `не писал: ${summary.absences}`,
            summary.waits ? `вейтинг: ${summary.waits}` : null,
            summary.retakes ? `дозачёт: ${summary.retakes}` : null,
            `не сдал онлайн в срок: ${summary.overdue}`,
            'клик — список',
          ].filter(Boolean).join(', ')
          : undefined}
      >
        {summary.debts ? (
          <button
            type="button"
            className="cj-debt"
            aria-label={`${student.name}, долгов: ${summary.debts}. Показать список`}
            onClick={() => onOpenStudent?.(student)}
          >
            {summary.debts}
          </button>
        ) : <span className="cj-none">—</span>}
      </td>
    </tr>
  );
});

// Заголовок, по которому сортируются строки.
function SortButton({ by, sort, onSort, children }) {
  const active = sort?.by === by && by !== 'name';
  return (
    <button type="button" className="cj-sort" disabled={!onSort} onClick={() => onSort?.(by)}>
      {children}
      {active && (sort.dir === 'asc' ? <CaretUpOutlined aria-hidden="true" /> : <CaretDownOutlined aria-hidden="true" />)}
    </button>
  );
}

const ariaSort = (sort, by) => (sort?.by === by ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);

export default function JournalGrid({
  rows,
  columns,
  colStats,
  canEdit,
  menuFor,
  onMenu,
  onCommit,
  onPaste,
  onOpenStudent,
  blocks = new Map(),
  blockMenuFor,
  onBlockMenu,
  onTopicToggle,
  onOpenTopicStudent,
  gaps = null, // Set markKey — подсвеченные пустые клетки
  gapsKey = null, // новый ключ — перейти к первой из них
  onUndo, // Ctrl+Z — отменить последнюю правку
  unsaved = null, // Map markKey → … — отметки, которые не записались
  sort = null, // { by: name|avg|debts, dir } — порядок строк, сами строки уже в нём
  onSort,
  openKey = null, // новый ключ — прокрутить к последним прошедшим колонкам
  focusCell = null, // { key, studentId } — выбрать клетку и показать её
}) {
  const { message } = App.useApp();
  const scrollRef = useRef(null);
  const [sel, setSel] = useState(null); // { r, c }
  const [edit, setEdit] = useState(null); // { r, c, text, replace, error }
  const editRef = useRef(null);
  const [status, setStatus] = useState('');

  const nRows = rows.length;
  const nCols = columns.length;
  const columnKeys = columns.map((col) => col.key).join('|');
  const rowKeys = rows.map((row) => row.student.id).join('|');

  // Состояние правки дублируется в ref: blur редактора приходит синхронно
  // посреди нашего же focus() — по state он ещё «открыт», по ref уже нет.
  const setEditBoth = useCallback((next) => {
    editRef.current = typeof next === 'function' ? next(editRef.current) : next;
    setEdit(editRef.current);
  }, []);

  // Свёртка, период, скрытие и сортировка меняют места колонок и строк:
  // прежний выбор указывал бы уже на другую клетку.
  useEffect(() => {
    setSel(null);
    setEditBoth(null);
  }, [rowKeys, columnKeys, setEditBoth]);

  useEffect(() => {
    if (!sel) return;
    const td = scrollRef.current?.querySelector(`td[data-r="${sel.r}"][data-c="${sel.c}"]`);
    td?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [sel]);

  const focusGrid = () => scrollRef.current?.focus({ preventScroll: true });

  // Пришли за пустыми клетками — показываем первую и сразу готовы к вводу.
  // Стоит после сброса выбора при смене колонок: иначе он стёр бы и этот.
  const shownGaps = useRef(null);
  useEffect(() => {
    if (!gapsKey || !gaps || shownGaps.current === gapsKey) return;
    const isGap = (row, col) => !!col.id && gaps.has(markKey(col.id, row.student.id));
    const r = rows.findIndex((row) => columns.some((col) => isGap(row, col)));
    if (r < 0) return;
    shownGaps.current = gapsKey;
    const c = columns.findIndex((col) => isGap(rows[r], col));
    setSel({ r, c });
    focusGrid();
    scrollRef.current?.querySelector(`td[data-r="${r}"][data-c="${c}"]`)
      ?.scrollIntoView?.({ block: 'center', inline: 'center' });
  }, [gapsKey, gaps, rows, columns]);

  // Из карточки ученика — к его клетке. Колонка могла быть в свёрнутом блоке:
  // тогда ждём, пока её раскроют.
  const shownCell = useRef(null);
  useEffect(() => {
    if (!focusCell || shownCell.current === focusCell) return;
    const r = rows.findIndex((row) => row.student.id === focusCell.studentId);
    const c = columns.findIndex((col) => col.key === focusCell.key);
    if (r < 0 || c < 0) return;
    shownCell.current = focusCell;
    setSel({ r, c });
    focusGrid();
    scrollRef.current?.querySelector(`td[data-r="${r}"][data-c="${c}"]`)
      ?.scrollIntoView?.({ block: 'center', inline: 'center' });
  }, [focusCell, rows, columns]);

  const initialText = (r, c) => {
    const cell = rows[r]?.cells[c];
    return cell?.stored ? editText(columns[c], cell.stored, cell) : '';
  };

  const moveFrom = (from, dir) => {
    if (!from) return;
    let { r, c } = from;
    if (dir === 'down') r = Math.min(nRows - 1, r + 1);
    if (dir === 'up') r = Math.max(0, r - 1);
    if (dir === 'right') c = Math.min(nCols - 1, c + 1);
    if (dir === 'left') c = Math.max(0, c - 1);
    setSel({ r, c });
  };

  const startEdit = (r, c, text, replace) => {
    if (!canEdit || !rows[r] || !columns[c] || columns[c].topicSummary || columns[c].readOnly) return;
    setSel({ r, c });
    setStatus('');
    setEditBoth({ r, c, text, replace, error: '' });
  };

  const describe = (r, c) => `${rows[r]?.student?.name || 'Ученик'}, «${columns[c]?.title || ''}»`;

  // Записать правку. move — куда перейти после (или null). false = ошибка ввода.
  const commitEdit = (move) => {
    const cur = editRef.current;
    if (!cur) return true;
    const err = onCommit(cur.c, cur.r, cur.text);
    if (err) {
      setEditBoth({ ...cur, error: err });
      setStatus(`${describe(cur.r, cur.c)}: ${err}`);
      return false;
    }
    setEditBoth(null);
    setStatus('');
    if (move) moveFrom({ r: cur.r, c: cur.c }, move);
    focusGrid();
    return true;
  };

  const onEditorKeyDown = (e) => {
    e.stopPropagation();
    const cur = editRef.current;
    if (!cur) return;
    const arrows = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit(e.shiftKey ? 'up' : 'down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      commitEdit(e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditBoth(null);
      setStatus('');
      focusGrid();
    } else if (cur.replace && arrows[e.key]) {
      // Ввод «поверх» (начат с буквы/цифры) — стрелки записывают и идут дальше,
      // как в таблицах; правка через Enter/F2 оставляет стрелкам курсор.
      e.preventDefault();
      commitEdit(arrows[e.key]);
    }
  };

  const onEditorBlur = () => {
    const cur = editRef.current;
    if (!cur) return;
    // Ушли мышью — пишем без перехода; с ошибкой правку не держим (фокуса уже
    // нет), но причину показываем.
    const err = onCommit(cur.c, cur.r, cur.text);
    setEditBoth(null);
    setStatus(err ? `${describe(cur.r, cur.c)}: ${err} — не записано` : '');
    // Строка под таблицей может быть за краем экрана, а набранное уже убрано.
    if (err) message.warning(`«${cur.text}» не записано — ${describe(cur.r, cur.c)}. ${err}`, 6);
  };

  const onEditorPaste = (e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return; // одно значение — обычная вставка
    e.preventDefault();
    const cur = editRef.current;
    setEditBoth(null);
    focusGrid();
    if (cur) onPaste(cur.r, cur.c, text);
  };

  const editorProps = useMemo(() => ({
    autoFocus: true,
    onChange: (e) => {
      const text = e.target.value;
      setEditBoth((cur) => (cur ? { ...cur, text, error: '' } : cur));
    },
    onKeyDown: onEditorKeyDown,
    onBlur: onEditorBlur,
    onPaste: onEditorPaste,
    // Правка стоящего значения — выделить целиком (набор заменит); ввод поверх
    // начат с символа — курсор за ним.
    onFocus: (e) => {
      const el = e.target;
      if (editRef.current?.replace) el.setSelectionRange(el.value.length, el.value.length);
      else el.select();
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, columns, onCommit, onPaste]);

  const onKeyDown = (e) => {
    // Клавиши с кнопок внутри сетки (шапка колонки, имя ученика) — их собственные.
    if (e.target !== e.currentTarget) return;
    if (editRef.current || !nRows || !nCols) return;
    // По коду клавиши: в русской раскладке key — «я».
    if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (canEdit) onUndo?.();
      return;
    }
    const { key } = e;
    if (!sel) {
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) {
        e.preventDefault();
        setSel({ r: 0, c: 0 });
      }
      return;
    }
    switch (key) {
      case 'ArrowDown': e.preventDefault(); moveFrom(sel, 'down'); return;
      case 'ArrowUp': e.preventDefault(); moveFrom(sel, 'up'); return;
      case 'ArrowLeft': e.preventDefault(); moveFrom(sel, 'left'); return;
      case 'ArrowRight': e.preventDefault(); moveFrom(sel, 'right'); return;
      case 'Tab': e.preventDefault(); moveFrom(sel, e.shiftKey ? 'left' : 'right'); return;
      case 'Enter':
      case 'F2':
        e.preventDefault();
        if (columns[sel.c]?.topicSummary) {
          if (key === 'Enter') onOpenTopicStudent?.(columns[sel.c].topicId, rows[sel.r].student);
          return;
        }
        startEdit(sel.r, sel.c, initialText(sel.r, sel.c), false);
        return;
      case 'Delete':
      case 'Backspace': {
        e.preventDefault();
        if (!canEdit || columns[sel.c]?.topicSummary || columns[sel.c]?.readOnly) return;
        const err = onCommit(sel.c, sel.r, '');
        setStatus(err ? `${describe(sel.r, sel.c)}: ${err}` : '');
        return;
      }
      case 'Escape':
        setSel(null);
        setStatus('');
        return;
      default:
        if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          startEdit(sel.r, sel.c, key, true);
        }
    }
  };

  const cellFromEvent = (e) => {
    const td = e.target.closest?.('td[data-c]');
    return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null;
  };

  const onMouseDown = (e) => {
    const pos = cellFromEvent(e);
    if (!pos) return;
    const cur = editRef.current;
    if (cur && cur.r === pos.r && cur.c === pos.c) return; // клик в свой редактор
    setSel(pos);
  };

  const onDoubleClick = (e) => {
    const pos = cellFromEvent(e);
    if (pos) startEdit(pos.r, pos.c, initialText(pos.r, pos.c), false);
  };

  const onPasteGrid = (e) => {
    if (e.target !== e.currentTarget || editRef.current || !sel || !canEdit || columns[sel.c]?.topicSummary || columns[sel.c]?.readOnly) return;
    const text = e.clipboardData?.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    onPaste(sel.r, sel.c, text);
  };

  const onCopy = (e) => {
    if (editRef.current || !sel) return;
    const cell = rows[sel.r]?.cells[sel.c];
    e.clipboardData?.setData('text/plain', cell?.text || '');
    e.preventDefault();
  };

  const spans = useMemo(() => headerSpans(columns, blocks), [columns, blocks]);
  const singleColumnTopics = useMemo(() => new Set(
    spans.filter((span) => span.span === 1 && isTopicBlock(blocks.get(span.blockId))).map((span) => span.blockId),
  ), [spans, blocks]);
  const foldedVacations = useMemo(() => new Set(
    spans.filter((span) => span.span === 1 && isVacationBlock(blocks.get(span.blockId))).map((span) => span.blockId),
  ), [spans, blocks]);
  const topicSummaries = new Map(columns.filter((col) => col.topicSummary).map((col) => [col.topicId, col]));
  const colClass = useMemo(() => columns.map((col, c) => [
    boundaryClass(columns, c),
    col.blockId ? 'cj-inblock' : '',
    col.topicId ? 'cj-intopic' : '',
    col.role === 'total' || col.period || col.computed ? 'cj-role-total' : '',
  ].filter(Boolean).join(' ')), [columns]);
  const widthOf = (col) => (singleColumnTopics.has(col.topicId) ? TOPIC_W : foldedVacations.has(col.blockId) ? VACATION_W : COL_W);
  const tableWidth = NAME_W + columns.reduce((sum, col) => sum + widthOf(col), 0) + 2 * SUM_W;

  // Открыли класс или период — сразу видны последние колонки, а не сентябрь.
  // Будущие (итог четверти, каникулы) остаются правее. До отрисовки: иначе
  // таблица мигнёт началом года.
  const openedKey = useRef(null);
  useLayoutEffect(() => {
    if (!openKey || openedKey.current === openKey || !scrollRef.current) return;
    openedKey.current = openKey;
    const last = lastReachedColumn(columns, localDay(new Date().toISOString()));
    const right = columns.slice(0, last + 1).reduce((sum, col) => sum + widthOf(col), NAME_W);
    scrollRef.current.scrollLeft = Math.max(0, right + 2 * SUM_W - scrollRef.current.clientWidth);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  // Итоги класса — без выбывших (их строки видны, но класс уже не их).
  const classAvg = useMemo(() => {
    const avgs = rows.filter((r) => !r.student.former).map((r) => r.summary.avg).filter((x) => x != null);
    return avgs.length ? avgs.reduce((s, x) => s + x, 0) / avgs.length : null;
  }, [rows]);
  const totalDebts = rows.reduce((s, r) => s + (r.student.former ? 0 : r.summary.debts), 0);

  return (
    <>
      <div
        ref={scrollRef}
        className={columns.some((column) => column.topicId) ? 'cj-scroll cj-scroll--topics' : 'cj-scroll'}
        tabIndex={0}
        role="region"
        aria-label="Журнал класса. Стрелки — переход по клеткам, Enter — ввод, Ctrl+V — вставка из таблицы"
        onKeyDown={onKeyDown}
        onMouseDown={onMouseDown}
        onDoubleClick={onDoubleClick}
        onPaste={onPasteGrid}
        onCopy={onCopy}
      >
        <table className="cj-table" lang="ru" style={{ width: tableWidth }}>
          <colgroup>
            <col style={{ width: NAME_W }} />
            {columns.map((col) => <col key={col.key} style={{ width: widthOf(col) }} />)}
            <col style={{ width: SUM_W }} />
            <col style={{ width: SUM_W }} />
          </colgroup>
          <thead>
            <tr className="cj-months">
              <th className="cj-corner" rowSpan={2} title="Клик — порядок по алфавиту">
                <SortButton by="name" sort={sort} onSort={onSort}>Ученик</SortButton>
              </th>
              {spans.map((s, i) => {
                if (!s.blockId) return <th key={`${s.key}-${i}`} colSpan={s.span}>{s.label}</th>;
                const block = blocks.get(s.blockId);
                const items = blockMenuFor ? blockMenuFor(block) : [];
                if (isTopicBlock(block)) {
                  const summary = topicSummaries.get(block.id);
                  return (
                    <th key={s.key} rowSpan={summary ? 2 : undefined} colSpan={s.span} className="cj-topich cj-edge">
                      <div className="cj-topich__actions">
                        <button
                          type="button"
                          className="cj-topich__toggle"
                          onClick={() => onTopicToggle?.(block.id)}
                          aria-expanded={!summary}
                          aria-label={`${summary ? 'Развернуть' : 'Свернуть'} тему «${s.label}», работ: ${summary?.topicSize ?? s.span}`}
                          title={s.label}
                        >
                          {summary ? <RightOutlined aria-hidden="true" /> : <DownOutlined aria-hidden="true" />}
                          <span>
                            <span className="cj-topich__title">{s.label}</span>
                            <span className="cj-topich__count">Работ: {summary?.topicSize ?? s.span}</span>
                          </span>
                        </button>
                        {items.length > 0 && (
                          <Dropdown trigger={['click']} menu={{ items, onClick: ({ key }) => onBlockMenu(key, block) }}>
                            <button type="button" className="cj-topich__menu" aria-label={`Действия темы «${s.label}»`}>
                              <MoreOutlined />
                            </button>
                          </Dropdown>
                        )}
                      </div>
                    </th>
                  );
                }
                const label = (
                  <button type="button" className="cj-blockh__btn" title={s.label}>
                    <span className="cj-blockh__label">{s.label}</span>
                    {items.length > 0 && <DownOutlined className="cj-blockh__caret" />}
                  </button>
                );
                return (
                  <th key={`${s.key}-${i}`} colSpan={s.span} className={`cj-blockh${i > 0 ? ' cj-edge' : ''}`}>
                    {items.length ? (
                      <Dropdown trigger={['click']} menu={{ items, onClick: ({ key }) => onBlockMenu(key, block) }}>
                        {label}
                      </Dropdown>
                    ) : label}
                  </th>
                );
              })}
              <th className="cj-sumh cj-sum--avg" rowSpan={2} aria-sort={ariaSort(sort, 'avg')} title={`Средняя оценка: взвешенная по весам колонок, зачёт и «н» не входят\n${SORT_TIP}`}>
                <SortButton by="avg" sort={sort} onSort={onSort}>Ср.</SortButton>
              </th>
              <th className="cj-sumh" rowSpan={2} aria-sort={ariaSort(sort, 'debts')} title={`Долги: «н» (не писал), «w» (вейтинг), оценки с точкой (дозачёт) и онлайн-работы, не сданные в срок. Зачёт, экзамен или каникулы — один долг; поставлен итог — долга нет\n${SORT_TIP}`}>
                <SortButton by="debts" sort={sort} onSort={onSort}>Долги</SortButton>
              </th>
            </tr>
            <tr className="cj-cols">
              {columns.map((col, c) => {
                if (col.topicSummary) return null;
                const items = menuFor(col);
                const cat = col.category ? groupHex(col.category).base : 'transparent';
                const w = columnWeight(col);
                const head = (
                  <button
                    type="button"
                    className="cj-colh__btn"
                    title={columnTip(col, col.blockId ? blocks.get(col.blockId) : null)}
                    onClick={col.computed ? () => onMenu('open-rating', col) : undefined}
                  >
                    <span className="cj-colh__date">{shortDay(col.day) || '—'}</span>
                    <span className="cj-colh__title">{col.title}</span>
                    {col.period ? (
                      <span className="cj-colh__meta"><FlagOutlined /> {periodLabel(col.period)}</span>
                    ) : (
                      <span className="cj-colh__meta">
                        {col.computed ? <TrophyOutlined /> : col.online ? <MobileOutlined /> : <EditOutlined />}
                        {col.blockId && col.format === 'oral' && <span>устно ·</span>}
                        {scaleLabel(col)}
                        {col.lessonId && <CalendarOutlined aria-label="колонка урока" />}
                        {w === 0 && !col.computed && <span>· вне ср.</span>}
                        {w > 0 && w !== 1 && <span>· ×{formatNumber(w)}</span>}
                        {col.hidden && <EyeInvisibleOutlined />}
                      </span>
                    )}
                  </button>
                );
                return (
                  <th
                    key={col.key}
                    className={`cj-colh${col.hidden ? ' cj-colh--hidden' : ''}${col.virtual ? ' cj-colh--virtual' : ''}${colClass[c] ? ` ${colClass[c]}` : ''}`}
                    style={{ '--cj-cat': cat }}
                  >
                    {items.length ? (
                      <Dropdown
                        trigger={['click']}
                        menu={{ items, onClick: ({ key }) => onMenu(key, col) }}
                      >
                        {head}
                      </Dropdown>
                    ) : head}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <Row
                key={row.student.id}
                r={r}
                row={row}
                columns={columns}
                colClass={colClass}
                selC={sel && sel.r === r ? sel.c : -1}
                edit={edit && edit.r === r ? edit : null}
                onOpenStudent={onOpenStudent}
                onOpenTopicStudent={onOpenTopicStudent}
                editorProps={editorProps}
                gaps={gaps}
                unsaved={unsaved}
              />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="cj-name">Средний по классу</td>
              {columns.map((col, c) => {
                if (col.topicSummary || col.computed === 'place') return <td key={col.key} className={colClass[c]} />;
                const st = colStats[c];
                const gap = st.total - st.filled;
                return (
                  <td
                    key={col.key}
                    className={colClass[c] || undefined}
                    title={col.computed ? `средняя сумма; сдавали: ${st.filled} из ${st.total}` : [gap ? `не внесено: ${gap}` : 'внесено у всех', st.retaken ? `пересдали: ${st.retaken}` : null].filter(Boolean).join(' · ')}
                  >
                    <span className="cj-foot__avg">{st.avg != null ? formatAvg(st.avg) : '—'}</span>
                    <span className={`cj-foot__fill${gap && !col.online && !col.computed ? ' is-gap' : ''}`}>
                      {st.filled}/{st.total}
                      {st.retaken > 0 && <span className="cj-foot__retaken"> · ↻{st.retaken}</span>}
                    </span>
                  </td>
                );
              })}
              <td className="cj-sum cj-sum--avg">{classAvg != null ? formatAvg(classAvg) : '—'}</td>
              <td className="cj-sum">{totalDebts || '—'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="cj-status" role="status" aria-live="polite">{status}</div>
    </>
  );
}
