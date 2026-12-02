/* StudyQB server — accounts, access control, plans/pricing, payments and admin API.
   Zero dependencies: needs only Node.js 18+.  Run:  node server/server.js
   Env: PORT (default 8080), DATA_DIR (default server/data), APP_DIR (default repo root). */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const APP_DIR = path.resolve(process.env.APP_DIR || path.join(__dirname, '..'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SESSION_DAYS = 30;

/* ---------------- Storage (JSON file, atomic writes) ---------------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
let db;
function loadDb() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = null; }
  db = db || {};
  db.settings = { institute: 'StudyQB Academy', currency: 'INR', selfSignup: true, trialDays: 7, supportEmail: '', supportPhone: '', paymentInfo: 'Pay by UPI / bank transfer and send the reference to your instructor.', ...db.settings };
  for (const k of ['users', 'plans', 'payments', 'audit']) db[k] ||= [];
  db.sessions ||= {};
  if (!db.plans.length) db.plans = defaultPlans();
}
/* Default price list (INR): duration × number of practice companies */
function defaultPlans() {
  const P = [[60, 1, 4989], [90, 1, 9978], [60, 5, 17670], [90, 5, 26505], [60, 10, 34224], [90, 10, 51336], [60, 25, 81840], [90, 25, 122760], [30, 50, 79050], [60, 50, 158100]];
  const label = d => d === 30 ? '1 month' : (d / 30) + ' months';
  return [{ id: uid(), name: 'Free trial', price: 0, days: 7, companies: 1, desc: 'Try StudyQB with one practice company.', features: 'All modules|1 practice company', active: true, public: false },
    ...P.map(([days, companies, price]) => ({ id: uid(), name: `${label(days)} · ${companies} ${companies === 1 ? 'company' : 'companies'}`, price, days, companies, desc: `${label(days)} of full access for up to ${companies} practice ${companies === 1 ? 'company' : 'companies'}.`, features: `All modules|Up to ${companies} practice ${companies === 1 ? 'company' : 'companies'}|Desktop app (Windows & Mac)`, active: true, public: true }))];
}
let saveTimer = null;
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, DB_FILE);
  }, 50);
}
function flushDb() { clearTimeout(saveTimer); fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); }

/* ---------------- Helpers ---------------- */
function uid() { return crypto.randomBytes(8).toString('hex'); }
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const normEmail = e => String(e || '').trim().toLowerCase();
const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(pw), salt, 64).toString('hex') };
}
function checkPassword(user, pw) {
  const h = crypto.scryptSync(String(pw), user.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(user.hash, 'hex'));
}
const tokenHash = t => crypto.createHash('sha256').update(t).digest('hex');
function publicUser(u) {
  if (!u) return null;
  const { hash, salt, ...rest } = u;
  const plan = db.plans.find(p => p.id === u.planId);
  return { ...rest, plan: plan?.name || '', companyLimit: u.role === 'student' ? (+u.companyLimit || +plan?.companies || 0) : 0, access: accessOf(u) };
}
/** Access rule: admins/instructors always; students need status active and accessUntil empty (unlimited) or >= today. */
function accessOf(u) {
  if (u.status === 'suspended') return { ok: false, reason: 'suspended' };
  if (u.role === 'admin' || u.role === 'instructor') return { ok: true, until: null };
  if (u.accessUntil === null || u.accessUntil === '') return { ok: true, until: null };
  if (!u.accessUntil) return { ok: false, reason: 'no-plan' };
  return u.accessUntil >= today() ? { ok: true, until: u.accessUntil, daysLeft: Math.round((new Date(u.accessUntil) - new Date(today())) / 864e5) } : { ok: false, reason: 'expired', until: u.accessUntil };
}
function audit(by, action, detail) {
  db.audit.unshift({ when: now(), by: by ? `${by.name} <${by.email}>` : 'system', action, detail });
  db.audit = db.audit.slice(0, 3000);
}
function newUser({ name, email, password, role = 'student', planId = '', accessUntil, batch = '', phone = '', notes = '' }) {
  const { salt, hash } = hashPassword(password);
  return { id: uid(), name: String(name).trim(), email: normEmail(email), phone, batch, notes, role, status: 'active', planId, accessUntil: accessUntil === undefined ? '' : accessUntil, salt, hash, created: now(), lastLogin: null, mustChangePassword: false };
}
function randomPassword() { return crypto.randomBytes(6).toString('base64').replace(/[+/=]/g, 'x'); }

