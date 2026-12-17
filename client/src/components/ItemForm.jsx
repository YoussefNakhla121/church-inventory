import { useState } from 'react';
import { ImagePlus, Trash2, Check } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { compressToDataUrl } from '../lib/image.js';
import { toEn } from '../lib/text.js';
import { Modal, Btn, Field, ErrorText, inputCls } from './ui.jsx';

export default function ItemForm({ it, categories, onClose, onSaved }) {
  const [f, setF] = useState(it
    ? { name_ar: it.name_ar, name_en: it.name_en, category: it.category, total_quantity: it.total_quantity, price: it.price ?? 0, description: it.description,
        photos: (it.image_paths || []).map((p, k) => ({ path: p, url: it.images[k] })) }
    : { name_ar: '', name_en: '', category: '', total_quantity: 1, price: 0, description: '', photos: [] });
  // the category is picked from the existing ones; «new category» opens a box to type it
  const NEW = '__new__';
  const known = [...new Set([...(categories || []), ...(it?.category ? [it.category] : [])])].sort((a, b) => a.localeCompare(b, 'ar'));
  const [newCat, setNewCat] = useState(!it && !known.length);
  const [enEdit, setEnEdit] = useState(!!it && !!it.name_en_custom);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(''), [saving, setSaving] = useState(false);
  const en = enEdit ? f.name_en : toEn(f.name_ar);

  const addFiles = async (files) => {
    setErr('');
    for (const [k, file] of [...files].entries()) {
      setBusy(T(`جاري رفع الصورة ${k + 1} من ${files.length}…`, `Uploading photo ${k + 1} of ${files.length}…`));
      try {
        const data = await compressToDataUrl(file);
        const r = await api('/admin/upload', { method: 'POST', body: { data } });
        setF((p) => ({ ...p, photos: [...p.photos, { path: r.path, url: r.url }] }));
      } catch (e) { setErr(e.message); }
    }
    setBusy('');
  };

  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.name_ar.trim()) return setErr(T('اكتب اسم الأداة', 'Enter the item name'));
    if (newCat && !f.category.trim()) return setErr(T('اكتب اسم التصنيف الجديد', 'Enter the new category name'));
    if (!(Number(f.total_quantity) >= 1)) return setErr(T('الكمية لازم تكون 1 أو أكتر', 'Quantity must be 1 or more'));
    setSaving(true);
    const body = { name_ar: f.name_ar, name_en: en, category: f.category.trim(), total_quantity: Number(f.total_quantity), price: Number(f.price || 0), description: f.description, images: f.photos.map((p) => p.path) };
    try {
      await api(it ? `/admin/items/${it.id}` : '/admin/items', { method: it ? 'PATCH' : 'POST', body });
      onSaved(it ? T('تم حفظ التعديلات', 'Changes saved') : T('تمت إضافة الأداة', 'Item added'));
    } catch (e2) { setErr(e2.message); }
    setSaving(false);
  };

  return (
    <Modal title={it ? T('تعديل أداة', 'Edit item') : T('إضافة أداة', 'Add item')} onClose={onClose}>
      <form onSubmit={save}>
        <Field label={T('اسم الأداة بالعربي', 'Item name (Arabic)')}><input className={inputCls} value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
        <div className="mb-4 rounded-xl bg-sand border border-line p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{T('الاسم بالإنجليزي', 'English name')} <span className="text-[13px] font-semibold text-ok">{enEdit ? T('(معدّل يدوي)', '(edited)') : T('(بيتعمل تلقائي)', '(automatic)')}</span></span>
            {enEdit ? <button type="button" onClick={() => setEnEdit(false)} className="text-[14px] font-bold text-brand underline min-h-[40px]">{T('رجّعه تلقائي', 'Back to automatic')}</button>
              : <button type="button" onClick={() => { setF({ ...f, name_en: en }); setEnEdit(true); }} className="text-[14px] font-bold text-brand underline min-h-[40px]">{T('تعديل', 'Edit')}</button>}
          </div>
          {enEdit ? <input className={inputCls + ' mt-2'} dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} />
            : <p dir="ltr" className="text-start text-[17px] font-semibold mt-1">{en || '—'}</p>}
        </div>
        <Field label={T('التصنيف', 'Category')}>
          <select className={inputCls} value={newCat ? NEW : f.category}
            onChange={(e) => { if (e.target.value === NEW) { setNewCat(true); setF({ ...f, category: '' }); } else { setNewCat(false); setF({ ...f, category: e.target.value }); } }}>
            <option value="">{T('بدون تصنيف', 'No category')}</option>
            {known.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value={NEW}>{T('＋ تصنيف جديد…', '+ New category…')}</option>
          </select>
          {newCat && <input className={inputCls + ' mt-2'} autoFocus value={f.category} maxLength={60} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder={T('اسم التصنيف الجديد', 'New category name')} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={T('الكمية الكلية', 'Total quantity')}><input type="number" min="1" inputMode="numeric" className={inputCls} value={f.total_quantity} onChange={(e) => setF({ ...f, total_quantity: e.target.value })} /></Field>
          <Field label={T('سعر الساعة (ج.م)', 'Price per hour (EGP)')}><input type="number" min="0" inputMode="decimal" className={inputCls} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        </div>
        <p className="-mt-2 mb-4 text-[14px] text-muted">{T(`أقصى سعر في اليوم = سعر ساعتين (${Number(f.price || 0) * 2} ج.م)، وكل يوم زيادة بسعر ساعتين.`, `Max per day = 2 hours (${Number(f.price || 0) * 2} EGP); each extra day costs 2 hours.`)}</p>
        <Field label={T('وصف مختصر', 'Short description')}><textarea className={inputCls + ' py-3'} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="mb-4"><span className="block font-bold mb-2">{T('صور الأداة', 'Photos')} <span className="text-[13px] text-muted font-semibold">{T('(لحد 10 صور، الأولى هي الصورة الرئيسية)', '(up to 10, the first is the main photo)')}</span></span>
          <div className="grid grid-cols-3 gap-2">
            {f.photos.map((p, k) => <div key={p.path} className="relative">
              <img src={p.url} alt="" className="aspect-[4/3] w-full object-cover rounded-xl border border-line" />
              <button type="button" onClick={() => setF({ ...f, photos: f.photos.filter((_, j) => j !== k) })} className="absolute top-1 left-1 rounded-lg bg-white/95 text-bad text-sm font-bold px-2 py-1 flex items-center gap-1 shadow"><Trash2 size={15} />{T('حذف', 'Remove')}</button>
            </div>)}
            {f.photos.length < 10 && <label className="aspect-[4/3] rounded-xl border-2 border-dashed border-brand-100 bg-brand-50 text-brand font-bold grid place-items-center text-center cursor-pointer text-[15px] p-2">
              <span><ImagePlus className="mx-auto mb-1" />{T('إضافة صور', 'Add photos')}</span>
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addFiles([...e.target.files].slice(0, 10 - f.photos.length)); e.target.value = ''; }} />
            </label>}
          </div>
          {busy && <p className="text-brand font-bold mt-2">{busy}</p>}
        </div>
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" icon={Check} disabled={saving || !!busy} className="w-full text-lg">{saving ? T('جاري الحفظ…', 'Saving…') : T('حفظ', 'Save')}</Btn>
      </form>
    </Modal>
  );
}
