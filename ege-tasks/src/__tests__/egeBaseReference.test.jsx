import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from 'antd';
const reference = vi.hoisted(() => ({ egeBaseTopics: [{ id: 'topic', exam_type: 'ege_base', ege_number: 1 }], topics: [], subtopics: [], tags: [], years: [], sources: [], tasksSnapshot: [] }));
const api = vi.hoisted(() => ({ updateTask: vi.fn(), getTaskImageUrl: vi.fn(() => '/image.png'), createWork: vi.fn(), createEgeBaseWorkWithDrafts: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => reference }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => ({ canEdit: true }), useAuth: () => ({ canEdit: true }) }));
vi.mock('../hooks/useTaskStats', () => ({ useTaskStats: () => ({ statsByTask: {}, prior: 0 }) }));
vi.mock('../components/worksheet/EgeBaseStructureTable', () => ({ default: () => null }));
vi.mock('../components/worksheet/VariantRenderer', () => ({ default: ({ variant, onEditTask }) => <div>{variant.tasks.map(task => <div key={task.id}><span>{task.statement_md}</span><button onClick={() => onEditTask(task)}>Исправить условие</button></div>)}</div> }));
vi.mock('../components/TaskEditModal', () => ({ default: props => <div>{props.localOnly && <span>Локальное исправление</span>}<button onClick={() => props.onSave(props.task.id, { statement_md: 'Исправлено', answer: '7' })}>Применить исправление</button></div> }));
vi.mock('../components/worksheet/ParallelVariantsModal', () => ({ default: props => props.open ? <button onClick={() => props.onApply([{ number: 1, tasks: props.baseTasks }, { number: 2, tasks: [{ id: 'parallel', topic: 'topic', statement_md: 'Похожий вариант', answer: '8' }] }])}>Применить похожий</button> : null }));
vi.mock('../components/worksheet/AnswersPage', () => ({ default: () => null }));
vi.mock('../components/worksheet/KimAnswersSheet', () => ({ default: () => null }));
vi.mock('../components/TaskReplaceModal', () => ({ default: () => null }));
vi.mock('../components/TaskSelectModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/SaveWorkModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/LoadWorkModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/EgeBaseTaskGeneratorModal', () => ({ default: () => null }));
import EgeVariantGenerator from '../components/EgeVariantGenerator';


import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import EgeBaseReferencePages, { EGE_BASE_REFERENCE_PDF } from '../components/worksheet/EgeBaseReferencePages';
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });
const initial = [1, 2].map(number => ({ number, tasks: [{ id: 'bank' + number, topic: 'topic', statement_md: 'Задача ' + number, answer: '1' }] }));
function generator() { return render(<App><EgeVariantGenerator draftSession={{ title: 'Проверка', variants: initial }} /></App>); }
describe('справочные материалы базового ЕГЭ', () => {
  it('включает четыре страницы после каждого варианта и выключает их без изменения заданий', async () => {
    const { container } = generator();
    const toggle = await screen.findByRole('switch', { name: 'Справочные материалы к каждому варианту' });
    expect(toggle).not.toBeChecked();
    expect(container.querySelectorAll('.ege-base-reference-page')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Скачать справку PDF' })).toHaveAttribute('href', EGE_BASE_REFERENCE_PDF);
    fireEvent.click(toggle);
    expect(container.querySelectorAll('.ege-base-reference-page')).toHaveLength(8);
    expect(screen.getByRole('button', { name: /Печать \/ PDF со справкой/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^file-pdf PDF$/ })).not.toBeInTheDocument();
    for (const number of [1, 2]) {
      const section = screen.getByRole('region', { name: `Справочные материалы к варианту ${number}` });
      expect(section.querySelectorAll('img')).toHaveLength(4);
      expect(section.previousElementSibling).toHaveTextContent(`Задача ${number}`);
    }
    expect(localStorage.getItem('egeBase.includeReference')).toBe('true');
    expect(initial[0].tasks[0].statement_md).toBe('Задача 1');
    fireEvent.click(toggle);
    expect(container.querySelectorAll('.ege-base-reference-page')).toHaveLength(0);
  });
  it('восстанавливает выбор при повторном открытии генератора', async () => {
    localStorage.setItem('egeBase.includeReference', 'true');
    const { container } = generator();
    expect(await screen.findByRole('switch', { name: 'Справочные материалы к каждому варианту' })).toBeChecked();
    expect(container.querySelectorAll('.ege-base-reference-page')).toHaveLength(8);
  });
  it('сохраняет справку в КИМ, когда экран переключён на редактирование', () => {
    const { container } = render(<EgeBaseReferencePages variantNumber={7} kimStyle preview={false} />);
    expect(container.firstChild).toHaveClass('ege-base-reference--kim', 'ege-base-reference--print-only');
    expect(screen.getAllByRole('img')).toHaveLength(4);
    expect(screen.getAllByRole('img')[3]).toHaveAttribute('src', '/reference/ege-base/page-4.svg');
  });
  it('все четыре векторные страницы и PDF совпадают с проверенным комплектом', () => {
    const dir = resolve(__dirname, '../../public/reference/ege-base');
    const manifest = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'));
    const hash = file => createHash('sha256').update(readFileSync(dir + '/' + file)).digest('hex');
    expect(manifest.pages).toHaveLength(4);
    expect(hash('lemma-ege-base-reference.pdf')).toBe(manifest.pdfSha256);
    for (const page of manifest.pages) {
      expect(page.bodyPixelsEqual).toBe(true);
      expect(hash(page.file)).toBe(page.sha256);
      expect(readFileSync(dir + '/' + page.file, 'utf8')).toContain('<svg');
    }
  });
});
