import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { LANG, T } from '../lib/i18n.js';
import { useBackLayer } from '../lib/history.js';

/** Full-screen photo viewer (tap a photo). Arrow keys, Escape and swipe work too. */
export default function Lightbox({ imgs, start = 0, alt, onClose }) {
  const [i, setI] = useState(start), [x0, setX0] = useState(null);
  const n = imgs.length;
  useBackLayer(true, onClose);
  const go = (d) => setI((k) => (k + d + n) % n);
  useEffect(() => {
    const f = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(LANG === 'ar' ? 1 : -1);
      if (e.key === 'ArrowRight') go(LANG === 'ar' ? -1 : 1);
    };
    addEventListener('keydown', f); document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', f); document.body.style.overflow = ''; };
  });
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center fade"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onTouchStart={(e) => setX0(e.touches[0].clientX)}
      onTouchEnd={(e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); setX0(null); }}>
      <img src={imgs[i]} alt={`${alt} – ${T('صورة', 'photo')} ${i + 1}`} className="max-w-[94vw] max-h-[86vh] object-contain rounded-lg select-none" draggable="false" />
      <button type="button" onClick={onClose} aria-label={T('إغلاق', 'Close')} className="absolute top-4 end-4 w-12 h-12 rounded-full bg-white/90 text-brand-800 grid place-items-center"><X /></button>
      {n > 1 && <>
        <button type="button" aria-label={T('الصورة السابقة', 'Previous photo')} onClick={() => go(-1)} className="absolute left-3 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/90 text-brand-800 grid place-items-center"><ChevronLeft /></button>
        <button type="button" aria-label={T('الصورة التالية', 'Next photo')} onClick={() => go(1)} className="absolute right-3 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/90 text-brand-800 grid place-items-center"><ChevronRight /></button>
        <span className="absolute bottom-5 rounded-full bg-white/90 text-brand-800 px-3 py-1 font-bold" dir="ltr">{i + 1} / {n}</span>
      </>}
    </div>,
    document.body,
  );
}
