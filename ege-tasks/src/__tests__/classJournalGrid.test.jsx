import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({
  getTeachingGroups: vi.fn(),
  getStudentsByGroup: vi.fn(),
  getCourseMembers: vi.fn(),
  getJournalColumns: vi.fn(),
  getJournalMarks: vi.fn(),
  getJournalStudentsByIds: vi.fn(),
  getJournalAttempts: vi.fn(),
  getDailyTestJournal: vi.fn(),
  getJournalWorkDeadlines: vi.fn(),
  saveJournalMark: vi.fn(),
  createJournalColumn: vi.fn(),
  updateJournalColumn: vi.fn(),
  deleteJournalColumn: vi.fn(),
  getWorks: vi.fn(),
  getJournalLessons: vi.fn(),
  getSessionsByIds: vi.fn(),
  getJournalAttendance: vi.fn(),
  getJournalColumnsByLesson: vi.fn(),
  getLesson: vi.fn(),
  getJournalSheet: vi.fn(),
  getJournalBlocks: vi.fn(),
  createJournalBlock: vi.fn(),
  updateJournalBlock: vi.fn(),
  deleteJournalBlock: vi.fn(),
  saveJournalTopic: vi.fn(),
  generateIntensiveFeedback: vi.fn(),
  saveFeedbackExamples: vi.fn(),
  updateStudentProfile: vi.fn(),
  getGroupVacationJournal: vi.fn(),
  getLinkedExams: vi.fn(),
}));

// Сценарии с окнами antd (Form, DatePicker) под нагрузкой полного прогона
// идут дольше 5 с по умолчанию — сами по себе они укладываются в 1–4 с.
vi.setConfig({ testTimeout: 20000 });

vi.mock('../shared/services/pocketbase', () => ({ api: apiMock }));
vi.mock('../utils/xlsxWriter', async (importOriginal) => ({
  ...await importOriginal(), downloadXlsx: vi.fn(),
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ teacher: { id: 't1' }, isSuperAdmin: false, canEdit: true, canDelete: true, hasSection: () => true }),
}));

// eslint-disable-next-line import/first
import JournalGrid from '../components/workspace/journal/JournalGrid';
// eslint-disable-next-line import/first
import JournalColumnEntry from '../components/workspace/journal/JournalColumnEntry';
// eslint-disable-next-line import/first
import ClassJournal from '../components/workspace/journal/ClassJournal';
// eslint-disable-next-line import/first
import LessonJournalBlock from '../components/workspace/calendar/LessonJournalBlock';
// eslint-disable-next-line import/first
import SheetToJournalModal from '../components/workspace/journal/SheetToJournalModal';
// eslint-disable-next-line import/first
import { buildGrid, indexMarks } from '../utils/classJournal';
import { currentAcademicYear, prevAcademicYear } from '../utils/academicYear';
import { downloadXlsx } from '../utils/xlsxWriter';

// ── Сетка сама по себе ──────────────────────────────────────────────────────

const students = [{ id: 's1', name: 'Алексеева Мария' }, { id: 's2', name: 'Борисов Илья' }];
const cols = [
  { id: 'c1', key: 'm:c1', online: false, scale: 'points', max_score: 20, title: 'Устный счёт 1', day: '2026-09-09' },
  { id: 'c2', key: 'm:c2', online: false, scale: 'grade', title: 'Опрос', day: '2026-09-23' },
];

function renderGrid(props = {}) {
  const grid = buildGrid(students, cols, indexMarks([{ col: 'c1', student: 's1', value: '18' }]), new Map());
  const onCommit = vi.fn(() => null);
  const onPaste = vi.fn();
  const utils = render(
    <AntApp>
      <JournalGrid
        rows={grid.rows}
        columns={cols}
        colStats={grid.colStats}
        canEdit
        menuFor={() => []}
        onMenu={() => {}}
        onCommit={onCommit}
        onPaste={onPaste}
        {...props}
      />
    </AntApp>,
  );
  const region = utils.container.querySelector('.cj-scroll');
  const cell = (r, c) => utils.container.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
  return { ...utils, onCommit: props.onCommit || onCommit, onPaste, region, cell };
}

describe('JournalGrid — ввод как в таблице', () => {
  it('цифра открывает ввод поверх, Enter записывает и уходит вниз', () => {
    const { region, cell, onCommit } = renderGrid();
    fireEvent.mouseDown(cell(0, 1));
    expect(cell(0, 1).className).toMatch(/is-sel/);
    fireEvent.keyDown(region, { key: '5' });
    const input = cell(0, 1).querySelector('input');
    expect(input.value).toBe('5');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith(1, 0, '5');
    expect(cell(1, 1).className).toMatch(/is-sel/);
    expect(cell(0, 1).querySelector('input')).toBeNull();
  });

  it('ошибка шкалы — редактор остаётся, причина видна', () => {
    const onCommit = vi.fn(() => 'Баллы — число от 0 до 20');
    const { region, cell, container } = renderGrid({ onCommit });
    fireEvent.mouseDown(cell(1, 0));
    fireEvent.keyDown(region, { key: '9' });
    const input = cell(1, 0).querySelector('input');
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(cell(1, 0).querySelector('input')).not.toBeNull();
    expect(input.className).toMatch(/is-err/);
    expect(container.querySelector('.cj-status').textContent).toMatch(/Борисов Илья.*от 0 до 20/);
  });

  it('Enter на заполненной клетке — правка стоящего значения', () => {
    const { region, cell } = renderGrid();
    fireEvent.mouseDown(cell(0, 0));
    fireEvent.keyDown(region, { key: 'Enter' });
    expect(cell(0, 0).querySelector('input').value).toBe('18');
  });

  it('Esc отменяет, Delete очищает, стрелки двигают', () => {
    const { region, cell, onCommit } = renderGrid();
    fireEvent.mouseDown(cell(0, 0));
    fireEvent.keyDown(region, { key: '1' });
    fireEvent.keyDown(cell(0, 0).querySelector('input'), { key: 'Escape' });
    expect(cell(0, 0).querySelector('input')).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.keyDown(region, { key: 'Delete' });
    expect(onCommit).toHaveBeenCalledWith(0, 0, '');

    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(cell(0, 1).className).toMatch(/is-sel/);
    fireEvent.keyDown(region, { key: 'ArrowDown' });
    expect(cell(1, 1).className).toMatch(/is-sel/);
  });

  it('Ctrl+V блока из таблицы уходит родителю от выбранной клетки', () => {
    const { region, cell, onPaste } = renderGrid();
    fireEvent.mouseDown(cell(1, 0));
    fireEvent.paste(region, { clipboardData: { getData: () => '15\n17' } });
    expect(onPaste).toHaveBeenCalledWith(1, 0, '15\n17');
  });

  it('сводка строки и подвал: средний и «внесено»', () => {
    const { container } = renderGrid();
    const firstRow = container.querySelector('tbody tr');
    expect(within(firstRow).getByText('5,0')).toBeInTheDocument();
    expect(container.querySelector('tfoot').textContent).toMatch(/1\/2/);
  });
});

// ── Экран целиком на моках API ─────────────────────────────────────────────

const session = {
  id: 'sess1', work: 'w1', created: '2026-09-11 09:00:00.000Z', deadline: '', passing_score: 0,
  expand: { work: { id: 'w1', title: 'Тест: степени' } },
};

beforeEach(() => {
  Object.values(apiMock).forEach((fn) => fn.mockReset());
  localStorage.clear();
  apiMock.getTeachingGroups.mockResolvedValue([{ id: 'g1', name: '10 кл', year: '2026/2027', owner: 't1' }]);
  apiMock.getStudentsByGroup.mockResolvedValue(students);
  apiMock.getJournalColumns.mockResolvedValue([
    { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'Устный счёт 1', date: '2026-09-09 12:00:00.000Z', scale: 'points', max_score: 20, created: '1' },
  ]);
  apiMock.getJournalMarks.mockResolvedValue([{ id: 'm1', col: 'c1', student: 's1', value: '18', comment: '' }]);
  apiMock.getJournalStudentsByIds.mockResolvedValue([]);
  apiMock.getJournalAttempts.mockResolvedValue([
    { id: 'a1', student: 's1', session: 'sess1', status: 'submitted', score: 8, total: 10, submitted_at: '2026-09-11 10:00:00.000Z', expand: { session } },
  ]);
  apiMock.getJournalWorkDeadlines.mockResolvedValue(new Map());
  apiMock.getDailyTestJournal.mockResolvedValue({ tests: [], assignments: [] });
  apiMock.saveJournalMark.mockImplementation(async (entry) => ({ id: 'new', col: entry.colId, student: entry.studentId, value: entry.value, comment: entry.comment }));
  apiMock.createJournalColumn.mockImplementation(async (data) => ({ id: 'c9', owner: 't1', created: '9', ...data }));
  apiMock.getJournalLessons.mockResolvedValue([]);
  apiMock.getSessionsByIds.mockResolvedValue([]);
  apiMock.getJournalAttendance.mockResolvedValue([]);
  apiMock.getJournalColumnsByLesson.mockResolvedValue([]);
  apiMock.getJournalBlocks.mockResolvedValue([]);
});

function renderScreen(url = '/app/journal') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AntApp>
        <ClassJournal />
      </AntApp>
    </MemoryRouter>,
  );
}

