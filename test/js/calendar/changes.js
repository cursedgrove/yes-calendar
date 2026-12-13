/*
 * calendar/changes.js
 * Changing events ("this one or all?"), undo.
 */
'use strict';

/* ======================================================================== changes, scope, undo */
const EVENT_FIELDS = [
  'calendar_id',
  'title',
  'start',
  'end',
  'all_day',
  'location',
  'description',
  'color',
  'rrule',
  'exdates',
  'reminders',
  'checklist',
  'parent_id',
  'orig_date',
  'status',
  'starred',
];
const pickEvent = (ev) => {
  const o = {};
  for (const k of EVENT_FIELDS) o[k] = clone(ev[k] ?? null);
  return o;
};

async function tx(label, fn) {
  const log = [];
  const t = {
    post: async (d) => {
      const r = await api('POST', 'events', d);
      log.push({ op: 'post', id: r.id });
      return r;
    },
    put: async (id, d) => {
      const orig = S.events.find((e) => e.id === id);
      log.push({ op: 'put', id, orig: clone(orig) });
      return api('PUT', 'events/' + id, d);
    },
    del: async (id) => {
      for (const ch of S.events.filter((e) => e.parent_id === id)) log.push({ op: 'del', orig: clone(ch) });
      log.push({ op: 'del', orig: clone(S.events.find((e) => e.id === id)) });
      return api('DELETE', 'events/' + id);
    },
  };
  try {
    await fn(t);
  } catch (e) {
    toast(e.message);
    await reload();
    return false;
  }
  await reload();
  toast(label, {
    undo: async () => {
      const map = {};
      for (const l of log.slice().reverse()) {
        if (l.op === 'post') await api('DELETE', 'events/' + l.id).catch(() => {});
        else if (l.op === 'put') await api('PUT', 'events/' + l.id, l.orig).catch(() => {});
        else if (l.orig) {
          const d = pickEvent(l.orig);
          if (d.parent_id && map[d.parent_id]) d.parent_id = map[d.parent_id];
          const r = await api('POST', 'events', d);
          map[l.orig.id] = r.id;
        }
      }
      await reload();
      toast('Undone');
    },
  });
  return true;
}
function askScope(title) {
  return new Promise((res) => {
    openModal(
      `<div class="m-head"><h2>${esc(title)}</h2></div><div class="m-body"><div class="scope-opts">
      <label><input type="radio" name="scope" value="this" checked> This event</label>
      <label><input type="radio" name="scope" value="following"> This and following events</label>
      <label><input type="radio" name="scope" value="all"> All events</label></div></div>
      <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>OK</button></div>`,
      'sm',
    );
    S.modalResolve = res;
    $('#modal [data-x]').onclick = () => closeModal();
    $('#modal [data-ok]').onclick = () => {
      const v = $('#modal input[name=scope]:checked').value;
      S.modalResolve = null;
      closeModal();
      res(v);
    };
    setTimeout(() => $('#modal [data-ok]').focus(), 30);
  });
}
function confirmBox(title, msg, ok = 'Delete') {
  return new Promise((res) => {
    openModal(
      `<div class="m-head"><h2>${esc(title)}</h2></div><div class="m-body"><p style="margin:0">${msg}</p></div><div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn ${ok === 'Delete' ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button></div>`,
      'sm',
    );
    S.modalResolve = (v) => res(!!v);
    $('#modal [data-x]').onclick = () => closeModal();
    $('#modal [data-ok]').onclick = () => {
      S.modalResolve = null;
      closeModal();
      res(true);
    };
  });
}
async function applyScoped(t, occ, scope, data) {
  const ev = occ.ev,
    baseDate = ev.start.slice(0, 10);
  if (scope === 'following' && occ.date === baseDate) scope = 'all';
  if (scope === 'this') {
    await t.post({ ...data, rrule: null, exdates: [], parent_id: ev.id, orig_date: occ.date });
    await t.put(ev.id, { ...pickEvent(ev), exdates: [...ev.exdates, occ.date] });
    return;
  }
  if (scope === 'all') {
    const shiftD = dayDiff(parseD(occ.date), parseD(data.start.slice(0, 10)));
    const span = dayDiff(parseD(data.start.slice(0, 10)), parseD(data.end.slice(0, 10)));
    const nsd = ymd(addDays(parseD(baseDate), shiftD)),
      ned = ymd(addDays(parseD(nsd), span));
    let rr = data.rrule;
    if (
      rr &&
      shiftD &&
      rr.freq === 'weekly' &&
      rr.byday?.length &&
      JSON.stringify(rr.byday) === JSON.stringify(ev.rrule?.byday)
    )
      rr = { ...rr, byday: [...new Set(rr.byday.map((x) => (((x + shiftD) % 7) + 7) % 7))].sort() };
    await t.put(ev.id, {
      ...data,
      rrule: rr,
      parent_id: null,
      orig_date: null,
      start: data.all_day ? nsd : nsd + data.start.slice(10),
      end: data.all_day ? ned : ned + data.end.slice(10),
      exdates: shiftD ? ev.exdates.map((x) => ymd(addDays(parseD(x), shiftD))) : ev.exdates,
    });
    return;
  }
  const occD = parseD(occ.date);
  let before = 0;
  if (ev.rrule.count)
    for (const d of iterDates(parseD(baseDate), ev.rrule)) {
      if (d >= occD || before > 50000) break;
      before++;
    }
  await t.put(ev.id, { ...pickEvent(ev), rrule: { ...ev.rrule, until: ymd(addDays(occD, -1)), count: 0 } });
  const rr = data.rrule ? { ...data.rrule } : null;
  if (rr && rr.count) rr.count = Math.max(1, rr.count - before);
  await t.post({
    ...data,
    rrule: rr,
    parent_id: null,
    orig_date: null,
    exdates: ev.exdates.filter((x) => x >= occ.date),
  });
}
async function moveOcc(o, ns, ne) {
  const ev = o.ev;
  if (ev.holiday) return render();
  if (ev.dueFor || ev.gradeDue || ev.closedRange || ev.gcal_id) return render();
  if (ev.checkin) {
    await api('PUT', 'calls/' + ev.callId, { at: ymdhm(ns) });
    await reload();
    return toast('Pull-out moved');
  }
  const data = {
    ...pickEvent(ev),
    start: o.allDay ? ymd(ns) : ymdhm(ns),
    end: o.allDay ? ymd(addDays(ne, -1)) : ymdhm(ne),
  };
  if (!ev.rrule) return tx('Event moved', (t) => t.put(ev.id, data));
  const scope = await askScope('Move repeating event');
  if (!scope) return render();
  return tx('Event moved', (t) => applyScoped(t, o, scope, data));
}
async function deleteOcc(o) {
  const ev = o.ev;
  closePopover();
  if (!ev.rrule) return tx('Event deleted', (t) => t.del(ev.id));
  const scope = await askScope('Delete repeating event');
  if (!scope) return;
  await tx('Event deleted', async (t) => {
    if (scope === 'all' || (scope === 'following' && o.date === ev.start.slice(0, 10))) await t.del(ev.id);
    else if (scope === 'this') await t.put(ev.id, { ...pickEvent(ev), exdates: [...ev.exdates, o.date] });
    else
      await t.put(ev.id, {
        ...pickEvent(ev),
        rrule: { ...ev.rrule, until: ymd(addDays(parseD(o.date), -1)), count: 0 },
      });
  });
}
