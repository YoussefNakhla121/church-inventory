import { useMemo, useState } from 'react';
import { Search, Check, ChevronDown, BookOpen, AlertTriangle } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { norm } from '../lib/text.js';
import { lessonText } from './LessonsModal.jsx';
import { inputCls } from './ui.jsx';

/** Pick the lesson(s) an item is taken for (felt board, magnetic board, magic lantern). Shown inside the request. */
export default function LessonPicker({ it, selected, onChange }) {
  const [open, setOpen] = useState(!selected.length), [q, setQ] = useState(''), [part, setPart] = useState('all');
  const all = it.lessons || [];
  const hasParts = all.some((l) => l.testament);
  const chosen = all.filter((l) => selected.includes(l.id));
  const shown = useMemo(() => all.filter((l) => (part === 'all' || l.testament === part) && (!q || lessonText(l).includes(norm(q)))), [all, q, part]);
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const tabs = [['all', T('الكل', 'All')], ['old', T('قديم', 'Old')], ['new', T('جديد', 'New')]];
  return (
    <div className={`mt-3 rounded-xl border-2 p-3 ${chosen.length ? 'border-line bg-sand' : 'border-amber-300 bg-amber-50'}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-2 text-start min-h-[44px]">
        <BookOpen size={18} className="text-brand shrink-0" />
        <span className="flex-1 font-bold">{chosen.length ? T(`الدرس: ${chosen.length === 1 ? '' : chosen.length + ' دروس'}`, `Lesson: ${chosen.length === 1 ? '' : chosen.length + ' lessons'}`) : T('اختار الدرس اللي هتقدمه (لازم)', 'Choose the lesson (required)')}
          {chosen.length === 1 && <bdi className="font-extrabold"> {chosen[0].title}</bdi>}</span>
        <ChevronDown size={18} className={open ? 'rotate-180' : ''} />
      </button>
      {chosen.length > 1 && <div className="flex flex-wrap gap-1.5 mt-1">{chosen.map((l) =>
        <span key={l.id} className="rounded-full bg-white border border-line px-2.5 py-0.5 text-[14px] font-bold"><bdi>{l.title}</bdi></span>)}</div>}
      {!chosen.length && !open && <p className="text-[14px] text-amber-800 flex items-center gap-1.5 mt-1"><AlertTriangle size={15} />{T('مش هتقدر تأكد الطلب من غير ما تختار الدرس', 'You need a lesson to confirm the request')}</p>}
      {open && <div className="mt-2">
        <div className="relative mb-2">
          <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={T('ابحث في الدروس', 'Search lessons')}
            placeholder={T('دوّر باسم الدرس أو الآيات…', 'Search lessons or verses…')} className={inputCls + ' !min-h-[46px] ps-10'} />
        </div>
        {hasParts && <div className="flex gap-2 mb-2" role="group">{tabs.map(([k, l]) =>
          <button key={k} type="button" onClick={() => setPart(k)} aria-pressed={part === k}
            className={`min-h-[40px] rounded-lg px-3 font-bold border-2 text-[14px] ${part === k ? 'bg-brand text-white border-brand' : 'bg-white border-line'}`}>{l}</button>)}</div>}
        <ul className="max-h-64 overflow-y-auto space-y-1.5 pe-1">
          {shown.map((l) => { const on = selected.includes(l.id); return (
            <li key={l.id}><button type="button" onClick={() => toggle(l.id)} aria-pressed={on}
              className={`w-full text-start rounded-xl border-2 p-2.5 flex items-start gap-2.5 ${on ? 'border-brand bg-brand-50' : 'border-line bg-white hover:bg-sand'}`}>
              <span className={`shrink-0 w-6 h-6 mt-0.5 rounded-md border-2 grid place-items-center ${on ? 'bg-brand border-brand text-white' : 'border-line'}`}>{on && <Check size={16} />}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-snug">{l.number && <span className="text-brand-700">{l.number}. </span>}<bdi>{l.title}</bdi></span>
                {(l.reference || l.slides) && <span className="block text-[13px] text-muted"><bdi>{l.reference || l.slides}</bdi></span>}
              </span></button></li>); })}
          {!shown.length && <li className="text-center text-muted py-4">{T('مفيش درس بالاسم ده', 'No lesson matches')}</li>}
        </ul>
        {!!chosen.length && <button type="button" onClick={() => setOpen(false)} className="mt-2 w-full min-h-[44px] rounded-xl bg-white border-2 border-line font-bold">{T('تمام', 'Done')}</button>}
      </div>}
    </div>
  );
}
