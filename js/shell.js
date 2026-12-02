/* StudyQB shell: icon rail, apps/bookmarks panel, pinning, theme, customise. */

const APPS = [
  { k: 'accounting', n: 'Accounting', ic: 'a-accounting', items: [['banking', 'Bank transactions'], ['rules', 'Bank rules'], ['reconcile', 'Reconcile'], ['accounts', 'Chart of accounts'], ['journal', 'Journal entries'], ['recurring', 'Recurring transactions']] },
  { k: 'expenses', n: 'Expenses & bills', ic: 'a-expenses', items: [['expenses', 'Expenses'], ['bills', 'Bills'], ['suppliers', 'Suppliers'], ['report:apaging', 'A/P ageing']] },
  { k: 'sales', n: 'Sales & get paid', ic: 'a-sales', items: [['sales', 'All sales'], ['invoices', 'Invoices'], ['quotes', 'Quotes'], ['report:undep', 'Undeposited funds']] },
  { k: 'customers', n: 'Customers', ic: 'a-customers', items: [['customers', 'Customer list'], ['report:custbal', 'Customer balances'], ['report:araging', 'A/R ageing']] },
  { k: 'inventory', n: 'Inventory', ic: 'a-inventory', items: [['products', 'Products & services'], ['pos', 'Purchase orders'], ['receipts', 'Item receipts'], ['report:invval', 'Inventory valuation']] },
  { k: 'payroll', n: 'Payroll', ic: 'a-payroll', items: [['employees', 'Employees'], ['payruns', 'Pay runs'], ['report:payroll', 'Payroll summary']] },
  { k: 'tax', n: 'GST / Tax', ic: 'a-tax', items: [['taxes', 'Tax centre'], ['report:gst', 'GST detail']] },
  { k: 'insights', n: 'Cash flow', ic: 'a-insights', items: [['cashflow', 'Cash flow planner'], ['report:cf', 'Statement of cash flows']] },
  { k: 'learn', n: 'Learning centre', ic: 'a-learn', items: [['learn', 'Lessons & practice'], ['exam', 'Exam & certificate']] },
];
const WIDGETS = { invoices: 'Invoices funnel', banks: 'Bank accounts', pl: 'Profit & loss', expenses: 'Expenses', todo: 'To-do' };

/* UI preferences (per browser) */
let UI = (() => { try { return JSON.parse(localStorage.getItem('studyqb.ui')) || {}; } catch { return {}; } })();
UI = { pinned: ['accounting', 'expenses', 'sales'], panel: null, open: {}, widgets: Object.fromEntries(Object.keys(WIDGETS).map(k => [k, true])), privacy: false, ...UI };
const saveUI = () => localStorage.setItem('studyqb.ui', JSON.stringify(UI));

