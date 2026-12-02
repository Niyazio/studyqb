/* StudyQB Admin panel — users, access, plans & pricing, payments, settings, activity. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => d ? new Date(d.length > 10 ? d : d + 'T00:00:00').toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const CFG = window.STUDYQB_CONFIG || {};
const BASE = (CFG.server || (location.protocol.startsWith('http') ? location.origin : '')).replace(/\/+$/, '');
let TOKEN = localStorage.getItem('studyqb.admin.token') || '';
let ME = null, CONF = {}, VIEW = 'dash', CACHE = {};
const CUR = () => ({ INR: '₹', USD: '$', AUD: 'A$', GBP: '£', EUR: '€', AED: 'AED ', SGD: 'S$', CAD: 'C$', NZD: 'NZ$' }[CONF.currency] ?? (CONF.currency ? CONF.currency + ' ' : ''));
const money = n => CUR() + (+n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

async function api(path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); }
  if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ')');
  return j;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2800); }
const svgI = id => `<svg class="i sm"><use href="#${id}"/></svg>`;
function openModal(html, size = 'narrow') { const m = $('#modal'); m.className = 'modal ' + size; m.innerHTML = html; $('#modalBg').classList.remove('hidden'); setTimeout(() => m.querySelector('input,select')?.focus(), 30); }
function closeModal() { $('#modalBg').classList.add('hidden'); }
document.addEventListener('keydown', e => e.key === 'Escape' && closeModal());
const head = t => `<div class="m-head"><h2>${t}</h2><button class="icon-btn" data-close>✕</button></div>`;
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
const pill = (t, cls) => `<span class="pill ${cls}">${t}</span>`;
function accessPill(u) {
  if (u.status === 'suspended') return pill('Suspended', 'Overdue');
  if (u.role !== 'student') return pill('Staff', 'Paid');
  if (u.access.ok) return u.access.until ? (u.access.daysLeft <= 7 ? pill(`${u.access.daysLeft + 1} day(s) left`, 'Open') : pill('Active', 'Paid')) : pill('Lifetime', 'Paid');
  return u.access.reason === 'expired' ? pill('Expired', 'Overdue') : pill('No plan', 'Open');
}

/* ---------------- Auth screens ---------------- */
function authScreen(html) { $('#root').innerHTML = `<div class="auth-wrap"><div class="auth-card"><img src="../assets/logo.svg" class="logo-light" alt="StudyQB"><img src="../assets/logo-dark.svg" class="logo-dark" alt="StudyQB">${html}</div></div>`; }
async function boot() {
  if (!BASE) return authScreen(`<h2>Server not configured</h2><p class="muted">The admin panel talks to the StudyQB server. Open it from your server address (e.g. <b>https://your-server/admin</b>) or set <code>server</code> in <code>config.js</code>.</p>`);
  try { CONF = await api('/api/config'); } catch { return authScreen(`<h2>Cannot reach the server</h2><p class="muted">Tried <b>${esc(BASE)}</b>. Check that the StudyQB server is running.</p><button class="btn primary" onclick="boot()">Try again</button>`); }
  if (CONF.needsSetup) return setupScreen();
  if (TOKEN) { try { ME = (await api('/api/me')).user; } catch { ME = null; } }
  if (!ME) return loginScreen();
  if (!['admin', 'instructor'].includes(ME.role)) { TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); return loginScreen('This account is a student account. Only admins and instructors can open the admin panel.'); }
  shell();
}
function setupScreen() {
  authScreen(`<h2>Welcome! Create the first admin account</h2><p class="muted small">This account will manage students, access and pricing.</p>
    <label>Institute name</label><input id="suInst" value="${esc(CONF.institute || '')}"><label style="margin-top:10px">Your name</label><input id="suName">
    <label style="margin-top:10px">Email</label><input id="suEmail" type="email"><label style="margin-top:10px">Password (min 8 characters)</label><input id="suPw" type="password">
    <div class="err" id="err" style="margin:10px 0"></div><button class="btn primary" style="width:100%" id="suGo">Create admin account</button>`);
  $('#suGo').onclick = async () => { try { const r = await api('/api/setup', 'POST', { institute: $('#suInst').value, name: $('#suName').value, email: $('#suEmail').value, password: $('#suPw').value }); TOKEN = r.token; localStorage.setItem('studyqb.admin.token', TOKEN); boot(); } catch (e) { $('#err').textContent = e.message; } };
}
function loginScreen(msg = '') {
  authScreen(`<h2>Admin sign in</h2><p class="muted small">${esc(CONF.institute)}</p>
    <label>Email</label><input id="liEmail" type="email" autocomplete="username"><label style="margin-top:10px">Password</label><input id="liPw" type="password" autocomplete="current-password">
    <div class="err" id="err" style="margin:10px 0">${esc(msg)}</div><button class="btn primary" style="width:100%" id="liGo">Sign in</button>
    <p class="small muted" style="margin-top:16px"><a href="../">← Open StudyQB app</a></p>`);
  const go = async () => { try { const r = await api('/api/login', 'POST', { email: $('#liEmail').value, password: $('#liPw').value }); TOKEN = r.token; localStorage.setItem('studyqb.admin.token', TOKEN); boot(); } catch (e) { $('#err').textContent = e.message; } };
  $('#liGo').onclick = go; $('#liPw').onkeydown = e => e.key === 'Enter' && go();
}

