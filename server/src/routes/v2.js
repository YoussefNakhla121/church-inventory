/**
 * API for the v2 interface (the new design), built on the original database.
 *
 * The original endpoints (auth, items, requests, comments, condition reports, grade groups)
 * are unchanged and still used by the v2 interface for everything they already do:
 * registering, logging in, profile, creating requests (Postgres RPC + emails), status changes,
 * cancelling, comments and condition reports. This router only adds what the new design needs:
 * public catalogue, item history, the coordinator's ministry account, billing, user management,
 * photo upload, Excel import with duplicate check and a keep-alive for the free Supabase plan.
 */
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const supabase = require('../config/supabase');
const { collisionBounds } = require('../utils/booking');
const auth = require('../middleware/auth');
const requireManager = require('../middleware/requireManager');
const { uploadToStorage, photoUrl, removeFromStorage } = require('../utils/storage');
const { invalidateItems, invalidateAvailability } = require('../utils/cacheKeys');
const { norm, dupKey, toEn } = require('../utils/text');
const { schema, MIGRATION_MESSAGE } = require('../utils/schema');
const { statementWorkbook, paymentsWorkbook } = require('../utils/statement');
const { billableHours } = require('../utils/pricing');
const { sortCatalog } = require('../utils/catalogOrder');
const { useAtomicRpcs, isMissingRpc } = require('../utils/rpc');

const router = express.Router();

// Statuses that hold stock (same rule as the original availability check).
const HOLDING = ['approved', 'prepared'];
// Statuses that are billed to a ministry.
const BILLABLE = ['approved', 'prepared', 'completed'];
const MAX_PHOTOS = 10;
const MAX_UPLOAD_BYTES = 1024 * 1024; // same 1 MB cap as the original multer limit

// ── helpers ──────────────────────────────────────────────────────────────────
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
const must = ({ data, error }) => { if (error) throw error; return data; };

const optionalAuth = (req, _res, next) => {
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) {
    try { req.user = jwt.verify(h.slice(7), process.env.JWT_SECRET); } catch { /* treated as guest */ }
  }
  next();
};

/** Loads the signed-in user's current row (role and coordinator flag can change after login). */
const loadMe = async (req) => {
  if (!req.user?.id) return null;
  if (req.me !== undefined) return req.me;
  const { data } = await supabase.from('users').select('*').eq('id', req.user.id).maybeSingle();
  // a removed (deactivated) account is treated as signed out
  req.me = data && data.is_active !== false ? data : null;
  return req.me;
};

const canSeePrice = (u) => !!u && (u.role === 'manager' || u.is_coordinator === true);
const isManager = (u) => !!u && u.role === 'manager';

const publicUser = (u) => u && ({
  id: u.id, full_name: u.full_name, gmail: u.gmail, phone: u.phone, role: u.role,
  gradegroup: u.gradegroup, gradegroups: ministriesOf(u), title: u.title ?? null, is_coordinator: u.is_coordinator === true,
  coordinator_groups: Array.isArray(u.coordinator_groups) ? u.coordinator_groups : [], created_at: u.created_at,
});

/** Every ministry the person serves in (the first is the main one). */
const ministriesOf = (u) => {
  const list = [u?.gradegroup, ...(Array.isArray(u?.gradegroups) ? u.gradegroups : [])].filter((g) => g && g !== 'N/A');
  return [...new Set(list)];
};

const userLabel = (u) => (u ? `${u.title === 0 ? 'أنكل ' : u.title === 1 ? 'ميس ' : ''}${u.full_name || ''}`.trim() : '');

const photoPaths = (i) => [i.photo_url, i.photo_url_2, ...(Array.isArray(i.more_photos) ? i.more_photos : [])].filter(Boolean);

const shapeItem = (i, me, available, lessons) => ({
  id: i.id,
  name_ar: i.name,
  name_en: i.name_en || toEn(i.name),
  name_en_custom: !!i.name_en,
  description: i.description || '',
  category: i.category || '',
  total_quantity: i.total_quantity,
  available: available ?? i.total_quantity,
  is_active: i.is_active !== false,
  images: photoPaths(i).map((p) => photoUrl(p)),
  ...(isManager(me) ? { image_paths: photoPaths(i) } : {}),
  ...(canSeePrice(me) ? { price: Number(i.price || 0) } : {}),
  ...(lessons?.length ? { lessons } : {}),
});

/** Columns to read for a request; optional v2 columns only when the database has them. */
const requestSelect = (sc) => `
  id, requester_id, start_time, end_time, notes, status, gradegroup, total_price,${sc.paid ? ' paid, paid_at,' : ''}
  rejection_reason, rejection_detail, created_at,
  requester:users!requests_requester_id_fkey ( id, full_name, gmail, phone, gradegroup${sc.title ? ', title' : ''} ),
  request_items ( id, quantity_requested,${sc.orderLessons ? ' lesson_ids,' : ''}${sc.ideas ? ' ideas,' : ''} items ( id, name,${sc.nameEn ? ' name_en,' : ''} photo_url ) )`;

const needs = async (res, key) => {
  const sc = await schema();
  if (!sc[key]) { fail(res, 409, MIGRATION_MESSAGE, { code: 'NEEDS_MIGRATION' }); return null; }
  return sc;
};

/** id → lesson, for every lesson picked on the given requests (one query, none when nobody picked a lesson). */
const lessonMapFor = async (rows) => {
  const ids = [...new Set((rows || []).flatMap((r) => (r.request_items || []).flatMap((ri) => ri.lesson_ids || [])))];
  if (!ids.length) return {};
  const found = must(await supabase.from('item_lessons').select('id, title, number, testament').in('id', ids));
  return Object.fromEntries((found || []).map((l) => [l.id, l]));
};

const shapeRequest = (r, { price, contact, lessons = {} }) => ({
  id: r.id,
  start: r.start_time,
  end: r.end_time,
  notes: r.notes || '',
  status: r.status,
  ministry: r.gradegroup || r.requester?.gradegroup || null,
  created_at: r.created_at,
  rejection_detail: r.rejection_detail || null,
  items: (r.request_items || []).map((ri) => ({
    id: ri.items?.id || null,
    name_ar: ri.items?.name || null,
    name_en: ri.items ? ri.items.name_en || toEn(ri.items.name) : null,
    image: photoUrl(ri.items?.photo_url),
    quantity: ri.quantity_requested,
    ...(contact ? { ideas: ri.ideas ?? null } : {}),
    ...((ri.lesson_ids || []).length ? { lessons: ri.lesson_ids.map((id) => lessons[id]).filter(Boolean) } : {}),
  })),
  user: r.requester ? {
    id: r.requester.id,
    label: userLabel(r.requester),
    name: r.requester.full_name || '',
    title: r.requester.title ?? null,
    ...(contact ? { phone: r.requester.phone, email: r.requester.gmail } : {}),
  } : null,
  ...(contact ? { hours: billableHours(new Date(r.start_time), new Date(r.end_time)) } : {}),
  ...(price ? { fee: Number(r.total_price || 0), paid: r.paid === true, paid_at: r.paid_at || null } : {}),
});

