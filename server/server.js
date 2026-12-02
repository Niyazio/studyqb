/* StudyQB server — accounts, access control, student & institute plans, plan requests, payments and admin API.
   Zero dependencies: needs only Node.js 18+.  Run:  node server/server.js
   Env: PORT (default 8080), DATA_DIR (default server/data), APP_DIR (default repo root),
        ADMIN_EMAIL (the only email allowed to be the main admin). */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const APP_DIR = path.resolve(process.env.APP_DIR || path.join(__dirname, '..'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || 'niyazio.com@gmail.com').trim().toLowerCase();
const SESSION_DAYS = 30;
const SERVERLESS = !!process.env.VERCEL; // on Vercel the database lives in private Blob storage (see api/handler.js)

/* ---------------- Storage: JSON file (normal server) or in-memory per request (serverless) ---------------- */
if (!SERVERLESS) fs.mkdirSync(DATA_DIR, { recursive: true });
let db, dirty = false;
function loadDb() {
  let raw = null;
  if (!SERVERLESS) try { raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { raw = null; }
  setDb(raw);
}
/** Normalise a raw database object (or null for a brand-new one). */
function setDb(raw) {
  dirty = !raw;
  db = raw || {};
  db.settings = { institute: 'StudyQB', currency: 'INR', selfSignup: false, supportEmail: '', supportPhone: '', paymentInfo: 'Pay by UPI or bank transfer and share the payment reference. Your access is activated after the payment is confirmed.', ...db.settings };
  delete db.settings.trialDays;
  for (const k of ['users', 'plans', 'payments', 'audit', 'institutes', 'requests']) db[k] ||= [];
  db.sessions ||= {};
  if (!db.plans.length) db.plans = defaultPlans();
  db.plans = db.plans.filter(p => !(p.price === 0 && /trial/i.test(p.name) && !db.users.some(u => u.planId === p.id)));
  for (const p of db.plans) { p.audience ||= 'student'; p.companies ??= 0; p.seats ??= 0; delete p.public; }
}
/* Default student price list (INR): duration × number of practice companies */
function defaultPlans() {
  const P = [[60, 1, 4989], [90, 1, 9978], [60, 5, 17670], [90, 5, 26505], [60, 10, 34224], [90, 10, 51336], [60, 25, 81840], [90, 25, 122760], [30, 50, 79050], [60, 50, 158100]];
  const label = d => d === 30 ? '1 month' : (d / 30) + ' months';
  const co = c => `${c} ${c === 1 ? 'company' : 'companies'}`;
  return P.map(([days, companies, price]) => ({ id: uid(), audience: 'student', name: `${label(days)} · ${co(companies)}`, price, days, companies, seats: 0, desc: `${label(days)} of full access for up to ${co(companies)}.`, features: `All modules|Up to ${co(companies)}|Desktop app (Windows & Mac)`, active: true }));
}
let saveTimer = null;
function saveDb() {
  dirty = true;
  if (SERVERLESS) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db, null, 1)); fs.renameSync(tmp, DB_FILE); }, 50);
}
function flushDb() { if (SERVERLESS) return; clearTimeout(saveTimer); fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); }

