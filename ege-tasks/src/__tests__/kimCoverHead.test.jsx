import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { KimVariantPrint } from '../components/EgeVariantGenerator';
import { KimProfileVariantPrint } from '../components/EgeProfileKimPrint';
import { KimOgeVariantPrint } from '../components/OgeKimPrint';
import useKimCoverHead from '../hooks/useKimCoverHead';
import { KimCoverTitleField } from '../components/worksheet/KimCoverHeading';
import KimAnswersSheet from '../components/worksheet/KimAnswersSheet';

const VARIANT = { number: 1, tasks: [{ id: 'one', statement_md: 'Найдите $x$.' }] };
const META = { classNum: '11', displayDate: '5 декабря 2026 года', brand: '© Лемма' };

function Covers({ Print = KimProfileVariantPrint, exam = 'profile', workId = 'work1', meta = META, preview = true, tasks = VARIANT.tasks }) {
  const head = useKimCoverHead(exam, workId);
  return (
    <>
      <KimCoverTitleField head={head} />
      <button onClick={() => head.copyCoverToWork('saved')}>Скопировать в сохранённую работу</button>
      {[1, 2].map(number => (
        <section key={number} data-testid={`variant-${number}`}>
          <Print variant={{ ...VARIANT, number, tasks }} kimMeta={{ ...meta, ...head }} preview={preview} />
          <KimAnswersSheet variants={[{ ...VARIANT, number, tasks }]} kimMeta={{ ...meta, ...head }} preview={preview} />
        </section>
      ))}
    </>
  );
}

