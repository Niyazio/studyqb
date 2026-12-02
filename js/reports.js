/* StudyQB reports centre. Each report returns { cols, rows, asOf?, note? }.
   rows: { c: [label, ...values], cls: 'section'|'sub'|'total'|'indent1'..., act?: {act,id,arg} } */

const REPORT_GROUPS = [
  ['Business overview', ['pl', 'plm', 'bs', 'cf']],
  ['Who owes you', ['araging', 'custbal', 'openinv', 'invlist']],
  ['Sales and customers', ['salescust', 'salesprod', 'quotelist', 'undep']],
  ['What you owe', ['apaging', 'suppbal', 'unpaidbills', 'billpays']],
  ['Expenses and suppliers', ['expsupp', 'expcat', 'polist']],
  ['Taxes', ['gst']],
  ['Employees', ['payroll']],
  ['Inventory', ['invval']],
  ['For my accountant', ['tb', 'gl', 'journalrep', 'txlist', 'acctlist', 'recon', 'auditrep']],
];
const R_NAME = { pl: 'Profit and Loss', plm: 'Profit and Loss by Month', bs: 'Balance Sheet', cf: 'Statement of Cash Flows', araging: 'A/R Ageing Summary', custbal: 'Customer Balance Summary', openinv: 'Open Invoices', invlist: 'Invoice List', salescust: 'Sales by Customer Summary', salesprod: 'Sales by Product/Service Summary', quotelist: 'Quotes by Customer', undep: 'Undeposited Funds Detail', apaging: 'A/P Ageing Summary', suppbal: 'Supplier Balance Summary', unpaidbills: 'Unpaid Bills', billpays: 'Bill Payment List', expsupp: 'Expenses by Supplier Summary', expcat: 'Expenses by Category', polist: 'Open Purchase Order List', gst: 'GST Detail / Summary', payroll: 'Payroll Summary by Employee', invval: 'Inventory Valuation Summary', tb: 'Trial Balance', gl: 'General Ledger', journalrep: 'Journal', txlist: 'Transaction List by Date', acctlist: 'Account List', recon: 'Reconciliation Reports', auditrep: 'Audit Log' };
const R_DESC = { pl: 'Income, expenses and net profit for a period.', bs: 'What you own and owe at a date (Assets = Liabilities + Equity).', cf: 'How cash moved: operating, investing and financing.', tb: 'Debit and credit balance of every account.', gl: 'Every transaction, account by account.', araging: 'Unpaid invoices grouped by days overdue.', apaging: 'Unpaid bills grouped by days overdue.', gst: 'Tax collected and paid, transaction by transaction.' };
const AS_OF = new Set(['bs', 'tb', 'araging', 'custbal', 'openinv', 'apaging', 'suppbal', 'unpaidbills', 'invval', 'acctlist', 'polist', 'undep']);

let RPT = { range: 'Financial year to date', from: null, to: null };
function rptRange() { if (RPT.range === 'Custom') return { from: RPT.from, to: RPT.to }; const r = rangeOf(RPT.range); return { from: r.from === '0000-01-01' ? '1900-01-01' : r.from, to: r.to === '9999-12-31' ? today() : r.to }; }

VIEWS.reports = () => `<div class="page-head"><h1>Reports</h1><input id="rptQ" placeholder="Find report by name" style="max-width:300px"></div>
  <div class="row" style="margin-bottom:16px">${['pl', 'bs', 'cf', 'tb'].map(k => `<div class="card" style="cursor:pointer" data-act="report" data-arg="${k}"><h3>${R_NAME[k]}</h3><div class="muted small">${R_DESC[k]}</div></div>`).join('')}</div>
  <div class="rpt-groups">${REPORT_GROUPS.map(([g, ks]) => `<div class="card rg"><h2>${g}</h2>${ks.map(k => `<a data-act="report" data-arg="${k}" data-name="${R_NAME[k].toLowerCase()}">${R_NAME[k]}</a>`).join('')}</div>`).join('')}</div>`;
VIEWS.reports.after = () => { $('#rptQ').oninput = e => { const q = e.target.value.toLowerCase(); $$('.rg a').forEach(a => a.classList.toggle('hidden', !a.dataset.name.includes(q))); }; };

