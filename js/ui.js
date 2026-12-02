/* StudyQB UI: navigation, menus, router and list views. */

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2600); }
function openModal(html, size = '') {
  const m = $('#modal'); m.className = 'modal ' + size; m.oninput = m.onchange = m.onclick = null;
  m.innerHTML = html; $('#modalBg').classList.remove('hidden');
  setTimeout(() => m.querySelector('input:not([type=checkbox]):not([readonly]),select')?.focus(), 30);
}
function closeModal() { $('#modalBg').classList.add('hidden'); $('#modal').innerHTML = ''; }
const modalHead = title => `<div class="m-head"><h2>${title}</h2><button class="icon-btn" data-act="close" title="Close (Esc)"><svg class="i"><use href="#i-x"/></svg></button></div>`;

const acctOptions = (sel, filter = () => true, blank = '— Select account —') => {
  const groups = {};
  S.accounts.filter(a => filter(a) || a.id === sel).sort((a, b) => a.code - b.code).forEach(a => (groups[a.type] ??= []).push(a));
  return `<option value="">${blank}</option>` + Object.entries(groups).map(([g, list]) =>
    `<optgroup label="${g}">${list.map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${a.code} ${esc(a.name)}</option>`).join('')}</optgroup>`).join('');
};
const listOptions = (list, sel, blank = '— Select —') => `<option value="">${blank}</option>` + list.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const opts = (arr, sel) => arr.map(v => `<option ${v === sel ? 'selected' : ''}>${v}</option>`).join('');
const pill = st => st ? `<span class="pill ${st}">${st}</span>` : '';

function journalPreview(lines) {
  if (!lines.length) return '<div class="muted">Fill in the form to see the journal entry this creates.</div>';
  const d = sum(lines, l => l.debit), c = sum(lines, l => l.credit);
  return `<table><tr><th>Account</th><th>Type</th><th class="num">Debit</th><th class="num">Credit</th></tr>
    ${lines.map(l => `<tr><td>${l.credit ? '&emsp;&emsp;' : ''}${esc(acctLabel(l.accountId))}</td><td class="muted small">${acct(l.accountId)?.type || ''}</td><td class="num">${l.debit ? money(l.debit) : ''}</td><td class="num">${l.credit ? money(l.credit) : ''}</td></tr>`).join('')}
    <tr class="total"><td colspan="2">${d === c ? '✅ Debits = Credits' : '<span class="err">❌ Not balanced</span>'}</td><td class="num">${money(d)}</td><td class="num">${money(c)}</td></tr></table>`;
}

/* Public site pages (guide, downloads): relative on the web, full address inside the desktop app. */
function siteUrl(p) { if (location.protocol.startsWith('http')) return p; return ((window.STUDYQB_AUTH && STUDYQB_AUTH.base) || 'https://studyqb.vercel.app') + '/' + p; }

/* ---------- Navigation ---------- */
const NAV = [
  [null, [['dashboard', '🏠', 'Dashboard'], ['banking', '🏦', 'Banking'], ['feed', '📋', 'To-do']]],
  ['Sales', [['sales', '💰', 'All sales'], ['invoices', '🧾', 'Invoices'], ['quotes', '📝', 'Quotes'], ['customers', '👥', 'Customers'], ['products', '📦', 'Products & services']]],
  ['Expenses', [['expenses', '💸', 'Expenses'], ['bills', '📄', 'Bills'], ['pos', '🛒', 'Purchase orders'], ['suppliers', '🏭', 'Suppliers']]],
  ['Payroll', [['employees', '🧑‍💼', 'Employees'], ['payruns', '💵', 'Pay runs']]],
  ['Accounting', [['accounts', '📚', 'Chart of accounts'], ['reconcile', '✔️', 'Reconcile'], ['journal', '📓', 'Journal entries'], ['recurring', '🔁', 'Recurring']]],
  ['Reporting', [['reports', '📊', 'Reports'], ['taxes', '🧮', 'GST / Tax centre'], ['cashflow', '🌊', 'Cash flow']]],
  ['Learning', [['learn', '🎓', 'Lessons & practice']]],
];
const PAGE_NAMES = Object.fromEntries(NAV.flatMap(([, items]) => items.map(([k, , n]) => [k, n])));
Object.assign(PAGE_NAMES, { receipts: 'Item receipts', rules: 'Bank rules', settings: 'Account and settings', users: 'Manage users', audit: 'Audit log', lists: 'All lists', rules: 'Bank rules', importdata: 'Import data', formstyle: 'Custom form styles' });


const CREATE_MENU = [
  ['Customers', [['invoice', 'Invoice'], ['payment', 'Receive payment'], ['estimate', 'Quote'], ['salesreceipt', 'Sales receipt'], ['creditnote', 'Credit note'], ['customer', 'Customer']]],
  ['Suppliers', [['expense', 'Expense'], ['cheque', 'Cheque'], ['bill', 'Bill'], ['paybill', 'Pay bills'], ['purchaseorder', 'Purchase order'], ['itemreceipt', 'Item receipt'], ['suppliercredit', 'Supplier credit'], ['supplier', 'Supplier']]],
  ['Employees', [['payrun', 'Run payroll'], ['employee', 'Employee']]],
  ['Other', [['deposit', 'Bank deposit'], ['transfer', 'Transfer'], ['journal', 'Journal entry'], ['product', 'Product / service'], ['account', 'Account'], ['statement', 'Customer statement']]],
];
const GEAR_MENU = [
  ['Your company', [['settings', 'Account and settings'], ['users', 'Manage users'], ['formstyle', 'Custom form styles'], ['accounts', 'Chart of accounts'], ['employees', 'Payroll settings']]],
  ['Lists', [['lists', 'All lists'], ['products', 'Products and services'], ['recurring', 'Recurring transactions'], ['rules', 'Bank rules']]],
  ['Tools', [['reconcile', 'Reconcile'], ['importdata', 'Import data'], ['export', 'Export data'], ['audit', 'Audit log'], ['backup', 'Back up company'], ['restore', 'Restore company']]],
  ['Profile', [['switch', 'Switch company'], ['newco', 'Create practice company'], ['reset', 'Reset this company'], ['learn', 'Lessons & help'], ['guide', 'User guide (PDF manual)'], ['download', 'Download desktop apps']]],
];
function showMenu(id, anchor, html, align = 'left') {
  $$('.menu-pop').forEach(m => m.id !== id && m.classList.add('hidden'));
  const m = $('#' + id);
  if (!m.classList.contains('hidden')) return m.classList.add('hidden');
  m.innerHTML = html; m.classList.remove('hidden');
  const r = anchor.getBoundingClientRect();
  m.style.top = (r.bottom + 6) + 'px';
  if (align === 'side') { m.style.top = Math.max(8, r.top) + 'px'; m.style.left = (r.right + 8) + 'px'; m.style.right = 'auto'; return; }
  if (align === 'left') { m.style.left = Math.max(8, r.left) + 'px'; m.style.right = 'auto'; }
  else { m.style.right = Math.max(8, innerWidth - r.right) + 'px'; m.style.left = 'auto'; }
}
const menuCols = (cols, attr) => cols.map(([h, items]) => `<div><h4>${h}</h4>${items.map(([k, n]) => `<a ${attr}="${k}">${n}</a>`).join('')}</div>`).join('');

/* ---------- Router ---------- */
let currentView = 'dashboard', viewArg = null;
function go(view, arg = null) {
  if (!VIEWS[view]) view = 'dashboard';
  currentView = view; viewArg = arg;
  $('#companyName').textContent = S.company.name;
  $('#avatar').textContent = (S.company.user || 'S').trim()[0].toUpperCase();
  $('#view').innerHTML = VIEWS[view](arg);
  VIEWS[view].after?.(arg);
  renderShell(); updateNotif(); window.scrollTo(0, 0);
  document.title = (PAGE_NAMES[view] || 'StudyQB') + ' · StudyQB';
}
const refresh = () => go(currentView, viewArg);

/* ---------- Shared list rendering ---------- */
function txnRow(t, { party = true, balance = true } = {}) {
  const st = docStatus(t);
  const bal = ['invoice', 'bill', 'creditnote', 'suppliercredit'].includes(t.type) ? openBalance(t) : (t.type === 'payment' || t.type === 'paybill') ? unappliedAmount(t) : null;
  return `<tr class="clickable" data-act="txn" data-id="${t.id}"><td>${fmtDate(t.date)}</td><td>${LABEL[t.type]}</td><td>${esc(t.no || '')}</td>${party ? `<td>${esc(partyName(t.partyId))}</td>` : ''}<td class="muted">${esc(t.memo || t.items?.[0]?.desc || '')}</td>${balance ? `<td class="num">${bal != null && Math.abs(bal) > .004 ? money(bal) : ''}</td>` : ''}<td class="num">${money(txnAmount(t))}</td><td>${pill(st)}</td><td class="no-print">${rowActions(t)}</td></tr>`;
}
function rowActions(t) {
  const b = (act, label, extra = '') => `<button class="btn sm" data-act="${act}" data-id="${t.id}" ${extra}>${label}</button>`;
  const st = docStatus(t);
  if (t.type === 'invoice' && st !== 'Paid') return b('receive', 'Receive payment');
  if (t.type === 'bill' && st !== 'Paid') return b('paybillFor', 'Make payment');
  if (t.type === 'estimate' && !['Converted', 'Closed', 'Rejected'].includes(st)) return b('convert', 'Create invoice');
  if (t.type === 'purchaseorder' && st === 'Open') return b('convert', 'Copy to bill');
  if (t.type === 'itemreceipt' && st === 'Open') return b('convert', 'Convert to bill');
  if (['payment', 'salesreceipt'].includes(t.type) && st === 'Not deposited') return b('go', 'Deposit', 'data-arg="newdeposit"');
  return b('txn', 'View/Edit');
}
function txnTable(list, opt = {}) {
  const party = opt.party !== false;
  const sorted = list.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.created || '').localeCompare(a.created || ''));
  return `<div class="tbl-wrap"><table><tr><th>Date</th><th>Type</th><th>No.</th>${party ? '<th>Name</th>' : ''}<th>Memo</th><th class="num">Balance</th><th class="num">Total</th><th>Status</th><th class="no-print">Action</th></tr>
  ${sorted.map(t => txnRow(t, { party })).join('') || `<tr><td colspan="9" class="muted" style="padding:24px;text-align:center">No transactions yet.</td></tr>`}</table></div>`;
}
/* Filter bar used by list pages */
let LISTF = { q: '', status: '', range: 'All dates' };
function filterBar(statuses) {
  return `<div class="tbl-tools no-print"><input id="lfQ" placeholder="Filter by name, no. or memo" value="${esc(LISTF.q)}" style="min-width:240px">
    ${statuses ? `<select id="lfStatus"><option value="">All statuses</option>${opts(statuses, LISTF.status)}</select>` : ''}
    <select id="lfRange">${opts(Object.keys(RANGES), LISTF.range)}</select></div>`;
}
function applyFilter(list) {
  const r = rangeOf(LISTF.range), q = LISTF.q.toLowerCase();
  return list.filter(t => t.date >= r.from && t.date <= r.to && (!LISTF.status || docStatus(t) === LISTF.status) &&
    (!q || [t.no, t.memo, partyName(t.partyId), LABEL[t.type], String(txnAmount(t))].join(' ').toLowerCase().includes(q)));
}
function bindFilter() {
  const upd = () => { LISTF = { q: $('#lfQ').value, status: $('#lfStatus')?.value || '', range: $('#lfRange').value }; const pos = $('#lfQ').selectionStart; refresh(); const q = $('#lfQ'); q.focus(); q.setSelectionRange(pos, pos); };
  $('#lfQ')?.addEventListener('input', upd); $('#lfStatus')?.addEventListener('change', upd); $('#lfRange')?.addEventListener('change', upd);
}
function listPage(title, types, buttons, statuses, extraTop = '') {
  const list = applyFilter(S.txns.filter(t => types.includes(t.type)));
  return `<div class="page-head"><h1>${title}</h1><div class="btn-group">${buttons}</div></div>${extraTop}
    <div class="tbl-wrap" style="border-radius:12px 12px 0 0;border-bottom:0">${filterBar(statuses)}</div>${txnTable(list)}`;
}
const newBtn = (type, label, primary) => `<button class="btn ${primary ? 'primary' : ''}" data-act="new" data-arg="${type}">${label}</button>`;

/* ---------- Date ranges ---------- */
function fyStartDate(ref = today()) {
  const m = (S.company.fyStart || 1) - 1, y = +ref.slice(0, 4), d = new Date(y, m, 1);
  return iso(new Date(ref) >= d ? d : new Date(y - 1, m, 1));
}
const RANGES = {
  'All dates': () => ({ from: '0000-01-01', to: '9999-12-31' }),
  'Today': () => ({ from: today(), to: today() }),
  'This month': () => { const d = new Date(); return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }; },
  'Last month': () => { const d = new Date(); return { from: iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: iso(new Date(d.getFullYear(), d.getMonth(), 0)) }; },
  'This quarter': () => { const d = new Date(), q = Math.floor(d.getMonth() / 3) * 3; return { from: iso(new Date(d.getFullYear(), q, 1)), to: iso(new Date(d.getFullYear(), q + 3, 0)) }; },
  'Last 30 days': () => ({ from: addDays(today(), -30), to: today() }),
  'Last 90 days': () => ({ from: addDays(today(), -90), to: today() }),
  'Last 365 days': () => ({ from: addDays(today(), -365), to: today() }),
  'This financial year': () => { const f = fyStartDate(); return { from: f, to: addDays(iso(new Date(+f.slice(0, 4) + 1, +f.slice(5, 7) - 1, 1)), -1) }; },
  'Financial year to date': () => ({ from: fyStartDate(), to: today() }),
  'Last financial year': () => { const f = fyStartDate(); const p = iso(new Date(+f.slice(0, 4) - 1, +f.slice(5, 7) - 1, 1)); return { from: p, to: addDays(f, -1) }; },
  'This calendar year': () => { const y = new Date().getFullYear(); return { from: y + '-01-01', to: y + '-12-31' }; },
};
const rangeOf = name => (RANGES[name] || RANGES['All dates'])();

/* ---------- To-do items (business feed) ---------- */
function todoItems() {
  const items = [];
  const inv = S.txns.filter(t => t.type === 'invoice' && docStatus(t) === 'Overdue');
  if (inv.length) items.push({ ic: '⚠️', text: `${inv.length} overdue invoice${inv.length > 1 ? 's' : ''} totalling ${money(sum(inv, openBalance))}`, act: 'go', arg: 'invoices', label: 'Review invoices', set: () => LISTF.status = 'Overdue' });
  const bills = S.txns.filter(t => t.type === 'bill' && docStatus(t) !== 'Paid' && t.dueDate <= addDays(today(), 7));
  if (bills.length) items.push({ ic: '📄', text: `${bills.length} bill${bills.length > 1 ? 's' : ''} due within 7 days (${money(sum(bills, openBalance))})`, act: 'go', arg: 'bills', label: 'Pay bills' });
  const fr = S.bankFeed.filter(f => f.status === 'review').length;
  if (fr) items.push({ ic: '🏦', text: `${fr} bank transaction${fr > 1 ? 's' : ''} waiting to be categorised`, act: 'go', arg: 'banking', label: 'Go to Banking' });
  const und = undepositedItems();
  if (und.length) items.push({ ic: '💰', text: `${und.length} payment${und.length > 1 ? 's' : ''} in Undeposited Funds (${money(sum(und, txnAmount))}) not yet banked`, act: 'go', arg: 'newdeposit', label: 'Make a bank deposit' });
  const q = S.txns.filter(t => t.type === 'estimate' && t.status === 'Accepted');
  if (q.length) items.push({ ic: '📝', text: `${q.length} accepted quote${q.length > 1 ? 's' : ''} ready to invoice`, act: 'go', arg: 'quotes', label: 'View quotes' });
  const rec = S.recurring.filter(r => !r.auto && r.nextDate <= addDays(today(), 7));
  if (rec.length) items.push({ ic: '🔁', text: `${rec.length} recurring transaction reminder${rec.length > 1 ? 's' : ''} due soon`, act: 'go', arg: 'recurring', label: 'Open recurring' });
  const gst = balance(SYS.gst);
  if (Math.abs(gst) > 0.004) items.push({ ic: '🧮', text: `${S.company.taxName} ${gst > 0 ? 'payable' : 'refundable'} balance is ${money(Math.abs(gst))}`, act: 'go', arg: 'taxes', label: 'Tax centre' });
  const lastRec = S.reconciliations.filter(r => r.accountId === 'a1000').sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!lastRec || lastRec.date < addDays(today(), -35)) items.push({ ic: '✔️', text: `Your main bank account has not been reconciled ${lastRec ? 'since ' + fmtDate(lastRec.date) : 'yet'}`, act: 'go', arg: 'reconcile', label: 'Reconcile now' });
  return items;
}
function updateNotif() { $('#notifDot').classList.toggle('hidden', !todoItems().length); }

/* ---------- Views ---------- */
const VIEWS = {};

VIEWS.dashboard = () => {
  const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const DR = (VIEWS.dashboard.range ||= 'Financial year to date'), range = rangeOf(DR);
  const ER = (VIEWS.dashboard.erange ||= 'Last 30 days'), erange = rangeOf(ER);
  const inc = groupTotal('Income', range), exp = groupTotal('Expense', range), ni = round(inc - exp);
  const last365 = rangeOf('Last 365 days');
  const invs = S.txns.filter(t => t.type === 'invoice' && t.date >= last365.from);
  const unpaid = invs.filter(t => docStatus(t) !== 'Paid'), overdue = unpaid.filter(t => docStatus(t) === 'Overdue');
  const pays = S.txns.filter(t => ['payment', 'salesreceipt'].includes(t.type) && t.date >= addDays(today(), -30));
  const notDep = pays.filter(p => docStatus(p) === 'Not deposited'), dep = pays.filter(p => docStatus(p) === 'Deposited');
  const banks = S.accounts.filter(isBankish);
  const expCats = S.accounts.filter(a => TYPES[a.type].group === 'Expense').map(a => ({ a, v: balance(a.id, erange) })).filter(x => x.v > 0).sort((x, y) => y.v - x.v);
  const etot = sum(expCats, x => x.v), prev = groupTotal('Expense', { from: addDays(erange.from, -(new Date(erange.to) - new Date(erange.from)) / 864e5 - 1), to: addDays(erange.from, -1) });
  const segs = [...expCats.slice(0, 4), ...(expCats.length > 4 ? [{ a: { name: 'Everything else' }, v: sum(expCats.slice(4), x => x.v) }] : [])];
  const COLORS = ['#1d5c3a', '#3f9a68', '#8cc9a4', '#c98a12', '#9aa59f'];
  let acc = 0; const C = 2 * Math.PI * 42;
  const donut = `<svg viewBox="0 0 110 110" width="128" height="128"><circle cx="55" cy="55" r="42" fill="none" stroke="var(--line)" stroke-width="16"/>${segs.map((s, i) => { const len = etot ? s.v / etot * C : 0; const el = `<circle cx="55" cy="55" r="42" fill="none" stroke="${COLORS[i]}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 55 55)"/>`; acc += len; return el; }).join('')}</svg>`;
  const todos = todoItems(), W = UI.widgets;
  const chips = ['accounting', 'expenses', 'sales', 'customers', 'inventory', 'payroll', 'tax', 'insights'].map(k => APPS.find(a => a.k === k));
  const rangeSel = (id, val) => `<select id="${id}" style="width:auto;border:0;background:none;font-weight:600;color:var(--ink-2);padding:2px">${opts(Object.keys(RANGES), val)}</select>`;
  const cards = [];
  if (W.invoices) cards.push(`<div class="card" style="flex:2 1 560px"><div class="card-h"><h2>Sales & get paid funnel</h2><span class="muted small">Last 365 days · <a data-act="go" data-arg="invoices">View invoices</a></span></div>
      <div class="stage-row">
        <div class="stage"><div class="muted">Not paid</div><div class="amt pv">${money(sum(unpaid, openBalance))}</div><span class="pill Overdue">${overdue.length} overdue · <span class="pv">${money(sum(overdue, openBalance))}</span></span><div class="small muted" style="margin-top:8px">${unpaid.length - overdue.length} not due yet</div></div>
        <div class="stage paid"><div class="muted">Paid · last 30 days</div><div class="amt pv">${money(sum(pays, txnAmount))}</div><span class="pill Open">${notDep.length} not deposited</span></div>
        <div class="stage dep"><div class="muted">Deposited · last 30 days</div><div class="amt pv">${money(sum(dep, txnAmount))}</div><span class="pill Deposited">${dep.length} deposited</span></div>
      </div><div class="btn-group" style="margin-top:14px"><button class="btn sm outline" data-act="new" data-arg="invoice">Create invoice</button><button class="btn sm" data-act="new" data-arg="payment">Receive payment</button>${notDep.length ? '<button class="btn sm" data-act="go" data-arg="newdeposit">Deposit payments</button>' : ''}</div></div>`);
  if (W.banks) cards.push(`<div class="card" style="flex:1 1 340px"><div class="card-h"><h2>Bank accounts</h2><span class="muted small">As of today</span></div>
      <div class="muted small">Today's bank balance</div><div class="big pv" style="margin-bottom:8px">${money(sum(S.accounts.filter(a => a.type === 'Bank'), a => balance(a.id)))}</div>
      ${banks.map(a => { const fb = feedBalance(a.id), rv = S.bankFeed.filter(f => f.accountId === a.id && f.status === 'review').length;
        return `<div style="display:flex;gap:12px;padding:11px 0;border-top:1px solid var(--line)"><span class="gi" style="width:34px;height:34px;border-radius:50%;background:var(--brand-soft);color:var(--brand-ink);display:grid;place-items:center;flex:none">${svg(a.type === 'Bank' ? 'a-bank' : 'a-expenses', 'sm')}</span><div style="flex:1"><a data-act="go" data-arg="register" data-id="${a.id}"><b>${esc(a.name)}</b></a>
        <div class="small" style="display:flex;justify-content:space-between"><span class="muted">Bank balance</span><span class="pv">${fb == null ? '—' : money(fb)}</span></div><div class="small" style="display:flex;justify-content:space-between"><span class="muted">In StudyQB</span><b class="pv">${money(balance(a.id))}</b></div>
        ${rv ? `<div class="small" style="text-align:right"><a data-act="bankGo" data-id="${a.id}">${rv} to review</a></div>` : ''}</div></div>`; }).join('')}</div>`);
  if (W.pl) cards.push(`<div class="card" style="flex:1 1 320px"><div class="card-h"><h2>Profit & loss</h2>${rangeSel('dashRange', DR)}</div>
      <div class="muted small">Net profit</div><div class="big pv" style="color:${ni >= 0 ? 'var(--good)' : 'var(--bad)'}">${money(ni)}</div>
      <div style="margin-top:14px" class="small">Income <b style="float:right" class="pv">${money(inc)}</b></div><div class="hbar"><span style="width:${Math.max(inc, exp) ? inc / Math.max(inc, exp) * 100 : 0}%;background:var(--brand)"></span></div>
      <div class="small">Expenses <b style="float:right" class="pv">${money(exp)}</b></div><div class="hbar"><span style="width:${Math.max(inc, exp) ? exp / Math.max(inc, exp) * 100 : 0}%;background:#8cc9a4"></span></div>
      <a data-act="report" data-arg="pl">See profit and loss report</a></div>`);
  if (W.expenses) cards.push(`<div class="card" style="flex:1 1 320px"><div class="card-h"><h2>Expenses</h2>${rangeSel('dashERange', ER)}</div>
      <div class="muted small">Spending for ${ER.toLowerCase()}</div><div class="big pv">${money(etot)}</div><div class="small muted">${prev ? `${etot >= prev ? '▲' : '▼'} ${Math.abs(Math.round((etot - prev) / prev * 100))}% from prior period` : '— from prior period'}</div>
      <div class="donut-wrap" style="margin-top:10px">${donut}<div class="legend">${segs.map((s, i) => `<div><i style="background:${COLORS[i]}"></i><span style="flex:1">${esc(s.a.name)}</span><b class="pv">${money(s.v)}</b></div>`).join('') || '<div class="muted">No spending yet</div>'}</div></div>
      <a data-act="new" data-arg="expense">Add an expense</a></div>`);
  if (W.todo) cards.push(`<div class="card" style="flex:1 1 320px"><div class="card-h"><h2>To-do</h2><a data-act="go" data-arg="feed" class="small">View all</a></div>${todos.slice(0, 5).map(todoHtml).join('') || '<div class="muted">You are all caught up.</div>'}</div>`);
  return `<div class="dash"><div class="dash-top"><div class="greet">${greet}, ${esc(S.company.user)}!</div>
    <div class="app-chips">${chips.map(a => `<button class="app-chip" data-rail="app:${a.k}"><span class="ci">${svg(a.ic)}</span>${a.n}</button>`).join('')}</div></div>
  <div class="chips no-print"><span class="lbl">Create actions</span>
    <button class="chip" data-act="new" data-arg="invoice">Create invoice</button><button class="chip" data-act="new" data-arg="payment">Receive payment</button>
    <button class="chip" data-act="new" data-arg="cheque">Write cheque</button><button class="chip" data-act="new" data-arg="deposit">Add bank deposit</button>
    <button class="chip" data-act="new" data-arg="expense">Record expense</button><button class="chip" data-act="new" data-arg="bill">Enter bill</button>
    <a data-act="showCreate" style="margin-left:6px">Show all</a></div>
  <div class="section-h"><h2>Business at a glance</h2><div class="btn-group"><button class="icon-btn" data-rail="customise" title="Customise widgets">${svg('i-sliders')}</button><button class="icon-btn ${UI.privacy ? 'on' : ''}" data-act="privacy" title="${UI.privacy ? 'Show' : 'Hide'} amounts (privacy)">${svg(UI.privacy ? 'i-eye-off' : 'i-eye')}</button></div></div>
  <div class="row">${cards.join('') || '<div class="card muted">All widgets are hidden — use Customise to show them.</div>'}</div>
  <div class="section-h"><h2>Recent transactions</h2><a data-act="go" data-arg="sales">View all sales</a></div>${txnTable(S.txns.slice().sort((a, b) => (b.created || '').localeCompare(a.created || '') || b.date.localeCompare(a.date)).slice(0, 8))}</div>`;
};
VIEWS.dashboard.after = () => {
  $('#dashRange') && ($('#dashRange').onchange = e => { VIEWS.dashboard.range = e.target.value; refresh(); });
  $('#dashERange') && ($('#dashERange').onchange = e => { VIEWS.dashboard.erange = e.target.value; refresh(); });
};
const todoHtml = t => `<div class="todo"><div class="ti-ic">${t.ic}</div><div style="flex:1">${t.text}<br><a data-act="todo" data-arg="${t.arg}" data-id="${t.label}">${t.label} →</a></div></div>`;

VIEWS.feed = () => `<h1>To-do</h1><div class="card" style="max-width:760px">${todoItems().map(todoHtml).join('') || '<div class="muted">You are all caught up. 🎉</div>'}</div>`;

/* Sales */
VIEWS.sales = () => {
  const inv = S.txns.filter(t => t.type === 'invoice');
  const quotes = S.txns.filter(t => t.type === 'estimate' && ['Pending', 'Accepted'].includes(docStatus(t)));
  const unpaid = inv.filter(t => docStatus(t) !== 'Paid'), od = unpaid.filter(t => docStatus(t) === 'Overdue');
  const paid30 = S.txns.filter(t => ['payment', 'salesreceipt'].includes(t.type) && t.date >= addDays(today(), -30));
  const top = `<div class="row" style="margin-bottom:16px">
    <div class="card"><div class="muted small">QUOTES (OPEN)</div><div class="big">${money(sum(quotes, txnAmount))}</div><div class="small muted">${quotes.length} open quotes</div></div>
    <div class="card"><div class="muted small">UNPAID</div><div class="big">${money(sum(unpaid, openBalance))}</div><div class="small muted">${unpaid.length} invoices</div></div>
    <div class="card"><div class="muted small">OVERDUE</div><div class="big" style="color:var(--bad)">${money(sum(od, openBalance))}</div><div class="small muted">${od.length} invoices</div></div>
    <div class="card"><div class="muted small">PAID — LAST 30 DAYS</div><div class="big" style="color:var(--good)">${money(sum(paid30, txnAmount))}</div><div class="small muted">${paid30.length} payments</div></div></div>`;
  return listPage('All sales', CUST_TYPES, newBtn('estimate', 'New quote') + newBtn('salesreceipt', 'Sales receipt') + newBtn('payment', 'Receive payment') + newBtn('invoice', 'Create invoice', true), ['Open', 'Partially paid', 'Overdue', 'Paid', 'Pending', 'Accepted', 'Converted', 'Not deposited', 'Deposited'], top);
};
VIEWS.invoices = () => listPage('Invoices', ['invoice'], newBtn('payment', 'Receive payment') + newBtn('invoice', 'Create invoice', true), ['Open', 'Partially paid', 'Overdue', 'Paid']);
VIEWS.quotes = () => listPage('Quotes', ['estimate'], newBtn('estimate', 'Create quote', true), ['Pending', 'Accepted', 'Rejected', 'Converted', 'Closed'], `<div class="hint">A quote (estimate) does not affect the books. When the customer accepts, click <b>Create invoice</b> to convert it.</div>`);
VIEWS.receipts = () => listPage('Item receipts', ['itemreceipt'], newBtn('purchaseorder', 'Create purchase order') + newBtn('itemreceipt', 'Create item receipt', true), ['Open', 'Billed'], `<div class="hint">An <b>item receipt</b> records goods received from a supplier before their bill arrives: it increases Qty on hand and Accounts Payable. When the bill arrives, use <b>Convert to bill</b> (or add the receipt from <b>Suggested transactions</b> on the bill).</div>`);
VIEWS.expenses = () => listPage('Expenses', [...PURCH_ITEM_TYPES.filter(t => t !== 'purchaseorder'), 'paybill', 'payrun'], newBtn('cheque', 'Write cheque') + newBtn('bill', 'Enter bill') + newBtn('paybill', 'Pay bills') + newBtn('expense', 'New expense', true), ['Open', 'Partially paid', 'Overdue', 'Paid', 'Unapplied']);
VIEWS.bills = () => {
  const bills = S.txns.filter(t => t.type === 'bill'), unpaid = bills.filter(t => docStatus(t) !== 'Paid'), od = unpaid.filter(t => docStatus(t) === 'Overdue');
  return listPage('Bills', ['bill'], newBtn('paybill', 'Pay bills') + newBtn('bill', 'Enter bill', true), ['Open', 'Partially paid', 'Overdue', 'Paid'],
    `<div class="row" style="margin-bottom:16px"><div class="card"><div class="muted small">UNPAID BILLS</div><div class="big">${money(sum(unpaid, openBalance))}</div></div><div class="card"><div class="muted small">OVERDUE</div><div class="big" style="color:var(--bad)">${money(sum(od, openBalance))}</div></div><div class="card"><div class="muted small">DUE IN NEXT 7 DAYS</div><div class="big">${money(sum(unpaid.filter(b => b.dueDate >= today() && b.dueDate <= addDays(today(), 7)), openBalance))}</div></div></div>`);
};
VIEWS.pos = () => listPage('Purchase orders', ['purchaseorder'], newBtn('purchaseorder', 'Create purchase order', true), ['Open', 'Closed'], `<div class="hint">A purchase order is a request to a supplier — it does not affect the books. When goods arrive, use <b>Copy to bill</b>.</div>`);
VIEWS.payruns = () => listPage('Pay runs', ['payrun'], newBtn('payrun', 'Run payroll', true), null);
VIEWS.journal = () => listPage('Journal entries', ['journal'], newBtn('journal', 'New journal entry', true), null, `<div class="hint">Use journal entries for adjustments: depreciation, accruals, prepayments, corrections and opening balances. Total debits must equal total credits.</div>`);
['sales', 'invoices', 'quotes', 'expenses', 'bills', 'pos', 'payruns', 'journal', 'receipts'].forEach(k => VIEWS[k].after = bindFilter);

/* Names lists */
function nameList(kind) {
  const isC = kind === 'customer', list = isC ? S.customers : kind === 'supplier' ? S.suppliers : S.employees;
  const docType = isC ? 'invoice' : 'bill';
  const title = isC ? 'Customers' : kind === 'supplier' ? 'Suppliers' : 'Employees';
  const q = (VIEWS[kind + 's'].q || '').toLowerCase();
  const rows = list.filter(p => !q || p.name.toLowerCase().includes(q));
  let head, body;
  if (kind === 'employee') {
    head = '<th>Name</th><th>Email</th><th class="num">Pay rate</th><th class="num">Std hours</th><th class="num">Tax %</th><th class="num">Super %</th><th class="num">YTD gross</th><th></th>';
    const fy = rangeOf('Financial year to date');
    body = rows.map(e => `<tr class="clickable" data-act="editName" data-arg="employee" data-id="${e.id}"><td><b>${esc(e.name)}</b></td><td>${esc(e.email || '')}</td><td class="num">${money(e.rate)}/hr</td><td class="num">${e.hours}</td><td class="num">${e.taxRate}%</td><td class="num">${e.superRate}%</td><td class="num">${money(sum(S.txns.filter(t => t.type === 'payrun' && t.date >= fy.from), t => payCalc(t).rows.filter(r => r.employeeId === e.id).reduce((s, r) => s + r.gross, 0)))}</td><td><span class="btn sm">Edit</span></td></tr>`).join('');
  } else {
    head = `<th>Name</th><th>Company</th><th>Phone</th><th>Email</th><th class="num">Open balance</th><th>Action</th>`;
    body = rows.map(p => { const bal = sum(S.txns.filter(t => t.partyId === p.id && [docType, isC ? 'creditnote' : 'suppliercredit'].includes(t.type)), t => openBalance(t) * (['creditnote', 'suppliercredit'].includes(t.type) ? -1 : 1));
      return `<tr class="clickable" data-act="go" data-arg="party" data-id="${p.id}"><td><b>${esc(p.name)}</b></td><td>${esc(p.company || '')}</td><td>${esc(p.phone || '')}</td><td>${esc(p.email || '')}</td><td class="num">${money(bal)}</td><td>${isC ? `<button class="btn sm" data-act="new" data-arg="invoice" data-id="${p.id}">Create invoice</button>` : `<button class="btn sm" data-act="new" data-arg="bill" data-id="${p.id}">Enter bill</button>`}</td></tr>`; }).join('');
  }
  return `<div class="page-head"><h1>${title}</h1><div class="btn-group">${kind === 'employee' ? newBtn('payrun', 'Run payroll') : ''}<button class="btn primary" data-act="editName" data-arg="${kind}">New ${kind}</button></div></div>
  ${kind === 'employee' ? '<div class="hint">Simplified payroll for learning: gross pay = hours × rate; tax is withheld at the employee\'s % and employer super/retirement is added on top.</div>' : ''}
  <div class="tbl-wrap"><div class="tbl-tools"><input id="nameQ" placeholder="Search ${title.toLowerCase()}" value="${esc(VIEWS[kind + 's'].q || '')}" style="min-width:240px"></div><table><tr>${head}</tr>${body || `<tr><td colspan="8" class="muted" style="padding:24px;text-align:center">No ${title.toLowerCase()} yet.</td></tr>`}</table></div>`;
}
for (const k of ['customer', 'supplier', 'employee']) {
  VIEWS[k + 's'] = () => nameList(k);
  VIEWS[k + 's'].after = () => { $('#nameQ').oninput = e => { VIEWS[k + 's'].q = e.target.value; refresh(); const q = $('#nameQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }; };
}
VIEWS.party = id => {
  const p = party(id); if (!p) return VIEWS.dashboard();
  const isC = S.customers.includes(p), kind = isC ? 'customer' : 'supplier';
  const list = S.txns.filter(t => t.partyId === id);
  const docs = list.filter(t => t.type === (isC ? 'invoice' : 'bill'));
  const open = sum(docs, openBalance), od = sum(docs.filter(d => docStatus(d) === 'Overdue'), openBalance);
  const btn = isC ? newBtn('payment', 'Receive payment').replace('data-arg', `data-id="${id}" data-arg`) + `<button class="btn" data-act="statement" data-id="${id}">Statement</button>` + newBtn('invoice', 'Create invoice', true).replace('data-arg', `data-id="${id}" data-arg`)
    : newBtn('paybill', 'Pay bills').replace('data-arg', `data-id="${id}" data-arg`) + newBtn('expense', 'Expense').replace('data-arg', `data-id="${id}" data-arg`) + newBtn('bill', 'Enter bill', true).replace('data-arg', `data-id="${id}" data-arg`);
  return `<a data-act="go" data-arg="${kind}s">← ${isC ? 'Customers' : 'Suppliers'}</a>
  <div class="page-head" style="margin-top:8px"><div><h1>${esc(p.name)}</h1><div class="muted">${[p.company, p.email, p.phone, p.address].filter(Boolean).map(esc).join(' · ')} · Terms: ${p.terms ? 'Net ' + p.terms : 'Due on receipt'}</div></div>
  <div class="btn-group"><button class="btn" data-act="editName" data-arg="${kind}" data-id="${id}">Edit</button>${btn}</div></div>
  <div class="row" style="margin-bottom:16px"><div class="card"><div class="muted small">OPEN BALANCE</div><div class="big">${money(open)}</div></div><div class="card"><div class="muted small">OVERDUE</div><div class="big" style="color:var(--bad)">${money(od)}</div></div>
  <div class="card"><div class="muted small">${isC ? 'TOTAL SALES' : 'TOTAL PURCHASES'} (ALL TIME)</div><div class="big">${money(sum(list.filter(t => (isC ? ['invoice', 'salesreceipt'] : ['bill', 'expense', 'cheque']).includes(t.type)), t => invTotals(t).total))}</div></div></div>
  <h2>Transaction list</h2>${txnTable(list, { party: false })}`;
};

/* Products & services */
VIEWS.products = () => {
  const q = (VIEWS.products.q || '').toLowerCase();
  const rows = S.products.filter(p => !q || (p.name + p.sku).toLowerCase().includes(q));
  const low = S.products.filter(p => p.type === 'Inventory' && qtyOnHand(p) <= (p.reorder || 0)).length;
  return `<div class="page-head"><h1>Products and services</h1><div class="btn-group"><button class="btn" data-act="report" data-arg="invval">Inventory valuation</button><button class="btn primary" data-act="editName" data-arg="product">New product / service</button></div></div>
  ${low ? `<div class="hint">⚠️ ${low} inventory item(s) at or below reorder point.</div>` : ''}
  <div class="tbl-wrap"><div class="tbl-tools"><input id="prodQ" placeholder="Search name or SKU" value="${esc(VIEWS.products.q || '')}" style="min-width:240px"></div>
  <table><tr><th>Name</th><th>SKU</th><th>Type</th><th>Description</th><th class="num">Sales price</th><th class="num">Cost</th><th class="num">Qty on hand</th><th>${S.company.taxName}</th><th>Action</th></tr>
  ${rows.map(p => `<tr class="clickable" data-act="editName" data-arg="product" data-id="${p.id}"><td><b>${esc(p.name)}</b></td><td>${esc(p.sku || '')}</td><td>${p.type}</td><td class="muted">${esc(p.desc || '')}</td><td class="num">${money(p.price || 0)}</td><td class="num">${p.cost ? money(p.cost) : ''}</td><td class="num">${p.type === 'Inventory' ? qtyOnHand(p) : ''}</td><td>${p.tax ? '✓' : ''}</td><td><span class="btn sm">Edit</span></td></tr>`).join('') || '<tr><td colspan="9" class="muted" style="padding:24px;text-align:center">No products or services yet.</td></tr>'}
  </table></div>`;
};
VIEWS.products.after = () => { $('#prodQ').oninput = e => { VIEWS.products.q = e.target.value; refresh(); const q = $('#prodQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }; };

/* Chart of accounts & registers */
VIEWS.accounts = () => {
  const groups = ['Asset', 'Liability', 'Equity', 'Income', 'Expense'];
  const q = (VIEWS.accounts.q || '').toLowerCase();
  return `<div class="page-head"><h1>Chart of accounts</h1><div class="btn-group"><button class="btn" data-act="go" data-arg="reconcile">Reconcile</button><button class="btn" data-act="report" data-arg="tb">Run trial balance</button><button class="btn primary" data-act="editName" data-arg="account">New account</button></div></div>
  <div class="hint">💡 <b>Assets = Liabilities + Equity.</b> Assets &amp; expenses increase with a <b>debit</b>; liabilities, equity &amp; income increase with a <b>credit</b>.</div>
  <div class="tbl-wrap"><div class="tbl-tools"><input id="acctQ" placeholder="Filter by name or number" value="${esc(VIEWS.accounts.q || '')}" style="min-width:240px"></div>
  <table><tr><th>Number</th><th>Name</th><th>Account type</th><th>Detail</th><th class="num">Balance</th><th>Action</th></tr>
  ${groups.map(g => `<tr class="section"><td colspan="6">${g}</td></tr>` + S.accounts.filter(a => TYPES[a.type].group === g && (!q || (a.code + ' ' + a.name).toLowerCase().includes(q))).sort((a, b) => a.code - b.code).map(a =>
    `<tr><td>${a.code}</td><td><a data-act="go" data-arg="register" data-id="${a.id}">${esc(a.name)}</a>${isSysAcct(a.id) ? ' <span class="muted small">(system)</span>' : ''}</td><td>${a.type}</td><td class="muted small">${esc(a.desc || '')}</td><td class="num">${['Asset', 'Liability', 'Equity'].includes(g) ? money(balance(a.id)) : ''}</td>
    <td><div class="btn-group"><button class="btn sm" data-act="go" data-arg="register" data-id="${a.id}">${isBankish(a) || ['Asset', 'Liability', 'Equity'].includes(g) ? 'View register' : 'Run report'}</button><button class="btn sm" data-act="editName" data-arg="account" data-id="${a.id}">Edit</button></div></td></tr>`).join('')).join('')}
  </table></div>`;
};
VIEWS.accounts.after = () => { $('#acctQ').oninput = e => { VIEWS.accounts.q = e.target.value; refresh(); const q = $('#acctQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }; };
VIEWS.register = id => {
  const a = acct(id); if (!a) return VIEWS.accounts();
  const nd = TYPES[a.type].normal === 'D';
  let run = 0;
  const rows = S.txns.flatMap(t => t.lines.filter(l => l.accountId === id).map(l => ({ t, l }))).sort((x, y) => x.t.date.localeCompare(y.t.date) || (x.t.created || '').localeCompare(y.t.created || ''));
  const out = rows.map(({ t, l }) => {
    run += nd ? l.debit - l.credit : l.credit - l.debit;
    const other = t.lines.filter(x => x.accountId !== id).map(x => acctName(x.accountId));
    return `<tr class="clickable" data-act="txn" data-id="${t.id}"><td>${fmtDate(t.date)}</td><td>${esc(t.no || '')}</td><td>${LABEL[t.type]}</td><td>${esc(partyName(t.partyId))}</td><td class="muted small">${esc([...new Set(other)].length > 1 ? '-Split-' : other[0] || '')}</td><td class="muted">${esc(l.desc || t.memo || '')}</td><td class="num">${l.debit ? money(l.debit) : ''}</td><td class="num">${l.credit ? money(l.credit) : ''}</td><td>${S.cleared[t.id + '|' + id] || ''}</td><td class="num">${money(run)}</td></tr>`;
  }).reverse().join('');
  return `<a data-act="go" data-arg="accounts">← Chart of accounts</a>
  <div class="page-head" style="margin-top:8px"><div><h1>${a.code} ${esc(a.name)}</h1><div class="muted">${a.type} · normal balance: ${nd ? 'Debit' : 'Credit'}</div></div>
  <div class="btn-group">${isBankish(a) ? `<button class="btn" data-act="go" data-arg="reconcile" data-id="${a.id}">Reconcile</button>` : ''}<div class="card" style="padding:8px 14px;min-width:0"><span class="muted small">ENDING BALANCE</span> <b style="font-size:18px">${money(run)}</b></div></div></div>
  <div class="tbl-wrap"><table><tr><th>Date</th><th>Ref no.</th><th>Type</th><th>Payee / name</th><th>Account</th><th>Memo</th><th class="num">${nd ? 'Increase (Dr)' : 'Decrease (Dr)'}</th><th class="num">${nd ? 'Decrease (Cr)' : 'Increase (Cr)'}</th><th title="R = reconciled">R</th><th class="num">Balance</th></tr>
  ${out || '<tr><td colspan="10" class="muted" style="padding:24px;text-align:center">No activity in this account.</td></tr>'}</table></div>`;
};

/* Recurring */
VIEWS.recurring = () => `<div class="page-head"><h1>Recurring transactions</h1><span class="muted">Create one from any invoice, bill, expense or journal using <b>Make recurring</b>.</span></div>
  <div class="tbl-wrap"><table><tr><th>Template name</th><th>Type</th><th>Txn type</th><th>Interval</th><th>Next date</th><th>Name</th><th class="num">Amount</th><th>Action</th></tr>
  ${S.recurring.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${r.auto ? 'Scheduled (automatic)' : 'Reminder'}</td><td>${LABEL[r.tpl.type]}</td><td>${r.interval}</td><td>${fmtDate(r.nextDate)}</td><td>${esc(partyName(r.tpl.partyId))}</td><td class="num">${money(txnAmount({ ...r.tpl, lines: [] }))}</td>
    <td><div class="btn-group"><button class="btn sm primary" data-act="useRecurring" data-id="${r.id}">Use</button><button class="btn sm" data-act="editRecurring" data-id="${r.id}">Edit</button><button class="btn sm danger" data-act="delRecurring" data-id="${r.id}">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="padding:24px;text-align:center">No recurring templates yet.</td></tr>'}
  </table></div>
  <div class="hint"><b>Scheduled</b> templates create transactions automatically on the next date (when you open StudyQB). <b>Reminder</b> templates appear in your To-do list; click <b>Use</b> to create the transaction.</div>`;

/* Audit log */
VIEWS.audit = () => `<div class="page-head"><h1>Audit log</h1><span class="muted">Every add, edit and delete is recorded with the user and time.</span></div>
  <div class="tbl-wrap"><table><tr><th>Date changed</th><th>User</th><th>Event</th><th>Name / transaction</th><th class="num">Amount</th><th></th></tr>
  ${S.audit.map(a => `<tr><td>${new Date(a.when).toLocaleString()}</td><td>${esc(a.user)}</td><td>${esc(a.action)}</td><td>${esc(a.what)}</td><td class="num">${a.amount ? money(a.amount) : ''}</td><td>${a.txnId && S.txns.some(t => t.id === a.txnId) ? `<button class="btn sm" data-act="txn" data-id="${a.txnId}">View</button>` : ''}</td></tr>`).join('')}</table></div>`;

/* Users */
VIEWS.users = () => `<div class="page-head"><h1>Manage users</h1><button class="btn primary" data-act="editName" data-arg="user">Add user</button></div>
  <div class="hint">For classroom use: pick who is working now — their name is recorded in the audit log. (No passwords; data stays in this browser.)</div>
  <div class="tbl-wrap"><table><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr>
  ${S.users.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email || '')}</td><td>${esc(u.role)}</td><td>${u.name === S.company.user ? '<span class="pill Paid">Signed in</span>' : ''}</td><td><div class="btn-group"><button class="btn sm" data-act="switchUser" data-id="${u.id}">Sign in as</button><button class="btn sm" data-act="editName" data-arg="user" data-id="${u.id}">Edit</button></div></td></tr>`).join('')}</table></div>`;

