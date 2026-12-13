/*
 * features/ical.js
 * Export to / import from .ics calendar files.
 */
'use strict';

/* ---------- iCalendar export ---------- */
const WD2 = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const icsEsc = (s) =>
  (s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '',
    len = 0,
    max = 75;
  for (const ch of line) {
    const l = enc.encode(ch).length;
    if (len + l > max) {
      out.push(cur);
      cur = '';
      len = 0;
      max = 74;
    }
    cur += ch;
    len += l;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const icsDT = (s, ad) => (ad ? ';VALUE=DATE:' + s.slice(0, 10).replace(/-/g, '') : ':' + s.replace(/[-:]/g, '') + '00');
function rruleStr(rr, ev) {
  const p = ['FREQ=' + rr.freq.toUpperCase()];
  if ((+rr.interval || 1) > 1) p.push('INTERVAL=' + rr.interval);
  if (rr.freq === 'weekly' && rr.byday?.length) p.push('BYDAY=' + rr.byday.map((x) => WD2[x]).join(','));
  if (rr.freq === 'monthly' && rr.monthly === 'nth') {
    const b = parseD(ev.start),
      n = Math.floor((b.getDate() - 1) / 7) + 1;
    p.push(`BYDAY=${n === 5 ? -1 : n}${WD2[b.getDay()]}`);
  }
  if (rr.until) p.push('UNTIL=' + rr.until.replace(/-/g, '') + (ev.all_day ? '' : 'T235959'));
  else if (rr.count) p.push('COUNT=' + rr.count);
  return 'RRULE:' + p.join(';');
}
function buildICS(name, events) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OUR Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:' + icsEsc(name),
  ];
  if (tz) L.push('X-WR-TIMEZONE:' + tz);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const byId = new Map(events.map((e) => [e.id, e]));
  const calName = (id) => DB.calendars.find((c) => c.id === id)?.name || '';
  for (const ev of events) {
    const parent = ev.parent_id ? byId.get(ev.parent_id) : null;
    L.push('BEGIN:VEVENT', `UID:orbit-${parent ? parent.id : ev.id}@orbit-calendar`, 'DTSTAMP:' + stamp);
    if (ev.all_day) {
      L.push('DTSTART' + icsDT(ev.start, true), 'DTEND' + icsDT(ymd(addDays(parseD(ev.end), 1)), true));
    } else L.push('DTSTART' + icsDT(ev.start, false), 'DTEND' + icsDT(ev.end, false));
    if (parent && ev.orig_date)
      L.push(
        'RECURRENCE-ID' + icsDT(parent.all_day ? ev.orig_date : ev.orig_date + parent.start.slice(10), parent.all_day),
      );
    L.push('SUMMARY:' + icsEsc(ev.title));
    if (ev.location) L.push('LOCATION:' + icsEsc(ev.location));
    let desc = ev.description || '';
    if (ev.checklist?.length)
      desc += (desc ? '\n\n' : '') + ev.checklist.map((c) => (c.done ? '[x] ' : '[ ] ') + c.text).join('\n');
    if (desc) L.push('DESCRIPTION:' + icsEsc(desc));
    if (ev.rrule) {
      L.push(rruleStr(ev.rrule, ev));
      for (const x of ev.exdates || []) L.push('EXDATE' + icsDT(ev.all_day ? x : x + ev.start.slice(10), ev.all_day));
    }
    if (ev.status === 'free') L.push('TRANSP:TRANSPARENT');
    if (calName(ev.calendar_id)) L.push('CATEGORIES:' + icsEsc(calName(ev.calendar_id)));
    for (const m of ev.reminders || [])
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(ev.title), `TRIGGER:-PT${m}M`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}

/* ---------- iCalendar import ---------- */
const icsUnesc = (s) => s.replace(/\\([nN,;\\])/g, (m, c) => (/[nN]/.test(c) ? '\n' : c));
function tzOffsetMin(tz, utcMs) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - utcMs) / 60000;
}
function parseIcsDT(pd, val) {
  val = val.trim();
  if (pd.VALUE === 'DATE' || /^\d{8}$/.test(val))
    return [`${val.slice(0, 4)}-${val.slice(4, 6)}-${val.slice(6, 8)}`, true];
  const m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/);
  if (!m) throw new Error('bad date');
  const parts = [+m[1], +m[2] - 1, +m[3], +m[4], +m[5]];
  let d;
  if (m[7] === 'Z') d = new Date(Date.UTC(...parts));
  else if (pd.TZID) {
    try {
      const tz = pd.TZID.replace(/"/g, ''),
        guess = Date.UTC(...parts);
      let utc = guess - tzOffsetMin(tz, guess) * 60000;
      utc = guess - tzOffsetMin(tz, utc) * 60000;
      d = new Date(utc);
    } catch {
      d = new Date(...parts);
    }
  } else d = new Date(...parts);
  return [ymdhm(d), false];
}
function parseIcsDuration(v) {
  const m = v.trim().match(/^[+-]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 60;
  const [w, d, h, mi, s] = m.slice(1).map((x) => +x || 0);
  return w * 10080 + d * 1440 + h * 60 + mi + Math.floor(s / 60);
}
function parseIcsRrule(val) {
  const p = Object.fromEntries(
    val
      .split(';')
      .filter((x) => x.includes('='))
      .map((x) => x.split('=')),
  );
  const freq = (p.FREQ || '').toLowerCase();
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return null;
  const rr = { freq, interval: +p.INTERVAL || 1, byday: [], monthly: 'day', until: null, count: 0 };
  for (const tok of (p.BYDAY || '').split(',')) {
    const m = tok.trim().match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/);
    if (m) {
      rr.byday.push(WD2.indexOf(m[2]));
      if (m[1] && freq === 'monthly') rr.monthly = 'nth';
    }
  }
  if (freq !== 'weekly') rr.byday = [];
  if (p.UNTIL) rr.until = `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`;
  if (p.COUNT) rr.count = +p.COUNT;
  return rr;
}
function importICS(calId, text) {
  const lines = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^[ \t]/.test(raw) && lines.length) lines[lines.length - 1] += raw.slice(1);
    else lines.push(raw);
  }
  const items = [];
  let cur = null,
    inAlarm = false;
  for (const ln of lines) {
    const t = ln.trim();
    if (t === 'BEGIN:VEVENT') {
      cur = { props: {}, exdate: [], alarms: [] };
      continue;
    }
    if (t === 'END:VEVENT') {
      if (cur) items.push(cur);
      cur = null;
      continue;
    }
    if (!cur) continue;
    if (t.startsWith('BEGIN:VALARM')) {
      inAlarm = true;
      continue;
    }
    if (t.startsWith('END:VALARM')) {
      inAlarm = false;
      continue;
    }
    const ci = ln.indexOf(':');
    if (ci < 0) continue;
    const [name, ...params] = ln.slice(0, ci).split(';'),
      val = ln.slice(ci + 1);
    const pd = Object.fromEntries(
      params.filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]),
    );
    const N = name.toUpperCase();
    if (inAlarm) {
      if (N === 'TRIGGER' && val.startsWith('-')) {
        const mins = parseIcsDuration(val);
        if (mins >= 0 && mins <= 40320) cur.alarms.push(mins);
      }
      continue;
    }
    if (N === 'EXDATE') cur.exdate.push(...val.split(',').map((v) => [pd, v]));
    else cur.props[N] = [pd, val];
  }
  const byUid = new Map(),
    overrides = [];
  let created = 0;
  const get = (p, k) => (p[k] ? p[k][1] : '');
  for (const it of items) {
    const p = it.props;
    if (!p.DTSTART) continue;
    let start, allday, end;
    try {
      [start, allday] = parseIcsDT(...p.DTSTART);
      if (p.DTEND) {
        [end] = parseIcsDT(...p.DTEND);
        if (allday) {
          end = ymd(addDays(parseD(end.slice(0, 10)), -1));
          if (end < start) end = start;
        } else if (end.length === 10) end += start.slice(10);
      } else if (p.DURATION) {
        const mins = parseIcsDuration(p.DURATION[1]);
        end = allday
          ? ymd(addDays(parseD(start), Math.max(0, Math.round(mins / 1440) - 1)))
          : ymdhm(addMin(parseD(start), mins));
      } else end = allday ? start : ymdhm(addMin(parseD(start), 60));
    } catch {
      continue;
    }
    const ex = [];
    for (const [pd, v] of it.exdate) {
      try {
        ex.push(parseIcsDT(pd, v)[0].slice(0, 10));
      } catch {
        /* skip */
      }
    }
    const body = {
      calendar_id: calId,
      title: icsUnesc(get(p, 'SUMMARY')),
      start,
      end,
      all_day: allday,
      location: icsUnesc(get(p, 'LOCATION')),
      description: icsUnesc(get(p, 'DESCRIPTION')),
      rrule: p.RRULE ? parseIcsRrule(p.RRULE[1]) : null,
      exdates: ex,
      reminders: it.alarms,
      status: get(p, 'TRANSP') === 'TRANSPARENT' ? 'free' : 'busy',
    };
    const uid = get(p, 'UID');
    if (p['RECURRENCE-ID']) {
      let rid = null;
      try {
        rid = parseIcsDT(...p['RECURRENCE-ID'])[0].slice(0, 10);
      } catch {
        /* skip */
      }
      overrides.push([uid, rid, body]);
      continue;
    }
    try {
      const e = { id: nid(), ...cleanEvent(body), created: nowStamp(), updated: nowStamp() };
      DB.events.push(e);
      created++;
      if (uid) byUid.set(uid, e);
    } catch {
      /* skip bad event */
    }
  }
  for (const [uid, rid, body] of overrides) {
    const parent = byUid.get(uid);
    if (parent && rid) {
      parent.exdates = [...new Set([...parent.exdates, rid])].sort();
      body.parent_id = parent.id;
      body.orig_date = rid;
    }
    body.rrule = null;
    try {
      DB.events.push({ id: nid(), ...cleanEvent(body), created: nowStamp(), updated: nowStamp() });
      created++;
    } catch {
      /* skip */
    }
  }
  return created;
}