VIEWS.report = key => {
  if (key === 'recon') { setTimeout(() => go('reconcile')); return ''; }
  if (key === 'auditrep') { setTimeout(() => go('audit')); return ''; }
  const r = rptRange(), asOf = AS_OF.has(key);
  const R = REPORTS[key](r);
  const html = renderReportTable(R);
  VIEWS.report.last = { key, R };
  return `<div class="no-print"><a data-act="go" data-arg="reports">← Back to report list</a></div>
  <div class="tbl-tools no-print card" style="margin:10px 0 14px;flex:none">
    <div><label>Report period</label><select id="rpRange">${opts([...Object.keys(RANGES), 'Custom'], RPT.range)}</select></div>
    ${asOf ? '' : `<div><label>From</label><input type="date" id="rpFrom" value="${r.from}"></div>`}<div><label>${asOf ? 'As of' : 'To'}</label><input type="date" id="rpTo" value="${r.to}"></div>
    <div style="margin-left:auto" class="btn-group"><button class="btn" id="rpCsv">Export CSV</button><button class="btn" onclick="window.print()">Print</button></div></div>
  <div class="rpt-paper" style="max-width:${R.cols.length > 4 ? '100%' : '860px'}"><div class="rpt-title"><div class="co">${esc(S.company.name)}</div><div class="nm">${R_NAME[key]}</div><div class="muted">${asOf ? 'As of ' + fmtDate(r.to) : fmtDate(r.from) + ' – ' + fmtDate(r.to)}</div></div>
  ${html}${R.note ? `<div class="hint" style="margin-top:14px">${R.note}</div>` : ''}<div class="muted small" style="margin-top:14px">Accrual basis · generated ${new Date().toLocaleString()}</div></div>`;
};
VIEWS.report.after = key => {
  const ch = () => { RPT.range = $('#rpRange').value; if (RPT.range === 'Custom' || document.activeElement?.type === 'date') {} refresh(); };
  $('#rpRange')?.addEventListener('change', ch);
  const dates = () => { RPT.range = 'Custom'; RPT.from = $('#rpFrom')?.value || '1900-01-01'; RPT.to = $('#rpTo').value; refresh(); };
  $('#rpFrom')?.addEventListener('change', dates); $('#rpTo')?.addEventListener('change', dates);
  $('#rpCsv')?.addEventListener('click', () => {
    const { R } = VIEWS.report.last;
    const csv = [R.cols.map(c => c.h), ...R.rows.map(r => r.c.map((v, i) => typeof v === 'number' ? v.toFixed(2) : String(v ?? '').replace(/<[^>]+>/g, '')))].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    download(`${R_NAME[key]} ${today()}.csv`, csv, 'text/csv');
  });
};
function renderReportTable(R) {
  return `<table><tr>${R.cols.map(c => `<th class="${c.num ? 'num' : ''}">${c.h}</th>`).join('')}</tr>
  ${R.rows.map(r => `<tr class="${r.cls || ''} ${r.act ? 'clickable' : ''}" ${r.act ? Object.entries(r.act).map(([k, v]) => `data-${k}="${v}"`).join(' ') : ''}>${r.c.map((v, i) => `<td class="${R.cols[i]?.num ? 'num' : ''}">${typeof v === 'number' ? money(v) : v ?? ''}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${R.cols.length}" class="muted" style="text-align:center;padding:20px">Nothing to report for this period.</td></tr>`}</table>`;
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); }

/* helpers */
const acctRow = (a, v, cls = 'indent1') => ({ c: [`${esc(a.name)}`, v], cls, act: { act: 'go', arg: 'register', id: a.id } });
function sectionRows(types, range, label, cls = 'indent1') {
  const rows = [], accs = S.accounts.filter(a => types.includes(a.type)).sort((a, b) => a.code - b.code);
  let tot = 0;
  for (const a of accs) { const v = balance(a.id, range); if (Math.abs(v) > 0.004) { rows.push(acctRow(a, v, cls)); tot += v; } }
  tot = round(tot);
  return { rows: [{ c: [label, ''], cls: 'section' }, ...rows, { c: ['Total ' + label, tot], cls: 'sub' }], tot };
}
const daysPast = (d, asOf) => d ? Math.floor((new Date(asOf) - new Date(d)) / 864e5) : 0;
const bucketOf = days => days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
const BUCKETS = ['Current', '1 – 30', '31 – 60', '61 – 90', '91 and over'];
function openDocsAsOf(type, asOf) {
  // open balance as of a date: total minus payments/credits dated on or before
  return S.txns.filter(d => d.type === type && d.date <= asOf).map(d => {
    const paid = sum(S.txns.filter(p => p.date <= asOf).flatMap(p => (p.applied || []).concat(p.credits || []).filter(a => a.docId === d.id)), a => a.amount);
    return { d, open: round(txnAmount(d) - paid) };
  }).filter(x => x.open > 0.004);
}
const salesSign = t => t.type === 'creditnote' ? -1 : 1;

const REPORTS = {
  pl(r) {
    const inc = sectionRows(['Income'], r, 'Income'), cos = sectionRows(['Cost of Goods Sold'], r, 'Cost of Sales'), exp = sectionRows(['Expense'], r, 'Expenses'), oi = sectionRows(['Other Income'], r, 'Other Income'), oe = sectionRows(['Other Expense'], r, 'Other Expenses');
    const gp = round(inc.tot - cos.tot), op = round(gp - exp.tot), np = round(op + oi.tot - oe.tot);
    return { cols: [{ h: '' }, { h: 'Total', num: true }], rows: [...inc.rows, ...cos.rows, { c: ['Gross Profit', gp], cls: 'total' }, ...exp.rows, { c: ['Net Operating Income', op], cls: 'total' }, ...oi.rows, ...oe.rows, { c: ['Net Other Income', round(oi.tot - oe.tot)], cls: 'sub' }, { c: ['NET PROFIT', np], cls: 'total' }] };
  },
  plm(r) {
    const months = []; let d = new Date(r.from.slice(0, 7) + '-01T00:00:00');
    while (iso(d) <= r.to && months.length < 24) { const e = new Date(d.getFullYear(), d.getMonth() + 1, 0); months.push({ h: d.toLocaleString(undefined, { month: 'short', year: '2-digit' }), from: iso(d) < r.from ? r.from : iso(d), to: iso(e) > r.to ? r.to : iso(e) }); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); }
    const rows = []; const tot = g => months.map(m => groupTotal(g, m));
    for (const [label, types] of [['Income', ['Income', 'Other Income']], ['Expenses', ['Cost of Goods Sold', 'Expense', 'Other Expense']]]) {
      rows.push({ c: [label, ...months.map(() => ''), ''], cls: 'section' });
      for (const a of S.accounts.filter(a => types.includes(a.type)).sort((a, b) => a.code - b.code)) { const vals = months.map(m => balance(a.id, m)); if (vals.some(v => Math.abs(v) > 0.004)) rows.push({ c: [esc(a.name), ...vals, sum(vals)], cls: 'indent1' }); }
      const t = tot(label === 'Income' ? 'Income' : 'Expense'); rows.push({ c: ['Total ' + label, ...t, sum(t)], cls: 'sub' });
    }
    const np = months.map(m => netIncome(m)); rows.push({ c: ['NET PROFIT', ...np, sum(np)], cls: 'total' });
    return { cols: [{ h: '' }, ...months.map(m => ({ h: m.h, num: true })), { h: 'Total', num: true }], rows };
  },
  bs(r) {
    const asOf = { to: r.to };
    const ca = sectionRows(['Bank', 'Accounts Receivable', 'Other Current Asset'], asOf, 'Current Assets', 'indent2'), fa = sectionRows(['Fixed Asset'], asOf, 'Fixed Assets', 'indent2');
    const cl = sectionRows(['Accounts Payable', 'Credit Card', 'Other Current Liability'], asOf, 'Current Liabilities', 'indent2'), nl = sectionRows(['Long Term Liability'], asOf, 'Non-current Liabilities', 'indent2');
    const fy = fyStartDate(r.to), prior = netIncome({ to: addDays(fy, -1) }), cur = netIncome({ from: fy, to: r.to });
    const eqRows = []; let eq = 0;
    for (const a of S.accounts.filter(a => a.type === 'Equity').sort((a, b) => a.code - b.code)) { let v = balance(a.id, asOf); if (a.id === SYS.re) v = round(v + prior); if (Math.abs(v) > 0.004) { eqRows.push(acctRow(a, v, 'indent2')); eq += v; } }
    if (!S.accounts.some(a => a.id === SYS.re) && prior) { eqRows.push({ c: ['Retained Earnings', prior], cls: 'indent2' }); eq += prior; }
    eqRows.push({ c: ['Profit for the year', cur], cls: 'indent2' }); eq = round(eq + cur);
    const ta = round(ca.tot + fa.tot), tl = round(cl.tot + nl.tot), ok = Math.abs(ta - (tl + eq)) < 0.01;
    return { cols: [{ h: '' }, { h: 'Total', num: true }], rows: [{ c: ['ASSETS', ''], cls: 'section' }, ...ca.rows, ...fa.rows, { c: ['Total Assets', ta], cls: 'total' }, { c: ['LIABILITIES AND EQUITY', ''], cls: 'section' }, ...cl.rows, ...nl.rows, { c: ['Total Liabilities', tl], cls: 'sub' }, { c: ['Equity', ''], cls: 'section' }, ...eqRows, { c: ['Total Equity', eq], cls: 'sub' }, { c: ['Total Liabilities and Equity', round(tl + eq)], cls: 'total' }],
      note: `${ok ? '✅' : '❌'} Check: Assets ${money(ta)} = Liabilities ${money(tl)} + Equity ${money(eq)}. Retained earnings include profits from before the financial year starting ${fmtDate(fy)}.` };
  },
  cf(r) {
    const before = { to: addDays(r.from, -1) }, end = { to: r.to };
    const chg = a => round(balance(a.id, end) - balance(a.id, before));
    const ni = netIncome(r), rows = [{ c: ['OPERATING ACTIVITIES', ''], cls: 'section' }, { c: ['Net profit', ni], cls: 'indent1' }, { c: ['Adjustments to reconcile net profit to net cash from operations:', ''], cls: 'indent1' }];
    let op = ni;
    for (const a of S.accounts.filter(a => ['Accounts Receivable', 'Other Current Asset', 'Accounts Payable', 'Credit Card', 'Other Current Liability'].includes(a.type)).sort((a, b) => a.code - b.code)) {
      const v = TYPES[a.type].group === 'Asset' ? -chg(a) : chg(a); if (Math.abs(v) > 0.004) { rows.push({ c: [esc(a.name), v], cls: 'indent2' }); op += v; }
    }
    rows.push({ c: ['Net cash provided by operating activities', round(op)], cls: 'sub' });
    const sect = (label, types) => { let t = 0; rows.push({ c: [label, ''], cls: 'section' }); for (const a of S.accounts.filter(a => types.includes(a.type))) { const v = TYPES[a.type].group === 'Asset' ? -chg(a) : chg(a); if (Math.abs(v) > 0.004) { rows.push({ c: [esc(a.name), v], cls: 'indent1' }); t += v; } } rows.push({ c: [`Net cash from ${label.toLowerCase()}`, round(t)], cls: 'sub' }); return round(t); };
    const inv = sect('INVESTING ACTIVITIES', ['Fixed Asset']), fin = sect('FINANCING ACTIVITIES', ['Long Term Liability', 'Equity']);
    const banks = S.accounts.filter(a => a.type === 'Bank'), cb = sum(banks, a => balance(a.id, before)), ce = sum(banks, a => balance(a.id, end));
    rows.push({ c: ['NET CASH INCREASE FOR PERIOD', round(op + inv + fin)], cls: 'total' }, { c: ['Cash at beginning of period', cb], cls: '' }, { c: ['CASH AT END OF PERIOD', ce], cls: 'total' });
    return { cols: [{ h: '' }, { h: 'Total', num: true }], rows, note: Math.abs(cb + op + inv + fin - ce) < 0.01 ? '✅ Beginning cash + net increase = ending cash.' : '' };
  },
  tb(r) {
    const fy = fyStartDate(r.to), rows = []; let td = 0, tc = 0;
    for (const a of S.accounts.slice().sort((a, b) => a.code - b.code)) {
      const pl = ['Income', 'Expense'].includes(TYPES[a.type].group);
      let d = 0, c = 0; for (const t of S.txns) if (t.date <= r.to && (!pl || t.date >= fy)) for (const l of t.lines) if (l.accountId === a.id) { d += l.debit; c += l.credit; }
      let net = round(d - c);
      if (a.id === SYS.re) net = round(net - netIncome({ to: addDays(fy, -1) }));
      if (Math.abs(net) < 0.005) continue;
      net > 0 ? td += net : tc -= net;
      rows.push({ c: [`${a.code} ${esc(a.name)}`, net > 0 ? net : '', net < 0 ? -net : ''], act: { act: 'go', arg: 'register', id: a.id } });
    }
    rows.push({ c: ['TOTAL', round(td), round(tc)], cls: 'total' });
    return { cols: [{ h: 'Account' }, { h: 'Debit', num: true }, { h: 'Credit', num: true }], rows, note: Math.abs(td - tc) < 0.01 ? '✅ Total debits equal total credits.' : '❌ Out of balance!' };
  },
  gl(r) {
    const rows = [];
    for (const a of S.accounts.slice().sort((a, b) => a.code - b.code)) {
      const items = S.txns.filter(t => t.date >= r.from && t.date <= r.to).flatMap(t => t.lines.filter(l => l.accountId === a.id).map(l => ({ t, l }))).sort((x, y) => x.t.date.localeCompare(y.t.date));
      const nd = TYPES[a.type].normal === 'D'; let run = balance(a.id, { to: addDays(r.from, -1) });
      if (!items.length && !run) continue;
      rows.push({ c: [`${a.code} ${esc(a.name)}`, '', '', '', '', '', run], cls: 'section' });
      for (const { t, l } of items) { run = round(run + (nd ? l.debit - l.credit : l.credit - l.debit)); rows.push({ c: [fmtDate(t.date), LABEL[t.type], esc(t.no || ''), esc(partyName(t.partyId) || l.desc || t.memo || ''), l.debit || '', l.credit || '', run], act: { act: 'txn', id: t.id } }); }
      rows.push({ c: [`Total for ${esc(a.name)}`, '', '', '', sum(items, x => x.l.debit), sum(items, x => x.l.credit), run], cls: 'sub' });
    }
    return { cols: [{ h: 'Date' }, { h: 'Type' }, { h: 'No.' }, { h: 'Name / memo' }, { h: 'Debit', num: true }, { h: 'Credit', num: true }, { h: 'Balance', num: true }], rows };
  },
  journalrep(r) {
    const rows = [];
    for (const t of S.txns.filter(t => t.date >= r.from && t.date <= r.to && t.lines.length).sort((a, b) => a.date.localeCompare(b.date))) {
      t.lines.forEach((l, i) => rows.push({ c: [i ? '' : fmtDate(t.date), i ? '' : `${LABEL[t.type]} ${esc(t.no || '')}`, i ? '' : esc(partyName(t.partyId)), (l.credit ? '&emsp;' : '') + esc(acctLabel(l.accountId)), l.debit || '', l.credit || ''], act: { act: 'txn', id: t.id } }));
      rows.push({ c: ['', '', '', '', sum(t.lines, l => l.debit), sum(t.lines, l => l.credit)], cls: 'sub' });
    }
    return { cols: [{ h: 'Date' }, { h: 'Transaction' }, { h: 'Name' }, { h: 'Account' }, { h: 'Debit', num: true }, { h: 'Credit', num: true }], rows };
  },
  txlist(r) {
    return { cols: [{ h: 'Date' }, { h: 'Type' }, { h: 'No.' }, { h: 'Name' }, { h: 'Memo' }, { h: 'Account' }, { h: 'Amount', num: true }],
      rows: S.txns.filter(t => t.date >= r.from && t.date <= r.to).sort((a, b) => a.date.localeCompare(b.date)).map(t => ({ c: [fmtDate(t.date), LABEL[t.type], esc(t.no || ''), esc(partyName(t.partyId)), esc(t.memo || ''), esc(t.bankId ? acctName(t.bankId) : ''), txnAmount(t)], act: { act: 'txn', id: t.id } })) };
  },
  acctlist(r) {
    return { cols: [{ h: 'Number' }, { h: 'Account' }, { h: 'Type' }, { h: 'Description' }, { h: 'Balance', num: true }],
      rows: S.accounts.slice().sort((a, b) => a.code - b.code).map(a => ({ c: [a.code, esc(a.name), a.type, esc(a.desc || ''), ['Income', 'Expense'].includes(TYPES[a.type].group) ? '' : balance(a.id, { to: r.to })], act: { act: 'go', arg: 'register', id: a.id } })) };
  },
  araging(r) { return aging('invoice', S.customers, r.to); },
  apaging(r) { return aging('bill', S.suppliers, r.to); },
  custbal(r) { return partyBal(S.customers, 'invoice', 'creditnote', r.to); },
  suppbal(r) { return partyBal(S.suppliers, 'bill', 'suppliercredit', r.to); },
  openinv(r) { return openList('invoice', r.to); },
  unpaidbills(r) { return openList('bill', r.to); },
  invlist(r) {
    return { cols: [{ h: 'Date' }, { h: 'No.' }, { h: 'Customer' }, { h: 'Due date' }, { h: 'Status' }, { h: 'Amount', num: true }, { h: 'Open balance', num: true }],
      rows: S.txns.filter(t => t.type === 'invoice' && t.date >= r.from && t.date <= r.to).sort((a, b) => a.date.localeCompare(b.date)).map(t => ({ c: [fmtDate(t.date), esc(t.no), esc(partyName(t.partyId)), fmtDate(t.dueDate), pill(docStatus(t)), txnAmount(t), openBalance(t)], act: { act: 'txn', id: t.id } })) };
  },
  salescust(r) {
    const by = {}; for (const t of S.txns) if (['invoice', 'salesreceipt', 'creditnote'].includes(t.type) && t.date >= r.from && t.date <= r.to) by[t.partyId] = round((by[t.partyId] || 0) + salesSign(t) * invTotals(t).subtotal);
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ c: [esc(partyName(id) || 'Not specified'), v], act: { act: 'go', arg: 'party', id } }));
    return { cols: [{ h: 'Customer' }, { h: 'Total (excl. tax)', num: true }], rows: [...rows, { c: ['TOTAL', sum(Object.values(by))], cls: 'total' }] };
  },
  salesprod(r) {
    const by = {};
    for (const t of S.txns) if (['invoice', 'salesreceipt', 'creditnote'].includes(t.type) && t.date >= r.from && t.date <= r.to) { const x = invTotals(t); t.items.forEach((i, k) => { const key = i.productId || 'none'; const o = by[key] ||= { q: 0, a: 0, cogs: 0 }; o.q += salesSign(t) * (+i.qty || 0); o.a += salesSign(t) * x.nets[k]; const p = product(i.productId); if (p?.type === 'Inventory') o.cogs += salesSign(t) * (+i.qty || 0) * p.cost; }); }
    const rows = Object.entries(by).map(([id, o]) => ({ c: [esc(product(id)?.name || 'Not specified'), round(o.q).toString(), round(o.a), o.q ? round(o.a / o.q) : '', round(o.cogs) || '', round(o.a - o.cogs)] }));
    return { cols: [{ h: 'Product / service' }, { h: 'Qty', num: true }, { h: 'Amount', num: true }, { h: 'Avg price', num: true }, { h: 'COGS', num: true }, { h: 'Gross margin', num: true }], rows: [...rows, { c: ['TOTAL', '', sum(Object.values(by), o => o.a), '', sum(Object.values(by), o => o.cogs), sum(Object.values(by), o => o.a - o.cogs)], cls: 'total' }] };
  },
  quotelist(r) {
    return { cols: [{ h: 'Customer' }, { h: 'Date' }, { h: 'No.' }, { h: 'Expires' }, { h: 'Status' }, { h: 'Amount', num: true }],
      rows: S.txns.filter(t => t.type === 'estimate' && t.date >= r.from && t.date <= r.to).sort((a, b) => partyName(a.partyId).localeCompare(partyName(b.partyId))).map(t => ({ c: [esc(partyName(t.partyId)), fmtDate(t.date), esc(t.no), fmtDate(t.dueDate), pill(docStatus(t)), txnAmount(t)], act: { act: 'txn', id: t.id } })) };
  },
  undep(r) {
    const list = undepositedItems().filter(t => t.date <= r.to);
    return { cols: [{ h: 'Date' }, { h: 'Type' }, { h: 'No.' }, { h: 'Customer' }, { h: 'Method' }, { h: 'Amount', num: true }], rows: [...list.map(t => ({ c: [fmtDate(t.date), LABEL[t.type], esc(t.no || ''), esc(partyName(t.partyId)), esc(t.method || ''), txnAmount(t)], act: { act: 'txn', id: t.id } })), { c: ['TOTAL', '', '', '', '', sum(list, txnAmount)], cls: 'total' }], note: 'These payments are sitting in Undeposited Funds. Use Create → Bank deposit to bank them.' };
  },
  billpays(r) {
    return { cols: [{ h: 'Date' }, { h: 'Supplier' }, { h: 'Ref no.' }, { h: 'Paid from' }, { h: 'Bills paid' }, { h: 'Amount', num: true }],
      rows: S.txns.filter(t => t.type === 'paybill' && t.date >= r.from && t.date <= r.to).sort((a, b) => a.date.localeCompare(b.date)).map(t => ({ c: [fmtDate(t.date), esc(partyName(t.partyId)), esc(t.no || ''), esc(acctName(t.bankId)), (t.applied || []).map(a => esc(S.txns.find(x => x.id === a.docId)?.no || '')).join(', '), t.amount], act: { act: 'txn', id: t.id } })) };
  },
  expsupp(r) {
    const by = {}; for (const t of S.txns) if (['bill', 'expense', 'cheque', 'suppliercredit'].includes(t.type) && t.date >= r.from && t.date <= r.to) by[t.partyId || ''] = round((by[t.partyId || ''] || 0) + (t.type === 'suppliercredit' ? -1 : 1) * invTotals(t).subtotal);
    return { cols: [{ h: 'Supplier' }, { h: 'Total (excl. tax)', num: true }], rows: [...Object.entries(by).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ c: [esc(partyName(id) || 'Not specified'), v], act: id ? { act: 'go', arg: 'party', id } : null })), { c: ['TOTAL', sum(Object.values(by))], cls: 'total' }] };
  },
  expcat(r) { const s = sectionRows(['Cost of Goods Sold', 'Expense', 'Other Expense'], r, 'Expenses'); return { cols: [{ h: 'Category' }, { h: 'Total', num: true }], rows: s.rows }; },
  polist(r) {
    return { cols: [{ h: 'Date' }, { h: 'No.' }, { h: 'Supplier' }, { h: 'Memo' }, { h: 'Amount', num: true }],
      rows: S.txns.filter(t => t.type === 'purchaseorder' && t.status === 'Open' && t.date <= r.to).map(t => ({ c: [fmtDate(t.date), esc(t.no), esc(partyName(t.partyId)), esc(t.memo || ''), txnAmount(t)], act: { act: 'txn', id: t.id } })) };
  },
  gst(r) {
    const f = taxFigures(r), tn = S.company.taxName;
    const rows = [{ c: [`${tn} on sales`, '', '', '', ''], cls: 'section' }, ...f.rows.filter(x => x.sales).map(x => ({ c: [fmtDate(x.t.date), `${LABEL[x.t.type]} ${esc(x.t.no || '')}`, esc(partyName(x.t.partyId)), x.taxable, x.tax], act: { act: 'txn', id: x.t.id } })), { c: [`Total ${tn} collected`, '', '', sum(f.rows.filter(x => x.sales), x => x.taxable), f.salesTax], cls: 'sub' },
      { c: [`${tn} on purchases`, '', '', '', ''], cls: 'section' }, ...f.rows.filter(x => !x.sales).map(x => ({ c: [fmtDate(x.t.date), `${LABEL[x.t.type]} ${esc(x.t.no || '')}`, esc(partyName(x.t.partyId)), x.taxable, x.tax], act: { act: 'txn', id: x.t.id } })), { c: [`Total ${tn} paid`, '', '', sum(f.rows.filter(x => !x.sales), x => x.taxable), f.purchTax], cls: 'sub' },
      { c: [`NET ${tn} ${f.salesTax - f.purchTax >= 0 ? 'PAYABLE' : 'REFUNDABLE'}`, '', '', '', round(Math.abs(f.salesTax - f.purchTax))], cls: 'total' }];
    return { cols: [{ h: 'Date' }, { h: 'Transaction' }, { h: 'Name' }, { h: 'Taxable amount', num: true }, { h: tn, num: true }], rows };
  },
  payroll(r) {
    const by = {}; for (const t of S.txns) if (t.type === 'payrun' && t.date >= r.from && t.date <= r.to) for (const x of payCalc(t).rows) { const o = by[x.employeeId] ||= { h: 0, g: 0, t: 0, n: 0, s: 0 }; o.h += +x.hours || 0; o.g += x.gross; o.t += x.tax; o.n += x.net; o.s += x.sup; }
    const v = Object.values(by);
    return { cols: [{ h: 'Employee' }, { h: 'Hours', num: true }, { h: 'Gross pay', num: true }, { h: 'Tax withheld', num: true }, { h: 'Net pay', num: true }, { h: 'Employer super', num: true }, { h: 'Total cost', num: true }],
      rows: [...Object.entries(by).map(([id, o]) => ({ c: [esc(partyName(id)), String(round(o.h)), round(o.g), round(o.t), round(o.n), round(o.s), round(o.g + o.s)] })), { c: ['TOTAL', String(sum(v, o => o.h)), sum(v, o => o.g), sum(v, o => o.t), sum(v, o => o.n), sum(v, o => o.s), sum(v, o => o.g + o.s)], cls: 'total' }] };
  },
  invval(r) {
    const rows = S.products.filter(p => p.type === 'Inventory').map(p => { const q = qtyOnHand(p, r.to); return { c: [esc(p.name), esc(p.sku || ''), String(q), p.cost, round(q * p.cost), String(p.reorder || 0)] }; });
    return { cols: [{ h: 'Product' }, { h: 'SKU' }, { h: 'Qty on hand', num: true }, { h: 'Unit cost', num: true }, { h: 'Asset value', num: true }, { h: 'Reorder point', num: true }], rows: [...rows, { c: ['TOTAL', '', '', '', sum(rows, x => x.c[4]), ''], cls: 'total' }],
      note: `Inventory Asset account balance: <b>${money(balance(SYS.inv, { to: r.to }))}</b>. StudyQB values stock at the standard cost on the product — if you bought at a different price, the two figures differ (a good discussion point!).` };
  },
};
function aging(type, people, asOf) {
  const by = {};
  for (const { d, open } of openDocsAsOf(type, asOf)) (by[d.partyId] ||= [0, 0, 0, 0, 0])[bucketOf(daysPast(d.dueDate, asOf))] += open;
  const credType = type === 'invoice' ? 'creditnote' : 'suppliercredit';
  for (const { d, open } of openDocsAsOf(credType, asOf)) (by[d.partyId] ||= [0, 0, 0, 0, 0])[0] -= open;
  const tot = [0, 0, 0, 0, 0];
  const rows = Object.entries(by).map(([id, v]) => { v.forEach((x, i) => tot[i] += x); return { c: [esc(partyName(id)), ...v.map(x => Math.abs(x) > 0.004 ? round(x) : ''), round(v.reduce((a, b) => a + b))], act: { act: 'go', arg: 'party', id } }; });
  return { cols: [{ h: type === 'invoice' ? 'Customer' : 'Supplier' }, ...BUCKETS.map(h => ({ h, num: true })), { h: 'Total', num: true }], rows: [...rows, { c: ['TOTAL', ...tot.map(round), sum(tot)], cls: 'total' }],
    note: `Ageing is by days past the due date. Ledger balance of ${type === 'invoice' ? 'Accounts Receivable' : 'Accounts Payable'}: <b>${money(balance(type === 'invoice' ? SYS.ar : SYS.ap, { to: asOf }))}</b>.` };
}
function partyBal(list, docType, credType, asOf) {
  const rows = list.map(p => {
    const docs = sum(openDocsAsOf(docType, asOf).filter(x => x.d.partyId === p.id), x => x.open), cr = sum(openDocsAsOf(credType, asOf).filter(x => x.d.partyId === p.id), x => x.open);
    const unap = sum(S.txns.filter(t => t.partyId === p.id && t.type === (docType === 'invoice' ? 'payment' : 'paybill') && t.date <= asOf), unappliedAmount);
    return { p, v: round(docs - cr - unap) };
  }).filter(x => Math.abs(x.v) > 0.004);
  return { cols: [{ h: docType === 'invoice' ? 'Customer' : 'Supplier' }, { h: 'Balance', num: true }], rows: [...rows.map(x => ({ c: [esc(x.p.name), x.v], act: { act: 'go', arg: 'party', id: x.p.id } })), { c: ['TOTAL', sum(rows, x => x.v)], cls: 'total' }] };
}
function openList(type, asOf) {
  const list = openDocsAsOf(type, asOf).sort((a, b) => partyName(a.d.partyId).localeCompare(partyName(b.d.partyId)) || a.d.date.localeCompare(b.d.date));
  return { cols: [{ h: 'Date' }, { h: 'No.' }, { h: type === 'invoice' ? 'Customer' : 'Supplier' }, { h: 'Due date' }, { h: 'Past due (days)', num: true }, { h: 'Amount', num: true }, { h: 'Open balance', num: true }],
    rows: [...list.map(({ d, open }) => ({ c: [fmtDate(d.date), esc(d.no), esc(partyName(d.partyId)), fmtDate(d.dueDate), String(Math.max(0, daysPast(d.dueDate, asOf))), txnAmount(d), open], act: { act: 'txn', id: d.id } })), { c: ['TOTAL', '', '', '', '', '', sum(list, x => x.open)], cls: 'total' }] };
}
