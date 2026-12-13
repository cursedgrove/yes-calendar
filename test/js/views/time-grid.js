/*
 * views/time-grid.js
 * Day / 4 day / Week views.
 */
'use strict';

/* ======================================================================== time grid (day / 4 day / week) */
function layoutSegs(segs) {
  segs.sort((a, b) => a.s - b.s || b.e - a.e);
  const groups = [];
  let cur = [],
    curEnd = -1;
  for (const g of segs) {
    if (cur.length && g.s >= curEnd) {
      groups.push(cur);
      cur = [];
      curEnd = -1;
    }
    cur.push(g);
    curEnd = Math.max(curEnd, g.e);
  }
  if (cur.length) groups.push(cur);
  for (const grp of groups) {
    const cols = [];
    for (const g of grp) {
      let i = cols.findIndex((e) => e <= g.s);
      if (i < 0) {
        i = cols.length;
        cols.push(0);
      }
      cols[i] = g.e;
      g.col = i;
    }
    grp.forEach((g) => {
      g.ncols = cols.length;
    });
  }
}
function renderTimeGrid() {
  const days = viewDays(),
    n = days.length,
    now = new Date();
  const occs = occsInRange(days[0], days[n - 1]);
  const prevScroll = $('.tg-scroll')?.dataset.view === S.view ? $('.tg-scroll').scrollTop : null;
  let head = `<div class="tg-head" style="--n:${n}"><div class="tg-gutter">${S.settings.weekNumbers ? 'W' + isoWeek(days[0]) : esc(tzLabel())}</div>`;
  for (const d of days) {
    const busy = busyMinutes(occs, d);
    head += `<div class="dh ${sameDay(d, now) ? 'today' : ''}" data-goto="${ymd(d)}"><div class="dw">${DAYS[d.getDay()]}</div><div class="dd">${d.getDate()}</div><div class="busy">${dayHeaderNote(d, busy)}</div></div>`;
  }
  head += '</div>';
  let ad = `<div class="tg-allday" style="--n:${n}"><div class="tg-gutter">all-day</div>`;
  for (const d of days)
    ad += `<div class="adcol" data-date="${ymd(d)}">${occs
      .filter((o) => isAllDayish(o) && occOnDay(o, d))
      .map((o) => chipHTML(o, d))
      .join('')}${tasksDue(d).map(taskChipHTML).join('')}</div>`;
  ad += '</div>';
  let hours = '<div class="tg-hours">';
  for (let h = 1; h < 24; h++) hours += `<div style="top:${h * HOUR}px">${hourLabel(h)}</div>`;
  hours += '</div>';
  const ws = +S.settings.workStart,
    we = +S.settings.workEnd;
  let cols = `<div class="tg-cols" style="--n:${n}">`;
  for (const d of days) {
    cols += `<div class="tg-col" data-date="${ymd(d)}">`;
    if (d.getDay() % 6 === 0) cols += '<div class="offhrs" style="top:0;bottom:0"></div>';
    else {
      if (ws > 0) cols += `<div class="offhrs" style="top:0;height:${ws * HOUR}px"></div>`;
      if (we < 24) cols += `<div class="offhrs" style="top:${we * HOUR}px;bottom:0"></div>`;
    }
    const de = addDays(d, 1);
    const segs = occs
      .filter((o) => !isAllDayish(o) && occOnDay(o, d))
      .map((o) => {
        const s = sameDay(o.start, d) ? minutesOf(o.start) : 0;
        const e = o.end >= de ? 1440 : minutesOf(o.end);
        return { o, s, e: Math.max(e, s + 15), realE: e };
      });
    layoutSegs(segs);
    for (const g of segs) {
      const top = (g.s * HOUR) / 60,
        height = Math.max(((g.e - g.s) * HOUR) / 60 - 2, 17),
        w = 100 / g.ncols,
        ev = g.o.ev;
      const short = height < 38;
      const ck = ev.checklist?.length
        ? ` <span class="ck">☑${ev.checklist.filter((c) => c.done).length}/${ev.checklist.length}</span>`
        : '';
      cols += `<div class="tev ${short ? 'short' : ''} ${ev.status === 'free' ? 'free' : ''} ${g.o.end < now ? 'past' : ''}" data-key="${esc(g.o.key)}" title="${esc(ev.title)} · ${fmtTime(g.o.start)}" style="--c:${evColor(ev)};top:${top}px;height:${height}px;left:calc(${g.col * w}% + 2px);width:calc(${w}% - 4px)"><b>${ev.starred ? '★ ' : ''}<span class="nm-full">${esc(ev.title)}</span><span class="nm-short">${esc(shortName(ev.title))}</span><span class="nm-ini">${esc(iniName(ev.title))}</span>${ev.rrule || ev.parent_id ? ' ↻' : ''}</b><span class="tm">${fmtTime(g.o.start)} – ${fmtTime(g.o.end)}${!short && ev.location ? '<br>' + esc(ev.location) : ''}${ck}</span><div class="rz"></div></div>`;
    }
    if (sameDay(d, now)) cols += `<div class="nowline" style="top:${(minutesOf(now) * HOUR) / 60}px"></div>`;
    cols += '</div>';
  }
  cols += '</div>';
  $('#main').innerHTML =
    `<div class="tg">${head}${ad}<div class="tg-scroll" data-view="${S.view}"><div class="tg-body">${hours}${cols}</div></div></div>`;
  const sc = $('.tg-scroll');
  sc.scrollTop = prevScroll ?? Math.max(0, (+S.settings.dayStartHour || 7) * HOUR - 6);
  const sbw = sc.offsetWidth - sc.clientWidth;
  $$('.tg-head,.tg-allday').forEach((x) => x.style.setProperty('--sbw', sbw + 'px'));
  bindGrid(days);
  bindDnD();
}
function bindGrid(days) {
  const colsEl = $('.tg-cols');
  const pos = (e) => {
    const r = colsEl.getBoundingClientRect(),
      colW = r.width / days.length;
    const di = Math.max(0, Math.min(days.length - 1, Math.floor((e.clientX - r.left) / colW)));
    const min = Math.max(0, Math.min(1440, Math.round((((e.clientY - r.top) / HOUR) * 60) / 15) * 15));
    return { di, min, colW };
  };
  colsEl.addEventListener('pointerdown', (e) => {
    S.lastPointer = e.pointerType;
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const evEl = e.target.closest('.tev');
    const p0 = pos(e);
    e.preventDefault();
    colsEl.setPointerCapture(e.pointerId);
    let moved = false,
      p = p0,
      ghost = null;
    const o = evEl ? S.occ.get(evEl.dataset.key) : null;
    const resize = e.target.classList.contains('rz');
    const onMove = (ev) => {
      p = pos(ev);
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
      if (!moved) {
        moved = true;
        S.dragging = true;
        closePopover();
      }
      if (o) {
        evEl.classList.add('dragging');
        if (resize) {
          const sMin = sameDay(o.start, days[p0.di]) ? minutesOf(o.start) : 0;
          const endMin = Math.max(
            sMin + 15,
            (o.end >= addDays(days[p0.di], 1) ? 1440 : minutesOf(o.end)) + (p.min - p0.min),
          );
          evEl.style.height = ((endMin - sMin) * HOUR) / 60 - 2 + 'px';
          evEl.querySelector('.tm').textContent = `${fmtTime(o.start)} – ${fmtTime(addMin(o.end, p.min - p0.min))}`;
        } else {
          evEl.style.transform = `translate(${(p.di - p0.di) * p.colW}px, ${((p.min - p0.min) * HOUR) / 60}px)`;
          const ns = addMin(addDays(o.start, p.di - p0.di), p.min - p0.min);
          evEl.querySelector('.tm').textContent = `${fmtTime(ns)} – ${fmtTime(new Date(+ns + (o.end - o.start)))}`;
        }
      } else {
        if (!ghost) {
          ghost = document.createElement('div');
          ghost.className = 'tev ghost';
          colsEl.children[p0.di].appendChild(ghost);
        }
        const a = Math.min(p0.min, p.min),
          b = Math.max(p0.min, p.min, a + 15);
        ghost.style.cssText = `top:${(a * HOUR) / 60}px;height:${((b - a) * HOUR) / 60}px;left:2px;right:2px`;
        const d = days[p0.di];
        ghost.innerHTML = `<b>(New event)</b><span class="tm">${fmtTime(addMin(d, a))} – ${fmtTime(addMin(d, b))}</span>`;
      }
    };
    const onUp = () => {
      colsEl.removeEventListener('pointermove', onMove);
      colsEl.removeEventListener('pointerup', onUp);
      colsEl.removeEventListener('pointercancel', onUp);
      S.dragging = false;
      if (o) {
        if (!moved) return showPopover(o, evEl);
        if (o.ev.holiday || o.ev.gcal_id) return render();
        if (resize) {
          const ne = addMin(o.end, p.min - p0.min);
          return moveOcc(o, o.start, ne > addMin(o.start, 15) ? ne : addMin(o.start, 15));
        }
        const dd = p.di - p0.di,
          dm = p.min - p0.min;
        if (!dd && !dm) return render();
        return moveOcc(o, addMin(addDays(o.start, dd), dm), addMin(addDays(o.end, dd), dm));
      }
      ghost?.remove();
      const d = days[p0.di];
      if (!moved) {
        const st = addMin(d, Math.floor(Math.min(p0.min, 1425) / 30) * 30);
        return openEditor({ start: st, end: addMin(st, +S.settings.defaultDuration || 60) });
      }
      const a = Math.min(p0.min, p.min),
        b = Math.max(p0.min, p.min, a + 15);
      openEditor({ start: addMin(d, a), end: addMin(d, b) });
    };
    colsEl.addEventListener('pointermove', onMove);
    colsEl.addEventListener('pointerup', onUp);
    colsEl.addEventListener('pointercancel', onUp);
  });
  // touch: tap to open / create (scrolling stays native)
  colsEl.addEventListener('click', (e) => {
    if (S.lastPointer !== 'touch') return;
    const evEl = e.target.closest('.tev');
    if (evEl) return showPopover(S.occ.get(evEl.dataset.key), evEl);
    const p = pos(e),
      st = addMin(days[p.di], Math.floor(p.min / 30) * 30);
    openEditor({ start: st, end: addMin(st, +S.settings.defaultDuration || 60) });
  });
}
