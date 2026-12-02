/* StudyQB Admin panel — users & access, institutes, plan requests, plans & pricing, payments, settings, activity.
   Roles: admin (everything), instructor (read-only). Institute accounts use the Institute panel inside the StudyQB app. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => d ? new Date(d.length > 10 ? d : d + 'T00:00:00').toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const CFG = window.STUDYQB_CONFIG || {};
const BASE = (CFG.server || (location.protocol.startsWith('http') ? location.origin : '')).replace(/\/+$/, '');
let TOKEN = localStorage.getItem('studyqb.admin.token') || localStorage.getItem('studyqb.token') || ''; // reuse the app sign-in on the same site
let ME = null, CONF = {}, CUR_CODE = 'INR', VIEW = 'dash', CACHE = {};
const CUR = () => ({ INR: '₹', USD: '$', AUD: 'A$', GBP: '£', EUR: '€', AED: 'AED ', SGD: 'S$', CAD: 'C$', NZD: 'NZ$' }[CUR_CODE] ?? CUR_CODE + ' ');
const money = n => CUR() + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dur = d => !d ? 'Lifetime' : d % 30 === 0 ? (d === 30 ? '1 month' : d / 30 + ' months') : d + ' days';
const isAdmin = () => ME.role === 'admin', isMgr = () => false;
const canEdit = () => isAdmin();
const ro = () => isAdmin() ? '' : 'disabled title="Only the admin can change this"';

async function api(path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); }
  if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ')');
  return j;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 3000); }
function openModal(html, size = 'narrow') { const m = $('#modal'); m.className = 'modal ' + size; m.innerHTML = html; $('#modalBg').classList.remove('hidden'); setTimeout(() => m.querySelector('input:not([type=checkbox]),select')?.focus(), 30); }
function closeModal() { $('#modalBg').classList.add('hidden'); }
document.addEventListener('keydown', e => e.key === 'Escape' && closeModal());
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
const head = t => `<div class="m-head"><h2>${t}</h2><button class="icon-btn" data-close>✕</button></div>`;
const pill = (t, cls = '') => `<span class="pill ${cls}">${t}</span>`;
function accessPill(a, role) {
  if (role && !['student', 'institute'].includes(role)) return pill('Staff', 'Paid');
  if (a.reason === 'suspended' || a.reason === 'institute-suspended') return pill('Suspended', 'Overdue');
  if (a.ok) return a.until ? (a.daysLeft <= 7 ? pill(`${a.daysLeft + 1} day(s) left`, 'Open') : pill('Active', 'Paid')) : pill('Lifetime', 'Paid');
  return /expired/.test(a.reason) ? pill('Expired', 'Overdue') : pill('No plan', 'Open');
}
const ROLE_LABEL = { admin: 'Admin', instructor: 'Instructor', institute: 'Institute account', student: 'Student' };

/* ---------------- Auth screens ---------------- */
function authScreen(html) { $('#root').innerHTML = `<div class="auth-wrap"><div class="auth-card"><img src="../assets/logo.svg" class="logo-light" alt="StudyQB"><img src="../assets/logo-dark.svg" class="logo-dark" alt="StudyQB">${html}</div></div>`; }
async function boot() {
  if (!BASE) return authScreen(`<h2>Server not configured</h2><p class="muted">Open the admin panel from your server address (for example <b>https://your-server/admin</b>) or set <code>server</code> in <code>config.js</code>.</p>`);
  try { CONF = await api('/api/config'); } catch { return authScreen(`<h2>Cannot reach the server</h2><p class="muted">Tried <b>${esc(BASE)}</b>. Check that the StudyQB server is running.</p><button class="btn primary" onclick="boot()">Try again</button>`); }
  if (CONF.needsSetup) return setupScreen();
  if (TOKEN) { try { ME = (await api('/api/me')).user; } catch { ME = null; } }
  if (!ME) return loginScreen();
  if (!['admin', 'instructor'].includes(ME.role)) { TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); return loginScreen(ME.role === 'institute' ? 'Institute accounts use the Institute panel inside StudyQB. Open StudyQB and sign in there.' : 'This is a student account. Only the admin and instructors can open the admin panel.'); }
  VIEW = isMgr() ? 'dash' : VIEW; shell();
}
function setupScreen() {
  authScreen(`<h2>Create the admin account</h2><p class="muted small">Use the designated admin email. This account manages students, institutes, plans and pricing.</p>
    <label>Organisation name (shown to students)</label><input id="suInst" value="${esc(CONF.institute || 'StudyQB')}"><label style="margin-top:10px">Your name</label><input id="suName">
    <label style="margin-top:10px">Admin email</label><input id="suEmail" type="email"><label style="margin-top:10px">Password (min 8 characters)</label><input id="suPw" type="password">
    <div class="err" id="err" style="margin:10px 0"></div><button class="btn primary" style="width:100%" id="suGo">Create admin account</button>`);
  $('#suGo').onclick = async () => { try { const r = await api('/api/setup', 'POST', { institute: $('#suInst').value, name: $('#suName').value, email: $('#suEmail').value, password: $('#suPw').value }); TOKEN = r.token; localStorage.setItem('studyqb.admin.token', TOKEN); boot(); } catch (e) { $('#err').textContent = e.message; } };
}
function loginScreen(msg = '') {
  authScreen(`<h2>Admin sign in</h2><p class="muted small">${esc(CONF.institute)}</p>
    <label>Email</label><input id="liEmail" type="email" autocomplete="username"><label style="margin-top:10px">Password</label><input id="liPw" type="password" autocomplete="current-password">
    <div class="err" id="err" style="margin:10px 0">${esc(msg)}</div><button class="btn primary" style="width:100%" id="liGo">Sign in</button>
    <p class="small muted" style="margin-top:16px"><a href="../">← Open StudyQB</a></p>`);
  const go = async () => { try { const r = await api('/api/login', 'POST', { email: $('#liEmail').value, password: $('#liPw').value }); TOKEN = r.token; localStorage.setItem('studyqb.admin.token', TOKEN); boot(); } catch (e) { $('#err').textContent = e.message; } };
  $('#liGo').onclick = go; $('#liPw').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}

