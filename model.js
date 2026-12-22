// Business rules and sample data for the hosiery demo. No DOM code here,
// so the same file runs in the browser and under Node for tests.
'use strict';

const STAGES = {
  knit:   { name: 'Knitting', days: 2, loss: 0.015 },
  dye:    { name: 'Dyeing', days: 4, loss: 0.05 },
  cut:    { name: 'Cutting', days: 1, loss: 0 },
  stitch: { name: 'Stitching', days: 3, loss: 0.01 },
  check:  { name: 'Checking', days: 1, loss: 0.01 },
  pack:   { name: 'Packing', days: 1, loss: 0 },
};
const ROUTES = {
  garment: { name: 'Cut and sewn (vest, brief, T-shirt, legging)', stages: ['knit', 'dye', 'cut', 'stitch', 'check', 'pack'] },
  socks:   { name: 'Knitted to shape (socks, dyed yarn)', stages: ['knit', 'stitch', 'check', 'pack'] },
};
const PIECE_OPS = ['cut', 'stitch', 'check', 'pack'];
const STATES = { '01':'Jammu and Kashmir','02':'Himachal Pradesh','03':'Punjab','04':'Chandigarh','05':'Uttarakhand','06':'Haryana','07':'Delhi','08':'Rajasthan','09':'Uttar Pradesh','10':'Bihar','18':'Assam','19':'West Bengal','20':'Jharkhand','21':'Odisha','22':'Chhattisgarh','23':'Madhya Pradesh','24':'Gujarat','27':'Maharashtra','29':'Karnataka','30':'Goa','32':'Kerala','33':'Tamil Nadu','36':'Telangana','37':'Andhra Pradesh' };

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const sum = (list, f = x => x) => list.reduce((t, x) => t + f(x), 0);
const total = sizes => sum(Object.values(sizes));
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const whole = (n, what) => { need(Number.isInteger(n) && n >= 0, what + ' must be a whole number.'); return n; };
const byId = (list, id) => list.find(x => x.id === id);

// Splits a total over sizes in the planned ratio, using every piece.
function spread(plan, qty) {
  const t = total(plan), rows = Object.entries(plan).map(([k, v]) => ({ k, x: t ? qty * v / t : 0 }));
  const out = {}; rows.forEach(r => out[r.k] = Math.floor(r.x));
  let left = qty - total(out);
  rows.sort((a, b) => (b.x % 1) - (a.x % 1));
  for (let i = 0; left > 0 && rows.length; i++, left--) out[rows[i % rows.length].k]++;
  return out;
}

class Factory {
  constructor(state) { this.s = state; }

  /* ---------- lookups ---------- */
  style(id) { return byId(this.s.styles, id); }
  party(id) { return byId(this.s.parties, id); }
  item(id) { return byId(this.s.items, id); }
  lot(id) { return byId(this.s.lots, id); }
  order(id) { return byId(this.s.orders, id); }
  nextId(kind, prefix) { return prefix + (this.s.seq[kind]++); }

  /* ---------- raw material stock ---------- */
  stock(itemId) { return r2(sum(this.s.moves.filter(m => m.item === itemId), m => m.qty)); }
  lastRate(itemId) {
    const buys = this.s.moves.filter(m => m.item === itemId && m.rate);
    return buys.length ? buys[buys.length - 1].rate : this.item(itemId).rate;
  }
  receive({ item, qty, rate, party, bill = '', date = today() }) {
    need(qty > 0, 'Enter the quantity received.');
    need(rate > 0, 'Enter the purchase rate.');
    this.s.moves.push({ date, item, qty: r2(qty), rate, ref: 'Purchase' + (bill ? ' ' + bill : ''), party });
  }
  adjust({ item, count, reason, date = today() }) {
    need(count >= 0, 'Enter the counted stock.');
    const diff = r2(count - this.stock(item));
    need(diff !== 0, 'The count matches the stock already shown.');
    this.s.moves.push({ date, item, qty: diff, ref: 'Stock count: ' + (reason || 'correction') });
  }

  /* ---------- finished goods ---------- */
  finished(styleId) {
    const out = {}; this.style(styleId).sizes.forEach(z => out[z] = 0);
    this.s.fg.filter(m => m.style === styleId).forEach(m => { out[m.size] = (out[m.size] || 0) + m.qty; });
    return out;
  }

