/*
 * views/agenda-year.js
 * Agenda and Year views.
 */
'use strict';

/* ======================================================================== agenda & year */
function renderAgenda() {
  const rs = S.cursor,
    re = addDays(rs, 59),
    occs = occsInRange(rs, re),
    today = new Date();
  let h = '<div class="agenda">',
    any = false;
  for (let d = rs; d <= re; d = addDays(d, 1)) {
    const list = occs.filter((o) => occOnDay(o, d)),
      tasks = tasksDue(d);
    if (!list.length && !tasks.length) continue;
    any = true;
    h += `<div class="ag-day"><div class="ag-date ${sameDay(d, today) ? 'today' : ''}" data-goto="${ymd(d)}"><span class="n">${d.getDate()}</span><span class="w">${MONTHS_S[d.getMonth()]}, ${DAYS[d.getDay()]}</span></div><div>`;
    for (const o of list) {
      const ev = o.ev;
      const time = isAllDayish(o)
        ? 'All day'
        : `${sameDay(o.start, d) ? fmtTime(o.start) : '…'} – ${sameDay(o.end, d) || +o.end === +addDays(d, 1) ? fmtTime(o.end) : '…'}`;
      h += `<div class="ag-item" data-key="${esc(o.key)}"><span class="time">${time}</span><span class="dot" style="--c:${evColor(ev)}"></span><span><b>${ev.starred ? '★ ' : ''}${esc(ev.title)}</b>${ev.rrule ? ' <span class="muted">↻</span>' : ''}${ev.location ? `<div class="loc">📍 ${esc(ev.location)}</div>` : ''}</span></div>`;
    }
    for (const t of tasks)
      h += `<div class="ag-item" data-task="${t.id}"><span class="time">${t.due_time ? fmtTime(parseD(t.due + 'T' + t.due_time)) : 'Task'}</span><span class="tbox" data-tcheck="${t.id}" style="cursor:pointer">${t.done ? '☑' : '☐'}</span><span style="${t.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(t.title)}</span></div>`;
    h += '</div></div>';
  }
  if (!any)
    h += '<div class="ag-empty">Nothing scheduled in the next 60 days. Press <kbd>C</kbd> to create an event.</div>';
  $('#main').innerHTML = h + '</div>';
}
function renderYear() {
  const y = S.cursor.getFullYear();
  const counts = dayCounts(new Date(y, 0, 1), new Date(y, 11, 31));
  let h = '<div class="year">';
  for (let m = 0; m < 12; m++)
    h += `<div class="ym"><h3 data-month="${m}">${MONTHS[m]}</h3>${miniMonthHTML(y, m, { header: false, heat: counts })}</div>`;
  $('#main').innerHTML = h + '</div>';
  $$('#main .ym .d.out').forEach((el) => {
    el.style.visibility = 'hidden';
  });
}
