import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Trash2, Check, Search } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { itemName, groupLabel } from '../lib/format.js';
import { norm } from '../lib/text.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import { Btn, ErrorText, Spinner, inputCls } from './ui.jsx';

/**
 * Change a request after it was placed: quantities, add / remove tools (checked for the same
 * time window by the server) and, for A/V servants, the ministry account it is billed to.
 */
export default function EditOrder({ o, admin, onCancel, onSaved }) {
  const [rows, setRows] = useState(() => o.items.filter((i) => i.id).map((i) => ({ ...i })));
  const [account, setAccount] = useState(o.ministry || '');
  const [catalog, setCatalog] = useState(null), [groups, setGroups] = useState([]);
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');

  useEffect(() => {
    // free units in this request's own window; this request's units count as taken, so add them back below
    api('/catalog', { params: { start: o.start, end: o.end } }).then((r) => setCatalog(r.items)).catch((e) => setErr(e.message));
    if (admin) api('/meta').then((m) => setGroups(m.gradegroups || [])).catch(() => {});
  }, []);

  // a returned request holds no stock any more: only its quantities (billing) are corrected, with no availability limit
  const holds = ['approved', 'prepared'].includes(o.status);
  const mine = useMemo(() => Object.fromEntries(o.items.map((i) => [i.id, i.quantity])), [o]);
  const maxFor = (id) => {
    const it = (catalog || []).find((c) => c.id === id);
    return holds && it ? it.available + (mine[id] || 0) : 999;
  };
  const set = (id, qty) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, quantity: Math.max(1, Math.min(qty, maxFor(id))) } : r)));
  const remove = (id) => setRows((rs) => rs.filter((r) => r.id !== id));
  const add = (it) => setRows((rs) => [...rs, { id: it.id, name_ar: it.name_ar, name_en: it.name_en, image: it.images?.[0], quantity: 1 }]);
  const addable = (catalog || []).filter((c) => !rows.some((r) => r.id === c.id) && (!holds || c.available > 0) && c.is_active !== false
    && (!q.trim() || norm(c.name_ar + ' ' + (c.name_en || '')).includes(norm(q))));

  const changed = rows.length !== o.items.length || rows.some((r) => mine[r.id] !== r.quantity) || (admin && account !== (o.ministry || ''));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { items: rows.map((r) => ({ item_id: r.id, quantity: r.quantity })) };
      if (admin && account && account !== (o.ministry || '')) body.gradegroup = account;
      const r = await api(`/requests/${o.id}/edit`, { method: 'PATCH', body });
      onSaved(r.request);
    } catch (e) {
      const c = e.data?.conflicts;
      setErr(c?.length ? T('مش متاح في وقت الطلب ده: ', 'Not free at that time: ') + c.map((x) => `${x.item_name} (${T('المتاح', 'free')} ${x.available_in_window})`).join('، ') : e.message);
    }
    setBusy(false);
  };

  return (
    <div className="mb-4 rounded-2xl border-2 border-brand p-3 sm:p-4 bg-brand-50/40">
      <h3 className="font-extrabold text-lg mb-3">{T('تعديل الطلب', 'Edit request')}</h3>
      {admin && <label className="block mb-3"><span className="block font-bold mb-1">{T('الحساب (الخدمة اللي بتتحاسب)', 'Account (ministry billed)')}</span>
        <select className={inputCls} value={account} onChange={(e) => setAccount(e.target.value)}>
          {[...new Set([...groups, ...(o.ministry ? [o.ministry] : [])])].map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}
        </select></label>}
      <p className="font-bold mb-1.5">{T('الأدوات والكميات', 'Items and quantities')}</p>
      <div className="space-y-2 mb-3">
        {rows.map((r) => <div key={r.id} className="flex items-center gap-2 rounded-xl bg-white border border-line p-2">
          <img src={r.image || PLACEHOLDER} alt="" className="w-12 aspect-[4/3] object-cover rounded-lg shrink-0" />
          <b className="flex-1 min-w-0 text-[15px] leading-snug">{itemName(r)}</b>
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={() => set(r.id, r.quantity - 1)} disabled={r.quantity <= 1} aria-label={T('أقل', 'Less')} className="w-10 h-10 rounded-lg bg-sand border border-line grid place-items-center disabled:opacity-40"><Minus size={18} /></button>
            <span className="w-8 text-center font-extrabold">{r.quantity}</span>
            <button type="button" onClick={() => set(r.id, r.quantity + 1)} disabled={r.quantity >= maxFor(r.id)} aria-label={T('أكتر', 'More')} className="w-10 h-10 rounded-lg bg-sand border border-line grid place-items-center disabled:opacity-40"><Plus size={18} /></button>
          </div>
          <button type="button" onClick={() => remove(r.id)} disabled={rows.length <= 1} aria-label={T('شيل من الطلب', 'Remove')} className="w-10 h-10 rounded-lg text-bad grid place-items-center hover:bg-red-50 disabled:opacity-30 shrink-0"><Trash2 size={19} /></button>
        </div>)}
      </div>
      <p className="font-bold mb-1.5">{holds ? T('ضيف أداة (المتاحة في وقت الطلب بس)', 'Add an item (only those free at this time)') : T('ضيف أداة', 'Add an item')}</p>
      {!catalog ? <Spinner /> : <>
        <div className="relative mb-2"><Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-muted" />
          <input className={inputCls + ' !ps-10 !min-h-[48px]'} value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('دوّر على أداة…', 'Search items…')} /></div>
        <div className="max-h-56 overflow-y-auto space-y-1.5 mb-3">
          {addable.slice(0, 30).map((c) => <button type="button" key={c.id} onClick={() => add(c)} className="w-full flex items-center gap-2 rounded-xl bg-white border border-line p-2 text-start hover:bg-sand">
            <img src={c.images?.[0] || PLACEHOLDER} alt="" className="w-10 aspect-[4/3] object-cover rounded-lg shrink-0" />
            <span className="flex-1 min-w-0 font-bold text-[15px]">{itemName(c)}</span>
            {holds && <span className="text-[13px] text-ok font-bold shrink-0">{T(`متاح ${c.available}`, `${c.available} free`)}</span>}
            <Plus size={18} className="text-brand shrink-0" /></button>)}
          {!addable.length && <p className="text-muted text-[15px]">{T('مفيش أدوات متاحة تانية بالاسم ده.', 'No other free items match.')}</p>}
        </div></>}
      <ErrorText>{err}</ErrorText>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="ok" icon={Check} disabled={busy || !changed || !rows.length} onClick={save}>{busy ? T('لحظة…', 'One moment…') : T('حفظ التعديل', 'Save changes')}</Btn>
        <Btn kind="soft" onClick={onCancel}>{T('رجوع', 'Back')}</Btn>
      </div>
    </div>
  );
}