/** Units of each item held by approved/prepared requests overlapping [start, end). */
const reservedByItem = async (startIso, endIso) => {
  // includes the 30-minute return buffer around every booking
  const b = collisionBounds(startIso, endIso);
  const totals = {};
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const rows = must(await supabase
      .from('request_items')
      .select('item_id, quantity_requested, requests!inner()')
      .in('requests.status', HOLDING)
      .lt('requests.start_time', b.startBefore)
      .gt('requests.end_time', b.endAfter)
      .range(offset, offset + pageSize - 1));
    for (const r of rows || []) totals[r.item_id] = (totals[r.item_id] || 0) + r.quantity_requested;
    if (!rows || rows.length < pageSize) break;
  }
  return totals;
};

const parseWindow = (q) => {
  if (!q.start || !q.end) {
    const now = new Date();
    return { start: now, end: new Date(now.getTime() + 60 * 1000), now: true };
  }
  const start = new Date(q.start), end = new Date(q.end);
  if (isNaN(start) || isNaN(end) || end <= start) return null;
  return { start, end, now: false };
};

const requireCoordOrManager = ah(async (req, res, next) => {
  const me = await loadMe(req);
  if (!me) return fail(res, 401, 'Authorization token required');
  if (!canSeePrice(me)) return fail(res, 403, 'Access denied');
  next();
});

const effectiveGradegroup = (r) => r.gradegroup || r.requester?.gradegroup || null;

/**
 * Ministry accounts: a grade group can bill to another account (gradegroup.account_name),
 * e.g. 1st–6th primary all go to «ابتدائي يوم الجمعة». Empty = the grade group is its own account.
 */
const loadAccounts = async () => {
  let { data, error } = await supabase.from('gradegroup').select('name, account_name');
  if (error) ({ data, error } = await supabase.from('gradegroup').select('name'));
  const map = new Map();
  for (const g of data || []) if (g.name && g.account_name) map.set(String(g.name).trim(), String(g.account_name).trim());
  return map;
};
const accountOf = (map, g) => (g ? map.get(g) || g : null);
/** The accounts a coordinator looks after: the ministries the admin chose, else their main one. */
const coordAccounts = (me, accounts) => {
  const chosen = Array.isArray(me?.coordinator_groups) ? me.coordinator_groups.filter(Boolean) : [];
  const groups = chosen.length ? chosen : [me?.gradegroup];
  return [...new Set(groups.filter(Boolean).map((g) => accountOf(accounts, g)))];
};

// ── health / meta ────────────────────────────────────────────────────────────
// A daily Vercel cron hits this so the free Supabase project never pauses for inactivity.
router.get('/keepalive', ah(async (_req, res) => {
  const { count } = await supabase.from('items').select('id', { count: 'exact', head: true });
  res.json({ ok: true, items: count ?? null, at: new Date().toISOString() });
}));

router.get('/meta', ah(async (_req, res) => {
  const [groups, cats, accounts] = await Promise.all([
    // youngest → oldest (gradegroup.sort_order), new ones without an order at the end
    supabase.from('gradegroup').select('name').not('name', 'is', null)
      .order('sort_order', { ascending: true, nullsFirst: false }).order('name', { ascending: true })
      .then((r) => (r.error ? supabase.from('gradegroup').select('name').not('name', 'is', null).order('name', { ascending: true }) : r)),
    supabase.from('items').select('category').eq('is_active', true),
    loadAccounts(),
  ]);
  const gradegroups = (must(groups) || []).map((g) => String(g.name || '').trim()).filter(Boolean);
  const categories = [...new Set((must(cats) || []).map((r) => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  // accounts: grade group → the ministry account it bills to (shown next to its name)
  res.json({ gradegroups, categories, accounts: Object.fromEntries(accounts), schema_ready: (await schema()).ready });
}));

// ── auth ─────────────────────────────────────────────────────────────────────
router.get('/auth/me', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  if (!me) return fail(res, 401, 'Invalid token');
  // If a manager changed this account's role since login, hand out a token with the new role
  // (the original endpoints read the role from the token).
  const fresh = me.role !== req.user.role
    ? jwt.sign({ id: me.id, gmail: me.gmail ? String(me.gmail).toLowerCase() : null, role: me.role }, process.env.JWT_SECRET, { expiresIn: '7d' })
    : undefined;
  res.json({ user: publicUser(me), ...(fresh ? { token: fresh } : {}) });
}));

// ── catalogue (public; prices only for coordinators and managers) ────────────
// ?start=&end= gives availability for that window; without them, availability right now.
router.get('/catalog', optionalAuth, ah(async (req, res) => {
  const me = await loadMe(req);
  const win = parseWindow(req.query);
  if (!win) return fail(res, 400, 'Invalid time window');
  const all = req.query.all === '1' && isManager(me);
  let q = supabase.from('items').select('*');
  if (!all) q = q.eq('is_active', true);
  const sc = await schema();
  const [rows, reserved, lessonRows] = await Promise.all([
    q.then(must),
    reservedByItem(win.start.toISOString(), win.end.toISOString()),
    // lessons of items such as the felt board and the magic lantern
    sc.lessons ? supabase.from('item_lessons').select('id, item_id, title, testament, number, reference, slides, missing').order('sort_order', { ascending: true }).then(must) : [],
  ]);
  const lessonsOf = {};
  for (const l of lessonRows || []) (lessonsOf[l.item_id] ||= []).push({ id: l.id, title: l.title, testament: l.testament, number: l.number, reference: l.reference, slides: l.slides, missing: l.missing });
  res.json({
    window: { start: win.start.toISOString(), end: win.end.toISOString(), now: win.now },
    items: sortCatalog(rows || []).map((i) => shapeItem(i, me, Math.max(0, i.total_quantity - (reserved[i.id] || 0)), lessonsOf[i.id])),
  });
}));

// Item history: every request that included the item, plus its condition reports.
router.get('/items/:id/history', auth, requireCoordOrManager, ah(async (req, res) => {
  const me = await loadMe(req);
  const links = must(await supabase.from('request_items').select('request_id').eq('item_id', req.params.id));
  const ids = [...new Set((links || []).map((l) => l.request_id))];
  const cols = requestSelect(await schema());
  const requests = ids.length
    ? must(await supabase.from('requests').select(cols).in('id', ids).not('status', 'in', '(cancelled,rejected)')
      .order('start_time', { ascending: false }))
    : [];
  const lessons = await lessonMapFor(requests);
  const withTitle = (await schema()).title;
  const reports = must(await supabase
    .from('item_condition_reports')
    .select(`id, condition, notes, reported_at, request_id, reporter:users!item_condition_reports_reported_by_fkey ( id, full_name${withTitle ? ', title' : ''} )`)
    .eq('item_id', req.params.id)
    .order('reported_at', { ascending: false }));
  res.json({
    requests: (requests || []).map((r) => {
      const s = shapeRequest(r, { price: true, contact: isManager(me), lessons });
      const mine = s.items.find((x) => x.id === req.params.id);
      return { ...s, quantity: mine ? mine.quantity : 0 };
    }),
    reports: (reports || []).map((c) => ({ ...c, reporter: c.reporter ? { id: c.reporter.id, label: userLabel(c.reporter) } : null })),
  });
}));

// ── requests in the v2 shape ─────────────────────────────────────────────────
router.get('/my-requests', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  const cols = requestSelect(await schema());
  const rows = must(await supabase.from('requests').select(cols).eq('requester_id', req.user.id)
    .order('start_time', { ascending: false }).limit(500));
  const lessons = await lessonMapFor(rows);
  res.json({ requests: (rows || []).map((r) => shapeRequest(r, { price: canSeePrice(me), contact: false, lessons })) });
}));

