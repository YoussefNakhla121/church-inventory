import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { inputCls } from './ui.jsx';

/** Password box with a button to show or hide what was typed. */
export default function PasswordInput({ value, onChange, autoComplete, ...p }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...p} className={inputCls + ' pe-14'} type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} />
      <button type="button" onClick={() => setShow(!show)} aria-pressed={show}
        aria-label={show ? T('إخفاء كلمة السر', 'Hide password') : T('إظهار كلمة السر', 'Show password')}
        title={show ? T('إخفاء كلمة السر', 'Hide password') : T('إظهار كلمة السر', 'Show password')}
        className="absolute top-1/2 -translate-y-1/2 end-1.5 w-11 h-11 rounded-lg grid place-items-center text-muted hover:text-brand hover:bg-sand">
        {show ? <EyeOff size={22} /> : <Eye size={22} />}
      </button>
    </div>
  );
}
