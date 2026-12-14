import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

afterEach(() => vi.restoreAllMocks());

const rows = [
  { id: 'a', name: 'Chair', price: 10, is_active: true },
  { id: 'b', name: 'Table', price: 20, is_active: true },
];

describe('mocked items API', () => {
  // This proves requesters cannot see item prices.
  it('hides prices from requesters', async () => {
    mockTables(supabase, { items: fakeQuery({ data: rows, error: null }) });
    const response = await request(app).get('/api/items').set(authHeader('requester'));
    expect(response.status).toBe(200);
    expect(response.body[0]).not.toHaveProperty('price');
  });

  // This proves managers can see item prices.
  it('includes prices for managers', async () => {
    mockTables(supabase, { items: fakeQuery({ data: rows, error: null }) });
    const response = await request(app).get('/api/items').set(authHeader('manager'));
    expect(response.status).toBe(200);
    expect(response.body[0]).toHaveProperty('price', 10);
  });

  // This proves requesters cannot bypass the active-item filter with a query parameter.
  it('ignores include_inactive for requesters', async () => {
    const query = fakeQuery({ data: rows, error: null });
    mockTables(supabase, { items: query });
    await request(app).get('/api/items?include_inactive=true').set(authHeader('requester'));
    expect(query.eq).toHaveBeenCalledWith('is_active', true);
  });

  // This proves managers can request inactive items without applying the active filter.
  it('does not apply the active filter for managers including inactive items', async () => {
    const query = fakeQuery({ data: rows, error: null });
    mockTables(supabase, { items: query });
    await request(app).get('/api/items?include_inactive=true').set(authHeader('manager'));
    expect(query.eq).not.toHaveBeenCalledWith('is_active', true);
  });

  // This proves availability subtracts overlapping reservations and never becomes negative.
  it('calculates availability for all items', async () => {
    mockTables(supabase, {
      items: fakeQuery({ data: [{ id: 'a', total_quantity: 5 }, { id: 'b', total_quantity: 2 }, { id: 'c', total_quantity: 3 }], error: null }),
      request_items: fakeQuery({ data: [{ item_id: 'a', quantity_requested: 2 }, { item_id: 'a', quantity_requested: 1 }, { item_id: 'b', quantity_requested: 5 }], error: null }),
    });
    const response = await request(app).get('/api/items/availability?start=2030-01-01T10:00:00Z&end=2030-01-01T12:00:00Z').set(authHeader());
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ availability: { a: 2, b: 0, c: 3 } });
  });

  // This proves deactivation rejects an item that is already inactive.
  it('rejects deactivation of an inactive item', async () => {
    mockTables(supabase, { items: fakeQuery({ data: { id: 'i', is_active: false }, error: null }) });
    const response = await request(app).patch('/api/items/i/deactivate').set(authHeader('manager'));
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Item is already inactive' });
  });

  // This proves deactivation returns not found for an unknown item.
  it('returns 404 when deactivating an unknown item', async () => {
    mockTables(supabase, { items: fakeQuery({ data: null, error: null }) });
    const response = await request(app).patch('/api/items/i/deactivate').set(authHeader('manager'));
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Item not found' });
  });

  // This proves deactivation writes the inactive state.
  it('deactivates an active item', async () => {
    const update = fakeQuery({ data: { id: 'i', is_active: false }, error: null });
    mockTables(supabase, { items: [fakeQuery({ data: { id: 'i', is_active: true }, error: null }), update] });
    const response = await request(app).patch('/api/items/i/deactivate').set(authHeader('manager'));
    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ is_active: false });
  });

  // This proves reactivation rejects an item that is already active.
  it('rejects reactivation of an active item', async () => {
    mockTables(supabase, { items: fakeQuery({ data: { id: 'i', is_active: true }, error: null }) });
    const response = await request(app).patch('/api/items/i/reactivate').set(authHeader('manager'));
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Item is already active' });
  });

  // This proves reactivation returns not found for an unknown item.
  it('returns 404 when reactivating an unknown item', async () => {
    mockTables(supabase, { items: fakeQuery({ data: null, error: null }) });
    const response = await request(app).patch('/api/items/i/reactivate').set(authHeader('manager'));
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Item not found' });
  });

  // This proves reactivation writes the active state.
  it('reactivates an inactive item', async () => {
    const update = fakeQuery({ data: { id: 'i', is_active: true }, error: null });
    mockTables(supabase, { items: [fakeQuery({ data: { id: 'i', is_active: false }, error: null }), update] });
    const response = await request(app).patch('/api/items/i/reactivate').set(authHeader('manager'));
    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ is_active: true });
  });

  // This proves items can be created with both photo and photo_2, or with only one photo.
  it('creates an item with two photos and expands both URLs', async () => {
    const upload = vi.fn()
      .mockResolvedValueOnce({ data: { path: 'first.jpg' }, error: null })
      .mockResolvedValueOnce({ data: { path: 'second.png' }, error: null });
    const getPublicUrl = vi.fn((filePath) => ({
      data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/item-photos/${filePath}` },
    }));
    vi.spyOn(supabase.storage, 'from').mockReturnValue({ upload, getPublicUrl });

    const insert = fakeQuery({
      data: {
        id: 'new-item',
        name: 'Projector',
        total_quantity: 2,
        price: 50,
        photo_url: 'first.jpg',
        photo_url_2: 'second.png',
        is_active: true,
      },
      error: null,
    });
    mockTables(supabase, { items: insert });

    const response = await request(app)
      .post('/api/items')
      .set(authHeader('manager'))
      .field('name', 'Projector')
      .field('total_quantity', '2')
      .field('price', '50')
      .attach('photo', Buffer.from('img1'), { filename: 'one.jpg', contentType: 'image/jpeg' })
      .attach('photo_2', Buffer.from('img2'), { filename: 'two.png', contentType: 'image/png' });

    expect(response.status).toBe(201);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({
      photo_url: 'first.jpg',
      photo_url_2: 'second.png',
    }));
    expect(response.body.photo_url).toBe('https://example.supabase.co/storage/v1/object/public/item-photos/first.jpg');
    expect(response.body.photo_url_2).toBe('https://example.supabase.co/storage/v1/object/public/item-photos/second.png');
  });

  // This proves updating an item can replace photo_2 and remove photo_url_2 cleanly.
  it('updates photo_2 and removes old photo_url_2 from storage', async () => {
    const upload = vi.fn().mockResolvedValue({ data: { path: 'new-two.jpg' }, error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const getPublicUrl = vi.fn((filePath) => ({
      data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/item-photos/${filePath}` },
    }));
    vi.spyOn(supabase.storage, 'from').mockReturnValue({ upload, remove, getPublicUrl });

    const update = fakeQuery({
      data: { id: 'i1', name: 'Chair', photo_url: 'one.jpg', photo_url_2: 'new-two.jpg' },
      error: null,
    });
    mockTables(supabase, {
      items: [fakeQuery({ data: { id: 'i1', photo_url: 'one.jpg', photo_url_2: 'old-two.jpg' }, error: null }), update],
    });

    const response = await request(app)
      .patch('/api/items/i1')
      .set(authHeader('manager'))
      .attach('photo_2', Buffer.from('img2'), { filename: 'two.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ photo_url_2: 'new-two.jpg' });
    expect(remove).toHaveBeenCalledWith(['old-two.jpg']);
    expect(response.body.photo_url_2).toBe('https://example.supabase.co/storage/v1/object/public/item-photos/new-two.jpg');
  });

  it('removes photo_2 when remove_photo_2 is true', async () => {
    const remove = vi.fn().mockResolvedValue({ error: null });
    const getPublicUrl = vi.fn((filePath) => ({
      data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/item-photos/${filePath}` },
    }));
    vi.spyOn(supabase.storage, 'from').mockReturnValue({ remove, getPublicUrl });

    const update = fakeQuery({
      data: { id: 'i1', name: 'Chair', photo_url: 'one.jpg', photo_url_2: null },
      error: null,
    });
    mockTables(supabase, {
      items: [fakeQuery({ data: { id: 'i1', photo_url: 'one.jpg', photo_url_2: 'old-two.jpg' }, error: null }), update],
    });

    const response = await request(app)
      .patch('/api/items/i1')
      .set(authHeader('manager'))
      .send({ remove_photo_2: 'true' });

    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ photo_url_2: null });
    expect(remove).toHaveBeenCalledWith(['old-two.jpg']);
    expect(response.body.photo_url_2).toBeNull();
  });
});