router.get('/requests/:id/view', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  const cols = requestSelect(await schema());
  const r = must(await supabase.from('requests').select(cols).eq('id', req.params.id).maybeSingle());
  if (!r || (!isManager(me) && r.requester_id !== req.user.id)) return fail(res, 404, 'Request not found');
  res.json({ request: shapeRequest(r, { price: canSeePrice(me), contact: isManager(me), lessons: await lessonMapFor(r ? [r] : []) }) });
}));

// ── edit a request after it was placed ─────────────────────────────────────
// Requester: add / remove items and change quantities of their own request until it ends.
// A/V servant: the same on any request, plus the account (ministry) it is billed to; this also
// works after the request is completed, to correct the quantities that were really taken (billing).
// Added or raised items go through the same availability rule as booking (30-minute buffer,
// the request itself excluded) inside the edit_request_items database function.
const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

router.patch('/requests/:id/edit', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  if (!me) return fail(res, 401, 'Authorization token required');
  const sc = await schema();
  const r = must(await supabase.from('requests').select('id, requester_id, start_time, end_time, status, gradegroup').eq('id', req.params.id).maybeSingle());
  const manager = isManager(me);
  if (!r || (!manager && r.requester_id !== me.id)) return fail(res, 404, 'Request not found');
  if (manager ? !BILLABLE.includes(r.status) : r.status !== 'approved') {
    return fail(res, 409, manager ? 'الطلب ده مينفعش يتعدل في حالته دي' : 'الطلب مينفعش يتعدل دلوقتي. كلّم خدام وسائل الإيضاح.');
  }
  if (!manager && new Date(r.end_time) <= new Date()) return fail(res, 409, 'الطلب خلص ومينفعش يتعدل');

  const b = req.body || {};
  if (b.items === undefined && b.gradegroup === undefined && b.start_time === undefined && b.end_time === undefined) return fail(res, 400, 'Nothing to update');

  // a new day / time: both ends are sent together
  let newStart = null, newEnd = null, timeChanged = false;
  if (b.start_time !== undefined || b.end_time !== undefined) {
    newStart = new Date(b.start_time); newEnd = new Date(b.end_time);
    if (isNaN(newStart) || isNaN(newEnd)) return fail(res, 400, 'Invalid date format for start_time or end_time');
    if (newEnd <= newStart) return fail(res, 400, 'وقت الرجوع لازم يكون بعد وقت الاستلام');
    if (!manager) {
      if (newStart < new Date() && newStart.getTime() !== new Date(r.start_time).getTime()) return fail(res, 400, 'وقت الاستلام عدّى، اختار وقت جاي');
      if ((newStart - new Date()) / 86400000 > 90) return fail(res, 400, 'الحجز بيتم قبلها بـ 90 يوم على الأكتر');
    }
    timeChanged = newStart.getTime() !== new Date(r.start_time).getTime() || newEnd.getTime() !== new Date(r.end_time).getTime();
  }

  let account;
  if (b.gradegroup !== undefined) {
    if (!manager) return fail(res, 403, 'Only A/V servants can change the account');
    account = String(b.gradegroup || '').trim();
    if (!account) return fail(res, 400, 'Ministry is required');
    const known = must(await supabase.from('gradegroup').select('name').eq('name', account).maybeSingle());
    if (!known) return fail(res, 400, 'Unknown ministry');
  }

  let items = null;
  if (b.items === undefined && timeChanged) {
    // only the time moved: the same lines are checked again in the new window
    const cur = must(await supabase.from('request_items').select('item_id, quantity_requested').eq('request_id', r.id)) || [];
    if (!cur.length) return fail(res, 400, 'لازم يفضل في الطلب أداة واحدة على الأقل');
    items = cur.map((l) => ({ item_id: l.item_id, quantity: l.quantity_requested, lesson_ids: null, ideas: null }));
  }
  if (b.items !== undefined) {
    if (!Array.isArray(b.items) || !b.items.length) return fail(res, 400, 'لازم يفضل في الطلب أداة واحدة على الأقل');
    items = [];
    for (const i of b.items) {
      const qty = Number(i?.quantity);
      if (!isUuid(i?.item_id) || !Number.isInteger(qty) || qty < 1 || qty > 999) return fail(res, 400, 'Invalid item or quantity');
      if (items.some((x) => x.item_id === i.item_id)) return fail(res, 400, 'Duplicate item');
      const lessons = Array.isArray(i.lesson_ids) ? i.lesson_ids.filter(isUuid) : null;
      let ideas = null;
      if (i.ideas !== undefined && i.ideas !== null) {
        if (!manager) return fail(res, 403, 'Only A/V servants can set the ideas');
        ideas = Number(i.ideas);
        if (!Number.isInteger(ideas) || ideas < 1 || ideas > 20) return fail(res, 400, 'Invalid ideas');
        if (!sc.ideas) return fail(res, 409, MIGRATION_MESSAGE + ' (ideas)', { code: 'NEEDS_MIGRATION' });
      }
      items.push({ item_id: i.item_id, quantity: qty, lesson_ids: lessons, ideas });
    }
  }
  let handledAtomically = false;
  if (useAtomicRpcs()) {
    const v2Res = await supabase.rpc('edit_request_items_v2', {
      p_request_id: r.id,
      p_items: items
        ? items.map((i) => ({
            item_id: i.item_id,
            quantity: i.quantity,
            ...(i.ideas !== null && i.ideas !== undefined ? { ideas: i.ideas } : {}),
            ...(i.lesson_ids ? { lesson_ids: i.lesson_ids } : {}),
          }))
        : null,
      p_check: true,
      ...(timeChanged ? { p_start: newStart.toISOString(), p_end: newEnd.toISOString() } : {}),
      ...(account ? { p_gradegroup: account } : {}),
    });
    if (!isMissingRpc(v2Res.error)) {
      if (v2Res.error) throw v2Res.error;
      const out = v2Res.data;
      if (!out?.ok) {
        if (out?.error === 'conflict') return fail(res, 409, 'مفيش كمية كفاية من بعض الأدوات في وقت الطلب ده', { conflicts: out.conflicts || [] });
        return fail(res, 400, out?.error || 'Could not edit the request');
      }
      handledAtomically = true;
    }
  }

  if (!handledAtomically) {
    if (items) {
      const { data: out, error } = await supabase.rpc('edit_request_items', {
        p_request_id: r.id,
        p_items: items.map((i) => ({ item_id: i.item_id, quantity: i.quantity })),
        p_check: true,
        ...(timeChanged ? { p_start: newStart.toISOString(), p_end: newEnd.toISOString() } : {}),
      });
      if (error) throw error;
      if (!out?.ok) {
        if (out?.error === 'conflict') return fail(res, 409, 'مفيش كمية كفاية من بعض الأدوات في وقت الطلب ده', { conflicts: out.conflicts || [] });
        return fail(res, 400, out?.error || 'Could not edit the request');
      }
    }

    // price per line: keep the stored unit price of lines that were already there, price the new ones now
    const patch = {};
    if (account) patch.gradegroup = account;
    if (items) {
      const hours = billableHours(timeChanged ? newStart : new Date(r.start_time), timeChanged ? newEnd : new Date(r.end_time));
      const lines = must(await supabase.from('request_items').select(`id, item_id, quantity_requested${sc.unitPrice ? ', unit_price' : ''}${sc.ideas ? ', ideas' : ''}, items ( price )`).eq('request_id', r.id)) || [];
      let total = 0;
      await Promise.all(lines.map(async (l) => {
        const price = Number(l.items?.price || 0);
        const ideas = items.find((i) => i.item_id === l.item_id)?.ideas;
        // «فكرة / فكرتين»: the servant sets the billing units of this line, so it is priced by them
        // (a line that already had ideas keeps them when the time moves; the others follow the new hours)
        const fresh = Math.round(price * (ideas || l.ideas || hours) * 100) / 100;
        const reprice = ideas || l.unit_price == null || (timeChanged && !l.ideas);
        const unit = reprice ? fresh : Number(l.unit_price);
        total += unit * l.quantity_requested;
        const upd = {};
        if (ideas) upd.ideas = ideas;
        if (reprice && sc.unitPrice) upd.unit_price = fresh;
        const picked = items.find((i) => i.item_id === l.item_id)?.lesson_ids;
        if (sc.orderLessons && picked) upd.lesson_ids = picked;
        if (Object.keys(upd).length) must(await supabase.from('request_items').update(upd).eq('id', l.id));
      }));
      patch.total_price = Math.round(total * 100) / 100;
    }
    if (Object.keys(patch).length) must(await supabase.from('requests').update(patch).eq('id', r.id));
  }
  invalidateAvailability();

  const cols = requestSelect(sc);
  const out = must(await supabase.from('requests').select(cols).eq('id', r.id).maybeSingle());
  res.json({ request: shapeRequest(out, { price: canSeePrice(me), contact: manager, lessons: await lessonMapFor(out ? [out] : []) }) });
}));

