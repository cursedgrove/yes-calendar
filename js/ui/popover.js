/*
 * ui/popover.js
 * The small popup when you click an event.
 */
'use strict';

/* ======================================================================== popover */
function placeFloating(el, rect) {
  el.hidden = false;
  const w = el.offsetWidth,
    h = el.offsetHeight,
    vw = innerWidth,
    vh = innerHeight;
  let left = rect.right + 10;
  if (left + w > vw - 8) left = rect.left - w - 10;
  if (left < 8) left = Math.max(8, Math.min(vw - w - 8, rect.left + rect.width / 2 - w / 2));
  let top = Math.min(Math.max(8, rect.top), vh - h - 8);
  if (left === Math.max(8, Math.min(vw - w - 8, rect.left + rect.width / 2 - w / 2)) && rect.bottom + h + 10 < vh)
    top = rect.bottom + 6;
  el.style.left = left + 'px';
  el.style.top = Math.max(8, top) + 'px';
}
function closePopover() {
  const p = $('#popover');
  p.hidden = true;
  p.innerHTML = '';
  S.popOcc = null;
}
const CALL_RE =
  /https?:\/\/[^\s<>"]*(zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|discord\.gg|discord\.com\/channels|webex\.com|meet\.jit\.si|whereby\.com)[^\s<>"]*/i;
