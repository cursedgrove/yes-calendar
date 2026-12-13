/*
 * sync/google-calendar.js
 * The mentor's own Google Calendar (read only) and syncNow().
 */
'use strict';

/* ---------- the mentor's own Google Calendar (read only), every 5 minutes ---------- */
const GCAL_EVERY = 5 * 60000;
async function gcalRefresh(c, force = false) {
  if (!force && Date.now() - (SY.gcalAt || 0) < GCAL_EVERY) return;
  SY.gcalAt = Date.now();
  let j;
  try {
    j = await syncCall({ action: 'gcal-get', name: c.name }, c);
  } catch (e) {
    if (/Unknown action|Only the admin/.test(e.message)) return;
    throw e;
  }
  SY.gcal = {
    calendar: j.calendar || '',
    name: j.name || '',
    shareWith: j.shareWith || '',
    error: j.error || '',
    count: (j.items || []).length,
    at: new Date(),
  };
  if (j.error) return; // not shared (any more): keep what we had
  const r = await api('POST', 'gcal-sync', { calendar: j.calendar || '', items: j.items || [] });
  if (r.changed) {
    if ($('#modalWrap').hidden && $('#popover').hidden) await reload();
    else SY.reloadLater = true;
  }
}
function gcalSettingsHTML() {
  const g = SY.gcal || {},
    me = g.shareWith || 'the IYT calendar account';
  const status = g.calendar
    ? g.error
      ? `<span style="color:var(--red)">Lost access to ${esc(g.calendar)}. Share it again below.</span>`
      : `Connected: <b>${esc(g.name || g.calendar)}</b> (${g.count} event${g.count === 1 ? '' : 's'})`
    : 'Show your Google Calendar events here.';
  return `<div class="gc-box" id="gcBox"><h3 style="margin:0 0 6px">Google Calendar</h3>
    <div class="muted sm" id="gc_status">${status}</div>
    <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap"><input id="gc_id" type="email" placeholder="Your work email" value="" style="flex:1;min-width:200px">
      <button class="btn primary" id="gc_go">${g.calendar ? 'Update' : 'Connect'}</button>${g.calendar ? '<button class="btn" id="gc_off">Disconnect</button>' : ''}</div>
    <details style="margin-top:8px"${g.calendar && !g.error ? '' : ' open'}><summary class="sm">First time? Share your calendar</summary>
      <div class="sm" style="margin:6px 0 0;line-height:1.6">
        1. Go to <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">Google Calendar settings</a> and click your name on the left.<br>
        2. Under "Share with specific people", add <b id="gc_me">${esc(me)}</b> <button id="gc_copy" type="button" style="background:none;border:0;padding:0;font:inherit;color:var(--accent,#2b4acb);text-decoration:underline;cursor:pointer">copy</button> with "See all event details".<br>
        3. Come back here and hit Connect.
      </div></details></div>`;
}
function gcalBind() {
  const c = syncCfg();
  const go = async (id) => {
    $('#gc_status').textContent = 'Checking...';
    try {
      await syncCall({ action: 'gcal-set', name: c.name, calendar: id }, c);
      await gcalRefresh(c, true);
      SY.reloadLater = false;
      await reload();
      toast(id ? 'Google Calendar connected' : 'Google Calendar disconnected');
    } catch (e) {
      $('#gc_status').innerHTML =
        `<span style="color:var(--red)">${esc(/share|access|permission|not found|can.t see/i.test(e.message) ? "Can't see that calendar yet. Did you share it (steps below)?" : e.message)}</span>`;
      const d = $('#gcBox details');
      if (d) d.open = true;
      return;
    }
    const box = $('#gcBox');
    if (box) {
      box.outerHTML = gcalSettingsHTML();
      gcalBind();
    }
  };
  // empty box while connected = keep the connected calendar
  const typed = () => $('#gc_id').value.trim() || (SY.gcal && SY.gcal.calendar) || '';
  $('#gc_go') && ($('#gc_go').onclick = () => go(typed()));
  $('#gc_off') && ($('#gc_off').onclick = () => go(''));
  $('#gc_id') &&
    ($('#gc_id').onkeydown = (e) => {
      if (e.key === 'Enter') go(typed());
    });
  $('#gc_copy') &&
    ($('#gc_copy').onclick = async () => {
      const t = $('#gc_me').textContent;
      try {
        await navigator.clipboard.writeText(t);
      } catch {
        const r = document.createRange();
        r.selectNodeContents($('#gc_me'));
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
        document.execCommand('copy');
      }
      $('#gc_copy').textContent = 'copied';
      setTimeout(() => {
        const b = $('#gc_copy');
        if (b) b.textContent = 'copy';
      }, 1500);
    });
}
async function syncNow(quiet = true) {
  if (!syncOn() || SY.busy) return;
  const c = syncCfg();
  SY.busy = true;
  try {
    if (c.role === 'boss') {
      const j = await syncCall({ action: 'pull' }, c);
      const meA = ((typeof adminName === 'function' && adminName()) || '').toLowerCase();
      const hadMe = !!meA && (j.mentors || []).some((m) => m.name.toLowerCase() === meA);
      if (meA) j.mentors = (j.mentors || []).filter((m) => m.name.toLowerCase() !== meA); // the admin's own students live here already (not as a team copy)
      checkReload(j.reloadAt);
      checkNotice(j.notice);
      let changed = false;
      const names = new Set();
      store.set(SYNC_KEY + '.last', JSON.stringify(Object.fromEntries((j.mentors || []).map((m) => [m.name, m.last]))));
      if (j.goals) setGoals(j.goals); // mentor goals the director set
      if (j.sites) {
        const was = JSON.stringify(SY.sites || {});
        SY.sites = j.sites;
        SY.schoolNames = j.schools || {};
        store.set('yes.sites.' + LS_KEY, JSON.stringify({ sites: j.sites, schools: j.schools || {} }));
        if (was !== JSON.stringify(j.sites) && IS_ADMIN && S.view === 'mentor' && $('#modalWrap').hidden)
          renderMentor();
      }
      // a student tagged for another mentor who syncs their own list belongs to that mentor's list only
      const own = new Set((j.mentors || []).map((m) => m.name.toLowerCase()));
      const byName = new Map((j.mentors || []).map((m) => [m.name.toLowerCase(), m]));
      const moved = [];
      for (const m of j.mentors || []) {
        // only hand it over if the owner's own list really has that student
        const theirs = (s) =>
          s.mentor &&
          s.mentor.toLowerCase() !== m.name.toLowerCase() &&
          own.has(s.mentor.toLowerCase()) &&
          (byName.get(s.mentor.toLowerCase())?.students || []).some((x) => x.name === s.name);
        const skip = new Map(m.students.filter(theirs).map((s) => [s.name, s.mentor.toLowerCase()]));
        for (const c of m.calls || []) if (skip.has(c.student)) moved.push([skip.get(c.student), c]);
        if (skip.size && skip.size === m.students.length) m.handedOver = true;
        m.students = m.students.filter((s) => !skip.has(s.name));
        m.calls = (m.calls || []).filter((c) => !skip.has(c.student));
      }
      for (const [owner, c] of moved) {
        // e.g. Abel pulled out one of Daisy's students: it counts on Daisy's list
        const o = byName.get(owner);
        if (!o) continue;
        if (!o.calls.some((x) => x.student === c.student && x.date === c.date && x.time === c.time)) o.calls.push(c);
      }
      for (const m of j.mentors || []) {
        if (m.handedOver && !m.students.length) {
          // everything they synced belongs on someone else's list (Abel helping Daisy, now Daisy syncs too)
          names.add(m.name);
          if (Mall().students.some((x) => x.src === m.name)) {
            await api('POST', 'team-clear', { from: m.name });
            SY.seen.delete(m.name);
            changed = true;
          }
          continue;
        }
        if ((window.YES_ADMIN?.test || window.YES_ADMIN?.baseline) && !m.students.length) continue; // keep the planner data until they have real students
        names.add(m.name);
        const sig = JSON.stringify([m.students, m.calls]);
        if (SY.seen.get(m.name) === sig) continue;
        SY.seen.set(m.name, sig);
        changed = true;
        await api('POST', 'team-import', {
          from: m.name,
          students: m.students,
          calls: (m.calls || []).map((x) => ({
            name: x.student,
            at: `${x.date}T${/^\d{2}:\d{2}$/.test(x.time) ? x.time : '12:00'}`,
            outcome: /^came/i.test(x.result) ? 'reached' : 'no-show',
            why: whyFromResult(x.result),
          })),
        });
      }
      // a mentor taken off the Sheet (IT removed them): drop the copy here too. The admin page keeps planner data
      // for mentors who haven't signed in yet, so those stay.
      if (!window.YES_ADMIN?.test && (!window.YES_ADMIN?.baseline || SY.planners)) {
        const keep = new Set(
          [
            ...names,
            ...(window.YES_ADMIN?.baseline
              ? (SY.planners || []).filter((p) => !p.uses && (p.roster || []).length).map((p) => p.name)
              : []),
          ].map((x) => String(x).toLowerCase()),
        );
        for (const src of new Set(
          Mall()
            .students.filter((s) => s.src && !keep.has(s.src.toLowerCase()))
            .map((s) => s.src),
        )) {
          await api('POST', 'team-clear', { from: src });
          SY.seen.delete(src);
          changed = true;
        }
      }
      if (window.YES_ADMIN?.baseline) changed = (await loadPlanners(names)) || changed;
      if (meA && (hadMe || Mall().students.some((s) => !s.src && String(s.mentor || '').toLowerCase() === meA))) {
        // only when the admin has their own students (here or on another computer)
        // team copies of the admin's own students (loaded before the name was set, or on another device): make them this device's own
        for (const src of new Set(
          Mall()
            .students.filter((s) => s.src && s.src.toLowerCase() === meA)
            .map((s) => s.src),
        )) {
          await api('POST', 'team-clear', { from: src });
          SY.seen.delete(src);
          changed = true;
        }
        if (changed) await reload();
        await mentorSync({ ...c, name: adminName() }); // the admin's own caseload: synced like a mentor's (merged with their other devices)
      } // the admin's own caseload: synced like a mentor's (merged with their other devices)
      SY.last = new Date();
      SY.err = '';
      if (changed) {
        if ($('#modalWrap').hidden && $('#popover').hidden) await reload();
        else SY.reloadLater = true;
      } else if (IS_ADMIN && S.view === 'mentor' && $('#modalWrap').hidden) render(); // (skipped while the tab is hidden)
      await annRefresh(c);
    } else {
      if (LIVE_ON)
        try {
          await plannerLiveSync(c, !quiet);
        } catch (e) {
          console.warn('planner sheet', e.message);
          reportError('planner sheet', e);
        }
      await mentorSync(c);
      await annRefresh(c);
      try {
        await gcalRefresh(c, !quiet);
      } catch (e) {
        console.warn('google calendar', e.message);
        reportError('google calendar', e);
      }
    }
    SY.last = new Date();
    SY.err = '';
    if (!quiet) toast(c.role === 'boss' ? 'Up to date with the team' : 'Sent to the team sheet');
  } catch (e) {
    SY.err = e.message;
    reportError('sync', e);
    if (!quiet) toast(e.message, { duration: 8000 });
  } finally {
    SY.busy = false;
  }
}
// IT's heads-up ("I'm updating the site"): a popup once, then a bar across the top until it runs out or IT clears it
function checkNotice(n) {
  if (n === undefined) return; // older script
  const bar = document.getElementById('siteNotice');
  if (!n || !n.text) {
    if (bar) bar.remove();
    return;
  }
  const until = n.until ? new Date(n.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const html = `<span>⚠ ${esc(n.text)}</span>${until ? `<span class="muted">until about ${esc(until)}</span>` : ''}`;
  if (bar) {
    if (bar.dataset.id !== n.id) {
      bar.dataset.id = n.id;
      bar.innerHTML = html;
    }
  } else {
    const b = document.createElement('div');
    b.id = 'siteNotice';
    b.className = 'site-notice';
    b.dataset.id = n.id;
    b.setAttribute('role', 'status');
    b.innerHTML = html;
    document.body.appendChild(b);
  }
  const k = 'yes.noticeSeen.' + LS_KEY;
  if (store.get(k) === n.id || document.querySelector('.notice-pop')) return;
  const p = document.createElement('div');
  p.className = 'notice-pop';
  p.setAttribute('role', 'alertdialog');
  p.innerHTML = `<div><h3>Heads up from I.T.</h3><div style="font-size:15px;line-height:1.4">${esc(n.text)}</div>${until ? `<div class="muted sm" style="margin-top:6px">Until about ${esc(until)}. Save anything you're typing.</div>` : ''}<div style="text-align:right;margin-top:12px"><button class="btn primary">Got it</button></div></div>`;
  document.body.appendChild(p);
  p.querySelector('button').onclick = () => {
    store.set(k, n.id);
    p.remove();
  };
}
// IT pressed "Refresh everyone": reload this page to the newest version (once nothing is open)
function checkReload(stamp) {
  if (stamp === undefined || window.YES_ADMIN?.it) return; // older script: no stamp at all
  stamp = stamp || '';
  if (SY.reloadAt === undefined) {
    SY.reloadAt = stamp;
    return;
  } // first look: remember it
  if (!stamp || stamp === SY.reloadAt) return;
  SY.reloadAt = stamp;
  const go = () => {
    if ($('#modalWrap').hidden && $('#popover').hidden) location.reload();
    else setTimeout(go, 5000);
  };
  toast('Updating to the newest version...');
  setTimeout(go, 1500);
}
// every 20 seconds: ask (cheaply) whether this mentor's planner tab changed; if it did, read it now and share the result