// ── contact page and requests for tools that do not exist yet ───────────────
router.get('/contact', auth, ah(async (_req, res) => {
  const sc = await schema();
  const rows = must(await supabase.from('users').select(`id, full_name, phone${sc.title ? ', title' : ''}${sc.contactHidden ? ', contact_hidden' : ''}${sc.contactTitle ? ', contact_title' : ''}, is_active, role`).eq('role', 'manager').order('created_at', { ascending: true })) || [];
  const servants = rows
    .filter((u) => u.is_active !== false && u.contact_hidden !== true && !(u.full_name || '').startsWith('بيشوى خالد'))
    .map((u) => ({ id: u.id, name: userLabel(u), phone: u.phone || '', title: u.contact_title || '' }));
  res.json({ servants });
}));

router.post('/tool-requests', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  if (!me) return fail(res, 401, 'Authorization token required');
  if (!(await needs(res, 'toolRequests'))) return;
  const name = String(req.body?.name || '').trim().slice(0, 200);
  const notes = String(req.body?.notes || '').trim().slice(0, 1000) || null;
  if (!name) return fail(res, 400, 'اكتب اسم الوسيلة');
  let photo_path = null;
  if (req.body?.photo) {
    const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(req.body.photo));
    if (!m) return fail(res, 400, 'Photo must be JPG, PNG or WEBP');
    const buf = Buffer.from(m[3], 'base64');
    if (buf.length > MAX_UPLOAD_BYTES) return fail(res, 400, 'Image exceeds the 1 MB file size limit');
    photo_path = await uploadToStorage(buf, `tool-requests/${uuidv4()}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`, m[1]);
  }
  const row = must(await supabase.from('tool_requests').insert({ requester_id: me.id, name, notes, photo_path }).select('id').single());
  res.status(201).json({ ok: true, id: row.id });
}));

// Coordinator: everything billed to their ministry (grade group).
router.get('/ledger', auth, ah(async (req, res) => {
  const me = await loadMe(req);
  if (!me?.is_coordinator) return fail(res, 403, 'Access denied: coordinators only');
  const accounts = await loadAccounts();
  const mine = coordAccounts(me, accounts);
  if (!mine.length) return res.json({ account: null, accounts: [], requests: [] });
  const wanted = String(req.query.account || '').trim();
  const account = mine.includes(wanted) ? wanted : mine[0];
  const cols = requestSelect(await schema());
  const rows = must(await supabase.from('requests').select(cols).in('status', BILLABLE)
    .order('start_time', { ascending: false }).limit(2000));
  const mineRows = (rows || []).filter((r) => accountOf(accounts, effectiveGradegroup(r)) === account);
  const lessons = await lessonMapFor(mineRows);
  res.json({
    account,
    accounts: mine,
    payments: await loadPayments(account),
    charges: await loadCharges(account),
    balance: await (async () => { const b = (await accountBooks()).get(account); return b ? { rentals: round2(b.rentals), paid: round2(b.paid), due: b.due } : { rentals: 0, paid: 0, due: 0 }; })(),
    groups: [...new Set([account, ...[...accounts].filter(([, a]) => a === account).map(([g]) => g)])],
    requests: mineRows.map((r) => shapeRequest(r, { price: true, contact: false, lessons })),
  });
}));


// ── ministry statements (كشف حساب) ───────────────────────────────────────
const dayKey = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const dmy = (k) => k.split('-').reverse().join('-');
const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const loadPayments = async (account) => {
  if (!(await schema()).payments) return [];
  const sc = await schema();
  let q = supabase.from('ministry_payments')
    .select(`id, account, amount, paid_on, note, request_ids, created_at, recorder:users!ministry_payments_recorded_by_fkey ( full_name${sc.title ? ', title' : ''} )`)
    .order('paid_on', { ascending: false }).order('created_at', { ascending: false });
  if (account) q = q.eq('account', account);
  const rows = must(await q) || [];
  return rows.map((p) => ({
    id: p.id, account: p.account, amount: Number(p.amount || 0), paid_on: p.paid_on, note: p.note || '',
    requests: (p.request_ids || []).length, created_at: p.created_at, recorded_by_label: userLabel(p.recorder),
  }));
};

/** Manual items billed to an account (not in the catalogue): they add to what is owed and show in the statement. */
const loadCharges = async (account) => {
  if (!(await schema()).charges) return [];
  let q = supabase.from('ministry_charges').select('id, account, description, unit_price, quantity, ideas, charged_on, note, created_at')
    .order('charged_on', { ascending: false }).order('created_at', { ascending: false });
  if (account) q = q.eq('account', account);
  const rows = must(await q) || [];
  return rows.map((c) => ({
    id: c.id, account: c.account, description: c.description, unit_price: Number(c.unit_price || 0), quantity: Number(c.quantity || 1), ideas: Number(c.ideas || 1),
    amount: round2(Number(c.unit_price || 0) * Number(c.quantity || 1) * Number(c.ideas || 1)), charged_on: c.charged_on, note: c.note || '',
  }));
};

