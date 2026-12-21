import { useMemo, useState } from 'react';
import { Search, AlertTriangle, BookOpen } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { norm } from '../lib/text.js';
import { itemName } from '../lib/format.js';
import { Modal, inputCls } from './ui.jsx';

/** A long list like «10/12/14/…» may wrap after a slash instead of in the middle of a number. */
const breakable = (v) => String(v).split('/').flatMap((part, i) => (i ? ['/', <wbr key={i} />, part] : [part]));

/** Text a lesson is searched by: its name, its verses, its number and its slides. */
export const lessonText = (l) => norm(`${l.title} ${l.reference || ''} ${l.number || ''} ${l.slides || ''}`);

/** The lessons of one item (felt board, magnetic board, magic lantern) with a search box and an Old/New Testament filter. */
export default function LessonsModal({ it, initialQuery = '', onClose }) {
  const [q, setQ] = useState(initialQuery), [part, setPart] = useState('all');
  const all = it.lessons || [];
  const hasParts = all.some((l) => l.testament);
  const shown = useMemo(() => all.filter((l) => (part === 'all' || l.testament === part) && (!q || lessonText(l).includes(norm(q)))), [all, q, part]);
  const tabs = [['all', T('الكل', 'All')], ['old', T('العهد القديم', 'Old Testament')], ['new', T('العهد الجديد', 'New Testament')]];
  return (
    <Modal wide title={T('دروس: ', 'Lessons: ') + itemName(it)} onClose={onClose}>
      <div className="relative mb-3">
        <Search className="absolute top-1/2 -translate-y-1/2 start-4 text-muted" />
        <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label={T('ابحث في الدروس', 'Search lessons')}
          placeholder={T('دوّر باسم الدرس أو الآيات أو الرقم…', 'Search by lesson name, verses or number…')} className={inputCls + ' ps-12'} />
      </div>
      {hasParts && <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label={T('العهد', 'Testament')}>
        {tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setPart(k)} aria-pressed={part === k}
          className={`min-h-[44px] rounded-xl px-4 font-bold border-2 ${part === k ? 'bg-brand text-white border-brand' : 'bg-white border-line hover:bg-sand'}`}>{l}</button>)}
      </div>}
      <p className="text-muted mb-3">{T(`${shown.length} من ${all.length} درس`, `${shown.length} of ${all.length} lessons`)}</p>
      {shown.length ? <ul className="space-y-2">
        {shown.map((l) => <li key={l.id} className="rounded-2xl border border-line p-3 flex gap-3 items-start min-w-0">
          <span className="shrink-0 min-w-[2.75rem] h-11 px-2 rounded-xl bg-brand-50 text-brand-700 font-extrabold grid place-items-center" aria-hidden={!l.number}>
            {l.number || <BookOpen size={18} />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold text-[17px] leading-snug [overflow-wrap:anywhere]">{l.title}</p>
            {l.testament && <p className="text-[13px] text-muted">{l.testament === 'old' ? T('العهد القديم', 'Old Testament') : T('العهد الجديد', 'New Testament')}</p>}
            {l.reference && <p className="text-[15px] mt-0.5 [overflow-wrap:anywhere]"><bdi>{l.reference}</bdi></p>}
            {l.slides && <p className="text-[15px] mt-0.5 [overflow-wrap:anywhere]">{T('الاسلايدات: ', 'Slides: ')}<bdi className="font-bold">{breakable(l.slides)}</bdi></p>}
            {l.missing && <p className="mt-1 flex items-start gap-1.5 max-w-full rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-[14px] font-bold px-2.5 py-1">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" /><span className="min-w-0 [overflow-wrap:anywhere]">{T('اسلايدات ناقصة: ', 'Missing slides: ')}<bdi>{breakable(l.missing)}</bdi></span></p>}
          </div>
        </li>)}
      </ul> : <p className="text-center text-muted py-8">{T('مفيش درس بالاسم ده', 'No lesson matches')}</p>}
    </Modal>
  );
}
