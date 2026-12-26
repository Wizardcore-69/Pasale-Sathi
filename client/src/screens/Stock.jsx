import { useState } from 'react';
import { calc, rs, r3, norm, kindOf, packOf, packPrice, stockText } from '../../../shared/calc.js';
import { useShop, money, Field, Select, Modal, art } from '../ui.jsx';

const SELL = [['both', 'Open (kg, gram) and full bora'], ['open', 'Open only (kg, gram)'], ['bora', 'Full bora only']];
const UNITS = [['bora', 'Bora'], ['kg', 'Kg']];
const blank = { name: '', kind: 'pcs', carton: '', sack: '', price: '', cost: '', packPrice: '', quantity: '', open: '', buyUnit: 'bora', sell: 'both' };

/* fields that depend on pieces / carton / bora, shared by add and edit */
function Prices({ f, set, cost }) {
  const per = f.kind === 'bora' ? 'kg' : 'piece';
  return <>
    {f.kind === 'carton' && <Field label="Pieces in one carton" {...money} value={f.carton} onChange={set('carton')} />}
    {f.kind === 'bora' && <Field label="Kg in one bora" {...money} value={f.sack} onChange={set('sack')} />}
    {cost && <Field label={`Cost price per ${per}`} {...money} value={f.cost} onChange={set('cost')} />}
    <Field label={`Selling price per ${per}`} {...money} value={f.price} onChange={set('price')} />
    {cost && f.kind !== 'pcs' && <Field label="Price of a full carton / bora (empty = automatic)" {...money} value={f.packPrice} onChange={set('packPrice')} />}
    {f.kind === 'bora' && <Select label="How do you sell it?" value={f.sell} onChange={set('sell')} options={SELL} />}
  </>;
}
const Extra = ({ f, set }) => (
  <details className="more"><summary>More options: cost price (needed for correct profit), full pack price</summary><div className="row">
    <Field label={`Cost price per ${f.kind === 'bora' ? 'kg' : 'piece'}`} {...money} value={f.cost} onChange={set('cost')} />
    {f.kind !== 'pcs' && <Field label="Price of a full carton / bora (empty = automatic)" {...money} value={f.packPrice} onChange={set('packPrice')} />}
  </div></details>
);

function Edit({ id }) {
  const { data, send, setModal } = useShop();
  const p = data.products[id];
  const [f, setF] = useState({ kind: kindOf(p), carton: p.carton || '', sack: p.sack || '', price: p.price, cost: p.cost, packPrice: p.packPrice || '', sell: p.sell || 'both' });
  const set = k => v => setF({ ...f, [k]: v });
  return <Modal title={`${art(p)} ${p.name}`} yes="Save" onClose={() => setModal(null)} onYes={async () => { if (await send(`/products/${id}`, f, 'Product updated.')) setModal(null); }}>
    {p.unit !== 'kg' && <Select label="Sold as" value={f.kind} onChange={set('kind')} options={[['pcs', 'Pieces'], ['carton', 'Carton']]} />}
    <Prices f={f} set={set} /><Extra f={f} set={set} />
  </Modal>;
}

function AddStock({ id }) {
  const { data, send, setModal } = useShop();
  const p = data.products[id], k = packOf(p);
  const [quantity, setQty] = useState(''), [open, setOpen] = useState(''), [buyUnit, setUnit] = useState(k.size ? 'bora' : 'kg');
  const packs = p.unit === 'kg' ? buyUnit === 'bora' : p.carton > 0;
  const added = r3((Number(quantity) || 0) * (packs ? k.size : 1) + (packs ? Number(open) || 0 : 0));
  return <Modal title={`Add stock: ${p.name}`} yes="Add" onClose={() => setModal(null)} onYes={async () => { if (await send(`/products/${id}/stock`, { quantity, open: packs ? open : '', buyUnit }, 'Stock added.')) setModal(null); }}>
    <p className="mute">Now: {stockText(p, calc(data).stock[id])}{k.size ? ` · 1 ${k.name} = ${k.size} ${k.u}` : ''}</p>
    {p.unit === 'kg' && !!k.size && <Select label="Bought in" value={buyUnit} onChange={setUnit} options={UNITS} />}
    <Field label={packs ? `Quantity (${k.name})` : `Quantity (${k.u})`} {...money} value={quantity} onChange={setQty} />
    {packs && <Field label={p.unit === 'kg' ? 'Open kg' : 'Open pieces'} {...money} value={open} onChange={setOpen} />}
    <p className="total">Adding {stockText(p, added)}</p>
    <p className="mute">Bought on credit? Use Suppliers → Buy instead, so the due is recorded.</p>
  </Modal>;
}

