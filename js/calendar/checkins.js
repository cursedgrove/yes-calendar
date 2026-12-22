/*
 * calendar/checkins.js
 * Pull-outs shown as events on the calendar views.
 */
'use strict';

/* ======================================================================== check-ins on the calendar */
function checkinOccs(rs, re) {
  if (S.settings.showCheckins === false) return [];
  const out = [],
    end = addDays(re, 1);
  {
    for (const d of gradeDates(rs, re)) {
      const r = gradeRoundOf(d),
        s0 = r ? r.start : d;
      const ev = {
        id: 'grade-' + ymd(d),
        gradeDue: ymd(d),
        checkin: true,
        title: 'Grade check-ins due',
        all_day: true,
        calendar_id: null,
        start: ymd(s0),
        end: ymd(d),
        color: S.settings.ciGrade || '#f9e2af',
        rrule: null,
        exdates: [],
        reminders: [],
        checklist: [],
        location: '',
        description: '',
        status: 'free',
        starred: false,
      };
      out.push({ ev, start: s0, end: addDays(d, 1), allDay: true, date: ymd(s0), key: ev.id });
    }
  }
  for (const c of M().calls) {
    const d = parseD(c.at);
    if (d < rs || d >= end) continue;
    const s = stuById(c.student_id);
    if (!s) continue;
    const came = c.outcome === 'reached';
    const ev = {
      id: 'ci-' + c.id,
      callId: c.id,
      checkin: true,
      title: came ? s.name : `${s.name} (didn't come in)`,
      all_day: false,
      calendar_id: null,
      start: ymdhm(d),
      end: ymdhm(addMin(d, 15)),
      color: came ? S.settings.ciCame || '#a6e3a1' : S.settings.ciNo || '#fab387',
      rrule: null,
      exdates: [],
      reminders: [],
      checklist: [],
      location: typeof psClassAt === 'function' ? psClassAt(s, d) : '',
      description: '',
      status: 'free',
      starred: false,
    };
    out.push({ ev, start: d, end: addMin(d, 15), allDay: false, date: ymd(d), key: ev.id });
  }
  // who's scheduled next: 2 weeks after they came in (or the day picked when they missed). Only upcoming days:
  // today's and overdue students are on the Mentoring tab, not piled onto today.
  const today = startOfDay(new Date());
  for (const s of M().students) {
    if (s.active === false) continue;
    const d = nextDue(s);
    if (!d || d <= today || d < rs || d >= end) continue;
    const ev = {
      id: 'due-' + s.id,
      dueFor: s.id,
      checkin: true,
      title: s.name,
      all_day: true,
      calendar_id: null,
      start: ymd(d),
      end: ymd(d),
      color: S.settings.ciNext || '#cdd6f4',
      rrule: null,
      exdates: [],
      reminders: [],
      checklist: [],
      location: '',
      description: '',
      status: 'free',
      starred: false,
    };
    out.push({ ev, start: d, end: addDays(d, 1), allDay: true, date: ymd(d), key: ev.id });
  }
  for (const c of closures()) {
    if (S.events.some((e) => e.all_day && e.start === c.start && e.end === c.end && /no school/i.test(e.title)))
      continue; // the school calendar already shows it
    const a = parseD(c.start),
      b = parseD(c.end);
    if (b < rs || a > re) continue;
    const ev = {
      id: 'closed-' + c.start,
      closedRange: true,
      checkin: true,
      title: `IYT room closed${c.label ? ' (' + c.label + ')' : ''}`,
      all_day: true,
      calendar_id: null,
      start: c.start,
      end: c.end,
      color: '#9e9e9e',
      rrule: null,
      exdates: [],
      reminders: [],
      checklist: [],
      location: '',
      description: '',
      status: 'free',
      starred: false,
    };
    out.push({ ev, start: a, end: addDays(b, 1), allDay: true, date: c.start, key: ev.id });
  }
  return out;
}

/* ---------- speed: while one screen is being drawn, answers that can't change during the draw are worked out once ----------
   (the mentor list, goals, closed days, sync settings...). Outside a draw everything is computed fresh. */
let FRAME = null;
function inFrame(fn) {
  return function (...a) {
    if (FRAME) return fn.apply(this, a);
    FRAME = new Map();
    try {
      return fn.apply(this, a);
    } finally {
      FRAME = null;
    }
  };
}
function frameMemo(key, fn) {
  if (!FRAME) return fn();
  if (!FRAME.has(key)) FRAME.set(key, fn());
  return FRAME.get(key);
}
