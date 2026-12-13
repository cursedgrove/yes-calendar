/*
 * views/month.js
 * Month view.
 */
'use strict';

/* ======================================================================== month view */
const shortName = (t) => {
  const m = /^((?:[A-Z][a-z][\w'.-]*)(?: [A-Z][a-z]?[\w'.-]*){1,3})( \(.*\))?$/.exec(t);
  return m ? m[1].replace(/ ([A-Z])[\w'.-]*$/, ' $1.') + (m[2] || '') : t;
}; // Khushal Singh -> Khushal S.
const iniName = (t) =>
  shortName(t) === t
    ? t
    : t
        .split(' (')[0]
        .split(' ')
        .map((w) => w[0])
        .join(''); // Gilbert Quintero -> GQ
function chipHTML(o, d) {
  const ev = o.ev,
    c = evColor(ev),
    past = o.end < new Date();
  if (isAllDayish(o)) {
    const cont = !sameDay(o.start, d);
    return `<div class="chip allday ${ev.holiday ? 'holiday' : ''} ${past ? 'past' : ''}" style="--c:${c}" data-key="${esc(o.key)}" draggable="${!ev.holiday && !ev.gcal_id}" title="${esc(ev.title)}"><span class="n">${cont ? '↳ ' : ''}${ev.starred ? '★ ' : ''}${esc(ev.title)}</span></div>`;
  }
  return `<div class="chip ${past ? 'past' : ''}" style="--c:${c}" data-key="${esc(o.key)}" draggable="true" title="${esc(ev.title)}"><span class="dot"></span><span class="t">${fmtTime(o.start)}</span><span class="n">${ev.starred ? '★ ' : ''}${esc(ev.title)}</span></div>`;
}
const taskChipHTML = (t) =>
  `<div class="chip task-chip ${t.done ? 'done' : ''}" data-taskchip="${t.id}" draggable="true" title="Task: ${esc(t.title)}"><span class="tbox" data-tcheck="${t.id}">${t.done ? '☑' : '☐'}</span><span class="n">${t.due_time ? fmtTime(parseD(t.due + 'T' + t.due_time)) + ' ' : ''}${esc(t.title)}</span></div>`;

function renderMonth() {
  const first = new Date(S.cursor.getFullYear(), S.cursor.getMonth(), 1);
  const start = startOfWeek(first),
    weeks = 6,
    end = addDays(start, weeks * 7 - 1);
  const occs = occsInRange(start, end),
    today = new Date();
  const showWE = S.settings.showWeekends,
    wk = S.settings.weekNumbers;
  const cols = [...Array(7)].map((_, i) => addDays(start, i)).filter((d) => showWE || d.getDay() % 6 !== 0);
  const cellH = (($('#main').clientHeight || 700) - 34) / weeks;
  const maxChips = Math.max(1, Math.floor((cellH - 30) / 20));
  let h = `<div class="month" style="--cols:${wk ? '30px ' : ''}repeat(${cols.length},minmax(0,1fr))"><div class="mhead">${wk ? '<div></div>' : ''}${cols.map((d) => `<div>${DAYS[d.getDay()]}</div>`).join('')}</div><div class="mgrid" style="grid-template-rows:repeat(${weeks},1fr)">`;
  for (let w = 0; w < weeks; w++) {
    if (wk) h += `<div class="wkno">${isoWeek(addDays(start, w * 7 + 3))}</div>`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i);
      if (!showWE && d.getDay() % 6 === 0) continue;
      const dayOccs = occs.filter((o) => occOnDay(o, d));
      const items = [
        ...dayOccs.filter(isAllDayish).map((o) => chipHTML(o, d)),
        ...tasksDue(d).map(taskChipHTML),
        ...dayOccs.filter((o) => !isAllDayish(o)).map((o) => chipHTML(o, d)),
      ];
      const shown = items.length > maxChips ? items.slice(0, maxChips - 1) : items;
      const cls = ['mcell'];
      if (sameDay(d, today)) cls.push('is-today');
      if (d.getMonth() !== first.getMonth()) cls.push('out');
      else if (d.getDay() % 6 === 0) cls.push('wkend');
      h += `<div class="${cls.join(' ')}" data-date="${ymd(d)}"><div class="mnum ${sameDay(d, today) ? 'today' : ''}" data-goto="${ymd(d)}">${d.getDate() === 1 ? MONTHS_S[d.getMonth()] + ' 1' : d.getDate()}</div>${shown.join('')}${items.length > shown.length ? `<div class="more-link" data-more="${ymd(d)}">+${items.length - shown.length} more</div>` : ''}</div>`;
    }
  }
  $('#main').innerHTML = h + '</div></div>';
  bindDnD();
}
function bindDnD() {
  let src = null;
  $$('#main [draggable=true]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      src = { key: el.dataset.key, task: el.dataset.taskchip, from: el.closest('[data-date]')?.dataset.date };
      e.dataTransfer.setData('text/plain', 'orbit');
      e.dataTransfer.effectAllowed = 'move';
      closePopover();
    });
  });
  $$('#main .mcell, #main .adcol').forEach((cell) => {
    cell.addEventListener('dragover', (e) => {
      if (src) {
        e.preventDefault();
        cell.classList.add('drop');
      }
    });
    cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
    cell.addEventListener('drop', async (e) => {
      e.preventDefault();
      cell.classList.remove('drop');
      if (!src) return;
      const s = src;
      src = null;
      if (s.task) {
        const t = S.tasks.find((x) => x.id === +s.task);
        if (t) {
          await api('PUT', 'tasks/' + t.id, { due: cell.dataset.date });
          await reload();
        }
        return;
      }
      const o = S.occ.get(s.key);
      if (!o) return;
      const dd = dayDiff(parseD(s.from), parseD(cell.dataset.date));
      if (dd) moveOcc(o, addDays(o.start, dd), addDays(o.end, dd));
    });
  });
}
