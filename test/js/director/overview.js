/*
 * director/overview.js
 * The director's Overview and the Director page.
 */
'use strict';

/* ---------- the director's Overview: progress for every school, the admins, and what they changed ---------- */
const OV = { tab: 'progress', school: '', who: '', what: '' };
async function openOverview(tab) {
  if (tab) OV.tab = tab;
  openModal(
    `<div class="m-head"><h2>Overview</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="seg it-tabs">${[
      ['progress', 'Progress'],
      ['admins', 'Admins'],
      ['goals', 'Goals'],
      ['schools', 'Schools'],
      ['activity', 'Activity'],
    ]
      .map(([k, l]) => `<button data-ovt="${k}" class="${OV.tab === k ? 'on' : ''}">${l}</button>`)
      .join('')}</div>
    <div class="m-body" id="ov_body"><p class="muted">Loading...</p></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $$('#modal [data-ovt]').forEach((b) => {
    b.onclick = () => {
      OV.tab = b.dataset.ovt;
      $$('#modal [data-ovt]').forEach((x) => x.classList.toggle('on', x === b));
      ovShow();
    };
  });
  ovShow();
}
// admins / activity / goals data. Shown right away from the last copy this computer saw, then refreshed in the background
const OV_KEY = () => 'yes.dirov.' + LS_KEY;
let OV_BG = null;
function ovFetch() {
  if (!OV_BG)
    OV_BG = syncCall({ action: 'dir-overview' })
      .then((j) => {
        OV.data = j;
        OV.at = Date.now();
        try {
          store.set(OV_KEY(), JSON.stringify(j));
        } catch {
          /* full */
        }
        return j;
      })
      .finally(() => {
        OV_BG = null;
      });
  return OV_BG;
}
async function ovData(fresh) {
  if (OV.data && !fresh && Date.now() - OV.at < 60000) return OV.data;
  if (!fresh && !OV.data && !OV.noStale) {
    let st = null;
    try {
      st = JSON.parse(store.get(OV_KEY()) || 'null');
    } catch {
      st = null;
    }
    if (st && st.ok) {
      OV.data = st;
      OV.at = Date.now() - 50000; // good for a few seconds while the fresh copy loads
      ovFetch()
        .then(() => {
          if ($('#ov_body') && ['activity', 'progress'].includes(OV.tab)) ovShow();
        })
        .catch(() => {});
      return st;
    }
  }
  OV.noStale = false;
  return ovFetch();
}
function ovShow() {
  const el = $('#ov_body');
  if (!el) return;
  if (!OV.data && !OV_BG) ovFetch().catch(() => {}); // warm it up so Admins / Activity open fast
  el.dataset.tab = OV.tab;
  ({ progress: ovProgress, admins: ovAdmins, goals: ovGoals, schools: ovSchools, activity: ovActivity })[OV.tab](el);
}
// per mentor, week by week: students who came in (each student once a day), against the goal
function ovMentorStats(n, weeks) {
  const st = Mall().students.filter((s) => s.mentor === n && s.active !== false),
    ids = new Set(st.map((s) => s.id));
  const calls = Mall().calls.filter((c) => ids.has(c.student_id)),
    came = calls.filter((c) => c.outcome === 'reached');
  const per = weeks.map((w) => {
    const a = ymd(w),
      b = ymd(addDays(w, 6));
    return new Set(
      came
        .filter((c) => {
          const d = c.at.slice(0, 10);
          return d >= a && d <= b;
        })
        .map((c) => c.student_id + '|' + c.at.slice(0, 10)),
    ).size;
  });
  const today = ymd(new Date()),
    d14 = ymd(addDays(new Date(), -14)),
    d21 = ymd(addDays(new Date(), -21));
  const lastCame = new Map();
  for (const c of came) {
    const d = c.at.slice(0, 10);
    if (d <= today && (!lastCame.has(c.student_id) || d > lastCame.get(c.student_id))) lastCame.set(c.student_id, d);
  }
  const seen14 = st.filter((s) => (lastCame.get(s.id) || '') >= d14).length,
    gone21 = st.filter((s) => (lastCame.get(s.id) || '') < d21).length;
  const g = teamGoal(n).weeklyGoal || 0,
    done = per.slice(0, -1),
    avg = done.length ? Math.round((done.reduce((a, b) => a + b, 0) / done.length) * 10) / 10 : 0;
  return {
    n,
    students: st.length,
    per,
    goal: g,
    avg,
    seen14,
    gone21,
    metWeeks: g ? done.filter((x) => x >= g).length : null,
    last:
      calls
        .map((c) => c.at)
        .sort()
        .pop() || '',
  };
}
function ovSpark(per, goal) {
  const max = Math.max(goal || 0, ...per, 1);
  return `<div class="ov-spark" title="${per.join(', ')}${goal ? ' · goal ' + goal : ''}">${per.map((v, i) => `<i style="height:${Math.max(2, Math.round((v / max) * 100))}%" class="${goal && v >= goal ? 'met' : ''}${i === per.length - 1 ? ' now' : ''}"></i>`).join('')}${goal ? `<b style="bottom:${Math.round((goal / max) * 100)}%"></b>` : ''}</div>`;
}
function ovProgress(el) {
  const thisWk = startOfWeek(new Date()),
    weeks = [];
  for (let i = 7; i >= 0; i--) weeks.push(addDays(thisWk, -7 * i));
  const sites = schoolSites(),
    pick = OV.school && sites.includes(OV.school) ? [OV.school] : sites.length ? sites : [''];
  const all = [];
  const block = (site) => {
    const names = teamNamesAll().filter(
      (n) => (!site || siteOf(n) === site) && Mall().students.some((s) => s.mentor === n && s.active !== false),
    );
    const rows = names.map((n) => ovMentorStats(n, weeks));
    all.push(...rows.map((r) => ({ ...r, site })));
    if (!rows.length)
      return `<div class="card ov-school"><h4>${esc(site ? schoolFull(site) : 'Team')}</h4><p class="muted">No students yet.</p></div>`;
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0),
      per = weeks.map((_, i) => rows.reduce((a, r) => a + r.per[i], 0)),
      goal = sum('goal');
    const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0),
      col = (p) => (p >= 70 ? 'var(--green)' : p >= 40 ? 'var(--peach)' : 'var(--red)');
    const now = per.at(-1),
      seen = pc(sum('seen14'), sum('students'));
    return `<div class="card ov-school"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><h4 style="margin:0">${esc(site ? schoolFull(site) : 'Team')}</h4>
      <div class="ov-kpis"><span><b>${sum('students')}</b> students</span><span><b>${now}</b>${goal ? ` / ${goal}` : ''} came in this week</span><span><b style="color:${col(seen)}">${seen}%</b> seen in 2 weeks</span><span><b style="color:${sum('gone21') ? 'var(--red)' : 'var(--green)'}">${sum('gone21')}</b> not in 3+ weeks</span></div></div>
      <div style="overflow-x:auto"><table class="team-tbl ov-tbl"><thead><tr><th>Mentor</th><th>Students</th><th>This week</th><th>Last 8 weeks</th><th title="Average of the last 7 full weeks">Weekly avg</th><th title="Full weeks at or over the goal, of the last 7">Goal met</th><th title="Students who came in during the last 14 days">Seen in 2 wks</th><th title="Students who haven't come in for 3+ weeks">Not in 3+ wks</th><th>Last pull-out</th></tr></thead><tbody>
      ${rows
        .map((r) => {
          const p = pc(r.seen14, r.students);
          return `<tr><td><button class="linkbtn" data-ovm="${esc(r.n)}">${esc(mentorLabel(r.n))}</button></td><td>${r.students}</td><td><b>${r.per.at(-1)}</b>${r.goal ? ` <span class="muted sm">/ ${r.goal}</span>` : ''}</td><td>${ovSpark(r.per, r.goal)}</td><td>${r.avg}</td><td>${r.metWeeks == null ? '<span class="muted">no goal</span>' : `${r.metWeeks}/7`}</td><td><b style="color:${col(p)}">${p}%</b> <span class="muted sm">(${r.seen14})</span></td><td>${r.gone21 ? `<b style="color:var(--red)">${r.gone21}</b>` : '<span style="color:var(--green)">0</span>'}</td><td>${r.last ? relDay(r.last) : '–'}</td></tr>`;
        })
        .join('')}
      <tr class="sb-tot"><td>All</td><td>${sum('students')}</td><td><b>${now}</b>${goal ? ` <span class="muted sm">/ ${goal}</span>` : ''}</td><td>${ovSpark(per, goal)}</td><td>${Math.round((per.slice(0, -1).reduce((a, b) => a + b, 0) / 7) * 10) / 10}</td><td></td><td>${seen}%</td><td>${sum('gone21')}</td><td></td></tr>
      </tbody></table></div></div>`;
  };
  el.innerHTML = `<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
      ${sites.length > 1 ? `<select id="ov_sch"><option value="">${sites.length > 2 ? 'All schools' : 'Both schools'}</option>${sites.map((x) => `<option value="${esc(x)}" ${OV.school === x ? 'selected' : ''}>${esc(schoolFull(x))}</option>`).join('')}</select>` : ''}
      <span class="muted sm" style="flex:1">${fmtDateShort(weeks[0])} – ${fmtDateShort(addDays(thisWk, 6))}. Green = goal met.</span>
      <button class="btn sm" id="ov_csv">Export CSV</button><button class="btn sm" id="ov_print">Print</button></div>
    ${pick.map(block).join('')}`;
  if ($('#ov_sch'))
    $('#ov_sch').onchange = (e) => {
      OV.school = e.target.value;
      ovProgress(el);
    };
  $$('#ov_body [data-ovm]').forEach((b) => {
    b.onclick = () => {
      closeModal();
      if (S.view !== 'mentor') setView('mentor');
      setViewAs(b.dataset.ovm);
    };
  });
  $('#ov_csv').onclick = () => {
    const head = [
      'School',
      'Mentor',
      'Students',
      ...weeks.map((w) => 'Week of ' + ymd(w)),
      'Weekly goal',
      'Weekly avg',
      'Goal met (of 7)',
      'Seen in 2 weeks',
      'Not in 3+ weeks',
    ];
    const rows = all.map((r) => [
      r.site ? schoolFull(r.site) : '',
      mentorLabel(r.n),
      r.students,
      ...r.per,
      r.goal || '',
      r.avg,
      r.metWeeks ?? '',
      r.seen14,
      r.gone21,
    ]);
    downloadText(
      `progress-${ymd(new Date())}.csv`,
      [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'),
      'text/csv',
    );
  };
  $('#ov_print').onclick = () => ovPrint(el);
}
function ovPrint(el) {
  const w = window.open('', '_blank');
  if (!w) return toast('Allow pop-ups to print');
  w.document.write(
    `<!doctype html><title>Progress ${ymd(new Date())}</title><style>body{font:13px system-ui,sans-serif;margin:24px;color:#222}h4{margin:14px 0 6px}table{border-collapse:collapse;width:100%;margin-bottom:10px}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}.ov-kpis span{margin-right:14px}.ov-spark{display:inline-flex;align-items:flex-end;gap:2px;height:22px;width:90px;position:relative}.ov-spark i{flex:1;background:#999}.ov-spark i.met{background:#3a8f3a}.ov-spark b{position:absolute;left:0;right:0;border-top:1px dashed #c33}button{border:0;background:none;padding:0;font:inherit}select,.btn,.muted.sm{display:none}</style><h2>OUR Calendar · Progress · ${esc(fmtDateShort(new Date()))}</h2>${el.innerHTML}`,
  );
  w.document.close();
  setTimeout(() => w.print(), 300);
}
async function ovAdmins(el) {
  el.innerHTML = '<p class="muted">Loading...</p>';
  let d;
  try {
    d = await ovData();
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || el.dataset.tab !== 'admins') return; // closed or moved to another tab while loading
  const wk = ymd(addDays(new Date(), -7)),
    thisWk = ymd(startOfWeek(new Date()));
  const roleTxt = { main: 'Main admin', admin: 'Admin', director: 'Director' };
  const PL = { sessions: 'pull-outs', send: 'Send to team', notes: 'notes', logins: 'logins', own: 'own students' };
  const SCH = Object.keys(d.schools || {}).sort(),
    schName = (k) => (d.schools[k] || k).replace(/ High School$/, '');
  const m = d.msg,
    others = d.admins.filter((a) => a.role !== 'director');
  el.innerHTML = `<div class="card ov-msg"><b>Message to the admins</b>
      ${m ? `<div class="ov-cur"><div>${esc(m.text)}</div><div class="muted sm">Posted ${esc(m.at)} by ${esc(m.from)} · to ${m.to === 'all' ? 'every admin' : esc(m.to.join(', '))}</div></div>` : '<div class="muted sm">No message up.</div>'}
      <textarea id="ov_mt" rows="2" placeholder="Ex: Please have everyone's grade check-ins in by Friday." maxlength="600"></textarea>
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="muted sm">To:</span>${others.map((a) => `<label class="sm"><input type="checkbox" data-mto="${esc(a.name)}" checked> ${esc(a.name)}</label>`).join('')}
        <span style="flex:1"></span><button class="btn primary sm" id="ov_mpost">Post message</button>${m ? '<button class="btn sm" id="ov_mclear">Take it down</button>' : ''}</div></div>
    
    <div class="ov-admins">${d.admins
      .map((a) => {
        const mine = d.activity.filter((x) => x.who === a.name),
          recent = mine.filter((x) => x.at.slice(0, 10) >= wk),
          by = {};
        recent.forEach((x) => {
          by[x.what] = (by[x.what] || 0) + 1;
        });
        const listName = a.role === 'main' ? 'Admin' : a.name,
          isMe = sameName(listName, adminName()),
          self = sameName(a.name, syncCfg().adminWho);
        const st = Mall().students.filter((s) => sameName(s.src || s.mentor, listName) && s.active !== false),
          ids = new Set(st.map((s) => s.id));
        const cameWk = new Set(
          Mall()
            .calls.filter((c) => ids.has(c.student_id) && c.outcome === 'reached' && c.at.slice(0, 10) >= thisWk)
            .map((c) => c.student_id + c.at.slice(0, 10)),
        ).size;
        const sc = a.schools || [];
        return `<div class="card ov-admin" data-ova="${esc(a.name)}"><div class="row" style="justify-content:space-between;gap:8px"><div><b>${esc(a.name)}</b> <span class="chip">${roleTxt[a.role] || 'Admin'}</span></div><span class="muted sm">${a.last ? 'last used ' + esc(a.last) : 'not seen yet'}${a.computers ? ` · ${a.computers} computer${a.computers === 1 ? '' : 's'}` : ''}</span></div>
        ${a.role === 'director' ? '<div class="muted sm">Sees every school.</div>' : `<div class="ov-ctl"><span class="muted sm">Schools:</span>${SCH.map((k) => `<label><input type="checkbox" data-osch="${esc(k)}" ${sc.includes(k) ? 'checked' : ''}> ${esc(schName(k))}</label>`).join('')}<span class="muted sm">${sc.length ? '' : '(none ticked = every school)'}</span></div>`}
        ${a.perms == null ? '<div class="muted sm">Can: everything (uses the admin code)</div>' : a.role === 'director' ? `<div class="muted sm">Can: ${a.perms.length ? esc(a.perms.map((p) => PL[p] || p).join(', ')) : 'look only'}</div>` : `<div class="ov-ctl"><span class="muted sm">Can:</span>${(d.permList || []).map(([k, l]) => `<label title="${esc(l)}"><input type="checkbox" data-operm="${k}" ${a.perms.includes(k) ? 'checked' : ''}> ${esc(PL[k] || k)}</label>`).join('')}</div>`}
        ${a.role === 'director' ? '' : `<div class="row" style="gap:6px"><button class="btn sm primary" data-oasave>Save</button>${self ? '' : '<button class="btn sm" data-oaout>Sign out</button>'}</div>`}
        <div class="ov-acts">${
          Object.keys(by).length
            ? Object.entries(by)
                .map(([k, v]) => `<span><b>${v}</b> ${esc(k)}</span>`)
                .join('')
            : '<span class="muted">Nothing changed in the last 7 days</span>'
        }</div>
        ${st.length ? `<div class="row" style="gap:8px;flex-wrap:wrap"><span>${st.length} own student${st.length === 1 ? '' : 's'} · ${cameWk} came in this week</span><button class="btn sm" data-ovsee="${esc(isMe ? '__me__' : listName)}">See their students</button></div>` : ''}
        ${
          mine.length
            ? `<div class="ov-recent">${mine
                .slice(0, 3)
                .map((x) => `<div><span class="muted sm">${esc(x.at)}</span> ${esc(x.what)}: ${esc(x.detail)}</div>`)
                .join('')}</div>`
            : ''
        }
        <button class="linkbtn sm" data-ovwho="${esc(a.name)}">All of ${esc(a.name.split(' ')[0])}'s activity →</button></div>`;
      })
      .join('')}</div>`;
  const redo = () => {
    ((OV.data = null), (OV.noStale = true));
    ovAdmins(el);
  };
  const call = async (body, msg) => {
    try {
      await syncCall(body);
      toast(msg);
      redo();
    } catch (e) {
      toast(e.message);
    }
  };
  $('#ov_mpost').onclick = () => {
    const text = $('#ov_mt').value.trim();
    if (!text) return toast('Type the message');
    const to = $$('#ov_body [data-mto]:checked').map((x) => x.dataset.mto);
    if (!to.length) return toast('Pick who gets it');
    call(
      { action: 'dir-msg-set', text, to: to.length === others.length ? 'all' : to },
      'Posted. Admins see it within about 30 seconds.',
    );
  };
  if ($('#ov_mclear')) $('#ov_mclear').onclick = () => call({ action: 'dir-msg-set', text: '' }, 'Message taken down.');
  $$('#ov_body [data-ova]').forEach((card) => {
    const n = card.dataset.ova,
      sv = card.querySelector('[data-oasave]'),
      out = card.querySelector('[data-oaout]');
    if (sv)
      sv.onclick = () => {
        const body = {
          action: 'dir-admin-set',
          name: n,
          schools: [...card.querySelectorAll('[data-osch]:checked')].map((x) => x.dataset.osch),
        };
        const pb = card.querySelectorAll('[data-operm]');
        if (pb.length) body.perms = [...pb].filter((x) => x.checked).map((x) => x.dataset.operm);
        call(body, `Saved. ${n.split(' ')[0]}'s calendar updates within about 30 seconds.`);
      };
    if (out)
      out.onclick = () => {
        if (confirm(`Sign ${n} out on every computer? They sign in again with their code.`))
          call({ action: 'dir-admin-out', name: n }, `${n} is signed out.`);
      };
  });
  $$('#ov_body [data-ovsee]').forEach((b) => {
    b.onclick = () => {
      closeModal();
      if (S.view !== 'mentor') setView('mentor');
      setViewAs(b.dataset.ovsee);
    };
  });
  $$('#ov_body [data-ovwho]').forEach((b) => {
    b.onclick = () => {
      OV.who = b.dataset.ovwho;
      OV.what = '';
      openOverview('activity');
    };
  });
}
async function ovGoals(el) {
  el.innerHTML = '<p class="muted">Loading...</p>';
  let d;
  try {
    d = await ovData();
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || el.dataset.tab !== 'goals') return; // closed or moved to another tab while loading
  const names = [
    ...new Set([
      ...(d.mentors || []).map((m) => m.name),
      ...teamNamesAll().filter((n) => Mall().students.some((s) => s.mentor === n)),
    ]),
  ]
    .filter((n) => !sameName(n, 'Admin'))
    .sort();
  const site = (n) => (d.mentors || []).find((m) => sameName(m.name, n))?.site || siteOf(n) || '';
  const SCH = [...new Set(names.map(site))].sort(),
    g = d.goals || {};
  const cur = (n) => {
    const k = Object.keys(g).find((x) => sameName(x, n));
    return k
      ? g[k]
      : TEAM_GOALS[n.toLowerCase().split(/\s+/)[0]]
        ? {
            d: TEAM_GOALS[n.toLowerCase().split(/\s+/)[0]].dailyGoal,
            w: TEAM_GOALS[n.toLowerCase().split(/\s+/)[0]].weeklyGoal,
          }
        : null;
  };
  el.innerHTML = `<p class="muted sm" style="margin-top:0">Students who come in, once a day each. Blank = no goal.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"><span class="muted sm">Everyone:</span><input type="number" min="0" id="ovg_d" placeholder="daily" style="width:80px"><input type="number" min="0" id="ovg_w" placeholder="weekly" style="width:90px"><button class="btn sm" id="ovg_all">Fill in for all</button><button class="linkbtn sm" id="ovg_5">Weekly = 5 × daily</button></div>
    ${SCH.map(
      (
        sc,
      ) => `<div class="card"><h4 style="margin:0 0 6px">${esc(sc ? schoolFull(sc) : 'Other')}</h4><table class="team-tbl"><thead><tr><th>Mentor</th><th>Daily goal</th><th>Weekly goal</th></tr></thead><tbody>
      ${names
        .filter((n) => site(n) === sc)
        .map((n) => {
          const c = cur(n);
          return `<tr data-ovg="${esc(n)}"><td>${esc(n)}</td><td><input type="number" min="0" max="999" data-gd value="${c && c.d ? c.d : ''}" style="width:80px"></td><td><input type="number" min="0" max="9999" data-gw value="${c && c.w ? c.w : ''}" style="width:90px"></td></tr>`;
        })
        .join('')}</tbody></table></div>`,
    ).join('')}
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn primary" id="ovg_save">Save goals</button><span class="muted sm"></span></div>`;
  $('#ovg_all').onclick = () => {
    $$('#ov_body [data-ovg]').forEach((tr) => {
      if ($('#ovg_d').value !== '') tr.querySelector('[data-gd]').value = $('#ovg_d').value;
      if ($('#ovg_w').value !== '') tr.querySelector('[data-gw]').value = $('#ovg_w').value;
    });
  };
  $('#ovg_5').onclick = () => {
    $$('#ov_body [data-ovg]').forEach((tr) => {
      const v = +tr.querySelector('[data-gd]').value;
      if (v) tr.querySelector('[data-gw]').value = v * 5;
    });
  };
  $('#ovg_save').onclick = async () => {
    const goals = {};
    $$('#ov_body [data-ovg]').forEach((tr) => {
      const dd = +tr.querySelector('[data-gd]').value || 0,
        ww = +tr.querySelector('[data-gw]').value || 0;
      if (dd || ww) goals[tr.dataset.ovg] = { d: dd, w: ww };
    });
    try {
      const j = await syncCall({ action: 'dir-goals-set', goals });
      setGoals(j.goals);
      ((OV.data = null), (OV.noStale = true));
      toast('Goals saved.');
      render();
      ovGoals(el);
    } catch (e) {
      toast(e.message);
    }
  };
}
/* a message the director posted: a bar at the top of the admin's calendar until they press Got it */
function renderDirMsg() {
  let bar = $('#dirMsgBar');
  const m = typeof SY !== 'undefined' && SY.dirMsg;
  const seen = store.get('yes.dirMsgSeen.' + LS_KEY);
  if (!m || seen === m.id || window.YES_ADMIN?.it) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'dirMsgBar';
    document.body.prepend(bar);
  }
  bar.innerHTML = `<span><b>${esc(m.from)}:</b> ${esc(m.text)}</span><button class="btn sm" id="dirMsgOk">Got it</button>`;
  $('#dirMsgOk').onclick = () => {
    store.set('yes.dirMsgSeen.' + LS_KEY, m.id);
    bar.remove();
  };
}
async function ovActivity(el) {
  el.innerHTML = '<p class="muted">Loading...</p>';
  let d;
  try {
    d = await ovData();
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || el.dataset.tab !== 'activity') return; // closed or moved to another tab while loading
  const whos = [...new Set(d.activity.map((x) => x.who))].sort(),
    whats = [...new Set(d.activity.map((x) => x.what))].sort();
  const list = d.activity.filter((x) => (!OV.who || x.who === OV.who) && (!OV.what || x.what === OV.what));
  el.innerHTML = `<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
      <select id="ov_who"><option value="">Everyone</option>${whos.map((x) => `<option ${OV.who === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <select id="ov_what"><option value="">Every kind</option>${whats.map((x) => `<option ${OV.what === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <span class="muted sm" style="flex:1">Latest ${list.length} of ${d.activity.length}.</span>
      <button class="btn sm" id="ov_ref">Refresh</button><button class="btn sm" id="ov_acsv">Export CSV</button></div>
    ${
      list.length
        ? `<div style="overflow-x:auto"><table class="team-tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>${list
            .slice(0, 400)
            .map(
              (x) =>
                `<tr><td class="muted" style="white-space:nowrap">${esc(x.at)}</td><td>${esc(x.who)}</td><td>${esc(x.what)}</td><td>${esc(x.detail)}</td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="muted">Nothing yet. Changes admins make from now on show up here.</p>'
    }`;
  $('#ov_who').onchange = (e) => {
    OV.who = e.target.value;
    ovActivity(el);
  };
  $('#ov_what').onchange = (e) => {
    OV.what = e.target.value;
    ovActivity(el);
  };
  $('#ov_ref').onclick = async () => {
    ((OV.data = null), (OV.noStale = true));
    ovActivity(el);
  };
  $('#ov_acsv').onclick = () =>
    downloadText(
      `admin-activity-${ymd(new Date())}.csv`,
      [['When', 'Who', 'What', 'Details'], ...list.map((x) => [x.at, x.who, x.what, x.detail])]
        .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n'),
      'text/csv',
    );
}

/* Overview → Schools: the director and IT add, rename or remove schools.
   A mentor belongs to a school through their planner Sheet tab name: "Name - School". */
async function ovSchools(el, note = '') {
  if (!note) el.innerHTML = '<p class="muted">Loading...</p>';
  let r;
  try {
    r = await syncCall({ action: 'school-list' });
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || el.dataset.tab !== 'schools') return; // closed or moved to another tab while loading
  const S0 = r.schools || {},
    keys = Object.keys(S0).sort(),
    ment = r.mentors || {};
  el.innerHTML = `${note}<p class="muted sm" style="margin-top:0">Planner tabs are named like <b>Angel - Johansen</b>.</p>
    <table class="team-tbl"><thead><tr><th>Short name</th><th>Full name</th><th>Mentors (from the planner Sheet)</th><th></th></tr></thead><tbody>
    ${keys
      .map(
        (
          k,
        ) => `<tr data-sch="${esc(k)}"><td><b>${esc(k)}</b></td><td><input value="${esc(S0[k])}" data-full style="min-width:200px;width:100%"></td><td>${(ment[k] || []).length ? esc(ment[k].join(', ')) : '<span class="muted">none yet</span>'}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-sa="save">Save name</button> <button class="btn sm danger" data-sa="del">Remove</button></td></tr>`,
      )
      .join('')}</tbody></table>
    ${(r.found || []).length ? `<h4>Found in the planner Sheet, not added yet</h4><div class="an-list">${r.found.map((f) => `<div class="an-item"><span><b>${esc(f.site)}</b> · ${esc(f.mentors.join(', '))}</span><button class="btn sm primary" data-add="${esc(f.site)}">Add ${esc(f.site)}</button></div>`).join('')}</div>` : ''}
    <h4>Add a school</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input id="sc_site" placeholder="Short name (ex: Enochs)" style="width:180px"><input id="sc_full" placeholder="Full name (ex: Enochs High School)" style="flex:1;min-width:220px"><button class="btn primary" id="sc_add">Add school</button></div>
    <div class="muted sm" style="margin-top:6px">Mentors show up once their tab is named "Name - School".${r.error ? ` <span style="color:var(--red)">${esc(r.error)}</span>` : ''}</div>`;
  const save = async (site, full, remove, msg) => {
    try {
      const j = await syncCall({ action: 'school-save', site, full, remove });
      if (j.error) throw new Error(j.error);
      ((OV.data = null), (OV.noStale = true));
      if (typeof syncNow === 'function') syncNow(true);
      ovSchools(el, `<p style="color:var(--green);margin-top:0">${esc(msg)}</p>`);
    } catch (e) {
      toast(e.message);
    }
  };
  $$('#ov_body [data-sch]').forEach((tr) => {
    const k = tr.dataset.sch;
    tr.querySelector('[data-sa=save]').onclick = () =>
      save(k, tr.querySelector('[data-full]').value.trim(), false, `Saved ${k}.`);
    tr.querySelector('[data-sa=del]').onclick = () => {
      if (
        confirm(
          `Remove ${k}? Its mentors stop showing under a school (their data stays). You can add it back any time.`,
        )
      )
        save(k, '', true, `Removed ${k}.`);
    };
  });
  $$('#ov_body [data-add]').forEach((b) => {
    b.onclick = () => save(b.dataset.add, guessFull(b.dataset.add), false, `Added ${b.dataset.add}.`);
  });
  $('#sc_add').onclick = () => {
    const site = $('#sc_site').value.trim();
    if (!site) return toast('Type the short name');
    save(site, $('#sc_full').value.trim() || guessFull(site), false, `Added ${site}.`);
  };
}

/* ---------- the Director page: the Overview as a full page (the "Director" tab), with the whole admin view around it ---------- */
function renderDirector() {
  if (!dirPage()) {
    S.view = 'mentor';
    return renderMentor();
  }
  const tabs = [
    ['progress', 'Progress'],
    ['admins', 'Admins'],
    ['goals', 'Goals'],
    ['schools', 'Schools'],
    ['activity', 'Activity'],
  ];
  const who = window.YES_ADMIN?.it ? 'IT (seeing it as the director)' : syncCfg().adminWho || 'Director';
  const st = Mall().students.filter((s) => s.active !== false),
    ws = ymd(startOfWeek(new Date())),
    d14 = ymd(addDays(new Date(), -14));
  const came = Mall().calls.filter((c) => c.outcome === 'reached'),
    wk = new Set(came.filter((c) => c.at.slice(0, 10) >= ws).map((c) => c.student_id + c.at.slice(0, 10))).size;
  const seen = new Set(came.filter((c) => c.at.slice(0, 10) >= d14).map((c) => c.student_id)),
    seenN = st.filter((s) => seen.has(s.id)).length;
  const goal = teamGoal('').weeklyGoal,
    mentors = teamNamesAll().filter((n) => st.some((s) => s.mentor === n)).length;
  $('#main').innerHTML = `<div class="dir-page">
    <div class="row dir-head"><div><h2 style="margin:0">Director dashboard</h2><div class="muted sm">${esc(who)} · every school</div></div>
      <div class="dir-kpis"><div><b>${schoolSites().length}</b><span>schools</span></div><div><b>${mentors}</b><span>mentors</span></div><div><b>${st.length}</b><span>students</span></div><div><b>${wk}${goal ? `<small> / ${goal}</small>` : ''}</b><span>came in this week</span></div><div><b>${st.length ? Math.round((seenN / st.length) * 100) : 0}%</b><span>seen in 2 weeks</span></div></div></div>
    <div class="seg it-tabs dir-tabs">${tabs.map(([k, l]) => `<button data-ovt="${k}" class="${OV.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="ov_body" class="card"></div></div>`;
  $$('#main [data-ovt]').forEach((b) => {
    b.onclick = () => {
      OV.tab = b.dataset.ovt;
      $$('#main [data-ovt]').forEach((x) => x.classList.toggle('on', x === b));
      ovShow();
    };
  });
  ovShow();
}

renderMentor = inFrame(renderMentor);
openCoverage = inFrame(openCoverage);
if (typeof openReport === 'function') openReport = inFrame(openReport);
