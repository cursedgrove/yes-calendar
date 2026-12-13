/*
 * app/start.js
 * Starts the calendar. Loaded last.
 */
'use strict';

/* ======================================================================== start */
(async () => {
  try {
    const st = await api('GET', 'status');
    S.version = st.version;
    if (st.user) await boot();
    else showAuth(st);
  } catch (e) {
    document.body.innerHTML = `<div style="padding:40px;font-family:sans-serif">OUR Calendar couldn't start: ${esc(e.message)}</div>`;
  }
})();