/** Every billed item line of an account (the «الإيجارات» sheet) and its payments. */
const statementData = async (account) => {
  const sc = await schema();
  const accounts = await loadAccounts();
  const rows = must(await supabase.from('requests')
    .select(`id, start_time, end_time, notes, status, gradegroup, total_price, requester:users!requests_requester_id_fkey ( gradegroup ),
      request_items ( quantity_requested,${sc.unitPrice ? ' unit_price,' : ''}${sc.ideas ? ' ideas,' : ''} items ( id, name, price ) )`)
    .in('status', BILLABLE).order('start_time', { ascending: true }).limit(5000)) || [];
  const lines = [];
  for (const r of rows) {
    if (accountOf(accounts, effectiveGradegroup(r)) !== account) continue;
    const hours = billableHours(new Date(r.start_time), new Date(r.end_time));
    const ris = r.request_items || [];
    ris.forEach((ri) => {
      let unit = ri.unit_price != null ? Number(ri.unit_price) : Number(ri.items?.price || 0) * hours;
      // a single-item request: the stored total is the truth
      if (ris.length === 1 && r.total_price != null && ri.quantity_requested) unit = Number(r.total_price) / ri.quantity_requested;
      // The unit price stays the price of ONE فقرة (or hour): the multiplier gets its own column.
      // Lines priced per idea keep their ideas; hourly lines show how many hours the stored price covers.
      const base = Number(ri.items?.price || 0);
      let ideas = 1;
      if (Number(ri.ideas) > 0) ideas = Number(ri.ideas);
      else if (base > 0) { const m = unit / base; if (m >= 1 && Math.abs(m - Math.round(m)) < 0.01) ideas = Math.round(m); }
      lines.push({ date: r.start_time, item: ri.items?.name || '', unit: unit / ideas, qty: ri.quantity_requested, ideas, group: effectiveGradegroup(r) });
    });
  }
  // manual items go in the same sheet, in date order
  for (const c of await loadCharges(account)) lines.push({ date: `${c.charged_on}T12:00:00Z`, item: c.description, unit: c.unit_price, qty: c.quantity, ideas: c.ideas, group: account, manual: true });
  lines.sort((a, b) => new Date(a.date) - new Date(b.date));
  const payments = await loadPayments(account);
  const rentals = lines.reduce((s, l) => s + l.unit * l.qty * l.ideas, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return { account, lines, payments, totals: { rentals, paid, due: rentals - paid } };
};

/** Which account may this user see? Coordinators: their own. Managers: the one asked for. */
const statementAccount = async (req, res) => {
  const me = await loadMe(req);
  if (!me) { fail(res, 401, 'Authorization token required'); return null; }
  if (isManager(me)) {
    const a = String(req.query.account || '').trim();
    if (!a) { fail(res, 400, 'account is required'); return null; }
    return a;
  }
  if (!me.is_coordinator) { fail(res, 403, 'Access denied: coordinators only'); return null; }
  const mine = coordAccounts(me, await loadAccounts());
  const wanted = String(req.query.account || '').trim();
  // another ministry's name is ignored: a coordinator only ever sees their own accounts
  const account = mine.includes(wanted) ? wanted : mine[0];
  if (!account) { fail(res, 404, 'No ministry'); return null; }
  return account;
};

const sendXlsx = (res, buf, name) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="statement.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(Buffer.from(buf));
};

router.get('/statement', auth, ah(async (req, res) => {
  const account = await statementAccount(req, res);
  if (!account) return;
  res.json(await statementData(account));
}));

router.get('/statement.xlsx', auth, ah(async (req, res) => {
  const account = await statementAccount(req, res);
  if (!account) return;
  const data = await statementData(account);
  // file name: the ministry and the period it covers (first to last rental day), e.g. «ابتدائي يوم الجمعة من 17-12-2026 إلى 25-12-2026.xlsx»
  const days = data.lines.map((l) => dayKey(l.date)).sort();
  const period = days.length ? ` من ${dmy(days[0])} إلى ${dmy(days[days.length - 1])}` : '';
  sendXlsx(res, await statementWorkbook(data), `${String(account).replace(/[\\/:*?"<>|]/g, ' ').trim()}${period}.xlsx`);
}));

// ── managers (خدام وسائل الإيضاح) ────────────────────────────────────────────
const admin = express.Router();
admin.use(auth, requireManager);
router.use('/admin', admin);

admin.get('/requests', ah(async (req, res) => {
  const map = { active: HOLDING, approved: ['approved'], prepared: ['prepared'], completed: ['completed'], cancelled: ['cancelled'], rejected: ['rejected'] };
  const statuses = map[req.query.status] || HOLDING;
  const done = !statuses.some((s) => HOLDING.includes(s));
  const cols = requestSelect(await schema());
  const rows = must(await supabase.from('requests').select(cols).in('status', statuses)
    .order('start_time', { ascending: !done }).limit(500));
  const lessons = await lessonMapFor(rows);
  res.json({ requests: (rows || []).map((r) => shapeRequest(r, { price: true, contact: true, lessons })) });
}));

// One compressed photo per call (keeps every body small). Returns its storage path.
admin.post('/upload', ah(async (req, res) => {
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(req.body?.data || ''));
  if (!m) return fail(res, 400, 'Photo must be JPG, PNG or WEBP');
  const buf = Buffer.from(m[3], 'base64');
  if (buf.length > MAX_UPLOAD_BYTES) return fail(res, 400, 'Image exceeds the 1 MB file size limit');
  const path = await uploadToStorage(buf, `${uuidv4()}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`, m[1]);
  res.status(201).json({ path, url: photoUrl(path) });
}));

const activeNames = async (exceptId) => {
  let q = supabase.from('items').select('id, name').eq('is_active', true);
  if (exceptId) q = q.neq('id', exceptId);
  const rows = must(await q) || [];
  return new Map(rows.map((r) => [dupKey(r.name), r.name]));
};

/** Validates the v2 item body and maps it onto the original columns. */
const itemColumns = (b, partial = false) => {
  const out = {};
  const bad = (msg) => Object.assign(new Error(msg), { statusCode: 400 });
  if (!partial || b.name_ar !== undefined) {
    const name = String(b.name_ar || '').trim();
    if (!name) throw bad('name is required');
    out.name = name;
    const en = String(b.name_en || '').trim();
    // Only stored when typed by hand; otherwise it is generated on the fly.
    if (en && en !== toEn(name)) out.name_en = en;
    else if (partial) out.name_en = null;
  }
  if (!partial || b.category !== undefined) out.category = String(b.category || '').trim() || null;
  if (!partial || b.description !== undefined) out.description = String(b.description || '').trim() || null;
  if (!partial || b.total_quantity !== undefined) {
    const q = Number(b.total_quantity);
    if (!Number.isInteger(q) || q < 1) throw bad('total_quantity must be an integer >= 1');
    out.total_quantity = q;
  }
  if (!partial || b.price !== undefined) {
    const p = b.price === '' || b.price == null ? 0 : Number(b.price);
    if (!(p >= 0)) throw bad('price must be a number equal to or greater than 0');
    out.price = p;
  }
  if (b.images !== undefined) {
    const imgs = (Array.isArray(b.images) ? b.images : []).filter((x) => typeof x === 'string' && x).slice(0, MAX_PHOTOS);
    out.photo_url = imgs[0] || null;
    out.photo_url_2 = imgs[1] || null;
    if (imgs.length > 2 || partial) out.more_photos = imgs.slice(2);
  }
  return out;
};

const checkItemColumns = async (res, cols) => {
  const sc = await schema();
  if (cols.name_en !== undefined && !sc.nameEn) { if (cols.name_en === null) delete cols.name_en; else { fail(res, 409, MIGRATION_MESSAGE + ' (custom English names)', { code: 'NEEDS_MIGRATION' }); return false; } }
  if (cols.more_photos !== undefined && !sc.morePhotos) { if (!cols.more_photos.length) delete cols.more_photos; else { fail(res, 409, MIGRATION_MESSAGE + ' (more than 2 photos)', { code: 'NEEDS_MIGRATION' }); return false; } }
  return true;
};