describe('ClassJournal — блок «Каникулы» (v3.9.663)', () => {
  const personal = (id, work, title) => ({
    id, work, created: '2026-12-29 09:00:00.000Z', deadline: '', passing_score: 0,
    student_title: title, expand: { work: { id: work, title } },
  });
  const setup = () => {
    localStorage.removeItem('journal.collapsedBlocks');
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalAttempts.mockResolvedValue([
      { id: 'a1', student: 's1', session: 'ps1', status: 'submitted', score: 4, total: 5, submitted_at: '2026-12-30 10:00:00.000Z', expand: { session: personal('ps1', 'pw1', 'Логарифмы — Мария') } },
      { id: 'a3', student: 's1', session: 'sess1', status: 'submitted', score: 8, total: 10, submitted_at: '2026-09-11 10:00:00.000Z', expand: { session } },
    ]);
    apiMock.getGroupVacationJournal.mockResolvedValue({
      campaigns: [{ id: 'vc1', title: 'Зима', group: 'g1', status: 'issued', deadline: '2099-01-11', template_config: { stages: [{ n: 1, title: 'Личная работа', startDate: '2026-12-29', endDate: '2099-01-10' }] } }],
      programs: [{ id: 'p1', student: 's1', campaign: 'vc1' }, { id: 'p2', student: 's2', campaign: 'vc1' }],
      items: [
        { id: 'i1', program: 'p1', session: 'ps1', params: { week: 1 } },
        { id: 'i2', program: 'p1', session: 'ps2', params: { week: 1 } },
        { id: 'i3', program: 'p2', session: 'ps3', params: { week: 1 } },
      ],
      sizes: new Map([['ps1', 5], ['ps2', 5], ['ps3', 5]]),
    });
    let n = 0;
    const save = (data) => { n += 1; return Promise.resolve({ id: `new${n}`, created: String(n), owner: 't1', ...data }); };
    apiMock.createJournalBlock.mockImplementation(save);
    apiMock.createJournalColumn.mockImplementation(save);
  };
  const titles = (container) => [...container.querySelectorAll('.cj-colh__title')].map((el) => el.textContent);
  const cellOf = (container, r, title) => container.querySelector(`td[data-r="${r}"][data-c="${titles(container).indexOf(title)}"]`);
  const openMenu = async (item) => {
    fireEvent.click(screen.getByText(/Каникулы · Зима/));
    fireEvent.click(await screen.findByText(item));
  };
  const type = (container, cell, text) => {
    fireEvent.mouseDown(cell);
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: text });
    const input = cell.querySelector('input');
    if (input) fireEvent.keyDown(input, { key: 'Enter' });
    return input;
  };

  it('свёрнут до итога, раскрывается до работ; части только для чтения', async () => {
    setup();
    const { container } = renderScreen();
    await screen.findByText(/Каникулы · Зима/);
    expect(apiMock.getGroupVacationJournal).toHaveBeenCalledWith('g1');
    // Личные работы отдельными колонками не стоят, обычная работа осталась.
    expect(titles(container)).toEqual(['Тест: степени', 'Итог']);
    expect(cellOf(container, 0, 'Итог').textContent).toBe('1/2');
    await openMenu('Показать работы');
    expect(titles(container)).toEqual(['Тест: степени', 'Личная работа', 'Итог']);
    const part = cellOf(container, 0, 'Личная работа');
    expect(part.textContent).toBe('1/2');
    expect(type(container, part, '5')).toBeNull();
    expect(apiMock.createJournalColumn).not.toHaveBeenCalled();
    // Excel — со всеми частями, даже если блок свёрнут.
    await openMenu('Свернуть до итога');
    downloadXlsx.mockClear();
    await openMenu('Скачать Excel (.xlsx)');
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalled());
    const [sheets, name] = downloadXlsx.mock.calls[0];
    expect(sheets.map((x) => x.name)).toEqual(['Каникулы', 'Работы']);
    expect(name).toMatch(/^Каникулы Зима /);
  });

  it('первые итоги заводят один блок и одну колонку, отметки ложатся в неё', async () => {
    setup();
    const { container } = renderScreen();
    await screen.findByText(/Каникулы · Зима/);
    expect(type(container, cellOf(container, 0, 'Итог'), '5')).not.toBeNull();
    expect(type(container, cellOf(container, 1, 'Итог'), '3')).not.toBeNull();
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(2));
    expect(apiMock.createJournalBlock).toHaveBeenCalledTimes(1);
    expect(apiMock.createJournalBlock.mock.calls[0][0]).toMatchObject({ group: 'g1', kind: 'vacation', campaign: 'vc1', title: 'Зима' });
    expect(apiMock.createJournalColumn).toHaveBeenCalledTimes(1);
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({ block: 'new1', role: 'total', scale: 'grade', title: 'Итог' });
    expect(cellOf(container, 0, 'Итог').textContent).toBe('5');
    expect(cellOf(container, 1, 'Итог').textContent).toBe('3');
  });

  it('на сервере нет миграции — итог остаётся на экране, причина названа', async () => {
    setup();
    apiMock.createJournalBlock.mockRejectedValue(Object.assign(new Error('400'), { status: 400, response: { data: { kind: {} } } }));
    const { container } = renderScreen();
    await screen.findByText(/Каникулы · Зима/);
    type(container, cellOf(container, 0, 'Итог'), '5');
    await screen.findByText(/миграция 1797300000/);
    expect(apiMock.createJournalColumn).not.toHaveBeenCalled();
  });

  it('«Тетрадь» встаёт в блок и раскрывает его', async () => {
    setup();
    const { container } = renderScreen();
    await screen.findByText(/Каникулы · Зима/);
    await openMenu('Добавить «Тетрадь»: зачёт за решения');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('Тетрадь')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(titles(container)).toContain('Тетрадь'));
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({ block: 'new1', role: 'work', scale: 'pass', title: 'Тетрадь', category: 'Каникулы' });
  });

  it('настройка: зачёт вместо оценки, вес и пороги', async () => {
    setup();
    apiMock.updateJournalBlock.mockImplementation((id, patch) => Promise.resolve({ id, kind: 'vacation', campaign: 'vc1', group: 'g1', ...patch }));
    apiMock.updateJournalColumn.mockImplementation((id, patch) => Promise.resolve({ id, title: 'Итог', source: 'manual', block: 'new1', role: 'total', ...patch }));
    renderScreen();
    await screen.findByText(/Каникулы · Зима/);
    await openMenu('Итог, вес и пороги');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Зачёт / незачёт'));
    fireEvent.change(within(dialog).getByLabelText('Порог оценки 3'), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(apiMock.updateJournalColumn).toHaveBeenCalled());
    expect(apiMock.updateJournalBlock).toHaveBeenCalledWith('new1', { settings: { thresholds: { 5: 85, 4: 65, 3: 30 } } });
    expect(apiMock.updateJournalColumn).toHaveBeenCalledWith('new2', { scale: 'pass', weight: 1, no_avg: false });
  });
});

describe('ClassJournal — экран на моках API', () => {
  it('подключает персональные ЕДТ и закрепляет ручную правку без фиктивной выдачи', async () => {
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getDailyTestJournal.mockResolvedValue({ tests: [
      { id: 'daily1', series: 'series1', title: 'ЕДТ понедельника', state: 'published', opens_at: '2026-11-16T05:00:00Z', deadline: '2026-11-17T19:00:00Z' },
      { id: 'daily2', series: 'series1', title: 'Предстоящий ЕДТ', state: 'published', opens_at: '2099-12-01T05:00:00Z', deadline: '2099-12-02T19:00:00Z' },
    ], assignments: [
      { test: 'daily1', student: 's1', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, submitted_at: '2026-11-17T18:00:00Z' },
      { test: 'daily1', student: 's2', state: 'assigned', exempt: true, reason: 'Болезнь' },
      { test: 'daily2', student: 's1', state: 'assigned' },
    ] });
    const { container } = renderScreen();
    await screen.findByText('ЕДТ понедельника');
    expect(apiMock.getDailyTestJournal).toHaveBeenCalledWith('g1');
    const cell = container.querySelector('td[data-r="0"][data-c="0"]');
    expect(cell.textContent).toBe('0%');
    expect(container.querySelector('td[data-r="1"][data-c="0"]').textContent).toBe('—');
    expect(container.querySelector('td[data-r="0"][data-c="1"]').textContent).toBe('');
    fireEvent.mouseDown(cell);
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: '8' });
    const input = cell.querySelector('input');
    fireEvent.change(input, { target: { value: '80' } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalled());
    expect(apiMock.createJournalColumn).toHaveBeenCalledWith(expect.objectContaining({ group: 'g1', source: 'manual', ref: { type: 'daily_test', id: 'daily1' } }));
    expect(apiMock.createJournalColumn.mock.calls[0][0].session).toBeUndefined();
    expect(apiMock.createJournalColumn.mock.calls[0][0].work).toBeUndefined();
    expect(container.querySelector('td[data-r="0"][data-c="0"]').textContent).toBe('80%');
    expect(screen.getAllByText('ЕДТ понедельника')).toHaveLength(1);
  });

  it('сбой чтения ЕДТ не превращает назначения в пустые клетки или долги', async () => {
    apiMock.getDailyTestJournal.mockRejectedValue(new Error('Нет связи'));
    const { container } = renderScreen();
    await screen.findByText('Не удалось загрузить журнал');
    expect(container.querySelector('td[data-r]')).toBeNull();
  });
  it('ручная и онлайн-колонки в одной сетке; попытки берутся за учебный год класса', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(screen.getByText('Устный счёт 1')).toBeInTheDocument();
    expect(screen.getByText('Тест: степени')).toBeInTheDocument();
    expect(container.querySelector('td[data-r="0"][data-c="0"]').textContent).toBe('18');
    expect(container.querySelector('td[data-r="0"][data-c="1"]').textContent).toBe('80%');
    expect(apiMock.getJournalAttempts).toHaveBeenCalledWith(
      ['s1', 's2'],
      { from: '2026-08-01 00:00:00.000Z', to: '2027-08-01 00:00:00.000Z' },
    );
  });

  it('ввод в пустую ручную клетку пишет отметку', async () => {
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    const region = container.querySelector('.cj-scroll');
    fireEvent.mouseDown(container.querySelector('td[data-r="1"][data-c="0"]'));
    fireEvent.keyDown(region, { key: '1' });
    const input = container.querySelector('td[data-r="1"][data-c="0"] input');
    fireEvent.change(input, { target: { value: '15' } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'c1', studentId: 's2', value: '15', comment: '' }, null,
    ));
    expect(container.querySelector('td[data-r="1"][data-c="0"]').textContent).toBe('15');
  });

  it('правка онлайн-клетки сначала закрепляет работу колонкой, потом пишет правку', async () => {
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    const region = container.querySelector('.cj-scroll');
    fireEvent.mouseDown(container.querySelector('td[data-r="1"][data-c="1"]'));
    fireEvent.keyDown(region, { key: '7' });
    const input = container.querySelector('td[data-r="1"][data-c="1"] input');
    fireEvent.change(input, { target: { value: '70' } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalled());
    expect(apiMock.createJournalColumn).toHaveBeenCalledWith(expect.objectContaining({
      group: 'g1', source: 'work', work: 'w1', title: 'Тест: степени',
    }));
    // Закреплённая ради правки — не «выдана всему классу».
    expect(apiMock.createJournalColumn.mock.calls[0][0].assigned).toBeUndefined();
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'c9', studentId: 's2', value: '70', comment: '' }, null,
    );
  });

  it('вставка столбца: подходящее пишется, мусор — в предупреждение', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const region = container.querySelector('.cj-scroll');
    fireEvent.mouseDown(container.querySelector('td[data-r="0"][data-c="0"]'));
    await act(async () => {
      fireEvent.paste(region, { clipboardData: { getData: () => '19\nабв\n' } });
    });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(1));
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'c1', studentId: 's1', value: '19', comment: '' }, 'm1',
    );
    // antd печатает заголовок окна дважды (второй — для скринридера).
    expect((await screen.findAllByText(/Не подошло к шкале колонки: 1/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Борисов Илья · Устный счёт 1: «абв»/)).toBeInTheDocument();
  });

  it('новая колонка подхватывает шкалу и следующий номер прошлой', async () => {
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByRole('button', { name: /Колонка/ }));
    const title = await screen.findByPlaceholderText('Устный счёт 4');
    expect(title.value).toBe('Устный счёт 2');
    expect(screen.getByText(/Из 20: «5» — от 17/)).toBeInTheDocument();
  });
});

