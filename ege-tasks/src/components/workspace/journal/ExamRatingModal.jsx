import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, App, Button, Modal, Segmented, Spin } from 'antd';
import { DownloadOutlined, LinkOutlined, PrinterOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { blockKindLabel, dayOf, formatNumber } from '../../../utils/classJournal';
import { cutsText, gradeTone, placeText, sumHeat } from '../../../utils/examRating';
import { printPaged } from '../../../utils/printPage';
import './examRating.css';

const dateLabel = (block) => dayOf(block?.date_from)?.split('-').reverse().join('.') || '';

/** Итог ученика: выставленная оценка или «≈5» по сумме. */
function TotalCell({ row }) {
  const set = row.total?.stored ? row.total : null;
  const tone = set ? set.tone : null;
  if (set) return <td className={tone ? `cjr-t-${tone}` : undefined}><b>{set.text}</b></td>;
  if (row.grade == null) return <td />;
  return (
    <td className="cjr-hint" title={row.waiting.length ? `Не сдано: ${row.waiting.join(', ')}` : 'По сумме — итог ещё не выставлен'}>
      {row.waiting.length ? 'w?' : `≈${row.grade}`}
    </td>
  );
}

export function RatingTable({ merged, rows, onOpenStudent }) {
  const common = merged.classes.length > 1;
  return (
    <table className="cjr-table">
      <thead>
        <tr>
          <th className="cjr-num">Место</th>
          {common && <th className="cjr-num">В классе</th>}
          <th className="cjr-name">Ученик</th>
          {common && <th className="cjr-class">Класс</th>}
          {merged.parts.map((p) => <th key={p.key} className="cjr-part"><span>{p.title}</span></th>)}
          <th className="cjr-num">Сумма</th>
          <th className="cjr-num">Итог</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={r.sum == null ? 'is-out' : undefined}>
            <td><b>{placeText(r.place) || '—'}</b></td>
            {common && <td>{placeText(r.classPlace) || '—'}</td>}
            <td className="cjr-name">
              {onOpenStudent
                ? <button type="button" className="cj-name__link" onClick={() => onOpenStudent(r.student)}>{r.student.name || '—'}</button>
                : r.student.name || '—'}
            </td>
            {common && <td className="cjr-class">{r.group?.name}</td>}
            {merged.parts.map((p, i) => (
              <td key={p.key} title={r.cells[i]?.tip || undefined}>{r.cells[i]?.text || ''}</td>
            ))}
            <td className="cjr-sum" style={{ '--cjr-heat': `${Math.round(sumHeat(r.sum, merged.max) ** 2 * 60)}%` }}>
              {r.sum == null ? '—' : formatNumber(r.sum)}
            </td>
            <TotalCell row={r} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Окно «Рейтинг» экзамена (v3.9.618): общий список классов по убыванию суммы.
 * entry — запись `useExamRatings().ratings`.
 */
export default function ExamRatingModal({
  open, entry, canManage = false, onClose, onReload, onLink, onSettings, onOpenStudent,
}) {
  const { message } = App.useApp();
  const [only, setOnly] = useState('');
  const [printing, setPrinting] = useState(false);
  const blockId = entry?.block.id;
  useEffect(() => { setOnly(''); }, [blockId, open]);
  // Окно открыли — перечитываем второй класс: его отметки мог поставить коллега.
  useEffect(() => { if (open) onReload?.(); }, [open, blockId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    // Шире пяти частей (или с колонками «Класс») на книжном листе тесно.
    const wide = (entry?.merged.parts.length || 0) + (entry?.merged.classes.length > 1 ? 2 : 0) > 5;
    printPaged({ size: wide ? 'A4 landscape' : 'A4 portrait', margin: '0', delayBeforePrint: 50 });
    return () => window.removeEventListener('afterprint', done);
  }, [printing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!entry) return null;
  const { block, merged, rating, missing, failed, loading } = entry;
  const rows = only ? merged.rows.filter((r) => r.blockId === only) : merged.rows;
  const shown = only ? merged.classes.filter((c) => c.blockId === only) : merged.classes;
  const names = shown.map((c) => c.name).join(' + ');
  const ranked = rows.filter((r) => r.sum != null).length;
  const incomplete = failed || missing.length > 0;
  const scopeNote = incomplete ? `Места — только среди: ${merged.classes.map((c) => c.name).join(', ')}` : '';

  const exportExcel = async () => {
    try {
      const [{ ratingSheets }, { downloadXlsx }] = await Promise.all([
        import('../../../utils/journalExport'), import('../../../utils/xlsxWriter'),
      ]);
      downloadXlsx(
        ratingSheets({ block, merged, rows, cuts: rating.cuts, names, note: scopeNote }),
        ['Рейтинг', block.title, names, dayOf(block.date_from)].filter(Boolean).join(' '),
      );
    } catch (e) {
      console.error('rating export failed', e);
      message.error('Не удалось выгрузить Excel');
    }
  };

  return (
    <>
      <Modal
        open={open}
        onCancel={onClose}
        footer={null}
        width={1040}
        style={{ maxWidth: '96vw', top: 32 }}
        title={`Рейтинг · ${blockKindLabel(block)} «${block.title}»`}
        destroyOnHidden
      >
        <div className="cjr-bar">
          {merged.classes.length > 1 && (
            <Segmented
              value={only}
              onChange={setOnly}
              options={[
                { value: '', label: merged.classes.length === 2 ? 'Оба класса' : 'Все классы' },
                ...merged.classes.map((c) => ({ value: c.blockId, label: c.name })),
              ]}
            />
          )}
          <span className="cjr-bar__info">
            {dateLabel(block)} · в рейтинге {ranked} из {rows.length}
          </span>
          <span style={{ flex: 1 }} />
          {rating.key && <Button icon={<ReloadOutlined />} onClick={onReload} loading={loading} aria-label="Обновить отметки второго класса" title="Обновить отметки второго класса" />}
          {canManage && <Button icon={<SettingOutlined />} onClick={onSettings}>Части и границы</Button>}
          {canManage && <Button icon={<LinkOutlined />} onClick={onLink}>Добавить класс…</Button>}
          <Button icon={<DownloadOutlined />} onClick={exportExcel} disabled={loading}>Excel</Button>
          <Button icon={<PrinterOutlined />} onClick={() => setPrinting(true)} disabled={loading || printing}>Печать</Button>
        </div>
        {failed && (
          <Alert
            type="warning" showIcon className="cjr-alert"
            message="Второй класс не загрузился — места посчитаны только по этому классу"
            action={<Button size="small" onClick={onReload}>Повторить</Button>}
          />
        )}
        {missing.length > 0 && (
          <Alert
            type="warning" showIcon className="cjr-alert"
            message={`Нет экзамена: ${missing.map((c) => c.name || 'класс').join(', ')}. ${scopeNote}`}
            description="Экзамен там удалён, его рейтинг выключен или вы не ведёте этот класс. Чтобы видеть общий список, станьте вторым учителем класса."
          />
        )}
        {merged.mismatched.length > 0 && (
          <Alert
            type="info" showIcon className="cjr-alert"
            message={`Части есть не во всех классах: ${merged.mismatched.join(', ')}`}
            description="Части сводятся по названию. Сумма каждого ученика считается по частям его класса — сравните, одинаковый ли у классов максимум."
          />
        )}
        <Spin spinning={loading}>
          <div className="cjr-scroll">
            <RatingTable merged={merged} rows={rows} onOpenStudent={onOpenStudent} />
          </div>
        </Spin>
        {rating.cuts && <div className="cjr-foot">Оценка по сумме: {cutsText(rating.cuts)}</div>}
      </Modal>
      {printing && createPortal(
        <div className="cjr-print-root">
          <h1>{block.title}</h1>
          <p>Рейтинг · {[names, dateLabel(block)].filter(Boolean).join(' · ')}</p>
          {scopeNote && <p>{scopeNote}</p>}
          <RatingTable merged={merged} rows={rows} />
        </div>,
        document.body,
      )}
    </>
  );
}
