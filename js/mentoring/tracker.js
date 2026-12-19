/*
 * mentoring/tracker.js
 * The Mentoring tab: goals, students due, schools, "My students".
 */
'use strict';

/* ======================================================================== mentoring tracker */
const OUT = {
  reached: { l: 'Came in', ic: '', c: 'var(--green)' },
  'no-show': { l: "Didn't come in", ic: '', c: 'var(--peach)' },
};
// why they didn't come in (picked when logging): plain "Didn't come in" is red, the rest are excused reasons
const outL = (c) =>
  c && c.outcome === 'no-show' && c.why && WHY[c.why] ? `Didn't come in · ${WHY[c.why]}` : OUT[c?.outcome]?.l || '';
const outC = (c) => (c && c.outcome === 'no-show' ? (c.why ? 'var(--peach)' : 'var(--red)') : OUT[c?.outcome]?.c || '');
const whyFromResult = (r) => {
  const m = String(r || '').match(/\((Sport|Absent|Sick|Test)\)\s*$/i);
  return m ? m[1].toLowerCase() : '';
};
const resultOf = (c) =>
  c.outcome === 'reached' ? 'Came in' : "Didn't come in" + (c.why && WHY[c.why] ? ` (${WHY[c.why]})` : '');
const METHODS = { 'in-person': 'Pulled from class' };
const CONTACTS = { student: 'Student' };
const MDEF = {
  dailyGoal: 10,
  weeklyGoal: 50,
  countMode: 'reached',
  doneMode: 'reached',
  everyDays: 14,
  gradeEvery: 14,
  gradeAnchor: '',
  closures: [],
};