/* ---------------- Helpers ---------------- */
function uid() { return crypto.randomBytes(8).toString('hex'); }
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const normEmail = e => String(e || '').trim().toLowerCase();
const validEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) { return { salt, hash: crypto.scryptSync(String(pw), salt, 64).toString('hex') }; }
function checkPassword(user, pw) { return crypto.timingSafeEqual(crypto.scryptSync(String(pw), user.salt, 64), Buffer.from(user.hash, 'hex')); }
const tokenHash = t => crypto.createHash('sha256').update(t).digest('hex');
const planOf = id => db.plans.find(p => p.id === id);
const instOf = id => db.institutes.find(i => i.id === id);
const seatsUsed = instId => db.users.filter(u => u.instituteId === instId && u.role === 'student').length;
/** Extend an access-until date by a plan's days (0 days = lifetime → null). */
function extendUntil(cur, days) { if (!days) return null; const base = cur && cur >= today() ? addDays(cur, 1) : today(); return addDays(base, days - 1); }
function untilAccess(status, until, noPlanReason = 'no-plan') {
  if (status === 'suspended') return { ok: false, reason: 'suspended' };
  if (until === null) return { ok: true, until: null };
  if (!until) return { ok: false, reason: noPlanReason };
  return until >= today() ? { ok: true, until, daysLeft: Math.round((new Date(until) - new Date(today())) / 864e5) } : { ok: false, reason: 'expired', until };
}
/** Access: admin/instructor always. Institute students & managers follow the institute. Individual students follow their own plan. */
function accessOf(u) {
  if (u.status === 'suspended') return { ok: false, reason: 'suspended' };
  if (u.role === 'admin' || u.role === 'instructor') return { ok: true, until: null };
  if (u.instituteId) {
    const inst = instOf(u.instituteId); if (!inst) return { ok: false, reason: 'no-plan' };
    const a = untilAccess(inst.status, inst.accessUntil);
    return a.ok ? a : { ...a, reason: 'institute-' + a.reason };
  }
  return untilAccess('active', u.accessUntil);
}
function companyLimitOf(u) {
  if (u.role !== 'student') return 0;
  if (+u.companyLimit) return +u.companyLimit;
  if (u.instituteId) return +planOf(instOf(u.instituteId)?.planId)?.companies || 0;
  return +planOf(u.planId)?.companies || 0;
}
function publicUser(u) {
  if (!u) return null;
  const { hash, salt, ...rest } = u, inst = instOf(u.instituteId);
  return { ...rest, plan: (inst ? planOf(inst.planId)?.name : planOf(u.planId)?.name) || '', instituteName: inst?.name || '', companyLimit: companyLimitOf(u), access: accessOf(u) };
}
function publicInstitute(i) {
  const manager = db.users.find(u => u.instituteId === i.id && u.role === 'manager');
  return { ...i, plan: planOf(i.planId)?.name || '', seatsUsed: seatsUsed(i.id), manager: manager ? { id: manager.id, name: manager.name, email: manager.email } : null, access: untilAccess(i.status, i.accessUntil) };
}
function audit(by, action, detail) { db.audit.unshift({ when: now(), by: by ? `${by.name} <${by.email}>` : 'system', action, detail }); db.audit = db.audit.slice(0, 3000); }
function newUser({ name, email, password, role = 'student', planId = '', accessUntil = '', batch = '', phone = '', notes = '', instituteId = '' }) {
  const { salt, hash } = hashPassword(password);
  return { id: uid(), name: String(name).trim(), email: normEmail(email), phone: String(phone || ''), batch: String(batch || ''), notes: String(notes || ''), role, status: 'active', planId, instituteId, accessUntil, companyLimit: 0, salt, hash, created: now(), lastLogin: null, mustChangePassword: false };
}
const randomPassword = () => crypto.randomBytes(6).toString('base64').replace(/[+/=]/g, 'x');
const killSessions = userId => { for (const [k, s] of Object.entries(db.sessions)) if (s.userId === userId) delete db.sessions[k]; };

