/*
 * core/helpers.js
 * Modal, toast and other small UI helpers.
 */
'use strict';

/* ======================================================================== misc helpers */
function toast(msg, { undo = null, duration = 6000 } = {}) {
  step('message', typeof msg === 'string' ? msg.replace(/<[^>]*>/g, '') : '');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo)
    el.querySelector('button').onclick = () => {
      el.remove();
      undo();
    };
  $('#toasts').appendChild(el);
  while ($('#toasts').children.length > 2) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), duration);
}
function copyText(t) {
  (navigator.clipboard?.writeText(t) || Promise.reject())
    .then(() => toast('Copied'))
    .catch(() => {
      prompt('Copy this link:', t);
    });
}
function downloadText(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function singleICS(o) {
  const ev = o.ev,
    f = (d) => (o.allDay ? ';VALUE=DATE:' + ymd(d).replace(/-/g, '') : ':' + ymdhm(d).replace(/[-:]/g, '') + '00');
  const e = (s) => (s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OUR Calendar//EN',
    'BEGIN:VEVENT',
    `UID:orbit-${ev.id}-${o.date}@orbit-calendar`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    'DTSTART' + f(o.start),
    'DTEND' + f(o.end),
    'SUMMARY:' + e(ev.title),
    ev.location ? 'LOCATION:' + e(ev.location) : '',
    ev.description ? 'DESCRIPTION:' + e(ev.description) : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}

/* local reminders (while a tab is open) */
function checkLocalReminders() {
  if (!S.user) return;
  const now = new Date();
  let fired = {};
  try {
    fired = JSON.parse(store.get('orbit.fired') || '{}');
  } catch {
    /* ignore */
  }
  for (const ev of S.events) {
    if (!ev.reminders?.length || !calById(ev.calendar_id)?.visible) continue;
    const span = Math.ceil(Math.max(...ev.reminders) / 1440) + 1;
    for (const o of occurrences(ev, addDays(startOfDay(now), -1), addDays(startOfDay(now), span))) {
      const st = o.allDay ? new Date(o.start.getFullYear(), o.start.getMonth(), o.start.getDate(), 9) : o.start;
      for (const m of ev.reminders) {
        const fire = addMin(st, -m),
          k = o.key + '|' + m;
        if (fire <= now && now - fire < 5 * 60000 && !fired[k]) {
          fired[k] = Date.now();
          const body =
            (o.allDay ? 'All day' : `${fmtTime(o.start)} – ${fmtTime(o.end)}`) +
            (ev.location ? ` · ${ev.location}` : '');
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              const n = new Notification(ev.title, { body, icon: 'assets/logo.png', tag: k });
              n.onclick = () => {
                focus();
                gotoOcc(o);
              };
            } catch {
              /* ignore */
            }
          }
          toast(`🔔 ${ev.title} ${m ? 'in ' + fmtRem(m) : 'is starting'}`, { duration: 15000 });
        }
      }
    }
  }
  for (const k of Object.keys(fired)) if (Date.now() - fired[k] > 3 * 864e5) delete fired[k];
  store.set('orbit.fired', JSON.stringify(fired));
}
