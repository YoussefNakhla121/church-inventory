import { useEffect } from 'react';
import { X, Check, Lock, AlertCircle } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { useBackLayer } from '../lib/history.js';

export const inputCls = 'w-full rounded-xl border-2 border-line bg-white px-4 min-h-[52px] text-[17px] focus:border-brand outline-none';

const KINDS = {
  primary: 'bg-brand text-white hover:bg-brand-700', dark: 'bg-brand-800 text-white hover:bg-brand-900',
  ok: 'bg-ok text-white hover:brightness-95', ghost: 'bg-white text-brand-800 border-2 border-line hover:bg-sand',
  danger: 'bg-bad text-white hover:brightness-95', soft: 'bg-sand text-ink hover:bg-line', gold: 'bg-gold-50 text-gold-700 border-2 border-gold hover:bg-gold-100',
};
export function Btn({ kind = 'primary', icon: Icon, children, className = '', ...p }) {
  return (
    <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 min-h-[48px] font-bold transition disabled:opacity-50 disabled:cursor-not-allowed ${KINDS[kind]} ${className}`}>
      {Icon && <Icon size={20} className="shrink-0" />}<span>{children}</span>
    </button>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useBackLayer(true, onClose);
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', f);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', f); document.body.style.overflow = ''; };
  }, [onClose]);
  // On phones this is a bottom sheet (grab handle, compact header, icon-only close); from sm up it is the usual centred dialog.
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-brand-900/50 p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`fade bg-white w-full ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'} max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-3xl sm:rounded-3xl shadow-2xl`}>
        <div className="sticky top-0 bg-white z-10 border-b border-line">
          <span aria-hidden="true" className="sm:hidden block mx-auto mt-2 w-10 h-1 rounded-full bg-line" />
          <div className="flex items-center justify-between gap-3 px-4 py-2 sm:px-5 sm:py-4">
            <h2 className="min-w-0 text-lg sm:text-xl font-extrabold text-ink leading-snug sm:leading-7 [overflow-wrap:anywhere]">{title}</h2>
            <Btn kind="soft" icon={X} onClick={onClose} aria-label={T('إغلاق', 'Close')} className="!min-h-[40px] sm:!min-h-[44px] !px-2.5 sm:!px-3 shrink-0"><span className="hidden sm:inline">{T('إغلاق', 'Close')}</span></Btn>
          </div>
        </div>
        <div className="p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5">{children}</div>
      </div>
    </div>
  );
}

export const Field = ({ label, children }) => (
  <label className="block mb-4"><span className="block font-bold text-ink mb-1.5">{label}</span>{children}</label>
);

export const Row = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 rounded-xl bg-sand border border-line px-3 py-2">
    <span className="text-[15px] text-muted">{label}</span><span className="font-extrabold">{children}</span>
  </div>
);

export const Badge = ({ it }) => (it.available > 0
  ? <span className="inline-flex items-center gap-1.5 rounded-full bg-ok text-white px-3 py-1 text-[14px] font-bold shadow"><Check size={15} />{T(`متاح (متبقي ${it.available})`, `Available (${it.available} left)`)}</span>
  : <span className="inline-flex items-center gap-1.5 rounded-full bg-bad text-white px-3 py-1 text-[14px] font-bold shadow"><Lock size={15} />{T('غير متاح', 'Unavailable')}</span>);

const STATUS = {
  approved: ['bg-brand-50 text-brand-700 border-brand-100', 'اتأكد', 'Confirmed'],
  prepared: ['bg-sky-50 text-sky-800 border-sky-200', 'جاهز / معاه', 'Prepared / out'],
  completed: ['bg-sand text-muted border-line', 'اترجعت', 'Returned'],
  cancelled: ['bg-red-50 text-bad border-red-200', 'اتلغى', 'Cancelled'],
  rejected: ['bg-red-50 text-bad border-red-200', 'اترفض – مش متاح', 'Rejected – unavailable'],
};
export const statusLabel = (st) => (STATUS[st] ? T(STATUS[st][1], STATUS[st][2]) : st);

export const Status = ({ o, showPay }) => (
  <span className="inline-flex flex-wrap gap-1.5">
    {STATUS[o.status] && <span className={`rounded-full border px-2.5 text-sm font-bold ${STATUS[o.status][0]}`}>{statusLabel(o.status)}</span>}
    {showPay && o.fee != null && ['approved', 'prepared', 'completed'].includes(o.status) && (o.paid
      ? <span className="rounded-full bg-green-50 text-ok border border-green-200 px-2.5 text-sm font-bold">{T('تم السداد', 'Paid')}</span>
      : <span className="rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2.5 text-sm font-bold">{T('مستحق', 'Due')}</span>)}
  </span>
);

export const ErrorText = ({ children }) => children
  ? <p className="mb-3 rounded-xl bg-red-50 text-bad font-bold px-3 py-2 flex gap-2 items-center"><AlertCircle size={20} className="shrink-0" />{children}</p>
  : null;

export const Toast = ({ toast }) => toast && (
  <div role="status" className={`fixed top-[calc(3.5rem+env(safe-area-inset-top))] md:top-auto md:bottom-5 inset-x-3 sm:inset-x-auto sm:start-5 z-[60] fade rounded-2xl px-4 py-3 md:px-5 md:py-4 text-[15px] md:text-[17px] font-bold shadow-xl flex items-center gap-2 text-white ${toast.k === 'warn' ? 'bg-amber-700' : 'bg-brand-800'}`}>
    {toast.k === 'warn' ? <AlertCircle /> : <Check />}{toast.m}
  </div>
);

export const Spinner = ({ label }) => (
  <div className="py-16 text-center text-muted font-bold"><div className="mx-auto mb-3 w-10 h-10 rounded-full border-4 border-line border-t-brand animate-spin" />{label || T('جاري التحميل…', 'Loading…')}</div>
);
