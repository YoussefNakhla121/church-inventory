import { useEffect, useState } from 'react';
import { Download, Copy } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api, download } from '../lib/api.js';
import { fmtShort, fmtTime, fmtDur, durMin, money, itemName, uName, reqUser } from '../lib/format.js';
import OrderCard from '../components/OrderCard.jsx';
import { Btn, Status, Spinner, ErrorText, statusLabel } from '../components/ui.jsx';

/** Coordinator tab: everything the ministry (grade group) requested, what is due, Excel download. */
export default function Ledger({ user, say }) {
  const [all, setAll] = useState(null), [balance, setBalance] = useState(null), [account, setAccount] = useState(null), [accounts, setAccounts] = useState([]), [payments, setPayments] = useState([]), [charges, setCharges] = useState([]), [err, setErr] = useState(''), [f, setF] = useState('all'), [busy, setBusy] = useState(false);
  const load = (acc) => api('/ledger', { params: { account: acc } }).then((r) => { setAll(r.requests); setAccount(r.account); setAccounts(r.accounts || []); setPayments(r.payments || []); setCharges(r.charges || []); setBalance(r.balance || null); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const switchTo = (a) => { setAll(null); load(a); };
  if (err) return <section className="max-w-[1240px] mx-auto px-4 py-6"><ErrorText>{err}</ErrorText></section>;
  if (!all) return <Spinner />;
  const list = all.filter((o) => f === 'all' || (f === 'due' ? !o.paid : o.paid));
  // due = rentals − payments (a ministry may pay less than it owes)
  const due = balance ? balance.due : all.filter((o) => !o.paid).reduce((s, o) => s + o.fee, 0), paid = balance ? balance.paid : all.filter((o) => o.paid).reduce((s, o) => s + o.fee, 0);
  const total = list.reduce((s, o) => s + o.fee, 0);
  const head = [T('التاريخ', 'Date'), T('الخادم', 'Servant'), T('الفصل', 'Class'), T('الأدوات', 'Items'), T('القطع', 'Units'), T('من', 'From'), T('إلى', 'To'), T('المدة', 'Duration'), T('المبلغ (ج.م)', 'Amount (EGP)'), T('الحالة', 'Status'), T('السداد', 'Payment')];
  const rowOf = (o) => [fmtShort(o.start), reqUser(o), o.ministry || '', o.items.map((i) => `${itemName(i)} × ${i.quantity}`).join('، '), o.items.reduce((s, i) => s + i.quantity, 0),
    `${fmtShort(o.start)} ${fmtTime(o.start)}`, `${fmtShort(o.end)} ${fmtTime(o.end)}`, fmtDur(durMin(o.start, o.end)), o.fee,
    statusLabel(o.status), o.paid ? T('تم السداد', 'Paid') : T('مستحق', 'Due')];

  // كشف الحساب in the ministry's Excel layout: rentals, payments and the amount due.
  const xlsx = async () => {
    setBusy(true);
    try { await download('/statement.xlsx', { params: { account } }); }
    catch (e) { say(e.message || T('مقدرناش نجهّز الملف، جرّب تاني', 'Could not prepare the file'), 'warn'); }
    setBusy(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText([head, ...list.map(rowOf)].map((r) => r.join('\t')).join('\n')); say(T('اتنسخ – الصقه في Excel', 'Copied – paste into Excel')); }
    catch { say(T('النسخ مش متاح هنا', 'Copy not available here'), 'warn'); }
  };

  return (
    <section className="max-w-[1240px] mx-auto px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div><h2 className="text-2xl font-extrabold">{T('حساب الخدمة', 'Ministry account')}</h2><p className="text-muted">{account || user.gradegroup} · {uName(user)}</p></div>
        <div className="flex flex-wrap gap-2">
          <Btn kind="ok" icon={Download} disabled={busy} onClick={xlsx}>{busy ? T('جاري التجهيز…', 'Preparing…') : T('تحميل كشف الحساب Excel', 'Download statement (Excel)')}</Btn>
          <Btn kind="ghost" icon={Copy} disabled={!list.length} onClick={copy}>{T('نسخ الجدول', 'Copy table')}</Btn>
        </div>
      </div>
      {accounts.length > 1 && <div className="flex gap-2 mb-4 overflow-x-auto" role="tablist" aria-label={T('الخدمات', 'Ministries')}>{accounts.map((a) =>
        <button key={a} role="tab" aria-selected={a === account} onClick={() => a !== account && switchTo(a)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${a === account ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{a}</button>)}</div>}
      <div className="grid grid-cols-3 gap-3 mb-5">
        {[[T('المطلوب سداده', 'Due'), money(Math.max(0, due)), 'text-amber-700'], [T('تم سداده', 'Paid'), money(paid), 'text-ok'], [T('عدد الطلبات', 'Requests'), all.length, 'text-ink']].map(([l, v, c]) =>
          <div key={l} className="rounded-2xl bg-white border border-line p-3 sm:p-4"><p className="text-[14px] text-muted">{l}</p><p className={`text-xl sm:text-3xl font-extrabold ${c}`}>{v}</p></div>)}
      </div>
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {[['all', T('الكل', 'All')], ['due', T('مستحق', 'Due')], ['paid', T('تم السداد', 'Paid')]].map(([k, l]) =>
          <button key={k} onClick={() => setF(k)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${f === k ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{l}</button>)}
      </div>
      {!list.length ? <p className="text-muted text-center py-10">{T('مفيش طلبات هنا.', 'No requests here.')}</p> : <>
        <div className="hidden md:block bg-white rounded-2xl border border-line overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead><tr className="bg-sand text-muted">{head.map((h) => <th key={h} className="text-start p-3 font-bold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {list.map((o) => { const r = rowOf(o); return (
                <tr key={o.id} className="border-t border-line align-top">
                  {r.slice(0, 8).map((c, k) => <td key={k} className={`p-3 ${k === 3 ? 'font-bold' : ''} ${k > 4 ? 'whitespace-nowrap' : ''}`}>{c}</td>)}
                  <td className="p-3 font-extrabold text-ok whitespace-nowrap">{money(o.fee)}</td>
                  <td className="p-3" colSpan={2}><Status o={o} showPay /></td>
                </tr>); })}
              <tr className="border-t-2 border-line bg-sand font-extrabold"><td className="p-3" colSpan={8}>{T('الإجمالي', 'Total')}</td><td className="p-3 whitespace-nowrap">{money(total)}</td><td colSpan={2} /></tr>
            </tbody>
          </table>
        </div>
        <div className="md:hidden">{list.map((o) => <OrderCard key={o.id} o={o} showPrice />)}<p className="font-extrabold text-lg text-end">{T('الإجمالي:', 'Total:')} {money(total)}</p></div>
      </>}
      {charges.length > 0 && <>
        <h3 className="text-xl font-extrabold mt-8 mb-3">{T('بنود إضافية', 'Extra items')}</h3>
        <div className="bg-white rounded-2xl border border-line overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead><tr className="bg-sand text-muted">{[T('التاريخ', 'Date'), T('البند', 'Item'), T('السعر × العدد', 'Price × qty'), T('الإجمالي', 'Total')].map((h) => <th key={h} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {charges.map((c) => <tr key={c.id} className="border-t border-line">
                <td className="p-3 whitespace-nowrap">{fmtShort(c.charged_on)}</td>
                <td className="p-3">{c.description}{c.note ? <span className="block text-[13px] text-muted">{c.note}</span> : null}</td>
                <td className="p-3 whitespace-nowrap">{money(c.unit_price)} × {c.quantity}{c.ideas > 1 ? T(` × ${c.ideas} فقرات`, ` × ${c.ideas} ideas`) : ''}</td>
                <td className="p-3 font-extrabold whitespace-nowrap">{money(c.amount)}</td>
              </tr>)}
              <tr className="border-t-2 border-line bg-sand font-extrabold"><td className="p-3" colSpan={3}>{T('الإجمالي', 'Total')}</td><td className="p-3 whitespace-nowrap">{money(charges.reduce((t, c) => t + c.amount, 0))}</td></tr>
            </tbody>
          </table>
        </div>
      </>}
      <h3 className="text-xl font-extrabold mt-8 mb-3">{T('المدفوعات', 'Payments')}</h3>
      {payments.length ? <div className="bg-white rounded-2xl border border-line overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead><tr className="bg-sand text-muted">{[T('التاريخ', 'Date'), T('المبلغ', 'Amount'), T('ملاحظة', 'Note')].map((h) => <th key={h} className="text-start p-3 font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {payments.map((p) => <tr key={p.id} className="border-t border-line">
              <td className="p-3 whitespace-nowrap">{fmtShort(p.paid_on)}</td>
              <td className="p-3 font-extrabold text-ok whitespace-nowrap">{money(p.amount)}</td>
              <td className="p-3 text-muted">{p.note || '—'}</td>
            </tr>)}
            <tr className="border-t-2 border-line bg-sand font-extrabold"><td className="p-3">{T('الإجمالي', 'Total')}</td><td className="p-3 whitespace-nowrap">{money(payments.reduce((s, p) => s + p.amount, 0))}</td><td /></tr>
          </tbody>
        </table>
      </div> : <p className="text-muted">{T('مفيش مدفوعات متسجلة لسه.', 'No payments recorded yet.')}</p>}
    </section>
  );
}
