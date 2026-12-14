import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { PLACEHOLDER } from '../lib/placeholder.js';
import Lightbox from './Lightbox.jsx';

/** Swipeable photos on the card itself (whole item visible, never cropped): arrows, dots and a counter. Tap a photo to see it full screen. */
export default function Carousel({ imgs, alt, dim }) {
  const list = imgs?.length ? imgs : [PLACEHOLDER];
  const ref = useRef(null);
  const [i, setI] = useState(0), [big, setBig] = useState(false);
  const go = (n) => {
    const k = (n + list.length) % list.length;
    ref.current?.children[k]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    setI(k);
  };
  const onScroll = () => { const el = ref.current; if (el) setI(Math.round(Math.abs(el.scrollLeft) / el.clientWidth)); };
  return (
    <div className={`relative aspect-square bg-white ${dim ? 'grayscale opacity-60' : ''}`}>
      <div ref={ref} onScroll={onScroll} className="snap h-full" dir="ltr">
        {list.map((s, k) => <img key={k} src={s} alt={`${alt} – ${T('صورة', 'photo')} ${k + 1}`} loading="lazy" draggable="false"
          className={`w-full h-full object-contain p-2 ${imgs?.length ? 'cursor-zoom-in' : ''}`} onClick={() => imgs?.length && setBig(true)} />)}
      </div>
      {list.length > 1 && <>
        <button type="button" aria-label={T('الصورة السابقة', 'Previous photo')} onClick={() => go(i - 1)} className="absolute left-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 shadow text-brand-800 grid place-items-center hover:bg-white"><ChevronLeft /></button>
        <button type="button" aria-label={T('الصورة التالية', 'Next photo')} onClick={() => go(i + 1)} className="absolute right-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 shadow text-brand-800 grid place-items-center hover:bg-white"><ChevronRight /></button>
        <div className="absolute bottom-2 inset-x-0 flex justify-center gap-2" dir="ltr">
          {list.map((_, k) => <button type="button" key={k} aria-label={`${k + 1}`} onClick={() => go(k)} className={`h-2.5 rounded-full transition-all ${k === i ? 'w-6 bg-brand' : 'w-2.5 bg-white/90 border border-line'}`} />)}
        </div>
        <span className="absolute top-2 left-2 rounded-full bg-brand-800/75 text-white text-[13px] px-2 py-0.5 font-bold" dir="ltr">{i + 1} / {list.length}</span>
      </>}
      {big && <Lightbox imgs={list} start={i} alt={alt} onClose={() => setBig(false)} />}
    </div>
  );
}
