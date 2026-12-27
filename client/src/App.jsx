import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutGrid, ClipboardList, Receipt, Shield, Phone, LogIn, LogOut, User, Trash2, ShoppingBag, ArrowLeft, ArrowRight } from 'lucide-react';
import { LANG, setLANG, T, L } from './lib/i18n.js';
import { api, getToken, setToken } from './lib/api.js';
import { uName, minName, itemName, ROLE_LBL, uiRole, setAccounts } from './lib/format.js';
import Catalog from './pages/Catalog.jsx';
import MyRequests from './pages/MyRequests.jsx';
import Ledger from './pages/Ledger.jsx';
import Admin from './pages/Admin.jsx';
import Profile from './pages/Profile.jsx';
import Contact from './pages/Contact.jsx';
import AuthModal from './components/AuthModal.jsx';
import BookingModal from './components/BookingModal.jsx';
import RequestModal from './components/RequestModal.jsx';
import HistoryModal from './components/HistoryModal.jsx';
import ItemForm from './components/ItemForm.jsx';
import ImportModal from './components/ImportModal.jsx';
import { Modal, Btn, Toast, Spinner } from './components/ui.jsx';
import { listenHistory, pushPage } from './lib/history.js';

const VIEWS = ['catalog', 'mine', 'ledger', 'admin', 'contact', 'profile'];
const viewFromHash = () => { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'catalog'; };
const CART_KEY = 'wsa2l_cart';
const readCart = () => { try { const c = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); return Array.isArray(c) ? c.filter((x) => x && x.id && x.qty > 0) : []; } catch { return []; } };

