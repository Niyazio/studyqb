/* StudyQB main: event wiring, menus, search, companies, import/export, boot. */

/* Import data page */
VIEWS.importdata = () => `<h1>Import data</h1><div class="row">
  ${[['customers', 'Customers', 'Name, Company, Email, Phone, Address, Terms'], ['suppliers', 'Suppliers', 'Name, Company, Email, Phone, Address, Terms'], ['products', 'Products and services', 'Name, SKU, Type, Description, Price, Cost, Taxable'], ['accounts', 'Chart of accounts', 'Number, Name, Type, Description'], ['bank', 'Bank transactions', 'Date, Description, Amount']]
    .map(([k, n, cols]) => `<div class="card" style="min-width:260px"><h3>${n}</h3><div class="muted small" style="margin-bottom:10px">CSV columns: ${cols}</div><button class="btn primary" data-act="importType" data-arg="${k}">Import ${n.toLowerCase()}</button> <button class="btn sm" data-act="importTpl" data-arg="${k}">Template</button></div>`).join('')}</div>
  <div class="hint">Tip for instructors: build a company, then ⚙ → <b>Back up company</b> and share the file. Students use ⚙ → <b>Restore company</b> to start from the same point.</div>`;
const IMPORT_TPL = { customers: 'Name,Company,Email,Phone,Address,Terms\nBlue Sky Bakery,Blue Sky Pty Ltd,info@bluesky.example,555 1000,1 Main St,30', suppliers: 'Name,Company,Email,Phone,Address,Terms\nTop Paper Co,,sales@toppaper.example,555 2000,,30', products: 'Name,SKU,Type,Description,Price,Cost,Taxable\nConsulting hour,C-1,Service,Hourly consulting,120,0,yes\nWidget,W-1,Inventory,Blue widget,25,10,yes', accounts: 'Number,Name,Type,Description\n6950,Training & Education,Expense,Courses for staff', bank: 'Date,Description,Amount\n2025-07-01,COFFEE SHOP,-4.50\n2025-07-02,CUSTOMER EFT,550.00' };
function importForm(kind) {
  if (kind === 'bank') return uploadFeedForm();
  openModal(`${modalHead('Import ' + kind)}<div class="m-body"><label>CSV file</label><input type="file" id="imFile" accept=".csv"><label style="margin-top:10px">…or paste CSV</label><textarea id="imText" rows="8">${IMPORT_TPL[kind]}</textarea></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><div id="fErr" class="err"></div><button class="btn primary" id="imGo">Import</button></div>`);
  $('#imFile').onchange = e => e.target.files[0]?.text().then(t => $('#imText').value = t);
  $('#imGo').onclick = () => {
    const rows = parseCSV($('#imText').value); if (rows.length < 2) return $('#fErr').textContent = 'Need a heading row and at least one data row.';
    const h = rows[0].map(x => x.trim().toLowerCase()), col = (r, n) => (r[h.indexOf(n)] ?? '').trim();
    let n = 0, skipped = 0;
    for (const r of rows.slice(1)) {
      const name = col(r, 'name'); if (!name) { skipped++; continue; }
      if (kind === 'customers' || kind === 'suppliers') { const list = S[kind]; if (list.some(p => p.name.toLowerCase() === name.toLowerCase())) { skipped++; continue; } list.push({ id: uid(), name, company: col(r, 'company'), email: col(r, 'email'), phone: col(r, 'phone'), address: col(r, 'address'), terms: +col(r, 'terms') || 0 }); }
      if (kind === 'products') { if (S.products.some(p => p.name.toLowerCase() === name.toLowerCase())) { skipped++; continue; } const type = ['Service', 'Inventory', 'Non-inventory'].find(t => t.toLowerCase() === col(r, 'type').toLowerCase()) || 'Service'; S.products.push({ id: uid(), name, sku: col(r, 'sku'), type, desc: col(r, 'description'), price: +col(r, 'price') || 0, cost: +col(r, 'cost') || 0, incomeId: type === 'Service' ? 'a4000' : 'a4100', expenseId: type === 'Inventory' ? SYS.cogs : '', tax: !/^(no|n|false|0)$/i.test(col(r, 'taxable')), qty0: 0 }); }
      if (kind === 'accounts') { const code = +col(r, 'number'), type = Object.keys(TYPES).find(t => t.toLowerCase() === col(r, 'type').toLowerCase()); if (!code || !type || S.accounts.some(a => a.code === code)) { skipped++; continue; } S.accounts.push({ id: 'a' + uid(), code, name, type, desc: col(r, 'description') }); }
      n++;
    }
    audit('Imported', null, `${n} ${kind}`); save(); closeModal(); toast(`${n} imported${skipped ? `, ${skipped} skipped (duplicate/invalid)` : ''}`); refresh();
  };
}

