import { useState } from 'react';
import { Package, Banknote, Wallet, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { calc, report, rs, r2 } from '../../../shared/calc.js';
import { useShop, money, Field, useCancel } from '../ui.jsx';
import { Bars, Donut, HBars, dayName } from '../charts.jsx';
import { lastDays } from './Home.jsx';

function csv(data) {
  const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v) && isNaN(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = data.entries.map(e => [e.day, e.type, data.customers[e.cid]?.name || data.suppliers[e.sid]?.name || e.cat || 'Walk-in', e.total ?? e.amount, e.paid ?? '', e.void ? 'yes' : ''].map(cell).join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['Date,Type,Party or category,Total,Paid,Cancelled\n' + rows.join('\n')], { type: 'text/csv' }));
  a.download = 'khata-records.csv'; a.click();
}

export default function Reports() {
  const { data, send, say, ask } = useShop();
  const cancel = useCancel();
  const [range, setRange] = useState(30);
  const [x, setX] = useState({ cat: '', amount: '' });
  const monthly = range === 365, [y, m] = data.today.split('-').map(Number);
  const keys = monthly ? Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 12 + i, 1)).toISOString().slice(0, 7)) : lastDays(data.today, range);
  const r = report(data, keys, monthly), c = calc(data), sum = o => r2(Object.values(o).reduce((a, b) => a + b, 0));
  const owes = Object.fromEntries(Object.entries(c.cdue).map(([i, v]) => [data.customers[i].name + ' ' + data.customers[i].phone, v]));
  const stat = (l, v, ic, col) => <div className="card" style={{ '--c': col }}><span className="ic" aria-hidden="true">{ic}</span><span className="mute">{l}</span><b>{rs(v)}</b></div>;
  const expenses = data.entries.filter(e => e.type === 'expense' && !e.void).reverse().slice(0, 10);
  const addExpense = () => {
    if (!x.cat.trim() || !(Number(x.amount) > 0)) return say('Write what it was for and the amount.');
    ask('Confirm expense', [['For', x.cat], ['Amount', rs(Number(x.amount)), 'big']], async () => { if (await send('/expenses', x, 'Expense saved.')) setX({ cat: '', amount: '' }); });
  };
  const restore = async file => {
    try { await send('/restore', { backup: JSON.parse(await file.text()) }, 'Backup restored.'); }
    catch { say('This is not a khata backup file.'); }
  };
  return <>
    <div className="range">{[7, 30, 365].map(v => <button key={v} className={v === range ? 'p' : ''} onClick={() => setRange(v)}>{v === 365 ? '12 months' : v + ' days'}</button>)}</div>
    <div className={'profit' + (r.net < 0 ? ' loss' : '')}><small>{r.net < 0 ? 'Net loss' : 'Net profit'} in {monthly ? 'the last 12 months' : `the last ${range} days`}</small><b>{rs(Math.abs(r.net))}</b><span className="pill">Sales {rs(r.total)}</span></div>
    <div className="stats">{stat('Cost of goods sold', r.cogs, <Package size={18} />, 'var(--s1)')}{stat('Other spending', r.other, <Wallet size={18} />, 'var(--sun)')}{stat('Net cash in or out', r.cash, <Banknote size={18} />, 'var(--s2)')}{stat('To receive', sum(c.cdue), <ArrowDownLeft size={18} />, 'var(--sun)')}{stat('To pay', sum(c.sdue), <ArrowUpRight size={18} />, 'var(--bad)')}</div>
    <div className="duo">
    <div className="card"><h2>Sales</h2><Bars key={'s' + range} keys={keys} values={r.sales} /></div>
    <div className="card"><h2>Profit (up) and loss (down)</h2><Bars key={'p' + range} keys={keys} values={r.profit} signed /></div>
    <div className="card"><h2>Where your sales went</h2><Donut parts={[['Cost of goods', r.cogs, 'var(--s1)'], ['Profit before spending', Math.max(0, r.total - r.cogs), 'var(--s2)']]} centre={r.total ? Math.round((r.total - r.cogs) / r.total * 100) + '%' : ''} /></div>
    <div className="card"><h2>Top products by sales</h2><HBars values={r.top} /></div>
    <div className="card"><h2>Who owes the most</h2><HBars values={owes} /></div>
    {!!r.other && <div className="card"><h2>Other spending</h2><HBars values={r.spend} /></div>}
    </div>
    <div className="card"><h2>Add expense</h2>
      <div className="row"><Field label="What for" list="xlist" placeholder="Rent, electricity..." value={x.cat} onChange={cat => setX({ ...x, cat })} /><Field label="Amount (Rs)" {...money} value={x.amount} onChange={amount => setX({ ...x, amount })} /><button className="p" onClick={addExpense}>Save expense</button></div>
      <datalist id="xlist">{['Rent', 'Electricity', 'Salary', 'Transport', 'Other'].map(v => <option key={v} value={v} />)}</datalist>
      {!!expenses.length && <details><summary>Past expenses</summary><table><tbody>{expenses.map(e => <tr key={e.id}><td>{dayName(e.day)}</td><td>{e.cat}</td><td className="n">{rs(e.amount)}</td><td className="n"><button onClick={() => cancel(e, 'expense')}>Remove</button></td></tr>)}</tbody></table></details>}
    </div>
    <div className="card">
      <button onClick={() => csv(data)}>Download records (CSV)</button> <a className="btn" href="/api/backup" download>Download full backup</a>
      {!data.entries.length && !Object.keys(data.products).length && <label>Bring in your old khata: choose a backup file<input type="file" accept=".json,application/json" onChange={e => e.target.files[0] && restore(e.target.files[0])} /></label>}
    </div>
  </>;
}
