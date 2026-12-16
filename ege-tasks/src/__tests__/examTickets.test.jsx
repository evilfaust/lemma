import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  CUT_MM, DEFAULT_TICKET_SETTINGS, PAGE_MM, TICKET_PAD_MM, contentRoomMm, expandCopies,
  fitPerPage, headerLines, makeTicket, normalizeTicketSettings, orgHeaderOf, paginate,
  parseHeaderLine, parseTicketsText, planTickets, ticketHeightMm, ticketLabel,
  ticketSetFromRecord, ticketSetPayload, withOrgDefaults,
} from '../utils/examTickets';
import TicketsPrint from '../components/lab/tickets/TicketsPrint';
import { SHEET_GENERATORS, sheetGeneratorRoute } from '../utils/sheetRegistry';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true, canDelete: true }) }));
vi.mock('../shared/services/pocketbase', () => ({
  api: {
    getGeneratorSheets: vi.fn(),
    getGeneratorSheet: vi.fn(),
    createGeneratorSheet: vi.fn(),
    updateGeneratorSheet: vi.fn(),
    deleteGeneratorSheet: vi.fn(),
  },
}));

const S = normalizeTicketSettings({});

describe('разбор списка билетов', () => {
  it('строка — билет, номер в начале снимается', () => {
    const r = parseTicketsText('1. Теорема о площади ромба.\n2) Теорема о площади трапеции.\n3 — Признаки ромба.');
    expect(r.mode).toBe('lines');
    expect(r.texts).toEqual([
      'Теорема о площади ромба.', 'Теорема о площади трапеции.', 'Признаки ромба.',
    ]);
  });

  it('абзацы — билеты с несколькими вопросами', () => {
    const r = parseTicketsText('1. Теорема А.\n2. Задача Б.\n\n1. Теорема В.\n2. Задача Г.\n');
    expect(r.mode).toBe('paragraphs');
    expect(r.texts).toEqual(['1. Теорема А.\n2. Задача Б.', '1. Теорема В.\n2. Задача Г.']);
  });

  it('заголовки «Билет № N» — с текстом на той же строке и без', () => {
    const r = parseTicketsText([
      'Билеты по геометрии',
      '**Билет № 1**',
      'Дайте определение ромба.',
      'Сформулируйте теорему.',
      'Билет №2. Теорема о площади ромба.',
      'Экзаменационный билет 3:',
      'Площадь трапеции.',
    ].join('\n'));
    expect(r.mode).toBe('heads');
    expect(r.texts).toEqual([
      'Дайте определение ромба.\nСформулируйте теорему.',
      'Теорема о площади ромба.',
      'Площадь трапеции.',
    ]);
  });

  it('пустой текст — пусто', () => {
    expect(parseTicketsText('  \n ').texts).toEqual([]);
  });
});

describe('шапка', () => {
  it('жирный, курсив и крупная строка', () => {
    expect(parseHeaderLine('**НОУ** «Школа» *2026*')).toEqual({
      big: false,
      parts: [
        { text: 'НОУ', bold: true, italic: false },
        { text: ' «Школа» ', bold: false, italic: false },
        { text: '2026', bold: false, italic: true },
      ],
    });
    expect(parseHeaderLine('# Крупно').big).toBe(true);
    expect(headerLines('a\n\n  \nb')).toHaveLength(2);
  });

  it('заголовок билета с {n} и без', () => {
    expect(ticketLabel('Билет № {n}', 7)).toBe('Билет № 7');
    expect(ticketLabel('Билет №', 3)).toBe('Билет № 3');
    expect(ticketLabel('', 3)).toBe('');
  });

  it('по умолчанию — шапка «Взмаха»', () => {
    expect(S.logo).toBe('default');
    expect(S.orgBottom).toContain('Взмах');
    expect(S.orgTop).toContain('ЧАСТНАЯ ШКОЛА');
  });

  it('запомненная шапка организации переносится в новый набор, сессия — нет', () => {
    const custom = normalizeTicketSettings({ orgTop: 'Лицей № 1', logo: 'custom', subtitle: 'Алгебра' });
    const org = orgHeaderOf(custom, 'data:image/png;base64,xx');
    expect(org.logoData).toBe('data:image/png;base64,xx');
    const next = withOrgDefaults(org);
    expect(next.orgTop).toBe('Лицей № 1');
    expect(next.logo).toBe('custom');
    expect(next.subtitle).toBe(DEFAULT_TICKET_SETTINGS.subtitle);
  });
});