/* ---------------- HTTP plumbing ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
function send(res, code, obj, headers = {}) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', ...CORS, ...headers });
  res.end(body);
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS' };
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''; req.on('data', c => { data += c; if (data.length > 5e6) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => { if (!data) return resolve({}); try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON')); } });
  });
}
function serveStatic(req, res, urlPath) {
  if (urlPath === '/admin' || urlPath === '/admin/') urlPath = '/admin/index.html';
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const file = path.normalize(path.join(APP_DIR, decodeURIComponent(urlPath)));
  const rel = path.relative(APP_DIR, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || /(^|[\\/])(server|desktop|\.git|node_modules)([\\/]|$)/.test(rel) || path.basename(file).startsWith('.')) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}
/* simple login rate limit: 10 failures / 15 min per IP+email */
const fails = new Map();
function limited(key) { const f = fails.get(key); return f && f.n >= 10 && Date.now() - f.t < 15 * 60e3; }
function failed(key) { const f = fails.get(key) || { n: 0, t: Date.now() }; if (Date.now() - f.t > 15 * 60e3) { f.n = 0; f.t = Date.now(); } f.n++; fails.set(key, f); }

function authUser(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (!m) return null;
  const s = db.sessions[tokenHash(m[1])]; if (!s || s.exp < Date.now()) return null;
  return db.users.find(u => u.id === s.userId) || null;
}
function createSession(u) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[tokenHash(token)] = { userId: u.id, exp: Date.now() + SESSION_DAYS * 864e5, created: now() };
  for (const [k, s] of Object.entries(db.sessions)) if (s.exp < Date.now()) delete db.sessions[k];
  return token;
}

