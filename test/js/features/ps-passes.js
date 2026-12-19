/*
 * features/ps-passes.js
 * PowerSchool passes: read the "Mentorship session" passes (PDF or pasted text) to learn each
 * student's ID, grade and full schedule, then print passes in the same layout.
 *
 * The schedules (with student IDs) stay in this browser only: they are not sent to the team script.
 * Grade, and the pull-out class / teacher / room, are saved on the student like any other edit.
 */
'use strict';

const PS_KEY = () => 'yes.psSched' + (typeof SITE === 'object' && SITE.storage ? '.' + SITE.storage : '');
const PS = { found: [], match: null };

/* ---------- saved schedules: { 'student name (lower case)': { idnum, grade, school, psName, rows, at } } ---------- */
function psAll() {
  try {
    return JSON.parse(store.get(PS_KEY()) || '{}') || {};
  } catch (e) {
    return {};
  }
}
function psSaveAll(all) {
  store.set(PS_KEY(), JSON.stringify(all));
}
const psKey = (s) =>
  String(s.name || '')
    .trim()
    .toLowerCase();
const psOf = (s) => psAll()[psKey(s)] || null;

/* ---------- reading the passes ---------- */
// one pass row: "3(A)  CTE0021001  Hollander  307"  (room is left off for some classes)
const PS_ROW = /^(\d{1,2})\s*\(([A-Z0-9-]+)\)\s+(\S+)\s*(.*)$/;
function psParse(lines) {
  const out = [];
  let school = '',
    date = '',
    cur = null;
  for (const raw of lines) {
    const l = String(raw || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!l) continue;
    let m;
    if (/^student id\s*:/i.test(l)) {
      cur = { school, date, idnum: l.replace(/^student id\s*:\s*/i, '').trim(), psName: '', grade: '', rows: [] };
      out.push(cur);
      continue;
    }
    if (/^name\s*:/i.test(l) && cur) {
      cur.psName = l.replace(/^name\s*:\s*/i, '').trim();
      continue;
    }
    if (/^grade\s*:/i.test(l) && cur) {
      cur.grade = (l.match(/\d+/) || [''])[0];
      continue;
    }
    if (cur && (m = l.match(PS_ROW))) {
      const rest = m[4].trim().split(' ').filter(Boolean),
        room = rest.length > 1 && /\d/.test(rest[rest.length - 1]) ? rest.pop() : '';
      cur.rows.push({ per: m[1], term: m[2], code: m[3], teacher: rest.join(' '), room });
      continue;
    }
    if ((m = l.match(/\b(\d{1,2}-[A-Z]{3}-\d{2,4})\b/i))) {
      date = m[1].toUpperCase();
      continue;
    }
    // the school name at the top of each pass (a line with no colon that names a school)
    if (!l.includes(':') && /\b(high|junior|middle|elementary|academy|school)\b/i.test(l) && l.length < 60) {
      school = l;
      cur = null;
    }
  }
  return out.filter((p) => p.psName && p.rows.length);
}
// text lines from a PDF, top to bottom. Passes printed side by side are read one column at a time.
async function psPdfLines(buf) {
  const pdfjs = await loadPdfjs(),
    doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise,
    lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p),
      tc = await page.getTextContent();
    const items = tc.items
      .filter((i) => i.str && i.str.trim())
      .map((i) => ({ t: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 6 }));
    // columns: where each "Student ID" starts (passes side by side)
    const starts = [
      ...new Set(items.filter((i) => /^\s*student id/i.test(i.t)).map((i) => Math.round(i.x / 20) * 20)),
    ].sort((a, b) => a - b);
    const cols = starts.length > 1 ? starts : [0];
    const colOf = (x) => cols.reduce((c, s, k) => (x >= s - 30 ? k : c), 0);
    for (let c = 0; c < cols.length; c++) {
      const mine = items.filter((i) => colOf(i.x) === c).sort((a, b) => b.y - a.y || a.x - b.x);
      let row = [],
        y = null;
      const flush = () => {
        if (!row.length) return;
        row.sort((a, b) => a.x - b.x);
        let s = '',
          end = null;
        for (const i of row) {
          if (end != null) s += i.x - end > 2 ? '  ' : '';
          s += i.t;
          end = i.x + i.w;
        }
        lines.push(s);
        row = [];
      };
      for (const i of mine) {
        if (y != null && Math.abs(i.y - y) > Math.max(2, i.h * 0.5)) flush();
        if (!row.length) y = i.y;
        row.push(i);
      }
      flush();
    }
  }
  return lines;
}

