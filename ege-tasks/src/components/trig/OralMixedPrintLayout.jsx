import React from 'react';
import { MathInline } from '../shared/MathInline';
import MathRenderer from '../MathRenderer';
import MathText from '../shared/MathText';
import { GraphTaskBody, GraphTaskAnswer } from '../functions/GraphSheetPrintLayout';
import { sheetOptions, sheetSpacingStyle, keyAnswerLatex } from './sheetOptions';
import { GRID_MODES, variantsPerPage, taskPrompt } from './OralCountingPrintLayout';
import './OralCountingPrintLayout.css';
import './OralMixedPrintLayout.css';

const LABELS = Array.from({ length: 60 }, (_, i) => String(i + 1));


// Чем кончается строка: 'eq' — «=», 'var' — «x =», 'answer' — «Ответ:»
const sectionPrompt = (sec, showAnswerSpace = true) => {
  if (!showAnswerSpace) return 'none';
  return sec.promptMode || (sec.equationMode ? 'var' : 'eq');
};

// Вид задания: формула, текстовая задача базы или задание по чертежу. Вид
// берётся у раздела, а у старых снимков (до v3.9.600) — по полям задания.
const taskKind = (sec, q) => {
  if (sec.kind && sec.kind !== 'formula') return sec.kind;
  if (q?.statement_md) return 'text';
  if (q?.question && (q.plot || q.plots || q.chart || q.matching)) return 'graph';
  return 'formula';
};
const isRichSection = (sec) => sec.tasks.some(q => taskKind(sec, q) !== 'formula');

// Текстовая задача (ЕГЭ база): условие markdown — с таблицей или чертежом
// ```planim — и строка ответа под ним.
function TextTaskRow({ q, qi, showAnswerSpace }) {
  return (
    <div className="oral-task oral-task--rich">
      <span className="oral-task-num">{LABELS[qi]})</span>
      <div className="oral-rich-body">
        <MathRenderer text={q.statement_md} />
        {showAnswerSpace && (
          <div className="oral-rich-answer">Ответ: <span className="oral-rich-answer-line" /></div>
        )}
      </div>
    </div>
  );
}

// Задание по графику: тело и строка ответа — те же, что на листе генератора
function GraphTaskRow({ q, qi, showAnswerSpace, figureSize }) {
  return (
    <div className="oral-task oral-task--rich">
      <span className="oral-task-num">{LABELS[qi]})</span>
      <div className="oral-rich-body gsp-embed">
        <div className="oral-rich-question"><MathText text={q.question} /></div>
        <GraphTaskBody task={q} figureSize={figureSize} />
        {showAnswerSpace && <GraphTaskAnswer task={q} />}
      </div>
    </div>
  );
}

// Одно задание — поддерживает вычисления, уравнения и неравенства
function TaskRow({ q, qi, prompt: sectionMode }) {
  const prompt = taskPrompt(q, sectionMode);
  return (
    <div className="oral-task">
      <span className="oral-task-num">{LABELS[qi]})</span>
      <span className={`oral-task-expr${prompt === 'eq' || prompt === 'none' ? '' : ' oral-task-expr--eq'}`}>
        <MathInline latex={q.exprLatex} />
      </span>
      {prompt === 'var' && (
        <span className="oral-task-x-prompt"><MathInline latex={q.varLatex || 'x'} /> =</span>
      )}
      {prompt === 'answer' && <span className="oral-task-x-prompt">Ответ:</span>}
      {prompt === 'eq' && <span className="oral-task-eq">=</span>}
    </div>
  );
}

