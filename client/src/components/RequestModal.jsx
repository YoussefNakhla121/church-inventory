import { useEffect, useState } from 'react';
import { Send, PackageCheck, RotateCcw, XCircle, ClipboardCheck, Phone, Mail, AlertTriangle, Check, Pencil } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { fmtDate, fmtTime, fmtShort, itemName, uiRole } from '../lib/format.js';
import OrderCard from './OrderCard.jsx';
import EditOrder from './EditOrder.jsx';
import { Modal, Btn, Spinner, ErrorText, inputCls, statusLabel } from './ui.jsx';

const CONDITIONS = [['good', 'سليمة', 'Good', 'bg-green-50 text-ok border-green-200'], ['damaged', 'فيها تلف', 'Damaged', 'bg-amber-50 text-amber-800 border-amber-200'], ['missing', 'ناقصة / ضايعة', 'Missing', 'bg-red-50 text-bad border-red-200']];
const condLabel = (c) => { const x = CONDITIONS.find((k) => k[0] === c); return x ? T(x[1], x[2]) : c; };
const condCls = (c) => CONDITIONS.find((k) => k[0] === c)?.[3] || 'bg-sand border-line';

function Comments({ id, me }) {
  const [list, setList] = useState(null), [body, setBody] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api(`/requests/${id}/comments`).then(setList).catch((e) => setErr(e.message)); }, [id]);
  const send = async (e) => {
    e.preventDefault(); if (!body.trim()) return;
    setBusy(true); setErr('');
    try { const c = await api(`/requests/${id}/comments`, { method: 'POST', body: { body: body.trim() } }); setList((l) => [...(l || []), c]); setBody(''); }
    catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <div className="mt-5">
      <h3 className="font-extrabold text-lg mb-2">{T('التعليقات', 'Comments')}</h3>
      {!list && !err ? <Spinner /> : <div className="space-y-2 mb-3">
        {(list || []).length ? list.map((c) => {
          const mine = c.author?.id === me.id, team = c.author?.role === 'manager';
          return (
            <div key={c.id} className={`rounded-2xl border p-3 ${mine ? 'bg-brand-50 border-brand-100 ms-8' : team ? 'bg-white border-line me-8' : 'bg-sand border-line me-8'}`}>
              <p className="text-[14px] text-muted"><bdi><b className="text-ink">{c.author?.full_name}</b></bdi>{team && ` · ${T('خدام وسائل الإيضاح', 'A/V Servants')}`} · {fmtShort(c.created_at)} {fmtTime(c.created_at)}</p>
              <p className="whitespace-pre-wrap">{c.body}</p>
            </div>);
        }) : <p className="text-muted">{T('مفيش تعليقات لسه. اكتب أي سؤال أو تفاصيل هنا.', 'No comments yet. Ask anything here.')}</p>}
      </div>}
      <ErrorText>{err}</ErrorText>
      <form onSubmit={send} className="flex gap-2 items-end">
        <textarea className={inputCls + ' py-3 min-h-[56px]'} rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={T('اكتب تعليق…', 'Write a comment…')} aria-label={T('تعليق', 'Comment')} />
        <Btn type="submit" icon={Send} disabled={busy || !body.trim()}>{T('إرسال', 'Send')}</Btn>
      </form>
    </div>
  );
}

