/*
 * ui/sidebar.js
 * The sidebar: mini calendar, quick IDs, bulletin board.
 */
'use strict';

/* ======================================================================== sidebar */
function renderSidebar() {
  renderMini();
  renderUpNext();
  renderMentorCard();
  renderCountdowns();
  teamIdsLoad();
  if (!document.activeElement || document.activeElement.id !== 'pinQ') renderPins();
  renderBoard();
  renderCalList();
  renderTasks();
  $('#holToggle').checked = !!S.settings.holidays;
  $('#userName').textContent = S.user?.username || '';
  const rl = $('#repLink');
  if (rl && !rl.dataset.on) {
    rl.dataset.on = 1;
    rl.onclick = (e) => {
      e.preventDefault();
      openReportProblem();
    };
  }
}
function miniMonthHTML(y, m, { range = null, heat = null, header = true } = {}) {
  const first = new Date(y, m, 1),
    start = startOfWeek(first),
    today = new Date();
  let h = '';
  if (header)
    h += `<div class="mini-head"><span>${MONTHS[m]} ${y}</span><span><button class="iconbtn sm" data-mini="-1">‹</button><button class="iconbtn sm" data-mini="1">›</button></span></div>`;
  h += '<div class="mini-grid">';
  for (let i = 0; i < 7; i++) h += `<div class="dn">${DAYS[(i + (+S.settings.weekStart || 0)) % 7][0]}</div>`;
  const busy = heat || new Map();
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const cls = ['d'];
    if (d.getMonth() !== m) cls.push('out');
    if (sameDay(d, today)) cls.push('today');
    if (range && d >= range[0] && d <= range[1]) cls.push('inr');
    const n = busy.get(ymd(d)) || 0;
    if (heat) {
      if (n) cls.push(n >= 5 ? 'h3' : n >= 3 ? 'h2' : 'h1');
    } else if (n) cls.push('has');
    h += `<div class="${cls.join(' ')}" data-goto="${ymd(d)}" title="${n ? n + ' event' + (n > 1 ? 's' : '') : ''}">${d.getDate()}</div>`;
  }
  return h + '</div>';
}
function dayCounts(rs, re) {
  const map = new Map();
  for (const o of occsInRange(rs, re, { holidays: false })) {
    for (let d = startOfDay(o.start); d < o.end || sameDay(d, o.start); d = addDays(d, 1)) {
      if (d > re) break;
      map.set(ymd(d), (map.get(ymd(d)) || 0) + 1);
      if (+o.end === +o.start) break;
    }
  }
  return map;
}
function renderMini() {
  if (!S.mini) S.mini = new Date(S.cursor.getFullYear(), S.cursor.getMonth(), 1);
  const y = S.mini.getFullYear(),
    m = S.mini.getMonth();
  const counts = dayCounts(startOfWeek(new Date(y, m, 1)), addDays(startOfWeek(new Date(y, m, 1)), 41));
  $('#mini').innerHTML = miniMonthHTML(y, m, { range: S.view === 'year' ? null : viewRange(), heat: null }).replace(
    '<div class="mini-grid">',
    '<div class="mini-grid">',
  );
  $$('#mini .d').forEach((el) => {
    if (counts.get(el.dataset.goto)) el.classList.add('has');
  });
}
function nextOccurrence(ev, from = new Date(), years = 3) {
  const list = occurrences(ev, startOfDay(from), addDays(from, 365 * years));
  return list.find((o) => o.end > from) || null;
}
function renderUpNext() {
  const now = new Date();
  const occs = occsInRange(startOfDay(now), addDays(now, 7), { holidays: false }).filter(
    (o) => !o.allDay && o.end > now && o.ev.status !== 'free',
  );
  const cur = occs.find((o) => o.start <= now),
    nxt = occs.find((o) => o.start > now);
  let h = '';
  const card = (o, label, inTxt) =>
    `<div class="card"><h4>${label}</h4><div class="upnext" data-occ="${esc(o.key)}" style="--c:${evColor(o.ev)}"><div class="bar"></div><div><b>${esc(o.ev.title)}</b><div class="when">${sameDay(o.start, now) ? 'Today' : fmtDateShort(o.start)} · ${fmtTime(o.start)} – ${fmtTime(o.end)}${o.ev.location ? ' · ' + esc(o.ev.location) : ''}</div></div><div class="in">${inTxt}</div></div></div>`;
  if (cur) h += card(cur, 'Now', `${fmtDur((cur.end - now) / 60000)} left`);
  if (nxt) h += card(nxt, 'Next up', fmtCountdown(nxt.start - now).replace('in ', ''));
  $('#upnext').innerHTML = h;
  $('#upnext').style.display = h ? 'flex' : 'none';
  $('#upnext').style.flexDirection = 'column';
  $('#upnext').style.gap = '8px';
}
/* ---------- quick ID list: pin students and copy their ID with one click (for PowerSchool). Kept on this computer only ---------- */
const PIN_KEY = 'yes.pins.' + LS_KEY;
const pinsGet = () => {
  try {
    const a = JSON.parse(store.get(PIN_KEY) || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};
const pinsSet = (a) => store.set(PIN_KEY, JSON.stringify(a.slice(0, 40)));
async function copyId(id) {
  try {
    await navigator.clipboard.writeText(id);
  } catch {
    const t = document.createElement('textarea');
    t.value = id;
    document.body.appendChild(t);
    t.select();
    try {
      document.execCommand('copy');
    } catch {
      /* nothing else to try */
    }
    t.remove();
  }
  toast('Copied ' + id);
}
// admin/IT: every team student's ID, read off the mentors' planner rosters (IDs never go on the team Sheet). Kept in memory only
const TEAM_IDS = new Map();
let TEAM_IDS_AT = 0;
function teamIdsApply() {
  if (!TEAM_IDS.size || !S.mentor || !S.mentor.students) return 0;
  let n = 0;
  for (const s of S.mentor.students) {
    if (s.idnum) continue;
    const id = TEAM_IDS.get(plNorm(s.name));
    if (id) {
      s.idnum = id;
      n++;
    }
  }
  return n;
}
async function teamIdsLoad() {
  if (!IS_ADMIN || !syncOn() || Date.now() - TEAM_IDS_AT < 10 * 60000) return;
  TEAM_IDS_AT = Date.now();
  const mentors = [
    ...new Set(
      Mall()
        .students.map((s) => s.mentor)
        .filter(Boolean),
    ),
  ];
  for (const m of mentors) {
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
  }
  if (teamIdsApply()) {
    renderPins();
    if (S.view !== 'mentor' || !document.querySelector('#modalWrap:not([hidden])')) render();
  }
}
// admin/IT: IDs aren't shared to the team Sheet, so read the student's ID off their mentor's planner roster
const PIN_ROSTER = new Map();
async function pinLookupId(s) {
  if (s.idnum) return String(s.idnum).trim();
  if (!s.mentor || !syncOn()) return '';
  let hit = PIN_ROSTER.get(s.mentor);
  if (!hit || Date.now() - hit.at > 5 * 60000) {
    try {
      const j = await syncCall({ action: 'planner-live', name: s.mentor });
      hit = {
        at: Date.now(),
        list: liveCheckins(
          (j.tabs || []).filter((t) => t.name.toLowerCase() === s.mentor.toLowerCase()),
          [],
        ).newStu,
      };
      PIN_ROSTER.set(s.mentor, hit);
    } catch {
      return '';
    }
  }
  const r = hit.list.find((x) => plNorm(x.name) === plNorm(s.name));
  return r && r.idnum ? String(r.idnum).trim() : '';
}
function pinStudent(s) {
  if (!s || !s.name) return;
  const a = pinsGet().filter((p) => p.name.toLowerCase() !== s.name.toLowerCase());
  a.unshift({ name: s.name, id: String(s.idnum || '').trim(), grade: String(s.grade || ''), mentor: s.mentor || '' });
  pinsSet(a);
  renderPins();
}
function renderPins() {
  const el = $('#pins');
  if (!el) return;
  const pins = pinsGet(),
    all = Mall().students;
  // keep IDs current if one was added to the student later
  pins.forEach((p) => {
    if (!p.id) {
      const s = all.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
      if (s && s.idnum) p.id = String(s.idnum).trim();
    }
  });
  el.innerHTML = `<div class="card"><h4 style="display:flex;justify-content:space-between;align-items:center"><span>Quick IDs</span>${pins.length ? `<span class="row" style="gap:8px">${pins.some((p) => p.id) ? '<button class="linkbtn sm" id="pinAll">Copy all</button>' : ''}<button class="linkbtn sm" id="pinClear">Clear</button></span>` : ''}</h4>
    <input id="pinQ" placeholder="Find a student" autocomplete="off" style="width:100%"><div id="pinRes"></div>
    <div style="margin-top:4px">${pins.map((p, i) => `<div class="pin-row"><span class="nm" title="${esc(p.name)}${p.mentor ? ' · ' + esc(p.mentor) : ''}">${esc(p.name)}</span>${p.id ? `<span class="id" data-pcopy="${esc(p.id)}" title="Copy">${esc(p.id)}</span>` : '<span class="muted sm">no ID</span>'}<button class="iconbtn sm" data-prm="${i}" title="Remove">✕</button></div>`).join('')}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn sm" id="pinPass" title="${pins.length ? 'Print a pass for each student above' : 'Pick students to print passes for'}">${pins.length ? `Print ${pins.length === 1 ? 'pass' : pins.length + ' passes'}` : 'Print passes'}</button><button class="btn sm" id="pinRead" title="Read the passes saved as PDF from PowerSchool">Read passes</button>${window.YES_ADMIN?.it ? '<button class="btn sm" id="pinIds" title="Every student ID, all campuses">Copy all IDs</button>' : ''}</div></div>`;
  $('#pinPass') && ($('#pinPass').onclick = () => psPrintPins());
  $('#pinRead') && ($('#pinRead').onclick = () => openPsRead());
  $('#pinIds') && ($('#pinIds').onclick = () => openCopyIds());
  $$('#pins [data-pcopy]').forEach((b) => {
    b.onclick = () => copyId(b.dataset.pcopy);
  });
  $$('#pins [data-prm]').forEach((b) => {
    b.onclick = () => {
      const a = pinsGet();
      a.splice(+b.dataset.prm, 1);
      pinsSet(a);
      renderPins();
    };
  });
  $('#pinClear') &&
    ($('#pinClear').onclick = () => {
      pinsSet([]);
      renderPins();
    });
  $('#pinAll') &&
    ($('#pinAll').onclick = async () => {
      // every ID, one per line, top to bottom
      const ids = pinsGet()
        .map((p) => p.id)
        .filter(Boolean);
      try {
        await navigator.clipboard.writeText(ids.join('\n'));
      } catch {
        const t = document.createElement('textarea');
        t.value = ids.join('\n');
        document.body.appendChild(t);
        t.select();
        try {
          document.execCommand('copy');
        } catch {
          /* nothing else to try */
        }
        t.remove();
      }
      toast(`Copied ${ids.length} ID${ids.length === 1 ? '' : 's'}, one per line`);
    });
  const q = $('#pinQ'),
    res = $('#pinRes');
  let hits = [],
    on = 0;
  const show = () => {
    const t = q.value.trim().toLowerCase();
    hits =
      t.length < 2
        ? []
        : all.filter((s) => s.name.toLowerCase().includes(t) || String(s.idnum || '').includes(t)).slice(0, 8);
    on = 0;
    res.innerHTML = hits.length
      ? `<div class="pin-res">${hits.map((s, i) => `<div data-ph="${i}" class="${i === on ? 'on' : ''}">${esc(s.name)} <span class="muted sm">${esc(s.idnum || '')}${s.mentor && TEAMV() ? ' · ' + esc(s.mentor) : ''}</span></div>`).join('')}</div>`
      : t.length >= 2
        ? '<div class="muted sm" style="padding:3px">No match</div>'
        : '';
    $$('#pinRes [data-ph]').forEach((d) => {
      d.onmousedown = (e) => {
        e.preventDefault();
        pick(hits[+d.dataset.ph]);
      };
    });
  };
  const pick = async (s) => {
    if (!s) return;
    q.value = '';
    res.innerHTML = '<div class="muted sm" style="padding:3px">Getting the ID...</div>';
    const id = await pinLookupId(s);
    pinStudent({ ...s, idnum: id });
    if (id) copyId(id);
    else toast('No ID for ' + s.name + ' on the planner roster');
  };
  q.oninput = show;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      pick(hits[on]);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!hits.length) return;
      on = (on + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
      $$('#pinRes [data-ph]').forEach((d, i) => d.classList.toggle('on', i === on));
    } else if (e.key === 'Escape') {
      q.value = '';
      show();
    }
  };
}