const section = number => screen.getByTestId(`variant-${number}`);
const titleText = number => section(number).querySelector('.kim-cover-title')?.textContent;
const headers = number => [...section(number).querySelectorAll('.kim-page-header > span:first-child')].map(el => el.textContent);
function start(label, number = 1) {
  fireEvent.click(within(section(number)).getByRole('button', { name: label }));
  return within(section(number)).getByRole('textbox', { name: label });
}
function commit(label, value, number = 1) {
  const input = start(label, number);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

beforeEach(() => localStorage.clear());

describe('КИМ: правка титула на листе', () => {
  it.each([
    ['base', KimVariantPrint, '(базовый уровень)'],
    ['profile', KimProfileVariantPrint, '(профильный уровень)'],
    ['oge', KimOgeVariantPrint, '(основной государственный экзамен)'],
  ])('%s: все пять строк правятся, текст попадает в обычную печатную разметку', (exam, Print, level) => {
    const view = render(<Covers Print={Print} exam={exam} />);
    expect(section(1).querySelector('.kim-cover-level')).toHaveTextContent(level);
    commit('Изменить заголовок', 'Контрольная работа');
    commit('Изменить класс', '10 «А» класс');
    commit('Изменить дату', '12 декабря');
    commit('Изменить вариант', 'Вариант А');
    commit('Изменить уровень', 'Повторение');
    expect(titleText(2)).toBe('Контрольная работа');
    expect(section(2).querySelector('.kim-cover-variant')).toHaveTextContent('Вариант 2');
    expect(headers(1).every(text => text.includes('10 «А» класс. Вариант А'))).toBe(true);
    expect(headers(2).every(text => text.includes('10 «А» класс. Вариант 2'))).toBe(true);
    if (exam !== 'base') expect(headers(1).every(text => text.includes('Повторение'))).toBe(true);
    expect(section(1).querySelector('.kas-meta')).toHaveTextContent('10 «А» класс');
    expect(section(1).querySelector('.kas-variant-no')).toHaveTextContent('Вариант А');
    expect(section(2).querySelector('.kas-variant-no')).toHaveTextContent('Вариант 2');

    view.rerender(<Covers Print={Print} exam={exam} preview={false} />);
    expect(titleText(1)).toBe('Контрольная работа');
    expect(section(1).querySelector('.kim-cover-class')).toHaveTextContent('10 «А» класс');
    expect(section(1).querySelector('.kim-cover-date')).toHaveTextContent('12 декабря');
    expect(section(1).querySelector('.kim-cover-variant')).toHaveTextContent('Вариант А');
    expect(section(1).querySelector('.kim-cover-level')).toHaveTextContent('Повторение');
    expect(section(1).querySelector('.kim-cover-head-tools')).toBeNull();
    expect(section(1).querySelector('.tdfp-edit')).toBeNull();
    expect(headers(1).every(text => text.includes('10 «А» класс. Вариант А'))).toBe(true);
  });

  it.each([
    ['base', KimVariantPrint, 'Математика'],
    ['profile', KimProfileVariantPrint, 'Математика. Профильный уровень'],
    ['oge', KimOgeVariantPrint, 'Математика. ОГЭ'],
  ])('%s: все колонтитулы следуют за титулом, скрытием, восстановлением и сбросом', (exam, Print, prefix) => {
    const tasks = Array.from({ length: 24 }, (_, i) => ({ id: `page-task-${i}`, statement_md: 'Найдите значение выражения.' }));
    const view = render(<Covers Print={Print} exam={exam} tasks={tasks} />);
    expect(headers(1).length).toBeGreaterThan(1);
    commit('Изменить класс', '13 класс');
    commit('Изменить вариант', 'Вариант 3');
    expect(headers(1)).toEqual(Array(headers(1).length).fill(`${prefix}. 13 класс. Вариант 3`));
    expect(headers(2)).toEqual(Array(headers(2).length).fill(`${prefix}. 13 класс. Вариант 2`));
    commit('Изменить класс', '');
    commit('Изменить вариант', '');
    expect(headers(1)).toEqual(Array(headers(1).length).fill(prefix));
    expect(section(1).querySelector('.kas-variant-no')).toBeNull();
    expect(section(1).querySelector('.kas-meta')).not.toHaveTextContent('11 класс');
    fireEvent.click(within(section(1)).getByRole('button', { name: 'класс', exact: true }));
    expect(headers(1)).toEqual(Array(headers(1).length).fill(`${prefix}. 11 класс`));
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Сбросить титул' }));
    view.rerender(<Covers Print={Print} exam={exam} tasks={tasks} preview={false} />);
    expect(headers(1)).toEqual(Array(headers(1).length).fill(`${prefix}. 11 класс. Вариант 1`));
    expect(section(1).querySelector('.kas-variant-no')).toHaveTextContent('Вариант 1');
  });

  it('заголовок синхронизирован с полем настроек в обе стороны', () => {
    render(<Covers />);
    commit('Изменить заголовок', 'Моя контрольная');
    const input = screen.getByRole('textbox', { name: 'Заголовок титульной страницы' });
    expect(input).toHaveValue('Моя контрольная');
    fireEvent.change(input, { target: { value: 'Моя ' } });
    expect(input).toHaveValue('Моя ');
    fireEvent.change(input, { target: { value: 'Моя проверочная' } });
    expect(titleText(1)).toBe('Моя проверочная');
    expect(titleText(2)).toBe('Моя проверочная');
  });

  it('клавиатура открывает правку, Esc отменяет, уход фокуса сохраняет', () => {
    render(<Covers />);
    const button = within(section(1)).getByRole('button', { name: 'Изменить заголовок' });
    fireEvent.keyDown(button, { key: ' ' });
    let input = within(section(1)).getByRole('textbox', { name: 'Изменить заголовок' });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: 'Отменённая правка' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(titleText(1)).toBe('Тренировочная работа по МАТЕМАТИКЕ');
    expect(localStorage.getItem('kim.coverHead.profile.work1')).toBeNull();
    input = start('Изменить заголовок');
    fireEvent.change(input, { target: { value: '  Проверочная работа  ' } });
    fireEvent.blur(input);
    expect(titleText(1)).toBe('Проверочная работа');
  });

  it('пустые строки скрываются, восстанавливаются и сбрасываются без потери другого варианта', () => {
    render(<Covers />);
    commit('Изменить вариант', 'Вариант Б', 2);
    commit('Изменить заголовок', '');
    expect(section(1).querySelector('.kim-cover-title')).toBeNull();
    expect(section(2).querySelector('.kim-cover-title')).toBeNull();
    fireEvent.click(within(section(1)).getByRole('button', { name: 'заголовок', exact: true }));
    expect(titleText(1)).toBe('Тренировочная работа по МАТЕМАТИКЕ');
    commit('Изменить дату', '');
    commit('Изменить вариант', 'Вариант А');
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Сбросить титул' }));
    expect(section(1).querySelector('.kim-cover-date')).toHaveTextContent(META.displayDate);
    expect(section(1).querySelector('.kim-cover-variant')).toHaveTextContent('Вариант 1');
    expect(section(2).querySelector('.kim-cover-variant')).toHaveTextContent('Вариант Б');
  });

  it('правки переживают перезагрузку и изолированы по работе и экзамену', () => {
    const view = render(<Covers />);
    commit('Изменить заголовок', 'Моя работа');
    view.unmount();
    const reloaded = render(<Covers />);
    expect(titleText(1)).toBe('Моя работа');
    reloaded.rerender(<Covers workId="other" />);
    expect(titleText(1)).toBe('Тренировочная работа по МАТЕМАТИКЕ');
    reloaded.rerender(<Covers exam="oge" />);
    expect(titleText(1)).toBe('Тренировочная работа по МАТЕМАТИКЕ');
    reloaded.rerender(<Covers />);
    expect(titleText(1)).toBe('Моя работа');
  });

  it('первое сохранение работы переносит тексты из черновика', () => {
    const view = render(<Covers workId={null} />);
    commit('Изменить заголовок', 'Сохранённая работа');
    fireEvent.click(screen.getByText('Скопировать в сохранённую работу'));
    view.rerender(<Covers workId="saved" />);
    expect(titleText(1)).toBe('Сохранённая работа');
  });

  it('после сброса класс и дата снова следуют за настройками страницы', () => {
    const view = render(<Covers />);
    commit('Изменить класс', 'Другой класс');
    fireEvent.click(within(section(1)).getByRole('button', { name: 'Сбросить титул' }));
    view.rerender(<Covers meta={{ ...META, classNum: '9', displayDate: 'Завтра' }} />);
    expect(section(1).querySelector('.kim-cover-class')).toHaveTextContent('9 класс');
    expect(section(1).querySelector('.kim-cover-date')).toHaveTextContent('Завтра');
  });

  it('повреждённое хранилище не мешает редактированию', () => {
    localStorage.setItem('kim.coverHead.profile.work1', '{');
    render(<Covers />);
    commit('Изменить заголовок', 'Новый текст');
    expect(titleText(1)).toBe('Новый текст');
  });

  it('при открытом поле печать получает текст без рамки ввода', () => {
    render(<Covers />);
    start('Изменить заголовок');
    expect(section(1).querySelector('.kim-cover-print-value')).toHaveTextContent('Тренировочная работа по МАТЕМАТИКЕ');
    const css = readFileSync(resolve(__dirname, '../components/worksheet/KimCoverHeading.css'), 'utf8');
    expect(css).toMatch(/@media print[\s\S]*\.tdfp-edit-input\s*\{ display: none !important;/);
    expect(css).toMatch(/\.kim-cover-print-value\s*\{ display: inline !important;/);
  });
});
