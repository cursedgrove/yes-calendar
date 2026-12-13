/*
 * core/utils.js
 * Small helpers used everywhere: dates, text, $(), the app state S.
 */
'use strict';

const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* blocked */
    }
  },
};

/* ======================================================================== utils */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ymdhm = (d) => `${ymd(d)}T${hm(d)}`;
const parseD = (s) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (s.length > 10) {
    const [h, mi] = s.slice(11, 16).split(':').map(Number);
    dt.setHours(h, mi);
  }
  return dt;
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const addMin = (d, n) => new Date(d.getTime() + n * 60000);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayDiff = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const clone = (o) => JSON.parse(JSON.stringify(o));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_L = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_S = MONTHS.map((m) => m.slice(0, 3));
const ORD = ['', 'first', 'second', 'third', 'fourth'];
const COLORS = [
  '#89b4fa',
  '#74c7ec',
  '#94e2d5',
  '#a6e3a1',
  '#f9e2af',
  '#fab387',
  '#eba0ac',
  '#f38ba8',
  '#cba6f7',
  '#f5c2e7',
  '#b4befe',
  '#9399b2',
];
const HOUR = 48;

const S = {
  user: null,
  settings: {},
  calendars: [],
  events: [],
  tasks: [],
  view: window.YES_ADMIN
    ? window.YES_ADMIN.director
      ? 'director'
      : (!window.YES_ADMIN.it && store.get('yes.adminStartView')) || 'mentor'
    : store.get('orbit.view') || 'week',
  cursor: startOfDay(new Date()),
  mini: null,
  occ: new Map(),
  dragging: false,
  showDone: false,
  modalResolve: null,
  booted: false,
  lastPointer: 'mouse',
};

function fmtTime(d) {
  const h = d.getHours(),
    m = d.getMinutes();
  if (S.settings.timeFormat === '24') return `${pad(h)}:${pad(m)}`;
  return `${h % 12 || 12}${m ? ':' + pad(m) : ''}${h < 12 ? 'am' : 'pm'}`;
}
function hourLabel(h) {
  if (S.settings.timeFormat === '24') return `${pad(h)}:00`;
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}
const fmtDateShort = (d) => `${DAYS[d.getDay()]}, ${MONTHS_S[d.getMonth()]} ${d.getDate()}`;
const fmtDateLong = (d) =>
  `${DAYS_L[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : ''}`;
function fmtDur(min) {
  min = Math.round(min);
  const h = Math.floor(min / 60),
    m = min % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}
function fmtRem(m) {
  if (m === 0) return 'at start';
  if (m % 10080 === 0) return `${m / 10080} week${m > 10080 ? 's' : ''}`;
  if (m % 1440 === 0) return `${m / 1440} day${m > 1440 ? 's' : ''}`;
  if (m % 60 === 0) return `${m / 60} hour${m > 60 ? 's' : ''}`;
  return `${m} min`;
}
function fmtCountdown(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `in ${min} min`;
  if (min < 1440) return `in ${fmtDur(min)}`;
  const d = Math.round(min / 1440);
  return `in ${d} day${d > 1 ? 's' : ''}`;
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
function tzLabel() {
  try {
    return (
      new Intl.DateTimeFormat([], { timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value || ''
    );
  } catch {
    return '';
  }
}
const startOfWeek = (d) => addDays(startOfDay(d), -((d.getDay() - (+S.settings.weekStart || 0) + 7) % 7));
const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
const calById = (id) => S.calendars.find((c) => c.id === id);
const evColor = (ev) => (ev.holiday ? 'var(--yellow)' : ev.color || calById(ev.calendar_id)?.color || '#89b4fa');
const defaultCalId = () => (S.calendars.find((c) => c.visible) || S.calendars[0])?.id;
function nextSlot() {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60);
  if (!sameDay(S.cursor, new Date()))
    return new Date(S.cursor.getFullYear(), S.cursor.getMonth(), S.cursor.getDate(), 9);
  return d;
}
