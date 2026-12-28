/* StudyQB server — accounts, access control, student & institute plans, institute company credits,
   plan requests, payments, protected downloads and the admin API.
   Zero required dependencies: needs only Node.js 18+.  Run:  node server/server.js
   Env: PORT (default 8080), DATA_DIR (default server/data), APP_DIR (default repo root),
        ADMIN_EMAIL (optional: the only email allowed to be the main admin; otherwise the existing admin account is used),
        STUDYQB_RELEASES_REPO (owner/name of the repository whose latest release holds the desktop installers; server-side only). */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const APP_DIR = path.resolve(process.env.APP_DIR || path.join(__dirname, '..'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const ADMIN_EMAIL_ENV = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const RELEASES_REPO = String(process.env.STUDYQB_RELEASES_REPO || '').trim();
const SESSION_DAYS = 30;
const RENEW_DAYS = 5; // plans can be renewed / reminders shown this many days before expiry
const SERVERLESS = !!process.env.VERCEL; // on Vercel the database lives in private Blob storage (see api/handler.js)
const DOWNLOAD_FILES = ['StudyQB-Windows-Setup.exe', 'StudyQB-Windows-Portable.exe', 'StudyQB-Mac.dmg', 'StudyQB-Mac.zip'];
const QUESTIONS = require('../api/_questions.js');
const EXAM_SIZE = 20;
const COURSE_NAME = 'QuickBooks Accounting';
const SIGN_ROLE = 'Course Instructor';
/** Certificate settings of an institute (logo, signatory, course title), with defaults. */
const certSettings = inst => ({ logo: inst?.certLogo || '', signature: inst?.certSignature || '', signName: inst?.certSignName || '', signRole: inst?.certSignRole || SIGN_ROLE, course: inst?.certCourse || COURSE_NAME });

/* ---------------- Storage: JSON file (normal server) or in-memory per request (serverless) ---------------- */
if (!SERVERLESS) fs.mkdirSync(DATA_DIR, { recursive: true });
let db, dirty = false;
function loadDb() {
  let raw = null;
  if (!SERVERLESS) try { raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { raw = null; }
  setDb(raw);
}
/** Normalise a raw database object (or null for a brand-new one). Also migrates older data. */
function setDb(raw) {
  dirty = !raw;
  db = raw || {};
  db.settings = { institute: 'StudyQB', currency: 'INR', supportEmail: '', supportPhone: '', paymentInfo: 'Pay by UPI or bank transfer and share the payment reference. Your access is activated after the payment is confirmed.', ...db.settings };
  delete db.settings.trialDays; delete db.settings.selfSignup;
  for (const k of ['users', 'plans', 'payments', 'audit', 'institutes', 'requests', 'removals', 'attempts', 'certificates']) db[k] ||= [];
  db.sessions ||= {}; db.downloads ||= {};
  if (!db.plans.length) db.plans = defaultPlans();
  for (const p of db.plans) { p.audience ||= 'student'; p.companies ??= 0; delete p.seats; delete p.public; }
  for (const u of db.users) if (u.role === 'manager') u.role = 'institute';
  for (const i of db.institutes) { i.credits ??= (+planOf(i.planId)?.companies || +i.seats || 0); delete i.seats; i.startDate ??= ''; i.term ??= 1; i.prevUntil ??= ''; i.retired ??= 0; }
  for (const u of db.users) if (u.role === 'student' && u.instituteId && u.term === undefined) u.term = instOf(u.instituteId)?.term || 1;
}
/** The main admin: the ADMIN_EMAIL setting if present, otherwise whoever already holds the admin role. */
const isAdminEmail = e => ADMIN_EMAIL_ENV ? e === ADMIN_EMAIL_ENV : db.users.some(u => u.role === 'admin' && u.email === e);
/* Default student price list (INR): duration × number of practice companies */
function defaultPlans() {
  const P = [[60, 1, 4989], [90, 1, 9978], [60, 5, 17670], [90, 5, 26505], [60, 10, 34224], [90, 10, 51336], [60, 25, 81840], [90, 25, 122760], [30, 50, 79050], [60, 50, 158100]];
  const label = d => d === 30 ? '1 month' : (d / 30) + ' months';
  const co = c => `${c} ${c === 1 ? 'company' : 'companies'}`;
  return P.map(([days, companies, price]) => ({ id: uid(), audience: 'student', name: `${label(days)} · ${co(companies)}`, price, days, companies, desc: `${label(days)} of full access for up to ${co(companies)}.`, features: `All modules|Up to ${co(companies)}|Desktop app (Windows & Mac)`, active: true }));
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
function planOf(id) { return db.plans.find(p => p.id === id); }
const instOf = id => db.institutes.find(i => i.id === id);
const instStudents = instId => db.users.filter(u => u.instituteId === instId && u.role === 'student');
/** Each paid institute plan period is a "term". Students must be continued into the new term at renewal. */
const isCurrent = (u, inst) => (u.term || 1) === (inst?.term || 1);
/** Company credits used in the current term = companies of current students + credits kept when the admin removed a student. */
const creditsUsed = instId => { const inst = instOf(instId); return instStudents(instId).filter(u => isCurrent(u, inst)).reduce((s, u) => s + Math.max(1, +u.companyLimit || 1), 0) + (+inst?.retired || 0); };
const examBest = userId => db.attempts.filter(a => a.userId === userId && a.submitted).reduce((m, a) => Math.max(m, a.percent), -1);
const certOf = userId => db.certificates.find(c => c.userId === userId && !c.revoked);
function issueCertificate(by, u) {
  const existing = certOf(u.id); if (existing) return existing;
  const inst = instOf(u.instituteId);
  const c = { code: 'SQB-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(), userId: u.id, name: u.name, institute: inst?.name || db.settings.institute || 'StudyQB', instituteId: inst?.id || '', ...(({ logo, signature, ...rest }) => rest)(certSettings(inst)), issued: today(), by: by.email };
  db.certificates.push(c); audit(by, 'Released certificate', `${u.email} (${c.code})`);
  return c;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function extendUntil(cur, days) { if (!days) return null; const base = cur && cur >= today() ? addDays(cur, 1) : today(); return addDays(base, days - 1); }
function untilAccess(status, until, noPlanReason = 'no-plan') {
  if (status === 'suspended') return { ok: false, reason: 'suspended' };
  if (until === null) return { ok: true, until: null };
  if (!until) return { ok: false, reason: noPlanReason };
  return until >= today() ? { ok: true, until, daysLeft: Math.round((new Date(until) - new Date(today())) / 864e5) } : { ok: false, reason: 'expired', until };
}
/** Access: admin/instructor always. Institute accounts and their students follow the institute's plan. Individual students follow their own plan. */
function accessOf(u) {
  if (u.status === 'suspended') return { ok: false, reason: 'suspended' };
  if (u.role === 'admin' || u.role === 'instructor') return { ok: true, until: null };
  if (u.instituteId) {
    const inst = instOf(u.instituteId); if (!inst) return { ok: false, reason: 'no-plan' };
    const a = untilAccess(inst.status, inst.accessUntil);
    if (u.role === 'institute') return a;
    if (!a.ok) return { ...a, reason: 'institute-' + a.reason };
    if (!isCurrent(u, inst)) {
      const g = inst.prevUntil ? untilAccess('active', inst.prevUntil) : { ok: false };
      return g.ok ? { ...g, notContinued: true } : { ok: false, reason: 'institute-not-continued' };
    }
    return a;
  }
  return untilAccess('active', u.accessUntil);
}
function companyLimitOf(u) {
  if (u.role === 'admin' || u.role === 'instructor') return 0; // unlimited
  if (u.role === 'institute') return 1; // the institute's own practice company
  if (u.instituteId) return Math.max(1, +u.companyLimit || 1); // credits assigned by the institute
  return +u.companyLimit || +planOf(u.planId)?.companies || 0;
}
function publicUser(u) {
  if (!u) return null;
  const { hash, salt, ...rest } = u, inst = instOf(u.instituteId);
  const best = examBest(u.id), cert = certOf(u.id);
  return { ...rest, plan: (inst ? planOf(inst.planId)?.name : planOf(u.planId)?.name) || '', planStart: inst ? inst.startDate || '' : u.planStart || '', instituteName: inst?.name || '', companyLimit: companyLimitOf(u), access: accessOf(u), examBest: best < 0 ? null : best, certificate: cert ? { code: cert.code, issued: cert.issued } : null };
}
function publicInstitute(i) {
  const login = db.users.find(u => u.instituteId === i.id && u.role === 'institute');
  const used = creditsUsed(i.id);
  const { certLogo, certSignature, ...pub } = i;
  return { ...pub, hasLogo: !!certLogo, hasSignature: !!certSignature, plan: planOf(i.planId)?.name || '', students: instStudents(i.id).filter(u => isCurrent(u, i)).length, oldStudents: instStudents(i.id).filter(u => !isCurrent(u, i)).length, creditsUsed: used, creditsLeft: Math.max(0, (+i.credits || 0) - used), login: login ? { id: login.id, name: login.name, email: login.email, lastLogin: login.lastLogin } : null, access: untilAccess(i.status, i.accessUntil) };
}
function audit(by, action, detail) { db.audit.unshift({ when: now(), by: by ? `${by.name} <${by.email}>` : 'system', action, detail }); db.audit = db.audit.slice(0, 3000); }
function newUser({ name, email, password, role = 'student', planId = '', accessUntil = '', batch = '', phone = '', notes = '', instituteId = '', companyLimit = 0 }) {
  const { salt, hash } = hashPassword(password);
  return { id: uid(), name: String(name).trim(), email: normEmail(email), phone: String(phone || ''), batch: String(batch || ''), notes: String(notes || ''), role, status: 'active', planId, instituteId, accessUntil, planStart: '', companyLimit: Math.max(0, +companyLimit || 0), salt, hash, created: now(), lastLogin: null, mustChangePassword: false };
}
const randomPassword = () => crypto.randomBytes(6).toString('base64').replace(/[+/=]/g, 'x');
const killSessions = userId => { for (const [k, s] of Object.entries(db.sessions)) if (s.userId === userId) delete db.sessions[k]; };

/* ---------------- HTTP plumbing ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf' };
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
  if (rel.startsWith('..') || path.isAbsolute(rel) || /(^|[\\/])(server|desktop|api|\.git|\.github|node_modules|screenshots)([\\/]|$)/.test(rel) || path.basename(file).startsWith('.') || /^(Dockerfile|README\.md|package(-lock)?\.json|vercel\.json)$/.test(rel)) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}
/* Failed sign-ins. On Vercel they are kept in the database, because each server instance has its own memory. */
const FAIL_WINDOW = 15 * 60e3, memFails = {};
const failStore = () => SERVERLESS ? (db.fails ||= {}) : memFails;
const limited = (key, max = 10) => { const f = failStore()[key]; return !!f && f.n >= max && Date.now() - f.t < FAIL_WINDOW; };
const failed = key => {
  const S = failStore();
  for (const [k, f] of Object.entries(S)) if (Date.now() - f.t > FAIL_WINDOW) delete S[k];
  (S[key] ||= { n: 0, t: Date.now() }).n++;
  if (SERVERLESS) saveDb();
};
/** The visitor's address. Vercel sets x-real-ip itself; on a plain server only the connection is trusted. */
const ipOf = req => (SERVERLESS && String(req.headers['x-real-ip'] || '').trim()) || req.socket?.remoteAddress || '';
/** What an account sees about itself: the admin's private notes are left out. */
const ownUser = u => { const { notes, ...rest } = publicUser(u); return rest; };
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
    const target = inst || u;
    if (target) {
      const wasActive = target.accessUntil === null || (target.accessUntil && target.accessUntil >= today()), oldUntil = target.accessUntil;
      target.planId = pl.id; target.accessUntil = extendUntil(target.accessUntil, pl.days);
      if (inst) {
        if (inst.startDate || inst.term > 1) { inst.prevUntil = wasActive ? (target === inst ? oldUntil : '') : ''; inst.term = (+inst.term || 1) + 1; inst.retired = 0; }
        inst.credits = +pl.companies || 0; if (!wasActive || !inst.startDate) inst.startDate = today();
      }
      else if (!wasActive || !u.planStart) u.planStart = today();
      if (target.status === 'suspended') target.status = 'active';
    }
  }
  audit(by, 'Recorded payment', `${inst ? 'Institute ' + inst.name : u?.email}: ${pay.amount} ${pay.currency} (${pl?.name || 'no plan'})`);
  return pay;
}

/* ---------------- Protected desktop downloads (Vercel only) ----------------
   Installers are copied once from the private build source into private Blob storage,
   then signed-in users get a short-lived link. The build source is never shown to users. */
let blobLib = null;
function blob() { if (!blobLib) blobLib = require('@vercel/blob'); return blobLib; }
const ghHeaders = extra => ({ 'User-Agent': 'studyqb-server', ...(process.env.STUDYQB_RELEASES_TOKEN ? { Authorization: 'Bearer ' + process.env.STUDYQB_RELEASES_TOKEN } : {}), ...extra });
async function latestRelease() {
  const cached = db.downloads.release;
  if (cached && Date.now() - cached.fetched < 10 * 60e3) return cached;
  if (!RELEASES_REPO) throw Object.assign(new Error('Downloads are not configured yet'), { code: 503 });
  const r = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`, { headers: ghHeaders({ Accept: 'application/vnd.github+json' }) });
  if (!r.ok) throw Object.assign(new Error('The latest version is not available yet. Please try again later.'), { code: 503 });
  const j = await r.json();
  const rel = { version: String(j.tag_name || '').replace(/^v/, ''), tag: j.tag_name, date: (j.published_at || '').slice(0, 10), fetched: Date.now(), assets: Object.fromEntries((j.assets || []).filter(a => DOWNLOAD_FILES.includes(a.name)).map(a => [a.name, { size: a.size, src: a.browser_download_url, api: a.url }])) };
  db.downloads.release = rel; saveDb();
  return rel;
}
async function downloadLink(name) {
  const rel = await latestRelease(), a = rel.assets[name];
  if (!a) throw Object.assign(new Error('That download is not available'), { code: 404 });
  const { put, head, issueSignedToken, presignUrl } = blob();
  const pathname = `downloads/${rel.tag}/${name}`;
  let have = false; try { have = !!(await head(pathname)); } catch { have = false; }
  if (!have) {
    const src = process.env.STUDYQB_RELEASES_TOKEN ? await fetch(a.api, { redirect: 'follow', headers: ghHeaders({ Accept: 'application/octet-stream' }) }) : await fetch(a.src, { redirect: 'follow', headers: ghHeaders() });
    if (!src.ok || !src.body) throw Object.assign(new Error('Could not prepare the download. Please try again.'), { code: 502 });
    await put(pathname, src.body, { access: 'private', multipart: true, allowOverwrite: true, addRandomSuffix: false, contentType: 'application/octet-stream' });
  }
  const validUntil = Date.now() + 15 * 60e3;
  const tok = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  const { presignedUrl } = await presignUrl(tok, { operation: 'get', pathname, validUntil, access: 'private' });
  return presignedUrl;
}

/* ---------------- API ---------------- */
async function api(req, res, p) {
  const M = req.method, me = authUser(req);
  const body = ['POST', 'PUT'].includes(M) ? await readBody(req) : {};
  const need = (cond, code, msg) => { if (!cond) { const e = new Error(msg); e.code = code; throw e; } };
  const isAdmin = me?.role === 'admin', isInstructor = me?.role === 'instructor', isInstitute = me?.role === 'institute';
  const S = db.settings;
  let m;

  /* public */
  if (p === '/api/health') return send(res, 200, { ok: true, time: now() });
  if (p === '/api/config' && M === 'GET') return send(res, 200, { institute: S.institute, supportEmail: S.supportEmail, supportPhone: S.supportPhone, needsSetup: !db.users.some(u => u.role === 'admin') });
  if (p === '/api/setup' && M === 'POST') {
    need(!db.users.some(u => u.role === 'admin'), 400, 'Setup is already done');
    need(!ADMIN_EMAIL_ENV || normEmail(body.email) === ADMIN_EMAIL_ENV, 403, 'Only the designated admin email can create the admin account');
    need(body.name && validEmail(normEmail(body.email)) && String(body.password || '').length >= 8, 400, 'Enter your name, email and a password of at least 8 characters');
    const u = newUser({ ...body, role: 'admin', accessUntil: null });
    db.users = db.users.filter(x => x.email !== u.email); db.users.push(u);
    if (body.institute) S.institute = String(body.institute).trim();
    audit(u, 'Setup', 'Admin account created'); saveDb();
    { const token = createSession(u); saveDb(); return send(res, 200, { token, user: ownUser(u) }); }
  }
  if ((m = /^\/api\/certificate\/(SQB-\d{4}-[0-9A-F]{6})$/.exec(p)) && M === 'GET') {
    const c = db.certificates.find(x => x.code === m[1] && !x.revoked); need(c, 404, 'No certificate with this number');
    const cs = certSettings(instOf(c.instituteId));
    return send(res, 200, { code: c.code, name: c.name, institute: c.institute, course: c.course || cs.course, signName: c.signName || cs.signName, signRole: c.signRole || cs.signRole, logo: cs.logo, signature: cs.signature, issued: c.issued });
  }
  if (p === '/api/register') need(false, 403, 'Accounts are created by StudyQB. Please contact your institute or StudyQB support.');
  if (p === '/api/login' && M === 'POST') {
    const email = normEmail(body.email), ip = ipOf(req), keys = [tokenHash(ip + '|' + email), tokenHash('account|' + email), tokenHash('ip|' + ip)];
    need(!limited(keys[0]) && !limited(keys[1], 50) && !limited(keys[2], 100), 429, 'Too many attempts. Try again in 15 minutes.');
    const u = db.users.find(x => x.email === email);
    if (!u || !checkPassword(u, body.password || '')) { keys.forEach(failed); need(false, 401, 'Wrong email or password'); }
    delete failStore()[keys[0]]; u.lastLogin = now(); audit(u, 'Signed in', u.email); saveDb();
    { const token = createSession(u); saveDb(); return send(res, 200, { token, user: ownUser(u) }); }
  }

  /* signed in (any status) */
  need(me, 401, 'Please sign in');
  if (p === '/api/logout' && M === 'POST') { delete db.sessions[tokenHash(/^Bearer (.+)$/.exec(req.headers.authorization)[1])]; saveDb(); return send(res, 200, { ok: true }); }
  if (p === '/api/me' && M === 'GET') return send(res, 200, { user: ownUser(me) });
  if (p === '/api/me/password' && M === 'POST') {
    need(checkPassword(me, body.current || ''), 400, 'Current password is wrong');
    need(String(body.password || '').length >= 8, 400, 'New password must be at least 8 characters');
    Object.assign(me, hashPassword(body.password), { mustChangePassword: false });
    const keep = tokenHash(/^Bearer (.+)$/.exec(req.headers.authorization)[1]), mine = db.sessions[keep];
    killSessions(me.id); db.sessions[keep] = mine; // sign out every other device
    audit(me, 'Changed password', ''); saveDb();
    return send(res, 200, { ok: true });
  }
  /* Plans are private: only shown to a signed-in user who needs to choose/renew (no plan, expired, or within RENEW_DAYS of expiry). */
  const myAudience = isInstitute ? 'institute' : 'student';
  const canChoose = () => { if (me.status === 'suspended' || isAdmin || isInstructor) return false; if (me.role === 'student' && me.instituteId) return false; const a = accessOf(me); if (a.reason === 'suspended') return false; return !a.ok || (a.until && a.daysLeft < RENEW_DAYS); };
  if (p === '/api/my/plans' && M === 'GET') {
    const reqs = db.requests.filter(r => r.userId === me.id).slice(0, 5).map(r => ({ ...r, planName: planOf(r.planId)?.name || '' }));
    if (!canChoose()) return send(res, 200, { plans: [], requests: reqs, paymentInfo: S.paymentInfo, currency: S.currency });
    return send(res, 200, { plans: db.plans.filter(x => x.active && x.audience === myAudience).map(({ id, name, price, days, companies, desc, features }) => ({ id, name, price, days, companies, desc, features })), requests: reqs, paymentInfo: S.paymentInfo, currency: S.currency, supportEmail: S.supportEmail, supportPhone: S.supportPhone });
  }
  if (p === '/api/my/request' && M === 'POST') {
    need(canChoose(), 403, 'You cannot choose a plan right now');
    const pl = planOf(body.planId); need(pl && pl.active && pl.audience === myAudience, 400, 'Choose a valid plan');
    db.requests = db.requests.filter(r => !(r.userId === me.id && r.status === 'pending'));
    const r = { id: uid(), userId: me.id, instituteId: isInstitute ? me.instituteId : '', planId: pl.id, price: pl.price, note: String(body.note || '').slice(0, 500), ref: String(body.ref || '').slice(0, 120), status: 'pending', created: now() };
    db.requests.unshift(r); audit(me, 'Requested plan', pl.name); saveDb();
    return send(res, 200, { request: r });
  }
  /* exam (students): questions and options are shuffled for every attempt; answers stay on the server */
  if (p.startsWith('/api/exam')) {
    need(me.role === 'student', 403, 'The exam is for students');
    need(accessOf(me).ok, 403, 'Your access is not active');
    if (p === '/api/exam/start' && M === 'POST') {
      db.attempts = db.attempts.filter(a => !(a.userId === me.id && !a.submitted));
      const picks = shuffle([...QUESTIONS.keys()]).slice(0, Math.min(EXAM_SIZE, QUESTIONS.length));
      const items = picks.map(qi => ({ qi, order: shuffle([...Array(1 + QUESTIONS[qi].w.length).keys()]) }));
      const at = { id: uid(), userId: me.id, started: now(), items, submitted: null };
      db.attempts.push(at); saveDb();
      return send(res, 200, { attemptId: at.id, total: items.length, questions: items.map(it => { const Q = QUESTIONS[it.qi], opts = [Q.a, ...Q.w]; return { text: Q.q, options: it.order.map(k => opts[k]) }; }) });
    }
    if (p === '/api/exam/submit' && M === 'POST') {
      const at = db.attempts.find(a => a.id === body.attemptId && a.userId === me.id && !a.submitted); need(at, 400, 'This exam has already been submitted or has expired. Start a new one.');
      const ans = Array.isArray(body.answers) ? body.answers : [];
      const score = at.items.reduce((s, it, i) => s + (Number.isInteger(ans[i]) && it.order[ans[i]] === 0 ? 1 : 0), 0);
      Object.assign(at, { submitted: now(), score, total: at.items.length, percent: Math.round(score / at.items.length * 100) }); delete at.items;
      audit(me, 'Finished exam', `${score}/${at.total}`); saveDb();
      return send(res, 200, { score, total: at.total, percent: at.percent });
    }
    if (p === '/api/exam/results' && M === 'GET') return send(res, 200, db.attempts.filter(a => a.userId === me.id && a.submitted).map(({ submitted, score, total, percent }) => ({ date: submitted, score, total, percent })).reverse());
    need(false, 404, 'Unknown exam request');
  }
  if (p === '/api/my/certificate' && M === 'GET') { const c = certOf(me.id); return send(res, 200, { certificate: c ? { code: c.code, name: c.name, institute: c.institute, course: c.course, issued: c.issued } : null }); }

  /* desktop downloads: any signed-in account */
  if (p === '/api/downloads' && M === 'GET') {
    need(SERVERLESS, 503, 'Downloads are not available on this server');
    const rel = await latestRelease();
    return send(res, 200, { version: rel.version, date: rel.date, files: DOWNLOAD_FILES.filter(n => rel.assets[n]).map(n => ({ name: n, size: rel.assets[n].size })) });
  }
  if (p === '/api/download-link' && M === 'POST') {
    need(SERVERLESS, 503, 'Downloads are not available on this server');
    need(DOWNLOAD_FILES.includes(body.name), 400, 'Unknown file');
    const url = await downloadLink(body.name); audit(me, 'Downloaded app', body.name); saveDb();
    return send(res, 200, { url });
  }

  /* institute account: its own panel inside the app */
  if (p.startsWith('/api/inst')) {
    need(isInstitute, 403, 'Only institute accounts can use the institute panel');
    const inst = instOf(me.instituteId); need(inst, 404, 'Your institute was not found — please contact StudyQB');
    const summary = () => ({ institute: publicInstitute(inst), students: instStudents(inst.id).map(u => { const best = examBest(u.id), c = certOf(u.id), rq = db.removals.find(x => x.userId === u.id && x.status === 'pending'); return { id: u.id, name: u.name, email: u.email, phone: u.phone, batch: u.batch, companies: Math.max(1, +u.companyLimit || 1), status: u.status, lastLogin: u.lastLogin, created: u.created, mustChangePassword: u.mustChangePassword, current: isCurrent(u, inst), examBest: best < 0 ? null : best, attempts: db.attempts.filter(a => a.userId === u.id && a.submitted).length, certificate: c ? { code: c.code, issued: c.issued } : null, removalRequested: !!rq }; }), removals: db.removals.filter(x => x.instituteId === inst.id).slice(-20).reverse().map(x => ({ ...x, studentName: db.users.find(u => u.id === x.userId)?.name || x.studentName || '' })) });
    const left = () => Math.max(0, (+inst.credits || 0) - creditsUsed(inst.id));
    if (p === '/api/inst' && M === 'GET') return send(res, 200, summary());
    if (p === '/api/inst/certificate-settings' && M === 'GET') return send(res, 200, { ...certSettings(inst), institute: inst.name });
    if (p === '/api/inst/certificate-settings' && M === 'PUT') {
      if (body.logo !== undefined) {
        const logo = String(body.logo || '');
        need(!logo || (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) && logo.length <= 400000), 400, 'The logo must be a PNG, JPG or WEBP image under 300 KB');
        inst.certLogo = logo;
      }
      if (body.signature !== undefined) {
        const sg = String(body.signature || '');
        need(!sg || (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(sg) && sg.length <= 400000), 400, 'The signature must be a PNG, JPG or WEBP image under 300 KB');
        inst.certSignature = sg;
      }
      if (body.signName !== undefined) inst.certSignName = String(body.signName || '').trim().slice(0, 80);
      if (body.signRole !== undefined) inst.certSignRole = String(body.signRole || '').trim().slice(0, 80);
      if (body.course !== undefined) inst.certCourse = String(body.course || '').trim().slice(0, 90);
      audit(me, 'Updated certificate settings', inst.name); saveDb();
      return send(res, 200, { ...certSettings(inst), institute: inst.name });
    }
    if (p === '/api/inst/students' && M === 'POST') {
      need(accessOf(me).ok, 403, "Your institute's plan is not active. Renew it to add students.");
      const rows = Array.isArray(body.students) ? body.students : [body];
      need(rows.length && rows.length <= 500, 400, 'Add between 1 and 500 students at a time');
      const total = rows.reduce((s, r) => s + Math.max(1, Math.floor(+r.companies || 1)), 0);
      need(total <= left(), 400, `Not enough company credits: you need ${total} but have ${left()} left. Request a bigger plan to add more.`);
      const seen = new Set(), added = [], skipped = [];
      for (const r of rows) {
        const email = normEmail(r.email);
        if (!r.name || !validEmail(email) || seen.has(email) || db.users.some(u => u.email === email)) { skipped.push({ email: r.email || '', reason: !r.name || !validEmail(email) ? 'Name and a valid email are required' : 'This email already has an account' }); continue; }
        seen.add(email);
        const pw = r.password ? String(r.password) : randomPassword();
        if (pw.length < 8) { skipped.push({ email, reason: 'Password must be at least 8 characters' }); continue; }
        const u = newUser({ name: r.name, email, password: pw, phone: r.phone, batch: r.batch, role: 'student', instituteId: inst.id, companyLimit: Math.max(1, Math.floor(+r.companies || 1)) }); u.term = inst.term || 1;
        u.mustChangePassword = !r.password; db.users.push(u); added.push({ name: u.name, email: u.email, password: pw, companies: u.companyLimit });
      }
      audit(me, 'Added students', `${added.length} added, ${skipped.length} skipped`); saveDb();
      return send(res, 200, { added, skipped, ...summary() });
    }
    if ((m = /^\/api\/inst\/students\/([a-f0-9]+)(?:\/(reset-password|continue|removal-request|certificate|attempts))?$/.exec(p))) {
      const u = instStudents(inst.id).find(x => x.id === m[1]); need(u, 404, 'Student not found');
      const cur = isCurrent(u, inst), act = m[2];
      if (act === 'reset-password' && M === 'POST') {
        const pw = body.password ? String(body.password) : randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters');
        Object.assign(u, hashPassword(pw), { mustChangePassword: !body.password }); killSessions(u.id); audit(me, 'Reset student password', u.email); saveDb();
        return send(res, 200, { name: u.name, email: u.email, password: pw });
      }
      if (act === 'continue' && M === 'POST') {
        need(!cur, 400, 'This student is already in your current plan');
        need(accessOf(me).ok, 403, "Your institute's plan is not active");
        const n = Math.max(1, Math.floor(+body.companies || +u.companyLimit || 1));
        need(n <= left(), 400, `Not enough company credits: ${n} needed, ${left()} left.`);
        u.term = inst.term; u.companyLimit = n; if (u.status === 'suspended') u.status = 'active';
        audit(me, 'Continued student', `${u.email} (${n} companies)`); saveDb(); return send(res, 200, summary());
      }
      if (act === 'removal-request' && M === 'POST') {
        need(cur, 400, 'Students from your previous plan can be deleted directly');
        const reason = String(body.reason || '').trim(); need(reason.length >= 5, 400, 'Please give a reason for the removal');
        need(!db.removals.some(x => x.userId === u.id && x.status === 'pending'), 400, 'A removal request for this student is already waiting');
        db.removals.push({ id: uid(), userId: u.id, studentName: u.name, studentEmail: u.email, instituteId: inst.id, companies: Math.max(1, +u.companyLimit || 1), reason: reason.slice(0, 1000), status: 'pending', created: now(), by: me.email });
        audit(me, 'Requested student removal', `${u.email}: ${reason}`); saveDb(); return send(res, 200, summary());
      }
      if (act === 'certificate' && M === 'POST') { const c = issueCertificate(me, u); saveDb(); return send(res, 200, { certificate: { code: c.code, issued: c.issued }, ...summary() }); }
      if (act === 'attempts' && M === 'GET') return send(res, 200, db.attempts.filter(a => a.userId === u.id && a.submitted).map(({ submitted, score, total, percent }) => ({ date: submitted, score, total, percent })).reverse());
      if (!act && M === 'PUT') {
        if (body.email !== undefined) { const e = normEmail(body.email); need(validEmail(e) && !db.users.some(x => x.email === e && x.id !== u.id), 400, 'Invalid email, or it already has an account'); u.email = e; }
        for (const k of ['name', 'phone', 'batch']) if (body[k] !== undefined) u[k] = String(body[k]);
        if (body.companies !== undefined && cur) {
          const n = Math.max(1, Math.floor(+body.companies || 1)), was = Math.max(1, +u.companyLimit || 1);
          need(n >= was, 400, 'Companies already given cannot be reduced');
          need(n - was <= left(), 400, `Not enough company credits: ${left()} left.`);
          u.companyLimit = n;
        }
        audit(me, 'Edited student', u.email); saveDb(); return send(res, 200, summary());
      }
      if (!act && M === 'DELETE') {
        need(!cur, 403, 'Students cannot be removed by the institute. Use "Request removal" — StudyQB reviews each request.');
        db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); audit(me, 'Deleted previous-plan student', u.email); saveDb(); return send(res, 200, summary());
      }
    }
    need(false, 404, 'Unknown institute request');
  }

  /* admin panel: admin (everything) and instructor (read-only) */
  need(isAdmin || isInstructor, 403, 'Admins only');
  if (p === '/api/admin/stats') {
    const st = db.users.filter(u => u.role === 'student'), act = st.filter(u => accessOf(u).ok), month = today().slice(0, 7);
    return send(res, 200, { users: db.users.length, students: st.length, active: act.length, expired: st.filter(u => /expired/.test(accessOf(u).reason || '')).length, suspended: db.users.filter(u => u.status === 'suspended').length,
      expiringSoon: act.filter(u => accessOf(u).until && accessOf(u).daysLeft < RENEW_DAYS).length, institutes: db.institutes.length, pendingRequests: db.requests.filter(r => r.status === 'pending').length + db.removals.filter(r => r.status === 'pending').length, pendingRemovals: db.removals.filter(r => r.status === 'pending').length, certificates: db.certificates.filter(c => !c.revoked).length,
      revenueTotal: db.payments.reduce((s, x) => s + (+x.amount || 0), 0), revenueMonth: db.payments.filter(x => (x.date || '').startsWith(month)).reduce((s, x) => s + (+x.amount || 0), 0),
      signups30: db.users.filter(u => u.created >= addDays(today(), -30)).length, activeToday: db.users.filter(u => (u.lastLogin || '').startsWith(today())).length, currency: S.currency });
  }
  if (p === '/api/admin/users' && M === 'GET') return send(res, 200, db.users.map(publicUser));
  if (p === '/api/admin/audit' && M === 'GET') return send(res, 200, db.audit.slice(0, 500));
  if (p === '/api/admin/plans' && M === 'GET') return send(res, 200, db.plans);
  if (p === '/api/admin/institutes' && M === 'GET') return send(res, 200, db.institutes.map(publicInstitute));
  if (p === '/api/admin/requests' && M === 'GET') return send(res, 200, db.requests.map(r => { const u = db.users.find(x => x.id === r.userId); return { ...r, userName: u?.name || '(deleted)', userEmail: u?.email || '', instituteName: instOf(r.instituteId)?.name || '', planName: planOf(r.planId)?.name || '' }; }));
  if (p === '/api/admin/payments' && M === 'GET') return send(res, 200, db.payments.map(x => ({ ...x, userName: db.users.find(u => u.id === x.userId)?.name || '', instituteName: instOf(x.instituteId)?.name || '', planName: planOf(x.planId)?.name || '' })));
  if (p === '/api/admin/settings' && M === 'GET') return send(res, 200, S);
  if (p === '/api/admin/removals' && M === 'GET') return send(res, 200, db.removals.slice().reverse().map(x => ({ ...x, instituteName: instOf(x.instituteId)?.name || '' })));
  if (p === '/api/admin/certificates' && M === 'GET') return send(res, 200, db.certificates.slice().reverse());

  need(isAdmin, 403, 'Only the admin can make changes');
  /* users */
  if (p === '/api/admin/users' && M === 'POST') {
    const email = normEmail(body.email);
    need(body.name && validEmail(email), 400, 'Name and a valid email are required');
    need(!db.users.some(u => u.email === email), 409, 'Email already in use');
    need(body.role !== 'admin', 400, 'There is only one admin account');
    const role = ['student', 'instructor'].includes(body.role) ? body.role : 'student';
    const inst = role === 'student' ? instOf(body.instituteId) : null;
    const companies = Math.max(1, Math.floor(+body.companyLimit || 1));
    if (inst) need(companies <= Math.max(0, (+inst.credits || 0) - creditsUsed(inst.id)), 400, `${inst.name} does not have enough company credits left`);
    const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters');
    const pl = planOf(body.planId);
    const until = inst ? '' : body.accessUntil !== undefined ? body.accessUntil : pl ? extendUntil('', pl.days) : '';
    const u = newUser({ ...body, email, password: pw, role, planId: inst ? '' : (pl?.id || ''), instituteId: inst?.id || '', accessUntil: until, companyLimit: inst ? companies : (+body.companyLimit || 0) });
    if (!inst && pl) u.planStart = today();
    u.mustChangePassword = !body.password;
    db.users.push(u); audit(me, 'Added user', `${u.name} <${u.email}> (${u.role})`); saveDb();
    return send(res, 200, { user: publicUser(u), tempPassword: body.password ? undefined : pw });
  }
  if (p === '/api/admin/users/import' && M === 'POST') {
    const out = { added: [], skipped: [] }, pl = planOf(body.planId), inst = instOf(body.instituteId);
    for (const r of body.rows || []) {
      const email = normEmail(r.email);
      if (!r.name || !validEmail(email) || db.users.some(u => u.email === email) || (inst && creditsUsed(inst.id) >= (+inst.credits || 0))) { out.skipped.push(r.email || r.name || '?'); continue; }
      const pw = r.password || randomPassword();
      const u = newUser({ name: r.name, email, password: pw, role: 'student', batch: r.batch || body.batch || '', phone: r.phone || '', planId: inst ? '' : (pl?.id || ''), instituteId: inst?.id || '', accessUntil: inst ? '' : pl ? extendUntil('', pl.days) : '', companyLimit: inst ? 1 : 0 });
      if (!inst && pl) u.planStart = today();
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
      if (body.action === 'plan' && !u.instituteId) { const pl = planOf(body.planId); if (pl) { u.planId = pl.id; u.accessUntil = extendUntil('', pl.days); u.planStart = today(); } }
      if (body.action === 'delete' && u.role !== 'institute') { db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); }
      n++;
    }
    audit(me, 'Bulk ' + body.action, `${n} users`); saveDb(); return send(res, 200, { changed: n });
  }
  if ((m = /^\/api\/admin\/users\/([a-f0-9]+)(\/reset-password)?$/.exec(p))) {
    const u = db.users.find(x => x.id === m[1]); need(u, 404, 'User not found');
    if (m[2] && M === 'POST') { const pw = body.password || randomPassword(); need(pw.length >= 8, 400, 'Password must be at least 8 characters'); Object.assign(u, hashPassword(pw), { mustChangePassword: !body.password }); killSessions(u.id); audit(me, 'Reset password', u.email); saveDb(); return send(res, 200, { tempPassword: pw }); }
    if (M === 'PUT') {
      if (body.email !== undefined) { const e = normEmail(body.email); need(validEmail(e), 400, 'Invalid email'); need(!db.users.some(x => x.email === e && x.id !== u.id), 409, 'Email already in use'); need(u.role !== 'admin' || e === u.email, 400, 'The admin email cannot be changed'); u.email = e; }
      for (const k of ['name', 'phone', 'batch', 'notes', 'planId']) if (body[k] !== undefined) u[k] = String(body[k]);
      if (body.role !== undefined && body.role !== u.role) {
        need(u.role !== 'institute' && u.role !== 'admin', 400, 'This account type cannot be changed here');
        need(['instructor', 'student'].includes(body.role) || (body.role === 'admin' && isAdminEmail(u.email)), 400, 'There is only one admin account');
        u.role = body.role;
      }
      if (body.instituteId !== undefined && u.role === 'student') { need(!body.instituteId || instOf(body.instituteId), 400, 'Institute not found'); u.instituteId = body.instituteId; }
      if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); need(!(u.id === me.id && body.status === 'suspended'), 400, 'You cannot suspend yourself'); u.status = body.status; if (u.status === 'suspended') killSessions(u.id); }
      if (body.accessUntil !== undefined) u.accessUntil = body.accessUntil;
      if (body.companyLimit !== undefined) u.companyLimit = Math.max(0, +body.companyLimit || 0);
      audit(me, 'Edited user', `${u.email}: ${Object.keys(body).join(', ')}`); saveDb();
      return send(res, 200, { user: publicUser(u) });
    }
    if (M === 'DELETE') { need(u.id !== me.id, 400, 'You cannot delete yourself'); need(u.role !== 'institute', 400, 'Delete the institute instead of its login'); db.users = db.users.filter(x => x.id !== u.id); killSessions(u.id); audit(me, 'Deleted user', u.email); saveDb(); return send(res, 200, { ok: true }); }
  }
  /* institutes: one login account each */
  if (p === '/api/admin/institutes' && M === 'POST') {
    need(body.name, 400, 'Institute name is required');
    const email = normEmail(body.loginEmail);
    need(validEmail(email), 400, 'Enter the email the institute will sign in with');
    need(!db.users.some(u => u.email === email), 409, 'That email already has an account');
    const pl = planOf(body.planId);
    const inst = { id: uid(), name: String(body.name).trim(), contact: String(body.contact || ''), email, phone: String(body.phone || ''), city: String(body.city || ''), planId: pl?.id || '', credits: body.credits !== undefined && body.credits !== '' ? Math.max(0, +body.credits || 0) : (+pl?.companies || 0), startDate: pl ? today() : '', accessUntil: body.accessUntil !== undefined ? body.accessUntil : pl ? extendUntil('', pl.days) : '', status: 'active', notes: String(body.notes || ''), created: now() };
    db.institutes.push(inst);
    const tempPassword = body.password || randomPassword();
    need(tempPassword.length >= 8, 400, 'Password must be at least 8 characters');
    const u = newUser({ name: inst.name, email, password: tempPassword, role: 'institute', instituteId: inst.id, phone: inst.phone }); u.mustChangePassword = !body.password; db.users.push(u);
    audit(me, 'Added institute', inst.name); saveDb();
    return send(res, 200, { institute: publicInstitute(inst), loginEmail: email, tempPassword: body.password ? undefined : tempPassword });
  }
  if ((m = /^\/api\/admin\/institutes\/([a-f0-9]+)(\/reset-password)?$/.exec(p))) {
    const inst = instOf(m[1]); need(inst, 404, 'Institute not found');
    const login = db.users.find(u => u.instituteId === inst.id && u.role === 'institute');
    if (m[2] && M === 'POST') { need(login, 404, 'This institute has no login'); const pw = randomPassword(); Object.assign(login, hashPassword(pw), { mustChangePassword: true }); killSessions(login.id); audit(me, 'Reset institute password', login.email); saveDb(); return send(res, 200, { loginEmail: login.email, tempPassword: pw }); }
    if (M === 'PUT') {
      for (const k of ['name', 'contact', 'phone', 'city', 'notes', 'planId', 'startDate']) if (body[k] !== undefined) inst[k] = String(body[k]);
      if (body.credits !== undefined) inst.credits = Math.max(0, +body.credits || 0);
      if (body.accessUntil !== undefined) inst.accessUntil = body.accessUntil;
      if (body.status !== undefined) { need(['active', 'suspended'].includes(body.status), 400, 'Invalid status'); inst.status = body.status; if (inst.status === 'suspended' && login) killSessions(login.id); }
      if (body.loginEmail !== undefined && login) { const e = normEmail(body.loginEmail); need(validEmail(e) && !db.users.some(x => x.email === e && x.id !== login.id), 400, 'Invalid email, or it already has an account'); login.email = e; inst.email = e; }
      if (login && body.name !== undefined) login.name = inst.name;
      audit(me, 'Edited institute', inst.name); saveDb(); return send(res, 200, publicInstitute(inst));
    }
    if (M === 'DELETE') {
      need(!instStudents(inst.id).length, 400, 'Remove this institute\'s students first');
      db.users = db.users.filter(u => !(u.instituteId === inst.id && u.role === 'institute'));
      db.institutes = db.institutes.filter(x => x.id !== inst.id); audit(me, 'Deleted institute', inst.name); saveDb(); return send(res, 200, { ok: true });
    }
  }
  /* plans */
  const planFields = (pl, b) => {
    for (const k of ['name', 'desc', 'features']) if (b[k] !== undefined) pl[k] = String(b[k]);
    for (const k of ['price', 'days', 'companies']) if (b[k] !== undefined) pl[k] = Math.max(0, +b[k] || 0);
    if (b.audience !== undefined) pl.audience = b.audience === 'institute' ? 'institute' : 'student';
    if (b.active !== undefined) pl.active = !!b.active;
  };
  if (p === '/api/admin/plans' && M === 'POST') { need(body.name, 400, 'Plan name is required'); const pl = { id: uid(), audience: 'student', name: '', price: 0, days: 30, companies: 1, desc: '', features: '', active: true }; planFields(pl, body); db.plans.push(pl); audit(me, 'Added plan', pl.name); saveDb(); return send(res, 200, pl); }
  if ((m = /^\/api\/admin\/plans\/([a-f0-9]+)$/.exec(p))) {
    const pl = planOf(m[1]); need(pl, 404, 'Plan not found');
    if (M === 'PUT') { planFields(pl, body); audit(me, 'Edited plan', pl.name); saveDb(); return send(res, 200, pl); }
    if (M === 'DELETE') { need(!db.users.some(u => u.planId === pl.id) && !db.institutes.some(i => i.planId === pl.id), 400, 'This plan is in use — make it inactive instead'); db.plans = db.plans.filter(x => x.id !== pl.id); audit(me, 'Deleted plan', pl.name); saveDb(); return send(res, 200, { ok: true }); }
  }
  /* student removal requests from institutes */
  if ((m = /^\/api\/admin\/removals\/([a-f0-9]+)\/(approve|reject)$/.exec(p)) && M === 'POST') {
    const x = db.removals.find(r => r.id === m[1]); need(x && x.status === 'pending', 400, 'Request not found or already handled');
    if (m[2] === 'approve') {
      const u = db.users.find(y => y.id === x.userId), inst = instOf(x.instituteId);
      if (u) {
        if (inst && isCurrent(u, inst) && !body.returnCredits) inst.retired = (+inst.retired || 0) + Math.max(1, +u.companyLimit || 1);
        db.users = db.users.filter(y => y.id !== u.id); killSessions(u.id);
      }
      Object.assign(x, { status: 'approved', handled: now(), handledBy: me.email, creditsReturned: !!body.returnCredits, note: String(body.note || '') });
    } else Object.assign(x, { status: 'rejected', handled: now(), handledBy: me.email, note: String(body.note || '') });
    audit(me, m[2] === 'approve' ? 'Removed student (request approved)' : 'Rejected removal request', `${x.studentEmail}: ${x.reason}`); saveDb();
    return send(res, 200, x);
  }
  if ((m = /^\/api\/admin\/users\/([a-f0-9]+)\/certificate$/.exec(p)) && M === 'POST') {
    const u = db.users.find(y => y.id === m[1] && y.role === 'student'); need(u, 404, 'Student not found');
    const c = issueCertificate(me, u); saveDb(); return send(res, 200, c);
  }
  if ((m = /^\/api\/admin\/certificates\/(SQB-\d{4}-[0-9A-F]{6})\/revoke$/.exec(p)) && M === 'POST') {
    const c = db.certificates.find(x => x.code === m[1] && !x.revoked); need(c, 404, 'Certificate not found');
    c.revoked = now(); audit(me, 'Revoked certificate', c.code); saveDb(); return send(res, 200, { ok: true });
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
