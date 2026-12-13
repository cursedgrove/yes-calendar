/*
 * site.js
 * Which Google script this copy of the calendar talks to. The only file that differs between
 * the real site (js/site.js) and the test site (test/js/site.js).
 */
'use strict';

const SITE = {
  teamUrl:
    'https://script.google.com/macros/s/AKfycbyGt8Af9xWg4pP5C6swmUJ6djILd_rQATSQgdsoHuOOicD5QsBpzU3KiCX0ar_Idb99/exec', // the live deployment of the team script
  storage: '', // added to the browser storage keys so test and real data never mix
  test: false,
};
