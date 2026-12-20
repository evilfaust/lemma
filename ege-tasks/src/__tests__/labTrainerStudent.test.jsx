import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import StudentTrainerLab from '../components/lab/trainer/StudentTrainerLab';
import StudentTrainersFeed from '../components/lab/trainer/StudentTrainersFeed';
import { emptyProgress } from '../utils/lab/trainerGame';
import { api } from '../shared/services/pocketbase';

vi.mock('../shared/services/pocketbase', () => ({ api: { getMyLabTrainer: vi.fn(), getMyLabTrainers: vi.fn(), saveLabTrainerTask: vi.fn(), restartLabTrainerLevel: vi.fn() } }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
vi.mock('../student/pwa/InstallApp', () => ({ CabinetLink: () => <a href="/student/">Главная</a> }));

beforeEach(() => { vi.clearAllMocks(); });

describe('тренажёр у ученика', () => {
  it('закрыт, пока учитель не включил его классу', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: false, progress: null });
    render(<StudentTrainerLab trainer="interval" />);
    expect(await screen.findByText('Тренажёр пока закрыт')).toBeInTheDocument();
    expect(api.getMyLabTrainer).toHaveBeenCalledWith('interval');
    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute('href', '/student/');
  });
  it('показывает уровни с прогрессом и открывает задание', async () => {
    const progress = { ...emptyProgress(), best: { 1: { stars: 3, score: 600, passes: 1 } }, run: { 2: { taskNo: 2, score: 210, lvErr: 1, streak: 0 } } };
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress });
    render(<StudentTrainerLab trainer="interval" />);
    expect(await screen.findByRole('heading', { name: 'Метод интервалов' })).toBeInTheDocument();
    expect(screen.getByText('Продолжить: задание 3 из 5 · 210 очк.')).toBeInTheDocument();
    expect(screen.getByText('Рекорд: 600 очк.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Нестрогие знаки').closest('button'));
    expect(await screen.findByText('Уровень 2 · Нестрогие знаки')).toBeInTheDocument();
    expect(screen.getByText('Задание 3 из 5 · рейтинг 600')).toBeInTheDocument();
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
    // Неверная проверка без расстановки — подсказка, жизнь не теряется
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Отметь на прямой все корни');
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
  });
  it('решённое задание уходит на сервер с номером и ошибками', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    api.saveLabTrainerTask.mockImplementation(async (trainer, payload) => ({ progress: { ...emptyProgress(), run: { 1: { taskNo: 1, score: 100, lvErr: 0, streak: 1 } } }, outcome: { points: 100, streak: 1, failed: false, levelDone: null }, payload }));
    render(<StudentTrainerLab trainer="interval" />);
    fireEvent.click((await screen.findByText('Два множителя')).closest('button'));
    // Уровень 1: расставить корни по порядку и поставить знаки.
    const tray = () => screen.queryAllByRole('button').filter(b => b.className.includes('ivt-chip'));
    const values = tray().map(b => [b, parseFloat(b.getAttribute('aria-label').replace('минус ', '-'))]).sort((a, b) => a[1] - b[1]);
    for (const [b] of values) fireEvent.click(b);
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Порядок верный');
    // Знаки: перебор, пока шаг не примется (каждая ошибка — жизнь).
    const gaps = screen.getAllByRole('button', { name: /Знак на промежутке/ });
    gaps.forEach(g => fireEvent.click(g));
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    for (let i = 0; i < 3 && !screen.queryByRole('button', { name: /Следующее задание|Сохраняю|Дальше/ }); i++) {
      // ошибка — пробуем дальше с показом
      fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    }
    const nextBtn = screen.queryByRole('button', { name: 'Дальше' });
    if (nextBtn) fireEvent.click(nextBtn);
    await waitFor(() => expect(api.saveLabTrainerTask).toHaveBeenCalledOnce());
    const [key, sent] = api.saveLabTrainerTask.mock.calls[0];
    expect(key).toBe('interval');
    expect(sent).toMatchObject({ level: 1, taskNo: 0, steps: ['order', 'signs'] });
    expect(typeof sent.tex).toBe('string');
    expect(await screen.findByRole('button', { name: 'Следующее задание' })).toBeEnabled();
  });
});

