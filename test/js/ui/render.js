/*
 * ui/render.js
 * render(): draws the current view.
 */
'use strict';

/* ======================================================================== top-level render */
function viewDays() {
  if (S.view === 'day') return [S.cursor];
  if (S.view === '4day') return [0, 1, 2, 3].map((i) => addDays(S.cursor, i));
  let days = [...Array(7)].map((_, i) => addDays(startOfWeek(S.cursor), i));
  if (!S.settings.showWeekends) days = days.filter((d) => d.getDay() % 6 !== 0);
  return days;
}
function viewRange() {
  if (S.view === 'mentor' || S.view === 'director') {
    const a = startOfWeek(S.cursor);
    return [a, addDays(a, 6)];
  }
  if (S.view === 'month') {
    const f = new Date(S.cursor.getFullYear(), S.cursor.getMonth(), 1);
    return [f, new Date(f.getFullYear(), f.getMonth() + 1, 0)];
  }
  if (S.view === 'year') return [new Date(S.cursor.getFullYear(), 0, 1), new Date(S.cursor.getFullYear(), 11, 31)];
  if (S.view === 'agenda') return [S.cursor, addDays(S.cursor, 59)];
  const d = viewDays();
  return [d[0], d[d.length - 1]];
}
// speed: a tab you're not looking at doesn't redraw (its data keeps updating); it redraws once when you come back
let HIDDEN_DIRTY = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && HIDDEN_DIRTY) {
    HIDDEN_DIRTY = false;
    render();
  }
});
function render() {
  if (document.hidden && S.booted) {
    HIDDEN_DIRTY = true;
    return;
  }
  if (!FRAME) {
    FRAME = new Map();
    try {
      return renderDraw();
    } finally {
      FRAME = null;
    }
  }
  return renderDraw();
}
function renderDraw() {
  S.occ.clear();
  store.set('orbit.view', S.view);
  $$('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
  renderTitle();
  ({
    month: renderMonth,
    week: renderTimeGrid,
    '4day': renderTimeGrid,
    day: renderTimeGrid,
    agenda: renderAgenda,
    year: renderYear,
    mentor: renderMentor,
    director: renderDirector,
  })[S.view]();
  renderSidebar();
}
function renderTitle() {
  if (S.view === 'mentor' || S.view === 'director') {
    const [a, b] = viewRange();
    const t = `${S.view === 'director' ? 'Director' : 'Mentoring'} · ${MONTHS_S[a.getMonth()]} ${a.getDate()} – ${a.getMonth() === b.getMonth() ? '' : MONTHS_S[b.getMonth()] + ' '}${b.getDate()}`;
    $('#title').textContent = t;
    document.title = t + ' · OUR Calendar';
    return;
  }
  const [a, b] = viewRange();
  let t;
  if (S.view === 'month') t = `${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  else if (S.view === 'year') t = `${a.getFullYear()}`;
  else if (S.view === 'day') t = fmtDateLong(a);
  else if (S.view === 'agenda')
    t = `${MONTHS_S[a.getMonth()]} ${a.getDate()} – ${MONTHS_S[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
  else if (a.getMonth() === b.getMonth())
    t = `${MONTHS[a.getMonth()]} ${a.getDate()} – ${b.getDate()}, ${b.getFullYear()}`;
  else t = `${MONTHS_S[a.getMonth()]} ${a.getDate()} – ${MONTHS_S[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
  $('#title').textContent = t;
  document.title = `${t} · OUR Calendar`;
}
function shift(dir) {
  const c = S.cursor;
  if (S.view === 'month') S.cursor = new Date(c.getFullYear(), c.getMonth() + dir, 1);
  else if (S.view === 'year') S.cursor = new Date(c.getFullYear() + dir, 0, 1);
  else S.cursor = addDays(c, dir * { day: 1, '4day': 4, week: 7, agenda: 30, mentor: 7, director: 7 }[S.view]);
  render();
}
function setView(v) {
  S.view = v;
  closePopover();
  render();
}
function goToday() {
  S.cursor = startOfDay(new Date());
  render();
}
function goDate(d, view) {
  S.cursor = startOfDay(d);
  if (view) S.view = view;
  closePopover();
  render();
}
