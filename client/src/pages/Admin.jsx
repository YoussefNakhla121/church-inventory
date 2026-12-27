import { useEffect, useState } from 'react';
import { Plus, FileSpreadsheet, ClipboardList, Package, Receipt, Users, RotateCcw, XCircle, History, Pencil, Trash2, Check, KeyRound, PackageCheck, Undo2, UserPlus, UserX, Download, Wallet, FileSpreadsheet as FileXls, MessageCircle, Phone, Search, X } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { api, download } from '../lib/api.js';
import { money, itemName, uName, ROLE_LBL, uiRole, ymd, groupLabel, accountOf, fmtShort, myGroups } from '../lib/format.js';
import { TITLES, norm } from '../lib/text.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import OrderCard from '../components/OrderCard.jsx';
import EditOrder from '../components/EditOrder.jsx';
import { Btn, Modal, Field, ErrorText, Spinner, inputCls } from '../components/ui.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

const STATUS_TABS = [
  ['active', 'الجارية', 'Current'], ['approved', 'اتأكدت', 'Confirmed'], ['prepared', 'جاهزة / برّه', 'Prepared / out'],
  ['completed', 'اترجعت', 'Returned'], ['cancelled', 'اتلغت', 'Cancelled'], ['rejected', 'اترفضت', 'Rejected'],
];

/** Requests that touch the chosen day (pick-up, return or anything in between). */
const shown = (list, day) => (!day ? list : list.filter((o) => ymd(new Date(o.start)) <= day && ymd(new Date(o.end)) >= day));

