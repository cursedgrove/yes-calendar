/*
 * sync/mentor-sync.js
 * Admin sessions to the team Sheet, and a mentor's devices staying in step (mentorSync).
 */
'use strict';

/* ---------- admin view: sessions logged, edited or deleted here go to the team Sheet ----------
 * (the mentor's calendar picks them up within seconds). If the Sheet can't be reached, nothing changes here either. */
if (window.YES_ADMIN) {
  const apiLocal = api;
  api = async function (method, path, body) {
    const m = /^calls\/(\d+)$/.exec(path || ''),
      isNew = path === 'calls' && method === 'POST';
    if (!isNew && !(m && (method === 'PUT' || method === 'DELETE'))) return apiLocal(method, path, body);
    const old = m ? Mall().calls.find((c) => c.id === +m[1]) : null,
      st = stuAny(isNew ? +body.student_id : old && old.student_id);
    if (!st || !st.src || !syncOn() || syncCfg().role !== 'boss') return apiLocal(method, path, body); // the admin's own students sync like a mentor's
    if (typeof can === 'function' && !can('sessions')) {
      toast("You can't change mentors' pull-outs.");
      throw new Error("You can't change mentors' pull-outs.");
    }
    const c = { ...(old || {}), ...(body || {}) };
    const req = {
      action: 'admin-call',
      student: st.name,
      by: st.src || '',
      date: String(c.at).slice(0, 10),
      time: String(c.at).slice(11, 16),
      result: c.outcome,
    };
    if (old) {
      req.oldDate = old.at.slice(0, 10);
      req.oldTime = old.at.slice(11, 16);
    }
    if (method === 'DELETE') {
      req.del = true;
      req.date = req.oldDate;
      req.time = req.oldTime;
    }
    const j = await syncCall(req, syncCfg());
    if (!j || !j.ok) throw new Error((j && j.error) || "Couldn't save to the team Sheet");
    return apiLocal(method, path, body);
  };
}
function syncPayload(c) {
  const me = (c.name || myMentor()).trim().toLowerCase(),
    helped = helpList().map((x) => x.toLowerCase());
  const own = Mall().students.filter((s) => {
      if (s.src) return false;
      const t = (s.mentor || '').trim().toLowerCase();
      return !t || t === me || t.split(/\s+/)[0] === me.split(/\s+/)[0] || helped.includes(t);
    }),
    ids = new Set(own.map((s) => s.id)),
    byId = new Map(own.map((s) => [s.id, s]));
  return {
    action: 'push',
    name: c.name,
    students: own.map((s) => ({
      name: s.name,
      mentor: s.mentor || c.name,
      grade: s.grade,
      idnum: c.noIds === false ? s.idnum : '',
      period: s.period,
      classes: s.classes,
      room: s.room,
      teacher: s.teacher,
      active: s.active !== false,
      nextAt: s.nextAt || '',
      nextSet: s.nextSet || '',
      absentOn: s.absentOn || '',
    })),
    sched: true,
    calls: Mall()
      .calls.filter((x) => ids.has(x.student_id)) // all of them, even when the screen is filtered
      .map((x) => ({
        student: byId.get(x.student_id).name,
        date: x.at.slice(0, 10),
        time: x.at.slice(11, 16),
        result: resultOf(x),
      })),
  };
}
/* ---------- a mentor's devices stay in step: pull what the Sheet has for them, merge, push the result ----------
 * 3-way merge against what this device saw on the Sheet last time (the "base"):
 *  - on the Sheet but not here: new from another device -> add here (or deleted here since last time -> tell the Sheet)
 *  - here but not on the Sheet: new here -> send (or deleted on another device -> remove here)
 */
