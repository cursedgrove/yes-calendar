/*
 * core/boot.js
 * Starting the app after sign-in.
 */
'use strict';

/* ======================================================================== auth */
let authMode = 'login';
function showAuth(st = {}) {
  $('#app').hidden = true;
  $('#auth').hidden = false;
  authMode = st.needsSetup ? 'setup' : 'login';
  const upd = () => {
    const setup = authMode === 'setup';
    $('#authTitle').textContent = st.needsSetup ? 'Welcome to OUR Calendar' : setup ? 'Create an account' : 'Sign in';
    $('#authSub').textContent = st.needsSetup
      ? "Create the first account. You'll own this server."
      : setup
        ? 'Pick a username and password.'
        : 'Your self-hosted calendar.';
    $('#authBtn').textContent = setup ? 'Create account' : 'Sign in';
    $('#authPass').autocomplete = setup ? 'new-password' : 'current-password';
    $('#authSwitch').hidden = st.needsSetup || !st.signup;
    $('#authSwitch').textContent = setup ? 'I already have an account' : 'Create an account';
  };
  upd();
  $('#authSwitch').onclick = () => {
    authMode = authMode === 'setup' ? 'login' : 'setup';
    upd();
  };
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    $('#authErr').textContent = '';
    try {
      await api('POST', authMode, { username: $('#authUser').value, password: $('#authPass').value });
      await boot();
    } catch (err) {
      $('#authErr').textContent = err.message;
    }
  };
  setTimeout(() => $('#authUser').focus(), 50);
}

/* ======================================================================== boot */
async function boot() {
  applyData(await api('GET', 'bootstrap'));
  $('#auth').hidden = true;
  $('#app').hidden = false;
  if (!['day', '4day', 'week', 'month', 'year', 'agenda', 'mentor', 'director'].includes(S.view)) S.view = 'week';
  applyTheme();
  if (!S.booted) {
    S.booted = true;
    bindOnce();
  }
  render();
}
function applyThemeOld() {
  let t = S.settings.theme || 'mocha';
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: light)').matches ? 'latte' : 'mocha';
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'latte' ? '#eff1f5' : '#1e1e2e';
}