/* Companies */
function companyMenuHtml() {
  return `<h4>Your practice companies</h4>${companies().map(c => `<div class="ti" style="display:flex;justify-content:space-between;align-items:center"><span>${c.id === COID ? '✔ ' : ''}${esc(c.name)}</span>${c.id !== COID ? `<button class="btn sm" data-act="openCo" data-id="${c.id}">Open</button>` : '<span class="muted small">current</span>'}</div>`).join('')}
    <div style="margin-top:12px" class="btn-group"><button class="btn sm primary" data-act="gear" data-arg="newco">＋ New company</button></div>`;
}
function companyLimitReached() {
  const lim = window.STUDYQB_AUTH?.user?.companyLimit;
  if (lim && companies().length >= lim) { toast(`Your plan allows ${lim} practice compan${lim === 1 ? 'y' : 'ies'}. Delete one or upgrade your plan.`); return true; }
  return false;
}
function newCompanyForm() {
  if (companyLimitReached()) return;
  openModal(`${modalHead('Create a practice company')}<div class="m-body"><div class="form-grid"><div style="grid-column:1/-1"><label>Company name</label><input id="ncName" value="My Practice Company"></div>
    <div style="grid-column:1/-1"><label>Start with</label><select id="ncType"><option value="blank">Blank company — standard chart of accounts, no transactions</option><option value="sample">Sample company with transactions (Sunrise Landscaping)</option></select></div></div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="ncGo">Create</button></div>`, 'narrow');
  $('#ncGo').onclick = () => { const sample = $('#ncType').value === 'sample'; createCompany(sample, $('#ncName').value.trim() || 'My Company'); if (!sample) { S.company.name = $('#ncName').value.trim() || 'My Company'; save(); } closeModal(); REC = null; renderNav(); go('dashboard'); toast('Company created'); };
}
function resetCompanyForm() {
  openModal(`${modalHead('Reset this company')}<div class="m-body"><p>This permanently replaces <b>all data in ${esc(S.company.name)}</b>. Back it up first if you need it.</p>
    <div class="btn-group"><button class="btn" id="rsSample">Reload sample company</button><button class="btn danger" id="rsBlank">Wipe to blank company</button></div></div>`, 'narrow');
  const done = d => { localStorage.setItem(LS.co(COID), JSON.stringify(d)); openCompany(COID); REC = null; closeModal(); renderNav(); go('dashboard'); toast('Company reset'); };
  $('#rsSample').onclick = () => done(sampleData());
  $('#rsBlank').onclick = () => done(blankData(S.company.name));
}

