/*
 * signin/sign-in.js
 * The sign-in screen, mentor passwords.
 */
'use strict';

/* ======================================================================== sign in */
// Mentors sign in with their name + their own passcode (the admin makes it, and can reset it),
// the admin with the admin code, and the test copy just asks who you are.
// Signing in gives this computer a device key; the passcode itself is never saved here.
const TEAM_URL = SITE.teamUrl; // which Google script (js/site.js)
const LOGIN_KEY = 'yes.login.' + LS_KEY;
const SESSION_CODE = 'yes.code.' + LS_KEY;
const loginMode = () =>
  window.YES_ADMIN
    ? window.YES_ADMIN.it
      ? 'it'
      : window.YES_ADMIN.test
        ? 'admintest'
        : window.YES_ADMIN.director
          ? 'director'
          : 'admin'
    : typeof TEST_LISTS !== 'undefined'
      ? 'test'
      : 'mentor';
const loginInfo = () => {
  try {
    return JSON.parse(store.get(LOGIN_KEY) || 'null');
  } catch {
    return null;
  }
};
const sessCode = (k = '') => {
  try {
    return sessionStorage.getItem(SESSION_CODE + k) || '';
  } catch {
    return '';
  }
};
const setSessCode = (v, k = '') => {
  try {
    v ? sessionStorage.setItem(SESSION_CODE + k, v) : sessionStorage.removeItem(SESSION_CODE + k);
  } catch {
    /* blocked */
  }
};

function loginNeeded() {
  const L = loginInfo(),
    mode = loginMode();
  if (!L) {
    // people who set up Team sync before sign-in existed are already signed in
    const c = syncCfg();
    if (c.role === 'boss' && c.code && mode !== 'test' && mode !== 'mentor') {
      store.set(LOGIN_KEY, JSON.stringify({ name: 'Admin', role: 'boss', at: ymd(new Date()) }));
      return false;
    }
    return true;
  }
  if (L.offline || mode === 'test' || L.sample) return false;
  const c = syncCfg();
  return L.role === 'boss' ? !c.code : !c.token; // signed out, or didn't tick "keep me signed in" and this is a new session
}
function loginGate() {
  renderItAs();
  if (typeof applyScope === 'function') applyScope();
  const c = syncCfg(),
    old = loginMode() === 'mentor' && c.code && !c.token; // still set up with the old shared team code
  if (loginNeeded())
    showLogin(old ? 'Sign-in changed: each mentor now has their own passcode. Ask your admin for yours.' : '');
  else
    setTimeout(async () => {
      await checkOwner();
      offerPlanner();
      pwCheck();
    }, 600);
  renderWho();
}

