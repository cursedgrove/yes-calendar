/*
 * mentoring/quick-log.js
 * "Who came in?" box, absent today, Next: labels, someone came instead, the Log a pull-out window.
 */
'use strict';

/* ---------- quick log: type who came in (one name or several, comma separated) ---------- */
function quickBar(id, compact) {
  const names = M()
    .students.filter((x) => x.active !== false)
    .map((x) => x.name)
    .sort();
  return `<form class="qbar ${compact ? 'qbar-sm' : ''}" data-qbar="${id}" autocomplete="off">
    ${compact ? '' : '<b class="qbar-t">Log a pull-out</b>'}
    <input class="qb-name" list="qbl_${id}" placeholder="${compact ? 'Who came in?' : 'Who came in? Type a name (or several: Erik, Habil, Damian)'}" aria-label="Student name">
    <datalist id="qbl_${id}">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <select class="qb-when" title="When">${['now', '0', '1', '2', '3', '4', 'L', '5', '6', '7', '8'].map((v) => `<option value="${v}">${v === 'now' ? 'Now' : v === 'L' ? 'Lunch' : v + ({ 0: '', 1: 'st', 2: 'nd', 3: 'rd' }[v] ?? 'th')}</option>`).join('')}</select>
    <button type="submit" class="btn primary qb-came">Came in</button>
    <div class="qb-nowrap"><button type="button" class="btn qb-no" aria-haspopup="menu" title="Pick why they didn't come in">Didn't come in <span class="qb-caret">▾</span></button>
      <div class="qb-menu" role="menu" hidden>${Object.entries(WHY)
        .map(
          ([k, l]) =>
            `<button type="button" role="menuitem" data-why="${k}" class="${k ? '' : 'qb-def'}">${l}</button>`,
        )
        .join('')}</div></div>
    <div class="qb-msg muted sm"></div>
  </form>`;
}
function findStudent(q) {
  const list = M().students.filter((x) => x.active !== false),
    t = q.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return { none: true };
  const ex = list.filter((x) => x.name.toLowerCase() === t);
  if (ex.length === 1) return { s: ex[0] };
  const words = t.split(' ');
  // "Erik M", "Salomon C", "Murillo", "Jacob R": every typed word starts a word of the name
  const hit = list.filter((x) => {
    const nw = x.name.toLowerCase().split(/[\s-]+/);
    return words.every((w) => nw.some((n) => n.startsWith(w)));
  });
  if (hit.length === 1) return { s: hit[0] };
  if (hit.length > 1) return { many: hit.slice(0, 6) };
  const sub = list.filter((x) => x.name.toLowerCase().includes(t));
  return sub.length === 1 ? { s: sub[0] } : sub.length ? { many: sub.slice(0, 6) } : { none: true };
}
async function quickLogNames(form, outcome, why = '') {
  const inp = form.querySelector('.qb-name'),
    msg = form.querySelector('.qb-msg'),
    when = form.querySelector('.qb-when').value;
  const parts = inp.value
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!parts.length) {
    inp.focus();
    return;
  }
  const atFor = (s) => (when === 'now' ? ymdhm(new Date()) : `${ymd(new Date())}T${perTime(when, studentSchool(s))}`);
  const before = goalN(callsOn(new Date())),
    done = [],
    made = [],
    left = [],
    notes = [];
  for (const q of parts) {
    const r = findStudent(q);
    if (r.s) {
      if (callsOn(new Date()).some((c) => c.student_id === r.s.id && c.outcome === outcome)) {
        notes.push(`${esc(r.s.name)} is already logged today`);
        continue;
      }
      made.push(
        await api('POST', 'calls', {
          student_id: r.s.id,
          at: atFor(r.s),
          method: 'in-person',
          contact: 'student',
          outcome,
          why: outcome === 'no-show' ? why : '',
          notes: '',
        }),
      );
      done.push(r.s.name);
    } else {
      left.push(q);
      if (r.many)
        notes.push(
          `"${esc(q)}" could be: ${r.many.map((x) => `<button type="button" class="linkbtn qb-pick" data-n="${esc(x.name)}">${esc(x.name)}</button>`).join(', ')}`,
        );
      else notes.push(`No student matches "${esc(q)}"`);
    }
  }
  inp.value = left.join(', ');
  if (done.length) {
    await reload();
    toast(
      `${outcome === 'reached' ? 'Came in' : "Didn't come in" + (why ? ` (${WHY[why]})` : '')}: ${done.join(', ')}`,
      {
        undo: async () => {
          for (const c of made) {
            await api('DELETE', 'calls/' + c.id);
            plannerUnmark(c);
          }
          reload();
        },
      },
    );
    celebrate(before);
    plannerMarkAdd(made, when, why);
  }
  const f2 = $(`[data-qbar="${form.dataset.qbar}"]`) || form; // the page may have been redrawn
  f2.querySelector('.qb-name').value = left.join(', ');
  if (outcome === 'no-show' && made.length)
    notes.push(
      made
        .map(
          (c) =>
            `<button type="button" class="linkbtn qb-swap" data-cid="${c.id}">Someone else came instead of ${esc(stuById(c.student_id).name)}?</button>`,
        )
        .join(' · '),
    );
  f2.querySelector('.qb-msg').innerHTML = notes.join('<br>');
  f2.querySelector('.qb-name').focus();
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.qb-nowrap'))
    document.querySelectorAll('.qb-menu:not([hidden])').forEach((x) => (x.hidden = true));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.qb-menu:not([hidden])').forEach((x) => (x.hidden = true));
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-qbar]');
  if (!f) return;
  e.preventDefault();
  quickLogNames(f, 'reached');
});
document.addEventListener(
  'click',
  (e) => {
    const f = e.target.closest('[data-qbar]');
    if (!f) return;
    const why = e.target.closest('[data-why]');
    if (why) {
      e.preventDefault();
      why.parentElement.hidden = true;
      quickLogNames(f, 'no-show', why.dataset.why);
      return;
    }
    if (e.target.closest('.qb-no')) {
      e.preventDefault();
      const mn = f.querySelector('.qb-menu');
      document.querySelectorAll('.qb-menu').forEach((x) => x !== mn && (x.hidden = true));
      mn.hidden = !mn.hidden;
      return;
    }
    const sw = e.target.closest('.qb-swap');
    if (sw) {
      const c = M().calls.find((x) => x.id === +sw.dataset.cid);
      if (c) openSwap(c);
      return;
    }
    const pick = e.target.closest('.qb-pick');
    if (pick) {
      const inp = f.querySelector('.qb-name');
      const rest = inp.value
        ? inp.value
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
      inp.value = [pick.dataset.n, ...rest.slice(1)].join(', ');
      f.querySelector('.qb-msg').innerHTML = '';
      inp.focus();
    }
  },
  true,
);

