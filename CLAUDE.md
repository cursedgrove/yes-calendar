# OUR Calendar (yes-calendar)

- The code is split into files: real site = `index.html admin.html it.html director.html` + `css/` + `js/`;
  test site = `test*.html` + `test/css/` + `test/js/`. See README.md for what is in each file.
- Change the test site first (`test/...`). Then `./publish.sh` copies it to the real site (keeps `js/site.js`,
  which points at the live script). Real-site changes go on the `pending-update` branch; John pushes them live
  from IT → Updates, or asks for them to be published.
- Before every commit that changes a page or a css/js file, run `./stamp.sh <the pages>` (or `./stamp.sh` for all).
  It bumps BUILD_ID (open calendars offer "A new version is ready") and the `?v=` on every css/js link
  (so browsers don't keep old copies). Without it, people keep running old code.
- Keep the formatting: `prettier --write` on what you changed (.prettierrc: printWidth 120, single quotes).
- Files load in order and share one global scope: code that runs at load time may only use names from files
  loaded before it (function declarations are not hoisted across files).
