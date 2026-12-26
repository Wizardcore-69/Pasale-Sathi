import { useState } from 'react';
import { calc, settle, live, rs, r2, norm } from '../../../shared/calc.js';
import { useShop, money, Field, Avatar, Receipt, Payments, SearchList } from '../ui.jsx';

const blank = () => ({ name: '', qty: '', unit: '', size: '', amt: '' });

function Buy({ sid }) {
  const { data, send, say, ask } = useShop();
  const [items, setItems] = useState([blank()]);
  const [total, setTotal] = useState('');
  const [paid, setPaid] = useState('');
  const products = Object.values(data.products);
  const find = name => products.find(p => norm(p.name) === norm(name));
  const unitOf = it => { const p = find(it.name); return it.unit || (p?.unit === 'kg' ? (p.sack ? 'sack' : 'kg') : p?.carton ? 'carton' : 'pcs'); };
  const sizeOf = it => it.size || (unitOf(it) === 'carton' ? find(it.name)?.carton : find(it.name)?.sack) || '';
  const set = (i, patch) => setItems(items.map((x, j) => j === i ? { ...x, ...patch } : x));
  const many = items.length > 1;
  const save = () => {
    if (!items.every(x => x.name.trim() && Number(x.qty) > 0)) return say('Write a name and quantity for every item.');
    if (many && !items.every(x => Number(x.amt) > 0)) return say('Write the amount for every item.');
    const sum = r2(items.reduce((a, x) => a + Number(x.amt), 0));
    if (!(Number(total) > 0)) return say('Write the total bill.');
    if (many && Math.abs(sum - Number(total)) >= 0.01) return say(`Item amounts add up to ${rs(sum)}. Make the total bill match.`);
    if (Number(paid) > Number(total)) return say('Paid amount cannot be more than the total bill.');
    ask('Confirm purchase', [['Supplier', data.suppliers[sid].name],
      ...items.map((x, i) => [`${i + 1}. ${x.name}`, `${x.qty} ${unitOf(x)}${find(x.name) ? '' : ' (not in stock)'}`]),
      ['Total bill', rs(Number(total)), 'big'], ['Paid now', rs(Number(paid))], ['You will owe', rs(total - paid), 'big']], async () => {
        if (await send('/purchases', { sid, total, paid, items: items.map(x => ({ ...x, unit: unitOf(x), size: sizeOf(x) })) }, 'Purchase saved.')) { setItems([blank()]); setTotal(''); setPaid(''); }
      });
  };
  return <div className="in">
    <p className="step">Items</p>
    {items.map((it, i) => <div key={i}>
      <div className="item">
        <input list="plist" placeholder="Item name" aria-label="Item name" value={it.name} onChange={e => set(i, { name: e.target.value })} />
        <input {...money} placeholder="Qty" aria-label="Quantity" value={it.qty} onChange={e => set(i, { qty: e.target.value })} />
        <select aria-label="Unit" value={unitOf(it)} onChange={e => set(i, { unit: e.target.value, size: '' })}>{[['pcs', 'pcs'], ['carton', 'carton'], ['kg', 'kg'], ['g', 'gram'], ['sack', 'bora']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        <button aria-label="Remove item" disabled={!many} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>
      </div>
      {many && <Field label="Amount for this item (Rs)" {...money} value={it.amt} onChange={amt => set(i, { amt })} />}
      {['sack', 'carton'].includes(unitOf(it)) && <Field label={unitOf(it) === 'carton' ? 'Pieces in one carton' : 'Kg in one bora'} {...money} value={sizeOf(it)} onChange={size => set(i, { size })} />}
    </div>)}
    <datalist id="plist">{products.map(p => <option key={p.name} value={p.name} />)}</datalist>
    <button onClick={() => setItems([...items, blank()])}>＋ Add another item</button>
    <div className="row" style={{ marginTop: 10 }}><Field label="Total bill (Rs)" {...money} value={total} onChange={setTotal} /><Field label="Paid now (Rs)" {...money} placeholder="0" value={paid} onChange={setPaid} /></div>
    <p><button className="p wide" onClick={save}>Save purchase</button></p>
  </div>;
}

export default function Suppliers() {
  const { data, nav, go, ask, send, say } = useShop();
  const [f, setF] = useState({ name: '', phone: '', amount: '' });
  const [mode, setMode] = useState('buy');
  const c = calc(data), x = data.suppliers[nav.id];
  if (!x) return <>
    <div className="card"><h2>＋ Add supplier</h2>
      <div className="row"><Field label="Supplier or business name" value={f.name} onChange={name => setF({ ...f, name })} /><Field label="Phone number" inputMode="tel" value={f.phone} onChange={phone => setF({ ...f, phone })} /></div>
      <p><button className="p wide" onClick={async () => { if (!f.name.trim()) return say('Write the supplier or business name.'); const out = await send('/suppliers', { name: f.name, phone: f.phone }, 'Supplier saved.'); if (out) go('Suppliers', { id: out.id }); }}>Add supplier</button></p>
    </div>
    <div className="card"><h2>You have to pay: <span className="bad">{rs(Object.values(c.sdue).reduce((a, b) => a + b, 0))}</span></h2>
      <SearchList people={data.suppliers} dues={c.sdue} onPick={id => go('Suppliers', { id })} placeholder="Search supplier by name or phone" empty="No suppliers yet." /></div>
  </>;

  const owe = c.sdue[nav.id], left = settle(data), buys = data.entries.filter(e => e.type === 'purchase' && e.sid === nav.id).reverse();
  const pay = () => {
    const a = Number(f.amount);
    if (!(a > 0)) return say('Write the amount.');
    if (a > owe + 0.001) return say(`You owe only ${rs(owe)}.`);
    ask('Confirm payment to supplier', [['Supplier', x.name], ['Paying', rs(a), 'big'], ['Left after this', rs(owe - a)]], async () => { if (await send('/supplier-payments', { sid: nav.id, amount: a }, 'Payment saved.')) setF({ ...f, amount: '' }); });
  };
  return <>
    <p><button onClick={() => go('Suppliers')}>← All suppliers</button></p>
    <div className="card">
      <div className="party"><Avatar name={x.name} /><span><b>{x.name}</b><small>{x.phone || 'No phone'}</small></span><b className={owe > 0.001 ? 'bad' : 'good'}>{owe > 0.001 ? rs(owe) : 'Cleared'}</b></div>
      <div className="pay" style={{ marginTop: 10 }}><button className={mode === 'buy' ? 'on' : ''} onClick={() => setMode('buy')}>🛒 Buy</button><button className={mode === 'pay' ? 'on' : ''} disabled={owe <= 0.001} onClick={() => setMode('pay')}>💵 Pay supplier</button></div>
      {mode === 'buy' && <Buy sid={nav.id} />}
      {mode === 'pay' && owe > 0.001 && <div className="row in" style={{ marginTop: 10 }}><Field label="Amount you are paying (Rs)" {...money} value={f.amount} onChange={amount => setF({ ...f, amount })} /><button className="p" onClick={pay}>Pay</button></div>}
    </div>
    <Payments title="Payments made" list={live(data).filter(e => e.type === 'suppay' && e.sid === nav.id).reverse()} />
    <h2>Purchase bills ({buys.length})</h2>
    {buys.map(e => <Receipt key={e.id} e={e} left={left} />)}
  </>;
}
