/*
 * admin/rosters.js
 * Rosters: deleting students, shared rosters, adding to the planner roster, switching people, first sign-in.
 */
'use strict';

/* ---------- admin/IT deletes a mentor's students: off the team Sheet (their calendar deletes them on its next sync) and off their planner roster ---------- */
async function delTeamStudents(list) {
  if (!syncOn()) {
    toast('Sign in first so this can reach the team.');
    return false;
  }
  const who = [...new Set(list.map((s) => s.mentor))].join(', ');
  if (
    !confirm(
      `Delete ${list.length === 1 ? list[0].name : list.length + ' students'} (${who}'s)?\n\nThey're deleted from ${who}'s calendar with all their pull-outs, and taken off the roster in the planner Sheet. This can't be undone.`,
    )
  )
    return false;
  let ok = 0;
  const bad = [];
  for (const s of list) {
    try {
      const r = await syncCall({ action: 'admin-student-del', mentor: s.mentor, student: s.name });
      if (r.error) throw new Error(r.error);
      ok++;
    } catch (e) {
      if (/Unknown action/.test(e.message)) {
        toast('The team script needs updating first (v39).');
        return false;
      }
      bad.push(`${s.name}: ${e.message}`);
    }
    try {
      await syncCall({ action: 'planner-roster-remove', mentor: s.mentor, student: s.name });
    } catch {
      /* not on the planner roster */
    }
  }
  if (typeof reseedTeam === 'function') {
    try {
      await reseedTeam();
    } catch {
      /* shows on the next refresh */
    }
  }
  toast(
    ok
      ? `Deleted ${ok} student${ok === 1 ? '' : 's'}. ${who}'s calendar drops ${ok === 1 ? 'them' : 'them'} on its next sync.${bad.length ? ' Not deleted: ' + bad.join('; ') : ''}`
      : 'Nothing deleted. ' + bad.join('; '),
    { duration: 10000 },
  );
  return ok > 0;
}

/* ---------- shared rosters: which mentors also see which other mentors' students ("My students + Angel's") ---------- */
async function openShare() {
  if (!syncOn()) return toast('Sign in first so this can reach the team.');
  let tabs = [],
    share = {};
  try {
    [tabs, share] = await Promise.all([
      syncCall({ action: 'planner-tab-list' }).then((r) => r.tabs || []),
      syncCall({ action: 'roster-share-get' }).then((r) => r.share || {}),
    ]);
  } catch (e) {
    return toast(/Unknown action/.test(e.message) ? 'The team script needs updating first (v45).' : e.message);
  }
  const names = [...new Set(tabs.map((t) => t.name))];
  if (names.length < 2) return toast('Need at least two mentors with planner tabs.');
  // a grid: one row per mentor, one column per roster they can also see, so the boxes line up
  const row = (n) => {
    const mine = (share[n.toLowerCase()] || []).map((x) => x.toLowerCase());
    return `<tr data-sn="${esc(n)}"><th style="text-align:left;white-space:nowrap;padding:4px 10px 4px 0">${esc(n)}</th>${names.map((o) => (o === n ? '<td class="sh-self">–</td>' : `<td><input type="checkbox" data-so="${esc(o)}" title="${esc(n)} sees ${esc(o)}'s students" ${mine.includes(o.toLowerCase()) ? 'checked' : ''}></td>`)).join('')}</tr>`;
  };
  openModal(
    `<div class="m-head"><h2>Shared rosters</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body"><div class="muted sm">Check a box to let the mentor on the left also see that mentor's students.</div>
    <div style="overflow:auto;margin-top:8px"><table class="sh-grid"><thead><tr><th style="text-align:left;font-weight:normal" class="muted sm">Mentor ↓ also sees →</th>${names.map((o) => `<th>${esc(o)}</th>`).join('')}</tr></thead><tbody>${names.map(row).join('')}</tbody></table></div><div id="sh_msg" class="sm"></div></div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" id="sh_save">Save</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#sh_save').onclick = async () => {
    const b = $('#sh_save');
    b.disabled = true;
    $('#sh_msg').textContent = 'Saving...';
    try {
      for (const tr of $$('#modal [data-sn]')) {
        const n = tr.dataset.sn,
          sees = $$('[data-so]', tr)
            .filter((c) => c.checked)
            .map((c) => c.dataset.so);
        const was = (share[n.toLowerCase()] || [])
          .map((x) => x.toLowerCase())
          .sort()
          .join('|');
        if (
          sees
            .map((x) => x.toLowerCase())
            .sort()
            .join('|') === was
        )
          continue;
        const r = await syncCall({ action: 'roster-share-set', name: n, sees });
        if (r.error) throw new Error(r.error);
      }
      closeModal();
      toast('Saved. Their calendars pick it up within a minute or two.');
    } catch (e) {
      b.disabled = false;
      $('#sh_msg').innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`;
    }
  };
}

