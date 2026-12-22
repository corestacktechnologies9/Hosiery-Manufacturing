'use strict';
{
const { STAGES, ROUTES, PIECE_OPS, STATES, Factory, sampleState, spread, total, sum, need, inWords, today, addDays, daysBetween, parseDay } = Model;
const KEY = 'hosiery-demo-v1';
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const main = $('#main'), dlg = $('#dlg'), toast = $('#toast');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n, d = 0) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d });
const rs = (n, d = 0) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const day = s => s ? parseDay(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const short = s => parseDay(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const pcs = n => num(n) + (n === 1 ? ' pc' : ' pcs');
const days = n => n + (n === 1 ? ' day' : ' days');
const qtyOf = (n, unit) => unit === 'kg' ? num(n, 1) + ' kg' : num(n) + ' ' + unit;
const tag = (text, kind = '') => `<span class="tag ${kind}">${esc(text)}</span>`;
const act = (label, name, arg = '', cls = '') => `<button type="button" class="${cls}" data-act="${name}" data-arg="${esc(arg)}">${esc(label)}</button>`;
const opts = (list, pick) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(pick) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const field = (id, label, value = '', extra = 'type="text"') => `<label for="${id}">${esc(label)}<input id="${id}" value="${esc(value)}" ${extra}></label>`;
const pick = (id, label, list, value) => `<label for="${id}">${esc(label)}<select id="${id}">${opts(list, value)}</select></label>`;
const NUM = 'type="number" inputmode="decimal" min="0" step="any"', INT = 'type="number" inputmode="numeric" min="0" step="1"';
const val = id => $('#' + id, dlg).value.trim();
const numVal = id => Number(val(id) || 0);

let F, undoState = null, toastTimer, submit = null;
const ui = { find: '', orders: 'Open', stock: 'Materials' };

/* ---------- saving ---------- */
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(F.s)); } catch { /* private window: works until closed */ } };
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return s; } catch { /* fall through to sample data */ }
  return sampleState();
}
// Every change goes through here, so a failed action changes nothing and a good one can be undone.
function commit(fn, message) {
  const before = JSON.stringify(F.s);
  let result;
  try { result = fn(); } catch (e) { F = new Factory(JSON.parse(before)); throw e; }
  undoState = before; save(); render();
  say(typeof message === 'function' ? message(result) : message, true);
  return result;
}
function say(text, undo = false) {
  toast.innerHTML = `<span>${esc(text)}</span>` + (undo ? act('Undo', 'undo') : '');
  toast.hidden = false; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.hidden = true, 8000);
}

