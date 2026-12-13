/*
 * sync/team-sync.js
 * Talking to the team Google script: syncCall(), sign-in tokens, errors.
 */
'use strict';

/* ======================================================================== team sync through a shared Google Sheet */
// Mentors: every change to your students or pull-outs is sent to the Sheet a few seconds later.
// Boss: everyone's students and pull-outs are read from the Sheet every minute (and when you come back to the window).
// each copy (your calendar, the test copy, the admin copies) keeps its own sync settings
const SYNC_KEY = 'yes.sync.' + LS_KEY;
if (!store.get(SYNC_KEY) && LS_KEY === 'orbit.data.v1' && store.get('yes.sync'))
  store.set(SYNC_KEY, store.get('yes.sync'));
const syncCfg = () => (FRAME ? { ...frameMemo('syncCfg', syncCfgNow) } : syncCfgNow()); // a copy: callers may change it
const syncCfgNow = () => {
  let c;
  try {
    c = JSON.parse(store.get(SYNC_KEY) || '{}') || {};
  } catch {
    c = {};
  }
  const A = window.YES_ADMIN;
  if (A) c = { on: A.on !== false, ...c, role: 'boss' };
  c.url = (A && A.url) || (typeof TEAM_URL !== 'undefined' ? TEAM_URL : ''); // built in, not something people type
  if (!c.code) c.code = typeof sessCode === 'function' ? sessCode() : '';
  if (!c.token) c.token = typeof sessCode === 'function' ? sessCode('token') : '';
  return c;
};
const syncLastBy = () => {
  try {
    return JSON.parse(store.get(SYNC_KEY + '.last') || '{}') || {};
  } catch {
    return {};
  }
};
const syncSave = (c) => store.set(SYNC_KEY, JSON.stringify(c));
const SY = { busy: false, timer: null, last: '', err: '', seen: new Map() };
const syncOn = () => {
  const c = syncCfg();
  return !!(c.url && c.on !== false && (c.role === 'boss' ? c.code : c.token && c.name));
};

// "Chrome on Windows", "Safari on iPhone"...: shown to IT next to signed-in devices and problem reports
// a random id for this browser, so IT can tell the admin's computers apart (and sign one out)
/* How often a background tab checks in. On screen: every tick. Hidden for a while, or at night / on weekends: less often,
   so a dozen calendars left open all day and night stay well inside Google's daily limits for the team script. */
let HIDDEN_SINCE = document.hidden ? Date.now() : 0;
document.addEventListener('visibilitychange', () => {
  HIDDEN_SINCE = document.hidden ? Date.now() : 0;
});
// nobody touching the page for a while (a computer left on) counts like a hidden tab
let LAST_INPUT = Date.now();
const IDLE_AFTER = 15 * 60000,
  MIN = 60000;
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
  addEventListener(
    ev,
    () => {
      const was = Date.now() - LAST_INPUT;
      LAST_INPUT = Date.now();
      if (was > IDLE_AFTER && !document.hidden) window.dispatchEvent(new Event('yes-back')); // back at the computer: catch up right away
    },
    { capture: true, passive: true },
  ),
);
function awayFor() {
  // ms since the person last looked at / used this calendar (0 = they're here)
  if (document.hidden) return Date.now() - HIDDEN_SINCE;
  const idle = Date.now() - LAST_INPUT;
  return idle > IDLE_AFTER ? idle : 0;
}
function bgPace(base) {
  // how many ms between runs right now, for a job that normally runs every `base` ms
  const away = awayFor();
  if (!away) return base;
  const d = new Date(),
    h = d.getHours(),
    off = d.getDay() === 0 || d.getDay() === 6 || h < 6 || h >= 20;
  if (off) return Math.max(base, 15 * MIN); // nights and weekends: every 15 minutes
  if (away > 30 * MIN) return Math.max(base, 10 * MIN); // away 30+ minutes: every 10 minutes
  if (away > 5 * MIN) return Math.max(base * 6, 2 * MIN); // away 5+ minutes: every 2 minutes or slower
  return base;
}
function bgPaced(base, fn) {
  let last = 0;
  return () => {
    const now = Date.now();
    if (now - last < bgPace(base) - 500) return;
    last = now;
    return fn();
  };
}
/* A timer that keeps its pace in a background tab. Browsers slow normal timers down a lot in hidden tabs
   (Chrome: to once a minute after 5 minutes); a tiny worker's timer isn't slowed, so the calendar stays live. */