/* ---------- admin adds a student to a mentor's roster on their planner tab (the planner Sheet stays the one list) ---------- */
async function openSheetAdd() {
  if (!syncOn()) return toast('Sign in first so this can reach the planner Sheet.');
  let tabs = [];
  try {
    tabs = (await syncCall({ action: 'planner-tab-list' })).tabs || [];
  } catch (e) {
    return toast(/Unknown action/.test(e.message) ? 'The team script needs updating first (v36).' : e.message);
  }
  if (!tabs.length) return toast('No mentor tabs found in the planner Sheet.');
  const pick = (S.mmentor && tabs.find((t) => t.name.toLowerCase() === String(S.mmentor).toLowerCase())) || null;
  const F = [
    ['first', 'First name'],
    ['last', 'Last name'],
    ['grade', 'Grade'],
    ['id', 'Student ID'],
    ['period', 'Period'],
    ['subject', 'Subject'],
    ['room', 'Room'],
    ['teacher', 'Teacher'],
    ['notes', 'Notes'],
  ];
  openModal(`<div class="m-head"><h2>Roster in the planner Sheet</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <label class="field"><span>Mentor</span><select id="sa_tab">${tabs.map((t) => `<option value="${esc(t.tab)}" ${pick && pick.tab === t.tab ? 'selected' : ''}>${esc(t.name)} (${esc(t.site)})</option>`).join('')}</select></label>
    <div class="row" style="gap:8px;flex-wrap:wrap">${F.map(([k, l]) => `<label class="field" style="flex:${k === 'notes' ? '1 1 100%' : k === 'first' || k === 'last' || k === 'teacher' ? '1 1 45%' : '1 1 20%'}"><span>${l}${k === 'first' || k === 'last' ? '' : ' <span class="muted">(optional)</span>'}</span><input id="sa_${k}" autocomplete="off"></label>`).join('')}</div>
    <div class="muted sm">Goes on the bottom of their roster in the planner Sheet, then shows up on their calendar.</div>
    <div id="sa_msg" class="sm"></div>
    <h4 style="margin:10px 0 4px">On their roster now</h4>
    <div id="sa_list" class="sm muted">Loading...</div>
  </div>
  <div class="m-foot"><button class="btn" data-x>Close</button><button class="btn" id="sa_more">Add + another</button><button class="btn primary" id="sa_go">Add</button></div>`);
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#sa_first').focus();
  const go = async (more) => {
    const s = Object.fromEntries(F.map(([k]) => [k, $('#sa_' + k).value.trim()]));
    if (!s.first || !s.last) {
      $('#sa_msg').innerHTML = '<span style="color:var(--red)">Type their first and last name.</span>';
      return $(s.first ? '#sa_last' : '#sa_first').focus();
    }
    const tab = $('#sa_tab').value,
      btns = [$('#sa_go'), $('#sa_more')];
    btns.forEach((b) => {
      b.disabled = true;
    });
    $('#sa_msg').textContent = 'Adding...';
    try {
      const r = await syncCall({ action: 'planner-roster-add', tab, students: [s] });
      if (r.error) throw new Error(r.error);
      const who = s.first + ' ' + s.last;
      if (r.skipped && r.skipped.length) {
        $('#sa_msg').innerHTML =
          `<span style="color:var(--red)">${esc(who)} is already on ${esc(r.mentor)}'s roster.</span>`;
        return;
      }
      toast(`Added ${who} to ${r.mentor}'s roster (row ${r.row} of "${r.tab}").`, { duration: 8000 });
      loadList();
      if (!more) return closeModal();
      F.forEach(([k]) => {
        if (k !== 'teacher' && k !== 'period' && k !== 'subject' && k !== 'room') $('#sa_' + k).value = '';
      });
      $('#sa_msg').textContent = `Added ${who}. Next one:`;
      $('#sa_first').focus();
    } catch (e) {
      $('#sa_msg').innerHTML =
        `<span style="color:var(--red)">${esc(/Unknown action/.test(e.message) ? 'The team script needs updating first (v36).' : e.message)}</span>`;
    } finally {
      btns.forEach((b) => {
        if (b) b.disabled = false;
      });
    }
  };
  // what's on the picked mentor's roster in the Sheet right now, with a remove button on each
  const loadList = async () => {
    const box = $('#sa_list');
    if (!box) return;
    const t = tabs.find((x) => x.tab === $('#sa_tab').value);
    if (!t) return;
    box.textContent = 'Loading...';
    try {
      const j = await syncCall({ action: 'planner-live', name: t.name });
      const mine = (j.tabs || []).filter(
        (x) => x.name.toLowerCase() === t.name.toLowerCase() && (!x.site || !t.site || x.site === t.site),
      );
      const list = mine.length ? liveCheckins(mine, []).newStu : [];
      if ($('#sa_tab').value !== t.tab) return; // they picked someone else while this loaded
      box.innerHTML = list.length
        ? list
            .map(
              (s) =>
                `<div class="row" style="justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid var(--s0)"><span style="color:var(--text)">${esc(s.name)}${s.grade ? ` <span class="muted">· ${esc(s.grade)}th</span>` : ''}</span><button class="linkbtn sm" style="color:var(--red)" data-sarm="${esc(s.name)}">Remove</button></div>`,
            )
            .join('')
        : 'Nobody yet.';
      $$('#sa_list [data-sarm]').forEach((b) => {
        b.onclick = async () => {
          const nm = b.dataset.sarm;
          if (
            !confirm(
              `Take ${nm} off ${t.name}'s roster in the planner Sheet?\n\nThe students under them move up. They're also deleted from ${t.name}'s calendar, with their past pull-outs. This can't be undone.`,
            )
          )
            return;
          b.disabled = true;
          b.textContent = 'Removing...';
          try {
            const r = await syncCall({ action: 'planner-roster-remove', mentor: t.name, student: nm });
            if (r.error) throw new Error(r.error);
            toast(`Took ${r.name} off ${r.mentor}'s roster.`);
            loadList();
          } catch (e) {
            b.disabled = false;
            b.textContent = 'Remove';
            toast(/Unknown action/.test(e.message) ? 'The team script needs updating first (v37).' : e.message, {
              duration: 9000,
            });
          }
        };
      });
    } catch (e) {
      box.textContent = "Couldn't read their roster: " + e.message;
    }
  };
  $('#sa_tab').onchange = loadList;
  loadList();
  $('#sa_go').onclick = () => go(false);
  $('#sa_more').onclick = () => go(true);
  $('#sa_first').closest('.m-body').onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.matches('input')) {
      e.preventDefault();
      go(false);
    }
  };
}

