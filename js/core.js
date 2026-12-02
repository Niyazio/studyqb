/* StudyQB core: helpers, data model, companies, double-entry engine. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return iso(x); };
const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
const round = n => Math.round((+n || 0) * 100) / 100;
const sum = (arr, f = x => x) => round(arr.reduce((s, x) => s + (+f(x) || 0), 0));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let CUR = '$';
const money = n => (n < -0.004 ? '-' : '') + CUR + Math.abs(round(n)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '';

/* ---------- Account types ---------- */
const TYPES = {
  'Bank':                    { group: 'Asset',     normal: 'D', sub: 'Bank' },
  'Accounts Receivable':     { group: 'Asset',     normal: 'D', sub: 'Accounts Receivable' },
  'Other Current Asset':     { group: 'Asset',     normal: 'D', sub: 'Other Current Assets' },
  'Fixed Asset':             { group: 'Asset',     normal: 'D', sub: 'Fixed Assets' },
  'Accounts Payable':        { group: 'Liability', normal: 'C', sub: 'Accounts Payable' },
  'Credit Card':             { group: 'Liability', normal: 'C', sub: 'Credit Card' },
  'Other Current Liability': { group: 'Liability', normal: 'C', sub: 'Other Current Liabilities' },
  'Long Term Liability':     { group: 'Liability', normal: 'C', sub: 'Long-Term Liabilities' },
  'Equity':                  { group: 'Equity',    normal: 'C', sub: 'Equity' },
  'Income':                  { group: 'Income',    normal: 'C', sub: 'Income' },
  'Other Income':            { group: 'Income',    normal: 'C', sub: 'Other Income' },
  'Cost of Goods Sold':      { group: 'Expense',   normal: 'D', sub: 'Cost of Sales' },
  'Expense':                 { group: 'Expense',   normal: 'D', sub: 'Expenses' },
  'Other Expense':           { group: 'Expense',   normal: 'D', sub: 'Other Expenses' },
};

/* System accounts used by the engine (cannot be deleted). */
const SYS = { ar: 'a1100', undep: 'a1050', inv: 'a1200', ap: 'a2000', gst: 'a2200', payg: 'a2300', superp: 'a2310', obe: 'a3950', re: 'a3900', cogs: 'a5000', wages: 'a6400', superx: 'a6410', uncatExp: 'a6900', uncatInc: 'a4950' };

const LABEL = {
  invoice: 'Invoice', payment: 'Payment', estimate: 'Quote', salesreceipt: 'Sales Receipt', creditnote: 'Credit Note',
  expense: 'Expense', cheque: 'Cheque', bill: 'Bill', paybill: 'Bill Payment', purchaseorder: 'Purchase Order', itemreceipt: 'Item Receipt', suppliercredit: 'Supplier Credit',
  payrun: 'Pay Run', deposit: 'Deposit', transfer: 'Transfer', journal: 'Journal Entry',
};
const NONPOSTING = new Set(['estimate', 'purchaseorder']);
const CUST_TYPES = ['invoice', 'payment', 'estimate', 'salesreceipt', 'creditnote'];
const SUPP_TYPES = ['bill', 'paybill', 'purchaseorder', 'itemreceipt', 'suppliercredit'];
const SALES_ITEM_TYPES = ['invoice', 'estimate', 'salesreceipt', 'creditnote'];
const PURCH_ITEM_TYPES = ['expense', 'cheque', 'bill', 'purchaseorder', 'itemreceipt', 'suppliercredit'];

