/*
 * admin/logins.js
 * Logins: schools, mentors, passcodes, adding a mentor.
 */
'use strict';

/* ---------- admin: make, reset and remove mentor passcodes ---------- */
/* ---------- adding a mentor: find their planner Sheet tab and bring in their students and check-ins ---------- */
function loginSchools() {
  const v = Object.keys((typeof SY !== 'undefined' && SY.schoolNames) || {});
  return v.length ? v : ['Davis', 'Johansen'];
}
function importMsg(name, site, r) {
  if (!r) return '';
  if (r.error) return `Couldn't import ${name}'s planner tab: ${r.error}`;
  if (!r.found) return `No "${name} - ${site}" planner tab yet. Their students will show up once it's added.`;
  return `Imported from "${r.tab}": ${r.students} student${r.students === 1 ? '' : 's'} and ${r.calls} pull-out${r.calls === 1 ? '' : 's'}.${r.skipped ? ` ${r.skipped} pull-out${r.skipped === 1 ? '' : 's'} with names not on their list were left out.` : ''}`;
}
async function importMentorTab(name, site) {
  try {
    const f = await syncCall({ action: 'planner-find', name, site });
    if (!f || !f.found) return { found: false, site };
    const j = await syncCall({ action: 'planner-live', name: f.name });
    const tabs = (j.tabs || []).filter((t) => !t.site || t.site === f.site);
    if (!tabs.length) return { found: false, site };
    const { now, newStu } = liveCheckins(tabs, []);
    const onList = new Set(newStu.map((s) => plNorm(s.name)));
    const students = newStu.map((s) => ({
      name: s.name,
      mentor: f.name,
      grade: s.grade || '',
      idnum: '',
      period: s.period || '',
      classes: s.classes || '',
      room: s.room || '',
      teacher: s.teacher || '',
      active: true,
    }));
    const all = Object.values(now),
      calls = all
        .filter((v) => onList.has(plNorm(v.name)))
        .map((v) => ({
          student: v.name,
          date: v.date,
          time: perTime(v.period, f.site || (f.name && siteOf(f.name))),
          result: v.outcome === 'reached' ? 'Came in' : "Didn't come in",
        }));
    if (students.length || calls.length) await syncCall({ action: 'push', name: f.name, merge: true, students, calls }); // adds to what's there, never wipes
    if (typeof syncNow === 'function') syncNow(true);
    return {
      found: true,
      site: f.site,
      tab: f.tab,
      students: students.length,
      calls: calls.length,
      skipped: all.length - calls.length,
    };
  } catch (e) {
    return { error: e.message, site };
  }
}
/* ---------- Logins: schools first; click a school to see its mentors and make or manage their passcodes ---------- */
const LOGIN_OPEN = new Set();
// the school picked when a passcode was made (for mentors whose planner tab doesn't exist yet)
const loginSiteMap = () => {
  try {
    return JSON.parse(store.get('yes.loginSite.' + LS_KEY) || '{}') || {};
  } catch {
    return {};
  }
};
const loginSiteSet = (n, site) => {
  const m = loginSiteMap();
  if (site) m[String(n).trim().toLowerCase()] = site;
  else delete m[String(n).trim().toLowerCase()];
  store.set('yes.loginSite.' + LS_KEY, JSON.stringify(m));
};
/* Logins opens right away from the last list it got, then quietly checks for changes and redraws if anything is new.
   The list is also fetched a few seconds after the page opens, so even the first click is instant. */
