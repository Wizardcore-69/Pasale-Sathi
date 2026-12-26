import { useState } from 'react';
import { calc, settle, rs, r2, r3, norm, amt, fmtQ, stockText, kindOf, packOf, packPrice } from '../../../shared/calc.js';
import { useShop, money, NumberBox, Modal, Field, Avatar, Receipt, art, matches, when } from '../ui.jsx';

const inCart = (cart, pid, skip) => r3(cart.reduce((a, x, i) => a + (x.pid === pid && i !== skip ? x.qty : 0), 0));
const packLine = (p, pid, n, price) => ({ pid, name: p.name, unit: p.unit, pack: { n, price, size: packOf(p).size, name: packOf(p).name }, qty: r3(n * packOf(p).size), price: r2(price / packOf(p).size), amt: r2(n * price) });

/* weight goods: gram, kg, rupees or bora */
function Weigh({ pid, edit }) {
  const { data, cart, setCart, setModal, say } = useShop();
  const p = data.products[pid], old = cart[edit], rate = old?.price ?? p.price;
  const boraOnly = p.sell === 'bora';
  const [by, setBy] = useState(boraOnly ? 'bora' : 'g');
  const [v, setV] = useState('');
  const have = r3(calc(data).stock[pid] - inCart(cart, pid, edit));
  const n = Number(v) || 0;
  const kg = by === 'rs' ? r3(n / rate) : by === 'g' ? r3(n / 1000) : by === 'bora' ? r3(n * p.sack) : n;
  const price = by === 'bora' ? n * packPrice(p) : by === 'rs' ? n : kg * rate;
  const add = (qty, value) => {
    if (!(qty > 0)) return say('Write how much.');
    if (qty > have + 1e-9) return say(`Only ${stockText(p, have)} available.`);
    if (by === 'bora' && boraOnly && !Number.isInteger(n)) return say('This is sold in full bora only.');
    const line = by === 'bora' ? packLine(p, pid, n, packPrice(p)) : { pid, name: p.name, unit: 'kg', qty, price: rate, amt: r2(value) };
    setCart(old ? cart.map((x, i) => i === edit ? line : x) : [...cart, line]);
    setModal(null);
  };
  const modes = [['g', 'Gram'], ['kg', 'Kg'], ['rs', 'Rupees'], ...(p.sack && !old && p.sell !== 'open' ? [['bora', 'Bora']] : [])];
  return (
    <Modal title={`${art(p)} ${p.name}`} yes="Add to bill" onClose={() => setModal(null)} onYes={() => add(kg, price)}>
      <p className="mute">{boraOnly ? `${rs(packPrice(p))} per bora` : `${rs(rate)} per kg`} · {stockText(p, have)} available</p>
      {!boraOnly && <>
        <div className="quick">{[.1, .25, .5, 1, 2, 5].map(k => <button type="button" key={k} onClick={() => add(k, k * rate)}>{fmtQ(k, true)}<small>{rs(rate * k)}</small></button>)}</div>
        <p className="step">Or write it</p>
        <div className="seg">{modes.map(([m, name]) => <button type="button" key={m} className={m === by ? 'on' : ''} onClick={() => { setBy(m); setV(''); }}>{name}</button>)}</div>
      </>}
      <input {...money} value={v} onChange={e => setV(e.target.value)} aria-label="Amount" placeholder={{ g: 'Write grams', kg: 'Write kg', rs: 'Write rupees', bora: 'How many bora?' }[by]} />
      <p className="total">{kg > 0 ? `${stockText(p, kg)} = ${rs(price)}` : ''}</p>
    </Modal>
  );
}

function CartonSale({ pid }) {
  const { data, cart, setCart, setModal, say } = useShop();
  const p = data.products[pid], [by, setBy] = useState('pcs'), [v, setV] = useState('1');
  const have = r3(calc(data).stock[pid] - inCart(cart, pid)), n = Number(v) || 0, unit = by === 'pcs' ? p.price : packPrice(p);
  const add = () => {
    const qty = by === 'pcs' ? n : n * p.carton;
    if (!(n > 0)) return say('Write how many.');
    if (qty > have + 1e-9) return say(`Only ${stockText(p, have)} available.`);
    setCart([...cart, by === 'pcs' ? { pid, name: p.name, qty, price: p.price } : packLine(p, pid, n, unit)]);
    setModal(null);
  };
  return (
    <Modal title={`${art(p)} ${p.name}`} yes="Add to bill" onClose={() => setModal(null)} onYes={add}>
      <p className="mute">{stockText(p, have)} available · 1 carton = {p.carton} pcs</p>
      <div className="quick two">{[['pcs', 'By piece', p.price], ['carton', 'By carton', packPrice(p)]].map(([k, name, pr]) => <button type="button" key={k} className={by === k ? 'on' : ''} onClick={() => setBy(k)}>{name}<small>{rs(pr)} each</small></button>)}</div>
      <Field label="How many?" {...money} value={v} onChange={setV} />
      <p className="total">{`${n} ${by} = ${rs(n * unit)}`}</p>
    </Modal>
  );
}

