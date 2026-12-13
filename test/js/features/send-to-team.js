/*
 * features/send-to-team.js
 * Send to the team: events and reminders the admin sends to mentors.
 */
'use strict';

/* ======================================================================== events & reminders the admin sends out */
/* admin notes pinned on students (for their mentor) */
async function noteRefresh(c = syncCfg()) {
  try {
    const j = await syncCall({ action: 'note-get', name: c.name }, c);
    const sig = JSON.stringify(j.notes || []);
    if (sig === SY.noteSig) return;
    const first = SY.noteSig == null;
    SY.noteSig = sig;
    SY.notes = j.notes || [];
    store.set('yes.notes.' + LS_KEY, sig);
    if ($('#modalWrap').hidden && $('#popover').hidden) render();
    if (!first && c.role !== 'boss' && SY.notes.length)
      toast('New note from your admin on the Mentoring tab.', { duration: 8000 });
  } catch {
    /* script may be older: no notes */
  }
}
function adminNote(s) {
  if (!s) return null;
  if (!SY.notes) {
    try {
      SY.notes = JSON.parse(store.get('yes.notes.' + LS_KEY) || '[]');
    } catch {
      SY.notes = [];
    }
  }
  const f = (x) =>
      String(x || '')
        .trim()
        .toLowerCase(),
    m1 = (x) => f(x).split(/\s+/)[0];
  return (
    SY.notes.find((n) => f(n.student) === f(s.name) && (!s.mentor || m1(n.mentor) === m1(s.mentor))) ||
    SY.notes.find((n) => f(n.student) === f(s.name)) ||
    null
  );
}
async function saveAdminNote(s, text) {
  if (typeof can === 'function' && !can('notes')) throw new Error("You don't have access to notes. Ask I.T.");
  await syncCall({ action: 'note-put', mentor: s.mentor || '', student: s.name, note: text });
  SY.noteSig = null;
  await noteRefresh();
}
async function annRefresh(c = syncCfg()) {
  const boss = c.role === 'boss';
  const j = await syncCall(boss ? { action: 'ann-list' } : { action: 'ann-get', name: c.name }, c);
  SY.ann = j.items || [];
  noteRefresh(c);
  const sig = JSON.stringify(SY.ann);
  if (sig === SY.annSig) return;
  SY.annSig = sig;
  const r = await api('POST', 'ann-sync', { items: SY.ann, label: boss ? 'Sent to team' : 'From admin', admin: boss });
  const ids = new Set(SY.ann.map((x) => String(x.id))),
    fresh = SY.annIds ? SY.ann.filter((x) => !SY.annIds.has(String(x.id))) : [];
  SY.annIds = ids;
  if (r.changed) {
    if ($('#modalWrap').hidden && $('#popover').hidden) await reload();
    else SY.reloadLater = true;
    if (!boss && SY.annSeen) {
      toast("New update from your admin. It's on your calendar.", { duration: 8000 });
      if (fresh.length) annAlert(fresh);
    }
  }
  SY.annSeen = true;
}
function teamNames() {
  const all = [
    ...Mall()
      .students.map((s) => s.mentor)
      .filter(Boolean),
    ...Object.keys(syncLastBy()),
    ...(SY.users || []).map((u) => u.name),
  ]
    .map((n) => n.trim())
    .filter(Boolean);
  const seen = new Map();
  for (const n of all) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  return [...seen.values()].sort();
}
// can this mentor receive things right now? (has a passcode and has signed in with it)
function canReceive(n) {
  if (!SY.users) return true;
  const u = SY.users.find(
    (x) =>
      x.name.toLowerCase() === n.toLowerCase() || x.name.toLowerCase().split(' ')[0] === n.toLowerCase().split(' ')[0],
  );
  return u ? (u.devices ? 'yes' : 'not-signed-in') : 'no-login';
}
const annKeyOf = (a) =>
  [
    String(a.title || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' '),
    a.date || '',
    a.time || '',
  ].join('|');
