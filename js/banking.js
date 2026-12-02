/* StudyQB banking: bank feed review, rules, CSV upload, reconciliation, tax centre, cash flow. */

function feedBalance(accId) {
  const items = S.bankFeed.filter(f => f.accountId === accId);
  if (!items.length) return null;
  const first = items.reduce((m, f) => f.date < m ? f.date : m, '9999');
  const nd = TYPES[acct(accId).type].normal === 'D';
  return round(balance(accId, { to: addDays(first, -1) }) + sum(items.filter(f => f.status !== 'deleted'), f => nd ? f.amount : -f.amount));
}
function ruleFor(f) {
  const d = f.desc.toLowerCase();
  return S.rules.find(r => (r.dir === 'any' || (r.dir === 'in') === (f.amount > 0)) && r.contains && d.includes(r.contains.toLowerCase()));
}
function matchesFor(f) {
  const used = new Set(S.bankFeed.filter(x => x.txnId && x.id !== f.id).map(x => x.txnId));
  const nd = TYPES[acct(f.accountId).type].normal === 'D';
  const out = [];
  for (const t of S.txns) {
    if (used.has(t.id) || Math.abs((new Date(t.date) - new Date(f.date)) / 864e5) > 10) continue;
    for (const l of t.lines) if (l.accountId === f.accountId) {
      const inc = nd ? l.debit - l.credit : l.credit - l.debit; // money in for bank
      if (Math.abs(round(inc) - round(nd ? f.amount : -f.amount)) < 0.005) { out.push({ kind: 'txn', t }); break; }
    }
  }
  if (f.amount > 0 && TYPES[acct(f.accountId).type].normal === 'D') S.txns.filter(t => t.type === 'invoice' && Math.abs(openBalance(t) - f.amount) < 0.005).forEach(t => out.push({ kind: 'invoice', t }));
  return out;
}
const defaultTax = accId => { const a = acct(accId); return !!a && TYPES[a.type].group === 'Expense' && !/fee|interest|wage|salar|super|depreciation/i.test(a.name); };

