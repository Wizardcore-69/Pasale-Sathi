import { useCallback, useEffect, useRef, useState } from 'react';
import { Ctx, Modal, Field } from './ui.jsx';
import { House, ReceiptText, NotebookTabs, Truck, Package, ChartColumn, Store, LogOut } from 'lucide-react';
import Home from './screens/Home.jsx';
import Bill from './screens/Bill.jsx';
import Dues from './screens/Dues.jsx';
import Suppliers from './screens/Suppliers.jsx';
import Stock from './screens/Stock.jsx';
import Reports from './screens/Reports.jsx';

const TABS = { Home: [House, Home], Bill: [ReceiptText, Bill], Dues: [NotebookTabs, Dues], Suppliers: [Truck, Suppliers], Stock: [Package, Stock], Reports: [ChartColumn, Reports] };
const requestId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export default function App() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState(null); // set when logged out
  const [nav, setNav] = useState({ tab: 'Home' });
  const [msg, setMsg] = useState('');
  const [modal, setModal] = useState(null);
  const [cart, setCart] = useState([]);
  const timer = useRef(), busy = useRef(false), ids = useRef({});

  const say = useCallback(t => { setMsg(t); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(''), 4500); }, []);

  const request = useCallback(async (path, body) => {
    const r = await fetch('/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const out = await r.json();
    if (!r.ok) throw Object.assign(new Error(out.error), { status: r.status });
    return out;
  }, []);

  const refresh = useCallback(async () => {
    try { setData(await request('/state')); setStatus(null); }
    catch (e) {
      if (e.status === 401) { setData(null); setCart([]); setModal(null); setStatus(await request('/status')); }
      else say('Cannot reach the server. Check your connection.');
    }
  }, [request, say]);

  // other phones' changes show up within a few seconds
  useEffect(() => {
    refresh();
    const t = setInterval(() => !document.hidden && refresh(), 8000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(t); window.removeEventListener('focus', refresh); };
  }, [refresh]);

  /* send a change. The same action keeps the same requestId until it succeeds, so a retry is not saved twice. */
  const send = async (path, body = {}, done) => {
    if (busy.current) return false;
    busy.current = true;
    const key = path + JSON.stringify(body);
    ids.current[key] ??= requestId();
    try {
      const out = await request(path, { ...body, requestId: ids.current[key] });
      delete ids.current[key];
      if (out.state) setData(out.state);
      if (done) say(done);
      return out;
    } catch (e) {
      say(e.status ? e.message : 'Not saved. Check your connection and try again.');
      if (e.status === 401) refresh();
      return false;
    } finally { busy.current = false; }
  };
  const ask = (title, rows, yes) => setModal(
    <Modal title={title} onClose={() => setModal(null)} onYes={() => { setModal(null); yes(); }} yes="✓ Confirm">
      {rows.map(([a, b, c = '']) => <div key={a} className={'rl ' + c}><span>{a}</span><span>{b}</span></div>)}
    </Modal>);

  const go = (tab, extra) => { setNav({ tab, ...extra }); window.scrollTo(0, 0); };
  if (!data) return <>{status ? <Login status={status} send={send} refresh={refresh} /> : <p className="auth mute">Opening your khata…</p>}{msg && <Toast msg={msg} />}</>;

  const [, Screen] = TABS[nav.tab];
  return (
    <Ctx.Provider value={{ data, send, say, ask, setModal, cart, setCart, nav, go }}>
      <div className="shell">
        <header className="topbar">
          <span className="logo lg:hidden" aria-hidden="true"><Store size={20} /></span>
          <div className="min-w-0 flex-1"><h1 className="truncate">{nav.tab === 'Home' ? data.shop.name : nav.tab}</h1><p className="text-xs text-mute">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
          <button aria-label="Log out" onClick={async () => { await send('/logout'); refresh(); }}><LogOut size={16} /><span className="max-sm:hidden">Log out</span></button>
        </header>
        <main className="page in" key={nav.tab + (nav.id || '')}><Screen /></main>
      </div>
      <nav className="navbar">
        <div className="brand"><span className="logo" aria-hidden="true"><Store size={20} /></span><span className="truncate">{data.shop.name}</span></div>
        {Object.entries(TABS).map(([t, [Icon]]) => <button key={t} className={t === nav.tab ? 'on' : ''} aria-current={t === nav.tab ? 'page' : undefined} onClick={() => go(t)}><Icon size={20} aria-hidden="true" />{t}</button>)}
      </nav>
      {modal}
      {msg && <Toast msg={msg} />}
    </Ctx.Provider>
  );
}
const Toast = ({ msg }) => <div className="toast" role="status">{msg}</div>;

function Login({ status, send, refresh }) {
  const [f, setF] = useState({ name: '', pin: '', code: '' });
  const set = k => v => setF({ ...f, [k]: v });
  const submit = async e => { e.preventDefault(); if (await send(status.hasShop ? '/login' : '/setup', f)) refresh(); };
  return (
    <div className="auth">
      <form className="card in" onSubmit={submit}>
        <span className="logo mb-4" aria-hidden="true"><Store size={20} /></span>
        <h1>Pasal Khata</h1><p className="mute mb-5">Bills, udhaar and stock in one place</p>
        <h2>{status.hasShop ? 'Log in to your pasal' : 'Set up your pasal'}</h2>
        <Field label="Pasal name" value={f.name} onChange={set('name')} required />
        <Field label="PIN or password (6 or more)" type="password" value={f.pin} onChange={set('pin')} required minLength={6} />
        {status.needsCode && <Field label="Setup code (from whoever installed this)" value={f.code} onChange={set('code')} required />}
        <p><button className="p">{status.hasShop ? 'Log in' : 'Create my khata'}</button></p>
      </form>
    </div>
  );
}
