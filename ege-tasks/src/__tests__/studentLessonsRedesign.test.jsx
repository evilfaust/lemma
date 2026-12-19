import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ConfigProvider, theme } from 'antd';
import { groupLessonHomework, groupLessonItems, lessonPresentationRows, visibleLessonRows } from '../utils/studentLessonPresentation';
import StudentLessonHomework, { StudentLessonItems } from '../components/student/StudentLessonHomework';

const api = vi.hoisted(() => ({ getMyLessons: vi.fn(), getStudentLessonAttempts: vi.fn(), getLessonClassmates: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api, default: {} }));
import StudentCoursePortal from '../components/student/StudentCoursePortal';

const lesson = (id, extra = {}) => ({ id, group: 'g1', owner: 't1', title: id, date_plan: '2026-11-16T12:00:00', items: [], ...extra });
const entry = (title, from = lesson('source'), due = lesson('target')) => ({ item: { kind: 'work', title }, from, due });
const seven = () => [...Array.from({ length: 6 }, (_, i) => entry(`11 БАЗА · №1 Четырёхугольники · 0${i + 1}. Задание ${i + 1}`)), entry('Устный счёт. Логарифмы')];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T13:00:00'));
  localStorage.clear();
  api.getStudentLessonAttempts.mockReset().mockResolvedValue([]);
  api.getLessonClassmates.mockReset().mockResolvedValue({ attendance_started: false, students: [] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('представление домашних заданий', () => {
  it('разделяет два урока одного дня, группы и задания без назначенной даты', () => {
    const a = lesson('morning'), b = lesson('evening', { date_plan: '2026-11-16T16:00:00' });
    const feed = [entry('A', a, a), entry('B', a, b), entry('C', lesson('another', { group: 'g2' }), b),
      entry('D', a, null), entry('E', lesson('other', { group: 'g2' }), null), entry('F', a, a)];
    expect(groupLessonHomework(feed).map(g => g.entries.map(e => e.item.title))).toEqual([['A', 'F'], ['B'], ['C'], ['D'], ['E']]);
  });

  it('сокращает только повторяющийся точный контекст; сохраняет все исходные названия', () => {
    const entries = seven();
    const rows = lessonPresentationRows(entries);
    expect(rows[0].title).toBe('01. Задание 1');
    expect(rows[0].context).toBe('11 БАЗА · №1 Четырёхугольники');
    expect(rows[6].title).toBe(entries[6].item.title);
    expect(entries[0].item.title).toContain('11 БАЗА');
    expect(lessonPresentationRows([entries[0], entry('11 ПРОФИЛЬ · №1 Четырёхугольники · 02. Другая')]).every(r => !r.context)).toBe(true);
    expect(visibleLessonRows(rows, false).map(r => r.index)).toEqual([0, 1, 6]);
    expect(visibleLessonRows(rows, true)).toHaveLength(7);
  });

  it('раскрывает семь заданий, показывает отдельный устный счёт и позволяет свернуть обратно', () => {
    render(<StudentLessonItems entries={seven()} renderItem={(e, title) => <span title={e.item.title}>{title}</span>} />);
    expect(screen.getByText('Устный счёт. Логарифмы')).toBeVisible();
    expect(screen.queryByText('03. Задание 3')).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: /Ещё заданий: 4/ });
    fireEvent.click(more);
    expect(screen.getByText('03. Задание 3')).toBeVisible();
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTitle(seven()[0].item.title)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Свернуть подборку/ }));
    expect(screen.queryByText('03. Задание 3')).not.toBeInTheDocument();
  });

  it('не теряет контекст при чередовании подборок и сохраняет раскрытие при сворачивании всего ДЗ', () => {
    const feed = seven();
    feed.splice(1, 0, entry('Отдельный материал'));
    render(<StudentLessonHomework feed={feed} groupsById={new Map([['g1', { name: '11 БАЗА' }]])}
      renderItem={(e, title) => <span>{title}</span>} />);
    fireEvent.click(screen.getByRole('button', { name: /Ещё заданий/ }));
    expect(screen.getAllByText('11 БАЗА · №1 Четырёхугольники')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть домашнее задание' }));
    expect(screen.getByText('06. Задание 6')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Развернуть домашнее задание' }));
    expect(screen.getByText('06. Задание 6')).toBeVisible();
    expect(screen.getByRole('button', { name: /Свернуть подборку/ })).toHaveAttribute('aria-expanded', 'true');
  });
});

