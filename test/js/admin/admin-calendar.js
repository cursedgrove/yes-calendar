/*
 * admin/admin-calendar.js
 * Admin calendar settings from IT, sounds and desktop notifications.
 */
'use strict';

/* ---------- the admin calendar: settings IT set for it, and noticing IT signed this computer out ---------- */
async function adminWatch() {
  if (!syncOn() || !['admin', 'admintest', 'director'].includes(loginMode()) || SY.confOff || SY.confBusy) return;
  if (Date.now() - (SY.confAt || 0) < 30000) return; // every 30 s is plenty (background tabs too)
  SY.confAt = Date.now();
  SY.confBusy = true;
  let j;
  try {
    j = await syncCall({ action: 'admin-conf-get' });
  } catch (e) {
    if (/Unknown action/.test(e.message)) SY.confOff = true;
    return;
  } finally {
    SY.confBusy = false;
  }
  if (j && j.ok && j.name !== undefined) {
    const c = syncCfg(),
      perms = j.perms || null;
    if (
      j.name !== (c.adminWho || '') ||
      JSON.stringify(perms) !== JSON.stringify(c.perms || null) ||
      (j.adminRole || '') !== (c.adminRole || '') ||
      (j.mainName || '') !== (c.mainName || '') ||
      JSON.stringify(j.schools || null) !== JSON.stringify(c.schools || null)
    ) {
      let raw = {};
      try {
        raw = JSON.parse(store.get(SYNC_KEY) || '{}') || {};
      } catch {
        raw = {};
      } // not syncCfg(): that has the session-only code in it
      syncSave({
        ...raw,
        adminWho: j.name,
        perms,
        adminRole: j.adminRole || '',
        mainName: j.mainName || '',
        schools: j.schools || null,
      });
      if (typeof applyScope === 'function') applyScope();
      const L = loginInfo();
      if (L) store.set(LOGIN_KEY, JSON.stringify({ ...L, name: j.name }));
      renderWho();
      renderViewAs();
      render();
    }
  }
  if (j && j.ok && j.msg !== undefined) {
    SY.dirMsg = j.msg;
    if (typeof renderDirMsg === 'function') renderDirMsg();
  }
  const k = 'yes.adminConf.' + LS_KEY;
  if (j && j.ok && j.stamp && store.get(k) !== j.stamp) {
    store.set(k, j.stamp);
    try {
      await applyAdminConf(j.conf || {});
    } catch (e) {
      reportError('admin settings', e);
    }
  }
}
async function plannerWatch() {
  // one tiny call: has the admin sent something, or has my planner Sheet tab changed?
  if (!syncOn() || SY.watchBusy) return;
  const c = syncCfg();
  if (c.role === 'boss') return;
  SY.watchBusy = true;
  let j;
  try {
    j = await syncCall({ action: 'planner-stamp', name: c.name }, c);
  } catch {
    return;
  } finally {
    SY.watchBusy = false;
  }
  if (!j || !j.ok) return;
  checkReload(j.reloadAt);
  checkNotice(j.notice);
  if (j.annStamp !== undefined) {
    // team script v18+: admin updates show up within seconds
    SY.annWatch = true;
    if (SY.annStamp === undefined) SY.annStamp = j.annStamp;
    else if (j.annStamp !== SY.annStamp) {
      SY.annStamp = j.annStamp;
      try {
        await annRefresh(c);
      } catch (e) {
        console.warn('admin updates', e.message);
      }
    }
  }
  if (j.goal !== undefined) {
    const me = syncCfg().name || '';
    setGoals(j.goal ? { [me]: j.goal } : {});
  }
  if (j.school !== undefined && j.school !== SY.school) {
    SY.school = j.school;
    store.set('yes.school.' + LS_KEY, j.school);
  } // which school my planner tab says I'm at
  if (j.dataStamp !== undefined) {
    // the admin logged or changed a session for one of my students
    if (SY.dataStamp === undefined) SY.dataStamp = j.dataStamp;
    else if (j.dataStamp !== SY.dataStamp) {
      SY.dataStamp = j.dataStamp;
      setTimeout(() => syncNow(true), 0);
    }
  }
  if (!LIVE_ON || SY.busy) return; // keeps going in a background tab too
  SY.liveWatching = !!j.watching;
  if (SY.liveStamp === undefined) {
    SY.liveStamp = j.stamp;
    return;
  } // first look: the regular sync reads it anyway
  if (j.stamp === SY.liveStamp) return;
  SY.liveStamp = j.stamp;
  if (SY.busy) return;
  SY.busy = true;
  try {
    if (await plannerLiveSync(c, true)) {
      await mentorSync(c);
      toast('Updated from the planner Sheet');
    }
  } catch (e) {
    console.warn('planner sheet', e.message);
    reportError('planner sheet', e);
  } finally {
    SY.busy = false;
  }
}
/* ---------- a sound (and a desktop notification when the tab is in the background) when the admin sends something ---------- */
let AUDIO = null;
const annSoundOn = () => store.get('yes.annSound') !== 'off';
function unlockAudio() {
  // browsers only allow sound after the person has clicked or typed on the page once
  try {
    AUDIO = AUDIO || new (window.AudioContext || window.webkitAudioContext)();
    if (AUDIO.state === 'suspended') AUDIO.resume();
  } catch {
    AUDIO = null;
  }
}
addEventListener('pointerdown', unlockAudio, { passive: true });
addEventListener('keydown', unlockAudio);
function chime() {
  unlockAudio();
  if (!AUDIO) return;
  const t = AUDIO.currentTime + 0.02;
  [
    [784, 0],
    [1047, 0.15],
    [1319, 0.3],
  ].forEach(([f, d]) => {
    // three soft rising notes
    const o = AUDIO.createOscillator(),
      g = AUDIO.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.22, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
    o.connect(g).connect(AUDIO.destination);
    o.start(t + d);
    o.stop(t + d + 0.65);
  });
}
function annAlert(items) {
  if (annSoundOn()) chime();
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const x = items[0];
    try {
      const n = new Notification(
        items.length > 1 ? `${items.length} new updates from your admin` : 'New from your admin',
        {
          body: items
            .map((y) => y.title)
            .join(' · ')
            .slice(0, 180),
          tag: 'yes-ann-' + x.id,
        },
      );
      n.onclick = () => {
        focus();
        n.close();
      };
    } catch {
      /* ignore */
    }
  }
}
function syncSoon() {
  if (!syncOn() || syncCfg().role === 'boss') return;
  clearTimeout(SY.timer);
  SY.timer = setTimeout(() => syncNow(), 4000);
}
function syncInit() {
  const raw = api;
  api = async function (method, path, body) {
    const r = await raw(method, path, body);
    if (method !== 'GET' && /^(students|calls|import|backup)/.test(path)) syncSoon();
    return r;
  };
  setTimeout(() => syncNow(), 1500);
  bgEvery(
    10000,
    bgPaced(60000, () => syncNow()),
  ); // boss: every minute; mentor: a safety resend (slower in a long-hidden tab)
  let watching = false;
  const watchLoop = async () => {
    if (watching) return;
    watching = true;
    try {
      await plannerWatch();
      await adminWatch();
    } finally {
      watching = false;
    }
  };
  bgEvery(10000, bgPaced(10000, watchLoop)); // every 10 s on screen and for a while in the background (see bgPace)
  setTimeout(watchLoop, 4000);
  addEventListener('online', () => watchLoop()); // back online: catch up right away
  addEventListener('visibilitychange', () => {
    if (!document.hidden) plannerWatch();
  });
  setInterval(() => {
    if (!SY.annWatch && document.hidden && syncOn() && syncCfg().role !== 'boss') annRefresh().catch(() => {});
  }, 60000); // older team script: background tab still hears about admin updates
  addEventListener('focus', () => syncNow());
  if (window.YES_ADMIN?.it)
    setTimeout(() => {
      if (!syncOn()) return;
      itCall({ action: 'it-health' })
        .then((h) => {
          if (!IT.health) {
            IT.health = h;
            IT.ms = 0;
          }
        })
        .catch(() => {});
      itCall({ action: 'it-errors', current: YES_BUILD })
        .then((j) => {
          IT_CACHE.errors = j;
        })
        .catch(() => {});
      itCall({ action: 'it-reports' })
        .then((j) => {
          IT_CACHE.reports = j;
        })
        .catch(() => {});
    }, 8000);
  if (IS_ADMIN)
    setTimeout(() => {
      try {
        if (syncOn() && (typeof can !== 'function' || can('logins'))) loginData().catch(() => {});
      } catch {
        /* not signed in yet */
      }
    }, 6000); // Logins ready before the first click
  addEventListener('yes-back', () => {
    syncNow();
    watchLoop();
  }); // was idle a while: get fresh right away
  addEventListener('online', () => syncNow());
  addEventListener('beforeunload', () => {
    const c = syncCfg();
    if (SY.timer && syncOn() && c.role !== 'boss')
      navigator.sendBeacon?.(
        c.url,
        new Blob([JSON.stringify({ ...syncPayload(c), code: c.code })], { type: 'text/plain' }),
      );
  });
  document.addEventListener(
    'click',
    () => {
      if (SY.reloadLater && $('#modalWrap').hidden && $('#popover').hidden) {
        SY.reloadLater = false;
        reload();
      }
    },
    true,
  );
  {
    const close0 = closeModal; // data that arrived while a window was open shows as soon as it closes (not on the next click)
    closeModal = function (...args) {
      const r = close0.apply(this, args);
      if (SY.reloadLater && $('#modalWrap').hidden && $('#popover').hidden) {
        SY.reloadLater = false;
        setTimeout(() => reload(), 0);
      }
      return r;
    };
  }
}