/* ---------- bulletin board: reminders and questions to ask, by month / semester / grade. Admin and IT edit it; everyone sees it ---------- */
const BOARD_KEY = 'yes.board.' + LS_KEY;
let BOARD = null,
  BOARD_AT = 0;
try {
  BOARD = JSON.parse(store.get(BOARD_KEY) || 'null');
} catch {
  BOARD = null;
}
const BOARD_WHEN = [
  ['all', 'All year'],
  ['fall', 'Fall semester (Aug–Dec)'],
  ['spring', 'Spring semester (Jan–May)'],
  ...[8, 9, 10, 11, 12, 1, 2, 3, 4, 5].map((m) => [String(m), MONTHS[m - 1]]),
];
const BOARD_GRADES = ['9', '10', '11', '12'];
function boardMatch(it, d, grade) {
  const m = d.getMonth() + 1,
    w = String(it.when || 'all');
  const okWhen = w === 'all' || (w === 'fall' && m >= 8) || (w === 'spring' && m <= 5) || +w === m;
  const okGrade = !grade || !(it.grades || []).length || it.grades.includes(String(grade).replace(/\D/g, ''));
  return okWhen && okGrade;
}
const boardCanEdit = () => IS_ADMIN && (can('logins') || !!window.YES_ADMIN?.it);
async function boardLoad(force) {
  if (!syncOn() || (!force && Date.now() - BOARD_AT < 10 * 60000)) return;
  BOARD_AT = Date.now();
  try {
    const r = await syncCall({ action: 'board-get' });
    if (r && r.ok) {
      const was = JSON.stringify(BOARD);
      BOARD = r.items || [];
      store.set(BOARD_KEY, JSON.stringify(BOARD));
      if (JSON.stringify(BOARD) !== was) renderBoard();
    }
  } catch {
    /* old script or offline: keep what we have */
  }
}
function renderBoard() {
  const el = $('#board');
  if (!el) return;
  if (!syncOn()) {
    el.innerHTML = '';
    return;
  }
  boardLoad();
  const d = S.cursor || new Date(),
    list = (BOARD || []).filter((it) => boardMatch(it, d)),
    edit = boardCanEdit();
  if (!list.length && !edit) {
    el.innerHTML = '';
    return;
  }
  const sec = (k, title) => {
    const xs = list.filter((i) => i.kind === k);
    return xs.length
      ? `<div class="bb-sub">${title}</div>` +
          xs
            .map(
              (i) =>
                `<div class="bb-item">${esc(i.text)}${(i.grades || []).length ? ` <span class="bb-g">${i.grades.map((g) => g + 'th').join(', ')}</span>` : ''}</div>`,
            )
            .join('')
      : '';
  };
  el.innerHTML = `<div class="card bb"><h4 style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span>Bulletin board · ${MONTHS[d.getMonth()]}</span>${edit ? '<button class="linkbtn sm" id="bbEdit">Edit</button>' : ''}</h4>${sec('remind', 'Remind students')}${sec('ask', 'Questions to ask')}${list.length ? '' : '<div class="muted sm">Nothing yet.</div>'}</div>`;
  $('#bbEdit') && ($('#bbEdit').onclick = openBoardEdit);
}
// on a student's card: what to bring up with this student (their grade, this month)
function boardForStudent(s) {
  const xs = (BOARD || []).filter((it) => boardMatch(it, new Date(), s.grade));
  if (!xs.length) return '';
  const part = (k, t) => {
    const a = xs.filter((i) => i.kind === k);
    return a.length
      ? `<div class="bb-sub">${t}</div>${a.map((i) => `<div class="bb-item">${esc(i.text)}</div>`).join('')}`
      : '';
  };
  return `<div class="note-box" style="margin-top:8px">${part('remind', 'Remind them')}${part('ask', 'Ask them')}</div>`;
}
async function openBoardEdit() {
  await boardLoad(true);
  let rows = (BOARD || []).map((x) => ({ ...x, grades: [...(x.grades || [])] }));
  const rowHTML = (it, i) => `<tr data-bi="${i}"><td><select data-bk>${[
    ['remind', 'Remind'],
    ['ask', 'Ask'],
  ]
    .map(([v, l]) => `<option value="${v}" ${it.kind === v ? 'selected' : ''}>${l}</option>`)
    .join('')}</select></td>
    <td><input type="text" data-bt value="${esc(it.text)}" maxlength="400" placeholder="${it.kind === 'ask' ? 'How are your grades?' : 'Finals are next week'}"></td>
    <td><select data-bw>${BOARD_WHEN.map(([v, l]) => `<option value="${v}" ${String(it.when || 'all') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><div class="gr">${BOARD_GRADES.map((g) => `<label><input type="checkbox" data-bg="${g}" ${(it.grades || []).includes(g) ? 'checked' : ''}>${g}</label>`).join('')}</div></td>
    <td><button class="iconbtn sm" data-bx title="Remove">✕</button></td></tr>`;
  openModal(
    `<div class="m-head"><h2>Bulletin board</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="muted sm">Mentors see this each month. No grade checked = all grades.</div>
    <table class="bb-ed" style="width:100%;margin-top:8px"><thead><tr class="muted sm"><td>Type</td><td>What to say or ask</td><td>When</td><td>Grades</td><td></td></tr></thead><tbody id="bb_rows"></tbody></table>
    <div class="row" style="gap:6px;margin-top:6px"><button class="btn" id="bb_addr">+ Reminder</button><button class="btn" id="bb_adda">+ Question</button></div>
    <div id="bb_msg" class="sm"></div>
  </div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" id="bb_save">Save</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const read = () => {
    $$('#bb_rows tr').forEach((tr) => {
      const r = rows[+tr.dataset.bi];
      if (!r) return;
      r.kind = $('[data-bk]', tr).value;
      r.text = $('[data-bt]', tr).value;
      r.when = $('[data-bw]', tr).value;
      r.grades = $$('[data-bg]', tr)
        .filter((c) => c.checked)
        .map((c) => c.dataset.bg);
    });
  };
  const paint = () => {
    $('#bb_rows').innerHTML =
      rows.map(rowHTML).join('') || '<tr><td colspan="5" class="muted sm">Nothing yet.</td></tr>';
    $$('#bb_rows [data-bx]').forEach((b) => {
      b.onclick = () => {
        read();
        rows.splice(+b.closest('tr').dataset.bi, 1);
        paint();
      };
    });
  };
  const add = (kind) => {
    read();
    const m = String((S.cursor || new Date()).getMonth() + 1);
    rows.push({ id: '', kind, text: '', when: m, grades: [] });
    paint();
    const t = $$('#bb_rows [data-bt]');
    t[t.length - 1]?.focus();
  };
  $('#bb_addr').onclick = () => add('remind');
  $('#bb_adda').onclick = () => add('ask');
  $('#bb_save').onclick = async () => {
    read();
    const b = $('#bb_save');
    b.disabled = true;
    $('#bb_msg').textContent = 'Saving...';
    try {
      const r = await syncCall({ action: 'board-set', items: rows.filter((x) => String(x.text || '').trim()) });
      if (r.error) throw new Error(r.error);
      BOARD = r.items || [];
      BOARD_AT = Date.now();
      store.set(BOARD_KEY, JSON.stringify(BOARD));
      closeModal();
      renderBoard();
      toast('Bulletin board saved. Mentors see it next time their calendar refreshes.');
    } catch (e) {
      b.disabled = false;
      $('#bb_msg').innerHTML =
        `<span style="color:var(--red)">${esc(/Unknown action|Only the admin/.test(e.message) ? 'The team script needs updating first (v40).' : e.message)}</span>`;
    }
  };
  paint();
}