async function quickLog(sid, outcome) {
  const s = stuById(sid);
  const before = goalN(callsOn(new Date()));
  const c = await api('POST', 'calls', {
    student_id: sid,
    at: ymdhm(new Date()),
    method: 'in-person',
    contact: 'student',
    outcome,
    notes: '',
  });
  await reload();
  const nd = outcome === 'reached' ? nextDue(stuById(sid)) : null;
  toast(`Logged ${s.name}: ${OUT[outcome].l.toLowerCase()}${nd ? ` · next pull-out ${fmtDateShort(nd)}` : ''}`, {
    undo: async () => {
      await api('DELETE', 'calls/' + c.id);
      reload();
    },
  });
  celebrate(before);
  if (outcome === 'no-show') openSwap(c); // easy to log who came instead and give them a new date
}
function celebrate(before) {
  const st = goalsFor(startOfWeek(new Date())),
    after = goalN(callsOn(new Date()));
  if (st.dailyGoal && before < st.dailyGoal && after >= st.dailyGoal)
    toast(`Daily goal reached (${after} today)`, { duration: 8000 });
  const ws = startOfWeek(new Date()),
    wN = goalN(callsIn(ws, addDays(ws, 6)));
  if (st.weeklyGoal && wN === +st.weeklyGoal && after > before)
    toast(`Weekly goal reached (${wN} this week)`, { duration: 8000 });
}
async function deleteCall(cid) {
  const found = Mall().calls.find((x) => x.id === cid);
  if (!found) {
    closeModal();
    render();
    return;
  } // already deleted (a second click, or an old popup still open)
  const c = clone(found);
  await api('DELETE', 'calls/' + cid);
  await reload();
  toast('Pull-out deleted', {
    undo: async () => {
      await api('POST', 'calls', c);
      reload();
    },
  });
  plannerUnmark(c);
}
// a pull-out logged here: write the name under that day on the planner tab, green or red (script v47),
// on the tab the student is on: the mentor's own, else one they work from (Abel and Daisy's students)
async function plannerMarkAdd(calls, when, why) {
  if (!syncOn() || !calls.length) return;
  const added = new Set(),
    failed = [],
    live = new Map();
  for (const c of calls) {
    try {
      const st = stuAny(c.student_id);
      if (!st) continue;
      const owner = String(IS_ADMIN ? st.src || st.mentor || '' : syncCfg().name || '').trim();
      if (!owner) continue;
      if (!live.has(owner)) live.set(owner, await syncCall({ action: 'planner-live', name: owner }));
      const tabs = live.get(owner).tabs || [],
        own = tabs.find((t) => t.name.trim().toLowerCase() === owner.toLowerCase());
      const onRoster = (t) => liveCheckins([t], [st.name]).onRoster.includes(plNorm(st.name));
      const tab = (own && onRoster(own) ? own : tabs.find((t) => t !== own && onRoster(t))) || own;
      if (!tab) continue;
      const p = perKey(when === 'now' ? '' : when),
        ord = p && p !== 'L' ? p + ({ 1: 'st', 2: 'nd', 3: 'rd' }[p] || 'th') : '';
      const text =
        st.name + (ord ? ' ' + ord : '') + (c.outcome === 'no-show' && why && WHY[why] ? ` (${WHY[why]})` : '');
      const r = await syncCall({
        action: 'planner-mark-add',
        mentor: tab.name,
        date: c.at.slice(0, 10),
        student: st.name,
        text,
        outcome: c.outcome,
      });
      if (r && r.ok) added.add(tab.name);
      else failed.push(`${st.name}: ${(r && r.error) || 'not written'}`);
    } catch (e) {
      if (!/Unknown action/.test(e.message)) failed.push(e.message);
    }
  }
  if (added.size) toast(`Also on ${[...added].join(', ')}'s planner tab`);
  if (failed.length) toast(`Not written on the planner tab: ${failed.join('; ')}`, { duration: 9000 });
}
// a deleted pull-out: take the student's name off that day on the mentor's planner tab too (script v47),
// so it doesn't come back on the next planner read
async function plannerUnmark(c) {
  try {
    const st = stuAny(c.student_id);
    if (!st || !syncOn()) return;
    const owner = String(IS_ADMIN ? st.src || st.mentor || '' : syncCfg().name || '').trim();
    if (!owner) return;
    const j = await syncCall({ action: 'planner-live', name: owner });
    // their own tab first, then the tabs they work from (Abel marks Daisy's students on Daisy's tab) or share
    const tabs = (j.tabs || [])
      .slice()
      .sort(
        (a, b) =>
          (b.name.trim().toLowerCase() === owner.toLowerCase()) - (a.name.trim().toLowerCase() === owner.toLowerCase()),
      );
    const date = c.at.slice(0, 10),
      time = c.at.slice(11, 16);
    for (const tab of tabs) {
      const hits = Object.values(liveCheckins([tab], [st.name]).now).filter(
        (v) => plNorm(v.name) === plNorm(st.name) && v.date === date && v.outcome === c.outcome && v.row != null,
      );
      if (!hits.length) continue;
      const v = hits.find((h) => perAlts(h.period).has(time)) || hits[0];
      (SY.skipAdd = SY.skipAdd || new Map()).set(plNorm(st.name) + '|' + date + '|' + c.outcome, Date.now() + 180000);
      const r = await syncCall({
        action: 'planner-mark-del',
        mentor: tab.name,
        row: v.row,
        col: v.col,
        student: st.name,
        said: v.said || '',
      });
      if (r && r.removed) toast(`Also taken off ${tab.name}'s planner tab`);
      else if (r && r.error) toast(`Couldn't take it off ${tab.name}'s planner tab: ${r.error}`);
      return;
    }
    // logged here, never on the planner: nothing to take off
  } catch (e) {
    if (!/Unknown action/.test(e.message)) console.warn('planner tab', e.message);
  }
}
async function scheduleCall(s) {
  let cal = S.calendars.find((c) => /mentor/i.test(c.name));
  if (!cal) {
    cal = await api('POST', 'calendars', { name: 'Mentoring', color: '#cba6f7' });
    await reload();
  }
  const desc = '';
  const st = nextSlot();
  openEditor({
    start: st,
    end: addMin(st, 15),
    preset: { title: `Pull-out: ${s.name}`, calendar_id: cal.id, description: desc },
  });
}

function openLog({ sid = null, call = null, preset = {} } = {}) {
  const c = call || {
    student_id: sid,
    at: ymdhm(new Date()),
    method: 'in-person',
    contact: 'student',
    outcome: 'reached',
    notes: '',
    ...preset,
  };
  const studs = M()
    .students.filter((s) => s.active !== false || s.id === c.student_id)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!studs.length) return toast('Add a student first');
  openModal(
    `<div class="m-head"><h2>${call ? 'Edit pull-out' : 'Log a pull-out'}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <label class="field"><span>Student</span><select id="l_stu">${studs.map((s) => `<option value="${s.id}" ${s.id === c.student_id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <div class="row"><label class="field"><span>Date</span><input type="date" id="l_d" value="${c.at.slice(0, 10)}"></label><label class="field"><span>Time</span><input type="time" id="l_t" value="${c.at.slice(11, 16)}"></label></div>
    <div class="field"><span>Outcome</span><div class="outs">${Object.entries(OUT)
      .map(
        ([k, o]) =>
          `<label class="out-opt" style="--c:${o.c}"><input type="radio" name="l_o" value="${k}" ${c.outcome === k ? 'checked' : ''}><span>${o.l}</span></label>`,
      )
      .join('')}</div></div>
  <label class="field" id="l_whyf" style="${c.outcome === 'no-show' ? '' : 'display:none'}"><span>Why</span><select id="l_why">${Object.entries(
    WHY,
  )
    .map(([k, l]) => `<option value="${k}" ${(c.why || '') === k ? 'selected' : ''}>${l}</option>`)
    .join('')}</select></label>
  ${call && call.outcome === 'no-show' && !TEAMV() ? `<button class="btn" data-swap style="width:100%">Someone else came in instead...</button>` : ''}
  </div>
  <div class="m-foot">${call ? '<button class="btn danger left" data-del>Delete</button>' : '<span class="left muted sm">Ctrl+Enter saves</span>'}<button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'sm',
  );
  $('#modal [data-swap]')?.addEventListener('click', () => openSwap(call));
  $$('#modal input[name=l_o]').forEach((r) => {
    r.onchange = () => {
      $('#l_whyf').style.display =
        r.value === 'no-show' && r.checked
          ? ''
          : $('#modal input[name=l_o]:checked')?.value === 'no-show'
            ? ''
            : 'none';
    };
  });
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const save = async () => {
    const body = {
      student_id: +$('#l_stu').value,
      at: `${$('#l_d').value}T${$('#l_t').value || '12:00'}`,
      method: 'in-person',
      contact: 'student',
      outcome: $('#modal input[name=l_o]:checked')?.value || 'reached',
      notes: '',
    };
    body.why = body.outcome === 'no-show' ? $('#l_why')?.value || '' : '';
    const before = goalN(callsOn(new Date()));
    let added = null;
    try {
      if (call) await api('PUT', 'calls/' + call.id, body);
      else added = await api('POST', 'calls', body);
    } catch (e) {
      return toast(e.message);
    }
    closeModal();
    await reload();
    if (added) plannerMarkAdd([added], '', added.why || '');
    if (!call) {
      const nd = body.outcome === 'reached' ? nextDue(stuById(body.student_id)) : null;
      toast(`Pull-out logged${nd ? ` · next one ${fmtDateShort(nd)}` : ''}`);
      celebrate(before);
    }
  };
  $('#modal [data-save]').onclick = save;
  $('#modal').onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      save();
    }
  };
  $('#modal [data-del]')?.addEventListener('click', () => {
    closeModal();
    deleteCall(call.id);
  });
}