admin.post('/items', ah(async (req, res) => {
  const cols = itemColumns(req.body || {});
  if (!(await checkItemColumns(res, cols))) return;
  const existing = await activeNames();
  if (existing.has(dupKey(cols.name))) return fail(res, 409, `الأداة دي موجودة بالفعل باسم «${existing.get(dupKey(cols.name))}»`, { code: 'DUPLICATE' });
  const row = must(await supabase.from('items').insert({ ...cols, is_active: true }).select().single());
  await Promise.all([invalidateItems(), invalidateAvailability()]);
  res.status(201).json({ item: shapeItem(row, { role: 'manager' }) });
}));

admin.patch('/items/:id', ah(async (req, res) => {
  const cols = itemColumns(req.body || {}, true);
  if (!(await checkItemColumns(res, cols))) return;
  const current = must(await supabase.from('items').select('*').eq('id', req.params.id).maybeSingle());
  if (!current) return fail(res, 404, 'Item not found');
  if (cols.name) {
    const existing = await activeNames(req.params.id);
    if (existing.has(dupKey(cols.name))) return fail(res, 409, `فيه أداة تانية بنفس الاسم «${existing.get(dupKey(cols.name))}»`, { code: 'DUPLICATE' });
  }
  if (cols.total_quantity !== undefined) {
    const now = new Date();
    const out = (await reservedByItem(now.toISOString(), new Date(now.getTime() + 60000).toISOString()))[req.params.id] || 0;
    if (cols.total_quantity < out) return fail(res, 400, `فيه ${out} قطعة برّه دلوقتي، الكمية مينفعش تقل عن كده`);
  }
  // Older databases may not have the more_photos column yet: only write it when there is something to store.
  if (cols.more_photos && !cols.more_photos.length && !Array.isArray(current.more_photos)) delete cols.more_photos;
  if (cols.name_en === null && current.name_en === undefined) delete cols.name_en;
  const row = must(await supabase.from('items').update(cols).eq('id', req.params.id).select().single());
  if (req.body?.images !== undefined) {
    const keep = new Set(photoPaths(row));
    await Promise.all(photoPaths(current).filter((p) => !keep.has(p)).map((p) => removeFromStorage(p).catch((e) => console.error('photo cleanup:', e.message))));
  }
  await Promise.all([invalidateItems(), invalidateAvailability()]);
  res.json({ item: shapeItem(row, { role: 'manager' }) });
}));

// Excel import, step 1: which names already exist?
admin.post('/import/check', ah(async (req, res) => {
  const names = (Array.isArray(req.body?.names) ? req.body.names : []).map(String);
  const existing = await activeNames();
  res.json({ results: names.map((n) => ({ name: n, existing: existing.get(dupKey(n)) || null })) });
}));

// Excel import, step 2: insert, re-checking duplicates on the server.
admin.post('/import', ah(async (req, res) => {
  const rows = Array.isArray(req.body?.items) ? req.body.items.slice(0, 1000) : [];
  const seen = await activeNames();
  const skipped = [], toInsert = [];
  for (const r of rows) {
    let cols;
    try { cols = itemColumns(r || {}); } catch (e) { skipped.push({ name: r?.name_ar || '', reason: e.message }); continue; }
    const sc = await schema();
    if (!sc.nameEn) delete cols.name_en;
    if (!sc.morePhotos) delete cols.more_photos;
    const n = dupKey(cols.name);
    if (seen.has(n)) { skipped.push({ name: cols.name, reason: `موجودة بالفعل باسم «${seen.get(n)}»` }); continue; }
    seen.set(n, cols.name);
    toInsert.push({ ...cols, is_active: true });
  }
  const added = toInsert.length ? must(await supabase.from('items').insert(toInsert).select('id, name')) : [];
  if (added.length) await Promise.all([invalidateItems(), invalidateAvailability()]);
  res.json({ added, skipped });
}));

// ── ministry accounts: what each one owes ───────────────────────────────────
const round2 = (n) => Math.round(Number(n) * 100) / 100;

/** Oldest requests are covered first by what the account has paid (a payment may be partial). */
const coveredBy = (requests, paid) => {
  const covered = new Set();
  let left = paid;
  for (const r of requests) {
    const t = Number(r.total_price || 0);
    if (t === 0 || t <= left + 1e-9) { covered.add(r.id); left -= t; } else break;
  }
  return covered;
};

/**
 * Every account with its billable requests, rentals, payments and what is still due
 * (due = rentals − payments, the same figure as the Excel statement).
 */
const accountBooks = async () => {
  const sc = await schema();
  const [rows, accounts, pays, extra] = await Promise.all([
    supabase.from('requests')
      .select('id, gradegroup, start_time, total_price, paid, requester:users!requests_requester_id_fkey ( gradegroup )')
      .in('status', BILLABLE).order('start_time', { ascending: true }).limit(5000).then(must),
    loadAccounts(),
    sc.payments ? supabase.from('ministry_payments').select('account, amount').then(must) : [],
    sc.charges ? supabase.from('ministry_charges').select('account, unit_price, quantity, ideas').then(must) : [],
  ]);
  const books = new Map();
  const book = (a) => { if (!books.has(a)) books.set(a, { account: a, requests: [], rentals: 0, paid: 0 }); return books.get(a); };
  for (const r of rows || []) {
    const a = accountOf(accounts, effectiveGradegroup(r));
    if (!a) continue;
    const b = book(a);
    b.requests.push(r); b.rentals += Number(r.total_price || 0);
  }
  for (const p of pays || []) book(p.account).paid += Number(p.amount || 0);
  for (const c of extra || []) { const b = book(c.account); const v = Number(c.unit_price || 0) * Number(c.quantity || 1) * Number(c.ideas || 1); b.rentals += v; b.manual = (b.manual || 0) + v; }
  for (const b of books.values()) {
    if (sc.payments) b.covered = coveredBy(b.requests, b.paid);
    else { // before the payments table exists: the old per-request «paid» flag
      b.covered = new Set(b.requests.filter((r) => r.paid === true).map((r) => r.id));
      b.paid = b.requests.filter((r) => b.covered.has(r.id)).reduce((t, r) => t + Number(r.total_price || 0), 0);
    }
    b.unpaid = b.requests.filter((r) => !b.covered.has(r.id));
    b.due = round2(b.rentals - b.paid);
  }
  return books;
};

/** Keeps each request's «paid» flag in step with the payments (oldest first). Run after every payment change. */
const reconcilePaid = async (account) => {
  if (!(await schema()).payments) return;
  const b = (await accountBooks()).get(account);
  if (!b) return;
  const toPaid = b.requests.filter((r) => b.covered.has(r.id) && r.paid !== true).map((r) => r.id);
  const toUnpaid = b.requests.filter((r) => !b.covered.has(r.id) && r.paid === true).map((r) => r.id);
  if (toPaid.length) must(await supabase.from('requests').update({ paid: true, paid_at: new Date().toISOString() }).in('id', toPaid));
  if (toUnpaid.length) must(await supabase.from('requests').update({ paid: false, paid_at: null }).in('id', toUnpaid));
};

