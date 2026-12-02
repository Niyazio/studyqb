/* StudyQB sign-in & access control for the app (web and desktop).
   Uses window.STUDYQB_CONFIG from config.js. Each signed-in user gets separate local data. */
(function () {
  const CFG = window.STUDYQB_CONFIG || {};
  const IS_DESKTOP = /Electron/i.test(navigator.userAgent);
  const BASE = (CFG.server || localStorage.getItem('studyqb.server') || (location.protocol.startsWith('http') ? location.origin : '')).replace(/\/+$/, '');
  const TK = 'studyqb.token', CACHE = 'studyqb.auth.cache', OFFLINE_DAYS = 7;
  let token = localStorage.getItem(TK) || '', conf = {}, plans = [];
  window.STUDYQB_AUTH = { user: null, base: BASE };

  async function api(path, method = 'GET', body) {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Request failed (' + r.status + ')'); e.status = r.status; throw e; }
    return j;
  }
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const curSym = c => ({ INR: '₹', USD: '$', AUD: 'A$', GBP: '£', EUR: '€', AED: 'AED ', SGD: 'S$', CAD: 'C$', NZD: 'NZ$' }[c] ?? (c ? c + ' ' : ''));
  const fmt = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '';

  let started = false;
  function start(user) {
    window.STUDYQB_AUTH.user = user;
    if (user) setUserScope(user.id);
    document.getElementById('authScreen')?.remove();
    if (!started) { started = true; startApp(); }
    if (user) {
      if (S && S.company && (!S.company.user || S.company.user === 'Student')) { S.company.user = user.name.split(' ')[0]; save(); refresh(); }
      $('#avatar').textContent = user.name.trim()[0].toUpperCase();
      $('#avatar').onclick = ev => { ev.stopPropagation(); accountMenu(); };
      if (user.mustChangePassword) setTimeout(() => changePassword(true), 400);
      if (user.access?.until && user.access.daysLeft <= 7 && user.role === 'student') setTimeout(() => toast(`Your access ends on ${fmt(user.access.until)} (${user.access.daysLeft + 1} day(s) left)`), 1500);
      setInterval(recheck, 30 * 60e3);
    }
  }
  async function recheck() {
    try { const { user } = await api('/api/me'); localStorage.setItem(CACHE, JSON.stringify({ user, checked: Date.now() })); if (!user.access.ok) lockScreen(user); }
    catch (err) { if (err.status === 401) { token = ''; localStorage.removeItem(TK); loginScreen('Your session ended. Please sign in again.'); } }
  }

  /* ---------- Screens ---------- */
  function screen(inner, wide) {
    let el = document.getElementById('authScreen');
    if (!el) { el = document.createElement('div'); el.id = 'authScreen'; document.body.appendChild(el); }
    el.innerHTML = `<style>#authScreen{position:fixed;inset:0;z-index:300;background:var(--bg);overflow:auto;display:flex;flex-direction:column;align-items:center;padding:40px 16px}
      #authScreen .ac{width:min(${wide ? 980 : 440}px,100%);background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:32px;box-shadow:var(--shadow-lg)}
      #authScreen .ac img{height:38px;margin-bottom:14px}#authScreen label{margin-top:12px}#authScreen .plans{display:flex;gap:14px;flex-wrap:wrap;margin-top:22px;width:min(980px,100%);justify-content:center}
      #authScreen .pc{flex:1 1 220px;max-width:300px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}#authScreen .pc .pr{font-size:26px;font-weight:800;margin:4px 0}#authScreen .pc ul{padding-left:18px;margin:8px 0 0}</style>
      <div class="ac"><img src="assets/logo.svg" class="logo-light" alt="StudyQB"><img src="assets/logo-dark.svg" class="logo-dark" alt="StudyQB">${inner}</div>${plansHtml()}`;
    return el;
  }
  function plansHtml() {
    if (!plans.length) return '';
    const durs = [...new Set(plans.map(p => p.days))].sort((a, b) => (a || 1e9) - (b || 1e9)), cos = [...new Set(plans.map(p => p.companies))].sort((a, b) => (a || 1e9) - (b || 1e9));
    const dl = d => !d ? 'Lifetime' : d % 30 === 0 ? (d / 30 === 1 ? '1 month' : d / 30 + ' months') : d + ' days', cl = c => !c ? 'Unlimited' : c + (c === 1 ? ' company' : ' companies');
    const sym = curSym(plans[0].currency);
    return `<h2 style="margin:30px 0 4px">Plans & pricing</h2><p class="muted small" style="margin:0 0 12px">Full access to every module. Price depends on how long you need it and how many practice companies you work with.</p>
      <div class="tbl-wrap" style="width:min(760px,100%)"><table><tr><th>Practice companies</th>${durs.map(d => `<th class="num">${dl(d)}</th>`).join('')}</tr>
      ${cos.map(c => `<tr><td><b>${cl(c)}</b></td>${durs.map(d => { const p = plans.find(x => x.days === d && x.companies === c); return `<td class="num">${p ? `<b>${p.price ? sym + (+p.price).toLocaleString('en-IN') : 'Free'}</b>` : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}</table></div>
      <p class="small muted" style="max-width:640px;text-align:center;margin-top:16px">${e(conf.paymentInfo || '')}${conf.supportEmail || conf.supportPhone ? `<br>Contact: ${e([conf.supportEmail, conf.supportPhone].filter(Boolean).join(' · '))}` : ''}</p>`;
  }
  function loginScreen(msg = '') {
    const el = screen(`<h2 style="margin:0 0 4px">Sign in to StudyQB</h2><div class="muted small">${e(conf.institute || '')}</div>
      <label>Email</label><input id="auEmail" type="email" autocomplete="username"><label>Password</label><input id="auPw" type="password" autocomplete="current-password">
      <div class="err" id="auErr" style="margin:10px 0;min-height:18px">${e(msg)}</div><button class="btn primary" style="width:100%" id="auGo">Sign in</button>
      ${conf.selfSignup ? `<p class="small" style="text-align:center;margin-top:16px">New student? <a id="auReg">Create an account</a>${conf.trialDays ? ` — ${conf.trialDays}-day free trial` : ''}</p>` : '<p class="small muted" style="text-align:center;margin-top:16px">Your instructor gives you your sign-in details.</p>'}
      <p class="small muted" style="text-align:center">Forgot your password? Ask your instructor to reset it.</p>`);
    const go = async () => { try { const r = await api('/api/login', 'POST', { email: $('#auEmail', el).value, password: $('#auPw', el).value }); token = r.token; localStorage.setItem(TK, token); afterAuth(r.user); } catch (err) { $('#auErr', el).textContent = err.message; } };
    $('#auGo', el).onclick = go; $('#auPw', el).onkeydown = ev => ev.key === 'Enter' && go();
    $('#auReg', el) && ($('#auReg', el).onclick = registerScreen);
  }
  function registerScreen() {
    const el = screen(`<h2 style="margin:0 0 4px">Create your student account</h2><div class="muted small">${e(conf.institute || '')}</div>
      <label>Full name</label><input id="rgName"><label>Email</label><input id="rgEmail" type="email"><label>Phone (optional)</label><input id="rgPhone"><label>Password (min 8 characters)</label><input id="rgPw" type="password">
      <div class="err" id="rgErr" style="margin:10px 0;min-height:18px"></div><button class="btn primary" style="width:100%" id="rgGo">Create account</button><p class="small" style="text-align:center;margin-top:14px"><a id="rgBack">← Back to sign in</a></p>`);
    $('#rgBack', el).onclick = () => loginScreen();
    $('#rgGo', el).onclick = async () => { try { const r = await api('/api/register', 'POST', { name: $('#rgName', el).value, email: $('#rgEmail', el).value, phone: $('#rgPhone', el).value, password: $('#rgPw', el).value }); token = r.token; localStorage.setItem(TK, token); afterAuth(r.user); } catch (err) { $('#rgErr', el).textContent = err.message; } };
  }
  function lockScreen(user) {
    const why = user.access.reason === 'suspended' ? 'Your account has been suspended. Please contact your institute.' : user.access.reason === 'expired' ? `Your access ended on <b>${fmt(user.access.until)}</b>. Renew a plan to continue — your practice data is kept safe on this device.` : 'Your account does not have an active plan yet.';
    const el = screen(`<h2 style="margin:0 0 6px">Hi ${e(user.name.split(' ')[0])}, access needed</h2><p>${why}</p><p class="small muted">After you pay, your instructor activates your plan. Then click <b>Check again</b>.</p>
      <div class="btn-group"><button class="btn primary" id="lkRe">Check again</button><button class="btn" id="lkOut">Sign out</button></div>`, false);
    $('#lkRe', el).onclick = boot; $('#lkOut', el).onclick = signOut;
  }
  function messageScreen(title, msg, retry = true) {
    const el = screen(`<h2 style="margin:0 0 6px">${title}</h2><p class="muted">${msg}</p>${retry ? '<button class="btn primary" id="msRe">Try again</button>' : ''}`);
    $('#msRe', el) && ($('#msRe', el).onclick = boot);
  }
  function serverScreen(msg = '') {
    const el = screen(`<h2 style="margin:0 0 6px">Connect to your institute</h2><p class="muted">Enter the StudyQB address your institute gave you (for example <b>https://studyqb.yourinstitute.com</b>). You only need to do this once.</p>
      <label>Server address</label><input id="svUrl" placeholder="https://" value="${e(localStorage.getItem('studyqb.server') || '')}"><div class="err" id="svErr" style="margin:10px 0;min-height:18px">${e(msg)}</div><button class="btn primary" style="width:100%" id="svGo">Connect</button>`);
    $('#svGo', el).onclick = async () => {
      let u = $('#svUrl', el).value.trim().replace(/\/+$/, ''); if (!/^https?:\/\//.test(u)) u = 'https://' + u;
      try { const r = await fetch(u + '/api/config'); if (!r.ok) throw 0; localStorage.setItem('studyqb.server', u); location.reload(); } catch { $('#svErr', el).textContent = 'Could not reach a StudyQB server at that address.'; }
    };
  }
  function afterAuth(user) {
    localStorage.setItem(CACHE, JSON.stringify({ user, checked: Date.now() }));
    if (!user.access.ok) return lockScreen(user);
    start(user);
  }
  async function signOut() {
    try { await api('/api/logout', 'POST'); } catch { }
    token = ''; localStorage.removeItem(TK); localStorage.removeItem(CACHE); location.reload();
  }

  /* ---------- In-app account menu ---------- */
  function accountMenu() {
    const u = window.STUDYQB_AUTH.user; if (!u) return go('users');
    const acc = u.role !== 'student' ? 'Staff account' : u.access.until ? `Access until ${fmt(u.access.until)}` : 'Lifetime access';
    showMenu('companyMenu', $('#avatar'), `<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px"><div class="avatar" style="margin:0">${e(u.name[0])}</div><div><b>${e(u.name)}</b><div class="small muted">${e(u.email)}</div></div></div>
      <div class="ti small"><b>${e(u.plan || 'No plan')}</b> · ${acc}${u.companyLimit ? ` · ${companies().length} of ${u.companyLimit} companies used` : ''}</div><div class="ti small muted">${e(conf.institute || '')}</div>
      <div style="margin-top:12px" class="btn-group"><button class="btn sm" id="amPw">Change password</button>${['admin', 'instructor'].includes(u.role) ? '<button class="btn sm primary" id="amAdmin">Admin panel</button>' : ''}<button class="btn sm" id="amOut">Sign out</button></div>`, 'right');
    $('#amPw').onclick = () => changePassword(false); $('#amOut').onclick = signOut;
    $('#amAdmin') && ($('#amAdmin').onclick = () => window.open(BASE + '/admin/', '_blank'));
  }
  function changePassword(forced) {
    openModal(`${modalHead(forced ? 'Please set your own password' : 'Change password')}<div class="m-body">${forced ? '<p class="muted">You signed in with a temporary password. Choose a new one that only you know.</p>' : ''}
      <label>Current password</label><input id="cpCur" type="password"><label style="margin-top:10px">New password (min 8 characters)</label><input id="cpNew" type="password"><label style="margin-top:10px">Repeat new password</label><input id="cpNew2" type="password"></div>
      <div class="m-foot"><button class="btn" data-act="close">${forced ? 'Later' : 'Cancel'}</button><span class="err" id="cpErr"></span><button class="btn primary" id="cpGo">Save password</button></div>`, 'narrow');
    $('#cpGo').onclick = async () => {
      if ($('#cpNew').value !== $('#cpNew2').value) return $('#cpErr').textContent = 'The new passwords do not match';
      try { await api('/api/me/password', 'POST', { current: $('#cpCur').value, password: $('#cpNew').value }); window.STUDYQB_AUTH.user.mustChangePassword = false; closeModal(); toast('Password changed'); } catch (err) { $('#cpErr').textContent = err.message; }
    };
  }

  /* ---------- Boot ---------- */
  async function boot() {
    if (!CFG.requireLogin) return start(null);
    if (!BASE && IS_DESKTOP) return serverScreen();
    if (!BASE) return messageScreen('Server not set up', 'This copy of StudyQB needs a sign-in server, but none is configured. Ask your institute for the correct download, or set <b>server</b> in <code>config.js</code>.', false);
    try { conf = await api('/api/config'); plans = await api('/api/plans').catch(() => []); }
    catch {
      // offline: allow a recently verified user to keep working (useful for the desktop app)
      const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
      if (token && c?.user?.access?.ok && Date.now() - c.checked < OFFLINE_DAYS * 864e5 && (!c.user.access.until || c.user.access.until >= new Date().toISOString().slice(0, 10))) { start(c.user); return toast('Offline mode — could not reach the server'); }
      if (IS_DESKTOP && !CFG.server) return serverScreen('Could not reach ' + BASE + ' — check your internet, or correct the address.');
      return messageScreen('Cannot reach the StudyQB server', `Check your internet connection and try again.<br><span class="small">Server: ${e(BASE)}</span>`);
    }
    if (conf.needsSetup) return messageScreen('Almost ready', `No admin account exists yet. Open <a href="${e(BASE)}/admin/" target="_blank">${e(BASE)}/admin/</a> to create one.`);
    if (token) { try { const { user } = await api('/api/me'); return afterAuth(user); } catch { token = ''; localStorage.removeItem(TK); } }
    loginScreen();
  }
  boot();
})();