const IS_ADMIN = !!window.YES_ADMIN;
const Mall = () => S.mentor || { students: [], calls: [], grades: [], settings: {} };
// A mentor's calendar only shows their own students (and pull-outs); the admin copy shows everyone.
// "Own" = students with no mentor set, or with this mentor's name. Students another mentor owns
// (like "Isabel's" kids on Daisy's planner) stay saved but aren't shown or counted.
function myMentor() {
  if (IS_ADMIN) return ownView() ? adminName() : '';
  // whoever signed in is who this calendar belongs to
  // (unless nobody on the list has that name and they aren't helping anyone: then go by the list, like before)
  try {
    const L = typeof loginInfo === 'function' && loginInfo();
    if (L && L.name && L.role !== 'boss' && !L.sample && L.name !== 'Me') {
      const f = (x) =>
        String(x || '')
          .trim()
          .toLowerCase()
          .split(/\s+/)[0];
      if (
        helpList().length ||
        !Mall().students.some((s) => s.mentor) ||
        Mall().students.some((s) => f(s.mentor) === f(L.name))
      )
        return L.name;
    }
  } catch {
    /* not loaded yet */
  }
  let n = '';
  try {
    n = syncCfg().role !== 'boss' ? syncCfg().name || '' : '';
  } catch {
    /* sync not loaded yet */
  }
  const cnt = {};
  for (const s of Mall().students) if (s.mentor) cnt[s.mentor] = (cnt[s.mentor] || 0) + 1;
  // the name typed in Team sync wins, unless it matches nobody on the list (then go by the list)
  if (
    n &&
    (!Object.keys(cnt).length ||
      Object.keys(cnt).some((k) => k.toLowerCase().split(/\s+/)[0] === n.toLowerCase().split(/\s+/)[0]))
  )
    return n;
  return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
/* ---------- schools: each mentor's school comes from their planner tab ("Daisy - Davis", "Maria - Johansen") ---------- */
const SCHOOL_FULL0 = { Davis: 'Grace M. Davis High School', Johansen: 'Johansen High School' };
// "Davis" -> "Davis High School", but "Modesto High" -> "Modesto High School" (not "High High")
const guessFull = (site) =>
  !site
    ? ''
    : /\bhigh$/i.test(site)
      ? site + ' School'
      : /\b(school|academy)\b/i.test(site)
        ? site
        : site + ' High School';
const schoolFull = (site) =>
  ((typeof SY !== 'undefined' && SY.schoolNames) || {})[site] || SCHOOL_FULL0[site] || guessFull(site);
function siteMap() {
  if (typeof SY !== 'undefined' && SY.sites) return SY.sites;
  try {
    const v = JSON.parse(store.get('yes.sites.' + LS_KEY) || 'null');
    if (v && v.sites) {
      if (typeof SY !== 'undefined') {
        SY.sites = v.sites;
        SY.schoolNames = v.schools || {};
      }
      return v.sites;
    }
  } catch {
    /* none yet */
  }
  return (window.YES_ADMIN && window.YES_ADMIN.sampleSites) || {};
}
function siteOf(name) {
  const k = String(name || '')
    .trim()
    .toLowerCase();
  if (!k) return '';
  const m = siteMap(),
    e = Object.entries(m);
  const hit =
    e.find(([n]) => n.toLowerCase() === k) || e.find(([n]) => n.toLowerCase().split(/\s+/)[0] === k.split(/\s+/)[0]);
  return hit ? hit[1] : '';
}
const myScope = () => {
  if (!window.YES_ADMIN || window.YES_ADMIN.it) return null;
  const s = syncCfg().schools;
  return Array.isArray(s) && s.length ? s : null;
}; // schools the director gave this admin
function applyScope() {
  const sc = myScope();
  if (!sc || typeof S === 'undefined') return;
  if (S.mschool && !sc.includes(S.mschool)) S.mschool = '';
  if (sc.length === 1 && S.mschool !== sc[0]) setSchoolView(sc[0]);
}
const schoolSites = () => {
  siteMap();
  const sc = myScope();
  return [
    ...new Set([...Object.values(siteMap()), ...Object.keys((typeof SY !== 'undefined' && SY.schoolNames) || {})]),
  ]
    .filter((x) => !sc || sc.includes(x))
    .sort();
}; // schools with mentors + every school the admin added (only theirs, if the director set some)
const inSchool = (name) => !S.mschool || siteOf(name) === S.mschool;
function mySchool() {
  // for a mentor's own calendar: the school their planner tab says
  const v = (typeof SY !== 'undefined' && SY.school) || store.get('yes.school.' + LS_KEY) || '';
  return v || SCHOOL_FULL0.Davis;
}
function reportSchool() {
  if (!IS_ADMIN) return mySchool().replace(/ High School$/, '');
  const site = S.mmentor ? siteOf(S.mmentor) : S.mschool;
  if (site) return schoolFull(site).replace(/ High School$/, '');
  const all = schoolSites();
  return all.length ? all.map((x) => schoolFull(x).replace(/ High School$/, '')).join(' & ') : 'Grace M. Davis';
}
try {
  if (IS_ADMIN) S.mschool = store.get('yes.schoolView.' + LS_KEY) || '';
} catch {
  /* S not ready: set on first use */
}
function setSchoolView(site) {
  S.mschool = site || '';
  store.set('yes.schoolView.' + LS_KEY, S.mschool);
  if (S.mmentor && !inSchool(S.mmentor)) {
    S.mmentor = '';
    store.set('yes.viewAs.' + LS_KEY, '');
  }
  _mOwn = { key: null, val: null };
  renderViewAs();
  render();
}
/* ---------- the admin's own caseload: "My students" in the mentor picker ---------- */
const ADMIN_ME_KEY = () => 'yes.adminMe.' + LS_KEY;
const adminName = () => (IS_ADMIN ? extraAdmin() || store.get(ADMIN_ME_KEY()) || 'Admin' : '');
// another admin IT added (their own code): their own students go under their name, and they only get what IT ticked
function extraAdmin() {
  if (window.YES_ADMIN?.it) return '';
  const c = syncCfg();
  return c.perms ? c.adminWho || '' : '';
}
const isDirector = () => (!!window.YES_ADMIN?.it ? itAs() !== 'admin' : syncCfg().adminRole === 'director'); // the director (and IT) get the Overview
// the main admin's own students are saved under "Admin": show them by name
const mentorLabel = (n) =>
  sameName(n, 'Admin') && !window.YES_ADMIN?.it && syncCfg().mainName && extraAdmin()
    ? syncCfg().mainName + ' (admin)'
    : n;
function can(what) {
  if (window.YES_ADMIN?.it) return true;
  const p = syncCfg().perms;
  return !p || p.includes(what);
} // "My students" are saved under Admin (or a name set before this)
// settings IT set for the admin calendar (IT tools → Admin). Applied once each time IT saves; the admin can still change them after.
async function applyAdminConf(conf) {
  const ch = {};
  for (const k of ['dailyGoal', 'weeklyGoal', 'everyDays']) if (conf[k] !== undefined) ch[k] = +conf[k];
  if (conf.countMode) ch.countMode = conf.countMode;
  if (Array.isArray(conf.closures)) ch.closures = conf.closures;
  if ('dailyGoal' in ch || 'weeklyGoal' in ch) ch.goalCustom = true;
  if (Object.keys(ch).length) await api('PUT', 'mentor-settings', ch);
  if (conf.startView) store.set('yes.adminStartView', conf.startView);
  if (conf.school) setSchoolView(conf.school === '*' ? '' : conf.school);
  await reload();
  toast('I.T. updated settings on this calendar.');
}
const sameName = (a, b) =>
  String(a || '')
    .trim()
    .toLowerCase() ===
  String(b || '')
    .trim()
    .toLowerCase();
const meLabel = () => (window.YES_ADMIN?.it && !itAsAdmin() ? "★ Admin's students" : '★ My students'); // on the IT page, "my students" are the admin's
const itAs = () => (window.YES_ADMIN?.it ? { 1: 'admin', dir: 'dir' }[store.get('yes.itAsAdmin')] || '' : ''); // IT looking at it the way the admin / director sees it
const itAsAdmin = () => !!itAs();
const dirPage = () => !!window.YES_ADMIN?.director || itAs() === 'dir'; // the Director page (or IT seeing it as the director)   // IT looking at the calendar the way the admin sees it
const ownView = () => IS_ADMIN && !!adminName() && sameName(S.mmentor, adminName());
const TEAMV = () => IS_ADMIN && !ownView(); // the admin looking at the team (not their own students)
let _mOwn = { key: null, val: null };
const M = () => {
  const m = Mall();
  if (IS_ADMIN && !S.mmentor) {
    if (!S.mschool) return m;
    const key = [
      m,
      'school:' + S.mschool,
      m.students.length,
      m.calls.length,
      (m.grades || []).length,
      JSON.stringify(siteMap()),
    ];
    if (_mOwn.key && key.every((k, i) => k === _mOwn.key[i])) return _mOwn.val;
    const students = m.students.filter((s) => inSchool(s.mentor || s.src)),
      ids = new Set(students.map((s) => s.id));
    const val = {
      ...m,
      students,
      calls: m.calls.filter((c) => ids.has(c.student_id)),
      grades: (m.grades || []).filter((g) => ids.has(g.student_id)),
    };
    _mOwn = { key, val };
    return val;
  }
  const me = (IS_ADMIN ? S.mmentor : myMentor()).trim().toLowerCase();
  if (!me) return m;
  const help = IS_ADMIN ? '' : helpView().toLowerCase();
  const key = [m, me, help, m.students.length, m.calls.length, (m.grades || []).length];
  if (_mOwn.key && key.every((k, i) => k === _mOwn.key[i])) return _mOwn.val;
  const first = (x) => x.split(/\s+/)[0];
  const mine = (s) => {
    const t = (s.mentor || '').trim().toLowerCase();
    return (!t && !IS_ADMIN) || t === me || (!IS_ADMIN && first(t) === first(me)) || (help && t === help);
  }; // "Daisy G" still matches "Daisy"
  const students = m.students.filter(mine),
    ids = new Set(students.map((s) => s.id));
  const val = {
    ...m,
    students,
    calls: m.calls.filter((c) => ids.has(c.student_id)),
    grades: (m.grades || []).filter((g) => ids.has(g.student_id)),
  };
  _mOwn = { key, val };
  return val;
};
/* helping another mentor (Abel works Daisy's caseload): show their students too, or keep to your own */
const HELP_KEY = () => 'yes.help.' + LS_KEY;
const helpView = () => store.get(HELP_KEY()) || '';
const helpList = () => {
  try {
    return JSON.parse(store.get(HELP_KEY() + '.all') || '[]');
  } catch {
    return [];
  }
};
function setHelp(name) {
  store.set(HELP_KEY(), name || '');
  if (name && !helpList().includes(name)) store.set(HELP_KEY() + '.all', JSON.stringify([...helpList(), name]));
  _mOwn = { key: null, val: null };
  render();
  if (typeof syncSoon === 'function') syncSoon();
}
function otherMentors() {
  const me = myMentor().trim().toLowerCase().split(/\s+/)[0];
  return [
    ...new Set(
      Mall()
        .students.filter((s) => !s.src && s.mentor && s.mentor.trim().toLowerCase().split(/\s+/)[0] !== me)
        .map((s) => s.mentor.trim()),
    ),
  ].sort();
}
// pull-out goals per mentor (Daisy: 10 students a day). Mentors not listed have no goal, unless they set one under Goals.
const TEAM_GOALS = { daisy: { dailyGoal: 10, weeklyGoal: 50 } };
// goals the director set for each mentor (Overview → Goals) win over the built-in ones
function setGoals(g) {
  if (typeof SY === 'undefined') return;
  const s = JSON.stringify(g || {});
  if (s === JSON.stringify(SY.goals || null)) return;
  SY.goals = g || {};
  store.set('yes.goals.' + LS_KEY, s);
}
function dirGoal(who) {
  let g = (typeof SY !== 'undefined' && SY.goals) || null;
  if (!g) {
    try {
      g = JSON.parse(store.get('yes.goals.' + LS_KEY) || '{}');
      if (typeof SY !== 'undefined') SY.goals = g;
    } catch {
      g = {};
    }
  }
  const k = String(who || '')
      .trim()
      .toLowerCase(),
    f = k.split(/\s+/)[0],
    ks = Object.keys(g);
  const hit = ks.find((n) => n.toLowerCase() === k) || ks.find((n) => n.toLowerCase().split(/\s+/)[0] === f);
  return hit ? { dailyGoal: +g[hit].d || 0, weeklyGoal: +g[hit].w || 0 } : null;
}
function teamGoal(who) {
  const f = (x) =>
    String(x || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)[0];
  if (who) return dirGoal(who) || TEAM_GOALS[f(who)] || { dailyGoal: 0, weeklyGoal: 0 };
  // admin looking at everyone: add up the mentors' goals
  let d = 0,
    w = 0;
  for (const n of typeof schoolTeamNames === 'function' ? schoolTeamNames() : []) {
    const g = dirGoal(n) || TEAM_GOALS[f(n)];
    if (g) {
      d += g.dailyGoal;
      w += g.weeklyGoal;
    }
  }
  return { dailyGoal: d, weeklyGoal: w };
}
const mset = () => frameMemo('mset|' + (typeof S !== 'undefined' ? S.mmentor || '' : ''), msetNow);
const msetNow = () => {
  const st = { ...MDEF, ...M().settings };
  if (!st.goalCustom && !ownView()) {
    // the admin's own students use the Goals settings (10 a day unless changed)
    let who = '';
    try {
      who = IS_ADMIN ? S.mmentor || '' : myMentor();
    } catch {
      who = '';
    }
    // helping someone (Abel with Daisy's students): their goal comes along
    if (
      !IS_ADMIN &&
      typeof helpView === 'function' &&
      helpView() &&
      !dirGoal(who) &&
      !TEAM_GOALS[String(who).toLowerCase().split(/\s+/)[0]]
    )
      who = helpView();
    Object.assign(st, teamGoal(who));
  }
  // grade check-ins are the same for everyone (js/settings.js)
  if (typeof GRADE_CHECKINS === 'object' && GRADE_CHECKINS) {
    st.gradeEvery = +GRADE_CHECKINS.every || 14;
    st.gradeAnchor = GRADE_CHECKINS.from || st.gradeAnchor;
  }
  return st;
};
const countsGoal = (c) => (mset().countMode === 'reached' ? c.outcome === 'reached' : true);
// toward the goal: each student counts once a day (coming in twice the same day is still one student)
const goalN = (calls) => new Set(calls.filter(countsGoal).map((c) => c.student_id + '|' + c.at.slice(0, 10))).size;
const countsDone = (c) => (mset().doneMode === 'any' ? true : c.outcome === 'reached');
const callsOn = (d) => M().calls.filter((c) => c.at.slice(0, 10) === ymd(d));
const callsIn = (a, b) =>
  M().calls.filter((c) => {
    const d = c.at.slice(0, 10);
    return d >= ymd(a) && d <= ymd(b);
  });
const stuById = (id) => M().students.find((s) => s.id === id);
const initials = (n) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
const avColor = (n) => COLORS[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
// cells starting with = + - @ would run as formulas when the file is opened in Excel/Sheets: make them plain text
const csvCell = (v) => {
  v = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};
const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');
// "today", "yesterday", or the full date (Mon, Nov 16): never a bare weekday, so it can't be read as a future day
function fullDay(dateStr) {
  const d = parseD(dateStr),
    diff = dayDiff(d, new Date());
  return diff === 0 ? 'today' : diff === 1 ? 'yesterday' : fmtDateShort(d);
}
function relDay(dateStr) {
  const d = parseD(dateStr),
    diff = dayDiff(d, new Date());
  return diff === 0 ? 'today' : diff === 1 ? 'yesterday' : diff < 7 && diff > 0 ? DAYS_L[d.getDay()] : fmtDateShort(d);
}
const lastCall = (sid, pred = () => true) =>
  M()
    .calls.filter((c) => c.student_id === sid && pred(c))
    .sort((a, b) => b.at.localeCompare(a.at))[0];
/* days the IYT room is closed (Thanksgiving week, breaks...) */
const closures = () => frameMemo('closures', () => (mset().closures || []).filter((c) => c && c.start && c.end));
const closedOn = (d) => {
  const k = ymd(d);
  return frameMemo('closed|' + k, () => closures().find((c) => k >= c.start && k <= c.end) || null);
};
const openDay = (d) => d.getDay() % 6 !== 0 && !closedOn(d);
/* "haven't seen": a student who hasn't come in for 2+ school weeks (10 open days; weekends and closed weeks don't count) */
const AWAY_DAYS = 10;
function openDaysSince(at) {
  return frameMemo('ods|' + String(at).slice(0, 10), () => openDaysSinceNow(at));
}
function openDaysSinceNow(at) {
  const t = startOfDay(new Date());
  let d = addDays(startOfDay(parseD(at)), 1),
    n = 0;
  for (let i = 0; i < 400 && d <= t; i++) {
    if (openDay(d)) n++;
    d = addDays(d, 1);
  }
  return n;
}
function lastSeenMap(calls) {
  const m = new Map();
  for (const c of calls)
    if (c.outcome === 'reached') {
      const p = m.get(c.student_id);
      if (!p || c.at > p) m.set(c.student_id, c.at);
    }
  return m;
}
function awayList(students, calls) {
  const ls = lastSeenMap(calls);
  return students
    .filter((s) => s.active !== false)
    .map((s) => {
      const at = ls.get(s.id);
      return { s, at, days: at ? openDaysSince(at) : Infinity };
    })
    .filter((x) => x.days >= AWAY_DAYS)
    .sort((a, b) => b.days - a.days || a.s.name.localeCompare(b.s.name));
}
const awayText = (x) => (x.at ? `${Math.floor(x.days / 5)} weeks` : 'never came in');
const awayTitle = (x) =>
  x.at
    ? `Last came in ${fmtDateShort(parseD(x.at))} (${x.days} school days ago)`
    : 'No pull-out where they came in yet';
function goalsFor(ws) {
  const st = mset(),
    open = [...Array(7)].map((_, i) => addDays(ws, i)).filter(openDay).length;
  return {
    ...st,
    dailyGoal: closedOn(new Date()) ? 0 : +st.dailyGoal,
    weeklyGoal: Math.round((+st.weeklyGoal * Math.min(open, 5)) / 5),
    openDays: open,
  };
}
function nextDue(s) {
  const d = nextDueRaw(s);
  // absent that day (marked by hand, or from the PowerSchool attendance import) and they haven't come in since:
  // due the next school day instead
  if (d && s.absentOn && ymd(d) <= s.absentOn) {
    const lc = lastCall(s.id, (c) => c.outcome === 'reached');
    if (!lc || lc.at.slice(0, 10) <= s.absentOn) {
      let n = addDays(parseD(s.absentOn), 1);
      for (let i = 0; i < 60 && !openDay(n); i++) n = addDays(n, 1);
      return n;
    }
  }
  return d;
}
function nextDueRaw(s) {
  const lc = lastCall(s.id, (c) => c.outcome === 'reached');
  // rescheduled by hand (they missed and someone else came instead): that date, until they come in again
  if (s.nextAt && (!lc || lc.at < (s.nextSet || s.nextAt))) {
    let d = parseD(s.nextAt);
    for (let i = 0; i < 60 && !openDay(d); i++) d = addDays(d, 1);
    return d;
  }
  if (!lc) return null;
  let d = addDays(startOfDay(parseD(lc.at)), +s.every || +mset().everyDays || 14); // 2 weeks after they came in
  for (let i = 0; i < 60 && !openDay(d); i++) d = addDays(d, 1); // skip weekends and closed days
  return d;
}
// a student is up to date if they aren't due again until after this week
function upToDate(s, we, weekCalls) {
  const nd = nextDue(s);
  if (nd && nd > we) return true;
  return mset().doneMode === 'any' && (weekCalls || []).length > 0;
}
/* grade check-ins: due every N days (default 14) on the anchor weekday (a Friday) */
// the rounds listed in js/settings.js (GRADE_CHECKINS.dates): [{ start, due }], due = last day
function gradeRounds() {
  const list = typeof GRADE_CHECKINS === 'object' && GRADE_CHECKINS && GRADE_CHECKINS.dates;
  if (!Array.isArray(list)) return null;
  const rounds = list
    .map((x) => String(x).match(/\d{4}-\d{2}-\d{2}/g) || [])
    .filter((m) => m.length)
    .map((m) => ({ start: parseD(m[0]), due: parseD(m[m.length - 1]) }))
    .sort((a, b) => a.due - b.due);
  // keep going every N days after the last listed round (about 2 years ahead), skipping closed weeks
  const n = Math.round(+GRADE_CHECKINS.every || 0),
    last = rounds[rounds.length - 1];
  if (n > 0 && last) {
    const len = dayDiff(last.start, last.due);
    for (let k = 1, d = addDays(last.due, n); k <= Math.ceil(730 / n); k++, d = addDays(d, n)) {
      if (closedOn(d)) continue;
      rounds.push({ start: addDays(d, -len), due: d });
    }
  }
  return rounds;
}
function gradeRoundOf(due) {
  return (gradeRounds() || []).find((r) => ymd(r.due) === ymd(due)) || null;
}
function gradeDates(from, to) {
  const rounds = gradeRounds();
  if (rounds) {
    const st = mset(),
      f = startOfDay(from),
      out = [];
    for (const r of rounds) {
      if (r.due < f) continue;
      if (to && r.start > to) break;
      if (!to && st.gradeDoneFor && ymd(r.due) === st.gradeDoneFor) continue; // marked done already
      out.push(r.due);
      if (!to) break;
    }
    return out;
  }
  const st = mset(),
    n = +st.gradeEvery || 14,
    f = startOfDay(from),
    out = [];
  let a = st.gradeAnchor ? parseD(st.gradeAnchor) : startOfDay(new Date());
  a = addDays(a, (5 - a.getDay() + 7) % 7); // always a Friday
  const last = st.gradeLast ? parseD(st.gradeLast) : null;
  for (let d = addDays(a, (Math.ceil(dayDiff(a, f) / n) - 1) * n), k = 0; k < 400; d = addDays(d, n), k++) {
    const s = d; // every 2 weeks, always on Friday
    if (last && dayDiff(last, s) <= 6) continue; // already done that week
    if (st.gradeDoneFor && ymd(s) === st.gradeDoneFor) continue; // marked done ahead of time ("I did grade check-ins")
    if (closedOn(s)) continue; // closed week (Thanksgiving etc.): skipped
    if (s < f) continue;
    if (to && s > to) break;
    out.push(s);
    if (!to) break;
  }
  return out;
}
// "Thu Dec 3 – Fri Dec 4" for a 2-day round, "Fri Dec 4" for one day
function gradeWhen(due) {
  const r = gradeRoundOf(due),
    one = (d) => `${DAYS[d.getDay()]} ${MONTHS_S[d.getMonth()]} ${d.getDate()}`;
  return r && ymd(r.start) !== ymd(r.due) ? `${one(r.start)} – ${one(r.due)}` : one(due);
}
// next due day, or null when I.T. hasn't listed the next round yet
function gradeDue(from = new Date()) {
  return gradeDates(from, null)[0] || (gradeRounds() ? null : startOfDay(from));
}
// "I did grade check-ins": marks the round that's coming up as done (any time), so the next due date moves on
async function gradeDoneNow() {
  const due = gradeDue();
  if (!due) return toast("The next grade check-in dates aren't set yet");
  const st = mset(),
    prev = { gradeLast: st.gradeLast || '', gradeDoneFor: st.gradeDoneFor || '' };
  store.set('yes.gradePrev.' + LS_KEY, JSON.stringify(prev));
  await api('PUT', 'mentor-settings', { gradeLast: ymd(new Date()), gradeDoneFor: ymd(due) });
  await reload();
  toast(`Grade check-ins completed ✓ Next ones due ${fmtDateShort(gradeDue())}`, {
    undo: async () => {
      await api('PUT', 'mentor-settings', prev);
      reload();
    },
  });
}
async function gradeUndo() {
  let prev = null;
  try {
    prev = JSON.parse(store.get('yes.gradePrev.' + LS_KEY) || 'null');
  } catch {
    prev = null;
  }
  await api('PUT', 'mentor-settings', prev || { gradeDoneFor: '' });
  await reload();
  toast('Grade check-ins marked not done.');
}
// marked done for a round that hasn't passed yet: show "Completed" until that round's Friday is over
const gradeRecent = () => {
  const st = mset();
  return st.gradeDoneFor && parseD(st.gradeDoneFor) >= startOfDay(new Date()) && st.gradeLast
    ? parseD(st.gradeLast)
    : null;
};
const gradeDone = (sid, due) => (M().grades || []).some((g) => g.student_id === sid && g.period === ymd(due));
async function toggleGrade(sid, due) {
  const was = gradeDone(sid, due);
  await api('POST', 'grades', { student_id: sid, period: ymd(due) });
  await reload();
  const s = stuById(sid),
    act = M().students.filter((x) => x.active !== false),
    n = act.filter((x) => gradeDone(x.id, due)).length;
  toast(`${s.name}: grade check-in ${was ? 'unmarked' : 'done'} (${n}/${act.length} for ${fmtDateShort(due)})`);
  if (!was && n === act.length) toast(`All grade check-ins done for ${fmtDateShort(due)}`, { duration: 8000 });
}
const gradeBtn = (s, due) =>
  gradeDone(s.id, due)
    ? `<button data-grade class="g-done" title="Grade check-in done for ${fmtDateShort(due)} (click to undo)">Grades ✓</button>`
    : `<button data-grade title="Mark grade check-in done for ${fmtDateShort(due)}">Grades</button>`;
function dueText(d) {
  const diff = dayDiff(startOfDay(new Date()), d);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff < 0) return `${-diff} day${diff < -1 ? 's' : ''} overdue`;
  return diff < 7 ? DAYS_L[d.getDay()] : fmtDateShort(d);
}
const dueSpan = (d) =>
  d
    ? `<span class="${d < startOfDay(new Date()) ? 'due-over' : d <= startOfDay(new Date()) ? 'due-today' : ''}">next: ${dueText(d)}</span>`
    : '';
// "P3 DSLR Photography (106, Garcia) · P6 Guitar (700, Davila)"
// the period in front of a class ("P3 - Guitar"), as the planner Sheet writes it: taken off where the period is shown on its own
const PER_CLS_RX = /^\s*(p(er(iod)?)?\.?\s*)?\d{1,2}(\s*[&,]\s*\d{1,2})*(st|nd|rd|th)?\s*[-–:.)]\s*/i;
const unPer = (c) => String(c || '').replace(PER_CLS_RX, '');
// class with its period, for lists that show the class alone: "P3 - AVID / P6 - Guitar"
function perCls(s) {
  const sp = (v) =>
    String(v || '')
      .split(/\s*[\/|]\s*/)
      .map((x) => x.trim())
      .filter(Boolean);
  const per = sp(s.period).map((p) => (p.match(/\d/) || [p])[0]),
    cls = sp(s.classes).map(unPer);
  if (!cls.length) return '';
  if (per.length === cls.length) return cls.map((c, i) => `P${per[i]} - ${c}`).join(' / ');
  return per.length ? `P${per.join('/')} - ${cls.join(' / ')}` : cls.join(' / ');
}
function pullInfo(s) {
  const sp = (v) =>
    String(v || '')
      .split(/\s*[\/|]\s*/)
      .map((x) => x.trim())
      .filter(Boolean);
  const per = sp(s.period),
    cls = sp(s.classes).map(unPer),
    rm = sp(s.room),
    tc = String(s.teacher || '')
      .split(/\s*[\/|]\s*/)
      .map((x) => x.trim())
      .filter(Boolean);
  if (!per.length && !cls.length) return '';
  if (per.length > 1 && per.length === cls.length) {
    return per
      .map((p, i) => `P${p} ${cls[i]}${rm[i] || tc[i] ? ` (${[rm[i], tc[i]].filter(Boolean).join(', ')})` : ''}`)
      .join(' · ');
  }
  return [
    per.length ? 'P' + per.join('/') : '',
    cls.join(' / '),
    [rm.join(' / '), tc.join(' / ')].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
}
function streak() {
  const g = +mset().dailyGoal;
  if (!g) return 0;
  const met = (x) => goalN(callsOn(x)) >= g;
  let d = startOfDay(new Date()),
    n = 0;
  if (!met(d)) d = addDays(d, -1); // today isn't over yet: start from yesterday
  for (let i = 0; i < 400; i++) {
    if (met(d)) n++;
    else if (openDay(d) && callsOn(d).length) break; // only a school day with some pull-outs but fewer than the goal breaks it (weekends, closed days and days off don't)
    d = addDays(d, -1);
  }
  return n;
}
function ring(v, goal, color) {
  const pct = goal ? Math.min(100, Math.round((v / goal) * 100)) : 0;
  return `<div class="pbar" title="${pct}%"><div style="width:${pct}%;background:${color}"></div></div>`;
}
function oldRing(v, goal, color) {
  const p = goal ? Math.min(1, v / goal) : 0,
    r = 26,
    C = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--s0)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(C * p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-size="14" font-weight="700" fill="var(--text)">${Math.round(p * 100)}%</text></svg>`;
}
function dayHeaderNote(d, busy) {
  const n = goalN(callsOn(d));
  return (
    [busy ? fmtDur(busy) + ' busy' : '', n ? `${n} pull-out${n > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') ||
    '&nbsp;'
  );
}

function renderMentor() {
  const ws = startOfWeek(S.cursor),
    we = addDays(ws, 6),
    today = startOfDay(new Date());
  const isCur = today >= ws && today <= we,
    st = goalsFor(ws);
  const hasGoal = +mset().dailyGoal > 0 || +mset().weeklyGoal > 0;
  const weekClosures = closures().filter((c) => c.start <= ymd(we) && c.end >= ymd(ws));
  const week = callsIn(ws, we),
    weekGoalN = goalN(week);
  const todayN = goalN(callsOn(today));
  const mentors = [
    ...new Set(
      Mall()
        .students.map((s) => s.mentor)
        .filter(Boolean),
    ),
  ]
    .filter(inSchool)
    .sort();
  const q = (S.mq || '').toLowerCase();
  const active = M().students.filter((s) => s.active !== false);
  const shown = active.filter(
    (s) =>
      !q ||
      [s.name, s.school, s.mentor, s.phone, s.idnum, s.classes, s.teacher, s.room].join(' ').toLowerCase().includes(q),
  );
  const wk = new Map();
  for (const c of week) {
    if (!wk.has(c.student_id)) wk.set(c.student_id, []);
    wk.get(c.student_id).push(c);
  }
  const isDone = (s) => upToDate(s, we, wk.get(s.id));
  const doneAll = active.filter(isDone);
  const dueKey = (s) => {
    const d = nextDue(s);
    return d ? ymd(d) : '0000';
  };
  const need = shown
    .filter((s) => !isDone(s))
    .sort((a, b) => +!!b.flagged - +!!a.flagged || dueKey(a).localeCompare(dueKey(b)) || a.name.localeCompare(b.name));
  const done = shown.filter(isDone).sort((a, b) => (lastCall(b.id)?.at || '').localeCompare(lastCall(a.id)?.at || ''));
  const pct = active.length ? Math.round((doneAll.length / active.length) * 100) : 0;
  const gDue = gradeDue(isCur ? today : ws),
    gLeft = gDue ? dayDiff(today, gDue) : 99;
  const away = awayList(M().students, M().calls),
    awayIds = new Map(away.map((x) => [x.s.id, x]));

  const phoneLinks = (s) => (s.phone ? `<a href="${telHref(s.phone)}" title="Call">${esc(s.phone)}</a>` : '');
  const acts = (s) =>
    TEAMV()
      ? `<div class="ms-acts"><button data-q="reached" title="Log a pull-out for ${esc(s.mentor || 'their mentor')}">Came in</button><button data-q="no-show">Didn't come in</button><button data-mlog title="Log a different day/time">...</button></div>`
      : `<div class="ms-acts"><button data-q="reached">Came in</button><button data-q="no-show">Didn't come in</button>${isCur ? '<button data-absent title="Absent from school today: move to the next school day (not a no-show)">Absent</button>' : ''}<button data-mlog title="Log a different day/time">...</button></div>`;
  const needRow = (s) => {
    const tries = (wk.get(s.id) || []).slice().sort((a, b) => a.at.localeCompare(b.at)),
      lr = lastCall(s.id, (c) => c.outcome === 'reached');
    const lt = tries[tries.length - 1];
    const sub = tries.length
      ? `${tries.length} pull-out${tries.length > 1 ? 's' : ''} this week · last <span class="ob" style="--c:${outC(lt)}">${outL(lt)}</span> ${relDay(lt.at)}`
      : lr
        ? `Last came in ${fullDay(lr.at)}`
        : '<span style="color:var(--peach)">Not seen yet</span>';
    const nd = nextDue(s),
      aw = awayIds.get(s.id);
    return `<div class="ms-row${aw ? ' away' : ''}" data-sid="${s.id}"><div class="ms-av" style="--c:${avColor(s.name)}" data-mstu>${esc(initials(s.name))}</div><div class="ms-info" data-mstu><b>${s.flagged ? '<span class="flag">(!)</span> ' : ''}${esc(s.name)}${s.grade ? ` <span class="muted sm">· ${esc(s.grade)}th</span>` : ''}${s.idnum ? ` <span class="muted sm">· #${esc(s.idnum)}</span>` : ''}</b><div class="sub">${adminNote(s) ? `<span class="ob note-b" style="--c:var(--yellow)" title="${esc(adminNote(s).note)}">Note</span> ` : ''}${s.absentOn && s.nextAt && nextDue(s) && ymd(nextDue(s)) === s.nextAt ? `<span class="ob" style="--c:var(--yellow)">Absent ${s.absentOn === ymd(new Date()) ? 'today' : fmtDateShort(parseD(s.absentOn))}</span> ` : ''}${aw && aw.at ? `<span class="ob away-b" style="--c:var(--red)" title="${esc(awayTitle(aw))}">Not seen in ${awayText(aw)}</span> ` : ''}${sub}${nd ? ' · ' + dueSpan(nd) : ''}</div>${pullInfo(s) ? `<div class="pull">${esc(pullInfo(s))}</div>` : ''}<div>${phoneLinks(s)}</div></div>${acts(s)}</div>`;
  };
  const doneRow = (s) => {
    const c = lastCall(s.id, (x) => x.outcome === 'reached') || lastCall(s.id);
    return `<div class="ms-row" data-sid="${s.id}"><div class="ms-av" style="--c:${avColor(s.name)}" data-mstu>${esc(initials(s.name))}</div><div class="ms-info" data-mstu><b>${s.flagged ? '<span class="flag">(!)</span> ' : ''}${esc(s.name)}</b><div class="sub">${adminNote(s) ? `<span class="ob note-b" style="--c:var(--yellow)" title="${esc(adminNote(s).note)}">Note</span> ` : ''}<span class="ob" style="--c:${outC(c)}">${outL(c)}</span> ${fullDay(c.at)}, ${fmtTime(parseD(c.at))}${nextDue(s) ? ` <span class="muted">·</span> <span class="next-pull">Next pull-out: <span class="np">${fmtDateShort(nextDue(s))}</span></span>` : ''}</div></div>${IS_ADMIN ? '' : '<div class="ms-acts"><button data-mlog title="Log another pull-out">Log</button></div>'}</div>`;
  };
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const perDay = days.map((d) => goalN(callsOn(d)));
  const maxDay = Math.max(+st.dailyGoal || 1, ...perDay) * 1.15;
  const log = week.slice().sort((a, b) => b.at.localeCompare(a.at));

  const h = `<div class="mentor">
    <div class="m-toolbar">
      <input id="mq" placeholder="${TEAMV() ? 'Search students, schools, mentors…' : 'Search your students…'}" value="${esc(S.mq || '')}">
      ${!IS_ADMIN && otherMentors().length ? `<select id="mhelp" title="Whose students to show">${['', ...otherMentors()].map((n) => `<option value="${esc(n)}" ${helpView() === n ? 'selected' : ''}>${n ? `My students + ${esc(n)}'s` : 'Only my students'}</option>`).join('')}</select>` : ''}
      ${
        IS_ADMIN && schoolSites().length > 1
          ? `<select id="mschool" title="Which school"><option value="">${schoolSites().length > 2 ? 'All schools' : 'Both schools'}</option>${schoolSites()
              .map((x) => `<option value="${esc(x)}" ${S.mschool === x ? 'selected' : ''}>${esc(x)}</option>`)
              .join('')}</select>`
          : ''
      }
      ${
        IS_ADMIN
          ? `<select id="mmentor"><option value="">All mentors</option>${can('own') ? `<option value="__me__" ${ownView() ? 'selected' : ''}>${meLabel()}</option>` : ''}${mentors
              .filter((m) => !sameName(m, adminName()))
              .map(
                (m) => `<option value="${esc(m)}" ${S.mmentor === m ? 'selected' : ''}>${esc(mentorLabel(m))}</option>`,
              )
              .join('')}</select>`
          : ''
      }
      <span class="spacer"></span>
      ${
        TEAMV()
          ? (can('send') ? '<button class="btn primary" data-mact="send">Send to team</button>' : '') +
            (can('logins') ? '<button class="btn" data-mact="logins">Logins</button>' : '') +
            `<button class="btn" data-mact="roster">Roster (${M().students.length})</button>` +
            (can('logins') || window.YES_ADMIN?.it
              ? '<button class="btn" data-mact="sheetadd">Add / remove students</button><button class="btn" data-mact="share">Shared rosters</button><button class="btn" data-mact="roscheck">Check rosters</button>'
              : '') +
            '<button class="btn" data-mact="report">Print report</button>' +
            (window.YES_ADMIN?.it && !itAsAdmin()
              ? '<button class="btn" data-mact="ittools">I.T. tools</button>'
              : '') +
            `<details class="more-menu"><summary class="btn">More ▾</summary><div class="more-pop">` +
            '<button class="btn" data-mact="coverage">Coverage</button>' +
            (isDirector() ? '<button class="btn" data-mact="overview">Overview</button>' : '') +
            (window.YES_ADMIN?.it
              ? '<button class="btn" data-mact="psread">Read PowerSchool passes</button><button class="btn" data-mact="pspass">Print passes</button><button class="btn" data-mact="copyids">Copy student IDs</button>'
              : '') +
            (can('sessions') && window.YES_ADMIN?.it
              ? '<button class="btn" data-mact="attendance">Attendance</button>'
              : '') +
            '<button class="btn" data-mact="goals">Goals</button><button class="btn" data-mact="csv">Export week</button></div></details>'
          : `<button class="btn primary" data-mact="add">Add student</button>
      <button class="btn" data-mact="planner">Import planner</button>
      <button class="btn" data-mact="import">Paste roster</button>
      <button class="btn" data-mact="roster">Roster (${M().students.length})</button>
      <button class="btn" data-mact="goals">Goals</button>
      <button class="btn" data-mact="csv" title="Download this week's pull-outs">Export week</button>`
      }
    </div>
    ${M().students.length && isCur ? quickBar('main') : ''}
    ${!M().students.length && TEAMV() ? `<div class="m-hero"><h2>Mentoring</h2><p class="muted">${S.mmentor ? `${esc(S.mmentor)} has no students synced yet.` : 'No mentors have synced yet. Make their passcodes under Logins, and their students show up here once they sign in.'}</p></div>` : ''}
    ${!M().students.length && !TEAMV() ? `<div class="m-hero"><h2>Mentoring</h2><p class="muted">No students yet. Add them one at a time or paste a list.</p><div class="row" style="justify-content:center"><button class="btn primary" data-mact="add">Add student</button><button class="btn" data-mact="planner">Import a planner (Excel/PDF)</button><button class="btn" data-mact="import">Paste a roster</button></div></div>` : ''}
    ${weekClosures.map((c) => `<div class="m-closed"><b>IYT room closed</b> ${fmtDateShort(parseD(c.start))}${c.end !== c.start ? ' – ' + fmtDateShort(parseD(c.end)) : ''}${c.label ? ' · ' + esc(c.label) : ''}. No pull-outs those days; anyone due then moves to the next open day.</div>`).join('')}
    ${TEAMV() ? teamCard(ws, we) : ''}
    <div class="m-stats">
      <div class="m-stat">${hasGoal ? ring(isCur ? todayN : 0, +st.dailyGoal, 'var(--accent)') : ''}<div><div class="lbl">Today</div><div class="big">${isCur ? todayN : '–'}${hasGoal ? `<span class="muted" style="font-size:15px"> / ${st.dailyGoal}</span>` : ''}</div><div class="muted sm">${isCur ? (closedOn(today) ? 'IYT room closed today' : !hasGoal ? 'came in today' : todayN >= st.dailyGoal ? 'Goal met' : `${st.dailyGoal - todayN} more to go`) : 'Viewing another week'}</div></div></div>
      <div class="m-stat">${hasGoal ? ring(weekGoalN, +st.weeklyGoal, 'var(--mauve)') : ''}<div><div class="lbl">This week</div><div class="big">${weekGoalN}${hasGoal ? `<span class="muted" style="font-size:15px"> / ${st.weeklyGoal}</span>` : ''}</div><div class="muted sm">${!hasGoal ? 'came in this week' : !st.weeklyGoal ? 'room closed this week' : weekGoalN >= st.weeklyGoal ? 'Goal met' : `${st.weeklyGoal - weekGoalN} more to go`}${st.openDays < 5 && st.weeklyGoal ? ` (${st.openDays}-day week)` : ''}</div></div></div>
      <div class="m-stat">${ring(doneAll.length, active.length, 'var(--green)')}<div><div class="lbl">Up to date</div><div class="big">${doneAll.length}<span class="muted" style="font-size:15px"> / ${active.length}</span></div><div class="muted sm">${active.length - doneAll.length} due this week</div></div></div>
      <div class="m-stat ${isCur && gLeft <= 1 ? 'g-soon' : ''}"><div><div class="lbl">Grade check-ins due</div><div class="big">${gDue ? gradeWhen(gDue) : 'Not set yet'}</div><div class="muted sm">${isCur && gDue ? (gLeft === 0 ? 'today' : gLeft === 1 ? 'tomorrow' : 'in ' + gLeft + ' days') : ''} ${gradeRounds() ? '' : '· every ' + (+mset().gradeEvery || 14) + ' days'}</div>${mset().gradeLast ? `<div class="muted sm">Last done ${fmtDateShort(parseD(mset().gradeLast))}</div>` : ''}${isCur && !IS_ADMIN ? (gradeRecent() ? `<div class="g-ok">✓ Completed ${fmtDateShort(gradeRecent())} <button class="linkbtn sm" id="gUndoBtn" title="Mark them not done">Undo</button></div>` : '<button class="btn sm primary" id="gDoneBtn" style="margin-top:4px">✓ I did grade check-ins</button>') : ''}</div></div>
      ${!hasGoal ? '' : ''}<div class="m-stat" ${hasGoal ? '' : 'hidden'}><div><div class="lbl">Goal streak</div><div class="big">${streak()}<span class="muted" style="font-size:15px"> day${streak() === 1 ? '' : 's'}</span></div><div class="muted sm">school days in a row with ${+mset().dailyGoal} ${mset().countMode === 'reached' ? 'who came in' : 'students pulled out'}</div></div></div>
    </div>
    <div class="m-week"><div class="row" style="justify-content:space-between;margin-bottom:6px"><b style="font-size:13px">Pull-outs per day</b><span class="muted sm">${hasGoal ? `goal: ${st.dailyGoal}/day` : ''}</span></div>
      <div class="m-days">${st.dailyGoal ? `<div class="goal-line" style="bottom:calc(${(st.dailyGoal / maxDay) * 100}% * 0.78 + 22px)"></div>` : ''}${days
        .map((d, i) => {
          const v = perDay[i];
          return `<div class="m-day ${v >= st.dailyGoal && v ? 'met' : v ? 'part' : ''} ${sameDay(d, today) ? 'today' : ''}" title="${fmtDateShort(d)}: ${v}"><span>${v || ''}</span><div class="b" style="height:${(v / maxDay) * 78}%"></div><span>${closedOn(d) ? 'closed' : DAYS[d.getDay()] + ' ' + d.getDate()}</span></div>`;
        })
        .join('')}</div></div>
    ${
      away.length && M().students.length
        ? `<div class="m-away"><div class="row" style="justify-content:space-between;align-items:baseline"><b>Haven't come in for 2+ weeks <span class="muted">(${away.length})</span></b><span class="muted sm">school days only · closed weeks don't count</span></div>
      <div class="away-chips">${away.map((x) => `<button class="away-chip" data-sid="${x.s.id}" data-mstu title="${esc(awayTitle(x))}">${esc(x.s.name)}${IS_ADMIN && !S.mmentor && x.s.mentor ? ` <span class="muted">· ${esc(x.s.mentor)}</span>` : ''} <span class="aw">${awayText(x)}</span></button>`).join('')}</div></div>`
        : ''
    }
    <div class="m-cols">
      <div class="m-list"><h3><span>${st.openDays === 0 ? 'Still due (room closed this week)' : 'Due this week'} <span class="muted">(${need.length})</span></span></h3>${need.map(needRow).join('') || `<div class="m-empty">${active.length ? (q ? 'No matches' : 'Nobody else is due this week.') : 'No students yet'}</div>`}</div>
      <div class="m-list"><h3><span>Up to date <span class="muted">(${done.length})</span></span></h3>${done.map(doneRow).join('') || '<div class="m-empty">Nobody yet</div>'}</div>
    </div>
    <div class="m-list m-log"><h3><span>This week's pull-outs <span class="muted">(${log.length})</span></span></h3>${
      log
        .map((c) => {
          const s = stuById(c.student_id);
          return `<div class="ms-row" data-cid="${c.id}"><span class="muted sm">${DAYS[parseD(c.at).getDay()]} ${fmtTime(parseD(c.at))}</span><div class="ms-info" data-medit><b>${esc(s?.name || 'Removed student')}</b><div class="sub"><span class="ob" style="--c:${outC(c)}">${outL(c)}</span></div></div><div class="ms-acts">${c.outcome === 'no-show' && !TEAMV() ? '<button data-mswap title="Someone else came in instead">Swap</button>' : ''}<button data-medit>Edit</button><button data-mdel>Delete</button></div></div>`;
        })
        .join('') || '<div class="m-empty">Nothing logged this week</div>'
    }</div>
  </div>`;
  $('#main').innerHTML = h;
  const root = $('.mentor');
  const mq = $('#mq');
  mq.oninput = () => {
    S.mq = mq.value;
    const pos = mq.selectionStart;
    renderMentor();
    const n = $('#mq');
    n.focus();
    n.setSelectionRange(pos, pos);
  };
  $('#mmentor')?.addEventListener('change', (e) => setViewAs(e.target.value));

  $('#mschool')?.addEventListener('change', (e) => setSchoolView(e.target.value));
  $('#mhelp')?.addEventListener('change', (e) => setHelp(e.target.value));
  root.onclick = async (e) => {
    const a = e.target.closest('[data-mact]')?.dataset.mact;
    if (a) $$('.more-menu[open]').forEach((d) => d.removeAttribute('open'));
    if (a === 'add') return openStudent(null);
    if (a === 'import') return openImport();
    if (a === 'planner') return openPlannerImport();
    if (a === 'sync') return openSync();
    if (a === 'send') return openSend();
    if (a === 'sheetadd') return openSheetAdd();
    if (a === 'share') return openShare();
    if (a === 'roscheck') return openRosterCheck();
    if (a === 'logins') return can('logins') ? openLogins() : toast("You don't have access to logins. Ask I.T.");
    if (a === 'coverage') return openCoverage();
    if (a === 'psread') return openPsRead();
    if (a === 'pspass') return openPsPrint();
    if (a === 'copyids') return openCopyIds();
    if (a === 'attendance') return window.YES_ADMIN?.it ? openAttendance() : null; // attendance import: IT page only
    if (a === 'overview') return dirPage() ? setView('director') : openOverview();
    if (a === 'report') return openReport();
    if (a === 'ittools') return openIT(undefined, true);
    if (e.target.id === 'gDoneBtn') return gradeDoneNow();
    if (e.target.id === 'gUndoBtn') return gradeUndo();
    if (a === 'roster') return openRoster();
    if (a === 'goals') return openGoals();
    if (a === 'csv') return exportWeekCSV(ws, we);
    if (e.target.closest('a[href^="tel:"]')) return;
    const row = e.target.closest('[data-sid]'),
      sid = row ? +row.dataset.sid : null;
    const qb = e.target.closest('[data-q]');
    if (qb && sid) {
      if (isCur) return quickLog(sid, qb.dataset.q);
      return openLog({ sid, preset: { outcome: qb.dataset.q, at: ymd(ws) + 'T12:00' } });
    }
    if (e.target.closest('[data-absent]') && sid) return markAbsent(sid);
    if (e.target.closest('[data-mlog]') && sid)
      return openLog({ sid, preset: isCur ? {} : { at: ymd(ws) + 'T12:00' } });
    if (e.target.closest('[data-mstu]') && sid) return TEAMV() ? openDueCard(stuById(sid)) : openStudent(stuById(sid));
    const crow = e.target.closest('[data-cid]'),
      cid = crow ? +crow.dataset.cid : null;
    if (cid && e.target.closest('[data-mdel]')) return deleteCall(cid);
    if (cid && e.target.closest('[data-mswap]')) return openSwap(M().calls.find((c) => c.id === cid));
    if (cid && e.target.closest('[data-medit]')) return openLog({ call: M().calls.find((c) => c.id === cid) });
    const day = e.target.closest('.m-day');
    if (day) {
      const i = [...day.parentNode.querySelectorAll('.m-day')].indexOf(day);
      goDate(days[i], 'day');
    }
  };
}
function gradeReminder() {
  const d = gradeDue();
  if (!d) return;
  const left = dayDiff(new Date(), d),
    key = 'orbit.gradeToast';
  if (left > 1 || store.get(key) === ymd(new Date())) return;
  store.set(key, ymd(new Date()));
  toast(`Reminder: grade check-ins are due ${left === 0 ? 'today' : 'tomorrow'} (${fmtDateShort(d)})`, {
    duration: 12000,
  });
}
function awayReminder() {
  if (IS_ADMIN) return;
  const key = 'yes.awayToast.' + LS_KEY;
  if (store.get(key) === ymd(new Date()) || !openDay(new Date())) return;
  const n = awayList(M().students, M().calls).length;
  if (!n) return;
  store.set(key, ymd(new Date()));
  toast(`${n} student${n > 1 ? "s haven't" : " hasn't"} come in for 2+ weeks.`, { duration: 10000 });
}
function renderMentorCard() {
  if (IS_ADMIN && $('#viewAs')) renderViewAs();
  setTimeout(gradeReminder, 800);
  setTimeout(awayReminder, 1600);
  const tg = $('#ciToggle');
  if (tg) {
    tg.checked = S.settings.showCheckins !== false;
    tg.onchange = () => saveSettings({ showCheckins: tg.checked });
  }
  const el = $('#mentorCard');
  if (!el) return;
  const active = M().students.filter((s) => s.active !== false);
  if (!active.length) {
    el.innerHTML = '';
    return;
  }
  const today = startOfDay(new Date()),
    ws = startOfWeek(today),
    st = goalsFor(ws);
  const t = goalN(callsOn(today)),
    w = callsIn(ws, addDays(ws, 6));
  const we = addDays(ws, 6),
    byS = new Map();
  for (const c of w) {
    if (!byS.has(c.student_id)) byS.set(c.student_id, []);
    byS.get(c.student_id).push(c);
  }
  const left = active.filter((s) => !upToDate(s, we, byS.get(s.id))).length;
  const awayN = awayList(M().students, M().calls).length;
  el.innerHTML = `<div class="card mentor-card" data-gomentor><h4>Mentoring</h4><div class="row" style="justify-content:space-between"><span>Today <b>${t}${+mset().dailyGoal ? '/' + st.dailyGoal : ''}</b></span><span>Week <b>${goalN(w)}${+mset().weeklyGoal ? '/' + st.weeklyGoal : ''}</b></span></div>${+mset().dailyGoal ? `<div class="mbar"><div style="width:${Math.min(100, (t / Math.max(1, st.dailyGoal)) * 100)}%"></div></div>` : ''}<div class="muted sm" style="margin-top:6px">${gradeDue() ? `Grade check-ins due ${gradeWhen(gradeDue())}${((n) => (n === 0 ? ' (today)' : n === 1 ? ' (tomorrow)' : ` (in ${n} days)`))(dayDiff(new Date(), gradeDue()))}` : 'Next grade check-ins: not set yet'}</div><div class="muted sm">${left ? `${left} student${left > 1 ? 's' : ''} ${left === 1 ? 'is' : 'are'} due this week` : 'Nobody else is due this week'}</div>${awayN ? `<div class="sm" style="color:var(--red)">${awayN} haven't come in for 2+ weeks</div>` : ''}</div>`;
  el.insertAdjacentHTML('beforeend', quickBar('side', true)); // the admin logs sessions from here too
  el.onclick = (e) => {
    if (e.target.closest('[data-qbar]')) return;
    closeSidebar();
    setView('mentor');
  };
}