VIEWS.banking = tab => {
  tab ||= 'review';
  const accs = S.accounts.filter(isBankish);
  const acc = VIEWS.banking.acc && acct(VIEWS.banking.acc) ? VIEWS.banking.acc : accs[0]?.id; VIEWS.banking.acc = acc;
  const items = S.bankFeed.filter(f => f.accountId === acc);
  const cnt = s => items.filter(f => f.status === s).length;
  const cards = `<div class="row" style="margin-bottom:16px">${accs.map(a => { const fb = feedBalance(a.id), rv = S.bankFeed.filter(f => f.accountId === a.id && f.status === 'review').length;
    return `<div class="card" style="cursor:pointer;flex:0 1 260px;${a.id === acc ? 'border:2px solid var(--accent)' : ''}" data-act="bankAcc" data-id="${a.id}"><b>${esc(a.name)}</b><div class="small" style="margin-top:6px;display:flex;justify-content:space-between"><span class="muted">Bank balance</span><span>${fb == null ? 'No bank data' : money(fb)}</span></div><div class="small" style="display:flex;justify-content:space-between"><span class="muted">In StudyQB</span><b>${money(balance(a.id))}</b></div>${rv ? `<div class="small" style="margin-top:4px;color:var(--accent);font-weight:700">${rv} to review</div>` : ''}</div>`; }).join('')}</div>`;
  const tabs = `<div class="tabs"><a data-act="go" data-arg="banking" data-id="review" class="${tab === 'review' ? 'active' : ''}">For review<span class="count">${cnt('review')}</span></a><a data-act="go" data-arg="banking" data-id="categorised" class="${tab === 'categorised' ? 'active' : ''}">Categorised<span class="count">${cnt('categorised')}</span></a><a data-act="go" data-arg="banking" data-id="excluded" class="${tab === 'excluded' ? 'active' : ''}">Excluded<span class="count">${cnt('excluded')}</span></a><a data-act="go" data-arg="rules" class="">Rules<span class="count">${S.rules.length}</span></a></div>`;
  let body = '';
  if (tab === 'review') {
    const rows = items.filter(f => f.status === 'review').sort((a, b) => b.date.localeCompare(a.date));
    body = `<div class="tbl-wrap"><div class="tbl-tools"><button class="btn sm" id="bkAccept">Accept selected</button><button class="btn sm" id="bkExclude">Exclude selected</button><span class="muted small">Tip: green <b>Match</b> = already recorded in StudyQB. <b>Add</b> = record a new transaction.</span></div>
    <table><tr><th><input type="checkbox" id="bkAll"></th><th>Date</th><th>Bank description</th><th class="num">Spent</th><th class="num">Received</th><th style="width:16%">Payee</th><th style="width:24%">Category or match</th><th>${S.company.taxName}</th><th>Action</th></tr>
    ${rows.map(f => {
      const ms = matchesFor(f), r = ruleFor(f), cat = f.cat ?? r?.accountId ?? '', pay = f.payee ?? r?.partyId ?? '';
      const matchSel = ms.length ? `<select data-match="${f.id}"><option value="">— Don't match, add new —</option>${ms.map((m, i) => `<option value="${i}" ${i === 0 && f.useMatch !== false ? 'selected' : ''}>${m.kind === 'invoice' ? 'Receive payment for ' : 'Match: '}${LABEL[m.t.type]} ${esc(m.t.no || '')} ${esc(partyName(m.t.partyId))} · ${fmtDate(m.t.date)}</option>`).join('')}</select>` : '';
      return `<tr data-feed="${f.id}"><td><input type="checkbox" data-sel></td><td>${fmtDate(f.date)}</td><td>${esc(f.desc)}${r ? `<div class="small" style="color:var(--accent)">Rule: ${esc(r.name)}</div>` : ''}</td><td class="num">${f.amount < 0 ? money(-f.amount) : ''}</td><td class="num">${f.amount > 0 ? money(f.amount) : ''}</td>
      <td><select data-payee>${listOptions(f.amount < 0 ? S.suppliers : [...S.customers, ...S.suppliers], pay, '')}</select></td>
      <td>${matchSel}<select data-cat ${ms.length && f.useMatch !== false ? 'class="hidden"' : ''}>${acctOptions(cat, a => a.id !== f.accountId && a.type !== 'Accounts Receivable' && a.type !== 'Accounts Payable', '— Uncategorised —')}</select></td>
      <td style="text-align:center"><input type="checkbox" data-tax ${f.amount < 0 && defaultTax(cat) ? 'checked' : ''}></td>
      <td><div class="btn-group"><button class="btn sm ${ms.length && f.useMatch !== false ? 'green' : 'primary'}" data-act="feedAccept" data-id="${f.id}">${ms.length && f.useMatch !== false ? 'Match' : 'Add'}</button><button class="btn sm" data-act="feedExclude" data-id="${f.id}" title="Exclude (duplicate / personal)">✕</button></div></td></tr>`;
    }).join('') || `<tr><td colspan="9" class="muted" style="padding:24px;text-align:center">Nothing to review. ${items.length ? '' : 'Upload a bank statement CSV or load the practice statement.'}</td></tr>`}</table></div>`;
  } else {
    const rows = items.filter(f => f.status === tab).sort((a, b) => b.date.localeCompare(a.date));
    body = `<div class="tbl-wrap"><table><tr><th>Date</th><th>Bank description</th><th class="num">Spent</th><th class="num">Received</th><th>${tab === 'categorised' ? 'Recorded as' : ''}</th><th>Action</th></tr>
    ${rows.map(f => { const t = S.txns.find(x => x.id === f.txnId);
      return `<tr><td>${fmtDate(f.date)}</td><td>${esc(f.desc)}</td><td class="num">${f.amount < 0 ? money(-f.amount) : ''}</td><td class="num">${f.amount > 0 ? money(f.amount) : ''}</td><td>${t ? `${f.how || ''}: <a data-act="txn" data-id="${t.id}">${LABEL[t.type]} ${esc(t.no || '')} ${esc(partyName(t.partyId))}</a>` : ''}</td><td><div class="btn-group"><button class="btn sm" data-act="feedUndo" data-id="${f.id}">Undo</button>${tab === 'excluded' ? `<button class="btn sm danger" data-act="feedDelete" data-id="${f.id}">Delete</button>` : ''}</div></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted" style="padding:24px;text-align:center">Nothing here yet.</td></tr>'}</table></div>`;
  }
  return `<div class="page-head"><h1>Bank transactions</h1><div class="btn-group"><button class="btn" data-act="go" data-arg="rules">Manage rules</button><button class="btn" data-act="go" data-arg="reconcile" data-id="${acc}">Reconcile</button><button class="btn" data-act="practiceFeed">Load practice statement</button><button class="btn primary" data-act="uploadFeed">Upload transactions</button></div></div>
  ${cards}${tabs}${body}`;
};
VIEWS.banking.after = tab => {
  if ((tab || 'review') !== 'review') return;
  $('#bkAll')?.addEventListener('change', e => $$('[data-sel]').forEach(c => c.checked = e.target.checked));
  $$('[data-match]').forEach(s => s.onchange = () => { const f = S.bankFeed.find(x => x.id === s.dataset.match); f.useMatch = s.value !== ''; readFeedRow(f); refresh(); });
  $$('tr[data-feed] [data-cat]').forEach(s => s.onchange = () => { const tr = s.closest('tr'); $('[data-tax]', tr).checked = defaultTax(s.value) && S.bankFeed.find(x => x.id === tr.dataset.feed).amount < 0; });
  $('#bkAccept').onclick = () => { const ids = $$('tr[data-feed]').filter(tr => $('[data-sel]', tr).checked).map(tr => tr.dataset.feed); if (!ids.length) return toast('Select some transactions first'); let n = 0; ids.forEach(id => { if (acceptFeed(id, true)) n++; }); save(); toast(`${n} transaction(s) accepted`); refresh(); };
  $('#bkExclude').onclick = () => { const ids = $$('tr[data-feed]').filter(tr => $('[data-sel]', tr).checked).map(tr => tr.dataset.feed); ids.forEach(id => S.bankFeed.find(x => x.id === id).status = 'excluded'); save(); refresh(); };
};
function readFeedRow(f) { const tr = $(`tr[data-feed="${f.id}"]`); if (!tr) return; f.cat = $('[data-cat]', tr).value; f.payee = $('[data-payee]', tr).value; f.tax = $('[data-tax]', tr).checked; }
function acceptFeed(id, quiet) {
  const f = S.bankFeed.find(x => x.id === id); readFeedRow(f);
  const tr = $(`tr[data-feed="${id}"]`), ms = matchesFor(f), mSel = tr && $('[data-match]', tr);
  const m = mSel && mSel.value !== '' ? ms[+mSel.value] : null;
  if (m?.kind === 'txn') { Object.assign(f, { status: 'categorised', txnId: m.t.id, how: 'Matched' }); audit('Matched bank line', m.t); return true; }
  const amt = Math.abs(f.amount), into = f.amount > 0;
  let t;
  if (m?.kind === 'invoice') t = { type: 'payment', date: f.date, partyId: m.t.partyId, bankId: f.accountId, method: 'Bank transfer', amount: amt, applied: [{ docId: m.t.id, amount: amt }], memo: f.desc };
  else {
    if (!f.cat) { if (!quiet) toast('Choose a category first'); return false; }
    if (locked(f.date)) { if (!quiet) toast('That date is in a closed period'); return false; }
    const cat = acct(f.cat);
    if (isBankish(cat)) t = { type: 'transfer', date: f.date, fromId: into ? f.cat : f.accountId, bankId: into ? f.accountId : f.cat, amount: amt, memo: f.desc };
    else if (into) t = { type: 'deposit', date: f.date, bankId: f.accountId, payments: [], memo: f.desc, items: [{ partyId: f.payee || '', accountId: f.cat, desc: f.desc, amount: amt }] };
    else t = { type: 'expense', date: f.date, bankId: f.accountId, partyId: S.suppliers.some(s => s.id === f.payee) ? f.payee : '', method: 'Direct debit', memo: f.desc, taxMode: f.tax ? 'incl' : 'none', taxRate: S.company.taxRate, items: [{ accountId: f.cat, desc: f.desc, amount: amt, tax: !!f.tax }] };
  }
  t.id = uid(); t.created = new Date().toISOString(); t.no = ''; S.txns.push(t); t.lines = buildLines(t); audit('Added from bank feed', t);
  Object.assign(f, { status: 'categorised', txnId: t.id, how: 'Added' });
  return true;
}
function applyAutoRules() {
  let n = 0;
  for (const f of S.bankFeed.filter(x => x.status === 'review')) {
    const r = ruleFor(f); if (!r?.auto || matchesFor(f).length) continue;
    f.cat = r.accountId; f.payee = r.partyId; f.tax = f.amount < 0 && defaultTax(r.accountId);
    if (acceptFeedSilent(f)) n++;
  }
  return n;
}
function acceptFeedSilent(f) {
  const amt = Math.abs(f.amount), into = f.amount > 0, cat = acct(f.cat); if (!cat) return false;
  const t = isBankish(cat) ? { type: 'transfer', fromId: into ? f.cat : f.accountId, bankId: into ? f.accountId : f.cat, amount: amt }
    : into ? { type: 'deposit', bankId: f.accountId, payments: [], items: [{ partyId: f.payee || '', accountId: f.cat, desc: f.desc, amount: amt }] }
    : { type: 'expense', bankId: f.accountId, partyId: f.payee || '', method: 'Direct debit', taxMode: f.tax ? 'incl' : 'none', taxRate: S.company.taxRate, items: [{ accountId: f.cat, desc: f.desc, amount: amt, tax: !!f.tax }] };
  Object.assign(t, { id: uid(), created: new Date().toISOString(), date: f.date, memo: f.desc + ' (auto rule)', no: '' });
  S.txns.push(t); t.lines = buildLines(t); audit('Added by bank rule', t);
  Object.assign(f, { status: 'categorised', txnId: t.id, how: 'Rule added' }); return true;
}
function undoFeed(id) {
  const f = S.bankFeed.find(x => x.id === id);
  if (f.status === 'categorised' && f.how !== 'Matched' && f.txnId) {
    const t = S.txns.find(x => x.id === f.txnId);
    if (t && S.cleared[t.id + '|' + f.accountId] === 'R') return toast('That transaction is reconciled — cannot undo.');
    if (t) { audit('Deleted (undo bank feed)', t); S.txns = S.txns.filter(x => x.id !== t.id); }
  }
  f.status = 'review'; delete f.txnId; delete f.how; save(); refresh();
}

/* CSV upload */
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function parseDate(s) {
  s = s.trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const [d, mo] = S.company.dateUS ? [m[2], m[1]] : [m[1], m[2]]; return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`; }
  const d = new Date(s); return isNaN(d) ? null : iso(d);
}
function uploadFeedForm() {
  openModal(`${modalHead('Upload bank transactions')}<div class="m-body">
    <div class="form-grid"><div><label>Into account</label><select id="upAcc">${acctOptions(VIEWS.banking.acc, isBankish)}</select></div><div><label>Date format (for 01/02/2025)</label><select id="upFmt"><option value="0" ${!S.company.dateUS ? 'selected' : ''}>DD/MM/YYYY</option><option value="1" ${S.company.dateUS ? 'selected' : ''}>MM/DD/YYYY</option></select></div><div><label>CSV file</label><input type="file" id="upFile" accept=".csv,text/csv"></div></div>
    <label>…or paste CSV here</label><textarea id="upText" rows="7" placeholder="Date,Description,Amount&#10;2025-07-01,COFFEE SHOP,-4.50&#10;2025-07-02,CUSTOMER EFT,550.00"></textarea>
    <div class="hint">Columns needed: <b>Date, Description, Amount</b> (money out negative) — or <b>Date, Description, Debit, Credit</b>. The first row can be headings.</div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><div id="fErr" class="err"></div><button class="btn primary" id="upGo">Import</button></div>`);
  $('#upFile').onchange = e => e.target.files[0]?.text().then(t => $('#upText').value = t);
  $('#upGo').onclick = () => {
    S.company.dateUS = $('#upFmt').value === '1';
    const rows = parseCSV($('#upText').value); if (!rows.length) return $('#fErr').textContent = 'No data found.';
    let start = 0, map = { d: 0, desc: 1, amt: 2, dr: -1, cr: -1 };
    const h = rows[0].map(c => c.toLowerCase().trim());
    if (!parseDate(rows[0][0] || '') || h.some(c => /date|desc|amount/.test(c))) {
      start = 1; const f = re => h.findIndex(c => re.test(c));
      map = { d: f(/date/), desc: f(/desc|narr|detail|memo|payee/), amt: f(/amount|value/), dr: f(/debit|withdraw|out/), cr: f(/credit|deposit|in$/) };
      if (map.d < 0) map.d = 0; if (map.desc < 0) map.desc = 1;
    }
    const acc = $('#upAcc').value, add = [];
    for (const r of rows.slice(start)) {
      const date = parseDate(r[map.d] || ''); if (!date) continue;
      const num = s => +(String(s || '').replace(/[^0-9.-]/g, '')) || 0;
      const amount = map.amt >= 0 ? num(r[map.amt]) : num(r[map.cr]) - Math.abs(num(r[map.dr]));
      if (!amount) continue;
      const dup = S.bankFeed.some(f => f.accountId === acc && f.date === date && f.amount === round(amount) && f.desc === (r[map.desc] || '').trim());
      if (!dup) add.push({ id: uid(), accountId: acc, date, desc: (r[map.desc] || '').trim() || 'Bank transaction', amount: round(amount), status: 'review' });
    }
    if (!add.length) return $('#fErr').textContent = 'No new transactions found (check the columns, or they were already imported).';
    S.bankFeed.push(...add); const n = applyAutoRules(); audit('Imported', null, `${add.length} bank lines into ${acctName(acc)}`);
    save(); closeModal(); toast(`${add.length} transactions imported${n ? `, ${n} added by rules` : ''}`); VIEWS.banking.acc = acc; go('banking', 'review');
  };
}

/* Rules */
VIEWS.rules = () => `<a data-act="go" data-arg="banking">← Bank transactions</a><div class="page-head" style="margin-top:8px"><h1>Bank rules</h1><button class="btn primary" data-act="editRule">New rule</button></div>
  <div class="hint">Rules recognise bank lines by their description and suggest (or automatically add) the payee and category.</div>
  <div class="tbl-wrap"><table><tr><th>Rule name</th><th>Applies to</th><th>Description contains</th><th>Payee</th><th>Category</th><th>Auto-add</th><th>Action</th></tr>
  ${S.rules.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${{ in: 'Money in', out: 'Money out', any: 'Money in or out' }[r.dir]}</td><td>“${esc(r.contains)}”</td><td>${esc(partyName(r.partyId))}</td><td>${esc(acctLabel(r.accountId))}</td><td>${r.auto ? 'Yes' : 'No'}</td><td><div class="btn-group"><button class="btn sm" data-act="editRule" data-id="${r.id}">Edit</button><button class="btn sm danger" data-act="delRule" data-id="${r.id}">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="muted" style="padding:24px;text-align:center">No rules yet.</td></tr>'}</table></div>`;
function ruleForm(id) {
  const r = S.rules.find(x => x.id === id) || { name: '', dir: 'out', contains: '', accountId: '', partyId: '', auto: false };
  openModal(`${modalHead(id ? 'Edit rule' : 'New bank rule')}<div class="m-body"><div class="form-grid">
    <div><label>Rule name *</label><input id="ruName" value="${esc(r.name)}"></div><div><label>Applies to</label><select id="ruDir"><option value="out" ${r.dir === 'out' ? 'selected' : ''}>Money out</option><option value="in" ${r.dir === 'in' ? 'selected' : ''}>Money in</option><option value="any" ${r.dir === 'any' ? 'selected' : ''}>Money in or out</option></select></div>
    <div><label>Bank description contains *</label><input id="ruText" value="${esc(r.contains)}"></div><div><label>Set payee</label><select id="ruPayee">${listOptions([...S.suppliers, ...S.customers], r.partyId, '— none —')}</select></div>
    <div><label>Set category *</label><select id="ruCat">${acctOptions(r.accountId, a => a.type !== 'Accounts Receivable' && a.type !== 'Accounts Payable')}</select></div>
    <div><label>Automatically confirm</label><select id="ruAuto"><option value="0">No — suggest only</option><option value="1" ${r.auto ? 'selected' : ''}>Yes — add automatically</option></select></div></div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><div id="fErr" class="err"></div><button class="btn primary" id="ruSave">Save rule</button></div>`, 'narrow');
  $('#ruSave').onclick = () => {
    const o = { ...r, id: r.id || uid(), name: $('#ruName').value.trim(), dir: $('#ruDir').value, contains: $('#ruText').value.trim(), partyId: $('#ruPayee').value, accountId: $('#ruCat').value, auto: $('#ruAuto').value === '1' };
    if (!o.name || !o.contains || !o.accountId) return $('#fErr').textContent = 'Name, description text and category are required.';
    const i = S.rules.findIndex(x => x.id === o.id); if (i >= 0) S.rules[i] = o; else S.rules.push(o);
    const n = o.auto ? applyAutoRules() : 0; audit(id ? 'Edited' : 'Added', null, 'Bank rule ' + o.name);
    save(); closeModal(); toast('Rule saved' + (n ? ` · ${n} transaction(s) added` : '')); refresh();
  };
}

/* ---------------- Reconcile ---------------- */
let REC = null; // in-progress reconciliation
const recKey = (t, a) => t.id + '|' + a;
VIEWS.reconcile = accId => {
  if (REC) return reconcileScreen();
  const accs = S.accounts.filter(a => isBankish(a) || a.type === 'Other Current Asset' || a.type === 'Other Current Liability');
  const acc = accId && acct(accId) ? accId : (VIEWS.reconcile.acc || 'a1000'); VIEWS.reconcile.acc = acc;
  const hist = S.reconciliations.filter(r => r.accountId === acc).sort((a, b) => b.date.localeCompare(a.date));
  const last = hist[0];
  const fb = feedBalance(acc), lastFeed = S.bankFeed.filter(f => f.accountId === acc).reduce((m, f) => f.date > m ? f.date : m, '');
  return `<h1>Reconcile</h1><div class="row"><div class="card" style="max-width:560px">
    <h2>Which account do you want to reconcile?</h2>
    <div class="form-grid"><div style="grid-column:1/-1"><label>Account</label><select id="rcAcc">${acctOptions(acc, a => accs.includes(a))}</select></div></div>
    <h2>Add the following information from your statement</h2>
    <div class="form-grid"><div><label>Beginning balance</label><input id="rcBegin" readonly value="${last ? last.endBal : 0}"></div><div><label>Ending balance *</label><input id="rcEnd" type="number" step="0.01" value="${fb != null ? fb : ''}"></div><div><label>Ending date *</label><input id="rcDate" type="date" value="${lastFeed || today()}"></div></div>
    ${fb != null ? `<div class="hint">Practice tip: the bank feed shows a statement balance of <b>${money(fb)}</b> at ${fmtDate(lastFeed)} — use it as your ending balance.</div>` : ''}
    <div id="fErr" class="err"></div><button class="btn primary" id="rcStart">Start reconciling</button></div>
    <div class="card"><h2>History</h2><table><tr><th>Statement ending date</th><th class="num">Ending balance</th><th>Reconciled on</th><th></th></tr>
    ${hist.map(r => `<tr><td>${fmtDate(r.date)}</td><td class="num">${money(r.endBal)}</td><td>${new Date(r.when).toLocaleDateString()} by ${esc(r.user || '')}${r.adjust ? ' <span class="pill Overdue">adjusted</span>' : ''}</td><td><button class="btn sm" data-act="recReport" data-id="${r.id}">View report</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">This account has not been reconciled yet.</td></tr>'}</table>
    ${hist.length ? `<button class="btn sm danger" style="margin-top:10px" data-act="undoRec" data-id="${hist[0].id}">Undo last reconciliation</button>` : ''}</div></div>`;
};
VIEWS.reconcile.after = () => {
  if (REC) return bindReconcile();
  $('#rcAcc').onchange = e => { VIEWS.reconcile.acc = e.target.value; refresh(); };
  $('#rcStart').onclick = () => {
    const end = $('#rcEnd').value, date = $('#rcDate').value;
    if (end === '' || !date) return $('#fErr').textContent = 'Enter the statement ending balance and date.';
    const acc = $('#rcAcc').value;
    REC = { accountId: acc, begin: +$('#rcBegin').value || 0, endBal: round(end), date, checked: new Set(Object.keys(S.cleared).filter(k => k.endsWith('|' + acc) && S.cleared[k] === 'C')) };
    refresh();
  };
};
function recRows() {
  const a = REC.accountId, nd = TYPES[acct(a).type].normal === 'D';
  return S.txns.filter(t => t.date <= REC.date && S.cleared[recKey(t, a)] !== 'R').flatMap(t => {
    const ls = t.lines.filter(l => l.accountId === a); if (!ls.length) return [];
    const inc = round(sum(ls, l => nd ? l.debit - l.credit : l.credit - l.debit)); return inc ? [{ t, inc, key: recKey(t, a) }] : [];
  }).sort((x, y) => x.t.date.localeCompare(y.t.date));
}
function reconcileScreen() {
  const a = acct(REC.accountId), card = TYPES[a.type].normal === 'C';
  const rows = recRows(), filt = VIEWS.reconcile.filt || 'all';
  const shown = rows.filter(r => filt === 'all' || (filt === 'in' ? r.inc > 0 : r.inc < 0));
  return `<div class="page-head"><h1>Reconcile ${esc(a.name)}</h1><div class="btn-group"><button class="btn" id="rcCancel">Cancel</button><button class="btn" id="rcLater">Save for later</button><button class="btn green" id="rcFinish">Finish now</button></div></div>
  <div class="sticky-sum"><div><span class="muted small">STATEMENT ENDING BALANCE</span><b>${money(REC.endBal)}</b></div><div style="font-size:22px">−</div><div><span class="muted small">CLEARED BALANCE</span><b id="rcCleared"></b></div><div style="font-size:22px">=</div><div><span class="muted small">DIFFERENCE</span><b id="rcDiff"></b></div>
    <div class="small muted" style="margin-left:auto">Beginning ${money(REC.begin)} · <span id="rcInc"></span> ${card ? 'charges' : 'deposits'} · <span id="rcDec"></span> ${card ? 'payments' : 'payments'}<br>Statement date ${fmtDate(REC.date)}</div></div>
  <div class="tabs"><a data-act="recFilt" data-arg="all" class="${filt === 'all' ? 'active' : ''}">All</a><a data-act="recFilt" data-arg="out" class="${filt === 'out' ? 'active' : ''}">${card ? 'Payments' : 'Payments'}</a><a data-act="recFilt" data-arg="in" class="${filt === 'in' ? 'active' : ''}">${card ? 'Charges' : 'Deposits'}</a></div>
  <div class="tbl-wrap"><table><tr><th>Date</th><th>Cheque/ref no.</th><th>Payee</th><th>Type</th><th>Memo</th><th class="num">${card ? 'Charge' : 'Deposit'}</th><th class="num">Payment</th><th><input type="checkbox" id="rcAll" title="Select all"></th></tr>
  ${shown.map(r => `<tr><td>${fmtDate(r.t.date)}</td><td>${esc(r.t.no || '')}</td><td>${esc(partyName(r.t.partyId))}</td><td><a data-act="txn" data-id="${r.t.id}">${LABEL[r.t.type]}</a></td><td class="muted">${esc(r.t.memo || '')}</td><td class="num">${r.inc > 0 ? money(r.inc) : ''}</td><td class="num">${r.inc < 0 ? money(-r.inc) : ''}</td><td><input type="checkbox" data-rk="${r.key}" ${REC.checked.has(r.key) ? 'checked' : ''}></td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="padding:24px;text-align:center">No unreconciled transactions up to this date.</td></tr>'}</table></div>`;
}
function bindReconcile() {
  const rows = recRows();
  const upd = () => {
    const ch = rows.filter(r => REC.checked.has(r.key)), cleared = round(REC.begin + sum(ch, r => r.inc)), diff = round(REC.endBal - cleared);
    $('#rcCleared').textContent = money(cleared); const d = $('#rcDiff'); d.textContent = money(diff); d.className = Math.abs(diff) < 0.005 ? 'diff-ok' : 'diff-bad';
    $('#rcInc').textContent = `${ch.filter(r => r.inc > 0).length}`; $('#rcDec').textContent = `${ch.filter(r => r.inc < 0).length}`;
    $('#rcFinish').textContent = Math.abs(diff) < 0.005 ? 'Finish now' : 'Finish with adjustment…';
    return diff;
  };
  $$('[data-rk]').forEach(c => c.onchange = () => { c.checked ? REC.checked.add(c.dataset.rk) : REC.checked.delete(c.dataset.rk); upd(); });
  $('#rcAll').onchange = e => { $$('[data-rk]').forEach(c => { c.checked = e.target.checked; c.checked ? REC.checked.add(c.dataset.rk) : REC.checked.delete(c.dataset.rk); }); upd(); };
  $('#rcCancel').onclick = () => { if (confirm('Leave without saving your changes?')) { REC = null; refresh(); } };
  $('#rcLater').onclick = () => { Object.keys(S.cleared).forEach(k => k.endsWith('|' + REC.accountId) && S.cleared[k] === 'C' && delete S.cleared[k]); REC.checked.forEach(k => S.cleared[k] = 'C'); save(); REC = null; toast('Progress saved — ticked items marked C (cleared)'); refresh(); };
  $('#rcFinish').onclick = () => {
    const diff = upd(), keys = [...REC.checked].filter(k => rows.some(r => r.key === k));
    let adjust = 0;
    if (Math.abs(diff) >= 0.005) {
      if (!confirm(`Your difference is ${money(diff)}. In real life you should find the cause first.\n\nAdd an adjusting journal entry to "Reconciliation Discrepancies" and finish?`)) return;
      let disc = S.accounts.find(x => x.name === 'Reconciliation Discrepancies');
      if (!disc) { disc = { id: 'a6990', code: 6990, name: 'Reconciliation Discrepancies', type: 'Expense', desc: 'Adjustments made when finishing a reconciliation with a difference' }; S.accounts.push(disc); }
      const nd = TYPES[acct(REC.accountId).type].normal === 'D', inc = diff; // amount needed to increase the account
      const t = { id: uid(), created: new Date().toISOString(), type: 'journal', no: 'REC-ADJ', date: REC.date, memo: 'Reconciliation adjustment', jlines: [{ accountId: REC.accountId, debit: (nd ? inc : -inc) > 0 ? Math.abs(inc) : 0, credit: (nd ? inc : -inc) < 0 ? Math.abs(inc) : 0, desc: '' }, { accountId: disc.id, debit: (nd ? inc : -inc) < 0 ? Math.abs(inc) : 0, credit: (nd ? inc : -inc) > 0 ? Math.abs(inc) : 0, desc: '' }] };
      t.lines = buildLines(t); S.txns.push(t); keys.push(recKey(t, REC.accountId)); adjust = diff; audit('Added', t);
    }
    keys.forEach(k => S.cleared[k] = 'R');
    const r = { id: uid(), accountId: REC.accountId, date: REC.date, begin: REC.begin, endBal: REC.endBal, keys, when: new Date().toISOString(), user: S.company.user, adjust };
    S.reconciliations.push(r); audit('Reconciled', null, `${acctName(REC.accountId)} to ${fmtDate(REC.date)}`);
    REC = null; save(); toast('Reconciliation complete ✔'); go('reconcile'); recReport(r.id);
  };
  upd();
}
function recReport(id) {
  const r = S.reconciliations.find(x => x.id === id); if (!r) return;
  const items = r.keys.map(k => { const [tid] = k.split('|'); const t = S.txns.find(x => x.id === tid); if (!t) return null; const nd = TYPES[acct(r.accountId).type].normal === 'D'; return { t, inc: sum(t.lines.filter(l => l.accountId === r.accountId), l => nd ? l.debit - l.credit : l.credit - l.debit) }; }).filter(Boolean);
  const html = `<h2>${esc(S.company.name)}</h2><h3>${esc(acctName(r.accountId))}, period ending ${fmtDate(r.date)}</h3><p class="muted">Reconciled on ${new Date(r.when).toLocaleString()} by ${esc(r.user || '')}</p>
    <table><tr><td>Beginning balance</td><td class="num">${money(r.begin)}</td></tr><tr><td>Cleared increases (${items.filter(i => i.inc > 0).length})</td><td class="num">${money(sum(items.filter(i => i.inc > 0), i => i.inc))}</td></tr><tr><td>Cleared decreases (${items.filter(i => i.inc < 0).length})</td><td class="num">${money(sum(items.filter(i => i.inc < 0), i => i.inc))}</td></tr>${r.adjust ? `<tr><td>Includes adjustment</td><td class="num">${money(r.adjust)}</td></tr>` : ''}<tr class="total"><td>Statement ending balance</td><td class="num">${money(r.endBal)}</td></tr><tr><td>Uncleared transactions after this date / not ticked</td><td class="num">${money(round(balance(r.accountId, { to: r.date }) - r.endBal))}</td></tr><tr class="total"><td>Register balance as of ${fmtDate(r.date)}</td><td class="num">${money(balance(r.accountId, { to: r.date }))}</td></tr></table>
    <h3 style="margin-top:16px">Cleared transactions</h3><table><tr><th>Date</th><th>Type</th><th>Ref</th><th>Payee</th><th class="num">Amount</th></tr>${items.map(i => `<tr><td>${fmtDate(i.t.date)}</td><td>${LABEL[i.t.type]}</td><td>${esc(i.t.no || '')}</td><td>${esc(partyName(i.t.partyId))}</td><td class="num">${money(i.inc)}</td></tr>`).join('')}</table>`;
  openModal(`${modalHead('Reconciliation report')}<div class="m-body" id="rrBody">${html}</div><div class="m-foot"><button class="btn" data-act="close">Close</button><button class="btn primary" id="rrPrint">Print</button></div>`);
  $('#rrPrint').onclick = () => printHtml(`<style>table{width:100%;border-collapse:collapse}td,th{padding:6px;border-bottom:1px solid #ddd;text-align:left}.num{text-align:right}.total td{font-weight:bold}</style>` + html, 'Reconciliation report');
}

/* ---------------- Tax centre ---------------- */
function taxFigures(r) {
  const rows = [];
  for (const t of S.txns) if (t.date >= r.from && t.date <= r.to && t.items && !NONPOSTING.has(t.type) && !['deposit', 'payrun', 'itemreceipt'].includes(t.type)) {
    const x = invTotals(t); if (!x.tax && t.taxMode === 'none') continue;
    const sign = ['creditnote', 'suppliercredit'].includes(t.type) ? -1 : 1, sales = isSalesDoc(t.type);
    const taxableNet = sum(t.items.map((i, k) => i.tax && t.taxMode !== 'none' ? x.nets[k] : 0));
    rows.push({ t, sales, net: sign * x.subtotal, taxable: sign * taxableNet, tax: sign * x.tax });
  }
  const s = rows.filter(r => r.sales), p = rows.filter(r => !r.sales);
  return { rows, salesNet: sum(s, r => r.net), salesTax: sum(s, r => r.tax), purchNet: sum(p, r => r.net), purchTax: sum(p, r => r.tax) };
}
VIEWS.taxes = () => {
  const R = (VIEWS.taxes.range ||= 'This quarter'), r = rangeOf(R), f = taxFigures(r), net = round(f.salesTax - f.purchTax), tn = S.company.taxName;
  const pays = S.txns.filter(t => t.lines.some(l => l.accountId === SYS.gst) && !t.items?.length || (t.type === 'expense' && t.items?.some(i => i.accountId === SYS.gst)) || (t.type === 'deposit' && t.items?.some(i => i.accountId === SYS.gst)));
  return `<div class="page-head"><h1>${esc(tn)} centre</h1><div class="btn-group"><button class="btn" data-act="report" data-arg="gst">${esc(tn)} detail report</button><button class="btn" data-act="go" data-arg="settings" data-id="advanced">${esc(tn)} settings</button></div></div>
  <div class="row" style="margin-bottom:16px"><div class="card"><div class="muted small">${esc(tn)} BALANCE OWING (ALL TIME, PER LEDGER)</div><div class="big">${money(balance(SYS.gst))}</div><div class="small muted">Positive = you owe the tax office; negative = refund due.</div></div>
  <div class="card"><div class="muted small">STANDARD RATE</div><div class="big">${S.company.taxRate}%</div></div></div>
  <div class="card"><div class="card-h"><h2>Tax return (activity statement) worksheet</h2><select id="txRange" style="width:auto">${opts(Object.keys(RANGES), R)}</select></div>
  <table><tr><th>Line</th><th class="num">Amount</th></tr>
    <tr><td>Total sales (excluding ${esc(tn)})</td><td class="num">${money(f.salesNet)}</td></tr>
    <tr class="indent1"><td>${esc(tn)} collected on sales</td><td class="num">${money(f.salesTax)}</td></tr>
    <tr><td>Total purchases (excluding ${esc(tn)})</td><td class="num">${money(f.purchNet)}</td></tr>
    <tr class="indent1"><td>${esc(tn)} paid on purchases (credits)</td><td class="num">${money(f.purchTax)}</td></tr>
    <tr class="total"><td>${net >= 0 ? `Net ${esc(tn)} payable` : `Net ${esc(tn)} refund`}</td><td class="num">${money(Math.abs(net))}</td></tr></table>
  <div class="btn-group" style="margin-top:14px">${net > 0 ? `<button class="btn primary" data-act="taxPay" data-arg="${net}">Record ${esc(tn)} payment of ${money(net)}</button>` : net < 0 ? `<button class="btn primary" data-act="taxRefund" data-arg="${-net}">Record ${esc(tn)} refund of ${money(-net)}</button>` : ''}</div>
  <div class="hint">Paying the tax office: <b>Dr ${esc(tn)} Payable, Cr Bank</b>. Receiving a refund: <b>Dr Bank, Cr ${esc(tn)} Payable</b>.</div></div>
  <h2 style="margin-top:20px">Tax payments & refunds recorded</h2>${txnTable(pays.filter(t => ['expense', 'deposit', 'journal', 'cheque'].includes(t.type) && t.lines.some(l => l.accountId === SYS.gst)))}`;
};
VIEWS.taxes.after = () => { $('#txRange').onchange = e => { VIEWS.taxes.range = e.target.value; refresh(); }; };

/* ---------------- Cash flow planner ---------------- */
VIEWS.cashflow = () => {
  const banks = S.accounts.filter(a => a.type === 'Bank'), cash = sum(banks, a => balance(a.id));
  const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(); const s = new Date(d.getFullYear(), d.getMonth() - i, 1), e = new Date(d.getFullYear(), d.getMonth() - i + 1, 0); months.push({ label: s.toLocaleString(undefined, { month: 'short' }), from: iso(s), to: iso(e) }); }
  const flow = m => { let inn = 0, out = 0; for (const t of S.txns) if (t.date >= m.from && t.date <= m.to && t.type !== 'transfer') for (const l of t.lines) if (banks.some(b => b.id === l.accountId)) { inn += l.debit; out += l.credit; } return { inn: round(inn), out: round(out) }; };
  const data = months.map(m => ({ ...m, ...flow(m) })), max = Math.max(1, ...data.flatMap(d => [d.inn, d.out]));
  const dueIn = S.txns.filter(t => t.type === 'invoice' && openBalance(t) > 0 && t.dueDate <= addDays(today(), 30)), dueOut = S.txns.filter(t => t.type === 'bill' && openBalance(t) > 0 && t.dueDate <= addDays(today(), 30));
  const und = sum(undepositedItems(), txnAmount), proj = round(cash + und + sum(dueIn, openBalance) - sum(dueOut, openBalance));
  return `<h1>Cash flow</h1><div class="row"><div class="card"><div class="muted small">TODAY'S CASH BALANCE (BANK ACCOUNTS)</div><div class="big">${money(cash)}</div>${banks.map(b => `<div class="small">${esc(b.name)} <span style="float:right">${money(balance(b.id))}</span></div>`).join('')}</div>
  <div class="card" style="flex:2"><h2>Money in vs money out — last 6 months</h2><div style="display:flex;align-items:flex-end;gap:16px;height:170px">${data.map(d => `<div style="flex:1;text-align:center"><div style="display:flex;gap:4px;align-items:flex-end;height:140px;justify-content:center"><div title="In ${money(d.inn)}" style="width:40%;height:${d.inn / max * 100}%;background:var(--good);border-radius:4px 4px 0 0"></div><div title="Out ${money(d.out)}" style="width:40%;height:${d.out / max * 100}%;background:var(--bad);border-radius:4px 4px 0 0"></div></div><div class="small muted">${d.label}</div></div>`).join('')}</div><div class="small muted">🟩 Money in · 🟥 Money out (transfers excluded)</div></div></div>
  <div class="card" style="margin-top:16px;max-width:640px"><h2>Next 30 days (projection)</h2><table>
    <tr><td>Cash in bank today</td><td class="num">${money(cash)}</td></tr><tr><td>+ Payments not yet deposited</td><td class="num">${money(und)}</td></tr>
    <tr><td>+ Invoices due in the next 30 days (${dueIn.length})</td><td class="num">${money(sum(dueIn, openBalance))}</td></tr><tr><td>− Bills due in the next 30 days (${dueOut.length})</td><td class="num">${money(-sum(dueOut, openBalance))}</td></tr>
    <tr class="total"><td>Projected cash in 30 days</td><td class="num" style="color:${proj >= 0 ? 'var(--good)' : 'var(--bad)'}">${money(proj)}</td></tr></table>
    <div class="hint">Overdue invoices are included — in real life, chase them! See <a data-act="report" data-arg="araging">A/R ageing</a>.</div></div>`;
};
