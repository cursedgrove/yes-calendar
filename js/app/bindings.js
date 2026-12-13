/*
 * app/bindings.js
 * Keyboard shortcuts and every button that is always on screen.
 */
'use strict';

/* ======================================================================== global bindings */
function bindOnce() {
  $('#todayBtn').onclick = goToday;
  $('#prevBtn').onclick = () => shift(-1);
  $('#nextBtn').onclick = () => shift(1);
  $('#viewSeg').onclick = (e) => {
    const b = e.target.closest('[data-view]');
    if (b) setView(b.dataset.view);
  };
  $('#createBtn').onclick = () => {
    closeSidebar();
    openEditor();
  };
  $('#themeBtn').onclick = () => openThemePicker();
  $('#settingsBtn').onclick = () => openSettings();
  $('#insightsBtn').onclick = () => showInsights();
  $('#kbdLink').onclick = (e) => {
    e.preventDefault();
    showShortcuts();
  };
  $('#menuBtn').onclick = () => $('#app').classList.toggle('sb-open');
  $('#scrim').onclick = closeSidebar;
  $('#titleBtn').onclick = jumpPicker;
  $('#jumpDate').onchange = (e) => {
    if (e.target.value) goDate(parseD(e.target.value));
  };
  $('#addCalBtn').onclick = () => openCalendar(null);
  $('#holToggle').onchange = (e) => saveSettings({ holidays: e.target.checked });
  $('#modalWrap').addEventListener('mousedown', (e) => {
    if (e.target.id === 'modalWrap') closeModal();
  });

  // sidebar clicks
  $('#sidebar').addEventListener('click', async (e) => {
    const mini = e.target.closest('[data-mini]');
    if (mini) {
      S.mini = new Date(S.mini.getFullYear(), S.mini.getMonth() + +mini.dataset.mini, 1);
      renderMini();
      return;
    }
    const g = e.target.closest('#mini [data-goto]');
    if (g) {
      closeSidebar();
      goDate(parseD(g.dataset.goto));
      return;
    }
    const ec = e.target.closest('[data-editcal]');
    if (ec) {
      e.preventDefault();
      openCalendar(calById(+ec.dataset.editcal));
      return;
    }
    const occEl = e.target.closest('[data-occ]');
    if (occEl) {
      closeSidebar();
      gotoOcc(S.occ.get(occEl.dataset.occ));
      return;
    }
    if (e.target.id === 'toggleDone') {
      S.showDone = !S.showDone;
      renderTasks();
      return;
    }
    const tc = e.target.closest('[data-tcheck]');
    if (tc) {
      e.preventDefault();
      toggleTask(+tc.dataset.tcheck);
      return;
    }
    const t = e.target.closest('[data-task]');
    if (t) openTask(S.tasks.find((x) => x.id === +t.dataset.task));
  });
  $('#calList').addEventListener('change', async (e) => {
    const row = e.target.closest('[data-cal]');
    if (!row) return;
    const c = calById(+row.dataset.cal);
    c.visible = e.target.checked;
    render();
    try {
      await api('PUT', 'calendars/' + c.id, { visible: c.visible });
    } catch (err) {
      toast(err.message);
    }
  });

  // main area clicks
  $('#main').addEventListener('click', (e) => {
    if (S.dragging) return;
    const tc = e.target.closest('[data-tcheck]');
    if (tc) {
      toggleTask(+tc.dataset.tcheck);
      return;
    }
    const tchip = e.target.closest('[data-taskchip],[data-task]');
    if (tchip) {
      openTask(S.tasks.find((x) => x.id === +(tchip.dataset.taskchip || tchip.dataset.task)));
      return;
    }
    const more = e.target.closest('[data-more]');
    if (more) {
      showDayList(more.dataset.more, more);
      return;
    }
    const g = e.target.closest('[data-goto]');
    if (g) {
      goDate(parseD(g.dataset.goto), 'day');
      return;
    }
    const mh = e.target.closest('[data-month]');
    if (mh) {
      goDate(new Date(S.cursor.getFullYear(), +mh.dataset.month, 1), 'month');
      return;
    }
    const k = e.target.closest('.chip[data-key], .ag-item[data-key]');
    if (k) {
      showPopover(S.occ.get(k.dataset.key), k);
      return;
    }
    const cell = e.target.closest('.mcell');
    if (cell && e.target === cell) {
      const d = parseD(cell.dataset.date),
        st = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9);
      openEditor({ start: st });
      return;
    }
    const adc = e.target.closest('.adcol');
    if (adc && e.target === adc) openEditor({ start: parseD(adc.dataset.date), allDay: true });
  });

  // popover dismiss
  document.addEventListener('mousedown', (e) => {
    const p = $('#popover');
    if (!p.hidden && !p.contains(e.target) && !e.target.closest('[data-key],.tev,[data-more]')) closePopover();
    if (!e.target.closest('.search')) $('#searchResults').hidden = true;
  });

  // quick add
  const qi = $('#quickInput');
  qi.oninput = () => {
    $('#quickPreview').innerHTML = qi.value.trim() ? quickPreview(parseQuick(qi.value)) : '';
  };
  qi.onkeydown = async (e) => {
    if (e.key === 'Escape') {
      qi.value = '';
      qi.oninput();
      qi.blur();
      return;
    }
    if (e.key !== 'Enter' || !qi.value.trim()) return;
    e.preventDefault();
    const q = parseQuick(qi.value);
    if (q.kind === 'task') {
      await addTask(qi.value);
      toast('Task added');
    } else if (e.shiftKey)
      openEditor({
        start: q.start,
        end: q.allDay ? q.end : q.end,
        allDay: q.allDay,
        preset: { title: q.title, location: q.location, rrule: q.rrule, calendar_id: q.cal?.id },
      });
    else {
      const ok = await tx('Event added', (t) => t.post(quickToEvent(q)));
      if (ok && !viewIncludes(q.start)) goDate(q.start);
    }
    qi.value = '';
    qi.oninput();
  };
  $('#taskInput').onkeydown = async (e) => {
    if (e.key === 'Enter' && e.target.value.trim()) {
      const v = e.target.value;
      e.target.value = '';
      await addTask(v);
    }
  };

  // search
  const si = $('#searchInput');
  si.oninput = () => runSearch(si.value);
  si.onfocus = () => {
    if (si.value) runSearch(si.value);
  };
  si.onkeydown = (e) => {
    const items = $$('#searchResults .sr-item');
    let i = items.findIndex((x) => x.classList.contains('sel'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[i]?.classList.remove('sel');
      i = Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      items[i]?.classList.add('sel');
      items[i]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && items[Math.max(0, i)]) openSearchResult(items[Math.max(0, i)]);
    else if (e.key === 'Escape') {
      si.value = '';
      $('#searchResults').hidden = true;
      si.blur();
    }
  };
  $('#searchResults').onclick = (e) => {
    const it = e.target.closest('.sr-item');
    if (it) openSearchResult(it);
  };

  // keyboard
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#modalWrap').hidden) closeModal();
      else closePopover();
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (
      ['input', 'textarea', 'select'].includes(tag) ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      !$('#modalWrap').hidden ||
      $('#app').hidden
    )
      return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.popOcc && !S.popOcc.ev.holiday && !S.popOcc.ev.gcal_id) {
      e.preventDefault();
      deleteOcc(S.popOcc);
      return;
    }
    if (e.key.toLowerCase() === 'e' && S.popOcc && !S.popOcc.ev.holiday && !S.popOcc.ev.gcal_id) {
      e.preventDefault();
      openEditor({ occ: S.popOcc });
      return;
    }
    const map = {
      t: goToday,
      j: () => shift(1),
      n: () => shift(1),
      arrowright: () => shift(1),
      k: () => shift(-1),
      p: () => shift(-1),
      arrowleft: () => shift(-1),
      d: () => setView('day'),
      w: () => setView('week'),
      m: () => setView('month'),
      y: () => setView('year'),
      a: () => setView('agenda'),
      c: () => openEditor(),
      q: () => {
        $('#app').classList.add('sb-open');
        $('#quickInput').focus();
      },
      '/': () => si.focus(),
      '?': showShortcuts,
      i: () => showInsights(),
      s: () => openSettings(),
      o: () => setView('mentor'),
      g: jumpPicker,
    };
    const fn = map[e.key.toLowerCase()];
    if (fn) {
      e.preventDefault();
      fn();
    }
  });

  // swipe on touch screens
  let tx0 = null;
  $('#main').addEventListener(
    'touchstart',
    (e) => {
      tx0 = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
    },
    { passive: true },
  );
  $('#main').addEventListener(
    'touchend',
    (e) => {
      if (!tx0) return;
      const dx = e.changedTouches[0].clientX - tx0[0],
        dy = e.changedTouches[0].clientY - tx0[1];
      if (Math.abs(dx) > 70 && Math.abs(dy) < 50) shift(dx < 0 ? 1 : -1);
      tx0 = null;
    },
    { passive: true },
  );

  addEventListener('storage', (e) => {
    if (e.key === 'yes.owner.' + LS_KEY && e.newValue && e.newValue !== TAB_OWNER) {
      location.reload();
      return;
    }
    if (e.key === LS_KEY) {
      DB = loadDB();
      reload();
    }
  });
  let rz;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (S.view === 'month') render();
    }, 150);
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);
  // Re-draws on every new minute (so the red "now" line and "today" stay right) and moves to the new day at midnight.
  // Browsers slow timers down in background tabs and stop them while the computer sleeps, so it also checks
  // whenever the window comes back into view.
  S.lastDay = ymd(new Date());
  const busy = () =>
    S.dragging ||
    ($('#main').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) ||
    !$('#popover').hidden ||
    !$('#modalWrap').hidden ||
    $('#app').hidden;
  let tickT = null,
    dayPending = false;
  window.timeTick = () => {
    clearTimeout(tickT);
    const now = new Date(),
      day = ymd(now);
    if (day !== S.lastDay) {
      // the day changed: if you were looking at the old "today", follow it to the new one
      const [a, b] = viewRange(),
        old = parseD(S.lastDay);
      if (old >= startOfDay(a) && old <= startOfDay(b)) {
        S.cursor = startOfDay(now);
        S.mini = null;
      }
      S.lastDay = day;
      dayPending = true;
    }
    if (!busy()) {
      render();
      dayPending = false;
    } else if (dayPending && $('#modalWrap').hidden && $('#popover').hidden) {
      render();
      dayPending = false;
    }
    tickT = setTimeout(window.timeTick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 200); // next whole minute
  };
  tickT = setTimeout(window.timeTick, 60000 - (new Date().getSeconds() * 1000 + new Date().getMilliseconds()) + 200);
  for (const ev of ['focus', 'pageshow', 'online']) addEventListener(ev, () => window.timeTick());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) window.timeTick();
  });
  setInterval(checkLocalReminders, 20000);
  setTimeout(checkLocalReminders, 3000);
  syncInit();
  loginGate();
  if (IS_ADMIN) {
    S.mmentor = store.get('yes.viewAs.' + LS_KEY) || '';
    renderViewAs();
  }
  // refresh data when coming back to the tab (keeps devices in sync)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.user && $('#modalWrap').hidden) reload().catch(() => {});
  });
}
function closeSidebar() {
  $('#app').classList.remove('sb-open');
}
function jumpPicker() {
  const j = $('#jumpDate');
  j.value = ymd(S.cursor);
  try {
    j.showPicker();
  } catch {
    j.focus();
  }
}
