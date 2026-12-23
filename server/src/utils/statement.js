/**
 * Ministry statement Excel files, in the same layout as the ministry's own sheet:
 *   «كشف الحساب»  – title + amount due  (= total rentals − total payments, as a live formula)
 *   «الإيجارات»   – التاريخ · الصنف · سعر الوحدة · العدد · الفقرات · الإجمالي (formula)
 *   «المدفوعات»   – التاريخ · المبلغ
 * Dark-blue headers (#1F3864, white bold Arial), Arial body text, right-to-left sheets,
 * dd/mm/yyyy dates and #,##0 numbers, header row frozen.
 */
const ExcelJS = require('exceljs');

const NAVY = 'FF1F3864';
const RENT_ROWS = 2006;   // formulas prepared down to this row, like the original sheet
const PAY_ROWS = 501;
const thin = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

/** Cairo calendar date of an ISO time, as a Date at UTC midnight (what Excel shows as that day). */
const cairoDay = (iso) => {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const dayOf = (ymd) => { const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

const head = (cell, value, size) => {
  cell.value = value;
  cell.font = { name: 'Arial', size, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.border = BORDER;
};
const body = (cell, value, { size, fmt, align = 'center', bold = false } = {}) => {
  cell.value = value;
  cell.font = { name: 'Arial', size, bold };
  if (fmt) cell.numFmt = fmt;
  cell.alignment = { horizontal: align, vertical: 'middle' };
  cell.border = BORDER;
};

/**
 * lines:    [{ date: ISO, item, unit, qty }]
 * payments: [{ paid_on: 'YYYY-MM-DD', amount }]
 */
async function statementWorkbook({ account, lines, payments }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'خدمة وسائل الإيضاح';
  wb.created = new Date();

  const sorted = [...lines].sort((a, b) => new Date(a.date) - new Date(b.date));
  const paySorted = [...payments].sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on)));
  const lastRent = Math.max(RENT_ROWS, sorted.length + 1);
  const lastPay = Math.max(PAY_ROWS, paySorted.length + 1);

  const rentTotal = sorted.reduce((s, l) => s + Number(l.unit || 0) * Number(l.qty || 0) * Number(l.ideas || 1), 0);
  const payTotal = paySorted.reduce((s, p) => s + Number(p.amount || 0), 0);

  // ── كشف الحساب ─────────────────────────────────────────────────────────
  const sum = wb.addWorksheet('كشف الحساب', { views: [{ rightToLeft: true }] });
  sum.getColumn(1).width = 61.14;
  sum.getColumn(2).width = 28;
  head(sum.getCell('A1'), `كشف حساب — خدمة ${account}`, 20);
  head(sum.getCell('B1'), null, 20);
  body(sum.getCell('A2'), 'المطلوب سداده (جنيه)', { size: 20, align: 'right', bold: true });
  body(sum.getCell('B2'), {
    formula: `SUM('الإيجارات'!$F$2:$F$${lastRent})-SUM('المدفوعات'!$B$2:$B$${lastPay})`,
    result: rentTotal - payTotal,
  }, { size: 20, fmt: '#,##0;[Red]\\-#,##0', bold: true });
  sum.getRow(1).height = 30;
  sum.getRow(2).height = 27.75;

  // ── الإيجارات ──────────────────────────────────────────────────────────
  const rent = wb.addWorksheet('الإيجارات', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  [34.14, 34, 20, 14, 14, 20].forEach((w, i) => { rent.getColumn(i + 1).width = w; });
  ['التاريخ', 'الصنف', 'سعر الوحدة', 'العدد', 'الفقرات', 'الإجمالي'].forEach((h, i) => head(rent.getCell(1, i + 1), h, 20));
  rent.getRow(1).height = 30;
  for (let r = 2; r <= lastRent; r++) {
    const l = sorted[r - 2];
    const o = { size: 15 };
    body(rent.getCell(r, 1), l ? cairoDay(l.date) : null, { ...o, fmt: 'dd/mm/yyyy' });
    body(rent.getCell(r, 2), l ? l.item : null, { ...o, align: 'right' });
    body(rent.getCell(r, 3), l ? Number(l.unit || 0) : null, { ...o, fmt: '#,##0' });
    body(rent.getCell(r, 4), l ? Number(l.qty || 0) : null, { ...o, fmt: '#,##0' });
    body(rent.getCell(r, 5), l ? Number(l.ideas || 1) : null, { ...o, fmt: '#,##0' });
    body(rent.getCell(r, 6), {
      formula: `IF(OR(C${r}="",D${r}=""),"",C${r}*D${r}*IF(E${r}="",1,E${r}))`,
      result: l ? Number(l.unit || 0) * Number(l.qty || 0) * Number(l.ideas || 1) : '',
    }, { ...o, fmt: '#,##0' });
  }

  // ── المدفوعات ──────────────────────────────────────────────────────────
  const pay = wb.addWorksheet('المدفوعات', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  pay.getColumn(1).width = 44.43;
  pay.getColumn(2).width = 28;
  head(pay.getCell('A1'), 'التاريخ', 17);
  head(pay.getCell('B1'), 'المبلغ', 17);
  pay.getRow(1).height = 26;
  for (let r = 2; r <= lastPay; r++) {
    const p = paySorted[r - 2];
    body(pay.getCell(r, 1), p ? dayOf(p.paid_on) : null, { size: 17, fmt: 'dd/mm/yyyy' });
    body(pay.getCell(r, 2), p ? Number(p.amount || 0) : null, { size: 17, fmt: '#,##0' });
  }

  return wb.xlsx.writeBuffer();
}

/** All payments (admin), with the ministry and who recorded each one. */
async function paymentsWorkbook({ title, payments }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('المدفوعات', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 2 }] });
  [20, 34, 18, 28, 40].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.mergeCells('A1:E1');
  head(ws.getCell('A1'), title, 17);
  ws.getRow(1).height = 28;
  ['التاريخ', 'الخدمة', 'المبلغ', 'سجّلها', 'ملاحظة'].forEach((h, i) => head(ws.getCell(2, i + 1), h, 15));
  const rows = [...payments].sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on)));
  rows.forEach((p, k) => {
    const r = k + 3;
    body(ws.getCell(r, 1), dayOf(p.paid_on), { size: 14, fmt: 'dd/mm/yyyy' });
    body(ws.getCell(r, 2), p.account, { size: 14, align: 'right' });
    body(ws.getCell(r, 3), Number(p.amount || 0), { size: 14, fmt: '#,##0' });
    body(ws.getCell(r, 4), p.recorded_by_label || '', { size: 14, align: 'right' });
    body(ws.getCell(r, 5), p.note || '', { size: 14, align: 'right' });
  });
  const t = rows.length + 3;
  body(ws.getCell(t, 2), 'الإجمالي', { size: 14, align: 'right', bold: true });
  body(ws.getCell(t, 3), { formula: `SUM(C3:C${Math.max(3, t - 1)})`, result: rows.reduce((s, p) => s + Number(p.amount || 0), 0) }, { size: 14, fmt: '#,##0', bold: true });
  return wb.xlsx.writeBuffer();
}

module.exports = { statementWorkbook, paymentsWorkbook, cairoDay };
