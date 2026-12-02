/* StudyQB Institute panel (inside the app, for institute accounts only).
   Shows the institute's plan and company credits; adds students, resets passwords, releases certificates.
   Students cannot be removed by the institute: it sends a removal request that StudyQB reviews.
   After a renewal, students from the previous plan must be continued (uses credits) or deleted.
   1 credit = 1 practice company for one student. */

const instApi = (path, method, body) => window.STUDYQB_AUTH.api(path, method, body);
const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
let INST = null;

VIEWS.institute = () => `<div class="page-head"><h1>Institute panel</h1></div><div id="instBody" class="muted">Loading…</div>`;
VIEWS.institute.after = async () => {
  if (window.STUDYQB_AUTH?.user?.role !== 'institute') { $('#instBody').innerHTML = '<div class="card">This page is only for institute accounts.</div>'; return; }
  try { INST = await instApi('/api/inst'); $('#instBody').classList.remove('muted'); renderInstitute(); }
  catch (e) { $('#instBody').innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
};
PAGE_NAMES.institute = 'Institute panel';

function renderInstitute() {
  const i = INST.institute, a = i.access || {}, total = +i.credits || 0, used = i.creditsUsed || 0, left = i.creditsLeft || 0;
  const pct = total ? Math.min(100, used / total * 100) : 0;
  const curList = INST.students.filter(x => x.current), oldList = INST.students.filter(x => !x.current);
  const status = !a.ok ? (a.reason === 'suspended' ? '<span class="pill Overdue">Suspended</span>' : i.accessUntil ? '<span class="pill Overdue">Expired</span>' : '<span class="pill Open">No plan</span>') : a.until && a.daysLeft < 5 ? `<span class="pill Open">${a.daysLeft + 1} day(s) left</span>` : '<span class="pill Paid">Active</span>';
  const canRenew = !a.ok || (a.until && a.daysLeft < 5);
  $('#instBody').innerHTML = `
  <div class="row">
    <div class="card" style="flex:1 1 360px"><div class="card-h"><h2>Plan</h2>${status}</div>
      <div class="big" style="font-size:22px">${esc(i.plan || 'No plan yet')}</div>
      <table style="margin-top:10px"><tr><td class="muted">Plan started</td><td><b>${fmtD(i.startDate)}</b></td></tr><tr><td class="muted">Expires on</td><td><b>${i.accessUntil === null ? 'Never (lifetime)' : fmtD(i.accessUntil)}</b></td></tr>${a.ok && a.until ? `<tr><td class="muted">Days left</td><td><b>${a.daysLeft + 1}</b></td></tr>` : ''}</table>
      <div class="btn-group" style="margin-top:12px">${canRenew ? `<button class="btn primary" id="instRenew">${i.plan ? 'Renew plan' : 'Request a plan'}</button>` : `<button class="btn" disabled title="Renewal opens 5 days before your plan expires">Renew plan</button>`}</div>
      ${!canRenew ? '<div class="small muted" style="margin-top:8px">The Renew button opens 5 days before your plan expires.</div>' : ''}</div>
    <div class="card" style="flex:1 1 360px"><div class="card-h"><h2>Company credits</h2><span class="muted small">1 credit = 1 practice company for one student</span></div>
      <div style="display:flex;gap:26px;flex-wrap:wrap"><div><div class="muted small">TOTAL</div><div class="big">${total}</div></div><div><div class="muted small">USED</div><div class="big">${used}</div></div><div><div class="muted small">REMAINING</div><div class="big" style="color:${left ? 'var(--good)' : 'var(--bad)'}">${left}</div></div></div>
      <div class="hbar" style="margin-top:12px"><span style="width:${pct}%"></span></div>
      <div class="small muted">${curList.length} student${curList.length === 1 ? '' : 's'} in this plan · ${used} of ${total} credits used</div></div>
    <div class="card" style="flex:1 1 300px"><div class="card-h"><h2>Certificate</h2>${i.hasLogo ? '<span class="pill Paid">Logo added</span>' : '<span class="pill Open">No logo yet</span>'}</div>
      <table><tr><td class="muted">Course</td><td><b>${esc(i.certCourse || 'QuickBooks Accounting')}</b></td></tr><tr><td class="muted">Signed by</td><td><b>${esc(i.certSignName || '—')}</b></td></tr><tr><td class="muted">Role</td><td><b>${esc(i.certSignRole || 'Course Instructor')}</b></td></tr><tr><td class="muted">Signature</td><td><b>${i.hasSignature ? 'Added' : '—'}</b></td></tr></table>
      <div class="btn-group" style="margin-top:12px"><button class="btn primary" id="instCert">Certificate settings</button></div></div>
  </div>
  <div class="page-head" style="margin-top:22px"><h2 style="margin:0">Students</h2><div class="btn-group"><input id="instQ" placeholder="Search students" style="width:220px"><button class="btn" id="instExport">⬇ Export list</button><button class="btn primary" id="instAdd" ${!a.ok || !left ? `disabled title="${!a.ok ? 'Your plan is not active' : 'No company credits left'}"` : ''}>＋ Add students</button></div></div>
  ${!a.ok ? `<div class="hint">Your institute's plan is not active, so your students cannot sign in. ${canRenew ? 'Click <b>Renew plan</b> above.' : ''}</div>` : !left ? '<div class="hint">All company credits are assigned. Renew with a bigger plan to add more students.</div>' : ''}
  ${oldList.length ? `<div class="card" style="margin-bottom:14px;border:2px solid var(--warn)"><h2>Students from your previous plan (${oldList.length})</h2>
    <p class="small">Your plan was renewed. Choose <b>Continue</b> to keep a student in the new plan (this uses company credits), or <b>Delete</b> if they have finished. ${i.prevUntil ? `Students you do not continue can still sign in until <b>${fmtD(i.prevUntil)}</b>.` : 'Students you do not continue cannot sign in.'}</p>
    <table><tr><th>Name</th><th>Email</th><th class="num">Companies before</th><th>Exam</th><th>Certificate</th><th>Actions</th></tr>
    ${oldList.map(st => `<tr><td><b>${esc(st.name)}</b></td><td>${esc(st.email)}</td><td class="num">${st.companies}</td><td>${st.examBest == null ? '—' : st.examBest + '%'}</td><td>${st.certificate ? '<span class="pill Paid">Released</span>' : '—'}</td>
      <td><div class="btn-group" style="flex-wrap:nowrap"><button class="btn sm primary" data-scont="${st.id}" ${!a.ok || !left ? 'disabled' : ''}>Continue</button><button class="btn sm danger" data-sdelold="${st.id}">Delete</button></div></td></tr>`).join('')}</table></div>` : ''}
  <div class="tbl-wrap"><table><tr><th>Name</th><th>Email (sign-in)</th><th>Batch</th><th class="num">Companies</th><th>Status</th><th>Exam (best)</th><th>Certificate</th><th>Actions</th></tr>
  ${curList.map(st => `<tr data-row="${esc((st.name + ' ' + st.email + ' ' + (st.batch || '')).toLowerCase())}"><td><b>${esc(st.name)}</b>${st.phone ? `<div class="small muted">${esc(st.phone)}</div>` : ''}<div class="small muted">last sign-in ${st.lastLogin ? new Date(st.lastLogin).toLocaleDateString() : 'never'}</div></td><td>${esc(st.email)}</td><td>${esc(st.batch || '')}</td><td class="num">${st.companies}</td>
    <td>${st.removalRequested ? '<span class="pill Open">Removal requested</span>' : st.mustChangePassword ? '<span class="pill Open">Not signed in yet</span>' : '<span class="pill Paid">Active</span>'}</td>
    <td>${st.examBest == null ? '<span class="muted">not taken</span>' : `<b>${st.examBest}%</b> <span class="small muted">(${st.attempts} attempt${st.attempts === 1 ? '' : 's'})</span>`}</td>
    <td>${st.certificate ? `<a href="${certLink(st.certificate.code)}" target="_blank">⬇ Download</a><div class="small muted">${fmtD(st.certificate.issued)}</div>` : `<button class="btn sm" data-scert="${st.id}">Release</button>`}</td>
    <td><div class="btn-group" style="flex-wrap:nowrap"><button class="btn sm" data-sedit="${st.id}">Edit</button><button class="btn sm" data-sreset="${st.id}">Reset password</button><button class="btn sm danger" data-sremreq="${st.id}" ${st.removalRequested ? 'disabled' : ''}>Request removal</button></div></td></tr>`).join('') || `<tr><td colspan="8" class="muted" style="text-align:center;padding:26px">${oldList.length ? 'No students in your new plan yet. <b>Continue</b> students from your previous plan above, or click <b>Add students</b>.' : 'No students yet. Click <b>Add students</b> to give your students access.'}</td></tr>`}</table></div>
  ${(INST.removals || []).length ? `<h3 style="margin-top:20px">Removal requests</h3><div class="tbl-wrap"><table><tr><th>Date</th><th>Student</th><th>Reason</th><th>Status</th></tr>${INST.removals.map(x => `<tr><td>${new Date(x.created).toLocaleDateString()}</td><td>${esc(x.studentName)}</td><td class="small">${esc(x.reason)}</td><td>${x.status === 'pending' ? '<span class="pill Open">Waiting for StudyQB</span>' : x.status === 'approved' ? `<span class="pill Paid">Removed</span>${x.creditsReturned ? ' <span class="small muted">credits returned</span>' : ''}` : `<span class="pill Overdue">Not approved</span>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ''}`}</td></tr>`).join('')}</table></div>` : ''}`;
  $('#instRenew') && ($('#instRenew').onclick = () => window.STUDYQB_AUTH.renew());
  $('#instCert').onclick = certSettingsForm;
  $('#instAdd').onclick = addStudentsForm;
  $('#instExport').onclick = () => download(`students-${today()}.csv`, [['Name', 'Email', 'Batch', 'Phone', 'Companies', 'Status', 'Last sign-in'], ...INST.students.map(s => [s.name, s.email, s.batch, s.phone, s.companies, s.status, s.lastLogin || ''])].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  $('#instQ').oninput = e => { const q = e.target.value.toLowerCase(); $$('tr[data-row]').forEach(tr => tr.classList.toggle('hidden', !tr.dataset.row.includes(q))); };
  $$('[data-sedit]').forEach(b => b.onclick = () => editStudentForm(INST.students.find(s => s.id === b.dataset.sedit)));
  $$('[data-sreset]').forEach(b => b.onclick = async () => {
    const s = INST.students.find(x => x.id === b.dataset.sreset);
    if (!confirm(`Create a new password for ${s.name}? They will be signed out and must use the new password.`)) return;
    try { const r = await instApi(`/api/inst/students/${s.id}/reset-password`, 'POST', {}); showStudentLogins([r], 'New password'); } catch (e) { toast(e.message); }
  });
  $$('[data-sremreq]').forEach(b => b.onclick = () => removalRequestForm(INST.students.find(x => x.id === b.dataset.sremreq)));
  $$('[data-scert]').forEach(b => b.onclick = async () => {
    const st = INST.students.find(x => x.id === b.dataset.scert);
    if (!confirm(`Release the completion certificate for ${st.name}? They will be able to view and download it in StudyQB. (Exam marks are not shown on the certificate.)`)) return;
    try { const r = await instApi(`/api/inst/students/${st.id}/certificate`, 'POST', {}); INST = { institute: r.institute, students: r.students, removals: r.removals }; renderInstitute(); toast('Certificate released'); } catch (e) { toast(e.message); }
  });
  $$('[data-scont]').forEach(b => b.onclick = async () => {
    const st = INST.students.find(x => x.id === b.dataset.scont);
    const n = prompt(`Continue ${st.name} in your new plan. How many companies? (uses credits — ${INST.institute.creditsLeft} left)`, String(st.companies));
    if (n === null) return;
    try { INST = await instApi(`/api/inst/students/${st.id}/continue`, 'POST', { companies: +n || 1 }); renderInstitute(); toast(`${st.name} continued`); } catch (e) { toast(e.message); }
  });
  $$('[data-sdelold]').forEach(b => b.onclick = async () => {
    const st = INST.students.find(x => x.id === b.dataset.sdelold);
    if (!confirm(`Delete ${st.name} from your previous plan? They will no longer be able to sign in.`)) return;
    try { INST = await instApi(`/api/inst/students/${st.id}`, 'DELETE'); renderInstitute(); toast('Deleted'); } catch (e) { toast(e.message); }
  });
}

function certLink(code) { const base = location.protocol.startsWith('http') ? '.' : (window.STUDYQB_AUTH.base || ''); return `${base}/certificate.html?code=${encodeURIComponent(code)}`; }
function removalRequestForm(st) {
  openModal(`${modalHead('Request removal — ' + esc(st.name))}<div class="m-body"><p>Students can only be removed by StudyQB. Tell us why this student should be removed; we review every request.</p>
    <label>Reason *</label><textarea id="rmReason" rows="4" placeholder="e.g. Added by mistake with the wrong email"></textarea></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><span class="err" id="rmErr"></span><button class="btn primary" id="rmGo">Send request</button></div>`, 'narrow');
  $('#rmGo').onclick = async () => {
    try { INST = await instApi(`/api/inst/students/${st.id}/removal-request`, 'POST', { reason: $('#rmReason').value }); closeModal(); renderInstitute(); toast('Removal request sent to StudyQB'); }
    catch (e) { $('#rmErr').textContent = e.message; }
  };
}

/* Certificate settings: institute logo, signatory name and role, course title. */
function resizeLogo(file, max = 480) {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return rej(new Error('Choose a PNG, JPG or WEBP image'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/png')); };
    img.onerror = () => rej(new Error('This image could not be read')); img.src = url;
  });
}
async function certSettingsForm() {
  let cs; try { cs = await instApi('/api/inst/certificate-settings'); } catch (e) { return toast(e.message); }
  let logo = cs.logo, sign = cs.signature;
  openModal(`${modalHead('Certificate settings')}<div class="m-body">
    <p class="small muted">These details are printed on the completion certificates you release. Exam marks are never printed.</p>
    <label>Institute logo</label>
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:6px"><div id="csLogoBox" style="width:110px;height:70px;border:1px dashed var(--line-2);border-radius:8px;display:grid;place-items:center;overflow:hidden;background:#fff"></div>
      <div><input type="file" id="csFile" accept="image/png,image/jpeg,image/webp" style="width:auto"><div class="small muted">PNG, JPG or WEBP. A transparent PNG looks best.</div><button class="btn sm" id="csRm" style="margin-top:6px">Remove logo</button></div></div>
    <label>Signature (optional)</label>
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:6px"><div id="csSigBox" style="width:160px;height:60px;border:1px dashed var(--line-2);border-radius:8px;display:grid;place-items:center;overflow:hidden;background:#fff"></div>
      <div><input type="file" id="csSigFile" accept="image/png,image/jpeg,image/webp" style="width:auto"><div class="small muted">Sign on white paper and take a clear photo or scan, or use a transparent PNG.</div><button class="btn sm" id="csSigRm" style="margin-top:6px">Remove signature</button></div></div>
    <div class="form-grid" style="margin:10px 0 6px"><div><label>Instructor / signatory name</label><input id="csName" maxlength="80" value="${esc(cs.signName)}" placeholder="e.g. John Carter"></div>
    <div><label>Role</label><input id="csRole" maxlength="80" value="${esc(cs.signRole)}" placeholder="Course Instructor"></div></div>
    <label>Course title</label><input id="csCourse" maxlength="90" value="${esc(cs.course)}" placeholder="QuickBooks Accounting">
    <div class="small muted">Leave a field empty to use the default (role “Course Instructor”, course “QuickBooks Accounting”).</div></div>
    <div class="m-foot"><button class="btn" id="csPrev">Preview certificate</button><span class="err" id="csErr"></span><button class="btn primary" id="csSave">Save</button></div>`);
  const showLogo = () => { $('#csLogoBox').innerHTML = logo ? `<img src="${logo}" style="max-width:100%;max-height:100%">` : '<span class="small muted">No logo</span>'; };
  showLogo();
  const showSig = () => { $('#csSigBox').innerHTML = sign ? `<img src="${sign}" style="max-width:100%;max-height:100%">` : '<span class="small muted">No signature</span>'; };
  showSig();
  $('#csSigFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { sign = await resizeLogo(f, 640); showSig(); $('#csErr').textContent = ''; } catch (er) { $('#csErr').textContent = er.message; } };
  $('#csSigRm').onclick = () => { sign = ''; $('#csSigFile').value = ''; showSig(); };
  $('#csFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { logo = await resizeLogo(f); showLogo(); $('#csErr').textContent = ''; } catch (er) { $('#csErr').textContent = er.message; } };
  $('#csRm').onclick = () => { logo = ''; $('#csFile').value = ''; showLogo(); };
  const vals = () => ({ logo, signature: sign, signName: $('#csName').value.trim(), signRole: $('#csRole').value.trim(), course: $('#csCourse').value.trim() });
  $('#csPrev').onclick = () => {
    const v = vals(), w = window.open(certLink('').replace(/\?code=$/, '?preview=1'), '_blank');
    const cert = { name: 'Angel Martin', institute: cs.institute, course: v.course || 'QuickBooks Accounting', signName: v.signName, signRole: v.signRole || 'Course Instructor', logo: v.logo, signature: v.signature, issued: today(), code: 'SQB-0000-PREVIEW' };
    const onMsg = e => { if (e.source === w && e.data?.type === 'sqb-cert-ready') w.postMessage({ type: 'sqb-cert-preview', cert }, '*'); if (e.source === w && e.data?.type === 'sqb-cert-ack') removeEventListener('message', onMsg); };
    addEventListener('message', onMsg);
  };
  $('#csSave').onclick = async () => {
    try { await instApi('/api/inst/certificate-settings', 'PUT', vals()); closeModal(); INST = await instApi('/api/inst'); renderInstitute(); toast('Certificate settings saved'); }
    catch (e) { $('#csErr').textContent = e.message; }
  };
}

function addStudentsForm() {
  const left = INST.institute.creditsLeft;
  const rowHtml = () => `<tr><td><input data-c="name" placeholder="e.g. Angel Martin"></td><td><input data-c="email" type="email" placeholder="angel@example.com"></td><td><input data-c="batch" placeholder="Batch"></td><td style="width:110px"><input data-c="companies" type="number" min="1" value="1"></td><td><input data-c="password" placeholder="Auto-generate"></td><td><button class="btn sm" data-rm title="Remove row">✕</button></td></tr>`;
  openModal(`${modalHead('Add students')}<div class="m-body">
    <div class="hint">Each student needs a <b>name</b> and an <b>email</b> they will sign in with. <b>Companies</b> = how many practice companies this student can create; each one uses 1 credit. Leave the password empty to generate one.</div>
    <div class="tabs"><a class="active" data-mode="rows">Type in</a><a data-mode="paste">Paste a list</a></div>
    <div id="mRows"><table class="lines"><tr><th>Name *</th><th>Email *</th><th>Batch</th><th>Companies</th><th>Password</th><th></th></tr><tbody id="sRows">${rowHtml()}</tbody></table><button class="btn sm" id="sMore" style="margin-top:8px">＋ Another student</button></div>
    <div id="mPaste" class="hidden"><label>One student per line: <b>name, email, companies</b> (companies optional, default 1)</label><textarea id="sPaste" rows="8" placeholder="Angel Martin, angel@example.com, 1&#10;John Carter, john@example.com, 2"></textarea></div>
    <div class="sticky-sum" style="position:static;margin-top:14px"><div><span class="muted small">CREDITS NEEDED</span><b id="sNeed">1</b></div><div><span class="muted small">CREDITS REMAINING</span><b>${left}</b></div><div id="sAfter"></div></div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><span class="err" id="sErr"></span><button class="btn primary" id="sSave">Add students</button></div>`, 'wide');
  let mode = 'rows';
  const collect = () => mode === 'rows'
    ? $$('#sRows tr').map(tr => Object.fromEntries($$('[data-c]', tr).map(i => [i.dataset.c, i.value.trim()]))).filter(r => r.name || r.email)
    : $('#sPaste').value.split(/\r?\n/).map(l => l.split(/[,\t;]/).map(x => x.trim())).filter(c => c[0] || c[1]).map(c => ({ name: c[0], email: c[1], companies: c[2] || 1 }));
  const upd = () => { const rows = collect(), need = rows.reduce((s, r) => s + Math.max(1, Math.floor(+r.companies || 1)), 0); $('#sNeed').textContent = need; $('#sAfter').innerHTML = need > left ? `<span class="err">Not enough credits (${need - left} short)</span>` : `<span class="muted small">AFTER ADDING</span><b>${left - need} left</b>`; $('#sSave').disabled = !rows.length || need > left; };
  $$('[data-mode]').forEach(a => a.onclick = () => { mode = a.dataset.mode; $$('[data-mode]').forEach(x => x.classList.toggle('active', x === a)); $('#mRows').classList.toggle('hidden', mode !== 'rows'); $('#mPaste').classList.toggle('hidden', mode !== 'paste'); upd(); });
  $('#sMore').onclick = () => { $('#sRows').insertAdjacentHTML('beforeend', rowHtml()); upd(); };
  $('#modal').oninput = upd;
  $('#modal').onclick = e => { if (e.target.closest('[data-rm]') && $$('#sRows tr').length > 1) { e.target.closest('tr').remove(); upd(); } };
  upd();
  $('#sSave').onclick = async () => {
    const rows = collect(); if (!rows.length) return;
    $('#sSave').disabled = true; $('#sErr').textContent = '';
    try {
      const r = await instApi('/api/inst/students', 'POST', { students: rows });
      INST = { institute: r.institute, students: r.students, removals: r.removals || INST.removals }; renderInstitute();
      if (r.added.length) showStudentLogins(r.added, `${r.added.length} student${r.added.length === 1 ? '' : 's'} added`, r.skipped);
      else { $('#sErr').textContent = r.skipped.map(s => `${s.email || '?'}: ${s.reason}`).join('; '); $('#sSave').disabled = false; }
    } catch (e) { $('#sErr').textContent = e.message; $('#sSave').disabled = false; }
  };
}

function editStudentForm(s) {
  const left = INST.institute.creditsLeft;
  openModal(`${modalHead('Edit ' + esc(s.name))}<div class="m-body"><div class="form-grid">
    <div><label>Name</label><input id="eName" value="${esc(s.name)}"></div><div><label>Email (sign-in)</label><input id="eEmail" type="email" value="${esc(s.email)}"></div>
    <div><label>Batch</label><input id="eBatch" value="${esc(s.batch || '')}"></div><div><label>Phone</label><input id="ePhone" value="${esc(s.phone || '')}"></div>
    <div><label>Companies (credits)</label><input id="eCo" type="number" min="${s.companies}" max="${s.companies + left}" value="${s.companies}"><div class="small muted">Can be increased up to ${s.companies + left} (${left} credit(s) free). Companies already given cannot be reduced.</div></div></div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><span class="err" id="eErr"></span><button class="btn primary" id="eSave">Save</button></div>`, 'narrow');
  $('#eSave').onclick = async () => {
    try { INST = await instApi(`/api/inst/students/${s.id}`, 'PUT', { name: $('#eName').value, email: $('#eEmail').value, batch: $('#eBatch').value, phone: $('#ePhone').value, companies: $('#eCo').value }); closeModal(); renderInstitute(); toast('Saved'); }
    catch (e) { $('#eErr').textContent = e.message; }
  };
}

function showStudentLogins(list, title, skipped = []) {
  const site = location.protocol.startsWith('http') ? location.origin : (window.STUDYQB_AUTH.base || '');
  const text = list.map(c => `${c.name}\nEmail: ${c.email}\nPassword: ${c.password}${c.companies ? `\nCompanies: ${c.companies}` : ''}\nSign in at: ${site}/`).join('\n\n');
  openModal(`${modalHead(esc(title))}<div class="m-body"><p>Give these sign-in details to your students privately. <b>Passwords are shown only once.</b> Students are asked to choose their own password the first time they sign in.</p>
    <div style="font-family:ui-monospace,Consolas,monospace;background:var(--panel-2);border:1px solid var(--line);border-radius:8px;padding:10px;white-space:pre-wrap;max-height:340px;overflow:auto">${esc(text)}</div>
    ${skipped.length ? `<div class="hint" style="margin-top:10px"><b>Not added:</b><br>${skipped.map(s => `${esc(s.email || '?')} — ${esc(s.reason)}`).join('<br>')}</div>` : ''}</div>
    <div class="m-foot"><button class="btn" id="lgCsv">⬇ Download CSV</button><button class="btn primary" id="lgCopy">Copy</button></div>`);
  $('#lgCopy').onclick = () => navigator.clipboard.writeText(text).then(() => toast('Copied'));
  $('#lgCsv').onclick = () => download(`student-logins-${today()}.csv`, 'Name,Email,Password,Companies\n' + list.map(c => [c.name, c.email, c.password, c.companies || ''].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
}