/* ---------- window: Read PowerSchool passes ---------- */
function openPsRead() {
  PS.found = [];
  const n = Object.keys(psAll()).length;
  openModal(
    `<div class="m-head"><h2>Read PowerSchool passes</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="m-body">
      <p class="muted sm" style="margin-top:0">In PowerSchool, print the students' passes and choose <b>Save as PDF</b>. Drop the PDFs here (several at once is fine), or paste the text of the passes. Reginald saves each student's ID, grade and schedule so it can print their passes.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
        <label class="btn primary">Choose PDFs<input type="file" id="ps_f" accept=".pdf,.txt" multiple hidden></label>
        <span id="ps_fn" class="muted sm"></span><span style="flex:1"></span>
        <span class="muted sm">${n ? `${n} schedule${n === 1 ? '' : 's'} saved on this computer · <button class="linkbtn sm" id="ps_clr">clear them</button>` : 'No schedules saved yet'}</span>
      </div>
      <textarea id="ps_t" rows="5" style="width:100%;margin-top:8px;font-family:inherit" placeholder="…or paste here. Ex:\nStudent ID: 123456\nName: Lastname, First\nGrade: 11\n1(A)  MAT36401  Dobbins  463"></textarea>
      <div class="row" style="gap:8px;margin-top:6px"><button class="btn" id="ps_chk">Read pasted text</button></div>
      <div id="ps_out"></div>
    </div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const clr = $('#ps_clr');
  if (clr)
    clr.onclick = () => {
      if (!confirmClear()) return;
      psSaveAll({});
      toast('Schedules cleared from this computer');
      openPsRead();
    };
  $('#ps_f').onchange = async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    $('#ps_fn').textContent = 'Reading…';
    try {
      let lines = [];
      for (const f of files)
        lines = lines.concat(
          /\.pdf$/i.test(f.name) ? await psPdfLines(await f.arrayBuffer()) : (await f.text()).split('\n'),
        );
      PS.found = psParse(lines);
      $('#ps_fn').textContent = files.length === 1 ? files[0].name : files.length + ' files';
      psCheck();
    } catch (err) {
      $('#ps_fn').textContent = '';
      toast(err.message);
    }
  };
  $('#ps_chk').onclick = () => {
    PS.found = psParse($('#ps_t').value.replace(/\r/g, '').split('\n'));
    psCheck();
  };
}
// the "clear" link: an inline yes/no instead of a browser dialog
let psClrArmed = 0;
function confirmClear() {
  if (Date.now() - psClrArmed < 4000) return true;
  psClrArmed = Date.now();
  toast('Click "clear them" again to remove the saved schedules');
  return false;
}
function psRowsText(rows) {
  return rows.map((r) => `${r.per}: ${r.code} ${r.teacher}${r.room ? ' ' + r.room : ''}`).join('\n');
}
function psCheck() {
  const out = $('#ps_out');
  if (!out) return;
  if (!PS.found.length) {
    out.innerHTML =
      '<p style="color:var(--red)">No passes found. Use the PDF saved from PowerSchool, or paste text that has "Student ID:", "Name:" and the class rows.</p>';
    return;
  }
  // newest pass wins when the same student is in there twice
  const byName = new Map();
  PS.found.forEach((p) => byName.set(p.psName.toLowerCase(), p));
  const list = [...byName.values()],
    m = attMatch(list.map((p) => ({ name: p.psName, p })));
  PS.match = m;
  const missed = list.length - m.hits.length - m.unsure.length;
  out.innerHTML = `<h4 style="margin:12px 0 4px">${list.length} pass${list.length === 1 ? '' : 'es'} read · ${m.hits.length} matched to ${IS_ADMIN ? 'IYT students' : 'your students'}</h4>
    ${missed ? `<div class="muted sm">${missed} didn't match ${IS_ADMIN ? 'anyone on the rosters' : 'your students'} (left out).</div>` : ''}
    <table class="team-tbl" style="margin-top:6px"><thead><tr><th></th><th>Student</th>${IS_ADMIN ? '<th>Mentor</th>' : ''}<th>ID · grade</th><th>Schedule</th></tr></thead><tbody>
    ${m.hits
      .map(
        (h) =>
          `<tr><td><input type="checkbox" data-psh="${h.s.id}" checked></td><td>${esc(h.s.name)}<div class="muted sm">${esc(h.row.name)}</div></td>${IS_ADMIN ? `<td>${esc(mentorLabel(h.s.mentor))}</td>` : ''}<td>${esc(h.row.p.idnum)} · ${esc(h.row.p.grade)}</td><td class="sm" style="white-space:pre-line">${esc(psRowsText(h.row.p.rows))}</td></tr>`,
      )
      .join('')}
    ${m.unsure
      .map(
        (u, i) =>
          `<tr><td></td><td colspan="${IS_ADMIN ? 2 : 1}"><select data-psu="${i}"><option value="">leave out</option>${u.opts.map((o) => `<option value="${o.id}">${esc(o.name)} (${esc(mentorLabel(o.mentor))})</option>`).join('')}</select><div class="muted sm">${esc(u.row.name)}</div></td><td>${esc(u.row.p.idnum)} · ${esc(u.row.p.grade)}</td><td class="sm" style="white-space:pre-line">${esc(psRowsText(u.row.p.rows))}</td></tr>`,
      )
      .join('')}
    </tbody></table>
    <label class="row sm" style="gap:6px;margin-top:8px"><input type="checkbox" id="ps_fill" checked> Also fill in each student's pull-out class, teacher and room from their schedule (for the periods they're pulled from)</label>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" id="ps_go">Save schedules</button><span class="muted sm">IDs and schedules stay on this computer.</span></div>`;
  $('#ps_go').onclick = psSave;
}
async function psSave() {
  const m = PS.match;
  if (!m) return;
  const picks = [
    ...m.hits.filter((h) => $(`#ps_out [data-psh="${h.s.id}"]`)?.checked).map((h) => ({ s: h.s, p: h.row.p })),
    ...$$('#ps_out [data-psu]')
      .map((x) => ({ v: x.value, u: m.unsure[+x.dataset.psu] }))
      .filter((x) => x.v)
      .map((x) => ({ s: x.u.opts.find((o) => String(o.id) === x.v), p: x.u.row.p })),
  ].filter((x) => x.s);
  if (!picks.length) return toast('Nothing ticked');
  const all = psAll(),
    fill = $('#ps_fill')?.checked,
    btn = $('#ps_go');
  btn.disabled = true;
  btn.textContent = 'Saving…';
  let edited = 0,
    failed = 0;
  for (const { s, p } of picks) {
    all[psKey(s)] = {
      idnum: p.idnum,
      grade: p.grade,
      school: p.school,
      psName: p.psName,
      rows: p.rows,
      at: ymd(new Date()),
    };
    const ch = psStudentEdits(s, p, fill);
    if (Object.keys(ch).length) {
      try {
        await api('PUT', 'students/' + s.id, { ...s, ...ch });
        edited++;
      } catch (e) {
        failed++;
      }
    }
  }
  psSaveAll(all);
  toast(
    `Saved ${picks.length} schedule${picks.length === 1 ? '' : 's'}${edited ? ` · updated ${edited} student${edited === 1 ? '' : 's'}` : ''}${failed ? ` · ${failed} couldn't be updated` : ''}`,
    { duration: 6000 },
  );
  closeModal();
  if (typeof reload === 'function') await reload();
  else render();
}
// what changes on the student: grade, ID (kept on the student like before), and the pull-out class/teacher/room
function psStudentEdits(s, p, fill) {
  const ch = {};
  if (p.grade && String(s.grade || '') !== p.grade) ch.grade = p.grade;
  if (p.idnum && String(s.idnum || '') !== p.idnum) ch.idnum = p.idnum;
  if (!fill) return ch;
  const pers = String(s.period || '')
    .split(/\s*[\/|]\s*/)
    .map((x) => (x.match(/\d+/) || [''])[0])
    .filter(Boolean);
  const rows = pers.map((n) => p.rows.find((r) => +r.per === +n)).filter(Boolean);
  if (!rows.length || rows.length !== pers.length) return ch; // only when every pull-out period is on the pass
  const cls = rows.map((r) => r.code).join(' / '),
    tch = rows.map((r) => r.teacher).join(' / '),
    rm = rows.map((r) => r.room).join(' / ');
  if (cls !== (s.classes || '')) ch.classes = cls;
  if (tch !== (s.teacher || '')) ch.teacher = tch;
  if (rm.replace(/[\s/]/g, '') && rm !== (s.room || '')) ch.room = rm;
  return ch;
}

