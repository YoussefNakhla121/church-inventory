import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

afterEach(() => vi.restoreAllMocks());
const ok = (data) => fakeQuery({ data, error: null });

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const future = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const base = { id: 'r1', requester_id: 'user-1', start_time: future(2), end_time: future(4), status: 'approved', gradegroup: 'ابتدائي' };
const view = { id: 'r1', status: 'approved', gradegroup: 'ابتدائي', start_time: base.start_time, end_time: base.end_time, request_items: [] };

describe('editing a request after it was placed', () => {
  it('lets the requester add an item and re-prices the order', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: true }, error: null });
    const reqQ = [ok(base), ok(base), ok(view)];
    const lines = ok([
      { id: 'l1', item_id: A, quantity_requested: 2, unit_price: 90, items: { price: 45 } },
      { id: 'l2', item_id: B, quantity_requested: 1, unit_price: null, items: { price: 30 } },
    ]);
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: reqQ, request_items: lines });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: A, quantity: 2 }, { item_id: B, quantity: 1 }] });
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('edit_request_items', { p_request_id: 'r1', p_items: [{ item_id: A, quantity: 2 }, { item_id: B, quantity: 1 }], p_check: true });
    // 90*2 (kept unit price) + 30*2h cap*1 = 240
    expect(reqQ[1].update).toHaveBeenCalledWith({ total_price: 240 });
  });

  it('answers 409 with the conflicts when an added item is not free in that window', async () => {
    const conflicts = [{ item_id: B, item_name: 'بروجيكتور', requested: 1, total_quantity: 1, available_in_window: 0 }];
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: false, error: 'conflict', conflicts }, error: null });
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base) });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: B, quantity: 1 }] });
    expect(res.status).toBe(409);
    expect(res.body.conflicts).toEqual(conflicts);
  });

  it('does not let a requester touch someone else’s request, or change the account', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok({ ...base, requester_id: 'other' }) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: A, quantity: 1 }] })).status).toBe(404);
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ gradegroup: 'شباب' })).status).toBe(403);
  });

  it('keeps an order that already started or was prepared closed to the requester', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok({ ...base, status: 'prepared' }) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: A, quantity: 1 }] })).status).toBe(409);
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok({ ...base, start_time: future(-5), end_time: future(-3) }) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: A, quantity: 1 }] })).status).toBe(409);
  });

  it('rejects empty, duplicate and invalid items', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base) });
    const send = (items) => request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items });
    expect((await send([])).status).toBe(400);
    expect((await send([{ item_id: A, quantity: 1 }, { item_id: A, quantity: 2 }])).status).toBe(400);
    expect((await send([{ item_id: A, quantity: 0 }])).status).toBe(400);
    expect((await send([{ item_id: 'x', quantity: 1 }])).status).toBe(400);
  });

  it('lets an A/V servant change the account, even on a completed request', async () => {
    const reqQ = [ok({ ...base, status: 'completed' }), ok(null)];
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'manager' }),
      gradegroup: ok({ name: 'شباب' }),
      requests: [reqQ[0], reqQ[1], ok({ ...view, gradegroup: 'شباب', status: 'completed' })],
    });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('manager')).send({ gradegroup: 'شباب' });
    expect(res.status).toBe(200);
    expect(reqQ[1].update).toHaveBeenCalledWith({ gradegroup: 'شباب' });
    expect(res.body.request.ministry).toBe('شباب');
  });
});

