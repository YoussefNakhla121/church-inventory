import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ShoppingBag, Lock, History, Pencil, Trash2, Check, Undo2, BookOpen } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { itemName, money } from '../lib/format.js';
import Carousel from './Carousel.jsx';
import { Btn, Row, Badge } from './ui.jsx';
import Lightbox from './Lightbox.jsx';
import { PLACEHOLDER } from '../lib/placeholder.js';
import { useMobile } from '../lib/useMobile.js';
import LessonsModal from './LessonsModal.jsx';

/** Phone thumbnail: swipe or tap the arrows to switch photos without opening them; tap the photo to see it full screen. */
function Thumb({ imgs, alt, dim, onOpen }) {
  const ref = useRef(null), [i, setI] = useState(0);
  const go = (n) => { const k = (n + imgs.length) % imgs.length; ref.current?.children[k]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); setI(k); };
  const arrow = 'absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/80 shadow text-brand-800 grid place-items-center';
  return (
    <div className="relative shrink-0 w-[104px] h-[104px] self-start rounded-xl overflow-hidden bg-sand border border-line">
      <div ref={ref} dir="ltr" className="snap h-full" onScroll={(e) => { const el = e.currentTarget; setI(Math.round(Math.abs(el.scrollLeft) / el.clientWidth)); }}>
        {imgs.map((src, k) => <img key={k} src={src} alt={`${alt} ${k + 1}`} loading="lazy" draggable="false" onClick={() => onOpen(i)}
          className={`w-full h-full object-contain ${dim ? 'opacity-50' : ''}`} />)}
      </div>
      {imgs.length > 1 && <>
        <button type="button" aria-label={T('الصورة السابقة', 'Previous photo')} onClick={() => go(i - 1)} className={arrow + ' left-0.5'}><ChevronLeft size={16} /></button>
        <button type="button" aria-label={T('الصورة التالية', 'Next photo')} onClick={() => go(i + 1)} className={arrow + ' right-0.5'}><ChevronRight size={16} /></button>
        <div className="absolute bottom-1 inset-x-0 flex justify-center gap-1 pointer-events-none" dir="ltr">
          {imgs.map((_, k) => <span key={k} className={`h-1.5 rounded-full ${k === i ? 'w-4 bg-brand' : 'w-1.5 bg-white/90 border border-line'}`} />)}
        </div>
      </>}
    </div>
  );
}