const ckey = (name, date, time) => `${String(name).trim().toLowerCase()}|${date}|${time}`;
const RESULT = (r) => (/^came/i.test(r) ? 'reached' : 'no-show');
async function mentorSync(c) {
  const baseKey = 'yes.base.' + LS_KEY + '.' + String(c.name).toLowerCase();
  let base = null;
  try {
    base = JSON.parse(store.get(baseKey) || 'null');
  } catch {
    base = null;
  }
  let remote = null;
  try {
    remote = await syncCall({ action: 'my-data', name: c.name }, c);
  } catch (e) {
    if (/Unknown action|Only the admin/.test(e.message)) remote = null;
    else throw e;
  }
  if (remote && remote.ok && remote.resetAt && store.get('yes.reset.' + LS_KEY) !== remote.resetAt) {
    // IT started a new school year: last year's pull-outs (and, if asked, students) made before then leave this calendar
    const cut = new Date(remote.resetAt),
      old = (x) => {
        const t = new Date(x.created || 0);
        return !(t > cut);
      };
    let n = 0;
    for (const call of Mall().calls.filter(old)) {
      try {
        await api('DELETE', 'calls/' + call.id);
        n++;
      } catch {
        /* gone */
      }
    }
    for (const st of Mall().students.filter((x) => !x.src)) {
      if (remote.resetKeep !== 'rosters' && old(st)) {
        try {
          await api('DELETE', 'students/' + st.id);
          n++;
        } catch {
          /* gone */
        }
      } else if (st.nextAt || st.absentOn)
        await api('PUT', 'students/' + st.id, { ...st, nextAt: '', nextSet: '', absentOn: '' });
    }
    store.set('yes.reset.' + LS_KEY, remote.resetAt);
    store.set(baseKey, 'null');
    base = null;
    await reload();
    if (n)
      toast("New school year: last year's pull-outs were cleared (they're saved in I.T.'s backup).", {
        duration: 10000,
      });
  }
  // the script answered but without the lists (a busy or cut-off answer): skip this round instead of crashing (Valerie, Dec 9)
  if (remote && remote.ok && (!Array.isArray(remote.students) || !Array.isArray(remote.calls))) {
    console.warn('team sheet: half an answer, trying again next round', Object.keys(remote));
    return;
  }
  let pl = syncPayload(c);
  if (remote && remote.ok) {
    // base: what the Sheet had for each key last time (old saves only had the keys)
    const toMap = (v) => (Array.isArray(v) ? Object.fromEntries(v.map((k) => [k, null])) : v || {});
    const bSv = toMap(base && base.s),
      bCv = toMap(base && base.c);
    const bS = new Set(Object.keys(bSv)),
      bC = new Set(Object.keys(bCv));
    // the "next check-in" moved by hand (absent / someone came instead) travels too, once the Sheet has those columns
    const sSig = (x) =>
      JSON.stringify(
        [
          x.mentor || '',
          x.grade || '',
          x.period || '',
          x.classes || '',
          x.room || '',
          x.teacher || '',
          x.active !== false,
        ].concat(remote.sched ? [x.nextAt || '', x.nextSet || '', x.absentOn || ''] : []),
      );
    const lS = new Map(pl.students.map((x) => [x.name.trim().toLowerCase(), x])),
      lC = new Map(pl.calls.map((x) => [ckey(x.student, x.date, x.time), x]));
    const rS = new Map(remote.students.map((x) => [x.name.trim().toLowerCase(), x])),
      rC = new Map(remote.calls.map((x) => [ckey(x.student, x.date, x.time), x]));
    // new on the Sheet (from another device): bring them here
    const addS = [...rS.entries()].filter(([k]) => !lS.has(k) && !bS.has(k)).map(([, x]) => x);
    const addC = [...rC.entries()].filter(([k]) => !lC.has(k) && !bC.has(k)).map(([, x]) => x);
    // deleted on another device (was on the Sheet last time, gone now): remove here
    let goneC = [...lC.keys()].filter((k) => bC.has(k) && !rC.has(k)),
      goneS = [...lS.keys()].filter((k) => bS.has(k) && !rS.has(k));
    // ...unless the Sheet was cleared or a backup was restored: then put this device's data back instead of wiping it
    const wiped =
      (!rS.size && !rC.size) || goneC.length > Math.max(20, bC.size / 2) || goneS.length > Math.max(5, bS.size / 2);
    if (wiped) {
      goneC = [];
      goneS = [];
    }
    let changed = false;
    if (addS.length) {
      const have = new Set(Mall().students.map((s) => s.name.trim().toLowerCase()));
      const rows = addS
        .filter((x) => !have.has(x.name.trim().toLowerCase()))
        .map((x) => ({
          name: x.name,
          mentor: x.mentor || c.name,
          grade: x.grade,
          idnum: x.idnum,
          period: x.period,
          classes: x.classes,
          room: x.room,
          teacher: x.teacher,
          active: x.active,
          nextAt: x.nextAt || '',
          nextSet: x.nextSet || '',
          absentOn: x.absentOn || '',
        }));
      if (rows.length) {
        await api('POST', 'students-import', { rows });
        changed = true;
      }
    }
    if (addC.length) {
      const r = await api('POST', 'calls-import', {
        createMissing: true,
        mentor: c.name,
        rows: addC.map((x) => ({
          name: x.student,
          at: `${x.date}T${x.time}`,
          outcome: RESULT(x.result),
          why: whyFromResult(x.result),
        })),
      });
      if (r.imported) changed = true;
    }
    // changed on another device (Sheet differs from last time, this device didn't change it): take the change
    const RES = (r) => RESULT(r);
    for (const [k, rx] of rC) {
      const lx = lC.get(k);
      if (!lx || !(k in bCv) || bCv[k] == null) continue;
      if (RES(rx.result) !== bCv[k] && RES(lx.result) === bCv[k]) {
        const call = Mall().calls.find((cl) => {
          const st = stuAny(cl.student_id);
          return st && ckey(st.name, cl.at.slice(0, 10), cl.at.slice(11, 16)) === k;
        });
        if (call) {
          try {
            await api('PUT', 'calls/' + call.id, { ...call, outcome: RES(rx.result) });
            changed = true;
          } catch {
            /* deleted meanwhile */
          }
        }
      }
    }
    for (const [k, rx] of rS) {
      const lx = lS.get(k);
      if (!lx || !(k in bSv) || bSv[k] == null) continue;
      if (sSig(rx) !== bSv[k] && sSig(lx) === bSv[k]) {
        const st = Mall().students.find((x) => x.name.trim().toLowerCase() === k);
        if (st) {
          await api('PUT', 'students/' + st.id, {
            ...st,
            grade: rx.grade,
            period: rx.period,
            classes: rx.classes,
            room: rx.room,
            teacher: rx.teacher,
            active: rx.active !== false,
            ...(remote.sched
              ? { nextAt: rx.nextAt || '', nextSet: rx.nextSet || '', absentOn: rx.absentOn || '' }
              : {}),
          });
          changed = true;
        }
      }
    }
    if (goneS.length) {
      const del = new Set(goneS);
      for (const st of Mall().students.slice())
        if (!st.src && del.has(st.name.trim().toLowerCase())) {
          try {
            await api('DELETE', 'students/' + st.id);
          } catch {
            /* already gone */
          }
          changed = true;
        }
      await reload(); // their pull-outs went with them
    }
    if (goneC.length) {
      const del = new Set(goneC);
      for (const call of Mall().calls.slice()) {
        const st = stuAny(call.student_id);
        if (st && del.has(ckey(st.name, call.at.slice(0, 10), call.at.slice(11, 16)))) {
          try {
            await api('DELETE', 'calls/' + call.id);
          } catch {
            /* already gone */
          }
          changed = true;
        }
      }
    }
    if (changed) {
      await reload();
      pl = syncPayload(c);
    }
    // deleted on this device since last time: tell the Sheet
    const nowS = new Set(pl.students.map((x) => x.name.trim().toLowerCase())),
      nowC = new Set(pl.calls.map((x) => ckey(x.student, x.date, x.time)));
    pl.merge = true;
    pl.delStudents = base && !wiped ? [...bS].filter((k) => !nowS.has(k) && rS.has(k)) : [];
    pl.delCalls = base && !wiped ? [...bC].filter((k) => !nowC.has(k) && rC.has(k)) : [];
    // only send when the Sheet doesn't already have exactly this (a dozen calendars re-sending unchanged lists every minute
    // would keep the team script busy and rewrite the Sheet for nothing)
    const newBase = {
      s: Object.fromEntries(pl.students.map((x) => [x.name.trim().toLowerCase(), sSig(x)])),
      c: Object.fromEntries(pl.calls.map((x) => [ckey(x.student, x.date, x.time), RESULT(x.result)])),
    };
    const sheetHas = {
      s: Object.fromEntries([...rS].map(([k, x]) => [k, sSig(x)])),
      c: Object.fromEntries([...rC].map(([k, x]) => [k, RESULT(x.result)])),
    };
    const canon = (o) =>
      JSON.stringify(
        Object.keys(o)
          .sort()
          .map((k) => [k, o[k]]),
      );
    const same =
      canon(newBase.s) === canon(sheetHas.s) &&
      canon(newBase.c) === canon(sheetHas.c) &&
      !pl.delStudents.length &&
      !pl.delCalls.length;
    if (!same && (pl.students.length || pl.calls.length || pl.delStudents.length || pl.delCalls.length))
      await syncCall(pl, c);
    store.set(baseKey, JSON.stringify(newBase));
    if (changed && $('#modalWrap').hidden) render();
  } else {
    // older script on the Sheet: send everything like before (but never an empty list over real data)
    if (pl.students.length || pl.calls.length || store.get('yes.pushed.' + LS_KEY) === String(c.name).toLowerCase()) {
      await syncCall(pl, c);
      if (pl.students.length) store.set('yes.pushed.' + LS_KEY, String(c.name).toLowerCase());
    }
  }
}