function openSync() {
  const c = syncCfg(),
    L = (typeof loginInfo === 'function' && loginInfo()) || {},
    boss = c.role === 'boss';
  openModal(`<div class="m-head"><h2>Sharing with your admin</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <p class="muted sm" style="margin:0">${boss ? 'Updates every minute.' : 'Your changes go to your admin right away.'}</p>
    <div class="muted sm">${syncOn() ? (SY.err ? `<span style="color:var(--red)">${esc(SY.err)}</span>` : SY.last ? 'Last synced ' + fmtTime(SY.last) : 'Connected') : L.offline ? 'Working offline. Sign out and sign back in with your password to share.' : 'Not connected.'}</div>
    ${boss ? '' : `<label class="row"><input type="checkbox" id="sy_noids" ${c.noIds === false ? '' : 'checked'}> Don't send student ID numbers</label>`}
    <label class="row"><input type="checkbox" id="sy_on" ${c.on === false ? '' : 'checked'}> ${boss ? 'Keep updating' : 'Share with my admin'}</label>
  </div>
  <div class="m-foot">${Mall().students.some((s) => s.src) ? '<button class="btn" id="sy_clear" style="margin-right:auto">Remove team data from this computer</button>' : ''}<button class="btn" data-x>Cancel</button><button class="btn primary" id="sy_go">Save</button></div>`);
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#sy_clear') &&
    ($('#sy_clear').onclick = async () => {
      await api('POST', 'team-clear', {});
      SY.seen.clear();
      closeModal();
      await reload();
      toast('Removed the other mentors from this computer');
    });
  $('#sy_go').onclick = async () => {
    syncSave({ ...syncCfg(), on: $('#sy_on').checked, ...(boss ? {} : { noIds: $('#sy_noids').checked }) });
    closeModal();
    SY.seen.clear();
    SY.annSig = null;
    render();
    if (syncOn()) await syncNow(false);
    else toast('Sync is off');
  };
}