/* ---------- absent today: move them to the next school day, without counting it as a no-show ---------- */
async function markAbsent(sid) {
  const s = stuById(sid);
  if (!s) return;
  const prev = { nextAt: s.nextAt || '', nextSet: s.nextSet || '', absentOn: s.absentOn || '' };
  const nd = nextOpenDay(new Date());
  await api('PUT', 'students/' + sid, { ...s, nextAt: ymd(nd), nextSet: ymdhm(new Date()), absentOn: ymd(new Date()) });
  await reload();
  toast(`${s.name} is absent today · moved to ${fmtDateShort(nd)}`, {
    duration: 8000,
    undo: async () => {
      await api('PUT', 'students/' + sid, { ...stuById(sid), ...prev });
      reload();
    },
  });
}
const absentToday = (s) => s.absentOn === ymd(new Date());

/* ---------- clicking a "Next:" label on the calendar: who they are, in plain text, and Came in / Didn't ---------- */
function openDueCard(s, day) {
  if (!s) return;
  const sp = (v) =>
    String(v || '')
      .split(/\s*[\/|]\s*/)
      .map((x) => x.trim())
      .filter(Boolean);
  const per = sp(s.period),
    cls = sp(s.classes).map(unPer),
    rm = sp(s.room),
    tc = sp(s.teacher);
  const lines = per.length
    ? per.map(
        (p, i) =>
          `${p}${/^\d$/.test(p) ? { 1: 'st', 2: 'nd', 3: 'rd' }[p] || 'th' : ''} period${cls[i] ? ' · ' + cls[i] : ''}${rm[i] ? ' · room ' + rm[i] : ''}${tc[i] ? ' · ' + tc[i] : ''}`,
      )
    : cls.length
      ? [cls.join(', ')]
      : [];
  const lr = lastCall(s.id, (c) => c.outcome === 'reached'),
    d = nextDue(s);
  const info = [
    [s.grade ? s.grade + 'th grade' : '', s.idnum ? 'ID ' + s.idnum : ''].filter(Boolean).join(' · '),
    ...lines,
    lr ? `Last came in ${fmtDateShort(parseD(lr.at))}` : "Hasn't come in yet",
    absentToday(s) ? 'Absent today' : '',
    d ? `Scheduled ${fmtDateShort(d)}${s.nextAt ? ' (rescheduled)' : ''}` : '',
    s.notes ? 'Note: ' + s.notes : '',
  ].filter(Boolean);
  const an = adminNote(s);
  openModal(
    `<div class="m-head"><h2>${esc(s.name)}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body due-card">${!IS_ADMIN && an ? `<div class="note-box"><b>Note from your admin</b><div>${esc(an.note)}</div><span class="muted sm">${esc(syncWhen(an.updated))}</span></div>` : ''}${info.map((t) => `<div>${esc(t)}</div>`).join('')}<div><button class="linkbtn sm" data-dpin>Copy ID · add to Quick IDs</button></div>${boardForStudent(s)}
  ${
    IS_ADMIN
      ? `<label class="field" style="margin-top:8px"><span>Note for ${esc(s.mentor || 'their mentor')} (shows on this student for them)</span><textarea id="an_note" rows="3" maxlength="1000" placeholder="e.g. Talk to him about attendance">${esc(an ? an.note : '')}</textarea></label>
  <div class="row" style="gap:6px">${an ? '<button class="btn" data-nrm>Remove note</button>' : ''}<button class="btn primary" data-nsave>${an ? 'Update note' : 'Pin note'}</button><span class="muted sm" id="an_msg">${an ? 'Pinned ' + esc(syncWhen(an.updated)) : ''}</span></div>`
      : ''
  }</div>
  <div class="m-foot">${IS_ADMIN ? ((can('logins') || window.YES_ADMIN?.it) && s.mentor ? '<button class="btn left" data-drm style="color:var(--red)">Delete student</button>' : '') + '<button class="btn primary" data-x>Close</button>' : `<button class="btn left" data-dabs title="Absent from school today: move to the next school day">Absent today</button><button class="btn" data-dno>Didn't come in</button><button class="btn primary" data-dyes>Came in</button>`}</div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#modal [data-dpin]')?.addEventListener('click', async () => {
    const id = await pinLookupId(s);
    pinStudent({ ...s, idnum: id });
    if (id) copyId(id);
    else toast('Added to Quick IDs (no ID on the planner roster)');
  });
  $('#modal [data-drm]')?.addEventListener('click', async () => {
    if (await delTeamStudents([s])) closeModal();
  });
  $('#modal [data-dyes]')?.addEventListener('click', () => {
    closeModal();
    quickLog(s.id, 'reached');
  });
  $('#modal [data-dno]')?.addEventListener('click', () => {
    closeModal();
    quickLog(s.id, 'no-show');
  });
  $('#modal [data-dabs]')?.addEventListener('click', () => {
    closeModal();
    markAbsent(s.id);
  });
  const nsave = async (text) => {
    if (!syncOn()) return toast('Sign in with the admin code first.');
    $('#an_msg').textContent = 'Saving...';
    try {
      await saveAdminNote(s, text);
      closeModal();
      toast(text ? `Note pinned on ${s.name} for ${s.mentor || 'their mentor'}` : 'Note removed');
      renderMentor();
    } catch (e) {
      $('#an_msg').textContent = e.message;
    }
  };
  $('#modal [data-nsave]')?.addEventListener('click', () => nsave($('#an_note').value.trim()));
  $('#modal [data-nrm]')?.addEventListener('click', () => nsave(''));
}