  /* ---------- material needs and costing ---------- */
  bom(styleId, pcs) {
    const st = this.style(styleId);
    let kg = pcs * st.gm / 1000 / (1 - STAGES.knit.loss);
    if (ROUTES[st.route].stages.includes('dye')) kg /= 1 - STAGES.dye.loss;
    return [
      ...st.yarn.map(y => ({ item: y.item, qty: r2(kg * y.share) })),
      ...st.trims.map(t => ({ item: t.item, qty: r2(pcs * t.per) })),
    ];
  }
  shortages(styleId, pcs) {
    return this.bom(styleId, pcs).map(b => ({ ...b, have: this.stock(b.item) }))
      .filter(b => b.qty > b.have).map(b => ({ ...b, short: r2(b.qty - b.have) }));
  }
  // Material for several lines together, with 3% extra pieces for rejects.
  materialFor(lines) {
    const need = {};
    lines.forEach(l => {
      const pcs = sum(Object.values(l.sizes), q => Math.ceil(q * 1.03));
      if (pcs) this.bom(l.style, pcs).forEach(b => need[b.item] = r2((need[b.item] || 0) + b.qty));
    });
    return need;
  }
  // Orders not yet in production, as one list of lines.
  unplanned() {
    const alloc = this.allocation();
    return this.s.orders.filter(o => this.isOpen(o)).flatMap(o => this.orderInfo(o, alloc).toMake);
  }
  // What a buyer can be told while the order is still being typed in. Material
  // already needed by other unplanned orders is not counted as free.
  quote(lines) {
    lines = lines.filter(l => total(l.sizes) > 0);
    const need = this.materialFor(lines), held = this.materialFor(this.unplanned());
    const short = Object.entries(need).map(([item, qty]) => ({ item, short: r2(qty - Math.max(0, this.stock(item) - (held[item] || 0))) })).filter(x => x.short > 0);
    const days = Math.max(0, ...lines.map(l => sum(ROUTES[this.style(l.style).route].stages, k => STAGES[k].days)));
    return { ready: addDays(today(), days), short };
  }
  // Buy enough for every unplanned order and still keep the reorder level.
  toBuy() {
    const need = this.materialFor(this.unplanned());
    return this.s.items.map(i => {
      const have = this.stock(i.id), use = need[i.id] || 0, buy = Math.ceil(use + i.min - have);
      return { item: i.id, have, use, buy, cost: buy * this.lastRate(i.id) };
    }).filter(x => x.buy > 0);
  }
  costing(styleId) {
    const st = this.style(styleId), parts = { yarn: 0, trims: 0 };
    this.bom(styleId, 1000).forEach(b => {
      const k = st.yarn.some(y => y.item === b.item) ? 'yarn' : 'trims';
      parts[k] += b.qty * this.lastRate(b.item) / 1000;
    });
    parts.dyeing = ROUTES[st.route].stages.includes('dye') ? st.gm / 1000 / (1 - STAGES.dye.loss) * st.dyeRate : 0;
    parts.wages = sum(PIECE_OPS.filter(op => ROUTES[st.route].stages.includes(op)), op => st.rates[op] || 0);
    parts.overhead = (parts.yarn + parts.trims + parts.dyeing + parts.wages) * this.s.co.overhead / 100;
    const cost = sum(Object.values(parts));
    return { parts, cost, margin: st.price - cost, pct: st.price ? (st.price - cost) / st.price * 100 : 0 };
  }

