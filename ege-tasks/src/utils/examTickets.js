// Экзаменационные билеты: чистая логика (лаборатория, /app/lab/tickets).
//
// Набор билетов = шапка организации (строки над логотипом, логотип, линия,
// подзаголовок сессии и строки под ним) + список билетов (текст с Markdown и
// LaTeX) + настройки печати. Хранится в `generator_sheets` с
// `generator = 'exam_tickets'`: снимок `{ tickets, logoData }` — в
// `tasks_data`, всё остальное — в `settings`. Миграция не нужна.
//
// 🚨 Печать: все билеты набора ОДНОЙ высоты. Лист A4 делится на k равных
// полос (k — сколько влезает самый длинный билет, либо выбор учителя), между
// полосами — линия отреза. Тогда линии отреза на всех листах стоят в одних и
// тех же местах, и пачку режут резаком сразу, а не каждый лист отдельно.

export const TICKETS_GENERATOR = 'exam_tickets';

/** Лист A4: высота 296, а не 297 — округления печати выдавливали пустую страницу. */
export const PAGE_MM = { w: 210, h: 296 };

/** Полоса линии отреза между билетами (та же, что у отрезного листа марафона). */
export const CUT_MM = 5;

/** Внутренние отступы билета от линий отреза и краёв. */
export const TICKET_PAD_MM = { top: 4, bottom: 3, side: 10 };

export const MAX_PER_PAGE = 6;
export const PER_PAGE_OPTIONS = [1, 2, 3, 4, 5, 6];
export const TEXT_PT_OPTIONS = [9, 10, 11, 12, 13, 14, 16];
export const HEADER_PT_OPTIONS = [7, 8, 9, 10, 11, 12];
export const MAX_COPIES = 5;

/** Пикселей в миллиметре (96 dpi) — для перевода замеров offsetHeight. */
export const MM_PX = 96 / 25.4;

/** Логотип «Взмаха» — логотип по умолчанию (public/org, ч/б для печати). */
export const DEFAULT_LOGO_PATH = 'org/vzmakh-logo.svg';

/** Поля шапки, которые относятся к организации, а не к конкретной сессии. */
export const ORG_FIELDS = ['orgTop', 'orgBottom', 'logo', 'logoMm', 'showRule'];

