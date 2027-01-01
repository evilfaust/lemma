import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import MathRenderer from '../components/MathRenderer';

// Ответ Гермеса: чужие адреса не должны ни загружаться сами, ни открываться щелчком,
// а черновик работы — выниматься из текста. Сам путь ответа — pocketbase/tests/hermes-chat.integration.mjs.
const { safeText, parseReply, chatTitle } = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/hermes_chat_text.js');

describe('обезвреживание ответа', () => {
  it.each([
    ['картинка', '![x](https://evil.test/?d=1)'],
    ['картинка без протокола', '![x](//evil.test/?d=1)'],
    ['картинка по сноске', '![x][1]\n\n[1]: https://evil.test/?d=1'],
    ['картинка с переносом в подписи', '![x\ny](https://evil.test/?d=1)'],
    ['много восклицательных знаков', '!!![x](//evil.test/?d=1)'],
    ['ссылка', '[отчёт](https://evil.test/?d=1)'],
    ['ссылка в угловых скобках', '[отчёт](<https://evil.test/?d=1>)'],
    ['голый адрес', 'https://evil.test/?d=1 и www.evil.test и <https://evil.test/a>'],
    ['похожий адрес', '[x](https://l.oipav.ru.evil.test/) https://l.oipav.ru@evil.test/'],
    ['чужой протокол', '[x](javascript:alert(1))'],
    ['картинка в формуле', '$\\includegraphics{//evil.test/a.png}$'],
    ['имя команды из двух кусков', '$\\inclu\\urldegraphics{//evil.test/a.png}$'],
    ['фон в формуле', '$\\htmlStyle{background:url(//evil.test/a)}{x}$'],
    ['ссылка в формуле', '$\\href{//evil.test/a}{x}$'],
    ['HTML', '<img src="//evil.test/a.png"><a href="//evil.test">x</a>'],
  ])('%s', (name, source) => {
    const { container } = render(<MathRenderer text={safeText(source)} />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    const links = [...container.querySelectorAll('a[href]:not([href^="mailto:"])')]
      .map((a) => new URL(a.getAttribute('href'), 'https://l.oipav.ru/app/hermes').host);
    expect(links.filter((host) => !/^(l|student|task-ege)\.oipav\.ru$/.test(host))).toEqual([]);
    expect(container.querySelector('[style*="url("]')).toBeNull();
  });

  it('ссылки Lemma, формулы и обычный текст остаются', () => {
    const text = 'Работа [Логарифмы](https://l.oipav.ru/app/works/w1/edit): $\\log_2 8 = 3$, итог $[0; 1]$. Отлично!';
    expect(safeText(text)).toBe(text);
  });
});

describe('черновик работы', () => {
  it('вынимает блок, варианты и поля; повторы кодов убирает', () => {
    const { text, drafts } = parseReply('Собрал.\r\n\r\n```работа\nназвание: Степени: повторение\nкласс: 11\nуровень: База\nвариант: б16-001, Б16-002, Б16-001\nвариант 2: В7.15-003\nкомментарий: лишнее\n```\n\nГотово.');
    expect(text).toBe('Собрал.\n\nГотово.');
    expect(drafts).toEqual([{ title: 'Степени: повторение', grade: 11, level: 'base', variants: [['Б16-001', 'Б16-002'], ['В7.15-003']] }]);
  });
  it('блок без задач — не черновик, обычный код не трогает', () => {
    expect(parseReply('```работа\nназвание: Пусто\n```').drafts).toEqual([]);
    expect(parseReply('```plot\ny = x\n```').text).toBe('```plot\ny = x\n```');
  });
});

it('название переписки — начало вопроса', () => {
  expect(chatTitle(' Собери\nработу ')).toBe('Собери работу');
  expect(chatTitle('слово '.repeat(30))).toMatch(/^.{1,59}…$/);
});