/* ---------- window: Print passes ---------- */
function openPsPrint() {
  const all = psAll(),
    studs = Mall()
      .students.filter((s) => s.active !== false && all[psKey(s)])
      .sort((a, b) => a.name.localeCompare(b.name));
  const day = ymd(new Date());
  openModal(
    `<div class="m-head"><h2>Print passes</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="m-body">
      ${
        studs.length
          ? `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
        <label class="field" style="margin:0"><span>Date on the passes</span><input type="date" id="pp_d" value="${day}"></label>
        <button class="btn sm" id="pp_due">Tick who's due that day</button>
        <button class="btn sm" id="pp_none">Untick all</button>
        <span style="flex:1"></span><input id="pp_q" placeholder="Find a student…" style="width:180px"></div>
      <div id="pp_list" style="max-height:52vh;overflow:auto;margin-top:8px">${studs
        .map(
          (s) =>
            `<label class="row sm" data-ppn="${esc(s.name.toLowerCase())}" style="gap:8px;padding:3px 0"><input type="checkbox" data-pp="${s.id}"><span style="flex:1">${esc(s.name)}</span>${IS_ADMIN ? `<span class="muted">${esc(mentorLabel(s.mentor))}</span>` : ''}</label>`,
        )
        .join('')}</div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" id="pp_go">Print passes</button><span class="muted sm" id="pp_n"></span></div>
      ${Mall().students.filter((s) => s.active !== false).length > studs.length ? `<p class="muted sm">Only students with a saved schedule are listed. Add more with <button class="linkbtn sm" id="pp_read">Read PowerSchool passes</button>.</p>` : ''}`
          : `<p>No schedules saved on this computer yet.</p><button class="btn primary" id="pp_read">Read PowerSchool passes</button>`
      }
    </div>`,
    'md',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const rd = $('#pp_read');
  if (rd) rd.onclick = () => openPsRead();
  if (!studs.length) return;
  const count = () => {
    const n = $$('#pp_list [data-pp]:checked').length;
    $('#pp_n').textContent = n ? `${n} pass${n === 1 ? '' : 'es'} · ${Math.ceil(n / 4)} page${n > 4 ? 's' : ''}` : '';
  };
  $('#pp_list').onchange = count;
  $('#pp_none').onclick = () => {
    $$('#pp_list [data-pp]').forEach((x) => (x.checked = false));
    count();
  };
  $('#pp_due').onclick = () => {
    const d = parseD($('#pp_d').value);
    let n = 0;
    $$('#pp_list [data-pp]').forEach((x) => {
      const s = studs.find((y) => String(y.id) === x.dataset.pp),
        nd = s && nextDue(s);
      if (!nd || ymd(nd) <= ymd(d)) {
        x.checked = true;
        n++;
      }
    });
    count();
    toast(n ? `Ticked ${n} due by then` : 'Nobody is due that day');
  };
  $('#pp_q').oninput = () => {
    const q = $('#pp_q').value.trim().toLowerCase();
    $$('#pp_list [data-ppn]').forEach((r) => (r.style.display = !q || r.dataset.ppn.includes(q) ? '' : 'none'));
  };
  $('#pp_go').onclick = () => {
    const ids = new Set($$('#pp_list [data-pp]:checked').map((x) => x.dataset.pp)),
      pick = studs.filter((s) => ids.has(String(s.id)));
    if (!pick.length) return toast('Tick at least one student');
    psPrint(pick, parseD($('#pp_d').value || day));
  };
}
// "18-DEC-26", the way PowerSchool writes the date
function psDate(d) {
  return `${String(d.getDate()).padStart(2, '0')}-${MONTHS_S[d.getMonth()].toUpperCase()}-${String(d.getFullYear()).slice(2)}`;
}
function psPassHtml(s, p, d) {
  const box = '<span class="ck"></span>';
  return `<div class="pass">
    <div class="sch">${esc(p.school || s.school || '')}</div>
    <div class="ses">Mentorship Session</div>
    <div class="dt">${psDate(d)}</div>
    <div class="b">Please send the student below to the Other</div>
    <div>Attn: IYT</div>
    <div><b>Student ID:</b> ${esc(p.idnum || s.idnum || '')}</div>
    <div><b>Name:</b> ${esc(p.psName || s.name)}</div>
    <div><b>Grade:</b> ${esc(p.grade || s.grade || '')}</div>
    <div class="opts first">Time: ${box} Now ${box} Any ${box} Beg Period ${box} End Period</div>
    <div class="opts">Other: ${box} With Belongings ${box} Message only</div>
    <hr>
    <table>${p.rows.map((r) => `<tr><td>${esc(r.per)}(${esc(r.term)})</td><td>${esc(r.code)}</td><td>${esc(r.teacher)}</td><td>${esc(r.room)}</td></tr>`).join('')}</table>
    <div class="opts foot">${box} Student absent or in testing ${box} Student not in this class</div>
  </div>`;
}
function psPrint(studs, d) {
  const all = psAll(),
    passes = studs.map((s) => psPassHtml(s, all[psKey(s)], d));
  const w = window.open('', '_blank');
  if (!w) return toast('Allow pop-ups for this site to print passes');
  // the line the browser prints on top of PowerSchool's slips: "12/18/26, 5:02 PM   Multiple Call Slips"
  const now = new Date(),
    stamp = `${now.getMonth() + 1}/${now.getDate()}/${String(now.getFullYear()).slice(2)}, ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  // sizes measured from a PowerSchool "Multiple Call Slips" print (slip 3.63in wide, classes at 0.09 / 0.70 / 2.09 / 3.12in),
  // then zoomed 1 cm bigger (zoom: 1.1085 on .pass)
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Multiple Call Slips</title><style>
  @page { size: letter; margin: 0.28in 0.18in 0.1in;
    @top-left { content: '${stamp}'; font: 7.5pt Arial, sans-serif; vertical-align: middle; }
    @top-center { content: 'Multiple Call Slips'; font: 7.5pt Arial, sans-serif; vertical-align: middle; } }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
  .bar0 { padding: 10px; display: flex; gap: 8px; justify-content: flex-end; }
  .bar0 button { font: 14px Arial; padding: 6px 14px; border: 1px solid #888; border-radius: 6px; background: #fff; cursor: pointer; }
  .sheet { display: flex; flex-wrap: wrap; gap: 0.04in; align-items: flex-start; justify-content: center; }
  .pass { zoom: 1.1085; width: 3.63in; border: 1px solid #000; padding: 0.1in 0.06in 0.12in; font-size: 8pt; line-height: 13.5pt; break-inside: avoid; page-break-inside: avoid; }
  .sch { text-align: center; font-weight: bold; font-size: 14pt; line-height: 17pt; margin: 0.02in 0 0.02in; }
  .ses { text-align: center; font-weight: bold; font-size: 7.5pt; line-height: 14pt; }
  .dt { text-align: center; font-size: 7.5pt; line-height: 12pt; }
  .b { font-weight: bold; }
  .opts { display: flex; align-items: center; flex-wrap: wrap; font-size: 8pt; line-height: 13.7pt; }
  .ck { display: inline-block; width: 0.13in; height: 0.13in; border: 1px solid #444; border-radius: 2px; margin: 0 0.06in 0 0.07in; }
  .opts .ck:first-child { margin-left: 0.05in; }
  .opts.first { margin-top: 0.1in; }
  hr { border: 0; border-top: 1px solid #999; margin: 0.05in 0 0.11in; }
  table { border-collapse: collapse; font-size: 9pt; table-layout: fixed; width: 3.49in; }
  td { padding: 0 0 0 0.03in; line-height: 13pt; white-space: nowrap; overflow: hidden; }
  td:nth-child(1) { width: 0.61in; } td:nth-child(2) { width: 1.39in; } td:nth-child(3) { width: 1.03in; }
  .foot { margin-top: 0.1in; }
  .foot .ck:first-child { margin-left: 0.03in; }
  @media print { .bar0 { display: none; } }
  </style></head><body>
  <div class="bar0"><button onclick="window.close()">Close</button><button onclick="window.print()">Print / Save as PDF</button></div>
  <div class="sheet">${passes.join('')}</div></body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

/* ---------- window: Copy student IDs (I.T.): every campus or one, one ID per line, for PowerSchool ---------- */
function psIdOf(s) {
  const p = psOf(s);
  return String(s.idnum || (p && p.idnum) || '').trim();
}
async function openCopyIds() {
  const sites = schoolSites();
  openModal(
    `<div class="m-head"><h2>Copy student IDs</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="m-body">
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
        <label class="field" style="margin:0"><span>Campus</span><select id="ci_s"><option value="">All campuses</option>${sites.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label>
        <label class="field" style="margin:0"><span>Put between IDs</span><select id="ci_j"><option value="\n">New line</option><option value=",">Comma</option><option value=" ">Space</option></select></label>
        <span style="flex:1"></span><span id="ci_st" class="muted sm">Reading the planner tabs for IDs…</span>
      </div>
      <textarea id="ci_t" rows="10" readonly style="width:100%;margin-top:8px;font-family:ui-monospace,monospace"></textarea>
      <div class="row" style="gap:8px;margin-top:6px"><button class="btn primary" id="ci_go">Copy</button><span id="ci_n" class="muted sm"></span></div>
      <div id="ci_miss" class="sm" style="margin-top:8px"></div>
    </div>`,
    'md',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const show = () => {
    if (!$('#ci_t')) return;
    const site = $('#ci_s').value,
      studs = Mall()
        .students.filter((s) => s.active !== false && (!site || siteOf(s.mentor) === site))
        .sort((a, b) => a.name.localeCompare(b.name)),
      ids = [...new Set(studs.map(psIdOf).filter(Boolean))],
      miss = studs.filter((s) => !psIdOf(s));
    $('#ci_t').value = ids.join($('#ci_j').value);
    $('#ci_n').textContent =
      `${ids.length} ID${ids.length === 1 ? '' : 's'}${site ? ' at ' + site : ' on every campus'}`;
    $('#ci_miss').innerHTML = miss.length
      ? `<details><summary>${miss.length} student${miss.length === 1 ? ' has' : 's have'} no ID yet</summary><div class="muted" style="margin-top:4px">${miss.map((s) => `${esc(s.name)} (${esc(mentorLabel(s.mentor))})`).join('<br>')}</div></details>`
      : '';
  };
  $('#ci_s').onchange = show;
  $('#ci_j').onchange = show;
  $('#ci_go').onclick = async () => {
    const v = $('#ci_t').value;
    if (!v) return toast('No IDs to copy');
    try {
      await navigator.clipboard.writeText(v);
    } catch {
      $('#ci_t').select();
      document.execCommand('copy');
    }
    toast(`Copied ${$('#ci_n').textContent}`);
  };
  show();
  // IDs aren't on the team Sheet: read them off every mentor's planner tab, 3 at a time, filling in as each one comes back
  if (!syncOn()) {
    $('#ci_st').textContent = '';
    return;
  }
  // planner tabs read in the last 10 minutes (Quick IDs, or this window before): use those
  for (const [m, hit] of PIN_ROSTER)
    if (Date.now() - hit.at < 10 * 60000)
      for (const r of hit.list) if (r.idnum) TEAM_IDS.set(plNorm(r.name), String(r.idnum).trim());
  teamIdsApply();
  show();
  const mentors = [
      ...new Set(
        Mall()
          .students.filter((s) => s.active !== false && !psIdOf(s))
          .map((s) => s.mentor)
          .filter(Boolean),
      ),
    ].filter((m) => !(PIN_ROSTER.get(m) && Date.now() - PIN_ROSTER.get(m).at < 10 * 60000)),
    total = mentors.length;
  let done = 0;
  const step = () => {
    if ($('#ci_st')) $('#ci_st').textContent = done < total ? `Reading planner tabs for IDs… ${done} of ${total}` : '';
  };
  step();
  const one = async (m) => {
    try {
      const j = await syncCall({ action: 'planner-live', name: m });
      const list = liveCheckins(
        (j.tabs || []).filter((t) => t.name.toLowerCase() === m.toLowerCase()),
        [],
      ).newStu;
      for (const r of list) if (r.idnum) TEAM_IDS.set(plNorm(r.name), String(r.idnum).trim());
      PIN_ROSTER.set(m, { at: Date.now(), list });
    } catch {
      /* that mentor has no planner tab */
    }
    done++;
    teamIdsApply();
    step();
    show();
  };
  const queue = mentors.slice();
  await Promise.all(
    [1, 2, 3].map(async () => {
      while (queue.length) await one(queue.shift());
    }),
  );
  TEAM_IDS_AT = Date.now();
  step();
  show();
}

/* ---------- the class a student was in at a pull-out's time (from their saved schedule), for the calendar ---------- */
function psClassAt(s, d) {
  const p = psOf(s);
  if (!p || !p.rows || !p.rows.length) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    bells = bellSet(p.school || studentSchool(s));
  let per = '',
    at = '';
  for (const [k, t] of Object.entries(bells)) if (k !== 'L' && t <= hm && t > at) [per, at] = [k, t];
  const r = per && p.rows.find((x) => x.per === per);
  return r ? `P${r.per} · ${r.code} · ${r.teacher}${r.room ? ' · ' + r.room : ''}` : '';
}

/* ---------- Quick IDs: print a pass for each pinned student (today's date) ---------- */
function psPrintPins() {
  const pins = pinsGet();
  if (!pins.length) return openPsPrint();
  const all = psAll(),
    studs = Mall().students;
  const found = pins.map((p) => studs.find((s) => s.name.toLowerCase() === p.name.toLowerCase())).filter(Boolean),
    ok = found.filter((s) => all[psKey(s)]),
    miss = pins.filter((p) => !ok.some((s) => s.name.toLowerCase() === p.name.toLowerCase())).map((p) => p.name);
  if (!ok.length)
    return toast(
      `No saved schedule for ${miss.length === 1 ? miss[0] : 'these students'} yet. Use "Read passes" first.`,
      {
        duration: 6000,
      },
    );
  psPrint(ok, new Date());
  if (miss.length)
    toast(`Left out (no saved schedule yet): ${miss.join(', ')}. Use "Read passes" to add them.`, { duration: 8000 });
}