const openPortal = async (lessons, groups = [{ id: 'g1', name: '10 ПРОФИЛЬ', kind: 'class' }], options = {}) => {
  api.getMyLessons.mockResolvedValue({ groups, lessons });
  render(<ConfigProvider theme={{ algorithm: options.dark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
    <StudentCoursePortal student={{ id: 'student' }} {...options} />
  </ConfigProvider>);
  await screen.findByRole('heading', { name: 'Уроки' });
};
const work = (id, title) => ({ kind: 'work', title, session_id: id });
const attempt = (id, session, extra = {}) => ({ id, session, status: 'submitted', score: 3, total: 5,
  created: '2026-11-16T11:00:00Z', expand: { session: { is_open: true } }, ...extra });

describe('уроки: реальные типы сценариев', () => {
  it('два урока в один день: сохраняет время, онлайн-выдачу, условия и файл', async () => {
    await openPortal([
      lesson('Геометрия утром', { items: [work('oral', 'Устный счёт'), { kind: 'show', title: 'Куб', work_id: 'cube', geometry: true }] }),
      lesson('Геометрия вечером', { date_plan: '2026-11-16T16:00:00', items: [
        { kind: 'show', title: 'Призмы', work_id: 'prism' }, { kind: 'file', title: 'Конспект', file_url: 'https://example.test/file.pdf' }] }),
    ]);
    const morning = screen.getByText('Геометрия утром').closest('.sc-card');
    const evening = screen.getByText('Геометрия вечером').closest('.sc-card');
    expect(within(morning).getByText('12:00')).toBeVisible();
    expect(within(evening).getByText('16:00')).toBeVisible();
    expect(within(morning).getByRole('link', { name: /Устный счёт.*Решать/ })).toHaveAttribute('href', '/student/oral');
    expect(within(morning).getByRole('link', { name: /Куб.*Условия · решать в тетради.*Открыть/ })).toHaveAttribute('href', '/student/w/cube');
    expect(within(evening).getByRole('link', { name: /Призмы.*Открыть/ })).toHaveAttribute('href', '/student/r/prism');
    expect(within(evening).getByRole('link', { name: /Конспект.*Файл к уроку.*Открыть/ })).toHaveAttribute('target', '_blank');
  });

  it('письменная работа с баллом и файл без выдуманного статуса выполнения', async () => {
    const onOpenAttempt = vi.fn();
    api.getStudentLessonAttempts.mockResolvedValue([attempt('paper-result', 'closed', { expand: { session: { work: 'paper-work' } } })]);
    await openPortal([lesson('Письменный тест', { items: [
      { kind: 'paper', work_id: 'paper-work', title: 'Тест 10' }, { kind: 'file', title: 'Условия', file_url: 'https://example.test/task.pdf' },
    ] })], undefined, { onOpenAttempt });
    const result = await screen.findByRole('button', { name: /Тест 10.*3 из 5.*Подробнее/ });
    expect(within(result).queryByText('Решать')).not.toBeInTheDocument();
    fireEvent.click(result); expect(onOpenAttempt).toHaveBeenCalledWith('paper-result', '/student/closed');
    const file = screen.getByRole('link', { name: /Условия.*Файл к уроку.*Открыть/ });
    expect(file.querySelector('.sc-item-status')).toBeNull();
  });

  it('сохраняет продолжение, закрытые результаты и оба вида пересдачи', async () => {
    api.getStudentLessonAttempts.mockResolvedValue([
      attempt('started', 'start', { status: 'started' }),
      attempt('hidden', 'hidden', { expand: { session: { results_hidden: true } } }),
      attempt('issued-old', 'issued'), attempt('issued-new', 'issued', { status: 'started', created: '2026-11-16T12:00:00Z' }),
      attempt('more-old', 'more', { expand: { session: { is_open: true, max_attempts: 2 } } }),
    ]);
    const focus = lesson('Работы', { items: [work('start', 'Начатая'), work('hidden', 'Закрытая'), work('issued', 'Выданная'), work('more', 'Повторная')] });
    await openPortal([focus]);
    expect(await screen.findByRole('link', { name: /Начатая.*Продолжить/ })).toHaveAttribute('href', '/student/start');
    const hidden = screen.getByText('Закрытая').closest('.sc-item');
    expect(within(hidden).getByText('Сдано · результатов пока нет')).toBeVisible();
    expect(hidden.querySelector('.sc-score')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ещё заданий: 1/ }));
    expect(screen.getByRole('link', { name: /Выданная.*Начать попытку/ })).toHaveAttribute('href', '/student/issued');
    expect(screen.getByRole('link', { name: /Повторная.*Пересдать/ })).toHaveAttribute('href', '/student/more');
  });

  it('раскрывает большой урок при переходе с главной и различает две группы', async () => {
    const target = lesson('Нужный урок', { items: Array.from({ length: 7 }, (_, i) => work(`s${i}`, `Работа ${i}`)) });
    await openPortal([target, lesson('Второй класс', { group: 'g2', date_plan: '2026-11-16T16:00:00' })],
      [{ id: 'g1', name: '11 БАЗА', kind: 'class' }, { id: 'g2', name: '10 ПРОФИЛЬ', kind: 'class' }], { initialLesson: target });
    const card = screen.getByText('Нужный урок').closest('.sc-card');
    expect(card).toHaveFocus();
    // Нужный урок раскрыт сразу: все семь работ видны без «Ещё заданий».
    expect(within(card).queryByRole('button', { name: /Ещё заданий/ })).toBeNull();
    expect(within(card).getByText('11 БАЗА')).toBeVisible();
    expect(screen.getByText('Второй класс').closest('.sc-card')).toHaveTextContent('10 ПРОФИЛЬ');
    expect(within(card).getByRole('link', { name: /Работа 6.*Решать/ })).toHaveAttribute('href', '/student/s6');
  });

  it('отмена обозначена текстом и символом, пустой день не теряет навигацию', async () => {
    await openPortal([lesson('Отменённая геометрия', { status: 'cancelled' })]);
    expect(screen.getByText('Урок отменён')).toBeVisible();
    expect(screen.getByText('Отменён')).toBeVisible();
    expect(screen.queryByText('Материалы появятся позже')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/понедельник, 16 ноября: уроков нет, отменено: 1/)).toHaveTextContent('×');
    fireEvent.click(screen.getByLabelText(/вторник, 17 ноября/));
    expect(screen.getByText('В этот день уроков нет')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Следующая неделя' })).toBeEnabled();
  });

  it('сохраняет комнату курса и доску; цвета — переменные страницы', async () => {
    await openPortal([lesson('Урок курса')], [{ id: 'g1', name: 'Курс', kind: 'course', conference_url: 'https://example.test/room', board_url: 'https://example.test/board' }], { dark: true });
    expect(screen.getByRole('link', { name: /Комната курса/ })).toHaveAttribute('href', 'https://example.test/room');
    expect(screen.getByRole('link', { name: /Доска/ })).toHaveAttribute('href', 'https://example.test/board');
    // v3.9.569: тёмная тема — через .student-theme-dark и переменные .sl-page, без токенов Ant inline.
    const portal = screen.getByRole('heading', { name: 'Уроки' }).closest('.sc-portal');
    expect(portal).toHaveClass('sl-page');
    expect(portal.style.getPropertyValue('--sl-surface')).toBe('');
  });
});

