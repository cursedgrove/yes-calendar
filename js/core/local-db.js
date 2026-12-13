/*
 * core/local-db.js
 * The calendar's own database in this browser (events, students, pull-outs) and its api() calls.
 */
'use strict';

/* ======================================================================== local backend
   This single-file edition has no server: everything is stored in this browser (localStorage). */
const VERSION = '1.1.0 (single file)';
// each page keeps its own copy of the data in this browser (test pages use their own keys: SITE.storage)
const LS_KEY = !window.YES_ADMIN
  ? `orbit.data${SITE.storage}.v1`
  : window.YES_ADMIN.it
    ? `orbit.it${SITE.storage}.v2`
    : window.YES_ADMIN.director
      ? `orbit.director${SITE.storage}.v1`
      : `orbit.admin${SITE.storage}.v3`;
const DEFAULT_SETTINGS = {
  theme: 'iyt',
  weekStart: 0,
  defaultDuration: 60,
  timeFormat: '12',
  showWeekends: true,
  weekNumbers: false,
  workStart: 9,
  workEnd: 17,
  dayStartHour: 7,
  holidays: true,
  defaultReminder: 10,
  declutter: false,
  colors: {},
  ciCame: '#a6e3a1',
  ciNo: '#fab387',
  ciDue: '#89b4fa',
  ciNext: '#cdd6f4',
  ciGrade: '#f9e2af',
  showCheckins: true,
  decor: 'animated',
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/,
  DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
  TIME_RE = /^\d{2}:\d{2}$/,
  COLOR_RE = /^#[0-9a-fA-F]{6}$/;
let STORAGE_OK = true;

const nextFriday = () => {
  const t = new Date();
  return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + ((5 - t.getDay() + 7) % 7)));
};
const MENTOR_DEF = () => ({
  students: [],
  calls: [],
  grades: [],
  settings: {
    dailyGoal: 10,
    weeklyGoal: 50,
    countMode: 'reached',
    doneMode: 'reached',
    everyDays: 14,
    gradeEvery: 14,
    gradeAnchor: '2026-11-13',
    gradeLast: '2026-11-13',
    gradeFix1: true,
    gradeFix2: true,
    goalFix3: true,
    goalFix4: true,
    goalFix5: true,
    closures: [{ start: '2026-11-23', end: '2026-11-27', label: 'Thanksgiving week' }],
  },
});
function gradeFix(st) {
  if (!st.goalFix3) {
    st.dailyGoal = 10;
    st.weeklyGoal = 50;
    st.countMode = 'reached';
    st.goalFix3 = true;
  } // IYT goal: 10 students in a day
  st.goalFix4 = true;
  if (!st.goalFix5) {
    st.countMode = 'reached';
    st.goalFix5 = true;
  } // the goal is 10 students who came in a day (no-shows don't count)
  // an "I did them" pressed early (Nov 14 - Dec 7) didn't really finish a round: back to the last real one
  st.gradeFix2 = true;
  if (!st.gradeFix1) {
    st.gradeAnchor = '2026-11-13';
    st.gradeLast = '2026-11-13';
    st.gradeFix1 = true;
  }
  return st;
}
const nameKey = (n) =>
  String(n || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z' ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
// the same student loaded twice (e.g. the planner and the sync both loaded them): fold the copies into one
function dedupeMentor(m) {
  const keep = new Map(),
    alias = new Map();
  for (const s of m.students.slice().sort((a, b) => a.id - b.id)) {
    if (s.src) continue;
    const k = nameKey(s.name) + '|' + nameKey(s.mentor);
    const k0 = keep.get(k);
    if (!k0) {
      keep.set(k, s);
      continue;
    }
    for (const f of Object.keys(s)) if ((k0[f] === '' || k0[f] == null) && s[f] !== '' && s[f] != null) k0[f] = s[f];
    if ((s.nextSet || '') > (k0.nextSet || '')) {
      k0.nextAt = s.nextAt;
      k0.nextSet = s.nextSet;
    }
    if ((s.absentOn || '') > (k0.absentOn || '')) k0.absentOn = s.absentOn;
    if (s.active !== false) k0.active = true;
    alias.set(s.id, k0.id);
  }
  if (!alias.size && m.calls.length === new Set(m.calls.map((c) => c.student_id + '|' + c.at)).size) return m;
  m.students = m.students.filter((s) => !alias.has(s.id));
  const seen = new Map();
  for (const c of m.calls
    .slice()
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')) || b.id - a.id)) {
    if (alias.has(c.student_id)) c.student_id = alias.get(c.student_id);
    const k = c.student_id + '|' + c.at;
    if (!seen.has(k)) seen.set(k, c);
  }
  const ok = new Set([...seen.values()].map((c) => c.id));
  m.calls = m.calls.filter((c) => ok.has(c.id));
  m.grades.forEach((g) => {
    if (alias.has(g.student_id)) g.student_id = alias.get(g.student_id);
  });
  return m;
}
function fixMentor(m) {
  const d = MENTOR_DEF();
  if (!m || typeof m !== 'object') return d;
  return dedupeMentor({
    students: Array.isArray(m.students)
      ? m.students.filter((x) => x && x.id).map(({ guardian, guardian_phone, ...x }) => x)
      : [],
    calls: Array.isArray(m.calls)
      ? m.calls
          .filter((x) => x && x.id)
          .map((x) => ({
            ...x,
            notes: '',
            method: 'in-person',
            outcome: x.outcome === 'reached' ? 'reached' : 'no-show',
          }))
      : [],
    grades: Array.isArray(m.grades)
      ? m.grades.filter((x) => x && x.id && x.student_id && DATE_RE.test(x.period || ''))
      : [],
    settings: gradeFix({
      ...d.settings,
      ...(m.settings || {}),
      goalFix3: !!(m.settings && m.settings.goalFix3),
      goalFix4: !!(m.settings && m.settings.goalFix4),
      goalFix5: !!(m.settings && m.settings.goalFix5),
      gradeFix2: !!(m.settings && m.settings.gradeFix2),
    }),
  });
}

/* Modesto City Schools 2026-2027 academic calendar (dates for 9-12 / all grades). Starred = red "important" dates. */
const MCS_2627 = [
  ['2026-08-11', '', 'First day of school', 1],
  ['2026-08-26', '', 'Collaboration day (minimum day)'],
  ['2026-08-27', '', 'Back-to-School Night 9-12 (minimum day)'],
  ['2026-09-07', '', 'Labor Day (no school)'],
  ['2026-10-09', '', 'End of 1st quarter (minimum day)'],
  ['2026-11-04', '', 'Collaboration day (minimum day)'],
  ['2026-11-11', '', 'Veterans Day (no school)'],
  ['2026-11-25', '', 'Day before Thanksgiving (minimum day)'],
  ['2026-11-26', '2026-11-27', 'Thanksgiving holiday (no school)'],
  ['2026-12-16', '2026-12-18', 'Finals week 9-12 (finals schedule)', 1],
  ['2026-12-18', '', 'End of 2nd quarter / last day before winter break'],
  ['2026-12-21', '2027-01-08', 'Winter break (no school)'],
  ['2027-01-11', '', 'Classes resume', 1],
  ['2027-01-18', '', 'MLK Day (no school)'],
  ['2027-01-27', '', 'Collaboration day (minimum day)'],
  ['2027-02-04', '', '9-12 Open House / 8th grade parent night (minimum day)'],
  ['2027-02-08', '', 'Holiday (no school)'],
  ['2027-02-15', '', "Presidents' Day (no school)"],
  ['2027-03-12', '', 'End of 3rd quarter (minimum day)'],
  ['2027-03-22', '2027-03-29', 'Spring break (no school)'],
  ['2027-05-05', '', 'Collaboration day (minimum day)'],
  ['2027-05-25', '2027-05-27', 'Finals week 9-12 (finals schedule)', 1],
  ['2027-05-27', '', 'Last day of school / end of 4th quarter', 1],
];
const MCS_COLLAB = [
  '2026-09-02',
  '2026-09-09',
  '2026-09-16',
  '2026-09-23',
  '2026-09-30',
  '2026-10-07',
  '2026-10-14',
  '2026-10-21',
  '2026-10-28',
  '2026-12-02',
  '2026-12-09',
  '2027-02-03',
  '2027-02-10',
  '2027-02-17',
  '2027-02-24',
  '2027-03-03',
  '2027-03-10',
  '2027-03-17',
  '2027-04-07',
  '2027-04-14',
  '2027-04-21',
  '2027-04-28',
];
// days with no school (the IYT room is closed too), on top of the Thanksgiving week closure
const MCS_CLOSED = [
  ['2026-09-07', '2026-09-07', 'Labor Day'],
  ['2026-11-11', '2026-11-11', 'Veterans Day'],
  ['2026-12-21', '2027-01-08', 'Winter break'],
  ['2027-01-18', '2027-01-18', 'MLK Day'],
  ['2027-02-08', '2027-02-08', 'Holiday'],
  ['2027-02-15', '2027-02-15', "Presidents' Day"],
  ['2027-03-22', '2027-03-29', 'Spring break'],
];
function addSchoolCalendar(d) {
  if (d.settings.mcs2627) return d;
  d.settings.mcs2627 = true;
  const id = d.nextId++,
    st = (() => {
      const n = new Date();
      return `${ymd(n)}T${hm(n)}:${pad(n.getSeconds())}`;
    })();
  d.calendars.push({ id, name: 'MCS school calendar', color: '#e8a33d', visible: true, position: d.calendars.length });
  const add = (start, end, title, star) =>
    d.events.push({
      location: '',
      description: '',
      color: '',
      rrule: null,
      exdates: [],
      reminders: [],
      checklist: [],
      parent_id: null,
      orig_date: null,
      id: d.nextId++,
      title,
      all_day: true,
      start,
      end: end || start,
      calendar_id: id,
      status: 'free',
      starred: !!star,
      created: st,
      updated: st,
    });
  for (const [a, b, t, s] of MCS_2627) add(a, b, t, s);
  for (const a of MCS_COLLAB) add(a, '', 'Collaboration day (minimum day)');
  const cl = d.mentor.settings.closures || (d.mentor.settings.closures = []);
  for (const [start, end, label] of MCS_CLOSED)
    if (!cl.some((c) => c.start <= start && c.end >= end)) cl.push({ start, end, label });
  cl.sort((a, b) => a.start.localeCompare(b.start));
  return d;
}
function freshDB() {
  return {
    mentor: MENTOR_DEF(),
    v: 1,
    nextId: 4,
    settings: { ...DEFAULT_SETTINGS, styleV2: true },
    calendars: [
      { id: 1, name: 'Personal', color: '#89b4fa', visible: true, position: 0 },
      { id: 2, name: 'School', color: '#a6e3a1', visible: true, position: 1 },
      { id: 3, name: 'Work', color: '#fab387', visible: true, position: 2 },
    ],
    events: [],
    tasks: [],
  };
}
function seedLists(lists) {
  const db = freshDB(),
    stamp = () => ymdhm(new Date()) + ':00';
  db.calendars.push({ id: 4, name: 'Mentoring', color: '#cba6f7', visible: true, position: 3 });
  db.nextId = 5;
  for (const L of lists) {
    const byName = new Map();
    for (const s of L.roster) {
      const st = {
        id: db.nextId++,
        phone: '',
        email: '',
        every: '',
        active: true,
        flagged: false,
        created: stamp(),
        notes: '',
        ...s,
        mentor: L.owner || s.mentor || L.name,
      };
      if (L.src) st.src = L.src;
      db.mentor.students.push(st);
      byName.set(st.name.toLowerCase(), st);
    }
    for (const c of L.checkins) {
      let s = byName.get(c.name.toLowerCase());
      if (!s) {
        if (!L.keepUnknown) continue;
        s = {
          id: db.nextId++,
          name: c.name,
          idnum: '',
          period: '',
          classes: '',
          room: '',
          teacher: '',
          phone: '',
          email: '',
          grade: '',
          school: 'Grace M. Davis High School',
          mentor: L.owner || L.name,
          notes: 'Not on the current roster (from the planner log).',
          every: '',
          active: false,
          flagged: false,
          created: stamp(),
        };
        if (L.src) s.src = L.src;
        db.mentor.students.push(s);
        byName.set(c.name.toLowerCase(), s);
      }
      db.mentor.calls.push({
        id: db.nextId++,
        student_id: s.id,
        at: `${c.date}T${c.time}`,
        method: 'in-person',
        contact: 'student',
        outcome: c.outcome,
        notes: '',
        created: stamp(),
      });
    }
  }
  db.mentor.settings = {
    dailyGoal: 10,
    weeklyGoal: 50,
    countMode: 'reached',
    doneMode: 'reached',
    everyDays: 14,
    gradeEvery: 14,
    gradeAnchor: '2026-11-13',
    gradeLast: '2026-11-13',
    gradeFix1: true,
    goalFix3: true,
    goalFix4: true,
    goalFix5: true,
    closures: [{ start: '2026-11-23', end: '2026-11-27', label: 'Thanksgiving week' }],
  };
  return db;
}
const SEED_LISTS = [];
function loadDB() {
  try {
    const d = JSON.parse(localStorage.getItem(LS_KEY));
    if (d && Array.isArray(d.calendars) && d.calendars.length) {
      if (d.settings && !d.settings.styleV2) {
        d.settings.theme = 'classic';
        d.settings.styleV2 = true;
      } // one-time switch to the new look
      d.settings = { ...DEFAULT_SETTINGS, ...d.settings };
      d.events ||= [];
      d.tasks ||= [];
      d.mentor = fixMentor(d.mentor);
      return addSchoolCalendar(d);
    }
  } catch {
    /* fall through */
  }
  return addSchoolCalendar(window.YES_ADMIN ? seedLists(SEED_LISTS) : freshDB());
}
let DB = loadDB();
// whose calendar this tab is showing. If someone else signs in on another tab, this tab must not save its old copy over theirs
let TAB_OWNER = store.get('yes.owner.' + LS_KEY) || '';
function saveDB() {
  const own = store.get('yes.owner.' + LS_KEY) || '';
  if (TAB_OWNER && own && own !== TAB_OWNER) {
    location.reload();
    return;
  } // stale tab from the last person: reload as the new one instead of writing
  TAB_OWNER = own || TAB_OWNER;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(DB));
    STORAGE_OK = true;
  } catch {
    if (STORAGE_OK) toast("This browser won't save changes. Download a backup in Settings.", { duration: 12000 });
    STORAGE_OK = false;
  }
}
const nid = () => DB.nextId++;
const nowStamp = () => {
  const n = new Date();
  return `${ymd(n)}T${hm(n)}:${pad(n.getSeconds())}`;
};