/* ---------------- Shell ---------------- */
function navItems() {
  if (isMgr()) return [['dash', '📊', 'My institute'], ['users', '👥', 'Students'], ['account', '🔑', 'My account']];
  return [['dash', '📊', 'Overview'], ['users', '👥', 'Users & access'], ['institutes', '🏫', 'Institutes'], ['requests', '📨', 'Requests'], ['plans', '🏷️', 'Plans & pricing'], ['payments', '💳', 'Payments'], ['settings', '⚙️', 'Settings'], ['activity', '🕘', 'Activity log']];
}
async function shell() {
  $('#root').innerHTML = `<header class="topbar"><a class="brand" href="../" title="Open StudyQB"><img class="logo-light" src="../assets/logo.svg"><img class="logo-dark" src="../assets/logo-dark.svg"></a>
    <div style="font-weight:700;font-size:15px">${isMgr() ? 'Institute panel' : 'Admin panel'}</div>
    <div class="top-actions" style="margin-left:auto"><a class="btn sm" href="../">Open app</a><button class="icon-btn" id="thm" title="Light / dark">🌓</button><span class="small muted" style="margin:0 8px">${esc(ME.name)} · ${ROLE_LABEL[ME.role]}</span><button class="btn sm" id="logout">Sign out</button></div></header>
    <nav class="adm-nav">${navItems().map(([k, ic, n]) => `<a data-nav="${k}">${ic} <span>${n}</span>${k === 'requests' ? ' <span class="count" id="reqCount" style="background:var(--bad);color:#fff;border-radius:10px;padding:0 7px;font-size:11px;margin-left:auto"></span>' : ''}</a>`).join('')}</nav><main class="adm-main"><section class="view" id="view"></section></main>`;
  $$('[data-nav]').forEach(a => a.onclick = () => go(a.dataset.nav));
  $('#logout').onclick = async () => { try { await api('/api/logout', 'POST'); } catch { } TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); location.reload(); };
  $('#thm').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('studyqb.theme', t); };
  go(VIEW);
}
async function go(v) {
  if (!navItems().some(([k]) => k === v)) v = 'dash';
  VIEW = v; $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === v));
  $('#view').innerHTML = '<div class="muted">Loading…</div>';
  try { await VIEWS[v](); } catch (e) { $('#view').innerHTML = `<div class="err">${esc(e.message)}</div>`; if (!TOKEN) boot(); }
  if (!isMgr()) api('/api/admin/requests').then(rs => { const n = rs.filter(r => r.status === 'pending').length; const c = $('#reqCount'); if (c) { c.textContent = n || ''; c.style.display = n ? '' : 'none'; } }).catch(() => { });
}
async function loadLists() {
  const tasks = [api('/api/admin/users')];
  if (!isMgr()) tasks.push(api('/api/admin/plans'), api('/api/admin/institutes'));
  const [users, plans = [], institutes = []] = await Promise.all(tasks);
  Object.assign(CACHE, { users, plans, institutes });
}