/* ---------- a student didn't come in, so another student who's due this week came instead ---------- */
function nextOpenDay(d) {
  let x = addDays(startOfDay(d), 1);
  for (let i = 0; i < 60 && !openDay(x); i++) x = addDays(x, 1);
  return x;
}
function openSwap(call) {
  const x = stuById(call.student_id);
  if (!x) return;
  const day = parseD(call.at),
    ws = startOfWeek(day),
    we = addDays(ws, 6),
    dayKey = ymd(day);
  const wk = M().calls.filter((c) => {
    const k = c.at.slice(0, 10);
    return k >= ymd(ws) && k <= ymd(we);
  });
  const loggedToday = new Set(
    M()
      .calls.filter((c) => c.at.slice(0, 10) === dayKey)
      .map((c) => c.student_id),
  );
  const dueKey = (s) => {
    const d = nextDue(s);
    return d ? ymd(d) : '0000';
  };
  const due = M()
    .students.filter(
      (s) =>
        s.active !== false &&
        s.id !== x.id &&
        !loggedToday.has(s.id) &&
        !upToDate(
          s,
          we,
          wk.filter((c) => c.student_id === s.id),
        ),
    )
    .sort((a, b) => dueKey(a).localeCompare(dueKey(b)) || a.name.localeCompare(b.name));
  const others = M()
    .students.filter((s) => s.active !== false && s.id !== x.id && !due.includes(s))
    .sort((a, b) => a.name.localeCompare(b.name));
  const per = String(x.period || '').split(/\s*[\/|]\s*/)[0];
  const row = (s) => {
    const d = nextDue(s);
    return `<button type="button" class="sw-pick" data-sw="${s.id}"><b>${esc(s.name)}</b><span class="muted sm">${s.period ? 'P' + esc(s.period) + ' · ' : ''}${d ? (d < startOfDay(day) ? 'overdue since ' : 'due ') + fmtDateShort(d) : 'not seen yet'}</span></button>`;
  };
  const nd = nextOpenDay(day);
  openModal(`<div class="m-head"><h2>Someone else came instead</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <p style="margin:0"><b>${esc(x.name)}</b> didn't come in (${DAYS[day.getDay()]} ${fmtTime(day)}). Who did you call in instead? They'll be logged as came in at the same time.</p>
    <input id="sw_q" placeholder="Search all your students..." autocomplete="off">
    <div class="sw-list" id="sw_list"><div class="sw-h">Due this week (${due.length})</div>${due.map(row).join('') || '<div class="muted sm" style="padding:6px">Nobody else is due this week.</div>'}<div class="sw-h">Everyone else</div>${others.map(row).join('')}</div>
    <div class="sw-chosen muted sm" id="sw_chosen">Nobody picked yet.</div>
    <label class="field"><span>New date for ${esc(x.name)}</span><input type="date" id="sw_d" value="${ymd(nd)}"></label>
    <div class="muted sm">Goes back to every 2 weeks once they come in.</div>
  </div>
  <div class="m-foot"><button class="btn left" data-only>Only reschedule ${esc(x.name.split(' ')[0])}</button><button class="btn" data-x>Cancel</button><button class="btn primary" data-sw-save disabled>Save</button></div>`);
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  let pick = null;
  $('#sw_q').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('#sw_list .sw-pick').forEach((b) => {
      b.hidden = q && !b.textContent.toLowerCase().includes(q);
    });
  };
  $('#sw_list').onclick = (e) => {
    const b = e.target.closest('[data-sw]');
    if (!b) return;
    $$('#sw_list .sw-pick').forEach((z) => z.classList.toggle('on', z === b));
    pick = stuById(+b.dataset.sw);
    $('#sw_chosen').innerHTML =
      `<b style="color:var(--text)">${esc(pick.name)}</b> came in instead. Their next pull-out will be 2 weeks after today.`;
    $('#modal [data-sw-save]').disabled = false;
  };
  const resched = async () => {
    const d = $('#sw_d').value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(d))
      await api('PUT', 'students/' + x.id, { ...x, nextAt: d, nextSet: ymdhm(new Date()) });
    return d;
  };
  $('#modal [data-only]').onclick = async () => {
    const d = await resched();
    closeModal();
    await reload();
    toast(`${x.name} rescheduled for ${fmtDateShort(parseD(d))}`);
  };
  $('#modal [data-sw-save]').onclick = async () => {
    if (!pick) return;
    const before = goalN(callsOn(new Date()));
    const made = await api('POST', 'calls', {
      student_id: pick.id,
      at: call.at,
      method: 'in-person',
      contact: 'student',
      outcome: 'reached',
      notes: '',
    });
    const d = await resched();
    closeModal();
    await reload();
    const pn = nextDue(stuById(pick.id));
    toast(
      `${pick.name} came in instead${pn ? ` (next: ${fmtDateShort(pn)})` : ''} · ${x.name} rescheduled for ${fmtDateShort(parseD(d))}`,
      {
        duration: 9000,
        undo: async () => {
          await api('DELETE', 'calls/' + made.id);
          await api('PUT', 'students/' + x.id, { ...x, nextAt: '', nextSet: '' });
          reload();
        },
      },
    );
    celebrate(before);
  };
}

function openStudent(s) {
  const isNew = !s;
  s = s || {
    name: '',
    idnum: '',
    period: '',
    classes: '',
    room: '',
    teacher: '',
    phone: '',
    email: '',
    every: '',
    school: M().students.at(-1)?.school || '',
    grade: '',
    mentor: M().students.at(-1)?.mentor || (ownView() ? adminName() : ''),
    notes: '',
    active: true,
    flagged: false,
  };
  const hist = isNew
    ? []
    : M()
        .calls.filter((c) => c.student_id === s.id)
        .sort((a, b) => b.at.localeCompare(a.at));
  const reached = hist.filter((c) => c.outcome === 'reached').length;
  const an = isNew ? null : adminNote(s);
  openModal(
    `<div class="m-head"><h2>${isNew ? 'Add student' : esc(s.name)}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    ${an ? `<div class="note-box"><b>Note from your admin</b><div>${esc(an.note)}</div><span class="muted sm">${esc(syncWhen(an.updated))}</span></div>` : ''}
    <div class="row"><label class="field" style="flex:2"><span>Name</span><input id="s_name" value="${esc(s.name)}" autofocus></label><label class="field" style="flex:1"><span>Grade</span><select id="s_grade"><option value=""></option>${[...(String(s.grade) === '6' ? ['6'] : []), '7', '8', '9', '10', '11', '12'].map((g) => `<option ${String(s.grade) === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>
    <div class="row"><label class="field" style="flex:1"><span>Student ID</span><input id="s_idnum" value="${esc(s.idnum || '')}"></label><label class="field" style="flex:1"><span>Pull-out period(s)</span><input id="s_period" value="${esc(s.period || '')}" placeholder="ex: 3/6"></label></div>
    <label class="field"><span>Class(es) to pull from</span><input id="s_classes" value="${esc(s.classes || '')}" placeholder="ex: DSLR Photography / Guitar"></label>
    <div class="row"><label class="field" style="flex:1"><span>Room(s)</span><input id="s_room" value="${esc(s.room || '')}" placeholder="ex: 106 / 700"></label><label class="field" style="flex:2"><span>Teacher(s)</span><input id="s_teacher" value="${esc(s.teacher || '')}"></label></div>
    <div class="row"><label class="field" style="flex:1"><span>Phone</span><input id="s_phone" type="tel" value="${esc(s.phone)}"></label><label class="field" style="flex:1"><span>Email</span><input id="s_email" type="email" value="${esc(s.email)}"></label></div>
    <div class="row"><label class="field" style="flex:1"><span>School</span><input id="s_school" value="${esc(s.school)}" list="schools"></label><label class="field" style="flex:1"><span>Mentor</span><input id="s_mentor" value="${esc(s.mentor)}" list="mentors"></label></div>
    <datalist id="schools">${[
      ...new Set(
        M()
          .students.map((x) => x.school)
          .filter(Boolean),
      ),
    ]
      .map((x) => `<option value="${esc(x)}">`)
      .join('')}</datalist>
    <datalist id="mentors">${[
      ...new Set(
        M()
          .students.map((x) => x.mentor)
          .filter(Boolean),
      ),
    ]
      .map((x) => `<option value="${esc(x)}">`)
      .join('')}</datalist>
    <label class="field"><span>Call in every ___ days (blank = ${mset().everyDays}, your default)</span><input id="s_every" type="number" min="1" max="90" value="${esc(s.every || '')}" style="width:110px"></label>
    <label class="field"><span>Notes</span><textarea id="s_notes" placeholder="">${esc(s.notes)}</textarea></label>
    <div class="row"><label class="row" style="gap:6px"><input type="checkbox" id="s_flag" ${s.flagged ? 'checked' : ''}> Needs follow up</label><label class="row" style="gap:6px"><input type="checkbox" id="s_active" ${s.active !== false ? 'checked' : ''}> Active</label></div>
    ${isNew ? '' : `<div class="field"><span>History: pulled out ${hist.length} time${hist.length === 1 ? '' : 's'}, came in ${reached}${nextDue(s) ? ` · next pull-out ${fmtDateShort(nextDue(s))}${dueText(nextDue(s)) !== fmtDateShort(nextDue(s)) ? ` (${dueText(nextDue(s))})` : ''}` : ''}</span><div class="hist">${hist.map((c) => `<div><b>${fmtDateShort(parseD(c.at))} ${fmtTime(parseD(c.at))}</b> · <span class="ob" style="--c:${outC(c)}">${outL(c)}</span></div>`).join('') || '<span class="muted sm">Nothing yet</span>'}</div></div>`}
  </div>
  <div class="m-foot">${isNew ? '' : '<button class="btn danger left" data-del>Delete</button><button class="btn" data-sched>Schedule pull-out</button><button class="btn" data-log>Log pull-out</button>'}<button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const body = () => ({
    name: $('#s_name').value,
    grade: $('#s_grade').value,
    phone: $('#s_phone').value,
    idnum: $('#s_idnum').value,
    period: $('#s_period').value,
    classes: $('#s_classes').value,
    room: $('#s_room').value,
    teacher: $('#s_teacher').value,
    email: $('#s_email').value,
    school: $('#s_school').value,
    mentor: $('#s_mentor').value,
    every: $('#s_every').value,
    notes: $('#s_notes').value,
    flagged: $('#s_flag').checked,
    active: $('#s_active').checked,
  });
  const save = async () => {
    if (!$('#s_name').value.trim()) return toast('Enter a name');
    try {
      if (isNew) await api('POST', 'students', body());
      else await api('PUT', 'students/' + s.id, body());
    } catch (e) {
      return toast(e.message);
    }
    closeModal();
    await reload();
    toast(isNew ? 'Student added' : 'Saved');
  };
  $('#modal [data-save]').onclick = save;
  $('#modal').onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT')) {
      e.preventDefault();
      save();
    }
  };
  $('#modal [data-log]')?.addEventListener('click', () => {
    closeModal();
    openLog({ sid: s.id });
  });
  $('#modal [data-sched]')?.addEventListener('click', () => {
    closeModal();
    scheduleCall(s);
  });
  $('#modal [data-del]')?.addEventListener('click', async () => {
    if (
      !(await confirmBox(
        `Delete ${s.name}?`,
        `This removes the student and their <b>${hist.length}</b> logged contact${hist.length === 1 ? '' : 's'}. To keep their history, uncheck <b>Active</b> instead.`,
      ))
    )
      return;
    await api('DELETE', 'students/' + s.id);
    await reload();
    toast('Student deleted');
  });
}