export default function Stock() {
  const { data, send, say, ask, setModal } = useShop();
  const [f, setF] = useState(blank);
  const [q, setQ] = useState('');
  const set = k => v => setF(old => ({ ...old, [k]: v }));
  const c = calc(data), list = Object.entries(data.products), max = Math.max(1, ...Object.values(c.stock));
  const find = name => list.find(([, p]) => norm(p.name) === norm(name));
  const [id, old] = find(f.name) || [];
  const size = Number(f.kind === 'bora' ? f.sack || old?.sack : f.carton || old?.carton) || 0;
  const inPacks = f.kind === 'bora' ? f.buyUnit === 'bora' : f.kind === 'carton';
  const unit = f.kind === 'bora' ? 'kg' : 'pieces';
  const added = r3((Number(f.quantity) || 0) * (inPacks ? size : 1) + (inPacks ? Number(f.open) || 0 : 0));
  const preview = !added ? '' : old ? `${old.name}: ${stockText(old, c.stock[id])} now, ${r3(c.stock[id] + added)} ${unit} after adding` : inPacks && size ? `Total ${added} ${unit}` : '';
  // picking a saved name switches the form to how that product is counted
  const setName = name => { const p = find(name)?.[1]; setF(o => ({ ...o, name, ...(p && { kind: kindOf(p), sell: p.sell || 'both' }) })); };
  const add = async e => {
    e.preventDefault();
    if (!f.name.trim()) return say('Write the product name.');
    const body = { ...f, open: inPacks ? f.open : '' };
    const save = async () => { if (await send('/products', body, old ? 'Quantity added.' : 'Product added.')) setF({ ...blank, kind: f.kind }); };
    if (!old) return save();
    if (!(added > 0)) return say('Write the quantity to add.');
    ask(`Add to ${old.name}?`, [['Now', stockText(old, c.stock[id])], ['Adding', `${added} ${unit}`], ['Total after', `${r3(c.stock[id] + added)} ${unit}`, 'big good']], save);
  };
  return <div className="stockpage">
    <form className="card" onSubmit={add}>
      <h2>Add product</h2>
      <div className="seg">{[['pcs', '📦 Pieces'], ['carton', '🧃 Carton'], ['bora', '🌾 Bora / kg']].map(([v, name]) => <button type="button" key={v} className={f.kind === v ? 'on' : ''} onClick={() => set('kind')(v)}>{name}</button>)}</div>
      <div className="row">
        <Field label="Name" placeholder="Product name" value={f.name} onChange={setName} autoComplete="off" list="pnames" />
        <datalist id="pnames">{list.map(([i, p]) => <option key={i} value={p.name} />)}</datalist>
        <Prices f={f} set={set} cost />
        {f.kind === 'bora' && <Select label="Stock bought in" value={f.buyUnit} onChange={set('buyUnit')} options={UNITS} />}
        <Field label={f.kind === 'pcs' ? 'Quantity' : f.kind === 'carton' ? 'Quantity (cartons)' : `Quantity (${f.buyUnit})`} {...money} value={f.quantity} onChange={set('quantity')} />
        {inPacks && <Field label={f.kind === 'carton' ? 'Open pieces' : 'Open kg'} {...money} value={f.open} onChange={set('open')} />}
      </div>
      {old && <p className="good">{old.name} is already saved, so this adds to it. Leave prices empty to keep the old ones.</p>}
      <p className="total">{preview}</p>
      <p><button className="p wide h-11 font-semibold">{old ? 'Add quantity' : 'Add product'}</button></p>
    </form>

    {['carton', 'bora'].map(kind => {
      const packs = list.filter(([, p]) => kindOf(p) === kind && packOf(p).size);
      if (!packs.length) return null;
      const full = packs.reduce((a, [i, p]) => a + Math.floor((Math.max(0, c.stock[i]) + 1e-9) / packOf(p).size), 0);
      return <div className="card" key={kind}><h2>{kind === 'carton' ? '🧃 Cartons' : '🌾 Bora'} available: {full} full</h2><table><tbody>
        <tr><th>Item</th><th>In stock</th><th className="text-right">Total</th></tr>
        {packs.map(([i, p]) => <tr key={i}><td>{p.name}</td><td>{stockText(p, c.stock[i])}</td><td className="text-right">{c.stock[i]} {packOf(p).u}</td></tr>)}
      </tbody></table></div>;
    })}

    <div className="card"><h2>Stock</h2>
      <input type="search" placeholder="Search products" aria-label="Search products" value={q} onChange={e => setQ(e.target.value)} />
      {list.filter(([, p]) => norm(p.name).includes(norm(q))).map(([i, p]) => {
        const low = c.stock[i] <= 5, k = packOf(p), per = p.unit === 'kg' ? 'kg' : 'pc';
        return <div className="party stockrow" key={i}><span className="art">{art(p)}</span>
          <span><b>{p.name}</b><small>Sell {rs(p.price)}/{per}{k.size ? ` · ${rs(packPrice(p))}/${k.name}` : ''}</small><small>Cost {rs(c.cost[i])}/{per}{k.size ? ` · 1 ${k.name} = ${k.size} ${k.u}` : ''}</small>
            <div className={'meter' + (low ? ' low' : '')}><i style={{ width: Math.max(0, c.stock[i]) / max * 100 + '%' }} /></div></span>
          <b className={low ? 'bad' : ''}>{stockText(p, c.stock[i])}{low && ' low'}</b>
          <span><button onClick={() => setModal(<AddStock key={i} id={i} />)}>＋ Stock</button> <button onClick={() => setModal(<Edit key={i} id={i} />)}>Edit</button></span></div>;
      })}
      {!list.length && <p className="empty">📦<span>No products yet.</span></p>}
    </div>
  </div>;
}