  /* ---------- orders ---------- */
  addOrder({ party, lines, due, date = today(), po = '' }) {
    need(party, 'Choose a buyer.');
    need(due, 'Choose a delivery date.');
    need(due >= date, 'The delivery date is before the order date.');
    lines = lines.filter(l => total(l.sizes) > 0);
    need(lines.length, 'Enter a quantity for at least one size.');
    need(new Set(lines.map(l => l.style)).size === lines.length, 'The same style is listed twice. Put it on one line.');
    lines.forEach(l => Object.values(l.sizes).forEach(q => whole(q, 'Each quantity')));
    const o = { id: this.nextId('order', 'SO-'), party, po, date, due,
      lines: lines.map(l => ({ style: l.style, sizes: { ...l.sizes }, shipped: {}, price: l.price || this.style(l.style).price })) };
    this.s.orders.push(o);
    return o;
  }
  cancelOrder(id) {
    const o = this.order(id);
    need(!o.lines.some(l => total(l.shipped) > 0), 'Goods have already been sent on this order.');
    need(!this.s.lots.some(l => l.order === id && !l.done), 'Production is running for this order.');
    o.cancelled = true;
  }
  // Buyers often accept a few pieces less. This ends the order at what was sent.
  closeShort(id) {
    const o = this.order(id);
    need(o.lines.some(l => total(l.shipped) > 0), 'Nothing has been sent yet. Cancel the order instead.');
    o.closed = true;
  }
  balance(line) {
    const out = {};
    for (const z in line.sizes) out[z] = Math.max(0, line.sizes[z] - (line.shipped[z] || 0));
    return out;
  }
  isOpen(o) { return !o.cancelled && !o.closed && o.lines.some(l => total(this.balance(l)) > 0); }

  // Pieces packed for an order are kept for that order. Whatever is spare then
  // goes to the open orders with the earliest delivery dates.
  // Result: order id -> style id -> { size: pieces reserved }.
  allocation() {
    const pool = {}, out = {};
    this.s.styles.forEach(st => pool[st.id] = this.finished(st.id));
    const open = this.s.orders.filter(o => this.isOpen(o)).sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
    const give = limit => open.forEach(o => o.lines.forEach(l => {
      const bal = this.balance(l), got = ((out[o.id] ||= {})[l.style] ||= {});
      for (const z in bal) {
        const n = Math.max(0, Math.min(limit(o, l, z), bal[z] - (got[z] || 0), pool[l.style][z] || 0));
        got[z] = (got[z] || 0) + n; pool[l.style][z] -= n;
      }
    }));
    const packed = {};
    this.s.lots.filter(l => l.done && l.order).forEach(l => {
      for (const z in l.packed) { const k = [l.order, l.style, z].join('|'); packed[k] = (packed[k] || 0) + l.packed[z]; }
    });
    give((o, l, z) => (packed[[o.id, l.style, z].join('|')] || 0) - (l.shipped[z] || 0));
    give(() => Infinity);
    return out;
  }
  orderInfo(o, alloc = this.allocation()) {
    const qty = sum(o.lines, l => total(l.sizes)), shipped = sum(o.lines, l => total(l.shipped));
    const lots = this.s.lots.filter(l => l.order === o.id && !l.done);
    const got = alloc[o.id] || {}, ready = sum(Object.values(got), total);
    const toMake = o.lines.map(l => {
      const bal = this.balance(l), sizes = {};
      const making = {};
      lots.filter(x => x.style === l.style).forEach(x => { for (const z in x.plan) making[z] = (making[z] || 0) + x.plan[z]; });
      for (const z in bal) sizes[z] = Math.max(0, bal[z] - (got[l.style]?.[z] || 0) - (making[z] || 0));
      return { style: l.style, sizes };
    }).filter(x => total(x.sizes) > 0);
    const open = this.isOpen(o), t = today();
    let days = 0;
    if (open) {
      lots.forEach(l => days = Math.max(days, this.daysLeft(l)));
      toMake.forEach(x => days = Math.max(days, sum(ROUTES[this.style(x.style).route].stages, k => STAGES[k].days)));
    }
    const finish = addDays(t, days), slip = daysBetween(o.due, finish);
    const status = o.cancelled ? 'Cancelled' : o.closed ? 'Closed short' : !open ? 'Dispatched' : ready === qty - shipped ? 'Ready to send'
      : lots.length ? 'In production' : ready || shipped ? 'Part ready' : 'Not started';
    return { qty, shipped, ready, lots, toMake, open, status, finish, slip,
      late: open && o.due < t, risk: open && o.due >= t && slip > 0,
      value: sum(o.lines, l => total(l.sizes) * l.price) };
  }

  /* ---------- production lots ---------- */
  route(lot) { return ROUTES[this.style(lot.style).route].stages; }
  stageOf(lot) { return this.route(lot)[lot.step]; }
  planned(lot) { return total(lot.plan); }
  // Pieces a lot stands for, even while it is still counted in kg.
  pieces(lot) { return lot.unit === 'pcs' ? lot.qty : this.planned(lot); }
  daysLeft(lot) { return sum(this.route(lot).slice(lot.step), k => STAGES[k].days); }