/* ---------- a different mentor signs in on this computer: put the last person's calendar aside, give the new one their own ---------- */
const OWNER_KEY = () => 'yes.owner.' + LS_KEY;
const PERSON_KEYS = () => [HELP_KEY(), HELP_KEY() + '.all', 'yes.plannerAsked.' + LS_KEY, 'yes.awayToast.' + LS_KEY];
// whose data is on this computer: remembered from now on; before this update, the name the planner was offered to
function dataOwner() {
  return store.get(OWNER_KEY()) || (Mall().students.length ? store.get('yes.plannerAsked.' + LS_KEY) : '') || '';
}
// opened while signed in as someone other than whose data is here (switched people before this update): fix it now
async function checkOwner() {
  const L = loginInfo();
  if (!L || loginMode() !== 'mentor' || L.offline) return;
  const o = dataOwner();
  if (!o) {
    store.set(OWNER_KEY(), L.name);
    TAB_OWNER = L.name;
    return;
  }
  if (o.trim().toLowerCase() !== String(L.name).trim().toLowerCase()) {
    switchPerson(L.name, '');
    await reload();
    renderWho();
    toast(`Showing ${L.name}'s calendar.`, { duration: 9000 });
  }
}
function switchPerson(name, prevName) {
  const k = (x) =>
    String(x || '')
      .trim()
      .toLowerCase();
  let cur = dataOwner() || prevName || '';
  if (!cur && Mall().students.length) cur = 'previous'; // someone's data is here but we don't know whose
  store.set(OWNER_KEY(), name);
  TAB_OWNER = name;
  if (!cur || k(cur) === k(name)) return false;
  // park the last person's calendar (and their settings) so it comes back when they sign in again
  const keep = { db: DB, keys: {} };
  for (const key of PERSON_KEYS()) {
    keep.keys[key] = store.get(key) || '';
    store.set(key, '');
  }
  try {
    localStorage.setItem(LS_KEY + '@' + k(cur), JSON.stringify(keep));
  } catch {
    /* full: their data is still on the team Sheet */
  }
  let mine = null;
  try {
    mine = JSON.parse(localStorage.getItem(LS_KEY + '@' + k(name)) || 'null');
  } catch {
    mine = null;
  }
  DB = mine && mine.db ? mine.db : addSchoolCalendar(freshDB());
  if (mine && mine.keys) for (const [key, v] of Object.entries(mine.keys)) store.set(key, v);
  try {
    localStorage.removeItem(LS_KEY + '@' + k(name));
  } catch {
    /* ignore */
  }
  saveDB();
  _mOwn = { key: null, val: null };
  if (typeof SY !== 'undefined' && SY.seen) SY.seen.clear();
  return true;
}

