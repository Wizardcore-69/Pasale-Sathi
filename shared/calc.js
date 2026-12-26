// Used by both server (to validate) and client (to show). Everything is derived from the entries.
export const r2 = n => Math.round(n * 100) / 100;
export const r3 = n => Math.round(n * 1000) / 1000;
export const rs = n => (n < 0 ? '− ' : '') + 'Rs ' + Math.abs(r2(n)).toLocaleString('en-IN');
export const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
export const kindOf = p => p.unit === 'kg' ? 'bora' : p.carton > 0 ? 'carton' : 'pcs';
export const packOf = p => p.unit === 'kg' ? { name: 'bora', size: p.sack || 0, u: 'kg' } : { name: 'carton', size: p.carton || 0, u: 'pcs' };
export const packPrice = p => p.packPrice > 0 ? p.packPrice : r2(packOf(p).size * p.price);
export const fmtQ = (q, kg) => !kg ? String(r3(q)) : q > 0 && q < 1 ? r3(q * 1000) + ' g' : r3(q) + ' kg';
export function stockText(p, q) {
  const k = packOf(p), kg = p.unit === 'kg', loose = v => kg ? fmtQ(v, true) : r3(v) + (k.size ? ' pcs' : '');
  if (!k.size || q < k.size) return loose(q);
  const n = Math.floor((q + 1e-9) / k.size), rest = r3(q - n * k.size);
  return `${n} ${k.name}${rest > 0 ? ' + ' + loose(rest) : ''}`;
}
export const amt = x => x.amt ?? r2(x.qty * x.price);
export const qtyText = x => x.label || fmtQ(x.qty, x.unit === 'kg');
export const live = s => s.entries.filter(e => !e.void);

export function calc(s) {
  const stock = {}, cost = {}, cdue = {}, sdue = {};
  for (const [i, p] of Object.entries(s.products)) { stock[i] = p.opening; cost[i] = p.cost; }
  for (const [i, c] of Object.entries(s.customers)) cdue[i] = c.opening;
  for (const [i, c] of Object.entries(s.suppliers)) sdue[i] = c.opening;
  for (const e of live(s)) {
    if (e.type === 'bill') { e.items.forEach(x => stock[x.pid] -= x.qty); if (e.cid) cdue[e.cid] += e.total - e.paid; }
    if (e.type === 'pay') cdue[e.cid] -= e.amount;
    if (e.type === 'purchase') {
      const items = e.items || (e.pid ? [{ pid: e.pid, qty: e.qty }] : []);
      for (const x of items) {
        if (!(x.pid in stock)) continue;
        stock[x.pid] += x.qty;
        const a = x.amt ?? (items.length === 1 ? e.total : 0);
        if (a > 0) cost[x.pid] = a / x.qty;
      }
      sdue[e.sid] += e.total - e.paid;
    }
    if (e.type === 'suppay') sdue[e.sid] -= e.amount;
  }
  for (const o of [stock]) for (const i in o) o[i] = r3(o[i]);
  for (const o of [cdue, sdue]) for (const i in o) o[i] = r2(o[i]);
  return { stock, cost, cdue, sdue };
}

// Later payments clear the oldest due first. Returns what is still due on each bill.
export function settle(s) {
  const left = {}, list = live(s);
  const run = (people, key, bill, pay) => {
    for (const [id, p] of Object.entries(people)) {
      const mine = list.filter(e => e[key] === id);
      let pot = mine.filter(e => e.type === pay).reduce((a, e) => a + e.amount, 0);
      pot -= Math.min(pot, p.opening);
      for (const e of mine.filter(e => e.type === bill)) {
        const due = e.total - e.paid, use = Math.min(pot, due);
        pot -= use; left[e.id] = r2(due - use);
      }
    }
  };
  run(s.customers, 'cid', 'bill', 'pay');
  run(s.suppliers, 'sid', 'purchase', 'suppay');
  return left;
}

export function report(s, keys, monthly) {
  const sales = keys.map(() => 0), profit = keys.map(() => 0), top = {}, spend = {};
  let total = 0, cogs = 0, other = 0, cash = 0;
  for (const e of live(s)) {
    const k = keys.indexOf(monthly ? e.day.slice(0, 7) : e.day);
    if (k < 0) continue;
    const spent = (cat, v) => { profit[k] -= v; other += v; spend[cat] = (spend[cat] || 0) + v; };
    if (e.type === 'bill') {
      const cg = e.items.reduce((a, x) => a + x.qty * x.cost, 0);
      sales[k] += e.total; profit[k] += e.total - cg; total += e.total; cogs += cg; cash += e.paid;
      e.items.forEach(x => top[x.name] = (top[x.name] || 0) + amt(x));
    }
    if (e.type === 'pay') cash += e.amount;
    if (e.type === 'purchase') {
      cash -= e.paid;
      const v = e.pid || e.items?.some(x => x.pid) ? r2((e.items || []).reduce((a, x) => a + (x.pid ? 0 : x.amt || 0), 0)) : e.total;
      if (v) spent('Other goods', v);
    }
    if (e.type === 'suppay') cash -= e.amount;
    if (e.type === 'expense') { cash -= e.amount; spent(e.cat, e.amount); }
  }
  return { sales, profit, top, spend, total: r2(total), cogs: r2(cogs), other: r2(other), cash: r2(cash), net: r2(total - cogs - other) };
}
