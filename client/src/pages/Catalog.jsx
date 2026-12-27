import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CalendarClock, X, Check, PackagePlus } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { hasText, TIME_MIN, TIME_MAX, TIME_STEP } from '../lib/text.js';
import { useBackLayer } from '../lib/history.js';
import { ymd, addDays, atTime, fmtDate, fmtTime } from '../lib/format.js';
import ItemCard from '../components/ItemCard.jsx';
import { lessonText } from '../components/LessonsModal.jsx';
import Calendar from '../components/Calendar.jsx';
import { Spinner, Btn, inputCls } from '../components/ui.jsx';

const TIMES = []; for (let m = TIME_MIN; m <= TIME_MAX; m += TIME_STEP) TIMES.push(m);

/** "Free at a certain time?" — shows availability for a chosen window instead of right now. */
function WindowPicker({ win, onApply, onClear }) {
  const [open, setOpen] = useState(false);
  useBackLayer(open, () => setOpen(false));
  const [date, setDate] = useState(ymd(addDays(1))), [from, setFrom] = useState(10 * 60), [to, setTo] = useState(12 * 60);
  if (!open) return (
    <div className="flex flex-wrap items-center gap-2">
      {win ? <span className="rounded-xl bg-brand-50 border border-brand-100 text-brand-700 font-bold px-3 min-h-[44px] inline-flex items-center gap-2">
        <CalendarClock size={18} />{fmtDate(win.start)} · {fmtTime(win.start)} – {fmtTime(win.end)}
        <button type="button" onClick={onClear} aria-label={T('رجوع للمتاح دلوقتي', 'Back to now')} className="w-8 h-8 rounded-lg hover:bg-white grid place-items-center"><X size={18} /></button>
      </span> : null}
      <button type="button" onClick={() => setOpen(true)} className="min-h-[40px] md:min-h-[44px] rounded-xl px-3 font-bold bg-brand-50 text-brand-800 border-2 border-brand hover:bg-brand-100 inline-flex items-center gap-2 text-[15px] md:text-[17px]">
        <CalendarClock size={19} />{win ? T('غيّر الوقت', 'Change time') : T('متاح في وقت معيّن؟', 'Free at a certain time?')}</button>
    </div>
  );
  const bad = to <= from;
  return (
    <div className="w-full rounded-2xl bg-white border border-line p-3 grid md:grid-cols-[1fr_1fr] gap-3 fade">
      <Calendar value={date} onChange={setDate} />
      <div>
        <p className="font-bold mb-2">{T('شوف المتاح في يوم وساعة معينين', 'See what is free on a given day and time')}</p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <label><span className="block font-bold mb-1">{T('من الساعة', 'From')}</span>
            <select className={inputCls} value={from} onChange={(e) => { const v = +e.target.value; setFrom(v); if (to <= v) setTo(Math.min(v + 120, TIME_MAX)); }}>{TIMES.slice(0, -1).map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></label>
          <label><span className="block font-bold mb-1">{T('إلى الساعة', 'To')}</span>
            <select className={inputCls + (bad ? ' !border-bad' : '')} value={to} onChange={(e) => setTo(+e.target.value)}>{TIMES.slice(1).map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Btn icon={Check} disabled={bad} onClick={() => { onApply({ start: atTime(date, from).toISOString(), end: atTime(date, to).toISOString() }); setOpen(false); }}>{T('اعرض المتاح', 'Show')}</Btn>
          <Btn kind="soft" onClick={() => setOpen(false)}>{T('رجوع', 'Back')}</Btn>
        </div>
      </div>
    </div>
  );
}

/** Signed-in servants: can't find the tool they need → straight to the request form on the contact page. */
function MissingTool({ onContact, query, strong }) {
  return <div className={`rounded-2xl border-2 border-gold bg-gold-50 p-4 flex flex-wrap items-center gap-3 ${strong ? '' : 'mt-8'}`}>
    <span className="w-11 h-11 rounded-full bg-gold text-brand-800 grid place-items-center shrink-0"><PackagePlus size={22} /></span>
    <div className="flex-1 min-w-[200px]"><p className="font-extrabold text-lg leading-snug">{T('مش لاقي الأداة اللي محتاجها؟', "Can't find the tool you need?")}</p>
      <p className="text-[15px] text-muted">{T('اكتب اسمها وابعت صورة لها لو معاك، وخدام وسائل الإيضاح هيشوفوا الطلب.', 'Tell us its name (and send a photo) and the A/V servants will see it.')}</p></div>
    <button type="button" onClick={() => onContact(query)} className="min-h-[48px] rounded-xl px-5 bg-gold text-brand-800 font-extrabold hover:brightness-95 inline-flex items-center gap-2"><PackagePlus size={19} />{T('اطلب أداة جديدة', 'Request a tool')}</button>
  </div>;
}

export default function Catalog({ items, categories, role, cart, win, onWindow, onOrder, onEdit, onDelete, onRestore, onHistory, onContact }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState('all'), [onlyAvail, setOnlyAvail] = useState(false);
  const [limit, setLimit] = useState(48);
  const inCart = useMemo(() => new Set((cart || []).map((c) => c.id)), [cart]);
  // The search also looks inside an item's lessons: the card then says which lesson matched.
  const found = useMemo(() => {
    const k = q.trim(), out = [];
    for (const it of items || []) {
      if (it.is_active === false || !(cat === 'all' || it.category === cat) || (onlyAvail && !(it.available > 0))) continue;
      if (!k) { out.push({ it }); continue; }
      if (hasText(`${it.name_ar} ${it.name_en} ${it.category} ${it.description || ''}`, k)) { out.push({ it }); continue; }
      const hit = (it.lessons || []).find((l) => hasText(lessonText(l), k));
      if (hit) out.push({ it, hit: hit.title });
    }
    return out;
  }, [items, q, cat, onlyAvail]);
  const shown = found;
  // Back button: first clears the search, then leaves the page
  useBackLayer(q !== '', () => setQ(''));
  // endless list: the next batch loads by itself when the end of the list comes into view
  const more = useRef(null);
  const canMore = shown.length > limit;
  useEffect(() => {
    const el = more.current;
    if (!el || !canMore || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((l) => l + 48); }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [canMore, limit]);
  return (
    <section className="max-w-[1240px] mx-auto px-4 pb-5 md:py-5">
      <div className="flex flex-col sm:flex-row gap-2.5 md:gap-3 pt-2.5 md:pt-0 mb-2.5 md:mb-3">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-4 text-muted" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(48); }} placeholder={T('دوّر بالاسم أو الوصف أو اسم درس…', 'Search by name, description or lesson…')} aria-label={T('بحث', 'Search')}
            className="w-full rounded-xl bg-white border border-line ps-12 pe-4 min-h-[48px] md:min-h-[52px] outline-none focus:border-brand" />
        </div>
        <select value={cat} onChange={(e) => { setCat(e.target.value); setLimit(48); }} aria-label={T('التصنيف', 'Category')} className="rounded-xl bg-brand-50 border-2 border-brand text-brand-800 font-extrabold px-4 min-h-[48px] md:min-h-[52px] sm:w-72 outline-none focus:border-gold cursor-pointer">
          <option value="all">{T('كل التصنيفات', 'All categories')}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-3 md:mb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="flex items-center gap-2 font-bold cursor-pointer min-h-[40px] md:min-h-[44px] text-[15px] md:text-[17px]">
            <input type="checkbox" checked={onlyAvail} onChange={() => setOnlyAvail(!onlyAvail)} className="w-5 h-5 accent-[#0A3F9E]" />{win ? T('المتاح في الوقت ده بس', 'Free at that time only') : T('المتاح بس', 'Available only')}
          </label>
          <WindowPicker win={win} onApply={onWindow} onClear={() => onWindow(null)} />
        </div>
        {items && <span className="text-muted text-[14px] md:text-[17px]">{T(`${shown.length} أداة`, `${shown.length} items`)}</span>}
      </div>
      {!items ? <Spinner /> : shown.length ? <>
        <div className="grid gap-2.5 md:gap-5 grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))]">
          {shown.slice(0, limit).map(({ it, hit }) => <ItemCard key={it.id} it={it} lessonHit={hit} query={q} role={role} inCart={inCart.has(it.id)} windowNow={!win}
            onOrder={onOrder} onEdit={onEdit} onDelete={onDelete} onRestore={onRestore} onHistory={onHistory} />)}
        </div>
        {canMore && <div ref={more} className="text-center mt-6"><button onClick={() => setLimit(limit + 48)} className="min-h-[48px] rounded-xl px-6 font-bold bg-white border-2 border-line hover:bg-sand">{T(`عرض أكتر (${shown.length - limit} كمان)`, `Show more (${shown.length - limit} more)`)}</button></div>}
        {role !== 'guest' && <MissingTool onContact={onContact} />}
      </> : <div className="text-center py-16 text-muted"><Search size={40} className="mx-auto mb-2" /><p className="text-lg font-bold mb-5">{T('مفيش نتايج', 'No results')}</p>{role !== 'guest' && <div className="max-w-xl mx-auto text-start"><MissingTool strong onContact={onContact} query={q} /></div>}</div>}
    </section>
  );
}
