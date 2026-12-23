import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'module';

process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_SERVICE_KEY = 'fake-key';

const require = createRequire(import.meta.url);
const supabase = require('../config/supabase');
const transporter = require('../config/mailer');
const { escapeHtml, isValidEmail, fmtDate, sendNewRequestEmails } = require('../utils/emails');
import { fakeQuery, mockTables } from './supabaseMock';

afterEach(() => vi.restoreAllMocks());

describe('isValidEmail', () => {
  it.each([
    'user@example.com',
    'first.last+tag@example.co.uk',
    'USER@EXAMPLE.COM',
  ])('accepts %s', (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  it.each([
    'plainaddress',
    'user@',
    '@example.com',
    'user@example',
    'user name@example.com',
    'user@example.com ',
    '',
    null,
    undefined,
  ])('rejects %s', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });
});

describe('escapeHtml', () => {
  it('escapes HTML special characters and handles nullish values', () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
    );
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });
});

describe('fmtDate', () => {
  it('formats a UTC date in Cairo winter time (UTC+2)', () => {
    expect(fmtDate('2024-01-05T11:07:00Z')).toBe('Jan 05, 2024, 01:07 PM');
  });

  it('formats a UTC date crossing midnight into Cairo time', () => {
    expect(fmtDate('2024-12-30T22:00:00Z')).toBe('Dec 31, 2024, 12:00 AM');
  });
});

describe('sendNewRequestEmails', () => {
  it('skips deactivated managers and escapes HTML in email body', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const sendMail = vi.spyOn(transporter, 'sendMail').mockResolvedValue({ messageId: 'm1' });
    mockTables(supabase, {
      users: [
        fakeQuery({
          data: [
            { id: 'm-active', full_name: 'Active', gmail: 'active@example.com', is_active: true },
            { id: 'm-off', full_name: 'Inactive', gmail: 'inactive@example.com', is_active: false },
          ],
          error: null,
        }),
        fakeQuery({
          data: { id: 'u1', full_name: '<b>Bob</b>', gmail: 'bob@example.com', phone: '0100', gradegroup: 'G&1' },
          error: null,
        }),
      ],
      items: fakeQuery({ data: [{ id: 'i1', name: '<img src=x onerror=alert(1)>' }], error: null }),
    });
    try {
      await sendNewRequestEmails(
        'r1',
        { start_time: '2024-01-05T11:00:00Z', end_time: '2024-01-05T13:00:00Z', notes: '<script>x</script>', status: 'approved' },
        'u1',
        [{ item_id: 'i1', quantity_requested: 2 }]
      );
      expect(sendMail).toHaveBeenCalledTimes(2);
      const recipients = sendMail.mock.calls.map(([msg]) => msg.to);
      expect(recipients).toContain('active@example.com');
      expect(recipients).toContain('bob@example.com');
      expect(recipients).not.toContain('inactive@example.com');
      const managerHtml = sendMail.mock.calls.find(([msg]) => msg.to === 'active@example.com')[0].html;
      expect(managerHtml).toContain('&lt;b&gt;Bob&lt;/b&gt;');
      expect(managerHtml).toContain('&lt;script&gt;x&lt;/script&gt;');
      expect(managerHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(managerHtml).toContain('Jan 05, 2024, 01:00 PM');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
