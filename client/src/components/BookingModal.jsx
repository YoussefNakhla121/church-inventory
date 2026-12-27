import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Calendar as CalIcon, Clock, User, Receipt, Check, Trash2, ShoppingBag, AlertTriangle } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { addDays, ymd, atTime, fmtDate, fmtTime, fmtDur, money, itemName, uName, minName, uiRole, durMin, groupLabel, pickableGroups, myGroups } from '../lib/format.js';
import { estimatePrice } from '../lib/price.js';
import { TIME_MIN, TIME_MAX, TIME_STEP, MAX_DAYS_AHEAD } from '../lib/text.js';
import Calendar from './Calendar.jsx';
import LessonPicker from './LessonPicker.jsx';
import { Modal, Btn, Field, ErrorText, inputCls } from './ui.jsx';
import { PLACEHOLDER } from '../lib/placeholder.js';

const TIMES = []; for (let m = TIME_MIN; m <= TIME_MAX; m += TIME_STEP) TIMES.push(m);

/** First day offered: today, or tomorrow once today's last slot has passed. The times are never pre-filled: the servant chooses them. */
function firstDate() {
  const now = new Date(), min = now.getHours() * 60 + now.getMinutes() + 30;
  return TIMES.some((m) => m >= min && m <= TIME_MAX - 120) ? ymd(now) : ymd(addDays(1));
}

/**
 * The request (cart): one or more items, a pick-up day/time and a return day/time.
 * Availability is checked live for that window; the server checks again atomically when you confirm.
 */