let LOGIN_CACHE = null;
async function loginData() {
  const [u, l] = await Promise.all([
    syncCall({ action: 'user-list' }),
    syncCall({ action: 'school-list' }).catch(() => null),
  ]);
  LOGIN_CACHE = { u, l };
  return LOGIN_CACHE;
}
async function refreshLogins() {
  const old = JSON.stringify(LOGIN_CACHE);
  try {
    await loginData();
  } catch {
    return;
  }
  const open = !$('#modalWrap').hidden && ($('#modal h2') || {}).textContent === 'Logins';
  const busy = [...document.querySelectorAll('#modal input')].some((i) => i.value || i === document.activeElement);
  if (open && !busy && JSON.stringify(LOGIN_CACHE) !== old) openLogins(null, LOGIN_CACHE);
}
async function openLogins(made, cached) {
  if (!syncOn()) return toast('Sign in with the admin code first.');
  let users = [],
    sch = null,
    data = cached;
  if (!data && !made && LOGIN_CACHE) {
    data = LOGIN_CACHE;
    setTimeout(refreshLogins, 0);
  }
  if (!data) {
    try {
      data = await loginData();
    } catch (e) {
      return toast(e.message);
    }
  }
  users = data.u.users || [];
  sch = data.l && data.l.ok ? data.l : null;
  if (sch && typeof SY !== 'undefined') SY.schoolNames = sch.schools || SY.schoolNames;
  const schools = sch ? sch.schools : Object.fromEntries(loginSchools().map((x) => [x, x])),
    tabs = sch ? sch.mentors || {} : {};
  const lc = (x) =>
      String(x || '')
        .trim()
        .toLowerCase(),
    userOf = (n) => users.find((u) => lc(u.name) === lc(n));
  const siteFor = (n) =>
    Object.keys(tabs).find((k) =>
      (tabs[k] || []).some((t) => lc(t) === lc(n) || lc(t).split(/\s+/)[0] === lc(n).split(/\s+/)[0]),
    ) ||
    (typeof siteOf === 'function' ? siteOf(n) : '') ||
    loginSiteMap()[lc(n)] ||
    '';
  const sites = Object.keys(schools);
  const mentorsAt = (site) => {
    const names = [...(tabs[site] || [])];
    users.forEach((u) => {
      if (siteFor(u.name) === site && !names.some((n) => lc(n) === lc(u.name))) names.push(u.name);
    });
    return names.sort((a, b) => a.localeCompare(b));
  };
  const others = users.filter((u) => !sites.includes(siteFor(u.name))).map((u) => u.name);
  if (made) {
    const st = (made.imported && made.imported.site) || siteFor(made.name);
    if (st) LOGIN_OPEN.add(st);
  }
  const mentorRow = (n, site) => {
    const u = userOf(n);
    return `<div class="lg-m" data-n="${esc(n)}" data-site="${esc(site || '')}"><div><b>${esc(n)}</b> <span class="muted sm">${u ? `${u.own ? `made own password ${esc(syncWhen(u.made))}` : `passcode made ${esc(syncWhen(u.made))} (they make a password when they sign in)`} · ${u.devices ? `signed in on ${u.devices} device${u.devices > 1 ? 's' : ''}` : 'not signed in yet'}` : 'no passcode yet'}</span></div>
      <span class="lg-acts">${
        u
          ? `${site ? '<button class="btn sm" data-a="imp" title="Bring in their students and pull-outs from their planner tab again">Import from planner</button>' : ''}<button class="btn sm" data-a="reset" title="Make a new passcode. The old one stops working.">Reset passcode</button><button class="btn sm" data-a="out" title="Sign them out on every computer">Sign out</button><button class="btn sm" data-a="del">Remove</button>`
          : `<button class="btn sm primary" data-a="make">Make passcode</button>`
      }</span></div>`;
  };
  const schoolBlock = (site) => {
    const ms = mentorsAt(site),
      withPc = ms.filter((n) => userOf(n)).length,
      open = LOGIN_OPEN.has(site);
    return `<div class="lg-sch ${open ? 'open' : ''}" data-site="${esc(site)}">
      <div class="lg-head"><button class="lg-name" data-a="toggle"><span class="lg-car">${open ? '▾' : '▸'}</span> <b>${esc(site)}</b> <span class="muted sm">${esc(schools[site] || '')} · ${ms.length} mentor${ms.length === 1 ? '' : 's'} · ${withPc} with passcode${withPc === 1 ? '' : 's'}</span></button>
        <button class="btn sm" data-a="schdel" title="Stop using this school (nothing is deleted)">Remove school</button></div>
      ${
        open
          ? `<div class="lg-body">${ms.map((n) => mentorRow(n, site)).join('') || '<div class="muted sm">No mentor tabs for this school yet.</div>'}
        <div class="row" style="gap:8px;margin-top:6px"><input class="lg-new" placeholder="Someone else at ${esc(site)}" style="flex:1"><button class="btn sm" data-a="makenew">Make passcode</button></div></div>`
          : ''
      }
    </div>`;
  };
  openModal(
    `<div class="m-head"><h2>Logins</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    ${
      made
        ? `<div class="pc-card">${
            made.passcode
              ? `<div class="muted sm">${made.reset ? 'New passcode' : 'Passcode'} for <b>${esc(made.name)}</b></div><div class="pc-code" id="pc_code">${esc(made.passcode)}</div>
      <div class="row" style="justify-content:center;gap:8px"><button class="btn" id="pc_copy">Copy</button></div>`
              : `<div class="muted sm">Planner tab for <b>${esc(made.name)}</b></div>`
          }
      ${made.imported ? `<div class="sm" style="margin:4px 0">${esc(importMsg(made.name, made.imported.site, made.imported))}</div>` : ''}
      ${made.imported && !made.imported.found && !made.imported.error && made.imported.site && (tabs[made.imported.site] || []).length ? `<div class="row" style="gap:6px;margin:4px 0 8px;justify-content:center;flex-wrap:wrap"><span class="sm">Copy</span><select id="pt_from">${(tabs[made.imported.site] || []).map((n) => `<option value="${esc(n + ' - ' + made.imported.site)}">${esc(n)}'s tab</option>`).join('')}</select><button class="btn sm primary" id="pt_make">Make their planner tab</button></div>` : ''}${made.passcode ? `<div class="muted sm">Give this to ${esc(made.name)} for their first sign-in. They'll make their own password after.${made.reset ? ` Their old password no longer works.` : ''}</div>` : ''}</div>`
        : ''
    }
    <h4 style="margin:0">Schools</h4>
    <div class="muted sm">Click a school to see its mentors.</div>
    <div class="lg-list">${sites.map(schoolBlock).join('')}</div>
    ${sch && (sch.found || []).length ? `<div class="sm" style="margin-top:6px"><b>Found in the planner Sheet:</b></div>${sch.found.map((f) => `<div class="lg-found row" style="justify-content:space-between;gap:8px" data-found="${esc(f.site)}"><span><b>${esc(f.site)}</b> <span class="muted sm">${f.mentors.map(esc).join(', ')}</span></span><button class="btn sm primary" data-a="schadd">Add school</button></div>`).join('')}` : ''}
    <div class="row" style="gap:8px"><input id="sch_site" placeholder="School name" style="flex:1"><input id="sch_full" placeholder="Full name (optional)" style="flex:1"><button class="btn" id="sch_go">Add school</button></div>
    <div class="muted sm">Add a school to find its mentors.</div>
    <h4 style="margin:10px 0 0">Other mentors</h4>
    <div class="lg-list">${others.map((n) => mentorRow(n, '')).join('') || '<div class="muted sm">None</div>'}</div>
    <div class="row" style="gap:8px"><input id="un_name" placeholder="Mentor not at a school yet" style="flex:1"><button class="btn" id="un_go">Make passcode</button></div>
    <div id="un_msg" class="muted sm"></div>
  </div>
  <div class="m-foot"><button class="btn" data-x>Done</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#pt_make') &&
    ($('#pt_make').onclick = async () => {
      const b = $('#pt_make'),
        from = $('#pt_from').value,
        site = made.imported.site;
      b.disabled = true;
      b.textContent = 'Checking...';
      try {
        const p = await syncCall({ action: 'planner-tab-make', name: made.name, site, from, dry: true });
        if (p.error) throw new Error(p.error);
        if (!p.found) throw new Error(`Couldn't find the roster or calendar on "${p.from}".`);
        if (
          !confirm(
            `Make "${p.tab}" by copying "${p.from}"?\n\nIn the copy, its ${p.rosterRows} roster student${p.rosterRows === 1 ? '' : 's'} and ${p.marks} name${p.marks === 1 ? '' : 's'} on the calendar are cleared. Dates, headers and school days stay.`,
          )
        ) {
          b.disabled = false;
          b.textContent = 'Make their planner tab';
          return;
        }
        b.textContent = 'Making it...';
        const r = await syncCall({ action: 'planner-tab-make', name: made.name, site, from });
        if (r.error) throw new Error(r.error);
        toast(`Made "${r.tab}" in the planner Sheet.`);
        LOGIN_CACHE = null;
        openLogins({ ...made, imported: await importMentorTab(made.name, site) });
      } catch (e) {
        b.disabled = false;
        b.textContent = 'Make their planner tab';
        toast(
          /Unknown action|Only the admin/.test(e.message) ? 'The team script needs updating first (v35).' : e.message,
        );
      }
    });
  $('#pc_copy') &&
    ($('#pc_copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(made.passcode);
        toast('Copied');
      } catch {
        const r = document.createRange();
        r.selectNodeContents($('#pc_code'));
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        toast('Selected. Press Ctrl+C to copy.');
      }
    });
  const say = (t, bad) => {
    $('#un_msg').innerHTML = bad ? `<span style="color:var(--red)">${esc(t)}</span>` : esc(t);
  };
  const run = async (body, after) => {
    try {
      const r = await syncCall(body);
      if (r && r.error) throw new Error(r.error);
      await after(r);
    } catch (e) {
      say(e.message, true);
    }
  };
  const makeFor = (name, site) => {
    name = String(name || '').trim();
    if (!name) return say("Type the mentor's name.", true);
    const u = userOf(name);
    if (u && !confirm(`${u.name} already has a passcode. Make a new one? Their old one stops working.`)) return;
    run({ action: 'user-new', name }, async (r) => {
      loginSiteSet(name, site);
      if (site) {
        say(`Looking for the "${name} - ${site}" tab...`);
        r.imported = await importMentorTab(name, site);
      }
      openLogins(r);
    });
  };
  const saveSchool = async (site, full, remove) => {
    try {
      const r = await syncCall({ action: 'school-save', site, full, remove });
      if (r.error) throw new Error(r.error);
      if (typeof SY !== 'undefined') SY.schoolNames = r.schools;
      const key = Object.keys(r.schools).find((k) => lc(k) === lc(site)) || site,
        n = (r.mentors || {})[key] || [];
      if (!remove) LOGIN_OPEN.add(key);
      else LOGIN_OPEN.delete(key);
      toast(
        remove
          ? `${site} removed`
          : `${key} added${n.length ? `: found ${n.join(', ')}` : ' (no mentor tabs for it yet)'}`,
        { duration: 8000 },
      );
      if (typeof syncNow === 'function') syncNow(true);
      LOGIN_CACHE = null;
      openLogins();
    } catch (e) {
      say(/Unknown action/.test(e.message) ? 'Adding schools needs the newest team script.' : e.message, true);
    }
  };
  $('#modal .m-body').onclick = async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a,
      row = b.closest('[data-n]'),
      box = b.closest('[data-site]'),
      n = row ? row.dataset.n : '',
      site = row || box ? (row || box).dataset.site : '';
    if (a === 'toggle') {
      const st = b.closest('.lg-sch').dataset.site;
      LOGIN_OPEN.has(st) ? LOGIN_OPEN.delete(st) : LOGIN_OPEN.add(st);
      return openLogins();
    }
    if (a === 'make') return makeFor(n, site);
    if (a === 'makenew')
      return makeFor(b.closest('.lg-sch').querySelector('.lg-new').value, b.closest('.lg-sch').dataset.site);
    if (a === 'reset') {
      if (
        confirm(
          `Reset ${n}'s passcode? Their old one stops working and they'll be signed out until they enter the new one.`,
        )
      )
        run({ action: 'user-new', name: n }, (r) => openLogins({ ...r, reset: true }));
      return;
    }
    if (a === 'out')
      return run({ action: 'user-signout', name: n }, () => {
        toast(`${n} is signed out everywhere. Their passcode still works.`);
        LOGIN_CACHE = null;
        openLogins();
      });
    if (a === 'del') {
      if (
        confirm(
          `Remove ${n}'s login? They won't be able to sign in until you make a new passcode. Their data stays saved.`,
        )
      )
        run({ action: 'user-del', name: n }, () => {
          LOGIN_CACHE = null;
          openLogins();
        });
      return;
    }
    if (a === 'imp') {
      b.disabled = true;
      b.textContent = 'Importing...';
      const res = await importMentorTab(n, site);
      b.disabled = false;
      b.textContent = 'Import from planner';
      if (res && !res.found && !res.error && res.site) return openLogins({ name: n, imported: res });
      return toast(importMsg(n, site, res), { duration: 10000 });
    }
    if (a === 'schadd') return saveSchool(b.closest('[data-found]').dataset.found, '');
    if (a === 'schdel') {
      const st = b.closest('.lg-sch').dataset.site;
      if (confirm(`Stop using ${st}? Its mentors' data stays on the team Sheet, and you can add it back any time.`))
        saveSchool(st, '', true);
    }
  };
  $$('#modal .lg-new').forEach((inp) => {
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') inp.nextElementSibling.click();
    };
  });
  $('#sch_go').onclick = () => {
    const v = $('#sch_site').value.trim();
    if (!v) return $('#sch_site').focus();
    saveSchool(v, $('#sch_full').value.trim());
  };
  $('#un_go').onclick = () => makeFor($('#un_name').value, '');
  $('#un_name').onkeydown = (e) => {
    if (e.key === 'Enter') $('#un_go').click();
  };
}
