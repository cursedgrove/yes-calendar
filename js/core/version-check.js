/*
 * core/version-check.js
 * "A new version is ready" bar, and not running inside other sites' frames.
 */
'use strict';

/* ---------- "new version ready": check the site for a newer copy of this page, offer to refresh ---------- */
const UPD = { shown: false, last: 0 };
async function checkForUpdate() {
  if (UPD.shown || !/^https?:/.test(location.protocol) || Date.now() - UPD.last < 60000) return;
  UPD.last = Date.now();
  let t = '';
  try {
    t = await (await fetch(location.pathname + '?check=' + Date.now(), { cache: 'no-store' })).text();
  } catch {
    return;
  }
  const m = t.match(/const BUILD_ID = '([^']+)'/);
  if (!m || m[1] === BUILD_ID || m[1] === '__BUILD_ID__') return;
  UPD.shown = true;
  const bar = document.createElement('div');
  bar.className = 'upd-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span>A new version of the calendar is ready.</span><button class="btn primary" id="upd_go">Refresh</button><button class="linkbtn" id="upd_later">Later</button>`;
  document.body.appendChild(bar);
  $('#upd_go').onclick = () => {
    try {
      if (typeof syncNow === 'function') syncNow(true);
    } catch {
      /* best effort */
    }
    setTimeout(() => location.replace(location.pathname + '?v=' + m[1] + location.hash), 300);
  };
  $('#upd_later').onclick = () => {
    bar.remove();
    setTimeout(() => {
      UPD.shown = false;
    }, 30 * 60000);
  };
}
setTimeout(checkForUpdate, 20000);
setInterval(checkForUpdate, 5 * 60000);
addEventListener('focus', () => checkForUpdate());

/* ---------- don't run inside someone else's page (stops click-jacking the sign-in) ---------- */
if (window.top !== window.self) {
  try {
    window.top.location = window.self.location.href;
  } catch {
    document.documentElement.innerHTML =
      '<p style="font:16px sans-serif;padding:20px">Open the calendar in its own tab.</p>';
  }
}

function applyData(d) {
  S.user = d.user;
  S.settings = d.settings;
  S.calendars = d.calendars;
  S.events = d.events;
  S.tasks = d.tasks;
  S.mentor = d.mentor;
  teamIdsApply();
}
async function reload() {
  applyData(await api('GET', 'bootstrap'));
  render();
}
async function saveSettings(patch) {
  if (patch && 'theme' in patch) store.set('yes.iytSet.' + LS_KEY, '1'); // a theme picked by hand sticks
  try {
    S.settings = await api('PUT', 'settings', { ...S.settings, ...patch });
    applyTheme();
    render();
  } catch (e) {
    toast(e.message);
  }
}