  startLot({ style, plan, order = null, date = today() }) {
    need(style, 'Choose a style.');
    Object.values(plan).forEach(q => whole(q, 'Each quantity'));
    const pcs = total(plan);
    need(pcs > 0, 'Enter a quantity for at least one size.');
    const short = this.shortages(style, pcs);
    need(!short.length, 'Not enough material: ' + short.map(b => this.item(b.item).name + ' is short by ' + b.short.toLocaleString('en-IN') + ' ' + this.item(b.item).unit).join('; ') + '.');
    const id = this.nextId('lot', 'L-');
    const st = this.style(style), bom = this.bom(style, pcs);
    bom.forEach(b => this.s.moves.push({ date, item: b.item, qty: -b.qty, ref: 'Issued to ' + id }));
    const kg = r2(sum(bom.filter(b => st.yarn.some(y => y.item === b.item)), b => b.qty));
    const lot = { id, style, order, plan: { ...plan }, date, step: 0, qty: kg, unit: 'kg', log: [], done: false };
    this.s.lots.push(lot);
    return lot;
  }

  // What the "finish stage" form should suggest, and the most it may accept.
  expected(lot) {
    const st = this.style(lot.style), k = this.stageOf(lot), plan = this.planned(lot);
    const toPcs = k === 'cut' || (k === 'knit' && st.route === 'socks');
    if (toPcs) {
      const fits = Math.floor(lot.qty * 1000 / st.gm);
      return { unit: 'pcs', likely: Math.min(plan, fits), max: Math.floor(fits * 1.05) };
    }
    if (lot.unit === 'kg') return { unit: 'kg', likely: r2(lot.qty * (1 - STAGES[k].loss)), max: lot.qty };
    return { unit: 'pcs', likely: Math.floor(lot.qty * (1 - STAGES[k].loss)), max: lot.qty };
  }

  finishStage({ lot: id, out, sizes, date = today(), dyer, rate, due }) {
    const lot = this.lot(id), k = this.stageOf(lot), exp = this.expected(lot), route = this.route(lot);
    need(!lot.done, 'This lot is already finished.');
    if (k === 'pack') { Object.values(sizes).forEach(q => whole(q, 'Each quantity')); out = total(sizes); }
    need(out > 0, 'Enter the quantity that came out.');
    if (exp.unit === 'pcs') whole(out, 'Pieces');
    need(out <= exp.max, 'That is more than this lot can give. The most is ' + exp.max.toLocaleString('en-IN') + ' ' + exp.unit + '.');
    if (PIECE_OPS.includes(k)) {
      const booked = this.booked(lot.id, k);
      need(k !== 'cut' || booked <= out, 'Workers are already booked for ' + booked.toLocaleString('en-IN') + ' pieces in cutting.');
    }
    const next = route[lot.step + 1];
    if (next === 'dye') {
      need(dyer, 'Choose the dyer the fabric goes to.');
      need(due && due >= date, 'Choose the date the fabric is due back.');
    }
    const job = k === 'dye' ? this.s.jobs.find(j => j.lot === id && !j.back) : null;
    if (job) { job.back = date; job.recv = r2(out); }
    lot.log.push({ stage: k, in: lot.qty, inUnit: lot.unit, out, unit: exp.unit, date });
    lot.qty = out; lot.unit = exp.unit; lot.step++;
    if (next === 'dye') this.s.jobs.push({ id: this.nextId('job', 'JC-'), lot: id, party: dyer, sent: date, kg: out, rate: rate || this.style(lot.style).dyeRate, due, back: null, recv: null });
    if (!next) {
      lot.done = true;
      lot.packed = { ...sizes };
      for (const z in sizes) if (sizes[z]) this.s.fg.push({ date, style: lot.style, size: z, qty: sizes[z], ref: 'Packed from ' + id });
    }
    return lot;
  }

