import { useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { TITLES } from '../lib/text.js';
import { ROLE_LBL, uiRole, groupLabel, pickableGroups, myGroups } from '../lib/format.js';
import { Btn, Field, ErrorText, inputCls } from '../components/ui.jsx';

/** Edit your own name, title, email, phone and ministry (PUT /api/auth/profile). */
export default function Profile({ user, gradegroups, say, onSaved, onLogout }) {
  const [f, setF] = useState({ title: user.title ?? null, name: user.full_name || '', email: user.gmail || '', phone: user.phone || '', groups: myGroups(user) });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.name.trim() || !f.phone.trim() || !f.groups.length) return setErr(T('من فضلك املأ الاسم ورقم الموبايل والخدمة', 'Please fill in name, mobile number and ministry'));
    setBusy(true);
    try {
      await api('/auth/profile', { method: 'PUT', body: { full_name: f.name.trim(), gmail: f.email.trim().toLowerCase() || null, phone: f.phone.trim(), gradegroup: f.groups[0], gradegroups: f.groups, title: f.title } });
      const me = await api('/auth/me');
      onSaved(me.user); say(T('اتحفظت بياناتك', 'Profile saved'));
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  const admin = uiRole(user) === 'admin';
  const toggle = (g) => setF({ ...f, groups: f.groups.includes(g) ? f.groups.filter((x) => x !== g) : [...f.groups, g] });
  const pick = 'min-h-[48px] rounded-xl border-2 px-3 text-[15px] font-bold flex items-center justify-center gap-2 ';
  return (
    <section className="max-w-[640px] mx-auto px-4 py-6">
      <h2 className="text-2xl font-extrabold mb-1">{T('حسابي', 'My profile')}</h2>
      <p className="text-muted mb-4">{L(ROLE_LBL[uiRole(user)])}</p>
      <form onSubmit={save} noValidate className="bg-white rounded-3xl border border-line p-5">
        <div className="mb-4"><span className="block font-bold mb-2">{T('اللقب', 'Title')}</span>
          <div className="grid grid-cols-2 gap-2">{TITLES.map((t, i) =>
            <button type="button" key={i} onClick={() => setF({ ...f, title: i })} className={pick + (f.title === i ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.title === i && <Check size={18} />}{L(t)}</button>)}</div>
        </div>
        <Field label={T('الاسم', 'Name')}><input className={inputCls} value={f.name} onChange={set('name')} autoComplete="name" /></Field>
        <Field label={T('رقم الموبايل (بيه بتسجل دخول)', 'Mobile number (used to sign in)')}><input className={inputCls} inputMode="tel" dir="ltr" value={f.phone} onChange={set('phone')} autoComplete="tel" /></Field>
        <Field label={<>{T('الإيميل', 'Email')} <span className="text-muted font-semibold text-[14px]">{T('(اختياري)', '(optional)')}</span></>}><input className={inputCls} type="email" dir="ltr" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
        {admin
          ? <Field label={T('الخدمة', 'Ministry')}>
            <select className={inputCls} value={f.groups[0] || ''} onChange={(e) => setF({ ...f, groups: e.target.value ? [e.target.value] : [] })}><option value="">—</option>
              {[...new Set([...(gradegroups || []), ...f.groups])].map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}</select>
          </Field>
          : <div className="mb-4"><span className="block font-bold mb-1">{T('الخدمة', 'Ministry')}</span>
            <span className="block text-[14px] text-muted mb-2">{T('اختار الخدمة (أو الخدمات) اللي بتخدم فيها بس. أول واحدة بتتضاف هي الأساسية، وفي الطلب هتظهرلك الخدمات دي بس.', 'Pick only the ministries you serve in. The first one is the main one, and orders only offer these.')}</span>
            <div className="grid grid-cols-2 gap-2">{[...new Set([...pickableGroups(gradegroups, f.groups), ...f.groups])].map((g) =>
              <button type="button" key={g} onClick={() => toggle(g)} aria-pressed={f.groups.includes(g)} className={pick + 'justify-start text-start ' + (f.groups.includes(g) ? 'border-brand bg-brand-50 text-brand' : 'border-line')}>{f.groups.includes(g) && <Check size={18} className="shrink-0" />}{groupLabel(g)}</button>)}</div>
          </div>}
        <ErrorText>{err}</ErrorText>
        <Btn type="submit" icon={Check} disabled={busy} className="w-full text-lg">{busy ? T('جاري الحفظ…', 'Saving…') : T('حفظ', 'Save')}</Btn>
      </form>
      {onLogout && <Btn kind="ghost" icon={LogOut} onClick={onLogout} className="md:hidden w-full mt-3 !text-bad">{T('خروج', 'Sign out')}</Btn>}
    </section>
  );
}
