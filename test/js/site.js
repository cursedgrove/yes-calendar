/*
 * site.js
 * Which Google script this copy of the calendar talks to. The only file that differs between
 * the real site (js/site.js) and the test site (test/js/site.js).
 */
'use strict';

const SITE = {
  teamUrl:
    'https://script.google.com/macros/s/AKfycbxt6Xp_QiiKgFs4ZjzWyOKMzC-7vEB2kkBBwXr32Qjenn9JtrPK6o5pf46E2V3DN-R9/exec', // the test deployment of the team script
  storage: 'test', // added to the browser storage keys so test and real data never mix
  test: true,
};

// the red "TEST VERSION" label at the bottom of every test page
addEventListener('DOMContentLoaded', () => {
  const b = document.createElement('div');
  b.id = 'testBanner';
  b.textContent = 'TEST VERSION · real team data';
  b.style.cssText =
    'position:fixed;left:50%;transform:translateX(-50%);bottom:6px;z-index:9999;background:#b91c1c;color:#fff;font:600 12px system-ui,sans-serif;padding:4px 12px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none;opacity:.92';
  document.body.appendChild(b);
});
