import { useEffect, useRef, useState } from 'react';
import { Phone, Send, ImagePlus, X, Check, MessageCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { compressToDataUrl } from '../lib/image.js';
import { Btn, ErrorText, Spinner, inputCls } from '../components/ui.jsx';

/** «اتصل بنا» — Arabic only: the A/V servants' phones and a form to ask for a tool that is not in the catalogue. */
export default function Contact({ say, draft, onDraftUsed }) {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const [name, setName] = useState(''), [notes, setNotes] = useState(''), [photo, setPhoto] = useState(null), [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [ferr, setFerr] = useState('');
  const file = useRef(), formRef = useRef();
  // arriving from «اطلب أداة جديدة» in the catalogue: go straight to the form, with what was searched
  useEffect(() => {
    if (!draft) return;
    if (draft.name) setName(draft.name);
    setSent(false);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
    onDraftUsed?.();
  }, [draft]);
  useEffect(() => { api('/contact').then((r) => setList(r.servants)).catch((e) => setErr(e.message)); }, []);

  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) return setFerr('اختار صورة (JPG أو PNG)');
    setFerr('');
    try { setPhoto(await compressToDataUrl(f)); } catch { setFerr('مقدرناش نجهّز الصورة، جرّب صورة تانية'); }
  };
  const submit = async (e) => {
    e.preventDefault(); setFerr('');
    if (!name.trim()) return setFerr('اكتب اسم الوسيلة اللي محتاجها');
    setBusy(true);
    try {
      await api('/tool-requests', { method: 'POST', body: { name: name.trim(), notes: notes.trim(), photo } });
      setName(''); setNotes(''); setPhoto(null); setSent(true); say('وصل طلبك لخدام وسائل الإيضاح');
    } catch (e2) { setFerr(e2.message); }
    setBusy(false);
  };

  return (
    <section dir="rtl" lang="ar" className="max-w-[760px] mx-auto px-4 py-6">
      <h2 className="text-2xl font-extrabold mb-1">اتصل بنا</h2>
      <p className="text-muted mb-5">لو عندك سؤال عن طلب أو أداة، كلّم حد من خدام وسائل الإيضاح.</p>
      <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        className="w-full mb-4 min-h-[52px] rounded-2xl bg-gold-50 border-2 border-gold text-gold-700 font-extrabold inline-flex items-center justify-center gap-2"><MessageCircle size={20} />محتاج وسيلة مش موجودة في الموقع؟ اطلبها من هنا</button>
      <ErrorText>{err}</ErrorText>
      {!list && !err ? <Spinner /> : <div className="grid sm:grid-cols-2 gap-3 mb-8">
        {(list || []).map((s) => (
          <div key={s.id} className="rounded-2xl bg-white border border-line p-4 flex items-center gap-3">
            <span className="w-12 h-12 rounded-full bg-brand-50 text-brand grid place-items-center shrink-0"><Phone size={22} /></span>
            <div className="flex-1 min-w-0">
              <p className="font-extrabold text-[17px] leading-snug"><bdi>{s.name}</bdi></p>
              <p className="text-[14px] text-muted">{s.title || 'خادم وسائل الإيضاح'}</p>
              <a href={`tel:${s.phone}`} dir="ltr" className="inline-block text-start font-bold text-brand-800 mt-0.5">{s.phone}</a>
            </div>
            <a href={`tel:${s.phone}`} aria-label={`اتصل بـ ${s.name}`} className="min-h-[44px] rounded-xl px-3 bg-brand text-white font-bold inline-flex items-center gap-1.5 shrink-0"><Phone size={18} />اتصل</a>
          </div>))}
        {list && !list.length && <p className="text-muted">مفيش أرقام متاحة دلوقتي.</p>}
      </div>}

      <div ref={formRef} className="rounded-2xl bg-gold-50 border-2 border-gold p-4 sm:p-5">
        <h3 className="text-xl font-extrabold mb-1 flex items-center gap-2"><MessageCircle className="text-gold-700" />محتاج وسيلة مش موجودة؟</h3>
        <p className="text-muted mb-4">اكتب اسم الوسيلة اللي محتاجها وابعت صورة لها لو معاك، وخدام وسائل الإيضاح هيشوفوا الطلب.</p>
        {sent ? <div className="rounded-xl bg-green-50 border border-green-200 text-ok font-bold p-4 flex items-center gap-2"><Check size={22} />وصل طلبك، شكراً ليك.
          <button type="button" onClick={() => setSent(false)} className="ms-auto underline">ابعت طلب تاني</button></div> : <form onSubmit={submit}>
          <label className="block mb-3"><span className="block font-bold mb-1.5">اسم الوسيلة</span>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="مثلاً: ستاند ميكروفون" /></label>
          <label className="block mb-3"><span className="block font-bold mb-1.5">تفاصيل (اختياري)</span>
            <textarea className={inputCls + ' py-3 min-h-[84px]'} rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="هتستخدمها في إيه؟ مقاس أو عدد معيّن؟" /></label>
          <div className="mb-4">
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={pick} />
            {photo ? <div className="relative inline-block"><img src={photo} alt="" className="h-28 rounded-xl border border-line object-cover" />
              <button type="button" onClick={() => setPhoto(null)} aria-label="شيل الصورة" className="absolute -top-2 -start-2 w-8 h-8 rounded-full bg-bad text-white grid place-items-center shadow"><X size={16} /></button></div>
              : <Btn type="button" kind="ghost" icon={ImagePlus} onClick={() => file.current?.click()}>ضيف صورة (اختياري)</Btn>}
          </div>
          <ErrorText>{ferr}</ErrorText>
          <Btn type="submit" icon={Send} disabled={busy} className="w-full sm:w-auto">{busy ? 'جاري الإرسال…' : 'ابعت الطلب'}</Btn>
        </form>}
      </div>
    </section>
  );
}