export const DEFAULT_TICKET_SETTINGS = {
  // ── Шапка ──
  orgTop: [
    '**НЕГОСУДАРСТВЕННОЕ ЧАСТНОЕ ОБЩЕОБРАЗОВАТЕЛЬНОЕ УЧРЕЖДЕНИЕ**',
    '**Средняя общеобразовательная школа с углублённым изучением английского языка**',
    '**“ЧАСТНАЯ ШКОЛА”**',
  ].join('\n'),
  logo: 'default',        // 'default' — «Взмах» · 'custom' — загруженный · 'none'
  logoMm: 13,             // высота логотипа
  showRule: true,         // линия под логотипом
  subtitle: '*БИЛЕТЫ. Геометрия. 8 КЛАСС. ЗИМНЯЯ СЕССИЯ 2026 - 2027.*',
  orgBottom: 'НОУ «Частная школа «Взмах»',
  label: 'Билет № {n}',
  // ── Печать ──
  perPage: 'auto',        // 'auto' или 1…6
  textPt: 12,
  headerPt: 9,
  fontFamily: 'serif',    // 'serif' (как в образце) | 'sans'
  copies: 1,              // комплектов: весь набор повторяется подряд
  pagePadMm: 6,           // поля листа: у принтеров край 4–5 мм не печатается
  cutLines: true,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pick = (v, options, fallback) => (options.includes(v) ? v : fallback);
const str = (v, fallback) => (typeof v === 'string' ? v : fallback);

export function normalizeTicketSettings(raw = {}) {
  const d = DEFAULT_TICKET_SETTINGS;
  const r = raw && typeof raw === 'object' ? raw : {};
  const perPageNum = Number(r.perPage);
  return {
    orgTop: str(r.orgTop, d.orgTop),
    logo: pick(r.logo, ['default', 'custom', 'none'], d.logo),
    logoMm: clamp(Number(r.logoMm) || d.logoMm, 6, 30),
    showRule: r.showRule === undefined ? d.showRule : Boolean(r.showRule),
    subtitle: str(r.subtitle, d.subtitle),
    orgBottom: str(r.orgBottom, d.orgBottom),
    label: str(r.label, d.label),
    perPage: PER_PAGE_OPTIONS.includes(perPageNum) ? perPageNum : 'auto',
    textPt: pick(Number(r.textPt), TEXT_PT_OPTIONS, d.textPt),
    headerPt: pick(Number(r.headerPt), HEADER_PT_OPTIONS, d.headerPt),
    fontFamily: pick(r.fontFamily, ['serif', 'sans'], d.fontFamily),
    copies: clamp(Math.round(Number(r.copies) || 1), 1, MAX_COPIES),
    pagePadMm: clamp(Number(r.pagePadMm) || d.pagePadMm, 3, 15),
    cutLines: r.cutLines === undefined ? d.cutLines : Boolean(r.cutLines),
  };
}

/** Шапка организации, сохранённая «по умолчанию», поверх стандартных настроек. */
export function withOrgDefaults(orgHeader) {
  const base = { ...DEFAULT_TICKET_SETTINGS };
  if (orgHeader && typeof orgHeader === 'object') {
    for (const key of ORG_FIELDS) {
      if (orgHeader[key] !== undefined) base[key] = orgHeader[key];
    }
  }
  return normalizeTicketSettings(base);
}

export function orgHeaderOf(settings, logoData = null) {
  const out = {};
  for (const key of ORG_FIELDS) out[key] = settings[key];
  out.logoData = settings.logo === 'custom' ? logoData : null;
  return out;
}

/* ── Строки шапки ──────────────────────────────────────────────────────────── */

/**
 * Разметка строки шапки: `**жирный**`, `*курсив*`, строка с `# ` — крупнее.
 * Возвращает `{ big, parts: [{ text, bold, italic }] }`.
 */
export function parseHeaderLine(line) {
  let text = String(line ?? '');
  let big = false;
  const m = /^\s*#\s+(.*)$/.exec(text);
  if (m) { big = true; text = m[1]; }

  const parts = [];
  const re = /(\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let last = 0;
  let hit;
  while ((hit = re.exec(text))) {
    if (hit.index > last) parts.push({ text: text.slice(last, hit.index), bold: false, italic: false });
    if (hit[2] !== undefined) parts.push({ text: hit[2], bold: true, italic: false });
    else parts.push({ text: hit[3], bold: false, italic: true });
    last = hit.index + hit[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), bold: false, italic: false });
  return { big, parts };
}

/** Непустые строки блока шапки, разобранные по разметке. */
export function headerLines(block) {
  return String(block ?? '')
    .split('\n')
    .map(l => l.trimEnd())
    .filter(l => l.trim())
    .map(parseHeaderLine);
}

/** «Билет № {n}» → «Билет № 7». Без {n} номер дописывается в конец. */
export function ticketLabel(template, n) {
  const t = String(template ?? '').trim();
  if (!t) return '';
  return t.includes('{n}') ? t.replaceAll('{n}', String(n)) : `${t} ${n}`;
}

/* ── Билеты ───────────────────────────────────────────────────────────────── */

let idCounter = 0;
export function newTicketId() {
  idCounter += 1;
  return `t${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const makeTicket = (text = '') => ({ id: newTicketId(), text });

/** Заголовок «Билет № 3», «**Билет №3.**», «Экзаменационный билет 3:» — и текст после него. */
const TICKET_HEAD = /^\s*(?:\*\*)?\s*(?:экзаменационный\s+)?билет\s*(?:№|N|No\.?)?\s*(\d+)\s*(?:\*\*)?\s*[.:)]?\s*(?:\*\*)?\s*(.*)$/i;

/** Номер в начале строки: «1. », «2) », «3 — ». */
const LEADING_NUMBER = /^\s*\d+\s*(?:[.)]|—|-)\s+/;

/**
 * Разбор списка билетов, вставленного одним текстом. Три формы, по порядку:
 *  1) есть строки «Билет № N» — билет от заголовка до следующего заголовка
 *     (так можно вставить билеты с несколькими вопросами);
 *  2) есть пустые строки — билет = абзац;
 *  3) иначе билет = строка, номер в начале строки снимается.
 * Возвращает `{ mode, texts }`, `mode` — 'heads' | 'paragraphs' | 'lines'.
 */
export function parseTicketsText(text) {
  const norm = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!norm) return { mode: 'lines', texts: [] };
  const lines = norm.split('\n');

  if (lines.some(l => TICKET_HEAD.test(l))) {
    const texts = [];
    let cur = null;
    for (const line of lines) {
      const m = TICKET_HEAD.exec(line);
      if (m) {
        if (cur !== null) texts.push(cur);
        cur = m[2] ? `${m[2]}\n` : '';
      } else if (cur !== null) {
        cur += `${line}\n`;
      }
    }
    if (cur !== null) texts.push(cur);
    return { mode: 'heads', texts: texts.map(t => t.trim()).filter(Boolean) };
  }

  if (/\n\s*\n/.test(norm)) {
    return {
      mode: 'paragraphs',
      texts: norm.split(/\n\s*\n/).map(t => t.trim()).filter(Boolean),
    };
  }

  return {
    mode: 'lines',
    texts: lines.map(l => l.replace(LEADING_NUMBER, '').trim()).filter(Boolean),
  };
}

export function normalizeTickets(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(t => t && typeof t === 'object')
    .map(t => ({ id: typeof t.id === 'string' && t.id ? t.id : newTicketId(), text: str(t.text, '') }));
}

export function moveItem(list, from, to) {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/* ── Раскладка печати ─────────────────────────────────────────────────────── */

export const usableHeightMm = (settings) => PAGE_MM.h - 2 * settings.pagePadMm;

/** Ширина содержимого билета: лист минус поля листа и боковые отступы билета. */
export const contentWidthMm = (settings) => PAGE_MM.w - 2 * settings.pagePadMm - 2 * TICKET_PAD_MM.side;

/** Высота билета при k билетах на листе: лист делится на k равных полос. */
export function ticketHeightMm(perPage, settings) {
  const k = Math.max(1, perPage);
  return (usableHeightMm(settings) - CUT_MM * (k - 1)) / k;
}

/** Место под содержимое внутри билета высотой ticketMm. */
export const contentRoomMm = ticketMm => ticketMm - TICKET_PAD_MM.top - TICKET_PAD_MM.bottom;

/** Сколько билетов влезает на лист, если самый длинный занимает contentMm. */
export function fitPerPage(contentMm, settings) {
  for (let k = MAX_PER_PAGE; k > 1; k -= 1) {
    if (contentRoomMm(ticketHeightMm(k, settings)) >= contentMm) return k;
  }
  return 1;
}

/**
 * Раскладка набора: k на листе, высота билета, какие билеты не влезают.
 * `heights` — `{ [ticketId]: мм }`, замер содержимого в скрытой зоне.
 */
export function planTickets(tickets, heights, settings) {
  const measured = tickets.map(t => heights?.[t.id]).filter(h => Number.isFinite(h));
  const maxContentMm = measured.length ? Math.max(...measured) : 0;
  const perPage = settings.perPage === 'auto' ? fitPerPage(maxContentMm, settings) : settings.perPage;
  const ticketMm = ticketHeightMm(perPage, settings);
  const room = contentRoomMm(ticketMm);
  // Полмиллиметра запаса: замер в пикселях, округления печати — в точках.
  const overflow = tickets
    .map((t, i) => ({ id: t.id, no: i + 1, mm: heights?.[t.id] }))
    .filter(x => Number.isFinite(x.mm) && x.mm > room + 0.5);
  return { perPage, ticketMm, roomMm: room, maxContentMm, overflow };
}

/** Слоты печати: набор повторяется `copies` раз подряд (комплекты). */
export function expandCopies(tickets, copies = 1) {
  const out = [];
  for (let c = 0; c < copies; c += 1) {
    tickets.forEach((ticket, i) => out.push({ ticket, no: i + 1, key: `${c}-${ticket.id}` }));
  }
  return out;
}

export function paginate(slots, perPage) {
  const pages = [];
  for (let i = 0; i < slots.length; i += perPage) pages.push(slots.slice(i, i + perPage));
  return pages;
}

export function sheetsWord(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'лист';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'листа';
  return 'листов';
}

export function ticketsWord(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'билет';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'билета';
  return 'билетов';
}

/* ── Хранение ─────────────────────────────────────────────────────────────── */

/** Запись `generator_sheets` из набора. */
export function ticketSetPayload({ title, settings, tickets, logoData }) {
  return {
    generator: TICKETS_GENERATOR,
    title: String(title || '').trim() || 'Билеты',
    settings,
    layout: [],
    tasks_data: {
      tickets: tickets.map(t => ({ id: t.id, text: t.text })),
      logoData: settings.logo === 'custom' ? (logoData || null) : null,
    },
    variants_count: 1,
    questions_count: tickets.length,
  };
}

/** Набор из записи `generator_sheets`. */
export function ticketSetFromRecord(rec) {
  const data = rec?.tasks_data && typeof rec.tasks_data === 'object' ? rec.tasks_data : {};
  return {
    id: rec?.id || null,
    title: rec?.title || 'Билеты',
    settings: normalizeTicketSettings(rec?.settings),
    tickets: normalizeTickets(data.tickets),
    logoData: typeof data.logoData === 'string' ? data.logoData : null,
  };
}
