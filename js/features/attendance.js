/*
 * features/attendance.js
 * Attendance from PowerSchool: paste the absence list, students get "Absent".
 */
'use strict';

/* ---------- attendance from PowerSchool: paste or upload the day's absence list, IYT students get "Absent today" ----------
   Matched by name ("Last, First Middle" or "First Last"). Saved in the team script, so every mentor's calendar shows it. */
const ATT = { date: '', rows: [], picks: null };
const attNorm = (x) =>
  String(x || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s,'-]/g, ' ')
    .replace(/['-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
function attSplitName(raw) {
  // -> { first, lasts:[...] }
  const t = String(raw || '').trim();
  if (t.includes(',')) {
    const [l, f] = t.split(',', 2);
    const ft = attNorm(f).split(' ').filter(Boolean),
      lt = attNorm(l).split(' ').filter(Boolean);
    return { first: ft[0] || '', lasts: lt };
  }
  const tk = attNorm(t).split(' ').filter(Boolean);
  return { first: tk[0] || '', lasts: tk.slice(1) };
}
// Modesto City Schools' PowerSchool codes (Attendance → Absentee Report). Absent from school: A, X, I, D, J, H, G, MA, CR, D0, D2-D4.
// At school (left out): tardies T/W/M, U picked up early, L left class early, Z PE non-dress, O on-campus, F school activity,
// P positive, E proof of immunization, R attending MJC, K closure, SE/SU Saturday makeup, N/Y/CN/CY IS work, DP/D1 DL present/tardy, V, Q.
const ABS_CODE = /^(a|x|i|d|j|h|g|ma|cr|d0|d2|d3|d4|ab|abs|absent|unexcused|illness|doctor|ill|sick)$/i;
const NOT_ABS =
  /^(t|w|m|u|l|z|o|f|p|e|r|k|se|su|n|y|cn|cy|dp|d1|v|q)$|tardy|present|late|on.?time|left class|picked up|non dress|on-campus|school activity|positive|immunization|attending mjc|closure|makeup/i;
// the pasted text / file rows -> [{ name, code }]
function attParse(rows) {
  rows = rows.map((r) => r.map((c) => String(c || '').trim())).filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  const H = rows
    .slice(0, 15)
    .findIndex((r) =>
      r.some((c) =>
        /^(student|students|name|student name|lastfirst|last ?first|last name|first name|last_name|first_name|student_name)$/i.test(
          c.replace(/[_.]/g, ' ').trim(),
        ),
      ),
    );
  if (H < 0) {
    // no header: each line is a name (maybe followed by a code)
    return rows
      .map((r) => {
        const cells = r.filter(Boolean);
        const nm = cells.find((c) => /[a-z]{2}/i.test(c) && !ABS_CODE.test(c) && !NOT_ABS.test(c)) || '';
        const rest = cells.filter((c) => c !== nm);
        const code = rest.find((c) => ABS_CODE.test(c)) || rest.find((c) => NOT_ABS.test(c)) || '';
        return { name: nm, code };
      })
      .filter((x) => x.name); // absent in any period wins over a tardy
  }
  const h = rows[H].map((c) => c.toLowerCase().replace(/[_.]/g, ' ').trim());
  const col = (re) => h.findIndex((c) => re.test(c));
  const cFull = col(/^(student|students|name|student name|lastfirst|last ?first|student name \(last, first\))$/),
    cLast = col(/^last( name)?$/),
    cFirst = col(/^first( name)?$/);
  const cDate = col(/date/),
    colNot = (re, skip) => h.findIndex((c, i) => i !== skip && re.test(c));
  let cCode = colNot(/code/, cDate);
  if (cCode < 0) cCode = colNot(/status|attendance|^att\b|reason|type|presence/, cDate); // "Att_Date" is the date, not the code
  return rows
    .slice(H + 1)
    .map((r) => ({
      name: cFull >= 0 && r[cFull] ? r[cFull] : cLast >= 0 ? `${r[cLast] || ''}, ${r[cFirst] || ''}` : '',
      code: cCode >= 0 ? r[cCode] || '' : '',
      date: cDate >= 0 ? r[cDate] || '' : '',
    }))
    .filter((x) => x.name.replace(/[,\s]/g, ''));
}
function attDateOk(d, want) {
  // a date column, if there is one, has to be the chosen day
  if (!d) return true;
  const t = String(d).trim();
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/),
    us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  const v = iso
    ? `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
    : us
      ? `${us[3].length === 2 ? '20' + us[3] : us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`
      : '';
  return !v || v === want;
}
// match against every IYT student this page has: { hits:[{s, row}], unsure:[{row, opts}], skipped }
function attMatch(list) {
  const studs = Mall().students.filter((s) => s.active !== false),
    idx = studs.map((s) => ({ s, ...attSplitName(s.name), all: attNorm(s.name).split(' ') }));
  const hits = [],
    unsure = [];
  let skipped = 0;
  const used = new Set();
  for (const row of list) {
    const n = attSplitName(row.name);
    if (!n.first || !n.lasts.length) {
      skipped++;
      continue;
    }
    // same first name, and their last name is among the row's last-name words (or the other way round): middle names don't matter
    let opts = idx.filter(
      (x) =>
        x.first === n.first &&
        x.lasts.length &&
        (n.lasts.includes(x.lasts[x.lasts.length - 1]) || x.lasts.some((l) => n.lasts.includes(l))),
    );
    if (!opts.length)
      opts = idx.filter(
        (x) =>
          (x.first.startsWith(n.first) || n.first.startsWith(x.first)) &&
          Math.min(x.first.length, n.first.length) >= 3 &&
          x.lasts.length &&
          n.lasts.includes(x.lasts[x.lasts.length - 1]),
      ); // Alex / Alexander
    if (!opts.length) {
      skipped++;
      continue;
    }
    if (opts.length === 1 && opts[0].first === n.first) {
      if (!used.has(opts[0].s.id)) {
        used.add(opts[0].s.id);
        hits.push({ s: opts[0].s, row });
      }
    } else unsure.push({ row, opts: opts.map((o) => o.s) });
  }
  return { hits, unsure, skipped };
}
async function attFileRows(file) {
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await readXlsxSheets(await file.arrayBuffer());
    return sheets.length ? sheetRows(sheets[0]) : [];
  }
  if (/\.xls$/i.test(file.name)) throw new Error("Save it as .xlsx or .csv first (old .xls files can't be read here).");
  return attTextRows(await file.text());
}
function attTextRows(t) {
  const lines = String(t || '')
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim());
  if (!lines.length) return [];
  const tabs = lines.some((l) => l.includes('\t'));
  const csv = !tabs && lines.slice(0, 5).every((l) => (l.match(/,/g) || []).length >= 2); // a CSV export (a "Last, First" name alone has one comma)
  return lines.map((l) => (tabs ? l.split('\t') : csv ? parseCSVLine(l) : attPlain(l)));
}
// a line of plain text (e.g. copied out of the Absentee Report PDF): "Garcia, Maria L  123456  10  A  A"
// the name is everything before the student number / grade; after it come the period codes. Wide gaps also split.
function attPlain(l) {
  const parts = l.trim().split(/\s{2,}/);
  if (parts.length > 1) return parts.flatMap((p, i) => (i ? p.split(/\s+/) : [p]));
  const t = l.trim().split(/\s+/),
    d = t.findIndex((w, i) => i > 0 && /^\d+$/.test(w));
  return d > 0 ? [t.slice(0, d).join(' '), ...t.slice(d)] : [l.trim()];
}
async function openAttendance() {
  ATT.date = ATT.date || ymd(new Date());
  openModal(
    `<div class="m-head"><h2>Attendance from PowerSchool</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="m-body">
      <p class="muted sm" style="margin-top:0">Paste the day's absence list from PowerSchool, or upload the .csv / .xlsx. Absent IYT students move to the next school day.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><label class="field" style="margin:0"><span>Day</span><input type="date" id="att_d" value="${ATT.date}"></label>
        <label class="btn">Upload a file<input type="file" id="att_f" accept=".csv,.txt,.xlsx,.tsv" hidden></label><span id="att_fn" class="muted sm"></span><span style="flex:1"></span><span id="att_now" class="muted sm"></span></div>
      <textarea id="att_t" rows="6" style="width:100%;margin-top:8px;font-family:inherit" placeholder="Paste here: the Absentee Report from PowerSchool (Attendance → Absentee Report), or any list with names. Ex:\nGarcia, Maria L&#9;A"></textarea>
      <div class="row" style="gap:8px;margin-top:6px"><button class="btn primary" id="att_chk">Check names</button><span class="muted sm">Tardies are skipped.</span></div>
      <div id="att_out"></div>
    </div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const showNow = async () => {
    const el = $('#att_now');
    if (!el) return;
    try {
      const j = await syncCall({ action: 'attendance-get', date: $('#att_d').value });
      if (!$('#att_now')) return;
      el.innerHTML = j.list.length
        ? `${j.list.length} already marked absent this day · <button class="linkbtn sm" id="att_clr">clear the day</button>`
        : 'None marked absent this day yet';
      const c = $('#att_clr');
      if (c) c.onclick = () => attSave([], 'Cleared.');
    } catch (e) {
      el.textContent = '';
    }
  };
  if (syncOn()) showNow();
  $('#att_d').onchange = () => {
    ATT.date = $('#att_d').value;
    if (syncOn()) showNow();
    if (ATT.rows.length) attCheck();
  };
  $('#att_f').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      ATT.rows = await attFileRows(f);
      $('#att_fn').textContent = f.name;
      $('#att_t').value = '';
      attCheck();
    } catch (err) {
      toast(err.message);
    }
  };
  $('#att_chk').onclick = () => {
    ATT.rows = attTextRows($('#att_t').value);
    attCheck();
  };
}
function attCheck() {
  const out = $('#att_out');
  if (!out) return;
  const day = $('#att_d').value,
    parsed = attParse(ATT.rows),
    inDay = parsed.filter((x) => attDateOk(x.date, day));
  const kept = inDay.filter((x) => !x.code || !NOT_ABS.test(x.code)),
    dropped = inDay.length - kept.length;
  const m = attMatch(kept);
  ATT.picks = m;
  if (!parsed.length) {
    out.innerHTML =
      '<p style="color:var(--red)">No names found. Paste the rows (with a name column), or upload the export.</p>';
    return;
  }
  const by = {};
  m.hits.forEach((h) => {
    (by[h.s.mentor] = by[h.s.mentor] || []).push(h);
  });
  out.innerHTML = `<h4 style="margin:12px 0 4px">${m.hits.length} IYT student${m.hits.length === 1 ? '' : 's'} absent ${day === ymd(new Date()) ? 'today' : 'on ' + esc(fmtDateShort(parseD(day)))}</h4>
    <div class="muted sm">${parsed.length} row${parsed.length === 1 ? '' : 's'} read · ${m.skipped} aren't IYT students (left out)${dropped ? ` · ${dropped} tardy/present (left out)` : ''}${parsed.length - inDay.length ? ` · ${parsed.length - inDay.length} for another day (left out)` : ''}</div>
    ${
      m.hits.length
        ? `<table class="team-tbl" style="margin-top:6px"><thead><tr><th></th><th>Student</th><th>Mentor</th><th>From the list</th></tr></thead><tbody>
      ${Object.keys(by)
        .sort()
        .map((mn) =>
          by[mn]
            .map(
              (h) =>
                `<tr><td><input type="checkbox" data-atth="${h.s.id}" checked></td><td>${esc(h.s.name)}</td><td>${esc(mentorLabel(mn))}</td><td class="muted sm">${esc(h.row.name)}${h.row.code ? ' · ' + esc(h.row.code) : ''}</td></tr>`,
            )
            .join(''),
        )
        .join('')}</tbody></table>`
        : ''
    }
    ${m.unsure.length ? `<h4 style="margin:12px 0 4px">Not sure (${m.unsure.length}): pick the right student or leave it</h4>${m.unsure.map((u, i) => `<div class="row" style="gap:8px;margin:3px 0"><span class="muted sm" style="min-width:180px">${esc(u.row.name)}${u.row.code ? ' · ' + esc(u.row.code) : ''}</span><select data-attu="${i}"><option value="">leave out</option>${u.opts.map((o) => `<option value="${o.id}">${esc(o.name)} (${esc(mentorLabel(o.mentor))})</option>`).join('')}</select></div>`).join('')}` : ''}
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" id="att_go" ${m.hits.length || m.unsure.length ? '' : 'disabled'}>Mark absent</button><span class="muted sm">Replaces the day's list${myScope() ? ' for your schools' : ''}.</span></div>`;
  $('#att_go').onclick = () => {
    const ids = new Set([
      ...$$('#att_out [data-atth]:checked').map((x) => x.dataset.atth),
      ...$$('#att_out [data-attu]')
        .map((x) => x.value)
        .filter(Boolean),
    ]);
    const list = Mall()
      .students.filter((s) => ids.has(String(s.id)))
      .map((s) => [s.src || s.mentor || adminName(), s.name]);
    if (!list.length) return toast('Nothing ticked');
    attSave(list, `Marked ${list.length} absent.`);
  };
}
async function attSave(list, msg) {
  const day = $('#att_d') ? $('#att_d').value : ATT.date;
  if (!syncOn()) return toast("This copy isn't connected to the team script.");
  try {
    const j = await syncCall({ action: 'attendance-set', date: day, list });
    if (j.error) throw new Error(j.error);
    toast(msg + (list.length ? ' Mentors see it within about a minute.' : ''), { duration: 6000 });
    closeModal();
    if (typeof syncNow === 'function') syncNow(true);
  } catch (e) {
    toast(e.message);
  }
}