/* ---------------- Views ---------------- */
const VIEWS = {};
VIEWS.dash = async () => {
  const s = await api('/api/admin/stats'); CUR_CODE = s.currency;
  await loadLists();
  const soon = CACHE.users.filter(u => u.role === 'student' && u.access.ok && u.access.until && u.access.daysLeft <= 7);
  const card = (l, v, sub = '', color = '') => `<div class="card stat"><div class="muted small">${l}</div><div class="big" style="${color}">${v}</div><div class="small muted">${sub}</div></div>`;
  if (isMgr()) {
    const i = s.myInstitute;
    $('#view').innerHTML = `<h1>${esc(i.name || 'My institute')}</h1><div class="row">${card('PLAN', esc(i.plan || 'No plan'), i.access?.ok ? (i.accessUntil ? 'Active until ' + fmtDate(i.accessUntil) : 'Lifetime') : 'Not active')}${card('STUDENT SEATS', `${i.seatsUsed} / ${i.seats || '∞'}`, 'Seats used')}${card('STUDENTS ACTIVE', s.active, `${s.activeToday} signed in today`, 'color:var(--good)')}</div>
      ${!i.access?.ok || (i.access.until && i.access.daysLeft <= 7) ? `<div class="hint" style="margin-top:16px">${!i.access?.ok ? "Your institute's plan is not active, so your students cannot sign in." : `Your plan ends on ${fmtDate(i.accessUntil)}.`} Open <a href="../">StudyQB</a> and sign in with this account to choose a renewal plan.</div>` : ''}
      <div class="card" style="margin-top:18px"><h2>Quick actions</h2><div class="btn-group"><button class="btn primary" data-add>＋ Add a student</button><button class="btn" data-go="users">View students</button></div></div>`;
    return bindCommon();
  }
  $('#view').innerHTML = `<h1>Overview</h1><div class="row">${card('STUDENTS', s.students, `${s.signups30} new in last 30 days`)}${card('ACTIVE ACCESS', s.active, `${s.expiringSoon} expiring within 7 days`, 'color:var(--good)')}${card('EXPIRED', s.expired, `${s.suspended} suspended`, 'color:var(--bad)')}${card('INSTITUTES', s.institutes, '')}${card('REVENUE THIS MONTH', money(s.revenueMonth), 'Total ' + money(s.revenueTotal))}</div>
    ${s.pendingRequests ? `<div class="hint" style="margin-top:16px">📨 <b>${s.pendingRequests} request(s)</b> waiting for review${s.pendingRemovals ? ` (${s.pendingRemovals} student removal)` : ''}. <a data-go="requests">Review requests →</a></div>` : ''}
    <div class="row" style="margin-top:18px"><div class="card"><div class="card-h"><h2>Expiring soon</h2><a data-go="users">All users</a></div>
    <table><tr><th>Name</th><th>Email</th><th>Access until</th><th></th></tr>${soon.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${fmtDate(u.access.until)}</td><td>${isAdmin() && !u.instituteId ? `<button class="btn sm" data-pay="${u.id}">Record payment</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No one is expiring in the next 7 days.</td></tr>'}</table></div>
    <div class="card"><h2>Quick actions</h2><div class="btn-group" style="flex-direction:column;align-items:stretch">${isAdmin() ? `<button class="btn primary" data-add>＋ Add a student</button><button class="btn" data-import>⬆ Import students (CSV)</button><button class="btn" data-inst="">🏫 Add an institute</button><button class="btn" data-pay="">💳 Record a payment</button>` : ''}<button class="btn" data-go="plans">🏷️ Plans & pricing</button></div>
    <div class="hint">Prices are private. Students only see plans when their access has ended (or is about to), choose one, and the request appears under <b>Plan requests</b> for you to approve after payment.</div></div></div>`;
  bindCommon();
};

VIEWS.users = async () => {
  await loadLists();
  const { users } = CACHE;
  const f = VIEWS.users.f ||= { q: '', role: '', access: '', batch: '', inst: '' };
  const batches = [...new Set(users.map(u => u.batch).filter(Boolean))].sort();
  const list = users.filter(u => (!f.q || (u.name + ' ' + u.email + ' ' + (u.phone || '')).toLowerCase().includes(f.q.toLowerCase())) && (!f.role || u.role === f.role) && (!f.batch || u.batch === f.batch) && (!f.inst || (f.inst === '-' ? !u.instituteId : u.instituteId === f.inst)) &&
    (!f.access || (f.access === 'active' ? u.access.ok : f.access === 'expired' ? /expired/.test(u.access.reason || '') : f.access === 'suspended' ? u.status === 'suspended' : f.access === 'noplan' ? u.access.reason === 'no-plan' : true)));
  $('#view').innerHTML = `<div class="page-head"><h1>${isMgr() ? 'Students' : 'Users & access'}</h1><div class="btn-group">${isAdmin() ? '<button class="btn" data-import>⬆ Import CSV</button>' : ''}<button class="btn" id="exportU">⬇ Export CSV</button>${canEdit() ? `<button class="btn primary" data-add>＋ Add ${isMgr() ? 'student' : 'user'}</button>` : ''}</div></div>
    <div class="tbl-wrap"><div class="tbl-tools"><input id="fq" placeholder="Search name, email, phone" value="${esc(f.q)}" style="min-width:220px">
      ${isMgr() ? '' : `<select id="fr"><option value="">All roles</option>${Object.entries(ROLE_LABEL).map(([k, n]) => `<option value="${k}" ${f.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select id="fi"><option value="">All (individual + institutes)</option><option value="-" ${f.inst === '-' ? 'selected' : ''}>Individual students</option>${CACHE.institutes.map(i => `<option value="${i.id}" ${f.inst === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select>`}
      <select id="fa"><option value="">Any access</option>${[['active', 'Active'], ['expired', 'Expired'], ['noplan', 'No plan'], ['suspended', 'Suspended']].map(([k, n]) => `<option value="${k}" ${f.access === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select id="fb"><option value="">All batches</option>${batches.map(b => `<option ${f.batch === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
      ${isAdmin() ? `<span style="margin-left:auto" class="btn-group"><span class="muted small" id="selCount">0 selected</span><select id="bulkAct" style="width:auto"><option value="">Bulk action…</option><option value="extend">Extend access…</option><option value="plan">Change plan…</option><option value="activate">Activate</option><option value="suspend">Suspend</option><option value="delete">Delete</option></select><button class="btn sm" id="bulkGo">Apply</button></span>` : ''}</div>
    <table><tr>${isAdmin() ? '<th><input type="checkbox" id="selAll"></th>' : ''}<th>Name</th><th>Email</th>${isMgr() ? '' : '<th>Role</th><th>Institute</th>'}<th>Batch</th><th>Plan</th><th>Companies</th><th>Access until</th><th>Status</th><th>Last sign-in</th><th></th></tr>
    ${list.map(u => `<tr>${isAdmin() ? `<td><input type="checkbox" data-sel="${u.id}"></td>` : ''}<td><b>${esc(u.name)}</b>${u.phone ? `<div class="small muted">${esc(u.phone)}</div>` : ''}</td><td>${esc(u.email)}</td>${isMgr() ? '' : `<td>${ROLE_LABEL[u.role]}</td><td>${esc(u.instituteName || '—')}</td>`}<td>${esc(u.batch || '')}</td><td>${esc(u.plan || '—')}</td><td>${u.role === 'student' ? (u.companyLimit || '∞') : '—'}</td>
      <td>${!['student', 'institute'].includes(u.role) ? '—' : u.access.until === null && u.access.ok ? 'Lifetime' : fmtDate(u.access.until) || '—'}</td><td>${accessPill(u.status === 'suspended' ? { reason: 'suspended' } : u.access, u.role)}</td><td class="small">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : '<span class="muted">never</span>'}</td>
      <td><div class="btn-group" style="flex-wrap:nowrap">${canEdit() ? `<button class="btn sm" data-edit="${u.id}">Edit</button>` : `<button class="btn sm" data-edit="${u.id}">View</button>`}${isAdmin() && u.role === 'student' && !u.instituteId ? `<button class="btn sm" data-pay="${u.id}">Payment</button>` : ''}</div></td></tr>`).join('') || '<tr><td colspan="13" class="muted" style="text-align:center;padding:24px">No users match.</td></tr>'}</table></div>
    <div class="small muted" style="margin-top:8px">${list.length} of ${users.length}</div>`;
  const upd = () => { f.q = $('#fq').value; f.role = $('#fr')?.value || ''; f.inst = $('#fi')?.value || ''; f.access = $('#fa').value; f.batch = $('#fb').value; const pos = $('#fq').selectionStart; VIEWS.users().then(() => { const q = $('#fq'); q.focus(); q.setSelectionRange(pos, pos); }); };
  $('#fq').oninput = upd; ['#fr', '#fa', '#fb', '#fi'].forEach(s => $(s) && ($(s).onchange = upd));
  $('#exportU').onclick = () => download('studyqb-users-' + today() + '.csv', [['Name', 'Email', 'Phone', 'Role', 'Institute', 'Batch', 'Plan', 'Companies', 'Access until', 'Status', 'Last sign-in', 'Created'], ...list.map(u => [u.name, u.email, u.phone, ROLE_LABEL[u.role], u.instituteName, u.batch, u.plan, u.companyLimit || 'Unlimited', u.access.until === null ? 'Lifetime' : u.access.until, u.status, u.lastLogin || '', u.created])]);
  if (isAdmin()) {
    const cnt = () => $('#selCount').textContent = $$('[data-sel]:checked').length + ' selected';
    $('#selAll').onchange = e => { $$('[data-sel]').forEach(c => c.checked = e.target.checked); cnt(); };
    $$('[data-sel]').forEach(c => c.onchange = cnt);
    $('#bulkGo').onclick = () => bulk($$('[data-sel]:checked').map(c => c.dataset.sel), $('#bulkAct').value);
  }
  bindCommon();
};
async function bulk(ids, action) {
  if (!ids.length) return toast('Select some users first');
  if (!action) return toast('Choose a bulk action');
  const body = { ids, action };
  if (action === 'extend') { const d = prompt('Extend access by how many days? (Institute students follow their institute and are skipped.)', '30'); if (!d) return; body.days = +d; }
  if (action === 'plan') { const sp = CACHE.plans.filter(p => p.audience === 'student'); const n = prompt('Choose plan number:\n' + sp.map((p, i) => `${i + 1}. ${p.name} — ${money(p.price)}`).join('\n')); const pl = sp[+n - 1]; if (!pl) return; body.planId = pl.id; }
  if (action === 'delete' && !confirm(`Delete ${ids.length} user(s)? This cannot be undone.`)) return;
  const r = await api('/api/admin/users/bulk', 'POST', body); toast(`${r.changed} user(s) updated`); VIEWS.users();
}
function planOpts(sel, audience, blank = '— No plan —') { return `<option value="">${blank}</option>` + (CACHE.plans || []).filter(p => !audience || p.audience === audience).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)} — ${money(p.price)} · ${dur(p.days)}${p.audience === 'institute' ? ` · ${p.companies || 0} company credits` : ` · ${p.companies || '∞'} co.`}${p.active ? '' : ' (inactive)'}</option>`).join(''); }
const instOpts = (sel, blank = '— Individual student (no institute) —') => `<option value="">${blank}</option>` + (CACHE.institutes || []).map(i => `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(i.name)} (${i.creditsLeft} of ${i.credits || 0} credits left)</option>`).join('');

async function userForm(id) {
  await loadLists();
  const u = id ? CACHE.users.find(x => x.id === id) : { name: '', email: '', role: 'student', status: 'active', planId: '', instituteId: '', accessUntil: '', batch: '', phone: '', notes: '', companyLimit: 0 };
  const lifetime = u.accessUntil === null, ed = canEdit() ? '' : 'disabled', admOnly = ro();
  openModal(`${head(id ? (canEdit() ? 'Edit ' : '') + esc(u.name) : isMgr() ? 'Add student' : 'Add user')}<div class="m-body"><div class="form-grid">
    <div><label>Full name *</label><input id="uName" value="${esc(u.name)}" ${ed}></div><div><label>Email (sign-in) *</label><input id="uEmail" type="email" value="${esc(u.email)}" ${ed} ${u.role === 'admin' ? 'disabled' : ''}></div>
    <div><label>Phone</label><input id="uPhone" value="${esc(u.phone || '')}" ${ed}></div><div><label>Batch / class</label><input id="uBatch" value="${esc(u.batch || '')}" placeholder="e.g. Jan 2027 evening" ${ed}></div>
    <div><label>Status</label><select id="uStatus" ${ed}><option value="active" ${u.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${u.status === 'suspended' ? 'selected' : ''}>Suspended (blocked)</option></select></div>
    ${isMgr() ? '' : `<div><label>Role</label><select id="uRole" ${admOnly} ${['admin', 'institute'].includes(u.role) ? 'disabled' : ''}>${(u.role === 'admin' ? ['admin'] : u.role === 'institute' ? ['institute'] : ['student', 'instructor']).map(k => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${ROLE_LABEL[k]}${k === 'instructor' ? ' (view admin panel, read-only)' : ''}</option>`).join('')}</select></div>
    <div class="nonInst"><label>Institute</label><select id="uInst" ${admOnly}>${instOpts(u.instituteId)}</select></div>
    <div class="indiv"><label>Student plan</label><select id="uPlan" ${admOnly}>${planOpts(u.planId, 'student')}</select></div>
    <div class="indiv"><label>Access until</label><input id="uUntil" type="date" value="${u.accessUntil || ''}" ${lifetime ? 'disabled' : ''} ${admOnly}><label class="switch small"><input type="checkbox" id="uLife" ${lifetime ? 'checked' : ''} ${admOnly}> Lifetime access</label></div>
    <div class="nonInst"><label id="uCoLbl">Company limit override (0 = use plan)</label><input id="uCo" type="number" min="0" value="${+u.companyLimitOverride || (u.companyLimit && !CACHE.plans.some(p => p.id === u.planId && p.companies === u.companyLimit) && !u.instituteId ? u.companyLimit : 0)}" ${admOnly}></div>`}
    ${!id ? `<div><label>Password</label><input id="uPw" placeholder="Leave blank to generate one" ${ed}></div>` : ''}
    <div style="grid-column:1/-1"><label>Notes</label><textarea id="uNotes" rows="2" ${ed}>${esc(u.notes || '')}</textarea></div></div>
    ${isMgr() ? '<div class="hint">Students you add get access through your institute\'s plan.</div>' : '<div class="hint" id="uHint"></div>'}
    ${id && u.role === 'student' ? `<div class="small" style="margin-bottom:6px">Exam best: <b>${u.examBest == null ? 'not taken' : u.examBest + '%'}</b> · Certificate: ${u.certificate ? `<a href="../certificate.html?code=${encodeURIComponent(u.certificate.code)}" target="_blank">${esc(u.certificate.code)}</a>` : (isAdmin() ? '<button class="btn sm" id="uCert">Release certificate</button>' : 'not released')}</div>` : ''}
    ${id ? `<div class="small muted">Created ${fmtDate(u.created)} · last sign-in ${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'never'}</div>` : ''}</div>
    <div class="m-foot"><div class="btn-group">${id && canEdit() && u.id !== ME.id ? `<button class="btn danger" id="uDel">Delete</button><button class="btn" id="uReset">Reset password</button>` : ''}</div><span class="err" id="err"></span>${canEdit() ? `<button class="btn primary" id="uSave">Save</button>` : '<button class="btn" data-close>Close</button>'}</div>`, '');
  if (!canEdit()) return;
  $('#uCert') && ($('#uCert').onclick = async () => { if (!confirm(`Release the completion certificate for ${u.name}?`)) return; try { const c = await api(`/api/admin/users/${id}/certificate`, 'POST', {}); toast('Certificate ' + c.code + ' released'); closeModal(); go(VIEW); } catch (e) { $('#err').textContent = e.message; } });
  const sh = () => { if (isMgr()) return; const inInst = !!$('#uInst').value, role = $('#uRole').value; $$('.indiv').forEach(x => x.classList.toggle('hidden', inInst || role !== 'student')); $$('.nonInst').forEach(x => x.classList.toggle('hidden', role === 'institute')); $('#uCoLbl').textContent = inInst ? 'Companies (uses institute credits)' : 'Company limit override (0 = use plan)'; $('#uHint').innerHTML = role === 'institute' ? "This is an institute's login. Edit the institute (plan, credits, dates) under <b>Institutes</b>." : inInst ? "This student's access dates come from the institute's plan. <b>Companies</b> uses the institute's credits." : role === 'student' ? 'Individual student: access comes from their own student plan. Choosing a plan sets <b>Access until</b> automatically.' : 'Instructors can view the admin panel but cannot change anything.'; };
  if (!isMgr()) {
    $('#uInst').onchange = sh; $('#uRole').onchange = sh; sh();
    $('#uLife').onchange = e => { $('#uUntil').disabled = e.target.checked; };
    $('#uPlan').onchange = () => { const p = CACHE.plans.find(x => x.id === $('#uPlan').value); if (!p) return; $('#uLife').checked = !p.days; $('#uUntil').disabled = !p.days; if (p.days) { const d = new Date(); d.setDate(d.getDate() + p.days - 1); $('#uUntil').value = d.toISOString().slice(0, 10); } };
  }
  $('#uSave').onclick = async () => {
    const body = { name: $('#uName').value, email: $('#uEmail').value, phone: $('#uPhone').value, batch: $('#uBatch').value, status: $('#uStatus').value, notes: $('#uNotes').value };
    if (!isMgr()) {
      Object.assign(body, { role: $('#uRole').value, instituteId: $('#uInst').value, companyLimit: $('#uCo').value });
      if (!body.instituteId && body.role === 'student') Object.assign(body, { planId: $('#uPlan').value, accessUntil: $('#uLife').checked ? null : $('#uUntil').value });
      if (u.role === 'admin') { delete body.role; delete body.email; }
      if (u.role === 'institute') { delete body.role; delete body.instituteId; delete body.companyLimit; }
    }
    if (!id) body.password = $('#uPw').value;
    try {
      const r = await api(id ? '/api/admin/users/' + id : '/api/admin/users', id ? 'PUT' : 'POST', body);
      if (r.tempPassword) showCreds([{ name: r.user.name, email: r.user.email, password: r.tempPassword }]); else { closeModal(); toast('Saved'); }
      go(VIEW);
    } catch (e) { $('#err').textContent = e.message; }
  };
  if ($('#uDel')) {
    $('#uDel').onclick = async () => { if (!confirm(`Delete ${u.name}? They will no longer be able to sign in.`)) return; try { await api('/api/admin/users/' + id, 'DELETE'); closeModal(); toast('Deleted'); go(VIEW); } catch (e) { $('#err').textContent = e.message; } };
    $('#uReset').onclick = async () => { if (!confirm('Generate a new password for ' + u.name + '? They will be signed out everywhere.')) return; try { const r = await api(`/api/admin/users/${id}/reset-password`, 'POST', {}); showCreds([{ name: u.name, email: u.email, password: r.tempPassword }]); } catch (e) { $('#err').textContent = e.message; } };
  }
}
function showCreds(list, title = 'Sign-in details') {
  const text = list.map(c => `${c.name}\nEmail: ${c.email}\nPassword: ${c.password}\nSign in at: ${BASE}/`).join('\n\n');
  openModal(`${head(title)}<div class="m-body"><p>Share these privately. <b>They are shown only once.</b> The person is asked to set their own password after signing in.</p><div class="cred">${esc(text)}</div></div>
    <div class="m-foot"><button class="btn" id="credCsv">Download CSV</button><button class="btn primary" id="credCopy">Copy</button></div>`, list.length > 3 ? '' : 'narrow');
  $('#credCopy').onclick = () => navigator.clipboard.writeText(text).then(() => toast('Copied'));
  $('#credCsv').onclick = () => download('studyqb-logins-' + today() + '.csv', [['Name', 'Email', 'Password'], ...list.map(c => [c.name, c.email, c.password])]);
}
async function importForm() {
  await loadLists();
  openModal(`${head('Import students from CSV')}<div class="m-body"><p class="small muted">Columns: <b>name, email</b> (required), optional <b>phone, batch, password</b>. A password is generated for anyone without one.</p>
    <input type="file" id="imFile" accept=".csv"><label style="margin-top:10px">…or paste</label><textarea id="imText" rows="7">name,email,phone,batch\nStudent One,student1@example.com,,Batch A\nStudent Two,student2@example.com,,Batch A</textarea>
    <div class="form-grid" style="margin-top:12px"><div><label>Institute</label><select id="imInst">${instOpts('')}</select></div><div id="imPlanWrap"><label>Student plan</label><select id="imPlan">${planOpts('', 'student')}</select></div><div><label>Batch (if not in file)</label><input id="imBatch"></div></div></div>
    <div class="m-foot"><span class="err" id="err"></span><button class="btn primary" id="imGo">Import</button></div>`, '');
  $('#imInst').onchange = () => $('#imPlanWrap').classList.toggle('hidden', !!$('#imInst').value);
  $('#imFile').onchange = e => e.target.files[0]?.text().then(t => $('#imText').value = t);
  $('#imGo').onclick = async () => {
    const lines = $('#imText').value.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.trim().replace(/^"|"$/g, '')));
    const h = lines.shift().map(x => x.toLowerCase());
    const rows = lines.filter(l => l.some(Boolean)).map(l => Object.fromEntries(h.map((k, i) => [k, l[i] || ''])));
    try { const r = await api('/api/admin/users/import', 'POST', { rows, instituteId: $('#imInst').value, planId: $('#imInst').value ? '' : $('#imPlan').value, batch: $('#imBatch').value }); if (r.added.length) showCreds(r.added); else closeModal(); toast(`${r.added.length} added${r.skipped.length ? ', ' + r.skipped.length + ' skipped (invalid, duplicate or no credits left)' : ''}`); go('users'); }
    catch (e) { $('#err').textContent = e.message; }
  };
}
async function paymentForm(userId = '', instituteId = '') {
  await loadLists();
  const forInst = !!instituteId;
  openModal(`${head('Record a payment')}<div class="m-body"><div class="form-grid">
    <div style="grid-column:1/-1"><label>Payment for</label><select id="pFor"><option value="s" ${!forInst ? 'selected' : ''}>An individual student</option><option value="i" ${forInst ? 'selected' : ''}>An institute</option></select></div>
    <div style="grid-column:1/-1" id="pUserWrap"><label>Student *</label><select id="pUser"><option value="">— choose —</option>${CACHE.users.filter(u => u.role === 'student' && !u.instituteId).map(u => `<option value="${u.id}" ${u.id === userId ? 'selected' : ''}>${esc(u.name)} (${esc(u.email)})</option>`).join('')}</select></div>
    <div style="grid-column:1/-1" id="pInstWrap"><label>Institute *</label><select id="pInst">${instOpts(instituteId, '— choose —')}</select></div>
    <div><label>Plan</label><select id="pPlan"></select></div><div><label>Amount (${esc(CUR_CODE)})</label><input id="pAmt" type="number" step="0.01"></div>
    <div><label>Method</label><select id="pMethod">${['UPI', 'Cash', 'Bank transfer', 'Card', 'Cheque', 'Online gateway', 'Other'].map(m => `<option>${m}</option>`).join('')}</select></div><div><label>Reference / transaction ID</label><input id="pRef"></div>
    <div><label>Payment date</label><input id="pDate" type="date" value="${today()}"></div><div><label class="switch" style="margin-top:22px"><input type="checkbox" id="pGrant" checked> Give / extend access for the plan</label></div>
    <div style="grid-column:1/-1"><label>Note</label><input id="pNote"></div></div><div class="hint" id="pHint"></div></div>
    <div class="m-foot"><span class="err" id="err"></span><button class="btn primary" id="pSave">Save payment</button></div>`, '');
  const mode = () => $('#pFor').value;
  const refresh = () => { const i = mode() === 'i'; $('#pUserWrap').classList.toggle('hidden', i); $('#pInstWrap').classList.toggle('hidden', !i); $('#pPlan').innerHTML = planOpts('', i ? 'institute' : 'student', '— none (just record money) —'); $('#pAmt').value = ''; hint(); };
  const hint = () => { const p = CACHE.plans.find(x => x.id === $('#pPlan').value), t = mode() === 'i' ? CACHE.institutes.find(x => x.id === $('#pInst').value) : CACHE.users.find(x => x.id === $('#pUser').value); if (p && !$('#pAmt').value) $('#pAmt').value = p.price; const cur = t ? (mode() === 'i' ? t.accessUntil : t.accessUntil) : ''; $('#pHint').innerHTML = !t ? 'Choose who paid.' : !p ? `Current access: ${cur === null ? 'lifetime' : cur ? 'until ' + fmtDate(cur) : 'none'}.` : p.days ? `Access will be extended by <b>${p.days} days</b> (from ${cur && cur >= today() ? 'the current end date ' + fmtDate(cur) : 'today'}).${mode() === 'i' ? ` Company credits set to <b>${p.companies || 0}</b>.` : ''}` : 'Access will become <b>lifetime</b>.'; };
  $('#pFor').onchange = refresh; $('#pUser').onchange = hint; $('#pInst').onchange = hint; $('#pPlan').onchange = () => { $('#pAmt').value = ''; hint(); }; refresh();
  $('#pSave').onclick = async () => { try { const i = mode() === 'i'; const r = await api('/api/admin/payments', 'POST', { userId: i ? '' : $('#pUser').value, instituteId: i ? $('#pInst').value : '', planId: $('#pPlan').value, amount: $('#pAmt').value, method: $('#pMethod').value, ref: $('#pRef').value, date: $('#pDate').value, note: $('#pNote').value, grantAccess: $('#pGrant').checked }); closeModal(); toast('Payment saved'); go(VIEW); } catch (e) { $('#err').textContent = e.message; } };
}

VIEWS.institutes = async () => {
  await loadLists();
  $('#view').innerHTML = `<div class="page-head"><h1>Institutes</h1>${isAdmin() ? '<button class="btn primary" data-inst="">＋ Add institute</button>' : ''}</div>
    <div class="hint">Each institute has <b>one sign-in email</b>. It signs in to StudyQB like a student and gets an <b>Institute panel</b> where it adds its own students and gives each one a number of practice companies. Each company uses 1 <b>credit</b> from the institute's plan.</div>
    <div class="tbl-wrap"><table><tr><th>Institute</th><th>Sign-in email</th><th>Plan</th><th>Credits used</th><th>Started</th><th>Expires</th><th>Status</th><th></th></tr>
    ${CACHE.institutes.map(i => `<tr><td><b>${esc(i.name)}</b><div class="small muted">${esc([i.contact, i.phone, i.city].filter(Boolean).join(' · '))}</div></td><td>${i.login ? `${esc(i.login.email)}<div class="small muted">${i.login.lastLogin ? 'last sign-in ' + new Date(i.login.lastLogin).toLocaleDateString() : 'never signed in'}</div>` : '<span class="muted">—</span>'}</td><td>${esc(i.plan || '—')}</td><td>${i.creditsUsed} / ${i.credits || 0}<div class="small muted">${i.students} student(s)${i.oldStudents ? ` · ${i.oldStudents} from previous plan` : ''}</div></td><td>${fmtDate(i.startDate) || '—'}</td><td>${i.accessUntil === null ? 'Lifetime' : fmtDate(i.accessUntil) || '—'}</td><td>${accessPill(i.access)}</td>
      <td><div class="btn-group" style="flex-wrap:nowrap">${isAdmin() ? `<button class="btn sm" data-inst="${i.id}">Edit</button><button class="btn sm" data-ipay="${i.id}">Payment</button><button class="btn sm" data-ireset="${i.id}">Reset password</button>` : ''}<button class="btn sm" data-istu="${i.id}">Students</button></div></td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No institutes yet.</td></tr>'}</table></div>`;
  $$('[data-ipay]').forEach(b => b.onclick = () => paymentForm('', b.dataset.ipay));
  $$('[data-ireset]').forEach(b => b.onclick = async () => { const i = CACHE.institutes.find(x => x.id === b.dataset.ireset); if (!confirm(`Create a new password for ${i.name}'s sign-in?`)) return; try { const r = await api(`/api/admin/institutes/${i.id}/reset-password`, 'POST', {}); showCreds([{ name: i.name, email: r.loginEmail, password: r.tempPassword }], 'Institute sign-in'); } catch (e) { toast(e.message); } });
  $$('[data-istu]').forEach(b => b.onclick = () => { VIEWS.users.f = { q: '', role: '', access: '', batch: '', inst: b.dataset.istu }; go('users'); });
  bindCommon();
};
async function instituteForm(id) {
  await loadLists();
  const i = id ? CACHE.institutes.find(x => x.id === id) : { name: '', contact: '', email: '', phone: '', city: '', planId: '', credits: 0, startDate: '', accessUntil: '', status: 'active', notes: '', login: null };
  const lifetime = i.accessUntil === null;
  openModal(`${head(id ? 'Edit institute' : 'Add institute')}<div class="m-body"><div class="form-grid">
    <div><label>Institute name *</label><input id="iName" value="${esc(i.name)}"></div><div><label>Contact person</label><input id="iContact" value="${esc(i.contact)}"></div>
    <div><label>Sign-in email *</label><input id="iLogin" type="email" value="${esc(i.login?.email || i.email || '')}"></div><div><label>Phone</label><input id="iPhone" value="${esc(i.phone)}"></div><div><label>City</label><input id="iCity" value="${esc(i.city)}"></div>
    <div><label>Institute plan</label><select id="iPlan">${planOpts(i.planId, 'institute')}</select></div><div><label>Company credits (for students)</label><input id="iCredits" type="number" min="0" value="${i.credits || 0}">${id ? `<div class="small muted">${i.creditsUsed} in use</div>` : ''}</div><div><label>Plan started</label><input id="iStart" type="date" value="${i.startDate || ''}"></div>
    <div><label>Access until</label><input id="iUntil" type="date" value="${i.accessUntil || ''}" ${lifetime ? 'disabled' : ''}><label class="switch small"><input type="checkbox" id="iLife" ${lifetime ? 'checked' : ''}> Lifetime</label></div>
    <div><label>Status</label><select id="iStatus"><option value="active" ${i.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${i.status === 'suspended' ? 'selected' : ''}>Suspended</option></select></div>
    ${!id ? `<div><label>Password</label><input id="iPw" placeholder="Leave blank to generate one"></div>` : ''}
    <div style="grid-column:1/-1"><label>Notes</label><textarea id="iNotes" rows="2">${esc(i.notes || '')}</textarea></div></div>
    ${!CACHE.plans.some(p => p.audience === 'institute') ? '<div class="hint">No institute plans yet — create them under <b>Plans & pricing → Institute plans</b>. You can still set credits and dates by hand.</div>' : ''}</div>
    <div class="m-foot"><div>${id ? '<button class="btn danger" id="iDel">Delete</button>' : ''}</div><span class="err" id="err"></span><button class="btn primary" id="iSave">Save</button></div>`, '');
  $('#iLife').onchange = e => { $('#iUntil').disabled = e.target.checked; };
  $('#iPlan').onchange = () => { const p = CACHE.plans.find(x => x.id === $('#iPlan').value); if (!p) return; $('#iCredits').value = p.companies || 0; if (!$('#iStart').value) $('#iStart').value = new Date().toISOString().slice(0, 10); $('#iLife').checked = !p.days; $('#iUntil').disabled = !p.days; if (p.days) { const d = new Date(); d.setDate(d.getDate() + p.days - 1); $('#iUntil').value = d.toISOString().slice(0, 10); } };
  $('#iSave').onclick = async () => {
    const body = { name: $('#iName').value, contact: $('#iContact').value, loginEmail: $('#iLogin').value, phone: $('#iPhone').value, city: $('#iCity').value, planId: $('#iPlan').value, credits: $('#iCredits').value, startDate: $('#iStart').value, accessUntil: $('#iLife').checked ? null : $('#iUntil').value, status: $('#iStatus').value, notes: $('#iNotes').value };
    if (!id) body.password = $('#iPw').value;
    try { const r = await api(id ? '/api/admin/institutes/' + id : '/api/admin/institutes', id ? 'PUT' : 'POST', body); if (r.tempPassword) showCreds([{ name: body.name, email: r.loginEmail, password: r.tempPassword }], 'Institute sign-in'); else { closeModal(); toast('Saved'); } go(VIEW); }
    catch (e) { $('#err').textContent = e.message; }
  };
  if (id) $('#iDel').onclick = async () => { if (!confirm('Delete this institute?')) return; try { await api('/api/admin/institutes/' + id, 'DELETE'); closeModal(); go('institutes'); } catch (e) { $('#err').textContent = e.message; } };
}

VIEWS.requests = async () => {
  const [rs, rms] = await Promise.all([api('/api/admin/requests'), api('/api/admin/removals')]); await loadLists();
  const rmPend = rms.filter(x => x.status === 'pending');
  const rmHtml = `<h1>Student removal requests</h1><div class="hint">Institutes cannot remove students themselves. They send a request with a reason; approve it to delete the student, or reject it. When approving you decide whether the student's company credits go back to the institute.</div>
    <div class="tbl-wrap" style="margin-bottom:26px"><table><tr><th>Requested</th><th>Institute</th><th>Student</th><th>Reason</th><th class="num">Credits</th><th></th></tr>
    ${rms.slice(0, 60).map(x => `<tr><td class="small">${new Date(x.created).toLocaleString()}</td><td>${esc(x.instituteName)}</td><td><b>${esc(x.studentName)}</b><div class="small muted">${esc(x.studentEmail)}</div></td><td class="small" style="max-width:340px">${esc(x.reason)}</td><td class="num">${x.companies}</td>
      <td>${x.status === 'pending' ? (isAdmin() ? `<div class="btn-group" style="flex-wrap:nowrap"><button class="btn sm primary" data-rmok="${x.id}">Approve &amp; delete</button><button class="btn sm danger" data-rmno="${x.id}">Reject</button></div>` : pill('Pending', 'Open')) : `${pill(x.status === 'approved' ? 'Deleted' : 'Rejected', x.status === 'approved' ? 'Paid' : 'Overdue')}<div class="small muted">${fmtDate(x.handled)}${x.status === 'approved' ? (x.creditsReturned ? ' · credits returned' : ' · credits kept used') : ''}</div>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">No removal requests.</td></tr>'}</table></div>`;
  const pend = rs.filter(r => r.status === 'pending'), done = rs.filter(r => r.status !== 'pending').slice(0, 100);
  const row = r => `<tr><td class="small">${new Date(r.created).toLocaleString()}</td><td><b>${esc(r.userName)}</b><div class="small muted">${esc(r.userEmail)}</div></td><td>${r.instituteId ? 'Institute: ' + esc(r.instituteName) : 'Student'}</td><td>${esc(r.planName)}</td><td class="num">${money(r.price)}</td><td class="small">${esc(r.ref || '')}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}</td>
    <td>${r.status === 'pending' ? (isAdmin() ? `<div class="btn-group" style="flex-wrap:nowrap"><button class="btn sm primary" data-appr="${r.id}">Approve</button><button class="btn sm danger" data-rej="${r.id}">Reject</button></div>` : pill('Pending', 'Open')) : `${pill(r.status === 'approved' ? 'Approved' : 'Rejected', r.status === 'approved' ? 'Paid' : 'Overdue')}<div class="small muted">${fmtDate(r.handled)}</div>`}</td></tr>`;
  const th = '<tr><th>Requested</th><th>Who</th><th>For</th><th>Plan</th><th class="num">Price</th><th>Payment ref / note</th><th></th></tr>';
  $('#view').innerHTML = rmHtml + `<h1>Plan requests</h1><div class="hint">When access ends (or within 5 days of ending), students and institutes choose a plan and send a request. Check that you received the payment, then <b>Approve</b> — this records the payment and gives access automatically.</div>
    <h2>Waiting for approval (${pend.length})</h2><div class="tbl-wrap"><table>${th}${pend.map(row).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">No pending requests.</td></tr>'}</table></div>
    <h2 style="margin-top:22px">History</h2><div class="tbl-wrap"><table>${th}${done.map(row).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">Nothing yet.</td></tr>'}</table></div>`;
  $$('[data-appr]').forEach(b => b.onclick = () => approveForm(rs.find(r => r.id === b.dataset.appr)));
  $$('[data-rej]').forEach(b => b.onclick = async () => { const reason = prompt('Reason (shown in history):', ''); if (reason === null) return; await api(`/api/admin/requests/${b.dataset.rej}/reject`, 'POST', { reason }); toast('Request rejected'); go('requests'); });
  $$('[data-rmok]').forEach(b => b.onclick = () => {
    const x = rms.find(y => y.id === b.dataset.rmok);
    openModal(`${head('Approve removal')}<div class="m-body"><p>Delete <b>${esc(x.studentName)}</b> (${esc(x.studentEmail)}) from <b>${esc(x.instituteName)}</b>?</p><p class="small"><b>Reason given:</b> ${esc(x.reason)}</p>
      <label class="switch"><input type="checkbox" id="rmRet"> Return ${x.companies} company credit(s) to the institute</label><div class="small muted">If not ticked, the credits stay used for the institute's current plan.</div>
      <label style="margin-top:10px">Note to the institute (optional)</label><input id="rmNote"></div>
      <div class="m-foot"><span class="err" id="err"></span><button class="btn danger" id="rmGo">Delete student</button></div>`);
    $('#rmGo').onclick = async () => { try { await api(`/api/admin/removals/${x.id}/approve`, 'POST', { returnCredits: $('#rmRet').checked, note: $('#rmNote').value }); closeModal(); toast('Student deleted'); go('requests'); } catch (e) { $('#err').textContent = e.message; } };
  });
  $$('[data-rmno]').forEach(b => b.onclick = async () => { const note = prompt('Reason for rejecting (shown to the institute):', ''); if (note === null) return; await api(`/api/admin/removals/${b.dataset.rmno}/reject`, 'POST', { note }); toast('Request rejected'); go('requests'); });
};
function approveForm(r) {
  openModal(`${head('Approve plan request')}<div class="m-body"><p><b>${esc(r.userName)}</b> ${r.instituteId ? `for <b>${esc(r.instituteName)}</b>` : ''} asked for <b>${esc(r.planName)}</b>.</p><div class="form-grid">
    <div><label>Plan to give</label><select id="apPlan">${planOpts(r.planId, r.instituteId ? 'institute' : 'student', '— choose —')}</select></div><div><label>Amount received (${esc(CUR_CODE)})</label><input id="apAmt" type="number" value="${r.price}"></div>
    <div><label>Method</label><select id="apMethod">${['UPI', 'Cash', 'Bank transfer', 'Card', 'Cheque', 'Online gateway', 'Other'].map(m => `<option>${m}</option>`).join('')}</select></div><div><label>Reference</label><input id="apRef" value="${esc(r.ref || '')}"></div></div></div>
    <div class="m-foot"><span class="err" id="err"></span><button class="btn primary" id="apGo">Approve & give access</button></div>`);
  $('#apGo').onclick = async () => { try { await api(`/api/admin/requests/${r.id}/approve`, 'POST', { planId: $('#apPlan').value, amount: $('#apAmt').value, method: $('#apMethod').value, ref: $('#apRef').value }); closeModal(); toast('Approved — access given'); go('requests'); } catch (e) { $('#err').textContent = e.message; } };
}

VIEWS.plans = async () => {
  await loadLists();
  const tab = VIEWS.plans.tab ||= 'student';
  const plans = CACHE.plans.filter(p => p.audience === tab);
  const used = p => tab === 'institute' ? CACHE.institutes.filter(i => i.planId === p.id).length : CACHE.users.filter(u => u.planId === p.id).length;
  $('#view').innerHTML = `<div class="page-head"><h1>Plans & pricing</h1>${isAdmin() ? `<button class="btn primary" data-plan="">＋ New ${tab} plan</button>` : ''}</div>
    <div class="tabs"><a data-ptab="student" class="${tab === 'student' ? 'active' : ''}">Student plans</a><a data-ptab="institute" class="${tab === 'institute' ? 'active' : ''}">Institute plans</a></div>
    <div class="hint">Prices are <b>never shown publicly</b>. ${tab === 'student' ? 'Individual students see active student plans only when their access has ended or ends within 5 days.' : 'Institutes see active institute plans only when their plan has ended or ends within 5 days. <b>Companies</b> = company credits the institute can give to its students.'} Turn a plan off to hide it.</div>
    <div class="tbl-wrap"><table><tr><th>Plan</th><th>Duration</th><th>${tab === 'institute' ? 'Company credits' : 'Companies'}</th><th class="num">Price</th><th>In use</th><th>Status</th><th></th></tr>
    ${plans.map(p => `<tr style="${p.active ? '' : 'opacity:.55'}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.desc)}</div></td><td>${dur(p.days)}</td><td>${p.companies || (tab === 'institute' ? '0' : 'Unlimited')}</td><td class="num"><b>${money(p.price)}</b></td><td>${used(p)}</td><td>${p.active ? pill('Active', 'Paid') : pill('Off', '')}</td><td>${isAdmin() ? `<button class="btn sm" data-plan="${p.id}">Edit</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No ${tab} plans yet.${isAdmin() ? ' Click “New ' + tab + ' plan”.' : ''}</td></tr>`}</table></div>`;
  $$('[data-ptab]').forEach(a => a.onclick = () => { VIEWS.plans.tab = a.dataset.ptab; go('plans'); });
  bindCommon();
};
function planForm(id) {
  const tab = VIEWS.plans.tab || 'student';
  const p = id ? CACHE.plans.find(x => x.id === id) : { audience: tab, name: '', price: 0, days: 60, companies: tab === 'institute' ? 10 : 1, desc: '', features: '', active: true };
  openModal(`${head(id ? 'Edit plan' : 'New plan')}<div class="m-body"><div class="form-grid">
    <div><label>Plan for</label><select id="plAud"><option value="student" ${p.audience === 'student' ? 'selected' : ''}>Individual student</option><option value="institute" ${p.audience === 'institute' ? 'selected' : ''}>Institute</option></select></div>
    <div><label>Plan name *</label><input id="plName" value="${esc(p.name)}" placeholder="e.g. 2 months · 5 companies"></div><div><label>Price (${esc(CUR_CODE)})</label><input id="plPrice" type="number" step="0.01" value="${p.price}"></div>
    <div><label>Duration</label><select id="plDaysSel">${[[30, '1 month'], [60, '2 months'], [90, '3 months'], [180, '6 months'], [365, '12 months'], [0, 'Lifetime'], ['c', 'Custom days…']].map(([v, n]) => `<option value="${v}" ${String(p.days) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}${[30, 60, 90, 180, 365, 0].includes(+p.days) ? '' : `<option value="c" selected>Custom days…</option>`}</select></div>
    <div id="plDaysWrap"><label>Days</label><input id="plDays" type="number" value="${p.days}"></div>
    <div><label id="plCoLbl">Practice companies (0 = unlimited)</label><input id="plCo" type="number" min="0" value="${p.companies || 0}"></div>
    <div style="grid-column:1/-1"><label>Short description</label><input id="plDesc" value="${esc(p.desc)}"></div>
    <div style="grid-column:1/-1"><label>Features (one per line)</label><textarea id="plFeat" rows="3">${esc(String(p.features || '').split('|').join('\n'))}</textarea></div>
    <label class="switch"><input type="checkbox" id="plAct" ${p.active ? 'checked' : ''}> Active (can be chosen and assigned)</label></div></div>
    <div class="m-foot"><div>${id ? '<button class="btn danger" id="plDel">Delete</button>' : ''}</div><span class="err" id="err"></span><button class="btn primary" id="plSave">Save plan</button></div>`, '');
  const sh = () => { $('#plCoLbl').textContent = $('#plAud').value === 'institute' ? 'Company credits for students' : 'Practice companies (0 = unlimited)'; const v = $('#plDaysSel').value; $('#plDaysWrap').classList.toggle('hidden', v !== 'c'); if (v !== 'c') $('#plDays').value = v; };
  $('#plAud').onchange = sh; $('#plDaysSel').onchange = sh; sh();
  $('#plSave').onclick = async () => { try { await api(id ? '/api/admin/plans/' + id : '/api/admin/plans', id ? 'PUT' : 'POST', { audience: $('#plAud').value, name: $('#plName').value, price: $('#plPrice').value, days: $('#plDays').value, companies: $('#plCo').value, desc: $('#plDesc').value, features: $('#plFeat').value.split('\n').map(s => s.trim()).filter(Boolean).join('|'), active: $('#plAct').checked }); VIEWS.plans.tab = $('#plAud').value; closeModal(); toast('Plan saved'); go('plans'); } catch (e) { $('#err').textContent = e.message; } };
  if (id) $('#plDel').onclick = async () => { if (!confirm('Delete this plan?')) return; try { await api('/api/admin/plans/' + id, 'DELETE'); closeModal(); go('plans'); } catch (e) { $('#err').textContent = e.message; } };
}

VIEWS.payments = async () => {
  const pays = await api('/api/admin/payments');
  const total = pays.reduce((s, x) => s + (+x.amount || 0), 0);
  $('#view').innerHTML = `<div class="page-head"><h1>Payments</h1><div class="btn-group"><button class="btn" id="expP">⬇ Export CSV</button>${isAdmin() ? '<button class="btn primary" data-pay="">＋ Record payment</button>' : ''}</div></div>
    <div class="tbl-wrap"><table><tr><th>Date</th><th>Paid by</th><th>Plan</th><th>Method</th><th>Reference</th><th>Recorded by</th><th class="num">Amount</th><th></th></tr>
    ${pays.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${x.instituteId ? '🏫 ' + esc(x.instituteName) : esc(x.userName || '(deleted)')}</td><td>${esc(x.planName)}</td><td>${esc(x.method)}</td><td>${esc(x.ref)}</td><td class="small">${esc(x.by)}</td><td class="num">${money(x.amount)}</td><td>${isAdmin() ? `<button class="btn sm danger" data-delpay="${x.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No payments recorded yet.</td></tr>'}
    <tr class="total"><td colspan="6">Total</td><td class="num">${money(total)}</td><td></td></tr></table></div>`;
  $('#expP').onclick = () => download('studyqb-payments-' + today() + '.csv', [['Date', 'Paid by', 'Type', 'Plan', 'Method', 'Reference', 'Amount', 'Currency', 'Recorded by', 'Note'], ...pays.map(x => [x.date, x.instituteName || x.userName, x.instituteId ? 'Institute' : 'Student', x.planName, x.method, x.ref, x.amount, x.currency, x.by, x.note])]);
  $$('[data-delpay]').forEach(b => b.onclick = async () => { if (!confirm('Delete this payment record? (Access already given is not changed.)')) return; await api('/api/admin/payments/' + b.dataset.delpay, 'DELETE'); go('payments'); });
  bindCommon();
};
VIEWS.settings = async () => {
  const s = await api('/api/admin/settings');
  $('#view').innerHTML = `<h1>Settings</h1><div class="card" style="max-width:760px"><div class="form-grid">
    <div><label>Organisation name (shown to students)</label><input id="sInst" value="${esc(s.institute)}" ${ro()}></div><div><label>Currency</label><select id="sCur" ${ro()}>${['INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'SGD', 'CAD', 'NZD'].map(c => `<option ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div><label>Support email</label><input id="sEmail" value="${esc(s.supportEmail)}" ${ro()}></div><div><label>Support phone / WhatsApp</label><input id="sPhone" value="${esc(s.supportPhone)}" ${ro()}></div>
    <div style="grid-column:1/-1"><label>How to pay (shown only when someone chooses a plan)</label><textarea id="sPay" rows="3" ${ro()}>${esc(s.paymentInfo)}</textarea></div>
</div>
    ${isAdmin() ? '<button class="btn primary" id="sSave">Save settings</button>' : ''}</div>` + accountCard();
  if (isAdmin()) $('#sSave').onclick = async () => { await api('/api/admin/settings', 'PUT', { institute: $('#sInst').value, currency: $('#sCur').value, supportEmail: $('#sEmail').value, supportPhone: $('#sPhone').value, paymentInfo: $('#sPay').value }); CUR_CODE = $('#sCur').value; toast('Settings saved'); };
  bindAccount();
};
const accountCard = () => `<div class="card" style="max-width:760px;margin-top:18px"><h2>My account</h2><p class="small muted">${esc(ME.name)} · ${esc(ME.email)}</p><div class="form-grid"><div><label>Current password</label><input id="mCur" type="password"></div><div><label>New password (min 8)</label><input id="mNew" type="password"></div></div><button class="btn" id="mSave">Change my password</button> <span class="err" id="mErr"></span></div>`;
function bindAccount() { $('#mSave').onclick = async () => { try { await api('/api/me/password', 'POST', { current: $('#mCur').value, password: $('#mNew').value }); toast('Password changed'); $('#mCur').value = $('#mNew').value = ''; $('#mErr').textContent = ''; } catch (e) { $('#mErr').textContent = e.message; } }; }
VIEWS.account = async () => { $('#view').innerHTML = '<h1>My account</h1>' + accountCard(); bindAccount(); };
VIEWS.activity = async () => {
  const a = await api('/api/admin/audit');
  $('#view').innerHTML = `<h1>Activity log</h1><div class="tbl-wrap"><table><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr>${a.map(x => `<tr><td class="small">${new Date(x.when).toLocaleString()}</td><td>${esc(x.by)}</td><td>${esc(x.action)}</td><td class="muted">${esc(x.detail)}</td></tr>`).join('')}</table></div>`;
};
function bindCommon() {
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  $$('[data-add]').forEach(b => b.onclick = () => userForm());
  $$('[data-import]').forEach(b => b.onclick = importForm);
  $$('[data-edit]').forEach(b => b.onclick = () => userForm(b.dataset.edit));
  $$('[data-pay]').forEach(b => b.onclick = () => paymentForm(b.dataset.pay));
  $$('[data-plan]').forEach(b => b.onclick = () => planForm(b.dataset.plan));
  $$('[data-inst]').forEach(b => b.onclick = () => instituteForm(b.dataset.inst));
}
function download(name, rows) { const text = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); }
boot();