function ConditionReports({ o, say }) {
  const [reports, setReports] = useState(null), [form, setForm] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const load = () => api(`/requests/${o.id}/condition-reports`).then(setReports).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [o.id]);
  const start = () => setForm(Object.fromEntries(o.items.filter((i) => i.id).map((i) => [i.id, { condition: 'good', notes: '' }])));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api(`/requests/${o.id}/condition-reports`, { method: 'POST', body: { reports: Object.entries(form).map(([item_id, v]) => ({ item_id, condition: v.condition, notes: v.notes.trim() || null })) } });
      setForm(null); say(T('اتسجل تقرير الحالة', 'Condition report saved')); load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="mt-5 rounded-2xl border-2 border-line p-4">
      <h3 className="font-extrabold text-lg mb-2 flex items-center gap-2"><ClipboardCheck className="text-brand" />{T('حالة الأدوات بعد الرجوع', 'Condition after return')}</h3>
      <ErrorText>{err}</ErrorText>
      {!reports ? <Spinner /> : reports.length ? <div className="space-y-2">{reports.map((r) =>
        <div key={r.id} className="flex flex-wrap items-center gap-2">
          <b>{r.items?.name}</b><span className={`rounded-full border px-2.5 text-sm font-bold ${condCls(r.condition)}`}>{condLabel(r.condition)}</span>
          {r.notes && <span className="text-muted">— {r.notes}</span>}<span className="text-[13px] text-muted">(<bdi>{r.reporter?.full_name}</bdi>, {fmtShort(r.reported_at)})</span>
        </div>)}</div>
        : !form && <div><p className="text-muted mb-2">{T('لسه متسجلش حالة الأدوات.', 'Not reported yet.')}</p><Btn icon={ClipboardCheck} onClick={start}>{T('سجّل حالة الأدوات', 'Report condition')}</Btn></div>}
      {form && <div className="space-y-3">
        {o.items.filter((i) => form[i.id]).map((i) => <div key={i.id} className="rounded-xl bg-sand border border-line p-3">
          <p className="font-bold mb-2">{itemName(i)} × {i.quantity}</p>
          <div className="grid grid-cols-3 gap-2 mb-2">{CONDITIONS.map(([k, ar, en]) =>
            <button type="button" key={k} onClick={() => setForm({ ...form, [i.id]: { ...form[i.id], condition: k } })}
              className={`min-h-[44px] rounded-xl border-2 font-bold text-[15px] ${form[i.id].condition === k ? 'border-brand bg-white text-brand' : 'border-line bg-white/60'}`}>{T(ar, en)}</button>)}</div>
          <input className={inputCls + ' !min-h-[44px]'} value={form[i.id].notes} onChange={(e) => setForm({ ...form, [i.id]: { ...form[i.id], notes: e.target.value } })} placeholder={T('ملاحظات (مثلاً: الرجل مكسورة)', 'Notes (e.g. cracked leg)')} />
        </div>)}
        <div className="grid grid-cols-2 gap-2"><Btn kind="ok" icon={Check} disabled={busy} onClick={save}>{T('حفظ التقرير', 'Save report')}</Btn><Btn kind="soft" onClick={() => setForm(null)}>{T('رجوع', 'Back')}</Btn></div>
      </div>}
    </div>
  );
}