/* ---------- shared pieces ---------- */
// cols: [heading, cell html, is number]
function table(id, cols, rows, none, foot = '') {
  if (!rows.length) return `<p class="empty">${esc(none)}</p>`;
  return `<div class="card tight"><table class="stack" id="${id}"><thead><tr>${cols.map(c => `<th${c[2] ? ' class="n"' : ''}>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${cols.map(c => `<td data-l="${esc(c[0])}"${c[2] ? ' class="n"' : ''}>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody>${foot}</table></div>`;
}
const head = (title, text, buttons = '') => `<div class="top"><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div><div class="row">${buttons}</div></div>`;
const search = label => `<input id="find" type="search" aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(ui.find)}">`;
const hit = (...words) => words.join(' ').toLowerCase().includes(ui.find.trim().toLowerCase());
const chips = (key, list) => `<div class="chips">${list.map(x => `<button type="button" data-act="chip" data-arg="${key}:${esc(x)}" aria-pressed="${ui[key] === x}">${esc(x)}</button>`).join('')}</div>`;
const link = (label, name, arg) => act(label, name, arg, 'link');
const sizeText = sizes => Object.entries(sizes).filter(x => x[1]).map(([z, q]) => z + ': ' + num(q)).join(', ');
const partyOpts = kind => F.s.parties.filter(p => p.kind === kind).map(p => [p.id, p.name + ', ' + p.city]);
const sizeInputs = (name, sizes) => `<div class="sizes">${Object.entries(sizes).map(([z, q]) => `<label>${esc(z)}<input ${INT} data-size="${esc(z)}" data-set="${esc(name)}" id="z-${esc(name)}-${esc(z)}" value="${q || ''}"></label>`).join('')}</div>`;
const readSizes = name => Object.fromEntries($$('[data-set]', dlg).filter(i => i.dataset.set === name).map(i => [i.dataset.size, Number(i.value || 0)]));
function orderTag(i) {
  if (i.status === 'Dispatched') return tag('Dispatched', 'ok');
  if (!i.open) return tag(i.status);
  return tag(i.status, i.status === 'Ready to send' ? 'ok' : i.status === 'Not started' ? 'wait' : '');
}
const dueText = (o, i) => `${day(o.due)}${i.late ? `<small class="hot-t">${days(daysBetween(o.due, today()))} late</small>` : i.risk ? `<small class="hot-t">Likely ${days(i.slip)} late</small>` : ''}`;

/* ---------- things that need attention ---------- */
function alerts() {
  const t = today(), alloc = F.allocation(), out = [];
  F.s.orders.forEach(o => {
    const i = F.orderInfo(o, alloc), who = F.party(o.party).name;
    if (i.late) out.push({ page: 'orders', n: 100 + daysBetween(o.due, t), text: `${o.id} for ${who} is ${days(daysBetween(o.due, t))} late`, sub: i.status === 'Ready to send' ? pcs(i.ready) + ' packed and waiting' : i.status, btn: ['Open', 'order', o.id] });
    else if (i.risk) out.push({ page: 'orders', n: 60 + i.slip, text: `${o.id} for ${who} may be ${days(i.slip)} late`, sub: `Due ${short(o.due)}, likely ready ${short(i.finish)}`, btn: ['Open', 'order', o.id] });
    else if (i.toMake.length) out.push({ page: '', n: 30, text: `${o.id} for ${who} needs a production plan`, sub: `${pcs(sum(i.toMake, x => total(x.sizes)))} still to make by ${short(o.due)}`, btn: ['Plan', 'newLot', o.id + ':' + i.toMake[0].style] });
    else if (i.open && i.status === 'Ready to send') out.push({ page: '', n: 20, text: `${o.id} for ${who} is ready to send`, sub: 'Due ' + short(o.due), btn: ['Send', 'ship', o.id] });
  });
  F.s.jobs.filter(j => !j.back && j.due < t).forEach(j => out.push({ page: 'jobwork', n: 80, text: `${F.party(j.party).name} has not returned ${j.lot}`, sub: `${num(j.kg, 1)} kg, due back ${short(j.due)}`, btn: ['Receive', 'finish', j.lot] }));
  F.s.items.filter(i => F.stock(i.id) < i.min).forEach(i => out.push({ page: 'stock', n: 40, text: `${i.name} is low`, sub: `${qtyOf(F.stock(i.id), i.unit)} left, reorder at ${qtyOf(i.min, i.unit)}`, btn: ['Receive', 'receive', i.id] }));
  F.s.invoices.forEach(v => { const m = F.invoiceSum(v); if (m.due > 0 && v.due < t) out.push({ page: 'invoices', n: 50, text: `${F.party(v.party).name} owes ${rs(m.due)}`, sub: `${v.id}, ${days(daysBetween(v.due, t))} overdue`, btn: ['Record payment', 'pay', v.id] }); });
  return out.sort((a, b) => b.n - a.n);
}

const ICONS = {
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', orders: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3', production: 'M3 21V10l6 4v-4l6 4V4h6v17zM8 18h1M13 18h1',
  jobwork: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', stock: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8', wages: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 4a4 4 0 0 1 0 7M18 14c2 1 4 4 4 7',
  invoices: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6', styles: 'M8 3L3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z', parties: 'M4 21V5h10v16M14 10h6v11M2 21h20M8 9h2M8 13h2M8 17h2', reports: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
};

/* ---------- pages ---------- */
const PAGES = {
  overview: ['Overview', () => {
    const al = alerts(), t = today(), live = F.s.lots.filter(l => !l.done);
    const at = Object.keys(STAGES).map(k => {
      const lots = live.filter(l => F.stageOf(l) === k);
      return { k, lots, n: sum(lots, l => F.pieces(l)), stuck: k === 'dye' && F.s.jobs.some(j => !j.back && j.due < t) };
    });
    const top = Math.max(1, ...at.map(a => a.n));
    const rows = F.s.orders.map(o => ({ o, i: F.orderInfo(o) })).filter(r => r.i.open).sort((a, b) => a.o.due.localeCompare(b.o.due));
    const late = rows.filter(r => r.i.late).length, risk = rows.filter(r => r.i.risk).length;
    const owed = sum(F.s.invoices, v => F.invoiceSum(v).due), overdue = sum(F.s.invoices.filter(v => v.due < t), v => F.invoiceSum(v).due);
    const unpaid = F.s.work.filter(w => !w.paid), wages = sum(unpaid, w => w.pcs * w.rate);
    const span = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)).map(d => ({ d, n: sum(F.s.work.filter(w => w.op === 'stitch' && w.date === d), w => w.pcs) }));
    const max = Math.max(1, ...span.map(x => x.n));
    const fact = (label, value, note, hot) => `<div class="card"><span>${label}</span><b>${value}</b><small${hot ? ' class="hot-t"' : ''}>${note}</small></div>`;
    return head('Overview', day(t), act('Start a lot', 'newLot') + act('New order', 'newOrder', '', 'go')) +
      `<section class="sec facts" style="padding-top:0">${
        fact('Open orders', rows.length, late || risk ? [late && late + ' late', risk && risk + ' at risk'].filter(Boolean).join(', ') : 'All on time', late || risk)}${
        fact('Pieces in production', num(sum(at, a => a.n)), `${live.length} lots running`)}${
        fact('To collect', rs(owed), overdue ? rs(overdue) + ' overdue' : 'Nothing overdue', overdue)}${
        fact('Wages to pay', rs(wages), new Set(unpaid.map(w => w.worker)).size + ' workers')}</section>
      <div class="sec two" style="padding-block:2px"><section class="card"><h2>Pieces at each stage</h2><div class="stages">${at.map(a => `<button type="button" data-act="go" data-arg="production" class="${a.stuck ? 'stuck' : ''}"><span>${STAGES[a.k].name}</span><div><i style="width:${a.n / top * 100}%"></i></div><b>${num(a.n)}</b>${a.stuck ? '<small class="hot-t">Overdue from the dyer</small>' : ''}</button>`).join('')}</div></section>
      <section class="card"><div class="head2"><h2>Needs attention</h2>${al.length > 5 ? `<small>Top 5 of ${al.length}</small>` : ''}</div>${al.length ? `<ul class="todo">${al.slice(0, 5).map(a => `<li><div><h3>${esc(a.text)}</h3><small>${esc(a.sub)}</small></div>${act(...a.btn)}</li>`).join('')}</ul>` : '<p class="mute">Nothing needs action right now.</p>'}</section></div>
      <div class="sec two"><section class="card"><div class="head2"><h2>Next deliveries</h2><a href="#orders">All orders</a></div>${rows.length ? `<table><thead><tr><th>Order</th><th>Delivery</th><th>Status</th></tr></thead><tbody>${rows.slice(0, 5).map(r => `<tr><td>${link(r.o.id, 'order', r.o.id)}<small>${esc(F.party(r.o.party).name)}</small></td><td>${dueText(r.o, r.i)}</td><td>${orderTag(r.i)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">No open orders.</p>'}</section>
      <section class="card"><h2>Pieces stitched each day</h2><p class="read mute" id="colRead">Last 14 days. Point at a bar for its count.</p>
      <div class="cols">${span.map(x => `<button type="button" data-read="${short(x.d)}: ${pcs(x.n)}" aria-label="${short(x.d)}: ${pcs(x.n)}"><i style="height:${x.n / max * 100}%"></i></button>`).join('')}</div>
      <div class="axis"><span>${short(span[0].d)}</span><span>Best day ${num(max)}</span><span>Today</span></div></section></div>`;
  }],

  orders: ['Orders', () => {
    const alloc = F.allocation();
    const rows = F.s.orders.map(o => ({ o, i: F.orderInfo(o, alloc) })).filter(({ o, i }) => (ui.orders === 'All' || (ui.orders === 'Open') === i.open) && hit(o.id, o.po, F.party(o.party).name, ...o.lines.map(l => l.style + ' ' + F.style(l.style).name)))
      .sort((a, b) => a.o.due.localeCompare(b.o.due));
    return head('Orders', 'Buyer orders by delivery date, with what is packed, sent and still to be made.', act('New order', 'newOrder', '', 'go')) +
      `<div class="sec"><div class="bar">${search('Search buyer, order or style')}${chips('orders', ['Open', 'Closed', 'All'])}</div>${table('orderList', [
        ['Order', r => link(r.o.id, 'order', r.o.id) + `<small>${esc(r.o.po)}</small>`],
        ['Buyer', r => esc(F.party(r.o.party).name)],
        ['Styles', r => r.o.lines.map(l => esc(F.style(l.style).name)).join('<br>')],
        ['Pieces', r => num(r.i.qty), 1],
        ['Packed or sent', r => `${num(r.i.shipped + r.i.ready)}<div class="track"><i style="width:${(r.i.shipped + r.i.ready) / r.i.qty * 100}%"></i></div>`],
        ['Delivery', r => dueText(r.o, r.i)],
        ['Status', r => orderTag(r.i)],
      ], rows, 'No orders match. Clear the search or add a new order.')}</div>`;
  }],

  production: ['Production', () => {
    const live = F.s.lots.filter(l => !l.done), t = today();
    const card = l => {
      const k = F.stageOf(l), st = F.style(l.style), job = F.s.jobs.find(j => j.lot === l.id && !j.back), od = job && job.due < t;
      const cap = PIECE_OPS.includes(k) ? F.payable(l, k) : 0, done = cap ? F.booked(l.id, k) : 0;
      return `<article class="lot ${od ? 'hot' : ''}"><header><h3>${link2(l.id, l.id)} ${esc(st.name)}</h3><span>${l.order ? esc(l.order) : 'For stock'}</span></header>
        <p>${qtyOf(l.qty, l.unit)}${l.unit === 'kg' ? ` <span class="mute">for ${pcs(F.planned(l))}</span>` : ''}</p>
        ${job ? `<p class="${od ? 'hot-t' : 'mute'}">At ${esc(F.party(job.party).name)}, due back ${short(job.due)}</p>` : ''}
        ${cap ? `<div><small>${num(done)} of ${num(cap)} booked to workers</small><div class="track"><i style="width:${done / cap * 100}%"></i></div></div>` : ''}
        <div class="row">${act(job ? 'Receive fabric' : 'Finish ' + STAGES[k].name.toLowerCase(), 'finish', l.id, 'go')}${cap && done < cap ? act('Book work', 'work', l.id + ':' + k) : ''}</div></article>`;
    };
    const link2 = (label, id) => `<a href="#production" data-act="lot" data-arg="${esc(id)}">${esc(label)}</a>`;
    const past = F.s.lots.filter(l => l.done).reverse();
    return head('Production', 'Each lot is a batch of one style. Finish a stage to weigh or count what came out and pass it on.', act('Start a lot', 'newLot', '', 'go')) +
      `<div class="sec board">${Object.keys(STAGES).map(k => { const lots = live.filter(l => F.stageOf(l) === k); return `<section><h2>${STAGES[k].name}<small>${lots.length ? num(sum(lots, l => F.pieces(l))) + ' pcs' : ''}</small></h2>${lots.map(card).join('') || '<p class="mute">No lots here.</p>'}</section>`; }).join('')}</div>
      <section class="sec"><h2>Finished lots</h2>${table('doneLots', [
        ['Lot', l => link(l.id, 'lot', l.id)], ['Style', l => esc(F.style(l.style).name)], ['Order', l => esc(l.order || 'For stock')],
        ['Planned', l => num(F.planned(l)), 1], ['Packed', l => num(l.qty), 1], ['Finished', l => day(l.log[l.log.length - 1].date)],
      ], past, 'No lots are finished yet.')}</section>`;
  }],

  jobwork: ['Dyeing job work', () => {
    const t = today(), rows = [...F.s.jobs].reverse();
    return head('Dyeing job work', 'Fabric sent to outside dyers, what came back, and how much weight was lost.') + `<div class="sec">${table('jobList', [
      ['Challan', j => esc(j.id)], ['Dyer', j => esc(F.party(j.party).name)], ['Lot', j => link(j.lot, 'lot', j.lot) + `<small>${esc(F.style(F.lot(j.lot).style).name)}</small>`],
      ['Sent', j => `${num(j.kg, 1)} kg<small>${short(j.sent)}</small>`, 1],
      ['Received', j => j.back ? `${num(j.recv, 1)} kg<small>${short(j.back)}</small>` : '', 1],
      ['Loss', j => j.back ? num((1 - j.recv / j.kg) * 100, 1) + '%' : '', 1],
      ['Charge', j => `${rs(j.kg * j.rate)}<small>${rs(j.rate, 2)} per kg</small>`, 1],
      ['Status', j => j.back ? tag('Received', 'ok') : j.due < t ? tag(days(daysBetween(j.due, t)) + ' overdue', 'hot') : tag('Due ' + short(j.due), 'wait')],
      ['', j => j.back ? '' : act('Receive', 'finish', j.lot)],
    ], rows, 'No fabric has been sent out yet. It is sent when a lot finishes knitting.')}</div>`;
  }],

  stock: ['Stock', () => {
    const mats = F.s.items.filter(i => hit(i.name, i.kind)), styles = F.s.styles.filter(s => hit(s.id, s.name));
    const body = ui.stock === 'Materials' ? table('matList', [
      ['Material', i => esc(i.name) + `<small>${esc(i.kind)}</small>`],
      ['In stock', i => qtyOf(F.stock(i.id), i.unit), 1], ['Reorder at', i => qtyOf(i.min, i.unit), 1],
      ['Last rate', i => rs(F.lastRate(i.id), 2), 1], ['Value', i => rs(F.stock(i.id) * F.lastRate(i.id)), 1],
      ['Level', i => F.stock(i.id) < i.min ? tag('Low', 'hot') : tag('Enough', 'ok')],
      ['', i => `<div class="row">${act('Receive', 'receive', i.id)}${act('Count', 'count', i.id, 'flat')}</div>`],
    ], mats, 'No material matches the search.', `<tfoot><tr><td colspan="4">Total value</td><td class="n">${rs(sum(mats, i => F.stock(i.id) * F.lastRate(i.id)))}</td><td colspan="2"></td></tr></tfoot>`)
      : ui.stock === 'Finished goods' ? table('fgList', [
        ['Style', s => esc(s.name) + `<small>${esc(s.id)}</small>`], ['Pieces by size', s => esc(sizeText(F.finished(s.id)) || 'None')],
        ['Total', s => num(total(F.finished(s.id))), 1], ['Reserved', s => num(sum(Object.values(F.allocation()), a => total(a[s.id] || {}))), 1],
        ['Value at cost', s => rs(total(F.finished(s.id)) * F.costing(s.id).cost), 1],
      ], styles, 'No style matches the search.')
      : table('moveList', [['Date', m => day(m.date)], ['Material', m => esc(F.item(m.item).name)], ['Quantity', m => (m.qty > 0 ? '+' : '') + qtyOf(m.qty, F.item(m.item).unit), 1], ['Reason', m => esc(m.ref) + (m.party ? `<small>${esc(F.party(m.party).name)}</small>` : '')]],
        F.s.moves.filter(m => hit(F.item(m.item).name, m.ref)).map((m, i) => ({ ...m, i })).sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i), 'No movement matches the search.');
    return head('Stock', 'Yarn, trims and packed goods. Starting a lot issues its material from here.', act('Receive material', 'receive', '', 'go')) +
      `<div class="sec"><div class="bar">${search('Search stock')}${chips('stock', ['Materials', 'Finished goods', 'Movements'])}</div>${body}</div>`;
  }],

  wages: ['Workers and wages', () => {
    const rows = F.s.workers.map(w => { const all = F.s.work.filter(x => x.worker === w.id), due = all.filter(x => !x.paid); return { w, today: sum(all.filter(x => x.date === today()), x => x.pcs), n: sum(due, x => x.pcs), amt: sum(due, x => x.pcs * x.rate), all: sum(all, x => x.pcs * x.rate) }; });
    const recent = F.s.work.map((w, i) => ({ ...w, i })).sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i).slice(0, 12);
    return head('Workers and wages', 'Piece-rate work by lot. A lot cannot be booked for more pieces than it holds.', act('Add worker', 'newWorker') + act('Book work', 'work', '', 'go')) +
      `<div class="sec">${table('wageList', [
        ['Worker', r => esc(r.w.name) + `<small>${STAGES[r.w.op].name}</small>`], ['Pieces today', r => num(r.today), 1], ['Unpaid pieces', r => num(r.n), 1],
        ['To pay', r => rs(r.amt), 1], ['Earned in all', r => rs(r.all), 1], ['', r => r.amt ? act('Pay', 'payWorker', r.w.id) : ''],
      ], rows, 'No workers yet.', `<tfoot><tr><td colspan="3">Total to pay</td><td class="n">${rs(sum(rows, r => r.amt))}</td><td colspan="2"></td></tr></tfoot>`)}</div>
      <section class="sec"><h2>Latest entries</h2>${table('workList', [['Date', w => day(w.date)], ['Worker', w => esc(F.s.workers.find(x => x.id === w.worker).name)], ['Lot', w => link(w.lot, 'lot', w.lot)], ['Work', w => STAGES[w.op].name], ['Pieces', w => num(w.pcs), 1], ['Rate', w => rs(w.rate, 2), 1], ['Amount', w => rs(w.pcs * w.rate), 1]], recent, 'No work is booked yet.')}</section>`;
  }],

  invoices: ['Invoices', () => {
    const rows = F.s.invoices.filter(v => hit(v.id, v.order, F.party(v.party).name)).map(v => ({ v, m: F.invoiceSum(v) })).reverse();
    return head('Invoices', 'A GST invoice is made each time goods are sent. Record payments here.', act('Send goods', 'ship', '', 'go')) + `<div class="sec"><div class="bar">${search('Search invoice or buyer')}</div>${table('invList', [
      ['Invoice', r => link(r.v.id, 'invoice', r.v.id) + `<small>${day(r.v.date)}</small>`], ['Buyer', r => esc(F.party(r.v.party).name) + `<small>${esc(r.v.order)}</small>`],
      ['Amount', r => rs(r.m.amount), 1], ['Received', r => rs(r.m.paid), 1], ['Balance', r => rs(r.m.due), 1],
      ['Status', r => !r.m.due ? tag('Paid', 'ok') : r.v.due < today() ? tag(days(daysBetween(r.v.due, today())) + ' overdue', 'hot') : tag('Due ' + short(r.v.due), 'wait')],
      ['', r => r.m.due ? act('Record payment', 'pay', r.v.id) : ''],
    ], rows, 'No invoices match. Send goods on an order to make one.')}</div>`;
  }],

  styles: ['Styles and costing', () => head('Styles and costing', `Cost of one piece from the latest yarn rate, trims, dyeing, piece rates and ${num(F.s.co.overhead, 1)}% overhead.`, act('Add style', 'style', '', 'go')) + `<div class="sec">${table('styleList', [
      ['Style', s => link(s.name, 'style', s.id) + `<small>${esc(s.id)}, HSN ${esc(s.hsn)}</small>`], ['Fabric', s => num(s.gm) + ' g', 1],
      ...[['Yarn', 'yarn'], ['Trims', 'trims'], ['Dyeing', 'dyeing'], ['Wages', 'wages'], ['Overhead', 'overhead']].map(([t, k]) => [t, s => rs(F.costing(s.id).parts[k], 2), 1]),
      ['Cost', s => `<b>${rs(F.costing(s.id).cost, 2)}</b>`, 1], ['Price', s => rs(s.price, 2), 1],
      ['Margin', s => { const c = F.costing(s.id); return `<span class="${c.margin < 0 ? 'hot-t' : ''}">${num(c.pct, 1)}%</span>`; }, 1],
    ], F.s.styles, 'No styles yet.')}</div>`],

  parties: ['Buyers and suppliers', () => head('Buyers and suppliers', 'Buyers, yarn and trim suppliers, and dyers. The state decides whether CGST and SGST or IGST applies.', act('Add party', 'party', '', 'go')) + `<div class="sec"><div class="bar">${search('Search name or city')}</div>${table('partyList', [
      ['Name', p => link(p.name, 'party', p.id)], ['Type', p => esc(p.kind)], ['City', p => esc(p.city) + `<small>${esc(STATES[p.state])}</small>`], ['GSTIN', p => esc(p.gstin)], ['Phone', p => esc(p.phone)],
      ['Credit', p => days(p.terms), 1], ['Balance to collect', p => p.kind === 'Buyer' ? rs(sum(F.s.invoices.filter(v => v.party === p.id), v => F.invoiceSum(v).due)) : '', 1],
    ], F.s.parties.filter(p => hit(p.name, p.city, p.kind)), 'Nobody matches the search.')}</div>`],

  reports: ['Reports', () => {
    const t = today(), logs = F.s.lots.flatMap(l => l.log.map(g => ({ ...g, lot: l })));
    const loss = Object.keys(STAGES).map(k => {
      const g = logs.filter(x => x.stage === k && (x.unit === x.inUnit));
      return { k, pct: g.length ? (1 - sum(g, x => x.out) / sum(g, x => x.in)) * 100 : null };
    }).filter(x => x.pct !== null);
    const top = Math.max(0.1, ...loss.map(x => x.pct));
    const margins = F.s.styles.map(s => ({ s, c: F.costing(s.id) })).sort((a, b) => b.c.pct - a.c.pct), mTop = Math.max(1, ...margins.map(x => Math.abs(x.c.pct)));
    const buyers = F.s.parties.filter(p => p.kind === 'Buyer').map(p => {
      const age = [0, 0, 0, 0];
      F.s.invoices.filter(v => v.party === p.id).forEach(v => { const d = daysBetween(v.due, t); age[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3] += F.invoiceSum(v).due; });
      return { p, age, sales: sum(F.s.invoices.filter(v => v.party === p.id), v => F.invoiceSum(v).taxable) };
    });
    return head('Reports', 'Where weight and pieces are lost, which styles earn most, and who owes money.') +
      `<div class="sec two"><section class="card"><h2>Loss at each stage</h2><div class="hb">${loss.map(x => `<span>${STAGES[x.k].name}</span><div><i style="width:${Math.max(0, x.pct) / top * 100}%"></i></div><b>${num(x.pct, 1)}%</b>`).join('')}</div><p class="mute" style="margin-top:10px">Knitting and dyeing by weight, later stages by pieces. Cutting turns weight into pieces, so it is left out, as is socks knitting.</p></section>
      <section class="card"><h2>Margin by style</h2><div class="hb">${margins.map(x => `<span>${esc(x.s.name)}</span><div><i class="${x.c.pct < 0 ? 'neg' : ''}" style="width:${Math.abs(x.c.pct) / mTop * 100}%"></i></div><b>${num(x.c.pct, 1)}%</b>`).join('')}</div></section></div>
      <section class="sec"><h2>Money to collect by age</h2>${table('ageList', [['Buyer', r => esc(r.p.name)], ['Sales before tax', r => rs(r.sales), 1], ...['Not due', '1 to 30 days', '31 to 60 days', 'Over 60 days'].map((h, i) => [h, r => rs(r.age[i]), 1]), ['Total', r => `<b>${rs(sum(r.age))}</b>`, 1]], buyers, 'No buyers yet.')}</section>`;
  }],
};