function renderCountdowns() {
  const now = new Date(),
    today = startOfDay(now);
  const rows = S.events
    .filter((e) => e.starred && calById(e.calendar_id)?.visible)
    .map((e) => ({ e, o: nextOccurrence(e, now) }))
    .filter((x) => x.o)
    .sort((a, b) => a.o.start - b.o.start)
    .slice(0, 8);
  if (!rows.length) {
    $('#countdowns').innerHTML = '';
    return;
  }
  $('#countdowns').innerHTML = `<div class="card"><h4>Countdowns</h4>${rows
    .map(({ e, o }) => {
      const d = dayDiff(today, o.start);
      const txt = o.start <= now ? 'Now' : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d} days`;
      return `<div class="cd-row" data-occ="${esc(o.key)}" style="--c:${evColor(e)}"><span>${esc(e.title)}</span><b>${txt}</b></div>`;
    })
    .join('')}</div>`;
  rows.forEach(({ o }) => S.occ.set(o.key, o));
}
function renderCalList() {
  $('#calList').innerHTML = S.calendars
    .map(
      (c) =>
        `<label class="cal-row" data-cal="${c.id}"><input type="checkbox" ${c.visible ? 'checked' : ''}><span class="sw" style="--c:${c.color}"></span><span class="nm">${esc(c.name)}</span><button class="iconbtn sm more" data-editcal="${c.id}" title="Calendar settings">⋯</button></label>`,
    )
    .join('');
}
function renderTasks() {
  const today = ymd(new Date());
  const open = S.tasks
    .filter((t) => !t.done)
    .sort(
      (a, b) =>
        (a.due || '9999').localeCompare(b.due || '9999') ||
        (a.due_time || '').localeCompare(b.due_time || '') ||
        b.priority - a.priority ||
        a.id - b.id,
    );
  const done = S.tasks.filter((t) => t.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
  const row = (t) => {
    let due = '';
    if (t.due) {
      const d = parseD(t.due),
        cls = t.due < today && !t.done ? 'over' : t.due === today ? 'today' : '';
      const lbl = t.due === today ? 'Today' : t.due === ymd(addDays(new Date(), 1)) ? 'Tomorrow' : fmtDateShort(d);
      due = `<div class="due ${cls}">${t.due < today && !t.done ? 'Overdue · ' : ''}${lbl}${t.due_time ? ' ' + fmtTime(parseD(t.due + 'T' + t.due_time)) : ''}</div>`;
    }
    return `<div class="task ${t.done ? 'done' : ''}" data-task="${t.id}"><input type="checkbox" ${t.done ? 'checked' : ''} data-tcheck="${t.id}"><div class="tt"><div>${t.priority ? `<span class="prio">${'!'.repeat(t.priority)}</span>` : ''}${esc(t.title)}</div>${due}</div></div>`;
  };
  $('#taskList').innerHTML =
    open.map(row).join('') +
    (done.length
      ? `<button class="linkbtn sm" id="toggleDone">${S.showDone ? 'Hide' : 'Show'} completed (${done.length})</button>${S.showDone ? done.map(row).join('') : ''}`
      : '') +
    (!open.length && !done.length ? '<div class="muted sm" style="padding:4px 6px">No tasks yet</div>' : '');
  const over = open.filter((t) => t.due && t.due < today).length;
  $('#taskCount').textContent = open.length ? `${open.length} open${over ? ` · ${over} overdue` : ''}` : '';
}
