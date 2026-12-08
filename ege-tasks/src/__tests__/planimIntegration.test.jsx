import { useRef } from 'react';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, act } from '@testing-library/react';
import { App as AntApp, Form, Input } from 'antd';
import useFieldInserts from '../hooks/useFieldInserts';
import FieldInsertToolbar from '../components/shared/FieldInsertToolbar';
import MathRenderer from '../components/MathRenderer';
import PlanimLiveBlock from '../components/planim/PlanimLiveBlock';
import StudentPlanimManual from '../components/planim/StudentPlanimManual';
import { buildPlanimBlock, parsePlanimBlock, planimBlockMarkdown, planimDrawingSvg, planimSpecFromSvg } from '../utils/planim';

const SOURCE = 'прямоугольник ABCD 7 4\nO = (2; 2)\nокружность O 2\nсектор окр(O) 0 90\nдуга окр(O) 90 180\nX = (9; 5)\nскрыть X';
const SCENE = parsePlanimBlock(SOURCE).scene;

function TaskField({ initial, caret }) {
  const [form] = Form.useForm();
  const ref = useRef(null);
  const tools = useFieldInserts({ form, fields: { statement_md: { ref } } });
  const text = Form.useWatch('statement_md', form) || initial;
  return <>
    <Form form={form} initialValues={{ statement_md: initial }}>
      <Form.Item name="statement_md"><Input.TextArea ref={ref} aria-label="Условие задачи" /></Form.Item>
    </Form>
    <button onClick={() => tools.onCaret('statement_md')({ start: caret, end: caret })}>Поставить курсор</button>
    <FieldInsertToolbar tools={tools} field="statement_md" items={['planim']} />
    <output data-testid="saved-statement">{text}</output>
    {tools.modals}
  </>;
}

describe('планиметрия в задачах и ученическом приложении', () => {
  let restoreRect;
  beforeAll(() => {
    const old = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480, toJSON() {} });
    restoreRect = () => { Element.prototype.getBoundingClientRect = old; };
  });
  afterAll(() => restoreRect());
  beforeEach(() => localStorage.clear());

  it.each(['block', 'inline'])('редактор поля задачи открывает новую раскладку и сохраняет %s с дугами и связями размеров', async (format) => {
    const source = planimBlockMarkdown(SCENE, { format });
    const initial = `Начало условия.\n\n${source}\n\nКонец условия.`;
    render(<AntApp><TaskField initial={initial} caret={initial.indexOf('сектор')} /></AntApp>);
    fireEvent.click(screen.getByText('Поставить курсор'));
    fireEvent.click(screen.getByRole('button', { name: /Планиметрия/ }));
    const modal = await screen.findByRole('dialog');
    const editor = modal.querySelector('.planim-editor');
    expect([...editor.children].map((el) => el.className)).toEqual(['planim-rail', 'planim-main', 'planim-panel']);
    expect(editor.querySelector('.planim-main .stereo-editor__stage')).toBeTruthy();
    expect(within(modal).getByRole('complementary', { name: 'Свойства, объекты и шаги' })).toBeTruthy();
    expect(editor.querySelectorAll('.planim-canvas path[d*="A"]').length).toBeGreaterThanOrEqual(2);
    await act(async () => { fireEvent.click(within(modal).getByRole('button', { name: 'Обновить чертёж', exact: true })); });
    const saved = screen.getByTestId('saved-statement').textContent;
    expect(saved).toContain('Начало условия.'); expect(saved).toContain('Конец условия.');
    expect(saved).toContain('сектор'); expect(saved).toContain('planim-meta');
    expect((saved.match(format === 'block' ? /```planim/g : /`planim:/g) || [])).toHaveLength(1);
    expect(saved).toContain(format === 'block' ? '```planim' : '`planim:');
  });

  it('статичный рендерер задач и ответов ученика понимает новые команды', () => {
    const block = planimBlockMarkdown(SCENE, { format: 'block' });
    const inline = planimBlockMarkdown(SCENE, { format: 'inline' });
    const { container } = render(<MathRenderer text={`${block}\n\n${inline}`} />);
    expect(container.querySelectorAll('.planim-svg')).toHaveLength(2);
    expect(container.querySelectorAll('.stereo-svg-errors')).toHaveLength(0);
    expect(container.querySelectorAll('.planim-svg path[d*="A"]').length).toBeGreaterThanOrEqual(4);
  });

  it('живой ученический чертёж из SVG задачи показывает дуги и скрывает вспомогательные точки', () => {
    const spec = planimSpecFromSvg(planimDrawingSvg(SCENE));
    const { container } = render(<AntApp><PlanimLiveBlock spec={spec} /></AntApp>);
    const svg = container.querySelector('.planim-canvas svg');
    expect(svg.querySelectorAll('path[d*="A"]').length).toBeGreaterThanOrEqual(2);
    expect([...svg.querySelectorAll('text')].some((el) => el.textContent === 'X')).toBe(false);
    expect(container.querySelector('[opacity="0.3"]')).toBeNull();
    expect(screen.queryByText('Применить свойства')).toBeNull();
  });

  it('пособие ученика листает новые шаги и также скрывает вспомогательные точки', () => {
    const { container } = render(<StudentPlanimManual rec={{ title: 'Дуги', kind: 'planim', scene: SCENE }} />);
    const next = screen.getByRole('button', { name: 'Следующий шаг' });
    for (let i = 0; i < SCENE.ops.length; i++) if (!next.disabled) fireEvent.click(next);
    expect(next.disabled).toBe(true);
    const svg = container.querySelector('.planim-canvas svg');
    expect(svg.querySelectorAll('path[d*="A"]').length).toBeGreaterThanOrEqual(2);
    expect([...svg.querySelectorAll('text')].some((el) => el.textContent === 'X')).toBe(false);
    expect(container.querySelector('[opacity="0.3"]')).toBeNull();
    const restored = parsePlanimBlock(buildPlanimBlock(SCENE).text);
    expect(restored.errors).toEqual([]);
    expect(restored.scene.ops.find((o) => o.figure)).toBeTruthy();
  });
});
