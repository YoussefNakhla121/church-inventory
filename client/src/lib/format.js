import { LANG, T, L } from './i18n.js';
import { TITLES, toEn } from './text.js';

export const TEAM = ['خدام وسائل الإيضاح', 'A/V Servants'];
export const ROLE_LBL = { servant: ['خادم', 'Servant'], coord: ['أمين خدمة', 'Coordinator'], admin: TEAM };

/** Database roles → interface roles: manager = admin, requester + coordinator flag = coord. */
export const uiRole = (u) => (!u ? 'guest' : u.role === 'manager' ? 'admin' : u.is_coordinator ? 'coord' : 'servant');
/** Grade group → the ministry account it bills to (from /api/meta), e.g. «اول وتاني» → «ابتدائي يوم الجمعة». */
let ACCOUNTS = {};
export const setAccounts = (a) => { ACCOUNTS = a || {}; };
export const accountOf = (g) => (g ? ACCOUNTS[g] || g : null);
/** Grade group name with its account next to it: «اول وتاني – ابتدائي يوم الجمعة». */
export const groupLabel = (g) => (!g ? '' : ACCOUNTS[g] ? `${g} – ${ACCOUNTS[g]}` : g);
export const minName = (g) => (g ? groupLabel(g) : L(TEAM));
/** Grade groups people can pick themselves: a shared account (e.g. «ابتدائي يوم الجمعة») is set only by admins, for coordinators. */
export const pickableGroups = (list, keep) => {
  const accounts = new Set(Object.values(ACCOUNTS));
  const kept = new Set([].concat(keep || []));
  return (list || []).filter((g) => !accounts.has(g) || kept.has(g));
};
/** Every ministry a person serves in; the first one is the main one. */
export const myGroups = (u) => [...new Set([u?.gradegroup, ...(u?.gradegroups || [])].filter((g) => g && g !== 'N/A'))];
export const uName = (u) => (u ? (u.title != null && TITLES[u.title] ? L(TITLES[u.title]) + ' ' : '') + (u.full_name || u.name || '') : '');
/** Person on a request, with أنكل / ميس (or Uncle / Miss) in the current language. */
export const reqUser = (o) => (o?.user ? uName({ title: o.user.title, full_name: o.user.name }) || o.user.label : '');
export const itemName = (it) => (it ? (LANG === 'ar' ? it.name_ar : it.name_en || toEn(it.name_ar)) : T('أداة محذوفة', 'Deleted item'));

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
/** Local date + minutes after midnight → Date. */
export const atTime = (dateStr, min) => { const d = parseYmd(dateStr); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d; };
export const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();

const loc = () => (LANG === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const fmtDate = (s) => new Intl.DateTimeFormat(loc(), { weekday: 'long', day: 'numeric', month: 'long' }).format(typeof s === 'string' && s.length === 10 ? parseYmd(s) : new Date(s));
export const fmtShort = (s) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'short', year: 'numeric' }).format(typeof s === 'string' && s.length === 10 ? parseYmd(s) : new Date(s));
export const monthName = (y, m) => new Intl.DateTimeFormat(loc(), { month: 'long', year: 'numeric' }).format(new Date(y, m, 1, 12));

/** 12-hour Arabic time — never 24h (e.g. 09:00 صباحاً, 01:30 ظهراً, 06:00 مساءً). Accepts minutes or a date. */
export const fmtTime = (v) => {
  const m = typeof v === 'number' ? v : minutesOf(new Date(v));
  const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 === 0 ? 12 : h % 12;
  const per = LANG === 'ar' ? (h < 12 ? 'صباحاً' : h < 15 ? 'ظهراً' : 'مساءً') : (h < 12 ? 'AM' : 'PM');
  return `${pad(h12)}:${pad(mm)} ${per}`;
};
export const fmtDur = (min) => {
  const days = Math.floor(min / 1440);
  if (days >= 1) {
    const rest = min - days * 1440;
    const d = LANG === 'ar' ? (days === 1 ? 'يوم' : days === 2 ? 'يومين' : days <= 10 ? `${days} أيام` : `${days} يوم`) : `${days} day${days > 1 ? 's' : ''}`;
    return rest ? `${d} ${T('و', '+ ')}${fmtDur(rest)}` : d;
  }
  const h = Math.floor(min / 60), half = min % 60 >= 30;
  if (LANG !== 'ar') return `${h}${half ? '.5' : ''} h`;
  const base = h === 0 ? '' : h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  return half ? (base ? base + ' ونص' : 'نص ساعة') : base;
};
export const sameDay = (a, b) => ymd(new Date(a)) === ymd(new Date(b));
export const durMin = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);
export const money = (n) => `${Number(n || 0).toLocaleString('en-US')} ${T('ج.م', 'EGP')}`;
