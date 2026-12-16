import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutGrid, ClipboardList, Receipt, Shield, Trash2, ShoppingBag, ArrowLeft, ArrowRight } from 'lucide-react';
import { LANG, setLANG, T } from './lib/i18n.js';
import { api, getToken, setToken } from './lib/api.js';
import { uName, itemName, uiRole, setAccounts } from './lib/format.js';
import Navbar from './components/Navbar.jsx';
import Catalog from './pages/Catalog.jsx';
import MyRequests from './pages/MyRequests.jsx';
import Ledger from './pages/Ledger.jsx';
import Admin from './pages/Admin.jsx';
import Profile from './pages/Profile.jsx';
import AuthModal from './components/AuthModal.jsx';
import BookingModal from './components/BookingModal.jsx';
import RequestModal from './components/RequestModal.jsx';
import HistoryModal from './components/HistoryModal.jsx';
import ItemForm from './components/ItemForm.jsx';
import ImportModal from './components/ImportModal.jsx';
import { Modal, Btn, Toast, Spinner } from './components/ui.jsx';

const VIEWS = ['catalog', 'mine', 'ledger', 'admin', 'profile'];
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
  const role = uiRole(user);

  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; }, [lang]);
  const setView = (v) => { setViewState(v); history.replaceState(null, '', v === 'catalog' ? location.pathname : '#' + v); window.scrollTo(0, 0); };
  useEffect(() => { const f = () => setViewState(viewFromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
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
  const addToCart = (it) => { if (!cart.some((c) => c.id === it.id)) setCart([...cart, { id: it.id, qty: 1 }]); setModal({ t: 'book' }); };
  const order = (it) => (user ? addToCart(it) : setModal({ t: 'auth', after: it }));
  const setActive = async (it, on) => {
    try { await api(`/items/${it.id}/${on ? 'reactivate' : 'deactivate'}`, { method: 'PATCH' }); setModal(null); say(on ? T('الأداة رجعت للموقع', 'Item restored') : T('تم حذف الأداة', 'Item deleted')); loadItems(); loadMeta(); }
    catch (e) { say(e.message, 'warn'); }
  };

  const nav = [['catalog', T('الأدوات', 'Items'), LayoutGrid],
    ...(role === 'coord' ? [['ledger', T('حساب الخدمة', 'Ministry account'), Receipt]] : []),
    ...(user ? [['mine', T('طلباتي', 'My requests'), ClipboardList]] : []),
    ...(role === 'admin' ? [['admin', T('لوحة الإدارة', 'Dashboard'), Shield]] : [])];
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
  const cartUnits = cart.reduce((s, c) => s + c.qty, 0);
  const Arrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        lang={lang}
        setLang={setLang}
        user={user}
        role={role}
        nav={nav}
        current={current}
        setView={setView}
        onAuth={() => setModal({ t: 'auth' })}
        onLogout={logout}
      />

      <main className="flex-1">
        {!ready ? <Spinner />
          : current === 'admin' ? <Admin me={user} items={items} gradegroups={meta.gradegroups} schemaReady={meta.schema_ready} say={say} version={version} onOpen={openRequest}
            onImport={() => setModal({ t: 'import' })} onAdd={() => setModal({ t: 'form' })} onChanged={loadItems} {...handlers} />
          : current === 'ledger' ? <Ledger user={user} say={say} />
          : current === 'mine' ? <MyRequests user={user} say={say} onChanged={loadItems} onOpen={openRequest} version={version} />
          : current === 'profile' ? <Profile user={user} gradegroups={meta.gradegroups} say={say} onSaved={setUser} />
          : <Catalog items={items} categories={meta.categories} role={role} cart={cart} win={win} onWindow={setWin} {...handlers} />}
      </main>

      {user && cart.length > 0 && !modal && <div className="sticky bottom-0 z-30 px-4 pb-4 pointer-events-none">
        <button onClick={() => setModal({ t: 'book' })} className="pointer-events-auto fade mx-auto max-w-[640px] w-full rounded-2xl bg-brand text-white shadow-2xl min-h-[60px] px-5 flex items-center gap-3 font-extrabold text-lg hover:bg-brand-700">
          <ShoppingBag />{T(`طلبك: ${cart.length} أداة (${cartUnits} قطعة)`, `Your request: ${cart.length} items (${cartUnits} units)`)}<span className="ms-auto flex items-center gap-2">{T('كمّل الطلب', 'Continue')}<Arrow /></span>
        </button>
      </div>}

      <footer className="bg-brand-800 text-white/80"><div className="max-w-[1240px] mx-auto px-4 py-4 text-[14px]">{T('كنيسة مار مرقس الرسول بالجيزة – خدمة وسائل الإيضاح', 'St. Mark the Apostle Church in Giza – Teaching Aids Ministry')}</div></footer>

      {modal?.t === 'auth' && <AuthModal gradegroups={meta.gradegroups} onClose={() => setModal(null)} onDone={(u, how) => {
        setUser(u); setReady(true); say(how === 'reg' ? T('تم إنشاء الحساب', 'Account created') : T(`أهلاً ${uName(u)}`, `Welcome ${uName(u)}`));
        const after = modal.after;
        if (after) { if (!cart.some((c) => c.id === after.id)) setCart([...cart, { id: after.id, qty: 1 }]); setModal({ t: 'book' }); } else setModal(null);
      }} />}
      {modal?.t === 'book' && user && <BookingModal cart={cart} setCart={setCart} items={items} user={user} gradegroups={meta.gradegroups}
        onClose={() => setModal(null)} onBooked={changed} onAddMore={() => { setModal(null); setView('catalog'); }}
        onOpenMine={() => { setModal(null); setView('mine'); }} />}
      {modal?.t === 'req' && user && <RequestModal o={modal.o} me={user} say={say} onClose={() => setModal(null)} onChanged={changed} />}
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
