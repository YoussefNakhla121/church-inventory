import { useMemo, useState } from 'react';
import { FileSpreadsheet, Image as ImageIcon, Check, Download, RotateCcw } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { money } from '../lib/format.js';
import { compressToDataUrl } from '../lib/image.js';
import { downloadTemplate, readSheet, TEMPLATE_HEAD } from '../lib/excel.js';
import { norm, dupKey, toEn } from '../lib/text.js';
import { Modal, Btn, ErrorText } from './ui.jsx';

const base = (n) => norm(String(n).trim().replace(/\.[a-z0-9]+$/i, ''));

function Drop({ onFiles, accept, multiple, Icon, title, sub, done }) {
  return (
    <label className={`block rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer ${done ? 'border-green-300 bg-green-50' : 'border-brand-100 bg-brand-50'}`}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}>
      {done ? <Check size={32} className="mx-auto mb-1 text-ok" /> : <Icon size={32} className="mx-auto mb-1 text-brand" />}
      <span className="block text-[17px] font-extrabold">{title}</span><span className="text-muted text-[14px]">{sub}</span>
      <input type="file" accept={accept} multiple={multiple} className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
    </label>
  );
}

/** Bulk upload from Excel/CSV with duplicate check (by normalised name) and photo matching. */
export default function ImportModal({ onClose, onDone }) {
  const [raw, setRaw] = useState(null), [fname, setFname] = useState(''), [existing, setExisting] = useState(new Map());
  const [photos, setPhotos] = useState(new Map()), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [result, setResult] = useState(null);

  const rows = useMemo(() => {
    if (!raw) return null;
    const inFile = new Map();
    return raw.filter((r) => r && String(r[0] || '').trim()).map((r, k) => {
      const name = String(r[0]).trim(), n = norm(name), dk = dupKey(name);
      let st = 'new', why = '';
      if (existing.get(dk)) { st = 'dup'; why = T(`موجودة بالفعل باسم «${existing.get(dk)}»`, `Already exists as “${existing.get(dk)}”`); }
      else if (inFile.has(dk)) { st = 'dup'; why = T(`مكررة داخل الملف (نفس صف ${inFile.get(dk)})`, `Duplicate inside the file (same as row ${inFile.get(dk)})`); }
      else inFile.set(dk, k + 2);
      const want = String(r[4] || '').split(/[,،;؛]/).map(base).filter(Boolean);
      const files = want.length ? want.map((w) => photos.get(w)).filter(Boolean) : (photos.get(n) ? [photos.get(n)] : []);
      return { row: k + 2, name, category: String(r[1] || '').trim(), qty: Math.max(1, parseInt(r[2], 10) || 1), price: Math.max(0, Number(r[3]) || 0), description: String(r[5] || '').trim(), st, why, want, files };
    });
  }, [raw, photos, existing]);

  const readFile = async (file) => {
    setErr(''); setBusy(T('جاري قراءة الملف…', 'Reading file…'));
    try {
      const data = await readSheet(file);
      const names = data.map((r) => String(r?.[0] || '').trim()).filter(Boolean);
      if (!names.length) throw new Error(T('الملف فاضي أو مش بنفس ترتيب الأعمدة', 'The file is empty or columns are in a different order'));
      const r = await api('/admin/import/check', { method: 'POST', body: { names } });
      setExisting(new Map(r.results.filter((x) => x.existing).map((x) => [dupKey(x.name), x.existing])));
      setRaw(data); setFname(file.name);
    } catch (e) { setErr(e.message || T('مقدرناش نقرا الملف. تأكد إنه Excel أو CSV.', 'Could not read the file.')); }
    setBusy('');
  };
  const addPhotos = (list) => setPhotos((prev) => { const m = new Map(prev); [...list].forEach((f) => { if (f.type.startsWith('image/')) m.set(base(f.name), f); }); return m; });

  const fresh = rows ? rows.filter((r) => r.st === 'new') : [], dups = rows ? rows.filter((r) => r.st === 'dup') : [];
  const noImg = fresh.filter((r) => !r.files.length).length;
  const [thumbs] = useState(() => new Map());
  const thumb = (f) => { if (!thumbs.has(f)) thumbs.set(f, URL.createObjectURL(f)); return thumbs.get(f); };

  const doImport = async () => {
    setErr('');
    try {
      const total = fresh.reduce((s, r) => s + r.files.length, 0); let done = 0;
      const items = [];
      for (const r of fresh) {
        const images = [];
        for (const f of r.files) {
          setBusy(T(`جاري رفع الصور ${++done} من ${total}…`, `Uploading photos ${done} of ${total}…`));
          const up = await api('/admin/upload', { method: 'POST', body: { data: await compressToDataUrl(f) } });
          images.push(up.path);
        }
        items.push({ name_ar: r.name, name_en: toEn(r.name), category: r.category, total_quantity: r.qty, price: r.price, description: r.description, images });
      }
      setBusy(T('جاري إضافة الأدوات…', 'Adding items…'));
      const res = await api('/admin/import', { method: 'POST', body: { items } });
      setResult({ added: res.added.length, skipped: dups.length + res.skipped.length });
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy('');
  };

  if (result) return (
    <Modal title={T('تم الرفع', 'Upload finished')} onClose={onClose}>
      <div className="mx-auto w-16 h-16 rounded-full bg-ok text-white grid place-items-center mb-4"><Check size={36} /></div>
      <p className="text-center text-lg font-bold mb-5">{T(`اتضاف ${result.added} أداة، واتخطى ${result.skipped} مكرر`, `Added ${result.added} items, skipped ${result.skipped} duplicates`)}</p>
      <Btn className="w-full" icon={Check} onClick={onClose}>{T('تمام', 'Done')}</Btn>
    </Modal>
  );

  return (
    <Modal wide title={T('رفع أدوات من Excel / CSV', 'Upload items from Excel / CSV')} onClose={onClose}>
      <div className="rounded-2xl bg-sand border border-line p-4 mb-4 text-[15px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <p className="font-bold">{T('الأعمدة بالترتيب:', 'Columns in order:')}</p>
          <Btn kind="dark" icon={Download} onClick={downloadTemplate}>{T('تحميل ملف Excel نموذجي', 'Download sample Excel')}</Btn>
        </div>
        <div className="flex flex-wrap gap-1.5">{TEMPLATE_HEAD.map((c, k) => <span key={c} className="rounded-lg bg-white border border-line px-2 py-0.5 font-semibold">{k + 1}. {c}{k >= 4 ? T(' (اختياري)', ' (optional)') : ''}</span>)}</div>
        <p className="mt-2 text-muted">{T('نزّل الملف النموذجي واملاه، فيه صفوف مثال وتاب تعليمات. ارفع الصور مع الشيت، وكل صف بياخد الصورة اللي اسمها مكتوب في العمود الخامس (ممكن أكتر من صورة بينهم فاصلة). لو العمود فاضي بندوّر على صورة بنفس اسم الأداة. أي اسم موجود قبل كده (حتى لو مكتوب بشكل مختلف شوية) بيتخطى، والاسم الإنجليزي بيتعمل تلقائي.', 'Download the sample, fill it in, then upload it with the photos. Column 5 names each row’s photo file(s); if empty we look for a photo named like the item. Existing names are skipped; English names are automatic.')}</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3 mb-3">
        <Drop onFiles={(f) => f[0] && readFile(f[0])} accept=".xlsx,.xls,.csv" multiple={false} Icon={FileSpreadsheet} done={!!raw}
          title={raw ? fname : T('1. ملف الـ Excel', '1. Excel file')} sub={raw ? T('اضغط لتغييره', 'Tap to change') : '.xlsx · .xls · .csv'} />
        <Drop onFiles={addPhotos} accept="image/*" multiple Icon={ImageIcon} done={photos.size > 0}
          title={photos.size ? T(`${photos.size} صورة`, `${photos.size} photos`) : T('2. صور الأدوات (اختياري)', '2. Item photos (optional)')} sub={T('ممكن تختار كذا صورة مرة واحدة', 'You can pick many at once')} />
      </div>
      <ErrorText>{err}</ErrorText>
      {busy && <p className="text-brand font-bold mb-3">{busy}</p>}
      {rows && <div>
        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="rounded-2xl bg-green-50 border border-green-200 p-3"><p className="text-3xl font-extrabold text-ok">{fresh.length}</p><p className="font-bold text-[15px]">{T('هتتضاف', 'to add')}</p></div>
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3"><p className="text-3xl font-extrabold text-amber-700">{dups.length}</p><p className="font-bold text-[15px]">{T('مكررة – هتتخطى', 'duplicates')}</p></div>
          <div className="rounded-2xl bg-sand border border-line p-3"><p className="text-3xl font-extrabold">{noImg}</p><p className="font-bold text-[15px]">{T('من غير صورة', 'without photo')}</p></div>
        </div>
        <div className="space-y-2 mb-4">{rows.map((r) =>
          <div key={r.row} className={`rounded-xl border p-2 flex flex-wrap items-center gap-x-3 gap-y-1 ${r.st === 'new' ? 'border-green-200 bg-white' : 'border-amber-200 bg-amber-50/60'}`}>
            {r.st === 'new' && (r.files.length
              ? <div className="flex gap-1">{r.files.slice(0, 3).map((f, k) => <img key={k} src={thumb(f)} alt="" className="w-14 aspect-[4/3] object-cover rounded-lg border border-line" />)}</div>
              : <span className="w-14 aspect-[4/3] rounded-lg bg-sand border border-line grid place-items-center text-muted"><ImageIcon size={18} /></span>)}
            <div className="flex-1"><p className="font-bold">{r.name}</p>{r.st === 'new' && <p dir="ltr" className="text-[13px] text-muted text-start">{toEn(r.name)}</p>}</div>
            {r.st === 'new' ? <>
              <span className="text-[14px] font-bold">{r.category && `${r.category} · `}{r.qty} · {money(r.price)}</span>
              {!r.files.length && <span className="rounded-full bg-sand border border-line text-muted text-[13px] font-bold px-2.5">{r.want.length ? T('الصورة مش مرفوعة: ', 'Photo not uploaded: ') + r.want.join('، ') : T('من غير صورة', 'No photo')}</span>}
            </> : <>
              <span className="rounded-full bg-amber-600 text-white text-sm font-bold px-3 py-0.5">{T('اتخطت', 'Skipped')}</span>
              <span className="w-full text-[14px] text-amber-900">{T('صف', 'Row')} {r.row}: {r.why}</span>
            </>}
          </div>)}</div>
        <div className="grid sm:grid-cols-2 gap-2">
          <Btn kind="ok" icon={Check} disabled={!fresh.length || !!busy} onClick={doImport}>{T(`إضافة ${fresh.length} أدوات`, `Add ${fresh.length} items`)}</Btn>
          <Btn kind="soft" icon={RotateCcw} disabled={!!busy} onClick={() => { setRaw(null); setPhotos(new Map()); }}>{T('البدء من الأول', 'Start over')}</Btn>
        </div>
      </div>}
    </Modal>
  );
}
