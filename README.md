# Reginald (formerly OUR Calendar)

IYT's mentoring calendar. Plain HTML, CSS and JavaScript: no build step, no frameworks.
Hosted on GitHub Pages. Data lives in Google Sheets, reached through a Google Apps Script ("the team script").

## The two sites

| | Real site | Test site |
|---|---|---|
| Pages | `index.html` (mentors), `admin.html`, `it.html`, `director.html` | `test.html`, `test-admin.html`, `test-it.html`, `test-director.html` |
| Code | `css/`, `js/` | `test/css/`, `test/js/` |
| Google script | live deployment | test deployment |

**Always change the test site first** (`test/...`). When it works, copy it to the real site with `./publish.sh`.

## Where things are

```
css/
  base.css        colors (themes), buttons, inputs, sign-in screen, layout, sidebar
  views.css       month, week/day, agenda, year, the event popup
  windows.css     windows (modals), Stats, toasts, printing
  mentoring.css   Mentoring tab, coverage grid, "Who came in?"
  seasonal.css    seasonal decorations, theme picker, "new version" bar
  admin.css       admin, Logins, IT tools, Director
  looks.css       the plain / hand-built look (overrides the files above)
  screens.css     laptops, tablets, phones (loaded last so it wins)
  director.css    director page only

js/
  site.js         which Google script (the only file that differs between real and test)
  pages/          admin.js, it.js, director.js: what each staff page can do (window.YES_ADMIN)
  settings.js     things you'll likely change: bell schedules, "Didn't come in" reasons
  core/           utils (helpers, the app state S), local-db (data in the browser), boot, helpers (modal, toast), version-check
  calendar/       pull-outs on the calendar, repeating events, changes and undo
  views/          month, time-grid (day/week), agenda-year
  ui/             render(), sidebar, popover, lists (tasks/search/calendars), themes
  windows/        event-editor, settings (+ Stats)
  mentoring/      tracker (Mentoring tab), quick-log ("Who came in?", Log a pull-out)
  features/       attendance (PowerSchool), ps-passes (read/print PowerSchool passes, copy IDs), send-to-team, quick-add, ical
  planner/        import (PDF/Excel), live-read and live-sync (the planner Google Sheet)
  sync/           team-sync (talking to the script), mentor-sync, google-calendar, problem-reports
  signin/         sign-in screen and passwords
  admin/          team-view, report, rosters, logins, admin-calendar
  director/       overview
  it/             it-tools (every IT tools tab)
  app/            bindings (keyboard + always-there buttons), start.js (runs last)
```

The pages load these files **in a fixed order** (see the `<script>` list at the bottom of each page).
Everything shares one global scope, so a function in one file can call a function in any other file,
as long as it runs after all files have loaded (which is true for anything a click or the timer starts).
Code that runs immediately when a file loads can only use things from files listed above it.

## How to...

**Change a color or spacing** → `css/` (theme colors are variables like `--green`, `--red` in `base.css`).

**Change a bell schedule or a "Didn't come in" reason** → `js/settings.js`.

**Add a button to the admin menu** → search for `data-mact="roscheck"` (the Check rosters button) in
`js/mentoring/tracker.js` and copy that pattern; the click is handled where `a === 'roscheck'` is.

**Add a window** → copy a small one like `openRosterCheck()` in `js/it/it-tools.js`: `openModal(html)`, then wire its buttons.

**Show a quick message** → `toast('Saved')`.

**Ask the Google script for something** → `await syncCall({ action: 'something' })`. The script needs a matching
`if (req.action === 'something')` in the Apps Script project (deploy it to the test deployment first).

**Add a new .js file** → add a `<script src="test/js/...">` line to all four test pages, in the right place in the order.

## Before pushing

1. `npx prettier --write .` (keeps the formatting; VS Code's Prettier extension can do it on save)
2. `./stamp.sh` (new version number: open calendars offer "A new version is ready" and browsers fetch the new files)
3. Test on the test pages.
4. `./publish.sh` copies test → real (or ask Claude to stage it on the `pending-update` branch and push it live from IT → Updates).

## Running it on your computer

Any small web server works (opening the file directly won't, because of the security rules):
```
python -m http.server 8000
```
then open http://localhost:8000/test.html
