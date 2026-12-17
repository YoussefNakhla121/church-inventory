// Small fetch wrapper for the backend (the `server/` project). The login token is kept in localStorage.
// VITE_API_URL is the server's address (e.g. https://church-inventory-api.vercel.app); empty = same site / dev proxy.
const BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const KEY = 'token';
export const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* ignore */ } };

const qs = (params) => {
  const p = Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? '?' + new URLSearchParams(p).toString() : '';
};

export async function api(path, { method = 'GET', body, params } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res;
  try {
    res = await fetch(`${BASE}/api${path}${qs(params)}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('مفيش اتصال بالإنترنت، جرّب تاني');
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login')) setToken(null);
    const e = new Error(friendly(data.error || data.message) || 'حصلت مشكلة، جرّب تاني');
    e.status = res.status; e.code = data.code; e.data = data;
    throw e;
  }
  return data;
}

// The server answers in English; show the common messages in Arabic too.
const AR = [
  [/invalid gmail or password/i, 'الإيميل أو كلمة السر غلط'],
  [/invalid phone or password/i, 'رقم الموبايل أو كلمة السر غلط'],
  [/phone already registered/i, 'الرقم ده متسجل قبل كده، جرّب تسجيل الدخول'],
  [/invalid phone number/i, 'رقم الموبايل مش صحيح'],
  [/invalid ministry for this account/i, 'الخدمة دي مش من خدماتك. عدّلها من «حسابي».'],
  [/nothing to settle/i, 'مفيش مبلغ مطلوب سداده للخدمة دي'],
  [/invalid email address/i, 'الإيميل مش مكتوب صح'],
  [/phone and password are required/i, 'اكتب رقم الموبايل وكلمة السر'],
  [/gmail already taken/i, 'الإيميل ده متسجل قبل كده، جرّب تسجيل الدخول'],
  [/password must be at least 6/i, 'كلمة السر لازم تكون 6 حروف أو أكتر'],
  [/at most 90 days in advance/i, 'تقدر تحجز لحد 90 يوم قدام بس'],
  [/start_time cannot be in the past/i, 'وقت الاستلام عدّى، اختار وقت جاي'],
  [/end_time must be after start_time/i, 'وقت الرجوع لازم يكون بعد وقت الاستلام'],
  [/gradegroup is required/i, 'اختار الخدمة اللي الطلب ليها'],
  [/cannot cancel a request with status/i, 'الطلب ده اتجهز خلاص ومينفعش يتلغي، كلّم خدام وسائل الإيضاح'],
  [/already cancelled/i, 'الطلب ده اتلغى قبل كده'],
  [/token has expired|invalid token|authorization token required/i, 'سجّل دخولك تاني'],
  [/access denied/i, 'مش مسموح لحسابك'],
  [/image exceeds/i, 'الصورة كبيرة قوي'],
  [/total_quantity must be/i, 'الكمية لازم تكون رقم صحيح 1 أو أكتر'],
  [/name is required/i, 'اكتب اسم الأداة'],
  [/some items are unavailable/i, 'فيه أدوات مش متاحة في الوقت ده'],
  [/condition reports can only be submitted for completed/i, 'تقرير الحالة بيتسجل بعد ما الطلب يترجع'],
  [/request not found/i, 'الطلب مش موجود'],
  [/nothing to settle/i, 'مفيش مبلغ مستحق على الخدمة دي'],
  [/payment not found/i, 'الدفعة دي مش موجودة'],
  [/run server\/sql\/2026-12-v2-interface\.sql/i, 'الميزة دي محتاجة تشغيل ملف التحديث في Supabase الأول (server/sql/2026-12-v2-interface.sql)'],
  [/column .* does not exist/i, 'قاعدة البيانات محتاجة تحديث: شغّل ملف server/sql/2026-12-v2-interface.sql في Supabase'],
];
function friendly(msg) {
  if (!msg) return '';
  const hit = AR.find(([re]) => re.test(msg));
  return hit ? hit[1] : msg;
}

/** Download a file from the API (with the login token) and save it. */
export async function download(path, { params, filename } = {}) {
  const headers = {};
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res;
  try { res = await fetch(`${BASE}/api${path}${qs(params)}`, { headers }); }
  catch { throw new Error('مفيش اتصال بالإنترنت، جرّب تاني'); }
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* not json */ }
    throw new Error(friendly(data.error || data.message) || 'حصلت مشكلة، جرّب تاني');
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : filename || 'file.xlsx';
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
