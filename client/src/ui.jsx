import { createContext, useContext, useState } from 'react';
import { rs, norm, amt, qtyText, settle, r2 } from '../../shared/calc.js';

export const Ctx = createContext();
export const useShop = () => useContext(Ctx);
export const money = { type: 'number', min: 0, step: 'any', inputMode: 'decimal' };

export function Field({ label, value, onChange, ...rest }) {
  return <label>{label}<input value={value} onChange={e => onChange(e.target.value)} {...rest} /></label>;
}
// saves when you leave the box, so clearing it to retype does not remove the line
export const NumberBox = ({ value, onSave, label }) => <input {...money} key={value} defaultValue={value} aria-label={label} onBlur={e => e.target.value !== '' && Number(e.target.value) !== value ? onSave(Number(e.target.value)) : (e.target.value = value)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} />;
export function Select({ label, value, onChange, options }) {
  return <label>{label}<select value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
}
export function Modal({ title, children, onClose, onYes, yes }) {
  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <form role="dialog" aria-modal="true" aria-label={title} className="sheet"
        onSubmit={e => { e.preventDefault(); onYes(); }}>
        <h2>{title}</h2>{children}
        <p className="row"><button type="button" onClick={onClose}>Go back</button><button className="p" autoFocus>{yes}</button></p>
      </form>
    </div>
  );
}
export const Avatar = ({ name }) => <span className="av" aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() || '?'}</span>;

export const art = p => {
  const n = p.name.toLowerCase();
  return [[/chiura|cheura|rice|chamal|bhuja/, '🍚'], [/oil|tel\b/, '🛢️'], [/sabun|soap|surf/, '🧼'], [/noodle|chau|chow/, '🍜'], [/cop[uy]|book|pen/, '📓'], [/sugar|chini|salt|nun\b/, '🧂'], [/tea|chiya|coffee/, '🍵'], [/milk|dudh/, '🥛'], [/biscuit|cookie/, '🍪'], [/dal\b|lentil|chana|beans?/, '🫘'], [/flour|atta|pitho/, '🌾'], [/egg|anda/, '🥚'], [/nail|kil/, '🔩'], [/water|coke|juice|drink/, '🥤']]
    .find(([r]) => r.test(n))?.[1] || (p.unit === 'kg' ? '⚖️' : '📦');
};
export const PartyRow = ({ x, due, onClick }) => (
  <button className="party" onClick={onClick}><Avatar name={x.name} /><span><b>{x.name}</b><small>{x.phone || 'No phone'}</small></span><b className={due > 0.001 ? 'bad' : 'good'}>{due > 0.001 ? rs(due) : 'Cleared'}</b></button>
);
export const matches = (x, t) => norm(x.name).includes(norm(t)) || x.phone.includes(t.trim());
export function SearchList({ people, dues, onPick, placeholder, empty }) {
  const [q, setQ] = useState('');
  const list = Object.entries(people).filter(([, x]) => matches(x, q)).sort((a, b) => dues[b[0]] - dues[a[0]]);
  return <>
    <input type="search" placeholder={placeholder} aria-label={placeholder} value={q} onChange={e => setQ(e.target.value)} />
    {list.map(([i, x]) => <PartyRow key={i} x={x} due={dues[i]} onClick={() => onPick(i)} />)}
    {!list.length && <p className="mute">{empty}</p>}
  </>;
}

const when = e => e.day + ', ' + new Date(e.at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu' });
export { when };
export function useCancel() {
  const { ask, send } = useShop();
  return (e, label) => ask(`Cancel this ${label}?`, [['Date', e.day], ['Amount', rs(e.total ?? e.amount), 'big']], () => send(`/entries/${e.id}/void`, {}, 'Cancelled. Stock and dues updated.'));
}

export function Receipt({ e, left }) {
  const { data, say } = useShop();
  const cancel = useCancel();
  left ??= settle(data);
  const buy = e.type === 'purchase', p = buy ? data.suppliers[e.sid] : data.customers[e.cid];
  const due = e.void ? 0 : (left[e.id] ?? r2(e.total - e.paid)), later = r2(e.total - e.paid - due);
  const stamp = e.void ? ['CANCELLED', 'mute'] : due <= 0 ? ['PAID', 'good'] : [due < e.total ? 'PART DUE' : 'DUE', 'bad'];
  const items = e.items || [{ pid: e.pid, name: data.products[e.pid]?.name || 'Item', qty: e.qty }];
  const rate = x => x.pack ? `${rs(x.pack.price)}/${x.pack.name}` : rs(x.price) + (x.unit === 'kg' ? '/kg' : '');
  const copy = () => navigator.clipboard.writeText([data.shop.name, (buy ? 'Purchase' : 'Bill #' + e.no) + '  ' + when(e), (buy ? 'Supplier: ' : 'Customer: ') + (p?.name || 'Walk-in'), p?.phone || '', '',
    ...items.map(x => buy ? `${x.name} x ${qtyText(x)}` : `${x.name}  ${qtyText(x)} x ${rate(x)} = ${rs(amt(x))}`), '', 'Total: ' + rs(e.total), 'Paid at billing: ' + rs(e.paid), e.void ? 'CANCELLED' : due > 0 ? 'Still due: ' + rs(due) : 'PAID'].join('\n'))
    .then(() => say('Bill copied. Paste it in SMS, Viber or WhatsApp.'), () => say('Could not copy the bill.'));
  const Line = ({ a, b, c = '' }) => <div className={'rl ' + c}><span>{a}</span><span>{b}</span></div>;
  return (
    <article className="receipt in">
      <header><b>{data.shop.name}</b><small>{buy ? 'Purchase bill' : 'Bill #' + e.no} · {when(e)}</small></header>
      <div className="rbody">
        <div className="who"><Avatar name={p?.name || 'Walk-in'} /><div><small>{buy ? 'Bought from' : 'Billed to'}</small><b>{p?.name || 'Walk-in customer'}</b><small>{p?.phone}</small></div><span className={'stamp ' + stamp[1]}>{stamp[0]}</span></div>
        <table><tbody>
          <tr><th>Item</th><th>Qty</th>{!buy && <><th>Rate</th><th>Amount</th></>}</tr>
          {items.map((x, i) => <tr key={i}><td>{x.name}</td><td>{qtyText(x)}</td>{!buy && <><td>{rate(x)}</td><td className="n">{rs(amt(x))}</td></>}</tr>)}
        </tbody></table>
        <Line a="Total" b={rs(e.total)} c="big" /><Line a="Paid at billing" b={rs(e.paid)} />
        {later > 0 && !e.void && <Line a="Paid later" b={rs(later)} />}
        {!e.void && <Line a={buy ? 'You still owe' : 'Still due'} b={rs(due)} c={'big ' + (due > 0 ? 'bad' : 'good')} />}
        <p className="row actions"><button onClick={copy}>Copy bill</button>{!e.void && <button onClick={() => cancel(e, buy ? 'purchase' : 'bill')}>Cancel {buy ? 'purchase' : 'bill'}</button>}</p>
      </div>
    </article>
  );
}

export function Payments({ list, title }) {
  const cancel = useCancel();
  if (!list.length) return null;
  return <div className="card"><h2>{title}</h2><table><tbody>
    {list.map(e => <tr key={e.id}><td>{when(e)}</td><td className="n good">{rs(e.amount)}</td><td className="n"><button onClick={() => cancel(e, 'payment')}>Cancel</button></td></tr>)}
  </tbody></table></div>;
}