export default function ItemCard({ it, role, inCart, windowNow, lessonHit, query, onOrder, onEdit, onDelete, onRestore, onHistory }) {
  const [lessonsOpen, setLessonsOpen] = useState(false), [photo, setPhoto] = useState(null);
  const mobile = useMobile();
  const lessonCount = it.lessons?.length || 0;
  const locked = it.available === 0;
  const showPrice = role === 'coord' || role === 'admin';
  const inactive = it.is_active === false;

  // Phones: a compact row (small photo beside the details) so many items fit on one screen.
  if (mobile) {
    const imgs = it.images?.length ? it.images : [PLACEHOLDER];
    // the A/V servants have the most icons on the row, so their «add» button shows only the icon
    const iconOnly = role === 'admin';
    const icon = 'w-10 h-10 rounded-xl border-2 border-line bg-white text-brand-800 grid place-items-center shrink-0 active:bg-sand';
    return (
      <article className={`bg-white rounded-2xl border p-2.5 flex gap-3 shadow-[0_1px_2px_rgba(43,24,16,.06)] ${inCart ? 'border-brand ring-2 ring-brand-100' : 'border-line'}`}>
        <Thumb imgs={imgs} alt={itemName(it)} dim={locked || inactive} onOpen={setPhoto} />
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <h3 className="text-[16px] font-extrabold leading-snug [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">{itemName(it)}</h3>
          <p className="text-[13px] leading-tight flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {it.category && <span className="text-muted">{it.category}</span>}
            {inactive ? <b className="text-ink">{T('محذوفة (مخفية)', 'Deleted (hidden)')}</b>
              : <b className={locked ? 'text-bad' : 'text-ok'}>{locked ? T('غير متاح', 'Unavailable') : T(`متاح ${it.available} من ${it.total_quantity}`, `${it.available} of ${it.total_quantity} free`)}</b>}
            {showPrice && <b className="text-ok">{money(it.price)}{T(' / ساعة', ' / hr')}</b>}
          </p>
          {lessonHit && <p className="rounded-lg bg-brand-50 border border-brand-100 text-brand-700 text-[13px] font-bold px-2 py-0.5 truncate">{T('فيه درس: ', 'Lesson: ')}<bdi>{lessonHit}</bdi></p>}
          <div className="mt-auto pt-1 flex items-center gap-1.5">
            {inactive
              ? <Btn kind="ok" icon={Undo2} onClick={() => onRestore(it)} className="flex-1 !min-h-[40px] !px-3 text-[15px]">{T('رجّعها', 'Restore')}</Btn>
              : <Btn kind={inCart ? 'dark' : 'primary'} icon={inCart ? Check : locked && windowNow ? Lock : ShoppingBag} onClick={() => onOrder(it)} aria-label={inCart ? T('في طلبك – افتح الطلب', 'In your request – open') : T('أضف لطلبي', 'Add to my request')} className={`flex-1 !min-h-[40px] !px-3 text-[15px] ${iconOnly ? '[&>span:empty]:hidden' : ''}`}>
                {iconOnly ? '' : inCart ? T('في طلبك ✓', 'In request ✓') : T('أضف لطلبي', 'Add')}</Btn>}
            {lessonCount > 0 && <button type="button" onClick={() => setLessonsOpen(true)} aria-label={T(`الدروس (${lessonCount})`, `Lessons (${lessonCount})`)} className={icon.replace('border-line bg-white text-brand-800', 'border-gold bg-gold-50 text-gold-700') + ' relative'}>
              <BookOpen size={19} /><span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-800 text-white text-[10px] font-extrabold grid place-items-center">{lessonCount}</span></button>}
            {showPrice && <button type="button" onClick={() => onHistory(it)} aria-label={T('سجل الأداة', 'Item history')} className={icon}><History size={19} /></button>}
            {role === 'admin' && !inactive && <>
              <button type="button" onClick={() => onEdit(it)} aria-label={T('تعديل', 'Edit')} className={icon}><Pencil size={19} /></button>
              <button type="button" onClick={() => onDelete(it)} aria-label={T('حذف', 'Delete')} className={icon + ' !text-bad'}><Trash2 size={19} /></button>
            </>}
          </div>
        </div>
        {photo != null && <Lightbox imgs={imgs} start={photo} alt={itemName(it)} onClose={() => setPhoto(null)} />}
        {lessonsOpen && <LessonsModal it={it} initialQuery={lessonHit ? query : ''} onClose={() => setLessonsOpen(false)} />}
      </article>
    );
  }

  return (
    <article className={`bg-white rounded-3xl overflow-hidden border flex flex-col shadow-[0_1px_2px_rgba(43,24,16,.06)] ${inCart ? 'border-brand ring-2 ring-brand-100' : 'border-line'}`}>
      <div className="relative">
        <Carousel imgs={it.images} alt={itemName(it)} dim={locked || inactive} />
        <div className="absolute top-2 right-2">{inactive
          ? <span className="inline-flex rounded-full bg-ink text-white px-3 py-1 text-[14px] font-bold shadow">{T('محذوفة (مخفية)', 'Deleted (hidden)')}</span>
          : <Badge it={it} />}</div>
      </div>
      <div className="p-4 flex flex-col gap-2 flex-1">
        {it.category && <span className="self-start rounded-full bg-brand text-white text-[13px] font-bold px-3 py-0.5">{it.category}</span>}
        <h3 className="text-[19px] font-extrabold leading-snug">{itemName(it)}</h3>
        {it.description && <p className="text-[15px] text-muted leading-relaxed">{it.description}</p>}
        {lessonHit && <p className="rounded-xl bg-brand-50 border border-brand-100 text-brand-700 text-[14px] font-bold px-3 py-1.5">{T('فيه درس: ', 'Lesson: ')}<bdi>{lessonHit}</bdi></p>}
        <div className="mt-1 space-y-2">
          <Row label={windowNow ? T('المتاح دلوقتي', 'Available now') : T('المتاح في الوقت ده', 'Free at that time')}>
            <span className={locked ? 'text-bad' : 'text-ok'}>{locked ? T('غير متاح', 'Unavailable') : T(`${it.available} من ${it.total_quantity}`, `${it.available} of ${it.total_quantity}`)}</span></Row>
          {showPrice && <Row label={T('سعر الساعة للقطعة', 'Price per hour / unit')}><span className="text-ok">{money(it.price)}</span></Row>}
          {showPrice && <p className="text-[13px] text-muted -mt-1 px-1">{T(`أقصى سعر في اليوم: ${money(it.price * 2)} (ساعتين)`, `Max per day: ${money(it.price * 2)} (2 hours)`)}</p>}
        </div>
        <div className="mt-auto pt-2 flex flex-col gap-2">
          {inactive
            ? <Btn kind="ok" icon={Undo2} onClick={() => onRestore(it)} className="w-full">{T('رجّعها للموقع', 'Restore item')}</Btn>
            : <Btn kind={inCart ? 'dark' : 'primary'} icon={inCart ? Check : locked && windowNow ? Lock : ShoppingBag} onClick={() => onOrder(it)} className="w-full text-lg">
              {inCart ? T('في طلبك ✓ – افتح الطلب', 'In your request ✓ – open') : T('أضف لطلبي', 'Add to my request')}</Btn>}
          {locked && windowNow && !inactive && !inCart && <p className="text-[13px] text-muted text-center">{T('ممكن تطلبها لوقت تاني', 'You can still request it for another time')}</p>}
          {lessonCount > 0 && <Btn kind="gold" icon={BookOpen} onClick={() => setLessonsOpen(true)}>{T(`الدروس (${lessonCount})`, `Lessons (${lessonCount})`)}</Btn>}
          {showPrice && <Btn kind="ghost" icon={History} onClick={() => onHistory(it)}>{T('سجل الأداة', 'Item history')}</Btn>}
          {role === 'admin' && !inactive && <div className="grid grid-cols-2 gap-2">
            <Btn kind="ghost" icon={Pencil} onClick={() => onEdit(it)}>{T('تعديل', 'Edit')}</Btn>
            <Btn kind="ghost" icon={Trash2} className="!text-bad" onClick={() => onDelete(it)}>{T('حذف', 'Delete')}</Btn>
          </div>}
        </div>
      </div>
    {lessonsOpen && <LessonsModal it={it} initialQuery={lessonHit ? query : ''} onClose={() => setLessonsOpen(false)} />}
    </article>
  );
}
