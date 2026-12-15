import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader, quietConsole } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');
const { _test } = require('../routes/v2');

afterEach(() => vi.restoreAllMocks());

const ok = (data) => fakeQuery({ data, error: null });
const items = [
  { id: 'a', name: 'سماعة كبيرة', price: 150, total_quantity: 3, is_active: true, photo_url: 'a1.jpg', photo_url_2: 'a2.jpg', more_photos: ['a3.jpg'] },
  { id: 'b', name: 'ماسك أسد', price: 0, total_quantity: 1, is_active: true, photo_url: null, photo_url_2: null },
];

describe('v2 catalogue', () => {
  // Guests can browse (the new design), but never see prices.
  it('is public and hides prices from guests', async () => {
    mockTables(supabase, { items: ok(items), request_items: ok([]) });
    const res = await request(app).get('/api/catalog');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0]).not.toHaveProperty('price');
    expect(res.body.items[0].name_ar).toBe('سماعة كبيرة');
    expect(res.body.items[0].name_en).toBe('Large Speaker');
    expect(res.body.items[0].images).toHaveLength(3);
    expect(res.body.window.now).toBe(true);
  });

  // Requesters (servants) still never see prices.
  it('hides prices from servants', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester', is_coordinator: false }), items: ok(items), request_items: ok([]) });
    const res = await request(app).get('/api/catalog').set(authHeader('requester'));
    expect(res.body.items[0]).not.toHaveProperty('price');
  });

  // Coordinators see prices even though their database role is still requester.
  it('shows prices to coordinators', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester', is_coordinator: true }), items: ok(items), request_items: ok([]) });
    const res = await request(app).get('/api/catalog').set(authHeader('requester'));
    expect(res.body.items[0]).toHaveProperty('price', 150);
  });

  // Availability uses overlapping approved/prepared requests in the chosen window (the original rule).
  it('subtracts reservations that overlap the chosen window', async () => {
    const reserved = ok([{ item_id: 'a', quantity_requested: 2 }, { item_id: 'b', quantity_requested: 5 }]);
    mockTables(supabase, { items: ok(items), request_items: reserved });
    const res = await request(app).get('/api/catalog?start=2030-01-01T10:00:00Z&end=2030-01-01T12:00:00Z');
    expect(res.body.items.map((i) => i.available)).toEqual([1, 0]);
    expect(reserved.in).toHaveBeenCalledWith('requests.status', ['approved', 'prepared']);
    // 30-minute return buffer on both sides of the window
    expect(reserved.lt).toHaveBeenCalledWith('requests.start_time', '2030-01-01T12:30:00.000Z');
    expect(reserved.gt).toHaveBeenCalledWith('requests.end_time', '2030-01-01T09:30:00.000Z');
  });

  it('rejects a backwards window', async () => {
    const res = await request(app).get('/api/catalog?start=2030-01-01T12:00:00Z&end=2030-01-01T10:00:00Z');
    expect(res.status).toBe(400);
  });
});

