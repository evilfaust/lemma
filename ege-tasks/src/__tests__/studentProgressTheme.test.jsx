import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import StudentProgressPage from '../components/student/StudentProgressPage';

const api = vi.hoisted(() => ({
  getAuthStudent: vi.fn(() => ({ id: 'student' })),
  getAttemptsByStudentAllWithWorks: vi.fn(),
  getAttemptAnswers: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));

const css = readFileSync(resolve(__dirname, '../StudentApp.css'), 'utf8');
const luminance = color => {
  const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};
const contrast = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
};

afterEach(() => { cleanup(); localStorage.clear(); });

async function detail(dark, score = 1) {
  localStorage.clear();
  const attempt = {
    id: 'attempt', status: 'submitted', score, total: 2, created: '2026-11-25T07:00:00Z',
    expand: { session: { expand: { work: { title: 'Проверка векторов' } } } },
  };
  api.getAttemptsByStudentAllWithWorks.mockResolvedValue([attempt]);
  api.getAttemptAnswers.mockResolvedValue([true, false].map((correct, i) => ({
    id: `answer${i}`, task: `task${i}`, answer_raw: String(i), is_correct: correct,
    expand: { task: { id: `task${i}`, statement_md: `Задание ${i + 1}: $x^2$` } },
  })));
  const view = render(<>
    <style>{css}</style>
    <div className={`student-app${dark ? ' student-theme-dark' : ''}`}>
      <StudentProgressPage initialAttemptId="attempt" />
    </div>
  </>);
  await screen.findAllByText('Ваш ответ:', { exact: false });
  return view.container;
}

describe('цвета подробного просмотра ученической работы', () => {
  it('тёмная тема: заголовок, кнопка, сводка, условия и оба ответа читаются', async () => {
    const container = await detail(true);
    const style = selector => getComputedStyle(container.querySelector(selector));
    const rootBackground = 'rgb(13, 13, 26)';
    for (const selector of ['.sp-detail-title', '.sp-detail-meta']) {
      expect(contrast(style(selector).color, rootBackground), selector).toBeGreaterThanOrEqual(4.5);
    }
    expect(style('.sp-back-btn').backgroundColor).toBe('rgb(41, 41, 63)');
    expect(contrast(style('.sp-back-btn').color, style('.sp-back-btn').backgroundColor)).toBeGreaterThanOrEqual(4.5);
    for (const surface of ['.sp-detail-summary', '.sp-answer-item']) {
      expect(style(surface).backgroundColor).toBe('rgb(26, 26, 46)');
    }
    for (const selector of ['.sp-answer-statement', '.sp-detail-summary-item--correct', '.sp-detail-summary-item--wrong']) {
      expect(contrast(style(selector).color, style('.sp-answer-item').backgroundColor), selector).toBeGreaterThanOrEqual(4.5);
    }
    for (const status of ['correct', 'wrong']) {
      for (const selector of [`.sp-answer-badge--${status}`, `.sp-answer-user-answer--${status}`]) {
        expect(contrast(style(selector).color, style(selector).backgroundColor), selector).toBeGreaterThanOrEqual(4.5);
      }
      expect(style(`.sp-answer-item--${status}`).borderLeftColor).not.toBe(style('.sp-answer-item').borderRightColor);
    }
    expect(container.querySelectorAll('.sp-answer-statement .katex')).toHaveLength(2);
  });

  it.each([0, 1, 2])('дробный балл не теряет контраст при результате %s/2', async score => {
    const container = await detail(true, score);
    for (const element of container.querySelectorAll('.sp-detail-score-pct, .sp-detail-score-raw')) {
      const style = getComputedStyle(element);
      expect(style.opacity).toBe('1');
      expect(contrast(style.color, 'rgb(13, 13, 26)')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('светлая тема сохраняет белые карточки и тёмное условие', async () => {
    const container = await detail(false);
    expect(getComputedStyle(container.querySelector('.sp-answer-item')).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(container.querySelector('.sp-detail-summary')).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(container.querySelector('.sp-answer-statement')).color).toBe('rgb(26, 26, 46)');
  });
});
