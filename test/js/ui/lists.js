/*
 * ui/lists.js
 * Sidebar lists: tasks, search, calendars.
 */
'use strict';

/* ======================================================================== tasks */
async function toggleTask(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return;
  await api('PUT', 'tasks/' + id, { done: !t.done });
  await reload();
  if (!t.done)
    toast(`Completed "${t.title}"`, {
      undo: async () => {
        await api('PUT', 'tasks/' + id, { done: false });
        reload();
      },
    });
}
async function addTask(text) {
  const q = parseQuick(text, true);
  await api('POST', 'tasks', { title: q.title, due: q.due, due_time: q.due_time, priority: q.priority });
  await reload();
}
function openTask(t) {
  if (!t) return;
  openModal(
    `<div class="m-head"><h2>Task</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <input class="title-in" id="t_title" value="${esc(t.title)}" autofocus>
    <div class="row"><label class="field"><span>Due date</span><input type="date" id="t_due" value="${t.due}"></label>
      <label class="field"><span>Time</span><input type="time" id="t_time" value="${t.due_time}"></label>
      <label class="field"><span>Priority</span><select id="t_pr">${['None', 'Low !', 'Medium !!', 'High !!!'].map((p, i) => `<option value="${i}" ${t.priority === i ? 'selected' : ''}>${p}</option>`).join('')}</select></label></div>
    <label class="row" style="gap:8px"><input type="checkbox" id="t_done" ${t.done ? 'checked' : ''}> Completed${t.done_at ? ` <span class="muted sm">(${fmtDateShort(parseD(t.done_at))})</span>` : ''}</label>
    <label class="field"><span>Notes</span><textarea id="t_notes">${esc(t.notes)}</textarea></label>
  </div>
  <div class="m-foot"><button class="btn danger left" data-del>Delete</button><button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#modal [data-save]').onclick = async () => {
    await api('PUT', 'tasks/' + t.id, {
      title: $('#t_title').value,
      due: $('#t_due').value,
      due_time: $('#t_time').value,
      priority: +$('#t_pr').value,
      done: $('#t_done').checked,
      notes: $('#t_notes').value,
    });
    closeModal();
    reload();
  };
  $('#modal [data-del]').onclick = async () => {
    const copy = clone(t);
    await api('DELETE', 'tasks/' + t.id);
    closeModal();
    await reload();
    toast('Task deleted', {
      undo: async () => {
        await api('POST', 'tasks', copy);
        reload();
      },
    });
  };
}

/* ======================================================================== search */
function runSearch(q) {
  const box = $('#searchResults');
  q = q.trim().toLowerCase();
  if (!q) {
    box.hidden = true;
    return;
  }
  const now = new Date();
  const evs = S.events
    .filter((e) => (e.title + ' ' + e.location + ' ' + e.description).toLowerCase().includes(q))
    .map((e) => {
      const o = nextOccurrence(e, now, 5) || occurrences(e, parseD(e.start), parseD(e.end))[0];
      return { e, o };
    })
    .filter((x) => x.o)
    .sort((a, b) => Math.abs(a.o.start - now) - Math.abs(b.o.start - now))
    .slice(0, 25);
  const tasks = S.tasks.filter((t) => (t.title + ' ' + t.notes).toLowerCase().includes(q)).slice(0, 10);
  if (!evs.length && !tasks.length) {
    box.innerHTML = '<div class="muted" style="padding:10px">No matches</div>';
    box.hidden = false;
    return;
  }
  box.innerHTML =
    evs
      .map(({ e, o }, i) => {
        S.occ.set(o.key, o);
        return `<div class="sr-item ${i === 0 ? 'sel' : ''}" data-sr="${esc(o.key)}"><span class="dot" style="--c:${evColor(e)}"></span><div><b>${esc(e.title)}</b><span class="muted sm">${fmtDateShort(o.start)}${o.start.getFullYear() !== now.getFullYear() ? ' ' + o.start.getFullYear() : ''}${o.allDay ? '' : ' · ' + fmtTime(o.start)}${e.rrule ? ' · ↻' : ''}${e.location ? ' · ' + esc(e.location) : ''}</span></div></div>`;
      })
      .join('') +
    tasks
      .map(
        (t) =>
          `<div class="sr-item" data-srtask="${t.id}"><span>${t.done ? '☑' : '☐'}</span><div><b>${esc(t.title)}</b><span class="muted sm">Task${t.due ? ' · due ' + fmtDateShort(parseD(t.due)) : ''}</span></div></div>`,
      )
      .join('');
  box.hidden = false;
}
function openSearchResult(el) {
  $('#searchResults').hidden = true;
  $('#searchInput').blur();
  if (el.dataset.srtask) return openTask(S.tasks.find((t) => t.id === +el.dataset.srtask));
  gotoOcc(S.occ.get(el.dataset.sr));
}
function gotoOcc(o) {
  if (!o) return;
  S.cursor = startOfDay(o.start);
  if (S.view === 'year' || S.view === 'agenda') S.view = 'week';
  render();
  const key = o.key;
  setTimeout(() => {
    const el = $(`#main [data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center' });
      showPopover(S.occ.get(key), el);
    }
  }, 30);
}

