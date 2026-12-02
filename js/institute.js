/* StudyQB Institute panel (inside the app, for institute accounts only).
   Shows the institute's plan, company credits, and lets it add students, set companies per student,
   reset passwords and remove students. 1 credit = 1 practice company for one student. */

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
      <div class="small muted">${INST.students.length} student${INST.students.length === 1 ? '' : 's'} · ${used} of ${total} credits assigned</div></div>
  </div>
  <div class="page-head" style="margin-top:22px"><h2 style="margin:0">Students</h2><div class="btn-group"><input id="instQ" placeholder="Search students" style="width:220px"><button class="btn" id="instExport">⬇ Export list</button><button class="btn primary" id="instAdd" ${!a.ok || !left ? `disabled title="${!a.ok ? 'Your plan is not active' : 'No company credits left'}"` : ''}>＋ Add students</button></div></div>
  ${!a.ok ? `<div class="hint">Your institute's plan is not active, so your students cannot sign in. ${canRenew ? 'Click <b>Renew plan</b> above.' : ''}</div>` : !left ? '<div class="hint">All company credits are assigned. Remove a student or reduce someone\'s companies to free credits, or renew with a bigger plan.</div>' : ''}
  <div class="tbl-wrap"><table><tr><th>Name</th><th>Email (sign-in)</th><th>Batch</th><th class="num">Companies</th><th>Status</th><th>Last sign-in</th><th>Actions</th></tr>
  ${INST.students.map(s => `<tr data-row="${esc((s.name + ' ' + s.email + ' ' + (s.batch || '')).toLowerCase())}"><td><b>${esc(s.name)}</b>${s.phone ? `<div class="small muted">${esc(s.phone)}</div>` : ''}</td><td>${esc(s.email)}</td><td>${esc(s.batch || '')}</td><td class="num">${s.companies}</td>
    <td>${s.status === 'suspended' ? '<span class="pill Overdue">Blocked</span>' : s.mustChangePassword ? '<span class="pill Open">Not signed in yet</span>' : '<span class="pill Paid">Active</span>'}</td><td class="small">${s.lastLogin ? new Date(s.lastLogin).toLocaleString() : '<span class="muted">never</span>'}</td>
    <td><div class="btn-group" style="flex-wrap:nowrap"><button class="btn sm" data-sedit="${s.id}">Edit</button><button class="btn sm" data-sreset="${s.id}">Reset password</button><button class="btn sm danger" data-sdel="${s.id}">Remove</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:26px">No students yet. Click <b>Add students</b> to give your students access.</td></tr>'}</table></div>`;
  $('#instRenew') && ($('#instRenew').onclick = () => window.STUDYQB_AUTH.renew());
  $('#instAdd').onclick = addStudentsForm;
  $('#instExport').onclick = () => download(`students-${today()}.csv`, [['Name', 'Email', 'Batch', 'Phone', 'Companies', 'Status', 'Last sign-in'], ...INST.students.map(s => [s.name, s.email, s.batch, s.phone, s.companies, s.status, s.lastLogin || ''])].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  $('#instQ').oninput = e => { const q = e.target.value.toLowerCase(); $$('tr[data-row]').forEach(tr => tr.classList.toggle('hidden', !tr.dataset.row.includes(q))); };
  $$('[data-sedit]').forEach(b => b.onclick = () => editStudentForm(INST.students.find(s => s.id === b.dataset.sedit)));
  $$('[data-sreset]').forEach(b => b.onclick = async () => {
    const s = INST.students.find(x => x.id === b.dataset.sreset);
    if (!confirm(`Create a new password for ${s.name}? They will be signed out and must use the new password.`)) return;
    try { const r = await instApi(`/api/inst/students/${s.id}/reset-password`, 'POST', {}); showStudentLogins([r], 'New password'); } catch (e) { toast(e.message); }
  });
  $$('[data-sdel]').forEach(b => b.onclick = async () => {
    const s = INST.students.find(x => x.id === b.dataset.sdel);
    if (!confirm(`Remove ${s.name}? They will no longer be able to sign in, and their ${s.companies} credit(s) become free again.`)) return;
    try { INST = await instApi(`/api/inst/students/${s.id}`, 'DELETE'); renderInstitute(); toast('Student removed — credits freed'); } catch (e) { toast(e.message); }
  });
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
      INST = { institute: r.institute, students: r.students }; renderInstitute();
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
    <div><label>Companies (credits)</label><input id="eCo" type="number" min="1" max="${s.companies + left}" value="${s.companies}"><div class="small muted">Up to ${s.companies + left} (${left} credit(s) free)</div></div>
    <div><label>Status</label><select id="eStatus"><option value="active" ${s.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${s.status === 'suspended' ? 'selected' : ''}>Blocked (cannot sign in)</option></select></div></div></div>
    <div class="m-foot"><button class="btn" data-act="close">Cancel</button><span class="err" id="eErr"></span><button class="btn primary" id="eSave">Save</button></div>`, 'narrow');
  $('#eSave').onclick = async () => {
    try { INST = await instApi(`/api/inst/students/${s.id}`, 'PUT', { name: $('#eName').value, email: $('#eEmail').value, batch: $('#eBatch').value, phone: $('#ePhone').value, companies: $('#eCo').value, status: $('#eStatus').value }); closeModal(); renderInstitute(); toast('Saved'); }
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
