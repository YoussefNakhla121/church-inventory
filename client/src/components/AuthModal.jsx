import { useState } from 'react';
import { LogIn, UserPlus, Check } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { api, setToken } from '../lib/api.js';
import { TITLES } from '../lib/text.js';
import { Modal, Btn, Field, ErrorText, inputCls } from './ui.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sign in with email + password (same accounts as before); new accounts pick their ministry (grade group). */
export default function AuthModal({ gradegroups, onClose, onDone, startTab = 'login' }) {
  const [tab, setTab] = useState(startTab);
  const [f, setF] = useState({ title: null, name: '', email: '', phone: '', pw: '', group: '' });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    const email = f.email.trim().toLowerCase();
    if (tab === 'reg') {
      if (f.title === null) return setErr(T('اختار أنكل أو ميس', 'Choose Uncle or Miss'));
      if (!f.name.trim() || !email || !f.phone.trim() || !f.pw) return setErr(T('من فضلك املأ كل البيانات', 'Please fill in all fields'));
      if (!EMAIL.test(email)) return setErr(T('الإيميل مش مكتوب صح', 'Email address looks wrong'));
      if (f.pw.length < 6) return setErr(T('كلمة السر لازم تكون 6 حروف أو أكتر', 'Password must be at least 6 characters'));
      if (!f.group) return setErr(T('اختار خدمتك من القائمة', 'Choose your ministry'));
    } else if (!email || !f.pw) return setErr(T('اكتب الإيميل وكلمة السر', 'Enter email and password'));
    setBusy(true);
    try {
      const r = tab === 'reg'
        ? await api('/auth/register', { method: 'POST', body: { title: f.title, full_name: f.name.trim(), gmail: email, phone: f.phone.trim(), password: f.pw, gradegroup: f.group } })
        : await api('/auth/login', { method: 'POST', body: { gmail: email, password: f.pw } });
      setToken(r.token);
      const me = await api('/auth/me');
      onDone(me.user, tab);
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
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
        <Field label={T('الإيميل', 'Email')}><input className={inputCls} type="email" inputMode="email" dir="ltr" autoComplete="email" value={f.email} onChange={set('email')} placeholder="name@gmail.com" /></Field>
        {tab === 'reg' && <Field label={T('رقم الموبايل', 'Mobile number')}><input className={inputCls} inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" /></Field>}
        <Field label={T('كلمة السر', 'Password')}><input className={inputCls} type="password" autoComplete={tab === 'reg' ? 'new-password' : 'current-password'} value={f.pw} onChange={set('pw')} /></Field>
        {tab === 'reg' && <div className="mb-4"><span className="block font-bold mb-2">{T('الخدمة', 'Ministry')}</span>
          {gradegroups?.length ? <div className="grid grid-cols-2 gap-2">{gradegroups.map((g) =>
            <button type="button" key={g} onClick={() => setF({ ...f, group: g })} className={pick + (f.group === g ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.group === g && <Check size={18} />}{g}</button>)}</div>
            : <p className="text-muted">{T('جاري تحميل الخدمات…', 'Loading ministries…')}</p>}
        </div>}
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" disabled={busy} icon={tab === 'login' ? LogIn : Check} className="w-full text-lg">{busy ? T('لحظة…', 'One moment…') : tab === 'login' ? T('دخول', 'Sign in') : T('إنشاء الحساب', 'Create account')}</Btn>
      </form>
    </Modal>
  );
}