/* ======================================================================== calendars */
function openCalendar(cal) {
  const isNew = !cal;
  let color = cal?.color || COLORS[(S.calendars.length * 3) % COLORS.length];
  openModal(
    `<div class="m-head"><h2>${isNew ? 'New calendar' : 'Calendar settings'}</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <label class="field"><span>Name</span><input id="c_name" value="${esc(cal?.name || '')}" placeholder="e.g. Gym, Classes, IYT" autofocus></label>
    <div class="field"><span>Color</span><div class="swatches" id="c_cols"></div><div class="row" style="margin-top:4px"><span class="muted sm">Custom</span><input type="color" id="c_custom" value="${color}"></div></div>
    ${cal ? '<div class="row"><button class="btn" data-only>Show only this calendar</button><button class="btn" data-exp>Export .ics</button></div>' : ''}
  </div>
  <div class="m-foot">${cal ? '<button class="btn danger left" data-del>Delete calendar</button>' : ''}<button class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div>`,
    'sm',
  );
  const draw = () => {
    $('#c_cols').innerHTML = COLORS.map(
      (c) =>
        `<div class="swatch ${c === color ? 'on' : ''}" style="--c:${c}" data-col="${c}">${c === color ? '✓' : ''}</div>`,
    ).join('');
  };
  draw();
  $('#c_cols').onclick = (e) => {
    const s = e.target.closest('[data-col]');
    if (s) {
      color = s.dataset.col;
      $('#c_custom').value = color;
      draw();
    }
  };
  $('#c_custom').oninput = (e) => {
    color = e.target.value;
    draw();
  };
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#modal [data-copy]')?.addEventListener('click', (e) => copyText(e.target.dataset.copy));
  $('#modal [data-exp]')?.addEventListener('click', () =>
    downloadText(
      `${cal.name.replace(/[^\w-]+/g, '-')}.ics`,
      buildICS(
        cal.name,
        DB.events.filter((e) => e.calendar_id === cal.id),
      ),
      'text/calendar',
    ),
  );
  $('#modal [data-only]')?.addEventListener('click', async () => {
    closeModal();
    await Promise.all(S.calendars.map((c) => api('PUT', 'calendars/' + c.id, { visible: c.id === cal.id })));
    reload();
  });
  $('#modal [data-save]').onclick = async () => {
    const body = { name: $('#c_name').value, color };
    try {
      if (isNew) await api('POST', 'calendars', body);
      else await api('PUT', 'calendars/' + cal.id, body);
      closeModal();
      reload();
    } catch (e) {
      toast(e.message);
    }
  };
  $('#modal [data-del]')?.addEventListener('click', async () => {
    const n = S.events.filter((e) => e.calendar_id === cal.id).length;
    if (
      !(await confirmBox(
        `Delete "${cal.name}"?`,
        `This permanently deletes the calendar and its <b>${n}</b> event${n === 1 ? '' : 's'}. This can't be undone.`,
      ))
    )
      return;
    try {
      await api('DELETE', 'calendars/' + cal.id);
      reload();
      toast('Calendar deleted');
    } catch (e) {
      toast(e.message);
    }
  });
}