admin.get('/billing', ah(async (_req, res) => {
  if (!(await needs(res, 'paid'))) return;
  const sc = await schema();
  const [books, coords, accounts] = await Promise.all([
    accountBooks(),
    sc.coord ? supabase.from('users').select(`id, full_name, gradegroup${sc.coordGroups ? ', coordinator_groups' : ''}${sc.title ? ', title' : ''}`).eq('is_coordinator', true).then(must) : [],
    loadAccounts(),
  ]);
  const billing = [...books.values()].filter((b) => b.due > 0)
    .map((b) => ({
      ministry: b.account, due: b.due, count: b.unpaid.length, rentals: round2(b.rentals), paid: round2(b.paid), manual: round2(b.manual || 0),
      coordinators: (coords || []).filter((c) => coordAccounts(c, accounts).includes(b.account)).map(userLabel),
    }))
    .sort((a, b) => b.due - a.due);
  res.json({ billing });
}));

// «تم السداد»: records what the ministry paid (all of it by default, or less) and marks the oldest requests it covers as paid.
admin.post('/billing/settle', ah(async (req, res) => {
  const g = String(req.body?.ministry || '').trim();
  if (!g) return fail(res, 400, 'ministry is required');
  const sc = await needs(res, 'paid');
  if (!sc) return;
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.paid_on || '')) ? req.body.paid_on : cairoToday();
  const note = String(req.body?.note || '').trim().slice(0, 300) || null;
  const raw = req.body?.amount;
  const hasAmount = raw !== undefined && raw !== null && raw !== '';
  const parsedAmount = hasAmount ? round2(raw) : null;
  if (hasAmount && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
    return fail(res, 400, 'المبلغ لازم يكون أكبر من صفر');
  }

  if (sc.payments && useAtomicRpcs()) {
    const rpcRes = await supabase.rpc('settle_ministry_payment', {
      p_account: g,
      p_amount: parsedAmount,
      p_paid_on: paidOn,
      p_note: note,
      p_recorded_by: req.user.id,
    });
    if (!isMissingRpc(rpcRes.error)) {
      if (rpcRes.error) throw rpcRes.error;
      const out = rpcRes.data;
      if (!out?.ok) {
        if (out?.error === 'nothing_due') return fail(res, 400, 'Nothing to settle');
        if (out?.error === 'invalid_amount') return fail(res, 400, 'المبلغ لازم يكون أكبر من صفر');
        if (out?.error === 'amount_too_high') return fail(res, 400, `المبلغ أكبر من المطلوب سداده (${out.due})`);
        return fail(res, 400, out?.error || 'Could not settle payment');
      }
      return res.json({
        ok: true,
        settled: out.settled,
        amount: Number(out.amount),
        remaining: Number(out.remaining),
        payment: out.payment,
      });
    }
  }

  const before = (await accountBooks()).get(g);
  if (!before || !(before.due > 0)) return fail(res, 400, 'Nothing to settle');
  const amount = hasAmount ? parsedAmount : before.due;
  if (!Number.isFinite(amount) || amount <= 0) return fail(res, 400, 'المبلغ لازم يكون أكبر من صفر');
  if (amount > before.due + 0.001) return fail(res, 400, `المبلغ أكبر من المطلوب سداده (${before.due})`);

  if (!sc.payments) { // old database without the payments table: only settling everything is possible
    if (amount < before.due) return fail(res, 409, MIGRATION_MESSAGE + ' (partial payments)', { code: 'NEEDS_MIGRATION' });
    const ids = before.unpaid.map((r) => r.id);
    must(await supabase.from('requests').update({ paid: true, paid_at: new Date().toISOString() }).in('id', ids));
    return res.json({ ok: true, settled: ids.length, amount, remaining: 0, payment: null });
  }

  const after = coveredBy(before.requests, before.paid + amount);
  const ids = before.requests.filter((r) => after.has(r.id) && !before.covered.has(r.id)).map((r) => r.id);
  const payment = must(await supabase.from('ministry_payments')
    .insert({ account: g, amount, paid_on: paidOn, note, request_ids: ids, recorded_by: req.user.id })
    .select('id, account, amount, paid_on').single());
  await reconcilePaid(g);
  res.json({ ok: true, settled: ids.length, amount, remaining: round2(before.due - amount), payment });
}));

// Payments history (المدفوعات), optionally for one account.
admin.get('/payments', ah(async (req, res) => {
  if (!(await needs(res, 'payments'))) return;
  res.json({ payments: await loadPayments(String(req.query.account || '').trim() || null) });
}));

admin.get('/payments.xlsx', ah(async (req, res) => {
  if (!(await needs(res, 'payments'))) return;
  const account = String(req.query.account || '').trim() || null;
  const payments = await loadPayments(account);
  const title = account ? `مدفوعات خدمة ${account}` : 'مدفوعات كل الخدمات';
  sendXlsx(res, await paymentsWorkbook({ title, payments }), `${title} ${cairoToday()}.xlsx`);
}));

// Undo a payment recorded by mistake: the requests it covered become due again.
admin.delete('/payments/:id', ah(async (req, res) => {
  if (!(await needs(res, 'payments'))) return;
  const p = must(await supabase.from('ministry_payments').select('id, account').eq('id', req.params.id).maybeSingle());
  if (!p) return fail(res, 404, 'Payment not found');
  must(await supabase.from('ministry_payments').delete().eq('id', p.id));
  await reconcilePaid(p.account);
  res.json({ ok: true });
}));

// Manual items (not in the catalogue) billed to a ministry: they appear in its account and in the statement Excel.
admin.get('/charges', ah(async (req, res) => {
  if (!(await needs(res, 'charges'))) return;
  res.json({ charges: await loadCharges(String(req.query.account || '').trim() || null) });
}));

admin.post('/charges', ah(async (req, res) => {
  if (!(await needs(res, 'charges'))) return;
  const b = req.body || {};
  const account = String(b.account || '').trim();
  const known = new Set([...(await loadAccounts()).values()]);
  if (!account || !known.has(account)) return fail(res, 400, 'اختار الخدمة');
  const description = String(b.description || '').trim().slice(0, 120);
  if (!description) return fail(res, 400, 'اكتب اسم البند');
  const unit = b.unit_price === '' || b.unit_price == null ? NaN : round2(b.unit_price);
  if (!Number.isFinite(unit) || unit < 0 || unit > 1000000) return fail(res, 400, 'السعر مش صحيح');
  const quantity = Number(b.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) return fail(res, 400, 'العدد لازم يكون من 1 لـ 9999');
  const ideas = Number(b.ideas ?? 1);
  if (!Number.isInteger(ideas) || ideas < 1 || ideas > 99) return fail(res, 400, 'الفقرات لازم تكون من 1 لـ 99');
  const charged_on = /^\d{4}-\d{2}-\d{2}$/.test(String(b.charged_on || '')) ? b.charged_on : cairoToday();
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const row = must(await supabase.from('ministry_charges')
    .insert({ account, description, unit_price: unit, quantity, ideas, charged_on, note, created_by: req.user.id })
    .select('id, account, description, unit_price, quantity, ideas, charged_on, note').single());
  res.status(201).json({ ok: true, charge: { ...row, unit_price: Number(row.unit_price), amount: round2(Number(row.unit_price) * row.quantity * row.ideas) } });
}));