const annToText = (to) => (to === 'all' ? 'Everyone' : (to || []).join(', '));
async function openSend(edit, draft) {
  if (!syncOn()) return toast('Sign in with the admin code first so this can reach the team.');
  try {
    SY.users = (await syncCall({ action: 'user-list' })).users || [];
  } catch {
    /* still let them send */
  }
  const names = teamNames(),
    a = edit ||
      draft || { kind: 'reminder', date: ymd(new Date()), time: '', end: '', notes: '', to: 'all', title: '' };
  const list = (SY.ann || []).slice().sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  openModal(
    `<div class="m-head"><h2>${edit ? 'Change what you sent' : 'Send to the team'}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="row" style="gap:16px"><label class="row"><input type="radio" name="an_kind" value="reminder" ${a.kind !== 'event' ? 'checked' : ''}> Reminder (pops up for them)</label><label class="row"><input type="radio" name="an_kind" value="event" ${a.kind === 'event' ? 'checked' : ''}> Event</label></div>
    <label class="field"><span>Title</span><input id="an_title" value="${esc(a.title)}" placeholder="e.g. Grade check-ins due"></label>
    <div class="row" style="gap:10px;flex-wrap:wrap">
      <label class="field"><span>Date</span><input type="date" id="an_date" value="${esc(a.date)}"></label>
      <label class="field"><span>Time (blank = all day)</span><input type="time" id="an_time" value="${esc(a.time || '')}"></label>
      <label class="field" id="an_endw"><span>Ends</span><input type="time" id="an_end" value="${esc(a.end || '')}"></label>
    </div>
    <label class="field"><span>Notes (optional)</span><textarea id="an_notes" rows="2">${esc(a.notes || '')}</textarea></label>
    <div class="field"><span>Send to</span>
      <label class="row"><input type="radio" name="an_to" value="all" ${a.to === 'all' ? 'checked' : ''}> Everyone</label>
      <label class="row"><input type="radio" name="an_to" value="some" ${a.to !== 'all' ? 'checked' : ''}> Just these mentors:</label>
      <div id="an_people" class="row" style="flex-wrap:wrap;gap:4px 14px;padding-left:22px">${
        names
          .map((n) => {
            const r = canReceive(n);
            return `<label class="row"><input type="checkbox" value="${esc(n)}" ${a.to !== 'all' && a.to.some((t) => t.toLowerCase() === n.toLowerCase()) ? 'checked' : ''}> ${esc(n)}${r === 'no-login' ? ' <span class="muted sm" style="color:var(--peach)">(no passcode yet)</span>' : r === 'not-signed-in' ? ' <span class="muted sm" style="color:var(--peach)">(hasn\'t signed in yet)</span>' : ''}</label>`;
          })
          .join('') || '<span class="muted sm">No mentors have synced yet.</span>'
      }</div>
    </div>
    ${SY.users && teamNames().some((n) => canReceive(n) !== 'yes') ? '<div class="muted sm">Orange = they get it when they sign in.</div>' : ''}
    <div id="an_msg" class="muted sm"></div>
    ${list.length ? `<h4 style="margin:14px 0 4px">Already sent</h4><div class="an-list">${list.map((x) => `<div class="an-item" data-anid="${esc(x.id)}"><div><b>${esc(x.title)}</b> <span class="muted sm">${x.kind === 'reminder' ? 'reminder' : 'event'} · ${fmtDateShort(parseD(x.date))}${x.time ? ' ' + fmtTime(parseD(x.date + 'T' + x.time)) : ''} · to ${esc(annToText(x.to))}</span></div><span><button class="btn sm" data-anedit>Change</button> <button class="btn sm" data-andel>Delete</button></span></div>`).join('')}</div>` : ''}
  </div>
  <div class="m-foot">${edit ? '<button class="btn" data-annew style="margin-right:auto">New one instead</button>' : ''}<button class="btn" data-x>Close</button><button class="btn primary" id="an_go">${edit ? 'Save changes' : 'Send'}</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#modal [data-annew]') && ($('#modal [data-annew]').onclick = () => openSend());
  const people = () => {
    $('#an_people').style.opacity = $('#modal [name=an_to]:checked').value === 'all' ? '.45' : '1';
  };
  $$('#modal [name=an_to]').forEach((r) => {
    r.onchange = people;
  });
  people();
  $$('#an_people input').forEach((cb) => {
    cb.onchange = () => {
      $('#modal [name=an_to][value=some]').checked = true;
      people();
    };
  });
  const endVis = () => {
    $('#an_endw').style.visibility = $('#an_time').value ? 'visible' : 'hidden';
  };
  $('#an_time').oninput = endVis;
  endVis();
  // tell them up front when this will replace something already sent
  const hint = () => {
    const k = annKeyOf({ title: $('#an_title').value, date: $('#an_date').value, time: $('#an_time').value });
    const same = (SY.ann || []).find((x) => annKeyOf(x) === k && (!edit || x.id !== edit.id));
    $('#an_msg').innerHTML = same
      ? `Same title, date and time as one you already sent to <b>${esc(annToText(same.to))}</b>. Sending this <b>replaces</b> it, so nobody gets it twice.`
      : '';
  };
  ['an_title', 'an_date', 'an_time'].forEach((id) => {
    $('#' + id).addEventListener('input', hint);
  });
  hint();
  $$('#modal [data-anedit]').forEach((b) => {
    b.onclick = () => openSend((SY.ann || []).find((x) => x.id === b.closest('[data-anid]').dataset.anid));
  });
  $$('#modal [data-andel]').forEach((b) => {
    b.onclick = async () => {
      const id = b.closest('[data-anid]').dataset.anid,
        x = (SY.ann || []).find((y) => y.id === id);
      if (!confirm(`Delete "${x.title}"? It comes off everyone's calendar the next time they sync.`)) return;
      try {
        await syncCall({ action: 'ann-del', id });
        SY.annSig = null;
        await annRefresh();
        openSend();
        toast('Deleted');
      } catch (e) {
        toast(e.message);
      }
    };
  });
  $('#an_go').onclick = async () => {
    const to =
      $('#modal [name=an_to]:checked').value === 'all' ? 'all' : $$('#an_people input:checked').map((cb) => cb.value);
    if (to !== 'all' && !to.length)
      return ($('#an_msg').innerHTML =
        '<span style="color:var(--red)">Pick at least one mentor, or choose Everyone.</span>');
    const item = {
      id: edit?.id,
      kind: $('#modal [name=an_kind]:checked').value,
      title: $('#an_title').value.trim(),
      date: $('#an_date').value,
      time: $('#an_time').value,
      end: $('#an_end').value,
      notes: $('#an_notes').value.trim(),
      to,
    };
    if (!item.title) return ($('#an_msg').innerHTML = '<span style="color:var(--red)">Give it a title.</span>');
    $('#an_go').disabled = true;
    try {
      const r = await syncCall({ action: 'ann-put', item });
      SY.annSig = null;
      await annRefresh();
      closeModal();
      SY.reloadLater = false;
      await reload();
      toast(
        r.replaced
          ? `Updated "${r.item.title}". It now goes to ${annToText(r.item.to)}.`
          : `Sent "${r.item.title}" to ${annToText(r.item.to)}. Mentors get it within a minute.`,
        { duration: 8000 },
      );
    } catch (e) {
      $('#an_msg').innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`;
      $('#an_go').disabled = false;
    }
  };
}

// admin/IT: a mentor with no real data on the Sheet yet shows what's in their planner
async function loadPlanners(realNames) {
  if (!SY.planners || Date.now() - (SY.plannersAt || 0) > 10 * 60000) {
    try {
      SY.planners = (await syncCall({ action: 'planner-list' })).planners || [];
      SY.plannersAt = Date.now();
    } catch {
      return false;
    }
  }
  SY.planLoaded ||= new Set();
  let changed = false;
  for (const p of SY.planners) {
    if (p.uses || !(p.roster || []).length) continue;
    if (realNames.has(p.name)) {
      SY.planLoaded.delete(p.name);
      continue;
    }
    // someone helping (Abel with Daisy's kids) already synced these students: don't show them twice
    const helped = Mall().students.some(
      (s) =>
        s.src &&
        s.src.toLowerCase() !== p.name.toLowerCase() &&
        (s.mentor || '').toLowerCase() === p.name.toLowerCase(),
    );
    if (helped) {
      if (Mall().students.some((s) => s.src === p.name)) {
        await api('POST', 'team-clear', { from: p.name });
        changed = true;
      }
      SY.planLoaded.delete(p.name);
      continue;
    }
    if (SY.planLoaded.has(p.name) && Mall().students.some((s) => s.src === p.name)) continue;
    await api('POST', 'team-import', {
      from: p.name,
      students: p.roster.map((s) => ({ ...s, mentor: s.mentor || p.name })),
      calls: (p.checkins || []).map((c) => ({
        name: c.name,
        at: `${c.date}T${c.time || '12:00'}`,
        outcome: c.outcome,
      })),
    });
    SY.planLoaded.add(p.name);
    SY.seen.delete(p.name);
    changed = true;
  }
  return changed;
}
