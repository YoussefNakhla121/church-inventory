import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';
import { authHeader, quietConsole } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

// This file runs the real column check (the other tests assume the full schema).
process.env.SCHEMA_PROBE = '1';
const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

afterEach(() => vi.restoreAllMocks());

const missing = () => fakeQuery({ data: null, error: { message: 'column does not exist' } });

describe('before the v2 SQL file is run', () => {
  // The site must keep working on the original database: no optional columns are read.
  it('lists my requests without the optional columns', async () => {
    quietConsole();
    const list = fakeQuery({ data: [], error: null });
    mockTables(supabase, {
      users: [fakeQuery({ data: { id: 'user-1', role: 'requester' }, error: null }), missing(), missing()],
      items: missing(),
      requests: [missing(), list],
    });
    const res = await request(app).get('/api/my-requests').set(authHeader('requester'));
    expect(res.status).toBe(200);
    const cols = list.select.mock.calls[0][0];
    expect(cols).not.toMatch(/\btitle\b/);
    expect(cols).not.toMatch(/\bpaid\b/);
    expect(cols).not.toMatch(/name_en/);
  });

  // Billing needs the paid column: a clear message instead of a database error.
  it('explains that billing needs the SQL file', async () => {
    const res = await request(app).get('/api/admin/billing').set(authHeader('manager'));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NEEDS_MIGRATION');
  });
});
