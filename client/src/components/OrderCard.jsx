import { Calendar as CalIcon, Clock, MessageSquare, ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';
import { LANG, T } from '../lib/i18n.js';
import { fmtDate, fmtTime, fmtDur, durMin, sameDay, money, itemName, minName, reqUser } from '../lib/format.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import { Status } from './ui.jsx';

/** One request: its items, pick-up and return time, status and (for coordinators/admins) the fee. */
export default function OrderCard({ o, showPrice, onOpen, children }) {
  const Go = LANG === 'ar' ? ChevronLeft : ChevronRight;
  return (
    <div className="rounded-2xl bg-white border border-line p-4 mb-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1">
          <div className="flex flex-wrap gap-2 mb-1">{o.items.map((it, k) =>
            <span key={k} className="inline-flex items-center gap-2 rounded-xl bg-sand border border-line ps-1 pe-2 py-1">
              <img src={it.image || PLACEHOLDER} alt="" className="w-10 aspect-[4/3] object-cover rounded-lg" />
              <b className="text-[15px]">{itemName(it)}</b><span className="text-muted">× {it.quantity}</span>
            </span>)}</div>
          {o.items.filter((it) => it.lessons?.length).map((it, k) =>
            <p key={k} className="text-[15px] mb-1 flex flex-wrap items-center gap-x-1.5"><BookOpen size={16} className="text-brand" /><b>{itemName(it)}:</b>
              <bdi>{it.lessons.map((l) => l.title).join('، ')}</bdi></p>)}
          <p className="text-[15px] text-muted"><bdi>{reqUser(o)}</bdi> · <bdi>{minName(o.ministry)}</bdi>{o.user?.phone && <> · <span dir="ltr" className="inline-block">{o.user.phone}</span></>}</p>
        </div>
        <Status o={o} showPay={showPrice} />
      </div>
      <div className="mt-2 text-[15px] flex flex-wrap gap-x-5 gap-y-1">
        <span className="flex items-center gap-1.5"><CalIcon size={17} className="text-brand" />{fmtDate(o.start)}{!sameDay(o.start, o.end) && <> {T('←', '→')} {fmtDate(o.end)}</>}</span>
        <span className="flex items-center gap-1.5"><Clock size={17} className="text-brand" />{fmtTime(o.start)} – {fmtTime(o.end)} <span className="text-muted">({fmtDur(durMin(o.start, o.end))})</span></span>
        {showPrice && o.fee != null && <span className="font-extrabold text-ok">{money(o.fee)}</span>}
      </div>
      {o.notes && <p className="mt-2 text-[15px] text-muted flex gap-1.5"><MessageSquare size={17} className="mt-1 shrink-0" />{o.notes}</p>}
      {(children || onOpen) && <div className="mt-3 flex flex-wrap gap-2">
        {onOpen && <button type="button" onClick={() => onOpen(o)} className="min-h-[48px] rounded-xl px-4 font-bold bg-white text-brand-800 border-2 border-line hover:bg-sand inline-flex items-center gap-2">
          <MessageSquare size={19} />{T('التفاصيل والتعليقات', 'Details & comments')}<Go size={18} /></button>}
        {children}
      </div>}
    </div>
  );
}
