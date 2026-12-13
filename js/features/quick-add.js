/*
 * features/quick-add.js
 * Quick add: "lunch fri 1pm".
 */
'use strict';

/* ======================================================================== quick add (natural language) */
const WDN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const monIdx = (s) =>
  ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
    s.slice(0, 3).toLowerCase(),
  );
function mkDate(y, m, d) {
  const t = startOfDay(new Date());
  if (y && y < 100) y += 2000;
  if (m < 0 || m > 11 || d < 1 || d > 31) return null;
  let r = new Date(y || t.getFullYear(), m, d);
  if (!y && r < addDays(t, -30)) r = new Date(t.getFullYear() + 1, m, d);
  return r;
}
const DATE_BODIES = [
  [
    '(today|tonight)',
    (m, c) => {
      if (/tonight/i.test(m[1])) c.tonight = true;
      return startOfDay(new Date());
    },
  ],
  ['(tomorrow|tmrw|tmr)', () => addDays(startOfDay(new Date()), 1)],
  [
    'in\\s+(\\d+)\\s+(days?|weeks?|months?)',
    (m) => {
      const n = +m[1],
        t = startOfDay(new Date());
      return /^w/i.test(m[2])
        ? addDays(t, 7 * n)
        : /^m/i.test(m[2])
          ? new Date(t.getFullYear(), t.getMonth() + n, t.getDate())
          : addDays(t, n);
    },
  ],
  [
    '(next\\s+|this\\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)',
    (m) => {
      const wd = WDN.indexOf(m[2].slice(0, 3).toLowerCase()),
        t = startOfDay(new Date());
      let diff = (wd - t.getDay() + 7) % 7;
      if (m[1] && /next/i.test(m[1]) && diff === 0) diff = 7;
      return addDays(t, diff);
    },
  ],
  ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', (m) => mkDate(+m[3] || null, +m[1] - 1, +m[2])],
  [MON_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', (m) => mkDate(+m[3] || null, monIdx(m[1]), +m[2])],
  [
    '(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON_RE + '(?:,?\\s+(\\d{4}))?',
    (m) => mkDate(+m[3] || null, monIdx(m[2]), +m[1]),
  ],
];
const TP = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.|a|p)?';
function toMin(h, mm, ap) {
  h = +h;
  mm = +(mm || 0);
  if (h > 24 || mm > 59) return null;
  ap = (ap || '').toLowerCase();
  if (ap.startsWith('p') && h < 12) h += 12;
  else if (ap.startsWith('a') && h === 12) h = 0;
  return h * 60 + mm;
}
function parseQuick(input, forceTask = false) {
  const c = { s: ' ' + input.trim() + ' ', kind: forceTask ? 'task' : 'event' };
  const take = (re, fn) => {
    const m = c.s.match(re);
    if (m) {
      c.s = c.s.replace(m[0], ' ');
      fn(m);
      return true;
    }
    return false;
  };
  take(/^\s*(?:todo|task)\s*[:\-]?\s/i, () => {
    c.kind = 'task';
  });
  take(/\s#([\w-]+)(?=\s)/, (m) => {
    const cal = S.calendars.find((x) => x.name.toLowerCase().replace(/\s+/g, '').startsWith(m[1].toLowerCase()));
    if (cal) c.cal = cal;
  });
  take(/\s(!{1,3})(?=\s)/, (m) => {
    c.priority = m[1].length;
  });
  take(
    /\s(?:every|each)\s+(other\s+week|day|weekday|weekdays|week|month|year|(?:(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|sday|nesday|rsday|urday)?s?(?:\s*(?:,|and|&)\s*|\s+)?)+)(?=\s)/i,
    (m) => {
      const w = m[1].toLowerCase().trim();
      if (w === 'day') c.rr = { freq: 'daily', interval: 1 };
      else if (w.startsWith('weekday')) c.rr = { freq: 'weekly', interval: 1, byday: [1, 2, 3, 4, 5] };
      else if (w === 'week') c.rr = { freq: 'weekly', interval: 1 };
      else if (w.startsWith('other')) c.rr = { freq: 'weekly', interval: 2 };
      else if (w === 'month') c.rr = { freq: 'monthly', interval: 1 };
      else if (w === 'year') c.rr = { freq: 'yearly', interval: 1 };
      else
        c.rr = {
          freq: 'weekly',
          interval: 1,
          byday: [...new Set((w.match(/sun|mon|tue|wed|thu|fri|sat/g) || []).map((x) => WDN.indexOf(x)))].sort(),
        };
    },
  );
  take(/\sall[\s-]?day(?=\s)/i, () => {
    c.allDay = true;
  });
  take(/\sfor\s+(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)(?=\s)/i, (m) => {
    c.dur = parseFloat(m[1]) * (/^h/i.test(m[2]) ? 60 : 1);
  });
  const takeIf = (re, cond, fn) => {
    for (const m of c.s.matchAll(new RegExp(re, 'gi'))) {
      if (cond(m)) {
        c.s = c.s.slice(0, m.index) + ' ' + c.s.slice(m.index + m[0].length);
        fn(m);
        return true;
      }
    }
    return false;
  };
  takeIf(
    `\\s(?:at\\s+|@\\s*|from\\s+)?${TP}\\s*(?:-|–|to|until|till)\\s*${TP}(?=\\s)`,
    (m) => !!(m[2] || m[3] || m[5] || m[6]),
    (m) => {
      const e = toMin(m[4], m[5], m[6]);
      let s = toMin(m[1], m[2], m[3] || m[6]);
      if (!m[3] && m[6] && s > e) s = toMin(m[1], m[2], /^p/i.test(m[6]) ? 'am' : 'pm');
      if (s != null && e != null) {
        c.sMin = s;
        c.eMin = e;
      }
    },
  );
  if (c.sMin == null)
    takeIf(
      `\\s(?:at\\s+|@\\s*)?${TP}(?=\\s)`,
      (m) => !!(m[2] || m[3]),
      (m) => {
        c.sMin = toMin(m[1], m[2], m[3]);
      },
    );
  if (c.sMin == null)
    take(/\s(?:at|@)\s*(\d{1,2})(?=\s)/i, (m) => {
      const h = +m[1];
      if (h >= 1 && h <= 12) c.sMin = (h <= 7 ? h + 12 : h === 12 ? 12 : h) * 60;
    });
  if (c.sMin == null)
    take(/\s(?:at\s+)?(noon|midnight|morning|afternoon|evening)(?=\s)/i, (m) => {
      c.sMin = { noon: 720, midnight: 0, morning: 540, afternoon: 840, evening: 1080 }[m[1].toLowerCase()];
    });
  const findDate = (prefix) => {
    for (const [body, fn] of DATE_BODIES) {
      const m = c.s.match(new RegExp(prefix + body + '(?=\\s)', 'i'));
      if (m) {
        const d = fn(m, c);
        if (d) {
          c.s = c.s.replace(m[0], ' ');
          return d;
        }
      }
    }
    return null;
  };
  // dates: first find ranges "X to Y"
  c.date = findDate('\\s(?:on\\s+)?');
  if (c.date) c.endDate = findDate('\\s(?:to|until|till|through|thru|-|–)\\s+');
  take(/\s(?:at\s+(?=[A-Z0-9])|@\s*)(.+?)\s*$/, (m) => {
    if (c.s.trim()) c.loc = m[1].trim();
    else c.s = ' ' + m[0];
  });
  c.title = c.s.replace(/\s+/g, ' ').trim();
  const today = startOfDay(new Date());

  if (c.kind === 'task') {
    return {
      kind: 'task',
      title: c.title || input.trim(),
      due: c.date ? ymd(c.date) : '',
      due_time: c.date && c.sMin != null ? `${pad(Math.floor(c.sMin / 60) % 24)}:${pad(c.sMin % 60)}` : '',
      priority: c.priority || 0,
    };
  }
  let date = c.date;
  if (!date && c.rr?.byday?.length) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      if (c.rr.byday.includes(d.getDay())) {
        date = d;
        break;
      }
    }
  }
  if (c.tonight && c.sMin == null) c.sMin = 1140;
  const allDay = c.sMin == null && (c.allDay || !!date || !!c.endDate || !!c.rr);
  let start, end;
  if (allDay) {
    start = date || today;
    end = c.endDate && c.endDate >= start ? c.endDate : start;
  } else if (c.sMin == null) {
    start = nextSlot();
    if (date)
      start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), start.getHours(), start.getMinutes());
    end = addMin(start, c.dur || +S.settings.defaultDuration || 60);
  } else {
    const d = date || today;
    start = addMin(d, c.sMin);
    if (c.eMin != null) {
      let e = c.eMin;
      if (e <= c.sMin) e += 1440;
      end = addMin(d, e);
    } else end = addMin(start, c.dur || +S.settings.defaultDuration || 60);
    if (c.endDate && c.endDate > d)
      end = new Date(
        c.endDate.getFullYear(),
        c.endDate.getMonth(),
        c.endDate.getDate(),
        end.getHours(),
        end.getMinutes(),
      );
  }
  return {
    kind: 'event',
    title: c.title || '(No title)',
    start,
    end,
    allDay,
    rrule: c.rr ? { byday: [], monthly: 'day', until: null, count: 0, ...c.rr } : null,
    location: c.loc || '',
    cal: c.cal,
  };
}
function quickPreview(q) {
  if (q.kind === 'task')
    return `☐ Task <b>${esc(q.title)}</b>${q.due ? ' · due ' + fmtDateShort(parseD(q.due)) + (q.due_time ? ' ' + fmtTime(parseD(q.due + 'T' + q.due_time)) : '') : ''}${q.priority ? ' · ' + '!'.repeat(q.priority) : ''}`;
  let w = q.allDay
    ? sameDay(q.start, q.end)
      ? `${fmtDateShort(q.start)} · all day`
      : `${fmtDateShort(q.start)} – ${fmtDateShort(q.end)}`
    : `${fmtDateShort(q.start)} · ${fmtTime(q.start)} – ${fmtTime(q.end)}`;
  const tmp = { start: q.allDay ? ymd(q.start) : ymdhm(q.start), rrule: q.rrule };
  return `<b>${esc(q.title)}</b> · ${w}${q.rrule ? ' · ↻ ' + esc(rruleText(tmp).toLowerCase()) : ''}${q.location ? ' · 📍 ' + esc(q.location) : ''} · ${esc((q.cal || calById(defaultCalId()))?.name || '')}<br><span class="sm">enter = add, shift+enter = more options</span>`;
}
function quickToEvent(q) {
  return {
    title: q.title,
    calendar_id: (q.cal || calById(defaultCalId())).id,
    all_day: q.allDay,
    start: q.allDay ? ymd(q.start) : ymdhm(q.start),
    end: q.allDay ? ymd(q.end) : ymdhm(q.end),
    rrule: q.rrule,
    location: q.location,
    reminders: !q.allDay && +S.settings.defaultReminder >= 0 ? [+S.settings.defaultReminder] : [],
  };
}