/* ---------------- API ---------------- */
async function api(req, res, p, q) {
  const M = req.method, me = authUser(req);
  const body = ['POST', 'PUT'].includes(M) ? await readBody(req) : {};
  const need = (cond, code, msg) => { if (!cond) { const e = new Error(msg); e.code = code; throw e; } };
  const isAdmin = me?.role === 'admin', isStaff = isAdmin || me?.role === 'instructor';
  const S = db.settings;
  let m;

  // public
  if (p === '/api/health') return send(res, 200, { ok: true, time: now() });
  if (p === '/api/config' && M === 'GET') return send(res, 200, { institute: S.institute, currency: S.currency, selfSignup: S.selfSignup, trialDays: S.trialDays, supportEmail: S.supportEmail, supportPhone: S.supportPhone, paymentInfo: S.paymentInfo, needsSetup: !db.users.length });
  if (p === '/api/plans' && M === 'GET') return send(res, 200, db.plans.filter(x => x.active && x.public).map(({ id, name, price, days, companies, desc, features }) => ({ id, name, price, days, companies: companies || 0, desc, features, currency: S.currency })));
  if (p === '/api/setup' && M === 'POST') {
    need(!db.users.length, 400, 'Setup already done');
    need(body.name && validEmail(normEmail(body.email)) && String(body.password || '').length >= 8, 400, 'Name, a valid email and a password of at least 8 characters are required');
    const u = newUser({ ...body, role: 'admin', accessUntil: null });
    db.users.push(u); if (body.institute) S.institute = String(body.institute).trim(); audit(u, 'Setup', 'First admin created'); saveDb();
    return send(res, 200, { token: createSession(u), user: publicUser(u) });
  }
  if (p === '/api/register' && M === 'POST') {
    need(S.selfSignup, 403, 'Self sign-up is turned off. Ask your instructor for an account.');
    const email = normEmail(body.email);
    need(body.name && validEmail(email), 400, 'Enter your name and a valid email');
    need(String(body.password || '').length >= 8, 400, 'Password must be at least 8 characters');
    need(!db.users.some(u => u.email === email), 409, 'An account with this email already exists');
    const trial = +S.trialDays || 0;
    const u = newUser({ ...body, email, role: 'student', planId: db.plans.find(x => x.price === 0 && x.active)?.id || '', accessUntil: trial ? addDays(today(), trial - 1) : '' });
    u.phone = String(body.phone || ''); db.users.push(u); audit(u, 'Registered', email); saveDb();
    return send(res, 200, { token: createSession(u), user: publicUser(u) });
  }
  if (p === '/api/login' && M === 'POST') {
    const email = normEmail(body.email), key = (req.socket.remoteAddress || '') + '|' + email;
    need(!limited(key), 429, 'Too many attempts. Try again in 15 minutes.');
    const u = db.users.find(x => x.email === email);
    if (!u || !checkPassword(u, body.password || '')) { failed(key); need(false, 401, 'Wrong email or password'); }
    fails.delete(key); u.lastLogin = now(); audit(u, 'Signed in', u.email); saveDb();
    return send(res, 200, { token: createSession(u), user: publicUser(u) });
  }

  // signed-in
  need(me, 401, 'Please sign in');
  if (p === '/api/logout' && M === 'POST') { const t = /^Bearer (.+)$/.exec(req.headers.authorization)[1]; delete db.sessions[tokenHash(t)]; saveDb(); return send(res, 200, { ok: true }); }
  if (p === '/api/me' && M === 'GET') return send(res, 200, { user: publicUser(me) });
  if (p === '/api/me/password' && M === 'POST') {
    need(checkPassword(me, body.current || ''), 400, 'Current password is wrong');
    need(String(body.password || '').length >= 8, 400, 'New password must be at least 8 characters');
    Object.assign(me, hashPassword(body.password), { mustChangePassword: false }); audit(me, 'Changed password', ''); saveDb();
    return send(res, 200, { ok: true });
  }

  // staff (admin + instructor): read; admin: write
  need(isStaff, 403, 'Admins only');
  if (p === '/api/admin/stats') {
    const st = db.users.filter(u => u.role === 'student'), act = st.filter(u => accessOf(u).ok);
    const soon = act.filter(u => u.accessUntil && u.accessUntil <= addDays(today(), 7));
    const month = today().slice(0, 7);
    return send(res, 200, { users: db.users.length, students: st.length, active: act.length, expired: st.filter(u => accessOf(u).reason === 'expired').length, suspended: db.users.filter(u => u.status === 'suspended').length, expiringSoon: soon.length,
      revenueTotal: db.payments.reduce((s, x) => s + (+x.amount || 0), 0), revenueMonth: db.payments.filter(x => (x.date || '').startsWith(month)).reduce((s, x) => s + (+x.amount || 0), 0),
      signups30: db.users.filter(u => u.created >= addDays(today(), -30)).length, activeToday: db.users.filter(u => (u.lastLogin || '').startsWith(today())).length, currency: S.currency });
  }
  if (p === '/api/admin/users' && M === 'GET') return send(res, 200, db.users.map(publicUser));
  if (p === '/api/admin/audit' && M === 'GET') return send(res, 200, db.audit.slice(0, 500));
  if (p === '/api/admin/plans' && M === 'GET') return send(res, 200, db.plans);
  if (p === '/api/admin/payments' && M === 'GET') return send(res, 200, db.payments.map(x => ({ ...x, userName: db.users.find(u => u.id === x.userId)?.name || '(deleted)', planName: db.plans.find(pl => pl.id === x.planId)?.name || '' })));
  if (p === '/api/admin/settings' && M === 'GET') return send(res, 200, S);

  need(isAdmin, 403, 'Only admins can make changes');
  if (p === '/api/admin/users' && M === 'POST') {
    const email = normEmail(body.email);
    need(body.name && validEmail(email), 400, 'Name and a valid email are required');
    need(!db.users.some(u => u.email === email), 409, 'Email already in use');
    const pw = body.password || randomPassword();
    need(pw.length >= 8, 400, 'Password must be at least 8 characters');
    const plan = db.plans.find(x => x.id === body.planId);
    const until = body.accessUntil !== undefined ? body.accessUntil : plan ? (plan.days ? addDays(today(), plan.days - 1) : null) : '';
    const u = newUser({ ...body, email, password: pw, accessUntil: until }); u.mustChangePassword = !body.password;
    db.users.push(u); audit(me, 'Added user', `${u.name} <${u.email}> (${u.role})`); saveDb();
    return send(res, 200, { user: publicUser(u), tempPassword: body.password ? undefined : pw });
  }
  if (p === '/api/admin/users/import' && M === 'POST') {
    const out = { added: [], skipped: [] };
    for (const r of body.rows || []) {
      const email = normEmail(r.email);
      if (!r.name || !validEmail(email) || db.users.some(u => u.email === email)) { out.skipped.push(r.email || r.name || '?'); continue; }
      const plan = db.plans.find(x => x.id === body.planId); const pw = r.password || randomPassword();
      const u = newUser({ name: r.name, email, password: pw, role: 'student', batch: r.batch || body.batch || '', phone: r.phone || '', planId: plan?.id || '', accessUntil: plan ? (plan.days ? addDays(today(), plan.days - 1) : null) : '' });
      u.mustChangePassword = true; db.users.push(u); out.added.push({ name: u.name, email: u.email, password: pw });
    }
    audit(me, 'Imported users', `${out.added.length} added, ${out.skipped.length} skipped`); saveDb();
    return send(res, 200, out);
  }
  if ((m = /^\/api\/admin\/users\/([a-f0-9]+)(\/reset-password)?$/.exec(p))) {
    const u = db.users.find(x => x.id === m[1]); need(u, 404, 'User not found');
    if (m[2] && M === 'POST') { const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters'); Object.assign(u, hashPassword(pw), { mustChangePassword: !body.password }); for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k]; audit(me, 'Reset password', u.email); saveDb(); return send(res, 200, { tempPassword: pw }); }
    if (M === 'PUT') {
      if (body.email !== undefined) { const e = normEmail(body.email); need(validEmail(e), 400, 'Invalid email'); need(!db.users.some(x => x.email === e && x.id !== u.id), 409, 'Email already in use'); u.email = e; }
      for (const k of ['name', 'phone', 'batch', 'notes', 'planId']) if (body[k] !== undefined) u[k] = String(body[k]);
      if (body.companyLimit !== undefined) u.companyLimit = Math.max(0, +body.companyLimit || 0);
      if (body.role !== undefined) { need(['admin', 'instructor', 'student'].includes(body.role), 400, 'Invalid role'); need(!(u.id === me.id && body.role !== 'admin'), 400, 'You cannot remove your own admin role'); u.role = body.role; }
      if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); need(!(u.id === me.id && body.status === 'suspended'), 400, 'You cannot suspend yourself'); u.status = body.status; if (u.status === 'suspended') for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k]; }
      if (body.accessUntil !== undefined) u.accessUntil = body.accessUntil;
      audit(me, 'Edited user', `${u.email}: ${Object.keys(body).join(', ')}`); saveDb();
      return send(res, 200, { user: publicUser(u) });
    }
    if (M === 'DELETE') {
      need(u.id !== me.id, 400, 'You cannot delete yourself');
      db.users = db.users.filter(x => x.id !== u.id); for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
      audit(me, 'Deleted user', u.email); saveDb(); return send(res, 200, { ok: true });
    }
  }
  if (p === '/api/admin/users/bulk' && M === 'POST') {
    const ids = new Set(body.ids || []); let n = 0;
    for (const u of db.users.filter(x => ids.has(x.id) && x.id !== me.id)) {
      if (body.action === 'suspend') u.status = 'suspended';
      if (body.action === 'activate') u.status = 'active';
      if (body.action === 'extend') { const base = u.accessUntil && u.accessUntil >= today() ? u.accessUntil : today(); u.accessUntil = addDays(base, +body.days || 30); }
      if (body.action === 'plan') { const pl = db.plans.find(x => x.id === body.planId); if (pl) { u.planId = pl.id; u.accessUntil = pl.days ? addDays(today(), pl.days - 1) : null; } }
      if (body.action === 'delete') { db.users = db.users.filter(x => x.id !== u.id); }
      n++;
    }
    audit(me, 'Bulk ' + body.action, `${n} users`); saveDb(); return send(res, 200, { changed: n });
  }
  if (p === '/api/admin/plans' && M === 'POST') {
    need(body.name, 400, 'Plan name is required');
    const pl = { id: uid(), name: String(body.name), price: +body.price || 0, days: +body.days || 0, companies: Math.max(0, +body.companies || 0), desc: String(body.desc || ''), features: String(body.features || ''), active: body.active !== false, public: body.public !== false };
    db.plans.push(pl); audit(me, 'Added plan', pl.name); saveDb(); return send(res, 200, pl);
  }
  if ((m = /^\/api\/admin\/plans\/([a-f0-9]+)$/.exec(p))) {
    const pl = db.plans.find(x => x.id === m[1]); need(pl, 404, 'Plan not found');
    if (M === 'PUT') { for (const k of ['name', 'desc', 'features']) if (body[k] !== undefined) pl[k] = String(body[k]); for (const k of ['price', 'days', 'companies']) if (body[k] !== undefined) pl[k] = +body[k] || 0; for (const k of ['active', 'public']) if (body[k] !== undefined) pl[k] = !!body[k]; audit(me, 'Edited plan', pl.name); saveDb(); return send(res, 200, pl); }
    if (M === 'DELETE') { need(!db.users.some(u => u.planId === pl.id), 400, 'Users are on this plan — make it inactive instead'); db.plans = db.plans.filter(x => x.id !== pl.id); audit(me, 'Deleted plan', pl.name); saveDb(); return send(res, 200, { ok: true }); }
  }
  if (p === '/api/admin/payments' && M === 'POST') {
    const u = db.users.find(x => x.id === body.userId); need(u, 400, 'Choose a user');
    const pl = db.plans.find(x => x.id === body.planId);
    const pay = { id: uid(), userId: u.id, planId: pl?.id || '', amount: +body.amount || 0, currency: S.currency, method: String(body.method || 'UPI'), ref: String(body.ref || ''), date: body.date || today(), note: String(body.note || ''), by: me.email, created: now() };
    db.payments.unshift(pay);
    if (pl && body.grantAccess !== false) { u.planId = pl.id; if (!pl.days) u.accessUntil = null; else { const base = u.accessUntil && u.accessUntil >= today() ? addDays(u.accessUntil, 1) : today(); u.accessUntil = addDays(base, pl.days - 1); } if (u.status === 'suspended') u.status = 'active'; }
    audit(me, 'Recorded payment', `${u.email}: ${pay.amount} ${pay.currency} (${pl?.name || 'no plan'})`); saveDb();
    return send(res, 200, { payment: pay, user: publicUser(u) });
  }
  if ((m = /^\/api\/admin\/payments\/([a-f0-9]+)$/.exec(p)) && M === 'DELETE') { db.payments = db.payments.filter(x => x.id !== m[1]); audit(me, 'Deleted payment', m[1]); saveDb(); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/settings' && M === 'PUT') {
    for (const k of ['institute', 'currency', 'supportEmail', 'supportPhone', 'paymentInfo']) if (body[k] !== undefined) S[k] = String(body[k]);
    if (body.selfSignup !== undefined) S.selfSignup = !!body.selfSignup; if (body.trialDays !== undefined) S.trialDays = Math.max(0, +body.trialDays || 0);
    audit(me, 'Changed settings', Object.keys(body).join(', ')); saveDb(); return send(res, 200, S);
  }
  need(false, 404, 'Unknown API route');
}

/* ---------------- Server ---------------- */
loadDb();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (url.pathname.startsWith('/api/')) {
    try { await api(req, res, url.pathname.replace(/\/+$/, ''), url.searchParams); }
    catch (e) { send(res, e.code || 500, { error: e.code ? e.message : 'Server error' }); if (!e.code) console.error(e); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  serveStatic(req, res, url.pathname);
});
if (require.main === module) {
  server.listen(PORT, () => console.log(`StudyQB server running on http://localhost:${PORT}  (admin: http://localhost:${PORT}/admin)  data: ${DB_FILE}`));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flushDb(); process.exit(0); });
}
module.exports = { server, loadDb, flushDb };