const EV_KEYS = {
  title: '',
  location: '',
  description: '',
  color: '',
  rrule: null,
  exdates: [],
  reminders: [],
  checklist: [],
  parent_id: null,
  orig_date: null,
  status: 'busy',
  starred: false,
  all_day: false,
  calendar_id: null,
  start: null,
  end: null,
};
function cleanEvent(b, base) {
  const e = {};
  for (const k of Object.keys(EV_KEYS)) e[k] = clone(base && k in base ? base[k] : EV_KEYS[k]);
  for (const k of Object.keys(EV_KEYS)) if (b && k in b) e[k] = clone(b[k]);
  e.title =
    String(e.title || '')
      .trim()
      .slice(0, 300) || '(No title)';
  e.all_day = !!e.all_day;
  const rx = e.all_day ? DATE_RE : DT_RE;
  if (typeof e.start !== 'string' || !rx.test(e.start)) throw new Error('Invalid start date/time');
  if (typeof e.end !== 'string' || !rx.test(e.end) || e.end < e.start) e.end = e.start;
  e.calendar_id = +e.calendar_id;
  if (!DB.calendars.some((c) => c.id === e.calendar_id)) throw new Error('Pick a calendar');
  const rr = e.rrule;
  e.rrule =
    rr && typeof rr === 'object' && ['daily', 'weekly', 'monthly', 'yearly'].includes(rr.freq)
      ? {
          freq: rr.freq,
          interval: Math.max(1, Math.min(999, +rr.interval || 1)),
          byday: [...new Set((rr.byday || []).map(Number).filter((x) => x >= 0 && x <= 6))].sort((a, b) => a - b),
          monthly: rr.monthly === 'nth' ? 'nth' : 'day',
          until: typeof rr.until === 'string' && DATE_RE.test(rr.until) ? rr.until : null,
          count: Math.max(0, Math.min(9999, +rr.count || 0)),
        }
      : null;
  e.exdates = [...new Set((e.exdates || []).filter((x) => typeof x === 'string' && DATE_RE.test(x)))].sort();
  e.reminders = [
    ...new Set((e.reminders || []).map(Number).filter((m) => Number.isInteger(m) && m >= 0 && m <= 40320)),
  ].sort((a, b) => a - b);
  e.checklist = (e.checklist || [])
    .filter((i) => i && String(i.text || '').trim())
    .slice(0, 100)
    .map((i) => ({ text: String(i.text).slice(0, 300), done: !!i.done }));
  e.location = String(e.location || '').slice(0, 500);
  e.description = String(e.description || '').slice(0, 20000);
  e.color = COLOR_RE.test(e.color || '') ? e.color : '';
  e.status = e.status === 'free' ? 'free' : 'busy';
  e.starred = !!e.starred;
  e.parent_id = e.parent_id && DB.events.some((x) => x.id === +e.parent_id) ? +e.parent_id : null;
  e.orig_date = e.parent_id && DATE_RE.test(e.orig_date || '') ? e.orig_date : null;
  return e;
}
function cleanTask(b, base) {
  const t = { title: '', due: '', due_time: '', done: false, notes: '', priority: 0, done_at: null, ...(base || {}) };
  for (const k of ['title', 'due', 'due_time', 'done', 'notes', 'priority']) if (b && k in b) t[k] = b[k];
  t.title =
    String(t.title || '')
      .trim()
      .slice(0, 300) || '(Untitled task)';
  t.due = DATE_RE.test(t.due || '') ? t.due : '';
  t.due_time = t.due && TIME_RE.test(t.due_time || '') ? t.due_time : '';
  t.notes = String(t.notes || '').slice(0, 5000);
  t.priority = Math.max(0, Math.min(3, +t.priority || 0));
  const was = !!(base && base.done);
  t.done = !!t.done;
  if (t.done && !was) t.done_at = nowStamp();
  else if (!t.done) t.done_at = null;
  return t;
}