function showPopover(o, anchor) {
  if (!o) return;
  if (o.ev.closedRange) {
    S.cursor = startOfDay(o.start);
    return setView('mentor');
  }
  if (o.ev.dueFor) return openDueCard(stuById(o.ev.dueFor), o.start);
  if (o.ev.gradeDue) {
    S.cursor = parseD(o.ev.gradeDue);
    return setView('mentor');
  }
  if (o.ev.checkin) {
    const c = M().calls.find((x) => x.id === o.ev.callId);
    if (c) openLog({ call: c });
    return;
  }
  const ev = o.ev,
    cal = calById(ev.calendar_id),
    p = $('#popover');
  S.popOcc = o;
  const dur = (o.end - o.start) / 60000;
  let when;
  if (o.allDay) {
    const last = addDays(o.end, -1);
    when = sameDay(o.start, last) ? fmtDateLong(o.start) : `${fmtDateShort(o.start)} – ${fmtDateShort(last)}`;
  } else if (sameDay(o.start, o.end) || +o.end === +addDays(startOfDay(o.start), 1))
    when = `${fmtDateLong(o.start)} · ${fmtTime(o.start)} – ${fmtTime(o.end)} <span class="muted">(${fmtDur(dur)})</span>`;
  else when = `${fmtDateShort(o.start)} ${fmtTime(o.start)} – ${fmtDateShort(o.end)} ${fmtTime(o.end)}`;
  const call = (ev.location + ' ' + ev.description).match(CALL_RE)?.[0];
  const until = o.start - new Date();
  const tools = ev.holiday
    ? ''
    : ev.gcal_id
      ? '<button class="iconbtn" data-a="ics" title="Download .ics">⬇</button>'
      : `<button class="iconbtn" data-a="edit" title="Edit (E)">✎</button><button class="iconbtn" data-a="dup" title="Duplicate">⧉</button><button class="iconbtn" data-a="star" title="${ev.starred ? 'Remove countdown' : 'Add countdown'}">${ev.starred ? '★' : '☆'}</button><button class="iconbtn" data-a="ics" title="Download .ics">⬇</button><button class="iconbtn" data-a="del" title="Delete (Del)">🗑</button>`;
  p.innerHTML = `<div class="pop-tools">${tools}<button class="iconbtn" data-a="close" title="Close (Esc)">✕</button></div>
  <div class="pop-body">
    <div class="pop-title" style="--c:${evColor(ev)}"><div class="sq"></div><div><h3>${esc(ev.title)}</h3><div class="muted sm" style="margin-top:3px">${when}</div>${until > 0 && until < 864e5 * 60 ? `<div class="sm" style="color:var(--accent);margin-top:2px">Starts ${fmtCountdown(until)}</div>` : ''}</div></div>
    ${ev.rrule ? `<div class="pop-row"><span class="ic">↻</span><span>${esc(rruleText(ev))}</span></div>` : ''}
    ${ev.parent_id ? `<div class="pop-row"><span class="ic">↻</span><span>Changed occurrence of a repeating event</span></div>` : ''}
    ${call ? `<div class="pop-row"><span class="ic">🎥</span><a class="btn primary" style="text-decoration:none;padding:5px 12px" href="${esc(call)}" target="_blank" rel="noopener">Join video call</a></div>` : ''}
    ${ev.location ? `<div class="pop-row"><span class="ic">📍</span><span>${/^https?:\/\//.test(ev.location) ? linkify(ev.location) : `${esc(ev.location)} · <a href="https://www.openstreetmap.org/search?query=${encodeURIComponent(ev.location)}" target="_blank" rel="noopener">Map</a>`}</span></div>` : ''}
    ${ev.description ? `<div class="pop-row"><span class="ic">≡</span><span class="desc">${linkify(ev.description)}</span></div>` : ''}
    ${ev.checklist?.length ? `<div class="pop-row"><span class="ic">☑</span><div style="flex:1">${ev.checklist.map((c, i) => `<label class="cl-item ${c.done ? 'done' : ''}"><input type="checkbox" data-ci="${i}" ${c.done ? 'checked' : ''}><span>${esc(c.text)}</span></label>`).join('')}</div></div>` : ''}
    ${ev.reminders?.length ? `<div class="pop-row"><span class="ic">🔔</span><span>${ev.reminders.map((m) => (m ? fmtRem(m) + ' before' : 'At start')).join(', ')}</span></div>` : ''}
    <div class="pop-row"><span class="ic">📅</span><span>${ev.holiday ? 'US holidays' : ev.gcal_id ? 'From your Google Calendar · change it there' : esc(cal?.name || '')}${ev.status === 'free' ? ' · Shown as free' : ''}</span></div>
  </div>`;
  placeFloating(p, anchor.getBoundingClientRect());
  p.onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') closePopover();
    else if (a === 'edit') openEditor({ occ: o });
    else if (a === 'del') deleteOcc(o);
    else if (a === 'dup') {
      closePopover();
      const d = pickEvent(ev);
      d.title = ev.title + ' (copy)';
      d.start = o.allDay ? ymd(o.start) : ymdhm(o.start);
      d.end = o.allDay ? ymd(addDays(o.end, -1)) : ymdhm(o.end);
      d.parent_id = null;
      d.orig_date = null;
      d.exdates = ev.rrule ? ev.exdates.filter((x) => x > o.date) : [];
      tx('Event duplicated', (t) => t.post(d));
    } else if (a === 'star') {
      await tx(ev.starred ? 'Countdown removed' : 'Countdown added to sidebar', (t) =>
        t.put(ev.id, { ...pickEvent(ev), starred: !ev.starred }),
      );
      closePopover();
    } else if (a === 'ics') downloadText(`${ev.title.replace(/[^\w-]+/g, '-')}.ics`, singleICS(o), 'text/calendar');
  };
  p.onchange = async (e) => {
    const i = e.target.dataset.ci;
    if (i === undefined) return;
    const cl = clone(ev.checklist);
    cl[+i].done = e.target.checked;
    e.target.closest('.cl-item').classList.toggle('done', e.target.checked);
    await api('PUT', 'events/' + ev.id, { ...pickEvent(ev), checklist: cl });
    ev.checklist = cl;
    render();
  };
}
function showDayList(dateStr, anchor) {
  const d = parseD(dateStr),
    occs = occsInRange(d, d).filter((o) => occOnDay(o, d)),
    p = $('#popover');
  p.innerHTML = `<div class="pop-tools"><button class="iconbtn" data-a="close">✕</button></div><div class="pop-body day-list"><div style="text-align:center"><div class="muted sm">${DAYS[d.getDay()].toUpperCase()}</div><div style="font-size:26px;font-weight:600;cursor:pointer" data-goto="${dateStr}">${d.getDate()}</div></div>${occs.map((o) => chipHTML(o, d)).join('')}${tasksDue(d).map(taskChipHTML).join('')}</div>`;
  placeFloating(p, anchor.getBoundingClientRect());
  p.onclick = (e) => {
    if (e.target.closest('[data-a=close]')) return closePopover();
    const g = e.target.closest('[data-goto]');
    if (g) return goDate(parseD(g.dataset.goto), 'day');
    const tc = e.target.closest('[data-tcheck]');
    if (tc) return toggleTask(+tc.dataset.tcheck);
    const t = e.target.closest('[data-taskchip]');
    if (t) return openTask(S.tasks.find((x) => x.id === +t.dataset.taskchip));
    const c = e.target.closest('[data-key]');
    if (c) showPopover(S.occ.get(c.dataset.key), c);
  };
}