export default function Bill() {
  const { data, cart, setCart, setModal, send, say, ask, nav, go } = useShop();
  const [q, setQ] = useState('');
  const [cust, setCust] = useState({ name: '', phone: '', id: '' });
  const [part, setPart] = useState(false);
  const [paidText, setPaid] = useState('');
  const c = calc(data), left = settle(data);
  const total = r2(cart.reduce((a, x) => a + amt(x), 0));
  const bills = data.entries.filter(e => e.type === 'bill').reverse();

  if (nav.id) {
    const e = data.entries.find(x => x.id === nav.id);
    if (e) return <><h2>Digital bill</h2><Receipt e={e} left={left} /><button className="p wide" onClick={() => go('Bill')}>✓ Done</button></>;
  }

  const tap = pid => {
    const p = data.products[pid], kind = kindOf(p);
    if (kind === 'bora') return setModal(<Weigh key={pid} pid={pid} />);
    if (kind === 'carton') return setModal(<CartonSale key={pid} pid={pid} />);
    if (inCart(cart, pid) + 1 > c.stock[pid]) return say(`Only ${stockText(p, c.stock[pid])} available.`);
    const i = cart.findIndex(x => x.pid === pid && !x.pack);
    setCart(i < 0 ? [...cart, { pid, name: p.name, qty: 1, price: p.price }] : cart.map((x, j) => j === i ? { ...x, qty: r3(x.qty + 1) } : x));
  };
  // n is the number of packs for a pack line, otherwise the quantity
  const setCount = (i, n) => {
    const x = cart[i], p = data.products[x.pid];
    if (!(n > 0)) return setCart(cart.filter((_, j) => j !== i));
    if ((x.pack ? n * x.pack.size : n) > c.stock[x.pid] - inCart(cart, x.pid, i) + 1e-9) return say(`Not enough ${p.name} in stock.`);
    setCart(cart.map((y, j) => j !== i ? y : x.pack ? { ...packLine(p, x.pid, n, x.pack.price) } : { ...x, qty: n }));
  };
  const setRate = (i, price) => setCart(cart.map((x, j) => j !== i ? x : x.pack ? packLine(data.products[x.pid], x.pid, x.pack.n, price) : { ...x, price, ...(x.unit === 'kg' && { amt: r2(x.qty * price) }) }));

  const hits = cust.name.trim() && !cust.id ? Object.entries(data.customers).filter(([, x]) => matches(x, cust.name)).slice(0, 6) : [];
  const makeBill = paid => {
    if (!cart.length) return say('First tap a product to add it to the bill.');
    const name = cust.name.trim(), phone = cust.phone.replace(/\D/g, '');
    if (!name) return say('Write the customer name.');
    const known = cust.id || Object.values(data.customers).some(x => phone ? x.phone === phone || (!x.phone && norm(x.name) === norm(name)) : norm(x.name) === norm(name));
    if (!known && phone.length < 7) return say('New customer: write their phone number (at least 7 digits).');
    if (!(paid >= 0 && paid <= total)) return say('Paid amount must be between 0 and the total.');
    const due = r2(total - paid);
    const remaining = [...new Set(cart.map(x => x.pid))].map(i => [data.products[i].name + ' left', stockText(data.products[i], r3(c.stock[i] - inCart(cart, i))) || '0']);
    ask(due ? 'Confirm bill with due' : 'Confirm full payment', [['Customer', name], ['Total', rs(total), 'big'], ['Paid now', rs(paid)], ['Left to pay', rs(due), 'big ' + (due ? 'bad' : 'good')], ...remaining], async () => {
      const out = await send('/bills', { items: cart, paid, customer: cust }, 'Bill saved.');
      if (out) { setCart([]); go('Bill', { id: out.id }); }
    });
  };

  return <>
    <div className="split">
    <div className="card">
      <h2>1. Tap items to add</h2>
      <input type="search" placeholder="Search products" aria-label="Search products" value={q} onChange={e => setQ(e.target.value)} />
      <div className="tiles">{Object.entries(data.products).filter(([, p]) => norm(p.name).includes(norm(q))).map(([i, p]) => {
        const used = inCart(cart, i), remain = r3(c.stock[i] - used);
        return <button key={i} className={'tile' + (used ? ' sel' : '')} disabled={remain <= 0} onClick={() => tap(i)}>
          {!!used && <em>{stockText(p, used)}</em>}<span className="art" aria-hidden="true">{art(p)}</span><b>{p.name}</b>
          {p.sell === 'bora' ? rs(packPrice(p)) + '/bora' : rs(p.price) + (p.unit === 'kg' ? '/kg' : '')}<small>{remain <= 0 ? 'No more stock' : stockText(p, remain) + ' left'}</small></button>;
      })}</div>
      {!Object.keys(data.products).length && <><p className="mute">Add your products first.</p><button onClick={() => go('Stock')}>Go to Stock</button></>}
    </div>
    {!!cart.length && <button className="p float" onClick={() => document.getElementById('check').scrollIntoView({ behavior: 'smooth' })}><span>🛒 {cart.length} item{cart.length > 1 ? 's' : ''} · {rs(total)}</span><span>Check bill ↓</span></button>}

    <div className="card" id="check">
      <h2>2. Check the bill</h2>
      {cart.map((x, i) => <div className="line" key={i}>
        <b>{x.name} <span className="mute">{rs(amt(x))}</span></b>
        {x.unit === 'kg' && !x.pack
          ? <><button onClick={() => setModal(<Weigh key={i} pid={x.pid} edit={i} />)}>⚖️ {fmtQ(x.qty, true)} · change</button><button aria-label="Remove" onClick={() => setCount(i, 0)}>✕</button></>
          : <><button aria-label="One less" onClick={() => setCount(i, r3((x.pack?.n ?? x.qty) - 1))}>−</button>
            {x.pack ? <b>{x.pack.n} {x.pack.name}</b> : <NumberBox label="Quantity" value={x.qty} onSave={n => setCount(i, n)} />}
            <button aria-label="One more" onClick={() => setCount(i, r3((x.pack?.n ?? x.qty) + 1))}>+</button></>}
        <span className="mute">× Rs</span><NumberBox label="Rate" value={x.pack ? x.pack.price : x.price} onSave={n => setRate(i, n)} />
        <span className="mute">{x.pack ? '/' + x.pack.name : x.unit === 'kg' ? '/kg' : ''}</span>
      </div>)}
      {!cart.length && <p className="empty">🛒<span>Tap a product above to start the bill.</span></p>}
      <div className="total"><span>Total</span><span>{rs(total)}</span></div>
      <div className="row">
        <Field label="Customer name" value={cust.name} autoComplete="off" onChange={name => setCust({ ...cust, name, id: '' })} />
        <Field label="Phone" inputMode="tel" value={cust.phone} onChange={phone => setCust({ ...cust, phone, id: '' })} />
      </div>
      <div className="sug">{hits.map(([i, x]) => <button key={i} onClick={() => setCust({ id: i, name: x.name, phone: x.phone })}><Avatar name={x.name} /><span><b>{x.name}</b><small>{x.phone || 'No phone'}</small></span></button>)}</div>
      <p className="step">3. Payment</p>
      <div className="pay"><button className="p" onClick={() => makeBill(total)}>💵 Full payment</button><button className={part ? 'on' : ''} onClick={() => setPart(true)}>✍️ Write amount</button></div>
      {part && <div className="in">
        <Field label="Amount paid now (Rs). Write 0 if nothing is paid." {...money} value={paidText} onChange={setPaid} autoFocus />
        <p><button className="p wide" onClick={() => paidText === '' ? say('Write the amount paid. Write 0 if nothing is paid.') : makeBill(Number(paidText))}>Continue</button></p>
      </div>}
    </div>

    </div>
    <div className="card"><h2>Recent bills</h2>
      {bills.slice(0, 20).map(e => {
        const name = data.customers[e.cid]?.name || 'Walk-in', due = left[e.id] ?? r2(e.total - e.paid);
        return <button className="party" key={e.id} onClick={() => go('Bill', { id: e.id })}><Avatar name={name} /><span><b>{name}</b><small>#{e.no} · {when(e)}</small></span>
          <span className="n">{rs(e.total)}<br />{e.void ? <span className="chip mute">Cancelled</span> : due <= 0 ? <span className="chip good">PAID</span> : <span className="chip bad">DUE {rs(due)}</span>}</span></button>;
      })}
      {!bills.length && <p className="mute">No bills yet.</p>}
    </div>
  </>;
}