export default function App() {
  const [lang, setLang] = useState(LANG); setLANG(lang);
  const [user, setUser] = useState(null), [ready, setReady] = useState(!getToken());
  const [items, setItems] = useState(null), [meta, setMeta] = useState({ categories: [], gradegroups: [] });
  const [win, setWin] = useState(null), [cart, setCartState] = useState(readCart), [version, setVersion] = useState(0);
  const [view, setViewState] = useState(viewFromHash), [modal, setModal] = useState(null), [toast, setToast] = useState(null);
  const tRef = useRef();
  const [toolDraft, setToolDraft] = useState(null); // opens the contact page on the missing-tool form
  const role = uiRole(user);

  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; }, [lang]);
  // every page is a history entry, so the phone's Back button goes to the previous page (dialogs close first, see lib/history.js)
  const setView = (v) => { if (v !== viewFromHash()) pushPage(v === 'catalog' ? location.pathname : '#' + v); setViewState(v); window.scrollTo(0, 0); };
  useEffect(() => { const sync = () => setViewState(viewFromHash()); addEventListener('hashchange', sync); const off = listenHistory(sync); return () => { removeEventListener('hashchange', sync); off(); }; }, []);
  const setCart = (c) => { setCartState(c); try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* ignore */ } };

  const say = useCallback((m, k = 'ok') => { setToast({ m, k }); clearTimeout(tRef.current); tRef.current = setTimeout(() => setToast(null), 3500); }, []);
  const loadItems = useCallback(() => api('/catalog', { params: { start: win?.start, end: win?.end, all: role === 'admin' ? 1 : undefined } })
    .then((r) => setItems(r.items)).catch((e) => say(e.message, 'warn')), [say, win, role]);
  const loadMeta = useCallback(() => api('/meta').then((m) => { setAccounts(m.accounts); setMeta(m); }).catch(() => {}), []);
  const changed = () => { loadItems(); setVersion((v) => v + 1); };

  useEffect(() => {
    loadMeta();
    if (!getToken()) return;
    api('/auth/me').then((r) => { if (r.token) setToken(r.token); setUser(r.user); }).catch(() => setToken(null)).finally(() => { setReady(true); });
  }, []);
  useEffect(() => { if (ready) loadItems(); }, [ready, user?.id, role, win]);

  const logout = () => { setToken(null); setUser(null); setCart([]); setView('catalog'); say(T('خرجت من حسابك', 'Signed out')); };
  // «اطلب» only puts the item in the request (cart); the request is confirmed from the bar at the bottom.
  const addToCart = (it) => {
    if (cart.some((c) => c.id === it.id)) return setModal({ t: 'book' });
    setCart([...cart, { id: it.id, qty: 1 }]);
    say(T(`اتضافت «${itemName(it)}» لطلبك – كمّل من الشريط تحت أو ضيف حاجة تانية`, `“${itemName(it)}” added to your request`));
  };
  const order = (it) => (user ? addToCart(it) : setModal({ t: 'auth', after: it }));
  const setActive = async (it, on) => {
    try { await api(`/items/${it.id}/${on ? 'reactivate' : 'deactivate'}`, { method: 'PATCH' }); setModal(null); say(on ? T('الأداة رجعت للموقع', 'Item restored') : T('تم حذف الأداة', 'Item deleted')); loadItems(); loadMeta(); }
    catch (e) { say(e.message, 'warn'); }
  };

  const nav = [['catalog', T('الأدوات', 'Items'), LayoutGrid],
    ...(role === 'coord' ? [['ledger', T('حساب الخدمة', 'Ministry account'), Receipt]] : []),
    ...(user ? [['mine', T('طلباتي', 'My requests'), ClipboardList]] : []),
    ...(role === 'admin' ? [['admin', T('لوحة الإدارة', 'Dashboard'), Shield]] : []),
    ...(user ? [['contact', T('اتصل بنا', 'Contact us'), Phone]] : [])]; // the page itself stays Arabic
  const allowed = [...nav.map((n) => n[0]), ...(user ? ['profile'] : [])];
  const current = allowed.includes(view) ? view : 'catalog';

  const handlers = {
    onOrder: order,
    onEdit: (it) => setModal({ t: 'form', it }),
    onDelete: (it) => setModal({ t: 'del', it }),
    onRestore: (it) => setActive(it, true),
    onHistory: (it) => setModal({ t: 'hist', it }),
  };
  const openRequest = (o) => setModal({ t: 'req', o });
  const editRequest = (o) => setModal({ t: 'req', o, edit: true });
  const cartUnits = cart.reduce((s, c) => s + c.qty, 0);
  const Arrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="md:hidden bg-brand-800 text-white sticky top-0 z-40 pt-[env(safe-area-inset-top)]">
        <div className="h-12 px-3 flex items-center gap-2.5">
          <button onClick={() => setView('catalog')} className="flex items-center gap-2 text-start min-w-0 flex-1" aria-label={T('الصفحة الرئيسية', 'Home')}>
            {/* the logo is a circle on a square picture: scale it a little so the round crop never cuts its edge */}
            <span className="w-9 h-9 rounded-full overflow-hidden bg-brand shrink-0 grid place-items-center"><img src="/logo.jpg" alt="" className="w-full h-full object-cover scale-[1.08] block" /></span>
            <span className="text-[17px] font-extrabold leading-[1.7] whitespace-nowrap">{T('خدمة وسائل الإيضاح', 'Teaching Aids Ministry')}</span>
          </button>
          <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={lang === 'ar' ? 'English' : 'عربي'}
            className="h-9 min-w-9 px-2 rounded-full border border-white/25 grid place-items-center text-[13px] font-extrabold hover:bg-white/10">{lang === 'ar' ? 'EN' : 'عربي'}</button>
          {user
            ? <button onClick={() => setView('profile')} aria-label={T('حسابي', 'My profile')} aria-current={current === 'profile' ? 'page' : undefined}
              className={`w-9 h-9 rounded-full grid place-items-center ${current === 'profile' ? 'bg-white text-brand-800' : 'bg-gold text-brand-800'}`}><User size={18} /></button>
            : <button onClick={() => setModal({ t: 'auth' })} className="h-9 rounded-full bg-gold text-brand-800 px-3.5 font-extrabold text-[14px] flex items-center gap-1.5"><LogIn size={16} />{T('دخول', 'Sign in')}</button>}
        </div>
      </header>

      <header className="hidden md:block bg-brand-800 text-white sticky top-0 z-40">
        <div className="max-w-[1240px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button onClick={() => setView('catalog')} className="flex items-center gap-3 text-start">
            <img src="/logo.jpg" alt={T('شعار خدمة وسائل الإيضاح', 'Ministry logo')} className="w-12 h-12 rounded-full bg-white" />
            <span><span className="block text-[12px] opacity-80 leading-tight">{T('كنيسة مار مرقس الرسول بالجيزة', 'St. Mark Church – Giza')}</span>
              <span className="block text-lg font-extrabold leading-tight">{T('خدمة وسائل الإيضاح', 'Teaching Aids Ministry')}</span></span>
          </button>
          {nav.length > 1 && <nav className="flex gap-1 overflow-x-auto order-last w-full md:order-none md:w-auto">
            {nav.map(([k, l, Ic]) => <button key={k} onClick={() => setView(k)} aria-current={current === k ? 'page' : undefined}
              className={`shrink-0 min-h-[44px] rounded-xl px-3 font-bold flex items-center gap-2 ${current === k ? 'bg-white/15 text-white' : 'text-white/80 hover:text-white'}`}><Ic size={19} />{l}</button>)}
          </nav>}
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-white/25 p-0.5" role="group" aria-label="Language">
              <button onClick={() => setLang('en')} className={`px-3 min-h-[40px] rounded-lg font-bold text-[14px] ${lang === 'en' ? 'bg-white text-brand-800' : ''}`}>English</button>
              <button onClick={() => setLang('ar')} className={`px-3 min-h-[40px] rounded-lg font-bold text-[14px] ${lang === 'ar' ? 'bg-white text-brand-800' : ''}`}>عربي</button>
            </div>
            {user ? <>
              <button onClick={() => setView('profile')} title={T('حسابي', 'My profile')} aria-current={current === 'profile' ? 'page' : undefined}
                className={`min-h-[44px] rounded-full border ps-1 pe-3 flex items-center gap-2 text-[14px] text-start hover:bg-white/10 ${current === 'profile' ? 'border-white bg-white/15' : 'border-white/25'}`}>
                <span className="w-9 h-9 rounded-full bg-gold text-brand-800 grid place-items-center"><User size={18} /></span>
                <span><b>{uName(user)}</b><span className="block text-[12px] opacity-80 leading-tight">{L(ROLE_LBL[role])}{role !== 'admin' && user.gradegroup ? ' · ' + minName(user.gradegroup) : ''}</span></span>
              </button>
              <button onClick={logout} className="min-h-[44px] rounded-xl border border-white/25 px-3 font-bold flex items-center gap-2 hover:bg-white/10"><LogOut size={18} />{T('خروج', 'Sign out')}</button>
            </> : <button onClick={() => setModal({ t: 'auth' })} className="min-h-[44px] rounded-xl bg-gold hover:brightness-95 text-brand-800 px-4 font-extrabold flex items-center gap-2"><LogIn size={20} />{T('دخول / حساب جديد', 'Sign in / Register')}</button>}
          </div>
        </div>
      </header>

      <main className={`flex-1 ${user ? (cart.length ? 'pb-36' : 'pb-20') : ''} md:pb-0`}>
        {!ready ? <Spinner />
          : current === 'admin' ? <Admin me={user} items={items} gradegroups={meta.gradegroups} schemaReady={meta.schema_ready} say={say} version={version} onOpen={openRequest}
            onImport={() => setModal({ t: 'import' })} onAdd={() => setModal({ t: 'form' })} onChanged={loadItems} {...handlers} />
          : current === 'ledger' ? <Ledger user={user} say={say} />
          : current === 'mine' ? <MyRequests user={user} say={say} onChanged={loadItems} onOpen={openRequest} onEdit={editRequest} version={version} />
          : current === 'contact' ? <Contact say={say} draft={toolDraft} onDraftUsed={() => setToolDraft(null)} />
          : current === 'profile' ? <Profile user={user} gradegroups={meta.gradegroups} say={say} onSaved={setUser} onLogout={logout} />
          : <Catalog items={items} categories={meta.categories} role={role} cart={cart} win={win} onWindow={setWin} onContact={(q) => { setToolDraft({ name: q || '' }); setView('contact'); }} {...handlers} />}
      </main>

      {user && cart.length > 0 && !modal && <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:sticky md:bottom-0 z-30 px-3 pb-2 md:px-4 md:pb-4 pointer-events-none">
        <button onClick={() => setModal({ t: 'book' })} className="pointer-events-auto fade mx-auto max-w-[640px] w-full rounded-2xl bg-brand-800 text-white shadow-2xl min-h-[52px] md:min-h-[60px] ps-4 pe-2 md:ps-5 flex items-center gap-3 font-extrabold text-base md:text-lg hover:bg-brand-900">
          <ShoppingBag className="shrink-0" /><span className="md:hidden truncate">{T(`${cart.length} في طلبك`, `${cart.length} in request`)}</span><span className="hidden md:inline">{T(`طلبك: ${cart.length} أداة (${cartUnits} قطعة)`, `Your request: ${cart.length} items (${cartUnits} units)`)}</span><span className="ms-auto shrink-0 whitespace-nowrap flex items-center gap-2 rounded-xl bg-gold text-brand-800 min-h-[44px] px-4">{T('كمّل الطلب', 'Continue')}<Arrow /></span>
        </button>
      </div>}

      {user && nav.length > 0 && <nav aria-label={T('التنقل', 'Navigation')} className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-white border-t border-line pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(43,24,16,.06)]">
        <div className="flex h-14">
          {[...nav, ['profile', T('حسابي', 'Me'), User]].map(([k, l, Ic]) => {
            const on = current === k;
            return <button key={k} onClick={() => setView(k)} aria-current={on ? 'page' : undefined}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 ${on ? 'text-brand' : 'text-muted'}`}>
              {on && <span aria-hidden="true" className="absolute top-0 inset-x-5 h-[3px] rounded-b-full bg-brand" />}
              <Ic size={22} strokeWidth={on ? 2.6 : 2} /><span className="text-[11px] font-bold leading-none">{l}</span>
            </button>;
          })}
        </div>
      </nav>}

      <footer className="hidden md:block bg-brand-800 text-white/80"><div className="max-w-[1240px] mx-auto px-4 py-4 text-[14px]">{T('كنيسة مار مرقس الرسول بالجيزة – خدمة وسائل الإيضاح', 'St. Mark the Apostle Church in Giza – Teaching Aids Ministry')}</div></footer>

      {modal?.t === 'auth' && <AuthModal gradegroups={meta.gradegroups} onClose={() => setModal(null)} onDone={(u, how) => {
        setUser(u); setReady(true); say(how === 'reg' ? T('تم إنشاء الحساب', 'Account created') : T(`أهلاً ${uName(u)}`, `Welcome ${uName(u)}`));
        const after = modal.after;
        if (after && !cart.some((c) => c.id === after.id)) setCart([...cart, { id: after.id, qty: 1 }]);
        setModal(null);
      }} />}
      {modal?.t === 'book' && user && <BookingModal cart={cart} setCart={setCart} items={items} user={user} gradegroups={meta.gradegroups}
        onClose={() => setModal(null)} onBooked={changed} onAddMore={() => { setModal(null); setView('catalog'); }}
        onOpenMine={() => { setModal(null); setView('mine'); }} />}
      {modal?.t === 'req' && user && <RequestModal o={modal.o} startEditing={!!modal.edit} me={user} say={say} onClose={() => setModal(null)} onChanged={changed} />}
      {modal?.t === 'hist' && <HistoryModal it={modal.it} onClose={() => setModal(null)} />}
      {modal?.t === 'form' && <ItemForm it={modal.it} categories={meta.categories} onClose={() => setModal(null)} onSaved={(m) => { setModal(null); say(m); loadItems(); loadMeta(); }} />}
      {modal?.t === 'import' && <ImportModal onClose={() => setModal(null)} onDone={() => { loadItems(); loadMeta(); }} />}
      {modal?.t === 'del' && <Modal title={T('حذف أداة', 'Delete item')} onClose={() => setModal(null)}>
        <p className="text-lg mb-5">{T('متأكد إنك عايز تحذف', 'Delete')} <b>{itemName(modal.it)}</b>{T('؟ هتختفي من الموقع وسجلها القديم هيفضل محفوظ، وتقدر ترجّعها من لوحة الإدارة.', '? It disappears from the site, its history is kept, and you can restore it from the dashboard.')}</p>
        <div className="grid grid-cols-2 gap-2">
          <Btn kind="danger" icon={Trash2} onClick={() => setActive(modal.it, false)}>{T('أيوه، احذف', 'Yes, delete')}</Btn>
          <Btn kind="soft" onClick={() => setModal(null)}>{T('لأ، رجوع', 'No, go back')}</Btn>
        </div>
      </Modal>}
      <Toast toast={toast} />
    </div>
  );
}
