import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader, quietConsole } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');
const requestId = '11111111-1111-4111-8111-111111111111';
const requestStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
const requestEnd = new Date(requestStart.getTime() + 2 * 60 * 60 * 1000);
const requestBody = {
  start_time: requestStart.toISOString(),
  end_time: requestEnd.toISOString(),
  items: [{ item_id: 'i1', quantity_requested: 3 }],
};

afterEach(() => vi.restoreAllMocks());

const requestRows = (overrides = {}) => ({
  id: requestId,
  requester_id: 'user-1',
  start_time: '2030-01-01T10:00:00Z',
  end_time: '2030-01-01T12:00:00Z',
  status: 'approved',
  ...overrides,
});

describe('mocked requests API', () => {
  // This proves a successful request calls the atomic RPC and persists its calculated price.
  it('creates a request and calculates its total price', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
    const requests = fakeQuery({ data: null, error: null });
    mockTables(supabase, {
      items: fakeQuery({ data: [{ id: 'i1', price: 10 }], error: null }),
      requests,
      users: fakeQuery({ data: { id: 'user-1', full_name: 'T', gmail: 't@x.com', phone: '1', gradegroup: 'G' }, error: null }),
      request_items: fakeQuery({ data: [], error: null }),
    });
    const response = await request(app).post('/api/requests').set(authHeader()).send(requestBody);
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith('create_request', expect.objectContaining({ p_requester_id: 'user-1', p_items: [{ item_id: 'i1', quantity_requested: 3 }], p_gradegroup: null }));
    // 2 hours × 10 per hour × 3 units (hourly pricing, capped at 2 hours a day)
    expect(requests.update).toHaveBeenCalledWith({ total_price: 60 });
  });

  it.each([['yesterday', -1], ['200 days ahead', 200]])(
    'creates a manager request with a start time %s',
    async (_caseName, days) => {
      const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
      mockTables(supabase, {
        items: fakeQuery({ data: [{ id: 'i1', price: 10 }], error: null }),
        requests: fakeQuery({ data: null, error: null }),
        request_items: fakeQuery({ data: [], error: null }),
      });
      const start = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

      const response = await request(app).post('/api/requests').set(authHeader('manager')).send({
        ...requestBody,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        gradegroup: 'G',
      });

      expect(response.status).toBe(201);
      expect(rpc).toHaveBeenCalledWith('create_request', expect.objectContaining({
        p_start_time: start.toISOString(),
        p_end_time: end.toISOString(),
        p_gradegroup: 'G',
      }));
    }
  );

  it.each([['yesterday', -1], ['200 days ahead', 200]])(
    'rejects a requester start time %s without calling the RPC',
    async (_caseName, days) => {
      const rpc = vi.spyOn(supabase, 'rpc');
      const start = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

      const response = await request(app).post('/api/requests').set(authHeader()).send({
        ...requestBody,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
      });

      expect(response.status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
    }
  );

  it('rejects a manager request whose end time is not after its start time', async () => {
    const rpc = vi.spyOn(supabase, 'rpc');
    const start = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const response = await request(app).post('/api/requests').set(authHeader('manager')).send({
      ...requestBody,
      start_time: start,
      end_time: start,
      gradegroup: 'G',
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'end_time must be after start_time' });
    expect(rpc).not.toHaveBeenCalled();
  });

  // The lesson picked for the felt board / lantern is saved on that request line.
  it('saves the lessons picked for an item', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
    const lines = fakeQuery({ data: [], error: null });
    mockTables(supabase, {
      item_lessons: fakeQuery({ data: [{ id: 'l1', item_id: 'i1' }, { id: 'l2', item_id: 'i1' }], error: null }),
      items: fakeQuery({ data: [{ id: 'i1', price: 10 }], error: null }),
      requests: fakeQuery({ data: null, error: null }),
      users: fakeQuery({ data: { id: 'user-1', full_name: 'T', gmail: 't@x.com', phone: '1', gradegroup: 'G' }, error: null }),
      request_items: lines,
    });
    const body = { ...requestBody, items: [{ item_id: 'i1', quantity_requested: 1, lesson_ids: ['l1', 'l2'] }] };
    const response = await request(app).post('/api/requests').set(authHeader()).send(body);
    expect(response.status).toBe(201);
    // the database function only gets item and quantity
    expect(rpc).toHaveBeenCalledWith('create_request', expect.objectContaining({ p_items: [{ item_id: 'i1', quantity_requested: 1 }] }));
    expect(lines.update).toHaveBeenCalledWith({ lesson_ids: ['l1', 'l2'] });
  });

  // A lesson of another item can not be attached.
  it('refuses a lesson that belongs to a different item', async () => {
    const rpc = vi.spyOn(supabase, 'rpc');
    mockTables(supabase, {
      item_lessons: fakeQuery({ data: [{ id: 'l9', item_id: 'other-item' }], error: null }),
      users: fakeQuery({ data: { id: 'user-1', gradegroup: 'G' }, error: null }),
    });
    const body = { ...requestBody, items: [{ item_id: 'i1', quantity_requested: 1, lesson_ids: ['l9'] }] };
    const response = await request(app).post('/api/requests').set(authHeader()).send(body);
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  // A servant can bill an order only to a ministry they serve in.
  it('lets a servant pick one of their ministries for an order', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
    mockTables(supabase, {
      items: fakeQuery({ data: [{ id: 'i1', price: 10 }], error: null }),
      requests: fakeQuery({ data: null, error: null }),
      users: fakeQuery({ data: { id: 'user-1', full_name: 'T', gmail: 't@x.com', phone: '1', gradegroup: 'حضانة', gradegroups: ['حضانة', 'خرجين'] }, error: null }),
      request_items: fakeQuery({ data: [], error: null }),
    });
    const response = await request(app).post('/api/requests').set(authHeader()).send({ ...requestBody, gradegroup: 'خرجين' });
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith('create_request', expect.objectContaining({ p_gradegroup: 'خرجين' }));
  });

  it('refuses an order billed to a ministry the servant is not in', async () => {
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request_id: 'r1' }, error: null });
    mockTables(supabase, {
      users: fakeQuery({ data: { id: 'user-1', gradegroup: 'حضانة', gradegroups: ['حضانة'] }, error: null }),
    });
    const response = await request(app).post('/api/requests').set(authHeader()).send({ ...requestBody, gradegroup: 'شباب' });
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  // This proves conflicts are returned to clients as a 409 response.
  it('returns conflicts from request creation', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: false, conflicts: [{ item_id: 'i1', item_name: 'Chair', requested: 3, available_in_window: 1 }] }, error: null });
    const response = await request(app).post('/api/requests').set(authHeader()).send(requestBody);
    expect(response.status).toBe(409);
    expect(response.body.conflicts).toHaveLength(1);
  });

  // This proves RPC failures become server errors.
  it('returns 500 for a request RPC error', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: { message: 'boom' } });
    const response = await request(app).post('/api/requests').set(authHeader()).send({ ...requestBody, items: [{ item_id: 'i1', quantity_requested: 1 }] });
    expect(response.status).toBe(500);
  });

  // This proves a requester cannot discover another user's request.
  it("returns 404 for another requester's request", async () => {
    mockTables(supabase, { requests: fakeQuery({ data: requestRows({ requester_id: 'other-user' }), error: null }) });
    const response = await request(app).get(`/api/requests/${requestId}`).set(authHeader());
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Request not found' });
  });

  // This proves requesters receive their own request without the internal requester id.
  it('returns an own request without requester_id', async () => {
    mockTables(supabase, { requests: fakeQuery({ data: requestRows(), error: null }) });
    const response = await request(app).get(`/api/requests/${requestId}`).set(authHeader());
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty('requester_id');
  });

  // This proves request item photos expand both photo_url and photo_url_2.
  it('expands both photo_url and photo_url_2 on request items', async () => {
    vi.spyOn(supabase.storage, 'from').mockReturnValue({
      getPublicUrl: (filePath) => ({
        data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/item-photos/${filePath}` },
      }),
    });
    mockTables(supabase, {
      requests: fakeQuery({
        data: requestRows({
          request_items: [
            {
              id: 'ri-1',
              quantity_requested: 1,
              items: { id: 'i1', name: 'Mic', photo_url: 'a.jpg', photo_url_2: 'b.jpg' },
            },
          ],
        }),
        error: null,
      }),
    });
    const response = await request(app).get(`/api/requests/${requestId}`).set(authHeader());
    expect(response.status).toBe(200);
    expect(response.body.request_items[0].items.photo_url).toMatch(/\/item-photos\/a\.jpg$/);
    expect(response.body.request_items[0].items.photo_url_2).toMatch(/\/item-photos\/b\.jpg$/);
  });

  // This proves missing requests return 404.
  it('returns 404 for a missing request', async () => {
    mockTables(supabase, { requests: fakeQuery({ data: null, error: null }) });
    const response = await request(app).get(`/api/requests/${requestId}`).set(authHeader());
    expect(response.status).toBe(404);
  });

  // This proves manager request queries include requester contact details.
  it('uses the requester join for managers', async () => {
    const query = fakeQuery({ data: requestRows(), error: null });
    mockTables(supabase, { requests: query });
    await request(app).get(`/api/requests/${requestId}`).set(authHeader('manager'));
    expect(query.select.mock.calls[0][0]).toContain('requester:users!requests_requester_id_fkey');
  });

  // This proves requester queries omit the requester contact join.
  it('omits the requester join for requesters', async () => {
    const query = fakeQuery({ data: requestRows(), error: null });
    mockTables(supabase, { requests: query });
    await request(app).get(`/api/requests/${requestId}`).set(authHeader());
    expect(query.select.mock.calls[0][0]).not.toContain('requester:users!requests_requester_id_fkey');
  });

  // This proves the mine endpoint scopes results to the authenticated requester and paginates.
  it('lists my requests with pagination', async () => {
    const query = fakeQuery({ data: [], count: 0, error: null });
    mockTables(supabase, { requests: query });
    const response = await request(app).get('/api/requests/mine?page=2&pageSize=5').set(authHeader());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ data: [], total: 0, page: 2, pageSize: 5 });
    expect(query.eq).toHaveBeenCalledWith('requester_id', 'user-1');
    expect(query.range).toHaveBeenCalledWith(5, 9);
  });

  // This proves managers can filter all requests by status.
  it('filters manager requests by status', async () => {
    const query = fakeQuery({ data: [], count: 0, error: null });
    mockTables(supabase, { requests: query });
    await request(app).get('/api/requests?status=approved').set(authHeader('manager'));
    expect(query.eq).toHaveBeenCalledWith('status', 'approved');
  });

  // This proves cancelling another user's request is forbidden.
  it("rejects cancellation of another requester's request", async () => {
    mockTables(supabase, { requests: fakeQuery({ data: requestRows({ requester_id: 'other-user' }), error: null }) });
    const response = await request(app).patch(`/api/requests/${requestId}/cancel`).set(authHeader());
    expect(response.status).toBe(403);
  });

  // This proves cancelling a missing request returns 404.
  it('returns 404 when cancelling a missing request', async () => {
    mockTables(supabase, { requests: fakeQuery({ data: null, error: null }) });
    const response = await request(app).patch(`/api/requests/${requestId}/cancel`).set(authHeader());
    expect(response.status).toBe(404);
  });

  // This proves terminal request states cannot be cancelled.
  it.each(['prepared', 'completed', 'cancelled'])('rejects cancellation when status is %s', async (status) => {
    mockTables(supabase, { requests: fakeQuery({ data: requestRows({ status }), error: null }) });
    const response = await request(app).patch(`/api/requests/${requestId}/cancel`).set(authHeader());
    expect(response.status).toBe(400);
  });

  // This proves an approved request can be cancelled and writes the new status.
  it('cancels an approved request', async () => {
    const update = fakeQuery({ data: requestRows({ status: 'cancelled' }), error: null });
    mockTables(supabase, { requests: [fakeQuery({ data: requestRows(), error: null }), update] });
    const response = await request(app).patch(`/api/requests/${requestId}/cancel`).set(authHeader());
    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ status: 'cancelled' });
  });

  // This documents the current behavior that rejected requests can be cancelled.
  it('currently allows cancelling a rejected request', async () => {
    // ideally blocked
    mockTables(supabase, { requests: [fakeQuery({ data: requestRows({ status: 'rejected' }), error: null }), fakeQuery({ data: requestRows({ status: 'cancelled' }), error: null })] });
    const response = await request(app).patch(`/api/requests/${requestId}/cancel`).set(authHeader());
    expect(response.status).toBe(200);
  });

  // This proves status-change RPC results map to their documented HTTP outcomes.
  it.each([
    ['not_found', 404],
    ['unchanged', 400],
    ['invalid_status', 400],
    ['no_items', 409],
    ['conflict', 409],
  ])('maps status change result %s', async (code, expectedStatus) => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: false, code, conflicts: [] }, error: null });
    const response = await request(app).patch('/api/requests/abc/status').set(authHeader('manager')).send({ status: 'prepared' });
    expect(response.status).toBe(expectedStatus);
  });

  // This proves unexpected status-change results are explicit server errors.
  it('rejects unknown status-change results and RPC errors', async () => {
    quietConsole();
    vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({ data: { success: false, code: 'unknown' }, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    const first = await request(app).patch('/api/requests/abc/status').set(authHeader('manager')).send({ status: 'prepared' });
    const second = await request(app).patch('/api/requests/abc/status').set(authHeader('manager')).send({ status: 'prepared' });
    expect(first.body).toEqual({ error: 'Unexpected status change result' });
    expect(second.status).toBe(500);
  });

  // This proves a successful manager status change calls the correct RPC.
  it('changes a request status successfully', async () => {
    const changed = { id: 'abc', requester_id: 'u2', status: 'prepared', start_time: '2030-01-01', end_time: '2030-01-02' };
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, request: changed }, error: null });
    const response = await request(app).patch('/api/requests/abc/status').set(authHeader('manager')).send({ status: 'prepared' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual(changed);
    expect(rpc).toHaveBeenCalledWith('change_request_status', { p_request_id: 'abc', p_new_status: 'prepared' });
  });
});