/* ---------------- HTTP plumbing ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS' };
function send(res, code, obj, headers = {}) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', ...CORS, ...headers });
  res.end(body);
}
function readBody(req) {
  if (req.body !== undefined && req.body !== null && req.body !== '') return Promise.resolve(typeof req.body === 'string' ? JSON.parse(req.body) : Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString() || '{}') : req.body);
  return new Promise((resolve, reject) => {
    let data = ''; req.on('data', c => { data += c; if (data.length > 5e6) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => { if (!data) return resolve({}); try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON')); } });
  });
}
function serveStatic(req, res, urlPath) {
  if (urlPath === '/admin' || urlPath === '/admin/') urlPath = '/admin/index.html';
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  let file; try { file = path.normalize(path.join(APP_DIR, decodeURIComponent(urlPath))); } catch { return send(res, 400, 'Bad request'); }
  const rel = path.relative(APP_DIR, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || /(^|[\\/])(server|desktop|\.git|\.github|node_modules|screenshots)([\\/]|$)/.test(rel) || path.basename(file).startsWith('.') || /^(Dockerfile|README\.md)$/.test(rel)) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}
const fails = new Map();
const limited = key => { const f = fails.get(key); return f && f.n >= 10 && Date.now() - f.t < 15 * 60e3; };
const failed = key => { const f = fails.get(key) || { n: 0, t: Date.now() }; if (Date.now() - f.t > 15 * 60e3) { f.n = 0; f.t = Date.now(); } f.n++; fails.set(key, f); };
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
/** Record a payment and give/extend access for a student or an institute. */
function applyPayment(by, { userId, instituteId, planId, amount, method, ref, date, note, grantAccess = true }) {
  const pl = planOf(planId), S = db.settings;
  const u = userId ? db.users.find(x => x.id === userId) : null, inst = instituteId ? instOf(instituteId) : null;
  const pay = { id: uid(), userId: u?.id || '', instituteId: inst?.id || '', planId: pl?.id || '', amount: +amount || 0, currency: S.currency, method: String(method || 'UPI'), ref: String(ref || ''), date: date || today(), note: String(note || ''), by: by.email, created: now() };
  db.payments.unshift(pay);
  if (pl && grantAccess) {
    if (inst) { inst.planId = pl.id; inst.accessUntil = extendUntil(inst.accessUntil, pl.days); if (pl.seats) inst.seats = pl.seats; if (inst.status === 'suspended') inst.status = 'active'; }
    else if (u) { u.planId = pl.id; u.accessUntil = extendUntil(u.accessUntil, pl.days); if (u.status === 'suspended') u.status = 'active'; }
  }
  audit(by, 'Recorded payment', `${inst ? 'Institute ' + inst.name : u?.email}: ${pay.amount} ${pay.currency} (${pl?.name || 'no plan'})`);
  return pay;
}