function showLogin(msg) {
  const mode = loginMode(),
    L = loginInfo() || {},
    c = syncCfg();
  const known = [
    ...new Set([...(Mall().students || []).map((s) => s.mentor).filter(Boolean), ...(L.name ? [L.name] : [])]),
  ].sort();
  const title = {
    director: 'Director sign in',
    mentor: 'Mentor sign in',
    admin: 'Admin sign in',
    admintest: 'Admin sign in (test)',
    test: 'Test sign in',
    it: 'I.T. sign in',
  }[mode];
  const sub = {
    mentor: 'Use your first name and your password. The first time, use the passcode your admin gave you.',
    admin: 'Enter the admin code to see every mentor.',
    director:
      'Enter your director code (I.T. gives it to you). You get the director dashboard plus everything on the admin page.',
    it: 'Enter the I.T. code. You get everything the admin has, plus status checks, cleanup and backups.',
    admintest: 'Enter the admin code to load the real team, or just look at the sample data.',
    test: 'Pick your name and your students load in. This copy never touches the real calendar.',
  }[mode];
  let el = $('#yesLogin');
  if (!el) {
    el = document.createElement('div');
    el.id = 'yesLogin';
    el.className = 'auth yes-login';
    document.body.appendChild(el);
  }
  const nameField =
    mode === 'test'
      ? `<div class="yl-who">${Object.keys(TEST_LISTS)
          .map(
            (n) =>
              `<button type="button" class="yl-person" data-who="${esc(n)}"><span class="yl-av" style="--c:${avColor(n)}">${esc(initials(n))}</span><b>${esc(n)}</b><span class="muted sm">${TEST_LISTS[n].owner ? `works with ${esc(TEST_LISTS[n].owner)}'s students` : TEST_LISTS[n].roster.length + ' students'}</span></button>`,
          )
          .join('')}
        <button type="button" class="yl-person" data-who=""><span class="yl-av" style="--c:#9aa0a6">+</span><b>Someone else</b><span class="muted sm">start empty</span></button></div>`
      : mode === 'mentor'
        ? `<label>Your name<input id="yl_name" list="yl_names" autocomplete="username" value="${esc(L.name || c.name || '')}" required></label><datalist id="yl_names">${known.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`
        : '';
  const codeField =
    mode === 'test'
      ? ''
      : `<label>${mode === 'mentor' ? 'Password or passcode' : mode === 'it' ? 'I.T. code' : 'Admin code'}<span class="yl-pass"><input id="yl_code" type="password" autocomplete="current-password" ${mode === 'mentor' ? 'autocapitalize="off" spellcheck="false"' : ''} placeholder="${mode === 'admintest' ? 'optional' : ''}" ${mode === 'admintest' ? '' : 'required'}><button type="button" class="linkbtn" id="yl_show">Show</button></span></label>
      <label class="yl-remember"><input type="checkbox" id="yl_rem" ${L.remember === false ? '' : 'checked'}> Keep me signed in on this computer</label>`;
  el.innerHTML = `<form class="auth-card yl-card" id="yl_form" autocomplete="on">
    <div class="auth-logo"><img src="${$('.brand img')?.src || ''}" alt=""><span>Reginald</span></div>
    <h1>${title}</h1>
    <p class="muted">${sub}</p>
    ${nameField}${codeField}
    <div id="yl_err" class="err">${msg ? esc(msg) : ''}</div>
    ${mode === 'test' ? '' : `<button class="btn primary wide" id="yl_go">${mode === 'admintest' ? 'Sign in' : 'Sign in'}</button>`}
    ${mode === 'mentor' ? '<button type="button" class="linkbtn" id="yl_offline">Use offline for now (nothing gets shared)</button>' : ''}
    ${mode === 'admintest' ? '<button type="button" class="linkbtn" id="yl_sample">Just look at the sample data</button>' : ''}
    <p class="muted sm yl-foot">${mode === 'test' ? 'Test copy' : mode === 'mentor' ? 'Forgot your password? Your admin can give you a new passcode.' : mode === 'it' ? "Forgot the code? It's in the Apps Script (IT_CODE)." : "Forgot the code? Ask I.T. It's in the Apps Script (BOSS_CODE)."}</p>
  </form>`;
  el.hidden = false;
  $('#app').hidden = true;
  const done = () => {
    el.hidden = true;
    $('#app').hidden = false;
    renderWho();
    render();
    setTimeout(offerPlanner, 400);
  };
  const err = (t) => {
    $('#yl_err').textContent = t;
  };
  $('#yl_show') &&
    ($('#yl_show').onclick = () => {
      const i = $('#yl_code');
      i.type = i.type === 'password' ? 'text' : 'password';
      $('#yl_show').textContent = i.type === 'password' ? 'Show' : 'Hide';
    });
  if (mode === 'test') {
    $$('#yesLogin [data-who]').forEach((b) => {
      b.onclick = () => {
        const n = b.dataset.who;
        store.set(LOGIN_KEY, JSON.stringify({ name: n || 'Me', role: 'test', at: ymd(new Date()) }));
        done();
        testLoad(n);
        toast(n ? `Signed in as ${n}. Your students are loaded.` : 'Started empty. Use Import planner to load yours.');
      };
    });
    return;
  }
  setTimeout(() => ($('#yl_name') && !$('#yl_name').value ? $('#yl_name') : $('#yl_code'))?.focus(), 50);
  $('#yl_offline') &&
    ($('#yl_offline').onclick = () => {
      const name = $('#yl_name').value.trim();
      if (!name) return err('Put your name in first.');
      store.set(LOGIN_KEY, JSON.stringify({ name, role: 'mentor', offline: true, at: ymd(new Date()) }));
      syncSave({ ...syncCfg(), name, on: false });
      done();
      toast('Offline. Sign in later to share.', { duration: 8000 });
    });
  $('#yl_sample') &&
    ($('#yl_sample').onclick = () => {
      store.set(LOGIN_KEY, JSON.stringify({ name: 'Admin', role: 'boss', sample: true, at: ymd(new Date()) }));
      done();
    });
  $('#yl_form').onsubmit = async (e) => {
    e.preventDefault();
    const name = mode === 'mentor' ? $('#yl_name').value.trim() : 'Admin',
      code = $('#yl_code').value.trim(),
      remember = $('#yl_rem').checked;
    if (mode === 'mentor' && !name) return err('Put your name in.');
    if (!code)
      return mode === 'admintest'
        ? $('#yl_sample').click()
        : err(mode === 'mentor' ? 'Put your password in.' : 'Put the code in.');
    const btn = $('#yl_go');
    btn.disabled = true;
    btn.textContent = 'Checking...';
    err('');
    try {
      const url = syncCfg().url || TEAM_URL,
        boss = mode !== 'mentor',
        prev = syncCfg();
      let who = name,
        r_mustSet = false;
      if (boss) {
        const p = await syncCall({ action: 'ping', login: true }, { url, code, role: 'boss' });
        if (mode === 'it' && p.role !== 'it') throw new Error("That's not the I.T. code.");
        if (mode === 'director' && !(p.role === 'boss' && p.adminRole === 'director'))
          throw new Error("That's not a director code. Admins sign in on the admin page.");
        if (mode !== 'it' && p.role !== 'boss' && p.role !== 'it') throw new Error("That's not the admin code.");
        syncSave({
          ...prev,
          url,
          code: remember ? code : '',
          token: '',
          role: 'boss',
          on: true,
          be: p.be || '',
          adminWho: mode === 'it' ? '' : p.name || '',
          perms: mode === 'it' ? null : p.perms || null,
          adminRole: mode === 'it' ? '' : p.adminRole || '',
          mainName: p.mainName || '',
          schools: mode === 'it' ? null : p.schools || null,
        });
        if (mode !== 'it') who = p.name || 'Admin';
        setSessCode(remember ? '' : code);
      } else {
        const r = await syncCall(
          { action: 'login', name, passcode: code, device: deviceName() },
          { url, role: 'mentor' },
        );
        who = r.name;
        r_mustSet = !!r.mustSet; // the name as the admin typed it
        switchPerson(who, prev.role === 'mentor' ? prev.name : '');
        syncSave({
          ...prev,
          url,
          code: '',
          token: remember ? r.token : '',
          name: who,
          role: 'mentor',
          on: true,
          noIds: prev.noIds !== false,
        });
        setSessCode(remember ? '' : r.token, 'token');
      }
      store.set(
        LOGIN_KEY,
        JSON.stringify({
          name: who || (boss ? 'Admin' : ''),
          role: boss ? 'boss' : 'mentor',
          remember,
          at: ymd(new Date()),
        }),
      );
      _mOwn = { key: null, val: null };
      await reload();
      done();
      SY.err = '';
      SY.seen && SY.seen.clear();
      syncNow(true);
      toast(boss ? 'Signed in. Loading the team...' : `Hi ${who}! You're signed in.`);
      if (!boss && r_mustSet) showSetPassword(true); // signed in with the admin's passcode: make their own password now
    } catch (x) {
      err(x.message);
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  };
}

function renderWho() {
  let b = $('#whoBtn');
  if (!b) {
    b = document.createElement('button');
    b.className = 'btn who-btn';
    b.id = 'whoBtn';
    $('#settingsBtn')?.after(b);
    b.onclick = (e) => {
      e.stopPropagation();
      whoMenu();
    };
  }
  const L = loginInfo();
  b.hidden = !L;
  if (L)
    b.innerHTML = `<span class="yl-av sm" style="--c:${avColor(L.name)}">${esc(initials(L.name))}</span><span class="who-nm">${esc(
      String(L.role === 'boss' ? whoLabel() : L.name)
        .trim()
        .split(/\s+/)[0],
    )}${L.offline ? ' <span class="muted sm">(offline)</span>' : ''}</span>`;
  if (L) b.title = (L.role === 'boss' ? whoLabel() : L.name) + (L.offline ? ' (offline)' : '');
}
const whoLabel = () =>
  loginMode() === 'it'
    ? itAs() === 'dir'
      ? 'Director'
      : itAsAdmin()
        ? 'Admin'
        : 'I.T.'
    : syncCfg().adminWho || 'Admin';
/* ---------- a mentor makes their own password (the admin's passcode is only for the first sign-in) ---------- */
async function pwCheck() {
  if (loginMode() !== 'mentor' || !syncOn() || syncCfg().role === 'boss' || (!syncCfg().token && !sessCode('token')))
    return;
  try {
    const j = await syncCall({ action: 'pw-status' });
    if (j.mustSet && !$('#pw_form')) showSetPassword(true);
  } catch {
    /* next time */
  }
}
function pwSignOut() {
  const c = syncCfg();
  syncSave({ ...c, code: '', token: '', on: c.on });
  setSessCode('');
  setSessCode('', 'token');
  store.set(LOGIN_KEY, '');
  try {
    localStorage.removeItem(LOGIN_KEY);
  } catch {
    /* ignore */
  }
  renderWho();
  showLogin();
}
function showSetPassword(first) {
  const L = loginInfo() || {};
  let el = $('#yesLogin');
  if (!el) {
    el = document.createElement('div');
    el.id = 'yesLogin';
    el.className = 'auth yes-login';
    document.body.appendChild(el);
  }
  el.hidden = false;
  el.innerHTML = `<form class="auth-card yl-card" id="pw_form" autocomplete="on">
    <div class="auth-logo"><img src="${$('.brand img')?.src || ''}" alt=""><span>Reginald</span></div>
    <h1>${first ? 'Make your password' : 'Change your password'}</h1>
    <p class="muted">${first ? 'You signed in with the passcode your admin gave you. Now make your own password. From now on you sign in with it, and the passcode stops working.' : 'Type your current password, then the new one. You stay signed in on your other computers.'}</p>
    <input type="text" autocomplete="username" value="${esc(L.name || '')}" hidden>
    ${first ? '' : '<label>Current password<span class="yl-pass"><input id="pw_cur" type="password" autocomplete="current-password" required></span></label>'}
    <label>New password<span class="yl-pass"><input id="pw_a" type="password" autocomplete="new-password" required autofocus><button type="button" class="linkbtn" id="pw_show">Show</button></span></label>
    <label>Type it again<span class="yl-pass"><input id="pw_b" type="password" autocomplete="new-password" required></span></label>
    <p class="muted sm" style="margin:0">8+ characters, with a letter and a number.</p>
    <div id="pw_err" class="err"></div>
    <button class="btn primary wide" id="pw_go">Save my password</button>
    <button type="button" class="linkbtn" id="pw_alt">${first ? 'Sign out' : 'Cancel'}</button>
  </form>`;
  setTimeout(() => $('#pw_a')?.focus(), 30);
  const err = (t) => {
    $('#pw_err').textContent = t;
  };
  $('#pw_show').onclick = () => {
    const t = $('#pw_a').type === 'password' ? 'text' : 'password';
    $('#pw_a').type = t;
    $('#pw_b').type = t;
    $('#pw_show').textContent = t === 'text' ? 'Hide' : 'Show';
  };
  $('#pw_alt').onclick = () => {
    if (first) pwSignOut();
    else {
      el.hidden = true;
      el.innerHTML = '';
    }
  };
  $('#pw_form').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('#pw_a').value,
      b = $('#pw_b').value;
    if (a.length < 8) return err('Make it at least 8 characters.');
    if (!/[a-z]/i.test(a) || !/\d/.test(a)) return err('Use at least one letter and one number.');
    if (a !== b) return err("The two passwords don't match.");
    const btn = $('#pw_go');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    err('');
    try {
      await syncCall({ action: 'pw-set', password: a, current: first ? '' : $('#pw_cur').value });
      el.hidden = true;
      el.innerHTML = '';
      toast(first ? 'Password saved. Use it next time you sign in.' : 'Password changed.', { duration: 7000 });
    } catch (x) {
      err(x.message);
      btn.disabled = false;
      btn.textContent = 'Save my password';
    }
  };
}
function whoMenu() {
  const L = loginInfo() || {},
    mode = loginMode();
  openModal(`<div class="m-head"><h2>${esc(L.role === 'boss' ? whoLabel() : L.name || '')}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <p class="muted sm" style="margin:0">${L.offline ? 'Offline. Not sharing.' : mode === 'test' ? 'Test copy.' : syncStatus() === 'problem' ? `<span style="color:var(--red)">Sync problem: ${esc(SY.err)}</span>` : SY.last ? 'Shared with your admin at ' + fmtTime(SY.last) + '.' : 'Signed in.'}</p>
    ${mode === 'mentor' || mode === 'test' ? '' : ''}
    ${mode !== 'test' ? `<label class="row"><input type="checkbox" id="wo_wipe"> Also remove ${mode === 'mentor' ? 'my students and pull-outs' : 'the team data'} from this computer (for shared computers)</label>` : ''}
  </div>
  <div class="m-foot">${mode !== 'test' && !L.sample ? '<button class="btn" data-sync style="margin-right:auto">Sharing settings</button>' : ''}${mode === 'mentor' && !L.offline ? '<button class="btn" data-pw>Change password</button>' : ''}<button class="btn" data-x>Close</button><button class="btn primary" data-out>Sign out</button></div>`);
  $('#modal [data-pw]') &&
    ($('#modal [data-pw]').onclick = () => {
      closeModal();
      showSetPassword(false);
    });
  $$('#modal [data-x]').forEach((x) => {
    x.onclick = () => closeModal();
  });
  $('#modal [data-sync]') &&
    ($('#modal [data-sync]').onclick = () => {
      closeModal();
      openSync();
    });
  $('#modal [data-out]').onclick = async () => {
    const wipe = $('#wo_wipe')?.checked;
    if (wipe && !confirm('Remove everything this calendar has saved on this computer? Your data stays saved online.'))
      return;
    closeModal();
    if (mode !== 'test' && !wipe && syncOn() && syncCfg().role !== 'boss') {
      try {
        await syncNow(true);
      } catch {
        /* best effort */
      }
    }
    const c = syncCfg();
    syncSave({ ...c, code: '', token: '', on: c.on });
    setSessCode('');
    setSessCode('', 'token');
    store.set(LOGIN_KEY, '');
    try {
      localStorage.removeItem(LOGIN_KEY);
    } catch {
      /* ignore */
    }
    if (mode === 'test') {
      try {
        localStorage.removeItem(TEST_WHO);
      } catch {
        /* ignore */
      }
    }
    if (wipe) {
      DB = addSchoolCalendar(freshDB());
      saveDB();
    }
    _mOwn = { key: null, val: null };
    await reload();
    renderWho();
    showLogin();
  };
}
