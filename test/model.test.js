'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../model.js');
const fresh = () => new M.Factory(M.sampleState());

test('sample data never shows negative stock', () => {
  const f = fresh();
  f.s.items.forEach(i => assert.ok(f.stock(i.id) >= 0, i.id + ' ' + f.stock(i.id)));
  f.s.styles.forEach(s => Object.values(f.finished(s.id)).forEach(q => assert.ok(q >= 0)));
});

test('sample work bookings never exceed the pieces in a lot', () => {
  const f = fresh();
  f.s.lots.forEach(l => M.PIECE_OPS.forEach(op => {
    const cap = f.payable(l, op);
    if (cap !== null) assert.ok(f.booked(l.id, op) <= cap, l.id + op);
  }));
});

test('a new order can be made, packed, sent and paid', () => {
  const f = fresh();
  const o = f.addOrder({ party: 'B2', due: M.addDays(M.today(), 30), lines: [{ style: 'S520', sizes: { Kids: 100, Ladies: 100, Gents: 0 } }] });
  assert.equal(f.orderInfo(o).status, 'Not started');
  const before = f.stock('YSK');
  const lot = f.startLot({ style: 'S520', plan: { Kids: 103, Ladies: 103, Gents: 0 }, order: o.id });
  assert.ok(f.stock('YSK') < before);
  f.finishStage({ lot: lot.id, out: 206 });
  f.bookWork({ worker: 'W3', lot: lot.id, op: 'stitch', pcs: 206 });
  assert.throws(() => f.bookWork({ worker: 'W3', lot: lot.id, op: 'stitch', pcs: 1 }), /Only 0/);
  f.finishStage({ lot: lot.id, out: 204 });
  f.finishStage({ lot: lot.id, out: 202 });
  f.finishStage({ lot: lot.id, sizes: { Kids: 101, Ladies: 101, Gents: 0 } });
  assert.equal(f.orderInfo(o).status, 'Ready to send');
  const inv = f.ship({ order: o.id, lines: [{ style: 'S520', sizes: { Kids: 100, Ladies: 100, Gents: 0 } }] });
  const t = f.invoiceSum(inv);
  assert.equal(t.taxable, 6200); assert.equal(t.cgst, 155); assert.equal(t.igst, 0); assert.equal(t.amount, 6510);
  f.pay({ invoice: inv.id, amt: 6510, mode: 'UPI' });
  assert.equal(f.invoiceSum(inv).due, 0);
  assert.equal(f.orderInfo(o).status, 'Dispatched');
  assert.throws(() => f.ship({ order: o.id, lines: [{ style: 'S520', sizes: { Kids: 1 } }] }), /only 0/);
});

test('buyers in another state are charged IGST', () => {
  const f = fresh(), t = f.invoiceSum(f.s.invoices[0]);
  assert.equal(t.cgst, 0);
  assert.equal(t.igst, M.r2(t.taxable * 0.05));
});

test('a lot cannot start without enough yarn', () => {
  assert.throws(() => fresh().startLot({ style: 'T310', plan: { S: 90000 } }), /Not enough material: 24s carded/);
});

test('a stage cannot give more than went in', () => {
  const f = fresh(), l = f.s.lots.find(x => !x.done && f.stageOf(x) === 'check');
  assert.throws(() => f.finishStage({ lot: l.id, out: l.qty + 1 }), /more than/);
});

test('finished stock is reserved once, earliest delivery first', () => {
  const f = fresh(), used = {};
  Object.values(f.allocation()).forEach(o => Object.entries(o).forEach(([st, z]) => used[st] = (used[st] || 0) + M.total(z)));
  for (const st in used) assert.ok(used[st] <= M.total(f.finished(st)));
});

test('size split and amount in words', () => {
  assert.equal(M.total(M.spread({ a: 3, b: 3, c: 1 }, 100)), 100);
  assert.equal(M.inWords(1234567), 'Rupees twelve lakh thirty-four thousand five hundred sixty-seven only');
});

test('the buying list covers unplanned orders and the reorder level', () => {
  const f = fresh(), list = f.toBuy(), yarn = list.find(x => x.item === 'Y24');
  assert.ok(yarn.use > yarn.have);
  list.forEach(x => assert.ok(x.have + x.buy - x.use >= f.item(x.item).min));
});

test('a quote gives a finish date and names short material', () => {
  const f = fresh();
  assert.equal(f.quote([{ style: 'S520', sizes: { Kids: 10 } }]).ready, M.addDays(M.today(), 7));
  assert.deepEqual(f.quote([{ style: 'S520', sizes: { Kids: 10 } }]).short, []);
  assert.ok(f.quote([{ style: 'T310', sizes: { M: 500 } }]).short.some(x => x.item === 'Y24'));
});