/* ---------- Companies (several practice companies per browser) ---------- */
let LSP = 'studyqb.'; // per-user prefix when signed in, so students sharing a computer keep separate data
const LS = { get list() { return LSP + 'companies'; }, get cur() { return LSP + 'current'; }, co: id => LSP + 'co.' + id };
function setUserScope(userId) { LSP = userId ? 'studyqb.u_' + userId + '.' : 'studyqb.'; }
let S, COID;
const companies = () => { try { return JSON.parse(localStorage.getItem(LS.list)) || []; } catch { return []; } };
const setCompanies = l => localStorage.setItem(LS.list, JSON.stringify(l));
function save() {
  localStorage.setItem(LS.co(COID), JSON.stringify(S));
  setCompanies(companies().map(c => c.id === COID ? { ...c, name: S.company.name } : c));
}
function openCompany(id) {
  COID = id; localStorage.setItem(LS.cur, id);
  S = JSON.parse(localStorage.getItem(LS.co(id)));
  normalise(); CUR = S.company.currency || '$';
  const n = processRecurring(); rebuildAll(); save();
  return n;
}
function createCompany(sample, name) {
  const id = uid();
  const data = sample ? sampleData() : blankData(name || 'My Company');
  localStorage.setItem(LS.co(id), JSON.stringify(data));
  setCompanies([...companies(), { id, name: data.company.name }]);
  return openCompany(id);
}
function deleteCompany(id) {
  localStorage.removeItem(LS.co(id));
  setCompanies(companies().filter(c => c.id !== id));
}
function normalise() {
  for (const k of ['customers', 'suppliers', 'employees', 'products', 'txns', 'bankFeed', 'rules', 'recurring', 'audit', 'reconciliations', 'bookmarks', 'users', 'tasks']) S[k] ??= [];
  S.cleared ??= {}; S.nextNo ??= {};
  S.company = { currency: '$', taxName: 'GST', taxRate: 10, fyStart: 7, terms: 30, invoiceColor: '#5b4ef0', invoiceMsg: 'Thank you for your business.', user: 'Student', ...S.company };
  if (!S.users.length) S.users.push({ id: 'u1', name: S.company.user, email: '', role: 'Primary admin' });
}

