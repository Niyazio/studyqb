/* StudyQB Exam & certificate page (students).
   Questions and options are shuffled by the server for every attempt; marks are shown after submitting.
   The completion certificate appears only after the institute (or StudyQB) releases it, and does not show marks. */

const examApi = (path, method, body) => window.STUDYQB_AUTH.api(path, method, body);
let EXAM = null; // current attempt in progress

PAGE_NAMES.exam = 'Exam & certificate';
VIEWS.exam = () => `<div class="page-head"><h1>Exam &amp; certificate</h1></div><div id="examBody">Loading…</div>`;
VIEWS.exam.after = async () => {
  const u = window.STUDYQB_AUTH?.user;
  if (!u || u.role !== 'student') { $('#examBody').innerHTML = '<div class="card">The exam and certificate are for student accounts.</div>'; return; }
  if (EXAM) return renderExam();
  try {
    const [results, cert] = await Promise.all([examApi('/api/exam/results'), examApi('/api/my/certificate')]);
    renderExamHome(results, cert.certificate);
  } catch (e) { $('#examBody').innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
};

function certUrl(code) { const base = location.protocol.startsWith('http') ? '.' : (window.STUDYQB_AUTH.base || ''); return `${base}/certificate.html?code=${encodeURIComponent(code)}`; }

function renderExamHome(results, cert) {
  const best = results.reduce((m, r) => Math.max(m, r.percent), -1);
  $('#examBody').innerHTML = `
  <div class="row">
    <div class="card" style="flex:1 1 380px"><h2>📝 StudyQB exam</h2>
      <p>Test what you have learned: <b>20 multiple-choice questions</b> on accounting and StudyQB. The questions and the answer options are <b>shuffled every time</b>, so each attempt is different.</p>
      <ul class="small" style="padding-left:18px;color:var(--ink-2)"><li>Choose one answer for each question.</li><li>Your marks are shown as soon as you submit.</li><li>You can take the exam again to improve.</li></ul>
      <button class="btn primary" id="exStart">Start exam</button>
      ${best >= 0 ? `<div style="margin-top:16px" class="small muted">Best result: <b style="color:var(--ink)">${best}%</b> · ${results.length} attempt${results.length === 1 ? '' : 's'}</div>` : ''}</div>
    <div class="card" style="flex:1 1 320px"><h2>🎓 Completion certificate</h2>
      ${cert ? `<p>Congratulations! Your certificate for the course <b>${esc(cert.course)}</b> has been released by <b>${esc(cert.institute)}</b> on ${new Date(cert.issued + 'T00:00:00').toLocaleDateString()}.</p>
        <p class="small muted">Certificate no. ${esc(cert.code)}</p><a class="btn primary" href="${certUrl(cert.code)}" target="_blank" style="text-decoration:none">View &amp; download certificate</a>`
      : `<p class="muted">Your certificate becomes available here when your ${window.STUDYQB_AUTH.user.instituteId ? 'institute' : 'course provider'} releases it after you complete the course.</p><div class="hint">Exam marks do not appear on the certificate.</div>`}</div>
  </div>
  <h2 style="margin-top:22px">Your results</h2>
  <div class="tbl-wrap"><table><tr><th>Date</th><th class="num">Correct</th><th class="num">Marks</th><th>Result</th></tr>
  ${results.map(r => `<tr><td>${new Date(r.date).toLocaleString()}</td><td class="num">${r.score} / ${r.total}</td><td class="num"><b>${r.percent}%</b></td><td>${r.percent >= 80 ? '<span class="pill Paid">Excellent</span>' : r.percent >= 50 ? '<span class="pill Open">Good — keep practising</span>' : '<span class="pill Overdue">Review the guide and try again</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted" style="text-align:center;padding:20px">No attempts yet.</td></tr>'}</table></div>`;
  $('#exStart').onclick = startExam;
}

async function startExam() {
  try { const r = await examApi('/api/exam/start', 'POST', {}); EXAM = { ...r, answers: Array(r.total).fill(null) }; renderExam(); window.scrollTo(0, 0); }
  catch (e) { toast(e.message); }
}

function renderExam() {
  const done = EXAM.answers.filter(a => a !== null).length;
  $('#examBody').innerHTML = `
  <div class="sticky-sum"><div><span class="muted small">ANSWERED</span><b id="exDone">${done} / ${EXAM.total}</b></div><div style="flex:1"><div class="hbar" style="margin:0"><span id="exBar" style="width:${done / EXAM.total * 100}%"></span></div></div>
    <button class="btn" id="exQuit">Leave exam</button><button class="btn primary" id="exSubmit">Submit answers</button></div>
  ${EXAM.questions.map((q, i) => `<div class="card" style="margin-bottom:12px"><div class="muted small">Question ${i + 1} of ${EXAM.total}</div><h3 style="font-size:16px;margin:6px 0 10px">${esc(q.text)}</h3>
    ${q.options.map((o, k) => `<label class="ex-opt"><input type="radio" name="q${i}" value="${k}" ${EXAM.answers[i] === k ? 'checked' : ''}> ${esc(o)}</label>`).join('')}</div>`).join('')}
  <div style="text-align:center;margin:20px 0"><button class="btn primary" id="exSubmit2">Submit answers</button></div>`;
  $('#examBody').onchange = e => {
    const m = /^q(\d+)$/.exec(e.target.name || ''); if (!m) return;
    EXAM.answers[+m[1]] = +e.target.value;
    const n = EXAM.answers.filter(a => a !== null).length; $('#exDone').textContent = `${n} / ${EXAM.total}`; $('#exBar').style.width = (n / EXAM.total * 100) + '%';
  };
  const submit = async () => {
    const left = EXAM.answers.filter(a => a === null).length;
    if (left && !confirm(`${left} question(s) are not answered. Submit anyway?`)) return;
    try {
      const r = await examApi('/api/exam/submit', 'POST', { attemptId: EXAM.attemptId, answers: EXAM.answers });
      EXAM = null; showResult(r);
    } catch (e) { toast(e.message); }
  };
  $('#exSubmit').onclick = submit; $('#exSubmit2').onclick = submit;
  $('#exQuit').onclick = () => { if (confirm('Leave the exam? Your answers will not be saved.')) { EXAM = null; refresh(); } };
}

function showResult(r) {
  openModal(`${modalHead('Your result')}<div class="m-body" style="text-align:center">
    <div style="font-size:54px;font-weight:800;color:${r.percent >= 50 ? 'var(--good)' : 'var(--bad)'}">${r.percent}%</div>
    <p style="font-size:17px">You answered <b>${r.score} of ${r.total}</b> questions correctly.</p>
    <p class="muted">${r.percent >= 80 ? 'Excellent work!' : r.percent >= 50 ? 'Good effort — practise the chapters you found difficult and try again.' : 'Review the user guide and the Learn page, then try again.'}</p></div>
    <div class="m-foot"><button class="btn" data-act="close">Close</button><button class="btn primary" id="rsAgain">Take the exam again</button></div>`, 'narrow');
  $('#rsAgain').onclick = () => { closeModal(); startExam(); };
  refresh();
}
