/*
 * windows/settings.js
 * Settings and Stats (time insights) windows.
 */
'use strict';

/* ======================================================================== settings */
function openSettings() {
  const s = S.settings;
  const hours = (sel) =>
    [...Array(25)]
      .map(
        (_, h) =>
          `<option value="${h}" ${+sel === h ? 'selected' : ''}>${h === 24 ? 'Midnight' : hourLabel(h)}</option>`,
      )
      .join('');
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  openModal(`<div class="m-head"><h2>Settings</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body simple-set">
    <h3>Look</h3>
    <div class="set-row"><span>Theme</span><select data-s="theme">${Object.entries(THEMES)
      .filter(([k]) => themeOK(k))
      .map(([k, t]) => `<option value="${k}">${t.name}</option>`)
      .join('')}</select></div>
    <div class="set-row" style="align-items:flex-start"><span>Main color</span>${accentRowHTML()}</div>
    <details class="set-more" ${S.colorsOpen ? 'open' : ''} ontoggle="S.colorsOpen=this.open"><summary>Colors...</summary>${colorRowsHTML()}</details>
    <div class="set-row"><span>Time</span><select data-s="timeFormat"><option value="12">12 hour</option><option value="24">24 hour</option></select></div>
    <div class="set-row"><span>Week starts</span><select data-s="weekStart" data-num><option value="0">Sunday</option><option value="1">Monday</option><option value="6">Saturday</option></select></div>
    <label class="set-row"><span>Show weekends</span><input type="checkbox" data-s="showWeekends"></label>
    <label class="set-row"><span>Week numbers</span><input type="checkbox" data-s="weekNumbers"></label>
    <label class="set-row"><span>Hide done tasks</span><input type="checkbox" data-s="declutter"></label>
    <h3>Events</h3>
    <div class="set-row"><span>Work hours</span><span class="row"><select data-s="workStart" data-num>${hours(s.workStart)}</select> to <select data-s="workEnd" data-num>${hours(s.workEnd)}</select></span></div>
    <div class="set-row"><span>Day view starts at</span><select data-s="dayStartHour" data-num>${hours(s.dayStartHour)}</select></div>
    <div class="set-row"><span>New event length</span><select data-s="defaultDuration" data-num>${[15, 30, 45, 60, 90, 120].map((m) => `<option value="${m}">${fmtDur(m)}</option>`).join('')}</select></div>
    <div class="set-row"><span>Reminder</span><select data-s="defaultReminder" data-num><option value="-1">none</option>${REM_OPTS.map((r) => `<option value="${r}">${r ? fmtRem(r) + ' before' : 'at start'}</option>`).join('')}</select></div>
    <div class="set-row"><span>Pop-up reminders</span><button class="btn" id="s_notif" ${notif === 'granted' || notif === 'unsupported' ? 'disabled' : ''}>${notif === 'granted' ? 'On' : notif === 'unsupported' ? 'Not supported' : 'Turn on'}</button></div>
    <h3>Files</h3>
    <div class="set-row"><span>Import .ics into</span><span class="row"><select id="s_impcal">${S.calendars.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><label class="btn">Choose file<input type="file" id="s_imp" accept=".ics,text/calendar" hidden></label></span></div>
    <div class="set-row"><span>Export / print</span><span class="row"><button class="btn" id="s_exp">Export .ics</button><button class="btn" id="s_print">Print</button></span></div>
    <h3>Backup</h3>
    <p class="muted sm" style="margin:0">Saved in this browser only. Make a backup now and then.${STORAGE_OK ? '' : ' <b style="color:var(--red)">Saving is blocked here. Download a backup before you close this.</b>'}</p>
    <div class="row"><button class="btn" id="s_backup">Download backup</button><label class="btn">Restore<input type="file" id="s_restore" accept=".json,application/json" hidden></label><button class="btn danger" id="s_wipe">Erase all</button></div>
    <div class="muted sm">v${esc(VERSION)} · ${S.events.length} events · ${S.tasks.length} tasks</div>
  </div>`);
  $$('#modal [data-s]').forEach((el) => {
    const k = el.dataset.s;
    if (el.type === 'checkbox') el.checked = !!s[k];
    else el.value = String(s[k]);
    el.onchange = () =>
      saveSettings({ [k]: el.type === 'checkbox' ? el.checked : el.dataset.num !== undefined ? +el.value : el.value });
  });
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $$('#modal [data-copy]').forEach((b) => {
    b.onclick = () => copyText(b.dataset.copy);
  });
  bindColorRows();
  bindAccentRow();
  $('#s_notif').onclick = async () => {
    await Notification.requestPermission();
    openSettings();
  };
  $('#s_imp').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const r = await api('POST', 'import', { calendar_id: +$('#s_impcal').value, ics: await file.text() });
      await reload();
      toast(`Imported ${r.imported} event${r.imported === 1 ? '' : 's'}`);
    } catch (err) {
      toast(err.message);
    }
  };
  $('#s_print').onclick = () => {
    closeModal();
    setTimeout(() => print(), 100);
  };
  $('#s_exp').onclick = () => downloadText('our-calendar.ics', buildICS('OUR Calendar', DB.events), 'text/calendar');
  $('#s_backup').onclick = () =>
    downloadText(
      `yes-calendar-backup-${ymd(new Date())}.json`,
      JSON.stringify({ app: 'orbit-calendar', exported: nowStamp(), ...DB }, null, 1),
      'application/json',
    );
  $('#s_restore').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    let d;
    try {
      d = JSON.parse(await f.text());
    } catch {
      return toast("That file isn't an OUR Calendar backup");
    }
    if (
      !(await confirmBox(
        'Restore this backup?',
        'This replaces everything currently saved in this browser.',
        'Restore',
      ))
    )
      return;
    try {
      restoreBackup(d);
      await reload();
      toast('Backup restored');
    } catch {
      toast("That file isn't an OUR Calendar backup");
    }
  };
  $('#s_wipe').onclick = async () => {
    if (
      !(await confirmBox(
        'Erase everything?',
        'This permanently deletes every calendar, event, task and setting saved in this browser.',
      ))
    )
      return;
    DB = addSchoolCalendar(freshDB());
    saveDB();
    await reload();
    toast('Everything erased');
  };
}

