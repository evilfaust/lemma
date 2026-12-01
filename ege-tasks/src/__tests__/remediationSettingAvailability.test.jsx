import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { App } from 'antd';
import RemediationSetting from '../components/worksheet/RemediationSetting';
const api = vi.hoisted(() => ({ updateSession: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
afterEach(cleanup);
const session = { id: 's1', work: 'w1', allow_remediation: true, is_open: true };
describe('учитель: доступность разрешённой РНО', () => {
  it.each([
    [{ is_open: false }, 'Приём ответов закрыт.'],
    [{ results_hidden: true }, 'Результаты скрыты от учеников.'],
    [{ strict_deadline: true, deadline: '2020-01-01' }, 'Истёк строгий срок сдачи.'],
  ])('показывает причину без изменения настройки: %j', (extra, reason) => {
    render(<App><RemediationSetting sessions={[{ ...session, ...extra }]} /></App>);
    expect(screen.getByRole('status')).toHaveTextContent(reason);
    expect(screen.getByRole('switch')).toBeChecked();
    expect(api.updateSession).not.toHaveBeenCalled();
  });
  it('не показывает предупреждение при доступной РНО или обычном истёкшем сроке', () => {
    render(<App><RemediationSetting sessions={[{ ...session, deadline: '2020-01-01' }]} /></App>);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