function setTheme(t) {
  document.documentElement.dataset.theme = t; localStorage.setItem('studyqb.theme', t);
  $('#themeBtn').innerHTML = `<svg class="i"><use href="#i-${t === 'dark' ? 'sun' : 'moon'}"/></svg>`;
  $('#themeBtn').title = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

const svg = (id, cls = '') => `<svg class="i ${cls}"><use href="#${id}"/></svg>`;
const appOf = (view, arg) => APPS.find(a => a.items.some(([k]) => k === view || (view === 'report' && k === 'report:' + arg) || (view === 'party' && k === 'customers')));
function linkTo(k) { return k.startsWith('report:') ? `data-act="report" data-arg="${k.slice(7)}"` : `data-act="go" data-arg="${k}"`; }

/* Bookmarks are {v, a, n} */
function normBookmarks() { S.bookmarks = (S.bookmarks || []).map(b => typeof b === 'string' ? { v: b, a: null, n: PAGE_NAMES[b] || b } : b).filter(b => b && b.v); }
function pageTitle(v, a) { return v === 'report' ? R_NAME[a] : v === 'party' ? partyName(a) : v === 'register' ? acctName(a) : PAGE_NAMES[v]; }
const isBookmarked = () => S.bookmarks.some(b => b.v === currentView && (b.a || null) === (viewArg || null));

function renderRail() {
  const active = currentView === 'dashboard' ? 'dashboard' : currentView === 'feed' ? 'feed' : ['reports', 'report'].includes(currentView) && !UI.panel ? 'reports' : null;
  const curApp = appOf(currentView, viewArg)?.k;
  const item = (act, ic, label, on, extra = '') => `<button class="r-item ${on ? 'active' : ''} ${extra}" data-rail="${act}" title="${label}"><span class="ic">${svg(ic)}</span>${label}</button>`;
  $('#rail').innerHTML =
    item('create', 'i-plus', 'Create', false, 'create') +
    item('bookmarks', 'i-bookmark', 'Bookmarks', UI.panel === 'bookmarks') +
    item('dashboard', 'i-home', 'Dashboard', active === 'dashboard' && !UI.panel) +
    (window.STUDYQB_AUTH?.user?.role === 'institute' ? item('institute', 'a-customers', 'Institute', currentView === 'institute') : '') +
    (window.STUDYQB_AUTH?.user?.role === 'student' ? item('exam', 'a-learn', 'Exam', currentView === 'exam') : '') +
    item('feed', 'i-feed', 'Feed', active === 'feed' && !UI.panel) +
    item('reports', 'i-chart', 'Reports', active === 'reports') +
    item('apps', 'i-apps', 'Apps', UI.panel === 'apps') +
    `<div class="r-sep"></div><div class="r-label">PINNED</div>` +
    UI.pinned.map(k => APPS.find(a => a.k === k)).filter(Boolean).map(a => `<button class="r-item r-app ${curApp === a.k ? 'active' : ''}" data-rail="app:${a.k}" title="${a.n}"><span class="ic">${svg(a.ic)}</span>${a.n.split(' ')[0]}</button>`).join('') +
    `<div class="r-bottom">${item('customise', 'i-sliders', 'Customise', false)}</div>`;
}
function renderPanel() {
  const p = $('#panel');
  document.body.classList.toggle('with-panel', !!UI.panel);
  if (!UI.panel) return p.classList.add('hidden');
  p.classList.remove('hidden');
  const close = `<button class="icon-btn" data-rail="closepanel" title="Collapse panel">${svg('i-collapse')}</button>`;
  if (UI.panel === 'bookmarks') {
    normBookmarks();
    p.innerHTML = `<div class="p-head"><h3>Bookmarks</h3>${close}</div>
      ${S.bookmarks.map((b, i) => `<a class="p-link" data-act="${b.v === 'report' ? 'report' : 'go'}" data-arg="${b.v === 'report' ? b.a : b.v}" ${b.v !== 'report' && b.a ? `data-id="${b.a}"` : ''}><span>${esc(b.n)}</span><button class="x" data-unbm="${i}" title="Remove">${svg('i-x', 'sm')}</button></a>`).join('') || '<div class="muted small" style="padding:8px 10px">No bookmarks yet. Open any page or report and bookmark it.</div>'}
      <a class="p-add" data-rail="bmcur">＋ Bookmark current page</a>`;
  } else {
    const cur = appOf(currentView, viewArg)?.k;
    p.innerHTML = `<div class="p-head"><h3>Apps</h3>${close}</div>` + APPS.map(a => {
      const open = UI.open[a.k] ?? (a.k === cur);
      return `<div class="p-group"><div class="p-g" data-toggle="${a.k}"><span class="gi">${svg(a.ic)}</span><span class="nm">${a.n}</span>
        <button class="pin ${UI.pinned.includes(a.k) ? 'on' : ''}" data-pin="${a.k}" title="${UI.pinned.includes(a.k) ? 'Unpin from' : 'Pin to'} sidebar">${svg('i-pin', 'sm')}</button>${svg(open ? 'i-chev' : 'i-chev-r', 'sm')}</div>
        ${open ? `<div class="p-sub">${a.items.map(([k, n]) => { const on = k === currentView || (k === 'report:' + viewArg && currentView === 'report'); return `<a ${linkTo(k)} class="${on ? 'active' : ''}">${n}</a>`; }).join('')}</div>` : ''}</div>`;
    }).join('');
  }
}
function renderShell() {
  normBookmarks(); renderRail(); renderPanel();
  const bm = $('#bookmarkBtn'), on = isBookmarked(); bm.classList.toggle('on', on); bm.title = on ? 'Remove bookmark' : 'Bookmark this page';
  document.body.classList.toggle('privacy', !!UI.privacy);
}
// keep old name used elsewhere
function renderNav() { renderShell(); }

function toggleBookmark() {
  normBookmarks();
  const i = S.bookmarks.findIndex(b => b.v === currentView && (b.a || null) === (viewArg || null));
  if (i >= 0) S.bookmarks.splice(i, 1);
  else { const n = pageTitle(currentView, viewArg); if (!n) return toast('This page cannot be bookmarked'); S.bookmarks.push({ v: currentView, a: viewArg || null, n }); toast('Bookmarked: ' + n); }
  save(); renderShell();
}

function customiseForm() {
  const th = localStorage.getItem('studyqb.theme') || 'light';
  openModal(`${modalHead('Customise StudyQB')}<div class="m-body">
    <h3>Appearance</h3><div class="btn-group" style="margin-bottom:18px"><button class="btn ${th === 'light' ? 'primary' : ''}" data-theme-set="light">${svg('i-sun', 'sm')} Light</button><button class="btn ${th === 'dark' ? 'primary' : ''}" data-theme-set="dark">${svg('i-moon', 'sm')} Dark</button></div>
    <h3>Pinned apps in the sidebar</h3><div class="form-grid">${APPS.map(a => `<label class="switch"><input type="checkbox" data-cpin="${a.k}" ${UI.pinned.includes(a.k) ? 'checked' : ''}> ${a.n}</label>`).join('')}</div>
    <h3>Dashboard widgets</h3><div class="form-grid">${Object.entries(WIDGETS).map(([k, n]) => `<label class="switch"><input type="checkbox" data-cw="${k}" ${UI.widgets[k] !== false ? 'checked' : ''}> ${n}</label>`).join('')}</div>
    <h3>Learning</h3><label class="switch"><input type="checkbox" id="cBehind" ${S.company.hideBehind ? '' : 'checked'}> Open “Behind the scenes” journal preview on forms by default</label></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="cSave">Save</button></div>`, 'narrow');
  $$('[data-theme-set]').forEach(b => b.onclick = () => { setTheme(b.dataset.themeSet); $$('[data-theme-set]').forEach(x => x.classList.toggle('primary', x === b)); });
  $('#cSave').onclick = () => {
    UI.pinned = APPS.map(a => a.k).filter(k => $(`[data-cpin="${k}"]`).checked);
    Object.keys(WIDGETS).forEach(k => UI.widgets[k] = $(`[data-cw="${k}"]`).checked);
    S.company.hideBehind = !$('#cBehind').checked; save(); saveUI(); closeModal(); renderShell(); refresh(); toast('Preferences saved');
  };
}

/* Rail & panel events */
document.addEventListener('click', e => {
  const unbm = e.target.closest('[data-unbm]');
  if (unbm) { e.preventDefault(); e.stopPropagation(); S.bookmarks.splice(+unbm.dataset.unbm, 1); save(); return renderShell(); }
  const pin = e.target.closest('[data-pin]');
  if (pin) { e.stopPropagation(); const k = pin.dataset.pin; UI.pinned = UI.pinned.includes(k) ? UI.pinned.filter(x => x !== k) : [...UI.pinned, k]; saveUI(); return renderShell(); }
  const tg = e.target.closest('[data-toggle]');
  if (tg) { const k = tg.dataset.toggle, cur = appOf(currentView, viewArg)?.k; UI.open[k] = !(UI.open[k] ?? (k === cur)); saveUI(); return renderPanel(); }
  const r = e.target.closest('[data-rail]'); if (!r) return;
  e.stopPropagation();
  const a = r.dataset.rail;
  if (a === 'create') return showMenu('createMenu', r, menuCols(CREATE_MENU, 'data-cmenu'), 'side');
  if (a === 'bookmarks' || a === 'apps') { UI.panel = UI.panel === a ? null : a; saveUI(); return renderShell(); }
  if (a === 'closepanel') { UI.panel = null; saveUI(); return renderShell(); }
  if (a === 'bmcur') return toggleBookmark();
  if (a === 'customise') return customiseForm();
  if (a.startsWith('app:')) { const k = a.slice(4); UI.panel = 'apps'; UI.open = { [k]: true }; saveUI(); const first = APPS.find(x => x.k === k).items[0][0]; return first.startsWith('report:') ? go('report', first.slice(7)) : go(first); }
  if (a === 'dashboard' || a === 'feed' || a === 'reports' || a === 'institute' || a === 'exam') { if (window.innerWidth < 900) UI.panel = null; LISTF = { q: '', status: '', range: 'All dates' }; go(a); }
}, true);