/* ---------------- Shell ---------------- */
const NAV = [['dash', '📊', 'Overview'], ['users', '👥', 'Users & access'], ['plans', '🏷️', 'Plans & pricing'], ['payments', '💳', 'Payments'], ['settings', '⚙️', 'Settings'], ['activity', '🕘', 'Activity log']];
function shell() {
  $('#root').innerHTML = `<header class="topbar"><a class="brand" href="../" title="Open StudyQB"><img class="logo-light" src="../assets/logo.svg"><img class="logo-dark" src="../assets/logo-dark.svg"></a>
    <div style="font-weight:700;font-size:15px">Admin panel · ${esc(CONF.institute)}</div>
    <div class="top-actions" style="margin-left:auto"><a class="btn sm" href="../">Open app</a><button class="icon-btn" id="thm" title="Light / dark">◐</button><span class="small muted" style="margin:0 8px">${esc(ME.name)} · ${ME.role}</span><button class="btn sm" id="logout">Sign out</button></div></header>
    <nav class="adm-nav">${NAV.map(([k, ic, n]) => `<a data-nav="${k}">${ic} <span>${n}</span></a>`).join('')}</nav><main class="adm-main"><section class="view" id="view"></section></main>`;
  $$('[data-nav]').forEach(a => a.onclick = () => go(a.dataset.nav));
  $('#logout').onclick = async () => { try { await api('/api/logout', 'POST'); } catch { } TOKEN = ''; localStorage.removeItem('studyqb.admin.token'); location.reload(); };
  $('#thm').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('studyqb.theme', t); };
  go(VIEW);
}
async function go(v) {
  VIEW = v; $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === v));
  $('#view').innerHTML = '<div class="muted">Loading…</div>';
  try { await VIEWS[v](); } catch (e) { $('#view').innerHTML = `<div class="err">${esc(e.message)}</div>`; if (!TOKEN) boot(); }
}
const isAdmin = () => ME.role === 'admin';
const ro = () => isAdmin() ? '' : 'disabled title="Only admins can change this"';

