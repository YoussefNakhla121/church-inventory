import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { LANG, T, L } from '../lib/i18n.js';
import { addDays, ymd, parseYmd, fmtDate, monthName } from '../lib/format.js';
import { MAX_DAYS_AHEAD } from '../lib/text.js';

const WD = [['سبت', 'Sat'], ['أحد', 'Sun'], ['اتنين', 'Mon'], ['تلات', 'Tue'], ['أربع', 'Wed'], ['خميس', 'Thu'], ['جمعة', 'Fri']];

/** Month calendar: from today up to 90 days ahead (the server's booking rule). Weeks start on Saturday. */
export default function Calendar({ value, onChange, min = ymd(addDays(0)), max = ymd(addDays(MAX_DAYS_AHEAD)), hint = true }) {
  const today = ymd(new Date());
  const v = parseYmd(value);
  const [ym, setYm] = useState([v.getFullYear(), v.getMonth()]);
  const months = useMemo(() => { const d = parseYmd(min), end = parseYmd(max), r = []; d.setDate(1); while (d <= end) { r.push([d.getFullYear(), d.getMonth()]); d.setMonth(d.getMonth() + 1); } return r; }, [min, max]);
  const idx = months.findIndex((m) => m[0] === ym[0] && m[1] === ym[1]);
  const first = new Date(ym[0], ym[1], 1, 12), lead = (first.getDay() + 1) % 7, dim = new Date(ym[0], ym[1] + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, k) => ymd(new Date(ym[0], ym[1], k + 1, 12)))];
  const Prev = LANG === 'ar' ? ChevronRight : ChevronLeft, Next = LANG === 'ar' ? ChevronLeft : ChevronRight;
  return (
    <div className="rounded-2xl border-2 border-line bg-white p-3">
      <div className="flex items-center gap-2 mb-3">
        <button type="button" aria-label={T('الشهر اللي فات', 'Previous month')} disabled={idx <= 0} onClick={() => setYm(months[idx - 1])} className="w-11 h-11 md:w-12 md:h-12 rounded-xl bg-sand grid place-items-center disabled:opacity-30"><Prev /></button>
        <select aria-label={T('الشهر', 'Month')} value={idx} onChange={(e) => setYm(months[+e.target.value])} className="flex-1 min-h-[44px] md:min-h-[48px] rounded-xl border-2 border-line bg-white px-3 font-extrabold text-center text-base md:text-lg">
          {months.map((m, k) => <option key={k} value={k}>{monthName(m[0], m[1])}</option>)}
        </select>
        <button type="button" aria-label={T('الشهر الجاي', 'Next month')} disabled={idx >= months.length - 1} onClick={() => setYm(months[idx + 1])} className="w-11 h-11 md:w-12 md:h-12 rounded-xl bg-sand grid place-items-center disabled:opacity-30"><Next /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WD.map((w) => <span key={w[1]} className="text-[13px] font-bold text-muted py-1">{L(w)}</span>)}
        {cells.map((d, k) => {
          if (!d) return <span key={'e' + k} />;
          const off = d < min || d > max, on = d === value;
          return <button type="button" key={d} disabled={off} onClick={() => onChange(d)} aria-pressed={on} aria-label={fmtDate(d)}
            className={`h-10 md:h-12 rounded-xl text-[16px] md:text-[17px] font-bold ${on ? 'bg-brand text-white' : off ? 'text-line cursor-not-allowed' : 'bg-sand hover:bg-brand-50 ' + (d === today ? 'ring-2 ring-brand-100' : '')}`}>{+d.slice(8)}</button>;
        })}
      </div>
      {hint && <p className="text-[13px] text-muted mt-2">{T(`تقدر تحجز لحد ${MAX_DAYS_AHEAD} يوم قدام`, `You can book up to ${MAX_DAYS_AHEAD} days ahead`)}</p>}
    </div>
  );
}
