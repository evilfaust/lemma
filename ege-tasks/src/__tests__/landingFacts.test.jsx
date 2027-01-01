import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import LandingPageV2 from '../landing/LandingPageV2';
import HowItWorksPage from '../landing/HowItWorksPage';
import { TRAINERS } from '../utils/lab/trainers';
import { EGE_BASE_EXAM, TASK_GENERATORS } from '../utils/taskGeneratorCatalog';

// Лендинг правят редко, поэтому числа на нём устаревают молча. Те, что можно
// посчитать по коду, сверяются здесь; размер банка — руками, по базе.
describe('лендинг: числа совпадают с приложением', () => {
  beforeAll(() => {
    vi.stubGlobal('IntersectionObserver', class {
      observe() {} unobserve() {} disconnect() {}
    });
  });

  const textOf = (node) => render(node).container.textContent;

  it('главная', () => {
    const text = textOf(<LandingPageV2 />);
    const covered = EGE_BASE_EXAM.tasks.filter(t => t.entries.length).length;
    expect(text).toContain(`${TRAINERS.length} тренажёров к ЕГЭ`);
    expect(text).toContain(`${covered} из ${EGE_BASE_EXAM.tasks.length} номера`);
    expect(Object.keys(TASK_GENERATORS).length).toBeGreaterThanOrEqual(45);
  });

  it('«Как работает приложение»', () => {
    const text = textOf(<HowItWorksPage />);
    const covered = EGE_BASE_EXAM.tasks.filter(t => t.entries.length).length;
    expect(text).toContain(`${TRAINERS.length} тренажёров по шагам`);
    expect(text).toContain(`База ЕГЭ по номерам: ${covered} из ${EGE_BASE_EXAM.tasks.length}`);
  });
});
