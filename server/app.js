import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { r2, r3, norm, calc, packOf, packPrice, live } from '../shared/calc.js';

class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const need = (ok, msg) => { if (!ok) throw new Bad(msg); };
const num = v => { const n = Number(v || 0); need(Number.isFinite(n) && n >= 0 && n < 1e10, 'Check the numbers.'); return r3(n); };
const money = v => r2(num(v));
const text = (v, max = 80) => String(v ?? '').trim().slice(0, max);
const sha = t => createHash('sha256').update(t).digest('hex');
const hashPin = (pin, salt) => scryptSync(pin, salt, 32).toString('hex');
// Nepal time, so "today" is right wherever the server is hosted
const dayOf = at => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
const TABLES = ['products', 'customers', 'suppliers'];

export function createApp({ file = 'khata.db', setupCode = '', secure = false, dist } = {}) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER);
    CREATE TABLE IF NOT EXISTS rows(tbl TEXT, id TEXT, data TEXT, PRIMARY KEY(tbl,id));`);
  const q = sql => db.prepare(sql);
  const meta = () => { const r = q("SELECT v FROM meta WHERE k='shop'").get(); return r && JSON.parse(r.v); };
  const put = (tbl, id, o) => q('INSERT INTO rows VALUES(?,?,?) ON CONFLICT(tbl,id) DO UPDATE SET data=excluded.data').run(tbl, id, JSON.stringify(o));
  const load = () => {
    const s = { products: {}, customers: {}, suppliers: {}, entries: [] };
    for (const r of q('SELECT * FROM rows ORDER BY rowid').all()) {
      const o = JSON.parse(r.data);
      if (r.tbl === 'entries') s.entries.push(o); else s[r.tbl][r.id] = o;
    }
    s.entries.sort((a, b) => a.at - b.at);
    return s;
  };
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  const app = express();
  if (secure) app.set('trust proxy', 1); // behind the host's HTTPS proxy
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
    // blocks cross-site form posts
    if (req.method !== 'GET' && !req.is('application/json')) return res.status(415).json({ error: 'JSON only' });
    next();
  });

  const startSession = res => {
    const token = randomBytes(32).toString('hex');
    q('DELETE FROM sessions WHERE expires < ?').run(Date.now());
    q('INSERT INTO sessions VALUES(?,?)').run(sha(token), Date.now() + 30 * 864e5);
    res.cookie('khata', token, { httpOnly: true, sameSite: 'strict', secure, maxAge: 30 * 864e5 });
  };
  const tokenOf = req => /(?:^|; )khata=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];

  app.get('/api/status', (req, res) => res.json({ hasShop: !!meta(), needsCode: !!setupCode && !meta() }));
  app.post('/api/setup', (req, res) => {
    need(!meta(), 'This khata is already set up. Please log in.');
    need(!setupCode || req.body.code === setupCode, 'Wrong setup code.');
    const name = text(req.body.name), pin = String(req.body.pin || '');
    need(name, 'Enter the pasal name.'); need(pin.length >= 6, 'Use a PIN or password of at least 6 characters.');
    const salt = randomBytes(16).toString('hex');
    q('INSERT INTO meta VALUES(?,?)').run('shop', JSON.stringify({ name, salt, pin: hashPin(pin, salt) }));
    startSession(res); res.json({ ok: true });
  });
  // 5 wrong tries from one address, then wait
  const tries = new Map();
  app.post('/api/login', (req, res) => {
    const t = tries.get(req.ip) || { n: 0, until: 0 };
    if (Date.now() < t.until) throw new Bad('Too many wrong tries. Wait 5 minutes.', 429);
    const shop = meta(); need(shop, 'Set up the khata first.');
    const ok = timingSafeEqual(Buffer.from(hashPin(String(req.body.pin || ''), shop.salt)), Buffer.from(shop.pin)) && norm(req.body.name || '') === norm(shop.name);
    if (!ok) { if (++t.n >= 5) { t.n = 0; t.until = Date.now() + 3e5; } tries.set(req.ip, t); throw new Bad('Wrong pasal name or PIN.', 401); }
    tries.delete(req.ip); startSession(res); res.json({ ok: true });
  });

  app.use('/api', (req, res, next) => {
    const t = tokenOf(req);
    if (!t || !q('SELECT 1 FROM sessions WHERE token=? AND expires>?').get(sha(t), Date.now())) throw new Bad('Please log in.', 401);
    next();
  });
  app.post('/api/logout', (req, res) => { q('DELETE FROM sessions WHERE token=?').run(sha(tokenOf(req))); res.clearCookie('khata'); res.json({ ok: true }); });
  const state = () => ({ shop: { name: meta().name }, today: dayOf(Date.now()), ...load() });
  app.get('/api/state', (req, res) => res.json(state()));

  // every change runs in one transaction, so two phones can never oversell or overwrite each other
  const post = (path, fn) => app.post('/api' + path, (req, res) => {
    const out = tx(() => fn(req.body, load(), req.params)) || {};
    res.json({ ...out, state: state() });
  });
  const addEntry = (id, e) => { const at = Date.now(); put('entries', id, { ...e, id, at, day: dayOf(at) }); return { id }; };
  // the client sends an id with each action, so a retry on a bad network is not saved twice
  const once = (b, s, fn) => {
    const id = text(b.requestId, 40) || randomUUID();
    return s.entries.some(e => e.id === id) ? { id } : fn(id);
  };

  function productFields(b) {
    const kind = ['pcs', 'carton', 'bora'].includes(b.kind) ? b.kind : 'pcs';
    const p = {
      unit: kind === 'bora' ? 'kg' : '', carton: kind === 'carton' ? num(b.carton) : 0, sack: kind === 'bora' ? num(b.sack) : 0,
      price: money(b.price), cost: money(b.cost), packPrice: kind === 'pcs' ? 0 : money(b.packPrice),
      sell: kind === 'bora' ? (['open', 'bora'].includes(b.sell) ? b.sell : 'both') : ''
    };
    need(p.price > 0, 'Write the selling price.');
    need(kind !== 'carton' || p.carton > 0, 'Write the pieces in one carton.');
    need(p.sell !== 'bora' || p.sack > 0, 'Write the kg in one bora.');
    return p;
  }
  const quantity = (b, p) => {
    const n = num(b.quantity), k = packOf(p);
    const inPacks = p.unit === 'kg' ? b.buyUnit !== 'kg' : p.carton > 0;
    need(!inPacks || n === 0 || k.size > 0, `Write the ${k.u} in one ${k.name}.`);
    return r3((inPacks ? n * k.size : n) + num(b.open)); // open = loose pieces or kg
  };
  // remembers recent request ids, so a retry on a bad network does not add the same goods twice
  const seen = (b, p) => !!b.requestId && !!p.seen?.includes(text(b.requestId, 40));
  const remember = (b, p) => b.requestId ? [...(p.seen || []), text(b.requestId, 40)].slice(-20) : p.seen;
  // saving a name that already exists adds to its quantity
  post('/products', (b, s) => {
    const name = text(b.name); need(name, 'Write the product name.');
    const [id, old] = Object.entries(s.products).find(([, p]) => norm(p.name) === norm(name)) || [];
    if (!old) {
      const p = { name, ...productFields(b) };
      const newId = randomUUID();
      put('products', newId, { ...p, opening: quantity(b, p), seen: remember(b, p) });
      return { id: newId };
    }
    if (seen(b, old)) return { id };
    need((b.kind === 'bora') === (old.unit === 'kg'), old.unit === 'kg' ? `${old.name} is counted in kg. Choose Bora / kg, or use a different name.` : `${old.name} is counted in pieces. Choose Pieces or Carton, or use a different name.`);
    const kind = b.kind === 'pcs' && old.carton > 0 ? 'carton' : b.kind; // open pieces keep the carton setting
    const carton = num(b.carton) || old.carton, sack = num(b.sack) || old.sack;
    const sameSize = kind === 'bora' ? sack === old.sack : carton === old.carton;
    const next = productFields({ ...b, kind, carton, sack, price: money(b.price) || old.price, cost: money(b.cost) || old.cost, packPrice: money(b.packPrice) || (sameSize ? old.packPrice : 0), sell: b.sell || old.sell });
    // quantity typed under Pieces means loose pieces, even for a carton product
    const added = quantity(b.kind === 'pcs' && kind === 'carton' ? { ...b, quantity: 0, open: b.quantity } : b, next); need(added > 0, 'Write the quantity to add.');
    put('products', id, { ...old, ...next, opening: r3(old.opening + added), seen: remember(b, old) });
    return { id };
  });
  post('/products/:id', (b, s, { id }) => {
    const old = s.products[id]; need(old, 'Product not found.');
    const next = productFields({ ...b, cost: b.cost ?? old.cost });
    need(next.unit === (old.unit || ''), 'A product cannot change between pieces and kg.');
    put('products', id, { ...old, ...next });
  });
  post('/products/:id/stock', (b, s, { id }) => {
    const p = s.products[id]; need(p, 'Product not found.');
    if (seen(b, p)) return;
    const n = quantity(b, p); need(n > 0, 'Write how much to add.');
    put('products', id, { ...p, opening: r3(p.opening + n), seen: remember(b, p) });
  });

  const party = (s, tbl, b) => {
    if (b.id && s[tbl][b.id]) return b.id;
    const name = text(b.name), phone = text(b.phone, 20).replace(/\D/g, '');
    need(name, `Write the ${tbl === 'customers' ? 'customer' : 'supplier'} name.`);
    const all = Object.entries(s[tbl]);
    if (phone) {
      const hit = all.find(([, x]) => x.phone === phone) || all.find(([, x]) => !x.phone && norm(x.name) === norm(name));
      if (hit) return hit[0];
    } else {
      const hits = all.filter(([, x]) => norm(x.name) === norm(name));
      need(hits.length < 2, 'More than one has this name. Pick one from the suggestions.');
      if (hits.length) return hits[0][0];
    }
    need(tbl !== 'customers' || phone.length >= 7, 'New customer: write their phone number (at least 7 digits).');
    const id = randomUUID(); put(tbl, id, { name, phone, opening: 0 }); return id;
  };
  post('/suppliers', (b, s) => ({ id: party(s, 'suppliers', b) }));

  post('/bills', (b, s) => once(b, s, reqId => {
    need(Array.isArray(b.items) && b.items.length, 'Add a product to the bill.');
    const c = calc(s), used = {};
    const items = b.items.map(x => {
      const p = s.products[x.pid]; need(p, 'A product on this bill no longer exists.');
      const line = { pid: x.pid, name: p.name, unit: p.unit || '', cost: c.cost[x.pid] };
      if (x.pack) {
        const k = packOf(p), n = num(x.pack.n), price = money(x.pack.price);
        need(n > 0 && k.size > 0, 'Write how many.');
        need(p.sell !== 'bora' || Number.isInteger(n), `${p.name} is sold in full bora only.`);
        Object.assign(line, { qty: r3(n * k.size), price: r2(price / k.size), amt: r2(n * price), pack: { n, size: k.size, name: k.name, price }, label: `${n} ${k.name} (${r3(n * k.size)} ${k.u})` });
      } else {
        need(p.sell !== 'bora', `${p.name} is sold in full bora only.`);
        const qty = num(x.qty), price = money(x.price); need(qty > 0, 'Write the quantity.');
        let a = r2(qty * price);
        // "sell for Rs 100" keeps the rupee amount; grams are rounded, so allow that much difference
        if (p.unit === 'kg' && x.amt != null && Math.abs(money(x.amt) - a) <= price * 0.001 + 0.01) a = money(x.amt);
        Object.assign(line, { qty, price, amt: a });
      }
      used[x.pid] = r3((used[x.pid] || 0) + line.qty);
      need(used[x.pid] <= c.stock[x.pid] + 1e-9, `Not enough ${p.name} in stock.`);
      return line;
    });
    const total = r2(items.reduce((a, x) => a + x.amt, 0)), paid = money(b.paid);
    need(paid <= total, 'Paid amount cannot be more than the total.');
    const cid = party(s, 'customers', b.customer || {});
    return addEntry(reqId, { type: 'bill', no: s.entries.filter(e => e.type === 'bill').length + 1, cid, items, total, paid });
  }));

  const payment = (type, tbl, key, dues) => (b, s) => once(b, s, reqId => {
    need(s[tbl][b[key]], 'Not found.');
    const amount = money(b.amount), due = calc(s)[dues][b[key]];
    need(amount > 0, 'Write the amount.'); need(amount <= due + 0.001, `The due is only Rs ${due}.`);
    return addEntry(reqId, { type, [key]: b[key], amount });
  });
  post('/payments', payment('pay', 'customers', 'cid', 'cdue'));
  post('/supplier-payments', payment('suppay', 'suppliers', 'sid', 'sdue'));

  post('/purchases', (b, s) => once(b, s, reqId => {
    need(s.suppliers[b.sid], 'Supplier not found.');
    need(Array.isArray(b.items) && b.items.length, 'Add an item.');
    const total = money(b.total), paid = money(b.paid);
    need(total > 0, 'Write the total bill.'); need(paid <= total, 'Paid amount cannot be more than the total bill.');
    const items = b.items.map(x => {
      const name = text(x.name), n = num(x.qty), u = ['pcs', 'carton', 'kg', 'g', 'sack'].includes(x.unit) ? x.unit : 'pcs';
      need(name && n > 0, 'Write a name and quantity for every item.');
      const pid = Object.keys(s.products).find(i => norm(s.products[i].name) === norm(name)) || '';
      const p = s.products[pid], byKg = ['kg', 'g', 'sack'].includes(u), packed = u === 'sack' || u === 'carton';
      const size = packed ? num(x.size || (u === 'carton' ? p?.carton : p?.sack)) : 0;
      need(!packed || size > 0, `Write how many are in one ${u === 'sack' ? 'bora' : 'carton'} of ${name}.`);
      need(!p || (p.unit === 'kg') === byKg, p?.unit === 'kg' ? `${name} is sold by weight. Choose kg, gram or bora.` : `${name} is counted in pieces. Choose pcs or carton.`);
      const a = b.items.length > 1 ? money(x.amt) : total;
      need(a > 0, 'Write the amount for every item.');
      return { name, pid, qty: r3(u === 'g' ? n / 1000 : packed ? n * size : n), amt: a, ...(byKg && { unit: 'kg' }), ...(packed && { label: `${n} ${u === 'sack' ? 'bora' : 'carton'} × ${size} ${u === 'sack' ? 'kg' : 'pcs'}` }) };
    });
    need(Math.abs(items.reduce((a, x) => a + x.amt, 0) - total) < 0.01, 'Item amounts must add up to the total bill.');
    return addEntry(reqId, { type: 'purchase', sid: b.sid, items, total, paid });
  }));

  post('/expenses', (b, s) => once(b, s, reqId => {
    const cat = text(b.cat, 40), amount = money(b.amount);
    need(cat && amount > 0, 'Write what it was for and the amount.');
    return addEntry(reqId, { type: 'expense', cat, amount });
  }));

  // any entry can be cancelled, as long as stock and dues stay possible
  post('/entries/:id/void', (b, s, { id }) => {
    const e = s.entries.find(x => x.id === id); need(e && !e.void, 'Already cancelled.');
    const before = calc(s); e.void = true; const after = calc(s);
    for (const i in after.stock) need(after.stock[i] >= Math.min(0, before.stock[i]) - 1e-9, `${s.products[i].name} from this purchase is already sold, so it cannot be cancelled.`);
    for (const k of ['cdue', 'sdue']) for (const i in after[k]) need(after[k][i] >= Math.min(0, before[k][i]) - 0.001, 'This due is already paid. Cancel the payment first.');
    put('entries', id, e);
  });

  app.get('/api/backup', (req, res) => res.attachment('khata-backup.json').json({ version: 2, ...load() }));
  // accepts this app's backup and the one from the old single-file khata
  post('/restore', (b, s) => {
    need(!s.entries.length && !Object.keys(s.products).length, 'Restore works only on an empty khata.');
    const d = b.backup; need(d && typeof d === 'object' && d.products && (d.entries || d.days), 'This is not a khata backup file.');
    const entries = d.entries || Object.entries(d.days).flatMap(([day, v]) => v.entries.map(e => ({ ...e, day })));
    const finite = v => v === undefined || Number.isFinite(v);
    for (const t of TABLES) for (const [id, o] of Object.entries(d[t] || {})) {
      need(typeof o.name === 'string' && [o.opening, o.price, o.cost].every(finite), 'The backup file is damaged.');
      put(t, id, t === 'products' ? o : { ...o, phone: String(o.phone || '') });
    }
    const types = ['bill', 'pay', 'purchase', 'suppay', 'expense'];
    for (const e of entries) {
      need(e.id && types.includes(e.type) && /^\d{4}-\d\d-\d\d$/.test(e.day) && [e.at, e.total ?? e.amount].every(Number.isFinite), 'The backup file is damaged.');
      need(e.type !== 'bill' || Array.isArray(e.items), 'The backup file is damaged.');
      put('entries', String(e.id), e);
    }
    calc(load()); // throws (and rolls back) if the records do not add up
  });

  app.use('/api', () => { throw new Bad('Not found.', 404); });
  if (dist && existsSync(dist)) app.use(express.static(dist));
  app.use((err, req, res, next) => {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong. Nothing was saved.' });
  });
  app.locals.db = db;
  return app;
}
