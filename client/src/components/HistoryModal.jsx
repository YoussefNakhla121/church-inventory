import { useEffect, useState } from 'react';
import { Calendar as CalIcon, Clock, ClipboardCheck } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { fmtDate, fmtShort, fmtTime, fmtDur, durMin, sameDay, money, itemName, minName, reqUser } from '../lib/format.js';
import { Modal, Status, Spinner, ErrorText } from './ui.jsx';

const COND = { good: ['سليمة', 'Good', 'bg-green-50 text-ok border-green-200'], damaged: ['فيها تلف', 'Damaged', 'bg-amber-50 text-amber-800 border-amber-200'], missing: ['ناقصة / ضايعة', 'Missing', 'bg-red-50 text-bad border-red-200'] };

/** Who took this item, from which ministry, when and for how long — plus its condition reports. */
export default function HistoryModal({ it, onClose }) {
  const [hs, setHs] = useState(null), [reports, setReports] = useState([]), [err, setErr] = useState('');
  useEffect(() => { api(`/items/${it.id}/history`).then((r) => { setHs(r.requests); setReports(r.reports); }).catch((e) => setErr(e.message)); }, [it.id]);
  const now = new Date();
  const units = (hs || []).reduce((s, o) => s + o.quantity, 0);
  const out = (hs || []).filter((o) => ['approved', 'prepared'].includes(o.status) && new Date(o.start) <= now && new Date(o.end) > now).reduce((s, o) => s + o.quantity, 0);
  const damaged = reports.filter((r) => r.condition !== 'good').length;
  return (
    <Modal wide title={T('سجل الأداة: ', 'History: ') + itemName(it)} onClose={onClose}>
      <ErrorText>{err}</ErrorText>
      {!hs && !err ? <Spinner /> : hs && <>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[[T('مرات الحجز', 'Times booked'), hs.length], [T('إجمالي القطع', 'Total units'), units], [T('برّه دلوقتي', 'Out now'), out],
            [T('آخر حجز', 'Last booking'), hs[0] ? fmtShort(hs[0].start) : '—'], [T('تقارير تلف / نقص', 'Damage / missing'), damaged]].map(([l, v]) =>
            <div key={l} className="rounded-2xl bg-sand border border-line p-3"><p className="text-[14px] text-muted">{l}</p><p className="text-2xl font-extrabold">{v}</p></div>)}
        </div>
        {reports.length > 0 && <div className="mb-5">
          <h3 className="font-extrabold text-lg mb-2 flex items-center gap-2"><ClipboardCheck className="text-brand" />{T('سجل الحالة', 'Condition history')}</h3>
          <div className="space-y-2">{reports.map((r) => <div key={r.id} className="rounded-2xl border border-line p-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 text-sm font-bold ${COND[r.condition]?.[2] || ''}`}>{COND[r.condition] ? T(COND[r.condition][0], COND[r.condition][1]) : r.condition}</span>
            {r.notes && <span>{r.notes}</span>}
            <span className="text-[14px] text-muted ms-auto"><bdi>{r.reporter?.label}</bdi> · {fmtShort(r.reported_at)}</span>
          </div>)}</div>
        </div>}
        {hs.length ? <div className="space-y-2">{hs.map((o) =>
          <div key={o.id} className="rounded-2xl border border-line p-3 grid gap-1 sm:grid-cols-[1.3fr_1.4fr_auto] sm:items-center">
            <div><p className="font-extrabold">{reqUser(o)}</p><p className="text-[14px] text-muted">{minName(o.ministry)}</p></div>
            <div className="text-[15px]">
              <p className="flex items-center gap-1.5"><CalIcon size={16} className="text-brand" />{fmtDate(o.start)}{!sameDay(o.start, o.end) && <> {T('←', '→')} {fmtDate(o.end)}</>}</p>
              <p className="flex items-center gap-1.5"><Clock size={16} className="text-brand" />{fmtTime(o.start)} – {fmtTime(o.end)} <span className="text-muted">({fmtDur(durMin(o.start, o.end))})</span></p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end"><span className="font-bold">× {o.quantity}</span>{o.fee != null && <span className="font-bold text-ok">{money(o.fee)}</span>}<Status o={o} showPay={false} /></div>
          </div>)}</div>
          : <p className="text-muted text-center py-8">{T('الأداة دي لسه محدش طلبها.', 'No one has booked this item yet.')}</p>}
      </>}
    </Modal>
  );
}