  /* ---------- piece-rate work ---------- */
  booked(lotId, op) { return sum(this.s.work.filter(w => w.lot === lotId && w.op === op), w => w.pcs); }
  // Pieces that can be paid for at an operation; null when the lot has not reached it.
  payable(lot, op) {
    const route = this.route(lot), at = route.indexOf(op);
    if (at < 0 || at > lot.step) return null;
    const log = lot.log.find(l => l.stage === op);
    if (log) return op === 'cut' ? log.out : log.in;
    return op === 'cut' ? this.planned(lot) : lot.qty;
  }
  bookWork({ worker, lot: id, op, pcs, date = today() }) {
    const lot = this.lot(id);
    need(worker, 'Choose a worker.');
    need(lot, 'Choose a lot.');
    need(pcs > 0, 'Enter the pieces done.');
    whole(pcs, 'Pieces');
    const cap = this.payable(lot, op);
    need(cap !== null, id + ' has not reached ' + STAGES[op].name.toLowerCase() + '.');
    const left = cap - this.booked(id, op);
    need(pcs <= left, 'Only ' + left.toLocaleString('en-IN') + ' pieces are left to book for ' + STAGES[op].name.toLowerCase() + ' on ' + id + '.');
    this.s.work.push({ worker, lot: id, op, pcs, date, rate: this.style(lot.style).rates[op], paid: null });
  }
  payWorker(id, date = today()) {
    const due = this.s.work.filter(w => w.worker === id && !w.paid);
    need(due.length, 'Nothing is due to this worker.');
    due.forEach(w => w.paid = date);
    return r2(sum(due, w => w.pcs * w.rate));
  }

  /* ---------- dispatch, invoices, payments ---------- */
  gstRate(price) { return price <= 2500 ? 5 : 18; }
  ship({ order: id, lines, date = today(), transport = '' }) {
    const o = this.order(id);
    lines = lines.filter(l => total(l.sizes) > 0);
    need(lines.length, 'Enter the pieces to send.');
    lines.forEach(l => {
      const line = o.lines.find(x => x.style === l.style), bal = this.balance(line), have = this.finished(l.style), nm = this.style(l.style).name;
      for (const z in l.sizes) {
        whole(l.sizes[z], 'Each quantity');
        need(l.sizes[z] <= bal[z], nm + ', size ' + z + ': only ' + bal[z] + ' pieces are left on the order.');
        need(l.sizes[z] <= have[z], nm + ', size ' + z + ': only ' + have[z] + ' pieces are in stock.');
      }
    });
    const y = parseDay(date), fy = y.getMonth() >= 3 ? y.getFullYear() : y.getFullYear() - 1;
    const no = 'INV/' + String(fy).slice(2) + '-' + String(fy + 1).slice(2) + '/' + String(this.s.seq.invoice++).padStart(4, '0');
    const buyer = this.party(o.party);
    const inv = { id: no, order: id, party: o.party, date, due: addDays(date, buyer.terms), transport,
      from: this.s.co.state, to: buyer.state, lines: [], paid: [] };
    lines.forEach(l => {
      const line = o.lines.find(x => x.style === l.style), st = this.style(l.style), qty = total(l.sizes);
      for (const z in l.sizes) if (l.sizes[z]) {
        line.shipped[z] = (line.shipped[z] || 0) + l.sizes[z];
        this.s.fg.push({ date, style: l.style, size: z, qty: -l.sizes[z], ref: 'Sent on ' + no });
      }
      inv.lines.push({ style: l.style, name: st.name, hsn: st.hsn, sizes: { ...l.sizes }, qty, price: line.price, gst: this.gstRate(line.price) });
    });
    this.s.invoices.push(inv);
    return inv;
  }
  invoiceSum(inv) {
    const taxable = r2(sum(inv.lines, l => l.qty * l.price)), local = inv.from === inv.to;
    const half = local ? r2(sum(inv.lines, l => l.qty * l.price * l.gst / 200)) : 0;
    const igst = local ? 0 : r2(sum(inv.lines, l => l.qty * l.price * l.gst / 100));
    const raw = taxable + half * 2 + igst, amount = Math.round(raw), paid = r2(sum(inv.paid, p => p.amt));
    return { taxable, local, cgst: half, sgst: half, igst, round: r2(amount - raw), amount, paid, due: r2(amount - paid) };
  }
  pay({ invoice, amt, mode, date = today() }) {
    const inv = byId(this.s.invoices, invoice), left = this.invoiceSum(inv).due;
    need(amt > 0, 'Enter the amount received.');
    need(amt <= left, 'Only ₹' + left.toLocaleString('en-IN') + ' is due on this invoice.');
    inv.paid.push({ date, amt: r2(amt), mode });
  }
}

