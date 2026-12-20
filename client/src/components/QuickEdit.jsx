import { useState } from 'react';
import { Minus, Plus, Check } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { itemName, groupLabel } from '../lib/format.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import { Btn, ErrorText, inputCls } from './ui.jsx';

/** A/V servants, right on the request card: how many pieces of each item were taken (fixes the bill) and the account it is billed to. */
export default function QuickEdit({ o, gradegroups, onSaved, onCancel }) {
  const lines = o.items.filter((i) => i.id);
  const [qty, setQty] = useState(() => Object.fromEntries(lines.map((i) => [i.id, i.quantity])));
  const [account, setAccount] = useState(o.ministry || '');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const changed = lines.some((i) => qty[i.id] !== i.quantity) || account !== (o.ministry || '');
  const step = (id, d) => setQty((q) => ({ ...q, [id]: Math.max(1, Math.min(999, q[id] + d)) }));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { items: lines.map((i) => ({ item_id: i.id, quantity: qty[i.id] })) };
      if (account && account !== (o.ministry || '')) body.gradegroup = account;
      const r = await api(`/requests/${o.id}/edit`, { method: 'PATCH', body });
      onSaved(r.request);
    } catch (e) {
      const c = e.data?.conflicts;
      setErr(c?.length ? T('مش متاح في وقت الطلب ده: ', 'Not free at that time: ') + c.map((x) => `${x.item_name} (${T('المتاح', 'free')} ${x.available_in_window})`).join('، ') : e.message);
    }
    setBusy(false);
  };
  return (
    <div className="w-full mt-1 rounded-2xl border-2 border-gold bg-gold-50/60 p-3">
      <p className="font-extrabold mb-2">{T('كام قطعة اتاخدت من كل أداة؟', 'How many pieces of each item were taken?')}</p>
      <div className="space-y-2 mb-3">
        {lines.map((i) => <div key={i.id} className="flex items-center gap-2 rounded-xl bg-white border border-line p-2">
          <img src={i.image || PLACEHOLDER} alt="" className="w-11 aspect-[4/3] object-cover rounded-lg shrink-0" />
          <b className="flex-1 min-w-0 text-[15px] leading-snug">{itemName(i)}</b>
          <button type="button" onClick={() => step(i.id, -1)} disabled={qty[i.id] <= 1} aria-label={T('أقل', 'Less')} className="w-11 h-11 rounded-lg bg-sand border border-line grid place-items-center disabled:opacity-40"><Minus size={18} /></button>
          <span className={`w-8 text-center font-extrabold text-lg ${qty[i.id] !== i.quantity ? 'text-brand' : ''}`}>{qty[i.id]}</span>
          <button type="button" onClick={() => step(i.id, 1)} aria-label={T('أكتر', 'More')} className="w-11 h-11 rounded-lg bg-sand border border-line grid place-items-center"><Plus size={18} /></button>
        </div>)}
      </div>
      <label className="block mb-3"><span className="block font-bold mb-1">{T('الحساب (الخدمة اللي بتتحاسب)', 'Account (ministry billed)')}</span>
        <select className={inputCls + ' !min-h-[48px]'} value={account} onChange={(e) => setAccount(e.target.value)}>
          {[...new Set([...(gradegroups || []), ...(o.ministry ? [o.ministry] : [])])].map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}
        </select></label>
      <ErrorText>{err}</ErrorText>
      <div className="grid grid-cols-2 gap-2">
        <Btn kind="ok" icon={Check} disabled={busy || !changed} onClick={save}>{busy ? T('لحظة…', 'One moment…') : T('حفظ', 'Save')}</Btn>
        <Btn kind="soft" onClick={onCancel}>{T('رجوع', 'Back')}</Btn>
      </div>
    </div>
  );
}
