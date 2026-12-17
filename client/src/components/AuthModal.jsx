import { useState } from 'react';
import { LogIn, UserPlus, Check } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { api, setToken } from '../lib/api.js';
import { TITLES } from '../lib/text.js';
import { groupLabel, pickableGroups } from '../lib/format.js';
import { Modal, Btn, Field, ErrorText, inputCls } from './ui.jsx';
import PasswordInput from './PasswordInput.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');

/** Sign in with mobile number + password; new accounts give their number, ministry and (optionally) email. */
export default function AuthModal({ gradegroups, onClose, onDone, startTab = 'login' }) {
  const [tab, setTab] = useState(startTab);
  const [f, setF] = useState({ title: null, name: '', phone: '', email: '', pw: '', groups: [] });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    const phone = f.phone.trim(), email = f.email.trim().toLowerCase();
    if (tab === 'reg') {
      if (f.title === null) return setErr(T('اختار أنكل أو ميس', 'Choose Uncle or Miss'));
      if (!f.name.trim() || !phone || !f.pw) return setErr(T('من فضلك املأ الاسم ورقم الموبايل وكلمة السر', 'Please fill in name, mobile number and password'));
      if (digits(phone).length < 10) return setErr(T('رقم الموبايل مش صحيح', 'Mobile number looks wrong'));
      if (email && !EMAIL.test(email)) return setErr(T('الإيميل مش مكتوب صح', 'Email address looks wrong'));
      if (f.pw.length < 6) return setErr(T('كلمة السر لازم تكون 6 حروف أو أكتر', 'Password must be at least 6 characters'));
      if (!f.groups.length) return setErr(T('اختار خدمتك من القائمة', 'Choose your ministry'));
    } else if (!phone || !f.pw) return setErr(T('اكتب رقم الموبايل وكلمة السر', 'Enter your mobile number and password'));
    setBusy(true);
    try {
      const r = tab === 'reg'
        ? await api('/auth/register', { method: 'POST', body: { title: f.title, full_name: f.name.trim(), phone, gmail: email || undefined, password: f.pw, gradegroup: f.groups[0], gradegroups: f.groups } })
        : await api('/auth/login', { method: 'POST', body: { phone, password: f.pw } });
      setToken(r.token);
      const me = await api('/auth/me');
      onDone(me.user, tab);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  const toggle = (g) => setF({ ...f, groups: f.groups.includes(g) ? f.groups.filter((x) => x !== g) : [...f.groups, g] });
  const pick = 'min-h-[48px] rounded-xl border-2 px-3 text-[15px] font-bold text-start flex items-center gap-2 ';
  return (
    <Modal title={T('سجّل دخولك علشان تطلب', 'Sign in to request')} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 mb-5 bg-sand p-1.5 rounded-2xl">
        {[['login', T('تسجيل الدخول', 'Sign in'), LogIn], ['reg', T('حساب جديد', 'New account'), UserPlus]].map(([k, l, Ic]) =>
          <button type="button" key={k} onClick={() => { setTab(k); setErr(''); }} className={`min-h-[48px] rounded-xl font-bold flex items-center justify-center gap-2 ${tab === k ? 'bg-white text-brand shadow' : 'text-muted'}`}><Ic size={20} />{l}</button>)}
      </div>
      <form onSubmit={submit} noValidate>
        {tab === 'reg' && <>
          <div className="mb-4"><span className="block font-bold mb-2">{T('اللقب', 'Title')}</span>
            <div className="grid grid-cols-2 gap-2">{TITLES.map((t, i) =>
              <button type="button" key={i} onClick={() => setF({ ...f, title: i })} className={pick + 'justify-center ' + (f.title === i ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.title === i && <Check size={18} />}{L(t)}</button>)}</div>
          </div>
          <Field label={T('الاسم', 'Name')}><input className={inputCls} value={f.name} onChange={set('name')} autoComplete="name" placeholder={T('مثال: مارك بافلي', 'e.g. Mark Bavly')} /></Field>
        </>}
        <Field label={T('رقم الموبايل', 'Mobile number')}><input className={inputCls} inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" /></Field>
        <Field label={T('كلمة السر', 'Password')}><PasswordInput autoComplete={tab === 'reg' ? 'new-password' : 'current-password'} value={f.pw} onChange={set('pw')} /></Field>
        {tab === 'reg' && <Field label={<>{T('الإيميل', 'Email')} <span className="text-muted font-semibold text-[14px]">{T('(اختياري – علشان توصلك رسايل الطلبات)', '(optional – for request emails)')}</span></>}>
          <input className={inputCls} type="email" inputMode="email" dir="ltr" autoComplete="email" value={f.email} onChange={set('email')} placeholder="name@gmail.com" />
        </Field>}
        {tab === 'reg' && <div className="mb-4"><span className="block font-bold mb-1">{T('الخدمة', 'Ministry')}</span>
          <span className="block text-[14px] text-muted mb-2">{T('لو بتخدم في أكتر من خدمة اختار كلهم، وفي كل طلب هتختار الطلب ده لأنهي خدمة.', 'If you serve in more than one ministry, pick them all; you choose which one each request is for.')}</span>
          {gradegroups?.length ? <div className="grid grid-cols-2 gap-2">{pickableGroups(gradegroups).map((g) =>
            <button type="button" key={g} onClick={() => toggle(g)} aria-pressed={f.groups.includes(g)} className={pick + (f.groups.includes(g) ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.groups.includes(g) && <Check size={18} className="shrink-0" />}{groupLabel(g)}</button>)}</div>
            : <p className="text-muted">{T('جاري تحميل الخدمات…', 'Loading ministries…')}</p>}
        </div>}
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" disabled={busy} icon={tab === 'login' ? LogIn : Check} className="w-full text-lg">{busy ? T('لحظة…', 'One moment…') : tab === 'login' ? T('دخول', 'Sign in') : T('إنشاء الحساب', 'Create account')}</Btn>
        {tab === 'login' && <p className="text-[14px] text-muted mt-3 text-center">{T('نسيت كلمة السر؟ كلّم خدام وسائل الإيضاح يعملولك واحدة جديدة.', 'Forgot your password? Ask the A/V servants to set a new one.')}</p>}
      </form>
    </Modal>
  );
}