function render() {
  const id = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
  const badge = {}; alerts().forEach(a => a.page && (badge[a.page] = (badge[a.page] || 0) + 1));
  $('#brand').textContent = F.s.co.name;
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, p]) => `<a href="#${k}"${k === id ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>${p[0]}${badge[k] ? `<b aria-label="${badge[k]} need attention">${badge[k]}</b>` : ''}</a>`).join('');
  const nav = $('#nav'), now = $('[aria-current]', nav); nav.scrollLeft = now.offsetLeft - nav.offsetLeft - 60;
  main.innerHTML = PAGES[id][1]();
}

/* ---------- dialogs ---------- */
function open(title, body, label, onSubmit, extra = '') {
  submit = onSubmit;
  dlg.innerHTML = `<form novalidate><div class="head"><h2 id="dlgTitle">${esc(title)}</h2>${act('Close', 'close', '', 'flat')}</div>${body}<p class="err" role="alert"></p><div class="row end">${extra}${label ? `<button class="go">${esc(label)}</button>` : ''}</div></form>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
const fail = e => { const box = $('.err', dlg); if (dlg.open && box) { box.textContent = e.message; box.scrollIntoView({ block: 'nearest' }); } else say(e.message); };
const live = (ids, fn) => { ids.forEach(i => $('#' + i, dlg)?.addEventListener('input', fn)); fn(); };

const ACT = {
  go: id => { location.hash = id; },
  chip: a => { const at = a.indexOf(':'); ui[a.slice(0, at)] = a.slice(at + 1); render(); },
  close: () => dlg.close(),
  undo: () => { if (!undoState) return; F = new Factory(JSON.parse(undoState)); undoState = null; save(); render(); say('Undone.'); },

  newOrder() {
    const styles = F.s.styles.map(s => [s.id, s.name + ' (' + s.id + ')']);
    let n = 0;
    open('New order', `<div class="grid">${pick('oParty', 'Buyer', partyOpts('Buyer'))}${field('oDue', 'Delivery date', addDays(today(), 25), `type="date" min="${today()}"`)}${field('oPo', 'Buyer\'s PO number (optional)')}</div><div id="oLines"></div><div>${act('Add another style', 'addLine')}</div><p class="note" id="oSum"></p>`, 'Save order', () => {
      const lines = $$('.line', dlg).map(l => ({ style: $('select', l).value, sizes: readSizes(l.dataset.n), price: Number($('.price', l).value) }));
      lines.forEach(l => need(l.price > 0, 'Enter a price for each style.'));
      const o = commit(() => F.addOrder({ party: val('oParty'), due: val('oDue'), po: val('oPo'), lines }), o => o.id + ' saved.');
      ACT.order(o.id);
    });
    const recount = () => { const q = $$('.line', dlg).map(l => [total(readSizes(l.dataset.n)), Number($('.price', l).value)]); $('#oSum', dlg).textContent = `${pcs(sum(q, x => x[0]))}, ${rs(sum(q, x => x[0] * x[1]))} before GST`; };
    ACT.addLine = () => {
      const k = 'n' + n++, used = $$('.line select', dlg).map(x => x.value), first = (styles.find(s => !used.includes(s[0])) || styles[0])[0];
      const box = document.createElement('div'); box.className = 'line'; box.dataset.n = k;
      const fill = id => { const s = F.style(id); $('.fit', box).innerHTML = sizeInputs(k, Object.fromEntries(s.sizes.map(z => [z, 0]))); $('.price', box).value = s.price; recount(); };
      box.innerHTML = `<div class="grid">${pick('oStyle' + k, 'Style', styles, first)}<label for="oPrice${k}">Price per piece (₹)<input class="price" id="oPrice${k}" ${NUM}></label></div><div class="fit"></div>`;
      $('#oLines', dlg).append(box); fill(first);
      $('select', box).addEventListener('change', e => fill(e.target.value));
      box.addEventListener('input', recount);
    };
    ACT.addLine();
  },

  order(id) {
    const o = F.order(id), i = F.orderInfo(o), alloc = F.allocation()[id] || {}, inv = F.s.invoices.filter(v => v.order === id);
    open(id + ', ' + F.party(o.party).name, `<div class="row">${orderTag(i)}${i.late ? tag(days(daysBetween(o.due, today())) + ' late', 'hot') : i.risk ? tag('Likely ' + days(i.slip) + ' late', 'hot') : ''}<span>Deliver by ${day(o.due)}</span>${o.po ? `<span class="mute">PO ${esc(o.po)}</span>` : ''}</div>
      ${o.lines.map(l => `<div class="line"><h3>${esc(F.style(l.style).name)}, ${rs(l.price, 2)} each</h3><div class="scroll"><table><thead><tr><th>Size</th>${Object.keys(l.sizes).map(z => `<th class="n">${esc(z)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${[['Ordered', l.sizes], ['Sent', l.shipped], ['Packed, not sent', alloc[l.style] || {}]].map(([t, q]) => `<tr><td>${t}</td>${Object.keys(l.sizes).map(z => `<td class="n">${num(q[z] || 0)}</td>`).join('')}<td class="n"><b>${num(total(q))}</b></td></tr>`).join('')}</tbody></table></div></div>`).join('')}
      <div class="line"><h3>Production</h3>${i.lots.map(l => `<p>${esc(l.id)}: ${esc(F.style(l.style).name)}, ${pcs(F.pieces(l))} at ${STAGES[F.stageOf(l)].name.toLowerCase()}</p>`).join('') || '<p class="mute">No lot is running for this order.</p>'}
      ${i.toMake.map(x => `<div class="row"><span>${pcs(total(x.sizes))} of ${esc(F.style(x.style).name)} still to be planned</span>${act('Plan production', 'newLot', id + ':' + x.style)}</div>`).join('')}
      ${i.open && i.status !== 'Ready to send' ? `<p class="mute">Likely ready ${day(i.finish)}, using normal days for each stage.</p>` : ''}</div>
      ${inv.length ? `<div class="line"><h3>Invoices</h3>${inv.map(v => `<div class="row"><span>${esc(v.id)}, ${day(v.date)}, ${rs(F.invoiceSum(v).amount)}</span>${act('View', 'invoice', v.id, 'flat')}</div>`).join('')}</div>` : ''}`, '', null,
      (i.open && i.shipped ? act('Close short', 'closeShort', id, 'flat') : i.open ? act('Cancel order', 'cancelOrder', id, 'flat') : '') + (i.ready ? act('Send goods', 'ship', id, 'go') : ''));
  },
  cancelOrder: id => { commit(() => F.cancelOrder(id), id + ' cancelled.'); dlg.close(); },
  closeShort: id => { commit(() => F.closeShort(id), id + ' closed at the pieces already sent.'); dlg.close(); },

  newLot(arg) {
    const [order, styleId] = arg ? arg.split(':') : ['', F.s.styles[0].id];
    const left = order ? F.orderInfo(F.order(order)).toMake.find(x => x.style === styleId)?.sizes : null;
    const plan = st => Object.fromEntries(F.style(st).sizes.map(z => [z, left ? Math.ceil((left[z] || 0) * 1.03) : 0]));
    open(order ? 'Start a lot for ' + order : 'Start a lot for stock', `${order ? `<p>${esc(F.style(styleId).name)}. 3% extra is added to cover rejects.</p>` : pick('lStyle', 'Style', F.s.styles.map(s => [s.id, s.name]), styleId)}<div id="lSizes"></div><div id="lNeed"></div>`, 'Issue material and start', () => {
      const style = order ? styleId : val('lStyle');
      const l = commit(() => F.startLot({ style, plan: readSizes('lot'), order: order || null }), l => l.id + ' started. Material issued from stock.');
      dlg.close(); location.hash = 'production'; return l;
    });
    const cur = () => order ? styleId : val('lStyle');
    const show = () => {
      const n = total(readSizes('lot')), bom = F.bom(cur(), n);
      $('#lNeed', dlg).innerHTML = `<p style="margin-bottom:6px"><b>Material for ${pcs(n)}</b></p><table><thead><tr><th>Material</th><th class="n">Needed</th><th class="n">In stock</th></tr></thead><tbody>${bom.map(b => { const i = F.item(b.item), have = F.stock(b.item); return `<tr><td>${esc(i.name)}</td><td class="n">${qtyOf(b.qty, i.unit)}</td><td class="n ${have < b.qty ? 'hot-t' : ''}">${qtyOf(have, i.unit)}${have < b.qty ? '<small class="hot-t">Not enough</small>' : ''}</td></tr>`; }).join('')}</tbody></table>`;
    };
    const fill = () => { $('#lSizes', dlg).innerHTML = sizeInputs('lot', plan(cur())); show(); };
    $('#lStyle', dlg)?.addEventListener('change', fill);
    $('#lSizes', dlg).addEventListener('input', show); fill();
  },

  lot(id) {
    const l = F.lot(id), st = F.style(l.style), route = F.route(l);
    open(id + ', ' + st.name, `<p>${l.order ? 'For ' + esc(l.order) : 'For stock'}. Started ${day(l.date)}. Planned ${esc(sizeText(l.plan))}.</p><table><thead><tr><th>Stage</th><th class="n">In</th><th class="n">Out</th><th class="n">Finished</th></tr></thead><tbody>${route.map((k, i) => { const g = l.log.find(x => x.stage === k), now = !l.done && i === l.step; return `<tr><td>${STAGES[k].name}${now ? ' ' + tag('Now', 'ok') : ''}</td><td class="n">${g ? qtyOf(g.in, g.inUnit) : now ? qtyOf(l.qty, l.unit) : ''}</td><td class="n">${g ? qtyOf(g.out, g.unit) : ''}</td><td class="n">${g ? short(g.date) : ''}</td></tr>`; }).join('')}</tbody></table>`, '', null, l.done ? '' : act('Finish ' + STAGES[F.stageOf(l)].name.toLowerCase(), 'finish', id, 'go'));
  },

  finish(id) {
    const l = F.lot(id), k = F.stageOf(l), e = F.expected(l), st = F.style(l.style), next = F.route(l)[l.step + 1];
    const job = k === 'dye' && F.s.jobs.find(j => j.lot === id && !j.back), pack = k === 'pack';
    open(job ? 'Receive dyed fabric for ' + id : 'Finish ' + STAGES[k].name.toLowerCase() + ' for ' + id, `<p>${esc(st.name)}. ${qtyOf(l.qty, l.unit)} went in.</p>
      ${pack ? sizeInputs('pack', spread(l.plan, l.qty)) : `<div class="grid">${field('fOut', e.unit === 'kg' ? 'Weight out (kg)' : 'Good pieces out', e.likely, e.unit === 'kg' ? NUM : INT)}${field('fDate', 'Date', today(), `type="date" max="${today()}"`)}</div>`}
      <p class="note" id="fNote"></p>
      ${next === 'dye' ? `<div class="line"><h3>Send for dyeing</h3><div class="grid">${pick('fDyer', 'Dyer', partyOpts('Dyer'))}${field('fRate', 'Rate per kg (₹)', st.dyeRate, NUM)}${field('fDue', 'Due back', addDays(today(), 5), 'type="date"')}</div></div>` : ''}`,
      pack ? 'Add to finished goods' : next === 'dye' ? 'Send to dyer' : 'Move to ' + STAGES[next].name.toLowerCase(), () => {
        const date = pack ? today() : val('fDate');
        const prev = l.log.length ? l.log[l.log.length - 1].date : l.date;
        need(date && date <= today(), 'Choose a date that is not in the future.');
        need(date >= prev, 'The last stage finished on ' + day(prev) + '. Choose that day or later.');
        commit(() => F.finishStage({ lot: id, date, ...(pack ? { sizes: readSizes('pack') } : { out: numVal('fOut') }), ...(next === 'dye' ? { dyer: val('fDyer'), rate: numVal('fRate'), due: val('fDue') } : {}) }),
          pack ? id + ' packed and added to finished goods.' : `${id} moved to ${STAGES[next].name.toLowerCase()}.`);
        dlg.close();
      });
    const note = () => {
      const out = pack ? total(readSizes('pack')) : numVal('fOut');
      $('#fNote', dlg).textContent = l.unit === 'kg' && e.unit === 'pcs' ? `At ${num(st.gm)} g a piece this weight gives about ${pcs(Math.floor(l.qty * 1000 / st.gm))}. The lot was planned for ${num(F.planned(l))}.`
        : `${qtyOf(Math.max(0, l.qty - out), l.unit)} lost, ${num(Math.max(0, 1 - out / l.qty) * 100, 1)}% of what went in.`;
    };
    $('form', dlg).addEventListener('input', note); note();
  },

  work(arg) {
    const [lot, op] = arg ? arg.split(':') : ['', 'stitch'];
    const lots = F.s.lots.filter(l => PIECE_OPS.some(o => { const c = F.payable(l, o); return c !== null && c > F.booked(l.id, o); }));
    open('Book work', lots.length ? `<div class="grid">${pick('wOp', 'Work', PIECE_OPS.map(o => [o, STAGES[o].name]), op)}${pick('wLot', 'Lot', lots.map(l => [l.id, l.id + ', ' + F.style(l.style).name]), lot)}${pick('wWho', 'Worker', [])}${field('wPcs', 'Pieces done', '', INT)}${field('wDate', 'Date', today(), `type="date" max="${today()}"`)}</div><p class="note" id="wNote"></p>` : '<p>Every lot on the floor is fully booked.</p>', lots.length ? 'Save work' : '', () => {
      need(val('wDate') && val('wDate') <= today(), 'Choose a date that is not in the future.');
      commit(() => F.bookWork({ worker: val('wWho'), lot: val('wLot'), op: val('wOp'), pcs: numVal('wPcs'), date: val('wDate') }), 'Work booked.');
      $('#wPcs', dlg).value = ''; $('.err', dlg).textContent = ''; note(); $('#wPcs', dlg).focus();
    });
    if (!lots.length) return;
    const crew = () => { $('#wWho', dlg).innerHTML = opts([...F.s.workers].sort((a, b) => (b.op === val('wOp')) - (a.op === val('wOp'))).map(w => [w.id, w.name + ' (' + STAGES[w.op].name.toLowerCase() + ')'])); };
    const note = () => {
      const l = F.lot(val('wLot')), o = val('wOp'), cap = F.payable(l, o), rate = F.style(l.style).rates[o] || 0;
      $('#wNote', dlg).textContent = cap === null ? `${l.id} is not at ${STAGES[o].name.toLowerCase()} yet.` : `${pcs(cap - F.booked(l.id, o))} left to book, at ${rs(rate, 2)} a piece. This entry earns ${rs(numVal('wPcs') * rate, 2)}.`;
    };
    $('#wOp', dlg).addEventListener('change', crew); crew();
    live(['wOp', 'wLot', 'wPcs'], note);
  },
  payWorker: id => { const n = F.s.workers.find(w => w.id === id).name; commit(() => F.payWorker(id), a => `${rs(a)} marked as paid to ${n}.`); },
  newWorker: () => open('Add worker', `<div class="grid">${field('kName', 'Name')}${pick('kOp', 'Main work', PIECE_OPS.map(o => [o, STAGES[o].name]), 'stitch')}</div>`, 'Save worker', () => {
    need(val('kName'), 'Enter the worker\'s name.');
    commit(() => F.s.workers.push({ id: F.nextId('worker', 'W'), name: val('kName'), op: val('kOp') }), 'Worker added.'); dlg.close();
  }),

  receive(id) {
    open('Receive material', `<div class="grid">${pick('rItem', 'Material', F.s.items.map(i => [i.id, `${i.name} (${i.unit})`]), id)}${pick('rParty', 'Supplier', partyOpts('Supplier'))}${field('rQty', 'Quantity', '', NUM)}${field('rRate', 'Rate (₹)', '', NUM)}${field('rBill', 'Bill number (optional)')}</div>`, 'Add to stock', () => {
      commit(() => F.receive({ item: val('rItem'), qty: numVal('rQty'), rate: numVal('rRate'), party: val('rParty'), bill: val('rBill') }), F.item(val('rItem')).name + ' added to stock.'); dlg.close();
    });
    const rate = () => { $('#rRate', dlg).value = F.lastRate(val('rItem')); };
    $('#rItem', dlg).addEventListener('change', rate); rate();
  },
  count(id) {
    const i = F.item(id);
    open('Count ' + i.name, `<p>The software shows ${qtyOf(F.stock(id), i.unit)}.</p><div class="grid">${field('cQty', `Counted stock (${i.unit})`, '', NUM)}${field('cWhy', 'Reason', 'Monthly count')}</div>`, 'Correct stock', () => {
      need(val('cQty') !== '', 'Enter the counted stock.');
      commit(() => F.adjust({ item: id, count: numVal('cQty'), reason: val('cWhy') }), 'Stock corrected.'); dlg.close();
    });
  },

  ship(id) {
    const alloc = F.allocation(), ready = F.s.orders.filter(o => total(Object.fromEntries(Object.entries(alloc[o.id] || {}).map(([k, z]) => [k, total(z)]))) > 0);
    if (!ready.length) return open('Send goods', '<p>Nothing is packed for an open order yet. Finish packing a lot first.</p>', '', null);
    id = ready.some(o => o.id === id) ? id : ready[0].id;
    const o = F.order(id);
    open('Send goods', `${pick('sOrder', 'Order', ready.map(x => [x.id, x.id + ', ' + F.party(x.party).name]), id)}${o.lines.map(l => `<div class="line"><h3>${esc(F.style(l.style).name)}</h3><p class="mute">Filled with packed pieces reserved for this order.</p>${sizeInputs(l.style, alloc[id][l.style])}</div>`).join('')}${field('sBy', 'Transporter or vehicle number (optional)')}<p class="note" id="sNote"></p>`, 'Send and make invoice', () => {
      const v = commit(() => F.ship({ order: id, transport: val('sBy'), lines: o.lines.map(l => ({ style: l.style, sizes: readSizes(l.style) })) }), v => v.id + ' made.');
      ACT.invoice(v.id);
    });
    $('#sOrder', dlg).addEventListener('change', e => ACT.ship(e.target.value));
    const note = () => { $('#sNote', dlg).textContent = `${pcs(sum(o.lines, l => total(readSizes(l.style))))}, ${rs(sum(o.lines, l => total(readSizes(l.style)) * l.price))} before GST`; };
    $('form', dlg).addEventListener('input', note); note();
  },

  invoice(id) {
    const v = F.s.invoices.find(x => x.id === id), m = F.invoiceSum(v), b = F.party(v.party), co = F.s.co;
    open('Tax invoice ' + v.id, `<div class="bill"><div class="grid"><p><b>${esc(co.name)}</b><br>${esc(co.address)}<br>${esc(STATES[v.from])} (${v.from})<br>GSTIN ${esc(co.gstin)}</p><p><b>Bill to ${esc(b.name)}</b><br>${esc(b.city)}, ${esc(STATES[v.to])} (${v.to})<br>GSTIN ${esc(b.gstin)}</p><p>Date ${day(v.date)}<br>Order ${esc(v.order)}<br>Pay by ${day(v.due)}${v.transport ? '<br>Transport: ' + esc(v.transport) : ''}</p></div>
      ${table('billLines', [['Goods', l => esc(l.name) + `<small>${esc(sizeText(l.sizes))}</small>`], ['HSN', l => esc(l.hsn)], ['Pieces', l => num(l.qty), 1], ['Rate', l => rs(l.price, 2), 1], ['GST', l => l.gst + '%', 1], ['Amount', l => rs(l.qty * l.price, 2), 1]], v.lines, '')}
      <div class="sums"><div><span>Taxable value</span><span>${rs(m.taxable, 2)}</span></div>${m.local ? `<div><span>CGST</span><span>${rs(m.cgst, 2)}</span></div><div><span>SGST</span><span>${rs(m.sgst, 2)}</span></div>` : `<div><span>IGST</span><span>${rs(m.igst, 2)}</span></div>`}${m.round ? `<div><span>Round off</span><span>${rs(m.round, 2)}</span></div>` : ''}<div class="t"><span>Total</span><span>${rs(m.amount)}</span></div>${m.paid ? `<div><span>Received</span><span>${rs(m.paid)}</span></div><div><span>Balance</span><span>${rs(m.due)}</span></div>` : ''}</div>
      <p>${inWords(m.amount)}</p>${m.amount > 50000 ? '<p class="mute">Over ₹50,000: check whether an e-way bill is needed before the goods leave.</p>' : ''}</div>`, '', null, act('Copy as text', 'copyBill', id) + (m.due ? act('Record payment', 'pay', id, 'go') : ''));
  },
  async copyBill(id) {
    const v = F.s.invoices.find(x => x.id === id), m = F.invoiceSum(v), b = F.party(v.party);
    const text = [F.s.co.name, 'Tax invoice ' + v.id + ', ' + day(v.date), 'To: ' + b.name + ', ' + b.city, ...v.lines.map(l => `${l.name} (HSN ${l.hsn}): ${num(l.qty)} pcs x ${rs(l.price, 2)} = ${rs(l.qty * l.price, 2)}`), 'Taxable value: ' + rs(m.taxable, 2), m.local ? `CGST ${rs(m.cgst, 2)}, SGST ${rs(m.sgst, 2)}` : 'IGST ' + rs(m.igst, 2), 'Total: ' + rs(m.amount), 'Pay by ' + day(v.due)].join('\n');
    try { await navigator.clipboard.writeText(text); $('[data-act=copyBill]', dlg).textContent = 'Copied'; } catch { fail(new Error('This browser blocked copying. Select the text and copy it by hand.')); }
  },
  pay(id) {
    const v = F.s.invoices.find(x => x.id === id), m = F.invoiceSum(v);
    open('Record payment for ' + id, `<p>${esc(F.party(v.party).name)} owes ${rs(m.due, 2)}.</p><div class="grid">${field('pAmt', 'Amount received (₹)', m.due, NUM)}${pick('pMode', 'Paid by', ['NEFT', 'UPI', 'Cheque', 'Cash'].map(x => [x, x]))}${field('pDate', 'Date', today(), `type="date" min="${v.date}" max="${today()}"`)}</div>`, 'Save payment', () => {
      need(val('pDate') >= v.date && val('pDate') <= today(), 'Choose a date between the invoice date and today.');
      commit(() => F.pay({ invoice: id, amt: numVal('pAmt'), mode: val('pMode'), date: val('pDate') }), 'Payment saved.'); dlg.close();
    });
  },

  style(id) {
    const s = id ? F.style(id) : { id: '', name: '', hsn: '6109', route: 'garment', sizes: ['S', 'M', 'L', 'XL'], gm: 150, price: 100, dyeRate: 70, yarn: [{ item: 'Y30', share: 1 }], trims: [{ item: 'LB', per: 1 }, { item: 'PB', per: 1 }], rates: { cut: 1, stitch: 6, check: 0.5, pack: 0.6 } };
    const yarns = F.s.items.filter(i => i.kind === 'Yarn').map(i => [i.id, i.name]);
    open(id ? 'Edit ' + s.name : 'Add style', `<div class="grid">${id ? '' : field('yCode', 'Style code') + pick('yRoute', 'How it is made', Object.entries(ROUTES).map(([k, r]) => [k, r.name]), s.route) + field('ySizes', 'Sizes, separated by commas', s.sizes.join(', '))}${field('yName', 'Name', s.name)}${field('yHsn', 'HSN code', s.hsn)}${field('yGm', 'Fabric per piece with waste (g)', s.gm, NUM)}${field('yPrice', 'Selling price (₹)', s.price, NUM)}${pick('yYarn', 'Main yarn', yarns, s.yarn[0].item)}${field('yDye', 'Dyeing rate per kg (₹)', s.dyeRate, NUM)}</div>
      <div class="line"><h3>Piece rates (₹)</h3><div class="sizes">${PIECE_OPS.filter(o => !id || ROUTES[s.route].stages.includes(o)).map(o => field('yr-' + o, STAGES[o].name, s.rates[o] ?? 0, NUM)).join('')}</div></div>${id ? '<p class="mute">New prices and rates apply to new orders and new work. Saved orders keep theirs.</p>' : ''}`, 'Save style', () => {
      const code = id || val('yCode').toUpperCase();
      need(/^[A-Z0-9-]+$/.test(code), 'Enter a style code using letters, numbers or hyphens.');
      need(id || !F.style(code), 'That style code is already used.');
      need(val('yName'), 'Enter a name.');
      need(/^\d{4,8}$/.test(val('yHsn')), 'The HSN code has 4 to 8 digits.');
      need(numVal('yGm') > 0 && numVal('yPrice') > 0, 'Enter the fabric weight and the price.');
      const sizes = id ? s.sizes : [...new Set(val('ySizes').split(',').map(x => x.trim()).filter(Boolean))];
      need(sizes.length, 'Enter at least one size.');
      const rates = Object.fromEntries(PIECE_OPS.filter(o => $('#yr-' + o, dlg)).map(o => [o, numVal('yr-' + o)]));
      const yarn = s.yarn.map((y, i) => i ? y : { ...y, item: val('yYarn') });
      commit(() => {
        const next = { ...s, id: code, name: val('yName'), hsn: val('yHsn'), gm: numVal('yGm'), price: numVal('yPrice'), dyeRate: numVal('yDye'), sizes, rates, yarn, route: id ? s.route : val('yRoute') };
        if (id) Object.assign(F.style(id), next); else F.s.styles.push(next);
      }, 'Style saved.'); dlg.close();
    });
  },

  party(id) {
    const p = id ? F.party(id) : { kind: 'Buyer', name: '', city: '', state: F.s.co.state, gstin: '', phone: '', terms: 30 };
    open(id ? 'Edit ' + p.name : 'Add party', `<div class="grid">${pick('aKind', 'Type', (id ? [p.kind] : ['Buyer', 'Supplier', 'Dyer']).map(x => [x, x]), p.kind)}${field('aName', 'Name', p.name)}${field('aCity', 'City', p.city)}${pick('aState', 'State', Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])), p.state)}${field('aGst', 'GSTIN (optional)', p.gstin)}${field('aPhone', 'Phone', p.phone, 'type="tel"')}${field('aTerms', 'Credit days', p.terms, INT)}</div>`, 'Save', () => {
      need(val('aName'), 'Enter a name.');
      const g = val('aGst').toUpperCase();
      need(!g || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g), 'A GSTIN has 15 characters, like 03AAAAA0000A1Z5.');
      need(!g || g.slice(0, 2) === val('aState'), 'The GSTIN starts with ' + g.slice(0, 2) + ', but the chosen state is ' + val('aState') + '.');
      const next = { kind: val('aKind'), name: val('aName'), city: val('aCity'), state: val('aState'), gstin: g, phone: val('aPhone'), terms: Math.round(numVal('aTerms')) };
      commit(() => { if (id) Object.assign(F.party(id), next); else F.s.parties.push({ id: F.nextId('party', 'P'), ...next }); }, next.name + ' saved.'); dlg.close();
    });
  },

  settings() {
    const c = F.s.co;
    open('Your factory details', `<p>Put your own name here before you show the demo. It appears in the menu and on invoices.</p><div class="grid">${field('gName', 'Factory name', c.name)}${field('gAddr', 'Address', c.address)}${pick('gState', 'State', Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])), c.state)}${field('gGst', 'GSTIN', c.gstin)}${field('gOver', 'Overhead on cost (%)', c.overhead, NUM)}</div>`, 'Save details', () => {
      need(val('gName'), 'Enter the factory name.');
      commit(() => Object.assign(F.s.co, { name: val('gName'), address: val('gAddr'), state: val('gState'), gstin: val('gGst').toUpperCase(), overhead: numVal('gOver') }), 'Details saved.'); dlg.close();
    }, act('Start again with sample data', 'reset', '', 'flat'));
  },
  reset: () => { commit(() => { const co = F.s.co; F = new Factory(sampleState()); F.s.co = co; }, 'Sample data is back. Your factory details were kept.'); dlg.close(); },
};

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.tagName === 'A') e.preventDefault();
  try { ACT[b.dataset.act](b.dataset.arg || ''); } catch (err) { fail(err); }
});
dlg.addEventListener('submit', e => { e.preventDefault(); if (submit) try { submit(); } catch (err) { fail(err); } });
main.addEventListener('input', e => {
  if (e.target.id !== 'find') return;
  const at = e.target.selectionStart; ui.find = e.target.value; render();
  const box = $('#find'); box.focus(); box.setSelectionRange(at, at);
});
for (const type of ['pointerover', 'focusin']) main.addEventListener(type, e => { const b = e.target.closest('[data-read]'); if (b) $('#colRead').textContent = b.dataset.read; });
addEventListener('hashchange', () => { ui.find = ''; render(); scrollTo(0, 0); });

function start(kept) {
  F = new Factory(kept?.s?.v === 1 ? kept.s : load());
  if (kept?.ui) Object.assign(ui, kept.ui);
  render();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ s: F.s, ui }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
