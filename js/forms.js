/* StudyQB forms: every transaction type, names, products, accounts, recurring, printing. */

const METHODS = ['Cash', 'Cheque', 'Card', 'Bank transfer', 'Direct debit', 'Credit card'];
const TERMS = [[0, 'Due on receipt'], [7, 'Net 7'], [14, 'Net 14'], [30, 'Net 30'], [60, 'Net 60']];
const locked = d => S.company.closeDate && d && d <= S.company.closeDate;
const isPurchase = type => PURCH_ITEM_TYPES.includes(type);
const isSalesDoc = type => SALES_ITEM_TYPES.includes(type);
const partyKind = type => CUST_TYPES.includes(type) ? 'customer' : (SUPP_TYPES.includes(type) || ['expense', 'cheque'].includes(type)) ? 'supplier' : null;

function blankItem(type) {
  if (isSalesDoc(type)) return { productId: '', desc: '', qty: 1, rate: 0, accountId: '', tax: true };
  return { accountId: '', desc: '', amount: 0, tax: true };
}
function openNew(type, partyId = '', preset = {}) {
  const simple = { customer: 1, supplier: 1, employee: 1, product: 1, account: 1, user: 1 };
  if (simple[type]) return nameForm(type);
  if (type === 'statement') return statementForm(partyId);
  if (type === 'paybill' && !preset.single) return payBillsForm(partyId, preset.billId);
  const p = party(partyId);
  const firstBank = S.accounts.find(a => a.type === 'Bank')?.id;
  const t = { type, date: today(), partyId: partyId || '', memo: '', no: nextNo(type) };
  if (isSalesDoc(type) || isPurchase(type)) Object.assign(t, { taxMode: 'excl', taxRate: S.company.taxRate, items: [blankItem(type), blankItem(type)] });
  if (type === 'invoice') t.dueDate = addDays(today(), p?.terms ?? S.company.terms);
  if (type === 'estimate') { t.dueDate = addDays(today(), 30); t.status = 'Pending'; }
  if (type === 'bill') t.dueDate = addDays(today(), p?.terms ?? S.company.billTerms ?? 30);
  if (type === 'purchaseorder') t.status = 'Open';
  if (type === 'itemreceipt') { t.status = 'Open'; t.taxMode = 'none'; t.items = [0, 1].map(() => ({ productId: '', desc: '', qty: 1, rate: 0, accountId: '', tax: false })); }
  if (['expense', 'cheque'].includes(type)) { t.bankId = firstBank; t.method = type === 'cheque' ? 'Cheque' : 'Card'; t.taxMode = 'incl'; }
  if (['salesreceipt', 'payment'].includes(type)) { t.bankId = SYS.undep; t.method = 'Bank transfer'; }
  if (type === 'payment') Object.assign(t, { amount: 0, applied: [], credits: [] });
  if (type === 'deposit') Object.assign(t, { bankId: firstBank, payments: [], items: [] });
  if (type === 'transfer') Object.assign(t, { fromId: firstBank, bankId: S.accounts.filter(a => a.type === 'Bank')[1]?.id || '', amount: 0 });
  if (type === 'journal') t.jlines = [0, 1, 2, 3].map(() => ({ accountId: '', debit: '', credit: '', desc: '' }));
  if (type === 'payrun') Object.assign(t, { bankId: firstBank, items: [] });
  Object.assign(t, preset);
  txnForm(t, false);
}
function editTxn(id) { const t = S.txns.find(x => x.id === id); if (t) txnForm(structuredClone(t), true); }

const TITLES = { invoice: 'Invoice', payment: 'Receive payment', estimate: 'Quote', salesreceipt: 'Sales receipt', creditnote: 'Credit note', expense: 'Expense', cheque: 'Cheque', bill: 'Bill', paybill: 'Bill payment', purchaseorder: 'Purchase order', itemreceipt: 'Item receipt', suppliercredit: 'Supplier credit', payrun: 'Run payroll', deposit: 'Bank deposit', transfer: 'Transfer', journal: 'Journal entry' };
const NO_LABEL = { invoice: 'Invoice no.', estimate: 'Quote no.', salesreceipt: 'Sales receipt no.', creditnote: 'Credit note no.', bill: 'Bill no. (supplier ref)', purchaseorder: 'P.O. no.', itemreceipt: 'Receipt no.', cheque: 'Cheque no.', expense: 'Ref no.', suppliercredit: 'Ref no.', journal: 'Journal no.', payment: 'Reference no.', payrun: 'Pay run no.', deposit: 'Ref no.', transfer: 'Ref no.' };
const DATE_LABEL = { invoice: 'Invoice date', estimate: 'Quote date', salesreceipt: 'Sales receipt date', creditnote: 'Credit note date', bill: 'Bill date', purchaseorder: 'Purchase order date', payment: 'Payment date', expense: 'Payment date', cheque: 'Payment date', payrun: 'Pay date', journal: 'Journal date', deposit: 'Deposit date', transfer: 'Transfer date', suppliercredit: 'Date', itemreceipt: 'Date' };