let BG_WORKER = null;
const BG_JOBS = new Map();
function bgEvery(ms, fn) {
  const id = BG_JOBS.size + 1;
  BG_JOBS.set(id, fn);
  try {
    if (!BG_WORKER) {
      BG_WORKER = new Worker(
        window.URL.createObjectURL(
          new Blob(['onmessage=e=>{const[id,ms]=e.data;setInterval(()=>postMessage(id),ms)}'], {
            type: 'text/javascript',
          }),
        ),
      );
      BG_WORKER.onmessage = (e) => {
        const f = BG_JOBS.get(e.data);
        if (f) {
          try {
            const p = f();
            if (p && p.catch) p.catch(() => {});
          } catch {
            /* the job reports its own problems */
          }
        }
      };
    }
    BG_WORKER.postMessage([id, ms]);
  } catch {
    setInterval(() => {
      try {
        fn();
      } catch {
        /* same */
      }
    }, ms);
  } // no workers here: a normal timer
}
function devId() {
  let id = store.get('yes.devId');
  if (!id) {
    id =
      (crypto.getRandomValues
        ? [...crypto.getRandomValues(new Uint8Array(8))].map((b) => (b % 36).toString(36)).join('')
        : Math.random().toString(36).slice(2, 10)) + Date.now().toString(36).slice(-4);
    store.set('yes.devId', id);
  }
  return id;
}
function deviceName() {
  const u = navigator.userAgent;
  const b = /Edg\//.test(u)
    ? 'Edge'
    : /OPR\//.test(u)
      ? 'Opera'
      : /Chrome\//.test(u)
        ? 'Chrome'
        : /Firefox\//.test(u)
          ? 'Firefox'
          : /Safari\//.test(u)
            ? 'Safari'
            : 'Browser';
  const o = /iPhone/.test(u)
    ? 'iPhone'
    : /iPad/.test(u)
      ? 'iPad'
      : /Android/.test(u)
        ? 'Android'
        : /CrOS/.test(u)
          ? 'Chromebook'
          : /Windows/.test(u)
            ? 'Windows'
            : /Mac OS X/.test(u)
              ? 'Mac'
              : /Linux/.test(u)
                ? 'Linux'
                : '';
  return o ? `${b} on ${o}` : b;
}
// a problem on this calendar goes to the IT error log (the same problem at most every 10 minutes from here)
const ERR_SENT = new Map();
function reportError(where, err) {
  try {
    const message = String((err && err.message) || err || '').slice(0, 300);
    if (!message || !syncOn() || /No internet|Couldn't connect|signed out/i.test(message)) return; // being offline isn't a bug
    const k = where + '|' + message,
      now = Date.now();
    if (now - (ERR_SENT.get(k) || 0) < 600000) return;
    ERR_SENT.set(k, now);
    syncCall({
      action: 'log-error',
      build: YES_BUILD,
      where,
      message,
      device: deviceName() + ' · ' + (document.title.match(/OUR Calendar[^·]*$/) || [''])[0],
    }).catch(() => {});
    step('problem', where + ': ' + message);
    sendReport({ kind: 'auto', where, message }, where === 'page');
  } catch {
    /* never let reporting cause a problem */
  }
}
// which part of the code it was in (the first named function in the stack), so IT can find it
const errSpot = (err) => {
  const lines = String((err && err.stack) || '').split('\n');
  const names = lines
    .map(
      (l) =>
        (l.match(
          /at (?:async )?(?:Object\.|HTMLElement\.|HTMLButtonElement\.)?([A-Za-z_$][\w$]*)(?: \[as \w+\])? \(/,
        ) ||
          l.match(/^([A-Za-z_$][\w$]*)@/) ||
          [])[1],
    )
    .filter((x) => x && !/^(Object|Array|Promise|eval|HTMLElement|HTMLButtonElement)$/.test(x));
  const at = (lines.map((l) => l.match(/:(\d+):(\d+)\)?\s*$/)).find(Boolean) || [])[1];
  return (names.length ? ' · in ' + names.slice(0, 2).join(' < ') : '') + (at ? ` (line ${at})` : '');
};
addEventListener('error', (e) => {
  if (e && e.message && !/ResizeObserver|Script error/.test(e.message))
    reportError('page', e.message + (errSpot(e.error) || (e.lineno ? ` (line ${e.lineno})` : '')));
});
addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  reportError('page', r && r.message ? r.message + errSpot(r) : r);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest || !e.target.closest('.more-menu'))
    $$('.more-menu[open]').forEach((d) => d.removeAttribute('open'));
}); // the More menu closes when you click elsewhere