describe('moving a request to another day / time', () => {
  const body = (a, b) => ({ start_time: future(a), end_time: future(b) });
  it('lets the requester move it, checks the new window and re-prices the lines that follow the hours', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: true }, error: null });
    const reqQ = [ok(base), ok(base), ok(view)];
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'requester' }), requests: reqQ,
      request_items: [ok([{ item_id: A, quantity_requested: 2 }]), ok([{ id: 'l1', item_id: A, quantity_requested: 2, unit_price: 45, ideas: null, items: { price: 45 } }]), ok(null)],
    });
    const send = body(30, 31);
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send(send);
    expect(res.status).toBe(200);
    const args = rpc.mock.calls[0][1];
    expect(args.p_items).toEqual([{ item_id: A, quantity: 2 }]);
    expect(args.p_start).toBe(new Date(send.start_time).toISOString());
    expect(args.p_end).toBe(new Date(send.end_time).toISOString());
    // 1 hour in the new window: 45 x 1 x 2
    expect(reqQ[1].update).toHaveBeenCalledWith({ total_price: 90 });
  });

  it('answers 409 when the new window is not free', async () => {
    const conflicts = [{ item_id: A, item_name: 'بروجيكتور', requested: 1, total_quantity: 1, available_in_window: 0 }];
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: false, error: 'conflict', conflicts }, error: null });
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base), request_items: ok([{ item_id: A, quantity_requested: 1 }]) });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send(body(30, 31));
    expect(res.status).toBe(409);
    expect(res.body.conflicts).toEqual(conflicts);
  });

  it('rejects a past start or an end before the start for the requester, but lets a manager backdate', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send(body(-3, -1))).status).toBe(400);
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send(body(5, 4))).status).toBe(400);
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ start_time: future(5) })).status).toBe(400);
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send(body(24 * 100, 24 * 100 + 1))).status).toBe(400);
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: true }, error: null });
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'manager' }), requests: [ok({ ...base, status: 'completed' }), ok(null), ok(view)],
      request_items: [ok([{ item_id: A, quantity_requested: 1 }]), ok([{ id: 'l1', item_id: A, quantity_requested: 1, unit_price: 45, items: { price: 45 } }]), ok(null)],
    });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('manager')).send(body(-30, -29))).status).toBe(200);
  });
});

describe('ideas (فكرة / فكرتين) on an order line', () => {
  it('lets an A/V servant set the ideas of a line and prices the line by them', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: true }, error: null });
    const lineQ = ok([{ id: 'l1', item_id: A, quantity_requested: 2, unit_price: 45, items: { price: 45 } }]);
    const reqQ = [ok(base), ok(base), ok(view)];
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'manager' }), requests: reqQ, request_items: [lineQ, ok(null), ok(null)] });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('manager')).send({ items: [{ item_id: A, quantity: 2, ideas: 2 }] });
    expect(res.status).toBe(200);
    // 45 per hour x 2 ideas x 2 pieces = 180
    expect(reqQ[1].update).toHaveBeenCalledWith({ total_price: 180 });
  });

  it('refuses ideas from a normal servant and rejects silly values', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), requests: ok(base) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('requester')).send({ items: [{ item_id: A, quantity: 1, ideas: 2 }] })).status).toBe(403);
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'manager' }), requests: ok(base) });
    expect((await request(app).patch('/api/requests/r1/edit').set(authHeader('manager')).send({ items: [{ item_id: A, quantity: 1, ideas: 0 }] })).status).toBe(400);
  });
});