admin.delete('/charges/:id', ah(async (req, res) => {
  if (!(await needs(res, 'charges'))) return;
  const c = must(await supabase.from('ministry_charges').select('id').eq('id', req.params.id).maybeSingle());
  if (!c) return fail(res, 404, 'Charge not found');
  must(await supabase.from('ministry_charges').delete().eq('id', c.id));
  res.json({ ok: true });
}));

// Tool requests sent from the contact page.
admin.get('/tool-requests', ah(async (_req, res) => {
  if (!(await needs(res, 'toolRequests'))) return;
  const sc = await schema();
  const rows = must(await supabase.from('tool_requests')
    .select(`id, name, notes, photo_path, status, created_at, requester:users!tool_requests_requester_id_fkey ( id, full_name, phone, gradegroup${sc.title ? ', title' : ''} )`)
    .order('created_at', { ascending: false }).limit(300)) || [];
  res.json({ requests: rows.map((t) => ({
    id: t.id, name: t.name, notes: t.notes || '', status: t.status, created_at: t.created_at,
    photo: t.photo_path ? photoUrl(t.photo_path) : null,
    user: t.requester ? { id: t.requester.id, label: userLabel(t.requester), phone: t.requester.phone || '', ministry: t.requester.gradegroup || '' } : null,
  })) });
}));

admin.patch('/tool-requests/:id', ah(async (req, res) => {
  if (!(await needs(res, 'toolRequests'))) return;
  const status = req.body?.status;
  if (!['open', 'done'].includes(status)) return fail(res, 400, 'Invalid status');
  must(await supabase.from('tool_requests').update({ status }).eq('id', req.params.id));
  res.json({ ok: true });
}));

// Users: role (servant / coordinator / manager), grade group, title, password reset, new accounts.
admin.get('/users', ah(async (_req, res) => {
  const rows = must(await supabase.from('users').select('*').order('created_at', { ascending: false }));
  res.json({ users: (rows || []).filter((u) => u.is_active !== false).map(publicUser) });
}));

const roleColumns = (role) => ({
  servant: { role: 'requester', is_coordinator: false },
  coord: { role: 'requester', is_coordinator: true },
  admin: { role: 'manager', is_coordinator: false },
}[role]);

admin.patch('/users/:id', ah(async (req, res) => {
  const b = req.body || {}, p = {};
  if (b.role !== undefined) {
    const cols = roleColumns(b.role);
    if (!cols) return fail(res, 400, 'Invalid role');
    if (req.params.id === req.user.id && cols.role !== 'manager') return fail(res, 400, 'You cannot remove your own manager role');
    Object.assign(p, cols);
  }
  if (b.gradegroup !== undefined || b.gradegroups !== undefined) {
    const list = [...new Set([b.gradegroup, ...(Array.isArray(b.gradegroups) ? b.gradegroups : [])].map((g) => String(g || '').trim()).filter(Boolean))];
    p.gradegroup = list[0] || null;
    if ((await schema()).userGroups) p.gradegroups = list;
  }
  if (b.title !== undefined) p.title = [0, 1].includes(b.title) ? b.title : null;
  const sc = await schema();
  // which ministries a coordinator looks after (cleared when the person is no longer a coordinator)
  if (b.coordinator_groups !== undefined || (p.is_coordinator === false && sc.coordGroups)) {
    const list = p.is_coordinator === false || !Array.isArray(b.coordinator_groups) ? []
      : [...new Set(b.coordinator_groups.map((g) => String(g || '').trim()).filter(Boolean))];
    if (!sc.coordGroups) {
      if (list.length) return fail(res, 409, MIGRATION_MESSAGE + ' (coordinator ministries)', { code: 'NEEDS_MIGRATION' });
    } else p.coordinator_groups = list;
  }
  if (!Object.keys(p).length) return fail(res, 400, 'Nothing to update');
  if (p.is_coordinator !== undefined && !sc.coord) {
    if (p.is_coordinator) return fail(res, 409, MIGRATION_MESSAGE + ' (coordinators)', { code: 'NEEDS_MIGRATION' });
    delete p.is_coordinator;
  }
  if (p.title !== undefined && !sc.title) return fail(res, 409, MIGRATION_MESSAGE + ' (أنكل / ميس)', { code: 'NEEDS_MIGRATION' });
  const row = must(await supabase.from('users').update(p).eq('id', req.params.id).select('*').single());
  res.json({ user: publicUser(row) });
}));

// Remove a user: deleted if they have no history, otherwise deactivated (hidden, cannot sign in)
// so their old requests, comments and condition reports stay intact.
admin.delete('/users/:id', ah(async (req, res) => {
  if (req.params.id === req.user.id) return fail(res, 400, 'You cannot remove your own account');
  const user = must(await supabase.from('users').select('id, role').eq('id', req.params.id).maybeSingle());
  if (!user) return fail(res, 404, 'User not found');
  if (user.role === 'manager') return fail(res, 400, 'حسابات خدام وسائل الإيضاح محمية ومينفعش تتحذف. لو عايز تشيله غيّر صلاحيته الأول.', { code: 'PROTECTED' });
  const { error } = await supabase.from('users').delete().eq('id', req.params.id);
  if (!error) return res.json({ ok: true, removed: 'deleted' });
  if (error.code !== '23503') throw error; // anything other than "still referenced"
  if (!(await schema()).userActive) return fail(res, 409, MIGRATION_MESSAGE + ' (removing users with history)', { code: 'NEEDS_MIGRATION' });
  // free the email so it can be used again; the phone stays for the records
  must(await supabase.from('users').update({ is_active: false, gmail: null }).eq('id', req.params.id));
  res.json({ ok: true, removed: 'deactivated' });
}));

// New account created by an admin, with its role (servant / coordinator / A/V servant).
admin.post('/users', ah(async (req, res) => {
  const { createAccount } = require('../controllers/authController');
  const cols = roleColumns(req.body?.role || 'servant');
  if (!cols) return fail(res, 400, 'Invalid role');
  const sc = await schema();
  if (cols.is_coordinator && !sc.coord) return fail(res, 409, MIGRATION_MESSAGE + ' (coordinators)', { code: 'NEEDS_MIGRATION' });
  const r = await createAccount(req.body, cols.role, sc.coord ? { is_coordinator: cols.is_coordinator } : {});
  if (r.status !== 201) return res.status(r.status).json(r.body);
  const row = must(await supabase.from('users').select('*').eq('id', r.body.user.id).single());
  res.status(201).json({ user: publicUser(row) });
}));

admin.post('/users/:id/reset-password', ah(async (req, res) => {
  const pw = String(req.body?.password || '');
  if (pw.length < 6) return fail(res, 400, 'password must be at least 6 characters');
  must(await supabase.from('users').update({ password_hash: await bcrypt.hash(pw, 10) }).eq('id', req.params.id));
  res.json({ ok: true });
}));

// Error handler for this router: keeps the original { error } response shape.
// eslint-disable-next-line no-unused-vars
router.use((err, _req, res, _next) => {
  const status = err.statusCode || err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? (err.message || 'Internal server error') : err.message });
});

module.exports = router;
module.exports._test = { itemColumns, shapeItem, shapeRequest, effectiveGradegroup, canSeePrice, userLabel, accountOf };
