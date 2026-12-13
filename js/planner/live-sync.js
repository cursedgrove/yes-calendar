/*
 * planner/live-sync.js
 * Planner Sheet <-> calendar: names turning green/red become pull-outs, and pull-outs go back on the tab.
 */
'use strict';

/* ---------- the job's planner Sheet: when a name there turns green or red, the calendar follows ----------
 * Every few minutes: read this mentor's "<Name> - Davis" tab (and the tab of whoever they help), turn it into
 * pull-outs with the same reader as Import planner, then add / change / remove pull-outs here.
 * The normal sync then shares them with the mentor's other devices and the admin. */
const LIVE_EVERY = 4 * 60000,
  LIVE_ON = true;
async function plannerLiveSync(c, force = false, dry = false) {
  if (!force && Date.now() - (SY.liveAt || 0) < (SY.liveWatching ? 4 * LIVE_EVERY : LIVE_EVERY)) return false;
  if (!dry) SY.liveAt = Date.now();
  const plan = { newStudents: [], add: [], change: [], remove: [] };
  let j;
  try {
    j = await syncCall({ action: 'planner-live', name: c.name }, c);
  } catch (e) {
    if (/Unknown action|Only the admin|planner Sheet/.test(e.message)) return false;
    throw e;
  }
  if (!j || !j.ok || !(j.tabs || []).length) return false;
  const stateKey = 'yes.live.' + LS_KEY + '.' + String(c.name).toLowerCase();
  let prev = null;
  try {
    prev = JSON.parse(store.get(stateKey) || 'null');
  } catch {
    prev = null;
  }
  let changed = false;
  const local = () =>
    new Map(
      Mall()
        .students.filter((s) => !s.src)
        .map((s) => [plNorm(s.name), s]),
    );
  // a shared roster was taken away (admin/IT unchecked it): drop that mentor's students from this calendar.
  // Only when the script says which tabs it meant to read (v46+), so a tab that failed to load never counts as unshared.
  if (Array.isArray(j.names)) {
    const meK = String(c.name).trim().toLowerCase(),
      want = new Set(j.names.map((x) => String(x).trim().toLowerCase()));
    const tabKey = stateKey + '.tabs';
    let tabPrev = null;
    try {
      tabPrev = JSON.parse(store.get(tabKey) || 'null');
    } catch {
      tabPrev = null;
    }
    if (!Array.isArray(tabPrev)) {
      // first time: any other mentor with a whole roster here came from a shared tab (a covered student or two doesn't count)
      const cnt = {};
      for (const s of Mall().students)
        if (!s.src && s.mentor) {
          const k = s.mentor.trim().toLowerCase();
          cnt[k] = (cnt[k] || 0) + 1;
        }
      tabPrev = Object.keys(cnt).filter((k) => cnt[k] >= 5);
    }
    plan.unshared = [];
    for (const gone of (Array.isArray(tabPrev) ? tabPrev : []).filter((n) => n !== meK && !want.has(n))) {
      for (const s of Mall().students.filter(
        (x) =>
          !x.src &&
          String(x.mentor || '')
            .trim()
            .toLowerCase() === gone,
      )) {
        plan.unshared.push(s.name);
        if (!dry) {
          try {
            await api('DELETE', 'students/' + s.id);
            changed = true;
          } catch {
            /* already gone */
          }
        }
      }
      if (!dry && helpView().toLowerCase() === gone) store.set(HELP_KEY(), '');
    }
    if (!dry) store.set(tabKey, JSON.stringify([...want]));
    if (!dry && plan.unshared.length) {
      await reload();
      toast('A shared roster was turned off: those students were taken off this calendar.');
    }
  }
  // students marked as mine that aren't on my planner tab but ARE on a roster shared with me are copies of that
  // mentor's students (Veronica's tab was a copy of Angel's): take the copies off, they come back below as that
  // mentor's students, and their pull-outs move over to them
  const carry = [];
  const myTab = (j.tabs || []).find((t) => t.name.trim().toLowerCase() === String(c.name).trim().toLowerCase());
  if (myTab && Array.isArray(j.names) && j.tabs.length > 1) {
    const meK = String(c.name).trim().toLowerCase();
    const mine = new Set(liveCheckins([myTab], []).newStu.map((s) => plNorm(s.name)));
    const shared = new Set(
      liveCheckins(
        j.tabs.filter((t) => t !== myTab),
        [],
      ).newStu.map((s) => plNorm(s.name)),
    );
    const copies = Mall().students.filter(
      (s) =>
        !s.src &&
        String(s.mentor || c.name)
          .trim()
          .toLowerCase() === meK &&
        !mine.has(plNorm(s.name)) &&
        shared.has(plNorm(s.name)),
    );
    plan.copies = copies.map((s) => s.name);
    if (copies.length && !dry) {
      const ids = new Set(copies.map((s) => s.id));
      for (const x of Mall().calls.filter((x) => ids.has(x.student_id)))
        carry.push({
          name: copies.find((s) => s.id === x.student_id).name,
          at: x.at,
          outcome: x.outcome,
          why: x.why || '',
        });
      for (const s of copies) {
        try {
          await api('DELETE', 'students/' + s.id);
          changed = true;
        } catch {
          /* already gone */
        }
      }
      await reload();
    }
  }
  // a calendar full of someone else's students (a shared computer, a copied roster: Mariana's had 93 of Victor's):
  // more strangers than real students, never pulled out here, on no roster I can see: take them off
  if (myTab) {
    const meK = String(c.name).trim().toLowerCase();
    const mineR = new Set(liveCheckins([myTab], []).newStu.map((s) => plNorm(s.name)));
    const sharedR = new Set(
      liveCheckins(
        (j.tabs || []).filter((t) => t !== myTab),
        [],
      ).newStu.map((s) => plNorm(s.name)),
    );
    const strays = Mall().students.filter(
      (s) =>
        !s.src &&
        String(s.mentor || c.name)
          .trim()
          .toLowerCase() === meK &&
        !mineR.has(plNorm(s.name)) &&
        !sharedR.has(plNorm(s.name)),
    );
    if (mineR.size >= 5 && strays.length >= 10 && strays.length > mineR.size) {
      const used = new Set(Mall().calls.map((x) => x.student_id));
      const drop = strays.filter((s) => !used.has(s.id));
      plan.strays = drop.map((s) => s.name);
      if (drop.length && !dry) {
        for (const s of drop) {
          try {
            await api('DELETE', 'students/' + s.id);
            changed = true;
          } catch {
            /* already gone */
          }
        }
        await reload();
        console.warn(
          'planner roster: took off ' + drop.length + " students that aren't on this mentor's planner tab",
          plan.strays,
        );
      }
    }
  }
  const { now, newStu, onRoster, rosterInfo } = liveCheckins(
    j.tabs,
    [...local().values()].map((s) => s.name),
    new Map([...local().values()].map((s) => [plNorm(s.name), s.mentor || c.name])),
  );
  // taken off their roster in the planner Sheet since last time: deleted here, with their pull-outs. Skipped if the read looks broken or too many vanish at once.
  const rosterKey = stateKey + '.roster';
  let prevRoster = null;
  try {
    prevRoster = JSON.parse(store.get(rosterKey) || 'null');
  } catch {
    prevRoster = null;
  }
  plan.offRoster = [];
  if (Array.isArray(prevRoster) && onRoster.length && onRoster.length >= prevRoster.length * 0.5) {
    const nowSet = new Set(onRoster),
      gone = prevRoster
        .filter((k) => !nowSet.has(k))
        .map((k) => local().get(k))
        .filter(Boolean);
    if (gone.length <= Math.max(5, prevRoster.length * 0.25))
      for (const s of gone) {
        plan.offRoster.push(s.name);
        if (dry) continue;
        try {
          for (const call of Mall().calls.filter((x) => x.student_id === s.id)) {
            try {
              await api('DELETE', 'calls/' + call.id);
            } catch {
              /* already gone */
            }
          }
          await api('DELETE', 'students/' + s.id);
          changed = true;
        } catch {
          /* next time */
        }
      }
    else
      console.warn(
        'planner roster: ' + gone.length + ' students vanished at once, not deleting',
        gone.map((s) => s.name),
      );
  }
  if (!dry && onRoster.length) store.set(rosterKey, JSON.stringify(onRoster));
  const yr = (store.get('yes.reset.' + LS_KEY) || '').slice(0, 10); // after a new-school-year reset, last year's planner marks stay out
  if (yr) for (const k of Object.keys(now)) if (now[k].date < yr) delete now[k];
  plan.newStudents = newStu.map((s) => s.name);
  // the planner Sheet is the roster: keep ID, grade, period and classes on students already here in step with it
  plan.updated = [];
  for (const [k, r] of rosterInfo || []) {
    const s = local().get(k);
    if (!s) continue;
    const up = {};
    for (const f of ['idnum', 'grade', 'period', 'classes', 'room', 'teacher']) {
      const v = String(r[f] || '').trim();
      if (v && v !== String(s[f] || '').trim()) up[f] = v;
    }
    if (!Object.keys(up).length) continue;
    plan.updated.push(s.name);
    if (!dry) {
      try {
        await api('PUT', 'students/' + s.id, { ...s, ...up });
        changed = true;
      } catch {
        /* next time */
      }
    }
  }
  if (newStu.length && !dry) {
    const r = await api('POST', 'students-import', { rows: newStu });
    if (r.imported) {
      changed = true;
      await reload();
    }
  }
  if (carry.length && !dry) {
    // the copies' pull-outs, now on the shared mentor's students
    try {
      const r = await api('POST', 'calls-import', { rows: carry });
      if (r.imported) changed = true;
    } catch {
      /* best effort */
    }
    await reload();
    const own = Mall().students.filter(
      (s) =>
        !s.src &&
        String(s.mentor || c.name)
          .trim()
          .toLowerCase() === String(c.name).trim().toLowerCase(),
    ).length;
    if (!own && !helpView() && otherMentors().length) setHelp(otherMentors()[0]); // nothing of my own: show the shared roster
    toast(
      'Your list was cleaned up: those students are now shown as ' +
        (otherMentors()[0] || 'the shared mentor') +
        "'s, with your pull-outs kept.",
      { duration: 9000 },
    );
  }
  const have = local(),
    add = [];
  const dayCalls = (s, d) => Mall().calls.filter((x) => x.student_id === s.id && x.at.startsWith(d));
  const perDay = new Map();
  for (const v of Object.values(now)) {
    const k = plNorm(v.name) + '|' + v.date;
    perDay.set(k, (perDay.get(k) || 0) + 1);
  }
  for (const v of Object.values(now)) {
    const s = have.get(plNorm(v.name));
    if (!s) continue;
    const at = `${v.date}T${perTime(v.period, v.site || studentSchool(s))}`,
      calls = dayCalls(s, v.date),
      alts = perAlts(v.period);
    const same =
      calls.find((x) => x.at === at) ||
      calls.find((x) => x.at === oldAt(v.date, v.period)) ||
      calls.find((x) => alts.has(x.at.slice(11, 16)) && x.outcome === v.outcome) ||
      (calls.length === 1 && perDay.get(plNorm(v.name) + '|' + v.date) === 1 ? calls[0] : null);
    // one pull-out on the planner that day, several here at that period's possible times (saved on computers that guessed the school differently): keep one
    if (same && !dry && perDay.get(plNorm(v.name) + '|' + v.date) === 1) {
      for (const x of calls)
        if (x !== same && x.outcome === same.outcome && alts.has(x.at.slice(11, 16))) {
          try {
            await api('DELETE', 'calls/' + x.id);
            plan.remove.push(`${s.name} ${x.at} duplicate`);
            changed = true;
          } catch {
            /* gone */
          }
        }
    }
    if (same) {
      // a pull-out that's gone by now (deleted on this screen a moment ago) is skipped, not a sync error
      if (same.at !== at && perKey(v.period) && !dry && !calls.some((x) => x !== same && x.at === at)) {
        try {
          await api('PUT', 'calls/' + same.id, { ...same, at });
          same.at = at;
          changed = true;
        } catch {
          /* deleted meanwhile */
        }
      }
      if (same.outcome !== v.outcome) {
        plan.change.push(`${s.name} ${same.at} ${same.outcome} -> ${v.outcome}`);
        if (!dry) {
          try {
            await api('PUT', 'calls/' + same.id, { ...same, outcome: v.outcome });
            changed = true;
          } catch {
            /* deleted meanwhile */
          }
        }
      }
    } else if (!((SY.skipAdd && SY.skipAdd.get(plNorm(s.name) + '|' + v.date + '|' + v.outcome)) > Date.now()))
      add.push({ name: s.name, at, outcome: v.outcome });
  }
  plan.add = add.map((x) => `${x.name} ${x.at} ${x.outcome}`);
  if (add.length && !dry) {
    const r = await api('POST', 'calls-import', { rows: add });
    if (r.imported) changed = true;
  }
  // taken off the planner (or the color cleared) since last time: take it off here too, unless the read looks broken
  if (prev && Object.keys(now).length >= Object.keys(prev).length * 0.5) {
    for (const [k, v] of Object.entries(prev)) {
      if (now[k]) continue;
      const s = have.get(plNorm(v.name));
      if (!s) continue;
      const calls = dayCalls(s, v.date),
        at = `${v.date}T${perTime(v.period, v.site || studentSchool(s))}`,
        alts = perAlts(v.period);
      const gone =
        calls.find((x) => (x.at === at || x.at === oldAt(v.date, v.period)) && x.outcome === v.outcome) ||
        calls.find((x) => alts.has(x.at.slice(11, 16)) && x.outcome === v.outcome) ||
        (calls.length === 1 &&
        calls[0].outcome === v.outcome &&
        !Object.values(now).some((n) => plNorm(n.name) === plNorm(v.name) && n.date === v.date)
          ? calls[0]
          : null);
      if (gone) {
        plan.remove.push(`${s.name} ${gone.at} ${gone.outcome}`);
        if (!dry) {
          try {
            await api('DELETE', 'calls/' + gone.id);
            changed = true;
          } catch {
            /* already gone */
          }
        }
      }
    }
  }
  if (dry) return plan;
  store.set(stateKey, JSON.stringify(now));
  if (changed) {
    await reload();
    if ($('#modalWrap').hidden) render();
  }
  return changed;
}