export default function BookingModal({ cart, setCart, items, user, gradegroups, onClose, onBooked, onAddMore, onOpenMine }) {
  const role = uiRole(user), showPrice = role === 'coord' || role === 'admin';
  const first = useMemo(firstDate, []);
  const [startDate, setStartDate] = useState(first), [from, setFrom] = useState(null);
  const [endDate, setEndDate] = useState(first), [to, setTo] = useState(null);
  const [notes, setNotes] = useState(''), [group, setGroup] = useState(role === 'admin' ? '' : myGroups(user)[0] || '');
  const [avail, setAvail] = useState({}), [checking, setChecking] = useState(false);
  const [done, setDone] = useState(null), [conflicts, setConflicts] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);

  // pick-up and return times have no default: the request can't be confirmed until both are chosen
  const hasTimes = from != null && to != null;
  const start = atTime(startDate, from ?? TIME_MIN), end = atTime(endDate < startDate ? startDate : endDate, to ?? TIME_MIN);
  const tooEarly = role !== 'admin' && hasTimes && start <= new Date(), backwards = hasTimes && end <= start;
  const valid = hasTimes && !tooEarly && !backwards;
  const byId = useMemo(() => new Map((items || []).map((i) => [i.id, i])), [items]);
  const mine = myGroups(user), pickGroup = role === 'admin' || mine.length > 1;
  // lessons picked per item; ids of lessons that no longer exist are dropped
  const lines = cart.map((c) => ({ ...c, it: byId.get(c.id) })).filter((l) => l.it)
    .map((l) => ({ ...l, lessons: (l.lessons || []).filter((id) => (l.it.lessons || []).some((x) => x.id === id)) }));
  const needLesson = lines.filter((l) => l.it.lessons?.length && !l.lessons.length);
  const startIso = start.toISOString(), endIso = end.toISOString();

  useEffect(() => {
    if (!valid) return undefined;
    let live = true; setChecking(true);
    const t = setTimeout(() => api('/catalog', { params: { start: startIso, end: endIso } })
      .then((r) => { if (live) setAvail(Object.fromEntries(r.items.map((i) => [i.id, i.available]))); })
      .catch(() => {}).finally(() => live && setChecking(false)), 250);
    return () => { live = false; clearTimeout(t); };
  }, [startIso, endIso, valid]);

  const availOf = (id) => (avail[id] ?? byId.get(id)?.available ?? 0);
  const setLessons = (id, ids) => setCart(cart.map((c) => (c.id === id ? { ...c, lessons: ids } : c)));
  const setQty = (id, q) => setCart(cart.map((c) => (c.id === id ? { ...c, qty: q } : c)));
  const remove = (id) => setCart(cart.filter((c) => c.id !== id));
  const short = lines.filter((l) => l.qty > availOf(l.id));
  const est = estimatePrice(lines.map((l) => ({ price: l.it.price, qty: l.qty })), start, end);

  const submit = async () => {
    setErr(''); setConflicts(null);
    if (!hasTimes) return setErr(T('اختار ساعة الاستلام وساعة الرجوع', 'Choose the pick-up and return times'));
    if (role === 'admin' && !group) return setErr(T('اختار الخدمة اللي الطلب ليها', 'Choose the ministry this request is for'));
    setBusy(true);
    try {
      const r = await api('/requests', { method: 'POST', body: {
        start_time: startIso, end_time: endIso, notes: notes.trim() || null, gradegroup: group || undefined,
        items: lines.map((l) => ({ item_id: l.id, quantity_requested: l.qty, ...(l.lessons.length ? { lesson_ids: l.lessons } : {}) })),
      } });
      setDone({ id: r.request_id, lines, start: startIso, end: endIso, fee: showPrice ? est.total : null });
      setCart([]); onBooked();
    } catch (e) {
      if (e.data?.conflicts) { setConflicts(e.data.conflicts); onBooked(); } else setErr(e.message);
    }
    setBusy(false);
  };

  if (done) return (
    <Modal title={T('تم تسجيل الطلب', 'Request recorded')} onClose={onClose}>
      <div className="mx-auto w-16 h-16 rounded-full bg-ok text-white grid place-items-center mb-4"><Check size={36} /></div>
      <p className="text-center font-bold mb-3">{T('طلبك اتأكد تلقائي والأدوات اتحجزت لك.', 'Your request is confirmed and the items are reserved.')}</p>
      <div className="rounded-2xl bg-sand border border-line p-4 space-y-2 mb-4 text-[16px]">
        {done.lines.map((l) => <p key={l.id}><b>{itemName(l.it)}</b> × {l.qty}
          {l.lessons.length > 0 && <span className="block text-[15px] text-muted">{T('الدرس: ', 'Lesson: ')}<bdi>{l.it.lessons.filter((x) => l.lessons.includes(x.id)).map((x) => x.title).join('، ')}</bdi></span>}</p>)}
        <p className="flex items-center gap-2"><CalIcon size={18} className="text-brand" />{fmtDate(done.start)} · {fmtTime(done.start)}</p>
        <p className="flex items-center gap-2"><Clock size={18} className="text-brand" />{T('الرجوع:', 'Return:')} {fmtDate(done.end)} · {fmtTime(done.end)}</p>
        {done.fee != null && <p className="flex items-center gap-2 font-bold"><Receipt size={18} className="text-brand" />{money(done.fee)}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Btn icon={Check} onClick={onClose}>{T('تمام', 'Done')}</Btn>
        <Btn kind="ghost" onClick={onOpenMine}>{T('شوف طلباتي', 'My requests')}</Btn>
      </div>
    </Modal>
  );

  return (
    <Modal wide title={T('طلبك', 'Your request')} onClose={onClose}>
      <div className="grid lg:grid-cols-2 gap-x-6">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-bold">{T(`الأدوات (${lines.length})`, `Items (${lines.length})`)}</span>
            <Btn kind="ghost" icon={ShoppingBag} className="!min-h-[44px]" onClick={onAddMore}>{T('أضف أدوات تانية', 'Add more items')}</Btn>
          </div>
          {!lines.length && <p className="text-muted mb-4">{T('طلبك فاضي. اختار أدوات من الصفحة الرئيسية.', 'Your request is empty. Pick items from the catalogue.')}</p>}
          <div className="space-y-2 mb-5">{lines.map((l) => {
            const a = availOf(l.id), over = l.qty > a;
            return (
              <div key={l.id} className={`rounded-2xl border-2 p-3 ${over ? 'border-bad bg-red-50/50' : 'border-line'}`}>
                <div className="flex gap-3 items-center">
                  <img src={l.it.images?.[0] || PLACEHOLDER} alt="" className="w-20 aspect-[4/3] object-cover rounded-xl border border-line" />
                  <div className="flex-1">
                    <p className="font-extrabold leading-snug">{itemName(l.it)}</p>
                    <p className={`text-[14px] font-bold ${a ? 'text-ok' : 'text-bad'}`}>{checking ? T('بنشيك على المتاح…', 'Checking…') : a ? T(`متاح ${a} في الوقت ده`, `${a} free at that time`) : T('مش متاح في الوقت ده', 'Not free at that time')}</p>
                  </div>
                  <button type="button" onClick={() => remove(l.id)} aria-label={T('شيل من الطلب', 'Remove')} className="w-11 h-11 rounded-xl text-bad hover:bg-red-50 grid place-items-center"><Trash2 size={20} /></button>
                </div>
                <div className="flex items-center gap-3 mt-2">
                  <button type="button" aria-label="-" onClick={() => setQty(l.id, Math.max(1, l.qty - 1))} disabled={l.qty <= 1} className="w-12 h-12 rounded-2xl bg-sand grid place-items-center text-brand-800 disabled:opacity-40"><Minus size={22} /></button>
                  <span className="text-2xl font-extrabold w-10 text-center">{l.qty}</span>
                  <button type="button" aria-label="+" onClick={() => setQty(l.id, l.qty + 1)} disabled={l.qty >= Math.max(a, 1) || l.qty >= l.it.total_quantity} className="w-12 h-12 rounded-2xl bg-brand text-white grid place-items-center disabled:opacity-40"><Plus size={22} /></button>
                  <span className="text-muted text-[14px]">{T(`من ${l.it.total_quantity}`, `of ${l.it.total_quantity}`)}</span>
                  {showPrice && <span className="ms-auto font-bold text-ok">{money(l.it.price)} <span className="text-muted font-semibold text-[13px]">{T('/ ساعة', '/ hour')}</span></span>}
                </div>
                {l.it.lessons?.length > 0 && <LessonPicker it={l.it} selected={l.lessons} onChange={(ids) => setLessons(l.id, ids)} />}
              </div>);
          })}</div>
          <Field label={T('ملاحظات إضافية (اختياري)', 'Extra notes (optional)')}>
            <textarea className={inputCls + ' py-3 min-h-[90px]'} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder={T('مثال: محتاجين مشترك كهرباء طويل مع السماعة', 'e.g. We need a long extension cord with the speaker')} />
          </Field>
        </div>

        <div>
          <div className="mb-4"><span className="block font-bold mb-2">{T('يوم الاستلام', 'Pick-up day')}</span>
            {role !== 'admin' && <div className="md:hidden grid grid-cols-3 gap-2 mb-3">
              {[0, 1, 2].map((k) => { const d = ymd(addDays(k)); const on = startDate === d; return (
                <button key={k} type="button" onClick={() => { setStartDate(d); if (endDate < d) setEndDate(d); }}
                  className={`min-h-[56px] rounded-xl font-bold leading-tight border-2 ${on ? 'bg-brand border-brand text-white' : 'bg-sand border-sand text-brand-800'}`}>
                  <span className="block text-[17px]">{[T('النهاردة', 'Today'), T('بكرة', 'Tomorrow'), T('بعد بكرة', 'In 2 days')][k]}</span><span className="block text-[13px] font-semibold">{fmtDate(atTime(d, 12 * 60))}</span></button>); })}
            </div>}
            <Calendar
              value={startDate}
              onChange={(d) => { setStartDate(d); if (endDate < d) setEndDate(d); }}
              min={role === 'admin' ? ymd(addDays(-365)) : undefined}
              max={role === 'admin' ? ymd(addDays(365)) : undefined}
              hint={role !== 'admin'}
            />
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <label><span className="block font-bold mb-2">{T('ساعة الاستلام', 'Pick-up time')}</span>
              <select className={inputCls + (tooEarly || (!hasTimes && from == null) ? ' !border-bad' : '')} value={from ?? ''} onChange={(e) => setFrom(e.target.value === '' ? null : +e.target.value)}>
                <option value="">{T('اختار الساعة', 'Choose time')}</option>
                {TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></label>
            <label><span className="block font-bold mb-2">{T('يوم الرجوع', 'Return day')}</span>
              <select className={inputCls} value={endDate} onChange={(e) => setEndDate(e.target.value)}>
                {Array.from({ length: 15 }, (_, k) => { const d = new Date(atTime(startDate, 12 * 60)); d.setDate(d.getDate() + k); return ymd(d); })
                  .filter((d) => role === 'admin' || d <= ymd(addDays(MAX_DAYS_AHEAD + 14)))
                  .map((d, k) => <option key={d} value={d}>{k === 0 ? T('نفس اليوم', 'Same day') : fmtDate(d)}</option>)}</select></label>
            <label className="col-span-2"><span className="block font-bold mb-2">{T('ساعة الرجوع', 'Return time')}</span>
              <select className={inputCls + (backwards || to == null ? ' !border-bad' : '')} value={to ?? ''} onChange={(e) => setTo(e.target.value === '' ? null : +e.target.value)}>
                <option value="">{T('اختار الساعة', 'Choose time')}</option>
                {TIMES.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}</select></label>
            {!hasTimes ? <p className="col-span-2 text-bad font-bold text-[15px]">{T('لازم تختار ساعة الاستلام وساعة الرجوع', 'Choose both the pick-up and the return time')}</p>
              : tooEarly ? <p className="col-span-2 text-bad font-bold text-[15px]">{T('وقت الاستلام عدّى، اختار وقت جاي', 'Pick-up time has passed — choose a later time')}</p>
              : backwards ? <p className="col-span-2 text-bad font-bold text-[15px]">{T('وقت الرجوع لازم يكون بعد وقت الاستلام', 'Return must be after pick-up')}</p>
              : <p className="col-span-2 text-muted text-[15px]">{T('المدة:', 'Duration:')} {fmtDur(durMin(start, end))}</p>}
          </div>

          {pickGroup && <Field label={T('الطلب ده لأي خدمة؟', 'Which ministry is this for?')}>
            <select className={inputCls} value={group} onChange={(e) => setGroup(e.target.value)}>
              {role === 'admin' && <option value="">{T('اختار الخدمة', 'Choose a ministry')}</option>}
              {(role === 'admin' ? pickableGroups(gradegroups) : mine).map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}
            </select>
            {role !== 'admin' && <span className="block text-[14px] text-muted mt-1">{T('الطلب هيتحسب على حساب الخدمة اللي هتختارها.', 'The request is billed to the ministry you choose.')}</span>}
          </Field>}

          <div className="rounded-2xl bg-sand border border-line p-4 mb-4 text-[16px] space-y-1">
            <p className="flex items-center gap-2"><User size={18} className="text-brand" /><b>{uName(user)}</b> — {minName(group || null)}</p>
            <p className="flex items-center gap-2"><CalIcon size={18} className="text-brand" />{fmtDate(start)}{from != null && <> · {fmtTime(start)}</>}</p>
            <p className="flex items-center gap-2"><Clock size={18} className="text-brand" />{T('الرجوع:', 'Return:')} {fmtDate(end)}{to != null && <> · {fmtTime(end)}</>}</p>
            {showPrice && hasTimes && lines.length > 0 && <p className="flex items-center gap-2 font-bold text-lg"><Receipt size={18} className="text-brand" />{T('الإجمالي التقريبي:', 'Estimated total:')} <span className="text-ok">{money(est.total)}</span></p>}
            {showPrice && hasTimes && lines.length > 0 && <p className="text-[14px] text-muted">{est.multi
              ? T(`أكتر من يوم: كل يوم بسعر ساعتين (${est.numDays} أيام = ${est.hours} ساعة)`, `Several days: each day costs 2 hours (${est.numDays} days = ${est.hours} h)`)
              : est.capped ? T('أكتر من ساعتين في نفس اليوم: بيتحسب سعر ساعتين بس', 'Over 2 hours in one day: charged as 2 hours')
              : T(`سعر الساعة × ${est.hours} ساعة`, `Hourly price × ${est.hours} h`)}</p>}
            <p className="text-[14px] text-muted">{T('الأداة بتفضل غير متاحة 30 دقيقة بعد ميعاد الرجوع علشان ترجع وتتجهز للطلب اللي بعده.', 'Each item stays unavailable for 30 minutes after the return time so it can come back and be checked.')}</p>
            {role === 'coord' && <p className="text-[14px] text-muted">{T('هيتسجل في تاب «حساب الخدمة»', 'Will appear in the “Ministry account” tab')}</p>}
          </div>

          {conflicts && <div className="mb-3 rounded-xl bg-red-50 border border-red-200 p-3 text-bad">
            <p className="font-extrabold flex items-center gap-2 mb-1"><AlertTriangle size={20} />{T('الطلب اترفض: فيه أدوات مش متاحة في الوقت ده', 'Rejected: some items are not free at that time')}</p>
            <ul className="list-disc ps-6 font-bold">{conflicts.map((c) =>
              <li key={c.item_id}>{c.item_name}: {T(`طلبت ${c.requested}، المتاح ${c.available_in_window} من ${c.total_quantity}`, `requested ${c.requested}, free ${c.available_in_window} of ${c.total_quantity}`)}</li>)}</ul>
            <p className="text-[14px] mt-1 text-ink">{T('قلّل الكمية أو غيّر الوقت وجرّب تاني.', 'Lower the quantity or change the time and try again.')}</p>
          </div>}
          <ErrorText>{err}</ErrorText>
          {!!needLesson.length && <p className="mb-3 text-bad font-bold text-[15px]">{T('اختار الدرس لـ: ', 'Choose a lesson for: ')}{needLesson.map((l) => itemName(l.it)).join('، ')}</p>}
          {!!short.length && !conflicts && <p className="mb-3 text-bad font-bold text-[15px]">{T('فيه أدوات الكمية المطلوبة منها أكتر من المتاح في الوقت ده.', 'Some quantities are more than what is free at that time.')}</p>}
          <Btn className="w-full text-lg" icon={Check} disabled={!valid || busy || !lines.length || !!short.length || checking || !!needLesson.length} onClick={submit}>{busy ? T('لحظة…', 'One moment…') : T('تأكيد الطلب', 'Confirm request')}</Btn>
        </div>
      </div>
    </Modal>
  );
}