/* ======================================================================== insights */
function showInsights(mode = 'week') {
  const [rs, re] =
    mode === 'week'
      ? [startOfWeek(S.cursor), addDays(startOfWeek(S.cursor), 6)]
      : [
          new Date(S.cursor.getFullYear(), S.cursor.getMonth(), 1),
          new Date(S.cursor.getFullYear(), S.cursor.getMonth() + 1, 0),
        ];
  const occs = occsInRange(rs, re, { holidays: false });
  const per = new Map(),
    perDay = new Map(),
    perWd = Array(7).fill(0);
  let total = 0,
    count = 0,
    longest = null;
  for (const o of occs) {
    count++;
    if (isAllDayish(o) || o.ev.status === 'free') continue;
    const s = Math.max(o.start, rs),
      e = Math.min(o.end, addDays(re, 1));
    const min = Math.max(0, (e - s) / 60000);
    total += min;
    per.set(o.ev.calendar_id, (per.get(o.ev.calendar_id) || 0) + min);
    perDay.set(ymd(o.start), (perDay.get(ymd(o.start)) || 0) + min);
    perWd[o.start.getDay()] += min;
    if (!longest || min > longest.min) longest = { o, min };
  }
  const nDays = dayDiff(rs, re) + 1;
  const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const doneTasks = S.tasks.filter(
    (t) => t.done_at && parseD(t.done_at) >= rs && parseD(t.done_at) < addDays(re, 1),
  ).length;
  const freeDays = [...Array(nDays)].map((_, i) => addDays(rs, i)).filter((d) => !perDay.get(ymd(d))).length;
  const max = Math.max(1, ...per.values());
  const bars =
    mode === 'week'
      ? [...Array(7)].map((_, i) => {
          const d = addDays(rs, i),
            v = perDay.get(ymd(d)) || 0;
          return { l: DAYS[d.getDay()], v };
        })
      : [...Array(7)].map((_, i) => {
          const wd = (i + (+S.settings.weekStart || 0)) % 7;
          return { l: DAYS[wd], v: perWd[wd] };
        });
  const bmax = Math.max(1, ...bars.map((b) => b.v));
  openModal(
    `<div class="m-head"><h2>Time insights</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="row" style="justify-content:space-between"><div class="ins-tabs"><button class="btn ${mode === 'week' ? 'primary' : ''}" data-m="week">Week</button><button class="btn ${mode === 'month' ? 'primary' : ''}" data-m="month">Month</button></div>
      <span class="muted">${fmtDateShort(rs)} – ${fmtDateShort(re)}</span></div>
    <div class="ins-stats">
      <div class="ins-stat"><div class="v">${fmtDur(total) || '0m'}</div><div class="l">Scheduled</div></div>
      <div class="ins-stat"><div class="v">${count}</div><div class="l">Events</div></div>
      <div class="ins-stat"><div class="v">${freeDays}</div><div class="l">Open days</div></div>
      <div class="ins-stat"><div class="v">${doneTasks}</div><div class="l">Tasks done</div></div>
    </div>
    <div class="field"><span>Time by calendar</span>${
      [...per.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([id, v]) => {
          const c = calById(id);
          return `<div class="bar-row" style="--c:${c?.color}"><span>${esc(c?.name || '?')}</span><div class="track"><div class="fill" style="width:${(v / max) * 100}%"></div></div><span class="val">${fmtDur(v)} · ${Math.round((v / Math.max(1, total)) * 100)}%</span></div>`;
        })
        .join('') || '<span class="muted">No timed events in this range.</span>'
    }</div>
    <div class="field"><span>${mode === 'week' ? 'Hours per day' : 'Hours by weekday'}</span><div class="daybars">${bars.map((b) => `<div class="b" title="${fmtDur(b.v)}"><span>${b.v ? (b.v / 60).toFixed(1) : ''}</span><div style="height:${(b.v / bmax) * 85}%"></div>${b.l}</div>`).join('')}</div></div>
    <div class="muted sm">${busiest ? `Busiest day: <b>${fmtDateLong(parseD(busiest[0]))}</b> (${fmtDur(busiest[1])}). ` : ''}${longest ? `Longest event: <b>${esc(longest.o.ev.title)}</b> (${fmtDur(longest.min)}). ` : ''}Average ${fmtDur(total / nDays) || '0m'} per day.</div>
  </div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $$('#modal [data-m]').forEach((b) => {
    b.onclick = () => showInsights(b.dataset.m);
  });
}
function showShortcuts() {
  const k = [
    ['T', 'Go to today'],
    ['J / N / →', 'Next period'],
    ['K / P / ←', 'Previous period'],
    ['D · X · W · M · Y · A', 'Day · 4 day · Week · Month · Year · Agenda'],
    ['C', 'Create event'],
    ['Q', 'Quick add'],
    ['/', 'Search'],
    ['G', 'Jump to a date'],
    ['E', 'Edit the open event'],
    ['Delete', 'Delete the open event'],
    ['O', 'Mentoring tracker'],
    ['I', 'Time insights'],
    ['S', 'Settings'],
    ['Esc', 'Close'],
    ['Ctrl+Enter', 'Save in the editor'],
    ['?', 'This help'],
  ];
  openModal(
    `<div class="m-head"><h2>Keyboard shortcuts</h2><button class="iconbtn" data-x>✕</button></div><div class="m-body"><div class="kbd-grid">${k
      .map(
        ([a, b]) =>
          `<span>${a
            .split(' ')
            .map((x) => (/^[·/]$/.test(x) && x !== '/' ? x : `<kbd>${esc(x)}</kbd>`))
            .join(' ')}</span><span>${b}</span>`,
      )
      .join('')}</div>
  <div class="field"><span>Quick add examples</span><div class="muted sm" style="line-height:1.8">Lunch with Sam tomorrow 1pm at Chipotle<br>Math class every wed 6-9:15pm #school<br>Dentist 12/3 10:30am for 30m<br>Thanksgiving trip nov 26 to nov 29<br>Gym every mon wed fri 7am<br>todo Essay draft fri !!</div></div></div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
}

// (moved here from features/send-to-team.js: it wraps openSettings, so it runs after openSettings exists)
// Settings: a "Google Calendar" section for mentors
if (typeof openSettings === 'function' && !IS_ADMIN) {
  const _openSettings = openSettings;
  openSettings = function () {
    _openSettings();
    const c = syncCfg();
    if (!syncOn() || c.role === 'boss') return;
    const body = $('#modal .m-body');
    if (!body) return;
    body.insertAdjacentHTML(
      'afterbegin',
      `<div class="gc-box"><h3 style="margin:0 0 6px">Updates from your admin</h3>
      <label class="row" style="gap:8px"><input type="checkbox" id="an_sound" ${annSoundOn() ? 'checked' : ''}> Play a sound when my admin sends something</label>
      <div class="row" style="margin-top:6px;gap:8px"><button class="btn sm" id="an_test">Test sound</button>${'Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied' ? '<button class="btn sm" id="an_notif">Also show a pop-up when this tab is in the background</button>' : ''}</div></div>`,
    );
    $('#an_sound').onchange = (e) => {
      store.set('yes.annSound', e.target.checked ? 'on' : 'off');
      if (e.target.checked) chime();
    };
    $('#an_test').onclick = () => chime();
    $('#an_notif') &&
      ($('#an_notif').onclick = async () => {
        await Notification.requestPermission();
        openSettings();
      });
    body.insertAdjacentHTML('afterbegin', gcalSettingsHTML());
    gcalBind();
    if (!SY.gcal)
      gcalRefresh(c, true)
        .then(() => {
          const box = $('#gcBox');
          if (box) {
            box.outerHTML = gcalSettingsHTML();
            gcalBind();
          }
        })
        .catch(() => {});
  };
}
