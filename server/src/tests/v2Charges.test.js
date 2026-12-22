import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

const ok = (data) => fakeQuery({ data, error: null });
const ACCOUNT = 'ابتدائي يوم الجمعة';
const groups = () => ok([{ name: 'اول وتاني', account_name: ACCOUNT }]);

beforeEach(() => vi.restoreAllMocks());

describe('manual items billed to a ministry account', () => {
  it('adds one, priced per unit × quantity', async () => {
    const charges = [ok({ id: 'c1', account: ACCOUNT, description: 'كابل HDMI', unit_price: '25', quantity: 2, ideas: 3, charged_on: '2026-12-20', note: null })];
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'manager' }), gradegroup: groups(), ministry_charges: charges });
    const res = await request(app).post('/api/admin/charges').set(authHeader('manager'))
      .send({ account: ACCOUNT, description: ' كابل HDMI ', unit_price: 25, quantity: 2, ideas: 3, charged_on: '2026-12-20' });
    expect(res.status).toBe(201);
    expect(charges[0].insert).toHaveBeenCalledWith(expect.objectContaining({ account: ACCOUNT, description: 'كابل HDMI', unit_price: 25, quantity: 2, ideas: 3, charged_on: '2026-12-20' }));
    expect(res.body.charge.amount).toBe(150);
  });

  it('refuses a missing name, an unknown ministry, a bad price or quantity', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'manager' }), gradegroup: groups() });
    const post = (b) => request(app).post('/api/admin/charges').set(authHeader('manager')).send({ account: ACCOUNT, description: 'x', unit_price: 5, quantity: 1, ...b });
    expect((await post({ description: '  ' })).status).toBe(400);
    expect((await post({ account: 'مش موجودة' })).status).toBe(400);
    expect((await post({ unit_price: '' })).status).toBe(400);
    expect((await post({ unit_price: -1 })).status).toBe(400);
    expect((await post({ quantity: 0 })).status).toBe(400);
    expect((await post({ quantity: 1.5 })).status).toBe(400);
    expect((await post({ ideas: 0 })).status).toBe(400);
    expect((await post({ ideas: 100 })).status).toBe(400);
  });

  it('is for managers only', async () => {
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'requester' }), gradegroup: groups() });
    const res = await request(app).post('/api/admin/charges').set(authHeader('requester')).send({ account: ACCOUNT, description: 'x', unit_price: 5 });
    expect(res.status).toBe(403);
  });

  it('deletes one', async () => {
    const charges = [ok({ id: 'c1' }), ok(null)];
    mockTables(supabase, { users: ok({ id: 'user-1', role: 'manager' }), ministry_charges: charges });
    const res = await request(app).delete('/api/admin/charges/c1').set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(charges[1].delete).toHaveBeenCalled();
  });

  const tables = () => ({
    users: ok({ id: 'user-1', role: 'manager' }), gradegroup: groups(),
    requests: ok([{ id: 'a', start_time: '2026-12-18T07:00:00Z', end_time: '2026-12-18T09:00:00Z', notes: '', status: 'completed', gradegroup: 'اول وتاني', total_price: 180,
      request_items: [{ quantity_requested: 2, unit_price: 90, items: { id: 'i1', name: 'بروجكتور', price: 45 } }] }]),
    ministry_payments: ok([{ id: 'p1', account: ACCOUNT, amount: '100', paid_on: '2026-12-20', request_ids: [] }]),
    ministry_charges: ok([{ id: 'c1', account: ACCOUNT, description: 'كابل HDMI', unit_price: '25', quantity: 2, charged_on: '2026-12-19', note: '', created_at: '2026-12-19T10:00:00Z' }]),
  });

  it('shows in the statement lines and totals', async () => {
    mockTables(supabase, tables());
    const res = await request(app).get('/api/statement?account=' + encodeURIComponent(ACCOUNT)).set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(res.body.lines.map((l) => [l.item, l.unit, l.qty])).toEqual([['بروجكتور', 45, 2], ['كابل HDMI', 25, 2]]);
    expect(res.body.lines[1].manual).toBe(true);
    expect(res.body.totals).toEqual({ rentals: 230, paid: 100, due: 130 });
  });

  it('shows in the Excel statement without changing the catalogue', async () => {
    const ExcelJS = require('exceljs');
    mockTables(supabase, tables());
    const res = await request(app).get('/api/statement.xlsx?account=' + encodeURIComponent(ACCOUNT)).set(authHeader('manager'))
      .buffer(true).parse((r, cb) => { const d = []; r.on('data', (c) => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const rent = wb.getWorksheet('الإيجارات');
    expect(rent.getCell('B2').value).toBe('بروجكتور');
    expect(rent.getCell('B3').value).toBe('كابل HDMI');
    expect(rent.getCell('F3').value.formula).toBe('IF(OR(C3="",D3=""),"",C3*D3*IF(E3="",1,E3))');
    expect(wb.getWorksheet('كشف الحساب').getCell('B2').value.result).toBe(130);
  });

  it('adds to what the ministry still owes, even with no requests', async () => {
    mockTables(supabase, {
      users: ok([]), gradegroup: groups(),
      requests: ok([]), ministry_payments: ok([]),
      ministry_charges: ok([{ account: ACCOUNT, unit_price: '25', quantity: 2 }]),
    });
    const res = await request(app).get('/api/admin/billing').set(authHeader('manager'));
    expect(res.status).toBe(200);
    expect(res.body.billing).toEqual([expect.objectContaining({ ministry: ACCOUNT, due: 50, manual: 50, count: 0 })]);
  });

  it('keeps the unit price fixed and shows the ideas in their own column', async () => {
    const ExcelJS = require('exceljs');
    const t = tables();
    t.requests = ok([{ id: 'a', start_time: '2026-12-18T07:00:00Z', end_time: '2026-12-18T09:00:00Z', notes: '', status: 'completed', gradegroup: 'اول وتاني', total_price: 100,
      request_items: [{ quantity_requested: 1, unit_price: 100, ideas: 2, items: { id: 'i2', name: 'سماعة صغيرة', price: 50 } }] }]);
    mockTables(supabase, t);
    const url = '/api/statement.xlsx?account=' + encodeURIComponent(ACCOUNT);
    const res = await request(app).get(url).set(authHeader('manager'))
      .buffer(true).parse((r, cb) => { const d = []; r.on('data', (c) => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const rent = wb.getWorksheet('الإيجارات');
    expect([rent.getCell('B2').value, rent.getCell('C2').value, rent.getCell('D2').value, rent.getCell('E2').value]).toEqual(['سماعة صغيرة', 50, 1, 2]);
    expect(rent.getCell('F2').value.result).toBe(100);
    // the manual item has no ideas: it counts once
    expect(rent.getCell('E3').value).toBe(1);
    expect(wb.getWorksheet('كشف الحساب').getCell('B2').value.result).toBe(100 + 50 - 100);
  });

  it('shows a plain hourly booking as price of one hour × hours (50 × 1 × 2 = 100)', async () => {
    const t = tables();
    t.requests = ok([{ id: 'a', start_time: '2026-12-25T07:00:00Z', end_time: '2026-12-25T09:00:00Z', notes: '', status: 'completed', gradegroup: 'اول وتاني', total_price: 100,
      request_items: [{ quantity_requested: 1, unit_price: 100, items: { id: 'i2', name: 'سماعة', price: 50 } }] }]);
    mockTables(supabase, t);
    const res = await request(app).get('/api/statement?account=' + encodeURIComponent(ACCOUNT)).set(authHeader('manager'));
    expect(res.body.lines.find((l) => l.item === 'سماعة')).toEqual(expect.objectContaining({ unit: 50, qty: 1, ideas: 2 }));
    expect(res.body.totals.rentals).toBe(100 + 50);
  });

  it('expands the Excel summary SUM ranges past default caps when there are many rows', async () => {
    const ExcelJS = require('exceljs');
    const { statementWorkbook } = require('../utils/statement');
    const lines = Array.from({ length: 2010 }, (_, k) => ({ date: '2026-12-01T10:00:00Z', item: `Item ${k}`, unit: 10, qty: 1, ideas: 1 }));
    const payments = Array.from({ length: 505 }, () => ({ paid_on: '2026-12-02', amount: 1 }));
    const buf = await statementWorkbook({ account: ACCOUNT, lines, payments });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const sum = wb.getWorksheet('كشف الحساب');
    expect(sum.getCell('B2').value.formula).toBe("SUM('الإيجارات'!$F$2:$F$2011)-SUM('المدفوعات'!$B$2:$B$506)");
    expect(sum.getCell('B2').value.result).toBe(2010 * 10 - 505);
  });
});
