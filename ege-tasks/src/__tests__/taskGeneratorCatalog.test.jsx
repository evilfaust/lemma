import { fireEvent, render, screen, within } from '@testing-library/react';
import { Menu } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import TaskGeneratorCatalog from '../components/TaskGeneratorCatalog';
import { useAuth } from '../contexts/AuthContext';
import { buildTaskGeneratorMenu, EGE_BASE_EXAM } from '../utils/taskGeneratorCatalog';
import { EGE_BASE_GENERATORS } from '../utils/egeBaseGeneratedTasks';

vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }));

function mount(sections, search = '') {
  useAuth.mockReturnValue({ hasSection: (section) => sections.includes(section) });
  return render(
    <MemoryRouter initialEntries={[`/app/task-generators${search}`]}>
      <TaskGeneratorCatalog />
    </MemoryRouter>,
  );
}

describe('каталог генераторов задач', () => {
  it('открывает один маршрут тригонометрических неравенств из двух рубрик', () => {
    mount(['trig', 'equations'], '?topic=equations');
    fireEvent.click(screen.getByRole('tab', { name: 'Неравенства' }));
    const name = 'Тригонометрические неравенства';
    const href = screen.getByRole('link', { name }).getAttribute('href');
    expect(href).toBe('/app/trig/inequalities');

    fireEvent.click(screen.getByRole('link', { name: 'Тригонометрия', exact: true }));
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(href);
  });

  it('сохраняет права отдельных генераторов после переклассификации', () => {
    mount(['arith'], '?topic=equations&type=inequalities');
    expect(screen.getByRole('link', { name: 'Показательные и логарифмические уравнения' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Линейные уравнения' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Неравенства' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Данные и вероятность' })).toBeNull();

    expect(screen.getByRole('link', { name: 'Смешанная работа' }).getAttribute('href')).toBe('/app/arith/mixed');
    fireEvent.click(screen.getByRole('link', { name: 'Устный счёт' }));
    expect(screen.getByRole('link', { name: 'Арифметика' }).getAttribute('href')).toBe('/app/arith/oral-counting');
  });

  it('показывает экзаменационные типы при доступе к рабочим листам', () => {
    mount(['worksheets'], '?topic=data');
    expect(screen.getByRole('link', { name: 'Выбор по таблице, ЕГЭ база №6' }).getAttribute('href'))
      .toBe('/app/text-tasks/table-choice');
    expect(screen.queryByRole('link', { name: 'Чтение графиков и диаграмм' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Устный счёт' })).toBeNull();
  });
});

describe('каталог: ЕГЭ база по номерам', () => {
  const ALL = ['arith', 'equations', 'trig', 'functions', 'worksheets', 'geometry'];

  it('номер, который генерируется в полный вариант, есть в каталоге', () => {
    const covered = new Set(EGE_BASE_EXAM.tasks.filter(t => t.entries.length).map(t => t.number));
    const generated = [...new Set(EGE_BASE_GENERATORS.map(g => g.number))].sort((a, b) => a - b);
    expect(generated.filter(n => !covered.has(n))).toEqual([]);
    expect(EGE_BASE_EXAM.tasks.map(t => t.number)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
  });

  it('открывается первой: номера, генераторы и номера без генератора', () => {
    mount(ALL);
    expect(screen.getByText('ЕГЭ базового уровня: задания по номерам')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Задания ЕГЭ базового уровня' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(18);
    const row17 = rows.find(row => within(row).queryByText('Простейшие уравнения'));
    expect(within(row17).getAllByRole('link').map(a => a.getAttribute('href'))).toEqual([
      '/app/arith/log-exp', '/app/equations/irrational', '/app/equations/linear',
    ]);
    const row13 = rows.find(row => within(row).queryByText('Задачи по стереометрии'));
    expect(within(row13).getByRole('link').getAttribute('href')).toBe('/app/geometry/sections?exam=b13');
    expect(screen.getByText(/Пока без генератора: №8, №19, №21/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'полный вариант ЕГЭ базового уровня' }).getAttribute('href'))
      .toBe('/app/worksheets/ege-variant');
  });

  it('показывает только номера с доступными генераторами', () => {
    mount(['arith'], '?topic=ege-base');
    const rows = within(screen.getByRole('list', { name: 'Задания ЕГЭ базового уровня' })).getAllByRole('listitem');
    expect(rows.map(row => row.querySelector('.ege-base-task-number').textContent)).toEqual(['14', '16', '17']);
    expect(screen.queryByRole('link', { name: 'полный вариант ЕГЭ базового уровня' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Линейные уравнения' })).toBeNull();
  });
});

describe('дерево генераторов в боковом меню', () => {
  it('раскрывает ветку и отдаёт прежний адрес при выборе пункта', () => {
    const { items, links } = buildTaskGeneratorMenu(section => section === 'arith');
    const navigate = vi.fn();
    render(
      <Menu
        mode="inline"
        items={[{ key: 'task-generators', label: 'Генератор задач', children: items }]}
        onClick={({ key }) => navigate(links.get(key).path)}
      />,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Генератор задач' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Числа и выражения' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Обыкновенные дроби' }));
    expect(navigate).toHaveBeenCalledWith('/app/arith/fractions');
  });

  it('помещает уравнения и неравенства на один уровень с тригонометрией', () => {
    const { items, links } = buildTaskGeneratorMenu(section => ['trig', 'equations'].includes(section));
    expect(items.map(({ label }) => label)).toEqual(['Каталог', 'Уравнения', 'Неравенства', 'Тригонометрия']);
    const shortcuts = [...links.values()].filter(({ path }) => path === '/app/trig/inequalities');
    expect(shortcuts.map(({ parents }) => parents)).toEqual([
      ['task-generators', 'task-generators:inequalities'],
      ['task-generators', 'task-generators:trig'],
    ]);
    expect(new Set(shortcuts.map(({ key }) => key)).size).toBe(2);
  });

  it('сохраняет полное название в подсказке и показывает только доступные ветки', () => {
    const { items, links } = buildTaskGeneratorMenu(section => section === 'worksheets');
    expect(items.map(({ label }) => label)).toEqual(['Каталог', 'Неравенства', 'Прикладные задачи', 'Геометрия', 'Данные и вероятность']);
    expect(items[1].children[0]).toMatchObject({
      label: 'Неравенства и прямая · Б18',
      title: 'Неравенства и числа на прямой · ЕГЭ база №18',
    });
    expect(items[4].children[0]).toMatchObject({
      label: 'Выбор по таблице · Б6',
      title: 'Выбор по таблице · ЕГЭ база №6',
    });
    expect([...links.values()].map(({ path }) => path)).toEqual([
      '/app/task-generators', '/app/text-tasks/inequalities-match', '/app/text-tasks/everyday-math', '/app/text-tasks/units', '/app/text-tasks/formulas', '/app/text-tasks/percents', '/app/text-tasks/word-problems', '/app/text-tasks/grid-area', '/app/text-tasks/applied-geometry', '/app/text-tasks/planimetry', '/app/text-tasks/table-choice', '/app/text-tasks/probability',
    ]);
    expect(buildTaskGeneratorMenu(() => false).items).toEqual([]);
  });
});