/* All lists */
VIEWS.lists = () => {
  const L = [['customers', 'Customers', S.customers.length], ['suppliers', 'Suppliers', S.suppliers.length], ['employees', 'Employees', S.employees.length], ['products', 'Products and services', S.products.length], ['accounts', 'Chart of accounts', S.accounts.length], ['recurring', 'Recurring transactions', S.recurring.length], ['rules', 'Bank rules', S.rules.length], ['users', 'Users', S.users.length], ['payterms', 'Payment terms', 6]];
  return `<h1>All lists</h1><div class="list-grid">${L.map(([k, n, c]) => `<div class="card" data-act="go" data-arg="${k === 'payterms' ? 'settings' : k}"><h3>${n}</h3><div class="muted">${c} item${c === 1 ? '' : 's'}</div></div>`).join('')}</div>`;
};

/* Settings */
VIEWS.settings = tab => {
  tab ||= 'company'; const c = S.company;
  const tabs = { company: 'Company', sales: 'Sales', expenses: 'Expenses', advanced: 'Advanced', data: 'Data' };
  const f = (id, label, val, type = 'text') => `<div><label>${label}</label><input id="${id}" type="${type}" value="${esc(val ?? '')}"></div>`;
  let body = '';
  if (tab === 'company') body = `<div class="form-grid">${f('sName', 'Company name', c.name)}${f('sLegal', 'Legal name', c.legal)}${f('sTaxId', 'Business / tax ID (ABN, GSTIN, EIN…)', c.taxId)}${f('sEmail', 'Company email', c.email)}${f('sPhone', 'Phone', c.phone)}${f('sAddr', 'Address', c.address)}</div>`;
  if (tab === 'sales') body = `<div class="form-grid"><div><label>Default payment terms (customers)</label><select id="sTerms">${[0, 7, 14, 30, 60].map(n => `<option value="${n}" ${+c.terms === n ? 'selected' : ''}>${n ? 'Net ' + n : 'Due on receipt'}</option>`).join('')}</select></div>${f('sNextInv', 'Next invoice number', nextNo('invoice'), 'number')}${f('sNextQ', 'Next quote number', nextNo('estimate'), 'number')}</div><p><a data-act="go" data-arg="formstyle">Customise invoice look (Custom form styles) →</a></p>`;
  if (tab === 'expenses') body = `<div class="form-grid"><div><label>Default bill terms (suppliers)</label><select id="sBillTerms">${[0, 7, 14, 30, 60].map(n => `<option value="${n}" ${+(c.billTerms ?? 30) === n ? 'selected' : ''}>${n ? 'Net ' + n : 'Due on receipt'}</option>`).join('')}</select></div>${f('sNextPO', 'Next purchase order number', nextNo('purchaseorder'), 'number')}</div>`;
  if (tab === 'advanced') body = `<div class="form-grid"><div><label>First month of financial year</label><select id="sFy">${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => `<option value="${i + 1}" ${+c.fyStart === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    ${f('sCur', 'Currency symbol', c.currency)}${f('sTaxName', 'Sales tax name (GST, VAT, Sales tax)', c.taxName)}${f('sTaxRate', 'Standard tax rate %', c.taxRate, 'number')}${f('sCloseDate', 'Closing date (lock books up to)', c.closeDate, 'date')}</div>
    <div class="hint">Changing the tax rate only affects new transactions. The closing date stops anyone changing transactions on or before that date.</div>`;
  if (tab === 'data') body = `<div class="btn-group"><button class="btn" data-act="gear" data-arg="backup">⬇ Back up company (JSON)</button><button class="btn" data-act="gear" data-arg="restore">⬆ Restore from backup</button><button class="btn" data-act="gear" data-arg="export">Export transactions (CSV)</button><button class="btn" data-act="go" data-arg="importdata">Import data</button></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><div class="btn-group"><button class="btn danger" data-act="gear" data-arg="reset">Reset this company…</button><button class="btn danger" data-act="deleteCompany">Delete this company…</button></div>`;
  return `<h1>Account and settings</h1><div class="tabs">${Object.entries(tabs).map(([k, v]) => `<a data-act="go" data-arg="settings" data-id="${k}" class="${k === tab ? 'active' : ''}">${v}</a>`).join('')}</div>
    <div class="card" style="max-width:860px">${body}${tab !== 'data' ? `<div style="margin-top:14px"><button class="btn primary" id="saveSettings">Save</button></div>` : ''}</div>`;
};
VIEWS.settings.after = tab => {
  const b = $('#saveSettings'); if (!b) return;
  b.onclick = () => {
    const v = id => $('#' + id)?.value, c = S.company;
    if ($('#sName')) Object.assign(c, { name: v('sName') || 'My Company', legal: v('sLegal'), taxId: v('sTaxId'), email: v('sEmail'), phone: v('sPhone'), address: v('sAddr') });
    if ($('#sTerms')) { c.terms = +v('sTerms'); S.nextNo.invoice = +v('sNextInv') || S.nextNo.invoice; S.nextNo.estimate = +v('sNextQ') || S.nextNo.estimate; }
    if ($('#sBillTerms')) { c.billTerms = +v('sBillTerms'); S.nextNo.purchaseorder = +v('sNextPO') || S.nextNo.purchaseorder; }
    if ($('#sFy')) { Object.assign(c, { fyStart: +v('sFy'), currency: v('sCur') || '$', taxName: v('sTaxName') || 'Tax', taxRate: +v('sTaxRate') || 0, closeDate: v('sCloseDate') }); CUR = c.currency; }
    audit('Changed', null, 'Company settings'); save(); toast('Settings saved'); refresh();
  };
};
VIEWS.formstyle = () => `<h1>Custom form styles</h1><div class="row"><div class="card" style="max-width:380px">
  <label>Accent colour</label><input type="color" id="fsColor" value="${S.company.invoiceColor}" style="height:42px">
  <label style="margin-top:10px">Message on invoices</label><textarea id="fsMsg" rows="3">${esc(S.company.invoiceMsg)}</textarea>
  <label style="margin-top:10px">Payment instructions</label><textarea id="fsPay" rows="3">${esc(S.company.payInfo || '')}</textarea>
  <div style="margin-top:12px"><button class="btn primary" id="fsSave">Save</button></div></div>
  <div class="card" id="fsPreview" style="flex:2">${docPrintHtml(S.txns.find(t => t.type === 'invoice') || { type: 'invoice', no: '1001', date: today(), dueDate: today(), partyId: '', items: [{ desc: 'Sample service', qty: 1, rate: 100, tax: true, accountId: '' }], taxMode: 'excl' })}</div></div>`;
VIEWS.formstyle.after = () => {
  const upd = () => { S.company.invoiceColor = $('#fsColor').value; S.company.invoiceMsg = $('#fsMsg').value; S.company.payInfo = $('#fsPay').value; $('#fsPreview').innerHTML = docPrintHtml(S.txns.find(t => t.type === 'invoice') || { type: 'invoice', no: '1001', date: today(), items: [], taxMode: 'excl' }); };
  $('#fsColor').oninput = upd; $('#fsMsg').oninput = upd; $('#fsPay').oninput = upd;
  $('#fsSave').onclick = () => { upd(); save(); toast('Form style saved'); };
};

/* Learn */
VIEWS.learn = () => {
  const W = [
    ['Customer asks for a price first', 'Create a <b>Quote</b> → when accepted click <b>Create invoice</b>.'],
    ['Work done, customer will pay later', 'Create an <b>Invoice</b> → later <b>Receive payment</b> → <b>Bank deposit</b> from Undeposited Funds.'],
    ['Customer pays at the time of sale', 'Use a <b>Sales receipt</b> — no receivable is created.'],
    ['Customer returns goods / you give a discount after invoicing', 'Create a <b>Credit note</b>, then apply it in <b>Receive payment</b>.'],
    ['Ordering stock from a supplier', 'Create a <b>Purchase order</b> → when it arrives use <b>Copy to bill</b>.'],
    ['Supplier bill to pay later', 'Enter a <b>Bill</b> → <b>Pay bills</b> on the due date.'],
    ['Paid by card, cash or direct debit right away', 'Record an <b>Expense</b> (or a <b>Cheque</b> if paid by cheque).'],
    ['Moving money between your own accounts', 'Use a <b>Transfer</b> — it is not income or expense.'],
    ['Paying staff', 'Add <b>Employees</b> → <b>Run payroll</b>. Later pay the PAYG and super liabilities with an expense.'],
    ['Bank statement lines arrive', 'Go to <b>Banking</b> → <b>Match</b> to existing transactions or <b>Add</b> new ones. Use <b>Rules</b> for repeats.'],
    ['End of month', '<b>Reconcile</b> each bank and card account, post <b>Journal entries</b> for depreciation/accruals, review <b>GST</b>, run <b>P&L</b> and <b>Balance sheet</b>.'],
  ];
  const L = [
    ['The accounting equation', 'Assets = Liabilities + Equity. Every transaction keeps this in balance — the Balance Sheet report checks it for you.'],
    ['Debits and credits', 'Every transaction has debits equal to credits. Debits increase assets and expenses; credits increase liabilities, equity and income. Open <b>Behind the scenes</b> on any form to see the entry.'],
    ['Accounts receivable & undeposited funds', 'Invoice: Dr A/R, Cr Income (+ Cr GST). Payment: Dr Undeposited Funds, Cr A/R. Deposit: Dr Bank, Cr Undeposited Funds — so one bank deposit can hold several cheques, just like a real deposit slip.'],
    ['Accounts payable', 'Bill: Dr Expense (+ Dr GST), Cr A/P. Pay bill: Dr A/P, Cr Bank.'],
    ['GST / sales tax', 'Tax on sales is owed to the government (credit GST Payable). Tax on purchases can be claimed back (debit GST Payable). The difference is what you pay or get refunded.'],
    ['Inventory', 'Buying stock: Dr Inventory Asset. Selling it: Dr COGS, Cr Inventory Asset at cost, as well as the normal sale entry.'],
    ['Payroll', 'Pay run: Dr Wages (gross), Dr Super expense; Cr Bank (net pay), Cr PAYG Withholding Payable, Cr Super Payable.'],
    ['Bank reconciliation', 'Tick every transaction that appears on the bank statement. When the difference is 0.00, your books agree with the bank.'],
  ];
  const ex = [
    'Create a new customer and send them a quote for 10 hours of garden maintenance. Convert it to an invoice.',
    'Receive full payment into Undeposited Funds, then make a bank deposit.',
    'Create a purchase order for 50 bags of mulch, then copy it to a bill when it arrives. Check Qty on hand.',
    'Pay the PowerGrid Energy bill.',
    'Go to Banking: match the rent and payroll lines, add the bank fee and fuel lines, and create a rule for "OFFICEWORLD".',
    'Reconcile the Business Cheque Account to the statement date with the ending balance shown in Banking.',
    'Run payroll for both employees, then pay the PAYG withholding with an expense from the bank.',
    'Post a journal entry for $300 depreciation. Check the Trial Balance and Balance Sheet.',
    'Run the GST report and record the GST payment.',
    'Set the workshop rent as a scheduled recurring bill.',
  ];
  return `<h1>Lessons & practice</h1>
  <div class="card" style="margin-bottom:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:260px"><h2 style="margin:0 0 4px">📘 StudyQB User Guide</h2><div class="muted">The complete manual: every screen with screenshots, numbered steps, the journal entry behind each transaction, practice projects and a month-end checklist.</div></div>
    <div class="btn-group"><a class="btn primary" href="${siteUrl('guide/')}" target="_blank" style="text-decoration:none">Read the guide</a><a class="btn" href="${siteUrl('guide/StudyQB-User-Guide.pdf')}" target="_blank" style="text-decoration:none">⬇ PDF manual</a><a class="btn" href="${siteUrl('download.html')}" target="_blank" style="text-decoration:none">💻 Desktop apps</a></div></div>
  <div class="card" style="margin-bottom:16px"><h2>💼 On the job: which transaction do I use?</h2>
    <p class="muted">These workflows and terms are standard across professional cloud accounting packages — learn them here and you'll recognise them at work.</p>
    <table><tr><th style="width:40%">Situation</th><th>What to do in StudyQB</th></tr>${W.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></div>
  <div class="row"><div class="card" style="flex:2">${L.map(([h, b]) => `<div class="lesson"><h3>${h}</h3><div>${b}</div></div>`).join('')}</div>
  <div class="card"><h2>Practice exercises (sample company)</h2><ol>${ex.map(e => `<li style="margin-bottom:8px">${e}</li>`).join('')}</ol>
  <div class="hint">Mess it up? ⚙ → <b>Reset this company</b> reloads the sample data. Instructors: ⚙ → <b>Back up company</b> to share a starting file.</div></div></div>`;
};

/* Search & jump-to */
function searchResults(q) {
  q = q.toLowerCase().trim(); if (!q) return '';
  const pages = Object.entries(PAGE_NAMES).filter(([, n]) => n.toLowerCase().includes(q)).slice(0, 5);
  const names = [...S.customers.map(c => [c, 'Customer']), ...S.suppliers.map(s => [s, 'Supplier'])].filter(([p]) => p.name.toLowerCase().includes(q)).slice(0, 6);
  const txns = S.txns.filter(t => [t.no, t.memo, partyName(t.partyId), LABEL[t.type], txnAmount(t).toFixed(2), t.date].join(' ').toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  return (pages.length ? '<div class="sh">Jump to</div>' + pages.map(([k, n]) => `<div class="sr" data-act="go" data-arg="${k}">${n}<span class="muted">page</span></div>`).join('') : '') +
    (names.length ? '<div class="sh">Names</div>' + names.map(([p, k]) => `<div class="sr" data-act="go" data-arg="party" data-id="${p.id}">${esc(p.name)}<span class="muted">${k}</span></div>`).join('') : '') +
    (txns.length ? '<div class="sh">Transactions</div>' + txns.map(t => `<div class="sr" data-act="txn" data-id="${t.id}"><span>${LABEL[t.type]} ${esc(t.no || '')} · ${esc(partyName(t.partyId))}</span><span class="muted">${fmtDate(t.date)} · ${money(txnAmount(t))}</span></div>`).join('') : '') ||
    '<div class="muted" style="padding:10px">No matches.</div>';
}
function recentHtml() {
  const r = S.txns.slice().sort((a, b) => (b.created || '').localeCompare(a.created || '')).slice(0, 8);
  return '<div class="sh">Recent transactions</div>' + r.map(t => `<div class="sr" data-act="txn" data-id="${t.id}"><span>${LABEL[t.type]} ${esc(t.no || '')} · ${esc(partyName(t.partyId))}</span><span class="muted">${money(txnAmount(t))}</span></div>`).join('');
}
