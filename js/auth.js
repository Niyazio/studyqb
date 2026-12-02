/* StudyQB sign-in & access control for the app (web and desktop).
   Prices are private: plans are shown only to a signed-in user whose access has ended (or ends within 7 days). */
(function () {
  const CFG = window.STUDYQB_CONFIG || {};
  const IS_DESKTOP = /Electron/i.test(navigator.userAgent);
  const BASE = (CFG.server || localStorage.getItem('studyqb.server') || (location.protocol.startsWith('http') ? location.origin : '')).replace(/\/+$/, '');
  const TK = 'studyqb.token', CACHE = 'studyqb.auth.cache', OFFLINE_DAYS = 7;
  let token = localStorage.getItem(TK) || '', conf = {};
  const RENEW_DAYS = 5;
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
  const dur = d => !d ? 'Lifetime' : d % 30 === 0 ? (d === 30 ? '1 month' : d / 30 + ' months') : d + ' days';

  window.STUDYQB_AUTH.api = (...a) => api(...a);
  window.STUDYQB_AUTH.renew = () => planChooser(window.STUDYQB_AUTH.user, false);
  const renewable = u => u && ['student', 'institute'].includes(u.role) && !(u.role === 'student' && u.instituteId);
  const expiringSoon = u => u?.access?.ok && u.access.until && u.access.daysLeft < RENEW_DAYS;
  /** Banner across the top of the app during the last days of a plan. */
  function updateBanner(u) {
    let b = document.getElementById('planBanner');
    if (!expiringSoon(u)) { if (b) b.style.display = 'none'; return; }
    if (!b) { b = document.createElement('div'); b.id = 'planBanner'; document.getElementById('main').prepend(b); }
    b.style.cssText = 'display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:10px 16px;background:var(--warn-soft);color:var(--ink);border-bottom:1px solid var(--line);font-weight:600';
    const d = u.access.daysLeft + 1, who = u.role === 'institute' ? "Your institute's plan" : u.instituteId ? "Your institute's access" : 'Your plan';
    b.innerHTML = `⏳ ${who} expires on ${fmt(u.access.until)} — ${d} day${d === 1 ? '' : 's'} left.${renewable(u) ? ' <button class="btn sm primary" id="bnRenew">Renew now</button>' : ' Please contact your institute to renew.'}`;
    const btn = document.getElementById('bnRenew'); if (btn) btn.onclick = () => planChooser(u, false);
  }
  /** Once a day, after sign-in, show a full notice when the plan ends within RENEW_DAYS. */
  function expiryNotice(u) {
    if (!expiringSoon(u)) return;
    const key = 'studyqb.notice.' + u.id + '.' + new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    const d = u.access.daysLeft + 1;
    const el = screen(`<h2 style="margin:0 0 6px">⏳ Your plan is expiring soon</h2>
      <p>${u.role === 'institute' ? "Your institute's plan" : u.instituteId ? "Your institute's access" : 'Your plan'}${u.plan ? ' (<b>' + e(u.plan) + '</b>)' : ''} ends on <b>${fmt(u.access.until)}</b> — <b>${d} day${d === 1 ? '' : 's'} left</b>.</p>
      <p class="muted">${renewable(u) ? 'Renew now so your work is not interrupted. Your new period starts when the current one ends.' : 'Please ask your institute to renew so your access is not interrupted.'}</p>
      <div class="btn-group" style="margin-top:12px">${renewable(u) ? '<button class="btn primary" id="xnRenew">Renew now</button>' : ''}<button class="btn" id="xnGo">Continue to StudyQB</button></div>`);
    $('#xnGo', el).onclick = () => el.parentNode.removeChild(el);
    $('#xnRenew', el) && ($('#xnRenew', el).onclick = () => planChooser(u, false));
  }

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
      updateBanner(user); if (!user.mustChangePassword) expiryNotice(user);
      if (typeof renderShell === 'function') renderShell();
      if (!start.timer) start.timer = setInterval(recheck, 30 * 60e3);
    }
  }
  async function recheck() {
    try { const { user } = await api('/api/me'); localStorage.setItem(CACHE, JSON.stringify({ user, checked: Date.now() })); window.STUDYQB_AUTH.user = user; updateBanner(user); if (typeof renderShell === 'function') renderShell(); if (!user.access.ok) lockScreen(user); else if (user.mustChangePassword && !document.getElementById('cpGo')) changePassword(true); }
    catch (err) { if (err.status === 401) { token = ''; localStorage.removeItem(TK); loginScreen('Your session ended. Please sign in again.'); } }
  }

  /* ---------- Screens ---------- */
  function screen(inner, wide) {
    let el = document.getElementById('authScreen');
    if (!el) { el = document.createElement('div'); el.id = 'authScreen'; document.body.appendChild(el); }
    el.innerHTML = `<style>#authScreen{position:fixed;inset:0;z-index:300;background:var(--bg);overflow:auto;display:flex;flex-direction:column;align-items:center;padding:40px 16px}
      #authScreen .ac{width:min(${wide ? 900 : 440}px,100%);background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:32px;box-shadow:var(--shadow-lg)}
      #authScreen .ac img{height:38px;margin-bottom:14px}#authScreen label{margin-top:12px}
      #authScreen .plans{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin:16px 0}
      #authScreen .pc{border:1.5px solid var(--line);border-radius:12px;padding:16px;cursor:pointer;background:var(--panel)}#authScreen .pc:hover{border-color:var(--brand)}#authScreen .pc.sel{border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}
      #authScreen .pc .pr{font-size:22px;font-weight:800;margin:4px 0}</style>
      <div class="ac"><img src="assets/logo.svg" class="logo-light" alt="StudyQB"><img src="assets/logo-dark.svg" class="logo-dark" alt="StudyQB">${inner}</div>`;
    return el;
  }
  function loginScreen(msg = '') {
    const el = screen(`<h2 style="margin:0 0 4px">Sign in to StudyQB</h2><div class="muted small" id="auInst">${e(conf.institute || '')}</div>
      <label>Email</label><input id="auEmail" type="email" autocomplete="username"><label>Password</label><input id="auPw" type="password" autocomplete="current-password">
      <div class="err" id="auErr" style="margin:10px 0;min-height:18px">${e(msg)}</div><button class="btn primary" style="width:100%" id="auGo">Sign in</button>
      <div id="auExtra">${signupHtml()}</div>
      <p class="small muted" style="text-align:center">Forgot your password? Ask your instructor to reset it.</p>
      <p class="small" style="text-align:center;margin-top:14px;border-top:1px solid var(--line);padding-top:14px">${IS_DESKTOP ? '' : '<a href="download.html">💻 Download the app</a> · '}<a href="${IS_DESKTOP ? (BASE || 'https://studyqb.vercel.app') + '/guide/' : 'guide/'}" target="_blank">📘 User guide</a></p>`);
    const go = async () => {
      const btn = $('#auGo', el); if (btn.disabled) return;
      if (!$('#auEmail', el).value.trim() || !$('#auPw', el).value) return $('#auErr', el).textContent = 'Enter your email and password';
      btn.disabled = true; btn.textContent = 'Signing in…'; $('#auErr', el).textContent = '';
      try { const r = await api('/api/login', 'POST', { email: $('#auEmail', el).value, password: $('#auPw', el).value }); token = r.token; localStorage.setItem(TK, token); afterAuth(r.user); }
      catch (err) { $('#auErr', el).textContent = err.message; btn.disabled = false; btn.textContent = 'Sign in'; }
    };
    $('#auGo', el).onclick = go; $('#auPw', el).addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); }); $('#auEmail', el).addEventListener('keydown', ev => { if (ev.key === 'Enter') $('#auPw', el).focus(); });
    bindSignup();
    setTimeout(() => $('#auEmail', el)?.focus(), 30);
  }
  const signupHtml = () => '<p class="small muted" style="text-align:center;margin-top:16px">Accounts are created for you by StudyQB or your institute.</p>';
  function bindSignup() { }
  /** Update the visible sign-in screen after fresh settings arrive, without touching what the user has typed. */
  function updateLoginExtras() {
    const i = document.getElementById('auInst'), x = document.getElementById('auExtra');
    if (i) i.textContent = conf.institute || '';
    if (x) { x.innerHTML = signupHtml(); bindSignup(); }
  }
  async function refreshConf() {
    const c = await api('/api/config');
    conf = c; localStorage.setItem('studyqb.conf', JSON.stringify(c));
    return c;
  }
  /** Plan chooser: shown when access has ended (lock screen) or from the account menu when it ends within 7 days. */
  async function planChooser(user, locked) {
    let data = { plans: [], requests: [] };
    try { data = await api('/api/my/plans'); } catch { }
    const a = user.access || {}, isMgr = user.role === 'institute';
    const why = a.reason === 'suspended' ? 'Your account has been suspended. Please contact the administrator.'
      : /^institute-/.test(a.reason || '') && !isMgr ? `Your institute${user.instituteName ? ' (' + e(user.instituteName) + ')' : ''} does not have an active plan. Please contact your institute.`
      : /expired/.test(a.reason || '') ? `${isMgr ? "Your institute's" : 'Your'} access ended on <b>${fmt(a.until)}</b>. Choose a plan to continue — your practice data is kept safe on this device.`
      : !a.ok ? `${isMgr ? 'Your institute does' : 'You do'} not have an active plan yet. Choose one below to get started.`
      : `${isMgr ? "Your institute's" : 'Your'} access ends on <b>${fmt(a.until)}</b>. You can renew now — the new period starts when the current one ends.`;
    const pending = data.requests.find(r => r.status === 'pending'), last = data.requests[0];
    const sym = curSym(data.currency);
    const plans = data.plans.slice().sort((x, y) => (x.companies || 1e9) - (y.companies || 1e9) || (x.days || 1e9) - (y.days || 1e9));
    const blocked = a.reason === 'suspended' || (/^institute-/.test(a.reason || '') && !isMgr);
    const html = `<h2 style="margin:0 0 6px">Hi ${e(user.name.split(' ')[0])}${locked ? ', access needed' : ', renew your plan'}</h2><p>${why}</p>
      ${pending ? `<div class="hint">⏳ Your request for <b>${e(pending.planName)}</b> was sent on ${fmt(pending.created.slice(0, 10))}. Access starts as soon as the administrator confirms your payment.</div>` : last?.status === 'rejected' ? `<div class="hint">Your last request was not approved${last.reason ? ': ' + e(last.reason) : ''}. You can choose again below.</div>` : ''}
      ${plans.length ? `<h3 style="margin-top:18px">${pending ? 'Change your choice' : 'Choose a plan'}</h3><div class="plans">${plans.map(p => `<div class="pc" data-plan="${p.id}"><b>${e(p.name)}</b><div class="pr">${p.price ? sym + (+p.price).toLocaleString('en-IN') : 'Free'}</div><div class="small muted">${dur(p.days)} · ${p.companies ? p.companies + (p.companies === 1 ? ' company' : ' companies') : 'Unlimited companies'}${isMgr ? ' (company credits for your students)' : ''}</div>${p.desc ? `<div class="small" style="margin-top:6px">${e(p.desc)}</div>` : ''}</div>`).join('')}</div>
        <div class="hint" style="white-space:pre-line"><b>How to pay</b>\n${e(data.paymentInfo || '')}${data.supportEmail || data.supportPhone ? '\nContact: ' + e([data.supportEmail, data.supportPhone].filter(Boolean).join(' · ')) : ''}</div>
        <label>Payment reference (UPI / transaction ID) — optional</label><input id="rqRef" placeholder="Add it after you pay, so the admin can match it"><label>Message (optional)</label><input id="rqNote">
        <div class="err" id="rqErr" style="margin:10px 0;min-height:18px"></div>` : blocked ? '' : '<p class="muted">No plans are available right now. Please contact the administrator.</p>'}
      <div class="btn-group">${plans.length ? '<button class="btn primary" id="rqGo" disabled>Send request</button>' : ''}${locked ? '<button class="btn" id="lkRe">Check again</button><button class="btn" id="lkOut">Sign out</button>' : '<button class="btn" id="rqClose">Close</button>'}</div>`;
    const el = screen(html, true);
    let chosen = '';
    $$('.pc', el).forEach(c => c.onclick = () => { chosen = c.dataset.plan; $$('.pc', el).forEach(x => x.classList.toggle('sel', x === c)); $('#rqGo', el).disabled = false; });
    $('#rqGo', el) && ($('#rqGo', el).onclick = async () => { try { await api('/api/my/request', 'POST', { planId: chosen, ref: $('#rqRef', el).value, note: $('#rqNote', el).value }); planChooser(user, locked); } catch (err) { $('#rqErr', el).textContent = err.message; } });
    $('#lkRe', el) && ($('#lkRe', el).onclick = boot);
    $('#lkOut', el) && ($('#lkOut', el).onclick = signOut);
    $('#rqClose', el) && ($('#rqClose', el).onclick = () => el.remove());
  }
  const lockScreen = user => planChooser(user, true);
  function messageScreen(title, msg, retry = true) {
    const el = screen(`<h2 style="margin:0 0 6px">${title}</h2><p class="muted">${msg}</p>${retry ? '<button class="btn primary" id="msRe">Try again</button>' : ''}`);
    $('#msRe', el) && ($('#msRe', el).onclick = boot);
  }
  function serverScreen(msg = '') {
    const el = screen(`<h2 style="margin:0 0 6px">Connect to your institute</h2><p class="muted">Enter the StudyQB address you were given (for example <b>https://studyqb.example.com</b>). You only need to do this once.</p>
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
    const a = u.access, canRenew = renewable(u) && (!a.ok || (a.until && a.daysLeft < RENEW_DAYS));
    const acc = !['student', 'institute'].includes(u.role) ? 'Staff account' : a.until ? `${u.planStart ? 'Started ' + fmt(u.planStart) + ' · ' : ''}Expires ${fmt(a.until)}` : 'Lifetime access';
    showMenu('companyMenu', $('#avatar'), `<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px"><div class="avatar" style="margin:0">${e(u.name[0])}</div><div><b>${e(u.name)}</b><div class="small muted">${e(u.email)}</div></div></div>
      ${u.instituteName ? `<div class="ti small">🏫 ${e(u.instituteName)}${u.role === 'institute' ? ' · Institute account' : ''}</div>` : ''}<div class="ti small"><b>${e(u.plan || (['student', 'institute'].includes(u.role) ? 'No plan' : ''))}</b> · ${acc}${u.companyLimit && u.role === 'student' ? ` · ${companies().length} of ${u.companyLimit} companies used` : ''}</div>
      <div style="margin-top:12px" class="btn-group">${canRenew ? '<button class="btn sm primary" id="amRenew">Renew plan</button>' : ''}<button class="btn sm" id="amPw">Change password</button>${u.role === 'institute' ? `<button class="btn sm ${canRenew ? '' : 'primary'}" id="amInst">Institute panel</button>` : ''}${['admin', 'instructor'].includes(u.role) ? '<button class="btn sm" id="amAdmin">Admin panel</button>' : ''}<button class="btn sm" id="amOut">Sign out</button></div>`, 'right');
    $('#amPw').onclick = () => changePassword(false); $('#amOut').onclick = signOut;
    $('#amRenew') && ($('#amRenew').onclick = () => planChooser(u, false));
    $('#amAdmin') && ($('#amAdmin').onclick = () => window.open(BASE + '/admin/', '_blank'));
    $('#amInst') && ($('#amInst').onclick = () => { $$('.menu-pop').forEach(m => m.classList.add('hidden')); go('institute'); });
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
    if (!BASE) return messageScreen('Server not set up', 'This copy of StudyQB needs a sign-in server, but none is configured. Set <b>server</b> in <code>config.js</code>.', false);
    try { conf = JSON.parse(localStorage.getItem('studyqb.conf') || '{}'); } catch { conf = {}; }
    const c = (() => { try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { return null; } })();
    const todayStr = new Date().toISOString().slice(0, 10);
    const cachedOk = token && c?.user?.access?.ok && (!c.user.access.until || c.user.access.until >= todayStr);

    // Fast path 1: recently verified user → open the app at once, verify in the background.
    if (cachedOk && Date.now() - c.checked < 12 * 3600e3) {
      start(c.user);
      refreshConf().catch(() => { });
      recheck();
      return;
    }
    // Fast path 2: not signed in → show the sign-in form at once, fetch settings in the background.
    if (!token) {
      if (!conf.needsSetup) loginScreen();
      try { await refreshConf(); } catch { if (!conf.institute) return messageScreen('Cannot reach the StudyQB server', `Check your internet connection and try again.<br><span class="small">Server: ${e(BASE)}</span>`); return; }
      if (conf.needsSetup) return messageScreen('Almost ready', 'The administrator has not finished setting up StudyQB yet. Please try again later.');
      if (document.getElementById('auEmail')) updateLoginExtras(); else loginScreen();
      return;
    }
    // Signed in but not recently verified → check with the server.
    try { await refreshConf(); }
    catch {
      if (cachedOk && Date.now() - c.checked < OFFLINE_DAYS * 864e5) { start(c.user); return toast('Offline mode — could not reach the server'); }
      if (IS_DESKTOP && !CFG.server) return serverScreen('Could not reach ' + BASE + ' — check your internet, or correct the address.');
      return messageScreen('Cannot reach the StudyQB server', `Check your internet connection and try again.<br><span class="small">Server: ${e(BASE)}</span>`);
    }
    if (conf.needsSetup) return messageScreen('Almost ready', 'The administrator has not finished setting up StudyQB yet. Please try again later.');
    try { const { user } = await api('/api/me'); return afterAuth(user); } catch { token = ''; localStorage.removeItem(TK); }
    loginScreen();
  }
  boot();
})();