/* ---------------- API ---------------- */
async function api(req, res, p) {
  const M = req.method, me = authUser(req);
  const body = ['POST', 'PUT'].includes(M) ? await readBody(req) : {};
  const need = (cond, code, msg) => { if (!cond) { const e = new Error(msg); e.code = code; throw e; } };
  const isAdmin = me?.role === 'admin', isInstructor = me?.role === 'instructor', isManager = me?.role === 'manager';
  const S = db.settings;
  let m;

  /* public */
  if (p === '/api/health') return send(res, 200, { ok: true, time: now() });
  if (p === '/api/config' && M === 'GET') return send(res, 200, { institute: S.institute, selfSignup: S.selfSignup, supportEmail: S.supportEmail, supportPhone: S.supportPhone, needsSetup: !db.users.some(u => u.role === 'admin') });
  if (p === '/api/setup' && M === 'POST') {
    need(!db.users.some(u => u.role === 'admin'), 400, 'Setup is already done');
    need(normEmail(body.email) === ADMIN_EMAIL, 403, 'Only the designated admin email can create the admin account');
    need(body.name && String(body.password || '').length >= 8, 400, 'Enter your name and a password of at least 8 characters');
    const u = newUser({ ...body, role: 'admin', accessUntil: null });
    db.users = db.users.filter(x => x.email !== u.email); db.users.push(u);
    if (body.institute) S.institute = String(body.institute).trim();
    audit(u, 'Setup', 'Admin account created'); saveDb();
    return send(res, 200, { token: createSession(u), user: publicUser(u) });
  }
  if (p === '/api/register' && M === 'POST') {
    need(S.selfSignup, 403, 'Self sign-up is turned off. Ask your instructor for an account.');
    const email = normEmail(body.email);
    need(body.name && validEmail(email), 400, 'Enter your name and a valid email');
    need(String(body.password || '').length >= 8, 400, 'Password must be at least 8 characters');
    need(!db.users.some(u => u.email === email), 409, 'An account with this email already exists');
    const u = newUser({ ...body, email, role: 'student' }); db.users.push(u); audit(u, 'Registered', email); saveDb();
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

  /* signed in (any status) */
  need(me, 401, 'Please sign in');
  if (p === '/api/logout' && M === 'POST') { delete db.sessions[tokenHash(/^Bearer (.+)$/.exec(req.headers.authorization)[1])]; saveDb(); return send(res, 200, { ok: true }); }
  if (p === '/api/me' && M === 'GET') return send(res, 200, { user: publicUser(me) });
  if (p === '/api/me/password' && M === 'POST') {
    need(checkPassword(me, body.current || ''), 400, 'Current password is wrong');
    need(String(body.password || '').length >= 8, 400, 'New password must be at least 8 characters');
    Object.assign(me, hashPassword(body.password), { mustChangePassword: false }); audit(me, 'Changed password', ''); saveDb();
    return send(res, 200, { ok: true });
  }
  /* Plans are private: only shown to a signed-in user who needs to choose/renew (expired, no plan, or within 7 days of expiry). */
  const myAudience = isManager ? 'institute' : 'student';
  const canChoose = () => { if (me.status === 'suspended' || isAdmin || isInstructor) return false; if (me.role === 'student' && me.instituteId) return false; const a = accessOf(me); return !a.ok || (a.until && a.daysLeft <= 7); };
  if (p === '/api/my/plans' && M === 'GET') {
    if (!canChoose()) return send(res, 200, { plans: [], requests: [], paymentInfo: S.paymentInfo, currency: S.currency });
    return send(res, 200, { plans: db.plans.filter(x => x.active && x.audience === myAudience).map(({ id, name, price, days, companies, seats, desc, features }) => ({ id, name, price, days, companies, seats, desc, features })), requests: db.requests.filter(r => r.userId === me.id).slice(0, 5).map(r => ({ ...r, planName: planOf(r.planId)?.name || '' })), paymentInfo: S.paymentInfo, currency: S.currency, supportEmail: S.supportEmail, supportPhone: S.supportPhone });
  }
  if (p === '/api/my/request' && M === 'POST') {
    need(canChoose(), 403, 'You cannot choose a plan right now');
    const pl = planOf(body.planId); need(pl && pl.active && pl.audience === myAudience, 400, 'Choose a valid plan');
    db.requests = db.requests.filter(r => !(r.userId === me.id && r.status === 'pending'));
    const r = { id: uid(), userId: me.id, instituteId: isManager ? me.instituteId : '', planId: pl.id, price: pl.price, note: String(body.note || '').slice(0, 500), ref: String(body.ref || '').slice(0, 120), status: 'pending', created: now() };
    db.requests.unshift(r); audit(me, 'Requested plan', pl.name); saveDb();
    return send(res, 200, { request: r });
  }

  /* staff: admin (everything), instructor (read-only), institute manager (own students only) */
  need(isAdmin || isInstructor || isManager, 403, 'Admins only');
  const scopeUsers = () => isManager ? db.users.filter(u => u.instituteId === me.instituteId && u.role === 'student') : db.users;
  if (p === '/api/admin/stats') {
    const st = scopeUsers().filter(u => u.role === 'student'), act = st.filter(u => accessOf(u).ok), month = today().slice(0, 7);
    const pays = isManager ? [] : db.payments;
    return send(res, 200, { users: scopeUsers().length, students: st.length, active: act.length, expired: st.filter(u => /expired/.test(accessOf(u).reason || '')).length, suspended: scopeUsers().filter(u => u.status === 'suspended').length,
      expiringSoon: act.filter(u => accessOf(u).until && accessOf(u).daysLeft <= 7).length, institutes: isManager ? 0 : db.institutes.length, pendingRequests: isManager ? 0 : db.requests.filter(r => r.status === 'pending').length,
      revenueTotal: pays.reduce((s, x) => s + (+x.amount || 0), 0), revenueMonth: pays.filter(x => (x.date || '').startsWith(month)).reduce((s, x) => s + (+x.amount || 0), 0),
      signups30: scopeUsers().filter(u => u.created >= addDays(today(), -30)).length, activeToday: scopeUsers().filter(u => (u.lastLogin || '').startsWith(today())).length, currency: S.currency,
      myInstitute: isManager ? publicInstitute(instOf(me.instituteId) || {}) : null });
  }
  if (p === '/api/admin/users' && M === 'GET') return send(res, 200, scopeUsers().map(publicUser));

  /* institute manager: manage own students */
  if (isManager) {
    const inst = instOf(me.instituteId); need(inst, 403, 'Your institute was not found');
    if (p === '/api/admin/users' && M === 'POST') {
      need(accessOf(me).ok, 403, "Your institute's plan is not active. Renew it to add students.");
      need(!inst.seats || seatsUsed(inst.id) < inst.seats, 400, `All ${inst.seats} student seats are used. Upgrade the institute plan for more seats.`);
      const email = normEmail(body.email); need(body.name && validEmail(email), 400, 'Name and a valid email are required'); need(!db.users.some(u => u.email === email), 409, 'Email already in use');
      const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters');
      const u = newUser({ name: body.name, email, password: pw, phone: body.phone, batch: body.batch, notes: body.notes, role: 'student', instituteId: inst.id }); u.mustChangePassword = !body.password;
      db.users.push(u); audit(me, 'Added student', u.email); saveDb();
      return send(res, 200, { user: publicUser(u), tempPassword: body.password ? undefined : pw });
    }
    if ((m = /^\/api\/admin\/users\/([a-f0-9]+)(\/reset-password)?$/.exec(p))) {
      const u = db.users.find(x => x.id === m[1] && x.instituteId === inst.id && x.role === 'student'); need(u, 404, 'Student not found');
      if (m[2] && M === 'POST') { const pw = randomPassword(); Object.assign(u, hashPassword(pw), { mustChangePassword: true }); killSessions(u.id); audit(me, 'Reset password', u.email); saveDb(); return send(res, 200, { tempPassword: pw }); }
      if (M === 'PUT') {
        if (body.email !== undefined) { const e = normEmail(body.email); need(validEmail(e) && !db.users.some(x => x.email === e && x.id !== u.id), 400, 'Invalid or duplicate email'); u.email = e; }
        for (const k of ['name', 'phone', 'batch', 'notes']) if (body[k] !== undefined) u[k] = String(body[k]);
        if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); u.status = body.status; if (u.status === 'suspended') killSessions(u.id); }
        audit(me, 'Edited student', u.email); saveDb(); return send(res, 200, { user: publicUser(u) });
      }
      if (M === 'DELETE') { db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); audit(me, 'Removed student', u.email); saveDb(); return send(res, 200, { ok: true }); }
    }
    need(false, 403, 'Institute managers can only manage their own students');
  }

  if (p === '/api/admin/audit' && M === 'GET') return send(res, 200, db.audit.slice(0, 500));
  if (p === '/api/admin/plans' && M === 'GET') return send(res, 200, db.plans);
  if (p === '/api/admin/institutes' && M === 'GET') return send(res, 200, db.institutes.map(publicInstitute));
  if (p === '/api/admin/requests' && M === 'GET') return send(res, 200, db.requests.map(r => { const u = db.users.find(x => x.id === r.userId); return { ...r, userName: u?.name || '(deleted)', userEmail: u?.email || '', instituteName: instOf(r.instituteId)?.name || '', planName: planOf(r.planId)?.name || '' }; }));
  if (p === '/api/admin/payments' && M === 'GET') return send(res, 200, db.payments.map(x => ({ ...x, userName: db.users.find(u => u.id === x.userId)?.name || '', instituteName: instOf(x.instituteId)?.name || '', planName: planOf(x.planId)?.name || '' })));
  if (p === '/api/admin/settings' && M === 'GET') return send(res, 200, S);

  need(isAdmin, 403, 'Only the admin can make changes');
  /* users */
  if (p === '/api/admin/users' && M === 'POST') {
    const email = normEmail(body.email);
    need(body.name && validEmail(email), 400, 'Name and a valid email are required');
    need(!db.users.some(u => u.email === email), 409, 'Email already in use');
    need(body.role !== 'admin' || email === ADMIN_EMAIL, 400, 'Only the designated admin email can have the admin role');
    const role = ['student', 'instructor', 'manager', 'admin'].includes(body.role) ? body.role : 'student';
    need(role !== 'manager' || instOf(body.instituteId), 400, 'Choose the institute this manager runs');
    const inst = instOf(body.instituteId);
    if (inst && role === 'student') need(!inst.seats || seatsUsed(inst.id) < inst.seats, 400, `${inst.name} has used all ${inst.seats} seats`);
    const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters');
    const pl = planOf(body.planId);
    const until = inst ? '' : body.accessUntil !== undefined ? body.accessUntil : pl ? extendUntil('', pl.days) : '';
    const u = newUser({ ...body, email, password: pw, role, planId: inst ? '' : (pl?.id || ''), instituteId: inst?.id || '', accessUntil: until });
    u.companyLimit = Math.max(0, +body.companyLimit || 0); u.mustChangePassword = !body.password;
    db.users.push(u); audit(me, 'Added user', `${u.name} <${u.email}> (${u.role})`); saveDb();
    return send(res, 200, { user: publicUser(u), tempPassword: body.password ? undefined : pw });
  }
  if (p === '/api/admin/users/import' && M === 'POST') {
    const out = { added: [], skipped: [] }, pl = planOf(body.planId), inst = instOf(body.instituteId);
    for (const r of body.rows || []) {
      const email = normEmail(r.email);
      if (!r.name || !validEmail(email) || db.users.some(u => u.email === email) || (inst && inst.seats && seatsUsed(inst.id) >= inst.seats)) { out.skipped.push(r.email || r.name || '?'); continue; }
      const pw = r.password || randomPassword();
      const u = newUser({ name: r.name, email, password: pw, role: 'student', batch: r.batch || body.batch || '', phone: r.phone || '', planId: inst ? '' : (pl?.id || ''), instituteId: inst?.id || '', accessUntil: inst ? '' : pl ? extendUntil('', pl.days) : '' });
      u.mustChangePassword = true; db.users.push(u); out.added.push({ name: u.name, email: u.email, password: pw });
    }
    audit(me, 'Imported users', `${out.added.length} added, ${out.skipped.length} skipped`); saveDb();
    return send(res, 200, out);
  }
  if (p === '/api/admin/users/bulk' && M === 'POST') {
    const ids = new Set(body.ids || []); let n = 0;
    for (const u of db.users.filter(x => ids.has(x.id) && x.id !== me.id)) {
      if (body.action === 'suspend') { u.status = 'suspended'; killSessions(u.id); }
      if (body.action === 'activate') u.status = 'active';
      if (body.action === 'extend' && !u.instituteId) { const base = u.accessUntil && u.accessUntil >= today() ? u.accessUntil : today(); u.accessUntil = addDays(base, +body.days || 30); }
      if (body.action === 'plan' && !u.instituteId) { const pl = planOf(body.planId); if (pl) { u.planId = pl.id; u.accessUntil = extendUntil('', pl.days); } }
      if (body.action === 'delete') { db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); }
      n++;
    }
    audit(me, 'Bulk ' + body.action, `${n} users`); saveDb(); return send(res, 200, { changed: n });
  }
  if ((m = /^\/api\/admin\/users\/([a-f0-9]+)(\/reset-password)?$/.exec(p))) {
    const u = db.users.find(x => x.id === m[1]); need(u, 404, 'User not found');
    if (m[2] && M === 'POST') { const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters'); Object.assign(u, hashPassword(pw), { mustChangePassword: !body.password }); killSessions(u.id); audit(me, 'Reset password', u.email); saveDb(); return send(res, 200, { tempPassword: pw }); }
    if (M === 'PUT') {
      if (body.email !== undefined) { const e = normEmail(body.email); need(validEmail(e), 400, 'Invalid email'); need(!db.users.some(x => x.email === e && x.id !== u.id), 409, 'Email already in use'); need(u.role !== 'admin' || e === ADMIN_EMAIL, 400, 'The admin email cannot be changed'); u.email = e; }
      for (const k of ['name', 'phone', 'batch', 'notes', 'planId']) if (body[k] !== undefined) u[k] = String(body[k]);
      if (body.role !== undefined) {
        need(['admin', 'instructor', 'student', 'manager'].includes(body.role), 400, 'Invalid role');
        need(body.role !== 'admin' || u.email === ADMIN_EMAIL, 400, 'Only the designated admin email can have the admin role');
        need(!(u.id === me.id && body.role !== 'admin'), 400, 'You cannot remove your own admin role');
        u.role = body.role;
      }
      if (body.instituteId !== undefined) { need(!body.instituteId || instOf(body.instituteId), 400, 'Institute not found'); u.instituteId = body.instituteId; }
      need(u.role !== 'manager' || instOf(u.instituteId), 400, 'A manager must belong to an institute');
      if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); need(!(u.id === me.id && body.status === 'suspended'), 400, 'You cannot suspend yourself'); u.status = body.status; if (u.status === 'suspended') killSessions(u.id); }
      if (body.accessUntil !== undefined) u.accessUntil = body.accessUntil;
      if (body.companyLimit !== undefined) u.companyLimit = Math.max(0, +body.companyLimit || 0);
      audit(me, 'Edited user', `${u.email}: ${Object.keys(body).join(', ')}`); saveDb();
      return send(res, 200, { user: publicUser(u) });
    }
    if (M === 'DELETE') { need(u.id !== me.id, 400, 'You cannot delete yourself'); db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); audit(me, 'Deleted user', u.email); saveDb(); return send(res, 200, { ok: true }); }
  }
  /* institutes */
  if (p === '/api/admin/institutes' && M === 'POST') {
    need(body.name, 400, 'Institute name is required');
    const pl = planOf(body.planId);
    const inst = { id: uid(), name: String(body.name).trim(), contact: String(body.contact || ''), email: normEmail(body.email), phone: String(body.phone || ''), city: String(body.city || ''), planId: pl?.id || '', seats: +body.seats || pl?.seats || 0, accessUntil: body.accessUntil !== undefined ? body.accessUntil : pl ? extendUntil('', pl.days) : '', status: 'active', notes: String(body.notes || ''), created: now() };
    db.institutes.push(inst);
    let tempPassword;
    if (body.managerEmail) {
      const email = normEmail(body.managerEmail); need(validEmail(email) && !db.users.some(u => u.email === email), 400, 'Manager email is invalid or already used');
      tempPassword = randomPassword(); const u = newUser({ name: body.managerName || body.contact || inst.name + ' manager', email, password: tempPassword, role: 'manager', instituteId: inst.id }); u.mustChangePassword = true; db.users.push(u);
    }
    audit(me, 'Added institute', inst.name); saveDb();
    return send(res, 200, { institute: publicInstitute(inst), tempPassword, managerEmail: body.managerEmail ? normEmail(body.managerEmail) : undefined });
  }
  if ((m = /^\/api\/admin\/institutes\/([a-f0-9]+)$/.exec(p))) {
    const inst = instOf(m[1]); need(inst, 404, 'Institute not found');
    if (M === 'PUT') {
      for (const k of ['name', 'contact', 'phone', 'city', 'notes', 'planId']) if (body[k] !== undefined) inst[k] = String(body[k]);
      if (body.email !== undefined) inst.email = normEmail(body.email);
      if (body.seats !== undefined) inst.seats = Math.max(0, +body.seats || 0);
      if (body.accessUntil !== undefined) inst.accessUntil = body.accessUntil;
      if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); inst.status = body.status; }
      audit(me, 'Edited institute', inst.name); saveDb(); return send(res, 200, publicInstitute(inst));
    }
    if (M === 'DELETE') { need(!db.users.some(u => u.instituteId === inst.id), 400, 'Move or delete this institute\'s users first'); db.institutes = db.institutes.filter(x => x.id !== inst.id); audit(me, 'Deleted institute', inst.name); saveDb(); return send(res, 200, { ok: true }); }
  }
  /* plans */
  const planFields = (pl, b) => {
    for (const k of ['name', 'desc', 'features']) if (b[k] !== undefined) pl[k] = String(b[k]);
    for (const k of ['price', 'days', 'companies', 'seats']) if (b[k] !== undefined) pl[k] = Math.max(0, +b[k] || 0);
    if (b.audience !== undefined) pl.audience = b.audience === 'institute' ? 'institute' : 'student';
    if (b.active !== undefined) pl.active = !!b.active;
  };
  if (p === '/api/admin/plans' && M === 'POST') { need(body.name, 400, 'Plan name is required'); const pl = { id: uid(), audience: 'student', name: '', price: 0, days: 30, companies: 1, seats: 0, desc: '', features: '', active: true }; planFields(pl, body); db.plans.push(pl); audit(me, 'Added plan', pl.name); saveDb(); return send(res, 200, pl); }
  if ((m = /^\/api\/admin\/plans\/([a-f0-9]+)$/.exec(p))) {
    const pl = planOf(m[1]); need(pl, 404, 'Plan not found');
    if (M === 'PUT') { planFields(pl, body); audit(me, 'Edited plan', pl.name); saveDb(); return send(res, 200, pl); }
    if (M === 'DELETE') { need(!db.users.some(u => u.planId === pl.id) && !db.institutes.some(i => i.planId === pl.id), 400, 'This plan is in use — make it inactive instead'); db.plans = db.plans.filter(x => x.id !== pl.id); audit(me, 'Deleted plan', pl.name); saveDb(); return send(res, 200, { ok: true }); }
  }
  /* plan requests */
  if ((m = /^\/api\/admin\/requests\/([a-f0-9]+)\/(approve|reject)$/.exec(p)) && M === 'POST') {
    const r = db.requests.find(x => x.id === m[1]); need(r && r.status === 'pending', 400, 'Request not found or already handled');
    const u = db.users.find(x => x.id === r.userId);
    if (m[2] === 'approve') {
      need(u, 400, 'The user no longer exists');
      const pay = applyPayment(me, { userId: r.instituteId ? '' : u.id, instituteId: r.instituteId, planId: body.planId || r.planId, amount: body.amount ?? r.price, method: body.method, ref: body.ref || r.ref, date: body.date, note: body.note || 'Plan request approved' });
      Object.assign(r, { status: 'approved', handled: now(), by: me.email, paymentId: pay.id });
    } else Object.assign(r, { status: 'rejected', handled: now(), by: me.email, reason: String(body.reason || '') });
    audit(me, m[2] === 'approve' ? 'Approved plan request' : 'Rejected plan request', u?.email || ''); saveDb();
    return send(res, 200, { request: r, user: publicUser(u) });
  }
  /* payments */
  if (p === '/api/admin/payments' && M === 'POST') {
    need(db.users.some(x => x.id === body.userId) || instOf(body.instituteId), 400, 'Choose a student or an institute');
    const pay = applyPayment(me, body); saveDb();
    return send(res, 200, { payment: pay, user: publicUser(db.users.find(x => x.id === body.userId)), institute: body.instituteId ? publicInstitute(instOf(body.instituteId)) : null });
  }
  if ((m = /^\/api\/admin\/payments\/([a-f0-9]+)$/.exec(p)) && M === 'DELETE') { db.payments = db.payments.filter(x => x.id !== m[1]); audit(me, 'Deleted payment', m[1]); saveDb(); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/settings' && M === 'PUT') {
    for (const k of ['institute', 'currency', 'supportEmail', 'supportPhone', 'paymentInfo']) if (body[k] !== undefined) S[k] = String(body[k]);
    if (body.selfSignup !== undefined) S.selfSignup = !!body.selfSignup;
    audit(me, 'Changed settings', Object.keys(body).join(', ')); saveDb(); return send(res, 200, S);
  }
  need(false, 404, 'Unknown API route');
}

