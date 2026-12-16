import { Fragment } from 'react';
import MathRenderer from '../../../shared/components/MathRenderer';
import { DEFAULT_LOGO_PATH, headerLines, ticketLabel } from '../../../utils/examTickets';

/** Адрес логотипа набора: «Взмах» из public/, загруженный или никакого. */
export function logoSrcOf(settings, logoData) {
  if (settings.logo === 'none') return null;
  if (settings.logo === 'custom') return logoData || null;
  return `${import.meta.env.BASE_URL || '/'}${DEFAULT_LOGO_PATH}`;
}

function HeaderLine({ line }) {
  return (
    <div className={`tk-head-line${line.big ? ' tk-head-line--big' : ''}`}>
      {line.parts.map((p, i) => {
        if (p.bold) return <b key={i}>{p.text}</b>;
        if (p.italic) return <i key={i}>{p.text}</i>;
        return <Fragment key={i}>{p.text}</Fragment>;
      })}
    </div>
  );
}

/** Шапка: строки организации, логотип, линия, подзаголовок сессии, строки под ним. */
export function TicketHeader({ settings, logoSrc }) {
  const top = headerLines(settings.orgTop);
  const below = [...headerLines(settings.subtitle), ...headerLines(settings.orgBottom)];
  return (
    <div className="tk-head">
      {top.map((line, i) => <HeaderLine key={`t${i}`} line={line} />)}
      {logoSrc && (
        <div className="tk-logo">
          <img src={logoSrc} alt="" style={{ height: `${settings.logoMm}mm` }} />
        </div>
      )}
      {settings.showRule && <div className="tk-rule" />}
      {below.map((line, i) => <HeaderLine key={`b${i}`} line={line} />)}
    </div>
  );
}

/**
 * Содержимое билета — одно и то же в предпросмотре, в зоне замера и на листе:
 * высота, которую намеряли, обязана совпасть с печатной.
 */
export default function TicketContent({ ticket, no, settings, logoSrc }) {
  const label = ticketLabel(settings.label, no);
  return (
    <div className="tk-content">
      <TicketHeader settings={settings} logoSrc={logoSrc} />
      {label && <div className="tk-label">{label}</div>}
      <div className="tk-text">
        {ticket.text?.trim()
          ? <MathRenderer content={ticket.text} />
          : <span className="tk-empty no-print">Текст билета пока пуст</span>}
      </div>
    </div>
  );
}

/** Стиль корня: кегли и шрифт — CSS-переменными, их читают все билеты. */
export function ticketVars(settings) {
  return {
    '--tk-text': `${settings.textPt}pt`,
    '--tk-head': `${settings.headerPt}pt`,
  };
}