describe('карточка урока: классное и домашнее раздельно (v3.9.569)', () => {
  it('раскладывает пункты по времени: к этому уроку, на уроке, к следующему, результаты', () => {
    const l = lesson('Пара', { items: [
      { kind: 'work', title: 'Классная', role: 'class' },
      { kind: 'work', title: 'Домашняя к следующему', role: 'homework', due: 'next' },
      { kind: 'work', title: 'Домашняя к этому', role: 'homework', due: 'lesson' },
      { kind: 'paper', title: 'Бумажная', role: 'class' },
      { kind: 'file', title: 'Конспект' },
    ] });
    const incoming = [{ item: { kind: 'work', title: 'С прошлого урока', role: 'homework', due: 'next' }, from: lesson('Раньше') }];
    expect(groupLessonItems(l, incoming).map(g => [g.key, g.entries.map(e => e.item.title)])).toEqual([
      ['due', ['С прошлого урока', 'Домашняя к этому']],
      ['class', ['Классная', 'Конспект']],
      ['next', ['Домашняя к следующему']],
      ['results', ['Бумажная']],
    ]);
  });

  it('пара с десятком заданий: группы подписаны, пометок «по желанию» нет нигде', async () => {
    const items = [
      ...Array.from({ length: 6 }, (_, i) => ({ ...work(`c${i}`, `Классная ${i}`), role: 'class' })),
      { ...work('opt', 'Дополнительная'), role: 'class', required: false },
      { kind: 'file', title: 'Конспект', file_url: 'https://example.test/c.pdf', role: 'class', required: false },
      { ...work('h1', 'Домашняя 1'), role: 'homework', due: 'next' },
      { ...work('h2', 'Домашняя 2'), role: 'homework', due: 'next' },
    ];
    await openPortal([lesson('Большая пара', { items }), lesson('Следующая', { date_plan: '2026-11-18T12:00:00' })]);
    const card = screen.getByText('Большая пара').closest('.sc-card');
    const classGroup = within(card).getByRole('region', { name: 'На уроке' });
    const hwGroup = within(card).getByRole('region', { name: /ДЗ к следующему уроку · 18 нояб/ });
    expect(classGroup).toHaveClass('sl-group--class');
    expect(hwGroup).toHaveClass('sl-group--hw');
    expect(within(hwGroup).getByRole('link', { name: /Домашняя 1.*Решать/ })).toBeVisible();
    expect(within(classGroup).queryByText('Домашняя 1')).toBeNull();
    fireEvent.click(within(classGroup).getByRole('button', { name: /Ещё заданий: 5/ }));
    // Решение 16.12.2026: «по желанию» для ученика = «можно не делать» — не показываем.
    expect(within(classGroup).getByRole('link', { name: /Дополнительная.*Решать/ })).toBeVisible();
    expect(card).not.toHaveTextContent(/по желанию|необязательн/i);
    expect(card.querySelector('details')).toBeNull();
  });
});
