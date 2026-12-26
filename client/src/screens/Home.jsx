import { calc, live, rs, fmtQ } from '../../../shared/calc.js';
import { useShop, PartyRow } from '../ui.jsx';
import { Plus } from 'lucide-react';
import { Bars, Donut } from '../charts.jsx';

export const lastDays = (today, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(today) - (n - 1 - i) * 864e5).toISOString().slice(0, 10));
const sum = a => a.reduce((x, y) => x + y, 0);

export default function Home() {
  const { data, go } = useShop();
  const c = calc(data), all = live(data), today = all.filter(e => e.day === data.today), bills = all.filter(e => e.type === 'bill');
  const sales = sum(today.filter(e => e.type === 'bill').map(e => e.total));
  const got = sum(today.map(e => e.type === 'bill' ? e.paid : e.type === 'pay' ? e.amount : 0));
  const due = sum(Object.values(c.cdue)), sold = sum(bills.map(e => e.total));
  const week = lastDays(data.today, 7);
  const owe = Object.entries(data.customers).filter(([i]) => c.cdue[i] > 0.001).sort((a, b) => c.cdue[b[0]] - c.cdue[a[0]]).slice(0, 5);
  const low = Object.entries(data.products).filter(([i]) => c.stock[i] <= 5);
  const stat = (l, v, tab, cls = '') => <button className="card" style={{ textAlign: 'left' }} onClick={() => go(tab)}><span className="mute">{l}</span><b className={cls}>{rs(v)}</b></button>;
  return <>
    <p className="mb-4"><button className="p h-14 w-full text-base lg:w-64" onClick={() => go('Bill')}><Plus size={20} />New bill</button></p>
    <div className="stats">{stat("Today's sales", sales, 'Reports')}{stat('Money received today', got, 'Reports', 'good')}{stat('To receive', due, 'Dues', 'bad')}{stat('To pay', sum(Object.values(c.sdue)), 'Suppliers', 'bad')}</div>
    <div className="duo">
    <div className="card"><h2>Sales this week</h2><Bars keys={week} values={week.map(k => sum(bills.filter(e => e.day === k).map(e => e.total)))} /></div>
    <div className="card"><h2>Collected and still due</h2><Donut parts={[['Collected', Math.max(0, sold - due), 'var(--s2)'], ['Still due', Math.min(due, sold), 'var(--bad)']]} /></div>
    <div className="card"><h2>Collect these dues</h2>{owe.map(([i, x]) => <PartyRow key={i} x={x} due={c.cdue[i]} onClick={() => go('Dues', { id: i })} />)}{!owe.length && <p className="mute">No pending dues.</p>}</div>
    <div className="card"><h2>Low stock</h2>{low.length ? low.map(([i, p]) => <span key={i} className="chip bad" style={{ marginRight: 6 }}>{p.name}: {fmtQ(c.stock[i], p.unit === 'kg')} left</span>) : <p className="mute">Nothing is running low.</p>}</div>
    </div>
  </>;
}
