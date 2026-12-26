import { useState } from 'react';
import { calc, settle, live, rs } from '../../../shared/calc.js';
import { useShop, money, Field, Avatar, Receipt, Payments, SearchList } from '../ui.jsx';

export default function Dues() {
  const { data, nav, go, ask, send, say } = useShop();
  const [amount, setAmount] = useState('');
  const c = calc(data), x = data.customers[nav.id];
  if (!x) return <div className="card"><h2>To receive: <span className="bad">{rs(Object.values(c.cdue).reduce((a, b) => a + b, 0))}</span></h2>
    <SearchList people={data.customers} dues={c.cdue} onPick={id => go('Dues', { id })} placeholder="Search customer by name or phone" empty="Customers appear here after you make a bill with their name." /></div>;

  const due = c.cdue[nav.id], left = settle(data), bills = data.entries.filter(e => e.type === 'bill' && e.cid === nav.id).reverse();
  const pay = () => {
    const a = Number(amount);
    if (!(a > 0)) return say('Write the amount.');
    if (a > due + 0.001) return say(`They owe only ${rs(due)}.`);
    ask('Confirm payment received', [['Customer', x.name], ['Receiving', rs(a), 'big good'], ['Left after this', rs(due - a)]], async () => { if (await send('/payments', { cid: nav.id, amount: a }, 'Payment saved.')) setAmount(''); });
  };
  return <>
    <p><button onClick={() => go('Dues')}>← All customers</button></p>
    <div className="card">
      <div className="party"><Avatar name={x.name} /><span><b>{x.name}</b><small>{x.phone || 'No phone'}</small></span><b className={due > 0.001 ? 'bad' : 'good'}>{due > 0.001 ? rs(due) : 'Cleared'}</b></div>
      {due > 0.001 && <div className="row" style={{ marginTop: 10 }}><Field label="Payment received (Rs)" {...money} value={amount} onChange={setAmount} /><button className="p" onClick={pay}>Receive payment</button></div>}
      {!!x.opening && <p className="mute">Includes an old balance of {rs(x.opening)} from before.</p>}
    </div>
    <Payments title="Payments received" list={live(data).filter(e => e.type === 'pay' && e.cid === nav.id).reverse()} />
    <h2>All bills ({bills.length})</h2>
    {bills.map(e => <Receipt key={e.id} e={e} left={left} />)}
  </>;
}