describe('раскладка: все билеты одной высоты', () => {
  it('лист делится на k равных полос с отрезом между ними', () => {
    const usable = PAGE_MM.h - 2 * S.pagePadMm;
    for (let k = 1; k <= 6; k += 1) {
      expect(ticketHeightMm(k, S) * k + CUT_MM * (k - 1)).toBeCloseTo(usable, 6);
    }
  });

  it('«Авто» — столько, сколько влезает самый длинный билет', () => {
    const room3 = contentRoomMm(ticketHeightMm(3, S));
    const room4 = contentRoomMm(ticketHeightMm(4, S));
    expect(fitPerPage(room4 - 1, S)).toBe(4);
    expect(fitPerPage(room4 + 1, S)).toBe(3);
    expect(fitPerPage(room3 + 1, S)).toBe(2);
    expect(fitPerPage(5000, S)).toBe(1);
  });

  it('высоту задаёт самый длинный билет, остальные не короче', () => {
    const tickets = [makeTicket('a'), makeTicket('b'), makeTicket('c')];
    const heights = { [tickets[0].id]: 30, [tickets[1].id]: 75, [tickets[2].id]: 40 };
    const plan = planTickets(tickets, heights, S);
    expect(plan.maxContentMm).toBe(75);
    expect(plan.perPage).toBe(fitPerPage(75, S));
    expect(plan.roomMm).toBeGreaterThanOrEqual(75);
    expect(plan.overflow).toEqual([]);
  });

  it('ручное «на листе» — перечислены билеты, которые не помещаются', () => {
    const tickets = [makeTicket('a'), makeTicket('b')];
    const room6 = contentRoomMm(ticketHeightMm(6, S));
    const heights = { [tickets[0].id]: room6 - 2, [tickets[1].id]: room6 + 10 };
    const plan = planTickets(tickets, heights, { ...S, perPage: 6 });
    expect(plan.overflow.map(o => o.no)).toEqual([2]);
  });

  it('комплекты идут подряд, номера — по набору', () => {
    const tickets = [makeTicket('a'), makeTicket('b'), makeTicket('c')];
    const slots = expandCopies(tickets, 2);
    expect(slots.map(s => s.no)).toEqual([1, 2, 3, 1, 2, 3]);
    expect(new Set(slots.map(s => s.key)).size).toBe(6);
    expect(paginate(slots, 4).map(p => p.length)).toEqual([4, 2]);
  });
});

describe('хранение', () => {
  it('набор ↔ запись generator_sheets', () => {
    const tickets = [makeTicket('Площадь ромба'), makeTicket('Площадь трапеции')];
    const settings = normalizeTicketSettings({ logo: 'custom', perPage: 3 });
    const payload = ticketSetPayload({ title: ' Геометрия 8 ', settings, tickets, logoData: 'data:x' });
    expect(payload.generator).toBe('exam_tickets');
    expect(payload.title).toBe('Геометрия 8');
    expect(payload.questions_count).toBe(2);
    expect(payload).not.toHaveProperty('kind');
    const back = ticketSetFromRecord({ id: 'r1', ...payload });
    expect(back.tickets).toEqual(tickets);
    expect(back.logoData).toBe('data:x');
    expect(back.settings.perPage).toBe(3);
  });

  it('свой логотип не сохраняется, если выбран другой', () => {
    const payload = ticketSetPayload({
      title: 'x', settings: S, tickets: [], logoData: 'data:x',
    });
    expect(payload.tasks_data.logoData).toBeNull();
  });

  it('мусор в настройках приводится к допустимому', () => {
    const s = normalizeTicketSettings({ perPage: 9, textPt: 3, copies: 99, logo: 'x', logoMm: 500 });
    expect(s.perPage).toBe('auto');
    expect(s.textPt).toBe(DEFAULT_TICKET_SETTINGS.textPt);
    expect(s.copies).toBe(5);
    expect(s.logo).toBe('default');
    expect(s.logoMm).toBe(30);
  });

  it('набор открывается из «Моих работ» по маршруту лаборатории', () => {
    expect(sheetGeneratorRoute('exam_tickets')).toBe('/app/lab/tickets');
    expect(SHEET_GENERATORS.exam_tickets.kind).toBe('tickets');
  });
});

function renderPrint(tickets, settings = S) {
  return render(
    <TicketsPrint
      title="Геометрия"
      settings={settings}
      tickets={tickets}
      logoSrc="/org/vzmakh-logo.svg"
      onBack={() => {}}
      onPatch={() => {}}
    />,
  );
}