function Requests({ say, onChanged, onOpen, version }) {
  const [status, setStatus] = useState('active'), [list, setList] = useState(null), [day, setDay] = useState(''), [editing, setEditing] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(null), [busy, setBusy] = useState(false);
  const load = () => { setList(null); api('/admin/requests', { params: { status } }).then((r) => setList(r.requests)).catch((e) => say(e.message, 'warn')); };
  useEffect(load, [status, version]);
  const act = async (o, next, msg) => {
    try { await api(`/requests/${o.id}/status`, { method: 'PATCH', body: { status: next } }); say(msg); load(); onChanged(); return true; }
    catch (e) { say(e.data?.conflicts?.length ? T('فيه أدوات مش متاحة للوقت ده', 'Some items are not free at that time') : e.message, 'warn'); return false; }
  };
  const doCancel = async () => {
    if (!confirmCancel) return;
    setBusy(true);
    const ok = await act(confirmCancel, 'cancelled', T('اتلغى الطلب', 'Request cancelled'));
    setBusy(false);
    if (ok) setConfirmCancel(null);
  };
  return <>
    <div className="flex gap-2 mb-4 overflow-x-auto">{STATUS_TABS.map(([k, ar, en]) =>
      <button key={k} onClick={() => setStatus(k)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${status === k ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{T(ar, en)}</button>)}</div>
    <label className="flex flex-wrap items-center gap-2 mb-4 font-bold">{T('طلبات يوم معيّن:', 'Requests on a day:')}
      <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={inputCls + ' !w-auto !min-h-[44px]'} />
      {day && <Btn kind="soft" className="!min-h-[44px]" onClick={() => setDay('')}>{T('كل الأيام', 'All days')}</Btn>}</label>
    {!list ? <Spinner /> : shown(list, day).length ? <div className="grid lg:grid-cols-2 gap-x-4">{shown(list, day).map((o) =>
      <OrderCard key={o.id} o={o} showPrice onOpen={onOpen}>
        {['approved', 'prepared', 'completed'].includes(o.status) && editing !== o.id && <Btn kind="gold" icon={Pencil} onClick={() => setEditing(o.id)}>{T('تعديل الطلب والحساب', 'Edit request & account')}</Btn>}
        {editing === o.id && <div className="w-full"><EditOrder o={o} admin onCancel={() => setEditing(null)}
          onSaved={(r) => { setList((l) => l.map((x) => (x.id === o.id ? r : x))); setEditing(null); say(T('اتعدّل الطلب', 'Request updated')); onChanged(); }} /></div>}
        {editing !== o.id && o.status === 'approved' && <Btn icon={PackageCheck} onClick={() => act(o, 'prepared', T('الطلب اتجهز', 'Marked prepared'))}>{T('اتجهز / اتسلم', 'Prepared')}</Btn>}
        {editing !== o.id && ['approved', 'prepared'].includes(o.status) && <Btn kind="ok" icon={RotateCcw} onClick={() => act(o, 'completed', T('اترجعت ورجعت للمخزن', 'Returned and restocked'))}>{T('اترجعت', 'Returned')}</Btn>}
        {editing !== o.id && ['approved', 'prepared'].includes(o.status) && <Btn kind="ghost" icon={XCircle} className="!text-bad" onClick={() => setConfirmCancel(o)}>{T('إلغاء', 'Cancel')}</Btn>}
      </OrderCard>)}</div> : <p className="text-muted">{T('مفيش طلبات هنا.', 'Nothing here.')}</p>}
    {confirmCancel && <Modal title={T('تأكيد إلغاء الطلب', 'Confirm cancellation')} onClose={() => !busy && setConfirmCancel(null)}>
      <p className="text-lg mb-5">{T('متأكد إنك عايز تلغي الطلب ده؟ الأدوات هترجع للمتاح.', 'Are you sure you want to cancel this request? The items will be released.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="danger" icon={XCircle} disabled={busy} onClick={doCancel}>{busy ? T('لحظة…', 'One moment…') : T('أيوه، الغي الطلب', 'Yes, cancel')}</Btn>
        <Btn kind="soft" disabled={busy} onClick={() => setConfirmCancel(null)}>{T('لأ، رجوع', 'No, keep it')}</Btn>
      </div>
    </Modal>}
  </>;
}

function ItemsTable({ items, onEdit, onDelete, onRestore, onHistory }) {
  const [showDeleted, setShowDeleted] = useState(false);
  if (!items) return <Spinner />;
  const deleted = items.filter((it) => it.is_active === false).length;
  const list = items.filter((it) => showDeleted || it.is_active !== false);
  return <>
    {deleted > 0 && <label className="flex items-center gap-2 font-bold cursor-pointer min-h-[44px] mb-2">
      <input type="checkbox" checked={showDeleted} onChange={() => setShowDeleted(!showDeleted)} className="w-5 h-5 accent-[#0A3F9E]" />{T(`اعرض المحذوفة كمان (${deleted})`, `Show deleted too (${deleted})`)}</label>}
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

/** Save a ministry's statement (كشف حساب) in the ministry's own Excel layout. */
const downloadStatement = async (account, say) => {
  try { await download('/statement.xlsx', { params: { account } }); }
  catch (e) { say(e.message, 'warn'); }
};

/** The amount typed in the payment window: more than 0 and not more than what is due. */
const amountOk = (s) => Number(s.amount) > 0 && Number(s.amount) <= s.b.due + 0.001;

function Billing({ say, onPaid }) {
  const [rows, setRows] = useState(null), [settle, setSettle] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api('/admin/billing').then((r) => setRows(r.billing)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const confirm = async () => {
    setBusy(true);
    try {
      const r = await api('/admin/billing/settle', { method: 'POST', body: { ministry: settle.b.ministry, amount: Number(settle.amount), paid_on: settle.date, note: settle.note } });
      say(r.remaining > 0
        ? T(`اتسجل سداد ${money(r.amount)} من ${settle.b.ministry} – فاضل ${money(r.remaining)}`, `Recorded ${money(r.amount)} from ${settle.b.ministry} – ${money(r.remaining)} left`)
        : T(`اتسجل سداد ${money(r.amount)} من ${settle.b.ministry}`, `Recorded ${money(r.amount)} from ${settle.b.ministry}`));
      setSettle(null); load(); onPaid();
    } catch (e) { say(e.message, 'warn'); }
    setBusy(false);
  };
  if (!rows) return <Spinner />;
  return <>
    {rows.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{rows.map((b) =>
      <div key={b.ministry} className="bg-white rounded-2xl border border-line p-4">
        <p className="font-extrabold text-lg">{b.ministry}</p>
        <p className="text-muted text-[15px] mb-2">{T('أمين الخدمة:', 'Coordinator:')} {b.coordinators.join('، ') || T('لم يُحدد', 'Not set')}</p>
        <p className="text-[14px] text-muted">{T('المطلوب سداده', 'Still due')}</p>
        <p className="text-3xl font-extrabold text-amber-700 mb-1">{money(b.due)}</p>
        <p className="text-sm text-muted mb-3">{b.paid > 0 ? T(`مدفوع ${money(b.paid)} من ${money(b.rentals)} · `, `Paid ${money(b.paid)} of ${money(b.rentals)} · `) : ''}{b.count} {T('طلب غير مسدد', 'unpaid')}{b.manual > 0 ? T(` · شامل بنود يدوية ${money(b.manual)}`, ` · incl. manual items ${money(b.manual)}`) : ''}</p>
        <div className="grid gap-2">
          <Btn kind="ok" icon={Check} onClick={() => setSettle({ b, date: ymd(new Date()), note: '', amount: String(b.due) })}>{T('تم السداد', 'Mark as paid')}</Btn>
          <Btn kind="ghost" icon={FileXls} onClick={() => downloadStatement(b.ministry, say)}>{T('كشف الحساب Excel', 'Statement (Excel)')}</Btn>
        </div>
      </div>)}</div> : <p className="text-muted">{T('كل الحسابات مسددة.', 'All accounts settled.')}</p>}
    {settle && <Modal title={T('تسجيل سداد', 'Record a payment')} onClose={() => setSettle(null)}>
      <div className="rounded-2xl bg-sand border border-line p-4 mb-4">
        <p className="font-extrabold text-lg">{settle.b.ministry}</p>
        <p className="text-[14px] text-muted">{T('المطلوب سداده', 'Still due')}</p>
        <p className="text-3xl font-extrabold text-amber-700">{money(settle.b.due)}</p>
      </div>
      <Field label={T('المبلغ اللي اتدفع (ج.م)', 'Amount paid (EGP)')}>
        <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={settle.amount} onChange={(e) => setSettle({ ...settle, amount: e.target.value })} />
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <button type="button" onClick={() => setSettle({ ...settle, amount: String(settle.b.due) })} className="min-h-[40px] rounded-xl px-3 font-bold bg-sand border border-line">{T('المبلغ كله', 'Everything')}</button>
          <span className={`font-bold ${amountOk(settle) ? 'text-muted' : 'text-bad'}`}>
            {amountOk(settle) ? (Number(settle.amount) < settle.b.due ? T(`هيفضل ${money(settle.b.due - Number(settle.amount))}`, `${money(settle.b.due - Number(settle.amount))} will remain`) : T('هيتسدد بالكامل', 'Settled in full'))
              : T(`المبلغ لازم يكون من 1 لحد ${money(settle.b.due)}`, `Amount must be between 1 and ${money(settle.b.due)}`)}</span>
        </div>
      </Field>
      <Field label={T('تاريخ السداد', 'Payment date')}><input type="date" className={inputCls} value={settle.date} max={ymd(new Date())} onChange={(e) => setSettle({ ...settle, date: e.target.value })} /></Field>
      <Field label={T('ملاحظة (اختياري)', 'Note (optional)')}><input className={inputCls} value={settle.note} maxLength={300} onChange={(e) => setSettle({ ...settle, note: e.target.value })} placeholder={T('مثال: كاش مع أنكل مارك', 'e.g. cash from Mark')} /></Field>
      <p className="text-[14px] text-muted mb-3">{T('لو دفعوا أقل من المطلوب اكتب اللي دفعوه والباقي هيفضل مطلوب. السداد بيظهر في تاب «المدفوعات» وفي كشف حساب الخدمة.', 'If they paid less, enter what they paid; the rest stays due. The payment appears in the Payments tab and the statement.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="ok" icon={Check} disabled={busy || !settle.date || !amountOk(settle)} onClick={confirm}>{busy ? T('لحظة…', 'One moment…') : T('تأكيد السداد', 'Confirm payment')}</Btn>
        <Btn kind="soft" onClick={() => setSettle(null)}>{T('رجوع', 'Back')}</Btn>
      </div>
    </Modal>}
  </>;
}

/** Every recorded payment, by ministry: filter, total, Excel download, undo a mistake. */
function Payments({ say, gradegroups, version, onChanged }) {
  const [list, setList] = useState(null), [acc, setAcc] = useState(''), [undo, setUndo] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api('/admin/payments').then((r) => setList(r.payments)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, [version]);
  const accounts = [...new Set([...(gradegroups || []).map(accountOf), ...(list || []).map((p) => p.account)].filter(Boolean))];
  const shown = (list || []).filter((p) => !acc || p.account === acc);
  const total = shown.reduce((s, p) => s + p.amount, 0);
  const doUndo = async () => {
    setBusy(true);
    try { await api(`/admin/payments/${undo.id}`, { method: 'DELETE' }); say(T('اتلغى السداد ورجعت الطلبات مستحقة', 'Payment undone')); setUndo(null); load(); onChanged(); }
    catch (e) { say(e.message, 'warn'); }
    setBusy(false);
  };
  if (!list) return <Spinner />;
  return <>
    <div className="flex flex-wrap items-end gap-2 mb-4">
      <label className="flex-1 min-w-[220px]"><span className="block font-bold mb-1">{T('الخدمة', 'Ministry')}</span>
        <select className={inputCls} value={acc} onChange={(e) => setAcc(e.target.value)}>
          <option value="">{T('كل الخدمات', 'All ministries')}</option>
          {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
        </select></label>
      <Btn kind="ok" icon={Download} onClick={() => download('/admin/payments.xlsx', { params: { account: acc || undefined } }).catch((e) => say(e.message, 'warn'))}>{T('تحميل المدفوعات Excel', 'Payments (Excel)')}</Btn>
      {acc && <Btn kind="dark" icon={FileXls} onClick={() => downloadStatement(acc, say)}>{T('كشف حساب الخدمة Excel', 'Ministry statement (Excel)')}</Btn>}
    </div>
    <div className="grid grid-cols-2 gap-3 mb-4">
      <div className="rounded-2xl bg-white border border-line p-4"><p className="text-muted text-[14px]">{T('إجمالي المدفوع', 'Total paid')}</p><p className="text-3xl font-extrabold text-ok">{money(total)}</p></div>
      <div className="rounded-2xl bg-white border border-line p-4"><p className="text-muted text-[14px]">{T('عدد مرات السداد', 'Payments')}</p><p className="text-3xl font-extrabold">{shown.length}</p></div>
    </div>
    {shown.length ? <div className="bg-white rounded-2xl border border-line overflow-x-auto">
      <table className="w-full text-[16px] min-w-[820px]">
        <thead><tr className="bg-sand text-muted">{[T('التاريخ', 'Date'), T('الخدمة', 'Ministry'), T('المبلغ', 'Amount'), T('سجّلها', 'Recorded by'), T('ملاحظة', 'Note'), ''].map((h, k) => <th key={k} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>{shown.map((p) => <tr key={p.id} className="border-t border-line">
          <td className="p-3 whitespace-nowrap">{fmtShort(p.paid_on)}</td>
          <td className="p-3 font-bold">{p.account}</td>
          <td className="p-3 font-extrabold text-ok whitespace-nowrap">{money(p.amount)}<span className="block text-[13px] text-muted font-semibold">{T(`${p.requests} طلب`, `${p.requests} requests`)}</span></td>
          <td className="p-3">{p.recorded_by_label || '—'}</td>
          <td className="p-3 text-muted">{p.note || '—'}</td>
          <td className="p-3"><Btn kind="ghost" icon={RotateCcw} className="!min-h-[44px] !text-bad whitespace-nowrap" onClick={() => setUndo(p)}>{T('إلغاء السداد', 'Undo')}</Btn></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="text-muted">{T('مفيش مدفوعات متسجلة لسه.', 'No payments recorded yet.')}</p>}
    {undo && <Modal title={T('إلغاء سداد', 'Undo payment')} onClose={() => setUndo(null)}>
      <p className="text-lg mb-2">{T('متأكد إنك عايز تلغي سداد', 'Undo the payment of')} <b>{money(undo.amount)}</b> {T('من', 'from')} <b>{undo.account}</b> ({fmtShort(undo.paid_on)})؟</p>
      <p className="text-muted mb-5">{T(`الـ ${undo.requests} طلب اللي كان بيغطيهم هيرجعوا «مستحق».`, `The ${undo.requests} requests it covered become due again.`)}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="danger" icon={RotateCcw} disabled={busy} onClick={doUndo}>{T('أيوه، الغي السداد', 'Yes, undo')}</Btn>
        <Btn kind="soft" onClick={() => setUndo(null)}>{T('لأ، رجوع', 'No, go back')}</Btn>
      </div>
    </Modal>}
  </>;
}

/** Manual items (not in the catalogue) billed to a ministry: they show in its account and the statement Excel, never on the website. */
function Charges({ say, gradegroups, onChanged }) {
  const blank = { description: '', unit_price: '', quantity: '1', ideas: '1', charged_on: ymd(new Date()), note: '' };
  const [list, setList] = useState(null), [acc, setAcc] = useState(''), [f, setF] = useState(blank), [del, setDel] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api('/admin/charges').then((r) => setList(r.charges)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const accounts = [...new Set([...(gradegroups || []).map(accountOf), ...(list || []).map((c) => c.account)].filter(Boolean))];
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const shown = (list || []).filter((c) => !acc || c.account === acc);
  const amount = Number(f.unit_price || 0) * Number(f.quantity || 0) * Number(f.ideas || 0);
  const add = async (e) => {
    e.preventDefault();
    if (!acc) return say(T('اختار الخدمة الأول', 'Pick the ministry first'), 'warn');
    setBusy(true);
    try {
      await api('/admin/charges', { method: 'POST', body: { account: acc, description: f.description, unit_price: f.unit_price === '' ? '' : Number(f.unit_price), quantity: Number(f.quantity), ideas: Number(f.ideas), charged_on: f.charged_on, note: f.note } });
      say(T('اتضاف البند على حساب الخدمة', 'Item added to the account'));
      setF({ ...blank, charged_on: f.charged_on }); load(); onChanged();
    } catch (er) { say(er.message, 'warn'); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/admin/charges/${del.id}`, { method: 'DELETE' }); say(T('اتمسح البند', 'Item removed')); setDel(null); load(); onChanged(); }
    catch (er) { say(er.message, 'warn'); }
    setBusy(false);
  };
  if (!list) return <Spinner />;
  return <>
    <p className="text-[15px] text-muted mb-3">{T('أي حاجة مش موجودة في الموقع (مثلاً كابل اتشترى أو إصلاح): اكتبها هنا وهتظهر في حساب الخدمة وفي ملف الـ Excel، ومش هتظهر في أدوات الموقع.', 'Anything that is not on the site (a bought cable, a repair): add it here. It shows in the ministry account and the Excel statement, never in the catalogue.')}</p>
    <label className="block mb-4"><span className="block font-bold mb-1">{T('الخدمة', 'Ministry')}</span>
      <select className={inputCls} value={acc} onChange={(e) => setAcc(e.target.value)}>
        <option value="">{T('اختار الخدمة', 'Pick a ministry')}</option>
        {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
      </select></label>
    <form onSubmit={add} className="rounded-2xl bg-white border border-line p-4 mb-5 grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Field label={T('اسم البند', 'Item')}><input className={inputCls} required maxLength={120} value={f.description} onChange={set('description')} placeholder={T('مثلاً: كابل HDMI', 'e.g. HDMI cable')} /></Field></div>
      <Field label={T('سعر الواحد (ج.م)', 'Unit price (EGP)')}><input className={inputCls} required type="number" inputMode="decimal" min="0" step="0.01" value={f.unit_price} onChange={set('unit_price')} /></Field>
      <Field label={T('العدد', 'Quantity')}><input className={inputCls} required type="number" inputMode="numeric" min="1" max="9999" step="1" value={f.quantity} onChange={set('quantity')} /></Field>
      <Field label={T('الفقرات', 'Ideas')}><input className={inputCls} required type="number" inputMode="numeric" min="1" max="99" step="1" value={f.ideas} onChange={set('ideas')} /></Field>
      <Field label={T('التاريخ', 'Date')}><input className={`${inputCls} min-w-0`} required type="date" value={f.charged_on} onChange={set('charged_on')} /></Field>
      <Field label={T('ملاحظة (اختياري)', 'Note (optional)')}><input className={inputCls} maxLength={300} value={f.note} onChange={set('note')} /></Field>
      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-extrabold">{T('الإجمالي:', 'Total:')} {money(Number.isFinite(amount) ? amount : 0)}</p>
        <Btn type="submit" icon={Plus} disabled={busy}>{T('إضافة على الحساب', 'Add to account')}</Btn>
      </div>
    </form>
    {acc && <div className="mb-4"><Btn kind="dark" icon={FileXls} onClick={() => downloadStatement(acc, say)}>{T('كشف حساب الخدمة Excel', 'Ministry statement (Excel)')}</Btn></div>}
    {shown.length ? <div className="bg-white rounded-2xl border border-line overflow-x-auto">
      <table className="w-full text-[16px] min-w-[640px]">
        <thead><tr className="bg-sand text-muted">{[T('التاريخ', 'Date'), T('الخدمة', 'Ministry'), T('البند', 'Item'), T('السعر × العدد', 'Price × qty'), T('الإجمالي', 'Total'), ''].map((h, k) => <th key={k} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>{shown.map((c) => <tr key={c.id} className="border-t border-line">
          <td className="p-3 whitespace-nowrap">{fmtShort(c.charged_on)}</td>
          <td className="p-3 font-bold">{c.account}</td>
          <td className="p-3">{c.description}{c.note ? <span className="block text-[13px] text-muted">{c.note}</span> : null}</td>
          <td className="p-3 whitespace-nowrap">{money(c.unit_price)} × {c.quantity}{c.ideas > 1 ? T(` × ${c.ideas} فقرات`, ` × ${c.ideas} ideas`) : ''}</td>
          <td className="p-3 font-extrabold whitespace-nowrap">{money(c.amount)}</td>
          <td className="p-3"><Btn kind="ghost" icon={Trash2} className="!min-h-[44px] !text-bad whitespace-nowrap" onClick={() => setDel(c)}>{T('مسح', 'Remove')}</Btn></td>
        </tr>)}
        <tr className="border-t-2 border-line bg-sand font-extrabold"><td className="p-3" colSpan={4}>{T('الإجمالي', 'Total')}</td><td className="p-3 whitespace-nowrap">{money(shown.reduce((t, c) => t + c.amount, 0))}</td><td /></tr></tbody>
      </table>
    </div> : <p className="text-muted">{T('مفيش بنود يدوية لسه.', 'No manual items yet.')}</p>}
    {del && <Modal title={T('مسح بند', 'Remove item')} onClose={() => setDel(null)}>
      <p className="text-lg mb-5">{T('متأكد إنك عايز تمسح', 'Remove')} <b>{del.description}</b> ({money(del.amount)}) {T('من حساب', 'from')} <b>{del.account}</b>؟</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="danger" icon={Trash2} disabled={busy} onClick={remove}>{T('أيوه، امسح', 'Yes, remove')}</Btn>
        <Btn kind="soft" onClick={() => setDel(null)}>{T('لأ، رجوع', 'No, go back')}</Btn>
      </div>
    </Modal>}
  </>;
}

function NewAccount({ gradegroups, onClose, onDone }) {
  const [f, setF] = useState({ title: null, name: '', phone: '', email: '', pw: '', group: '', role: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.role) return setErr(T('اختار الصلاحية', 'Choose the role'));
    if (!f.name.trim() || !f.phone.trim() || f.pw.length < 6 || !f.group) return setErr(T('املأ الاسم ورقم الموبايل والخدمة وكلمة السر (6 حروف أو أكتر)', 'Fill in name, mobile number, ministry and password (6+ characters)'));
    setBusy(true);
    try {
      await api('/admin/users', { method: 'POST', body: { role: f.role, title: f.title, full_name: f.name.trim(), phone: f.phone.trim(), gmail: f.email.trim().toLowerCase() || undefined, password: f.pw, gradegroup: f.group } });
      onDone();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  const pick = 'min-h-[48px] rounded-xl border-2 px-3 text-[15px] font-bold flex items-center justify-center gap-2 ';
  return (
    <Modal title={T('حساب جديد', 'New account')} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <div className="mb-4"><span className="block font-bold mb-2">{T('الصلاحية', 'Role')}</span>
          <div className="grid grid-cols-3 gap-2">{Object.keys(ROLE_LBL).map((r) =>
            <button type="button" key={r} onClick={() => setF({ ...f, role: r })} aria-pressed={f.role === r}
              className={pick + (f.role === r ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.role === r && <Check size={18} className="shrink-0" />}{L(ROLE_LBL[r])}</button>)}</div>
          {f.role === 'coord' && <p className="text-[14px] text-muted mt-1">{T('أمين الخدمة بيشوف الأسعار وحساب خدمته. لأمين ابتدائي يوم الجمعة اختار «ابتدائي يوم الجمعة».', 'Coordinators see prices and their ministry account. For Friday primary pick «ابتدائي يوم الجمعة».')}</p>}
          {f.role === 'admin' && <p className="text-[14px] text-muted mt-1">{T('خدام وسائل الإيضاح عندهم كل صلاحيات لوحة الإدارة.', 'A/V servants get the full dashboard.')}</p>}
        </div>
        <div className="mb-4"><span className="block font-bold mb-2">{T('اللقب', 'Title')}</span>
          <div className="grid grid-cols-2 gap-2">{TITLES.map((t, i) =>
            <button type="button" key={i} onClick={() => setF({ ...f, title: f.title === i ? null : i })} aria-pressed={f.title === i}
              className={pick + (f.title === i ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.title === i && <Check size={18} />}{L(t)}</button>)}</div>
        </div>
        <Field label={T('الاسم', 'Name')}><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
        <Field label={T('رقم الموبايل', 'Mobile number')}><input className={inputCls} inputMode="tel" dir="ltr" value={f.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" /></Field>
        <Field label={T('الإيميل (اختياري)', 'Email (optional)')}><input className={inputCls} type="email" dir="ltr" value={f.email} onChange={set('email')} /></Field>
        <Field label={T('كلمة السر', 'Password')}><PasswordInput value={f.pw} onChange={set('pw')} autoComplete="new-password" /></Field>
        <Field label={T('الخدمة', 'Ministry')}><select className={inputCls} value={f.group} onChange={set('group')}><option value="">—</option>{gradegroups.map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}</select></Field>
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" icon={Check} disabled={busy} className="w-full">{busy ? T('لحظة…', 'One moment…') : T('إنشاء الحساب', 'Create account')}</Btn>
      </form>
    </Modal>
  );
}

/** For a servant in several ministries who is a coordinator: which of them he looks after (his accounts). */
function CoordGroups({ u, onChange }) {
  const all = myGroups(u);
  const chosen = (u.coordinator_groups || []).length ? u.coordinator_groups.filter((g) => all.includes(g)) : [u.gradegroup];
  const toggle = (g) => {
    const next = chosen.includes(g) ? chosen.filter((x) => x !== g) : [...chosen, g];
    if (next.length) onChange(all.filter((x) => next.includes(x)));
  };
  return <div className="mt-2 rounded-xl bg-gold-50 border border-gold p-2 min-w-[210px]">
    <p className="text-[13px] font-bold text-gold-700 mb-1">{T('أمين خدمة لـ:', 'Coordinator of:')}</p>
    {all.map((g) => <label key={g} className="flex items-center gap-2 min-h-[36px] cursor-pointer text-[14px] font-bold">
      <input type="checkbox" checked={chosen.includes(g)} onChange={() => toggle(g)} className="w-5 h-5 accent-[#0A3F9E]" />{g}</label>)}
  </div>;
}

function UsersTable({ me, say, gradegroups }) {
  const [users, setUsers] = useState(null), [pw, setPw] = useState(null), [add, setAdd] = useState(false), [del, setDel] = useState(null), [busy, setBusy] = useState(false), [q, setQ] = useState('');
  const load = () => api('/admin/users').then((r) => setUsers(r.users)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const patch = async (u, body) => {
    try { const r = await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, ...r.user } : x))); say(T('اتحفظ', 'Saved')); }
    catch (e) { say(e.message, 'warn'); }
  };
  const remove = async () => {
    setBusy(true);
    try {
      const r = await api(`/admin/users/${del.id}`, { method: 'DELETE' });
      setUsers((us) => us.filter((x) => x.id !== del.id));
      say(r.removed === 'deleted' ? T('اتمسح الحساب', 'Account deleted') : T('اتقفل الحساب – طلباته القديمة فضلت في السجل', 'Account closed – old requests kept'));
      setDel(null);
    } catch (e) { say(e.message, 'warn'); }
    setBusy(false);
  };
  if (!users) return <Spinner />;
  const sel = inputCls + ' !min-h-[44px] !px-2';
  // search by name, phone (any spelling: spaces, +20, leading 0), email, ministry or role
  const needle = norm(q).trim(), digits = q.replace(/\D/g, '').replace(/^(002|20)/, '').replace(/^0/, '');
  const shown = !needle ? users : users.filter((u) => {
    const hay = norm([uName(u), u.full_name, u.gmail, u.gradegroup, ...(u.gradegroups || []), groupLabel(u.gradegroup || ''), L(ROLE_LBL[uiRole(u)] || '')].join(' '));
    const ph = String(u.phone || '').replace(/\D/g, '').replace(/^(002|20)/, '').replace(/^0/, '');
    return needle.split(/\s+/).every((w) => hay.includes(w)) || hay.replace(/\s+/g, '').includes(needle.replace(/\s+/g, '')) || (digits.length >= 3 && ph.includes(digits));
  });
  return <>
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <div className="relative flex-1 min-w-[220px]">
        <Search size={20} className="absolute top-1/2 -translate-y-1/2 start-3 text-muted pointer-events-none" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('دوّر على مستخدم: الاسم، الموبايل، الإيميل أو الخدمة…', 'Search users: name, phone, email or ministry…')}
          className={inputCls + ' !ps-10 !pe-10'} aria-label={T('بحث في المستخدمين', 'Search users')} />
        {q && <button type="button" onClick={() => setQ('')} aria-label={T('مسح البحث', 'Clear search')} className="absolute top-1/2 -translate-y-1/2 end-2 w-8 h-8 rounded-lg hover:bg-sand grid place-items-center"><X size={18} /></button>}
      </div>
      <Btn kind="dark" icon={UserPlus} onClick={() => setAdd(true)}>{T('إضافة حساب جديد', 'Add a new account')}</Btn>
    </div>
    {needle && <p className="text-muted text-[15px] mb-2">{T(`${shown.length} من ${users.length} مستخدم`, `${shown.length} of ${users.length} users`)}</p>}
    <div className="bg-white rounded-2xl border border-line overflow-x-auto">
      <table className="w-full text-[16px] min-w-[1080px]">
        <thead><tr className="bg-sand text-muted">{[T('الاسم', 'Name'), T('الموبايل / الإيميل', 'Phone / email'), T('اللقب', 'Title'), T('الخدمة', 'Ministry'), T('الصلاحية', 'Role'), ''].map((h, k) => <th key={k} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
        <tbody>{!shown.length && <tr><td colSpan={6} className="p-6 text-center text-muted">{T('مفيش مستخدم بالاسم ده', 'No user matches your search')}</td></tr>}{shown.map((u) =>
          <tr key={u.id} className="border-t border-line">
            <td className="p-3 font-bold">{uName(u)}</td>
            <td className="p-3 text-[14px]" dir="ltr"><span className="block font-bold">{u.phone}</span><span className="text-muted">{u.gmail || '—'}</span></td>
            <td className="p-3"><select className={sel} value={u.title ?? ''} onChange={(e) => patch(u, { title: e.target.value === '' ? null : +e.target.value })}><option value="">—</option>{TITLES.map((t, i) => <option key={i} value={i}>{L(t)}</option>)}</select></td>
            <td className="p-3"><select className={sel} value={u.gradegroup ?? ''} onChange={(e) => patch(u, { gradegroup: e.target.value || null })}><option value="">—</option>
              {[...new Set([...gradegroups, ...(u.gradegroup ? [u.gradegroup] : [])])].map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}</select>
              {(u.gradegroups || []).filter((g) => g !== u.gradegroup).length > 0 && <span className="block text-[13px] text-muted mt-1">{T('وكمان:', 'Also:')} {(u.gradegroups || []).filter((g) => g !== u.gradegroup).join('، ')}</span>}
              {uiRole(u) === 'coord' && myGroups(u).length > 1 && <CoordGroups u={u} onChange={(list) => patch(u, { coordinator_groups: list })} />}</td>
            <td className="p-3"><select className={sel} value={uiRole(u)} disabled={u.id === me.id} onChange={(e) => patch(u, { role: e.target.value })}>{Object.keys(ROLE_LBL).map((r) => <option key={r} value={r}>{L(ROLE_LBL[r])}</option>)}</select></td>
            <td className="p-3"><div className="flex gap-2 justify-end items-center">
              {u.role === 'manager' && <span className="text-[13px] text-muted font-bold whitespace-nowrap">{T('حساب محمي', 'Protected')}</span>}
              <Btn kind="ghost" icon={KeyRound} className="!min-h-[44px] whitespace-nowrap" onClick={() => setPw({ u, v: '' })}>{T('كلمة سر جديدة', 'New password')}</Btn>
              {u.id !== me.id && u.role !== 'manager' && <Btn kind="ghost" icon={UserX} className="!min-h-[44px] !text-bad whitespace-nowrap" onClick={() => setDel(u)} aria-label={T('حذف ', 'Remove ') + uName(u)}>{T('حذف', 'Remove')}</Btn>}
            </div></td>
          </tr>)}</tbody>
      </table>
    </div>
    <p className="text-muted text-[14px] mt-2">{T('أمين الخدمة: غيّر صلاحيته لـ «أمين خدمة» واختار خدمته (لأمين ابتدائي يوم الجمعة اختار «ابتدائي يوم الجمعة» – حسابه بيجمع أولى لحد سادسة). الأسعار بتظهر لأمين الخدمة وخدام وسائل الإيضاح بس.', 'To make a coordinator, set the role to “Coordinator” and pick the ministry. Prices are shown to coordinators and A/V servants only.')}</p>
    {pw && <Modal title={T('كلمة سر جديدة لـ ', 'New password for ') + uName(pw.u)} onClose={() => setPw(null)}>
      <Field label={T('كلمة السر الجديدة (6 حروف أو أكتر)', 'New password (6+ characters)')}><PasswordInput value={pw.v} onChange={(e) => setPw({ ...pw, v: e.target.value })} autoComplete="new-password" /></Field>
      <Btn className="w-full" icon={Check} disabled={pw.v.length < 6} onClick={async () => { try { await api(`/admin/users/${pw.u.id}/reset-password`, { method: 'POST', body: { password: pw.v } }); say(T('اتغيرت كلمة السر – ابعتها له', 'Password changed')); setPw(null); } catch (e) { say(e.message, 'warn'); } }}>{T('حفظ', 'Save')}</Btn>
    </Modal>}
    {del && <Modal title={T('حذف مستخدم', 'Remove user')} onClose={() => setDel(null)}>
      <p className="text-lg mb-2">{T('متأكد إنك عايز تحذف حساب', 'Remove the account of')} <b>{uName(del)}</b> <span dir="ltr" className="text-muted">({del.phone})</span>{T('؟', '?')}</p>
      <p className="text-muted mb-5">{T('لو ملوش طلبات قديمة الحساب هيتمسح خالص. لو ليه طلبات أو تعليقات، الحساب هيتقفل ومش هيقدر يدخل تاني، وطلباته القديمة هتفضل في السجل والحسابات.', 'With no history the account is deleted. With old requests or comments it is closed (cannot sign in) and its history stays in the records.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="danger" icon={UserX} disabled={busy} onClick={remove}>{busy ? T('لحظة…', 'One moment…') : T('أيوه، احذف', 'Yes, remove')}</Btn>
        <Btn kind="soft" onClick={() => setDel(null)}>{T('لأ، رجوع', 'No, go back')}</Btn>
      </div>
    </Modal>}
    {add && <NewAccount gradegroups={gradegroups} onClose={() => setAdd(false)} onDone={() => { setAdd(false); say(T('اتعمل الحساب', 'Account created')); load(); }} />}
  </>;
}

function ToolRequests({ say }) {
  const [list, setList] = useState(null), [open, setOpen] = useState(true);
  const load = () => api('/admin/tool-requests').then((r) => setList(r.requests)).catch((e) => say(e.message, 'warn'));
  useEffect(() => { load(); }, []);
  const mark = async (t, status) => {
    try { await api(`/admin/tool-requests/${t.id}`, { method: 'PATCH', body: { status } }); setList((l) => l.map((x) => (x.id === t.id ? { ...x, status } : x))); }
    catch (e) { say(e.message, 'warn'); }
  };
  if (!list) return <Spinner />;
  const shownList = list.filter((t) => open ? t.status === 'open' : t.status === 'done');
  return <>
    <div className="flex gap-2 mb-4">{[[true, T('جديدة', 'New')], [false, T('اتعملت', 'Done')]].map(([k, l]) =>
      <button key={String(k)} onClick={() => setOpen(k)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${open === k ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{l} ({list.filter((t) => (t.status === 'open') === k).length})</button>)}</div>
    {shownList.length ? <div className="grid md:grid-cols-2 gap-3">{shownList.map((t) =>
      <div key={t.id} className="rounded-2xl bg-white border border-line p-4 flex gap-3">
        {t.photo && <a href={t.photo} target="_blank" rel="noreferrer" className="shrink-0"><img src={t.photo} alt="" className="w-24 h-24 rounded-xl object-cover border border-line" /></a>}
        <div className="flex-1 min-w-0">
          <p className="font-extrabold text-lg leading-snug">{t.name}</p>
          {t.notes && <p className="text-[15px] whitespace-pre-wrap">{t.notes}</p>}
          <p className="text-[14px] text-muted mt-1"><bdi>{t.user?.label}</bdi>{t.user?.ministry ? ' · ' + t.user.ministry : ''} · {fmtShort(t.created_at)}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            {t.user?.phone && <a href={`tel:${t.user.phone}`} dir="ltr" className="min-h-[40px] rounded-xl px-3 font-bold bg-sand border border-line inline-flex items-center gap-2"><Phone size={16} />{t.user.phone}</a>}
            {t.status === 'open' ? <Btn kind="ok" icon={Check} className="!min-h-[40px]" onClick={() => mark(t, 'done')}>{T('تم', 'Done')}</Btn>
              : <Btn kind="soft" icon={Undo2} className="!min-h-[40px]" onClick={() => mark(t, 'open')}>{T('رجّعها جديدة', 'Reopen')}</Btn>}
          </div>
        </div>
      </div>)}</div> : <p className="text-muted">{T('مفيش طلبات هنا.', 'Nothing here.')}</p>}
  </>;
}

export default function Admin({ me, items, gradegroups, schemaReady, say, onAdd, onEdit, onDelete, onRestore, onImport, onHistory, onChanged, onOpen, version }) {
  const [tab, setTab] = useState('orders');
  const [payVersion, setPayVersion] = useState(0);
  const tabs = [['orders', T('الطلبات', 'Bookings'), ClipboardList], ['items', T('الأدوات', 'Items'), Package], ['billing', T('حسابات الخدمات', 'Ministry accounts'), Receipt],
    ['payments', T('المدفوعات', 'Payments'), Wallet], ['charges', T('بنود يدوية', 'Manual items'), Plus], ['tools', T('وسائل مطلوبة', 'Tool requests'), MessageCircle], ['users', T('المستخدمين', 'Users'), Users]];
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
      {tab === 'billing' && <Billing say={say} onPaid={() => setPayVersion((v) => v + 1)} />}
      {tab === 'charges' && <Charges say={say} gradegroups={gradegroups} onChanged={() => setPayVersion((v) => v + 1)} />}
      {tab === 'payments' && <Payments say={say} gradegroups={gradegroups} version={payVersion} onChanged={() => setPayVersion((v) => v + 1)} />}
      {tab === 'tools' && <ToolRequests say={say} />}
      {tab === 'users' && <UsersTable me={me} say={say} gradegroups={gradegroups} />}
    </section>
  );
}