/** Request details: items, times, status, conflict details, actions and the comment thread. */
export default function RequestModal({ o: initial, me, say, onClose, onChanged, startEditing = false }) {
  const [o, setO] = useState(initial), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [editing, setEditing] = useState(startEditing);
  const [confirmCancel, setConfirmCancel] = useState(null);
  const role = uiRole(me), admin = role === 'admin', price = role === 'coord' || admin;
  const refresh = () => api(`/requests/${o.id}/view`).then((r) => setO(r.request)).catch(() => {});
  const status = async (next, msg) => {
    setBusy(true); setErr('');
    try { await api(`/requests/${o.id}/status`, { method: 'PATCH', body: { status: next } }); say(msg); await refresh(); onChanged(); setConfirmCancel(null); }
    catch (e) {
      const c = e.data?.conflicts;
      setErr(c?.length ? T('مينفعش: ', 'Not possible: ') + c.map((x) => `${x.item_name} (${T('المتاح', 'free')} ${x.available_in_window})`).join('، ') : e.message);
      setConfirmCancel(null);
    }
    setBusy(false);
  };
  const cancelMine = async () => {
    setBusy(true); setErr('');
    try { await api(`/requests/${o.id}/cancel`, { method: 'PATCH' }); say(T('اتلغى الطلب ورجعت الأدوات للمتاح', 'Request cancelled')); await refresh(); onChanged(); setConfirmCancel(null); }
    catch (e) { setErr(e.message); setConfirmCancel(null); }
    setBusy(false);
  };
  const mine = o.user?.id === me.id;
  // the requester can change their own order until it is prepared or over; A/V servants can also fix it afterwards (billing)
  const canEdit = admin ? ['approved', 'prepared', 'completed'].includes(o.status) : mine && o.status === 'approved' && new Date(o.end) > new Date();
  if (confirmCancel) return (
    <Modal title={T('تأكيد إلغاء الطلب', 'Confirm cancellation')} onClose={() => !busy && setConfirmCancel(null)}>
      <p className="text-lg mb-5">{T('متأكد إنك عايز تلغي الطلب ده؟ الأدوات هترجع للمتاح.', 'Are you sure you want to cancel this request? The items will be released.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="danger" icon={XCircle} disabled={busy} onClick={() => (confirmCancel === 'admin' ? status('cancelled', T('اتلغى الطلب', 'Request cancelled')) : cancelMine())}>{busy ? T('لحظة…', 'One moment…') : T('أيوه، الغي الطلب', 'Yes, cancel')}</Btn>
        <Btn kind="soft" disabled={busy} onClick={() => setConfirmCancel(null)}>{T('لأ، رجوع', 'No, keep it')}</Btn>
      </div>
    </Modal>
  );
  return (
    <Modal wide title={T('تفاصيل الطلب', 'Request details')} onClose={onClose}>
      {editing
        ? <EditOrder o={o} admin={admin} onCancel={() => setEditing(false)} onSaved={(r) => { setO(r); setEditing(false); say(T('اتعدّل الطلب', 'Request updated')); onChanged(); }} />
        : <OrderCard o={o} showPrice={price} />}
      {admin && o.user && <div className="flex flex-wrap gap-2 mb-3">
        {o.user.phone && <a href={`tel:${o.user.phone}`} className="min-h-[44px] rounded-xl px-3 font-bold bg-sand border border-line inline-flex items-center gap-2" dir="ltr"><Phone size={18} />{o.user.phone}</a>}
        {o.user.email && <a href={`mailto:${o.user.email}`} className="min-h-[44px] rounded-xl px-3 font-bold bg-sand border border-line inline-flex items-center gap-2" dir="ltr"><Mail size={18} />{o.user.email}</a>}
      </div>}
      {o.status === 'rejected' && o.rejection_detail?.conflicts?.length > 0 && <div className="mb-3 rounded-xl bg-red-50 border border-red-200 p-3 text-bad">
        <p className="font-extrabold flex items-center gap-2 mb-1"><AlertTriangle size={20} />{T('اترفض لأن الأدوات دي مكنتش متاحة:', 'Rejected because these were not free:')}</p>
        <ul className="list-disc ps-6 font-bold">{o.rejection_detail.conflicts.map((c) =>
          <li key={c.item_id}>{c.item_name}: {T(`اتطلب ${c.requested}، المتاح كان ${c.available_in_window} من ${c.total_quantity}`, `requested ${c.requested}, free ${c.available_in_window} of ${c.total_quantity}`)}</li>)}</ul>
      </div>}
      <ErrorText>{err}</ErrorText>
      <div className="flex flex-wrap gap-2">
        {canEdit && !editing && <Btn kind="gold" icon={Pencil} disabled={busy} onClick={() => setEditing(true)}>{admin ? T('تعديل الطلب والحساب', 'Edit request & account') : T('تعديل الطلب', 'Edit request')}</Btn>}
        {admin && o.status === 'approved' && <Btn icon={PackageCheck} disabled={busy} onClick={() => status('prepared', T('الطلب اتجهز', 'Marked prepared'))}>{T('اتجهز / اتسلم', 'Mark prepared / handed over')}</Btn>}
        {admin && ['approved', 'prepared'].includes(o.status) && <Btn kind="ok" icon={RotateCcw} disabled={busy} onClick={() => status('completed', T('اترجعت ورجعت للمخزن', 'Returned and restocked'))}>{T('اترجعت (رجّعها للمخزن)', 'Mark returned (restock)')}</Btn>}
        {admin && ['approved', 'prepared'].includes(o.status) && <Btn kind="ghost" icon={XCircle} className="!text-bad" disabled={busy} onClick={() => setConfirmCancel('admin')}>{T('إلغاء', 'Cancel')}</Btn>}
        {admin && <label className="inline-flex items-center gap-2 ms-auto">
          <span className="text-[14px] text-muted font-bold">{T('غيّر الحالة:', 'Set status:')}</span>
          <select className={inputCls + ' !min-h-[48px] !w-auto'} value={o.status} disabled={busy}
            onChange={(e) => {
              const next = e.target.value;
              if (next === o.status) return;
              if (next === 'cancelled') return setConfirmCancel('admin');
              status(next, T('اتغيرت الحالة', 'Status changed'));
            }}>
            {['approved', 'prepared', 'completed', 'cancelled', 'rejected'].map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
          </select>
        </label>}
        {!admin && mine && o.status === 'approved' && <Btn kind="ghost" icon={XCircle} className="!text-bad" disabled={busy} onClick={() => setConfirmCancel('mine')}>{T('إلغاء الطلب', 'Cancel request')}</Btn>}
      </div>
      {!admin && o.status === 'prepared' && <p className="mt-2 text-muted text-[15px]">{T('الطلب اتجهز، ولو محتاج تلغيه كلّم خدام وسائل الإيضاح.', 'Already prepared — to cancel, contact the A/V servants.')}</p>}
      {admin && o.status === 'completed' && <ConditionReports o={o} say={say} />}
      <p className="mt-4 text-[13px] text-muted">{T('اتعمل', 'Created')} {fmtDate(o.created_at)} · {fmtTime(o.created_at)} — {statusLabel(o.status)}</p>
      <Comments id={o.id} me={me} />
    </Modal>
  );
}