/* Gear actions */
function gearAction(k) {
  $$('.menu-pop').forEach(m => m.classList.add('hidden'));
  if (k === 'backup') return download(`StudyQB backup - ${S.company.name} - ${today()}.json`, JSON.stringify({ studyqb: 2, data: S }, null, 1), 'application/json');
  if (k === 'restore') {
    if (companyLimitReached()) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = () => inp.files[0]?.text().then(txt => {
      try { const j = JSON.parse(txt), d = j.data || j; if (!d.accounts || !d.txns) throw 0;
        if (!confirm(`Restore "${d.company?.name}" as a NEW company in this browser?`)) return;
        const id = uid(); localStorage.setItem(LS.co(id), JSON.stringify(d)); setCompanies([...companies(), { id, name: d.company?.name || 'Restored company' }]); openCompany(id); renderNav(); go('dashboard'); toast('Company restored');
      } catch { toast('That is not a valid StudyQB backup file'); }
    });
    return inp.click();
  }
  if (k === 'export') {
    const rows = [['Date', 'Type', 'No', 'Name', 'Memo', 'Account', 'Debit', 'Credit']];
    S.txns.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(t => t.lines.forEach(l => rows.push([t.date, LABEL[t.type], t.no || '', partyName(t.partyId), t.memo || '', acctLabel(l.accountId), l.debit || '', l.credit || ''])));
    return download(`StudyQB journal export ${today()}.csv`, rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  }
  if (k === 'switch') return showMenu('companyMenu', $('#companyBtn'), companyMenuHtml());
  if (k === 'guide') return window.open(siteUrl('guide/'), '_blank');
  if (k === 'download') return window.open(siteUrl('download.html'), '_blank');
  if (k === 'newco') return newCompanyForm();
  if (k === 'reset') return resetCompanyForm();
  go(k);
}

/* ---------------- Event delegation ---------------- */
document.addEventListener('click', e => {
  const cm = e.target.closest('[data-cmenu]'); if (cm) { $$('.menu-pop').forEach(m => m.classList.add('hidden')); return openNew(cm.dataset.cmenu); }
  const gm = e.target.closest('[data-gmenu]'); if (gm) return gearAction(gm.dataset.gmenu);
  const el = e.target.closest('[data-act]');
  if (!el) { if (!e.target.closest('.menu-pop') && !e.target.closest('#createBtn,#gearBtn,#notifBtn,#companyBtn')) $$('.menu-pop').forEach(m => m.classList.add('hidden')); if (!e.target.closest('.search-wrap')) $('#searchPop').classList.add('hidden'); return; }
  if (el.tagName === 'TR' && e.target.closest('button,a,input,select') && e.target.closest('[data-act]') !== el) return;
  const { act, id, arg } = el.dataset;
  $$('.menu-pop').forEach(m => m.classList.add('hidden')); $('#searchPop').classList.add('hidden');
  const A = {
    go: () => { if (arg === 'newdeposit') return openNew('deposit'); closeModal(); if (arg !== currentView) LISTF = { q: '', status: '', range: 'All dates' }; go(arg, id || null); },
    txn: () => editTxn(id), new: () => openNew(arg, id || ''), close: closeModal,
    report: () => { closeModal(); go('report', arg); }, editName: () => nameForm(arg, id),
    receive: () => receiveFor(id), paybillFor: () => { const b = S.txns.find(x => x.id === id); payBillsForm(b.partyId, id); }, convert: () => convertDoc(id),
    todo: () => { if (arg === 'invoices' && id === 'Review invoices') LISTF = { q: '', status: 'Overdue', range: 'All dates' }; A.go(); },
    statement: () => statementForm(id),
    useRecurring: () => { const r = S.recurring.find(x => x.id === id); const t = txnFromTemplate(r, today()); delete t.id; txnForm(t, false); },
    editRecurring: () => recurringForm(id), delRecurring: () => { if (!confirm('Delete this recurring template?')) return; S.recurring = S.recurring.filter(r => r.id !== id); save(); refresh(); },
    switchUser: () => { S.company.user = S.users.find(u => u.id === id).name; save(); toast('Signed in as ' + S.company.user); refresh(); },
    gear: () => gearAction(arg), deleteCompany: () => { if (companies().length < 2) return toast('Create another company first — you need at least one.'); if (!confirm(`Delete "${S.company.name}" permanently?`)) return; deleteCompany(COID); openCompany(companies()[0].id); renderNav(); go('dashboard'); },
    openCo: () => { openCompany(id); REC = null; renderNav(); go('dashboard'); toast('Opened ' + S.company.name); },
    bankAcc: () => { VIEWS.banking.acc = id; refresh(); },
    bankGo: () => { VIEWS.banking.acc = id; go('banking', 'review'); },
    privacy: () => { UI.privacy = !UI.privacy; saveUI(); refresh(); },
    showCreate: () => showMenu('createMenu', el, menuCols(CREATE_MENU, 'data-cmenu')),
    feedAccept: () => { if (acceptFeed(id)) { save(); toast('Transaction recorded'); refresh(); } },
    feedExclude: () => { S.bankFeed.find(f => f.id === id).status = 'excluded'; save(); refresh(); },
    feedUndo: () => undoFeed(id), feedDelete: () => { S.bankFeed = S.bankFeed.filter(f => f.id !== id); save(); refresh(); },
    uploadFeed: uploadFeedForm,
    practiceFeed: () => { if (S.bankFeed.length && !confirm('Add the practice bank statement lines again?')) return; S.bankFeed.push(...practiceFeed()); save(); toast('Practice statement loaded'); go('banking', 'review'); },
    editRule: () => ruleForm(id), delRule: () => { S.rules = S.rules.filter(r => r.id !== id); save(); refresh(); },
    recReport: () => recReport(id), recFilt: () => { VIEWS.reconcile.filt = arg; refresh(); },
    undoRec: () => { const r = S.reconciliations.find(x => x.id === id); if (!confirm('Undo this reconciliation? Its transactions become un-reconciled.')) return; r.keys.forEach(k => delete S.cleared[k]); S.reconciliations = S.reconciliations.filter(x => x.id !== id); audit('Undo reconciliation', null, acctName(r.accountId)); save(); refresh(); },
    taxPay: () => openNew('expense', '', { taxMode: 'none', memo: `${S.company.taxName} payment to tax office`, method: 'Bank transfer', items: [{ accountId: SYS.gst, desc: `${S.company.taxName} payment`, amount: +arg, tax: false }] }),
    taxRefund: () => openNew('deposit', '', { memo: `${S.company.taxName} refund`, items: [{ partyId: '', accountId: SYS.gst, desc: `${S.company.taxName} refund`, amount: +arg }] }),
    importType: () => importForm(arg), importTpl: () => download(`studyqb-${arg}-template.csv`, IMPORT_TPL[arg], 'text/csv'),
  };
  A[act]?.();
});
$('#modalBg').addEventListener('mousedown', e => { if (e.target.id === 'modalBg' && confirm('Close without saving?')) closeModal(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#modalBg').classList.contains('hidden')) closeModal(); $$('.menu-pop').forEach(m => m.classList.add('hidden')); $('#searchPop').classList.add('hidden'); }
  if (e.key === '/' && !e.target.closest('input,textarea,select')) { e.preventDefault(); $('#globalSearch').focus(); }
});

$('#gearBtn').onclick = e => { e.stopPropagation(); showMenu('gearMenu', e.currentTarget, menuCols(GEAR_MENU, 'data-gmenu'), 'right'); };
$('#notifBtn').onclick = e => { e.stopPropagation(); const t = todoItems(); showMenu('notifMenu', e.currentTarget, `<h4>To-do</h4>${t.map(todoHtml).join('') || '<div class="muted">All caught up 🎉</div>'}`, 'right'); };
$('#companyBtn').onclick = e => { e.stopPropagation(); showMenu('companyMenu', e.currentTarget, companyMenuHtml()); };
$('#bookmarkBtn').onclick = toggleBookmark;
$('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$('#avatar').onclick = () => go('users');
const gs = $('#globalSearch'), sp = $('#searchPop');
gs.addEventListener('input', () => { sp.innerHTML = gs.value.trim() ? searchResults(gs.value) : recentHtml(); sp.classList.remove('hidden'); });
gs.addEventListener('focus', () => { sp.innerHTML = gs.value.trim() ? searchResults(gs.value) : recentHtml(); sp.classList.remove('hidden'); });
gs.addEventListener('keydown', e => { if (e.key === 'Enter') sp.querySelector('.sr')?.click(); });

/* ---------------- Boot ---------------- */
function startApp() {
  let n = 0;
  const list = companies(), cur = localStorage.getItem(LS.cur);
  if (!list.length) n = createCompany(true);
  else n = openCompany(list.find(c => c.id === cur)?.id || list[0].id);
  setTheme(document.documentElement.dataset.theme || 'light');
  renderShell(); go('dashboard');
  if (n) toast(`${n} scheduled recurring transaction(s) created`);
}
