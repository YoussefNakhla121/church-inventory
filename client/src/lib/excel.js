// Excel helpers (SheetJS is loaded only when needed).
const X = () => import('xlsx');

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const saveWb = (XLSX, wb, filename) => {
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
};

export const TEMPLATE_HEAD = ['اسم الأداة', 'التصنيف', 'الكمية', 'سعر الساعة', 'اسم ملف الصورة', 'الوصف'];

/** The sample file admins fill in before uploading items. */
export async function downloadTemplate() {
  const XLSX = await X();
  const rows = [
    TEMPLATE_HEAD,
    ['ماسك أسد', 'ماسكات حيوانات', 1, 0, 'ماسك أسد.jpg', 'ماسك فوم أصفر بشعر بني'],
    ['سماعة JBL كبيرة', 'أجهزة', 2, 150, 'jbl-1.jpg, jbl-2.jpg', 'سماعة بإضاءة وبطارية'],
    ['خلفية صحراء', 'خلفيات مسرح', 1, 50, '', 'خلفية قماش مرسومة يدوي'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [36, 20, 8, 8, 30, 40].map((wch) => ({ wch }));
  const help = XLSX.utils.aoa_to_sheet([
    ['إزاي تملا الملف'],
    ['1. كل صف = أداة واحدة. امسح صفوف المثال واكتب أدواتك مكانها.'],
    ['2. اسم الأداة: إجباري. لو الاسم موجود قبل كده في الموقع (حتى لو مكتوب بشكل مختلف شوية) الصف هيتخطى.'],
    ['3. التصنيف: اكتب تصنيف موجود أو جديد (مثلاً: ماسكات حيوانات، أجهزة، خلفيات مسرح).'],
    ['4. الكمية: رقم (1 أو أكتر). سعر الساعة: بالجنيه، ولو مجاني اكتب 0 (أقصى سعر في اليوم = سعر ساعتين).'],
    ['5. اسم ملف الصورة: اسم ملف الصورة زي ما هو على جهازك. لو أكتر من صورة افصل بينهم بفاصلة.'],
    ['   ولو سبته فاضي، الموقع هيدوّر على صورة اسمها نفس اسم الأداة.'],
    ['6. الوصف: اختياري.'],
    ['7. في الموقع: لوحة الإدارة ← رفع من Excel ← اختار الملف ده، وبعدين اختار الصور كلها مرة واحدة.'],
  ]);
  help['!cols'] = [{ wch: 95 }];
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'الأدوات');
  XLSX.utils.book_append_sheet(wb, help, 'التعليمات');
  saveWb(XLSX, wb, 'نموذج رفع الأدوات.xlsx');
}

/** Read an .xlsx/.xls/.csv file → array of rows (header row removed). */
export async function readSheet(file) {
  const XLSX = await X();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', codepage: 65001 });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  return rows.slice(1);
}

/** Coordinator's ministry account as an Excel file. */
export async function exportLedger({ title, subtitle, head, rows, totals, filename, rtl }) {
  const XLSX = await X();
  const aoa = [[title], [subtitle], [], head, ...rows, [], ...totals];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [14, 22, 18, 34, 8, 18, 18, 14, 14, 14, 12].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: rtl }] };
  XLSX.utils.book_append_sheet(wb, ws, rtl ? 'حساب الخدمة' : 'Account');
  saveWb(XLSX, wb, filename);
}