function VariantPage({ variant, title, mode, showSectionHeaders, columnsCount, opts }) {
  const pageClass =
    mode === 'side' ? 'oral-page oral-page--side' :
    mode === 'half' ? 'oral-page oral-page--half' :
    mode === 'quad' ? 'oral-page oral-page--quad' :
                      'oral-page oral-page--full';

  let globalIdx = 0;

  return (
    <div className={pageClass}>
      {opts.showHeader && (
        <div className="oral-header">
          <div className="oral-header-row1">
            <span className="oral-variant-badge">Вариант {variant.number}</span>
            <span className="oral-field oral-field--fio">ФИО: <span className="oral-line oral-line--name" /></span>
          </div>
          <div className="oral-header-row2">
            {opts.showClassField && (
              <span className="oral-field">Класс: <span className="oral-line oral-line--short" /></span>
            )}
            <span className="oral-field">Дата: <span className="oral-line oral-line--short" /></span>
          </div>
        </div>
      )}

      {opts.showTitle && title && <div className="oral-subtitle">{title}</div>}

      {variant.sections.map((sec, si) => (
        <div key={si} className="oral-mixed-section">
          {showSectionHeaders && <div className="oral-mixed-section-title">{sec.label}</div>}
          {opts.showInstruction && sec.instruction && (
            <div className="oral-instruction">{sec.instruction}</div>
          )}
          {sec.answerNote && (
            <div className="oral-answer-note">{sec.answerNote}</div>
          )}
          {/* Текстовые задачи и задания по чертежу — в одну колонку: условие
              с рисунком в половине колонки не читается */}
          <div className={columnsCount === 2 && !isRichSection(sec) ? 'oral-grid oral-grid--2col' : 'oral-grid oral-grid--1col'}>
            {sec.tasks.map((q, qi) => {
              const kind = taskKind(sec, q);
              const idx = globalIdx++;
              if (kind === 'text') {
                return <TextTaskRow key={qi} q={q} qi={idx} showAnswerSpace={opts.showAnswerSpace} />;
              }
              if (kind === 'graph') {
                return (
                  <GraphTaskRow key={qi} q={q} qi={idx} showAnswerSpace={opts.showAnswerSpace}
                    figureSize={mode === 'full' || mode === 'half' ? 'm' : 's'} />
                );
              }
              return <TaskRow key={qi} q={q} qi={idx} prompt={sectionPrompt(sec, opts.showAnswerSpace)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TeacherKeyPage({ variants, title, opts }) {
  return (
    <div className="oral-key-page">
      <div className="oral-key-header">{title} — Ответы (для учителя)</div>
      <div className="oral-key-variants">
        {variants.map((v) => {
          let globalIdx = 0;
          return (
            <div key={v.number} className="oral-key-variant">
              <div className="oral-key-variant-title">Вариант {v.number}</div>
              <div className="oral-key-grid">
                {v.sections.flatMap((sec) =>
                  sec.tasks.map((q, qi) => {
                    const idx = globalIdx++;
                    const kind = taskKind(sec, q);
                    if (kind !== 'formula') {
                      // Условие длинное — в ключе только номер, раздел и ответ
                      return (
                        <div key={`${sec.id}-${qi}`} className="oral-key-row">
                          <span className="oral-key-num">{LABELS[idx]})</span>
                          <span className="oral-key-expr">{sec.label}</span>
                          <span className="oral-key-ans">
                            {q.resultLatex != null
                              ? <MathInline latex={keyAnswerLatex(q.resultLatex, opts)} />
                              : <MathRenderer text={String(q.answer ?? '')} />}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div key={`${sec.id}-${qi}`} className="oral-key-row">
                        <span className="oral-key-num">{LABELS[idx]})</span>
                        <span className="oral-key-expr"><MathInline latex={q.exprLatex} /></span>
                        <span className="oral-key-eq">
                          {taskPrompt(q, sectionPrompt(sec)) === 'var' && !q.hideKeyPrompt && (
                            <><MathInline latex={q.varLatex || 'x'} /> =</>
                          )}
                          {taskPrompt(q, sectionPrompt(sec)) === 'eq' && '='}
                        </span>
                        <span className="oral-key-ans">
                          <MathInline latex={keyAnswerLatex(q.resultLatex, opts)} />
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function OralMixedPrintLayout({
  variants, title, settings, screenMode = false, fontSize = 's',
}) {
  if (!variants || !variants.length) return null;
  const {
    showTeacherKey = true,
    columnsCount = 2,
    showSectionHeaders = true,
  } = settings || {};
  const opts = sheetOptions(settings || {});
  // Сколько вариантов на листе: общая функция устного счёта — она же понимает
  // старые ключи sideBySide / twoPerPage из сохранённых листов.
  const perPage = variantsPerPage(settings || {});

  let pages;

  // Один VariantPage; раскладка ячейки задаётся режимом, колонки — снаружи.
  const page = (v, mode, cols) => (
    <VariantPage
      key={v.number}
      variant={v}
      title={title}
      mode={mode}
      showSectionHeaders={showSectionHeaders}
      columnsCount={cols}
      opts={opts}
    />
  );

  const chunk = (size) => {
    const out = [];
    for (let i = 0; i < variants.length; i += size) out.push([i, variants.slice(i, i + size)]);
    return out;
  };

  if (perPage === '2side') {
    pages = chunk(2).map(([i, pair]) => (
      <div key={i} className="oral-pair-page">
        {pair.map(v => page(v, 'side', 1))}
      </div>
    ));
  } else if (perPage === '2half') {
    pages = chunk(2).map(([i, pair]) => (
      <div key={i} style={{ pageBreakAfter: 'always', breakAfter: 'page' }}>
        {pair.map(v => page(v, 'half', columnsCount))}
      </div>
    ));
  } else if (perPage in GRID_MODES) {
    // Сетка в две колонки: 4 (2×2), 6 (2×3), 8 (2×4) — те же классы и CSS, что
    // у устного счёта, поэтому четверть листа выглядит одинаково в обоих листах.
    const { mod } = GRID_MODES[perPage];
    pages = chunk(perPage).map(([i, group]) => (
      <div key={i} className={`oral-quad-page${mod ? ` oral-quad-page--${mod}` : ''}`}>
        {group.map(v => page(v, 'quad', 1))}
      </div>
    ));
  } else {
    pages = variants.map(v => page(v, 'full', columnsCount));
  }

  const inner = (
    <>
      {pages}
      {showTeacherKey && <TeacherKeyPage variants={variants} title={title} opts={opts} />}
    </>
  );

  if (screenMode) {
    return (
      <div
        className={`oral-screen-root oral-screen-root--fs-${fontSize}`}
        style={sheetSpacingStyle(opts.lineSpacing)}
      >
        {inner}
      </div>
    );
  }

  return (
    <div className="oral-print-root" data-fs={fontSize} style={sheetSpacingStyle(opts.lineSpacing)}>
      {inner}
    </div>
  );
}