describe('v2 admin items', () => {
  // The Excel / form duplicate check treats near-identical Arabic spellings as the same item.
  it('refuses a duplicate name spelled slightly differently', async () => {
    mockTables(supabase, { items: ok([{ id: 'x', name: 'ماسك أسد' }]) });
    const res = await request(app).post('/api/admin/items').set(authHeader('manager')).send({ name_ar: 'ماسك  اسد', total_quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DUPLICATE');
  });

  it('is for managers only', async () => {
    const res = await request(app).post('/api/admin/items').set(authHeader('requester')).send({ name_ar: 'x', total_quantity: 1 });
    expect(res.status).toBe(403);
  });

  // Photos map onto the original photo_url / photo_url_2 columns, extra ones into more_photos.
  it('maps photos onto the original columns', () => {
    const cols = _test.itemColumns({ name_ar: 'كرسي', total_quantity: 2, price: '', images: ['1.jpg', '2.jpg', '3.jpg'] });
    expect(cols).toMatchObject({ name: 'كرسي', total_quantity: 2, price: 0, photo_url: '1.jpg', photo_url_2: '2.jpg', more_photos: ['3.jpg'] });
    expect(cols).not.toHaveProperty('name_en');
    const two = _test.itemColumns({ name_ar: 'كرسي', total_quantity: 1, images: ['1.jpg'] });
    expect(two).not.toHaveProperty('more_photos');
  });

  it('keeps the original quantity rule (>= 1)', () => {
    expect(() => _test.itemColumns({ name_ar: 'x', total_quantity: 0 })).toThrow(/total_quantity/);
  });

  it('imports new rows and skips duplicates inside the file and in the database', async () => {
    const insert = ok([{ id: 'n1', name: 'كرسي' }]);
    mockTables(supabase, { items: [ok([{ id: 'x', name: 'ماسك أسد' }]), insert] });
    const res = await request(app).post('/api/admin/import').set(authHeader('manager')).send({ items: [
      { name_ar: 'كرسي', total_quantity: 2 }, { name_ar: 'كرسى', total_quantity: 1 }, { name_ar: 'ماسك اسد', total_quantity: 1 },
    ] });
    expect(res.status).toBe(200);
    expect(res.body.added).toHaveLength(1);
    expect(res.body.skipped).toHaveLength(2);
    expect(insert.insert).toHaveBeenCalledWith([expect.objectContaining({ name: 'كرسي', is_active: true })]);
  });
});

describe('v2 users and billing', () => {
  // Interface roles map onto the original role column plus the coordinator flag.
  it('turns a servant into a coordinator without changing the database role', async () => {
    const q = ok({ id: 'u2', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي' });
    mockTables(supabase, { users: q });
    const res = await request(app).patch('/api/admin/users/u2').set(authHeader('manager')).send({ role: 'coord', gradegroup: 'ابتدائي' });
    expect(res.status).toBe(200);
    expect(q.update).toHaveBeenCalledWith({ role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي' });
  });

  it('deletes a user with no history', async () => {
    const del = fakeQuery({ data: null, error: null });
    mockTables(supabase, { users: [ok({ id: 'u2' }), del] });
    const res = await request(app).delete('/api/admin/users/u2').set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(res.body.removed).toBe('deleted');
    expect(del.delete).toHaveBeenCalled();
  });

  // Users with old requests are deactivated so the history stays.
  it('deactivates a user who still has requests', async () => {
    const upd = ok(null);
    mockTables(supabase, { users: [ok({ id: 'u2' }), fakeQuery({ data: null, error: { code: '23503', message: 'fk' } }), upd] });
    const res = await request(app).delete('/api/admin/users/u2').set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(res.body.removed).toBe('deactivated');
    expect(upd.update).toHaveBeenCalledWith({ is_active: false, gmail: null });
  });

  // Admins create accounts with a role; a coordinator is a requester with the coordinator flag.
  it('creates a coordinator account', async () => {
    const insert = ok({ id: 'n1', role: 'requester' });
    mockTables(supabase, { users: [ok([]), insert, ok({ id: 'n1', full_name: 'مارك', role: 'requester', is_coordinator: true, phone: '01012345678' })] });
    const res = await request(app).post('/api/admin/users').set(authHeader('manager'))
      .send({ full_name: 'مارك', phone: '01012345678', password: 'secret1', gradegroup: 'ابتدائي يوم الجمعة', role: 'coord' });
    expect(res.status).toBe(201);
    expect(insert.insert.mock.calls[0][0]).toMatchObject({ role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي يوم الجمعة', gmail: null });
    expect(res.body.user.is_coordinator).toBe(true);
  });

  it('rejects an unknown role for a new account', async () => {
    const res = await request(app).post('/api/admin/users').set(authHeader('manager')).send({ role: 'boss' });
    expect(res.status).toBe(400);
  });

  it('cannot remove your own account', async () => {
    const res = await request(app).delete('/api/admin/users/user-1').set(authHeader('manager'));
    expect(res.status).toBe(400);
  });

  it('hides removed users from the list', async () => {
    mockTables(supabase, { users: ok([{ id: 'a', is_active: true }, { id: 'b', is_active: false }, { id: 'c' }]) });
    const res = await request(app).get('/api/admin/users').set(authHeader('manager'));
    expect(res.body.users.map((u) => u.id)).toEqual(['a', 'c']);
  });

  it('stops managers removing their own manager role', async () => {
    const res = await request(app).patch('/api/admin/users/user-1').set(authHeader('manager')).send({ role: 'servant' });
    expect(res.status).toBe(400);
  });

  // Unpaid totals per grade group; old requests without a grade group fall back to the requester's.
  it('totals unpaid requests per grade group', async () => {
    mockTables(supabase, {
      requests: ok([
        { id: 'r1', gradegroup: 'ابتدائي', total_price: 100, requester: { gradegroup: 'إعدادي' } },
        { id: 'r2', gradegroup: null, total_price: 50, requester: { gradegroup: 'ابتدائي' } },
        { id: 'r3', gradegroup: 'إعدادي', total_price: 20, requester: null },
      ]),
      users: ok([{ id: 'c1', full_name: 'مارك', title: 0, gradegroup: 'ابتدائي' }]),
      gradegroup: ok([]),
    });
    const res = await request(app).get('/api/admin/billing').set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(res.body.billing).toEqual([
      { ministry: 'ابتدائي', due: 150, count: 2, coordinators: ['أنكل مارك'] },
      { ministry: 'إعدادي', due: 20, count: 1, coordinators: [] },
    ]);
  });
});

describe('v2 ledger, history and me', () => {
  it('ledger is for coordinators only', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester', is_coordinator: false }) });
    const res = await request(app).get('/api/ledger').set(authHeader('requester'));
    expect(res.status).toBe(403);
  });

  it('ledger lists only the coordinator’s grade group', async () => {
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي' }),
      requests: ok([
        { id: 'r1', status: 'approved', gradegroup: 'ابتدائي', total_price: 10, paid: false, request_items: [] },
        { id: 'r2', status: 'completed', gradegroup: 'إعدادي', total_price: 10, paid: false, request_items: [] },
      ]),
      gradegroup: ok([]),
    });
    const res = await request(app).get('/api/ledger').set(authHeader('requester'));
    expect(res.status).toBe(200);
    expect(res.body.requests.map((r) => r.id)).toEqual(['r1']);
    expect(res.body.requests[0]).toMatchObject({ fee: 10, paid: false, ministry: 'ابتدائي' });
  });

  // 1st–6th primary all bill to the Friday primary account and show in its coordinator's ledger.
  it('rolls grade groups up into a shared ministry account', async () => {
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي يوم الجمعة' }),
      gradegroup: ok([{ name: 'اول وتاني', account_name: 'ابتدائي يوم الجمعة' }, { name: 'خامسة وسادسة', account_name: 'ابتدائي يوم الجمعة' }, { name: 'إعدادي', account_name: null }]),
      requests: ok([
        { id: 'a', status: 'approved', gradegroup: 'اول وتاني', total_price: 10, request_items: [] },
        { id: 'b', status: 'completed', gradegroup: 'خامسة وسادسة', total_price: 20, request_items: [] },
        { id: 'c', status: 'approved', gradegroup: 'إعدادي', total_price: 30, request_items: [] },
      ]),
    });
    const res = await request(app).get('/api/ledger').set(authHeader('requester'));
    expect(res.status).toBe(200);
    expect(res.body.account).toBe('ابتدائي يوم الجمعة');
    expect(res.body.requests.map((r) => r.id)).toEqual(['a', 'b']);
    expect(res.body.requests[0].ministry).toBe('اول وتاني');
  });

  it('bills shared grade groups to one account', async () => {
    mockTables(supabase, {
      requests: ok([{ id: 'a', gradegroup: 'اول وتاني', total_price: 10 }, { id: 'b', gradegroup: 'تلاتة ورابعة', total_price: 15 }]),
      users: ok([{ id: 'c1', full_name: 'مينا', title: 0, gradegroup: 'ابتدائي يوم الجمعة' }]),
      gradegroup: ok([{ name: 'اول وتاني', account_name: 'ابتدائي يوم الجمعة' }, { name: 'تلاتة ورابعة', account_name: 'ابتدائي يوم الجمعة' }]),
    });
    const res = await request(app).get('/api/admin/billing').set(authHeader('manager'));
    expect(res.body.billing).toEqual([{ ministry: 'ابتدائي يوم الجمعة', due: 25, count: 2, coordinators: ['أنكل مينا'] }]);
  });

  it('hides item history from servants', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester', is_coordinator: false }) });
    const res = await request(app).get('/api/items/a/history').set(authHeader('requester'));
    expect(res.status).toBe(403);
  });

  it('returns the current user without the password hash', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', full_name: 'مارك', gmail: 'm@x.com', password_hash: 'secret', role: 'requester' }) });
    const res = await request(app).get('/api/auth/me').set(authHeader('requester'));
    expect(res.status).toBe(200);
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(res.body.user.is_coordinator).toBe(false);
  });

  it('hands out a fresh token when the role changed since login', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', gmail: 'u@x.com', role: 'manager' }) });
    const res = await request(app).get('/api/auth/me').set(authHeader('requester'));
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
  });

  it('keep-alive answers without auth', async () => {
    quietConsole();
    mockTables(supabase, { items: fakeQuery({ count: 7, data: null, error: null }) });
    const res = await request(app).get('/api/keepalive');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
