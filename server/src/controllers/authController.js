const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { schema } = require('../utils/schema');
const { cleanPhone, phoneTail, isValidPhone } = require('../utils/phone');

const SALT_ROUNDS = 10;
const JWT_EXPIRES_IN = '7d';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (u) => jwt.sign(
  { id: u.id, gmail: u.gmail ? String(u.gmail).toLowerCase() : null, role: u.role },
  process.env.JWT_SECRET,
  { expiresIn: JWT_EXPIRES_IN }
);

/** Active users whose phone is the same number (stored as 01…, +201… or with spaces). Removed users don't count. */
const usersWithPhone = async (phone, columns = '*') => {
  const tail = phoneTail(phone);
  if (tail.length < 8) return { data: [], error: null };
  const { data, error } = await supabase.from('users').select(columns).like('phone', `%${tail}`);
  if (error) return { data: null, error };
  return { data: (data || []).filter((u) => u.is_active !== false && cleanPhone(u.phone) === cleanPhone(phone)), error: null };
};

/** The ministries a person serves in: the main one (gradegroup) first, then the others (gradegroups). */
const groupsOf = (input) => {
  const list = [input?.gradegroup, ...(Array.isArray(input?.gradegroups) ? input.gradegroups : [])]
    .map((g) => String(g || '').trim()).filter(Boolean);
  return [...new Set(list)].slice(0, 8);
};

/**
 * Validates and creates an account. Returns { status, body } (body.user on success).
 * extra: more columns to set (e.g. is_coordinator when an admin creates a coordinator).
 */
const createAccount = async (input, role, extra = {}) => {
  const { full_name, gmail, password, title } = input || {};
  const groups = groupsOf(input);
  const gradegroup = groups[0];
  const trimmedFullName = full_name?.trim();
  const normalizedGmail = gmail?.trim().toLowerCase() || null;
  const phone = cleanPhone(input?.phone);

  if (!trimmedFullName || !password || !phone || !gradegroup) {
    return { status: 400, body: { error: 'full_name, phone, password and grade_group are required' } };
  }
  if (!isValidPhone(phone)) return { status: 400, body: { error: 'Invalid phone number' } };
  if (String(password).length < 6) return { status: 400, body: { error: 'password must be at least 6 characters' } };
  if (normalizedGmail && !EMAIL.test(normalizedGmail)) return { status: 400, body: { error: 'Invalid email address' } };

  const samePhone = await usersWithPhone(phone);
  if (samePhone.error) return { status: 500, body: { error: samePhone.error.message } };
  if (samePhone.data.length) return { status: 400, body: { error: 'Phone already registered' } };

  if (normalizedGmail) {
    const { data: existing, error: lookupError } = await supabase
      .from('users').select('id').ilike('gmail', normalizedGmail).maybeSingle();
    if (lookupError) return { status: 500, body: { error: lookupError.message } };
    if (existing) return { status: 400, body: { error: 'Gmail already taken' } };
  }

  const password_hash = await bcrypt.hash(String(password), SALT_ROUNDS);
  const withTitle = [0, 1].includes(title) && (await schema()).title;
  const { data: newUser, error: insertError } = await supabase
    .from('users')
    .insert({
      full_name: trimmedFullName, gmail: normalizedGmail, password_hash, phone, role, gradegroup,
      ...((await schema()).userGroups ? { gradegroups: groups } : {}),
      ...(withTitle ? { title } : {}),
      ...extra,
    })
    .select('id, full_name, gmail, role, gradegroup, phone')
    .single();
  if (insertError) return { status: 500, body: { error: insertError.message } };
  return { status: 201, body: { user: newUser } };
};