function openRoster(keepSel) {
  const list = M()
    .students.slice()
    .sort((a, b) => +(b.active !== false) - +(a.active !== false) || a.name.localeCompare(b.name));
  // picking students: one or many, then change or delete them together
  const sel = new Set((keepSel || []).filter((id) => list.some((s) => s.id === id)));
  const editable = (s) => !s.src; // a mentor's own students; the admin's team copies change on the mentor's calendar
  const FIELDS = [
    ['grade', 'Grade'],
    ['period', 'Period'],
    ['classes', 'Class'],
    ['room', 'Room'],
    ['teacher', 'Teacher'],
    ['school', 'School'],
    ['mentor', 'Mentor'],
    ['every', 'Call in every ___ days'],
  ];
  const rowsHTML = () =>
    `${
      list
        .map((s) => {
          const lr = lastCall(s.id, (c) => c.outcome === 'reached');
          return `<tr data-rs="${s.id}" class="${sel.has(s.id) ? 'rs-on' : ''}" style="${s.active === false ? 'opacity:.5' : ''}"><td class="rs-ck"><input type="checkbox" data-rsck ${sel.has(s.id) ? 'checked' : ''} aria-label="Select ${esc(s.name)}"></td><td>${s.flagged ? '<span class="flag">(!)</span> ' : ''}${esc(s.name)}${s.active === false ? ' <span class="muted sm">(inactive)</span>' : ''}</td><td>${esc(s.grade)}</td><td>${esc(s.idnum || '')}</td><td>${esc(s.period || '')}</td><td>${esc(perCls(s))}</td><td>${esc(s.room || '')}</td><td>${esc(s.teacher || '')}</td><td>${esc(s.mentor)}</td><td>${lr ? relDay(lr.at) : '<span class="muted">never</span>'}</td><td>${nextDue(s) ? dueSpan(nextDue(s)).replace('next: ', '') : '<span class="muted">now</span>'}</td></tr>`;
        })
        .join('') || '<tr><td colspan="11" class="muted">No students yet</td></tr>'
    }`;
  openModal(
    `<div class="m-head"><h2>Roster (${list.length})</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="row rs-bar" style="gap:8px;flex-wrap:wrap;align-items:center">
      <span class="muted sm">Select:</span><button class="linkbtn sm" data-rsall>All</button><button class="linkbtn sm" data-rsact>Active</button><button class="linkbtn sm" data-rsinact>Inactive</button><button class="linkbtn sm" data-rsnone>None</button>
      <span id="rs_n" class="sm" style="margin-left:6px"></span>
    </div>
    <div class="rs-actions" id="rs_actions" hidden>
      <button class="btn sm" data-rsedit title="Open this student">Open</button>
      <button class="btn sm" data-rsoff>Mark inactive</button><button class="btn sm" data-rson>Mark active</button>
      <button class="btn sm" data-rsflag>Priority on/off</button>
      <span class="rs-change"><select id="rs_field">${FIELDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><input id="rs_val" placeholder="New value" list="rs_vals"><datalist id="rs_vals"></datalist><button class="btn sm" data-rsset>Change</button></span>
      <button class="btn sm" data-rscsv>Export selected</button>
      <button class="btn sm danger" data-rsdel>Delete</button>
      <div class="muted sm" id="rs_note"></div>
    </div>
    <table class="roster-table"><thead><tr><th class="rs-ck"><input type="checkbox" id="rs_head" aria-label="Select all"></th><th>Name</th><th>Grade</th><th>ID</th><th>Period</th><th>Class</th><th>Room</th><th>Teacher</th><th>Mentor</th><th>Last came in</th><th>Next</th></tr></thead><tbody>
  ${rowsHTML()}
  </tbody></table></div>
  <div class="m-foot"><button class="btn left" data-csv>Export roster (.csv)</button><button class="btn" data-imp>Import</button><button class="btn primary" data-add>Add student</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const chosen = () => list.filter((s) => sel.has(s.id));
  const vals = () => {
    const k = $('#rs_field').value;
    $('#rs_vals').innerHTML = [
      ...new Set(
        M()
          .students.map((s) => String(s[k] || ''))
          .filter(Boolean),
      ),
    ]
      .sort()
      .slice(0, 60)
      .map((v) => `<option value="${esc(v)}">`)
      .join('');
  };
  const paint = () => {
    $$('#modal tbody tr[data-rs]').forEach((tr) => {
      const on = sel.has(+tr.dataset.rs);
      tr.classList.toggle('rs-on', on);
      const c = tr.querySelector('[data-rsck]');
      if (c) c.checked = on;
    });
    const n = sel.size,
      ro = chosen().filter((s) => !editable(s)).length;
    $('#rs_n').textContent = n ? `${n} selected` : '';
    $('#rs_actions').hidden = !n;
    $('#modal [data-rsedit]').hidden = n !== 1;
    $('#rs_note').textContent = ro
      ? `${ro} of these ${ro === 1 ? 'is' : 'are'} on a mentor's own calendar, so only Export works for ${ro === 1 ? 'it' : 'them'} here.`
      : '';
    const h = $('#rs_head');
    h.checked = n > 0 && n === list.length;
    h.indeterminate = n > 0 && n < list.length;
  };
  vals();
  paint();
  $('#rs_field').onchange = vals;
  const pick = (f) => {
    sel.clear();
    list.filter(f).forEach((s) => sel.add(s.id));
    paint();
  };
  $('#modal [data-rsall]').onclick = () => pick(() => true);
  $('#modal [data-rsact]').onclick = () => pick((s) => s.active !== false);
  $('#modal [data-rsinact]').onclick = () => pick((s) => s.active === false);
  $('#modal [data-rsnone]').onclick = () => pick(() => false);
  $('#rs_head').onchange = (e) => pick(() => e.target.checked);
  let lastClicked = null;
  $('#modal tbody').onclick = (e) => {
    const r = e.target.closest('[data-rs]');
    if (!r) return;
    const id = +r.dataset.rs;
    if (e.target.closest('.rs-ck') || e.shiftKey || e.ctrlKey || e.metaKey) {
      // the checkbox (shift-click picks a range)
      if (e.shiftKey && lastClicked != null) {
        const ids = list.map((s) => s.id),
          a = ids.indexOf(lastClicked),
          b = ids.indexOf(id),
          on = !sel.has(id) || (e.target.matches('[data-rsck]') && e.target.checked);
        ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => (on ? sel.add(x) : sel.delete(x)));
      } else if (e.target.matches('[data-rsck]')) {
        e.target.checked ? sel.add(id) : sel.delete(id);
      } else {
        sel.has(id) ? sel.delete(id) : sel.add(id);
      }
      lastClicked = id;
      paint();
      return;
    }
    openStudent(stuById(id));
  };
  const work = async (label, fn) => {
    const go = chosen().filter(editable);
    if (!go.length) return toast("Those students can only be changed on their mentor's calendar.");
    for (const s of go) await fn(s);
    await reload();
    toast(`${label}: ${go.length} student${go.length === 1 ? '' : 's'}`);
    openRoster([...sel]);
  };
  $('#modal [data-rsedit]').onclick = () => {
    const s = chosen()[0];
    if (s) openStudent(s);
  };
  $('#modal [data-rsoff]').onclick = () =>
    work('Marked inactive', (s) => api('PUT', 'students/' + s.id, { ...s, active: false }));
  $('#modal [data-rson]').onclick = () =>
    work('Marked active', (s) => api('PUT', 'students/' + s.id, { ...s, active: true }));
  $('#modal [data-rsflag]').onclick = () => {
    const on = !chosen()
      .filter(editable)
      .every((s) => s.flagged);
    work(on ? 'Priority on' : 'Priority off', (s) => api('PUT', 'students/' + s.id, { ...s, flagged: on }));
  };
  $('#modal [data-rsset]').onclick = () => {
    const k = $('#rs_field').value,
      label = FIELDS.find((f) => f[0] === k)[1],
      v = $('#rs_val').value.trim();
    if (k === 'every' && v && !(+v >= 1 && +v <= 90))
      return toast('Use a number of days from 1 to 90 (or leave it empty for the usual)');
    if (k === 'grade' && v && !(/^\d{1,2}$/.test(v) && +v >= 7 && +v <= 12))
      return toast('Grade is a number from 7 to 12');
    work(`${label} set to "${v || '(empty)'}"`, (s) =>
      api('PUT', 'students/' + s.id, { ...s, [k]: k === 'every' ? (v ? +v : '') : v }),
    );
  };
  $('#modal [data-rscsv]').onclick = () => {
    const rows = [
      [
        'Name',
        'Grade',
        'Student ID',
        'Period',
        'Class',
        'Room',
        'Teacher',
        'Phone',
        'Email',
        'School',
        'Mentor',
        'Active',
        'Priority',
        'Last came in',
        'Next pull-out',
        'Notes',
      ],
    ];
    for (const s of chosen()) {
      const lr = lastCall(s.id, (c) => c.outcome === 'reached');
      rows.push([
        s.name,
        s.grade,
        s.idnum || '',
        s.period || '',
        s.classes || '',
        s.room || '',
        s.teacher || '',
        s.phone,
        s.email,
        s.school,
        s.mentor,
        s.active !== false ? 'Yes' : 'No',
        s.flagged ? 'Yes' : '',
        lr ? lr.at.replace('T', ' ') : '',
        nextDue(s) ? ymd(nextDue(s)) : 'now',
        s.notes,
      ]);
    }
    downloadText(
      `roster-selected-${chosen().length}.csv`,
      rows.map((r) => r.map(csvCell).join(',')).join('\r\n'),
      'text/csv',
    );
  };
  $('#modal [data-rsdel]').onclick = async () => {
    const team = chosen().filter((s) => !editable(s) && s.mentor);
    if (team.length && IS_ADMIN && (can('logins') || window.YES_ADMIN?.it)) {
      const done = await delTeamStudents(team);
      if (done) {
        sel.clear();
        openRoster();
      }
      return;
    }
    const go = chosen().filter(editable);
    if (!go.length) return toast("Those students can only be changed on their mentor's calendar.");
    const ids = new Set(go.map((s) => s.id)),
      calls = Mall().calls.filter((c) => ids.has(c.student_id));
    if (
      !confirm(
        `Delete ${go.length} student${go.length === 1 ? '' : 's'}${calls.length ? ` and their ${calls.length} pull-out${calls.length === 1 ? '' : 's'}` : ''}? You can undo right after.`,
      )
    )
      return;
    const keep = go.map((s) => clone(s)),
      keepCalls = calls.map((c) => clone(c));
    for (const s of go) {
      try {
        await api('DELETE', 'students/' + s.id);
      } catch {
        /* already gone */
      }
    }
    sel.clear();
    await reload();
    openRoster();
    toast(`Deleted ${go.length} student${go.length === 1 ? '' : 's'}`, {
      duration: 10000,
      undo: async () => {
        const map = new Map();
        for (const s of keep) {
          const { id, ...rest } = s;
          const n = await api('POST', 'students', rest);
          map.set(id, n.id);
        }
        for (const c of keepCalls) {
          const { id, ...rest } = c;
          if (map.has(c.student_id)) await api('POST', 'calls', { ...rest, student_id: map.get(c.student_id) });
        }
        await reload();
        toast('Restored');
      },
    });
  };
  $('#modal [data-add]').onclick = () => openStudent(null);
  $('#modal [data-imp]').onclick = () => openImport();
  $('#modal [data-csv]').onclick = () => {
    const rows = [
      [
        'Name',
        'Grade',
        'Student ID',
        'Period',
        'Class',
        'Room',
        'Teacher',
        'Phone',
        'Email',
        'School',
        'Mentor',
        'Active',
        'Priority',
        'Last came in',
        'Next pull-out',
        'Notes',
      ],
    ];
    for (const s of list) {
      const lr = lastCall(s.id, (c) => c.outcome === 'reached');
      rows.push([
        s.name,
        s.grade,
        s.idnum || '',
        s.period || '',
        s.classes || '',
        s.room || '',
        s.teacher || '',
        s.phone,
        s.email,
        s.school,
        s.mentor,
        s.active !== false ? 'Yes' : 'No',
        s.flagged ? 'Yes' : '',
        lr ? lr.at.replace('T', ' ') : '',
        nextDue(s) ? ymd(nextDue(s)) : 'now',
        s.notes,
      ]);
    }
    downloadText('roster.csv', rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
  };
}
function parseCSVLine(l) {
  const out = [];
  let cur = '',
    q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (q) {
      if (ch === '"') {
        if (l[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
function parseRoster(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  let rows = lines.map((l) => (l.includes('\t') ? l.split('\t') : parseCSVLine(l.trim()))),
    map = null;
  // title rows above the headers (e.g. a "Caseload 2026-27" banner): start at the header row
  const hr = typeof rosterHeaderRow === 'function' ? rosterHeaderRow(rows.slice(0, 20)) : -1;
  if (hr > 0) rows = rows.slice(hr);
  const h = rows[0].map((x) => x.toLowerCase().trim());
  let lastFirst = -1; // a single name column written as Last, First
  if (h.some((x) => /name/.test(x)) || (h.some((x) => /^first/.test(x)) && h.some((x) => /^last/.test(x)))) {
    map = {};
    h.forEach((x, i) => {
      if (/^(student\s*)?(full\s*)?name$|^student$/.test(x)) map.name = i;
      else if (map.name === undefined && /name/.test(x) && /last.*first/.test(x)) {
        map.name = i;
        lastFirst = i;
      } else if (
        map.name === undefined &&
        /^(student\s*)?(full\s*)?name\b|^student\s*name/.test(x) &&
        !/first|last|parent|guardian|teacher|mentor/.test(x)
      )
        map.name = i;
      else if (/first/.test(x)) map.first = i;
      else if (/last/.test(x)) map.last = i;
      else if (/parent|guardian|mother|father/.test(x)) {
        /* parent info lives on the work site, skip it */
      } else if (/^id\b|^id ?#|student ?(id|#|number)|perm/.test(x)) map.idnum = i;
      else if (/period|^per\b/.test(x)) map.period = i;
      else if (/subject|class|elective|course/.test(x)) map.classes = i;
      else if (/room/.test(x)) map.room = i;
      else if (/teacher/.test(x)) map.teacher = i;
      else if (/comment/.test(x)) map.comments = i;
      else if (/phone|cell|mobile|number/.test(x)) map.phone = i;
      else if (/e-?mail/.test(x)) map.email = i;
      else if (/grade/.test(x)) map.grade = i;
      else if (/school/.test(x)) map.school = i;
      else if (/mentor/.test(x)) map.mentor = i;
      else if (/note/.test(x)) map.notes = i;
    });
    rows = rows.slice(1);
  }
  return rows
    .map((r) => {
      const g = (k) => (map && map[k] !== undefined ? (r[map[k]] || '').trim() : '');
      const nm = ((v) =>
        lastFirst >= 0 && /,/.test(v)
          ? v
              .split(',')
              .map((x) => x.trim())
              .reverse()
              .join(' ')
          : v)(g('name'));
      if (map)
        return {
          name: nm || [g('first'), g('last')].filter(Boolean).join(' '),
          phone: g('phone'),
          email: g('email'),
          grade: g('grade').replace(/\D/g, ''),
          school: g('school'),
          mentor: g('mentor'),
          notes: [g('comments'), g('notes')].filter(Boolean).join(' · '),
          idnum: g('idnum'),
          period: g('period'),
          classes: g('classes'),
          room: g('room'),
          teacher: g('teacher'),
        };
      return { name: (r[0] || '').trim(), phone: (r[1] || '').trim() };
    })
    .filter((x) => x.name && !/^(total|count|name|student|students)\b/i.test(x.name) && /[a-z]/i.test(x.name));
}
// a check-in log has Date + Student + Result columns
function parseCheckins(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const split = (l) => (l.includes('\t') ? l.split('\t') : parseCSVLine(l));
  const h = split(lines[0]).map((x) => x.toLowerCase().trim());
  const col = (re) => h.findIndex((x) => re.test(x));
  const di = col(/^date/),
    ni = col(/student|name/),
    ri = col(/result|outcome|came|status/),
    ti = col(/^time/);
  if (di < 0 || ni < 0 || ri < 0) return null;
  const out = [];
  for (const l of lines.slice(1)) {
    const c = split(l),
      raw = (c[di] || '').trim();
    let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/),
      date = '';
    if (m) date = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
    else if ((m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)))
      date = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
    if (!date || !(c[ni] || '').trim()) continue;
    const t =
      ti >= 0 && /^\d{1,2}:\d{2}/.test((c[ti] || '').trim())
        ? (c[ti] || '').trim().padStart(5, '0').slice(0, 5)
        : '12:00';
    const res = (c[ri] || '').toLowerCase();
    out.push({
      name: c[ni].trim(),
      at: `${date}T${t}`,
      outcome: /didn|no|absent|miss/.test(res) ? 'no-show' : 'reached',
    });
  }
  return out;
}
function openImport() {
  openModal(
    `<div class="m-head"><h2>Import roster</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <p class="muted sm" style="margin:0">Paste a list from Excel, Sheets or Salesforce, or pick a .csv / Excel file. One student per line: <b>Name, Phone</b> (phone is optional). If there's a header row it'll match Name, Grade, Student ID, Period, Class, Room, Teacher, School and Mentor columns. Parent columns get skipped.</p>
    <textarea id="i_txt" style="min-height:180px;font-family:ui-monospace,monospace;font-size:12px" placeholder="Jordan Lee, 209-555-0101\nSam Patel"></textarea>
    <div class="row"><label class="btn">Choose a file (.csv or Excel)<input type="file" id="i_file" accept=".csv,.txt,text/csv,.xlsx" hidden></label><select id="i_tab" hidden title="Which tab of the spreadsheet"></select><span class="muted sm" id="i_prev"></span></div>
    <div class="row"><label class="field"><span>School for everyone (optional)</span><input id="i_school" value="${esc(M().students.at(-1)?.school || '')}"></label><label class="field"><span>Mentor for everyone (optional)</span><input id="i_mentor" value="${esc(M().students.at(-1)?.mentor || '')}"></label></div>
    <label class="row" style="gap:6px"><input type="checkbox" id="i_skip" checked> Skip names already on the roster</label>
  </div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" data-go>Import</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const prev = () => {
    const r = parseRoster($('#i_txt').value);
    $('#i_prev').textContent = r.length
      ? `${r.length} student${r.length > 1 ? 's' : ''} found: ${r
          .slice(0, 3)
          .map((x) => x.name)
          .join(', ')}${r.length > 3 ? '…' : ''}`
      : '';
  };
  $('#i_txt').oninput = prev;
  $('#i_file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const tab = $('#i_tab');
    tab.hidden = true;
    if (/\.xlsx$/i.test(f.name)) {
      // a whole spreadsheet: read its Caseload tab (or let them pick another tab)
      let sheets;
      try {
        sheets = (await readXlsxSheets(await f.arrayBuffer())).filter((sh) => sh.cells.size);
      } catch (err) {
        return toast("Couldn't read that spreadsheet: " + err.message);
      }
      if (!sheets.length) return toast('That spreadsheet is empty');
      const best = caseloadSheet(sheets) || sheets.find((sh) => sheetRosterTSV(sh)) || sheets[0];
      const show = (sh) => {
        $('#i_txt').value =
          sheetRosterTSV(sh) ||
          sheetRows(sh)
            .map((r) => r.join('\t'))
            .join('\n');
        prev();
      };
      tab.innerHTML = sheets
        .map((sh, i) => `<option value="${i}" ${sh === best ? 'selected' : ''}>Tab: ${esc(sh.name)}</option>`)
        .join('');
      tab.hidden = sheets.length < 2;
      tab.onchange = () => show(sheets[+tab.value]);
      show(best);
      if (!caseloadSheet(sheets) && sheets.length > 1)
        toast(`No Caseload tab, used "${best.name}".`, { duration: 8000 });
      return;
    }
    $('#i_txt').value = await f.text();
    prev();
  };
  $('#modal [data-go]').onclick = async () => {
    const ci = parseCheckins($('#i_txt').value);
    if (ci) {
      if (!ci.length) return toast('No pull-outs found in that file');
      const res = await api('POST', 'calls-import', { rows: ci, createMissing: true });
      closeModal();
      await reload();
      return toast(
        `Imported ${res.imported} pull-outs${res.created ? ` · ${res.created} students not on the roster were added as inactive` : ''}${res.skipped ? ` · ${res.skipped} skipped (already there)` : ''}`,
        { duration: 10000 },
      );
    }
    let rows = parseRoster($('#i_txt').value);
    if (!rows.length) return toast('No students found in that text');
    const have = new Set(M().students.map((s) => s.name.toLowerCase().trim()));
    if ($('#i_skip').checked) rows = rows.filter((r) => !have.has(r.name.toLowerCase().trim()));
    const school = $('#i_school').value.trim(),
      mentor = $('#i_mentor').value.trim();
    rows = rows.map((r) => ({ ...r, school: r.school || school, mentor: r.mentor || mentor }));
    const res = await api('POST', 'students-import', { rows });
    closeModal();
    await reload();
    toast(`Imported ${res.imported} student${res.imported === 1 ? '' : 's'}`);
  };
}
function openGoals() {
  const st = mset();
  openModal(
    `<div class="m-head"><h2>Goals</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="row"><label class="field" style="flex:1"><span>Daily goal</span><input type="number" min="0" id="g_d" value="${st.dailyGoal}"></label><label class="field" style="flex:1"><span>Weekly goal</span><input type="number" min="0" id="g_w" value="${st.weeklyGoal}"></label></div>
    <label class="field"><span>Call students in again every ___ days after they come in</span><input type="number" min="1" max="90" id="g_every" value="${st.everyDays}" style="width:110px"></label>
    ${
      typeof GRADE_CHECKINS === 'object' && GRADE_CHECKINS
        ? `<div class="field"><span>Grade check-ins</span><div class="muted sm">${gradeRounds() ? (gradeDue() ? `Next on ${esc(gradeWhen(gradeDue()))}` : 'Next dates not set yet') : `Every ${mset().gradeEvery} days, next on ${esc(fmtDateShort(gradeDue()))}`}. Set for everyone by I.T.</div></div>`
        : `<div class="row"><label class="field"><span>Grade check-ins due every ___ days</span><input type="number" min="1" max="90" id="g_gevery" value="${st.gradeEvery || 14}" style="width:110px"></label>
      <label class="field"><span>A grade check-in Friday</span><input type="date" id="g_ganchor" value="${mset().gradeAnchor || ymd(gradeDue())}"></label></div>`
    }
    <div class="field"><span>Days the IYT room is closed (no pull-outs)</span><div id="g_cl"></div>
      <div class="row"><input type="date" id="g_cs"><span class="muted">to</span><input type="date" id="g_ce"><input id="g_cn" placeholder="label (ex: Winter break)" style="flex:1"><button class="btn" id="g_cadd">Add</button></div></div>
    <button class="linkbtn sm" id="g_auto" style="align-self:flex-start">Set weekly to 5 × daily</button>
    <label class="field"><span>What counts toward the goals</span><select id="g_c"><option value="attempts" ${st.countMode === 'attempts' ? 'selected' : ''}>Every pull-out (came in or not)</option><option value="reached" ${st.countMode === 'reached' ? 'selected' : ''}>Only when they came in</option></select></label>
    <label class="field"><span>A student is up to date (not due) after</span><select id="g_done"><option value="reached" ${st.doneMode === 'reached' ? 'selected' : ''}>they come in</option><option value="any" ${st.doneMode === 'any' ? 'selected' : ''}>I try to pull them out at all</option></select></label>
    <p class="muted sm" style="margin:0">Weekends don't break your streak.</p>
  </div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  let cl = clone(st.closures || []);
  const drawCl = () => {
    $('#g_cl').innerHTML =
      cl
        .sort((a, b) => a.start.localeCompare(b.start))
        .map(
          (c, i) =>
            `<div class="row" style="gap:6px"><span>${fmtDateShort(parseD(c.start))}${c.end !== c.start ? ' – ' + fmtDateShort(parseD(c.end)) : ''}${c.label ? ' · ' + esc(c.label) : ''}</span><button class="linkbtn sm" data-clrm="${i}">remove</button></div>`,
        )
        .join('') || '<span class="muted sm">none</span>';
  };
  drawCl();
  $('#g_cl').onclick = (e) => {
    const b = e.target.closest('[data-clrm]');
    if (b) {
      cl.splice(+b.dataset.clrm, 1);
      drawCl();
    }
  };
  $('#g_cadd').onclick = () => {
    const a = $('#g_cs').value,
      b2 = $('#g_ce').value || a;
    if (!a) return toast('Pick a start date');
    cl.push({ start: a <= b2 ? a : b2, end: a <= b2 ? b2 : a, label: $('#g_cn').value.trim() });
    $('#g_cs').value = $('#g_ce').value = $('#g_cn').value = '';
    drawCl();
  };
  $('#g_auto').onclick = () => {
    $('#g_w').value = (+$('#g_d').value || 0) * 5;
  };
  $('#modal [data-save]').onclick = async () => {
    const gd = Math.max(0, +$('#g_d').value || 0),
      gw = Math.max(0, +$('#g_w').value || 0);
    await api('PUT', 'mentor-settings', {
      goalCustom: st.goalCustom || gd !== +st.dailyGoal || gw !== +st.weeklyGoal,
      dailyGoal: gd,
      weeklyGoal: gw,
      countMode: $('#g_c').value,
      doneMode: $('#g_done').value,
      everyDays: Math.max(1, +$('#g_every').value || 14),
      gradeEvery: $('#g_gevery') ? Math.max(1, +$('#g_gevery').value || 14) : st.gradeEvery,
      gradeAnchor: $('#g_ganchor') ? $('#g_ganchor').value || '' : st.gradeAnchor,
      closures: cl,
    });
    closeModal();
    await reload();
    toast('Goals saved');
  };
}
function exportWeekCSV(ws, we) {
  const rows = [['Date', 'Time', 'Student', 'Grade', 'School', 'Mentor', 'Result']];
  for (const c of callsIn(ws, we).sort((a, b) => a.at.localeCompare(b.at))) {
    const s = stuById(c.student_id) || {};
    rows.push([
      c.at.slice(0, 10),
      c.at.slice(11, 16),
      s.name || '',
      s.grade || '',
      s.school || '',
      s.mentor || '',
      outL(c) || '',
    ]);
  }
  rows.push([]);
  const active = M().students.filter((s) => s.active !== false),
    wc = callsIn(ws, we);
  rows.push(['Still due this week']);
  for (const s of active.filter(
    (s) =>
      !upToDate(
        s,
        we,
        wc.filter((c) => c.student_id === s.id),
      ),
  ))
    rows.push(['', '', s.name, s.grade, s.school, s.mentor, nextDue(s) ? 'due ' + ymd(nextDue(s)) : 'never came in']);
  const gd = gradeDue(we < startOfDay(new Date()) ? ws : new Date());
  rows.push([]);
  rows.push([`Grade check-ins due ${ymd(gd)}`]);
  downloadText(`checkins-week-of-${ymd(ws)}.csv`, rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
}