describe('тренажёр «Исследование функции» у ученика', () => {
  it('открывает задание: условие, варианты производной, проверка без выбора — подсказка', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="extremum" />);
    expect(await screen.findByRole('heading', { name: 'Исследование функции' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Производная').closest('button'));
    expect(await screen.findByText('Уровень 3 · Производная')).toBeInTheDocument();
    const options = screen.getAllByRole('radio');
    expect(options.length).toBeGreaterThanOrEqual(3);
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Выбери производную');
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
  });
  it('первый уровень: производная и нули даны, ученик ставит знаки', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="extremum" />);
    fireEvent.click((await screen.findByText('Знаки производной')).closest('button'));
    expect(await screen.findByText('Нули производной:')).toBeInTheDocument();
    expect(screen.getAllByText('дано')).toHaveLength(2);
    const gaps = screen.getAllByRole('button', { name: /Знак производной на промежутке/ });
    expect(gaps.length).toBeGreaterThanOrEqual(3);
  });
});

describe('тренажёр «Числа и неравенства» у ученика', () => {
  it('первый уровень: строка задания, отрезки на прямой с номерами, таблица ответа', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="base18" />);
    expect(await screen.findByRole('heading', { name: 'Числа и неравенства' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Корни и дроби').closest('button'));
    expect(await screen.findByText('Уровень 1 · Корни и дроби')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Ответ' })).toBeInTheDocument();
    const segs = screen.getAllByRole('button', { name: /^Отрезок от/ });
    expect(segs.length).toBeGreaterThanOrEqual(4);
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Нажми на отрезок');
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
  });
  it('неравенства: промежутки и точки на прямой — кнопки', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="base18" />);
    fireEvent.click((await screen.findByText('Линейные и квадратные')).closest('button'));
    expect(await screen.findByText('Уровень 6 · Линейные и квадратные')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Промежуток/ }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('button', { name: /^Точка .*выколота$/ }).length).toBeGreaterThanOrEqual(1);
  });
});

