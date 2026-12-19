import { fireEvent, render, screen } from '@testing-library/react';
import { Menu } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import TaskGeneratorCatalog from '../components/TaskGeneratorCatalog';
import { useAuth } from '../contexts/AuthContext';
import { buildTaskGeneratorMenu } from '../utils/taskGeneratorCatalog';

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
