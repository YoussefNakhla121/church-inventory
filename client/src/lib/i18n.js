// Tiny bilingual helper. App sets LANG on every render; Arabic is the default.
export let LANG = (() => { try { return localStorage.getItem('lang') === 'en' ? 'en' : 'ar'; } catch { return 'ar'; } })();
export const setLANG = (l) => { LANG = l; try { localStorage.setItem('lang', l); } catch { /* ignore */ } };
export const T = (ar, en) => (LANG === 'ar' ? ar : en);
export const L = (pair) => pair[LANG === 'ar' ? 0 : 1];