/* ---------------- Main transaction form ---------------- */
function txnForm(t, existing) {
  const type = t.type, pk = partyKind(type);
  const origDate = existing ? S.txns.find(x => x.id === t.id)?.date : null;
  if (type === 'payrun') { const have = new Map(t.items.map(i => [i.employeeId, i])); t.items = S.employees.map(e => have.has(e.id) ? { ...have.get(e.id), inc: true } : { employeeId: e.id, hours: e.hours, rate: e.rate, taxRate: e.taxRate, superRate: e.superRate, inc: !existing }); }

  const canRecur = ['invoice', 'bill', 'expense', 'cheque', 'journal', 'salesreceipt', 'deposit', 'transfer', 'estimate', 'purchaseorder'].includes(type);
  const hasDrawer = ['bill', 'itemreceipt'].includes(type);
  let drawerOpen = hasDrawer, sugRange = 'All dates';
  openModal(`<div class="m-head"><h2>${svg('i-history', 'lg')} ${TITLES[type]}${t.no && existing ? ' #' + esc(t.no) : ''} ${existing ? pill(docStatus(t)) : ''}</h2>
      <div class="btn-group">${hasDrawer ? `<button class="btn sm" id="fSugBtn">Suggested transactions</button>` : ''}<button class="icon-btn" data-act="go" data-arg="learn" title="Help">${svg('i-help')}</button><button class="icon-btn" id="fX" title="Close">${svg('i-x')}</button></div></div>
    <div class="m-wrap"><div class="m-body" id="fBody"></div>${hasDrawer ? '<aside class="drawer" id="fDrawer"></aside>' : ''}</div>
    <div class="m-foot"><div class="btn-group"><button class="btn ghost" data-act="close">Cancel</button>${existing ? '<button class="btn ghost danger" id="fDel">Delete</button>' : ''}</div>
      <div class="btn-group">${['invoice', 'estimate', 'salesreceipt', 'creditnote', 'purchaseorder', 'itemreceipt'].includes(type) ? '<button class="btn ghost" id="fPrint">Print or preview</button>' : ''}${canRecur ? '<button class="btn ghost" id="fRecur">Make recurring</button>' : ''}
      ${existing && type === 'estimate' ? '<button class="btn outline" id="fConvert">Create invoice</button>' : ''}${existing && ['purchaseorder', 'itemreceipt'].includes(type) && t.status === 'Open' ? '<button class="btn outline" id="fConvert">Convert to bill</button>' : ''}
      ${existing && type === 'invoice' && docStatus(t) !== 'Paid' ? '<button class="btn outline" id="fReceive">Receive payment</button>' : ''}</div>
      <div class="btn-group"><span id="fErr" class="err"></span><button class="btn outline" id="fSaveOnly">Save</button><span class="split" style="position:relative"><button class="btn primary" id="fSave">Save and close</button><button class="btn primary" id="fMore" title="More save options">${svg('i-chev', 'sm')}</button>
      <span class="menu-pop hidden" id="fMoreMenu" style="position:absolute;bottom:44px;right:0;top:auto;left:auto;padding:10px 16px;display:block"><a id="fSaveNew">Save and new</a></span></span></div></div>`, 'full');
  $('#fX').onclick = () => { if (confirm('Close without saving?')) closeModal(); };
  $('#fMore').onclick = e => { e.stopPropagation(); $('#fMoreMenu').classList.toggle('hidden'); };

  const body = $('#fBody');
  const head = () => {
    const h = [];
    const fld = (label, inner) => h.push(`<div><label>${label}</label>${inner}</div>`);
    if (pk) {
      const list = pk === 'customer' ? S.customers : S.suppliers;
      fld(type === 'expense' || type === 'cheque' ? 'Payee' : pk === 'customer' ? 'Customer *' : 'Supplier *', `<select data-k="partyId" data-struct>${listOptions(list, t.partyId, type === 'expense' || type === 'cheque' ? '— Payee (optional) —' : '— Choose ' + pk + ' —')}<option value="__new">＋ Add new…</option></select>`);
    }
    if (pk === 'customer' && party(t.partyId)?.email) fld('Customer email', `<input readonly value="${esc(party(t.partyId).email)}">`);
    if (['payment', 'salesreceipt'].includes(type)) fld('Deposit to', `<select data-k="bankId">${acctOptions(t.bankId, a => isBankish(a) || a.id === SYS.undep)}</select>`);
    if (['expense', 'cheque'].includes(type)) fld(type === 'cheque' ? 'Bank account' : 'Payment account', `<select data-k="bankId">${acctOptions(t.bankId, isBankish)}</select>`);
    if (type === 'payrun') fld('Pay from', `<select data-k="bankId">${acctOptions(t.bankId, a => a.type === 'Bank')}</select>`);
    if (type === 'deposit') fld('Account', `<select data-k="bankId">${acctOptions(t.bankId, a => a.type === 'Bank')}</select>`);
    if (type === 'transfer') { fld('Transfer funds from', `<select data-k="fromId">${acctOptions(t.fromId, isBankish)}</select>`); fld('Transfer funds to', `<select data-k="bankId">${acctOptions(t.bankId, isBankish)}</select>`); fld('Transfer amount *', `<input type="number" step="0.01" data-k="amount" data-num value="${t.amount || ''}">`); }
    if (type === 'paybill') fld('Payment account', `<select data-k="bankId">${acctOptions(t.bankId, isBankish)}</select>`);
    if (['invoice', 'bill'].includes(type)) { const days = t.dueDate && t.date ? Math.round((new Date(t.dueDate) - new Date(t.date)) / 864e5) : 30; fld('Terms', `<select id="fTerms">${TERMS.map(([n, l]) => `<option value="${n}" ${n === days ? 'selected' : ''}>${l}</option>`).join('')}${TERMS.some(([n]) => n === days) ? '' : '<option selected value="">Custom</option>'}</select>`); }
    fld(DATE_LABEL[type] || 'Date', `<input type="date" data-k="date" value="${t.date}">`);
    if (['invoice', 'bill'].includes(type)) fld('Due date', `<input type="date" data-k="dueDate" value="${t.dueDate || ''}">`);
    if (type === 'estimate') fld('Expiration date', `<input type="date" data-k="dueDate" value="${t.dueDate || ''}">`);
    if (['payment', 'salesreceipt', 'expense'].includes(type)) fld('Payment method', `<select data-k="method">${opts(METHODS, t.method)}</select>`);
    if (NO_LABEL[type]) fld(NO_LABEL[type], `<input data-k="no" value="${esc(t.no || '')}">`);
    if (type === 'estimate') fld('Status', `<select data-k="status">${opts(['Pending', 'Accepted', 'Rejected', 'Closed', 'Converted'], t.status)}</select>`);
    if (type === 'purchaseorder') fld('P.O. status', `<select data-k="status">${opts(['Open', 'Closed'], t.status)}</select>`);
    if (type === 'payment') fld('Amount received', `<input type="number" step="0.01" data-k="amount" data-num id="fAmt" value="${t.amount || ''}">`);
    if (t.items && !['deposit', 'payrun', 'itemreceipt'].includes(type)) fld('Amounts are', `<select data-k="taxMode" data-struct><option value="excl" ${t.taxMode === 'excl' ? 'selected' : ''}>Exclusive of ${S.company.taxName}</option><option value="incl" ${t.taxMode === 'incl' ? 'selected' : ''}>Inclusive of ${S.company.taxName}</option><option value="none" ${t.taxMode === 'none' ? 'selected' : ''}>Out of scope of ${S.company.taxName}</option></select>`);
    return `<div style="display:flex;gap:20px;align-items:flex-start"><div class="form-grid" style="flex:1">${h.join('')}</div><div class="balance-due" id="fBig"></div></div>`;
  };
  const taxCell = (i, n) => `<td style="text-align:center"><input type="checkbox" data-f="tax" ${i.tax ? 'checked' : ''} ${t.taxMode === 'none' ? 'disabled' : ''}></td>`;
  const del = (arr, n) => `<td><button class="btn sm" data-del="${n}" data-arr="${arr}" title="Delete line">${svg('i-trash', 'sm')}</button></td>`;
  const salesLines = () => `<table class="lines"><tr><th>#</th><th style="width:22%">Product / service</th><th>Description</th><th style="width:16%">Income account</th><th style="width:70px">Qty</th><th style="width:100px">Rate</th><th class="num" style="width:100px">Amount</th><th>${S.company.taxName}</th><th></th></tr>
    ${t.items.map((i, n) => `<tr data-n="${n}" data-arr="items"><td class="ln">${n + 1}</td><td><select data-f="productId" data-struct>${listOptions(S.products, i.productId, '— Select —')}</select></td><td><input data-f="desc" value="${esc(i.desc)}"></td>
      <td><select data-f="accountId">${acctOptions(i.accountId, isIncome, '— Account —')}</select></td><td><input data-f="qty" type="number" step="any" value="${i.qty}"></td><td><input data-f="rate" type="number" step="0.01" value="${i.rate}"></td><td class="num" data-amt>${money(itemAmt(i))}</td>${taxCell(i, n)}${del('items', n)}</tr>`).join('')}</table>
    <div class="btn-group" style="margin-top:8px"><button class="btn sm" data-add="items">＋ Add lines</button><button class="btn sm" data-clear="items">Clear all lines</button></div>`;
  const receiptLines = () => `<h3>${svg('i-chev', 'sm')} Item details</h3><table class="lines"><tr><th>#</th><th style="width:30%">Product / service</th><th>SKU</th><th>Description</th><th style="width:90px">Qty received</th><th style="width:100px">Rate (cost)</th><th class="num" style="width:110px">Amount</th><th></th></tr>
      ${t.items.map((i, n) => `<tr data-n="${n}" data-arr="items"><td class="ln">${n + 1}</td><td><select data-f="productId" data-struct>${listOptions(S.products, i.productId, '— Select —')}</select></td><td class="muted">${esc(product(i.productId)?.sku || '')}</td><td><input data-f="desc" value="${esc(i.desc)}"></td><td><input data-f="qty" type="number" step="any" value="${i.qty ?? 1}"></td><td><input data-f="rate" type="number" step="0.01" value="${i.rate ?? 0}"></td><td class="num" data-amt>${money(itemAmt(i))}</td><td><div class="btn-group"><button class="btn sm ghost" data-dup="${n}" title="Duplicate line">${svg('i-copy', 'sm')}</button>${del('items', n).replace(/^<td>|<\/td>$/g, '')}</div></td></tr>`).join('')}</table>
      <div class="btn-group" style="margin-top:10px"><button class="btn sm" data-add="itemlines">Add lines</button><button class="btn sm" data-clear="items">Clear all lines</button></div>`;
  const purchLines = () => {
    if (type === 'itemreceipt') return receiptLines();
    const cat = t.items.map((i, n) => [i, n]).filter(([i]) => !i.productId && !('rate' in i)), itm = t.items.map((i, n) => [i, n]).filter(([i]) => i.productId || 'rate' in i);
    return `<h3>Category details</h3><table class="lines"><tr><th>#</th><th style="width:30%">Category</th><th>Description</th><th style="width:130px">Amount</th><th>${S.company.taxName}</th><th></th></tr>
      ${cat.map(([i, n], k) => `<tr data-n="${n}" data-arr="items"><td class="ln">${k + 1}</td><td><select data-f="accountId">${acctOptions(i.accountId, isCategory, '— Category —')}</select></td><td><input data-f="desc" value="${esc(i.desc)}"></td><td><input data-f="amount" type="number" step="0.01" value="${i.amount || ''}"></td>${taxCell(i, n)}${del('items', n)}</tr>`).join('')}</table>
      <div class="btn-group" style="margin:8px 0 16px"><button class="btn sm" data-add="items">＋ Add category line</button></div>
      <h3>Item details <span class="muted small">(products you buy — inventory updates Qty on hand)</span></h3><table class="lines"><tr><th>#</th><th style="width:30%">Product / service</th><th>Description</th><th style="width:80px">Qty</th><th style="width:100px">Rate (cost)</th><th class="num" style="width:100px">Amount</th><th>${S.company.taxName}</th><th></th></tr>
      ${itm.map(([i, n], k) => `<tr data-n="${n}" data-arr="items"><td class="ln">${k + 1}</td><td><select data-f="productId" data-struct>${listOptions(S.products, i.productId, '— Select —')}</select></td><td><input data-f="desc" value="${esc(i.desc)}"></td><td><input data-f="qty" type="number" step="any" value="${i.qty ?? 1}"></td><td><input data-f="rate" type="number" step="0.01" value="${i.rate ?? (i.qty ? round(i.amount / i.qty) : i.amount) ?? 0}"></td><td class="num" data-amt>${money(itemAmt(i))}</td>${taxCell(i, n)}${del('items', n)}</tr>`).join('')}</table>
      <div class="btn-group" style="margin-top:8px"><button class="btn sm" data-add="itemlines">＋ Add item line</button></div>`;
  };
  const journalLines = () => `<table class="lines"><tr><th>#</th><th style="width:32%">Account</th><th style="width:130px">Debits</th><th style="width:130px">Credits</th><th>Description</th><th></th></tr>
    ${t.jlines.map((l, n) => `<tr data-n="${n}" data-arr="jlines"><td class="ln">${n + 1}</td><td><select data-f="accountId">${acctOptions(l.accountId)}</select></td><td><input data-f="debit" type="number" step="0.01" value="${l.debit || ''}"></td><td><input data-f="credit" type="number" step="0.01" value="${l.credit || ''}"></td><td><input data-f="desc" value="${esc(l.desc || '')}"></td>${del('jlines', n)}</tr>`).join('')}
    <tr class="total"><td></td><td>Total</td><td id="jD" class="num"></td><td id="jC" class="num"></td><td colspan="2"></td></tr></table>
    <div class="btn-group" style="margin-top:8px"><button class="btn sm" data-add="jlines">＋ Add lines</button></div>`;
  const paymentTable = () => {
    if (!t.partyId) return '<div class="hint">Choose a customer to see their outstanding invoices.</div>';
    const own = existing ? S.txns.find(x => x.id === t.id) : null;
    const ownAmt = (docId, key) => sum((own?.[key] || []).filter(a => a.docId === docId), a => a.amount);
    const invs = S.txns.filter(d => d.type === 'invoice' && d.partyId === t.partyId).map(d => ({ d, open: round(openBalance(d) + ownAmt(d.id, 'applied')) })).filter(x => x.open > 0.004 || t.applied.some(a => a.docId === x.d.id)).sort((a, b) => a.d.date.localeCompare(b.d.date));
    const crs = S.txns.filter(d => d.type === 'creditnote' && d.partyId === t.partyId).map(d => ({ d, open: round(openBalance(d) + ownAmt(d.id, 'credits')) })).filter(x => x.open > 0.004);
    const ap = id => t.applied.find(a => a.docId === id)?.amount || 0, cp = id => (t.credits || []).find(a => a.docId === id)?.amount || 0;
    return `<h3>Outstanding transactions</h3><table class="lines"><tr><th></th><th>Description</th><th>Due date</th><th class="num">Original amount</th><th class="num">Open balance</th><th style="width:140px">Payment</th></tr>
      ${invs.map(x => `<tr data-doc="${x.d.id}" data-open="${x.open}"><td><input type="checkbox" data-chk ${ap(x.d.id) ? 'checked' : ''}></td><td>Invoice #${esc(x.d.no)} (${fmtDate(x.d.date)})</td><td>${fmtDate(x.d.dueDate)} ${docStatus(x.d) === 'Overdue' ? pill('Overdue') : ''}</td><td class="num">${money(txnAmount(x.d))}</td><td class="num">${money(x.open)}</td><td><input type="number" step="0.01" data-pay value="${ap(x.d.id) || ''}"></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No open invoices for this customer — the payment will be held as a credit.</td></tr>'}</table>
      ${crs.length ? `<h3 style="margin-top:14px">Credits</h3><table class="lines"><tr><th></th><th>Description</th><th class="num">Original amount</th><th class="num">Open balance</th><th style="width:140px">Apply</th></tr>
      ${crs.map(x => `<tr data-cdoc="${x.d.id}" data-open="${x.open}"><td><input type="checkbox" data-cchk ${cp(x.d.id) ? 'checked' : ''}></td><td>Credit note #${esc(x.d.no)} (${fmtDate(x.d.date)})</td><td class="num">${money(txnAmount(x.d))}</td><td class="num">${money(x.open)}</td><td><input type="number" step="0.01" data-cpay value="${cp(x.d.id) || ''}"></td></tr>`).join('')}</table>` : ''}
      <div class="totals-box" style="margin-top:10px"><div><span>Amount to apply</span><b id="pApply"></b></div><div><span>Amount to credit</span><b id="pCredit"></b></div></div>`;
  };
  const paybillSingle = () => {
    const own = S.txns.find(x => x.id === t.id);
    const bills = S.txns.filter(d => d.type === 'bill' && d.partyId === t.partyId).map(d => ({ d, open: round(openBalance(d) + sum((own?.applied || []).filter(a => a.docId === d.id), a => a.amount)) })).filter(x => x.open > 0.004);
    const ap = id => t.applied.find(a => a.docId === id)?.amount || 0;
    return `<h3>Bills paid</h3><table class="lines"><tr><th></th><th>Ref no.</th><th>Due date</th><th class="num">Open balance</th><th style="width:140px">Payment</th></tr>
      ${bills.map(x => `<tr data-doc="${x.d.id}" data-open="${x.open}"><td><input type="checkbox" data-chk ${ap(x.d.id) ? 'checked' : ''}></td><td>Bill ${esc(x.d.no)}</td><td>${fmtDate(x.d.dueDate)}</td><td class="num">${money(x.open)}</td><td><input type="number" step="0.01" data-pay value="${ap(x.d.id) || ''}"></td></tr>`).join('')}</table>`;
  };
  const depositLines = () => {
    const avail = [...undepositedItems(t.id)].sort((a, b) => a.date.localeCompare(b.date));
    return `<h3>Select the payments included in this deposit</h3><table class="lines"><tr><th></th><th>Received from</th><th>Date</th><th>Type</th><th>Method</th><th>Ref no.</th><th class="num">Amount</th></tr>
      ${avail.map(p => `<tr><td><input type="checkbox" data-dep="${p.id}" ${t.payments.includes(p.id) ? 'checked' : ''}></td><td>${esc(partyName(p.partyId))}</td><td>${fmtDate(p.date)}</td><td>${LABEL[p.type]}</td><td>${esc(p.method || '')}</td><td>${esc(p.no || '')}</td><td class="num">${money(txnAmount(p))}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No payments waiting in Undeposited Funds.</td></tr>'}</table>
      <h3 style="margin-top:16px">Add funds to this deposit</h3><table class="lines"><tr><th>#</th><th>Received from</th><th style="width:28%">Account</th><th>Description</th><th style="width:130px">Amount</th><th></th></tr>
      ${t.items.map((i, n) => `<tr data-n="${n}" data-arr="items"><td class="ln">${n + 1}</td><td><select data-f="partyId">${listOptions([...S.customers, ...S.suppliers], i.partyId, '')}</select></td><td><select data-f="accountId">${acctOptions(i.accountId, a => a.id !== t.bankId && a.id !== SYS.undep)}</select></td><td><input data-f="desc" value="${esc(i.desc || '')}"></td><td><input data-f="amount" type="number" step="0.01" value="${i.amount || ''}"></td>${del('items', n)}</tr>`).join('')}</table>
      <div class="btn-group" style="margin-top:8px"><button class="btn sm" data-add="deplines">＋ Add lines</button></div>`;
  };
  const payrunLines = () => `<div class="hint">Gross = hours × rate. Tax is withheld from the employee; super/retirement is an extra employer cost.</div>
    <table class="lines"><tr><th>Pay</th><th>Employee</th><th style="width:80px">Hours</th><th style="width:90px">Rate</th><th style="width:70px">Tax %</th><th style="width:70px">Super %</th><th class="num">Gross</th><th class="num">Tax withheld</th><th class="num">Net pay</th><th class="num">Super</th></tr>
    ${t.items.map((i, n) => `<tr data-n="${n}" data-arr="items"><td><input type="checkbox" data-f="inc" ${i.inc ? 'checked' : ''}></td><td>${esc(partyName(i.employeeId))}</td><td><input data-f="hours" type="number" step="any" value="${i.hours}"></td><td><input data-f="rate" type="number" step="0.01" value="${i.rate}"></td><td><input data-f="taxRate" type="number" step="any" value="${i.taxRate}"></td><td><input data-f="superRate" type="number" step="any" value="${i.superRate}"></td><td class="num" data-g></td><td class="num" data-t></td><td class="num" data-net></td><td class="num" data-s></td></tr>`).join('') || '<tr><td colspan="10" class="muted">Add employees first (Payroll → Employees).</td></tr>'}</table>`;

  const totalsBox = () => t.items && type !== 'deposit' && type !== 'payrun' ? `<div class="totals-box" style="margin-top:14px" id="fTot"></div>` : '';
  const render = () => {
    let main = '';
    if (isSalesDoc(type)) main = salesLines();
    else if (isPurchase(type)) main = purchLines();
    else if (type === 'journal') main = journalLines();
    else if (type === 'payment') main = paymentTable();
    else if (type === 'paybill') main = paybillSingle();
    else if (type === 'deposit') main = depositLines();
    else if (type === 'payrun') main = payrunLines();
    const memoLabel = { invoice: 'Message on invoice', estimate: 'Message on quote', salesreceipt: 'Message on receipt', purchaseorder: 'Message to supplier' }[type] || 'Memo';
    body.innerHTML = '<div class="m-main">' + head() + main + totalsBox() + `<div class="form-grid" style="margin-top:14px"><div style="grid-column:1/-1"><label>${memoLabel}</label><textarea data-k="memo" rows="2">${esc(t.memo || '')}</textarea></div></div>
      ${NONPOSTING.has(type) ? `<div class="hint">A ${TITLES[type].toLowerCase()} is a non-posting transaction — it does not change any account balances.</div>` : `<details class="behind" ${S.company.hideBehind ? '' : 'open'}><summary>🔍 Behind the scenes — the journal entry this creates</summary><div id="fPreview" style="margin-top:10px"></div></details>`}</div>`;
    renderDrawer(); compute();
  };
  const renderDrawer = () => {
    const d = $('#fDrawer'); if (!d) return;
    d.classList.toggle('hidden', !drawerOpen); if (!drawerOpen) return;
    const rg = rangeOf(sugRange), linked = t.linked || [];
    const cands = !t.partyId ? [] : S.txns.filter(x => x.partyId === t.partyId && !linked.includes(x.id) && x.id !== t.id && x.date >= rg.from && ((x.type === 'purchaseorder' && x.status === 'Open') || (type === 'bill' && x.type === 'itemreceipt' && x.status === 'Open'))).sort((a, b) => b.date.localeCompare(a.date));
    d.innerHTML = `<div class="card-h"><h2 style="text-transform:none;letter-spacing:0;font-size:16px">Suggested transactions</h2><button class="icon-btn" id="fSugX">${svg('i-x')}</button></div>
      <div class="muted small" style="margin-bottom:10px">${t.partyId ? `Add items from open ${type === 'bill' ? 'purchase orders and item receipts' : 'purchase orders'} for <b>${esc(partyName(t.partyId))}</b>.` : 'Choose a supplier to see their open purchase orders.'}</div>
      <div class="btn-group" style="margin-bottom:12px"><select id="fSugRange" style="width:auto;border-radius:16px;padding:4px 10px">${opts(['All dates', 'Last 30 days', 'Last 90 days', 'Last 365 days'], sugRange)}</select><span class="pill">Status: Open</span></div>
      ${cands.map(x => `<div class="sug"><div style="display:flex;justify-content:space-between;align-items:center"><b>${LABEL[x.type]} #${esc(x.no || '')}</b><a data-sugopen="${x.id}" title="Open">${svg('i-ext', 'sm')}</a></div>
        <div class="r" style="margin-top:6px"><span>Date</span><span>${fmtDate(x.date)}</span></div><div class="r"><span>Amount</span><span>${money(txnAmount(x))}</span></div>
        <div class="r"><span>Lines</span><span>${x.items.length}</span></div><div style="text-align:right;margin-top:8px"><button class="btn sm" data-sug="${x.id}">Add</button></div></div>`).join('') || (t.partyId ? '<div class="muted small">No open transactions found.</div>' : '')}
      ${linked.length ? `<div class="hint">Linked: ${linked.map(id => { const x = S.txns.find(y => y.id === id); return x ? LABEL[x.type] + ' #' + esc(x.no) : ''; }).join(', ')} — will be marked ${type === 'bill' ? 'closed / billed' : 'closed'} when you save.</div>` : ''}`;
    $('#fSugX').onclick = () => { drawerOpen = false; renderDrawer(); };
    $('#fSugRange').onchange = e => { sugRange = e.target.value; renderDrawer(); };
  };
  if (hasDrawer) $('#fSugBtn').onclick = () => { drawerOpen = !drawerOpen; renderDrawer(); };
  const read = () => {
    $$('[data-k]', body).forEach(el => { if (el.value === '__new') return; t[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.hasAttribute('data-num') ? round(el.value) : el.value; });
    $$('tr[data-n]', body).forEach(tr => { const row = t[tr.dataset.arr]?.[+tr.dataset.n]; if (!row) return; $$('[data-f]', tr).forEach(el => { const f = el.dataset.f; row[f] = el.type === 'checkbox' ? el.checked : ['desc', 'accountId', 'productId', 'employeeId', 'partyId'].includes(f) ? el.value : (el.value === '' ? '' : +el.value); }); });
    if (type === 'payment' || type === 'paybill') {
      t.applied = $$('tr[data-doc]', body).map(tr => ({ docId: tr.dataset.doc, amount: round($('[data-pay]', tr).value) })).filter(a => a.amount > 0);
      t.credits = $$('tr[data-cdoc]', body).map(tr => ({ docId: tr.dataset.cdoc, amount: round($('[data-cpay]', tr).value) })).filter(a => a.amount > 0);
      if (type === 'paybill') t.amount = sum(t.applied, a => a.amount);
    }
    if (type === 'deposit') t.payments = $$('[data-dep]', body).filter(c => c.checked).map(c => c.dataset.dep);
  };
  const forPreview = () => { const c = structuredClone(t); if (type === 'payrun') c.items = c.items.filter(i => i.inc); return c; };
  const compute = () => {
    let big = '';
    if (t.items && type !== 'deposit' && type !== 'payrun') {
      const x = invTotals(t);
      $$('tr[data-n]', body).forEach(tr => { const i = t.items[+tr.dataset.n]; const c = $('[data-amt]', tr); if (c && i) c.textContent = money(itemAmt(i)); });
      $('#fTot').innerHTML = `<div><span>Subtotal</span><span>${money(x.subtotal)}</span></div><div ${type === 'itemreceipt' ? 'class="hidden"' : ''}><span>${S.company.taxName} ${t.taxMode === 'incl' ? '(included)' : ''} @ ${t.taxRate ?? S.company.taxRate}%</span><span>${money(x.tax)}</span></div><div class="t"><span>Total</span><span>${money(x.total)}</span></div>
        ${type === 'invoice' && existing ? `<div><span>Payments received</span><span>${money(appliedTo(t.id))}</span></div><div class="t"><span>Balance due</span><span>${money(x.total - appliedTo(t.id))}</span></div>` : ''}`;
      big = `<div class="muted">${type === 'invoice' ? 'Balance due' : 'Total'}</div><b>${money(type === 'invoice' && existing ? x.total - appliedTo(t.id) : x.total)}</b>`;
    }
    if (type === 'journal') { $('#jD').textContent = money(sum(t.jlines, l => l.debit)); $('#jC').textContent = money(sum(t.jlines, l => l.credit)); }
    if (type === 'payment') { const ap = sum(t.applied, a => a.amount) - sum(t.credits, a => a.amount); $('#pApply') && ($('#pApply').textContent = money(ap)); $('#pCredit') && ($('#pCredit').textContent = money(Math.max(0, t.amount - ap))); big = `<div class="muted">Amount received</div><b>${money(t.amount)}</b>`; }
    if (type === 'paybill') big = `<div class="muted">Total payment</div><b>${money(t.amount)}</b>`;
    if (type === 'transfer') big = `<div class="muted">Amount</div><b>${money(t.amount)}</b>`;
    if (type === 'deposit') big = `<div class="muted">Total deposit</div><b>${money(sum(t.payments.map(id => S.txns.find(x => x.id === id)).filter(Boolean), txnAmount) + sum(t.items, i => i.amount))}</b>`;
    if (type === 'payrun') {
      const p = payCalc(forPreview());
      $$('tr[data-n]', body).forEach(tr => { const r = payCalc({ items: [t.items[+tr.dataset.n]] }).rows[0]; const on = t.items[+tr.dataset.n].inc; $('[data-g]', tr).textContent = on ? money(r.gross) : '—'; $('[data-t]', tr).textContent = on ? money(r.tax) : '—'; $('[data-net]', tr).textContent = on ? money(r.net) : '—'; $('[data-s]', tr).textContent = on ? money(r.sup) : '—'; });
      big = `<div class="muted">Total net pay</div><b>${money(p.net)}</b><div class="small muted">Gross ${money(p.gross)} · Tax ${money(p.tax)} · Super ${money(p.sup)}</div>`;
    }
    if (type === 'journal') big = '';
    $('#fBig').innerHTML = big;
    const pv = $('#fPreview'); if (pv) pv.innerHTML = journalPreview(buildLines(forPreview()));
  };

  /* --- events --- */
  const m = $('#modal');
  m.oninput = e => {
    const el = e.target;
    if (type === 'payment' && el.id === 'fAmt') { // auto-apply oldest first
      let left = round(el.value) + sum($$('[data-cpay]', body), x => x.value);
      $$('tr[data-doc]', body).forEach(tr => { const open = +tr.dataset.open, a = round(Math.min(open, Math.max(0, left))); left = round(left - a); $('[data-pay]', tr).value = a || ''; $('[data-chk]', tr).checked = a > 0; });
    }
    if (el.matches('[data-pay],[data-cpay]')) { const tr = el.closest('tr'); $('[data-chk],[data-cchk]', tr).checked = +el.value > 0; }
    read();
    if (type === 'payment' && el.matches('[data-pay],[data-cpay]')) { t.amount = round(sum(t.applied, a => a.amount) - sum(t.credits, a => a.amount)); $('#fAmt').value = t.amount || ''; }
    compute();
  };
  m.onchange = e => {
    const el = e.target;
    if (el.dataset.k === 'partyId' && el.value === '__new') {
      const name = prompt(`New ${pk} name:`); if (!name) { el.value = t.partyId || ''; return; }
      const p = { id: uid(), name: name.trim(), email: '', phone: '', terms: pk === 'customer' ? S.company.terms : (S.company.billTerms ?? 30) };
      (pk === 'customer' ? S.customers : S.suppliers).push(p); audit('Added', null, `${pk} ${p.name}`); save(); t.partyId = p.id;
      read(); t.partyId = p.id; render(); return;
    }
    if (el.matches('[data-chk],[data-cchk]')) {
      const tr = el.closest('tr'), inp = $('[data-pay],[data-cpay]', tr);
      inp.value = el.checked ? tr.dataset.open : '';
      read(); if (type === 'payment') { t.amount = round(sum(t.applied, a => a.amount) - sum(t.credits, a => a.amount)); $('#fAmt').value = t.amount || ''; }
      return compute();
    }
    if (el.id === 'fTerms' && el.value !== '') { read(); t.dueDate = addDays(t.date, +el.value); $('[data-k=dueDate]', body).value = t.dueDate; return compute(); }
    if (el.dataset.k === 'date' && $('#fTerms') && $('#fTerms').value !== '') { read(); t.dueDate = addDays(t.date, +$('#fTerms').value); $('[data-k=dueDate]', body).value = t.dueDate; }
    if (el.dataset.f === 'productId') {
      read(); const tr = el.closest('tr'), i = t.items[+tr.dataset.n], p = product(el.value);
      if (p) {
        i.desc = p.desc || p.name; i.tax = !!p.tax;
        if (isSalesDoc(type)) { i.rate = p.price || 0; i.accountId = p.incomeId; i.qty ||= 1; }
        else { i.rate = p.cost || 0; i.qty ||= 1; i.accountId = p.type === 'Inventory' ? SYS.inv : (p.expenseId || SYS.uncatExp); delete i.amount; if (type === 'itemreceipt') i.tax = false; }
      }
      return render();
    }
    if (el.hasAttribute('data-struct')) {
      read();
      if (el.dataset.k === 'partyId') {
        const p = party(t.partyId);
        if (p && t.dueDate && ['invoice', 'bill'].includes(type)) t.dueDate = addDays(t.date, p.terms ?? 30);
        if (type === 'payment') { t.applied = []; t.credits = []; t.amount = 0; }
        if (['expense', 'cheque', 'bill'].includes(type) && p && !existing) { // remember the last category used for this supplier
          const last = S.txns.filter(x => x.partyId === p.id && isPurchase(x.type)).sort((a, b) => b.date.localeCompare(a.date))[0];
          const ci = last?.items.find(i => !i.productId); const first = t.items.find(i => !i.productId && !('rate' in i));
          if (ci && first && !first.accountId) first.accountId = ci.accountId;
        }
      }
      return render();
    }
    read(); compute();
  };
  m.onclick = e => {
    if (!e.target.closest('#fMore')) $('#fMoreMenu')?.classList.add('hidden');
    const sg = e.target.closest('[data-sug]');
    if (sg) {
      read(); const x = S.txns.find(y => y.id === sg.dataset.sug);
      t.items = t.items.filter(i => i.productId || itemAmt(i) || i.desc);
      for (const i of x.items) {
        const isItem = i.productId || 'rate' in i;
        t.items.push(isItem ? { productId: i.productId || '', desc: i.desc, qty: +i.qty || 1, rate: 'rate' in i ? +i.rate : round((+i.amount || 0) / (+i.qty || 1)), accountId: i.accountId, tax: type === 'itemreceipt' ? false : (i.tax ?? true) } : { accountId: i.accountId, desc: i.desc, amount: i.amount, tax: i.tax ?? true });
      }
      if (type === 'bill' && x.type === 'itemreceipt') t.items.forEach(i => { if (i.tax === false) i.tax = !!product(i.productId)?.tax; });
      t.linked = [...(t.linked || []), x.id];
      return render();
    }
    const so = e.target.closest('[data-sugopen]'); if (so) return window.confirm('Open that transaction? Unsaved changes here will be lost.') && editTxn(so.dataset.sugopen);
    const dup = e.target.closest('[data-dup]'); if (dup) { read(); t.items.splice(+dup.dataset.dup + 1, 0, { ...t.items[+dup.dataset.dup] }); return render(); }
    const add = e.target.dataset.add, delN = e.target.dataset.del, clr = e.target.dataset.clear;
    if (add) {
      read();
      if (add === 'jlines') t.jlines.push({ accountId: '', debit: '', credit: '', desc: '' });
      else if (add === 'itemlines') t.items.push({ productId: '', desc: '', qty: 1, rate: 0, accountId: '', tax: type !== 'itemreceipt' });
      else if (add === 'deplines') t.items.push({ partyId: '', accountId: '', desc: '', amount: '' });
      else t.items.push(blankItem(type));
      render();
    }
    if (delN !== undefined) { read(); const arr = t[e.target.dataset.arr]; arr.splice(+delN, 1); if (!arr.length && type !== 'deposit') arr.push(type === 'journal' ? { accountId: '', debit: '', credit: '', desc: '' } : blankItem(type)); render(); }
    if (clr) { read(); t.items = type === 'itemreceipt' ? [0, 1].map(() => ({ productId: '', desc: '', qty: 1, rate: 0, accountId: '', tax: false })) : [blankItem(type), blankItem(type)]; render(); }
  };

  const validate = () => {
    read();
    const err = msg => { $('#fErr').textContent = msg; return false; };
    $('#fErr').textContent = '';
    if (!t.date) return err('Please enter a date.');
    if (locked(t.date) || (existing && locked(origDate))) return err(`The books are closed up to ${fmtDate(S.company.closeDate)}. Change the closing date in Settings → Advanced.`);
    if (pk && !t.partyId && !['expense', 'cheque'].includes(type)) return err(`Please choose a ${pk}.`);
    if ('bankId' in t && !t.bankId) return err('Please choose an account.');
    if (t.items && type !== 'payrun') {
      t.items = t.items.filter(i => itemAmt(i) || (+i.amount) || i.productId || i.desc);
      if (!t.items.length && type !== 'deposit') { t.items = [blankItem(type)]; render(); return err('Add at least one line with an amount.'); }
      if (t.items.some(i => !i.accountId)) { render(); return err('Every line needs a ' + (isSalesDoc(type) ? 'product/service or income account.' : 'category (account).')); }
    }
    if (type === 'journal') {
      t.jlines = t.jlines.filter(l => +l.debit || +l.credit || l.accountId);
      if (t.jlines.some(l => !l.accountId)) { render(); return err('Every line needs an account.'); }
      if (t.jlines.some(l => +l.debit && +l.credit)) return err('A line can have a debit or a credit, not both.');
      if (t.jlines.length < 2) { while (t.jlines.length < 2) t.jlines.push({ accountId: '', debit: '', credit: '', desc: '' }); render(); return err('A journal entry needs at least two lines.'); }
    }
    if (type === 'transfer' && t.fromId === t.bankId) return err('Choose two different accounts.');
    if (['transfer'].includes(type) && !(t.amount > 0)) return err('Enter an amount greater than zero.');
    if (type === 'payment') {
      if (t.amount < 0) return err('Credits applied are more than the invoices selected.');
      if (!(t.amount > 0) && !t.credits.length) return err('Enter the amount received or select invoices.');
      if (round(sum(t.applied, a => a.amount) - sum(t.credits, a => a.amount)) > t.amount + 0.004) return err('The amounts applied are more than the amount received.');
      for (const tr of $$('tr[data-doc],tr[data-cdoc]', body)) { const v = +$('[data-pay],[data-cpay]', tr).value || 0; if (v > +tr.dataset.open + 0.004) return err('A payment is more than the open balance of that transaction.'); }
    }
    if (type === 'paybill') { if (!(t.amount > 0)) return err('Select at least one bill to pay.'); for (const tr of $$('tr[data-doc]', body)) if ((+$('[data-pay]', tr).value || 0) > +tr.dataset.open + 0.004) return err('A payment is more than the bill balance.'); }
    if (type === 'payrun') { t.items = t.items.filter(i => i.inc).map(({ inc, ...r }) => r); if (!t.items.length) { txnForm(t, existing); return false; } }
    if (!NONPOSTING.has(type)) {
      const L = buildLines(t), d = sum(L, l => l.debit), c = sum(L, l => l.credit);
      if (d !== c) return err(`Debits (${money(d)}) must equal credits (${money(c)}).`);
      if (!d && !(type === 'payment' && t.credits.length)) return err('The transaction total cannot be zero.');
    }
    return true;
  };
  const commit = () => {
    if (!validate()) return false;
    if (type === 'payrun' && !t.items.length) return false;
    t.lines = NONPOSTING.has(type) ? [] : buildLines(t);
    if (existing) { S.txns[S.txns.findIndex(x => x.id === t.id)] = t; audit('Edited', t); }
    else {
      t.id = uid(); t.created = new Date().toISOString(); S.txns.push(t); bumpNo(type, t.no); audit('Added', t);
      if (t.fromEstimate) { const q = S.txns.find(x => x.id === t.fromEstimate); if (q) q.status = 'Converted'; }
      if (t.fromPO) { const po = S.txns.find(x => x.id === t.fromPO); if (po) po.status = 'Closed'; }
      if (t.recurringId) { const r = S.recurring.find(x => x.id === t.recurringId); if (r && r.nextDate <= t.date) r.nextDate = advance(r.nextDate, r.interval); }
      if (t.feedId) { const f = S.bankFeed.find(x => x.id === t.feedId); if (f) { f.status = 'categorised'; f.txnId = t.id; f.how = 'Added'; } delete t.feedId; }
    }
    for (const id of t.linked || []) { const x = S.txns.find(y => y.id === id); if (x?.type === 'purchaseorder') x.status = 'Closed'; if (x?.type === 'itemreceipt') x.status = 'Billed'; }
    rebuildAll(); save(); return true;
  };
  $('#fSave').onclick = () => { if (commit()) { closeModal(); toast(`${TITLES[type]} saved`); refresh(); } };
  $('#fSaveOnly').onclick = () => { if (commit()) { toast(`${TITLES[type]} saved`); refresh(); editTxn(t.id); } };
  $('#fSaveNew').onclick = () => { if (commit()) { toast(`${TITLES[type]} saved`); refresh(); openNew(type); } };
  if (existing) $('#fDel').onclick = () => {
    if (locked(origDate)) return $('#fErr').textContent = 'This transaction is in a closed period.';
    if (S.txns.some(x => (x.applied || []).concat(x.credits || []).some(a => a.docId === t.id))) return $('#fErr').textContent = 'Payments are linked to this transaction. Delete or edit those payments first.';
    if (S.txns.some(x => x.type === 'deposit' && (x.payments || []).includes(t.id))) return $('#fErr').textContent = 'This payment is included in a bank deposit. Remove it from the deposit first.';
    if (!confirm(`Delete this ${TITLES[type].toLowerCase()}? This cannot be undone.`)) return;
    const orig = S.txns.find(x => x.id === t.id); audit('Deleted', orig);
    for (const id of orig.linked || []) { const x = S.txns.find(y => y.id === id); if (x?.type === 'purchaseorder') x.status = 'Open'; if (x?.type === 'itemreceipt') x.status = 'Open'; }
    S.txns = S.txns.filter(x => x.id !== t.id);
    S.bankFeed.forEach(f => { if (f.txnId === t.id) { f.status = 'review'; delete f.txnId; } });
    Object.keys(S.cleared).forEach(k => k.startsWith(t.id + '|') && delete S.cleared[k]);
    rebuildAll(); save(); closeModal(); toast('Deleted'); refresh();
  };
  $('#fPrint') && ($('#fPrint').onclick = () => { read(); printDoc(t); });
  $('#fRecur') && ($('#fRecur').onclick = () => { if (!validate()) return; recurringForm(null, t); });
  $('#fConvert') && ($('#fConvert').onclick = () => convertDoc(t.id));
  $('#fReceive') && ($('#fReceive').onclick = () => receiveFor(t.id));
  render();
}

/* ---------------- Pay bills (multi-supplier) ---------------- */
function payBillsForm(partyId = '', billId = '') {
  const firstBank = S.accounts.find(a => a.type === 'Bank')?.id;
  const bills = S.txns.filter(d => d.type === 'bill' && openBalance(d) > 0.004 && (!partyId || d.partyId === partyId)).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  openModal(`${modalHead('Pay bills')}<div class="m-body">
    <div class="form-grid"><div><label>Payment account</label><select id="pbBank">${acctOptions(firstBank, isBankish)}</select></div><div><label>Payment date</label><input type="date" id="pbDate" value="${today()}"></div><div><label>Starting cheque / ref no.</label><input id="pbNo" value=""></div></div>
    <table class="lines"><tr><th></th><th>Supplier</th><th>Ref no.</th><th>Due date</th><th class="num">Open balance</th><th style="width:140px">Payment</th></tr>
    ${bills.map(b => `<tr data-bill="${b.id}" data-open="${openBalance(b)}"><td><input type="checkbox" data-chk ${b.id === billId ? 'checked' : ''}></td><td>${esc(partyName(b.partyId))}</td><td>${esc(b.no)}</td><td>${fmtDate(b.dueDate)} ${docStatus(b) === 'Overdue' ? pill('Overdue') : ''}</td><td class="num">${money(openBalance(b))}</td><td><input type="number" step="0.01" data-pay value="${b.id === billId ? openBalance(b) : ''}"></td></tr>`).join('') || '<tr><td colspan="6" class="muted">There are no unpaid bills. 🎉</td></tr>'}
    </table><div class="totals-box" style="margin-top:10px"><div class="t"><span>Total payment</span><span id="pbTot"></span></div></div>
    <details class="behind" open><summary>🔍 Behind the scenes</summary><div style="margin-top:8px">Each supplier gets one bill payment: <b>Dr Accounts Payable, Cr ${'<span id="pbAcc"></span>'}</b>.</div></details></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><div id="fErr" class="err"></div><button class="btn green" id="pbSave">Save and close</button></div>`, 'wide');
  const upd = () => { $('#pbTot').textContent = money(sum($$('[data-pay]'), x => x.value)); $('#pbAcc').textContent = acctName($('#pbBank').value); };
  const m = $('#modal');
  m.oninput = e => { if (e.target.matches('[data-pay]')) $('[data-chk]', e.target.closest('tr')).checked = +e.target.value > 0; upd(); };
  m.onchange = e => { if (e.target.matches('[data-chk]')) { const tr = e.target.closest('tr'); $('[data-pay]', tr).value = e.target.checked ? tr.dataset.open : ''; } upd(); };
  upd();
  $('#pbSave').onclick = () => {
    const date = $('#pbDate').value, bankId = $('#pbBank').value;
    if (locked(date)) return $('#fErr').textContent = 'That date is in a closed period.';
    const rows = $$('tr[data-bill]').map(tr => ({ b: S.txns.find(x => x.id === tr.dataset.bill), amt: round($('[data-pay]', tr).value), open: +tr.dataset.open })).filter(r => r.amt > 0);
    if (!rows.length) return $('#fErr').textContent = 'Select at least one bill.';
    if (rows.some(r => r.amt > r.open + 0.004)) return $('#fErr').textContent = 'A payment is more than the bill balance.';
    const by = {}; rows.forEach(r => (by[r.b.partyId] ??= []).push(r));
    let no = $('#pbNo').value;
    for (const [pid, rs] of Object.entries(by)) {
      const t = { id: uid(), created: new Date().toISOString(), type: 'paybill', date, partyId: pid, bankId, no, memo: '', applied: rs.map(r => ({ docId: r.b.id, amount: r.amt })), amount: sum(rs, r => r.amt) };
      t.lines = buildLines(t); S.txns.push(t); audit('Added', t);
      if (/^\d+$/.test(no)) no = String(+no + 1);
    }
    save(); closeModal(); toast(`${Object.keys(by).length} bill payment(s) saved`); refresh();
  };
}

/* ---------------- Shortcuts ---------------- */
function receiveFor(invoiceId) {
  const inv = S.txns.find(x => x.id === invoiceId); if (!inv) return;
  const bal = openBalance(inv);
  openNew('payment', inv.partyId, { amount: bal, applied: [{ docId: inv.id, amount: bal }] });
}
function convertDoc(id) {
  const d = S.txns.find(x => x.id === id); if (!d) return;
  if (d.type === 'estimate') openNew('invoice', d.partyId, { items: structuredClone(d.items), taxMode: d.taxMode, taxRate: d.taxRate, memo: d.memo, fromEstimate: d.id });
  if (d.type === 'purchaseorder') openNew('bill', d.partyId, { items: structuredClone(d.items), taxMode: d.taxMode, taxRate: d.taxRate, memo: 'From P.O. #' + d.no, linked: [d.id] });
  if (d.type === 'itemreceipt') openNew('bill', d.partyId, { items: structuredClone(d.items).map(i => ({ ...i, tax: !!product(i.productId)?.tax })), taxMode: 'excl', taxRate: S.company.taxRate, memo: 'From item receipt #' + d.no, linked: [d.id] });
}

/* ---------------- Recurring ---------------- */
function recurringForm(id, fromTxn) {
  const r = id ? S.recurring.find(x => x.id === id) : { name: '', auto: true, interval: 'Monthly', nextDate: fromTxn ? advance(fromTxn.date, 'Monthly') : today(), endDate: '' };
  openModal(`${modalHead(id ? 'Edit recurring schedule' : 'Make recurring')}<div class="m-body"><div class="form-grid">
    <div><label>Template name *</label><input id="rName" value="${esc(r.name || (fromTxn ? `${TITLES[fromTxn.type]} - ${partyName(fromTxn.partyId) || 'recurring'}` : ''))}"></div>
    <div><label>Type</label><select id="rAuto"><option value="1" ${r.auto ? 'selected' : ''}>Scheduled (create automatically)</option><option value="0" ${!r.auto ? 'selected' : ''}>Reminder (I'll create it)</option></select></div>
    <div><label>Interval</label><select id="rInt">${opts(['Daily', 'Weekly', 'Fortnightly', 'Monthly', 'Yearly'], r.interval)}</select></div>
    <div><label>Next date</label><input type="date" id="rNext" value="${r.nextDate}"></div><div><label>End date (optional)</label><input type="date" id="rEnd" value="${r.endDate || ''}"></div></div>
    ${fromTxn && !id ? '<div class="hint">The transaction you were editing will not be saved by this — save it separately if you also need it now.</div>' : ''}</div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="rSave">Save template</button></div>`, 'narrow');
  $('#rSave').onclick = () => {
    const name = $('#rName').value.trim(); if (!name) return toast('Name is required');
    Object.assign(r, { name, auto: $('#rAuto').value === '1', interval: $('#rInt').value, nextDate: $('#rNext').value, endDate: $('#rEnd').value });
    if (!id) {
      const tpl = structuredClone(fromTxn); ['id', 'lines', 'created', 'date', 'fromEstimate', 'fromPO', 'recurringId', 'feedId', 'applied', 'credits', 'payments'].forEach(k => delete tpl[k]);
      if (tpl.dueDate) tpl.dueOffset = Math.round((new Date(fromTxn.dueDate) - new Date(fromTxn.date)) / 864e5);
      delete tpl.dueDate; if (tpl.status) tpl.status = tpl.type === 'estimate' ? 'Pending' : 'Open';
      r.id = uid(); r.type = tpl.type; r.tpl = tpl; S.recurring.push(r);
    }
    audit(id ? 'Edited' : 'Added', null, 'Recurring template ' + name);
    const n = processRecurring(); rebuildAll(); save(); closeModal(); toast('Recurring template saved' + (n ? ` · ${n} transaction(s) created` : '')); refresh();
  };
}

/* ---------------- Names, products, accounts, users ---------------- */
function nameForm(kind, id) {
  const field = (k, label, val, type = 'text', extra = '') => `<div><label>${label}</label><input id="n_${k}" type="${type}" value="${esc(val ?? '')}" ${extra}></div>`;
  let list, obj, html;
  if (kind === 'customer' || kind === 'supplier') {
    list = kind === 'customer' ? S.customers : S.suppliers;
    obj = list.find(x => x.id === id) || { name: '', terms: kind === 'customer' ? S.company.terms : (S.company.billTerms ?? 30) };
    html = field('name', 'Display name *', obj.name) + field('company', 'Company name', obj.company) + field('email', 'Email', obj.email, 'email') + field('phone', 'Phone', obj.phone) + field('address', 'Billing address', obj.address) + field('taxId', 'Business / tax ID', obj.taxId) +
      `<div><label>Payment terms</label><select id="n_terms">${TERMS.map(([n, l]) => `<option value="${n}" ${+obj.terms === n ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` + `<div style="grid-column:1/-1"><label>Notes</label><textarea id="n_notes" rows="2">${esc(obj.notes || '')}</textarea></div>`;
  } else if (kind === 'employee') {
    list = S.employees; obj = list.find(x => x.id === id) || { name: '', rate: 30, hours: 38, taxRate: 15, superRate: 11 };
    html = field('name', 'Employee name *', obj.name) + field('email', 'Email', obj.email) + field('rate', 'Hourly pay rate', obj.rate, 'number', 'step="0.01"') + field('hours', 'Standard hours per pay', obj.hours, 'number') + field('taxRate', 'Tax withholding %', obj.taxRate, 'number', 'step="any"') + field('superRate', 'Super / retirement %', obj.superRate, 'number', 'step="any"');
  } else if (kind === 'product') {
    list = S.products; obj = list.find(x => x.id === id) || { type: 'Service', name: '', price: 0, cost: 0, incomeId: 'a4000', expenseId: '', tax: true, qty0: 0, asOf: today(), reorder: 0 };
    html = `<div><label>Type</label><select id="n_type">${opts(['Service', 'Non-inventory', 'Inventory'], obj.type)}</select></div>` + field('name', 'Name *', obj.name) + field('sku', 'SKU', obj.sku) +
      `<div style="grid-column:1/-1"><label>Sales description</label><input id="n_desc" value="${esc(obj.desc || '')}"></div>` + field('price', 'Sales price / rate', obj.price, 'number', 'step="0.01"') +
      `<div><label>Income account</label><select id="n_incomeId">${acctOptions(obj.incomeId, isIncome)}</select></div><div><label>${S.company.taxName}</label><select id="n_tax"><option value="1" ${obj.tax ? 'selected' : ''}>Taxable</option><option value="0" ${!obj.tax ? 'selected' : ''}>Not taxable / exempt</option></select></div>` +
      field('cost', 'Purchase cost', obj.cost, 'number', 'step="0.01"') + `<div class="ninv-x"><label>Expense account (when purchased)</label><select id="n_expenseId">${acctOptions(obj.expenseId, a => TYPES[a.type].group === 'Expense', '— none —')}</select></div>` +
      `<div class="ninv">${field('qty0', 'Initial quantity on hand', obj.qty0, 'number', 'step="any"').replace(/^<div>|<\/div>$/g, '')}</div><div class="ninv"><label>As of date</label><input id="n_asOf" type="date" value="${obj.asOf || today()}"></div><div class="ninv">${field('reorder', 'Reorder point', obj.reorder, 'number').replace(/^<div>|<\/div>$/g, '')}</div>`;
  } else if (kind === 'account') {
    list = S.accounts; obj = list.find(x => x.id === id) || { code: '', name: '', type: 'Expense', desc: '' };
    html = field('code', 'Account number *', obj.code, 'number') + field('name', 'Account name *', obj.name) + `<div><label>Account type</label><select id="n_type" ${isSysAcct(obj.id) ? 'disabled' : ''}>${opts(Object.keys(TYPES), obj.type)}</select></div>` + `<div style="grid-column:1/-1"><label>Description</label><input id="n_desc" value="${esc(obj.desc || '')}"></div>` +
      (!id ? `<div><label>Opening balance (optional)</label><input id="n_open" type="number" step="0.01"></div><div><label>As of</label><input id="n_openDate" type="date" value="${today()}"></div>` : '') + `<div style="grid-column:1/-1" class="hint" id="n_hint"></div>`;
  } else if (kind === 'user') {
    list = S.users; obj = list.find(x => x.id === id) || { name: '', email: '', role: 'Standard' };
    html = field('name', 'Name *', obj.name) + field('email', 'Email', obj.email) + `<div><label>Role</label><select id="n_role">${opts(['Primary admin', 'Admin', 'Standard', 'Reports only', 'Accountant'], obj.role)}</select></div>`;
  }
  const titles = { customer: 'Customer', supplier: 'Supplier', employee: 'Employee', product: 'Product / service', account: 'Account', user: 'User' };
  openModal(`${modalHead((id ? 'Edit ' : 'New ') + titles[kind].toLowerCase())}<div class="m-body"><div class="form-grid">${html}</div></div>
    <div class="m-foot"><div class="btn-group"><button class="btn" data-act="close">Cancel</button>${id ? '<button class="btn danger" id="nDel">Delete</button>' : ''}</div><div id="fErr" class="err"></div><button class="btn green" id="nSave">Save</button></div>`, kind === 'product' || kind === 'customer' || kind === 'supplier' ? '' : 'narrow');
  const v = k => $('#n_' + k)?.value;
  if (kind === 'product') { const sh = () => { const inv = v('type') === 'Inventory'; $$('.ninv').forEach(x => x.classList.toggle('hidden', !inv)); $$('.ninv-x').forEach(x => x.classList.toggle('hidden', inv)); }; $('#n_type').onchange = sh; sh(); }
  if (kind === 'account') { const sh = () => { const t = TYPES[v('type')]; $('#n_hint').innerHTML = `<b>${t.group}</b> account · increases with a <b>${t.normal === 'D' ? 'debit' : 'credit'}</b> · shown on the <b>${['Income', 'Expense'].includes(t.group) ? 'Profit and Loss' : 'Balance Sheet'}</b>.`; }; $('#n_type').onchange = sh; sh(); }
  $('#nSave').onclick = () => {
    const err = m => $('#fErr').textContent = m;
    const name = (v('name') || '').trim(); if (!name) return err('Name is required.');
    const o = { ...obj, id: obj.id || (kind === 'account' ? 'a' + uid() : uid()), name };
    if (kind === 'customer' || kind === 'supplier') Object.assign(o, { company: v('company'), email: v('email'), phone: v('phone'), address: v('address'), taxId: v('taxId'), terms: +v('terms'), notes: v('notes') });
    if (kind === 'employee') Object.assign(o, { email: v('email'), rate: +v('rate') || 0, hours: +v('hours') || 0, taxRate: +v('taxRate') || 0, superRate: +v('superRate') || 0 });
    if (kind === 'user') Object.assign(o, { email: v('email'), role: v('role') });
    if (kind === 'product') {
      Object.assign(o, { type: v('type'), sku: v('sku'), desc: v('desc'), price: +v('price') || 0, incomeId: v('incomeId'), tax: v('tax') === '1', cost: +v('cost') || 0, expenseId: v('expenseId'), qty0: +v('qty0') || 0, asOf: v('asOf'), reorder: +v('reorder') || 0 });
      if (!o.incomeId) return err('Choose an income account.');
      if (o.type === 'Inventory') {
        if (!o.cost) return err('Inventory items need a purchase cost.');
        // starting inventory value: Dr Inventory Asset, Cr Opening Balance Equity
        let st = S.txns.find(t => t.id === o.startTxnId); const val = round(o.qty0 * o.cost);
        if (val && !st) { st = { id: uid(), created: new Date().toISOString(), type: 'journal', no: 'INV-START', date: o.asOf || today(), memo: `Starting inventory: ${o.name}` }; S.txns.push(st); o.startTxnId = st.id; }
        if (st) { st.date = o.asOf || today(); st.jlines = [{ accountId: SYS.inv, debit: val, credit: 0, desc: o.name }, { accountId: SYS.obe, debit: 0, credit: val, desc: 'Opening balance' }]; if (!val) { S.txns = S.txns.filter(t => t.id !== st.id); delete o.startTxnId; } }
      }
    }
    if (kind === 'account') {
      const code = +v('code'); if (!code) return err('Account number is required.');
      if (S.accounts.some(a => a.code === code && a.id !== o.id)) return err('That account number is already used.');
      Object.assign(o, { code, type: isSysAcct(o.id) ? obj.type : v('type'), desc: v('desc') });
      const ob = round(v('open'));
      if (!id && ob) { const nd = TYPES[o.type].normal === 'D', t = { id: uid(), created: new Date().toISOString(), type: 'journal', no: 'OB', date: v('openDate') || today(), memo: 'Opening balance: ' + name, jlines: [{ accountId: o.id, debit: nd ? ob : 0, credit: nd ? 0 : ob, desc: 'Opening balance' }, { accountId: SYS.obe, debit: nd ? 0 : ob, credit: nd ? ob : 0, desc: 'Opening balance' }] }; setTimeout(() => { S.txns.push(t); rebuildAll(); save(); refresh(); }); }
    }
    if (kind === 'user' && obj.name === S.company.user && o.name !== obj.name) S.company.user = o.name;
    const i = list.findIndex(x => x.id === o.id); if (i >= 0) list[i] = o; else list.push(o);
    audit(id ? 'Edited' : 'Added', null, `${titles[kind]}: ${name}`);
    rebuildAll(); save(); closeModal(); toast('Saved'); renderNav(); refresh();
  };
  if (id) $('#nDel').onclick = () => {
    const used = kind === 'account' ? S.txns.some(t => t.lines.some(l => l.accountId === id)) || isSysAcct(id) || S.products.some(p => [p.incomeId, p.expenseId].includes(id))
      : kind === 'product' ? S.txns.some(t => (t.items || []).some(i => i.productId === id) && t.id !== obj.startTxnId)
      : kind === 'user' ? S.users.length < 2 || obj.name === S.company.user
      : S.txns.some(t => t.partyId === id || (t.items || []).some(i => i.employeeId === id || i.partyId === id));
    if (used) return $('#fErr').textContent = kind === 'user' ? 'You cannot delete the signed-in user.' : 'This is used by transactions (or is a system item) — it cannot be deleted.';
    if (!confirm(`Delete ${obj.name}?`)) return;
    if (kind === 'product' && obj.startTxnId) S.txns = S.txns.filter(t => t.id !== obj.startTxnId);
    list.splice(list.findIndex(x => x.id === id), 1); audit('Deleted', null, `${titles[kind]}: ${obj.name}`); rebuildAll(); save(); closeModal(); refresh();
  };
}

/* ---------------- Printing ---------------- */
function docPrintHtml(t) {
  const c = S.company, p = party(t.partyId) || {}, col = c.invoiceColor || '#5b4ef0';
  const titles = { invoice: 'TAX INVOICE', estimate: 'QUOTE', salesreceipt: 'SALES RECEIPT', creditnote: 'CREDIT NOTE', purchaseorder: 'PURCHASE ORDER', itemreceipt: 'ITEM RECEIPT' };
  const x = invTotals(t), paid = t.id && t.type === 'invoice' ? appliedTo(t.id) : 0;
  return `<div style="font-family:system-ui,sans-serif;color:#222;max-width:760px;margin:auto">
    <div style="display:flex;justify-content:space-between;border-bottom:4px solid ${col};padding-bottom:12px"><div><div style="font-size:22px;font-weight:800;color:${col}">${esc(c.name)}</div><div style="font-size:12px;color:#666">${esc(c.address || '')}<br>${esc(c.email || '')} ${esc(c.phone || '')}${c.taxId ? '<br>Tax ID: ' + esc(c.taxId) : ''}</div></div>
    <div style="text-align:right"><div style="font-size:22px;font-weight:800">${titles[t.type] || ''}</div><div style="font-size:13px">No. ${esc(t.no || '')}<br>Date: ${fmtDate(t.date)}${t.dueDate ? `<br>${t.type === 'estimate' ? 'Expires' : 'Due'}: ${fmtDate(t.dueDate)}` : ''}</div></div></div>
    <div style="margin:16px 0;font-size:13px"><b>${t.type === 'purchaseorder' ? 'Supplier' : 'Bill to'}</b><br>${esc(p.name || '')}<br>${esc(p.company || '')} ${esc(p.address || '')}</div>
    <table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:${col};color:#fff"><th style="text-align:left;padding:8px">Description</th><th style="padding:8px;text-align:right">Qty</th><th style="padding:8px;text-align:right">Rate</th><th style="padding:8px;text-align:right">Amount</th></tr>
    ${(t.items || []).map(i => `<tr><td style="padding:8px;border-bottom:1px solid #eee">${esc(i.desc || product(i.productId)?.name || acctName(i.accountId))}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #eee">${i.qty ?? ''}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #eee">${'rate' in i ? money(i.rate) : ''}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #eee">${money(itemAmt(i))}</td></tr>`).join('')}</table>
    <table style="margin-left:auto;font-size:13px;margin-top:10px"><tr><td style="padding:4px 12px">Subtotal</td><td style="text-align:right">${money(x.subtotal)}</td></tr><tr><td style="padding:4px 12px">${esc(c.taxName)}${t.taxMode === 'incl' ? ' (included)' : ''}</td><td style="text-align:right">${money(x.tax)}</td></tr>
    <tr><td style="padding:4px 12px;font-weight:800">Total</td><td style="text-align:right;font-weight:800">${money(x.total)}</td></tr>${t.type === 'invoice' ? `<tr><td style="padding:4px 12px">Paid</td><td style="text-align:right">${money(paid)}</td></tr><tr><td style="padding:4px 12px;font-weight:800;color:${col}">Balance due</td><td style="text-align:right;font-weight:800;color:${col}">${money(x.total - paid)}</td></tr>` : ''}</table>
    <div style="margin-top:20px;font-size:13px">${esc(t.memo || '')}</div><div style="margin-top:10px;font-size:13px;color:#555">${esc(c.invoiceMsg || '')}</div>${c.payInfo ? `<div style="margin-top:10px;font-size:12px;color:#555;white-space:pre-line"><b>How to pay</b><br>${esc(c.payInfo)}</div>` : ''}
    <div style="margin-top:24px;font-size:10px;color:#999;text-align:center">Practice document created with StudyQB — not a real tax invoice.</div></div>`;
}
function printHtml(html, title) {
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print');
  w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title></head><body style="padding:24px">${html}<script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close();
}
const printDoc = t => printHtml(docPrintHtml(t), `${TITLES[t.type]} ${t.no || ''}`);

function statementForm(customerId) {
  openModal(`${modalHead('Create statement')}<div class="m-body"><div class="form-grid">
    <div><label>Customer</label><select id="stC">${listOptions(S.customers, customerId)}</select></div><div><label>Start date</label><input type="date" id="stFrom" value="${addDays(today(), -90)}"></div><div><label>End date</label><input type="date" id="stTo" value="${today()}"></div></div>
    <div id="stPrev"></div></div><div class="m-foot"><button class="btn" data-act="close">Close</button><button class="btn primary" id="stPrint">Print statement</button></div>`);
  const build = () => {
    const cid = $('#stC').value, from = $('#stFrom').value, to = $('#stTo').value; if (!cid) return '<div class="muted">Choose a customer.</div>';
    const eff = t => t.type === 'invoice' ? txnAmount(t) : t.type === 'payment' ? -t.amount : t.type === 'creditnote' ? -txnAmount(t) : 0;
    const all = S.txns.filter(t => t.partyId === cid && ['invoice', 'payment', 'creditnote'].includes(t.type)).sort((a, b) => a.date.localeCompare(b.date));
    let bal = sum(all.filter(t => t.date < from), eff);
    const rows = all.filter(t => t.date >= from && t.date <= to).map(t => { bal += eff(t); return `<tr><td>${fmtDate(t.date)}</td><td>${LABEL[t.type]} ${esc(t.no || '')}</td><td style="text-align:right">${eff(t) > 0 ? money(eff(t)) : ''}</td><td style="text-align:right">${eff(t) < 0 ? money(-eff(t)) : ''}</td><td style="text-align:right">${money(bal)}</td></tr>`; }).join('');
    const c = party(cid);
    return `<div style="font-family:system-ui;max-width:760px;margin:auto"><h2 style="color:${S.company.invoiceColor}">${esc(S.company.name)} — Statement</h2><p>${esc(c.name)}<br>${fmtDate(from)} to ${fmtDate(to)}</p>
      <table style="width:100%;border-collapse:collapse" border="0"><tr><th style="text-align:left">Date</th><th style="text-align:left">Activity</th><th style="text-align:right">Amount</th><th style="text-align:right">Received</th><th style="text-align:right">Balance</th></tr>
      <tr><td></td><td>Balance forward</td><td></td><td></td><td style="text-align:right">${money(sum(all.filter(t => t.date < from), eff))}</td></tr>${rows}</table><h3 style="text-align:right">Amount due: ${money(bal)}</h3></div>`;
  };
  const upd = () => $('#stPrev').innerHTML = build();
  $('#modal').onchange = upd; upd();
  $('#stPrint').onclick = () => printHtml(build(), 'Statement');
}