describe('печатный лист', () => {
  it('все билеты одной высоты, отрез — между билетами листа', () => {
    const tickets = Array.from({ length: 8 }, (_, i) => makeTicket(`Вопрос ${i + 1}`));
    const { container } = renderPrint(tickets, { ...S, perPage: 3 });
    const sheets = container.querySelectorAll('.tk-pages .tk-sheet');
    expect(sheets).toHaveLength(3);
    const heights = new Set([...container.querySelectorAll('.tk-pages .tk-ticket')].map(el => el.style.height));
    expect(heights.size).toBe(1);
    expect([...heights][0]).toBe(`${ticketHeightMm(3, S)}mm`);
    expect(sheets[0].querySelectorAll('.cut-line')).toHaveLength(2);
    expect(sheets[2].querySelectorAll('.cut-line')).toHaveLength(1);
  });

  it('шапка, логотип и номер билета на листе', () => {
    const { container } = renderPrint([makeTicket('Площадь ромба'), makeTicket('Площадь трапеции')], { ...S, perPage: 2 });
    const second = container.querySelectorAll('.tk-pages .tk-ticket')[1];
    expect(second.textContent).toContain('Билет № 2');
    expect(second.textContent).toContain('ЧАСТНАЯ ШКОЛА');
    expect(second.textContent).toContain('НОУ «Частная школа «Взмах»');
    expect(second.textContent).toContain('Площадь трапеции');
    expect(second.querySelector('.tk-logo img').getAttribute('src')).toBe('/org/vzmakh-logo.svg');
    expect(second.querySelector('.tk-head i')?.textContent).toContain('БИЛЕТЫ');
  });

  it('без линии отреза место под неё остаётся — полосы на тех же местах', () => {
    const { container } = renderPrint([makeTicket('a'), makeTicket('b')], { ...S, perPage: 2, cutLines: false });
    expect(container.querySelectorAll('.tk-pages .cut-line')).toHaveLength(0);
    const slot = container.querySelectorAll('.tk-pages .tk-slot')[1];
    expect(slot.firstChild.style.height).toBe(`${CUT_MM}mm`);
  });

  it('поля билета — из той же константы, что и расчёт', () => {
    const { container } = renderPrint([makeTicket('a')]);
    const t = container.querySelector('.tk-pages .tk-ticket');
    expect(t.style.padding).toBe(`${TICKET_PAD_MM.top}mm ${TICKET_PAD_MM.side}mm ${TICKET_PAD_MM.bottom}mm`);
  });

  it('печатный CSS — по канону стека: без звёздочки, лист 296 мм, порталы скрыты', () => {
    const css = readFileSync(resolve(__dirname, '../components/lab/tickets/tickets.css'), 'utf-8');
    expect(css).not.toMatch(/body:has\(\.tk-print-root\)\s+\*\s*\{/);
    expect(css).toMatch(/html:has\(\.tk-print-root\)/);
    expect(css).toMatch(/\.tk-sheet\s*\{[^}]*height:\s*296mm/);
    expect(css).toMatch(/\.ant-select-dropdown/);
  });
});

describe('экран редактора', () => {
  beforeEach(async () => {
    const { api } = await import('../shared/services/pocketbase');
    api.getGeneratorSheets.mockResolvedValue([]);
    api.createGeneratorSheet.mockImplementation(async data => ({ id: 'new1', ...data }));
    localStorage.clear();
  });

  it('вставка списком → билеты → сохранение в generator_sheets', async () => {
    const { default: ExamTicketsPage } = await import('../components/lab/tickets/ExamTicketsPage');
    const { api } = await import('../shared/services/pocketbase');
    render(<MemoryRouter><App><ExamTicketsPage /></App></MemoryRouter>);

    fireEvent.click(screen.getAllByRole('button', { name: /Вставить списком/ })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Теорема о площади ромба.\nТеорема о площади трапеции.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Добавить 2 билета/ }));

    await waitFor(() => expect(screen.getByText('Билеты (2)')).toBeTruthy());
    expect(screen.getByRole('button', { name: /Печать \(2\)/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.createGeneratorSheet).toHaveBeenCalled());
    const payload = api.createGeneratorSheet.mock.calls[0][0];
    expect(payload.generator).toBe('exam_tickets');
    expect(payload.tasks_data.tickets.map(t => t.text)).toEqual([
      'Теорема о площади ромба.', 'Теорема о площади трапеции.',
    ]);
  });
});