// ── Урок календаря и посещаемость (v3.9.239) ──────────────────────────────

const lesson = {
  id: 'L1', group: 'g1', title: 'Интенсив: логарифмы', time_slot: '2-4', status: 'done',
  date_plan: '2026-09-18 09:00:00.000Z', date_fact: '',
};

describe('ClassJournal — колонка урока', () => {
  it('находит урок по материалу, загружает посещаемость и сохраняет связь при правке клетки', async () => {
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalMarks.mockResolvedValue([]);
    apiMock.getJournalLessons.mockResolvedValue([{ ...lesson, materials: [{ type: 'work', id: 'w1' }] }]);
    apiMock.getJournalAttendance.mockResolvedValue([{ lesson: 'L1', student: 's2', status: 'absent' }]);
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    expect(apiMock.getJournalAttendance).toHaveBeenCalledWith(['L1']);
    expect(container.querySelector('td[data-r="1"][data-c="0"]').textContent).toBe('н');
    expect(container.querySelector('td[data-r="0"][data-c="0"]').textContent).toBe('80%');
    expect(apiMock.createJournalColumn).not.toHaveBeenCalled();
    fireEvent.mouseDown(container.querySelector('td[data-r="1"][data-c="0"]'));
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: '9' });
    const input = container.querySelector('td[data-r="1"][data-c="0"] input');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({
      group: 'g1', work: 'w1', lesson: 'L1', ref: { journalLessonMode: 'auto' },
    });
  });

  it('при двух уроках не загружает их посещаемость и не выбирает один по дате', async () => {
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalLessons.mockResolvedValue(['L1', 'L2'].map(id => ({
      ...lesson, id, materials: [{ type: 'work', id: 'w1' }],
    })));
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    expect(apiMock.getJournalAttendance).toHaveBeenCalledWith([]);
    expect(container.querySelector('[aria-label="колонка урока"]')).toBeNull();
  });

  it('отсутствовавший на уроке получает «н» сам, колонка помечена уроком', async () => {
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'Интенсив', date: '2026-09-18 12:00:00.000Z', scale: 'points', max_score: 5, lesson: 'L1', created: '1' },
    ]);
    apiMock.getJournalMarks.mockResolvedValue([]);
    apiMock.getJournalAttempts.mockResolvedValue([]); // только колонка урока
    apiMock.getJournalLessons.mockResolvedValue([lesson]);
    apiMock.getJournalAttendance.mockResolvedValue([
      { id: 'at1', lesson: 'L1', student: 's2', status: 'absent' },
      { id: 'at2', lesson: 'L1', student: 's1', status: 'present' },
    ]);
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    expect(apiMock.getJournalAttendance).toHaveBeenCalledWith(['L1']);
    expect(container.querySelector('td[data-r="1"][data-c="0"]').textContent).toBe('н');
    expect(container.querySelector('td[data-r="0"][data-c="0"]').textContent).toBe('');
    expect(container.querySelector('[aria-label="колонка урока"]')).not.toBeNull();
  });

  it('ссылка из карточки урока: окно новой колонки с датой и темой урока, после — «Ввод списком»', async () => {
    apiMock.getJournalLessons.mockResolvedValue([lesson]);
    apiMock.getJournalAttendance.mockResolvedValue([{ id: 'at1', lesson: 'L1', student: 's2', status: 'absent' }]);
    renderScreen('/app/journal?group=g1&lesson=L1');
    const title = await screen.findByDisplayValue('Интенсив: логарифмы');
    expect(title).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    const data = apiMock.createJournalColumn.mock.calls[0][0];
    expect(data).toMatchObject({ group: 'g1', lesson: 'L1', title: 'Интенсив: логарифмы', source: 'manual' });
    expect(data.date).toMatch(/^2026-09-18 12:00:00/);
    // Посещаемость нового урока подтянута, ввод списком открыт.
    await waitFor(() => expect(apiMock.getJournalAttendance).toHaveBeenLastCalledWith(['L1']));
    expect(await screen.findByText(/Внесено \d+ из/)).toBeInTheDocument();
    expect(screen.getByText('не был на уроке')).toBeInTheDocument();
  });

  it('ссылка «Отметки» открывает ввод списком нужной колонки', async () => {
    renderScreen('/app/journal?group=g1&entry=c1');
    expect(await screen.findByText(/Внесено \d+ из 2/)).toBeInTheDocument();
  });

  it('если на дату новой колонки один урок класса — он подставляется сам', async () => {
    const today = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}T10:00:00`;
    const todayLesson = { ...lesson, id: 'L9', title: 'Пара сегодня', date_plan: new Date(iso).toISOString().replace('T', ' ') };
    apiMock.getJournalLessons.mockResolvedValue([todayLesson]);
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByRole('button', { name: /Колонка/ }));
    await screen.findByPlaceholderText('Устный счёт 4');
    expect(screen.getByText(/Пара сегодня/)).toBeInTheDocument();
    expect(screen.getByText(/сам получит «н»/)).toBeInTheDocument();
  });
});

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{`${loc.pathname}${loc.search}`}</div>;
}

function renderBlock(props) {
  return render(
    <MemoryRouter initialEntries={['/app/calendar']}>
      <AntApp>
        <Routes>
          <Route path="/app/calendar" element={<LessonJournalBlock lessonId="L1" groupId="g1" canEdit {...props} />} />
          <Route path="/app/journal" element={<Where />} />
        </Routes>
      </AntApp>
    </MemoryRouter>,
  );
}

describe('LessonJournalBlock — «Журнал» в карточке урока', () => {
  it('колонки урока со ссылкой на ввод отметок', async () => {
    apiMock.getJournalColumnsByLesson.mockResolvedValue([
      { id: 'c1', title: 'Интенсив', group: 'g1', scale: 'points', max_score: 5, source: 'manual' },
      { id: 'cx', title: 'Скрытая', group: 'g1', scale: 'grade', hidden: true },
    ]);
    renderBlock();
    expect(await screen.findByText('Интенсив')).toBeInTheDocument();
    expect(screen.getByText('из 5')).toBeInTheDocument();
    expect(screen.queryByText('Скрытая')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Отметки' }));
    expect(screen.getByTestId('where').textContent).toBe('/app/journal?group=g1&entry=c1');
  });

  it('«Колонка в журнал» ведёт в журнал класса с уроком', async () => {
    renderBlock();
    expect(await screen.findByText(/получит «н» сам/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Колонка в журнал/ }));
    expect(screen.getByTestId('where').textContent).toBe('/app/journal?group=g1&lesson=L1');
  });

  it('журнал недоступен — блока нет; урок без класса — тоже', async () => {
    apiMock.getJournalColumnsByLesson.mockRejectedValue(Object.assign(new Error('404'), { status: 404 }));
    const { container } = renderBlock();
    await waitFor(() => expect(container.querySelector('.ljb')).toBeNull());
    const { container: c2 } = renderBlock({ groupId: '' });
    expect(c2.querySelector('.ljb')).toBeNull();
  });
});

// ── «В журнал» у листа генератора (v3.9.240) ───────────────────────────────

const oralSheet = { id: 'S1', title: 'Устный счёт 4', generator: 'oral_counting', questions_count: 12, variants_count: 4 };

function renderJournalRoutes(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AntApp>
        <Routes>
          <Route path="/app/journal" element={<ClassJournal />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AntApp>
    </MemoryRouter>,
  );
}

describe('ClassJournal — колонка по листу генератора', () => {
  it('ссылка ?sheet=: колонка по листу — баллы из числа заданий, ссылка на лист, потом ввод', async () => {
    apiMock.getJournalSheet.mockResolvedValue(oralSheet);
    renderScreen('/app/journal?group=g1&sheet=S1');
    expect(await screen.findByDisplayValue('Устный счёт 4')).toBeInTheDocument();
    expect(apiMock.getJournalSheet).toHaveBeenCalledWith('S1');
    expect(screen.getByDisplayValue('12')).toBeInTheDocument();
    expect(screen.getByText(/По листу «Устный счёт 4»/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({
      group: 'g1',
      title: 'Устный счёт 4',
      scale: 'points',
      max_score: 12,
      category: 'Устный счёт',
      source: 'manual',
      ref: { type: 'sheet', id: 'S1', generator: 'oral_counting', title: 'Устный счёт 4' },
    });
    expect(await screen.findByText(/Внесено \d+ из 2/)).toBeInTheDocument();
  });

  it('лист уже в журнале класса — второй колонки нет, открывается ввод в существующей', async () => {
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c5', group: 'g1', owner: 't1', source: 'manual', title: 'Устный счёт 4', date: '2026-09-20 12:00:00.000Z', scale: 'points', max_score: 12, ref: { type: 'sheet', id: 'S1', generator: 'oral_counting', title: 'Устный счёт 4' }, created: '5' },
    ]);
    renderScreen('/app/journal?group=g1&sheet=S1');
    expect(await screen.findByText(/Внесено \d+ из 2/)).toBeInTheDocument();
    expect(apiMock.getJournalSheet).not.toHaveBeenCalled();
    expect(apiMock.createJournalColumn).not.toHaveBeenCalled();
    expect((await screen.findAllByText(/Лист уже в журнале/)).length).toBeGreaterThan(0);
  });

  it('«Открыть лист» в меню колонки ведёт в генератор листа', async () => {
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c5', group: 'g1', owner: 't1', source: 'manual', title: 'Устный счёт 4', date: '2026-09-20 12:00:00.000Z', scale: 'points', max_score: 12, ref: { type: 'sheet', id: 'S1', generator: 'oral_counting', title: 'Устный счёт 4' }, created: '5' },
    ]);
    apiMock.getJournalAttempts.mockResolvedValue([]);
    const { container } = renderJournalRoutes('/app/journal');
    await screen.findByText('Алексеева Мария');
    fireEvent.click(container.querySelector('.cj-colh__btn'));
    fireEvent.click(await screen.findByText('Открыть лист'));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/app/arith/oral-counting?sheet=S1'), { timeout: 5000 });
  });
});

describe('ClassJournal — учебный год', () => {
  const cur = currentAcademicYear();
  const prev = prevAcademicYear(cur);
  const pickOption = async (select, text) => {
    fireEvent.mouseDown(select.querySelector('.ant-select-selector'));
    const opt = await screen.findByText(text, { selector: '.ant-select-item-option-content' });
    await act(async () => { fireEvent.click(opt); });
  };

  it('по умолчанию классы текущего года, прошлогодний — после выбора его года', async () => {
    apiMock.getTeachingGroups.mockResolvedValue([
      { id: 'g1', name: '11 БАЗА', year: cur },
      { id: 'g0', name: '10 БАЗА', year: prev },
    ]);
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const [yearSel, classSel] = container.querySelectorAll('.cj-toolbar .ant-select');
    expect(yearSel.textContent).toBe(`${cur} (текущий)`);
    expect(classSel.textContent).toBe('11 БАЗА');
    fireEvent.mouseDown(classSel.querySelector('.ant-select-selector'));
    expect(screen.queryByText('10 БАЗА', { selector: '.ant-select-item-option-content' })).toBeNull();

    await pickOption(yearSel, prev);
    await waitFor(() => expect(apiMock.getStudentsByGroup).toHaveBeenCalledWith('g0'));
    expect(classSel.textContent).toBe('10 БАЗА');
    expect(localStorage.getItem('journal.groupId')).toBe('g0');
  });

  it('открытый в прошлый раз прошлогодний класс открывается со своим годом', async () => {
    apiMock.getTeachingGroups.mockResolvedValue([
      { id: 'g1', name: '11 БАЗА', year: cur },
      { id: 'g0', name: '10 БАЗА', year: prev },
    ]);
    localStorage.setItem('journal.groupId', 'g0');
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const [yearSel, classSel] = container.querySelectorAll('.cj-toolbar .ant-select');
    expect(yearSel.textContent).toBe(prev);
    expect(classSel.textContent).toBe('10 БАЗА');
  });
});

describe('SheetToJournalModal — выбор класса', () => {
  it('ведёт в журнал выбранного класса со ссылкой на лист и помнит класс', async () => {
    apiMock.getTeachingGroups.mockResolvedValue([
      { id: 'g1', name: '10 кл', year: '2026/2027' },
      { id: 'g2', name: '8 кл', year: '2026/2027' },
    ]);
    localStorage.setItem('journal.groupId', 'g2');
    render(
      <MemoryRouter initialEntries={['/app/arith/oral-counting']}>
        <AntApp>
          <Routes>
            <Route path="/app/arith/oral-counting" element={<SheetToJournalModal open sheet={oralSheet} onClose={() => {}} />} />
            <Route path="/app/journal" element={<Where />} />
          </Routes>
        </AntApp>
      </MemoryRouter>,
    );
    expect(await screen.findByText('8 кл')).toBeInTheDocument();
    expect(screen.getByText(/заданий в варианте: 12/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть журнал' }));
    expect(screen.getByTestId('where').textContent).toBe('/app/journal?group=g2&sheet=S1');
    expect(localStorage.getItem('journal.groupId')).toBe('g2');
  });
});

// ── Интенсив (v3.9.241) ─────────────────────────────────────────────────────

describe('ClassJournal — интенсив', () => {
  const intensive = {
    id: 'B1', group: 'g1', owner: 't1', title: 'Производная',
    date_from: '2026-09-18 12:00:00.000Z', date_to: '2026-09-22 12:00:00.000Z', final_share: 40,
  };
  const inBlock = (extra) => ({ group: 'g1', owner: 't1', source: 'manual', block: 'B1', ...extra });

  beforeEach(() => {
    apiMock.getJournalBlocks.mockResolvedValue([intensive]);
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([
      inBlock({ id: 'd18', title: 'За день', role: 'day', scale: 'grade', date: '2026-09-18 12:00:00.000Z', created: '1' }),
      inBlock({ id: 'fin', title: 'Зачёт', role: 'final', scale: 'points', max_score: 20, date: '2026-09-22 12:00:00.000Z', created: '2' }),
      inBlock({ id: 'tot', title: 'Итог', role: 'total', scale: 'grade', date: '2026-09-22 12:00:00.000Z', created: '3' }),
      inBlock({ id: 'w18', title: 'У/с', role: 'work', scale: 'points', max_score: 20, date: '2026-09-18 12:00:00.000Z', created: '4' }),
    ]);
    // У/с 18 из 20 (90 % → «5»), зачёт 12 из 20 (60 % → «3»): итог ≈ 5·0,6 + 3·0,4 = 4,2.
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'w18', student: 's1', value: '18', comment: '' },
      { id: 'm2', col: 'fin', student: 's1', value: '12', comment: '' },
      { id: 'm3', col: 'd18', student: 's2', value: 'w', comment: '' },
    ]);
  });

  it('название над колонками интенсива, подсказки «за день» и итога, свёртка до итогов', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(screen.getByText('Интенсив · Производная · 18–22.09')).toBeInTheDocument();
    const titles = [...container.querySelectorAll('.cj-colh__title')].map((el) => el.textContent);
    expect(titles).toEqual(['У/с', 'За день', 'Зачёт', 'Итог']);
    const cellOf = (r, title) => container.querySelector(`td[data-r="${r}"][data-c="${titles.indexOf(title)}"]`);
    expect(cellOf(0, 'За день').textContent).toBe('≈5,0');
    expect(cellOf(0, 'Итог').textContent).toBe('≈4,2');
    expect(cellOf(1, 'За день').textContent).toBe('w');

    fireEvent.click(screen.getByText('Интенсив · Производная · 18–22.09'));
    fireEvent.click(await screen.findByText('Свернуть до итогов (за день, зачёт, итог)'));
    await waitFor(() => {
      expect([...container.querySelectorAll('.cj-colh__title')].map((el) => el.textContent))
        .toEqual(['За день', 'Зачёт', 'Итог']);
    });
    // Работ в сетке нет, а подсказка итога считается по ним же.
    expect(container.querySelector('td[data-r="0"][data-c="2"]').textContent).toBe('≈4,2');
    expect(JSON.parse(localStorage.getItem('journal.collapsedBlocks'))).toEqual(['B1']);
  });

  it('«Обратная связь ученикам» из меню интенсива открывает окно черновиков', async () => {
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByText('Интенсив · Производная · 18–22.09'));
    fireEvent.click(await screen.findByText('Обратная связь ученикам (черновики ИИ)'));
    expect(await screen.findByText('Обратная связь · интенсив «Производная»')).toBeInTheDocument();
    // Строка на каждого ученика класса, итог берётся из колонки «Итог».
    expect(screen.getAllByText(/^Итог:/)).toHaveLength(2);
  });

  it('«Добавить работу дня» из меню интенсива: колонка уходит в интенсив с ролью работы', async () => {
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByText('Интенсив · Производная · 18–22.09'));
    fireEvent.click(await screen.findByText('Добавить работу дня'));
    await screen.findByText('Новая колонка · интенсив «Производная»');
    // Настройки подхвачены с прошлой работы интенсива.
    expect(screen.getByDisplayValue('У/с')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({
      group: 'g1', block: 'B1', role: 'work', title: 'У/с', scale: 'points', max_score: 20,
    });
  });

  it('новый интенсив: запись интенсива и колонки «за день» на каждый день, зачёт, итог', async () => {
    apiMock.getJournalBlocks.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalMarks.mockResolvedValue([]);
    apiMock.createJournalBlock.mockImplementation(async (data) => ({ id: 'B2', owner: 't1', ...data }));
    renderScreen();
    await screen.findByText('Журнал пока пуст');
    fireEvent.click(screen.getByRole('button', { name: 'Какую колонку добавить' }));
    fireEvent.click(await screen.findByText('Интенсив — несколько дней по одной теме'));
    fireEvent.change(await screen.findByPlaceholderText('Производная'), { target: { value: 'Логарифмы' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(apiMock.createJournalBlock).toHaveBeenCalled());
    expect(apiMock.createJournalBlock.mock.calls[0][0]).toMatchObject({ title: 'Логарифмы', group: 'g1', final_share: 40 });
    await waitFor(() => expect(screen.getByText(/Интенсив «Логарифмы» заведён/)).toBeInTheDocument());
    const created = apiMock.createJournalColumn.mock.calls.map(([c]) => c);
    // Уроков нет — дни интенсива: пять дней от сегодня, кроме воскресенья.
    const days = [0, 1, 2, 3, 4].map((i) => { const x = new Date(); x.setDate(x.getDate() + i); return x; })
      .filter((x) => x.getDay() !== 0).length;
    expect(created.map((c) => c.role)).toEqual([...Array(days).fill('day'), 'final', 'total']);
    expect(created.every((c) => c.block === 'B2' && c.group === 'g1')).toBe(true);
    expect(created.at(-2)).toMatchObject({ title: 'Зачёт', scale: 'points', max_score: 20 });
    expect(created.at(-1)).toMatchObject({ title: 'Итог', scale: 'grade' });
  });
});

// ── Зачёт / экзамен (v3.9.334) ──────────────────────────────────────────────

describe('ClassJournal — темы', () => {
  it('собирает 12 уже написанных тестов, показывает детали ученика и сохраняет средние и долги', async () => {
    const tests = Array.from({ length: 12 }, (_, index) => ({
      id: `test-session-${index + 1}`,
      student_title: `Четырёхугольники ${index + 1}`,
      created: index < 6 ? '2026-09-19 09:00:00.000Z' : '2026-10-12 09:00:00.000Z',
      deadline: index === 11 ? '2000-10-13 09:00:00.000Z' : '',
    }));
    const stored = {
      id: 'stored-test', owner: 't1', group: 'g1', source: 'session',
      session: tests[11].id, title: tests[11].student_title, date: tests[11].created, assigned: true,
    };
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', owner: 't1', group: 'g1', source: 'manual', scale: 'points', max_score: 20, title: 'Устный счёт', date: '2026-09-09' },
      stored,
    ]);
    apiMock.getJournalAttempts.mockResolvedValue(tests.map((test, index) => ({
      id: `a${index + 1}`, student: 's1', session: test.id, status: index < 8 ? 'submitted' : 'started',
      score: index === 0 ? 7 : 8, total: 10, expand: { session: test },
    })));
    const topic = { id: 'topic1', owner: 't1', group: 'g1', title: 'Тренировка', kind: 'topic' };
    apiMock.saveJournalTopic.mockResolvedValue({
      topic,
      columns: tests.map((test, index) => test.id === stored.session ? { ...stored, block: topic.id } : {
        id: `col-test-${index + 1}`, group: 'g1', owner: 't1', source: 'session', session: test.id,
        title: test.student_title, date: test.created, block: topic.id,
      }),
    });

    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const summaries = () => [...container.querySelectorAll('.cj-table tbody .cj-sum')].map((cell) => cell.textContent);
    const totals = summaries();
    expect(totals).toEqual(['4,1', '—', '—', '1']);
    fireEvent.click(screen.getByRole('button', { name: 'Объединить в тему…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Объединить работы в тему' });
    fireEvent.change(within(dialog).getByLabelText('Название темы'), { target: { value: topic.title } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /поиск работ/i }), { target: { value: 'четырехугольники' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Выбрать все найденные' }));
    expect(within(dialog).getByText('Выбрано: 12')).toBeInTheDocument();
    expect(within(dialog).queryByText('Устный счёт')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить тему' }));

    const progress = await screen.findByRole('button', { name: /Алексеева Мария, Тренировка\. Сдано 8 из 12, средний результат 79%/ });
    expect(progress).toHaveTextContent('8/12 · 79%');
    expect(progress.closest('td')).toHaveClass('cj-t-blue');
    const emptyProgress = screen.getByRole('button', { name: /Борисов Илья, Тренировка\. Сдано 0 из 12/ });
    expect(emptyProgress).toHaveTextContent('0/12 · —');
    expect(emptyProgress.closest('td').className).not.toMatch(/cj-t-/);
    expect(apiMock.saveJournalTopic).toHaveBeenCalledWith('g1', null, {
      title: topic.title,
      members: expect.arrayContaining([{ id: stored.id }, {
        session: tests[0].id, title: tests[0].student_title, date: '2026-09-19 12:00:00.000Z',
      }]),
    });
    expect(apiMock.saveJournalTopic.mock.calls[0][2].members).toHaveLength(12);
    expect(summaries()).toEqual(totals);
    expect(container.querySelectorAll('tbody tr:first-child td[data-c]')).toHaveLength(2);

    fireEvent.click(progress);
    const detail = await screen.findByRole('dialog', { name: 'Тренировка' });
    expect(within(detail).getAllByRole('listitem')).toHaveLength(12);
    expect(within(detail).getAllByText('пишет')).toHaveLength(4);
    fireEvent.click(within(detail).getByRole('button', { name: 'Close' }));

    const toggle = await screen.findByRole('button', { name: 'Развернуть тему «Тренировка», работ: 12' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('tbody tr:first-child td[data-c]')).toHaveLength(13);
    expect(summaries()).toEqual(totals);
    expect(JSON.parse(localStorage.getItem('journal.expandedTopics'))).toEqual([topic.id]);
    fireEvent.click(toggle);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Период' }));
    fireEvent.click(await screen.findByText('Октябрь'));
    expect(await screen.findByRole('button', { name: /Алексеева Мария, Тренировка\. Сдано 2 из 6/ })).toHaveTextContent('2/6 · 80%');
  });
});

describe('ClassJournal — зачёт', () => {
  const d9 = '2026-10-09 12:00:00.000Z';
  const credit = { id: 'Z1', group: 'g1', owner: 't1', kind: 'credit', title: 'Параллелограмм', date_from: d9, date_to: d9 };
  const inZ = (extra) => ({ group: 'g1', owner: 't1', source: 'manual', block: 'Z1', date: d9, category: 'Зачёт', ...extra });

  beforeEach(() => {
    downloadXlsx.mockClear();
    apiMock.getJournalBlocks.mockResolvedValue([credit]);
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([
      inZ({ id: 'p1', title: 'Устный счёт', role: 'work', format: 'written', scale: 'points', max_score: 10, created: '1' }),
      inZ({ id: 'p2', title: 'Билет', role: 'work', format: 'oral', scale: 'grade', created: '2' }),
      inZ({ id: 'tot', title: 'Итог', role: 'total', scale: 'grade', created: '3' }),
    ]);
    // 9 из 10 → «5», билет «4» → итог ≈ 4,5.
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'p1', student: 's1', value: '9', comment: '' },
      { id: 'm2', col: 'p2', student: 's1', value: '4', comment: '' },
    ]);
  });

  it('выгружает все части свёрнутого зачёта и не записывает подсказку итога', async () => {
    localStorage.setItem('journal.collapsedBlocks', JSON.stringify(['Z1']));
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(container.querySelectorAll('.cj-colh__title')).toHaveLength(1);
    fireEvent.click(screen.getByText('Зачёт · Параллелограмм · 09.10'));
    fireEvent.click(await screen.findByText('Скачать Excel (.xlsx)'));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1));
    const [sheets, name] = downloadXlsx.mock.calls[0];
    expect(name).toContain('Параллелограмм');
    expect(sheets[0].rows[3].map((c) => c.v)).toEqual([
      '№', 'Ученик', 'Устный счёт (09.10)\nБаллы из 10', 'Билет (09.10)\nОценка 2–5', 'Итог (09.10)\nОценка 2–5',
    ]);
    expect(sheets[0].rows[4].map((c) => c.v)).toEqual([1, 'Алексеева Мария', 9, 4, '']);
  });

  it('шапка «Зачёт · тема · дата», устная часть подписана, итог — подсказкой по частям', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(screen.getByText('Зачёт · Параллелограмм · 09.10')).toBeInTheDocument();
    const titles = [...container.querySelectorAll('.cj-colh__title')].map((el) => el.textContent);
    expect(titles).toEqual(['Устный счёт', 'Билет', 'Итог']);
    const metas = [...container.querySelectorAll('.cj-colh__meta')].map((el) => el.textContent);
    expect(metas[1]).toMatch(/устно/);
    expect(metas[0]).not.toMatch(/устно/);
    expect(container.querySelector('td[data-r="0"][data-c="2"]').textContent).toBe('≈4,5');

    fireEvent.click(screen.getByText('Зачёт · Параллелограмм · 09.10'));
    expect(await screen.findByText('Добавить часть')).toBeInTheDocument();
    expect(screen.getByText('Свернуть до итога')).toBeInTheDocument();
    expect(screen.getByText('Настроить зачёт')).toBeInTheDocument();
  });

  it('«Добавить часть»: новая колонка уходит в зачёт частью, письменно/устно сохраняется', async () => {
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByText('Зачёт · Параллелограмм · 09.10'));
    fireEvent.click(await screen.findByText('Добавить часть'));
    await screen.findByText('Новая часть · зачёт «Параллелограмм»');
    fireEvent.change(screen.getByPlaceholderText('Устный счёт 4'), { target: { value: 'Доказательство признака' } });
    fireEvent.click(screen.getByText('Устно'));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({
      group: 'g1', block: 'Z1', role: 'work', format: 'oral', title: 'Доказательство признака', category: 'Зачёт',
    });
  });

  it('новый зачёт: части из заготовок + итог, на дату зачёта', async () => {
    apiMock.getJournalBlocks.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalMarks.mockResolvedValue([]);
    apiMock.createJournalBlock.mockImplementation(async (data) => ({ id: 'Z2', owner: 't1', ...data }));
    apiMock.createJournalColumn.mockImplementation(async (data) => ({ id: `c${Math.random()}`, ...data }));
    renderScreen();
    await screen.findByText('Журнал пока пуст');
    fireEvent.click(screen.getByRole('button', { name: 'Какую колонку добавить' }));
    fireEvent.click(await screen.findByText('Зачёт — части письменно и устно, итог'));
    fireEvent.change(await screen.findByPlaceholderText('Параллелограмм'), { target: { value: 'Параллелограмм' } });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Устный счёт/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Задачи/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Билет/ }));
    expect(within(dialog).getAllByTestId('exam-part')).toHaveLength(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(apiMock.createJournalBlock).toHaveBeenCalled());
    expect(apiMock.createJournalBlock.mock.calls[0][0]).toMatchObject({ kind: 'credit', title: 'Параллелограмм', group: 'g1' });
    const { date_from: from, date_to: to } = apiMock.createJournalBlock.mock.calls[0][0];
    expect(from).toBe(to);
    await waitFor(() => expect(screen.getByText(/Зачёт «Параллелограмм» заведён — частей: 3/)).toBeInTheDocument());
    const created = apiMock.createJournalColumn.mock.calls.map(([c]) => c);
    expect(created.map((c) => [c.title, c.role, c.format, c.scale])).toEqual([
      ['Устный счёт', 'work', 'written', 'points'],
      ['Задачи', 'work', 'written', 'points'],
      ['Билет', 'work', 'oral', 'grade'],
      ['Итог', 'total', undefined, 'grade'],
    ]);
    expect(created.every((c) => c.block === 'Z2' && c.date === from && c.category === 'Зачёт')).toBe(true);
    expect(created[1].max_score).toBe(5);
    // Сетка: шапка нового зачёта.
    expect(await screen.findByText(/^Зачёт · Параллелограмм · /)).toBeInTheDocument();
  });

  it('«Внести» из «За мной»: свёрнутый зачёт раскрыт, пустые клетки подсвечены, итог их закрывает', async () => {
    localStorage.setItem('journal.collapsedBlocks', JSON.stringify(['Z1']));
    const { container } = renderScreen('/app/journal?group=g1&gaps=p1,p2,tot');
    // У Алексеевой нет только итога, у Борисова — ничего.
    expect(await screen.findByText('Без отметки 4 клетки: Алексеева Мария, Борисов Илья (3)')).toBeInTheDocument();
    const cell = (r, c) => container.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    const lit = () => [...container.querySelectorAll('td.is-gap')].map((td) => `${td.dataset.r}${td.dataset.c}`);
    expect(lit()).toEqual(['02', '10', '11', '12']);
    // Первая пустая выбрана — можно сразу печатать.
    expect(cell(0, 2).className).toMatch(/is-sel/);
    const region = container.querySelector('.cj-scroll');
    expect(document.activeElement).toBe(region);
    // Свёртка раскрыта только на этот раз.
    expect(localStorage.getItem('journal.collapsedBlocks')).toBe(JSON.stringify(['Z1']));

    fireEvent.mouseDown(cell(1, 2));
    fireEvent.keyDown(region, { key: 'н' });
    fireEvent.keyDown(cell(1, 2).querySelector('input'), { key: 'Enter' });
    await waitFor(() => expect(lit()).toEqual(['02']));
    fireEvent.mouseDown(cell(0, 2));
    fireEvent.keyDown(region, { key: '5' });
    fireEvent.keyDown(cell(0, 2).querySelector('input'), { key: 'Enter' });
    expect(await screen.findByText('Пустых клеток не осталось')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByText('Пустых клеток не осталось')).not.toBeInTheDocument();
  });

  it('одна колонка: ввод списком открыт, под ним подсветка; колонку удалили — сказано', async () => {
    const view = renderScreen('/app/journal?group=g1&gaps=p2&entry=p2');
    expect(await screen.findByText(/Внесено \d+ из 2/)).toBeInTheDocument();
    expect([...view.container.querySelectorAll('td.is-gap')].map((td) => td.dataset.r)).toEqual(['1']);
    view.unmount();
    renderScreen('/app/journal?group=g1&gaps=gone');
    expect(await screen.findByText(/Колонки журнала не найдены/)).toBeInTheDocument();
  });

  it('часть без названия не даёт создать зачёт', async () => {
    apiMock.getJournalBlocks.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([]);
    apiMock.getJournalMarks.mockResolvedValue([]);
    renderScreen();
    await screen.findByText('Журнал пока пуст');
    fireEvent.click(screen.getByRole('button', { name: 'Какую колонку добавить' }));
    fireEvent.click(await screen.findByText('Экзамен — части письменно и устно, итог'));
    await screen.findByText('Новый экзамен');
    fireEvent.change(screen.getByPlaceholderText('Параллелограмм'), { target: { value: 'Алгебра 8' } });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Своя часть/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Создать' }));
    expect(await within(dialog).findByText('Назовите часть')).toBeInTheDocument();
    expect(apiMock.createJournalBlock).not.toHaveBeenCalled();
  });
});

describe('ClassJournal — рейтинг экзамена', () => {
  const d9 = '2026-10-09 12:00:00.000Z';
  const cuts = { 5: 13, 4: 10, 3: 5 };
  const rating = { on: true, key: 'K1', skip: [], cuts, classes: [{ group: 'g1', name: '9А' }, { group: 'g2', name: '9 юг' }] };
  const exam = (id, group, extra) => ({ id, group, owner: 't1', kind: 'exam', title: 'Геометрия', date_from: d9, date_to: d9, ...extra });
  const colsOf = (id, group) => [
    { id: `${id}p1`, title: 'Практика', role: 'work', scale: 'points', max_score: 10, created: '1' },
    { id: `${id}p2`, title: 'Билет', role: 'work', format: 'oral', scale: 'grade', created: '2' },
    { id: `${id}t`, title: 'Итог', role: 'total', scale: 'grade', created: '3' },
  ].map((c) => ({ ...c, group, owner: 't1', source: 'manual', block: id, date: d9, category: 'Экзамен' }));
  const linkedExam = {
    block: exam('E2', 'g2', { rating }), group: { id: 'g2', name: '9 юг' }, columns: colsOf('E2', 'g2'),
    marks: [{ id: 'x1', col: 'E2p1', student: 's9', value: '10' }, { id: 'x2', col: 'E2p2', student: 's9', value: '5' }],
  };
  const titles = (c) => [...c.querySelectorAll('.cj-colh__title')].map((el) => el.textContent);
  const cell = (c, r, i) => c.querySelector(`td[data-r="${r}"][data-c="${i}"]`);
  const setup = (blockExtra) => {
    downloadXlsx.mockClear();
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalBlocks.mockResolvedValue([exam('E1', 'g1', blockExtra)]);
    apiMock.getJournalColumns.mockResolvedValue(colsOf('E1', 'g1'));
    // Мария: 9 + 4,5 = 13,5; Илья: 6 + 3 = 9.
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'E1p1', student: 's1', value: '9' }, { id: 'm2', col: 'E1p2', student: 's1', value: '4+' },
      { id: 'm3', col: 'E1p1', student: 's2', value: '6' }, { id: 'm4', col: 'E1p2', student: 's2', value: '3' },
    ]);
    apiMock.getLinkedExams.mockReset().mockResolvedValue([linkedExam]);
    apiMock.updateJournalBlock.mockReset()
      .mockImplementation(async (id, patch) => ({ ...exam(id, id === 'E1' ? 'g1' : 'g2', blockExtra), ...patch }));
    const roster = apiMock.getStudentsByGroup.getMockImplementation();
    apiMock.getStudentsByGroup.mockImplementation(async (id) => (id === 'g2' ? [{ id: 's9', name: 'Южный Пётр' }] : roster(id)));
  };

  it('сумма, место среди двух классов и подсказка итога; клетки не правятся', async () => {
    setup({ rating });
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(titles(container)).toEqual(['Практика', 'Билет', 'Сумма', 'Место', 'Итог']);
    await waitFor(() => expect(cell(container, 0, 3).textContent).toBe('2'));
    expect([2, 3, 4].map((i) => cell(container, 0, i).textContent)).toEqual(['13,5', '2', '≈5']);
    expect([2, 3, 4].map((i) => cell(container, 1, i).textContent)).toEqual(['9', '3', '≈3']);
    expect(apiMock.getLinkedExams).toHaveBeenCalledWith(['K1'], 'g1');
    fireEvent.mouseDown(cell(container, 0, 2));
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: '5' });
    expect(cell(container, 0, 2).querySelector('input')).toBeNull();
    expect(apiMock.saveJournalMark).not.toHaveBeenCalled();
  });

  it('правка части сразу меняет сумму и место', async () => {
    setup({ rating });
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    await waitFor(() => expect(cell(container, 1, 3).textContent).toBe('3'));
    fireEvent.mouseDown(cell(container, 1, 1));
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: '5' });
    const input = cell(container, 1, 1).querySelector('input');
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    await waitFor(() => expect(cell(container, 1, 2).textContent).toBe('11'));
    expect(cell(container, 1, 4).textContent).toBe('≈4');
  });

  it('окно «Рейтинг»: порядок по сумме, один класс, Excel', async () => {
    setup({ rating });
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    await waitFor(() => expect(cell(container, 0, 3).textContent).toBe('2'));
    fireEvent.click(screen.getByRole('button', { name: /Сумма/ }));
    const dialog = await screen.findByRole('dialog');
    const names = () => [...dialog.querySelectorAll('tbody .cjr-name')].map((el) => el.textContent);
    await waitFor(() => expect(names()).toEqual(['Южный Пётр', 'Алексеева Мария', 'Борисов Илья']));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Excel/ })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: /Excel/ }));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1));
    const rows = downloadXlsx.mock.calls[0][0][0].rows;
    expect(rows[3].map((c) => c.v)).toEqual(['Место', 'Место в классе', 'Ученик', 'Класс', 'Практика', 'Билет', 'Сумма', 'Итог', 'По сумме']);
    expect(rows[5].map((c) => c.v)).toEqual([2, 1, 'Алексеева Мария', expect.any(String), 9, '4+', 13.5, '', 5]);
    fireEvent.click(within(dialog).getByText('9 юг', { selector: '.ant-segmented-item-label' }));
    expect(names()).toEqual(['Южный Пётр']);
  });

  it('второй класс закрыт или не загрузился — это сказано, а не выдано за общий рейтинг', async () => {
    setup({ rating });
    apiMock.getLinkedExams.mockResolvedValue([]);
    const { container, unmount } = renderScreen();
    await screen.findByText('Алексеева Мария');
    await waitFor(() => expect(cell(container, 0, 3).textContent).toBe('1'));
    fireEvent.click(screen.getByRole('button', { name: /Сумма/ }));
    expect(await screen.findByText(/Нет экзамена: 9 юг/)).toBeInTheDocument();
    unmount();
    apiMock.getLinkedExams.mockRejectedValue(new Error('Нет связи'));
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(await screen.findByRole('button', { name: /Сумма/ }));
    expect(await screen.findByText(/Второй класс не загрузился/)).toBeInTheDocument();
  });

  it('включение рейтинга: части и границы уходят в блок; без поля на сервере — ошибка', async () => {
    setup({});
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    expect(titles(container)).toEqual(['Практика', 'Билет', 'Итог']);
    fireEvent.click(screen.getByText('Экзамен · Геометрия · 09.10'));
    fireEvent.click(await screen.findByText('Включить рейтинг…'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Билет' }));
    [[5, '9'], [4, '7']].forEach(([g, v]) => fireEvent.change(within(dialog).getByLabelText(`Оценка ${g} — от какой суммы`), { target: { value: v } }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(await within(dialog).findByText(/Заполните все три/)).toBeInTheDocument();
    expect(apiMock.updateJournalBlock).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Оценка 3 — от какой суммы'), { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(apiMock.updateJournalBlock).toHaveBeenCalled());
    expect(apiMock.updateJournalBlock.mock.calls[0][1].rating).toEqual({
      on: true, key: '', classes: [], skip: ['E1p2'], cuts: { 5: 9, 4: 7, 3: 4 },
    });
    await waitFor(() => expect(titles(container)).toEqual(['Практика', 'Билет', 'Сумма', 'Место', 'Итог']));
    expect(cell(container, 0, 2).textContent).toBe('9');
  });

  it('без миграции рейтинг не притворяется сохранённым', async () => {
    setup({});
    apiMock.updateJournalBlock.mockImplementation(async (id, { rating: _dropped, ...patch }) => ({ ...exam(id, 'g1'), ...patch }));
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByText('Экзамен · Геометрия · 09.10'));
    fireEvent.click(await screen.findByText('Включить рейтинг…'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/Рейтинг не сохранился/)).toBeInTheDocument();
  });

  const openLink = async (groupsExtra) => {
    const base = await apiMock.getTeachingGroups();
    apiMock.getTeachingGroups.mockResolvedValue([...base, { ...base.find((g) => g.id === 'g1'), id: 'g2', name: '9 юг', ...groupsExtra }]);
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(await screen.findByRole('button', { name: /Сумма/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Добавить класс/ }));
    const select = await screen.findByRole('combobox', { name: 'Класс для рейтинга' });
    fireEvent.mouseDown(select);
    fireEvent.click(await screen.findByText('9 юг', { selector: '.ant-select-item-option-content' }));
  };

  it('такой же экзамен в другом классе: части скопированы, ключ общий', async () => {
    setup({ rating: { on: true, key: '', skip: ['E1p2'], cuts, classes: [] } });
    const own = apiMock.getJournalBlocks.getMockImplementation();
    apiMock.getJournalBlocks.mockImplementation(async (id) => (id === 'g2' ? [] : own(id)));
    apiMock.createJournalBlock.mockReset().mockImplementation(async (data) => ({ id: 'E2', ...data }));
    let n = 0;
    apiMock.createJournalColumn.mockReset().mockImplementation(async (data) => ({ id: `new${n += 1}`, ...data }));
    await openLink();
    const button = await screen.findByRole('button', { name: 'Завести экзамен' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalledTimes(3));
    const made = apiMock.createJournalBlock.mock.calls[0][0];
    expect(made).toMatchObject({ group: 'g2', kind: 'exam', title: 'Геометрия' });
    expect(apiMock.createJournalColumn.mock.calls.map(([c]) => [c.group, c.block, c.title])).toEqual([
      ['g2', 'E2', 'Практика'], ['g2', 'E2', 'Билет'], ['g2', 'E2', 'Итог'],
    ]);
    await waitFor(() => expect(apiMock.updateJournalBlock).toHaveBeenCalledTimes(2));
    const [[a, pa], [b, pb]] = apiMock.updateJournalBlock.mock.calls;
    expect([a, pa.rating.skip, b, pb.rating.skip]).toEqual(['E2', ['new2'], 'E1', ['E1p2']]);
    expect(pa.rating.key).toMatch(/^[a-z0-9]{10,}$/);
    expect(pb.rating.key).toBe(pa.rating.key);
    expect(pb.rating.classes.map((c) => c.group)).toEqual(['g1', 'g2']);
    expect(apiMock.saveJournalMark).not.toHaveBeenCalled();
  });

  it('сбой посреди копирования убирает недоделанный экзамен', async () => {
    setup({ rating: { on: true, key: '', skip: [], cuts, classes: [] } });
    const own = apiMock.getJournalBlocks.getMockImplementation();
    apiMock.getJournalBlocks.mockImplementation(async (id) => (id === 'g2' ? [] : own(id)));
    apiMock.createJournalBlock.mockReset().mockImplementation(async (data) => ({ id: 'E2', ...data }));
    apiMock.deleteJournalBlock.mockReset().mockResolvedValue();
    apiMock.deleteJournalColumn.mockReset().mockResolvedValue();
    apiMock.createJournalColumn.mockReset().mockResolvedValueOnce({ id: 'new1' }).mockRejectedValueOnce(new Error('сеть'));
    await openLink();
    const button = await screen.findByRole('button', { name: 'Завести экзамен' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(apiMock.deleteJournalBlock).toHaveBeenCalledWith('E2'));
    expect(apiMock.deleteJournalColumn.mock.calls).toEqual([['new1']]);
    expect(apiMock.updateJournalBlock).not.toHaveBeenCalled();
  });
});

describe('ClassJournal — пересдача через «/»', () => {
  it('«/20» в клетке с отметкой дописывает пересдачу и дату в комментарий', async () => {
    apiMock.getJournalAttempts.mockResolvedValue([]);
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const region = container.querySelector('.cj-scroll');
    fireEvent.mouseDown(container.querySelector('td[data-r="0"][data-c="0"]'));
    fireEvent.keyDown(region, { key: '/' });
    const input = container.querySelector('td[data-r="0"][data-c="0"] input');
    fireEvent.change(input, { target: { value: '/20' } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(1));
    const [entry] = apiMock.saveJournalMark.mock.calls[0];
    expect(entry).toMatchObject({ colId: 'c1', studentId: 's1', value: '18/20' });
    expect(entry.comment).toMatch(/^пересдача \d\d\.\d\d$/);
    const cell = container.querySelector('td[data-r="0"][data-c="0"]');
    expect(cell.querySelector('.cj-try--best').textContent).toBe('20');
    expect(cell.querySelector('.cj-try:not(.cj-try--best)').textContent).toBe('18');
  });

  it('«Это пересдача колонки…» переносит отметки в основную и удаляет колонку', async () => {
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'ТДФ', date: '2026-10-14 12:00:00.000Z', scale: 'points', max_score: 11, created: '1' },
      { id: 'c2', group: 'g1', owner: 't1', source: 'manual', title: 'ТДФ пересдача', date: '2026-10-19 12:00:00.000Z', scale: 'points', max_score: 11, created: '2' },
    ]);
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'c1', student: 's1', value: '9', comment: '' },
      { id: 'm2', col: 'c2', student: 's1', value: '11', comment: '' },
      { id: 'm3', col: 'c1', student: 's2', value: '6', comment: '' },
      { id: 'm4', col: 'c2', student: 's2', value: 'н', comment: '' },
    ]);
    apiMock.deleteJournalColumn.mockResolvedValue(true);
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(container.querySelectorAll('.cj-colh__btn')[1]);
    fireEvent.click(await screen.findByText('Это пересдача колонки…'));
    expect(await screen.findByText(/пересдали: 1/)).toBeInTheDocument();
    expect(screen.getByText(/пропущено .*: 1/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText('Перенести и удалить колонку')); });
    await waitFor(() => expect(apiMock.deleteJournalColumn).toHaveBeenCalledWith('c2'));
    expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(1);
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'c1', studentId: 's1', value: '9/11', comment: 'пересдача 19.10' }, 'm1',
    );
    await waitFor(() => expect(container.querySelectorAll('.cj-colh__btn')).toHaveLength(1));
    expect(container.querySelector('td[data-r="0"][data-c="0"] .cj-try--best').textContent).toBe('11');
    expect(container.querySelector('td[data-r="1"][data-c="0"]').textContent).toBe('6');
  });
});

// ── Аттестация за период (v3.9.414) ─────────────────────────────────────────

describe('ClassJournal — аттестация', () => {
  const q1 = {
    id: 'q1', group: 'g1', owner: 't1', source: 'manual', title: 'I четверть', date: '2026-10-26 12:00:00.000Z',
    scale: 'grade', no_avg: true, category: 'Аттестация', period: '2026-09-01..2026-10-26', created: '3',
  };
  beforeEach(() => {
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'Опрос', date: '2026-09-09 12:00:00.000Z', scale: 'grade', created: '1' },
      { id: 'c2', group: 'g1', owner: 't1', source: 'manual', title: 'Самостоятельная', date: '2026-10-14 12:00:00.000Z', scale: 'grade', created: '2' },
      q1,
    ]);
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'c1', student: 's1', value: '5', comment: '' },
      { id: 'm2', col: 'c2', student: 's1', value: '4', comment: '' },
      { id: 'm3', col: 'c1', student: 's2', value: '3', comment: '' },
      { id: 'm4', col: 'q1', student: 's2', value: '4', comment: '' },
    ]);
  });

  it('в пустой клетке — средний за период, в шапке — даты, в выборе периода — четверть', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    const head = container.querySelectorAll('.cj-colh__btn')[2];
    expect(head.textContent).toMatch('01.09–26.10');
    const cell = container.querySelector('td[data-r="0"][data-c="2"]');
    expect(cell.textContent).toBe('≈4,50');
    expect(cell.title).toMatch('Средний за 01.09–26.10: 4,50');
    expect(container.querySelector('td[data-r="1"][data-c="2"]').textContent).toBe('4');
    // Средний за год аттестацию не считает: у s2 только «3».
    const avgCells = container.querySelectorAll('td.cj-sum--avg');
    expect(avgCells[1].textContent).toMatch('3,0');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Период' }));
    expect(await screen.findByText('I четверть · 01.09–26.10')).toBeInTheDocument();
  });

  it('«Выставить по среднему…» пишет округлённый средний в пустые клетки', async () => {
    const { container } = renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(container.querySelectorAll('.cj-colh__btn')[2]);
    fireEvent.click(await screen.findByText('Выставить по среднему…'));
    expect(await screen.findByText(/оценки есть у 2 из 2/)).toBeInTheDocument();
    apiMock.updateJournalColumn.mockImplementation(async (id, patch) => ({ ...q1, ...patch }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Сохранить и выставить \(1\)/ })); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(1));
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'q1', studentId: 's1', value: '5', comment: '' }, null,
    );
    expect(apiMock.updateJournalColumn).toHaveBeenCalledWith('q1', {
      title: 'I четверть', period: '2026-09-01..2026-10-26', date: '2026-10-26 12:00:00.000Z',
    });
  });

  it('новая аттестация: колонка оценок с периодом, вне среднего за год', async () => {
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'Опрос', date: '2026-09-09 12:00:00.000Z', scale: 'grade', created: '1' },
    ]);
    apiMock.getJournalMarks.mockResolvedValue([{ id: 'm1', col: 'c1', student: 's1', value: '5', comment: '' }]);
    renderScreen();
    await screen.findByText('Алексеева Мария');
    fireEvent.click(screen.getByRole('button', { name: 'Какую колонку добавить' }));
    fireEvent.click(await screen.findByText('Аттестация — средний за период (четверть, год)'));
    expect(await screen.findByDisplayValue('I четверть')).toBeInTheDocument();
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Создать и выставить \(1\)/ })); });
    await waitFor(() => expect(apiMock.createJournalColumn).toHaveBeenCalled());
    expect(apiMock.createJournalColumn.mock.calls[0][0]).toMatchObject({
      group: 'g1', title: 'I четверть', scale: 'grade', no_avg: true, category: 'Аттестация',
      period: expect.stringMatching(/^2026-09-01\.\.\d{4}-\d\d-\d\d$/),
    });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledWith(
      { colId: 'c9', studentId: 's1', value: '5', comment: '' }, null,
    ));
  });
});

// ── Сохранность отметок (v3.9.646) ──────────────────────────────────────────

describe('ClassJournal — отметки не теряются', () => {
  const at = (container, r, c) => container.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
  const type = async (container, r, c, value) => {
    fireEvent.mouseDown(at(container, r, c));
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: value[0] });
    const input = at(container, r, c).querySelector('input');
    fireEvent.change(input, { target: { value } });
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  };
  const paste = (container, text) => act(async () => {
    fireEvent.paste(container.querySelector('.cj-scroll'), { clipboardData: { getData: () => text } });
  });
  const open = async () => {
    const view = renderScreen();
    await screen.findByText('Борисов Илья');
    return view.container;
  };

  it('не записалось — отметка помечена, «Повторить» дописывает', async () => {
    const container = await open();
    apiMock.saveJournalMark.mockRejectedValueOnce(new Error('сеть'));
    await type(container, 1, 0, '15');
    expect(await screen.findByText('Не сохранилось на сервере, отметок: 1')).toBeInTheDocument();
    expect(at(container, 1, 0).textContent).toBe('15');
    expect(at(container, 1, 0).className).toMatch(/is-unsaved/);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    await waitFor(() => expect(screen.queryByText(/Не сохранилось на сервере/)).toBeNull());
    expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(2);
    expect(at(container, 1, 0).className).not.toMatch(/is-unsaved/);
    expect(at(container, 1, 0).textContent).toBe('15');
  });

  it('связь вернулась — дописывается само; «Вернуть как на сервере» убирает набранное', async () => {
    const container = await open();
    apiMock.saveJournalMark.mockRejectedValueOnce(new Error('сеть'));
    await type(container, 1, 0, '15');
    await screen.findByText(/Не сохранилось на сервере/);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(screen.queryByText(/Не сохранилось на сервере/)).toBeNull());

    apiMock.saveJournalMark.mockRejectedValueOnce(new Error('сеть'));
    await type(container, 0, 0, '12');
    await screen.findByText(/Не сохранилось на сервере/);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Вернуть как на сервере' })); });
    await waitFor(() => expect(at(container, 0, 0).textContent).toBe('18'));
    expect(screen.queryByText(/Не сохранилось на сервере/)).toBeNull();
  });

  it('онлайн-работа не закрепилась — набранное ждёт «Повторить»', async () => {
    const container = await open();
    apiMock.createJournalColumn.mockRejectedValueOnce(new Error('сеть'));
    await type(container, 1, 1, '70');
    await screen.findByText('Не сохранилось на сервере, отметок: 1');
    expect(screen.getByText(/Борисов Илья, «Тест: степени»: 70/)).toBeInTheDocument();
    expect(apiMock.saveJournalMark).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    await waitFor(() => expect(screen.queryByText(/Не сохранилось на сервере/)).toBeNull());
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith({ colId: 'c9', studentId: 's2', value: '70', comment: '' }, null);
  });

  it('Ctrl+Z возвращает прежнюю отметку, в русской раскладке тоже', async () => {
    const container = await open();
    await type(container, 0, 0, '12');
    await waitFor(() => expect(at(container, 0, 0).textContent).toBe('12'));
    await act(async () => { fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: 'я', code: 'KeyZ', ctrlKey: true }); });
    await waitFor(() => expect(at(container, 0, 0).textContent).toBe('18'));
    expect(apiMock.saveJournalMark).toHaveBeenLastCalledWith({ colId: 'c1', studentId: 's1', value: '18', comment: '' }, 'new');
    expect(screen.getByRole('button', { name: 'Отменить последнюю правку' })).toBeDisabled();
  });

  it('вставка с пустой ячейкой спрашивает и по умолчанию не стирает', async () => {
    const container = await open();
    fireEvent.mouseDown(at(container, 0, 0));
    await paste(container, '\n17');
    await screen.findAllByText('Вставка сотрёт отметки: 1');
    expect(document.querySelectorAll('.ant-modal-confirm')).toHaveLength(1);
    expect(apiMock.saveJournalMark).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Оставить эти отметки' })); });
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(1));
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith({ colId: 'c1', studentId: 's2', value: '17', comment: '' }, null);
    expect(at(container, 0, 0).textContent).toBe('18');
  });

  it('журнал не загрузился — «Повторить»; часть данных — предупреждение', async () => {
    apiMock.getJournalMarks.mockRejectedValueOnce(new Error('сеть'));
    apiMock.getJournalLessons.mockRejectedValue(new Error('сеть'));
    renderScreen();
    await screen.findByText('Не удалось загрузить журнал');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    await screen.findByText('Борисов Илья');
    expect(screen.getByText('Загрузилось не всё: уроки')).toBeInTheDocument();
  });

  it('список классов не загрузился — это не «нет классов»', async () => {
    apiMock.getTeachingGroups.mockRejectedValueOnce(new Error('сеть'));
    renderScreen();
    await screen.findByText('Классы не загрузились');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    expect(await screen.findByText('Борисов Илья')).toBeInTheDocument();
  });

  it('«Ввод списком» закрыли клавишей Esc из поля — набранное записано', async () => {
    const onSave = vi.fn(() => null);
    const grid = buildGrid(students, cols, new Map(), new Map());
    const props = { colIndex: 0, rows: grid.rows, canEdit: true, onClose: vi.fn(), onSave };
    const { rerender } = render(<AntApp><JournalColumnEntry open column={cols[0]} {...props} /></AntApp>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Алексеева Мария' }), { target: { value: '9' } });
    rerender(<AntApp><JournalColumnEntry open={false} column={null} {...props} /></AntApp>);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(students[0], '9', '');
  });
});

// ── Удобство и карточка ученика (v3.9.647) ─────────────────────────────────

describe('JournalGrid — открытие и сортировка', () => {
  it('открывается на последних прошедших колонках, будущие остаются правее', () => {
    const day = (i) => `2026-09-${String(i + 1).padStart(2, '0')}`;
    const many = [
      ...Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, key: `m:x${i}`, scale: 'grade', title: `К${i}`, day: day(i) })),
      { id: 'f', key: 'm:f', scale: 'grade', title: 'Год', day: '2999-05-31' },
    ];
    const grid = buildGrid(students, many, indexMarks([]), new Map());
    const { region } = renderGrid({ rows: grid.rows, columns: many, colStats: grid.colStats, openKey: 'g1|all' });
    // 190 имён + 20 прошедших по 84 + 2 итога по 56; ширина окна в jsdom — 0.
    expect(region.scrollLeft).toBe(190 + 20 * 84 + 112);
  });

  it('заголовки «Ср.» и «Долги» сортируют, направление видно и слышно', () => {
    const onSort = vi.fn();
    const { container } = renderGrid({ sort: { by: 'debts', dir: 'desc' }, onSort });
    fireEvent.click(within(container.querySelector('thead')).getByRole('button', { name: 'Ср.' }));
    expect(onSort).toHaveBeenCalledWith('avg');
    expect(container.querySelector('th[aria-sort]')).toHaveTextContent('Долги');
    expect(container.querySelector('th[aria-sort]')).toHaveAttribute('aria-sort', 'descending');
  });
});

describe('ClassJournal — удобство и карточка ученика', () => {
  const names = (container) => [...container.querySelectorAll('.cj-table tbody .cj-name__link')].map((b) => b.textContent);
  const at = (container, r, c) => container.querySelector(`td[data-r="${r}"][data-c="${c}"]`);

  beforeEach(() => {
    apiMock.getJournalAttempts.mockResolvedValue([]);
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'c1', group: 'g1', owner: 't1', source: 'manual', title: 'Опрос', date: '2026-09-09 12:00:00.000Z', scale: 'grade', created: '1' },
      { id: 'c2', group: 'g1', owner: 't1', source: 'manual', title: 'Диктант', date: '2026-09-16 12:00:00.000Z', scale: 'grade', created: '2' },
    ]);
    apiMock.getJournalMarks.mockResolvedValue([
      { id: 'm1', col: 'c1', student: 's1', value: '3', comment: 'Путает знаки' },
      { id: 'm2', col: 'c1', student: 's2', value: '5', comment: '' },
      { id: 'm3', col: 'c2', student: 's2', value: 'н', comment: '' },
    ]);
  });

  it('сортировка по среднему; отметка попадает своему ученику, строки не переезжают', async () => {
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    expect(names(container)).toEqual(['Алексеева Мария', 'Борисов Илья']);
    fireEvent.click(screen.getByRole('button', { name: 'Ср.' }));
    expect(names(container)).toEqual(['Борисов Илья', 'Алексеева Мария']);

    // Борисов сверху: двойка роняет его средний ниже Алексеевой.
    fireEvent.mouseDown(at(container, 0, 0));
    fireEvent.keyDown(container.querySelector('.cj-scroll'), { key: '2' });
    await act(async () => { fireEvent.keyDown(at(container, 0, 0).querySelector('input'), { key: 'Enter' }); });
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith({ colId: 'c1', studentId: 's2', value: '2', comment: '' }, 'm2');
    expect(names(container)).toEqual(['Борисов Илья', 'Алексеева Мария']);

    fireEvent.click(screen.getByRole('button', { name: 'Ср.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ср.' }));
    expect(names(container)).toEqual(['Алексеева Мария', 'Борисов Илья']);
  });

  it('столбец в журнал не по алфавиту — сначала вопрос', async () => {
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    fireEvent.click(screen.getByRole('button', { name: 'Долги' }));
    const paste = () => {
      fireEvent.mouseDown(at(container, 0, 1));
      act(() => { fireEvent.paste(container.querySelector('.cj-scroll'), { clipboardData: { getData: () => '4\n5' } }); });
    };
    paste();
    const back = await screen.findByRole('button', { name: 'Не вставлять, вернуть алфавит' });
    expect(apiMock.saveJournalMark).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(back); });
    expect(names(container)).toEqual(['Алексеева Мария', 'Борисов Илья']);
    paste();
    await waitFor(() => expect(apiMock.saveJournalMark).toHaveBeenCalledTimes(2));
    expect(apiMock.saveJournalMark).toHaveBeenCalledWith({ colId: 'c2', studentId: 's1', value: '4', comment: '' }, null);
  });

  it('«Обновить» приносит новое, журнал при этом не пропадает', async () => {
    const { container } = renderScreen();
    await screen.findByText('Борисов Илья');
    apiMock.getJournalMarks.mockResolvedValue([{ id: 'm9', col: 'c2', student: 's1', value: '5', comment: '' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Обновить журнал' }));
    expect(container.querySelector('.cj-table')).not.toBeNull();
    await waitFor(() => expect(at(container, 0, 1)).toHaveTextContent('5'));
    expect(at(container, 0, 0)).toHaveTextContent('');
  });

  it('клик по долгам: карточка со списком, строка списка ведёт к клетке', async () => {
    const { container } = renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Борисов Илья, долгов: 1. Показать список' }));
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('За весь год')).toBeInTheDocument();
    const debts = within(card).getByRole('region', { name: 'Долги' });
    expect(within(debts).getAllByRole('listitem')).toHaveLength(1);
    expect(debts).toHaveTextContent('Диктант');
    expect(debts).toHaveTextContent('не писал');
    await act(async () => { fireEvent.click(within(debts).getByRole('button', { name: 'Диктант' })); });
    await waitFor(() => expect(at(container, 1, 1).className).toMatch(/is-sel/));
    // Клавиши сразу идут в сетку, а не в кнопку, с которой открыли карточку.
    expect(document.activeElement).toBe(container.querySelector('.cj-scroll'));
  });

  it('клик по имени остаётся в журнале; комментарий виден, правка отражается', async () => {
    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: 'Алексеева Мария' }));
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('Путает знаки')).toBeInTheDocument();
    expect(within(card).getByText('Долгов нет')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Страница ученика' })).toBeInTheDocument();
  });

  it('клетка в свёрнутом зачёте — блок раскрывается, сохранённая свёртка не меняется', async () => {
    localStorage.setItem('journal.collapsedBlocks', JSON.stringify(['z']));
    apiMock.getJournalBlocks.mockResolvedValue([{ id: 'z', group: 'g1', owner: 't1', kind: 'credit', title: 'Логарифмы', date_from: '2026-10-10' }]);
    apiMock.getJournalColumns.mockResolvedValue([
      { id: 'p1', group: 'g1', owner: 't1', source: 'manual', title: 'Билет', date: '2026-10-10', scale: 'grade', block: 'z', role: 'work', created: '1' },
      { id: 't', group: 'g1', owner: 't1', source: 'manual', title: 'Итог', date: '2026-10-10', scale: 'grade', block: 'z', role: 'total', created: '2' },
    ]);
    apiMock.getJournalMarks.mockResolvedValue([{ id: 'm1', col: 'p1', student: 's2', value: 'н', comment: '' }]);
    const { container } = renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: /Борисов Илья, долгов: 1/ }));
    expect(at(container, 0, 1)).toBeNull();
    const card = await screen.findByRole('dialog');
    await act(async () => { fireEvent.click(within(card).getByRole('button', { name: 'Зачёт «Логарифмы»' })); });
    await waitFor(() => expect(at(container, 1, 0)?.className).toMatch(/is-sel/));
    expect(at(container, 1, 1)).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('journal.collapsedBlocks'))).toEqual(['z']);
  });
});