const createUser = async (req, res, role) => {
  try {
    const r = await createAccount(req.body, role);
    if (r.status !== 201) return res.status(r.status).json(r.body);
    return res.status(201).json({ token: signToken(r.body.user), user: r.body.user });
  } catch (err) {
    console.error('register error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * POST /api/auth/register
 * Body: { full_name, phone, password, gradegroup, gmail? , title? }
 */
const register = (req, res) => createUser(req, res, 'requester');

/**
 * POST /api/auth/register-manager
 * Body: { full_name, phone, password, gradegroup, gmail? }
 */
const registerManager = (req, res) => createUser(req, res, 'manager');

/**
 * POST /api/auth/login
 * Body: { phone, password } — or { gmail, password } for accounts that sign in with email.
 * A "phone" value containing "@" is treated as an email.
 */
const login = async (req, res) => {
  try {
    const { password } = req.body;
    const id = String(req.body.phone || req.body.gmail || '').trim();
    const byEmail = id.includes('@');

    if (!id || !password) {
      return res.status(400).json({ error: 'phone and password are required' });
    }

    let candidates;
    if (byEmail) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .ilike('gmail', id.toLowerCase())
        .maybeSingle();
      if (error) return res.status(500).json({ error: error.message });
      candidates = data && data.is_active !== false ? [data] : [];
    } else {
      const { data, error } = await usersWithPhone(id);
      if (error) return res.status(500).json({ error: error.message });
      candidates = data;
    }

    // Several old accounts may share a number: the one whose password matches signs in (managers first).
    const matches = [];
    for (const u of candidates) {
      if (await bcrypt.compare(password, u.password_hash)) matches.push(u);
    }
    const user = matches.find((u) => u.role === 'manager') || matches[0];

    if (!user) {
      return res.status(401).json({ error: byEmail ? 'Invalid gmail or password' : 'Invalid phone or password' });
    }

    return res.status(200).json({
      token: signToken(user),
      user: { id: user.id, full_name: user.full_name, gmail: user.gmail ? user.gmail.toLowerCase() : null, role: user.role, phone: user.phone, gradegroup: user.gradegroup },
    });
  } catch (err) {
    console.error('login error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * PUT /api/auth/profile
 * Body: { full_name, phone, gradegroup, gmail?, title? }
 * Headers: Authorization: Bearer <token>
 */
const updateProfile = async (req, res) => {
  try {
    const { full_name, title } = req.body;
    const groups = groupsOf(req.body);
    const gradegroup = groups[0];
    const trimmedFullName = full_name?.trim();
    const gmail = req.body.gmail?.trim().toLowerCase() || null;
    const phone = cleanPhone(req.body.phone);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // ── Validate required fields (email is optional) ─────────────────────────
    if (!trimmedFullName || !phone || !gradegroup) {
      return res.status(400).json({ error: 'full_name, phone, and gradegroup are required' });
    }

    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Invalid phone number' });
    }

    if (gmail && !EMAIL.test(gmail)) {
      return res.status(400).json({ error: 'Invalid email address' });
    }

    // ── Phone and email must not belong to someone else ──────────────────────
    const samePhone = await usersWithPhone(phone);
    if (samePhone.error) return res.status(500).json({ error: samePhone.error.message });
    if (samePhone.data.some((u) => u.id !== userId)) {
      return res.status(400).json({ error: 'Phone already registered' });
    }

    if (gmail) {
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .ilike('gmail', gmail)
        .maybeSingle();

      if (existing && existing.id !== userId) {
        return res.status(400).json({ error: 'Gmail already taken' });
      }
    }

    // ── Update user profile ───────────────────────────────────────────────────
    const withTitle = (title === null || [0, 1].includes(title)) && (await schema()).title;
    const { data: updatedUser, error: updateError } = await supabase
      .from('users')
      .update({
        full_name: trimmedFullName, gmail, phone, gradegroup,
        ...((await schema()).userGroups ? { gradegroups: groups } : {}),
        ...(withTitle ? { title } : {}),
      })
      .eq('id', userId)
      .select('id, full_name, gmail, role, phone, gradegroup')
      .single();

    if (updateError) {
      return res.status(500).json({ error: updateError.message });
    }

    return res.status(200).json({ user: updatedUser });
  } catch (err) {
    console.error('updateProfile error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = { register, registerManager, login, updateProfile, createAccount };