/* ---------- first sign-in: load this mentor's planner from the team Sheet (only their own, after signing in) ---------- */
async function offerPlanner() {
  const L = loginInfo(),
    mode = loginMode();
  if (!L || mode !== 'mentor' || L.offline || !syncOn() || Mall().students.some((s) => !s.src)) return;
  const askedKey = 'yes.plannerAsked.' + LS_KEY;
  if (store.get(askedKey) === L.name) return;
  let P = null;
  try {
    P = (await syncCall({ action: 'planner-get' })).planner;
  } catch {
    return;
  }
  if (!P || !(P.roster || []).length) return;
  if (Mall().students.some((s) => !s.src)) {
    store.set(askedKey, L.name);
    return;
  } // the sync already brought their students back
  if (!$('#modalWrap').hidden) return; // don't cover something they're doing; we'll ask next time
  store.set(askedKey, L.name);
  const came = P.checkins.filter((c) => c.outcome === 'reached').length;
  openModal(`<div class="m-head"><h2>Load your students?</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body"><p style="margin:0">${P.owner ? `You work with <b>${esc(P.owner)}'s</b> students. Load her planner: <b>${P.roster.length} students</b> and <b>${P.checkins.length} pull-outs</b>? They stay ${esc(P.owner)}'s students; you can switch between <b>Only my students</b> and <b>My students + ${esc(P.owner)}'s</b> on the Mentoring tab.` : `Your planner is ready: <b>${P.roster.length} students</b> and <b>${P.checkins.length} pull-outs</b> (${came} came in, ${P.checkins.length - came} didn't). Load them into your calendar?`}</p>
  <p class="muted sm">You can import again later. It won't make doubles.</p></div>
  <div class="m-foot"><button class="btn" data-x>Not now</button><button class="btn primary" id="kp_go">Load my students</button></div>`);
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#kp_go').onclick = async () => {
    $('#kp_go').disabled = true;
    if (P.help) setHelp(P.help);
    if (Mall().students.some((s) => !s.src)) {
      closeModal();
      toast('Your students are already loaded.');
      return;
    }
    const r1 = await api('POST', 'students-import', {
      rows: P.roster.map((s) => ({ ...s, mentor: P.owner || L.name })),
    });
    const names = new Set(P.roster.map((s) => s.name.toLowerCase()));
    const rows = P.checkins
      .filter((c) => P.keepUnknown || names.has(c.name.toLowerCase()))
      .map((c) => ({ name: c.name, at: `${c.date}T${c.time}`, outcome: c.outcome }));
    const r2 = await api('POST', 'calls-import', { createMissing: !!P.keepUnknown, mentor: P.owner || L.name, rows });
    closeModal();
    _mOwn = { key: null, val: null };
    await reload();
    setView('mentor');
    toast(`Loaded ${r1.imported} students and ${r2.imported} pull-outs.`, { duration: 8000 });
  };
}

/* ---------- the admin reset a mentor's passcode (or signed them out): back to the sign-in screen ---------- */
// IT signed this admin computer out (IT tools → Admin): back to the sign-in screen
function adminKicked() {
  if (!['admin', 'admintest', 'director'].includes(loginMode()) || SY.kicked) return;
  SY.kicked = true;
  syncSave({ ...syncCfg(), code: '', be: '' });
  setSessCode('');
  setTimeout(() => {
    SY.kicked = false;
    closeModal();
    showLogin('I.T. signed this computer out. Sign in again with the admin code.');
  }, 50);
}
function kickedOut(oldCode) {
  if (loginMode() !== 'mentor' || SY.kicked) return;
  SY.kicked = true;
  const c = syncCfg();
  syncSave({ ...c, token: '' });
  setSessCode('', 'token');
  setTimeout(() => {
    SY.kicked = false;
    closeModal();
    showLogin(
      oldCode
        ? 'Sign-in changed: each mentor now has their own passcode. Ask your admin for yours.'
        : 'You were signed out. Your passcode may have been reset; ask your admin for the new one.',
    );
  }, 50);
}
