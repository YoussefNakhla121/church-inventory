import { useEffect, useState } from 'react';
import { XCircle, Pencil } from 'lucide-react';
import { T } from '../lib/i18n.js';
import { api } from '../lib/api.js';
import { uiRole } from '../lib/format.js';
import OrderCard from '../components/OrderCard.jsx';
import { Btn, Modal, Spinner, ErrorText } from '../components/ui.jsx';

export default function MyRequests({ user, say, onChanged, onOpen, onEdit, version }) {
  const [list, setList] = useState(null), [err, setErr] = useState(''), [f, setF] = useState('open');
  const [confirmCancel, setConfirmCancel] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api('/my-requests').then((r) => setList(r.requests)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [version]);
  const cancel = async () => {
    if (!confirmCancel) return;
    setBusy(true);
    try {
      await api(`/requests/${confirmCancel.id}/cancel`, { method: 'PATCH' });
      say(T('اتلغى الطلب ورجعت الأدوات للمتاح', 'Request cancelled'));
      setConfirmCancel(null);
      load();
      onChanged();
    } catch (e) { say(e.message, 'warn'); }
    setBusy(false);
  };
  const open = (o) => ['approved', 'prepared'].includes(o.status);
  const shown = (list || []).filter((o) => (f === 'open' ? open(o) : !open(o)));
  const price = uiRole(user) !== 'servant';
  return (
    <section className="max-w-[900px] mx-auto px-4 py-6">
      <h2 className="text-2xl font-extrabold mb-4">{T('طلباتي', 'My requests')}</h2>
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {[['open', T('الجارية', 'Current')], ['done', T('القديمة والملغية', 'Past & cancelled')]].map(([k, l]) =>
          <button key={k} onClick={() => setF(k)} className={`shrink-0 min-h-[44px] rounded-full px-4 font-bold border-2 ${f === k ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line'}`}>{l}</button>)}
      </div>
      <ErrorText>{err}</ErrorText>
      {!list && !err ? <Spinner /> : shown.length ? shown.map((o) =>
        <OrderCard key={o.id} o={o} showPrice={price} onOpen={onOpen}>
          {o.status === 'approved' && new Date(o.end) > new Date() && <Btn kind="gold" icon={Pencil} onClick={() => onEdit(o)}>{T('تعديل الطلب', 'Edit request')}</Btn>}
          {o.status === 'approved' && <Btn kind="ghost" icon={XCircle} className="!text-bad" onClick={() => setConfirmCancel(o)}>{T('إلغاء الطلب', 'Cancel request')}</Btn>}
        </OrderCard>)
        : list && <p className="text-muted text-center py-10">{f === 'open' ? T('مفيش طلبات جارية.', 'No current requests.') : T('مفيش طلبات قديمة.', 'No past requests.')}</p>}
      {confirmCancel && <Modal title={T('تأكيد إلغاء الطلب', 'Confirm cancellation')} onClose={() => !busy && setConfirmCancel(null)}>
        <p className="text-lg mb-5">{T('متأكد إنك عايز تلغي الطلب ده؟ الأدوات هترجع للمتاح لغيرك.', 'Are you sure you want to cancel this request? The items will be released for others.')}</p>
        <div className="grid grid-cols-2 gap-2">
          <Btn kind="danger" icon={XCircle} disabled={busy} onClick={cancel}>{busy ? T('لحظة…', 'One moment…') : T('أيوه، الغي الطلب', 'Yes, cancel')}</Btn>
          <Btn kind="soft" disabled={busy} onClick={() => setConfirmCancel(null)}>{T('لأ، رجوع', 'No, keep it')}</Btn>
        </div>
      </Modal>}
    </section>
  );
}