/* ---------- Seed data ---------- */
function baseAccounts() {
  const A = (code, name, type, desc = '') => ({ id: 'a' + code, code, name, type, desc });
  return [
    A(1000, 'Business Cheque Account', 'Bank'), A(1010, 'Business Savings', 'Bank'),
    A(1050, 'Undeposited Funds', 'Other Current Asset', 'Payments received but not yet banked'),
    A(1100, 'Accounts Receivable (A/R)', 'Accounts Receivable'), A(1200, 'Inventory Asset', 'Other Current Asset'),
    A(1300, 'Prepaid Expenses', 'Other Current Asset'), A(1500, 'Equipment', 'Fixed Asset'), A(1510, 'Accumulated Depreciation', 'Fixed Asset'),
    A(2000, 'Accounts Payable (A/P)', 'Accounts Payable'), A(2100, 'Business Credit Card', 'Credit Card'),
    A(2200, 'GST Payable', 'Other Current Liability', 'Tax collected on sales minus tax paid on purchases'),
    A(2300, 'PAYG Withholding Payable', 'Other Current Liability', 'Tax withheld from employee wages'),
    A(2310, 'Superannuation Payable', 'Other Current Liability', 'Employer retirement contributions owed'),
    A(2500, 'Bank Loan', 'Long Term Liability'),
    A(3000, "Owner's Capital", 'Equity'), A(3100, "Owner's Drawings", 'Equity'), A(3900, 'Retained Earnings', 'Equity'), A(3950, 'Opening Balance Equity', 'Equity'),
    A(4000, 'Service Revenue', 'Income'), A(4100, 'Sales of Product Income', 'Income'), A(4900, 'Interest Income', 'Other Income'), A(4950, 'Uncategorised Income', 'Other Income'),
    A(5000, 'Cost of Goods Sold', 'Cost of Goods Sold'),
    A(6000, 'Rent Expense', 'Expense'), A(6100, 'Utilities', 'Expense'), A(6200, 'Office Supplies', 'Expense'), A(6300, 'Advertising & Marketing', 'Expense'),
    A(6400, 'Wages & Salaries', 'Expense'), A(6410, 'Superannuation Expense', 'Expense'), A(6500, 'Insurance', 'Expense'), A(6600, 'Depreciation Expense', 'Expense'),
    A(6700, 'Bank Fees', 'Expense'), A(6800, 'Motor Vehicle Expenses', 'Expense'), A(6850, 'Meals & Entertainment', 'Expense'), A(6900, 'Uncategorised Expense', 'Expense'),
    A(7000, 'Interest Expense', 'Other Expense'),
  ];
}
function blankData(name) {
  return { company: { name }, accounts: baseAccounts(), customers: [], suppliers: [], employees: [], products: [], txns: [], bankFeed: [], rules: [], recurring: [], audit: [], reconciliations: [], bookmarks: [], users: [], cleared: {}, nextNo: {} };
}
function sampleData() {
  const prev = S;
  S = blankData('Sunrise Landscaping (Practice)'); normalise();
  S.company.address = '12 Garden St, Springfield'; S.company.email = 'office@sunrise.example';
  S.customers = [
    { id: 'c1', name: 'Greenleaf Café', company: 'Greenleaf Café Pty Ltd', email: 'hello@greenleaf.example', phone: '555 0101', address: '5 Market Lane', terms: 30 },
    { id: 'c2', name: 'Nova Fitness Studio', company: '', email: 'admin@nova.example', phone: '555 0102', address: '88 Park Rd', terms: 14 },
    { id: 'c3', name: 'Riverside Dental', company: '', email: 'office@riverside.example', phone: '555 0103', address: '2 River St', terms: 30 },
    { id: 'c4', name: 'Angel Martin', company: '', email: 'angel@example.com', phone: '555 0104', address: '', terms: 7 },
  ];
  S.suppliers = [
    { id: 's1', name: 'City Property Mgmt', email: 'rent@cityprop.example', phone: '555 0201', terms: 0 },
    { id: 's2', name: 'PowerGrid Energy', email: 'billing@powergrid.example', phone: '555 0202', terms: 14 },
    { id: 's3', name: 'GardenPro Wholesale', email: 'orders@gardenpro.example', phone: '555 0203', terms: 30 },
    { id: 's4', name: 'FuelStop', email: '', phone: '', terms: 0 },
  ];
  S.employees = [
    { id: 'e1', name: 'John Carter', email: 'john@example.com', rate: 32, hours: 38, taxRate: 18, superRate: 11 },
    { id: 'e2', name: 'Maria Lopez', email: 'maria@example.com', rate: 28, hours: 20, taxRate: 12, superRate: 11 },
  ];
  S.products = [
    { id: 'p1', type: 'Service', name: 'Garden maintenance (hour)', sku: 'SRV-01', desc: 'Lawn mowing, weeding and pruning', price: 65, incomeId: 'a4000', cost: 0, expenseId: '', tax: true },
    { id: 'p2', type: 'Service', name: 'Landscape design', sku: 'SRV-02', desc: 'Design consultation and plan', price: 950, incomeId: 'a4000', cost: 0, expenseId: '', tax: true },
    { id: 'p3', type: 'Inventory', name: 'Premium mulch (bag)', sku: 'INV-01', desc: '40L bag of premium mulch', price: 18, incomeId: 'a4100', cost: 9, expenseId: SYS.cogs, qty0: 0, tax: true },
    { id: 'p4', type: 'Inventory', name: 'Native shrub (pot)', sku: 'INV-02', desc: 'Native shrub, 200mm pot', price: 32, incomeId: 'a4100', cost: 14, expenseId: SYS.cogs, qty0: 0, tax: true },
  ];
  const d = n => addDays(today(), -n);
  const add = t => { t.id = uid(); t.created = new Date().toISOString(); S.txns.push(t); t.lines = buildLines(t); return t; };
  add({ type: 'deposit', date: d(120), no: '', memo: 'Owner investment to start the business', bankId: 'a1000', payments: [], items: [{ accountId: 'a3000', desc: 'Initial capital', amount: 30000 }] });
  add({ type: 'journal', date: d(118), no: '1', memo: 'Bought ute & equipment with bank loan', jlines: [{ accountId: 'a1500', debit: 18000, credit: 0, desc: 'Vehicle and mowers' }, { accountId: 'a2500', debit: 0, credit: 18000, desc: 'Loan drawdown' }] });
  add({ type: 'bill', no: 'GP-1001', date: d(100), dueDate: d(70), partyId: 's3', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p3', accountId: SYS.inv, desc: 'Premium mulch (bag)', qty: 200, amount: 1800, tax: true }, { productId: 'p4', accountId: SYS.inv, desc: 'Native shrub (pot)', qty: 80, amount: 1120, tax: true }] });
  const b0 = S.txns[S.txns.length - 1];
  add({ type: 'paybill', date: d(72), partyId: 's3', bankId: 'a1000', amount: 3212, applied: [{ docId: b0.id, amount: 3212 }] });
  const i1 = add({ type: 'invoice', no: '1001', date: d(65), dueDate: d(35), partyId: 'c1', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p2', desc: 'Landscape design', qty: 1, rate: 950, accountId: 'a4000', tax: true }, { productId: 'p1', desc: 'Garden maintenance (hour)', qty: 16, rate: 65, accountId: 'a4000', tax: true }, { productId: 'p4', desc: 'Native shrub (pot)', qty: 30, rate: 32, accountId: 'a4100', tax: true }] });
  const p1 = add({ type: 'payment', date: d(40), partyId: 'c1', bankId: SYS.undep, amount: invTotals(i1).total, applied: [{ docId: i1.id, amount: invTotals(i1).total }], memo: 'EFT' });
  const i2 = add({ type: 'invoice', no: '1002', date: d(45), dueDate: d(31), partyId: 'c2', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p1', desc: 'Garden maintenance (hour)', qty: 24, rate: 65, accountId: 'a4000', tax: true }, { productId: 'p3', desc: 'Premium mulch (bag)', qty: 40, rate: 18, accountId: 'a4100', tax: true }] });
  const p2 = add({ type: 'payment', date: d(20), partyId: 'c2', bankId: SYS.undep, amount: 1000, applied: [{ docId: i2.id, amount: 1000 }], memo: 'Part payment' });
  add({ type: 'deposit', date: d(38), bankId: 'a1000', payments: [p1.id], items: [], memo: 'Banked customer payment' });
  add({ type: 'salesreceipt', no: '1001', date: d(25), partyId: 'c4', bankId: SYS.undep, method: 'Card', taxMode: 'incl', taxRate: 10, items: [{ productId: 'p1', desc: 'Garden maintenance (hour)', qty: 3, rate: 65, accountId: 'a4000', tax: true }, { productId: 'p3', desc: 'Premium mulch (bag)', qty: 5, rate: 18, accountId: 'a4100', tax: true }] });
  add({ type: 'invoice', no: '1003', date: d(12), dueDate: addDays(today(), 18), partyId: 'c3', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p1', desc: 'Garden maintenance (hour)', qty: 12, rate: 65, accountId: 'a4000', tax: true }] });
  add({ type: 'invoice', no: '1004', date: d(50), dueDate: d(20), partyId: 'c4', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p1', desc: 'Hedge trimming', qty: 4, rate: 65, accountId: 'a4000', tax: true }] });
  add({ type: 'estimate', no: '1001', date: d(5), dueDate: addDays(today(), 25), partyId: 'c3', status: 'Pending', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p2', desc: 'Courtyard redesign', qty: 1, rate: 950, accountId: 'a4000', tax: true }, { productId: 'p4', desc: 'Native shrub (pot)', qty: 20, rate: 32, accountId: 'a4100', tax: true }] });
  const r1 = add({ type: 'bill', no: 'R-01', date: d(60), dueDate: d(60), partyId: 's1', taxMode: 'excl', taxRate: 10, items: [{ accountId: 'a6000', desc: 'Workshop rent', amount: 1500, tax: true }] });
  add({ type: 'paybill', date: d(59), partyId: 's1', bankId: 'a1000', amount: 1650, applied: [{ docId: r1.id, amount: 1650 }] });
  const r2 = add({ type: 'bill', no: 'R-02', date: d(30), dueDate: d(30), partyId: 's1', taxMode: 'excl', taxRate: 10, items: [{ accountId: 'a6000', desc: 'Workshop rent', amount: 1500, tax: true }] });
  add({ type: 'paybill', date: d(29), partyId: 's1', bankId: 'a1000', amount: 1650, applied: [{ docId: r2.id, amount: 1650 }] });
  add({ type: 'bill', no: 'PG-4471', date: d(10), dueDate: addDays(today(), 4), partyId: 's2', taxMode: 'excl', taxRate: 10, items: [{ accountId: 'a6100', desc: 'Electricity', amount: 310, tax: true }] });
  add({ type: 'expense', no: '', date: d(18), partyId: 's4', bankId: 'a2100', method: 'Credit card', taxMode: 'incl', taxRate: 10, memo: 'Fuel for ute', items: [{ accountId: 'a6800', desc: 'Fuel', amount: 132, tax: true }] });
  add({ type: 'expense', no: '', date: d(15), partyId: '', bankId: 'a1000', method: 'Direct debit', taxMode: 'incl', taxRate: 10, memo: 'Social media ads', items: [{ accountId: 'a6300', desc: 'Online ads', amount: 440, tax: true }] });
  add({ type: 'purchaseorder', no: '1001', date: d(3), partyId: 's3', status: 'Open', taxMode: 'excl', taxRate: 10, items: [{ productId: 'p3', accountId: SYS.inv, desc: 'Premium mulch (bag)', qty: 100, amount: 900, tax: true }] });
  add({ type: 'payrun', date: d(14), no: '1', bankId: 'a1000', memo: 'Fortnightly pay run', items: [{ employeeId: 'e1', hours: 76, rate: 32, taxRate: 18, superRate: 11 }, { employeeId: 'e2', hours: 40, rate: 28, taxRate: 12, superRate: 11 }] });
  add({ type: 'journal', date: d(1), no: '2', memo: 'Monthly depreciation (adjusting entry)', jlines: [{ accountId: 'a6600', debit: 300, credit: 0, desc: '' }, { accountId: 'a1510', debit: 0, credit: 300, desc: '' }] });
  S.nextNo = { invoice: 1005, estimate: 1002, salesreceipt: 1002, purchaseorder: 1002, journal: 3, payrun: 2, creditnote: 1001 };
  S.rules = [{ id: uid(), name: 'Fuel purchases', dir: 'out', contains: 'fuel', accountId: 'a6800', partyId: 's4', auto: false }, { id: uid(), name: 'Bank fees', dir: 'out', contains: 'fee', accountId: 'a6700', partyId: '', auto: false }];
  S.recurring = [{ id: uid(), name: 'Monthly workshop rent', type: 'bill', interval: 'Monthly', nextDate: addDays(today(), 3), auto: false, tpl: { type: 'bill', partyId: 's1', no: 'Rent', taxMode: 'excl', taxRate: 10, dueOffset: 0, items: [{ accountId: 'a6000', desc: 'Workshop rent', amount: 1500, tax: true }] } }];
  S.bankFeed = practiceFeed();
  S.audit = [{ when: new Date().toISOString(), user: 'System', action: 'Created', what: 'Sample company', amount: 0 }];
  const out = S; S = prev; return out;
}
/** A practice bank statement: some lines match recorded transactions, others must be added. */
function practiceFeed() {
  const d = n => addDays(today(), -n);
  const f = (days, desc, amount, acc = 'a1000') => ({ id: uid(), accountId: acc, date: d(days), desc, amount, status: 'review' });
  return [
    f(38, 'DEPOSIT - BRANCH 044', 3245), f(59, 'DD CITY PROPERTY MGMT RENT', -1650), f(29, 'DD CITY PROPERTY MGMT RENT', -1650),
    f(14, 'PAYROLL BATCH', -2979.84), f(16, 'MONTHLY ACCOUNT FEE', -12), f(9, 'FUELSTOP 2231 SPRINGFIELD', -95.7),
    f(7, 'EFT ANGEL MARTIN INV1004', 286), f(6, 'OFFICEWORLD STATIONERY', -48.5), f(4, 'INTEREST PAID', 3.15),
    f(18, 'FUELSTOP 2231 SPRINGFIELD', -132, 'a2100'), f(8, 'CAFE LUNCH CLIENT MTG', -64.9, 'a2100'),
  ];
}

/* ---------- Lookups ---------- */
const acct = id => S.accounts.find(a => a.id === id);
const acctName = id => { const a = acct(id); return a ? a.name : '(deleted account)'; };
const acctLabel = id => { const a = acct(id); return a ? `${a.code} ${a.name}` : '(deleted account)'; };
const party = id => S.customers.find(c => c.id === id) || S.suppliers.find(v => v.id === id) || S.employees.find(e => e.id === id);
const partyName = id => party(id)?.name || '';
const product = id => S.products.find(p => p.id === id);
const isBankish = a => a.type === 'Bank' || a.type === 'Credit Card';
const isIncome = a => TYPES[a.type].group === 'Income';
const isCategory = a => !isBankish(a) && a.type !== 'Accounts Receivable' && a.type !== 'Accounts Payable';
const isSysAcct = id => Object.values(SYS).includes(id);

/* ---------- Engine ---------- */
const itemAmt = i => ('rate' in i) ? round((+i.qty || 0) * (+i.rate || 0)) : round(i.amount);
/** Tax per line. Modes: excl = tax added on top, incl = amounts include tax, none = out of scope. */
function invTotals(t) {
  const r = (t.taxRate ?? S.company.taxRate) / 100;
  let subtotal = 0, tax = 0; const nets = [];
  for (const i of t.items || []) {
    const a = itemAmt(i); let n = a, x = 0;
    if (t.taxMode !== 'none' && i.tax) {
      if (t.taxMode === 'incl') { x = round(a * r / (1 + r)); n = round(a - x); } else x = round(a * r);
    }
    nets.push(n); subtotal += n; tax += x;
  }
  return { nets, subtotal: round(subtotal), tax: round(tax), total: round(subtotal + tax) };
}
function payCalc(t) {
  const rows = (t.items || []).map(i => {
    const gross = round((+i.hours || 0) * (+i.rate || 0)), tax = round(gross * (+i.taxRate || 0) / 100), sup = round(gross * (+i.superRate || 0) / 100);
    return { ...i, gross, tax, sup, net: round(gross - tax) };
  });
  return { rows, gross: sum(rows, r => r.gross), tax: sum(rows, r => r.tax), sup: sum(rows, r => r.sup), net: sum(rows, r => r.net) };
}
const undepositedItems = (exceptDeposit) => S.txns.filter(t => ['payment', 'salesreceipt'].includes(t.type) && t.bankId === SYS.undep && !S.txns.some(d => d.type === 'deposit' && d.id !== exceptDeposit && (d.payments || []).includes(t.id)));

function buildLines(t) {
  const L = [];
  const dr = (accountId, amt, desc = '') => { amt = round(amt); if (amt > 0) L.push({ accountId, debit: amt, credit: 0, desc }); else if (amt < 0) L.push({ accountId, debit: 0, credit: -amt, desc }); };
  const cr = (accountId, amt, desc = '') => dr(accountId, -amt, desc);
  const cogs = sign => (t.items || []).forEach(i => { const p = product(i.productId); if (p?.type === 'Inventory') { const c = round((+i.qty || 0) * (+p.cost || 0)); dr(SYS.cogs, sign * c, 'Cost of ' + p.name); cr(SYS.inv, sign * c, p.name); } });
  switch (t.type) {
    case 'invoice': case 'salesreceipt': case 'creditnote': {
      const s = t.type === 'creditnote' ? -1 : 1, x = invTotals(t);
      dr(t.type === 'salesreceipt' ? t.bankId : SYS.ar, s * x.total, t.type === 'salesreceipt' ? 'Received at time of sale' : 'Amount owed by customer');
      t.items.forEach((i, k) => cr(i.accountId, s * x.nets[k], i.desc));
      cr(SYS.gst, s * x.tax, S.company.taxName + ' on sales'); cogs(s); break;
    }
    case 'itemreceipt': if (t.status === 'Billed') break; // once billed, the bill carries the entry
    // falls through
    case 'expense': case 'cheque': case 'bill': case 'suppliercredit': {
      const s = t.type === 'suppliercredit' ? -1 : 1, x = invTotals(t);
      t.items.forEach((i, k) => dr(i.accountId, s * x.nets[k], i.desc));
      dr(SYS.gst, s * x.tax, S.company.taxName + ' on purchases');
      cr(['bill', 'suppliercredit', 'itemreceipt'].includes(t.type) ? SYS.ap : t.bankId, s * x.total, ['bill', 'itemreceipt'].includes(t.type) ? 'Amount owed to supplier' : 'Paid'); break;
    }
    case 'payment': dr(t.bankId, t.amount, 'Customer payment'); cr(SYS.ar, t.amount, 'Customer payment'); break;
    case 'paybill': dr(SYS.ap, t.amount, 'Bill payment'); cr(t.bankId, t.amount, 'Bill payment'); break;
    case 'deposit': {
      const pays = (t.payments || []).map(id => S.txns.find(x => x.id === id)).filter(Boolean);
      dr(t.bankId, sum(pays, p => txnAmount(p)) + sum(t.items || [], i => i.amount), 'Bank deposit');
      pays.forEach(p => cr(SYS.undep, txnAmount(p), 'From ' + partyName(p.partyId)));
      (t.items || []).forEach(i => cr(i.accountId, i.amount, i.desc)); break;
    }
    case 'transfer': dr(t.bankId, t.amount, 'Transfer in'); cr(t.fromId, t.amount, 'Transfer out'); break;
    case 'journal': t.jlines.forEach(l => { if (+l.debit) dr(l.accountId, +l.debit, l.desc); if (+l.credit) cr(l.accountId, +l.credit, l.desc); }); break;
    case 'payrun': {
      const p = payCalc(t);
      dr(SYS.wages, p.gross, 'Gross wages'); dr(SYS.superx, p.sup, 'Employer super');
      cr(t.bankId, p.net, 'Net pay'); cr(SYS.payg, p.tax, 'Tax withheld'); cr(SYS.superp, p.sup, 'Super owed'); break;
    }
  }
  return L;
}
function rebuildAll() { for (const t of S.txns) t.lines = buildLines(t); }

function txnAmount(t) {
  if ([...SALES_ITEM_TYPES, ...PURCH_ITEM_TYPES].includes(t.type)) return invTotals(t).total;
  if (['payment', 'paybill', 'transfer'].includes(t.type)) return round(t.amount);
  if (t.type === 'payrun') return payCalc(t).gross;
  return sum(t.lines || buildLines(t), l => l.debit);
}
function appliedTo(docId) { return sum(S.txns.flatMap(t => (t.applied || []).filter(a => a.docId === docId)), a => a.amount); }
function openBalance(doc) { return round(txnAmount(doc) - appliedTo(doc.id)); }
function unappliedAmount(t) { return round(t.amount - sum(t.applied || [], a => a.amount)); }
function docStatus(doc) {
  if (doc.type === 'estimate') return doc.status || 'Pending';
  if (doc.type === 'purchaseorder') return doc.status || 'Open';
  if (doc.type === 'itemreceipt') return doc.status || 'Open';
  if (doc.type === 'creditnote' || doc.type === 'suppliercredit') return openBalance(doc) > 0.004 ? 'Unapplied' : 'Closed';
  if (doc.type === 'payment' || doc.type === 'salesreceipt') return doc.bankId === SYS.undep ? (isDeposited(doc) ? 'Deposited' : 'Not deposited') : 'Deposited';
  if (!['invoice', 'bill'].includes(doc.type)) return '';
  const bal = openBalance(doc);
  if (bal <= 0.004) return 'Paid';
  if (doc.dueDate && doc.dueDate < today()) return 'Overdue';
  return bal < txnAmount(doc) - 0.004 ? 'Partially paid' : 'Open';
}
const isDeposited = p => S.txns.some(d => d.type === 'deposit' && (d.payments || []).includes(p.id));

/** Balance in the account's normal direction. */
function balance(accountId, { from = '0000-00-00', to = '9999-12-31' } = {}) {
  const a = acct(accountId); if (!a) return 0;
  let d = 0, c = 0;
  for (const t of S.txns) if (t.date >= from && t.date <= to) for (const l of t.lines) if (l.accountId === accountId) { d += l.debit; c += l.credit; }
  return round(TYPES[a.type].normal === 'D' ? d - c : c - d);
}
const groupTotal = (group, range) => sum(S.accounts.filter(a => TYPES[a.type].group === group), a => balance(a.id, range));
const netIncome = range => round(groupTotal('Income', range) - groupTotal('Expense', range));

function qtyOnHand(p, to = '9999-12-31') {
  let q = +p.qty0 || 0;
  for (const t of S.txns) if (t.date <= to && !NONPOSTING.has(t.type)) for (const i of t.items || []) if (i.productId === p.id) {
    if (['invoice', 'salesreceipt'].includes(t.type)) q -= +i.qty || 0;
    if (t.type === 'creditnote') q += +i.qty || 0;
    if (['bill', 'expense', 'cheque'].includes(t.type) || (t.type === 'itemreceipt' && t.status !== 'Billed')) q += +i.qty || 0;
    if (t.type === 'suppliercredit') q -= +i.qty || 0;
  }
  return round(q);
}

/* ---------- Numbering, audit, recurring ---------- */
const DEFAULT_NO = { invoice: 1001, estimate: 1001, salesreceipt: 1001, creditnote: 1001, purchaseorder: 1001, itemreceipt: 1001, journal: 1, payrun: 1, cheque: 1 };
const nextNo = type => type in DEFAULT_NO ? String(S.nextNo[type] ?? DEFAULT_NO[type]) : '';
function bumpNo(type, no) { if (!(type in DEFAULT_NO)) return; const n = parseInt(no, 10); const cur = S.nextNo[type] ?? DEFAULT_NO[type]; if (n >= cur) S.nextNo[type] = n + 1; }
function audit(action, t, extra = '') {
  S.audit.unshift({ when: new Date().toISOString(), user: S.company.user, action, what: t ? `${LABEL[t.type] || t.type} ${t.no ? '#' + t.no : ''} ${partyName(t.partyId)}`.trim() : extra, amount: t ? txnAmount(t) : 0, txnId: t?.id });
  S.audit = S.audit.slice(0, 1000);
}
function advance(date, interval) {
  const x = new Date(date + 'T00:00:00');
  if (interval === 'Daily') x.setDate(x.getDate() + 1);
  else if (interval === 'Weekly') x.setDate(x.getDate() + 7);
  else if (interval === 'Fortnightly') x.setDate(x.getDate() + 14);
  else if (interval === 'Yearly') x.setFullYear(x.getFullYear() + 1);
  else x.setMonth(x.getMonth() + 1);
  return iso(x);
}
function txnFromTemplate(r, date) {
  const t = structuredClone(r.tpl); t.id = uid(); t.date = date; t.created = new Date().toISOString(); t.recurringId = r.id;
  if (t.dueOffset != null && ['invoice', 'bill'].includes(t.type)) t.dueDate = addDays(date, t.dueOffset);
  delete t.dueOffset;
  if (t.type in DEFAULT_NO) { t.no = nextNo(t.type); bumpNo(t.type, t.no); }
  return t;
}
/** Create any automatic recurring transactions that have fallen due. */
function processRecurring() {
  let n = 0;
  for (const r of S.recurring) {
    if (!r.auto) continue;
    let guard = 0;
    while (r.nextDate <= today() && (!r.endDate || r.nextDate <= r.endDate) && guard++ < 60) {
      const t = txnFromTemplate(r, r.nextDate); S.txns.push(t); t.lines = buildLines(t); audit('Added (recurring)', t); n++;
      r.nextDate = advance(r.nextDate, r.interval);
    }
  }
  return n;
}
