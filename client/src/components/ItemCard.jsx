import { useState } from 'react';
import { ShoppingBag, Lock, History, Pencil, Trash2, Check, Undo2, BookOpen } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { itemName, money } from '../lib/format.js';
import Carousel from './Carousel.jsx';
import { Btn, Row, Badge } from './ui.jsx';
import LessonsModal from './LessonsModal.jsx';

export default function ItemCard({ it, role, inCart, windowNow, lessonHit, query, onOrder, onEdit, onDelete, onRestore, onHistory }) {
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const lessonCount = it.lessons?.length || 0;
  const locked = it.available === 0;
  const showPrice = role === 'coord' || role === 'admin';
  const inactive = it.is_active === false;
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
            <span className={locked ? 'text-bad' : 'text-ok'}>{locked ? T('مقفول', 'Locked') : T(`${it.available} من ${it.total_quantity}`, `${it.available} of ${it.total_quantity}`)}</span></Row>
          {showPrice && <Row label={T('سعر الساعة للقطعة', 'Price per hour / unit')}><span className="text-ok">{money(it.price)}</span></Row>}
          {showPrice && <p className="text-[13px] text-muted -mt-1 px-1">{T(`أقصى سعر في اليوم: ${money(it.price * 2)} (ساعتين)`, `Max per day: ${money(it.price * 2)} (2 hours)`)}</p>}
        </div>
        <div className="mt-auto pt-2 flex flex-col gap-2">
          {inactive
            ? <Btn kind="ok" icon={Undo2} onClick={() => onRestore(it)} className="w-full">{T('رجّعها للموقع', 'Restore item')}</Btn>
            : <Btn kind={inCart ? 'dark' : 'primary'} icon={inCart ? Check : locked && windowNow ? Lock : ShoppingBag} onClick={() => onOrder(it)} className="w-full text-lg">
              {inCart ? T('في طلبك ✓ – افتح الطلب', 'In your request ✓ – open') : T('أضف لطلبي', 'Add to my request')}</Btn>}
          {locked && windowNow && !inactive && !inCart && <p className="text-[13px] text-muted text-center">{T('ممكن تطلبها لوقت تاني', 'You can still request it for another time')}</p>}
          {lessonCount > 0 && <Btn kind="soft" icon={BookOpen} onClick={() => setLessonsOpen(true)}>{T(`الدروس (${lessonCount})`, `Lessons (${lessonCount})`)}</Btn>}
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
