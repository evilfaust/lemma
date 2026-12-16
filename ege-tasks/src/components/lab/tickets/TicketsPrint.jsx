import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Button, Card, InputNumber, Segmented, Select, Space, Switch, Typography,
} from 'antd';
import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import CutLine from '../../shared/CutLine';
import TicketContent, { ticketVars } from './TicketContent';
import { printPaged } from '../../../utils/printPage';
import {
  CUT_MM, HEADER_PT_OPTIONS, MAX_COPIES, MM_PX, PER_PAGE_OPTIONS, TEXT_PT_OPTIONS,
  TICKET_PAD_MM, contentWidthMm, expandCopies, paginate, planTickets, sheetsWord, ticketsWord,
} from '../../../utils/examTickets';
import './tickets.css';

const { Text } = Typography;

function Setting({ label, children }) {
  return (
    <div className="tk-setting">
      <span className="tk-setting-label">{label}</span>
      {children}
    </div>
  );
}

/**
 * Печать билетов. Лист A4 делится на k равных полос, в каждой — билет, между
 * полосами — линия отреза. 🚨 Высота у всех билетов одна: k подбирается по
 * САМОМУ ДЛИННОМУ билету (замер в скрытой зоне той же ширины), а лишнее место
 * короткого билета остаётся внизу его полосы. Так линии отреза стоят на всех
 * листах в одних местах — пачку режут резаком за раз.
 */
