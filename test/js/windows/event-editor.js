/*
 * windows/event-editor.js
 * The event window (New event / edit), Send to team from it.
 */
'use strict';

/* ======================================================================== event editor */
function openModal(html, cls = '') {
  closePopover();
  const m = $('#modal');
  m.className = 'modal ' + cls;
  m.innerHTML = html;
  step('window', (m.querySelector('h2') || {}).textContent || 'opened');
  $('#modalWrap').hidden = false;
  const f = m.querySelector('[autofocus]');
  if (f) setTimeout(() => f.focus(), 30);
  return m;
}
function closeModal() {
  $('#modalWrap').hidden = true;
  $('#modal').innerHTML = '';
  if (S.modalResolve) {
    const r = S.modalResolve;
    S.modalResolve = null;
    r(null);
  }
}
const REM_OPTS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];

function openEditor({ occ = null, start = null, end = null, allDay = false, preset = {} } = {}) {
  const ev = occ?.ev || null;
  let st, en, ad;
  if (occ) {
    ad = occ.allDay;
    st = occ.start;
    en = ad ? addDays(occ.end, -1) : occ.end;
  } else {
    ad = allDay;
    st = start || nextSlot();
    en = end || (ad ? st : addMin(st, +S.settings.defaultDuration || 60));
  }
  const f = {
    title: ev?.title ?? preset.title ?? '',
    calendar_id: ev?.calendar_id ?? preset.calendar_id ?? defaultCalId(),
    location: ev?.location ?? preset.location ?? '',
    description: ev?.description ?? preset.description ?? '',
    color: ev?.color ?? '',
    status: ev?.status ?? 'busy',
    starred: ev?.starred ?? false,
    reminders: ev ? [...ev.reminders] : +S.settings.defaultReminder >= 0 ? [+S.settings.defaultReminder] : [],
    checklist: ev ? clone(ev.checklist) : [],
    rrule: ev?.rrule ? clone(ev.rrule) : preset.rrule || null,
  };
  const rr = f.rrule || { freq: '', interval: 1, byday: [], monthly: 'day', until: null, count: 0 };
  const freqSel =
    rr.freq === 'weekly' && (+rr.interval || 1) === 1 && (rr.byday || []).join() === '1,2,3,4,5' ? 'weekdays' : rr.freq;
  const t24 = (d) => hm(d);
  openModal(
    `
  <div class="m-head"><h2>${ev ? 'Edit event' : 'New event'}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <input class="title-in" id="e_title" placeholder="Add title" value="${esc(f.title)}" autofocus>
    <div class="row">
      <input type="date" id="e_sd" value="${ymd(st)}"><input type="time" id="e_st" value="${t24(st)}" step="300">
      <span class="muted">to</span>
      <input type="time" id="e_et" value="${t24(en)}" step="300"><input type="date" id="e_ed" value="${ymd(en)}">
      <label class="row" style="gap:6px"><input type="checkbox" id="e_allday" ${ad ? 'checked' : ''}> All day</label>
    </div>
    <div class="row">
      <select id="e_freq">
        <option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekdays">Every weekday (Mon–Fri)</option>
        <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
      </select>
      <select id="e_cal">${S.calendars.map((c) => `<option value="${c.id}" ${c.id === f.calendar_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <select id="e_status"><option value="busy">Busy</option><option value="free" ${f.status === 'free' ? 'selected' : ''}>Free</option></select>
    </div>
    <div class="rec-box" id="e_rec" hidden>
      <div class="row"><span>Every</span><input type="number" id="e_iv" min="1" max="999" value="${+rr.interval || 1}" style="width:70px"><span id="e_unit"></span>
        <select id="e_mmode" hidden></select></div>
      <div class="wdays" id="e_wd" hidden>${DAYS.map((d, i) => `<button type="button" data-wd="${i}" class="${(rr.byday || []).includes(i) ? 'on' : ''}">${d[0]}</button>`).join('')}</div>
      <div class="row"><span>Ends</span>
        <select id="e_endmode"><option value="never">Never</option><option value="until" ${rr.until ? 'selected' : ''}>On date</option><option value="count" ${!rr.until && rr.count ? 'selected' : ''}>After</option></select>
        <input type="date" id="e_until" value="${rr.until || ymd(addDays(st, 90))}"><input type="number" id="e_count" min="1" value="${rr.count || 10}" style="width:80px"><span id="e_cntlbl" class="muted">times</span>
      </div>
    </div>
    <label class="field"><span>Location or meeting link</span><input id="e_loc" value="${esc(f.location)}" placeholder="Add location or paste a Zoom/Meet/Discord link"></label>
    <label class="field"><span>Description</span><textarea id="e_desc" placeholder="Add notes, links, agenda…">${esc(f.description)}</textarea></label>
    <div class="field"><span>Checklist</span><div id="e_cl"></div><input id="e_cladd" placeholder="Add item and press Enter"></div>
    <div class="field"><span>Reminders</span><div class="row" id="e_rems"></div></div>
    <div class="field"><span>Color</span><div class="swatches" id="e_colors"></div></div>
    <label class="row" style="gap:8px"><input type="checkbox" id="e_star" ${f.starred ? 'checked' : ''}> Show countdown in sidebar</label>
    <div class="err" id="e_err"></div>
  </div>
  <div class="m-foot">${ev ? '<button class="btn danger left" data-del>Delete</button>' : '<span class="left muted sm">Tip: Ctrl+Enter saves</span>'}${typeof IS_ADMIN !== 'undefined' && IS_ADMIN && typeof openSend === 'function' && (typeof can !== 'function' || can('send')) ? '<button class="btn" data-teamsend title="Put this on mentors\' calendars">Send to team</button>' : ''}<button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'lg',
  );

  const m = $('#modal');
  $('#e_freq').value = freqSel || '';
  let color = f.color,
    rems = [...f.reminders],
    cl = f.checklist;
  const drawColors = () => {
    $('#e_colors').innerHTML =
      `<div class="swatch def ${!color ? 'on' : ''}" data-col="" title="Calendar color">${!color ? '✓' : ''}</div>` +
      COLORS.map(
        (c) =>
          `<div class="swatch ${color === c ? 'on' : ''}" style="--c:${c}" data-col="${c}">${color === c ? '✓' : ''}</div>`,
      ).join('');
  };
  const drawRems = () => {
    $('#e_rems').innerHTML =
      rems
        .map(
          (r, i) =>
            `<span class="pill">🔔 ${r ? fmtRem(r) + ' before' : 'At start'}<button data-rmrem="${i}">✕</button></span>`,
        )
        .join('') +
      `<select id="e_addrem"><option value="">+ Add reminder</option>${REM_OPTS.filter((r) => !rems.includes(r))
        .map((r) => `<option value="${r}">${r ? fmtRem(r) + ' before' : 'At start'}</option>`)
        .join('')}</select>`;
    $('#e_addrem').onchange = (e) => {
      if (e.target.value !== '') {
        rems.push(+e.target.value);
        rems.sort((a, b) => a - b);
        drawRems();
      }
    };
  };
  const drawCl = () => {
    $('#e_cl').innerHTML = cl
      .map(
        (c, i) =>
          `<div class="cl-edit"><input type="checkbox" data-cld="${i}" ${c.done ? 'checked' : ''}><input type="text" data-clt="${i}" value="${esc(c.text)}"><button class="iconbtn sm" data-clr="${i}">✕</button></div>`,
      )
      .join('');
  };
  const syncRec = () => {
    const fr = $('#e_freq').value;
    $('#e_rec').hidden = !fr || fr === 'weekdays';
    const sd = $('#e_sd').value ? parseD($('#e_sd').value) : st;
    $('#e_unit').textContent = { daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' }[fr] || '';
    $('#e_wd').hidden = fr !== 'weekly';
    if (fr === 'weekly' && !$$('#e_wd .on').length) $(`#e_wd [data-wd="${sd.getDay()}"]`).classList.add('on');
    const n = Math.floor((sd.getDate() - 1) / 7) + 1;
    const mm = $('#e_mmode'),
      keep = mm.value || rr.monthly || 'day';
    mm.innerHTML = `<option value="day">on day ${sd.getDate()}</option><option value="nth">on the ${n === 5 ? 'last' : ORD[n]} ${DAYS_L[sd.getDay()]}</option>`;
    mm.value = keep;
    mm.hidden = fr !== 'monthly';
    const em = $('#e_endmode').value;
    $('#e_until').hidden = em !== 'until';
    $('#e_count').hidden = $('#e_cntlbl').hidden = em !== 'count';
  };
  const syncAllDay = () => {
    const a = $('#e_allday').checked;
    $('#e_st').hidden = $('#e_et').hidden = a;
  };
  drawColors();
  drawRems();
  drawCl();
  syncRec();
  syncAllDay();

  // keep duration when start moves
  let lastStart = () => parseD($('#e_sd').value + 'T' + ($('#e_st').value || '00:00'));
  let prevStart = lastStart();
  const onStartChange = () => {
    if (!$('#e_sd').value) return;
    const ns = lastStart(),
      delta = ns - prevStart;
    prevStart = ns;
    const oe = parseD(($('#e_ed').value || $('#e_sd').value) + 'T' + ($('#e_et').value || '00:00'));
    const ne = new Date(+oe + delta);
    $('#e_ed').value = ymd(ne);
    if (!$('#e_allday').checked) $('#e_et').value = hm(ne);
    syncRec();
  };
  $('#e_sd').onchange = onStartChange;
  $('#e_st').onchange = onStartChange;
  $('#e_allday').onchange = syncAllDay;
  $('#modal [data-teamsend]') &&
    ($('#modal [data-teamsend]').onclick = () => {
      // send this event to mentors' calendars
      const a = $('#e_allday').checked,
        d = $('#e_sd').value;
      if (!$('#e_title').value.trim()) {
        toast('Give it a title first.');
        return $('#e_title').focus();
      }
      const draft = {
        kind: 'event',
        title: $('#e_title').value.trim(),
        date: d,
        time: a ? '' : $('#e_st').value,
        end: a ? '' : $('#e_et').value,
        notes: $('#e_desc').value.trim(),
        to: 'all',
      };
      closeModal();
      openSend(null, draft);
    });
  $('#e_freq').onchange = syncRec;
  $('#e_endmode').onchange = syncRec;
  $('#e_wd').onclick = (e) => {
    const b = e.target.closest('[data-wd]');
    if (b) b.classList.toggle('on');
  };
  $('#e_colors').onclick = (e) => {
    const s = e.target.closest('[data-col]');
    if (s) {
      color = s.dataset.col;
      drawColors();
    }
  };
  $('#e_rems').onclick = (e) => {
    const b = e.target.closest('[data-rmrem]');
    if (b) {
      rems.splice(+b.dataset.rmrem, 1);
      drawRems();
    }
  };
  $('#e_cl').oninput = (e) => {
    if (e.target.dataset.clt !== undefined) cl[+e.target.dataset.clt].text = e.target.value;
  };
  $('#e_cl').onchange = (e) => {
    if (e.target.dataset.cld !== undefined) cl[+e.target.dataset.cld].done = e.target.checked;
  };
  $('#e_cl').onclick = (e) => {
    const b = e.target.closest('[data-clr]');
    if (b) {
      cl.splice(+b.dataset.clr, 1);
      drawCl();
    }
  };
  $('#e_cladd').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = e.target.value.trim();
      if (v) {
        cl.push({ text: v, done: false });
        e.target.value = '';
        drawCl();
      }
    }
  };

  const collect = () => {
    const a = $('#e_allday').checked,
      sd = $('#e_sd').value,
      ed = $('#e_ed').value || sd;
    if (!sd) throw new Error('Pick a start date');
    let start = a ? sd : `${sd}T${$('#e_st').value || '09:00'}`,
      end = a ? ed : `${ed}T${$('#e_et').value || $('#e_st').value || '10:00'}`;
    if (end < start) throw new Error('The end must be after the start');
    const fr = $('#e_freq').value;
    let rrule = null;
    if (fr) {
      const em = $('#e_endmode').value;
      rrule =
        fr === 'weekdays'
          ? { freq: 'weekly', interval: 1, byday: [1, 2, 3, 4, 5] }
          : {
              freq: fr,
              interval: Math.max(1, +$('#e_iv').value || 1),
              byday: fr === 'weekly' ? $$('#e_wd .on').map((b) => +b.dataset.wd) : [],
              monthly: $('#e_mmode').value || 'day',
            };
      rrule.until = fr !== 'weekdays' && em === 'until' ? $('#e_until').value || null : null;
      rrule.count = fr !== 'weekdays' && em === 'count' ? Math.max(1, +$('#e_count').value || 1) : 0;
      if (rrule.until && rrule.until < sd) throw new Error('The repeat end date is before the start');
    }
    return {
      title: $('#e_title').value.trim(),
      calendar_id: +$('#e_cal').value,
      start,
      end,
      all_day: a,
      location: $('#e_loc').value.trim(),
      description: $('#e_desc').value,
      color,
      status: $('#e_status').value,
      starred: $('#e_star').checked,
      reminders: rems,
      checklist: cl.filter((c) => c.text.trim()),
      rrule,
      exdates: ev?.exdates || [],
      parent_id: ev?.parent_id ?? null,
      orig_date: ev?.orig_date ?? null,
    };
  };
  const save = async () => {
    let data;
    try {
      data = collect();
    } catch (e) {
      $('#e_err').textContent = e.message;
      return;
    }
    if (!data.title) data.title = '(No title)';
    closeModal();
    let ok;
    if (!ev) ok = await tx('Event created', (t) => t.post(data));
    else if (!ev.rrule) ok = await tx('Event saved', (t) => t.put(ev.id, data));
    else {
      const scope = await askScope('Save repeating event');
      if (!scope) return;
      ok = await tx('Event saved', (t) => applyScoped(t, occ, scope, data));
    }
    if (ok && !ev && !viewIncludes(parseD(data.start))) goDate(parseD(data.start));
  };
  m.querySelectorAll('[data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  m.querySelector('[data-save]').onclick = save;
  m.querySelector('[data-del]')?.addEventListener('click', () => {
    closeModal();
    deleteOcc(occ);
  });
  m.onkeydown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      save();
    } else if (e.key === 'Enter' && e.target.id === 'e_title') {
      e.preventDefault();
      save();
    }
  };
}
function viewIncludes(d) {
  const [a, b] = viewRange();
  return d >= a && d <= addDays(b, 1);
}
