import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { calc, report } from '../shared/calc.js';

test('shop flow', async () => {
  const srv = createApp({ file: ':memory:' }).listen(0);
  const url = `http://localhost:${srv.address().port}/api`;
  let cookie = '';
  const call = async (path, body) => {
    const r = await fetch(url + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: r.status, ...(await r.json()) };
  };
  assert.equal((await call('/state')).status, 401);
  await call('/setup', { name: 'Test', pin: '123456' });
  let r = await call('/products', { name: 'Nails', kind: 'bora', sack: 25, price: 10, cost: 8, quantity: 4, sell: 'open' });
  const nails = Object.keys(r.state.products)[0];
  assert.equal(r.state.products[nails].opening, 100);

  // the same name adds to the quantity, including open pieces, and a retry is not counted twice
  await call('/products', { name: 'Soap', kind: 'carton', carton: 24, price: 40, quantity: 1 });
  const more = { requestId: 'm1', name: ' soap ', kind: 'pcs', quantity: 11 };
  await call('/products', more);
  r = await call('/products', more);
  const soap = Object.values(r.state.products).filter(p => p.name === 'Soap');
  assert.equal(soap.length, 1);
  assert.deepEqual([soap[0].opening, soap[0].carton, soap[0].price], [35, 24, 40]);
  r = await call('/products', { name: 'Soap', kind: 'carton', quantity: 1, open: 2 });
  assert.equal(Object.values(r.state.products).find(p => p.name === 'Soap').opening, 61);
  assert.equal((await call('/products', { name: 'Soap', kind: 'bora', quantity: 1 })).status, 400);

  const bill = { requestId: 'b1', items: [{ pid: nails, qty: 0.5, price: 10 }], paid: 2, customer: { name: 'Sita' } };
  assert.equal((await call('/bills', bill)).status, 400, 'new customer needs a phone');
  bill.customer.phone = '9800000000';
  await call('/bills', bill);
  r = await call('/bills', bill); // retry is not saved twice
  assert.equal(r.state.entries.length, 1);
  assert.equal(calc(r.state).stock[nails], 99.5);
  const cid = Object.keys(r.state.customers)[0];
  assert.equal(calc(r.state).cdue[cid], 3);
  assert.equal((await call('/bills', { items: [{ pid: nails, qty: 1000, price: 10 }], paid: 0, customer: { id: cid } })).status, 400);
  assert.equal((await call('/payments', { cid, amount: 4 })).status, 400);
  await call('/payments', { requestId: 'p1', cid, amount: 3 });
  assert.match((await call('/entries/b1/void', {})).error, /payment first/);

  const sid = (await call('/suppliers', { name: 'ABC' })).id;
  r = await call('/purchases', { requestId: 'u1', sid, total: 3000, paid: 0, items: [{ name: 'Nails', qty: 2, unit: 'sack', amt: 2000 }, { name: 'Unknown', qty: 1, unit: 'pcs', amt: 1000 }] });
  assert.equal(calc(r.state).stock[nails], 149.5);
  assert.equal(calc(r.state).cost[nails], 40);
  await call('/expenses', { cat: 'Rent', amount: 500 });
  r = await call('/state');
  assert.equal(report(r, [r.today], false).net, 5 - 4 - 1000 - 500);
  r = await call('/entries/u1/void', {});
  assert.equal(calc(r.state).stock[nails], 99.5);

  // old single-file backup format
  const old = createApp({ file: ':memory:' }).listen(0);
  const base = `http://localhost:${old.address().port}/api`;
  const s = await fetch(base + '/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'O', pin: '123456' }) });
  const res = await fetch(base + '/restore', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: s.headers.get('set-cookie').split(';')[0] },
    body: JSON.stringify({ backup: { meta: {}, products: { r: { name: 'Rice', opening: 5, price: 2, cost: 1 } }, customers: {}, suppliers: {}, days: { '2026-12-01': { entries: [{ id: 'x', at: 1, type: 'bill', no: 1, cid: '', total: 2, paid: 2, items: [{ pid: 'r', name: 'Rice', qty: 1, price: 2, cost: 1 }] }] } } } }) });
  assert.equal(calc((await res.json()).state).stock.r, 4);
  srv.close(); old.close();
});
