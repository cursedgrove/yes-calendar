/*
 * admin/team-view.js
 * Admin: one row per mentor, coverage grid, looking at a mentor's calendar.
 */
'use strict';

/* ======================================================================== admin: one row per mentor */
function teamCard(ws, we) {
  const wc = Mall().calls.filter((c) => {
      const d = c.at.slice(0, 10);
      return d >= ymd(ws) && d <= ymd(we);
    }),
    last = syncLastBy();
  const names = schoolTeamNames();
  const cfg = syncCfg();
  let note = !syncOn()
    ? window.YES_ADMIN?.test
      ? 'Test copy with sample data for every mentor. Sign in with the admin code to load the real team: a mentor who has synced shows their real data, everyone else stays as a sample.'
      : 'Not signed in.'
    : SY.err
      ? `<span style="color:var(--red)">Sync problem: ${esc(SY.err)}</span>`
      : SY.last
        ? `Updated at ${fmtTime(SY.last)}. Refreshes every minute.`
        : 'Loading the team...';
  if (window.YES_ADMIN?.test && syncOn()) note += " Mentors who haven't synced yet show sample data.";
  if (window.YES_ADMIN?.baseline && syncOn())
    note += " Mentors who haven't signed in yet show what's in their planner.";
  if (!names.length)
    return `<div class="card team-card"><h4>Team</h4><p class="muted sm">${note}</p><p class="muted">No mentors have synced yet.</p></div>`;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const rateCell = (p, good = 70, ok = 40) =>
    p == null
      ? '<span class="muted">–</span>'
      : `<b style="color:${p >= good ? 'var(--green)' : p >= ok ? 'var(--peach)' : 'var(--red)'}">${p}%</b>`;
  const tot = { st: 0, pulls: 0, came: 0, upd: 0, away: 0 };
  const rows = names
    .map((n) => {
      const st = Mall().students.filter((s) => s.mentor === n && s.active !== false),
        ids = new Set(st.map((s) => s.id));
      const all = Mall().calls.filter((c) => ids.has(c.student_id));
      const mine = wc.filter((c) => ids.has(c.student_id)),
        came = mine.filter((c) => c.outcome === 'reached').length;
      const upd = st.filter((s) =>
        upToDate(
          s,
          we,
          mine.filter((c) => c.student_id === s.id),
        ),
      ).length;
      const away = awayList(st, all).length;
      const lastPull = all
        .map((c) => c.at)
        .sort()
        .pop();
      const src = st[0]?.src,
        synced = src && last[src];
      tot.st += st.length;
      tot.pulls += mine.length;
      tot.came += came;
      tot.upd += upd;
      tot.away += away;
      const up = pct(upd, st.length);
      return `<tr data-tm="${esc(n)}" class="${S.mmentor === n ? 'sel' : ''}"><td><b>${esc(n)}</b>${src && src !== n ? ` <span class="muted sm">(on ${esc(src)}'s list)</span>` : ''}</td><td>${st.length}</td>
      <td>${mine.length ? `${mine.length} <span class="muted sm">(<span style="color:var(--green)">${came} came</span>, <span style="color:var(--red)">${mine.length - came} didn't</span>)</span>` : '<span class="muted">none</span>'}</td>
      <td>${rateCell(pct(came, mine.length))}</td>
      <td><div class="sb-up"><span>${upd}/${st.length}</span><div class="mbar"><div style="width:${up || 0}%"></div></div></div></td>
      <td>${away ? `<b style="color:var(--red)">${away}</b>` : '<span style="color:var(--green)">0</span>'}</td>
      <td>${lastPull ? relDay(lastPull) : '–'}</td><td class="muted">${synced ? esc(syncWhen(synced)) : window.YES_ADMIN?.test && src ? 'sample data' : window.YES_ADMIN?.baseline && src ? 'from planner' : '–'}</td></tr>`;
    })
    .join('');
  const totRow =
    names.length > 1
      ? `<tr class="sb-tot"><td>Whole team</td><td>${tot.st}</td><td>${tot.pulls} <span class="muted sm">(${tot.came} came)</span></td><td>${rateCell(pct(tot.came, tot.pulls))}</td><td>${tot.upd}/${tot.st} <span class="muted sm">(${pct(tot.upd, tot.st) ?? 0}%)</span></td><td>${tot.away ? `<b style="color:var(--red)">${tot.away}</b>` : '0'}</td><td></td><td></td></tr>`
      : '';
  const wkLabel = sameDay(ws, startOfWeek(new Date())) ? 'this week' : `week of ${fmtDateShort(ws)}`;
  return `<div class="card team-card"><div class="row" style="justify-content:space-between"><h4 style="margin:0">Team scoreboard · ${wkLabel}</h4><span class="row" style="gap:6px">${S.mmentor ? '<button class="btn sm" data-tmall>Show everyone</button>' : ''}<button class="btn sm" data-mact="coverage">Coverage grid</button></span></div><p class="muted sm" style="margin:4px 0 8px">${note}</p>
  <div style="overflow-x:auto"><table class="team-tbl sb"><thead><tr><th>Mentor</th><th>Students</th><th>Pull-outs</th><th title="Of this week's pull-outs, how many students came in">Came-in rate</th><th title="Students who don't need another pull-out this week">Up to date</th><th title="Students who haven't come in for 2+ school weeks">Not seen 2+ wks</th><th>Last pull-out</th><th>Last synced</th></tr></thead><tbody>${rows}${totRow}</tbody></table></div>
  <div class="muted sm" style="margin-top:6px">Click a mentor to see just theirs.</div></div>`;
}
/* ---------- admin: coverage grid, every student week by week ---------- */
function openCoverage() {
  const list = M().students.filter((s) => s.active !== false);
  const calls = M().calls,
    today = startOfDay(new Date()),
    thisWk = startOfWeek(today);
  const first = calls.map((c) => c.at).sort()[0];
  let start = first ? startOfWeek(parseD(first)) : addDays(thisWk, -7 * 7);
  if (dayDiff(start, thisWk) > 7 * 26) start = addDays(thisWk, -7 * 26); // at most half a year
  const weeks = [];
  for (let w = start; w <= thisWk; w = addDays(w, 7)) weeks.push(w);
  const cell = new Map(); // sid|week -> 'came' | 'tried'
  for (const c of calls) {
    const k = c.student_id + '|' + ymd(startOfWeek(parseD(c.at)));
    if (c.outcome === 'reached') cell.set(k, 'came');
    else if (!cell.has(k)) cell.set(k, 'tried');
  }
  const weekClosed = (w) =>
    [...Array(7)]
      .map((_, i) => addDays(w, i))
      .filter((d) => d.getDay() % 6)
      .every((d) => closedOn(d));
  const awayM = new Map(awayList(list, calls).map((x) => [x.s.id, x]));
  const seenWeeks = (s) => weeks.filter((w) => cell.get(s.id + '|' + ymd(w)) === 'came').length;
  const sorts = {
    gap: (a, b) => (awayM.get(b.id)?.days ?? 0) - (awayM.get(a.id)?.days ?? 0) || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
    mentor: (a, b) => (a.mentor || '').localeCompare(b.mentor || '') || a.name.localeCompare(b.name),
    least: (a, b) => seenWeeks(a) - seenWeeks(b) || a.name.localeCompare(b.name),
  };
  const openW = weeks.filter((w) => !weekClosed(w));
  const draw = (sortBy) => {
    const rows = list.slice().sort(sorts[sortBy]);
    const head = weeks
      .map(
        (w) =>
          `<th class="${weekClosed(w) ? 'cv-closed' : ''} ${sameDay(w, thisWk) ? 'cv-now' : ''}" title="Week of ${fmtDateShort(w)}">${MONTHS_S[w.getMonth()]}<br>${w.getDate()}</th>`,
      )
      .join('');
    const body = rows
      .map((s) => {
        const aw = awayM.get(s.id),
          n = seenWeeks(s);
        return `<tr data-cvs="${s.id}"><th class="cv-name"><b>${esc(s.name)}</b>${IS_ADMIN && !S.mmentor && s.mentor ? `<span class="muted sm"> · ${esc(s.mentor)}</span>` : ''}<div class="sm ${aw ? 'cv-away' : 'muted'}">${aw ? (aw.at ? 'not seen in ' + awayText(aw) : 'never came in') : `seen ${n} of ${openW.length} weeks`}</div></th>${weeks
          .map((w) => {
            const v = cell.get(s.id + '|' + ymd(w)),
              cl = weekClosed(w);
            return `<td class="cv ${v ? 'cv-' + v : cl ? 'cv-closed' : ''}" title="${esc(s.name)} · week of ${fmtDateShort(w)}: ${v === 'came' ? 'came in' : v === 'tried' ? "pulled, didn't come in" : cl ? 'IYT room closed' : 'no pull-out'}"></td>`;
          })
          .join('')}</tr>`;
      })
      .join('');
    const foot = `<tr class="cv-foot"><th class="cv-name">Seen that week</th>${weeks
      .map((w) => {
        const n = rows.filter((s) => cell.get(s.id + '|' + ymd(w)) === 'came').length,
          p = rows.length ? Math.round((n / rows.length) * 100) : 0;
        return `<td title="${n} of ${rows.length} students came in">${weekClosed(w) ? '' : p + '%'}</td>`;
      })
      .join('')}</tr>`;
    $('#cvWrap').innerHTML =
      `<table class="cv-tbl"><thead><tr><th class="cv-name">Student</th>${head}</tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table>`;
    const w = $('#cvWrap');
    w.scrollLeft = w.scrollWidth;
  };
  openModal(
    `<div class="m-head"><h2>Coverage${S.mmentor ? ' · ' + esc(S.mmentor) : IS_ADMIN ? ' · everyone' : ''} <span class="muted" style="font-size:14px">(${list.length} students, ${weeks.length} weeks)</span></h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body"><div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:8px"><label class="row" style="gap:6px">Sort <select id="cvSort"><option value="gap">Longest since seen</option><option value="least">Fewest weeks seen</option><option value="name">Name</option>${IS_ADMIN && !S.mmentor ? '<option value="mentor">Mentor</option>' : ''}</select></label>
    <span class="cv-key"><i class="cv-came"></i>came in <i class="cv-tried"></i>pulled, didn't come in <i></i>no pull-out <i class="cv-closed"></i>room closed</span></div>
    ${list.length ? '<div id="cvWrap" class="cv-wrap"></div>' : '<p class="muted">No students to show.</p>'}</div>
  <div class="m-foot"><button class="btn left" data-cvcsv>Download (.csv)</button><button class="btn primary" data-x>Done</button></div>`,
    'lg cv-modal',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  if (!list.length) return;
  draw('gap');
  $('#cvSort').onchange = (e) => draw(e.target.value);
  $('#cvWrap').onclick = (e) => {
    const r = e.target.closest('[data-cvs]');
    if (r) openStudent(stuById(+r.dataset.cvs));
  };
  $('#modal [data-cvcsv]').onclick = () => {
    const rows = [['Student', 'Mentor', ...weeks.map((w) => 'Week of ' + ymd(w))]];
    for (const s of list.slice().sort(sorts.mentor))
      rows.push([
        s.name,
        s.mentor || '',
        ...weeks.map((w) => {
          const v = cell.get(s.id + '|' + ymd(w));
          return v === 'came' ? 'came in' : v === 'tried' ? "didn't come in" : weekClosed(w) ? 'closed' : '';
        }),
      ]);
    downloadText(
      `coverage-${S.mmentor || 'team'}-${ymd(today)}.csv`,
      rows.map((r) => r.map(csvCell).join(',')).join('\r\n'),
      'text/csv',
    );
  };
}
document.addEventListener('click', (e) => {
  if (!IS_ADMIN) return;
  const tr = e.target.closest('.team-card [data-tm]');
  if (tr) {
    setViewAs(S.mmentor === tr.dataset.tm ? '' : tr.dataset.tm);
    return;
  }
  if (e.target.closest('.team-card [data-tmall]')) setViewAs('');
});
function syncWhen(x) {
  const d = new Date(String(x).replace(' ', 'T'));
  if (isNaN(d)) return x;
  return sameDay(d, new Date()) ? 'today ' + fmtTime(d) : fmtDateShort(d) + ' ' + fmtTime(d);
}

/* ---------- admin: look at one mentor's calendar, or everyone's ---------- */
function setViewAs(name) {
  if (name === '__me__') name = adminName();
  S.mmentor = name || '';
  store.set('yes.viewAs.' + LS_KEY, S.mmentor);
  _mOwn = { key: null, val: null };
  renderViewAs();
  render();
}
function renderViewAs() {
  if (!IS_ADMIN) return;
  const sc = myScope(); // an admin the director put on certain schools
  if (sc) {
    if (sc.length === 1 && S.mschool !== sc[0]) {
      S.mschool = sc[0];
      store.set('yes.schoolView.' + LS_KEY, S.mschool);
    } else if (S.mschool && !sc.includes(S.mschool)) S.mschool = '';
  }
  document.body.classList.add('is-admin');
  const mb = document.querySelector('.topbar .seg [data-view="mentor"]'); // admin: Mentoring is the first tab
  if (mb && mb.previousElementSibling) mb.parentNode.prepend(mb);
  let sel = $('#viewAs');
  if (!sel) {
    sel = document.createElement('select');
    sel.id = 'viewAs';
    sel.className = 'view-as';
    sel.title = "Whose calendar you're looking at";
    $('#whoBtn') ? $('#whoBtn').before(sel) : $('#settingsBtn')?.after(sel);
    sel.onchange = () => setViewAs(sel.value);
  }
  const names = schoolTeamNames();
  if (S.mmentor && !names.includes(S.mmentor)) names.push(S.mmentor);
  sel.innerHTML =
    `<option value="">All mentors</option>${can('own') ? `<option value="__me__">${meLabel()}</option>` : ''}` +
    names
      .filter((n) => !sameName(n, adminName()))
      .map((n) => `<option value="${esc(n)}" ${n === S.mmentor ? 'selected' : ''}>${esc(mentorLabel(n))}</option>`)
      .join('');
  sel.value = ownView() ? '__me__' : S.mmentor || '';
  sel.classList.toggle('on', !!S.mmentor);
  // school picker in the top bar, so Month/Week/Day can switch school without going to Mentoring
  const sites = schoolSites();
  let ss = $('#schoolAs');
  if (sites.length > 1) {
    if (!ss) {
      ss = document.createElement('select');
      ss.id = 'schoolAs';
      ss.className = 'view-as';
      ss.title = 'Which school';
      sel.before(ss);
      ss.onchange = () => setSchoolView(ss.value);
    }
    ss.innerHTML =
      `<option value="">${schoolSites().length > 2 ? 'All schools' : 'Both schools'}</option>` +
      sites.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
    ss.value = S.mschool || '';
    ss.classList.toggle('on', !!S.mschool);
  } else if (ss) ss.remove();
}
// announcements: when looking at one mentor, only show what was sent to them
function annVisible(ev) {
  if (!IS_ADMIN || !S.mmentor || !ev.ann_id || !ev.ann_to) return true;
  if (ev.ann_to === 'all') return true;
  const f = (x) => String(x).trim().toLowerCase().split(/\s+/)[0];
  return [].concat(ev.ann_to).some((t) => f(t) === f(S.mmentor));
}

const schoolTeamNames = () => teamNamesAll().filter(inSchool); // the admin's school picker
function teamNamesAll() {
  return frameMemo('teamNames', teamNamesNow);
}
function teamNamesNow() {
  const n = [
    ...Mall()
      .students.map((s) => s.mentor)
      .filter(Boolean),
    ...Object.keys(syncLastBy()),
    ...((window.YES_ADMIN && window.YES_ADMIN.sampleMentors) || []),
    ...((typeof SY !== 'undefined' && SY.planners) || []).map((p) => p.name),
    ...(IS_ADMIN ? Object.keys(siteMap()) : []),
  ];
  const seen = new Map();
  for (const x of n) {
    const k = x.trim().toLowerCase();
    if (k && !seen.has(k)) seen.set(k, x.trim());
  }
  return [...seen.values()].sort();
}
