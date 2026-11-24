import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const mocks = vi.hoisted(() => ({ collection: vi.fn(), create: vi.fn(), getOne: vi.fn(), getFullList: vi.fn(), audit: vi.fn() }));
vi.mock('../shared/services/pb/client.js', () => ({ pb: { collection: mocks.collection }, _logAudit: mocks.audit }));
import { tdfApi } from '../shared/services/pb/tdf';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.collection.mockReturnValue({ create: mocks.create, getOne: mocks.getOne, getFullList: mocks.getFullList });
  mocks.getFullList.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ id: 'copy' });
});

describe('Копирование ТДФ', () => {
  it('переносит исходники обоих чертежей, JSON вёрстки и прежний GeoGebra', async () => {
    mocks.getOne.mockResolvedValue({ drawing_md: 'planim', drawing_control_md: 'stereo', print_layout: { position: 'above', drawingPercent: 45 }, geogebra_base64: 'old-xml', question_md: 'Вопрос' });
    const result = await tdfApi.copyTdfItemsToSet(['item'], 'target');
    expect(result).toEqual({ copied: 1, failed: 0 });
    const data = mocks.create.mock.calls[0][0];
    expect(data.get('drawing_md')).toBe('planim');
    expect(data.get('drawing_control_md')).toBe('stereo');
    expect(JSON.parse(data.get('print_layout'))).toEqual({ position: 'above', drawingPercent: 45 });
    expect(data.get('geogebra_base64')).toBe('old-xml');
    expect(data.get('tdf_set')).toBe('target');
  });
});

describe('Аддитивная миграция печатной мастерской', () => {
  it('добавляет поля идемпотентно и сохраняет существующую схему и правила', () => {
    let up, down;
    const collection = () => ({ fields: new Map([['old', { name: 'old', value: 'preserved' }]]), updateRule: 'old-rule' });
    const items = collection(), variants = collection();
    for (const col of [items, variants]) {
      col.fields.getByName = name => col.fields.get(name);
      col.fields.add = field => col.fields.set(field.name, field);
    }
    const app = { findCollectionByNameOrId: name => name === 'tdf_items' ? items : variants, save: vi.fn() };
    function Field(values) { Object.assign(this, values); }
    runInNewContext(readFileSync(resolve(__dirname, '../../../pocketbase/pb_migrations/1795600000_tdf_print_workspace.js'), 'utf8'), {
      migrate: (forward, backward) => { up = forward; down = backward; }, TextField: Field, JSONField: Field,
    });
    up(app); up(app); down(app);
    expect([...items.fields.keys()]).toEqual(['old', 'drawing_md', 'drawing_control_md', 'print_layout']);
    expect([...variants.fields.keys()]).toEqual(['old', 'item_settings', 'print_settings']);
    expect(items.fields.get('old').value).toBe('preserved');
    expect(items.updateRule).toBe('old-rule');
    expect(variants.updateRule).toBe('old-rule');
  });
});