describe('contact page and missing tools', () => {
  it('lists A/V servants without the hidden one', async () => {
    mockTables(supabase, { users: ok([
      { id: 'a', full_name: 'يوسف عادل', phone: '0122', role: 'manager', is_active: true, contact_title: 'أمين خدمة وسائل الإيضاح' },
      { id: 'b', full_name: 'بيشوى خالد', phone: '0100', role: 'manager', is_active: true },
      { id: 'c', full_name: 'مخفي', phone: '0111', role: 'manager', is_active: true, contact_hidden: true },
      { id: 'd', full_name: 'ساره كمال', phone: '0127', role: 'manager', is_active: false },
    ]) });
    const res = await request(app).get('/api/contact').set(authHeader('requester'));
    expect(res.status).toBe(200);
    expect(res.body.servants).toEqual([{ id: 'a', name: 'يوسف عادل', phone: '0122', title: 'أمين خدمة وسائل الإيضاح' }]);
  });

  it('needs sign-in for the contact page', async () => {
    expect((await request(app).get('/api/contact')).status).toBe(401);
  });

  it('stores a tool request and shows it to managers only', async () => {
    const ins = ok({ id: 't1' });
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), tool_requests: ins });
    const res = await request(app).post('/api/tool-requests').set(authHeader('requester')).send({ name: ' ستاند ميكروفون ', notes: 'للكورال' });
    expect(res.status).toBe(201);
    expect(ins.insert).toHaveBeenCalledWith({ requester_id: 'user-1', name: 'ستاند ميكروفون', notes: 'للكورال', photo_path: null });
    expect((await request(app).get('/api/admin/tool-requests').set(authHeader('requester'))).status).toBe(403);
  });

  it('requires a name for a tool request', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }) });
    expect((await request(app).post('/api/tool-requests').set(authHeader('requester')).send({ name: '  ' })).status).toBe(400);
  });
});

describe('coordinator of several ministries', () => {
  const groups = ok([]);
  it('sees the chosen ministries and can switch between them', async () => {
    const me = { id: 'user-1', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي', coordinator_groups: ['ابتدائي', 'شباب'] };
    const rows = [
      { id: 'r1', status: 'approved', gradegroup: 'ابتدائي', total_price: 10, request_items: [] },
      { id: 'r2', status: 'completed', gradegroup: 'شباب', total_price: 20, request_items: [] },
    ];
    mockTables(supabase, { users: ok(me), gradegroup: groups, requests: ok(rows), ministry_payments: ok([]) });
    const a = await request(app).get('/api/ledger').set(authHeader('requester'));
    expect(a.body.accounts).toEqual(['ابتدائي', 'شباب']);
    expect(a.body.requests.map((r) => r.id)).toEqual(['r1']);
    mockTables(supabase, { users: ok(me), gradegroup: groups, requests: ok(rows), ministry_payments: ok([]) });
    const b = await request(app).get('/api/ledger?account=' + encodeURIComponent('شباب')).set(authHeader('requester'));
    expect(b.body.account).toBe('شباب');
    expect(b.body.requests.map((r) => r.id)).toEqual(['r2']);
  });

  it('cannot read a ministry that was not chosen', async () => {
    const me = { id: 'user-1', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي', coordinator_groups: ['ابتدائي'] };
    mockTables(supabase, { users: ok(me), gradegroup: groups, requests: ok([{ id: 'r2', status: 'completed', gradegroup: 'شباب', total_price: 20, request_items: [] }]), ministry_payments: ok([]) });
    const res = await request(app).get('/api/ledger?account=' + encodeURIComponent('شباب')).set(authHeader('requester'));
    expect(res.body.account).toBe('ابتدائي');
    expect(res.body.requests).toEqual([]);
  });

  it('saves the chosen ministries when an admin edits a coordinator', async () => {
    const q = ok({ id: 'u2', role: 'requester', is_coordinator: true, gradegroup: 'ابتدائي' });
    mockTables(supabase, { users: q });
    const res = await request(app).patch('/api/admin/users/u2').set(authHeader('manager')).send({ coordinator_groups: ['ابتدائي', ' شباب ', 'ابتدائي'] });
    expect(res.status).toBe(200);
    expect(q.update).toHaveBeenCalledWith({ coordinator_groups: ['ابتدائي', 'شباب'] });
  });

  it('clears the chosen ministries when the person stops being a coordinator', async () => {
    const q = ok({ id: 'u2', role: 'requester', is_coordinator: false });
    mockTables(supabase, { users: q });
    await request(app).patch('/api/admin/users/u2').set(authHeader('manager')).send({ role: 'servant' });
    expect(q.update).toHaveBeenCalledWith({ role: 'requester', is_coordinator: false, coordinator_groups: [] });
  });
});