export default function TicketsPrint({ title, settings, tickets, logoSrc, onBack, onPatch }) {
  // ── Замер содержимого ──────────────────────────────────────────────────────
  const [heights, setHeights] = useState({});
  const [tick, setTick] = useState(0);
  const measureRefs = useRef({});

  const measureKey = useMemo(() => JSON.stringify([
    settings.orgTop, settings.subtitle, settings.orgBottom, settings.label, settings.logo,
    settings.logoMm, settings.showRule, settings.textPt, settings.headerPt,
    settings.fontFamily, settings.pagePadMm, logoSrc?.length,
    tickets.map(t => `${t.id}|${t.text}`),
  ]), [settings, tickets, logoSrc]);

  useLayoutEffect(() => {
    const next = {};
    tickets.forEach((t) => {
      const el = measureRefs.current[t.id];
      if (el) next[t.id] = el.offsetHeight / MM_PX;
    });
    setHeights(next);
  }, [measureKey, tick, tickets]);

  // Шрифты (KaTeX, антиква) догружаются асинхронно — меряем заново.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return undefined;
    let alive = true;
    document.fonts.ready.then(() => { if (alive) setTick(v => v + 1); });
    return () => { alive = false; };
  }, []);

  // Незагруженная картинка в тексте билета имеет высоту 0 — ждём и меряем заново.
  useEffect(() => {
    const pending = Object.values(measureRefs.current)
      .filter(Boolean)
      .flatMap(el => [...el.querySelectorAll('img')])
      .filter(img => !img.complete);
    if (!pending.length) return undefined;
    const bump = () => setTick(v => v + 1);
    pending.forEach((img) => {
      img.addEventListener('load', bump);
      img.addEventListener('error', bump);
    });
    return () => pending.forEach((img) => {
      img.removeEventListener('load', bump);
      img.removeEventListener('error', bump);
    });
  }, [measureKey, tick]);

  const plan = useMemo(() => planTickets(tickets, heights, settings), [tickets, heights, settings]);
  const slots = useMemo(() => expandCopies(tickets, settings.copies), [tickets, settings.copies]);
  const pages = useMemo(() => paginate(slots, plan.perPage), [slots, plan.perPage]);
  const overIds = useMemo(() => new Set(plan.overflow.map(o => o.id)), [plan.overflow]);

  const rootClass = `tk-root tk-print-root${settings.fontFamily === 'serif' ? ' tk-root--serif' : ''}`;
  const ticketStyle = {
    height: `${plan.ticketMm}mm`,
    padding: `${TICKET_PAD_MM.top}mm ${TICKET_PAD_MM.side}mm ${TICKET_PAD_MM.bottom}mm`,
  };

  return (
    <div className={rootClass} style={ticketVars(settings)}>
      <div className="no-print">
        <div className="tk-toolbar">
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={onBack}>К редактору</Button>
            <Text type="secondary">
              {title} · {tickets.length} {ticketsWord(tickets.length)}
              {settings.copies > 1 && ` × ${settings.copies} комплекта`}
              {' · '}по {plan.perPage} на листе · высота билета {plan.ticketMm.toFixed(0)} мм
              {' · '}{pages.length} {sheetsWord(pages.length)}
            </Text>
          </Space>
          <Button
            type="primary"
            icon={<PrinterOutlined />}
            onClick={() => printPaged()}
            disabled={!tickets.length}
          >
            Печать
          </Button>
        </div>

        <Card size="small" style={{ marginBottom: 12 }}>
          <div className="tk-settings">
            <Setting label="Билетов на листе">
              <Segmented
                size="small"
                value={settings.perPage}
                onChange={v => onPatch({ perPage: v })}
                options={[
                  { value: 'auto', label: 'Авто' },
                  ...PER_PAGE_OPTIONS.map(k => ({ value: k, label: String(k) })),
                ]}
              />
            </Setting>
            <Setting label="Текст билета">
              <Select
                size="small"
                style={{ width: 84 }}
                value={settings.textPt}
                onChange={v => onPatch({ textPt: v })}
                options={TEXT_PT_OPTIONS.map(pt => ({ value: pt, label: `${pt} pt` }))}
              />
            </Setting>
            <Setting label="Шапка">
              <Select
                size="small"
                style={{ width: 84 }}
                value={settings.headerPt}
                onChange={v => onPatch({ headerPt: v })}
                options={HEADER_PT_OPTIONS.map(pt => ({ value: pt, label: `${pt} pt` }))}
              />
            </Setting>
            <Setting label="Шрифт">
              <Segmented
                size="small"
                value={settings.fontFamily}
                onChange={v => onPatch({ fontFamily: v })}
                options={[{ value: 'serif', label: 'С засечками' }, { value: 'sans', label: 'Без засечек' }]}
              />
            </Setting>
            <Setting label="Комплектов">
              <InputNumber
                size="small"
                min={1}
                max={MAX_COPIES}
                value={settings.copies}
                onChange={v => onPatch({ copies: v || 1 })}
                style={{ width: 64 }}
              />
            </Setting>
            <Setting label="Поля листа, мм">
              <InputNumber
                size="small"
                min={3}
                max={15}
                value={settings.pagePadMm}
                onChange={v => onPatch({ pagePadMm: v || 6 })}
                style={{ width: 64 }}
              />
            </Setting>
            <Setting label="Линия отреза">
              <Switch size="small" checked={settings.cutLines} onChange={v => onPatch({ cutLines: v })} />
            </Setting>
          </div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Все билеты одной высоты: «Авто» кладёт на лист столько билетов, сколько
            помещается самый длинный. Линии отреза на всех листах в одних местах.
          </Text>
        </Card>

        {plan.overflow.length > 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message={`Не помещаются при ${plan.perPage} на листе: ${plan.overflow.map(o => `№ ${o.no}`).join(', ')}`}
            description={settings.perPage === 'auto'
              ? 'Билет длиннее целого листа — сократите текст или уменьшите кегль.'
              : 'Выберите меньше билетов на листе, «Авто» или уменьшите кегль.'}
          />
        )}
      </div>

      {/* Зона замера — вне экрана, ширина = ширине содержимого билета. */}
      <div className="tk-measure" aria-hidden="true" style={{ width: `${contentWidthMm(settings)}mm` }}>
        {tickets.map((t, i) => (
          <div key={t.id} ref={(el) => { measureRefs.current[t.id] = el; }}>
            <TicketContent ticket={t} no={i + 1} settings={settings} logoSrc={logoSrc} />
          </div>
        ))}
      </div>

      <div className="tk-pages">
        {pages.map((page, pi) => (
          <div key={pi} className="tk-sheet" style={{ padding: `${settings.pagePadMm}mm` }}>
            {page.map((slot, i) => (
              <div key={slot.key} className="tk-slot">
                {i > 0 && (settings.cutLines
                  ? <CutLine heightMm={CUT_MM} />
                  : <div style={{ height: `${CUT_MM}mm`, flex: `0 0 ${CUT_MM}mm` }} />)}
                <div
                  className={`tk-ticket${overIds.has(slot.ticket.id) ? ' tk-ticket--over' : ''}`}
                  style={ticketStyle}
                >
                  <TicketContent ticket={slot.ticket} no={slot.no} settings={settings} logoSrc={logoSrc} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
