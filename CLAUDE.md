# OUR Calendar (yes-calendar)

- Before every commit that changes a page, run `./stamp.sh <the pages you changed>` (or `./stamp.sh` for all).
  The pages have no build step: without a new stamp, open calendars never see "A new version is ready"
  and keep running old code, and IT's Problems list shows every report as the same version.
- Changes go on the test pages first; the real pages get them about an hour later.
