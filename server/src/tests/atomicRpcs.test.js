import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

const ok = (data) => fakeQuery({ data, error: null });
const A = '11111111-1111-4111-8111-111111111111';
const future = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

afterEach(() => {
  delete process.env.ATOMIC_RPCS;
  vi.restoreAllMocks();
});

describe('atomic v2 RPC paths (ATOMIC_RPCS=1)', () => {
  it('createRequest calls create_request_v2 with lesson_ids and skips post-RPC price/lesson updates', async () => {
    process.env.ATOMIC_RPCS = '1';
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
    const requests = ok(null);
    const lines = ok([]);
    mockTables(supabase, {
      item_lessons: ok([{ id: 'l1', item_id: A }]),
      requests,
      request_items: lines,
      users: [ok([]), ok({ id: 'user-1', full_name: 'T', gmail: 't@x.com', phone: '1', gradegroup: 'G' })],
      items: ok([{ id: A, name: 'Board' }]),
    });
    const res = await request(app).post('/api/requests').set(authHeader()).send({
      start_time: future(24),
      end_time: future(26),
      items: [{ item_id: A, quantity_requested: 2, lesson_ids: ['l1'] }],
    });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('create_request_v2', expect.objectContaining({
      p_items: [{ item_id: A, quantity_requested: 2, lesson_ids: ['l1'] }],
    }));
    expect(requests.update).not.toHaveBeenCalled();
    expect(lines.update).not.toHaveBeenCalled();
  });

  it('createRequest falls back to legacy create_request when create_request_v2 is missing (PGRST202)', async () => {
    process.env.ATOMIC_RPCS = '1';
    const rpc = vi.spyOn(supabase, 'rpc')
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })
      .mockResolvedValueOnce({ data: { success: true, request_id: 'r1' }, error: null });
    const requests = ok(null);
    mockTables(supabase, {
      items: ok([{ id: A, price: 10 }]),
      requests,
      request_items: ok([]),
      users: [ok([]), ok({ id: 'user-1', full_name: 'T', gmail: 't@x.com', phone: '1', gradegroup: 'G' })],
    });
    const res = await request(app).post('/api/requests').set(authHeader()).send({
      start_time: future(24),
      end_time: future(26),
      items: [{ item_id: A, quantity_requested: 2 }],
    });
    expect(res.status).toBe(201);
    expect(rpc.mock.calls[0][0]).toBe('create_request_v2');
    expect(rpc.mock.calls[1][0]).toBe('create_request');
    expect(requests.update).toHaveBeenCalledWith({ total_price: 40 });
  });

  it('edit request uses edit_request_items_v2 atomically with ideas and gradegroup', async () => {
    process.env.ATOMIC_RPCS = '1';
    const base = { id: 'r1', requester_id: 'user-1', start_time: future(2), end_time: future(4), status: 'approved', gradegroup: 'ابتدائي' };
    const view = { ...base, gradegroup: 'شباب', request_items: [] };
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { ok: true }, error: null });
    const reqQ = [ok(base), ok(view)];
    mockTables(supabase, {
      users: ok({ id: 'user-1', role: 'manager' }),
      gradegroup: ok({ name: 'شباب' }),
      requests: reqQ,
    });
    const res = await request(app).patch('/api/requests/r1/edit').set(authHeader('manager')).send({
      gradegroup: 'شباب',
      items: [{ item_id: A, quantity: 2, ideas: 3 }],
    });
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('edit_request_items_v2', {
      p_request_id: 'r1',
      p_items: [{ item_id: A, quantity: 2, ideas: 3 }],
      p_check: true,
      p_gradegroup: 'شباب',
    });
    expect(reqQ[0].update).not.toHaveBeenCalled();
  });

  it('billing/settle uses settle_ministry_payment atomically and maps error codes', async () => {
    process.env.ATOMIC_RPCS = '1';
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
      data: { ok: true, settled: 2, amount: 25, remaining: 5, payment: { id: 'p1', account: 'شباب', amount: 25, paid_on: '2026-12-20' } },
      error: null,
    });
    const res = await request(app).post('/api/admin/billing/settle').set(authHeader('manager')).send({
      ministry: 'شباب', amount: 25, paid_on: '2026-12-20', note: 'كاش',
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true, settled: 2, amount: 25, remaining: 5,
      payment: { id: 'p1', account: 'شباب', amount: 25, paid_on: '2026-12-20' },
    });
    expect(rpc).toHaveBeenCalledWith('settle_ministry_payment', {
      p_account: 'شباب', p_amount: 25, p_paid_on: '2026-12-20', p_note: 'كاش', p_recorded_by: 'user-1',
    });

    rpc.mockResolvedValueOnce({ data: { ok: false, error: 'amount_too_high', due: 10 }, error: null });
    const tooHigh = await request(app).post('/api/admin/billing/settle').set(authHeader('manager')).send({ ministry: 'شباب', amount: 50 });
    expect(tooHigh.status).toBe(400);
    expect(tooHigh.body.error).toContain('10');

    rpc.mockResolvedValueOnce({ data: { ok: false, error: 'nothing_due', due: 0 }, error: null });
    const nothing = await request(app).post('/api/admin/billing/settle').set(authHeader('manager')).send({ ministry: 'شباب' });
    expect(nothing.status).toBe(400);
  });

  it('billing/settle falls back to legacy settlement if settle_ministry_payment is missing', async () => {
    process.env.ATOMIC_RPCS = '1';
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    const pay = ok({ id: 'p1', account: 'شباب' });
    const upd = ok(null);
    const rows = () => ok([{ id: 'r1', gradegroup: 'شباب', total_price: 20 }]);
    mockTables(supabase, {
      gradegroup: ok([]),
      requests: [rows(), rows(), upd],
      ministry_payments: [ok([]), pay, ok([{ account: 'شباب', amount: '20' }])],
    });
    const res = await request(app).post('/api/admin/billing/settle').set(authHeader('manager')).send({ ministry: 'شباب' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ settled: 1, amount: 20, remaining: 0 });
    expect(pay.insert).toHaveBeenCalled();
  });
});
