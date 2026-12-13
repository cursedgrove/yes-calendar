/*
 * calendar/recurrence.js
 * Repeating events.
 */
'use strict';

/* ======================================================================== recurrence */
function nthWeekday(y, m, wd, n) {
  if (n > 0) {
    const day = 1 + ((wd - new Date(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7;
    return day <= daysIn(y, m) ? new Date(y, m, day) : null;
  }
  const last = new Date(y, m, daysIn(y, m));
  return addDays(last, -((last.getDay() - wd + 7) % 7));
}
function* iterDates(base, rr) {
  const iv = Math.max(1, +rr.interval || 1);
  if (rr.freq === 'daily') {
    let d = base;
    for (;;) {
      yield d;
      d = addDays(d, iv);
    }
  }
  if (rr.freq === 'weekly') {
    const days = [...new Set((rr.byday && rr.byday.length ? rr.byday : [base.getDay()]).map(Number))].sort(
      (a, b) => a - b,
    );
    let ws = addDays(base, -base.getDay());
    for (;;) {
      for (const wd of days) {
        const d = addDays(ws, wd);
        if (d >= base) yield d;
      }
      ws = addDays(ws, 7 * iv);
    }
  }
  if (rr.freq === 'monthly') {
    const nth = rr.monthly === 'nth';
    let n = Math.floor((base.getDate() - 1) / 7) + 1;
    if (n === 5) n = -1;
    for (let k = 0; k < 100000; k++) {
      const t = new Date(base.getFullYear(), base.getMonth() + k * iv, 1),
        y = t.getFullYear(),
        m = t.getMonth();
      const d = nth
        ? nthWeekday(y, m, base.getDay(), n)
        : base.getDate() <= daysIn(y, m)
          ? new Date(y, m, base.getDate())
          : null;
      if (d && d >= base) yield d;
    }
    return;
  }
  if (rr.freq === 'yearly') {
    for (let k = 0; k < 100000; k++) {
      const y = base.getFullYear() + k * iv;
      if (base.getDate() <= daysIn(y, base.getMonth())) yield new Date(y, base.getMonth(), base.getDate());
    }
    return;
  }
  yield base;
}
function occurrences(ev, rs, re) {
  const base = parseD(ev.start.slice(0, 10)),
    span = dayDiff(base, parseD(ev.end.slice(0, 10)));
  const mk = (d) => {
    const start = ev.all_day ? d : parseD(ymd(d) + ev.start.slice(10));
    const end = ev.all_day ? addDays(d, span + 1) : parseD(ymd(addDays(d, span)) + ev.end.slice(10));
    return { ev, start, end, allDay: ev.all_day, date: ymd(d), key: ev.id + '|' + ymd(d) };
  };
  const out = [];
  if (!ev.rrule) {
    if (base <= re && addDays(base, span) >= rs) out.push(mk(base));
    return out;
  }
  const rr = ev.rrule,
    until = rr.until ? parseD(rr.until) : null,
    count = +rr.count || 0,
    ex = new Set(ev.exdates || []);
  let n = 0;
  for (const d of iterDates(base, rr)) {
    n++;
    if ((count && n > count) || (until && d > until) || d > re || n > 50000) break;
    if (addDays(d, span) >= rs && !ex.has(ymd(d))) out.push(mk(d));
  }
  return out;
}
function rruleText(ev) {
  const rr = ev.rrule;
  if (!rr) return '';
  const b = parseD(ev.start),
    iv = +rr.interval || 1;
  let t;
  if (rr.freq === 'daily') t = iv > 1 ? `Every ${iv} days` : 'Daily';
  else if (rr.freq === 'weekly') {
    const days = rr.byday?.length ? rr.byday : [b.getDay()];
    const names = days.join() === '1,2,3,4,5' ? 'weekdays' : days.map((x) => DAYS[x]).join(', ');
    t = (iv > 1 ? `Every ${iv} weeks` : 'Weekly') + ` on ${names}`;
  } else if (rr.freq === 'monthly') {
    const n = Math.floor((b.getDate() - 1) / 7) + 1;
    t =
      (iv > 1 ? `Every ${iv} months` : 'Monthly') +
      (rr.monthly === 'nth' ? ` on the ${n === 5 ? 'last' : ORD[n]} ${DAYS_L[b.getDay()]}` : ` on day ${b.getDate()}`);
  } else t = (iv > 1 ? `Every ${iv} years` : 'Annually') + ` on ${MONTHS[b.getMonth()]} ${b.getDate()}`;
  if (rr.until) t += `, until ${fmtDateShort(parseD(rr.until))}`;
  else if (rr.count) t += `, ${rr.count} times`;
  return t;
}

/* holidays (US) */
function holidaysForYear(y) {
  const nth = (m, wd, n) => nthWeekday(y, m, wd, n);
  return [
    [new Date(y, 0, 1), "New Year's Day"],
    [nth(0, 1, 3), 'Martin Luther King Jr. Day'],
    [new Date(y, 1, 14), "Valentine's Day"],
    [nth(1, 1, 3), "Presidents' Day"],
    [nth(4, 0, 2), "Mother's Day"],
    [nth(4, 1, -1), 'Memorial Day'],
    [nth(5, 0, 3), "Father's Day"],
    [new Date(y, 5, 19), 'Juneteenth'],
    [new Date(y, 6, 4), 'Independence Day'],
    [nth(8, 1, 1), 'Labor Day'],
    [nth(9, 1, 2), "Indigenous Peoples' Day"],
    [new Date(y, 9, 31), 'Halloween'],
    [new Date(y, 10, 11), 'Veterans Day'],
    [nth(10, 4, 4), 'Thanksgiving'],
    [new Date(y, 11, 24), 'Christmas Eve'],
    [new Date(y, 11, 25), 'Christmas Day'],
    [new Date(y, 11, 31), "New Year's Eve"],
  ];
}
function holidayOccs(rs, re) {
  const out = [];
  for (let y = rs.getFullYear(); y <= re.getFullYear(); y++) {
    for (const [d, name] of holidaysForYear(y)) {
      if (d < rs || d > re) continue;
      const ev = {
        id: 'hol-' + ymd(d),
        title: name,
        holiday: true,
        all_day: true,
        calendar_id: null,
        start: ymd(d),
        end: ymd(d),
        color: '',
        rrule: null,
        exdates: [],
        reminders: [],
        checklist: [],
        location: '',
        description: 'US holiday',
        status: 'free',
      };
      out.push({ ev, start: d, end: addDays(d, 1), allDay: true, date: ymd(d), key: ev.id });
    }
  }
  return out;
}

function occsInRange(rs, re, { includeHidden = false, holidays = true } = {}) {
  const vis = new Set(S.calendars.filter((c) => includeHidden || c.visible).map((c) => c.id));
  const all = [];
  for (const ev of S.events) if (vis.has(ev.calendar_id) && annVisible(ev)) all.push(...occurrences(ev, rs, re));
  if (holidays && S.settings.holidays) all.push(...holidayOccs(rs, re));
  if (holidays) all.push(...checkinOccs(rs, re));
  all.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  for (const o of all) S.occ.set(o.key, o);
  return all;
}
function occOnDay(o, d) {
  const ds = startOfDay(d),
    de = addDays(ds, 1);
  return o.start < de && (o.end > ds || (+o.end === +o.start && o.start >= ds));
}
const isAllDayish = (o) => o.allDay || o.end - o.start >= 86400000;
const tasksDue = (d) => S.tasks.filter((t) => t.due === ymd(d) && !(t.done && S.settings.declutter));
function busyMinutes(occs, d) {
  const ds = startOfDay(d),
    de = addDays(ds, 1);
  const iv = occs
    .filter((o) => !isAllDayish(o) && !o.ev.holiday && o.ev.status !== 'free' && o.start < de && o.end > ds)
    .map((o) => [Math.max(o.start, ds), Math.min(o.end, de)])
    .sort((a, b) => a[0] - b[0]);
  let tot = 0,
    cs = null,
    ce = null;
  for (const [s, e] of iv) {
    if (cs === null || s > ce) {
      if (cs !== null) tot += ce - cs;
      cs = s;
      ce = e;
    } else ce = Math.max(ce, e);
  }
  if (cs !== null) tot += ce - cs;
  return tot / 60000;
}