/* Same interface the server version used, so the rest of the app is unchanged. */
async function api(method, path, body = {}) {
  const [res, id] = path.split('?')[0].split('/');
  const out = (x) => clone(x);
  const user = { id: 1, username: 'Saved in this browser' };
  if (res === 'status') return { needsSetup: false, signup: false, version: VERSION, user };
  if (res === 'bootstrap') {
    return out({
      user,
      settings: DB.settings,
      version: VERSION,
      events: DB.events,
      mentor: DB.mentor,
      calendars: [...DB.calendars].sort((a, b) => a.position - b.position || a.id - b.id),
      tasks: [...DB.tasks].sort(
        (a, b) => +a.done - +b.done || (a.due || '9999').localeCompare(b.due || '9999') || a.id - b.id,
      ),
    });
  }
  if (res === 'settings' && method === 'PUT') {
    for (const [k, v] of Object.entries(body)) if (k in DEFAULT_SETTINGS) DB.settings[k] = v;
    saveDB();
    return out(DB.settings);
  }
  if (res === 'calendars') {
    if (method === 'POST' && !id) {
      const c = {
        id: nid(),
        name:
          String(body.name || '')
            .trim()
            .slice(0, 60) || 'New calendar',
        color: COLOR_RE.test(body.color || '') ? body.color : '#cba6f7',
        visible: true,
        position: DB.calendars.length,
      };
      DB.calendars.push(c);
      saveDB();
      return out(c);
    }
    const c = DB.calendars.find((x) => x.id === +id);
    if (!c) throw new Error('Calendar not found');
    if (method === 'PUT') {
      if (body.name !== undefined) c.name = String(body.name).trim().slice(0, 60) || c.name;
      if (COLOR_RE.test(body.color || '')) c.color = body.color;
      if (body.visible !== undefined) c.visible = !!body.visible;
      saveDB();
      return out(c);
    }
    if (method === 'DELETE') {
      if (DB.calendars.length <= 1) throw new Error('You need at least one calendar');
      DB.calendars = DB.calendars.filter((x) => x !== c);
      DB.events = DB.events.filter((e) => e.calendar_id !== c.id);
      saveDB();
      return { ok: true };
    }
  }
  if (res === 'events') {
    if (method === 'POST' && !id) {
      const e = { id: nid(), ...cleanEvent(body), created: nowStamp(), updated: nowStamp() };
      DB.events.push(e);
      saveDB();
      return out(e);
    }
    const i = DB.events.findIndex((x) => x.id === +id);
    if (i < 0) throw new Error('Event not found');
    if (method === 'PUT') {
      const e = { ...DB.events[i], ...cleanEvent(body, DB.events[i]), updated: nowStamp() };
      if (e.parent_id === e.id) e.parent_id = null;
      DB.events[i] = e;
      saveDB();
      return out(e);
    }
    if (method === 'DELETE') {
      const eid = +id;
      DB.events = DB.events.filter((x) => x.id !== eid && x.parent_id !== eid);
      saveDB();
      return { ok: true };
    }
  }
  if (res === 'tasks') {
    if (method === 'POST' && !id) {
      const t = { id: nid(), ...cleanTask(body), created: nowStamp() };
      DB.tasks.push(t);
      saveDB();
      return out(t);
    }
    const i = DB.tasks.findIndex((x) => x.id === +id);
    if (i < 0) throw new Error('Task not found');
    if (method === 'PUT') {
      DB.tasks[i] = { ...DB.tasks[i], ...cleanTask(body, DB.tasks[i]) };
      saveDB();
      return out(DB.tasks[i]);
    }
    if (method === 'DELETE') {
      DB.tasks.splice(i, 1);
      saveDB();
      return { ok: true };
    }
  }
  if (res === 'students' || res === 'students-import') {
    const M = DB.mentor;
    if (res === 'students-import') {
      let n = 0;
      // a student already on this calendar (same name, same mentor) isn't added again
      const have = new Set(M.students.filter((x) => !x.src).map((x) => nameKey(x.name) + '|' + nameKey(x.mentor)));
      for (const row of (body.rows || []).slice(0, 2000)) {
        try {
          const st = cleanStudent(row),
            k = nameKey(st.name) + '|' + nameKey(st.mentor);
          if (!row.src && have.has(k)) continue;
          M.students.push({ id: nid(), ...st, created: nowStamp() });
          have.add(k);
          n++;
        } catch {
          /* skip */
        }
      }
      saveDB();
      return { imported: n };
    }
    if (method === 'POST' && !id) {
      const st = { id: nid(), ...cleanStudent(body), created: nowStamp() };
      M.students.push(st);
      saveDB();
      return out(st);
    }
    const i = M.students.findIndex((x) => x.id === +id);
    if (i < 0) throw new Error('Student not found');
    if (method === 'PUT') {
      M.students[i] = { ...M.students[i], ...cleanStudent(body, M.students[i]) };
      saveDB();
      return out(M.students[i]);
    }
    if (method === 'DELETE') {
      const sid = +id;
      M.students.splice(i, 1);
      M.calls = M.calls.filter((c) => c.student_id !== sid);
      M.grades = M.grades.filter((g) => g.student_id !== sid);
      saveDB();
      return { ok: true };
    }
  }
  if (res === 'ann-sync' && method === 'POST') {
    // events/reminders from the admin: kept in their own calendar, replaced as a set each time
    const items = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
    let cal = DB.calendars.find((c) => c.ann);
    if (!cal) {
      cal = {
        id: nid(),
        name: String(body.label || 'From admin').slice(0, 40),
        color: '#e06c75',
        visible: true,
        position: DB.calendars.length,
        ann: true,
      };
      DB.calendars.push(cal);
    }
    const before = JSON.stringify(
      DB.events.filter((e) => e.ann_id).map((e) => [e.ann_id, e.title, e.start, e.end, e.description, e.reminders]),
    );
    const keep = new Set();
    for (const it of items) {
      if (!it || !it.id || !DATE_RE.test(it.date || '')) continue;
      const timed = TIME_RE.test(it.time || '');
      const endT = timed
        ? TIME_RE.test(it.end || '') && it.end > it.time
          ? it.end
          : hm(new Date(2000, 0, 1, +it.time.slice(0, 2) + 1, +it.time.slice(3)))
        : '';
      const data = {
        title: String(it.title || '(No title)'),
        all_day: !timed,
        start: timed ? `${it.date}T${it.time}` : it.date,
        end: timed ? `${it.date}T${endT < it.time ? '23:59' : endT}` : it.date,
        calendar_id: cal.id,
        description:
          (it.notes ? it.notes + '\n\n' : '') +
          (body.admin ? `Sent to: ${it.to === 'all' ? 'Everyone' : (it.to || []).join(', ')}` : 'Sent by your admin'),
        reminders: it.kind === 'reminder' ? [0] : [],
        status: 'free',
        starred: it.kind === 'reminder',
      };
      keep.add(String(it.id));
      const annTo = it.to === 'all' ? 'all' : [].concat(it.to || []);
      const i = DB.events.findIndex((e) => e.ann_id === String(it.id));
      if (i >= 0)
        DB.events[i] = { ...DB.events[i], ...cleanEvent(data, DB.events[i]), ann_to: annTo, updated: nowStamp() };
      else
        DB.events.push({
          id: nid(),
          ...cleanEvent(data),
          ann_id: String(it.id),
          ann_to: annTo,
          created: nowStamp(),
          updated: nowStamp(),
        });
    }
    DB.events = DB.events.filter((e) => !e.ann_id || keep.has(e.ann_id));
    const after = JSON.stringify(
      DB.events.filter((e) => e.ann_id).map((e) => [e.ann_id, e.title, e.start, e.end, e.description, e.reminders]),
    );
    saveDB();
    return { changed: before !== after, count: keep.size };
  }
  if (res === 'gcal-sync' && method === 'POST') {
    // the mentor's own Google Calendar: its events live in their own read-only calendar, replaced as a set each time
    const items = Array.isArray(body.items) ? body.items.slice(0, 800) : [];
    let cal = DB.calendars.find((c) => c.gcal);
    if (!body.calendar) {
      // disconnected
      if (cal) {
        DB.events = DB.events.filter((e) => !e.gcal_id);
        DB.calendars = DB.calendars.filter((c) => c !== cal);
        saveDB();
        return { changed: true, count: 0 };
      }
      return { changed: false, count: 0 };
    }
    let changed = false;
    if (!cal) {
      cal = {
        id: nid(),
        name: 'Google Calendar',
        color: '#4285f4',
        visible: true,
        position: DB.calendars.length,
        gcal: true,
      };
      DB.calendars.push(cal);
      changed = true;
    }
    const sig = () =>
      JSON.stringify(
        DB.events
          .filter((e) => e.gcal_id)
          .map((e) => [e.gcal_id, e.title, e.start, e.end, e.location, e.description])
          .sort(),
      );
    const before = sig(),
      keep = new Set();
    for (const it of items) {
      if (!it || !it.id) continue;
      const all = !!it.allDay;
      const data = {
        title: String(it.title || '(Busy)'),
        all_day: all,
        start: String(it.start || ''),
        end: String(it.end || it.start || ''),
        calendar_id: cal.id,
        location: String(it.location || ''),
        description: String(it.description || ''),
        status: 'busy',
      };
      let ev;
      try {
        ev = cleanEvent(data);
      } catch {
        continue;
      }
      keep.add(String(it.id));
      const i = DB.events.findIndex((e) => e.gcal_id === String(it.id));
      if (i >= 0) DB.events[i] = { ...DB.events[i], ...cleanEvent(data, DB.events[i]), updated: nowStamp() };
      else DB.events.push({ id: nid(), ...ev, gcal_id: String(it.id), created: nowStamp(), updated: nowStamp() });
    }
    DB.events = DB.events.filter((e) => !e.gcal_id || keep.has(e.gcal_id));
    changed = changed || before !== sig();
    saveDB();
    return { changed, count: keep.size };
  }
  if (res === 'team-import' && method === 'POST') {
    // another mentor's students from the shared Google Sheet: replaces what came from them last time
    const M = DB.mentor,
      from = String(body.from || '')
        .trim()
        .slice(0, 80);
    if (!from) throw new Error('No mentor name');
    const old = new Set(M.students.filter((s) => s.src === from).map((s) => s.id));
    M.students = M.students.filter((s) => !old.has(s.id));
    M.calls = M.calls.filter((c) => !old.has(c.student_id));
    M.grades = M.grades.filter((g) => !old.has(g.student_id));
    const byName = new Map();
    for (const row of (body.students || []).slice(0, 3000)) {
      try {
        const s = {
          id: nid(),
          ...cleanStudent({ ...row, mentor: row.mentor || from }),
          src: from,
          created: nowStamp(),
        };
        M.students.push(s);
        byName.set(s.name.toLowerCase(), s);
      } catch {
        /* skip */
      }
    }
    let calls = 0;
    for (const c of (body.calls || []).slice(0, 20000)) {
      const s = byName.get(
        String(c.name || '')
          .trim()
          .toLowerCase(),
      );
      if (!s || !DT_RE.test(c.at || '')) continue;
      M.calls.push({
        id: nid(),
        student_id: s.id,
        at: c.at,
        method: 'in-person',
        contact: 'student',
        outcome: c.outcome === 'reached' ? 'reached' : 'no-show',
        notes: '',
        created: nowStamp(),
      });
      calls++;
    }
    saveDB();
    return { from, students: byName.size, calls };
  }
  if (res === 'team-clear' && method === 'POST') {
    // drop everything that came from the Sheet (or one mentor)
    const M = DB.mentor,
      only = body.from ? String(body.from) : null;
    const old = new Set(M.students.filter((s) => s.src && (!only || s.src === only)).map((s) => s.id));
    M.students = M.students.filter((s) => !old.has(s.id));
    M.calls = M.calls.filter((c) => !old.has(c.student_id));
    M.grades = M.grades.filter((g) => !old.has(g.student_id));
    saveDB();
    return { removed: old.size };
  }
  if (res === 'calls-import' && method === 'POST') {
    // rows: [{ name, at: 'YYYY-MM-DDTHH:MM', outcome: 'reached' | 'no-show' }]
    const M = DB.mentor,
      key = (n) =>
        String(n || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z' ]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
    const byName = new Map(M.students.map((s) => [key(s.name), s]));
    let imported = 0,
      created = 0,
      skipped = 0;
    for (const r of (body.rows || []).slice(0, 5000)) {
      const k = key(r.name);
      if (!k || !DT_RE.test(r.at || '')) {
        skipped++;
        continue;
      }
      let s = byName.get(k);
      if (!s) {
        if (!body.createMissing) {
          skipped++;
          continue;
        }
        s = {
          id: nid(),
          ...cleanStudent({
            name: String(r.name).trim(),
            mentor: String(body.mentor || ''),
            active: false,
            notes: 'Added from a pull-out import (not on the roster).',
          }),
          created: nowStamp(),
        };
        M.students.push(s);
        byName.set(k, s);
        created++;
      }
      const outcome = r.outcome === 'reached' ? 'reached' : 'no-show';
      if (M.calls.some((c) => c.student_id === s.id && c.at === r.at && c.outcome === outcome)) {
        skipped++;
        continue;
      }
      M.calls.push({
        id: nid(),
        student_id: s.id,
        at: r.at,
        method: 'in-person',
        contact: 'student',
        outcome,
        why: outcome === 'no-show' && WHY[r.why] && r.why ? r.why : '',
        notes: '',
        created: nowStamp(),
      });
      imported++;
    }
    saveDB();
    return { imported, created, skipped };
  }
  if (res === 'calls') {
    const M = DB.mentor;
    if (method === 'POST' && !id) {
      const c = { id: nid(), ...cleanCall(body), created: nowStamp() };
      M.calls.push(c);
      saveDB();
      return out(c);
    }
    const i = M.calls.findIndex((x) => x.id === +id);
    if (i < 0 && method === 'DELETE') return { ok: true }; // already gone (a second click, or the sync got there first)
    if (i < 0) throw new Error('That pull-out was already deleted');
    if (method === 'PUT') {
      M.calls[i] = { ...M.calls[i], ...cleanCall(body, M.calls[i]) };
      saveDB();
      return out(M.calls[i]);
    }
    if (method === 'DELETE') {
      M.calls.splice(i, 1);
      saveDB();
      return { ok: true };
    }
  }
  if (res === 'grades' && method === 'POST') {
    const M = DB.mentor,
      sid = +body.student_id,
      period = String(body.period || '');
    if (!M.students.some((s) => s.id === sid) || !DATE_RE.test(period)) throw new Error('Bad grade check-in');
    const i = M.grades.findIndex((g) => g.student_id === sid && g.period === period);
    if (i >= 0) M.grades.splice(i, 1);
    else M.grades.push({ id: nid(), student_id: sid, period, at: nowStamp() });
    saveDB();
    return { done: i < 0 };
  }
  if (res === 'mentor-settings' && method === 'PUT') {
    const st = DB.mentor.settings;
    if ('goalCustom' in body) st.goalCustom = !!body.goalCustom;
    if ('dailyGoal' in body) st.dailyGoal = Math.max(0, Math.min(999, Math.round(+body.dailyGoal || 0)));
    if ('weeklyGoal' in body) st.weeklyGoal = Math.max(0, Math.min(9999, Math.round(+body.weeklyGoal || 0)));
    if ('countMode' in body) st.countMode = body.countMode === 'reached' ? 'reached' : 'attempts';
    if ('doneMode' in body) st.doneMode = body.doneMode === 'any' ? 'any' : 'reached';
    if (Array.isArray(body.closures))
      st.closures = body.closures
        .filter((c) => c && DATE_RE.test(c.start || '') && DATE_RE.test(c.end || ''))
        .slice(0, 100)
        .map((c) => ({
          start: c.start,
          end: c.end < c.start ? c.start : c.end,
          label: String(c.label || '').slice(0, 60),
        }));
    if ('gradeEvery' in body) st.gradeEvery = Math.max(1, Math.min(90, Math.round(+body.gradeEvery || 14)));
    if ('gradeAnchor' in body && DATE_RE.test(body.gradeAnchor || '')) st.gradeAnchor = body.gradeAnchor;
    if ('gradeLast' in body && DATE_RE.test(body.gradeLast || '')) st.gradeLast = body.gradeLast;
    if ('gradeDoneFor' in body) st.gradeDoneFor = DATE_RE.test(body.gradeDoneFor || '') ? body.gradeDoneFor : '';
    if ('everyDays' in body) st.everyDays = Math.max(1, Math.min(90, Math.round(+body.everyDays || 14)));
    saveDB();
    return out(st);
  }
  if (res === 'import' && method === 'POST') {
    const cal = +body.calendar_id;
    if (!DB.calendars.some((c) => c.id === cal)) throw new Error('Pick a calendar');
    const n = importICS(cal, String(body.ics || ''));
    saveDB();
    return { imported: n };
  }
  throw new Error('Unknown action');
}
function cleanStudent(b, base) {
  const t = {
    name: '',
    idnum: '',
    period: '',
    classes: '',
    room: '',
    teacher: '',
    phone: '',
    email: '',
    school: '',
    grade: '',
    mentor: '',
    notes: '',
    every: '',
    active: true,
    flagged: false,
    ...(base || {}),
  };
  delete t.guardian;
  delete t.guardian_phone; // parent contact is kept on the work site, not here
  for (const k of [
    'name',
    'idnum',
    'period',
    'classes',
    'room',
    'teacher',
    'phone',
    'email',
    'school',
    'grade',
    'mentor',
    'notes',
    'every',
    'active',
    'flagged',
  ])
    if (b && k in b) t[k] = b[k];
  t.name = String(t.name || '')
    .trim()
    .slice(0, 120);
  if (!t.name) throw new Error('Enter a name');
  for (const k of ['idnum', 'period', 'phone', 'email', 'school', 'mentor'])
    t[k] = String(t[k] || '')
      .trim()
      .slice(0, 120);
  for (const k of ['classes', 'room', 'teacher'])
    t[k] = String(t[k] || '')
      .trim()
      .slice(0, 300);
  t.grade = String(t.grade || '')
    .replace(/\D/g, '')
    .slice(0, 2);
  t.notes = String(t.notes || '').slice(0, 5000);
  t.every = +t.every > 0 ? Math.min(90, Math.round(+t.every)) : '';
  t.active = t.active !== false;
  t.flagged = !!t.flagged;
  if (b && b.src) t.src = String(b.src).slice(0, 80);
  // a date picked by hand for their next pull-out (after they missed one); cleared once they come in again
  if (b && 'nextAt' in b) t.nextAt = /^\d{4}-\d{2}-\d{2}$/.test(b.nextAt || '') ? b.nextAt : '';
  if (b && 'nextSet' in b) t.nextSet = String(b.nextSet || '').slice(0, 16);
  if (b && 'absentOn' in b) t.absentOn = /^\d{4}-\d{2}-\d{2}$/.test(b.absentOn || '') ? b.absentOn : '';
  return t;
}
function cleanCall(b, base) {
  const c = {
    student_id: null,
    at: '',
    method: 'in-person',
    contact: 'student',
    outcome: 'reached',
    notes: '',
    ...(base || {}),
  };
  for (const k of ['student_id', 'at', 'method', 'contact', 'outcome', 'notes', 'why']) if (b && k in b) c[k] = b[k];
  c.why = c.outcome === 'no-show' && WHY[c.why] && c.why ? c.why : '';
  c.student_id = +c.student_id;
  if (!DB.mentor.students.some((s) => s.id === c.student_id)) throw new Error('Pick a student');
  if (!DT_RE.test(c.at || '')) throw new Error('Pick a date and time');
  c.method = 'in-person'; // students get pulled out of class
  c.contact = ['student', 'guardian', 'both'].includes(c.contact) ? c.contact : 'student';
  c.outcome = c.outcome === 'reached' ? 'reached' : 'no-show'; // came in / didn't come in
  c.notes = ''; // conversation notes are kept on the work site
  return c;
}
function restoreBackup(d) {
  if (!d || !Array.isArray(d.calendars) || !d.calendars.length || !Array.isArray(d.events)) throw new Error('bad');
  const mentor = fixMentor(d.mentor);
  const ids = [
    ...d.calendars,
    ...d.events,
    ...(d.tasks || []),
    ...mentor.students,
    ...mentor.calls,
    ...mentor.grades,
  ].map((x) => +x.id || 0);
  DB = {
    v: 1,
    nextId: Math.max(0, ...ids) + 1,
    settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
    calendars: d.calendars.map((c, i) => ({
      id: +c.id,
      name: String(c.name || 'Calendar'),
      color: COLOR_RE.test(c.color || '') ? c.color : '#89b4fa',
      visible: c.visible !== false,
      position: +c.position || i,
    })),
    events: d.events.filter((e) => e && e.id && e.start),
    tasks: (d.tasks || []).filter((t) => t && t.id),
    mentor,
  };
  saveDB();
}