/* ---------------- Server ---------------- */
if (!SERVERLESS) { loadDb(); saveDb(); }
async function handler(req, res) {
  let url; try { url = new URL(req.url, 'http://x'); } catch { return send(res, 400, 'Bad request'); }
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (url.pathname.startsWith('/api/')) {
    try { await api(req, res, url.pathname.replace(/\/+$/, '')); }
    catch (e) { send(res, e.code || 500, { error: e.code ? e.message : 'Server error' }); if (!e.code) console.error(e); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  serveStatic(req, res, url.pathname);
}
const server = http.createServer(handler);
/** Serverless helper: run one request and capture the response instead of sending it. */
function handleCapture(req) {
  return new Promise(resolve => {
    const fake = { code: 200, headers: {}, writeHead(c, h) { this.code = c; Object.assign(this.headers, h || {}); return this; }, end(b) { resolve({ code: this.code, headers: this.headers, body: b }); } };
    handler(req, fake);
  });
}
if (require.main === module) {
  server.listen(PORT, () => console.log(`StudyQB server running on http://localhost:${PORT}  (admin panel: /admin)  data: ${DB_FILE}`));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flushDb(); process.exit(0); });
}
module.exports = { server, handler, handleCapture, loadDb, flushDb, setDb, getDbJson: () => JSON.stringify(db), isDirty: () => dirty };
