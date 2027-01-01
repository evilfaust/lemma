import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import {
  render, screen, act, fireEvent, renderHook,
} from '@testing-library/react';
import { evaluateScene, DEFAULT_CAMERA } from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';
import { sideOfRoom } from '../utils/stereo/room';

// Второе окно учителя (вынос плоскости, развёртка) в эфире: camera.side.

const mockApi = vi.hoisted(() => ({
  findLiveStereoRoom: vi.fn(),
  getStereoRoom: vi.fn(),
  subscribeStereoRoom: vi.fn(),
  unsubscribeStereoRoom: vi.fn(),
  getStereoRooms: vi.fn(),
  updateStereoRoom: vi.fn(),
}));
vi.mock('../shared/services/pocketbase', () => ({ api: mockApi, default: {} }));

// eslint-disable-next-line import/first
import StudentStereoBoard from '../components/stereo/StudentStereoBoard';
// eslint-disable-next-line import/first
import StereoSectionView from '../components/stereo/StereoSectionView';
// eslint-disable-next-line import/first
import useStereoLive, { LEAD_MS } from '../hooks/useStereoLive';

const { scene } = parseStereoBlock('куб 4\nсечение A1BD');
const cut = `poly:${scene.ops[0].id}`;
const flat = (over = {}) => ({ type: 'flat', key: cut, whole: true, camera: { yaw: 0, pitch: 90, zoom: 1 }, ...over });
const net = (over = {}) => ({ type: 'net', kind: 'star', t: 1, picked: [], camera: null, ...over });
const room = (seq, { lead = true, side, ...over } = {}) => ({
  id: 'r1', code: '10a', live: true, updated: `2027-01-02 10:00:${String(seq).padStart(2, '0')}.000Z`,
  scene, camera: { yaw: 22, pitch: 22, zoom: 1, seq, lead, ...(side ? { side } : {}) }, ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  Object.values(mockApi).forEach((f) => f.mockReset());
});
afterEach(() => vi.useRealTimers());

describe('sideOfRoom', () => {
  it('окна нет, лишнее или битое — null', () => {
    [undefined, null, {}, { type: 'flat' }, { type: 'flat', key: 5 }, { type: 'x', key: 'poly:a' }]
      .forEach((side) => expect(sideOfRoom({ camera: { side } })).toBeNull());
    expect(sideOfRoom(null)).toBeNull();
  });
  it('значения приведены к допустимым', () => {
    expect(sideOfRoom({ camera: { side: net({ t: 7, picked: ['A#0', 'B#1', 'C#2'] }) } }))
      .toEqual(net({ picked: ['A#0', 'B#1'] }));
    expect(sideOfRoom({ camera: { side: flat({ whole: false }) } })).toEqual(flat({ whole: false }));
  });
});

describe('экран ученика', () => {
  let handler;
  const open = async (rec) => {
    mockApi.findLiveStereoRoom.mockResolvedValue(rec);
    mockApi.getStereoRoom.mockResolvedValue(rec);
    mockApi.subscribeStereoRoom.mockImplementation((id, cb) => { handler = cb; return Promise.resolve(); });
    mockApi.unsubscribeStereoRoom.mockResolvedValue();
    render(<StudentStereoBoard code="10a" />);
    await act(async () => {});
  };
  const send = (record) => act(async () => { handler({ action: 'update', record }); await vi.advanceTimersByTimeAsync(600); });
  const pane = () => screen.queryByRole('img', { name: 'Вынесенная плоскость в натуральной форме' });
  const netPane = () => screen.queryByRole('img', { name: 'Развёртка тела' });
  const controls = () => [...screen.queryAllByRole('button'), ...screen.queryAllByRole('combobox'), ...screen.queryAllByRole('slider')]
    .filter((el) => el.closest('.stereo-section-view'));

  it('учитель ведёт: вынос открывается, меняется и закрывается вместе с учителем', async () => {
    await open(room(1));
    expect(pane()).toBeNull();
    await send(room(2, { side: flat() }));
    expect(pane()).toBeTruthy();
    expect(screen.getByText('Сечение (A₁BD)')).toBeTruthy();
    expect(controls()).toHaveLength(0); // смотреть можно, трогать нечем
    const face = evaluateScene(scene).body.faces.find((f) => f.verts.join('') !== '' && f.n.z < -0.9);
    await send(room(3, { side: flat({ key: `face:${face.id}` }) }));
    expect(screen.getByText('Грань ABCD')).toBeTruthy();
    await send(room(4));
    expect(pane()).toBeNull();
  });

  it('развёртка и отрезок на ней; длину ученику не пишем', async () => {
    await open(room(1, { side: net({ t: 0 }) }));
    expect(netPane()).toBeTruthy();
    expect(controls()).toHaveLength(0);
    await send(room(2, { side: net({ picked: ['A#0', 'C#0'] }) }));
    expect(screen.getByText(/Путь AC по поверхности$/)).toBeTruthy();
  });

  it('учитель отпустил — окно остаётся, но уже своё', async () => {
    await open(room(1, { side: flat() }));
    await send(room(2, { lead: false, side: flat() }));
    expect(pane()).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Закрыть второе окно'));
    expect(pane()).toBeNull();
    fireEvent.click(screen.getByText('Как у учителя ✓'));
    expect(pane()).toBeTruthy();
  });

  it('плоскости на чертеже уже нет — окна нет', async () => {
    await open(room(1, { side: flat({ key: 'poly:нет' }) }));
    expect(pane()).toBeNull();
    expect(screen.getByText('Учитель показывает — смотрите')).toBeTruthy();
  });
});

describe('экран учителя', () => {
  it('StereoSectionView сообщает, что во втором окне', async () => {
    const onShare = vi.fn();
    const model = evaluateScene(scene);
    render(<StereoSectionView model={model} camera={DEFAULT_CAMERA} sideViews onShare={onShare} />);
    expect(onShare).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: 'Вынести плоскость' }));
    expect(onShare).toHaveBeenLastCalledWith(flat());
    fireEvent.click(screen.getByRole('button', { name: 'Развёртка' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(onShare).toHaveBeenLastCalledWith(net());
    fireEvent.click(screen.getByLabelText('Закрыть второе окно'));
    expect(onShare).toHaveBeenLastCalledWith(null);
  });

  it('хук: окно едет с ракурсом, пока учитель ведёт; не ведёт — не шлём', async () => {
    let current = room(1, { lead: false });
    const calls = [];
    mockApi.getStereoRooms.mockResolvedValue([current]);
    mockApi.updateStereoRoom.mockImplementation(async (id, patch) => { calls.push(patch); current = { ...current, ...patch }; return current; });
    const { result } = renderHook(() => useStereoLive({ scene }));
    await act(async () => {});
    calls.length = 0;
    act(() => result.current.streamSide(flat()));
    expect(calls).toHaveLength(0);
    await act(async () => { result.current.setLead(true, DEFAULT_CAMERA); });
    expect(calls.at(-1).camera).toMatchObject({ lead: true, side: flat() }); // открыто заранее
    const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(LEAD_MS + 5); });
    act(() => result.current.streamSide(net()));
    await tick();
    expect(calls.at(-1).camera).toMatchObject({ yaw: DEFAULT_CAMERA.yaw, lead: true, side: net() });
    act(() => result.current.streamSide(null));
    await tick();
    expect(calls.at(-1).camera.side).toBeUndefined();
    expect(calls.at(-1).camera.lead).toBe(true);
  });
});
