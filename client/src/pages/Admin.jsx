import { useEffect, useState } from 'react';
import { Plus, FileSpreadsheet, ClipboardList, Package, Receipt, Users, RotateCcw, XCircle, History, Pencil, Trash2, Check, KeyRound, PackageCheck, Undo2, UserPlus } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { money, itemName, uName, ROLE_LBL, uiRole, ymd, groupLabel } from '../lib/format.js';
import { TITLES } from '../lib/text.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import OrderCard from '../components/OrderCard.jsx';
import { Btn, Modal, Field, ErrorText, Spinner, inputCls } from '../components/ui.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

const STATUS_TABS = [
  ['active', 'الجارية', 'Current'], ['approved', 'اتأكدت', 'Confirmed'], ['prepared', 'جاهزة / برّه', 'Prepared / out'],
  ['completed', 'اترجعت', 'Returned'], ['cancelled', 'اتلغت', 'Cancelled'], ['rejected', 'اترفضت', 'Rejected'],
];

/** Requests that touch the chosen day (pick-up, return or anything in between). */
const shown = (list, day) => (!day ? list : list.filter((o) => ymd(new Date(o.start)) <= day && ymd(new Date(o.end)) >= day));

function Requests({ say, onChanged, onOpen, version }) {
  const [status, setStatus] = useState('active'), [list, setList] = useState(null), [day, setDay] = useState('');
  const load = () => { setList(null); api('/admin/requests', { params: { status } }).then((r) => setList(r.requests)).catch((e) => say(e.message, 'warn')); };
  useEffect(load, [status, version]);
  const act = async (o, next, msg) => {
    try { await api(`/requests/${o.id}/status`, { method: 'PATCH', body: { status: next } }); say(msg); load(); onChanged(); }
    catch (e) { say(e.data?.conflicts?.length ? T('فيه أدوات مش متاحة للوقت ده', 'Some items are not free at that time') : e.message, 'warn'); }
  };
  return <>
    <div className="flex gap-2 mb-4 overflow-x-auto">{STATUS_TABS.map(([k, ar, en]) =>
      <button key={k} onClick={() => setStatus(k)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${status === k ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{T(ar, en)}</button>)}</div>
    <label className="flex flex-wrap items-center gap-2 mb-4 font-bold">{T('طلبات يوم معيّن:', 'Requests on a day:')}
      <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={inputCls + ' !w-auto !min-h-[44px]'} />
      {day && <Btn kind="soft" className="!min-h-[44px]" onClick={() => setDay('')}>{T('كل الأيام', 'All days')}</Btn>}</label>
    {!list ? <Spinner /> : shown(list, day).length ? <div className="grid lg:grid-cols-2 gap-x-4">{shown(list, day).map((o) =>
      <OrderCard key={o.id} o={o} showPrice onOpen={onOpen}>
        {o.status === 'approved' && <Btn icon={PackageCheck} onClick={() => act(o, 'prepared', T('الطلب اتجهز', 'Marked prepared'))}>{T('اتجهز / اتسلم', 'Prepared')}</Btn>}
        {['approved', 'prepared'].includes(o.status) && <Btn kind="ok" icon={RotateCcw} onClick={() => act(o, 'completed', T('اترجعت ورجعت للمخزن', 'Returned and restocked'))}>{T('اترجعت', 'Returned')}</Btn>}
        {['approved', 'prepared'].includes(o.status) && <Btn kind="ghost" icon={XCircle} className="!text-bad" onClick={() => act(o, 'cancelled', T('اتلغى الطلب', 'Request cancelled'))}>{T('إلغاء', 'Cancel')}</Btn>}
      </OrderCard>)}</div> : <p className="text-muted">{T('مفيش طلبات هنا.', 'Nothing here.')}</p>}
  </>;
}

function ItemsTable({ items, onEdit, onDelete, onRestore, onHistory }) {
  const [showDeleted, setShowDeleted] = useState(false);
  if (!items) return <Spinner />;
  const deleted = items.filter((it) => it.is_active === false).length;
  const list = items.filter((it) => showDeleted || it.is_active !== false);
  return <>
    {deleted > 0 && <label className="flex items-center gap-2 font-bold cursor-pointer min-h-[44px] mb-2">
      <input type="checkbox" checked={showDeleted} onChange={() => setShowDeleted(!showDeleted)} className="w-5 h-5 accent-[#C0602E]" />{T(`اعرض المحذوفة كمان (${deleted})`, `Show deleted too (${deleted})`)}</label>}
    <div className="bg-white rounded-2xl border border-line overflow-x-auto">
      <table className="w-full text-[16px] min-w-[820px]">
        <thead><tr className="bg-sand text-muted">{[T('الأداة', 'Item'), T('التصنيف', 'Category'), T('المتاح دلوقتي / الكلي', 'Free now / Total'), T('سعر الساعة', 'Price / hour'), ''].map((h, k) => <th key={k} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>{list.map((it) =>
          <tr key={it.id} className={`border-t border-line ${it.is_active === false ? 'opacity-60' : ''}`}>
            <td className="p-3"><div className="flex items-center gap-3"><img src={it.images[0] || PLACEHOLDER} alt="" loading="lazy" className="w-14 aspect-[4/3] object-cover rounded-lg" /><b>{itemName(it)}</b>{it.is_active === false && <span className="rounded-full bg-ink text-white text-[12px] px-2">{T('محذوفة', 'Deleted')}</span>}</div></td>
            <td className="p-3">{it.category}</td>
            <td className="p-3"><span className={`font-extrabold ${it.available ? 'text-ok' : 'text-bad'}`}>{it.available}</span> / {it.total_quantity}</td>
            <td className="p-3 whitespace-nowrap">{money(it.price)}</td>
            <td className="p-3"><div className="flex gap-2 justify-end">
              <Btn kind="ghost" icon={History} className="!min-h-[44px]" onClick={() => onHistory(it)}>{T('السجل', 'History')}</Btn>
              {it.is_active === false
                ? <Btn kind="ok" icon={Undo2} className="!min-h-[44px]" onClick={() => onRestore(it)}>{T('رجّعها', 'Restore')}</Btn>
                : <>
                  <Btn kind="ghost" icon={Pencil} className="!min-h-[44px]" onClick={() => onEdit(it)}>{T('تعديل', 'Edit')}</Btn>
                  <Btn kind="ghost" icon={Trash2} className="!min-h-[44px] !text-bad" onClick={() => onDelete(it)}>{T('حذف', 'Delete')}</Btn>
                </>}
            </div></td>
          </tr>)}</tbody>
      </table>
    </div>
  </>;
}

function Billing({ say }) {
  const [rows, setRows] = useState(null);
  const load = () => api('/admin/billing').then((r) => setRows(r.billing)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const settle = async (m) => { try { await api('/admin/billing/settle', { method: 'POST', body: { ministry: m } }); say(T(`تم تسجيل سداد ${m}`, `Marked ${m} as paid`)); load(); } catch (e) { say(e.message, 'warn'); } };
  if (!rows) return <Spinner />;
  return rows.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{rows.map((b) =>
    <div key={b.ministry} className="bg-white rounded-2xl border border-line p-4">
      <p className="font-extrabold text-lg">{b.ministry}</p>
      <p className="text-muted text-[15px] mb-2">{T('أمين الخدمة:', 'Coordinator:')} {b.coordinators.join('، ') || T('لم يُحدد', 'Not set')}</p>
      <p className="text-3xl font-extrabold text-amber-700 mb-1">{money(b.due)}</p>
      <p className="text-sm text-muted mb-3">{b.count} {T('طلب غير مسدد', 'unpaid')}</p>
      <Btn kind="ok" icon={Check} className="w-full" onClick={() => settle(b.ministry)}>{T('تم السداد', 'Mark as paid')}</Btn>
    </div>)}</div> : <p className="text-muted">{T('كل الحسابات مسددة.', 'All accounts settled.')}</p>;
}

function NewManager({ gradegroups, onClose, onDone }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', pw: '', group: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.name.trim() || !f.phone.trim() || f.pw.length < 6 || !f.group) return setErr(T('املأ الاسم ورقم الموبايل والخدمة وكلمة السر (6 حروف أو أكتر)', 'Fill in name, mobile number, ministry and password (6+ characters)'));
    setBusy(true);
    try { await api('/auth/register-manager', { method: 'POST', body: { full_name: f.name.trim(), gmail: f.email.trim().toLowerCase() || undefined, phone: f.phone.trim(), password: f.pw, gradegroup: f.group } }); onDone(); }
    catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <Modal title={T('حساب جديد لخادم وسائل إيضاح', 'New A/V servant (admin) account')} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Field label={T('الاسم', 'Name')}><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
        <Field label={T('رقم الموبايل', 'Mobile number')}><input className={inputCls} inputMode="tel" dir="ltr" value={f.phone} onChange={set('phone')} /></Field>
        <Field label={T('الإيميل (اختياري)', 'Email (optional)')}><input className={inputCls} type="email" dir="ltr" value={f.email} onChange={set('email')} /></Field>
        <Field label={T('كلمة السر', 'Password')}><PasswordInput value={f.pw} onChange={set('pw')} autoComplete="new-password" /></Field>
        <Field label={T('الخدمة', 'Ministry')}><select className={inputCls} value={f.group} onChange={set('group')}><option value="">—</option>{gradegroups.map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}</select></Field>
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" icon={Check} disabled={busy} className="w-full">{T('إنشاء الحساب', 'Create account')}</Btn>
      </form>
    </Modal>
  );
}

function UsersTable({ me, say, gradegroups }) {
  const [users, setUsers] = useState(null), [pw, setPw] = useState(null), [add, setAdd] = useState(false);
  const load = () => api('/admin/users').then((r) => setUsers(r.users)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const patch = async (u, body) => {
    try { const r = await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, ...r.user } : x))); say(T('اتحفظ', 'Saved')); }
    catch (e) { say(e.message, 'warn'); }
  };
  if (!users) return <Spinner />;
  const sel = inputCls + ' !min-h-[44px] !px-2';
  return <>
    <div className="flex justify-end mb-3"><Btn kind="dark" icon={UserPlus} onClick={() => setAdd(true)}>{T('حساب جديد لخادم وسائل إيضاح', 'New A/V servant account')}</Btn></div>
    <div className="bg-white rounded-2xl border border-line overflow-x-auto">
      <table className="w-full text-[16px] min-w-[980px]">
        <thead><tr className="bg-sand text-muted">{[T('الاسم', 'Name'), T('الموبايل / الإيميل', 'Phone / email'), T('اللقب', 'Title'), T('الخدمة', 'Ministry'), T('الصلاحية', 'Role'), ''].map((h, k) => <th key={k} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>{users.map((u) =>
          <tr key={u.id} className="border-t border-line">
            <td className="p-3 font-bold">{uName(u)}</td>
            <td className="p-3 text-[14px]" dir="ltr"><span className="block font-bold">{u.phone}</span><span className="text-muted">{u.gmail || '—'}</span></td>
            <td className="p-3"><select className={sel} value={u.title ?? ''} onChange={(e) => patch(u, { title: e.target.value === '' ? null : +e.target.value })}><option value="">—</option>{TITLES.map((t, i) => <option key={i} value={i}>{L(t)}</option>)}</select></td>
            <td className="p-3"><select className={sel} value={u.gradegroup ?? ''} onChange={(e) => patch(u, { gradegroup: e.target.value || null })}><option value="">—</option>
              {[...new Set([...gradegroups, ...(u.gradegroup ? [u.gradegroup] : [])])].map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}</select></td>
            <td className="p-3"><select className={sel} value={uiRole(u)} disabled={u.id === me.id} onChange={(e) => patch(u, { role: e.target.value })}>{Object.keys(ROLE_LBL).map((r) => <option key={r} value={r}>{L(ROLE_LBL[r])}</option>)}</select></td>
            <td className="p-3"><Btn kind="ghost" icon={KeyRound} className="!min-h-[44px]" onClick={() => setPw({ u, v: '' })}>{T('كلمة سر جديدة', 'New password')}</Btn></td>
          </tr>)}</tbody>
      </table>
    </div>
    <p className="text-muted text-[14px] mt-2">{T('أمين الخدمة: غيّر صلاحيته لـ «أمين خدمة» واختار خدمته (لأمين ابتدائي يوم الجمعة اختار «ابتدائي يوم الجمعة» – حسابه بيجمع أولى لحد سادسة). الأسعار بتظهر لأمين الخدمة وخدام وسائل الإيضاح بس.', 'To make a coordinator, set the role to “Coordinator” and pick the ministry. Prices are shown to coordinators and A/V servants only.')}</p>
    {pw && <Modal title={T('كلمة سر جديدة لـ ', 'New password for ') + uName(pw.u)} onClose={() => setPw(null)}>
      <Field label={T('كلمة السر الجديدة (6 حروف أو أكتر)', 'New password (6+ characters)')}><PasswordInput value={pw.v} onChange={(e) => setPw({ ...pw, v: e.target.value })} autoComplete="new-password" /></Field>
      <Btn className="w-full" icon={Check} disabled={pw.v.length < 6} onClick={async () => { try { await api(`/admin/users/${pw.u.id}/reset-password`, { method: 'POST', body: { password: pw.v } }); say(T('اتغيرت كلمة السر – ابعتها له', 'Password changed')); setPw(null); } catch (e) { say(e.message, 'warn'); } }}>{T('حفظ', 'Save')}</Btn>
    </Modal>}
    {add && <NewManager gradegroups={gradegroups} onClose={() => setAdd(false)} onDone={() => { setAdd(false); say(T('اتعمل الحساب', 'Account created')); load(); }} />}
  </>;
}

export default function Admin({ me, items, gradegroups, schemaReady, say, onAdd, onEdit, onDelete, onRestore, onImport, onHistory, onChanged, onOpen, version }) {
  const [tab, setTab] = useState('orders');
  const tabs = [['orders', T('الطلبات', 'Bookings'), ClipboardList], ['items', T('الأدوات', 'Items'), Package], ['billing', T('حسابات الخدمات', 'Ministry accounts'), Receipt], ['users', T('المستخدمين', 'Users'), Users]];
  const activeCount = (items || []).filter((it) => it.is_active !== false).length;
  return (
    <section className="max-w-[1240px] mx-auto px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-2xl font-extrabold">{T('لوحة الإدارة', 'Dashboard')}</h2>
        <div className="flex flex-wrap gap-2"><Btn icon={Plus} onClick={onAdd}>{T('إضافة أداة', 'Add item')}</Btn><Btn kind="dark" icon={FileSpreadsheet} onClick={onImport}>{T('رفع من Excel', 'Upload Excel')}</Btn></div>
      </div>
      {schemaReady === false && <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-900">
        <p className="font-extrabold">{T('خطوة واحدة ناقصة في قاعدة البيانات', 'One database step is missing')}</p>
        <p className="text-[15px]">{T('علشان تشتغل حسابات الخدمات (مستحق / تم السداد)، أمين الخدمة، أنكل / ميس، الأسماء الإنجليزي المعدّلة، وأكتر من صورتين للأداة: افتح Supabase ← SQL Editor والصق ملف server/sql/2026-12-v2-interface.sql واضغط Run. باقي الموقع شغال عادي، والمزايا دي هتشتغل لوحدها خلال دقيقة.',
          'To turn on ministry billing, coordinators, titles, custom English names and more than 2 photos per item: open Supabase → SQL Editor, paste server/sql/2026-12-v2-interface.sql and press Run. Everything else already works; these switch on by themselves within a minute.')}</p>
      </div>}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4">{tabs.map(([k, l, Ic]) =>
        <button key={k} onClick={() => setTab(k)} className={`shrink-0 min-h-[48px] rounded-xl px-4 font-bold flex items-center gap-2 border-2 ${tab === k ? 'bg-brand-800 text-white border-brand-800' : 'bg-white border-line'}`}><Ic size={20} />{l}{k === 'items' && items && <span className={`rounded-full px-2 text-sm ${tab === k ? 'bg-white/20' : 'bg-sand'}`}>{activeCount}</span>}</button>)}</div>
      {tab === 'orders' && <Requests say={say} onChanged={onChanged} onOpen={onOpen} version={version} />}
      {tab === 'items' && <ItemsTable items={items} onEdit={onEdit} onDelete={onDelete} onRestore={onRestore} onHistory={onHistory} />}
      {tab === 'billing' && <Billing say={say} />}
      {tab === 'users' && <UsersTable me={me} say={say} gradegroups={gradegroups} />}
    </section>
  );
}