/* ---------- amount in words, Indian system ---------- */
function inWords(n) {
  const a = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? '-' + a[x % 10] : '');
  const go = x => {
    for (const [size, word] of [[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand'], [100, 'hundred']])
      if (x >= size) return go(Math.floor(x / size)) + ' ' + word + (x % size ? ' ' + go(x % size) : '');
    return two(x);
  };
  const w = n ? go(n) : 'zero';
  return 'Rupees ' + w + ' only';
}

/* ---------- sample data, built with the same actions a user takes ---------- */
function sampleState() {
  const D = n => addDays(today(), n);
  const s = {
    v: 1,
    co: { name: 'Demo Hosiery Mills', address: 'Industrial Area, Ludhiana', state: '03', gstin: '03AAAAA0000A1Z5', overhead: 12 },
    seq: { order: 1041, lot: 301, job: 71, invoice: 118, style: 1, party: 1, worker: 1 },
    items: [
      { id: 'Y30', name: '30s combed cotton yarn', kind: 'Yarn', unit: 'kg', min: 400, rate: 285 },
      { id: 'Y24', name: '24s carded cotton yarn', kind: 'Yarn', unit: 'kg', min: 300, rate: 248 },
      { id: 'YLY', name: '40D spandex yarn', kind: 'Yarn', unit: 'kg', min: 25, rate: 410 },
      { id: 'YSK', name: 'Dyed cotton yarn for socks', kind: 'Yarn', unit: 'kg', min: 120, rate: 340 },
      { id: 'EL', name: 'Waist elastic, 32 mm', kind: 'Trims', unit: 'm', min: 2000, rate: 4.2 },
      { id: 'LB', name: 'Printed neck and size labels', kind: 'Trims', unit: 'pcs', min: 5000, rate: 0.35 },
      { id: 'PB', name: 'Poly bags', kind: 'Packing', unit: 'pcs', min: 10000, rate: 0.6 },
      { id: 'BX', name: 'Printed boxes, 10 pcs', kind: 'Packing', unit: 'pcs', min: 600, rate: 7.5 },
    ],
    styles: [
      { id: 'V101', name: 'Men\'s rib vest', hsn: '6109', route: 'garment', sizes: ['80', '85', '90', '95', '100'], gm: 98, price: 72, dyeRate: 62, yarn: [{ item: 'Y30', share: 1 }], trims: [{ item: 'LB', per: 1 }, { item: 'BX', per: 0.1 }], rates: { cut: 0.8, stitch: 4.5, check: 0.5, pack: 0.6 } },
      { id: 'B204', name: 'Men\'s trunk', hsn: '6107', route: 'garment', sizes: ['S', 'M', 'L', 'XL'], gm: 82, price: 84, dyeRate: 68, yarn: [{ item: 'Y30', share: 0.95 }, { item: 'YLY', share: 0.05 }], trims: [{ item: 'EL', per: 0.85 }, { item: 'LB', per: 1 }, { item: 'BX', per: 0.1 }], rates: { cut: 1, stitch: 6.5, check: 0.6, pack: 0.6 } },
      { id: 'T310', name: 'Round-neck T-shirt', hsn: '6109', route: 'garment', sizes: ['S', 'M', 'L', 'XL', 'XXL'], gm: 185, price: 148, dyeRate: 70, yarn: [{ item: 'Y24', share: 1 }], trims: [{ item: 'LB', per: 1 }, { item: 'PB', per: 1 }], rates: { cut: 1.5, stitch: 11, check: 0.8, pack: 1 } },
      { id: 'L412', name: 'Ladies\' legging', hsn: '6104', route: 'garment', sizes: ['M', 'L', 'XL', 'XXL'], gm: 210, price: 176, dyeRate: 75, yarn: [{ item: 'Y30', share: 0.94 }, { item: 'YLY', share: 0.06 }], trims: [{ item: 'EL', per: 0.8 }, { item: 'LB', per: 1 }, { item: 'PB', per: 1 }], rates: { cut: 1.4, stitch: 9, check: 0.8, pack: 1 } },
      { id: 'S520', name: 'Ankle socks, pair', hsn: '6115', route: 'socks', sizes: ['Kids', 'Ladies', 'Gents'], gm: 34, price: 31, dyeRate: 0, yarn: [{ item: 'YSK', share: 0.97 }, { item: 'YLY', share: 0.03 }], trims: [{ item: 'LB', per: 1 }, { item: 'PB', per: 1 }], rates: { stitch: 1.2, check: 0.3, pack: 0.5 } },
    ],
    parties: [
      { id: 'B1', kind: 'Buyer', name: 'Northline Garments', city: 'Delhi', state: '07', gstin: '07AAAAA0001A1Z5', phone: '555-0101', terms: 30 },
      { id: 'B2', kind: 'Buyer', name: 'Citywear Stores', city: 'Ludhiana', state: '03', gstin: '03AAAAA0002A1Z5', phone: '555-0102', terms: 15 },
      { id: 'B3', kind: 'Buyer', name: 'Coastal Innerwear Traders', city: 'Mumbai', state: '27', gstin: '27AAAAA0003A1Z5', phone: '555-0103', terms: 45 },
      { id: 'B4', kind: 'Buyer', name: 'Pinkcity Apparel', city: 'Jaipur', state: '08', gstin: '08AAAAA0004A1Z5', phone: '555-0104', terms: 30 },
      { id: 'S1', kind: 'Supplier', name: 'Malwa Spinners', city: 'Ludhiana', state: '03', gstin: '03AAAAA0005A1Z5', phone: '555-0105', terms: 30 },
      { id: 'S2', kind: 'Supplier', name: 'Trimline Accessories', city: 'Delhi', state: '07', gstin: '07AAAAA0006A1Z5', phone: '555-0106', terms: 15 },
      { id: 'J1', kind: 'Dyer', name: 'Sutlej Dyeing House', city: 'Ludhiana', state: '03', gstin: '03AAAAA0007A1Z5', phone: '555-0107', terms: 15 },
      { id: 'J2', kind: 'Dyer', name: 'Brightway Processors', city: 'Ludhiana', state: '03', gstin: '03AAAAA0008A1Z5', phone: '555-0108', terms: 15 },
    ],
    workers: [
      ['W1', 'Harpreet', 'cut'], ['W2', 'Ramesh', 'cut'], ['W3', 'Sunita', 'stitch'], ['W4', 'Meena', 'stitch'], ['W5', 'Imran', 'stitch'], ['W6', 'Kavita', 'stitch'],
      ['W7', 'Gurmeet', 'stitch'], ['W8', 'Pooja', 'check'], ['W9', 'Anil', 'check'], ['W10', 'Rekha', 'pack'], ['W11', 'Suresh', 'pack'],
    ].map(([id, name, op]) => ({ id, name, op })),
    orders: [], lots: [], jobs: [], work: [], moves: [], fg: [], invoices: [],
  };
  const f = new Factory(s);
  s.seq.party = 20; s.seq.worker = 12;

  const buy = (item, qty, rate, day, party, bill) => f.receive({ item, qty, rate, date: D(day), party, bill });
  buy('Y30', 1400, 282, -40, 'S1', '2207'); buy('Y24', 700, 245, -38, 'S1', '2214'); buy('YLY', 90, 410, -38, 'S1', '2215'); buy('YSK', 360, 340, -20, 'S1', '2290');
  buy('EL', 9000, 4.2, -36, 'S2', 'T-88'); buy('LB', 30000, 0.35, -36, 'S2', 'T-88'); buy('PB', 18000, 0.6, -36, 'S2', 'T-89'); buy('BX', 2000, 7.5, -36, 'S2', 'T-89');
  buy('Y30', 500, 288, -14, 'S1', '2331');

  const extra = (sizes, by = 1.03) => Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, Math.ceil(v * by)]));
  const book = (lot, op, pcs, from, to) => {
    const crew = s.workers.filter(w => w.op === op), days = Math.max(1, daysBetween(from, to));
    const slots = [];
    for (let d = 1; d <= days; d++) crew.forEach((w, i) => slots.push([w.id, addDays(from, d), 10 + (i * 3 + d * 2) % 5]));
    const weight = sum(slots, x => x[2]); let left = pcs;
    slots.forEach(([worker, date, w], i) => {
      const n = i === slots.length - 1 ? left : Math.min(left, Math.round(pcs * w / weight));
      if (n > 0) f.bookWork({ worker, lot: lot.id, op, pcs: n, date });
      left -= n;
    });
  };
  // Moves a lot along: one finishing day for each stage, with a little real-life loss.
  const run = (lot, days, dyer = 'J1') => {
    let prev = lot.date;
    days.forEach((day, i) => {
      const k = f.stageOf(lot), e = f.expected(lot), date = D(day);
      if (PIECE_OPS.includes(k)) book(lot, k, k === 'cut' ? e.likely : lot.qty, prev, date);
      const wobble = k === 'cut' || k === 'pack' ? 1 : 1 - ((i * 7 + s.lots.length * 3) % 5) / 1000;
      const out = e.unit === 'kg' ? r2(e.likely * wobble) : Math.floor(e.likely * wobble);
      f.finishStage({ lot: lot.id, out, sizes: k === 'pack' ? spread(lot.plan, out) : undefined, date, dyer, due: addDays(date, 5) });
      prev = date;
    });
    return lot;
  };
  const order = (party, day, due, po, ...lines) => f.addOrder({ party, date: D(day), due: D(due), po, lines: lines.map(([style, q]) => ({ style, sizes: Object.fromEntries(f.style(style).sizes.map((z, i) => [z, q[i]])) })) });
  const lotFor = (o, i, day, by) => f.startLot({ style: o.lines[i].style, plan: extra(o.lines[i].sizes, by), order: o.id, date: D(day) });
  const send = (o, day, share = 1, transport = 'By road') => f.ship({ order: o.id, date: D(day), transport, lines: o.lines.map(l => ({ style: l.style, sizes: Object.fromEntries(Object.entries(f.balance(l)).map(([z, q]) => [z, Math.min(Math.floor(q * share), f.finished(l.style)[z])])) })) });

  const o1 = order('B1', -34, -8, 'NG/771', ['V101', [300, 500, 700, 600, 300]]);
  run(lotFor(o1, 0, -33), [-30, -25, -23, -18, -16, -14]);
  const i1 = send(o1, -13); f.pay({ invoice: i1.id, amt: 100000, mode: 'NEFT', date: D(-4) });

  const o2 = order('B2', -30, -3, '', ['T310', [200, 400, 450, 300, 150]]);
  run(lotFor(o2, 0, -29, 1.04), [-26, -21, -19, -13, -11, -9], 'J2');
  const i2 = send(o2, -18 + 10, 0.6); i2.due = D(-1);

  const o3 = order('B3', -21, 4, 'CIT-409', ['B204', [500, 900, 900, 500]]);
  run(lotFor(o3, 0, -20), [-17, -11, -9, -2]);

  const o4 = order('B4', -17, 5, 'PA/118', ['L412', [400, 600, 500, 300]]);
  run(lotFor(o4, 0, -15), [-7], 'J2');
  s.jobs[s.jobs.length - 1].due = D(-1);

  const o5 = order('B1', -14, 9, 'NG/802', ['S520', [1500, 2000, 1500]]);
  const l5 = run(lotFor(o5, 0, -8), [-4]);
  book(l5, 'stitch', 3400, D(-4), D(0));

  const o6 = order('B3', -10, 13, 'CIT-415', ['V101', [400, 700, 900, 700, 300]], ['B204', [300, 600, 600, 300]]);
  run(lotFor(o6, 0, -9), [-6, -1]);
  lotFor(o6, 1, -1);

  const o7 = order('B2', -22, 2, '', ['V101', [150, 250, 300, 200, 100]]);
  run(lotFor(o7, 0, -21), [-18, -13, -12, -8, -6, -3]);

  order('B4', -2, 22, 'PA/124', ['T310', [300, 600, 700, 500, 300]]);

  // Everything earned before the last seven days has been paid.
  s.work.forEach(w => { if (w.date < D(-6)) w.paid = D(-6); });
  return s;
}

const Model = { STAGES, ROUTES, PIECE_OPS, STATES, Factory, sampleState, spread, total, sum, r2, need, inWords, today, addDays, daysBetween, parseDay };
if (typeof module !== 'undefined') module.exports = Model;
else globalThis.Model = Model;
