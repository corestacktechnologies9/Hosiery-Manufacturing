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
// A page inside another site's frame may not print or save files, so these are offered only on their own page.
const alone = window.self === window.top;
const sheet = () => alone ? act('Download for Excel', 'sheet') : '';
const search = label => `<input id="find" type="search" aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(ui.find)}">`;
const hit = (...words) => words.join(' ').toLowerCase().includes(ui.find.trim().toLowerCase());
const chips = (key, list) => `<div class="chips">${list.map(x => `<button type="button" data-act="chip" data-arg="${key}:${esc(x)}" aria-pressed="${ui[key] === x}">${esc(x)}</button>`).join('')}</div>`;
const link = (label, name, arg) => act(label, name, arg, 'link');
const sizeText = sizes => Object.entries(sizes).filter(x => x[1]).map(([z, q]) => z + ': ' + num(q)).join(', ');
const partyOpts = kind => F.s.parties.filter(p => p.kind === kind).map(p => [p.id, p.name + ', ' + p.city]);
const sizeInputs = (name, sizes) => `<div class="sizes">${Object.entries(sizes).map(([z, q]) => `<label>${esc(z)}<input ${INT} data-size="${esc(z)}" data-set="${esc(name)}" id="z-${esc(name)}-${esc(z)}" value="${q || ''}"></label>`).join('')}</div>`;
const readSizes = name => Object.fromEntries($$('[data-set]', dlg).filter(i => i.dataset.set === name).map(i => [i.dataset.size, Number(i.value || 0)]));
const initials = name => name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const who = (name, sub = '') => `<div class="who"><b aria-hidden="true">${esc(initials(name))}</b><div>${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
// Garment pictures: [outline, detail lines]
const GARMENTS = {
  vest: ['M16 5v9c0 5-3 7-5 8v21h26V22c-2-1-5-3-5-8V5h-4c0 6-1 10-4 10s-4-4-4-10z', 'M11 39h26M18 26v9M24 24v11M30 26v9'],
  trunk: ['M9 11h30l3 26H28l-4-11-4 11H6z', 'M9 17h30M24 17v9M6.500 33h14M27.500 33h14'],
  tee: ['M17 6L4 13l4 10 6-2v22h20V21l6 2 4-10-13-7c-1 4-4 6-7 6s-6-2-7-6z', 'M14 39h20M14 21v-5M34 21v-5'],
  legging: ['M14 5h20l3 38h-9l-4-25-4 25h-9z', 'M13.500 10h21M11 39h9M28 39h9'],
  socks: ['M19 4h14v21c0 4-1 6-4 8l-9 8c-5 4-12-2-9-7 1-2 3-3 5-4 2-1 3-3 3-5z', 'M19 10h14M29 32c-3-1-5-3-4-6M17 42c-1-3-3-5-6-6'],
};
const garment = s => /sock/i.test(s.name) || s.route === 'socks' ? 'socks' : /legging|pant/i.test(s.name) ? 'legging' : /vest/i.test(s.name) ? 'vest' : /trunk|brief|boxer/i.test(s.name) || s.hsn.startsWith('6107') ? 'trunk' : 'tee';
const art = s => { const [shape, lines] = GARMENTS[garment(s)]; return `<svg class="art" viewBox="0 0 48 48" aria-hidden="true"><path d="${shape}"/><path d="${lines}"/></svg>`; };
const goods = (s, sub = '') => `<div class="who">${art(s)}<div>${esc(s.name)}${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
// Stage pictures. Parts with a class m-* move while the stage has work.
const MACHINES = {
  knit: '<path class="a" d="M26 14l4-10h8l4 10zM58 14l4-10h8l4 10z"/><path class="l" d="M34 14v8M66 14v8"/><rect class="b" x="20" y="22" width="60" height="16" rx="4"/><path class="w m-run" d="M24 30h52" stroke-dasharray="3 5"/><path class="c" d="M30 38h40v18q-20 6-40 0z"/><path class="w m-down" d="M34 42l4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4" fill="none"/><path class="b" d="M16 60h68v4H16z"/>',
  dye: '<path class="b" d="M18 20h64l-6 40H24z"/><clipPath id="vat"><path d="M22 24h56l-5 32H27z"/></clipPath><g clip-path="url(#vat)"><path class="c m-wave" d="M-20 34q10-6 20 0t20 0 20 0 20 0 20 0 20 0 20 0v30H-20z"/></g><path class="l m-steam" d="M38 14q-4-4 0-8M50 14q-4-4 0-8M62 14q-4-4 0-8"/>',
  cut: '<path class="c" d="M10 44h80v8H10z"/><path class="b" d="M10 52h80v5H10zM18 57h5v8h-5zM77 57h5v8h-5z"/><g transform="translate(0 -5)"><g class="m-slide"><g class="m-snipA"><path class="b" d="M50 34L22 23l-1 3z"/><circle class="r" cx="62" cy="40" r="6"/></g><g class="m-snipB"><path class="b" d="M50 34L22 45l-1-3z"/><circle class="r" cx="62" cy="24" r="6"/></g></g></g>',
  stitch: '<path class="b" d="M16 56h68v8H16zM68 20h12v36H66V34H34v8h-8V26q0-6 6-6z"/><circle class="a" cx="82" cy="28" r="6"/><path class="l m-needle" d="M30 40v14"/><path class="c" d="M12 53h44v3H12z"/><path class="w m-run" d="M14 54.500h40" stroke-dasharray="4 3"/><path class="a" d="M52 20l2-9h8l2 9z"/>',
  check: '<path class="c" d="M38 12L20 22l5 13 7-3v30h36V32l7 3 5-13-18-10c-2 5-7 7-12 7s-10-2-12-7z"/><g class="m-look"><circle class="lens" cx="46" cy="38" r="12"/><path class="l" d="M55 47l11 11" stroke-width="5"/></g>',
  pack: '<path class="c m-drop" d="M42 6h16l5 5-4 5-3-1v13H44V15l-3 1-4-5z"/><path class="b" d="M22 32h56v32H22z"/><path class="a" d="M22 32l-9 9h20l9-9zM78 32l9 9H67l-9-9z"/><path class="w" d="M44 50h12"/>',
};
const packedBar = i => `<span class="nw">${num(i.shipped + i.ready)} of ${num(i.qty)}</span><div class="track"><i style="width:${(i.shipped + i.ready) / i.qty * 100}%"></i></div>`;
function orderTag(i) {
  if (i.status === 'Dispatched') return tag('Dispatched', 'ok');
  if (!i.open) return tag(i.status);
  return tag(i.status, i.status === 'Ready to send' ? 'ok' : i.status === 'Not started' ? 'wait' : '');
}
const dueText = (o, i) => `${day(o.due)}${i.late ? `<small class="hot-t">${days(daysBetween(o.due, today()))} late</small>` : i.risk ? `<small class="hot-t">Likely ${days(i.slip)} late</small>` : ''}`;

// Opens WhatsApp with the text filled in; the person picks the contact and sends it.
const chat = text => `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">WhatsApp</a>`;

/* ---------- things that need attention ---------- */
function alerts() {
  const t = today(), alloc = F.allocation(), out = [];
  F.s.orders.forEach(o => {
    const i = F.orderInfo(o, alloc), name = F.party(o.party).name;
    if (i.late) out.push({ page: 'orders', n: 100 + daysBetween(o.due, t), bad: 1, text: `${o.id} for ${name} is ${days(daysBetween(o.due, t))} late`, sub: i.status === 'Ready to send' ? pcs(i.ready) + ' packed and waiting' : i.status, btn: ['Open', 'order', o.id] });
    else if (i.risk) out.push({ page: 'orders', n: 60 + i.slip, text: `${o.id} for ${name} may be ${days(i.slip)} late`, sub: `Due ${short(o.due)}, likely ready ${short(i.finish)}`, btn: ['Open', 'order', o.id] });
    else if (i.toMake.length) out.push({ page: '', n: 30, text: `${o.id} for ${name} needs a production plan`, sub: `${pcs(sum(i.toMake, x => total(x.sizes)))} still to make by ${short(o.due)}`, btn: ['Plan', 'newLot', o.id + ':' + i.toMake[0].style] });
    else if (i.open && i.status === 'Ready to send') out.push({ page: '', n: 20, text: `${o.id} for ${name} is ready to send`, sub: 'Due ' + short(o.due), btn: ['Send', 'ship', o.id] });
  });
  F.s.jobs.filter(j => !j.back && j.due < t).forEach(j => out.push({ page: 'jobwork', n: 80, bad: 1, text: `${F.party(j.party).name} has not returned ${j.lot}`, sub: `${num(j.kg, 1)} kg, due back ${short(j.due)}`, btn: ['Receive', 'finish', j.lot] }));
  F.s.items.filter(i => F.stock(i.id) < i.min).forEach(i => out.push({ page: 'stock', n: 40, text: `${i.name} is low`, sub: `${qtyOf(F.stock(i.id), i.unit)} left, reorder at ${qtyOf(i.min, i.unit)}`, btn: ['Receive', 'receive', i.id] }));
  F.s.invoices.forEach(v => { const m = F.invoiceSum(v); if (m.due > 0 && v.due < t) out.push({ page: 'invoices', n: 50, bad: 1, text: `${F.party(v.party).name} owes ${rs(m.due)}`, sub: `${v.id}, ${days(daysBetween(v.due, t))} overdue`, btn: ['Record payment', 'pay', v.id] }); });
  return out.sort((a, b) => b.n - a.n);
}

const ICONS = {
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', orders: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3', production: 'M3 21V10l6 4v-4l6 4V4h6v17zM8 18h1M13 18h1',
  jobwork: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', stock: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8', wages: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 4a4 4 0 0 1 0 7M18 14c2 1 4 4 4 7',
  invoices: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6', styles: 'M8 3L3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z', parties: 'M4 21V5h10v16M14 10h6v11M2 21h20M8 9h2M8 13h2M8 17h2', reports: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
};

const alertList = list => `<ul class="todo">${list.map(a => `<li class="${a.bad ? 'bad' : ''}"><div><h3>${esc(a.text)}</h3><small>${esc(a.sub)}</small></div>${act(...a.btn)}</li>`).join('')}</ul>`;

/* ---------- daily output chart ---------- */
let output = [];
function drawChart() {
  const box = $('#chart'); if (!box) return;
  const w = box.clientWidth, h = box.clientHeight, L = 44, B = 26, T = 12;
  const peak = Math.max(1, ...output.map(x => x.n)), raw = peak / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => m >= raw)), top = Math.ceil(peak / step) * step;
  const X = i => L + 6 + i * (w - L - 16) / (output.length - 1), Y = n => T + (h - T - B) * (1 - n / top);
  const line = output.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(d.n).toFixed(1)}`).join('');
  const grid = []; for (let n = 0; n <= top; n += step) grid.push(`<line x1="${L}" x2="${w}" y1="${Y(n)}" y2="${Y(n)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(n) + 4}" text-anchor="end">${num(n)}</text>`);
  const every = w < 560 ? 4 : 2, last = output.length - 1;
  box.innerHTML = `<svg role="img" aria-label="Pieces stitched each day: ${output.map(d => short(d.d) + ' ' + num(d.n)).join(', ')}">${grid.join('')}
    ${output.map((d, i) => (last - i) % every ? '' : `<text x="${X(i)}" y="${h - 4}" text-anchor="${i === last ? 'end' : 'middle'}">${i === last ? 'Today' : short(d.d)}</text>`).join('')}
    <path d="${line}L${X(last)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="var(--bar)" opacity=".13"/><path class="draw" pathLength="1" d="${line}" fill="none" stroke="var(--bar)" stroke-width="2.5" stroke-linejoin="round"/>
    <g id="cross" visibility="hidden"><line y1="${T}" y2="${Y(0)}" stroke="var(--edge)"/><circle r="5" fill="var(--bar)" stroke="var(--bg)" stroke-width="2"/></g></svg><div id="tip" hidden></div>`;
  const point = e => {
    const i = Math.max(0, Math.min(last, Math.round((e.clientX - box.getBoundingClientRect().left - L - 6) / ((w - L - 16) / last))));
    const g = $('#cross'), tip = $('#tip'), x = X(i), y = Y(output[i].n);
    g.setAttribute('visibility', 'visible'); $('line', g).setAttribute('x1', x); $('line', g).setAttribute('x2', x);
    $('circle', g).setAttribute('cx', x); $('circle', g).setAttribute('cy', y);
    tip.hidden = false; tip.textContent = `${short(output[i].d)}: ${pcs(output[i].n)}`;
    tip.style.left = Math.max(70, Math.min(w - 70, x)) + 'px'; tip.style.top = Math.max(40, y) + 'px';
  };
  box.onpointermove = box.onpointerdown = point;
  box.onpointerleave = () => { $('#cross').setAttribute('visibility', 'hidden'); $('#tip').hidden = true; };
}
const chartSize = new ResizeObserver(drawChart);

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
    output = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)).map(d => ({ d, n: sum(F.s.work.filter(w => w.op === 'stitch' && w.date === d), w => w.pcs) }));
    const ordered = sum(rows, r => r.i.qty), ready = sum(rows, r => r.i.shipped + r.i.ready), week = sum(output.slice(7), x => x.n);
    const buyers = F.s.parties.filter(p => p.kind === 'Buyer').map(p => ({ p, v: sum(rows.filter(r => r.o.party === p.id), r => r.i.value) })).filter(x => x.v).sort((a, b) => b.v - a.v);
    const today2 = sum(unpaid.filter(w => w.date === t), w => w.pcs * w.rate);
    const seg = parts => `<div class="track">${parts.filter(x => x[0]).map(([v, c]) => `<i class="${c || ''}" style="flex:${v}"></i>`).join('')}</div>`;
    const fact = (ic, label, value, note, hot, bar = '') => `<div class="card"><header>${label}<span>${icon(ic)}</span></header><strong data-count>${value}</strong><small${hot ? ' class="hot-t"' : ''}>${note}</small>${bar}</div>`;
    return head('Factory overview', parseDay(t).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), act('Start a lot', 'newLot') + act('New order', 'newOrder', '', 'go')) +
      `<section class="sec facts" style="padding-top:0">${
        fact('orders', 'Open orders', rows.length, late || risk ? [late && late + ' late', risk && risk + ' at risk'].filter(Boolean).join(', ') : 'All on time', late || risk, seg([[late, 'late'], [risk, 'risk'], [rows.length - late - risk]]))}${
        fact('production', 'Pieces in production', num(sum(at, a => a.n)), ordered ? `${num(ready / ordered * 100)}% packed or sent` : `${live.length} lots running`, 0, ordered ? `<div class="track"><i style="width:${ready / ordered * 100}%"></i></div>` : '')}${
        fact('invoices', 'To collect', rs(owed), overdue ? rs(overdue) + ' overdue' : 'Nothing overdue', overdue, seg([[overdue, 'late'], [owed - overdue]]))}${
        fact('wages', 'Wages to pay', rs(wages), `${rs(today2)} earned today by ${new Set(unpaid.filter(w => w.date === t).map(w => w.worker)).size} workers`, 0, wages ? `<div class="track"><i style="width:${today2 / wages * 100}%"></i></div>` : '')}</section>
      <div class="sec"><section class="card" id="flow"><div class="head2"><h2>Production flow</h2><small>Pieces at each stage right now</small></div><div class="flow">${at.map(a => `<button type="button" data-act="go" data-arg="production" class="${a.stuck ? 'stuck' : a.n ? 'busy' : ''}"><svg class="machine" viewBox="0 0 100 68" aria-hidden="true">${MACHINES[a.k]}</svg><span class="mute">${STAGES[a.k].name}</span><strong data-count>${num(a.n)}</strong><small class="${a.stuck ? 'hot-t' : ''}">${a.stuck ? 'Dyer is late' : a.lots.length ? a.lots.length + (a.lots.length > 1 ? ' lots' : ' lot') : 'No lots'}</small><div class="track"><i style="width:${a.n / top * 100}%"></i></div></button>`).join('')}</div></section></div>
      <div class="sec two wide"><section class="card"><div class="head2"><h2>Pieces stitched each day</h2><small>${num(week)} in the last 7 days</small></div><div id="chart"></div></section>
      <section class="card" id="todo"><div class="head2"><h2>Needs attention</h2>${al.length > 4 ? act(`See all ${al.length}`, 'alerts', '', 'flat') : ''}</div>${al.length ? alertList(al.slice(0, 4)) : '<p class="mute">Nothing needs action right now.</p>'}</section></div>
      <div class="sec two wide"><section class="card"><div class="head2"><h2>Next deliveries</h2><a href="#orders">All orders</a></div>${rows.length ? `<table class="stack"><thead><tr><th>Buyer</th><th>Order</th><th>Packed or sent</th><th>Delivery</th><th>Status</th></tr></thead><tbody>${rows.slice(0, 5).map(r => `<tr><td data-l="Buyer">${who(F.party(r.o.party).name)}</td><td data-l="Order">${link(r.o.id, 'order', r.o.id)}</td><td data-l="Packed">${packedBar(r.i)}</td><td data-l="Delivery">${dueText(r.o, r.i)}</td><td data-l="Status">${orderTag(r.i)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">No open orders.</p>'}</section>
      <section class="card"><div class="head2"><h2>Open orders by buyer</h2><small>${rs(sum(buyers, x => x.v))}</small></div><div class="hb roomy">${buyers.map(x => `<span>${esc(x.p.name)}</span><div><i style="width:${x.v / buyers[0].v * 100}%"></i></div><b>${rs(x.v)}</b>`).join('') || '<p class="mute">No open orders.</p>'}</div></section></div>`;
  }],

  orders: ['Orders', () => {
    const alloc = F.allocation();
    const rows = F.s.orders.map(o => ({ o, i: F.orderInfo(o, alloc) })).filter(({ o, i }) => (ui.orders === 'All' || (ui.orders === 'Open') === i.open) && hit(o.id, o.po, F.party(o.party).name, ...o.lines.map(l => l.style + ' ' + F.style(l.style).name)))
      .sort((a, b) => a.o.due.localeCompare(b.o.due));
    return head('Orders', 'Buyer orders by delivery date, with what is packed, sent and still to be made.', act('New order', 'newOrder', '', 'go')) +
      `<div class="sec"><div class="bar">${search('Search buyer, order or style')}${chips('orders', ['Open', 'Closed', 'All'])}${sheet()}</div>${table('orderList', [
        ['Order', r => link(r.o.id, 'order', r.o.id) + `<small>${esc(r.o.po)}</small>`],
        ['Buyer', r => who(F.party(r.o.party).name)],
        ['Styles', r => r.o.lines.map(l => goods(F.style(l.style), pcs(total(l.sizes)))).join('')],
        ['Packed or sent', r => packedBar(r.i)],
        ['Value', r => rs(r.i.value), 1],
        ['Delivery', r => dueText(r.o, r.i)],
        ['Status', r => orderTag(r.i)],
      ], rows, 'No orders match. Clear the search or add a new order.')}</div>`;
  }],

  production: ['Production', () => {
    const live = F.s.lots.filter(l => !l.done), t = today();
    const card = l => {
      const k = F.stageOf(l), st = F.style(l.style), job = F.s.jobs.find(j => j.lot === l.id && !j.back), od = job && job.due < t;
      const cap = PIECE_OPS.includes(k) ? F.payable(l, k) : 0, done = cap ? F.booked(l.id, k) : 0;
      return `<article class="lot ${od ? 'hot' : ''} ${ui.flash === l.id ? 'flash' : ''}"><header>${art(st)}<div><h3>${esc(st.name)}</h3><small>${link2(l.id, l.id)}, ${l.order ? 'order ' + esc(l.order) : 'for stock'}</small></div><b>${num(F.pieces(l))}</b></header>
        <div class="steps" title="Stage ${l.step + 1} of ${F.route(l).length}">${F.route(l).map((x, i) => `<i class="${i < l.step ? 'done' : i === l.step ? 'now' : ''}"></i>`).join('')}</div>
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
        ['Lot', l => link(l.id, 'lot', l.id)], ['Style', l => goods(F.style(l.style))], ['Order', l => esc(l.order || 'For stock')],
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
    const buy = F.toBuy().filter(x => hit(F.item(x.item).name));
    const body = ui.stock === 'Materials' ? table('matList', [
      ['Material', i => esc(i.name) + `<small>${esc(i.kind)}</small>`],
      ['In stock', i => qtyOf(F.stock(i.id), i.unit), 1], ['Reorder at', i => qtyOf(i.min, i.unit), 1],
      ['Last rate', i => rs(F.lastRate(i.id), 2), 1], ['Value', i => rs(F.stock(i.id) * F.lastRate(i.id)), 1],
      ['Level', i => F.stock(i.id) < i.min ? tag('Low', 'hot') : tag('Enough', 'ok')],
      ['', i => `<div class="row">${act('Receive', 'receive', i.id)}${act('Count', 'count', i.id, 'flat')}</div>`],
    ], mats, 'No material matches the search.', `<tfoot><tr><td colspan="4">Total value</td><td class="n">${rs(sum(mats, i => F.stock(i.id) * F.lastRate(i.id)))}</td><td colspan="2"></td></tr></tfoot>`)
      : ui.stock === 'To buy' ? table('buyList', [
        ['Material', x => esc(F.item(x.item).name)], ['In stock', x => qtyOf(x.have, F.item(x.item).unit), 1], ['Needed for new orders', x => qtyOf(x.use, F.item(x.item).unit), 1],
        ['Keep in stock', x => qtyOf(F.item(x.item).min, F.item(x.item).unit), 1], ['Buy', x => `<b>${qtyOf(x.buy, F.item(x.item).unit)}</b>`, 1], ['Likely cost', x => rs(x.cost), 1], ['', x => act('Receive', 'receive', x.item)],
      ], buy, ui.find ? 'No material matches the search.' : 'There is enough material for every order.', `<tfoot><tr><td colspan="5">Total likely cost</td><td class="n">${rs(sum(buy, x => x.cost))}</td><td></td></tr></tfoot>`)
      : ui.stock === 'Finished goods' ? table('fgList', [
        ['Style', s => goods(s, s.id)], ['Pieces by size', s => esc(sizeText(F.finished(s.id)) || 'None')],
        ['Total', s => num(total(F.finished(s.id))), 1], ['Reserved', s => num(sum(Object.values(F.allocation()), a => total(a[s.id] || {}))), 1],
        ['Value at cost', s => rs(total(F.finished(s.id)) * F.costing(s.id).cost), 1],
      ], styles, 'No style matches the search.')
      : table('moveList', [['Date', m => day(m.date)], ['Material', m => esc(F.item(m.item).name)], ['Quantity', m => (m.qty > 0 ? '+' : '') + qtyOf(m.qty, F.item(m.item).unit), 1], ['Reason', m => esc(m.ref) + (m.party ? `<small>${esc(F.party(m.party).name)}</small>` : '')]],
        F.s.moves.filter(m => hit(F.item(m.item).name, m.ref)).map((m, i) => ({ ...m, i })).sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i), 'No movement matches the search.');
    return head('Stock', 'Yarn, trims and packed goods. Starting a lot issues its material from here.', act('Receive material', 'receive', '', 'go')) +
      `<div class="sec"><div class="bar">${search('Search stock')}${chips('stock', ['Materials', 'To buy', 'Finished goods', 'Movements'])}${sheet()}</div>${body}</div>`;
  }],

  wages: ['Workers and wages', () => {
    const rows = F.s.workers.map(w => { const all = F.s.work.filter(x => x.worker === w.id), due = all.filter(x => !x.paid); return { w, today: sum(all.filter(x => x.date === today()), x => x.pcs), n: sum(due, x => x.pcs), amt: sum(due, x => x.pcs * x.rate), all: sum(all, x => x.pcs * x.rate) }; });
    const recent = F.s.work.map((w, i) => ({ ...w, i })).sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i).slice(0, 12);
    return head('Workers and wages', 'Piece-rate work by lot. A lot cannot be booked for more pieces than it holds.', sheet() + act('Add worker', 'newWorker') + act('Book work', 'work', '', 'go')) +
      `<div class="sec">${table('wageList', [
        ['Worker', r => who(r.w.name, STAGES[r.w.op].name)], ['Pieces today', r => num(r.today), 1], ['Unpaid pieces', r => num(r.n), 1],
        ['To pay', r => rs(r.amt), 1], ['Earned in all', r => rs(r.all), 1], ['', r => r.amt ? act('Pay', 'payWorker', r.w.id) : ''],
      ], rows, 'No workers yet.', `<tfoot><tr><td colspan="3">Total to pay</td><td class="n">${rs(sum(rows, r => r.amt))}</td><td colspan="2"></td></tr></tfoot>`)}</div>
      <section class="sec"><h2>Latest entries</h2>${table('workList', [['Date', w => day(w.date)], ['Worker', w => esc(F.s.workers.find(x => x.id === w.worker).name)], ['Lot', w => link(w.lot, 'lot', w.lot)], ['Work', w => STAGES[w.op].name], ['Pieces', w => num(w.pcs), 1], ['Rate', w => rs(w.rate, 2), 1], ['Amount', w => rs(w.pcs * w.rate), 1]], recent, 'No work is booked yet.')}</section>`;
  }],

  invoices: ['Invoices', () => {
    const rows = F.s.invoices.filter(v => hit(v.id, v.order, F.party(v.party).name)).map(v => ({ v, m: F.invoiceSum(v) })).reverse();
    return head('Invoices', 'A GST invoice is made each time goods are sent. Record payments here.', act('Send goods', 'ship', '', 'go')) + `<div class="sec"><div class="bar">${search('Search invoice or buyer')}${sheet()}</div>${table('invList', [
      ['Invoice', r => link(r.v.id, 'invoice', r.v.id) + `<small>${day(r.v.date)}</small>`], ['Buyer', r => who(F.party(r.v.party).name, r.v.order)],
      ['Amount', r => rs(r.m.amount), 1], ['Received', r => rs(r.m.paid), 1], ['Balance', r => rs(r.m.due), 1],
      ['Status', r => !r.m.due ? tag('Paid', 'ok') : r.v.due < today() ? tag(days(daysBetween(r.v.due, today())) + ' overdue', 'hot') : tag('Due ' + short(r.v.due), 'wait')],
      ['', r => r.m.due ? act('Record payment', 'pay', r.v.id) : ''],
    ], rows, 'No invoices match. Send goods on an order to make one.')}</div>`;
  }],

  styles: ['Styles and costing', () => head('Styles and costing', `Cost of one piece from the latest yarn rate, trims, dyeing, piece rates and ${num(F.s.co.overhead, 1)}% overhead.`, act('Add style', 'style', '', 'go')) + `<div class="sec">${table('styleList', [
      ['Style', s => `<div class="who">${art(s)}<div>${link(s.name, 'style', s.id)}<small>${esc(s.id)}, HSN ${esc(s.hsn)}</small></div></div>`], ['Fabric', s => num(s.gm) + ' g', 1],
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

const GROUPS = { orders: 'Factory', wages: 'People and money', styles: 'Records' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Plays once when a page is opened, not after every change on it.
function arrive() {
  if (calm.matches) return;
  main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter');
  $$('[data-count]').forEach(el => {
    const text = el.textContent, goal = Number(text.replace(/[^\d]/g, '')), rupee = text.startsWith('₹') ? '₹' : '', t0 = performance.now();
    if (!goal) return;
    const tick = now => {
      if (!el.isConnected) return;
      const p = Math.min(1, (now - t0) / 800);
      el.textContent = p < 1 ? rupee + num(Math.round(goal * (1 - (1 - p) ** 3))) : text;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
function render() {
  const id = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
  const badge = {}; alerts().forEach(a => a.page && (badge[a.page] = (badge[a.page] || 0) + 1));
  const all = alerts().length;
  $('#brand').innerHTML = `<b aria-hidden="true">${esc(initials(F.s.co.name))}</b><span>${esc(F.s.co.name)}</span>`;
  $('#bell').innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>${all ? `<b>${all}</b>` : ''}`;
  $('#bell').setAttribute('aria-label', all + ' things need attention');
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, p]) => (GROUPS[k] ? `<h2>${GROUPS[k]}</h2>` : '') + `<a href="#${k}"${k === id ? ' aria-current="page"' : ''}>${icon(k)}${p[0]}${badge[k] ? `<b aria-label="${badge[k]} need attention">${badge[k]}</b>` : ''}</a>`).join('');
  const nav = $('#nav'), now = $('[aria-current]', nav); nav.scrollLeft = now.offsetLeft - nav.offsetLeft - 60;
  main.innerHTML = PAGES[id][1]();
  chartSize.disconnect();
  main.classList.remove('enter'); ui.flash = null;
  if ($('#chart')) { drawChart(); chartSize.observe($('#chart')); }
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
    open('New order', `<div class="grid">${pick('oParty', 'Buyer', partyOpts('Buyer'))}${field('oDue', 'Delivery date', addDays(today(), 25), `type="date" min="${today()}"`)}${field('oPo', 'Buyer\'s PO number (optional)')}</div><div id="oLines"></div><div>${act('Add another style', 'addLine')}</div><div class="note" id="oSum" aria-live="polite"></div>`, 'Save order', () => {
      const lines = $$('.line', dlg).map(l => ({ style: $('select', l).value, sizes: readSizes(l.dataset.n), price: Number($('.price', l).value) }));
      lines.forEach(l => need(l.price > 0, 'Enter a price for each style.'));
      const o = commit(() => F.addOrder({ party: val('oParty'), due: val('oDue'), po: val('oPo'), lines }), o => o.id + ' saved.');
      ACT.order(o.id);
    });
    const recount = () => {
      const lines = $$('.line', dlg).map(l => ({ style: $('select', l).value, sizes: readSizes(l.dataset.n), price: Number($('.price', l).value) }));
      const n = sum(lines, l => total(l.sizes)), box = $('#oSum', dlg), due = val('oDue');
      if (!n) { box.textContent = 'Enter quantities to check whether the delivery date can be met.'; return; }
      const c = F.quote(lines), slip = due ? daysBetween(due, c.ready) : 0;
      const verdict = slip > 0 ? ['hot', `Likely ${days(slip)} late`] : c.short.length ? ['wait', 'Buy material first'] : ['ok', 'Can be delivered on time'];
      box.innerHTML = `<div class="row">${tag(verdict[1], verdict[0])}<b>${pcs(n)}, ${rs(sum(lines, l => total(l.sizes) * l.price))} before GST</b></div>
        <p>Ready around ${day(c.ready)} if work starts today.${c.short.length ? ' Short of ' + c.short.map(x => `${esc(F.item(x.item).name)} (${qtyOf(x.short, F.item(x.item).unit)})`).join(', ') + '.' : ' All material is in stock.'}</p>`;
    };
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
    $('#oDue', dlg).addEventListener('input', recount);
  },

  order(id) {
    const o = F.order(id), i = F.orderInfo(o), alloc = F.allocation()[id] || {}, inv = F.s.invoices.filter(v => v.order === id);
    open(id + ', ' + F.party(o.party).name, `<div class="row">${orderTag(i)}${i.late ? tag(days(daysBetween(o.due, today())) + ' late', 'hot') : i.risk ? tag('Likely ' + days(i.slip) + ' late', 'hot') : ''}<span>Deliver by ${day(o.due)}</span>${o.po ? `<span class="mute">PO ${esc(o.po)}</span>` : ''}</div>
      ${o.lines.map(l => `<div class="line">${goods(F.style(l.style), rs(l.price, 2) + ' each')}<div class="scroll"><table><thead><tr><th>Size</th>${Object.keys(l.sizes).map(z => `<th class="n">${esc(z)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${[['Ordered', l.sizes], ['Sent', l.shipped], ['Packed, not sent', alloc[l.style] || {}]].map(([t, q]) => `<tr><td>${t}</td>${Object.keys(l.sizes).map(z => `<td class="n">${num(q[z] || 0)}</td>`).join('')}<td class="n"><b>${num(total(q))}</b></td></tr>`).join('')}</tbody></table></div></div>`).join('')}
      <div class="line"><h3>Production</h3>${i.lots.map(l => `<p>${esc(l.id)}: ${esc(F.style(l.style).name)}, ${pcs(F.pieces(l))} at ${STAGES[F.stageOf(l)].name.toLowerCase()}</p>`).join('') || '<p class="mute">No lot is running for this order.</p>'}
      ${i.toMake.map(x => `<div class="row"><span>${pcs(total(x.sizes))} of ${esc(F.style(x.style).name)} still to be planned</span>${act('Plan production', 'newLot', id + ':' + x.style)}</div>`).join('')}
      ${i.open && i.status !== 'Ready to send' ? `<p class="mute">Likely ready ${day(i.finish)}, using normal days for each stage.</p>` : ''}</div>
      ${inv.length ? `<div class="line"><h3>Invoices</h3>${inv.map(v => `<div class="row"><span>${esc(v.id)}, ${day(v.date)}, ${rs(F.invoiceSum(v).amount)}</span>${act('View', 'invoice', v.id, 'flat')}</div>`).join('')}</div>` : ''}`, '', null,
      (i.open && i.shipped ? act('Close short', 'closeShort', id, 'flat') : i.open ? act('Cancel order', 'cancelOrder', id, 'flat') : '') + chat(`Dear ${F.party(o.party).name}, update on order ${id}${o.po ? ' (PO ' + o.po + ')' : ''}: ${num(i.shipped)} of ${num(i.qty)} pieces sent, ${num(i.ready)} packed and ready.` + (i.open ? (i.status === 'Ready to send' ? '' : ` The rest should be ready around ${day(i.finish)}.`) : '') + ' ' + F.s.co.name) + (i.ready ? act('Send goods', 'ship', id, 'go') : ''));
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
        ui.flash = id;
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
    open('Invoice ' + v.id, `<div class="bill"><header><strong>${esc(co.name)}</strong><strong>Tax invoice</strong></header><div class="grid"><p><b>From</b><br>${esc(co.address)}<br>${esc(STATES[v.from])} (${v.from})<br>GSTIN ${esc(co.gstin)}</p><p><b>Bill to ${esc(b.name)}</b><br>${esc(b.city)}, ${esc(STATES[v.to])} (${v.to})<br>GSTIN ${esc(b.gstin)}</p><p><b>${esc(v.id)}</b><br>Date ${day(v.date)}<br>Order ${esc(v.order)}<br>Pay by ${day(v.due)}${v.transport ? '<br>Transport: ' + esc(v.transport) : ''}</p></div>
      ${table('billLines', [['Goods', l => esc(l.name) + `<small>${esc(sizeText(l.sizes))}</small>`], ['HSN', l => esc(l.hsn)], ['Pieces', l => num(l.qty), 1], ['Rate', l => rs(l.price, 2), 1], ['GST', l => l.gst + '%', 1], ['Amount', l => rs(l.qty * l.price, 2), 1]], v.lines, '')}
      <div class="sums"><div><span>Taxable value</span><span>${rs(m.taxable, 2)}</span></div>${m.local ? `<div><span>CGST</span><span>${rs(m.cgst, 2)}</span></div><div><span>SGST</span><span>${rs(m.sgst, 2)}</span></div>` : `<div><span>IGST</span><span>${rs(m.igst, 2)}</span></div>`}${m.round ? `<div><span>Round off</span><span>${rs(m.round, 2)}</span></div>` : ''}<div class="t"><span>Total</span><span>${rs(m.amount)}</span></div>${m.paid ? `<div><span>Received</span><span>${rs(m.paid)}</span></div><div><span>Balance</span><span>${rs(m.due)}</span></div>` : ''}</div>
      <p>${inWords(m.amount)}</p>${m.amount > 50000 ? '<p class="mute">Over ₹50,000: check whether an e-way bill is needed before the goods leave.</p>' : ''}</div>`, '', null, act('Copy as text', 'copyBill', id) + (alone ? act('Print or save PDF', 'print') : '') + chat(`Dear ${b.name}, invoice ${v.id} dated ${day(v.date)} is for ${rs(m.amount)}.` + (m.due ? ` ${rs(m.due)} is to be paid by ${day(v.due)}.` : ' It is fully paid. Thank you.') + ' ' + co.name) + (m.due ? act('Record payment', 'pay', id, 'go') : ''));
  },
  print: () => window.print(),
  sheet() {
    const cell = t => { const s = t.trim().replace(/\s+/g, ' ').replace(/^₹/, ''), n = s.replace(/,/g, ''); return /^\d+(\.\d+)?$/.test(n) ? n : '"' + (/^[=+@-]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'; };
    const t = $('main table'); need(t, 'There is nothing to download.');
    const skip = [...t.rows[0].cells].map(c => !c.textContent.trim());
    const words = c => { const k = c.cloneNode(true); $$('[aria-hidden]', k).forEach(x => x.remove()); $$('small, .who, br', k).forEach(x => x.before(' ')); return k.textContent; };
    const csv = [...t.tHead.rows, ...t.tBodies[0].rows].map(r => [...r.cells].filter((c, i) => !skip[i]).map(c => cell(words(c))).join(',')).join('\r\n');
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.href = url; a.download = (location.hash.slice(1) || 'list') + '-' + today() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    say('The list was downloaded. It opens in Excel.');
  },
  alerts: () => { const al = alerts(); open('Needs attention', al.length ? alertList(al) : '<p>Nothing needs action right now.</p>', '', null); },
  tour: () => showStep(0),
  step: n => { if (n === 'end' || !TOUR[n]) endTour(); else showStep(Number(n)); },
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

/* ---------- guided tour ---------- */
const TOUR = [
  ['overview', '.facts', 'The whole factory at a glance', 'Open orders, pieces in production, money to collect and wages to pay. Red shows only where something is late.'],
  ['overview', '#flow', 'See where work is stuck', 'Every piece on the floor, from knitting to packing. A late dyer or a pile-up at one stage stands out.'],
  ['overview', '#todo', 'The day\'s to-do list', 'Late orders, overdue dyers, low stock and unpaid bills are found automatically, each with a button to act on it.'],
  ['orders', '#orderList', 'Orders by size, with early warnings', 'Each order shows what is packed and sent. The software estimates the finish date and warns before a delivery is missed.'],
  ['production', '.board', 'Follow every lot', 'Finish a stage by entering the weight or pieces that came out. The loss is worked out and the lot moves on.'],
  ['stock', '#matList', 'Stock that updates itself', 'Starting a lot issues its yarn and trims. If something is short, the lot cannot start and the shortage is shown.'],
  ['stock', '#buyList', 'It tells you what to buy', 'The buying list adds up the yarn and trims for every order not yet started, less what is already in the store.', { stock: 'To buy' }],
  ['wages', '#wageList', 'Piece-rate wages without registers', 'Work is booked by worker and lot. Nobody can be paid for more pieces than the lot holds.'],
  ['invoices', '#invList', 'GST invoices when goods leave', 'CGST and SGST or IGST is chosen from the buyer\'s state. Payments and overdue bills are tracked here.'],
  ['styles', '#styleList', 'Know the margin on every style', 'Yarn, trims, dyeing, wages and overhead add up to the cost of one piece, using your latest purchase rates.'],
];
let tourAt = -1;
function placeStep() {
  const el = $(TOUR[tourAt][1]), box = $('#step'); if (!el) return;
  const r = el.getBoundingClientRect(), pad = 8, top = Math.max(6, r.top - pad), bottom = Math.min(innerHeight - 6, r.bottom + pad);
  Object.assign($('#spot').style, { left: r.left - pad + 'px', top: top + 'px', width: r.width + pad * 2 + 'px', height: Math.max(40, bottom - top) + 'px' });
  const h = box.offsetHeight, y = bottom + 14 + h < innerHeight ? bottom + 14 : top - 14 - h > 0 ? top - 14 - h : innerHeight - h - 16;
  box.style.top = y + 'px';
  box.style.left = Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, r.right - box.offsetWidth)) + 'px';
}
function showStep(n) {
  const [page, sel, title, text, view] = TOUR[n]; tourAt = n;
  if (dlg.open) dlg.close();
  ui.find = ''; ui.orders = 'Open'; ui.stock = 'Materials'; Object.assign(ui, view);
  if (location.hash.slice(1) !== page) history.replaceState(null, '', '#' + page);
  render();
  $('#step').innerHTML = `<small>${n + 1} of ${TOUR.length}</small><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row end">${act('End tour', 'step', 'end', 'flat')}${n ? act('Back', 'step', n - 1) : ''}${n < TOUR.length - 1 ? act('Next', 'step', n + 1, 'go') : act('Finish', 'step', 'end', 'go')}</div>`;
  $('#tour').hidden = false;
  scrollTo({ top: Math.max(0, $(sel).getBoundingClientRect().top + scrollY - 100), behavior: 'instant' });
  placeStep(); $('#step .go').focus({ preventScroll: true });
}
function endTour() { $('#tour').hidden = true; tourAt = -1; history.replaceState(null, '', '#overview'); render(); scrollTo(0, 0); $('#tourGo').focus({ preventScroll: true }); }

/* ---------- search everything ---------- */
function lookUp(text) {
  const t = text.trim().toLowerCase(), has = (...w) => w.join(' ').toLowerCase().includes(t);
  if (!t) return null;
  return [
    ...F.s.orders.filter(o => has(o.id, o.po, F.party(o.party).name)).map(o => [o.id + ', ' + F.party(o.party).name, 'Order', 'order', o.id]),
    ...F.s.lots.filter(l => has(l.id, F.style(l.style).name)).map(l => [l.id + ', ' + F.style(l.style).name, 'Lot', 'lot', l.id]),
    ...F.s.invoices.filter(v => has(v.id, F.party(v.party).name)).map(v => [v.id + ', ' + F.party(v.party).name, 'Invoice', 'invoice', v.id]),
    ...F.s.parties.filter(p => has(p.name, p.city)).map(p => [p.name + ', ' + p.city, p.kind, 'party', p.id]),
    ...F.s.styles.filter(s => has(s.id, s.name)).map(s => [s.name + ' (' + s.id + ')', 'Style', 'style', s.id]),
  ].slice(0, 9);
}
function showFound() {
  const list = lookUp($('#seekBox').value), box = $('#found');
  box.hidden = !list;
  if (list) box.innerHTML = list.map(([label, kind, name, id]) => `<button type="button" data-act="${name}" data-arg="${esc(id)}"><span>${esc(label)}</span><small>${esc(kind)}</small></button>`).join('') || '<p>Nothing found. Try an order number or a buyer\'s name.</p>';
}
$('#seekBox').addEventListener('input', showFound);
$('#seekBox').addEventListener('focus', showFound);
$('#seekBox').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('#found button')?.click(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); $('#found button')?.focus(); }
  if (e.key === 'Escape') $('#found').hidden = true;
});
$('#found').addEventListener('keydown', e => {
  const next = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : '';
  if (next) { e.preventDefault(); (e.target[next] || $('#seekBox')).focus(); }
  if (e.key === 'Escape') { $('#found').hidden = true; $('#seekBox').focus(); }
});

/* ---------- events ---------- */
document.addEventListener('click', e => { if (!e.target.closest('#seek') || e.target.closest('#found button')) $('#found').hidden = true; if (e.target.closest('#found button')) $('#seekBox').value = ''; });
document.addEventListener('keydown', e => {
  if (tourAt < 0) return;
  if (e.key === 'Escape') endTour();
  if (e.key === 'ArrowRight' && TOUR[tourAt + 1]) showStep(tourAt + 1);
  if (e.key === 'ArrowLeft' && tourAt) showStep(tourAt - 1);
  if (e.key === 'Tab') { const b = $$('#step button'), i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); }
});
for (const type of ['resize', 'scroll']) addEventListener(type, () => { if (tourAt >= 0) placeStep(); });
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
addEventListener('hashchange', () => { ui.find = ''; render(); arrive(); scrollTo(0, 0); });

function start(kept) {
  F = new Factory(kept?.s?.v === 1 ? kept.s : load());
  if (kept?.ui) Object.assign(ui, kept.ui);
  render(); arrive();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ s: F.s, ui }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
