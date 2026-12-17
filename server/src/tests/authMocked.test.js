import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { createRequire } from 'module';
import { authHeader, quietConsole } from './helpers';
import { fakeQuery, mockTables } from './supabaseMock';

const require = createRequire(import.meta.url);
const app = require('../app');
const supabase = require('../config/supabase');

afterEach(() => vi.restoreAllMocks());

const registerBody = {
  full_name: ' Test User ',
  gmail: 'test@example.com',
  password: 'secret123',
  phone: '01012345678',
  gradegroup: 'G',
};

describe('mocked authentication API', () => {
  // This proves successful login issues a usable token without exposing the password hash.
  it('logs in successfully when the gmail casing differs', async () => {
    const passwordHash = await bcrypt.hash('secret123', 4);
    const lookup = fakeQuery({
      data: { id: 'user-1', full_name: 'Test', gmail: 'User@Example.com', password_hash: passwordHash, role: 'requester', phone: '1', gradegroup: 'G' },
      error: null,
    });
    mockTables(supabase, {
      users: lookup,
    });

    const response = await request(app).post('/api/auth/login').send({ gmail: 'USER@EXAMPLE.COM', password: 'secret123' });
    const payload = jwt.verify(response.body.token, 'test-secret');

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ id: 'user-1', gmail: 'user@example.com', role: 'requester' });
    expect(response.body.user.gmail).toBe('user@example.com');
    expect(lookup.ilike).toHaveBeenCalledWith('gmail', 'user@example.com');
    expect(response.body.user).not.toHaveProperty('password_hash');
  });

  // This proves wrong credentials do not reveal whether an account exists.
  it.each([
    ['wrong password', { data: { id: 'u', password_hash: bcrypt.hashSync('right', 4) }, error: null }, 'wrong'],
    ['unknown gmail', { data: null, error: null }, 'secret123'],
  ])('rejects %s with the same message', async (_name, result, password) => {
    mockTables(supabase, { users: fakeQuery(result) });
    const response = await request(app).post('/api/auth/login').send({ gmail: 'user@example.com', password });
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Invalid gmail or password' });
  });

  // This proves registration rejects a duplicate gmail.
  it('rejects an already taken gmail regardless of casing', async () => {
    const lookup = fakeQuery({ data: { id: 'x' }, error: null });
    mockTables(supabase, { users: [fakeQuery({ data: [], error: null }), lookup] });
    const response = await request(app).post('/api/auth/register').send({ ...registerBody, gmail: 'TEST@EXAMPLE.COM' });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Gmail already taken' });
    expect(lookup.ilike).toHaveBeenCalledWith('gmail', 'test@example.com');
  });

  // One account per mobile number, whatever format it was typed or stored in.
  it('rejects a phone number that is already registered', async () => {
    const phones = fakeQuery({ data: [{ id: 'x', phone: '+201012345678' }], error: null });
    mockTables(supabase, { users: phones });
    const response = await request(app).post('/api/auth/register').send({ ...registerBody, phone: '010 1234 5678' });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Phone already registered' });
    expect(phones.like).toHaveBeenCalledWith('phone', '%1012345678');
  });

  // This proves registration hashes passwords before inserting users, with the phone cleaned up.
  it('registers a user with a hashed password', async () => {
    const lookup = fakeQuery({ data: null, error: null });
    const insert = fakeQuery({ data: { id: 'u1', full_name: 'Test User', gmail: registerBody.gmail, role: 'requester', gradegroup: 'G' }, error: null });
    mockTables(supabase, { users: [fakeQuery({ data: [], error: null }), lookup, insert] });
    const response = await request(app).post('/api/auth/register').send(registerBody);
    const inserted = insert.insert.mock.calls[0][0];

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty('token');
    expect(response.body).toHaveProperty('user');
    expect(lookup.ilike).toHaveBeenCalledWith('gmail', 'test@example.com');
    expect(inserted.gmail).toBe('test@example.com');
    expect(inserted.phone).toBe('01012345678');
    expect(inserted.password_hash).not.toBe(registerBody.password);
    expect(inserted.password_hash).toMatch(/^\$2/);
  });

  // A servant who serves in two ministries registers with both; the first is the main one.
  it('registers a servant in several ministries', async () => {
    const insert = fakeQuery({ data: { id: 'u1', role: 'requester', gradegroup: 'حضانة' }, error: null });
    mockTables(supabase, { users: [fakeQuery({ data: [], error: null }), fakeQuery({ data: null, error: null }), insert] });
    const response = await request(app).post('/api/auth/register')
      .send({ ...registerBody, gradegroup: 'حضانة', gradegroups: ['حضانة', 'كورال العائلة المقدسة', 'حضانة', ' '] });
    expect(response.status).toBe(201);
    const inserted = insert.insert.mock.calls[0][0];
    expect(inserted.gradegroup).toBe('حضانة');
    expect(inserted.gradegroups).toEqual(['حضانة', 'كورال العائلة المقدسة']);
  });

  // Email is optional: registering with only a phone number works.
  it('registers without an email', async () => {
    const insert = fakeQuery({ data: { id: 'u1', role: 'requester' }, error: null });
    mockTables(supabase, { users: [fakeQuery({ data: [], error: null }), insert] });
    const { gmail: _ignored, ...body } = registerBody;
    const response = await request(app).post('/api/auth/register').send(body);
    expect(response.status).toBe(201);
    expect(insert.insert.mock.calls[0][0].gmail).toBeNull();
  });

  // Sign in with the mobile number in any common format.
  it('logs in with a phone number', async () => {
    const passwordHash = await bcrypt.hash('secret123', 4);
    const lookup = fakeQuery({ data: [{ id: 'user-1', full_name: 'Test', gmail: null, password_hash: passwordHash, role: 'requester', phone: '01012345678', gradegroup: 'G' }], error: null });
    mockTables(supabase, { users: lookup });
    const response = await request(app).post('/api/auth/login').send({ phone: '+20 101 234 5678', password: 'secret123' });
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe('user-1');
    expect(response.body.user).not.toHaveProperty('password_hash');
  });

  it('does not let a removed account sign in', async () => {
    const lookup = fakeQuery({ data: [{ id: 'u', phone: '01012345678', is_active: false, password_hash: bcrypt.hashSync('secret123', 4) }], error: null });
    mockTables(supabase, { users: lookup });
    const response = await request(app).post('/api/auth/login').send({ phone: '01012345678', password: 'secret123' });
    expect(response.status).toBe(401);
  });

  it('rejects a wrong password for a phone number', async () => {
    const lookup = fakeQuery({ data: [{ id: 'u', phone: '01012345678', password_hash: bcrypt.hashSync('right', 4) }], error: null });
    mockTables(supabase, { users: lookup });
    const response = await request(app).post('/api/auth/login').send({ phone: '01012345678', password: 'wrong' });
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Invalid phone or password' });
  });

  // Two old accounts on one number: the one whose password matches signs in, managers first.
  it('picks the account whose password matches when a number is shared', async () => {
    const a = { id: 'req', role: 'requester', phone: '01012345678', password_hash: bcrypt.hashSync('secret123', 4) };
    const b = { id: 'mgr', role: 'manager', phone: '+201012345678', password_hash: bcrypt.hashSync('secret123', 4) };
    mockTables(supabase, { users: fakeQuery({ data: [a, b], error: null }) });
    const response = await request(app).post('/api/auth/login').send({ phone: '01012345678', password: 'secret123' });
    expect(response.body.user.id).toBe('mgr');
  });

  // This documents that the manager-registration route currently requires authentication.
  it('currently rejects manager registration without a token', async () => {
    mockTables(supabase, { users: fakeQuery({ data: null, error: null }) });
    const response = await request(app).post('/api/auth/register-manager').send(registerBody);
    expect(response.status).toBe(401);
  });

  // This proves profile updates reject a gmail owned by another user.
  it('rejects a profile gmail already owned by another user', async () => {
    mockTables(supabase, {
      users: [fakeQuery({ data: [], error: null }), fakeQuery({ data: { id: 'other' }, error: null })],
    });
    const response = await request(app).put('/api/auth/profile').set(authHeader()).send({ full_name: ' Ann ', gmail: 'new@x.com', phone: '01012345678', gradegroup: 'G' });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Gmail already taken' });
  });

  it('rejects a profile phone already owned by another user', async () => {
    mockTables(supabase, { users: fakeQuery({ data: [{ id: 'other', phone: '01012345678' }], error: null }) });
    const response = await request(app).put('/api/auth/profile').set(authHeader()).send({ full_name: 'Ann', phone: '01012345678', gradegroup: 'G' });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Phone already registered' });
  });

  // This proves profile names are trimmed before persistence, and email can be cleared.
  it('updates a profile and trims the full name', async () => {
    const update = fakeQuery({ data: { id: 'user-1', full_name: 'Ann', gmail: null }, error: null });
    mockTables(supabase, { users: [fakeQuery({ data: [{ id: 'user-1', phone: '01012345678' }], error: null }), update] });
    const response = await request(app).put('/api/auth/profile').set(authHeader()).send({ full_name: ' Ann ', gmail: '', phone: '01012345678', gradegroup: 'G' });
    expect(response.status).toBe(200);
    expect(update.update).toHaveBeenCalledWith({ full_name: 'Ann', gmail: null, phone: '01012345678', gradegroup: 'G', gradegroups: ['G'] });
  });

  // This proves grade groups are trimmed and blank names are omitted.
  it('returns cleaned grade groups without authentication', async () => {
    mockTables(supabase, { gradegroup: fakeQuery({ data: [{ name: 'Grade 1 ' }, { name: '  ' }, { name: 'Grade 2' }], error: null }) });
    const response = await request(app).get('/api/gradegroups');
    expect(response.status).toBe(200);
    expect(response.body).toEqual(['Grade 1', 'Grade 2']);
  });

  // This proves grade group database failures are surfaced as HTTP 500.
  it('returns 500 when grade groups cannot be loaded', async () => {
    quietConsole();
    mockTables(supabase, { gradegroup: fakeQuery({ data: null, error: { message: 'boom' } }) });
    const response = await request(app).get('/api/gradegroups');
    expect(response.status).toBe(500);
  });
});