describe('карточка в кабинете', () => {
  it('нет блока, пока ни один тренажёр не включён', async () => {
    api.getMyLabTrainers.mockResolvedValueOnce({ trainers: { interval: { enabled: false, progress: null }, extremum: { enabled: false, progress: null } } });
    const onPresence = vi.fn();
    const { container } = render(<StudentTrainersFeed studentId="s1" onPresence={onPresence} />);
    await waitFor(() => expect(onPresence).toHaveBeenCalledWith(false));
    expect(container).toBeEmptyDOMElement();
  });
  it('один включённый тренажёр — карточка с текущим уровнем', async () => {
    api.getMyLabTrainers.mockResolvedValueOnce({ trainers: { interval: { enabled: true, progress: { ...emptyProgress(), tasks: 3, run: { 4: { taskNo: 1 } } } } } });
    const onPresence = vi.fn();
    render(<StudentTrainersFeed studentId="s1" onPresence={onPresence} />);
    const section = await screen.findByRole('region', { name: 'Тренажёр' });
    expect(within(section).getByText('Метод интервалов')).toBeInTheDocument();
    expect(within(section).getByText('Уровень 4: задание 2 из 5')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Продолжить: Метод интервалов' })).toHaveAttribute('href', '/student/lab/interval');
    expect(onPresence).toHaveBeenCalledWith(true);
  });
  it('два тренажёра — общий блок «Тренажёры»', async () => {
    api.getMyLabTrainers.mockResolvedValueOnce({ trainers: {
      interval: { enabled: true, progress: { ...emptyProgress(), tasks: 5, best: { 1: { stars: 3 } } } },
      extremum: { enabled: true, progress: emptyProgress() },
    } });
    render(<StudentTrainersFeed studentId="s1" />);
    const section = await screen.findByRole('region', { name: 'Тренажёры' });
    expect(within(section).getByText('Пройдено уровней: 1 из 10 · ★ 3')).toBeInTheDocument();
    expect(within(section).getByText('9 уровней по 5 заданий')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Начать: Исследование функции' })).toHaveAttribute('href', '/student/lab/extremum');
  });
  it('без хука на сервере (404) кабинет работает как раньше', async () => {
    api.getMyLabTrainers.mockRejectedValueOnce(Object.assign(new Error('nf'), { status: 404 }));
    const { container } = render(<StudentTrainersFeed studentId="s1" />);
    await waitFor(() => expect(api.getMyLabTrainers).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('«Числа и неравенства»: экран задания с m и n', () => {
  it('на прямой — отметки m и n (не кнопки) и отрезки с номерами правого столбца', async () => {
    const { default: mod } = await import('../components/lab/base18/base18Module');
    const { buildMatchTask } = await import('../utils/base18Tasks');
    const { newRound } = await import('../utils/lab/base18Game');
    const task = buildMatchTask('mnseg');
    const { container } = render(<mod.Board s={newRound(task, 5)} dispatch={() => {}} />);
    expect([...container.querySelectorAll('span.b18-mark')].map(e => e.textContent).join(' ')).toMatch(/m.*n/);
    expect(container.querySelectorAll('button.b18-mark')).toHaveLength(0);
    expect([...container.querySelectorAll('.b18-seg-no')].map(e => e.textContent).sort()).toEqual(['1', '2', '3', '4']);
    const pts = newRound(buildMatchTask('mnline'), 5);
    const again = render(<mod.Board s={{ ...pts, si: 1 }} dispatch={() => {}} />);
    expect(again.container.querySelectorAll('button.b18-mark')).toHaveLength(4);
  });
});

describe('тренажёр «Отбор корней на окружности» у ученика', () => {
  it('первый уровень: серии, отрезок, окружность с 24 точками, дуга уже отмечена', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    const { container } = render(<StudentTrainerLab trainer="roots" />);
    expect(await screen.findByRole('heading', { name: 'Отбор корней на окружности' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Серии α + 2πn').closest('button'));
    expect(await screen.findByText('Уровень 1 · Серии α + 2πn')).toBeInTheDocument();
    expect(screen.getByText(/Отберите корни, принадлежащие отрезку/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Точка / })).toHaveLength(24);
    expect(container.querySelector('.rc-arc')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Нажимай на точки окружности');
  });
  it('шаг «Корни»: варианты с оборотами у каждой точки', async () => {
    const { default: mod } = await import('../components/lab/roots/rootsModule');
    const { generateTask } = await import('../utils/lab/rootsTrainer');
    const { newRound } = await import('../utils/lab/rootsGame');
    const task = generateTask(4);
    const s = { ...newRound(task, 4), si: 3 };
    render(<mod.Board s={s} dispatch={() => {}} />);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(task.roots.length);
    expect(screen.getAllByRole('radio').length).toBeGreaterThanOrEqual(3 * task.roots.length);
  });
});

describe('тренажёр «Логарифм числа» у ученика', () => {
  it('уровень «Основание — степень»: выбор числа t, подсказка, проверка без выбора', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="lognum" />);
    expect(await screen.findByRole('heading', { name: 'Логарифм числа' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Основание — степень').closest('button'));
    expect(await screen.findByText('Уровень 4 · Основание — степень')).toBeInTheDocument();
    expect(screen.getByText('Вычисли:')).toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Число t' })).getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByRole('note')).toHaveTextContent('и основание, и аргумент');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Выбери число');
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
  });
  it('шаги с показателем: подсказки, клавиатура, найденное сверху', async () => {
    const { default: mod } = await import('../components/lab/lognum/lognumModule');
    const { generateTask } = await import('../utils/lab/lognumTrainer');
    const { newRound } = await import('../utils/lab/lognumGame');
    const one = newRound(generateTask(1, { taskNo: 0 }), 1);
    const r1 = render(<mod.Board s={one} dispatch={() => {}} />);
    expect(r1.getByRole('note')).toHaveTextContent('показатель степени, в которую возводят');
    expect(r1.getByRole('button', { name: 'Стереть' })).toBeInTheDocument();
    r1.unmount();
    const four = newRound(generateTask(4, { taskNo: 0 }), 4);
    const r2 = render(<mod.Board s={{ ...four, si: 2 }} dispatch={() => {}} />);
    expect(r2.getByRole('note')).toHaveTextContent('Корень — дробный показатель');
    expect(r2.container.querySelectorAll('.lgn-fact')).toHaveLength(2); // t и основание
    r2.unmount();
    const r3 = render(<mod.Board s={{ ...four, si: 3 }} dispatch={() => {}} />);
    expect(r3.getByRole('note')).toHaveTextContent('Показатель аргумента делим на показатель основания');
    r3.unmount();
    const eight = newRound(generateTask(8, { taskNo: 0 }), 8);
    const r4 = render(<mod.Board s={eight} dispatch={() => {}} />);
    expect(r4.container.querySelectorAll('.lgn-fact')).toHaveLength(0);
    expect(r4.getByRole('note')).toHaveTextContent('в уме');
  });
});

describe('тренажёр «Свойства логарифмов» у ученика', () => {
  it('уровень 1: варианты продолжения, подсказка, проверка без выбора', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="logprop" />);
    expect(await screen.findByRole('heading', { name: 'Свойства логарифмов' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Сумма логарифмов').closest('button'));
    expect(await screen.findByText('Уровень 1 · Сумма логарифмов')).toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Варианты продолжения' })).getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('note')).toHaveTextContent('аргументы умножаются');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Выбери верное продолжение');
  });
  it('шаги: цепочка над вариантами, ответ с клавиатуры, «Найди ошибку»', async () => {
    const { default: mod } = await import('../components/lab/logprop/logpropModule');
    const { generateTask } = await import('../utils/lab/logpropTrainer');
    const { newRound } = await import('../utils/lab/logpropGame');
    const coef = newRound(generateTask(3, { taskNo: 0 }), 3);
    const r1 = render(<mod.Board s={{ ...coef, si: 1 }} dispatch={() => {}} />);
    expect(r1.container.querySelectorAll('.lgp-chain li')).toHaveLength(2);
    expect(r1.getByRole('note')).toHaveTextContent('аргументы умножаются');
    r1.unmount();
    const r2 = render(<mod.Board s={{ ...coef, si: 2 }} dispatch={() => {}} />);
    expect(r2.getByRole('button', { name: 'Стереть' })).toBeInTheDocument();
    r2.unmount();
    const ident = newRound(generateTask(6, { taskNo: 1 }), 6);
    const r3 = render(<mod.Board s={{ ...ident, si: ident.steps.length - 1 }} dispatch={() => {}} />);
    expect(r3.getByRole('note')).toHaveTextContent('Основное тождество');
    r3.unmount();
    const spot = newRound(generateTask(9), 9);
    const r4 = render(<mod.Board s={spot} dispatch={() => {}} />);
    expect(within(r4.getByRole('radiogroup', { name: 'Равенства' })).getAllByRole('radio')).toHaveLength(4);
    r4.unmount();
    const r5 = render(<mod.Board s={{ ...spot, si: 1 }} dispatch={() => {}} />);
    expect(r5.container.querySelector('.lgp-line.is-wrong')).not.toBeNull();
    expect(within(r5.getByRole('radiogroup', { name: 'Варианты продолжения' })).getAllByRole('radio')).toHaveLength(3);
  });
});

describe('тренажёр «Логарифмические уравнения» у ученика', () => {
  it('уровень «Сумма логарифмов»: ОДЗ из вариантов, подсказка, проверка без выбора', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="logeq" />);
    expect(await screen.findByRole('heading', { name: 'Логарифмические уравнения' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Сумма логарифмов').closest('button'));
    expect(await screen.findByText('Уровень 5 · Сумма логарифмов')).toBeInTheDocument();
    expect(screen.getByText('Решите уравнение.')).toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Варианты ОДЗ' })).getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('note')).toHaveTextContent('аргументы положительны');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Выбери ОДЗ');
  });
  it('корни с клавиатуры и «Корней нет», отбор «подходит / посторонний», факты сверху', async () => {
    const { default: mod } = await import('../components/lab/logeq/logeqModule');
    const { generateTask } = await import('../utils/lab/logeqTrainer');
    const { newRound } = await import('../utils/lab/stageGame');
    const s = newRound(generateTask(5, { taskNo: 0 }), 5);
    const r1 = render(<mod.Board s={{ ...s, si: 2 }} dispatch={() => {}} />);
    expect(r1.getByRole('button', { name: 'Корней нет' })).toBeInTheDocument();
    expect(r1.getByRole('button', { name: 'Добавить корень' })).toBeInTheDocument();
    expect(r1.container.querySelectorAll('.stg-fact')).toHaveLength(2);
    r1.unmount();
    const r2 = render(<mod.Board s={{ ...s, si: 3 }} dispatch={() => {}} />);
    expect(r2.getAllByRole('button', { name: /подходит$/ })).toHaveLength(2);
    expect(r2.getAllByRole('button', { name: /посторонний$/ })).toHaveLength(2);
    expect(r2.getByRole('note')).toHaveTextContent('посторонний');
  });
});

describe('тренажёр «Логарифмические неравенства» у ученика', () => {
  it('уровень «Основание меньше 1»: ОДЗ, затем знак — два варианта и подсказка', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="logineq" />);
    expect(await screen.findByRole('heading', { name: 'Логарифмические неравенства' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Основание меньше 1').closest('button'));
    expect(await screen.findByText('Уровень 2 · Основание меньше 1')).toBeInTheDocument();
    expect(screen.getByText('Решите неравенство.')).toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: 'Варианты ОДЗ' })).getAllByRole('radio')).toHaveLength(3);
    const { default: mod } = await import('../components/lab/logineq/logineqModule');
    const { generateTask } = await import('../utils/lab/logineqTrainer');
    const { newRound } = await import('../utils/lab/stageGame');
    const s = newRound(generateTask(2, { taskNo: 0 }), 2);
    const r = render(<mod.Board s={{ ...s, si: 1 }} dispatch={() => {}} />);
    expect(within(r.getByRole('radiogroup', { name: 'Знак неравенства' })).getAllByRole('radio')).toHaveLength(2);
    expect(within(r.container).getByRole('note')).toHaveTextContent('меньше 1');
  });
});

describe('тренажёр «Логарифмические уравнения: №13 а» у ученика', () => {
  it('замена: варианты уравнения относительно t; корни x — с подсказкой x = aᵗ', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="logeq13" />);
    expect(await screen.findByRole('heading', { name: 'Логарифмические уравнения: №13 а' })).toBeInTheDocument();
    const { default: mod } = await import('../components/lab/logeq13/logeq13Module');
    const { generateTask } = await import('../utils/lab/logeq13Trainer');
    const { newRound } = await import('../utils/lab/stageGame');
    const s = newRound(generateTask(2, { taskNo: 0 }), 2);
    const r1 = render(<mod.Board s={{ ...s, si: 1 }} dispatch={() => {}} />);
    expect(within(r1.container).getAllByRole('radio')).toHaveLength(3);
    expect(within(r1.container).getByRole('note')).toHaveTextContent('квадрат логарифма');
    r1.unmount();
    const r2 = render(<mod.Board s={{ ...s, si: 3 }} dispatch={() => {}} />);
    expect(within(r2.container).getByRole('note')).toHaveTextContent('Из каждого значения');
    expect(within(r2.container).getByRole('button', { name: 'Добавить корень' })).toBeInTheDocument();
  });
});

describe('тренажёр «Логарифмические неравенства: №15» у ученика', () => {
  it('рационализация: варианты и подсказка про (h − 1)(f − g)', async () => {
    api.getMyLabTrainer.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    render(<StudentTrainerLab trainer="logineq15" />);
    expect(await screen.findByRole('heading', { name: 'Логарифмические неравенства: №15' })).toBeInTheDocument();
    const { default: mod } = await import('../components/lab/logineq15/logineq15Module');
    const { generateTask } = await import('../utils/lab/logineq15Trainer');
    const { newRound } = await import('../utils/lab/stageGame');
    const s = newRound(generateTask(4, { taskNo: 0 }), 4);
    const r = render(<mod.Board s={{ ...s, si: 1 }} dispatch={() => {}} />);
    expect(within(r.container).getAllByRole('radio').length).toBeGreaterThanOrEqual(2);
    expect(within(r.container).getByRole('note')).toHaveTextContent('Метод рационализации');
    expect(r.container.querySelectorAll('.stg-fact')).toHaveLength(1);
  });
});

describe('«Метод интервалов»: пометка корня чётной кратности', () => {
  it('на шаге «Кратность» под точкой ставится «!», подсказка и легенда — про «!»', async () => {
    const { default: mod } = await import('../components/lab/interval/intervalModule');
    const { generateTask } = await import('../utils/lab/intervalTrainer');
    const { newRound, roundReducer } = await import('../utils/lab/intervalGame');
    let task;
    for (let i = 0; i < 50 && !task; i++) { const t = generateTask(4, { taskNo: i % 5 }); if (t.points.some(p => p.even)) task = t; }
    const s0 = newRound(task, 4);
    const at = s0.steps.indexOf('mult');
    expect(at).toBeGreaterThanOrEqual(0);
    const i = task.points.findIndex(p => p.even);
    const s = roundReducer({ ...s0, si: at }, { type: 'cup', i });
    const { container } = render(<mod.Board s={s} dispatch={() => {}} />);
    expect(screen.getByText(/Знак «!»/)).toBeInTheDocument();
    expect(container.querySelectorAll('.ivt-even')).toHaveLength(1);
    expect(container.querySelector('.ivt-even').textContent).toBe('!');
    expect(screen.getAllByRole('button', { name: /^Знак «!» под точкой/ })).toHaveLength(task.K);
    expect(container.textContent).not.toMatch(/чашеч/i);
    // После шага — легенда под прямой
    const after = render(<mod.Board s={{ ...s, si: at + 1 }} dispatch={() => {}} />);
    expect(after.container.querySelector('.ivt-legend').textContent).toContain('«!» под точкой — корень чётной кратности');
  });
});

describe('блоки-подсказки шагов во всех тренажёрах', () => {
  it('«Исследование функции»: знаки, экстремумы, точка на отрезке', async () => {
    const { default: mod } = await import('../components/lab/extremum/extremumModule');
    const { generateTask } = await import('../utils/lab/extremumTrainer');
    const { newRound } = await import('../utils/lab/extremumGame');
    const point = newRound(generateTask(1, { taskNo: 0 }), 1);
    const at = (s, key) => ({ ...s, si: s.steps.indexOf(key) });
    const r1 = render(<mod.Board s={at(point, 'signs')} dispatch={() => {}} />);
    expect(r1.getByRole('note')).toHaveTextContent('возрастает');
    r1.unmount();
    const r2 = render(<mod.Board s={at(point, 'extrema')} dispatch={() => {}} />);
    expect(r2.getByRole('note')).toHaveTextContent('Максимум — знак f′ меняется с «+» на «−»');
    r2.unmount();
    const seg = newRound(generateTask(4, { taskNo: 0 }), 4);
    const r3 = render(<mod.Board s={at(seg, 'pick')} dispatch={() => {}} />);
    expect(r3.getByRole('note')).toHaveTextContent('на конце отрезка');
    r3.unmount();
    const r4 = render(<mod.Board s={{ ...at(point, 'extrema'), done: true }} dispatch={() => {}} />);
    expect(r4.queryByRole('note')).toBeNull();
  });
  it('«Отбор корней»: дуга отрезка; «Числа и неравенства»: закрашенные точки', async () => {
    const roots = await import('../components/lab/roots/rootsModule');
    const { generateTask } = await import('../utils/lab/rootsTrainer');
    const rg = await import('../utils/lab/rootsGame');
    const s = rg.newRound(generateTask(2), 2);
    const r1 = render(<roots.default.Board s={{ ...s, si: s.steps.indexOf('arc') }} dispatch={() => {}} />);
    expect(r1.getByRole('note')).toHaveTextContent('против часовой стрелки');
    r1.unmount();
    const b18 = await import('../components/lab/base18/base18Module');
    const { buildMatchTask } = await import('../utils/base18Tasks');
    const bg = await import('../utils/lab/base18Game');
    let st;
    for (let i = 0; i < 40 && !st; i++) {
      const x = bg.newRound(buildMatchTask('ineq'), 8);
      if (x.steps.includes('shade') && x.task.items[x.row]?.crit) st = { ...x, si: x.steps.indexOf('shade') };
    }
    expect(st).toBeTruthy();
    const r2 = render(<b18.default.Board s={st} dispatch={() => {}} />);
    expect(r2.getByRole('note')).toHaveTextContent('Закрашенная точка входит в решение');
  });
});