/* ---------------- Views ---------------- */
const VIEWS = {};
VIEWS.dash = async () => {
  const s = await api('/api/admin/stats'); CONF.currency = s.currency;
  const users = await api('/api/admin/users');
  const soon = users.filter(u => u.role === 'student' && u.access.ok && u.access.until && u.access.daysLeft <= 7).sort((a, b) => a.accessUntil.localeCompare(b.accessUntil));
  const card = (l, v, sub = '', color = '') => `<div class="card stat"><div class="muted small">${l}</div><div class="big" style="${color}">${v}</div><div class="small muted">${sub}</div></div>`;
  $('#view').innerHTML = `<h1>Overview</h1><div class="row">${card('STUDENTS', s.students, `${s.signups30} new in last 30 days`)}${card('ACTIVE ACCESS', s.active, `${s.expiringSoon} expiring within 7 days`, 'color:var(--good)')}${card('EXPIRED', s.expired, `${s.suspended} suspended`, 'color:var(--bad)')}${card('REVENUE THIS MONTH', money(s.revenueMonth), 'Total ' + money(s.revenueTotal))}${card('SIGNED IN TODAY', s.activeToday, `${s.users} accounts in total`)}</div>
    <div class="row" style="margin-top:18px"><div class="card"><div class="card-h"><h2>Expiring soon</h2><a data-go="users">All users</a></div>
    <table><tr><th>Name</th><th>Email</th><th>Access until</th><th></th></tr>${soon.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${fmtDate(u.accessUntil)}</td><td>${isAdmin() ? `<button class="btn sm" data-pay="${u.id}">Record payment</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No one is expiring in the next 7 days.</td></tr>'}</table></div>
    <div class="card"><h2>Quick actions</h2><div class="btn-group" style="flex-direction:column;align-items:stretch">${isAdmin() ? `<button class="btn primary" data-add>＋ Add a student</button><button class="btn" data-import>⬆ Import students (CSV)</button><button class="btn" data-pay="">💳 Record a payment</button>` : ''}<button class="btn" data-go="plans">🏷️ View plans & pricing</button></div>
    <div class="hint">Students sign in to the StudyQB app with the email and password you give them. Their access ends on the <b>Access until</b> date unless you extend it or record a payment.</div></div></div>`;
  bindCommon();
};
VIEWS.users = async () => {
  const [users, plans] = await Promise.all([api('/api/admin/users'), api('/api/admin/plans')]); CACHE.plans = plans; CACHE.users = users;
  const f = VIEWS.users.f ||= { q: '', role: '', access: '', batch: '' };
  const batches = [...new Set(users.map(u => u.batch).filter(Boolean))].sort();
  const list = users.filter(u => (!f.q || (u.name + ' ' + u.email + ' ' + (u.phone || '')).toLowerCase().includes(f.q.toLowerCase())) && (!f.role || u.role === f.role) && (!f.batch || u.batch === f.batch) &&
    (!f.access || (f.access === 'active' ? u.access.ok : f.access === 'expired' ? u.access.reason === 'expired' : f.access === 'suspended' ? u.status === 'suspended' : f.access === 'noplan' ? u.access.reason === 'no-plan' : true)));
  $('#view').innerHTML = `<div class="page-head"><h1>Users & access</h1><div class="btn-group">${isAdmin() ? '<button class="btn" data-import>⬆ Import CSV</button><button class="btn" id="exportU">⬇ Export CSV</button><button class="btn primary" data-add>＋ Add user</button>' : ''}</div></div>
    <div class="tbl-wrap"><div class="tbl-tools"><input id="fq" placeholder="Search name, email, phone" value="${esc(f.q)}" style="min-width:240px">
      <select id="fr"><option value="">All roles</option>${['student', 'instructor', 'admin'].map(r => `<option ${f.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <select id="fa"><option value="">Any access</option>${[['active', 'Active'], ['expired', 'Expired'], ['noplan', 'No plan'], ['suspended', 'Suspended']].map(([k, n]) => `<option value="${k}" ${f.access === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <select id="fb"><option value="">All batches</option>${batches.map(b => `<option ${f.batch === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
      ${isAdmin() ? `<span style="margin-left:auto" class="btn-group"><span class="muted small" id="selCount">0 selected</span><select id="bulkAct" style="width:auto"><option value="">Bulk action…</option><option value="extend">Extend access…</option><option value="plan">Change plan…</option><option value="activate">Activate</option><option value="suspend">Suspend</option><option value="delete">Delete</option></select><button class="btn sm" id="bulkGo">Apply</button></span>` : ''}</div>
    <table><tr>${isAdmin() ? '<th><input type="checkbox" id="selAll"></th>' : ''}<th>Name</th><th>Email</th><th>Role</th><th>Batch</th><th>Plan</th><th>Companies</th><th>Access until</th><th>Status</th><th>Last sign-in</th><th></th></tr>
    ${list.map(u => `<tr>${isAdmin() ? `<td><input type="checkbox" data-sel="${u.id}"></td>` : ''}<td><b>${esc(u.name)}</b>${u.phone ? `<div class="small muted">${esc(u.phone)}</div>` : ''}</td><td>${esc(u.email)}</td><td>${u.role}</td><td>${esc(u.batch || '')}</td><td>${esc(u.plan || '—')}</td><td>${u.role !== 'student' ? '—' : u.companyLimit || '∞'}</td><td>${u.role !== 'student' ? '—' : u.accessUntil === null ? 'Lifetime' : fmtDate(u.accessUntil) || '—'}</td><td>${accessPill(u)}</td><td class="small">${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : '<span class="muted">never</span>'}</td>
      <td><div class="btn-group" style="flex-wrap:nowrap">${isAdmin() ? `<button class="btn sm" data-edit="${u.id}">Edit</button><button class="btn sm" data-pay="${u.id}">Payment</button>` : `<button class="btn sm" data-edit="${u.id}">View</button>`}</div></td></tr>`).join('') || '<tr><td colspan="11" class="muted" style="text-align:center;padding:24px">No users match.</td></tr>'}</table></div>
    <div class="small muted" style="margin-top:8px">${list.length} of ${users.length} users</div>`;
  const upd = () => { f.q = $('#fq').value; f.role = $('#fr').value; f.access = $('#fa').value; f.batch = $('#fb').value; const pos = $('#fq').selectionStart; VIEWS.users().then(() => { const q = $('#fq'); q.focus(); q.setSelectionRange(pos, pos); }); };
  $('#fq').oninput = upd; ['#fr', '#fa', '#fb'].forEach(s => $(s).onchange = upd);
  if (isAdmin()) {
    const cnt = () => $('#selCount').textContent = $$('[data-sel]:checked').length + ' selected';
    $('#selAll').onchange = e => { $$('[data-sel]').forEach(c => c.checked = e.target.checked); cnt(); };
    $$('[data-sel]').forEach(c => c.onchange = cnt);
    $('#bulkGo').onclick = () => bulk($$('[data-sel]:checked').map(c => c.dataset.sel), $('#bulkAct').value);
    $('#exportU').onclick = () => download('studyqb-users-' + today() + '.csv', [['Name', 'Email', 'Phone', 'Role', 'Batch', 'Plan', 'Access until', 'Status', 'Last sign-in', 'Created'], ...list.map(u => [u.name, u.email, u.phone, u.role, u.batch, u.plan, u.accessUntil === null ? 'Lifetime' : u.accessUntil, u.status, u.lastLogin || '', u.created])].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'));
  }
  bindCommon();
};
async function bulk(ids, action) {
  if (!ids.length) return toast('Select some users first');
  if (!action) return toast('Choose a bulk action');
  const body = { ids, action };
  if (action === 'extend') { const d = prompt('Extend access by how many days?', '30'); if (!d) return; body.days = +d; }
  if (action === 'plan') { const names = CACHE.plans.map((p, i) => `${i + 1}. ${p.name}`).join('\n'); const n = prompt('Choose plan number:\n' + names); const pl = CACHE.plans[+n - 1]; if (!pl) return; body.planId = pl.id; }
  if (action === 'delete' && !confirm(`Delete ${ids.length} user(s)? This cannot be undone.`)) return;
  const r = await api('/api/admin/users/bulk', 'POST', body); toast(`${r.changed} user(s) updated`); VIEWS.users();
}
function planOpts(sel, blank = '— No plan —') { return `<option value="">${blank}</option>` + (CACHE.plans || []).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)} — ${p.price ? money(p.price) : 'Free'} · ${p.days ? p.days + ' days' : 'lifetime'} · ${p.companies ? p.companies + ' co.' : 'unlimited co.'}${p.active ? '' : ' (inactive)'}</option>`).join(''); }
async function userForm(id) {
  CACHE.plans ||= await api('/api/admin/plans'); CACHE.users ||= await api('/api/admin/users');
  const u = id ? CACHE.users.find(x => x.id === id) : { name: '', email: '', role: 'student', status: 'active', planId: '', accessUntil: '', batch: '', phone: '', notes: '' };
  const lifetime = u.accessUntil === null;
  openModal(`${head(id ? 'Edit user' : 'Add user')}<div class="m-body"><div class="form-grid">
    <div><label>Full name *</label><input id="uName" value="${esc(u.name)}" ${ro()}></div><div><label>Email (sign-in) *</label><input id="uEmail" type="email" value="${esc(u.email)}" ${ro()}></div>
    <div><label>Phone</label><input id="uPhone" value="${esc(u.phone || '')}" ${ro()}></div><div><label>Batch / class</label><input id="uBatch" value="${esc(u.batch || '')}" placeholder="e.g. Jan 2027 evening" ${ro()}></div>
    <div><label>Role</label><select id="uRole" ${ro()}>${[['student', 'Student'], ['instructor', 'Instructor (view admin panel)'], ['admin', 'Admin (full control)']].map(([k, n]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label>Status</label><select id="uStatus" ${ro()}><option value="active" ${u.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${u.status === 'suspended' ? 'selected' : ''}>Suspended (blocked)</option></select></div>
    <div><label>Plan</label><select id="uPlan" ${ro()}>${planOpts(u.planId)}</select></div><div><label>Company limit override (0 = use plan)</label><input id="uCo" type="number" min="0" value="${u.companyLimit && !(CACHE.plans.find(p => p.id === u.planId)?.companies === u.companyLimit) ? u.companyLimit : 0}" ${ro()}></div>
    <div><label>Access until</label><input id="uUntil" type="date" value="${u.accessUntil || ''}" ${lifetime ? 'disabled' : ''} ${ro()}><label class="switch small"><input type="checkbox" id="uLife" ${lifetime ? 'checked' : ''} ${ro()}> Lifetime access</label></div>
    ${!id ? `<div><label>Password</label><input id="uPw" placeholder="Leave blank to generate one" ${ro()}></div>` : ''}
    <div style="grid-column:1/-1"><label>Notes</label><textarea id="uNotes" rows="2" ${ro()}>${esc(u.notes || '')}</textarea></div></div>
    ${!id ? '<div class="hint">Choosing a plan sets <b>Access until</b> automatically (today + plan days) unless you pick a date yourself.</div>' : `<div class="small muted">Created ${fmtDate(u.created)} · last sign-in ${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'never'}</div>`}</div>
    <div class="m-foot"><div class="btn-group">${id && isAdmin() ? `<button class="btn danger" id="uDel">Delete</button><button class="btn" id="uReset">Reset password</button>` : ''}</div><span class="err" id="err"></span>${isAdmin() ? `<button class="btn primary" id="uSave">Save</button>` : '<button class="btn" data-close>Close</button>'}</div>`);
  if (!isAdmin()) return;
  $('#uLife').onchange = e => { $('#uUntil').disabled = e.target.checked; };
  let untilTouched = false; $('#uUntil').oninput = () => untilTouched = true;
  $('#uPlan').onchange = () => { const p = CACHE.plans.find(x => x.id === $('#uPlan').value); if (!p) return; $('#uLife').checked = !p.days; $('#uUntil').disabled = !p.days; if (p.days) { const d = new Date(); d.setDate(d.getDate() + p.days - 1); $('#uUntil').value = d.toISOString().slice(0, 10); untilTouched = true; } };
  $('#uSave').onclick = async () => {
    const body = { name: $('#uName').value, email: $('#uEmail').value, phone: $('#uPhone').value, batch: $('#uBatch').value, role: $('#uRole').value, status: $('#uStatus').value, planId: $('#uPlan').value, companyLimit: $('#uCo').value, notes: $('#uNotes').value, accessUntil: $('#uLife').checked ? null : $('#uUntil').value };
    if (!id && !untilTouched && !$('#uLife').checked && !$('#uUntil').value) delete body.accessUntil;
    if (!id) body.password = $('#uPw').value;
    try {
      const r = await api(id ? '/api/admin/users/' + id : '/api/admin/users', id ? 'PUT' : 'POST', body);
      if (r.tempPassword) showCreds([{ name: r.user.name, email: r.user.email, password: r.tempPassword }]); else { closeModal(); toast('Saved'); }
      CACHE.users = null; go(VIEW);
    } catch (e) { $('#err').textContent = e.message; }
  };
  if (id) {
    $('#uDel').onclick = async () => { if (!confirm(`Delete ${u.name}? They will no longer be able to sign in.`)) return; try { await api('/api/admin/users/' + id, 'DELETE'); closeModal(); toast('User deleted'); CACHE.users = null; go(VIEW); } catch (e) { $('#err').textContent = e.message; } };
    $('#uReset').onclick = async () => { if (!confirm('Generate a new password for ' + u.name + '? They will be signed out everywhere.')) return; try { const r = await api(`/api/admin/users/${id}/reset-password`, 'POST', {}); showCreds([{ name: u.name, email: u.email, password: r.tempPassword }]); } catch (e) { $('#err').textContent = e.message; } };
  }
}
function showCreds(list) {
  const text = list.map(c => `${c.name}\nEmail: ${c.email}\nPassword: ${c.password}\nSign in at: ${BASE}/`).join('\n\n');
  openModal(`${head('Sign-in details')}<div class="m-body"><p>Share these with the student. <b>They are shown only once.</b> The student can change the password after signing in.</p><div class="cred" id="credTxt">${esc(text)}</div></div>
    <div class="m-foot"><button class="btn" id="credCsv">Download CSV</button><button class="btn primary" id="credCopy">Copy</button></div>`, list.length > 3 ? '' : 'narrow');
  $('#credCopy').onclick = () => navigator.clipboard.writeText(text).then(() => toast('Copied'));
  $('#credCsv').onclick = () => download('studyqb-logins-' + today() + '.csv', 'Name,Email,Password\n' + list.map(c => [c.name, c.email, c.password].map(v => `"${v}"`).join(',')).join('\n'));
}
function importForm() {
  openModal(`${head('Import students from CSV')}<div class="m-body"><p class="small muted">Columns: <b>name, email</b> (required), and optionally <b>phone, batch, password</b>. A password is generated for anyone without one.</p>
    <input type="file" id="imFile" accept=".csv"><label style="margin-top:10px">…or paste</label><textarea id="imText" rows="7">name,email,phone,batch\nPriya Sharma,priya@example.com,9876543210,Jan 2027\nRahul Verma,rahul@example.com,,Jan 2027</textarea>
    <div class="form-grid" style="margin-top:12px"><div><label>Give everyone this plan</label><select id="imPlan">${planOpts('')}</select></div><div><label>Batch (if not in file)</label><input id="imBatch"></div></div></div>
    <div class="m-foot"><span class="err" id="err"></span><button class="btn primary" id="imGo">Import</button></div>`, '');
  $('#imFile').onchange = e => e.target.files[0]?.text().then(t => $('#imText').value = t);
  $('#imGo').onclick = async () => {
    const lines = $('#imText').value.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.trim().replace(/^"|"$/g, '')));
    const h = lines.shift().map(x => x.toLowerCase());
    const rows = lines.filter(l => l.some(Boolean)).map(l => Object.fromEntries(h.map((k, i) => [k, l[i] || ''])));
    try { const r = await api('/api/admin/users/import', 'POST', { rows, planId: $('#imPlan').value, batch: $('#imBatch').value }); CACHE.users = null; if (r.added.length) showCreds(r.added); else closeModal(); toast(`${r.added.length} added${r.skipped.length ? ', ' + r.skipped.length + ' skipped (invalid or already exists)' : ''}`); go('users'); }
    catch (e) { $('#err').textContent = e.message; }
  };
}
async function paymentForm(userId = '') {
  CACHE.plans = await api('/api/admin/plans'); CACHE.users = await api('/api/admin/users');
  openModal(`${head('Record a payment')}<div class="m-body"><div class="form-grid">
    <div style="grid-column:1/-1"><label>Student *</label><select id="pUser"><option value="">— choose —</option>${CACHE.users.filter(u => u.role === 'student').map(u => `<option value="${u.id}" ${u.id === userId ? 'selected' : ''}>${esc(u.name)} (${esc(u.email)})</option>`).join('')}</select></div>
    <div><label>Plan</label><select id="pPlan">${planOpts('', '— none (just record money) —')}</select></div><div><label>Amount (${esc(CONF.currency)})</label><input id="pAmt" type="number" step="0.01"></div>
    <div><label>Method</label><select id="pMethod">${['UPI', 'Cash', 'Bank transfer', 'Card', 'Cheque', 'Online gateway', 'Other'].map(m => `<option>${m}</option>`).join('')}</select></div><div><label>Reference / transaction ID</label><input id="pRef"></div>
    <div><label>Payment date</label><input id="pDate" type="date" value="${today()}"></div><div><label class="switch" style="margin-top:22px"><input type="checkbox" id="pGrant" checked> Give / extend access for the plan</label></div>
    <div style="grid-column:1/-1"><label>Note</label><input id="pNote"></div></div><div class="hint" id="pHint">Choose a plan to see how access will change.</div></div>
    <div class="m-foot"><span class="err" id="err"></span><button class="btn primary" id="pSave">Save payment</button></div>`, '');
  const hint = () => { const u = CACHE.users.find(x => x.id === $('#pUser').value), p = CACHE.plans.find(x => x.id === $('#pPlan').value); if (p && !$('#pAmt').value) $('#pAmt').value = p.price; $('#pHint').innerHTML = !u ? 'Choose a student.' : !p ? `Current access: ${u.accessUntil === null ? 'lifetime' : u.accessUntil ? 'until ' + fmtDate(u.accessUntil) : 'none'}.` : p.days ? `Access will be extended by <b>${p.days} days</b> (from ${u.accessUntil && u.accessUntil >= today() ? 'the current end date ' + fmtDate(u.accessUntil) : 'today'}).` : 'Access will become <b>lifetime</b>.'; };
  $('#pUser').onchange = hint; $('#pPlan').onchange = () => { $('#pAmt').value = ''; hint(); }; hint();
  $('#pSave').onclick = async () => { try { const r = await api('/api/admin/payments', 'POST', { userId: $('#pUser').value, planId: $('#pPlan').value, amount: $('#pAmt').value, method: $('#pMethod').value, ref: $('#pRef').value, date: $('#pDate').value, note: $('#pNote').value, grantAccess: $('#pGrant').checked }); closeModal(); toast(`Payment saved · access ${r.user.accessUntil === null ? 'lifetime' : 'until ' + fmtDate(r.user.accessUntil)}`); CACHE.users = null; go(VIEW); } catch (e) { $('#err').textContent = e.message; } };
}
VIEWS.plans = async () => {
  const plans = CACHE.plans = await api('/api/admin/plans'); const users = await api('/api/admin/users');
  $('#view').innerHTML = `<div class="page-head"><h1>Plans & pricing</h1>${isAdmin() ? '<button class="btn primary" data-plan="">＋ New plan</button>' : ''}</div>
    <div class="hint">Plans marked <b>Public</b> are shown to students on the sign-in and "access expired" screens. Plan days = how long access lasts (0 = lifetime).</div>
    <div class="row">${plans.map(p => `<div class="card plan-card" style="${p.active ? '' : 'opacity:.55'}"><div style="display:flex;justify-content:space-between;gap:8px"><h2 style="margin:0">${esc(p.name)}</h2><span>${p.public ? pill('Public', 'Paid') : pill('Hidden', '')}${p.active ? '' : ' ' + pill('Inactive', 'Overdue')}</span></div>
      <div class="price">${p.price ? money(p.price) : 'Free'}</div><div class="muted small">${p.days ? p.days + ' days access' : 'Lifetime access'} · ${p.companies ? p.companies + ' compan' + (p.companies === 1 ? 'y' : 'ies') : 'unlimited companies'} · ${users.filter(u => u.planId === p.id).length} user(s)</div><p>${esc(p.desc)}</p>
      <ul>${String(p.features || '').split('|').filter(Boolean).map(f => `<li>${esc(f)}</li>`).join('')}</ul>${isAdmin() ? `<button class="btn" data-plan="${p.id}">Edit plan</button>` : ''}</div>`).join('')}</div>`;
  bindCommon();
};
function planForm(id) {
  const p = id ? CACHE.plans.find(x => x.id === id) : { name: '', price: 0, days: 30, companies: 1, desc: '', features: '', active: true, public: true };
  openModal(`${head(id ? 'Edit plan' : 'New plan')}<div class="m-body"><div class="form-grid">
    <div><label>Plan name *</label><input id="plName" value="${esc(p.name)}"></div><div><label>Price (${esc(CONF.currency)})</label><input id="plPrice" type="number" step="0.01" value="${p.price}"></div>
    <div><label>Access days (0 = lifetime)</label><input id="plDays" type="number" value="${p.days}"></div><div><label>Practice companies (0 = unlimited)</label><input id="plCo" type="number" value="${p.companies || 0}"></div><div style="grid-column:1/-1"><label>Short description</label><input id="plDesc" value="${esc(p.desc)}"></div>
    <div style="grid-column:1/-1"><label>Features (one per line)</label><textarea id="plFeat" rows="4">${esc(String(p.features || '').split('|').join('\n'))}</textarea></div>
    <label class="switch"><input type="checkbox" id="plAct" ${p.active ? 'checked' : ''}> Active (can be assigned)</label><label class="switch"><input type="checkbox" id="plPub" ${p.public ? 'checked' : ''}> Public (show on pricing)</label></div></div>
    <div class="m-foot"><div>${id ? '<button class="btn danger" id="plDel">Delete</button>' : ''}</div><span class="err" id="err"></span><button class="btn primary" id="plSave">Save plan</button></div>`);
  $('#plSave').onclick = async () => { try { await api(id ? '/api/admin/plans/' + id : '/api/admin/plans', id ? 'PUT' : 'POST', { name: $('#plName').value, price: $('#plPrice').value, days: $('#plDays').value, companies: $('#plCo').value, desc: $('#plDesc').value, features: $('#plFeat').value.split('\n').map(s => s.trim()).filter(Boolean).join('|'), active: $('#plAct').checked, public: $('#plPub').checked }); closeModal(); toast('Plan saved'); go('plans'); } catch (e) { $('#err').textContent = e.message; } };
  if (id) $('#plDel').onclick = async () => { if (!confirm('Delete this plan?')) return; try { await api('/api/admin/plans/' + id, 'DELETE'); closeModal(); go('plans'); } catch (e) { $('#err').textContent = e.message; } };
}
VIEWS.payments = async () => {
  const pays = await api('/api/admin/payments');
  const total = pays.reduce((s, x) => s + (+x.amount || 0), 0);
  $('#view').innerHTML = `<div class="page-head"><h1>Payments</h1><div class="btn-group"><button class="btn" id="expP">⬇ Export CSV</button>${isAdmin() ? '<button class="btn primary" data-pay="">＋ Record payment</button>' : ''}</div></div>
    <div class="hint">Record each fee received (UPI, cash, bank transfer…). Choosing a plan automatically gives or extends the student's access.</div>
    <div class="tbl-wrap"><table><tr><th>Date</th><th>Student</th><th>Plan</th><th>Method</th><th>Reference</th><th>Recorded by</th><th class="num">Amount</th><th></th></tr>
    ${pays.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.userName)}</td><td>${esc(x.planName)}</td><td>${esc(x.method)}</td><td>${esc(x.ref)}</td><td class="small">${esc(x.by)}</td><td class="num">${money(x.amount)}</td><td>${isAdmin() ? `<button class="btn sm danger" data-delpay="${x.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No payments recorded yet.</td></tr>'}
    <tr class="total"><td colspan="6">Total</td><td class="num">${money(total)}</td><td></td></tr></table></div>`;
  $('#expP').onclick = () => download('studyqb-payments-' + today() + '.csv', [['Date', 'Student', 'Plan', 'Method', 'Reference', 'Amount', 'Currency', 'Recorded by', 'Note'], ...pays.map(x => [x.date, x.userName, x.planName, x.method, x.ref, x.amount, x.currency, x.by, x.note])].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'));
  $$('[data-delpay]').forEach(b => b.onclick = async () => { if (!confirm('Delete this payment record? (Access already given is not changed.)')) return; await api('/api/admin/payments/' + b.dataset.delpay, 'DELETE'); go('payments'); });
  bindCommon();
};
VIEWS.settings = async () => {
  const s = await api('/api/admin/settings');
  $('#view').innerHTML = `<h1>Settings</h1><div class="card" style="max-width:760px"><div class="form-grid">
    <div><label>Institute name</label><input id="sInst" value="${esc(s.institute)}" ${ro()}></div><div><label>Currency code</label><select id="sCur" ${ro()}>${['INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'SGD', 'CAD', 'NZD'].map(c => `<option ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div><label>Support email</label><input id="sEmail" value="${esc(s.supportEmail)}" ${ro()}></div><div><label>Support phone / WhatsApp</label><input id="sPhone" value="${esc(s.supportPhone)}" ${ro()}></div>
    <div style="grid-column:1/-1"><label>How to pay (shown to students when access expires)</label><textarea id="sPay" rows="3" ${ro()}>${esc(s.paymentInfo)}</textarea></div>
    <label class="switch"><input type="checkbox" id="sSign" ${s.selfSignup ? 'checked' : ''} ${ro()}> Allow students to create their own account</label>
    <div><label>Free trial days for self sign-up (0 = none)</label><input id="sTrial" type="number" value="${s.trialDays}" ${ro()}></div></div>
    ${isAdmin() ? '<button class="btn primary" id="sSave">Save settings</button>' : ''}</div>
    <div class="card" style="max-width:760px;margin-top:18px"><h2>My account</h2><div class="form-grid"><div><label>Current password</label><input id="mCur" type="password"></div><div><label>New password (min 8)</label><input id="mNew" type="password"></div></div><button class="btn" id="mSave">Change my password</button> <span class="err" id="mErr"></span></div>`;
  if (isAdmin()) $('#sSave').onclick = async () => { CONF = { ...CONF, ...await api('/api/admin/settings', 'PUT', { institute: $('#sInst').value, currency: $('#sCur').value, supportEmail: $('#sEmail').value, supportPhone: $('#sPhone').value, paymentInfo: $('#sPay').value, selfSignup: $('#sSign').checked, trialDays: $('#sTrial').value }) }; toast('Settings saved'); };
  $('#mSave').onclick = async () => { try { await api('/api/me/password', 'POST', { current: $('#mCur').value, password: $('#mNew').value }); toast('Password changed'); $('#mCur').value = $('#mNew').value = ''; $('#mErr').textContent = ''; } catch (e) { $('#mErr').textContent = e.message; } };
};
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
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); }
boot();
