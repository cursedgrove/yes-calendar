/*
 * it/it-tools.js
 * IT tools: every tab (Status, Mentors, Admin, Problems, Updates, ...).
 */
'use strict';

/* ---------- IT tools: tabs ---------- */
const IT = { tab: 'status', health: null, ms: 0 };
const IT_TABS = [
  ['status', 'Status'],
  ['mentors', 'Mentors'],
  ['admin', 'Admin'],
  ['problems', 'Problems'],
  ['check', 'Data check'],
  ['names', 'Names'],
  ['compare', 'Compare'],
  ['accounts', 'Accounts'],
  ['security', 'Security'],
  ['maint', 'Maintenance'],
  ...(window.YES_ADMIN?.it ? [['updates', 'Updates']] : []),
];
const itAgo = (iso) => {
  if (!iso) return 'never';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (isNaN(d)) return String(iso);
  const m = Math.round((Date.now() - d) / 60000);
  return m < 1
    ? 'just now'
    : m < 60
      ? `${m} min ago`
      : m < 1440
        ? `${Math.round(m / 60)} h ago`
        : `${Math.round(m / 1440)} days ago`;
};
const itCall = (body) => syncCall(body);
async function openIT(tab, quick) {
  // quick: show what we have right away (IT tools button, switching tabs)
  if (!syncOn()) return toast('Sign in with the I.T. code first.');
  if (tab) IT.tab = tab;
  openModal(
    `<div class="m-head"><h2>I.T. tools</h2><button class="iconbtn" data-x>✕</button></div>
    <div class="seg it-tabs">${IT_TABS.map(([k, l]) => `<button data-itab="${k}" class="${IT.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="m-body" id="it_body"><p class="muted">Checking...</p></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $$('#modal [data-itab]').forEach((b) => {
    b.onclick = () => {
      IT.tab = b.dataset.itab;
      $$('#modal [data-itab]').forEach((x) => x.classList.toggle('on', x === b));
      itShow();
    };
  });
  const t0 = performance.now(),
    had = quick && IT.health;
  if (had) itShow();
  const ping = (async () => {
    try {
      const t = performance.now();
      await itCall({ action: 'ping' });
      return Math.round(performance.now() - t);
    } catch (e) {
      return null;
    }
  })();
  try {
    IT.health = await itCall({ action: 'it-health', fresh: !quick });
  } catch (e) {
    try {
      IT.health = await itCall({ action: 'it-status' });
      IT.health.old = true;
    } catch (e2) {
      // script older than v14
      if (had) return toast("Couldn't refresh: " + e2.message);
      $('#it_body').innerHTML = `<p style="color:var(--red)">Couldn't reach the team Sheet: ${esc(e2.message)}</p>`;
      return;
    }
  }
  IT.ms = Math.round(performance.now() - t0);
  IT.ping = await ping;
  if (!had || ['status', 'mentors'].includes(IT.tab)) itShow(); // don't redraw a tab someone may be typing in
}
/* ---------- IT tools → Updates: push a waiting update live from here (GitHub) ----------
   Claude puts the next real-page update on the "pending-update" branch and pushes it later on a schedule.
   Pushing it here first wins: the branch is merged into main and removed, so the scheduled push finds nothing left to do. */
const GH_REPO = 'cursedgrove/yes-calendar',
  GH_BRANCH = 'pending-update',
  GH_TOK = 'yes.ghToken';
const ghTok = () => store.get(GH_TOK) || '';
let GH_TOK_BAD = false;
async function gh(path, method = 'GET', body, noTok) {
  const tok = noTok ? '' : ghTok();
  const r = await fetch(`https://api.github.com/repos/${GH_REPO}${path}`, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(tok ? { Authorization: 'Bearer ' + tok } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404 && method === 'GET') return null;
  if (r.status === 401 && tok) {
    GH_TOK_BAD = true;
    if (method === 'GET') return gh(path, method, body, true);
  } // saved token is dead: still read, but say so
  else if (r.ok && tok) GH_TOK_BAD = false;
  if (!r.ok) {
    let m = '';
    try {
      m = (await r.json()).message || '';
    } catch {
      /* no body */
    }
    throw new Error(
      r.status === 401
        ? 'GitHub turned down the token (expired or typed wrong?)'
        : r.status === 403 || (r.status === 404 && method !== 'GET')
          ? "The token isn't allowed to change this repo. Give it Contents: Read and write on yes-calendar."
          : `GitHub said ${r.status}${m ? ': ' + m : ''}`,
    );
  }
  return r.status === 204 ? {} : r.json();
}
async function itUpdatesTab(el) {
  el.innerHTML = '<p class="muted">Checking GitHub...</p>';
  let br, cmp;
  try {
    br = await gh('/branches/' + GH_BRANCH);
    if (br) cmp = await gh(`/compare/main...${GH_BRANCH}`);
  } catch (e) {
    if (el.dataset.tab === 'updates')
      el.innerHTML = `<p style="color:var(--red)">Couldn't reach GitHub: ${esc(e.message)}</p>`;
    return;
  }
  if (el.dataset.tab !== 'updates') return;
  const msg = br ? br.commit.commit.message : '',
    title = msg.split('\n')[0],
    when = (msg.match(/^Goes live by: (.+)$/m) || [])[1];
  const whenTxt =
    when && !isNaN(new Date(when))
      ? new Date(when).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      : '';
  const files = (cmp?.files || []).map((f) => f.filename);
  const tok = ghTok();
  el.innerHTML = `${
    br
      ? `<div class="it-chk"><h4>Update waiting</h4>
      <div><b>${esc(title)}</b></div>
      <div class="muted sm">Made ${esc(itAgo(br.commit.commit.author.date))}${whenTxt ? ` · scheduled to go live around <b>${esc(whenTxt)}</b>` : ''}</div>
      <div class="muted sm">${files.length ? `<details><summary>${files.length} file${files.length === 1 ? '' : 's'} changed</summary>${files.map(esc).join('<br>')}</details>` : "(no changes from what's live)"}</div>
      <label class="field" style="display:block;margin-top:8px"><span>Message on GitHub (what this update changes)</span>
        <textarea id="up_note" rows="3" style="width:100%;margin-top:4px" placeholder="What changed, in your words">${esc(
          msg
            .replace(/^Goes live by: .*$/m, '')
            .replace(/\n*Co-Authored-By:[\s\S]*$/, '')
            .trim(),
        )}</textarea></label>
      <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn primary" id="up_go" ${tok ? '' : 'disabled'}>Push it live now</button>
      <span class="muted sm">${tok ? 'Goes live now instead of on schedule.' : 'Add a GitHub token below first.'}</span></div>
      <div id="up_msg" class="sm" style="margin-top:6px"></div></div>`
      : `<div class="it-chk"><h4>Nothing waiting</h4><div class="muted sm">Real pages are up to date.</div></div>`
  }
    <div class="it-chk"><h4>GitHub token ${tok ? (GH_TOK_BAD ? '<span class="chip" style="color:var(--red)">saved one doesn\'t work anymore</span>' : '<span class="chip">saved on this computer</span>') : ''}</h4>
      ${tok && !GH_TOK_BAD ? '' : `<div class="muted sm">${tok ? 'GitHub turned it down (expired or regenerated). Paste the new one:' : 'Needs a GitHub fine-grained token for <b>yes-calendar</b> with <b>Contents: Read and write</b>. Kept in this browser only.'}</div>`}
      <div class="row" style="gap:6px;margin-top:6px"><input id="up_tok" type="password" placeholder="${tok ? 'Paste a new token to replace it' : 'github_pat_...'}" style="flex:1" autocomplete="off"><button class="btn" id="up_save">${tok ? 'Replace' : 'Save'}</button>${tok ? '<button class="linkbtn sm" id="up_forget">Forget it</button>' : ''}</div>
    </div>
    <div class="row" style="margin-top:6px"><button class="btn" id="up_again">Check again</button></div>`;
  $('#up_again').onclick = () => itUpdatesTab(el);
  $('#up_save') &&
    ($('#up_save').onclick = () => {
      const v = $('#up_tok').value.trim();
      if (!v) return $('#up_tok').focus();
      if (!/^(github_pat_|ghp_)\S+$/.test(v)) {
        $('#up_tok').value = '';
        $('#up_tok').placeholder = "That's not a token. It starts with github_pat_";
        return $('#up_tok').focus();
      }
      store.set(GH_TOK, v);
      itUpdatesTab(el);
    });
  $('#up_forget') &&
    ($('#up_forget').onclick = () => {
      try {
        localStorage.removeItem(GH_TOK);
      } catch {
        /* blocked */
      }
      itUpdatesTab(el);
    });
  const go = $('#up_go');
  if (!go) return;
  go.onclick = async () => {
    if (!go.dataset.sure) {
      go.dataset.sure = 1;
      go.textContent = 'Click again to push it live';
      setTimeout(() => {
        if (go.isConnected) {
          delete go.dataset.sure;
          go.textContent = 'Push it live now';
        }
      }, 5000);
      return;
    }
    go.disabled = true;
    const say = (t, bad) => {
      const m = $('#up_msg');
      if (m) {
        m.style.color = bad ? 'var(--red)' : '';
        m.textContent = t;
      }
    };
    try {
      say('Pushing...');
      const main = await gh('/git/ref/heads/main'),
        pend = await gh('/git/ref/heads/' + GH_BRANCH);
      if (!pend) {
        say('Already live (the scheduled push got there first).');
        return setTimeout(() => itUpdatesTab(el), 1500);
      }
      const diff = await gh(`/compare/${main.object.sha}...${pend.object.sha}`);
      const pc = await gh('/git/commits/' + pend.object.sha),
        tree = await gh(`/git/trees/${pc.tree.sha}?recursive=1`);
      const at = Object.fromEntries((tree.tree || []).map((t) => [t.path, t]));
      const changes = (diff.files || []).map((f) =>
        f.status === 'removed'
          ? { path: f.filename, mode: '100644', type: 'blob', sha: null }
          : { path: f.filename, mode: at[f.filename]?.mode || '100644', type: 'blob', sha: at[f.filename]?.sha },
      );
      if (changes.some((c) => c.sha === undefined)) throw new Error("Couldn't read every page on the waiting update.");
      if (changes.length) {
        const mc = await gh('/git/commits/' + main.object.sha);
        const nt = await gh('/git/trees', 'POST', { base_tree: mc.tree.sha, tree: changes });
        const nc = await gh('/git/commits', 'POST', {
          // your own words if you wrote some, otherwise the waiting update's message
          message:
            ($('#up_note')?.value.trim() || pc.message.replace(/^Goes live by: .*$/m, '').trim()) +
            '\n\nPushed live from the I.T. page.',
          tree: nt.sha,
          parents: [main.object.sha],
        });
        await gh('/git/refs/heads/main', 'PATCH', { sha: nc.sha });
      }
      await gh('/git/refs/heads/' + GH_BRANCH, 'DELETE');
      say('Live! GitHub Pages takes a minute or two, then everyone gets the "new version" banner.');
      setTimeout(() => {
        if (el.isConnected && el.dataset.tab === 'updates') itUpdatesTab(el);
      }, 4000);
    } catch (e) {
      say("Didn't push: " + e.message, true);
      go.disabled = false;
      delete go.dataset.sure;
      go.textContent = 'Push it live now';
    }
  };
}
/* ---------- IT tools → Admin: the admin's computers, their students, settings for their calendar ---------- */
async function itAdminTab(el, shown = '') {
  if (!shown) el.innerHTML = '<p class="muted">Loading...</p>';
  let r,
    A = null;
  try {
    [r, A] = await Promise.all([itCall({ action: 'it-admin' }), itCall({ action: 'it-admins' }).catch(() => null)]);
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(/Unknown action/.test(e.message) ? 'This needs the team script v23.' : e.message)}</p>`;
    return;
  }
  if (!el.isConnected || (el.dataset.tab && el.dataset.tab !== 'admin')) return; // closed or moved to another tab while loading
  const me = adminName(),
    mine = Mall().students.filter((s) => !s.src && sameName(s.mentor, me)),
    ids = new Set(mine.map((s) => s.id));
  const sess = Mall().calls.filter((c) => ids.has(c.student_id)),
    last = sess
      .map((c) => c.at)
      .sort()
      .at(-1);
  const cf = r.conf || {},
    sites = schoolSites(),
    v = (x) => (x === undefined ? '' : esc(String(x)));
  let cl = clone(cf.closures || []);
  const PERMS = (A && A.perms) || [],
    main = (A && A.main) || 'Admin',
    lastOf = (n) =>
      r.devices
        .filter((d) => d.who === n)
        .map((d) => d.last)
        .sort()
        .at(-1) || '–';
  const roleSel = (v, id = '') =>
    `<select ${id ? `id="${id}"` : 'data-role'} title="Director: everything an admin sees, plus the Overview (progress for every school and what the admins have been doing)"><option value="admin" ${v !== 'director' ? 'selected' : ''}>Admin</option><option value="director" ${v === 'director' ? 'selected' : ''}>Director</option></select>`;
  const permBoxes = (has, pre = '') =>
    `<div class="ad-perms">${PERMS.map(([k, l]) => `<label><input type="checkbox" data-perm="${k}" ${has.includes(k) ? 'checked' : ''}${pre}> ${esc(l)}</label>`).join('')}</div>`;
  el.innerHTML = `
    <h4 style="margin-top:0">Admins</h4>
    ${
      A
        ? `<table class="team-tbl ad-tbl"><thead><tr><th>Admin</th><th>Can do</th><th>Last used</th><th></th></tr></thead><tbody>
      <tr><td><div class="row" style="gap:6px;flex-wrap:nowrap"><input id="ad_main" value="${esc(main)}" style="min-width:150px"><button class="btn sm" id="ad_mainsave">Rename</button></div><div class="muted sm">Main admin · uses the admin code</div></td><td>Everything</td><td>${esc(lastOf(main))}</td><td></td></tr>
      ${A.admins
        .map(
          (
            a,
          ) => `<tr data-adm="${esc(a.name)}"><td><b>${esc(a.name)}</b><div class="row" style="gap:6px;margin:3px 0">${roleSel(a.role)}</div><div class="muted sm">added ${esc(a.made)}</div></td><td>${permBoxes(a.perms)}</td><td>${esc(a.last || '–')}</td>
        <td><div class="ad-acts"><button class="btn sm" data-aa="save">Save access</button><button class="btn sm" data-aa="code">New code</button><button class="btn sm" data-aa="out">Sign out</button><button class="btn sm danger" data-aa="del">Remove</button></div></td></tr>`,
        )
        .join('')}
    </tbody></table>
    <div class="ad-add"><div class="row" style="gap:8px;flex-wrap:wrap"><b>Add an admin</b><input id="ad_nn" placeholder="Their name" style="flex:1;min-width:160px">${roleSel('admin', 'ad_nr')}<button class="btn primary" id="ad_add">Add admin</button></div>${permBoxes(['sessions', 'send', 'notes', 'own'])}</div>
    <div id="ad_codebox">${shown}</div>
    <div class="muted sm">Every admin sees all calendars and reports. Boxes add more. Each admin gets their own code.</div>`
        : '<p class="muted">Adding more admins needs the team script v24.</p>'
    }
    <h4>See it as the admin does</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" id="ad_as">Switch to the admin's view</button><button class="btn primary" id="ad_asdir">Switch to the director's view</button><span class="muted sm">See it the way they do. The bar at the top switches back.</span></div>
    <h4>${esc(main)}'s students</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap"><span>${mine.length} student${mine.length === 1 ? '' : 's'} · ${sess.length} pull-out${sess.length === 1 ? '' : 's'}${last ? ' · last on ' + esc(fmtDateShort(parseD(last.slice(0, 10)))) : ''}</span>
      <button class="btn" id="ad_open">Open ${esc(main)}'s students</button></div>
    <div class="muted sm">Changes here go to the admin's calendar too.</div>
    <h4>Where admins are signed in</h4>
    ${r.devices.length ? `<table class="team-tbl"><thead><tr><th>Admin</th><th>Computer</th><th>Signed in</th><th>Last used</th><th></th></tr></thead><tbody>${r.devices.map((d) => `<tr><td>${esc(d.who || main)}</td><td>${esc(d.name)}</td><td>${esc(d.first)}</td><td>${esc(d.last)}</td><td><button class="btn sm" data-adout="${esc(d.id)}">Sign out</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No admin computers seen yet (they show up once the admin page is open with this script version).</p>'}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn danger" id="ad_outall">Sign every admin out everywhere</button><button class="btn" id="ad_code">Change the admin code</button></div>
    <div class="muted sm">Their code still works after. If it leaked, change it.</div>
    <h4>Settings for the admin's calendar</h4>
    <div class="muted sm" style="margin-bottom:6px">Blank = keep theirs${r.confAt ? ` · last saved ${esc(r.confAt)}` : ''}.</div>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <label class="field"><span>Daily goal</span><input type="number" min="0" id="ad_d" value="${v(cf.dailyGoal)}" style="width:90px"></label>
      <label class="field"><span>Weekly goal</span><input type="number" min="0" id="ad_w" value="${v(cf.weeklyGoal)}" style="width:90px"></label>
      <label class="field"><span>Call in again after ___ days</span><input type="number" min="1" max="90" id="ad_e" value="${v(cf.everyDays)}" style="width:90px"></label>
      <label class="field"><span>Counts toward goals</span><select id="ad_c"><option value="">(keep theirs)</option><option value="reached" ${cf.countMode === 'reached' ? 'selected' : ''}>Only when they came in</option><option value="attempts" ${cf.countMode === 'attempts' ? 'selected' : ''}>Every pull-out</option></select></label>
      <label class="field"><span>Opens on</span><select id="ad_v"><option value="">(keep theirs)</option>${[
        ['mentor', 'Mentoring'],
        ['day', 'Day'],
        ['week', 'Week'],
        ['month', 'Month'],
      ]
        .map(([k, l]) => `<option value="${k}" ${cf.startView === k ? 'selected' : ''}>${l}</option>`)
        .join('')}</select></label>
      <label class="field"><span>School shown</span><select id="ad_s"><option value="">(keep theirs)</option><option value="*" ${cf.school === '*' ? 'selected' : ''}>${sites.length > 2 ? 'All schools' : 'Both schools'}</option>${sites.map((x) => `<option value="${esc(x)}" ${cf.school === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    </div>
    <div class="field"><span>Days the IYT room is closed <span class="muted sm">(${cf.closures ? 'set by I.T.' : "blank: keep the admin's list"})</span></span><div id="ad_cl"></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><input type="date" id="ad_cs"><span class="muted">to</span><input type="date" id="ad_ce"><input id="ad_cn" placeholder="label (ex: Winter break)" style="flex:1;min-width:140px"><button class="btn" id="ad_cadd">Add</button><button class="linkbtn sm" id="ad_cmine">Start from this calendar's list</button></div></div>
    <div class="row" style="gap:8px"><button class="btn primary" id="ad_save">Save for the admin</button><button class="btn" id="ad_clear">Clear I.T.'s settings</button></div>`;
  const drawCl = () => {
    const b = $('#ad_cl');
    if (b)
      b.innerHTML = cl.length
        ? cl
            .sort((a, b2) => a.start.localeCompare(b2.start))
            .map(
              (c, i) =>
                `<div class="row" style="gap:6px"><span>${fmtDateShort(parseD(c.start))}${c.end !== c.start ? ' – ' + fmtDateShort(parseD(c.end)) : ''}${c.label ? ' · ' + esc(c.label) : ''}</span><button class="linkbtn sm" data-adcl="${i}">remove</button></div>`,
            )
            .join('')
        : '<span class="muted sm">none</span>';
  };
  drawCl();
  let clTouched = !!cf.closures;
  $('#ad_cl').onclick = (e) => {
    const b = e.target.closest('[data-adcl]');
    if (b) {
      cl.splice(+b.dataset.adcl, 1);
      clTouched = true;
      drawCl();
    }
  };
  $('#ad_cadd').onclick = () => {
    const a = $('#ad_cs').value,
      b = $('#ad_ce').value || a;
    if (!a) return toast('Pick a start date');
    cl.push({ start: a <= b ? a : b, end: a <= b ? b : a, label: $('#ad_cn').value.trim() });
    clTouched = true;
    $('#ad_cs').value = $('#ad_ce').value = $('#ad_cn').value = '';
    drawCl();
  };
  $('#ad_cmine').onclick = () => {
    cl = clone(M().settings.closures || []);
    clTouched = true;
    drawCl();
  };
  $('#ad_as').onclick = () => setItAsAdmin(true);
  $('#ad_asdir').onclick = () => setItAsAdmin('dir');
  $('#ad_open').onclick = () => {
    closeModal();
    if (S.view !== 'mentor') setView('mentor');
    setViewAs('__me__');
  };
  $('#ad_code').onclick = () => openIT('security', true);
  $$('#it_body [data-adout]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await itCall({ action: 'it-admin-out', dev: b.dataset.adout });
        toast('Signed out. That computer goes back to the sign-in screen.');
        itAdminTab(el);
      } catch (e) {
        b.disabled = false;
        toast(e.message);
      }
    };
  });
  const showCode = (name, code) =>
    `<div class="ad-code"><div>Give this code to <b>${esc(name)}</b>. It's shown only this once:</div><div class="row" style="gap:8px"><code>${esc(code)}</code><button class="btn sm" data-copy="${esc(code)}">Copy</button></div></div>`;
  const perms = (box) => [...box.querySelectorAll('[data-perm]:checked')].map((x) => x.dataset.perm);
  const adm = async (body, after) => {
    try {
      const j = await itCall(body);
      await after(j);
    } catch (e) {
      toast(e.message);
    }
  };
  if (A) {
    $('#ad_mainsave').onclick = () =>
      adm({ action: 'it-admins-main', name: $('#ad_main').value }, async () => {
        toast('Renamed.');
        itAdminTab(el);
      });
    $('#ad_add').onclick = () => {
      const n = $('#ad_nn').value.trim();
      if (!n) return toast("Type the new admin's name");
      adm({ action: 'it-admins-add', name: n, perms: perms($('.ad-add')), adminRole: $('#ad_nr').value }, async (j) => {
        await itAdminTab(el, showCode(j.name, j.code));
      });
    };
    $$('#it_body [data-adm]').forEach((tr) => {
      const n = tr.dataset.adm;
      tr.querySelectorAll('[data-aa]').forEach((b) => {
        b.onclick = () => {
          const a = b.dataset.aa;
          if (a === 'save')
            return adm(
              {
                action: 'it-admins-perms',
                name: n,
                perms: perms(tr),
                adminRole: tr.querySelector('[data-role]').value,
              },
              async () => toast(`Saved. ${n}'s calendar updates within about 30 seconds.`),
            );
          if (a === 'code') {
            if (!confirm(`Make a new code for ${n}? Their old code stops working and they're signed out.`)) return;
            return adm({ action: 'it-admins-code', name: n }, async (j) => {
              await itAdminTab(el, showCode(j.name, j.code));
            });
          }
          if (a === 'out')
            return adm({ action: 'it-admins-out', name: n }, async () =>
              toast(`${n} is signed out everywhere. Their code still works.`),
            );
          if (a === 'del') {
            if (!confirm(`Remove ${n} as an admin? Their code stops working right away.`)) return;
            return adm({ action: 'it-admins-del', name: n }, async () => {
              toast(`Removed ${n}.`);
              itAdminTab(el);
            });
          }
        };
      });
    });
    $$('#it_body [data-copy]').forEach((b) => {
      b.onclick = async () => {
        try {
          await navigator.clipboard.writeText(b.dataset.copy);
          toast('Copied');
        } catch {
          toast('Select the code and copy it');
        }
      };
    });
  }
  $('#ad_outall').onclick = async () => {
    if (!confirm('Sign every admin out on every computer? They sign in again with their code.')) return;
    try {
      await itCall({ action: 'it-admin-out-all' });
      toast('The admin is signed out everywhere.');
      itAdminTab(el);
    } catch (e) {
      toast(e.message);
    }
  };
  const save = async (conf) => {
    try {
      await itCall({ action: 'it-admin-conf', conf });
      toast("Saved. The admin's calendar picks it up within about 30 seconds.");
      itAdminTab(el);
    } catch (e) {
      toast(e.message);
    }
  };
  $('#ad_save').onclick = () =>
    save({
      dailyGoal: $('#ad_d').value,
      weeklyGoal: $('#ad_w').value,
      everyDays: $('#ad_e').value,
      countMode: $('#ad_c').value,
      startView: $('#ad_v').value,
      school: $('#ad_s').value,
      closures: clTouched ? cl : undefined,
    });
  $('#ad_clear').onclick = () => save({});
}
/* IT looking at the calendar the way the admin sees it */
function setItAsAdmin(on) {
  // on: true / 'admin' = the admin's view, 'dir' = the director's view, false = back to IT
  const v = on === 'dir' ? 'dir' : on ? '1' : '';
  store.set('yes.itAsAdmin', v);
  closeModal();
  if (v === 'dir') S.view = 'director';
  else if (S.view === 'director') S.view = 'mentor';
  renderItAs();
  renderWho();
  renderViewAs();
  render();
  toast(
    v === 'dir'
      ? 'Now seeing it the way the director does.'
      : v
        ? 'Now seeing it the way the admin does.'
        : 'Back to I.T.',
  );
}
function renderItAs() {
  document.body.classList.toggle('dir-on', dirPage());
  if (!window.YES_ADMIN?.it) return;
  let bar = $('#itAsBar');
  if (!itAsAdmin()) {
    bar?.remove();
    document.body.classList.remove('it-as-admin');
    return;
  }
  document.body.classList.add('it-as-admin');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'itAsBar';
    document.body.prepend(bar);
  }
  bar.innerHTML = `<span>I.T. · seeing the calendar the way the ${itAs() === 'dir' ? 'director' : 'admin'} does</span><button class="btn sm" id="itAsBack">Back to I.T.</button>`;
  $('#itAsBack').onclick = () => setItAsAdmin(false);
}
function itShow() {
  const el = $('#it_body');
  if (!el) return;
  if (!IT.health) {
    el.innerHTML = '<p class="muted">Checking...</p>';
    return;
  } // a tab clicked before the first check came back
  if (IT.health?.old && !['maint', 'updates'].includes(IT.tab)) {
    el.innerHTML = `<p style="color:var(--peach)">These tools need the team script v14 (it's v${esc(IT.health.version)}). Maintenance still works.</p>`;
    return;
  }
  el.dataset.tab = IT.tab; // a tab still loading when you switch away won't draw over the new one
  ({
    updates: itUpdatesTab,
    status: itStatusTab,
    mentors: itMentorsTab,
    admin: itAdminTab,
    problems: itProblemsTab,
    check: itCheckTab,
    names: itNamesTab,
    compare: itCompareTab,
    accounts: itAccountsTab,
    security: itSecurityTab,
    maint: () => itMaintenance(IT.health),
  })[IT.tab]?.(el);
}
const itCard = (state, label, value, note = '') =>
  `<div class="it-card ${state}"><div class="lbl">${label}</div><b>${value}</b>${note ? `<div class="muted sm">${note}</div>` : ''}</div>`;
function itSecs(ms) {
  return ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';
}
function itStatusTab(el) {
  const st = IT.health,
    h = st.health || {},
    c = st.counts || {};
  const bkAge = st.lastBackup ? (Date.now() - new Date(st.lastBackup.replace(' ', 'T'))) / 36e5 : 999;
  const reads = Object.entries(h.plannerReads || {}).filter(([, v]) => v);
  const slow = reads.filter(([, v]) => v.ms > 40000).length;
  const gc = Object.keys(h.calendars || {}).length;
  el.innerHTML = `<div class="it-cards">
    ${itCard(IT.ping == null || IT.ping > 5000 ? 'warn' : 'ok', 'Connection', IT.ping == null ? 'Slow' : IT.ping < 2000 ? 'Fast' : IT.ping < 5000 ? 'OK' : 'Slow', `${IT.ping == null ? '?' : itSecs(IT.ping)} to reach the Sheet · ${st.cached ? 'numbers from ' + esc(itAgo(st.checkedAt)) : 'full check ' + itSecs(IT.ms)}`)}
    ${itCard(+st.version >= 14 ? 'ok' : 'warn', 'Team script', 'v' + esc(st.version), esc(st.timeZone || ''))}
    ${itCard(h.plannerTrigger ? 'ok' : 'bad', 'Planner Sheet alerts', h.plannerTrigger ? 'On' : 'Off', h.plannerTrigger ? 'green/red shows up in about 20 s' : 'calendars fall back to every 4 minutes')}
    ${itCard(st.nightly ? (bkAge < 36 ? 'ok' : 'warn') : 'bad', 'Nightly backup', st.nightly ? 'On' : 'Off', st.lastBackupError ? `<span style="color:var(--red)">last try failed: ${esc(st.lastBackupError)}</span>` : 'last ' + esc(itAgo(st.lastBackup)))}
    ${itCard(slow ? 'warn' : reads.length ? 'ok' : 'warn', 'Planner Sheet reads', reads.length ? reads.map(([n, v]) => `${esc(n)} ${Math.round(v.ms / 1000)}s`).join(' · ') : 'none yet', reads.length ? 'last read ' + reads.map(([n, v]) => `${esc(n)} ${itAgo(v.at)}`).join(', ') : '')}
    ${itCard(h.errors24h ? 'warn' : 'ok', 'Problems (24 h)', h.errors24h || 0, h.errors24h ? '<a href="#" data-goto="problems">see the list</a>' : 'nothing reported')}
    ${itCard(
      'ok',
      'Google Calendars',
      gc + ' connected',
      Object.keys(h.calendars || {})
        .map(esc)
        .join(', '),
    )}
    ${itCard('ok', 'On the Sheet', `${c.Students || 0} students`, `${c['Pull-outs'] || 0} pull-outs · ${c.Logins || 0} logins · ${(h.fixes || []).length} name fixes`)}
    ${itCard('ok', 'Last "Refresh everyone"', esc(itAgo(h.reloadAt)), h.resetAt ? 'new school year started ' + esc(itAgo(h.resetAt)) : '')}
  </div><div class="row" style="margin-top:10px;gap:8px"><button class="btn" id="it_again">Check again</button></div>`;
  $('#it_again').onclick = () => openIT(IT.tab);
  $$('#it_body [data-goto]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      openIT(a.dataset.goto, true);
    };
  });
}
function itMentorsTab(el) {
  const st = IT.health,
    h = st.health || {};
  const names = [
    ...new Set([
      ...(st.mentors || []).map((m) => m.name),
      ...(st.users || []).map((u) => u.name),
      ...(h.plannerMentors || []),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  el.innerHTML = `<table class="team-tbl"><thead><tr><th>Mentor</th><th>Last sync</th><th>Planner Sheet read</th><th>Google Calendar</th><th>Devices</th><th>Last problem</th></tr></thead><tbody>
    ${names
      .map((n) => {
        const m = (st.mentors || []).find((x) => x.name === n),
          u = (st.users || []).find((x) => x.name.toLowerCase() === n.toLowerCase()),
          r = (h.plannerReads || {})[n],
          g = (h.calendars || {})[n.toLowerCase()],
          e = (h.lastErr || {})[n.toLowerCase()];
        const stale = m && Date.now() - new Date(String(m.last).replace(' ', 'T')) > 864e5;
        return `<tr><td><b>${esc(n)}</b></td><td>${m ? `<span style="color:${stale ? 'var(--peach)' : 'inherit'}">${esc(itAgo(m.last))}</span> <span class="muted sm">${m.students} st · ${m.calls} pull-outs</span>` : '<span class="muted">never</span>'}</td>
        <td>${r ? `${esc(itAgo(r.at))} <span class="muted sm">${Math.round(r.ms / 1000)} s</span>` : (h.plannerMentors || []).includes(n) ? '<span class="muted">not yet</span>' : '<span class="muted">no tab</span>'}</td>
        <td>${g ? '✓ ' + esc(g) : '<span class="muted">not connected</span>'}</td>
        <td>${u ? u.devices : '<span class="muted">no login</span>'}</td>
        <td>${e ? `<span class="sm" title="${esc(e.message)}">${esc(e.when)} · ${esc(e.where)}: ${esc(e.message.slice(0, 50))}</span>` : '<span class="muted">none</span>'}</td></tr>`;
      })
      .join('')}</tbody></table>
    <div class="muted sm" style="margin-top:6px">Orange = their calendar hasn't been open in a day.</div>
    <div class="it-chk" id="it_ros" style="margin-top:12px"><h4>Check rosters</h4>
      <p class="muted sm" style="margin:0 0 6px">Students on a mentor's calendar who aren't on their planner tab.</p>
      <button class="btn" id="it_ros_go">Check rosters</button><div id="it_ros_out" style="margin-top:8px"></div></div>`;
  $('#it_ros_go').onclick = () => itRosterCheck($('#it_ros_out'), $('#it_ros_go'));
}
function openRosterCheck() {
  if (!syncOn()) return toast('Sign in first so this can reach the team.');
  openModal(
    `<div class="m-head"><h2>Check rosters</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body"><p class="muted sm" style="margin:0 0 8px">Students on a mentor's calendar who aren't on their planner tab.</p><div id="rc_out"></div></div>
  <div class="m-foot"><button class="btn" id="rc_again">Check again</button><button class="btn" data-x>Close</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  const again = $('#rc_again');
  again.onclick = () => itRosterCheck($('#rc_out'), again);
  itRosterCheck($('#rc_out'), again);
}
// IT → Mentors: students on a mentor's calendar (the team Sheet) who aren't on their planner tab or a shared roster
async function itRosterCheck(out, btn) {
  if (!syncOn()) return toast('Sign in first so this can reach the team.');
  btn.disabled = true;
  out.innerHTML = '<span class="muted sm">Checking...</span>';
  const res = [],
    used = new Set(Mall().calls.map((x) => x.student_id));
  try {
    const mentors = [
      ...new Set(
        Mall()
          .students.map((s) => s.src || s.mentor)
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
    for (const m of mentors) {
      const j = await syncCall({ action: 'planner-live', name: m });
      const myTab = (j.tabs || []).find((t) => t.name.trim().toLowerCase() === m.trim().toLowerCase());
      if (!myTab) continue; // no planner tab: nothing to compare with
      const mine = new Set(liveCheckins([myTab], []).newStu.map((s) => plNorm(s.name)));
      const shared = new Set(
        liveCheckins(
          (j.tabs || []).filter((t) => t !== myTab),
          [],
        ).newStu.map((s) => plNorm(s.name)),
      );
      if (mine.size < 3) continue; // an empty or broken tab would make everyone look wrong
      const own = Mall().students.filter((s) => (s.src || s.mentor) === m);
      const strays = own.filter((s) => !mine.has(plNorm(s.name)) && !shared.has(plNorm(s.name)));
      if (strays.length)
        res.push({ m, own: own.length, roster: mine.size, strays, drop: strays.filter((s) => !used.has(s.id)) });
    }
  } catch (e) {
    btn.disabled = false;
    out.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  btn.disabled = false;
  if (!out.isConnected) return;
  if (!res.length) {
    out.innerHTML = '<span style="color:var(--green)">✓ All rosters match the planner.</span>';
    return;
  }
  out.innerHTML = `<table class="team-tbl"><thead><tr><th>Mentor</th><th>Calendar</th><th>Planner</th><th>Extra</th><th></th></tr></thead><tbody>${res
    .map(
      (r, i) => `<tr>
      <td><b>${esc(r.m)}</b></td><td>${r.own}</td><td>${r.roster}</td>
      <td><details><summary>${r.strays.length}${r.strays.length - r.drop.length ? ` <span class="muted sm">(${r.strays.length - r.drop.length} with pull-outs)</span>` : ''}</summary><div class="sm" style="max-height:160px;overflow:auto">${r.strays.map((s) => esc(s.name) + (used.has(s.id) ? ' <span class="muted">· pull-outs</span>' : '')).join('<br>')}</div></details></td>
      <td>${r.drop.length ? `<button class="btn sm danger" data-ros="${i}">Remove ${r.drop.length}</button>` : ''}</td></tr>`,
    )
    .join('')}</tbody></table>
    <div class="muted sm" style="margin-top:4px">Students with pull-outs aren't removed.</div>`;
  out.querySelectorAll('[data-ros]').forEach((b) => {
    b.onclick = async () => {
      const r = res[+b.dataset.ros];
      if (
        !confirm(
          `Remove ${r.drop.length} student${r.drop.length === 1 ? '' : 's'} from ${r.m}'s roster?\n\nThey're not on ${r.m}'s planner tab.`,
        )
      )
        return;
      b.disabled = true;
      let ok = 0;
      const bad = [];
      for (const s of r.drop) {
        b.textContent = `Removing ${ok + bad.length + 1}/${r.drop.length}...`;
        try {
          const x = await syncCall({ action: 'admin-student-del', mentor: r.m, student: s.name });
          if (x.error) throw new Error(x.error);
          ok++;
        } catch (e) {
          bad.push(s.name + ': ' + e.message);
        }
      }
      if (typeof reseedTeam === 'function') {
        try {
          await reseedTeam();
        } catch {
          /* shows on the next refresh */
        }
      }
      toast(`Removed ${ok} from ${r.m}.${bad.length ? ' Failed: ' + bad.slice(0, 3).join('; ') : ''}`, {
        duration: 8000,
      });
      itRosterCheck(out, btn);
    };
  });
}
// IT → Problems: reports with the steps before the problem and a screenshot (script v31+)
async function itReportsBox(box, given) {
  let r = given || IT_CACHE.reports;
  if (!given) {
    const fresh = itCall({ action: 'it-reports' }).then((j) => {
      IT_CACHE.reports = j;
      return j;
    });
    if (r)
      fresh
        .then((j) => {
          if (box.isConnected && JSON.stringify(j.reports) !== JSON.stringify(r.reports)) itReportsBox(box, j);
        })
        .catch(() => {});
    else
      try {
        r = await fresh;
      } catch (e) {
        box.innerHTML = /Unknown|not.*action/i.test(e.message)
          ? ''
          : `<p class="muted sm">Couldn't load reports: ${esc(e.message)}</p>`;
        return;
      }
  }
  if (!box.isConnected) return;
  const reps = r.reports || [];
  box.innerHTML = `<div class="it-chk"><h4>Reports <span class="muted">(${reps.length})</span>${reps.length ? ' <button class="btn sm" id="rep_clr">Delete all</button>' : ''}</h4>
    
    ${reps.length ? `<table class="team-tbl"><thead><tr><th>When</th><th>Who</th><th></th><th>Problem</th><th></th></tr></thead><tbody>${reps.map((x, i) => `<tr><td style="white-space:nowrap">${esc(x.when)}</td><td>${esc(x.who)}</td><td><span class="chip">${esc(x.kind)}</span>${x.fixed ? ' <span class="chip" style="color:var(--green)">Fixed</span>' : ''}</td><td>${esc(x.note || x.message)}${x.shot ? ' <span class="muted">(pic)</span>' : ''}</td><td style="white-space:nowrap"><button class="btn sm" data-rep="${i}">Open</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted sm">None yet.</p>'}</div>`;
  $('#rep_clr') &&
    ($('#rep_clr').onclick = async () => {
      if (!confirm('Delete every report?')) return;
      await itCall({ action: 'it-report-del', id: 'all' });
      delete IT_CACHE.reports;
      itReportsBox(box);
    });
  box.querySelectorAll('[data-rep]').forEach((b) => {
    b.onclick = () => itReportOpen(box, reps[+b.dataset.rep]);
  });
}
async function itReportOpen(box, x) {
  const el = $('#it_body');
  if (!el) return;
  el.innerHTML = `<div class="row" style="gap:8px;margin-bottom:8px"><button class="btn" id="rep_back">← Back to Problems</button><span style="flex:1"></span><button class="btn danger" id="rep_del">Delete report</button></div>
    <div class="it-chk"><h4><span class="chip">${esc(x.kind)}</span> ${esc(x.who)} · ${esc(x.when)}</h4>
      ${x.note ? `<div style="white-space:pre-wrap;margin:4px 0 8px">${esc(x.note)}</div>` : ''}
      ${x.kind !== 'Reported' ? `<div><b>Problem:</b> ${esc(x.message)}${x.where ? ` <span class="muted">(${esc(x.where)})</span>` : ''}</div>` : ''}
      <div id="rep_fix" style="margin:8px 0">${x.fixed ? `<span style="color:var(--green)"><b>Fixed</b> ${esc(x.fixed)}</span>${x.fixNote ? ` · ${esc(x.fixNote)}` : ''} <span class="muted sm">${x.fixSeen ? `· ${esc(x.who)} saw it ${esc(x.fixSeen)}` : `· ${esc(x.who)} hasn't seen it yet`}</span>` : `<div class="row" style="gap:6px"><input id="rep_fixnote" placeholder="What you did (optional)" style="flex:1" maxlength="300"><button class="btn primary" id="rep_fixgo">It's fixed</button></div>`}</div>
      <div class="muted sm">${esc(x.page)} · ${esc(x.device)} · version ${esc(x.build)}${x.build && x.build !== YES_BUILD ? ' <span style="color:var(--peach)">(older than now)</span>' : ''}</div></div>
    <div style="display:grid;grid-template-columns:minmax(220px,1fr) 2fr;gap:10px;align-items:start">
      <div class="it-chk"><h4>What they did right before</h4>${(x.steps || []).length ? `<ol style="margin:0;padding-left:18px;font-size:12.5px">${x.steps.map((s) => `<li><span class="muted">${esc(s[0])}</span> <b>${esc(s[1])}</b> ${esc(s[2])}</li>`).join('')}</ol>` : '<span class="muted sm">Nothing recorded.</span>'}</div>
      <div class="it-chk" id="rep_shot"><h4>Screen</h4>${x.shot ? '<span class="muted sm">Loading picture...</span>' : '<span class="muted sm">No picture with this one.</span>'}</div>
    </div>`;
  $('#rep_back').onclick = () => itShow();
  $('#rep_fixgo') &&
    ($('#rep_fixgo').onclick = async () => {
      const b = $('#rep_fixgo'),
        note = $('#rep_fixnote').value.trim();
      b.disabled = true;
      b.textContent = 'Sending...';
      try {
        await itCall({ action: 'it-report-fix', id: x.id, note });
        delete IT_CACHE.reports;
        x.fixed = 'just now';
        x.fixNote = note;
        x.fixSeen = '';
        $('#rep_fix').innerHTML =
          `<span style="color:var(--green)"><b>Fixed</b> just now</span>${note ? ` · ${esc(note)}` : ''} <span class="muted sm">· ${esc(x.who)} will see it within a few minutes</span>`;
      } catch (e) {
        b.disabled = false;
        b.textContent = "It's fixed";
        toast(
          /Unknown action|Only the admin/.test(e.message)
            ? 'The team script needs updating first (v32).'
            : "Couldn't save: " + e.message,
        );
      }
    });
  $('#rep_del').onclick = async () => {
    await itCall({ action: 'it-report-del', id: x.id });
    delete IT_CACHE.reports;
    toast('Report deleted.');
    itShow();
  };
  if (!x.shot) return;
  try {
    const j = await itCall({ action: 'it-report-shot', id: x.id }),
      sb = $('#rep_shot');
    if (!sb) return;
    sb.innerHTML =
      j.shot && /^data:image\//.test(j.shot)
        ? `<h4>Screen <button class="linkbtn sm" id="rep_big">open full size</button></h4><img src="${j.shot}" alt="" style="width:100%;border:1px solid var(--s1);border-radius:6px">`
        : '<h4>Screen</h4><span class="muted sm">The picture is gone.</span>';
    $('#rep_big') &&
      ($('#rep_big').onclick = () => {
        const w = window.open('', '_blank');
        if (w) {
          w.document.write(
            `<title>Screen · ${esc(x.who)} · ${esc(x.when)}</title><body style="margin:0;background:#222"><img src="${j.shot}" style="max-width:100%;display:block;margin:auto">`,
          );
          w.document.close();
        }
      });
  } catch (e) {
    const sb = $('#rep_shot');
    if (sb) sb.innerHTML = `<h4>Screen</h4><span style="color:var(--red)">${esc(e.message)}</span>`;
  }
}
const IT_CACHE = {};
// IT → Problems: email me new problems (script v34)
async function itMailBox(box, given) {
  let m = given;
  if (!m) {
    try {
      m = await itCall({ action: 'it-mail-get' });
    } catch (e) {
      box.remove();
      return;
    }
  } // older script: no email option
  if (!box.isConnected) return;
  box.innerHTML = `<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><label class="row" style="gap:6px"><input type="checkbox" id="ml_on" ${m.on ? 'checked' : ''}> <b>Email me new problems</b></label>
    <input id="ml_to" value="${esc(m.to || '')}" placeholder="${esc(m.me || 'email')}" style="flex:1;min-width:200px" ${m.on ? '' : 'disabled'}><button class="btn sm" id="ml_save">Save</button></div>
    ${m.on && !m.allowed ? `<div class="sm" style="color:var(--peach);margin-top:4px">Emails aren't allowed yet. In the Apps Script editor, pick <b>authorizeMail</b> next to Run, press <b>Run</b> and allow it.</div>` : `<div class="muted sm" style="margin-top:4px">${m.on ? 'Crashes and "Report a problem" come with the screenshot. Up to 40 a day.' : 'Off.'}</div>`}`;
  $('#ml_on').onchange = () => {
    $('#ml_to').disabled = !$('#ml_on').checked;
  };
  $('#ml_save').onclick = async () => {
    const b = $('#ml_save');
    b.disabled = true;
    try {
      itMailBox(box, await itCall({ action: 'it-mail-set', on: $('#ml_on').checked, to: $('#ml_to').value.trim() }));
      toast('Saved.');
    } catch (e) {
      b.disabled = false;
      toast(e.message);
    }
  };
} // last answers, so IT tabs open instantly and refresh behind the scenes
async function itProblemsTab(el, given) {
  let r = given || IT_CACHE.errors;
  if (!given) {
    const fresh = itCall({ action: 'it-errors', current: YES_BUILD }).then((j) => {
      IT_CACHE.errors = j;
      return j;
    });
    if (r)
      fresh
        .then((j) => {
          if (el.isConnected && el.dataset.tab === 'problems' && JSON.stringify(j.errors) !== JSON.stringify(r.errors))
            itProblemsTab(el, j);
        })
        .catch(() => {});
    else {
      el.innerHTML = '<p class="muted">Loading...</p>';
      try {
        r = await fresh;
      } catch (e) {
        el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
        return;
      }
    }
  }
  if (!el.isConnected || (el.dataset.tab && el.dataset.tab !== 'problems')) return; // closed or moved to another tab while loading
  const errs = r.errors || [];
  el.innerHTML = `<div class="row" style="gap:8px;margin-bottom:8px;flex-wrap:wrap"><span class="muted sm" style="flex:1">Problems calendars reported (newest first). The same problem from the same person is logged at most every 10 minutes.
      Problems from older versions of the pages are cleared on their own once an update is out (if one still happens, it shows up again).</span>
      <button class="btn" id="it_errclr">Clear the list</button></div>
    <div id="it_mail" class="it-chk" style="padding:8px 10px"><span class="muted sm">Email settings...</span></div>
    <div id="it_reps"><p class="muted sm">Loading reports...</p></div>
    ${r.cleared ? `<p style="color:var(--green);margin:0 0 8px">Cleared ${r.cleared} problem${r.cleared === 1 ? '' : 's'} from older versions: fixed by an update.</p>` : ''}
    ${
      errs.length
        ? `<table class="team-tbl"><thead><tr><th>When</th><th>Who</th><th>Where</th><th>Problem</th><th>Device</th><th></th></tr></thead><tbody>${errs.map((x, i) => `<tr><td style="white-space:nowrap">${esc(x.when)}</td><td>${esc(x.who)}</td><td>${esc(x.where)}</td><td>${esc(x.message)}</td><td class="muted sm">${esc(x.device)}</td><td><button class="btn sm" data-errfix="${i}" title="Remove this problem (every time it was logged)">Fixed</button></td></tr>`).join('')}</tbody></table>`
        : '<p style="color:var(--green)">No problems reported.</p>'
    }`;
  if ($('#it_reps')) itReportsBox($('#it_reps'));
  if ($('#it_mail')) itMailBox($('#it_mail'));
  $('#it_errclr').onclick = async () => {
    if (!confirm('Clear the problem list?')) return;
    await itCall({ action: 'it-errors-clear' });
    delete IT_CACHE.errors;
    itProblemsTab(el);
  };
  $$('#it_body [data-errfix]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        const j = await itCall({ action: 'it-errors-fix', message: errs[+b.dataset.errfix].message });
        toast(`Marked fixed${j.cleared > 1 ? ` (${j.cleared} reports)` : ''}.`);
        itProblemsTab(el);
      } catch (e) {
        b.disabled = false;
        toast(e.message);
      }
    };
  });
}
// --- data checker: looks over everything on the team Sheet
async function itCheckTab(el) {
  el.innerHTML = '<p class="muted">Looking over the team Sheet...</p>';
  let d;
  try {
    d = (await itCall({ action: 'it-export' })).data;
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || (el.dataset.tab && el.dataset.tab !== 'check')) return; // closed or moved to another tab while loading
  const lc = (x) =>
      String(x || '')
        .trim()
        .toLowerCase(),
    today = ymd(new Date());
  const helps = {};
  (d.tabs.Planners || []).forEach((r) => {
    try {
      const p = JSON.parse(r[2] || '{}');
      if (p.uses) helps[lc(r[0])] = lc(p.uses);
    } catch {
      /* not that row */
    }
  });
  const studentsBy = {};
  (d.tabs.Students || []).forEach((r) => {
    (studentsBy[lc(r[0])] ||= new Set()).add(lc(r[2]));
  });
  const future = [],
    bad = [],
    orphan = [],
    twice = [],
    multi = new Map(),
    dupDay = [];
  const seenDay = new Map();
  (d.tabs['Pull-outs'] || []).forEach((r) => {
    const [by, st, date, time] = r;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) bad.push(r);
    else if (date > today) future.push(r);
    if (!(studentsBy[lc(by)] || new Set()).has(lc(st))) orphan.push(r);
    const k = lc(by) + '|' + lc(st) + '|' + date;
    if (seenDay.has(k)) dupDay.push([seenDay.get(k), r]);
    else seenDay.set(k, r);
  });
  (d.tabs.Students || []).forEach((r) => {
    const k = lc(r[2]);
    (multi.get(k) || multi.set(k, new Set()).get(k)).add(r[0]);
  });
  for (const [name, by] of multi) {
    const list = [...by];
    if (list.length < 2) continue;
    const helper = list.every((a) => list.some((b) => a !== b && (helps[lc(a)] === lc(b) || helps[lc(b)] === lc(a))));
    if (!helper) twice.push([name, list]);
  }
  const rows = (list, cols) =>
    list
      .slice(0, 200)
      .map((r) => `<tr>${cols.map((i) => `<td class="sm">${esc(r[i])}</td>`).join('')}</tr>`)
      .join('');
  const section = (id, title, list, body, fix) =>
    `<div class="it-chk"><h4>${title} <span class="muted">(${list.length})</span>${list.length && fix ? ` <button class="btn sm" data-fix="${id}">${fix}</button>` : ''}</h4>${list.length ? body : ''}</div>`;
  el.innerHTML = `<p class="muted sm" style="margin-top:0">Checked ${(d.tabs.Students || []).length} students and ${(d.tabs['Pull-outs'] || []).length} pull-outs. Fixes can be undone from a backup in Maintenance.</p>
    ${section('future', 'Pull-outs dated in the future', future, `<table class="team-tbl"><tbody>${rows(future, [0, 1, 2, 3, 4])}</tbody></table>`, 'Remove them')}
    ${section('bad', 'Pull-outs with a broken date or time', bad, `<table class="team-tbl"><tbody>${rows(bad, [0, 1, 2, 3, 4])}</tbody></table>`, 'Remove them')}
    ${section('orphan', "Pull-outs whose student isn't on that mentor's list", orphan, `<table class="team-tbl"><tbody>${rows(orphan, [0, 1, 2, 3, 4])}</tbody></table>`, 'Remove them')}
    ${section(
      'dupday',
      'The same student twice on one day (same mentor)',
      dupDay,
      `<div class="muted sm">Could be real (two periods). Check first.</div><table class="team-tbl"><tbody>${dupDay
        .slice(0, 200)
        .map(
          ([a, b]) =>
            `<tr><td>${esc(a[0])}</td><td>${esc(a[1])}</td><td>${esc(a[2])}</td><td>${esc(a[3])} ${esc(a[4])}</td><td>${esc(b[3])} ${esc(b[4])}</td></tr>`,
        )
        .join('')}</tbody></table>`,
    )}
    ${section('twice', "Students on two mentors' lists", twice, `<div class="muted sm">Helpers like Abel are left out.</div><table class="team-tbl"><tbody>${twice.map(([n, by]) => `<tr><td>${esc(n)}</td><td>${by.map((b) => `${esc(b)} <button class="linkbtn sm" data-rmstu="${esc(b)}|${esc(n)}">take off ${esc(b)}'s list</button>`).join(' · ')}</td></tr>`).join('')}</tbody></table>`)}
    <div id="it_chkmsg" class="muted sm"></div>`;
  const run = async (calls, students, what) => {
    if (!confirm(`${what}?`)) return;
    try {
      const r = await itCall({ action: 'it-fix', calls, students });
      toast(`Removed ${r.removed.calls} pull-outs and ${r.removed.students} students from the team Sheet.`, {
        duration: 8000,
      });
      itCheckTab(el);
    } catch (e) {
      $('#it_chkmsg').innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`;
    }
  };
  const lists = { future, bad, orphan };
  $$('#it_body [data-fix]').forEach((b) => {
    b.onclick = () =>
      run(
        lists[b.dataset.fix].map((r) => [r[0], r[1], r[2], r[3]]),
        [],
        `Take ${lists[b.dataset.fix].length} pull-outs off the team Sheet`,
      );
  });
  $$('#it_body [data-rmstu]').forEach((b) => {
    b.onclick = () => {
      const [by, n] = b.dataset.rmstu.split('|');
      run(
        (d.tabs['Pull-outs'] || [])
          .filter((r) => lc(r[0]) === lc(by) && lc(r[1]) === lc(n))
          .map((r) => [r[0], r[1], r[2], r[3]]),
        [[by, n]],
        `Take ${n} (and their pull-outs) off ${by}'s list on the team Sheet`,
      );
    };
  });
}
// --- planner Sheet: what it says for one mentor (tabs + the students on the team Sheet)
async function itPlannerRead(name) {
  const [lv, md] = await Promise.all([itCall({ action: 'planner-live', name }), itCall({ action: 'my-data', name })]);
  const r = liveCheckins(
    lv.tabs || [],
    (md.students || []).map((s) => s.name),
    new Map((md.students || []).map((s) => [plNorm(s.name), s.mentor || ''])),
  );
  return { lv, md, ...r };
}
async function itNamesTab(el) {
  const h = IT.health.health || {},
    fixes = h.fixes || [];
  el.innerHTML = `<p class="muted sm" style="margin-top:0">Planner names it couldn't match. Pick who it means once.</p>
    <h4>Saved fixes</h4>${fixes.length ? `<div class="an-list">${fixes.map((f) => `<div class="an-item"><span><b>${esc(f.said)}</b> on ${esc(f.mentor)}'s tab → ${esc(f.student)}</span><button class="btn sm" data-fxdel="${esc(f.mentor)}|${esc(f.said)}">Remove</button></div>`).join('')}</div>` : '<p class="muted sm">None yet.</p>'}
    <h4>Find unmatched names</h4><div class="row" style="gap:6px;flex-wrap:wrap">${(h.plannerMentors || []).map((n) => `<button class="btn" data-fxscan="${esc(n)}">${esc(n)}'s tab</button>`).join('')}</div>
    <div id="it_fx" style="margin-top:8px"></div>`;
  $$('#it_body [data-fxdel]').forEach((b) => {
    b.onclick = async () => {
      const [mentor, said] = b.dataset.fxdel.split('|');
      await itCall({ action: 'it-alias-del', mentor, said });
      IT.health = await itCall({ action: 'it-health' });
      itNamesTab(el);
    };
  });
  $$('#it_body [data-fxscan]').forEach((b) => {
    b.onclick = async () => {
      const n = b.dataset.fxscan,
        box = $('#it_fx');
      box.innerHTML = `<p class="muted">Reading ${esc(n)}'s tab (can take 20 seconds)...</p>`;
      try {
        const r = await itPlannerRead(n);
        const by = new Map();
        for (const u of r.unknown) {
          const k = u.tab + '|' + u.said;
          (by.get(k) || by.set(k, []).get(k)).push(u);
        }
        const studs = (r.md.students || []).map((s) => s.name).sort();
        box.innerHTML = by.size
          ? `<table class="team-tbl"><thead><tr><th>Written as</th><th>Tab</th><th>Dates</th><th>Means</th><th></th></tr></thead><tbody>${[
              ...by,
            ]
              .map(([k, list]) => {
                const [tb, said] = k.split('|');
                return `<tr data-fx="${esc(tb)}|${esc(said)}"><td><b>${esc(said)}</b></td><td>${esc(tb)}</td><td class="sm">${list
                  .slice(0, 6)
                  .map((u) => `${fmtDateShort(parseD(u.date))} ${u.outcome === 'reached' ? '✓' : '✗'}`)
                  .join(', ')}${list.length > 6 ? ' ...' : ''}</td>
        <td><select data-fxpick><option value="">pick a student...</option>${studs.map((x) => `<option>${esc(x)}</option>`).join('')}</select></td><td><button class="btn sm" data-fxsave>Save</button></td></tr>`;
              })
              .join('')}</tbody></table>`
          : `<p class="muted">Every name on ${esc(n)}'s tab matches a student. ✓</p>`;
        $$('#it_fx [data-fxsave]').forEach((btn) => {
          btn.onclick = async () => {
            const row = btn.closest('[data-fx]'),
              [mentor, said] = row.dataset.fx.split('|'),
              student = row.querySelector('[data-fxpick]').value;
            if (!student) return toast('Pick the student first.');
            await itCall({ action: 'it-alias-put', mentor, said, student });
            toast(`"${said}" now means ${student}.`);
            row.remove();
            IT.health = await itCall({ action: 'it-health' });
          };
        });
      } catch (e) {
        box.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
      }
    };
  });
}
async function itCompareTab(el) {
  const h = IT.health.health || {};
  el.innerHTML = `<p class="muted sm" style="margin-top:0">Planner vs. calendar, differences only.</p>
    <div class="row" style="gap:6px;flex-wrap:wrap">${(h.plannerMentors || []).map((n) => `<button class="btn" data-cmp="${esc(n)}">${esc(n)}</button>`).join('')}</div><div id="it_cmp" style="margin-top:10px"></div>`;
  $$('#it_body [data-cmp]').forEach((b) => {
    b.onclick = async () => {
      const n = b.dataset.cmp,
        box = $('#it_cmp');
      box.innerHTML = `<p class="muted">Reading ${esc(n)}'s planner tab and calendar (can take 20 seconds)...</p>`;
      try {
        const r = await itPlannerRead(n),
          out = (v) => (v === 'reached' ? 'came in' : "didn't come in");
        const sheet = new Map((r.md.calls || []).map((c) => [plNorm(c.student) + '|' + c.date, c]));
        const plan = new Map(Object.values(r.now).map((v) => [plNorm(v.name) + '|' + v.date, v]));
        const onlyPlan = [...plan].filter(([k]) => !sheet.has(k)).map(([, v]) => v),
          onlyCal = [...sheet].filter(([k]) => !plan.has(k)).map(([, c]) => c);
        const differ = [...plan]
          .filter(
            ([k, v]) => sheet.has(k) && (/^came/i.test(sheet.get(k).result) ? 'reached' : 'no-show') !== v.outcome,
          )
          .map(([k, v]) => [v, sheet.get(k)]);
        const list = (t, arr, f) =>
          `<h4>${t} <span class="muted">(${arr.length})</span></h4>${
            arr.length
              ? `<table class="team-tbl"><tbody>${arr
                  .sort((a, b) => (a.date || a[0].date).localeCompare(b.date || b[0].date))
                  .slice(0, 300)
                  .map(f)
                  .join('')}</tbody></table>`
              : '<p class="muted sm">None ✓</p>'
          }`;
        box.innerHTML = `<div class="muted sm">Planner: ${plan.size} pull-outs · Calendar/team Sheet: ${sheet.size} · same: ${plan.size - onlyPlan.length - differ.length} · unmatched names on the planner: ${r.unknown.length}</div>
        ${list('On the planner Sheet, not on the calendar', onlyPlan, (v) => `<tr><td>${fmtDateShort(parseD(v.date))}</td><td>${esc(v.name)}</td><td>${out(v.outcome)}</td></tr>`)}
        ${list('On the calendar, not on the planner Sheet', onlyCal, (c) => `<tr><td>${fmtDateShort(parseD(c.date))}</td><td>${esc(c.student)}</td><td>${esc(c.result)}</td></tr>`)}
        ${list('Different result', differ, ([v, c]) => `<tr><td>${fmtDateShort(parseD(v.date))}</td><td>${esc(v.name)}</td><td>planner: ${out(v.outcome)}</td><td>calendar: ${esc(c.result)}</td></tr>`)}
        <div class="muted sm">Pull-outs logged only in the calendar show in the second list.</div>`;
      } catch (e) {
        box.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
      }
    };
  });
}
async function itAccountsTab(el) {
  el.innerHTML = '<p class="muted">Loading...</p>';
  let r;
  try {
    r = await itCall({ action: 'it-devices' });
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || (el.dataset.tab && el.dataset.tab !== 'accounts')) return; // closed or moved to another tab while loading
  const names = [...new Set((IT.health.users || []).map((u) => u.name))].sort();
  el.innerHTML = `<h4 style="margin-top:0">Signed-in devices</h4>
    ${r.devices.length ? `<table class="team-tbl"><thead><tr><th>Mentor</th><th>Device</th><th>Signed in</th><th>Last used</th><th></th></tr></thead><tbody>${r.devices.map((d) => `<tr data-dv="${esc(d.name)}|${esc(d.dev)}"><td><b>${esc(d.name)}</b></td><td>${esc(d.device)}</td><td class="sm">${esc(itAgo(d.at))}</td><td class="sm">${esc(itAgo(d.last))}</td><td><button class="btn sm" data-dvout>Sign out</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No one is signed in.</p>'}
    <div class="muted sm">Signs out just that device.</div>
    <h4>Logins</h4>${names.length ? `<div class="an-list">${names.map((n) => `<div class="an-item" data-acc="${esc(n)}"><b>${esc(n)}</b><span><button class="btn sm" data-accout>Sign out everywhere</button> <button class="btn sm" data-accnew>New passcode</button></span></div>`).join('')}</div>` : '<p class="muted">No logins yet.</p>'}
    <div id="it_accmsg" class="sm" style="margin-top:6px"></div>`;
  $$('#it_body [data-dvout]').forEach((b) => {
    b.onclick = async () => {
      const [name, dev] = b.closest('[data-dv]').dataset.dv.split('|');
      if (!confirm(`Sign ${name} out on this device?`)) return;
      try {
        await itCall({ action: 'it-device-out', name, dev });
        toast('Signed out that device.');
        itAccountsTab(el);
      } catch (e) {
        toast(e.message);
      }
    };
  });
  $$('#it_body [data-accout]').forEach((b) => {
    b.onclick = async () => {
      const n = b.closest('[data-acc]').dataset.acc;
      if (!confirm(`Sign ${n} out on every device? Their passcode still works.`)) return;
      await itCall({ action: 'user-signout', name: n });
      toast(`${n} is signed out everywhere.`);
      itAccountsTab(el);
    };
  });
  $$('#it_body [data-accnew]').forEach((b) => {
    b.onclick = async () => {
      const n = b.closest('[data-acc]').dataset.acc;
      if (!confirm(`Make a new passcode for ${n}? The old one stops working and they're signed out.`)) return;
      const r2 = await itCall({ action: 'user-new', name: n });
      $('#it_accmsg').innerHTML =
        `New passcode for <b>${esc(n)}</b>: <code style="font-size:16px">${esc(r2.passcode)}</code> (give it to them; it isn't shown again)`;
    };
  });
}
async function itSecurityTab(el) {
  el.innerHTML = '<p class="muted">Loading...</p>';
  let r;
  try {
    r = await itCall({ action: 'it-security' });
  } catch (e) {
    el.innerHTML = `<p style="color:var(--red)">${esc(e.message)}</p>`;
    return;
  }
  if (!el.isConnected || (el.dataset.tab && el.dataset.tab !== 'security')) return; // closed or moved to another tab while loading
  const gen = () => {
    const w = [
      'river',
      'maple',
      'cedar',
      'lumen',
      'harbor',
      'willow',
      'aspen',
      'comet',
      'ember',
      'quartz',
      'falcon',
      'meadow',
    ];
    const p = () => w[crypto.getRandomValues(new Uint32Array(1))[0] % w.length];
    return `${p()}-${p()}-${100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)}`;
  };
  el.innerHTML = `${r.locked ? '<p style="color:var(--red)"><b>Code sign-ins are paused right now</b> (20 wrong codes in 15 minutes).</p>' : ''}
    <h4 style="margin-top:0">Change a code</h4>
    <div class="row" style="gap:6px;flex-wrap:wrap"><select id="cd_which"><option value="boss">Admin code</option><option value="it">I.T. code</option></select><input id="cd_new" style="width:240px" placeholder="new code (10+ characters)"><button class="btn" id="cd_gen">Make one</button><button class="btn primary" id="cd_go">Change it</button></div>
    
    ${
      r.codeChanges.length
        ? `<div class="muted sm" style="margin-top:4px">Changed before: ${r.codeChanges
            .slice()
            .reverse()
            .map((x) => `${x.which === 'it' ? 'I.T.' : 'admin'} ${esc(itAgo(x.at))}`)
            .join(' · ')}</div>`
        : ''
    }
    <h4>Wrong codes and passcodes</h4>
    ${r.log.length ? `<table class="team-tbl"><thead><tr><th>When</th><th>What</th><th>Name typed</th><th></th></tr></thead><tbody>${r.log.map((x) => `<tr><td class="sm">${esc(itAgo(x.at))}</td><td>${esc(x.what)}</td><td>${esc(x.name || '–')}</td><td class="sm" style="color:var(--red)">${esc(x.note)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No wrong tries. ✓</p>'}
    <div class="muted sm">A few are normal. Lots in a row = someone guessing.</div>`;
  $('#cd_gen').onclick = () => {
    $('#cd_new').value = gen();
  };
  $('#cd_go').onclick = async () => {
    const which = $('#cd_which').value,
      code = $('#cd_new').value.trim();
    if (!confirm(`Change the ${which === 'it' ? 'I.T.' : 'admin'} code to "${code}"? Write it down first.`)) return;
    try {
      await itCall({ action: 'it-code-set', which, newCode: code });
      if (which === 'it') {
        const c = syncCfg();
        c.code = code;
        store.set(SYNC_KEY, JSON.stringify(c));
      }
      toast(`${which === 'it' ? 'I.T.' : 'Admin'} code changed.`, { duration: 8000 });
      itSecurityTab(el);
    } catch (e) {
      toast(e.message, { duration: 8000 });
    }
  };
}
async function itMaintenance(st) {
  const ms = IT.ms,
    c = st.counts || {};
  const synced = new Set((st.mentors || []).map((m) => m.name.toLowerCase()));
  const logins = new Map((st.users || []).map((u) => [u.name.toLowerCase(), u]));
  const names = [...new Set([...(st.mentors || []).map((m) => m.name), ...(st.users || []).map((u) => u.name)])].sort(
    (a, b) => a.localeCompare(b),
  );
  $('#it_body').innerHTML = `
    <h4 style="margin:0 0 4px">Heads-up on everyone's screen</h4>
    <div class="row" style="gap:6px;flex-wrap:wrap"><input id="nt_text" maxlength="300" style="flex:1;min-width:220px" value="I'm updating the calendar. Save your work, it may refresh."><label class="row" style="gap:4px;align-items:center"><span class="muted sm">Update takes</span><input id="nt_dur" type="number" min="1" max="600" placeholder="?" style="width:60px"><span class="muted sm">min</span></label><label class="row" style="gap:4px;align-items:center"><span class="muted sm">Show for</span><input id="nt_min" type="number" min="1" max="1440" value="30" style="width:70px"><span class="muted sm">min</span></label><button class="btn primary" id="nt_send">Show it</button><button class="btn" id="nt_clear">Take it down</button></div>
    <div class="muted sm" id="nt_state">Pops up on every open page within a minute. With "Update takes" filled in, it stays up for that long; otherwise for "Show for".</div>
    <h4 style="margin:14px 0 4px">Everyone's calendars</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="it_reload">Refresh everyone</button><span class="muted sm">Every open page reloads within a minute.</span></div>
    <h4 style="margin:14px 0 4px">Export / import everything</h4>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="it_export">Download everything (.json)</button><label class="btn">Import a file...<input type="file" id="it_import" accept=".json" hidden></label></div>
    <div class="muted sm">Everything except passcodes. Importing replaces the team Sheet (backed up first).</div>
    <h4 style="margin:14px 0 4px">New school year</h4>
    <div class="it-danger"><label class="row"><input type="checkbox" id="yr_keep" checked> Keep each mentor's students (just clear their pull-outs and dates)</label>
      <div class="row" style="gap:8px;margin-top:6px"><input id="yr_confirm" placeholder='type NEW YEAR to confirm' style="width:200px"><button class="btn" id="yr_go" style="color:var(--red)">Start the new year</button></div>
      <div class="muted sm">Saves a "year end" backup to Drive, then clears pull-outs, sent events, notes and mentors' sync info${''} on the team Sheet. Each mentor's calendar clears last year's pull-outs the next time it opens. Logins, planners, name fixes and Google Calendar links stay. Point the planner reader at next year's Sheet when it exists.</div></div>
    <h4 style="margin:14px 0 4px">On the team Sheet</h4><div class="muted sm">${['Students', 'Pull-outs', 'Mentors', 'Announcements', 'Logins'].map((k) => `${k} <b>${c[k] || 0}</b>`).join(' · ')}</div>
    <h4 style="margin:12px 0 4px">Mentors</h4>
    ${
      names.length
        ? `<table class="team-tbl"><thead><tr><th>Mentor</th><th>Login</th><th>Last synced</th><th>Students</th><th>Pull-outs</th><th></th></tr></thead><tbody>
    ${names
      .map((n) => {
        const m = (st.mentors || []).find((x) => x.name === n),
          u = logins.get(n.toLowerCase());
        return `<tr data-itn="${esc(n)}"><td><b>${esc(n)}</b></td><td>${u ? (u.devices ? `yes · ${u.devices} device${u.devices > 1 ? 's' : ''}` : 'passcode made, not used') : '<span style="color:var(--peach)">none</span>'}</td>
      <td>${m ? esc(syncWhen(m.last)) : '–'}</td><td>${m ? m.students : '–'}</td><td>${m ? m.calls : '–'}</td>
      <td>${m ? '<button class="btn sm" data-itrm>Remove synced data</button>' : ''}</td></tr>`;
      })
      .join('')}</tbody></table>
    <div class="muted sm">"Remove synced data" clears their rows from the Sheet. Their login stays.</div>`
        : '<p class="muted">Nothing on the Sheet yet.</p>'
    }
    <h4 style="margin:14px 0 4px">Planners</h4>
    <div class="muted sm">Starting students and history for each mentor.</div>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:6px 0">${(st.planners || []).map((n) => `<span class="pl-chip" data-pln="${esc(n)}">${esc(n)} <button class="linkbtn" data-pldel title="Delete this planner">✕</button></span>`).join('') || '<span class="muted sm">None yet.</span>'}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn">Upload a planner (Excel/PDF)<input type="file" id="it_plfile" accept=".xlsx,.pdf" hidden></label>
      <span class="muted sm">or let</span><input id="it_uses_name" placeholder="mentor" style="width:110px"><span class="muted sm">work with</span><input id="it_uses_of" placeholder="whose students" style="width:130px"><button class="btn" id="it_uses_go">Save</button></div>
    <h4 style="margin:14px 0 4px">Backups</h4>
    <div class="it-bk">
      <div class="row" style="gap:8px;flex-wrap:wrap">${st.nightly ? '<b style="color:var(--green)">Nightly backup is on</b>' : st.version >= 6 ? '<b style="color:var(--peach)">Nightly backup is off</b> <button class="btn sm" id="it_nightly">Turn on</button>' : '<b style="color:var(--peach)">Nightly backup needs script v6</b>'}
        <span class="muted sm">${st.lastBackup ? 'Last saved ' + esc(syncWhen(st.lastBackup)) : 'No backups yet'}${st.lastBackupError ? ` · <span style="color:var(--red)">last try failed: ${esc(st.lastBackupError)}</span>` : ''}</span></div>
      <div class="muted sm">Saved every night around 2 AM to Drive (last 30 kept). Restoring backs up first, and passcodes stay.</div>
      <div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap">${st.version >= 6 ? '<button class="btn" id="it_bknow">Back up now</button><button class="btn" id="it_bklist">Restore a backup...</button>' : ''}<button class="btn" id="it_backup">Download a copy (.json)</button></div>
      <div id="it_bks"></div>
    </div>
    <h4 style="margin:14px 0 4px;color:var(--red)">Start over</h4>
    <div class="it-danger">
      <label class="row"><input type="checkbox" value="data"> All synced students, pull-outs and the mentors list</label>
      <label class="row"><input type="checkbox" value="announcements"> All sent events and reminders</label>
      <label class="row"><input type="checkbox" value="logins"> All mentor logins (everyone needs a new passcode)</label>
      <label class="row"><input type="checkbox" value="planners"> All planners</label>
      <div class="row" style="gap:8px;margin-top:6px"><input id="it_confirm" placeholder='type CLEAR to confirm' style="width:180px"><button class="btn" id="it_wipe" style="color:var(--red)">Clear checked</button></div>
      
    </div>
    <div id="it_msg" class="muted sm"></div>`;
  const msg = (t, bad) => {
    $('#it_msg').innerHTML = bad ? `<span style="color:var(--red)">${esc(t)}</span>` : esc(t);
  };
  $('#nt_send').onclick = async () => {
    let t = $('#nt_text').value.trim();
    if (!t) return $('#nt_text').focus();
    const dur = Math.round(+$('#nt_dur').value || 0);
    if (dur > 0) t = `${t.replace(/[.\s]+$/, '')}. It should take about ${dur} minute${dur === 1 ? '' : 's'}.`;
    try {
      const r = await itCall({
        action: 'it-notice-set',
        text: t,
        minutes: dur > 0 ? dur : Math.max(1, Math.min(1440, Math.round(+$('#nt_min').value || 30))),
      });
      if (r.error) throw new Error(r.error);
      toast('Sent. Everyone sees it within a minute.');
      $('#nt_state').textContent =
        'Showing now, until ' +
        new Date(r.notice.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) +
        '.';
    } catch (e) {
      toast(/Unknown action/.test(e.message) ? 'The team script needs updating first (v43).' : e.message);
    }
  };
  $('#nt_clear').onclick = async () => {
    try {
      await itCall({ action: 'it-notice-set', text: '' });
      toast('Taken down.');
      $('#nt_state').textContent = 'Nothing showing.';
    } catch (e) {
      toast(e.message);
    }
  };
  $('#it_reload').onclick = async () => {
    if (!confirm('Reload every open calendar and admin page to the newest version?')) return;
    try {
      await itCall({ action: 'it-force-reload' });
      toast('Sent. Open calendars reload within a minute.');
    } catch (e) {
      msg(e.message, true);
    }
  };
  $('#it_export').onclick = async () => {
    try {
      const r = await itCall({ action: 'it-export' });
      downloadText(`Reginald export ${ymd(new Date())}.json`, JSON.stringify(r.data), 'application/json');
      msg('Downloaded.');
    } catch (e) {
      msg(e.message, true);
    }
  };
  $('#it_import').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    let data;
    try {
      data = JSON.parse(await f.text());
    } catch {
      return msg("That file isn't readable JSON.", true);
    }
    if (data && data.data && data.data.tabs) data = data.data;
    if (!data || !/^((Yes|OUR) Calendar|Reginald)$/.test(data.app) || !data.tabs)
      return msg("That file isn't an Reginald export or backup.", true);
    if (
      prompt(
        `Replace the team Sheet with "${f.name}" (made ${data.made || '?'})? The current state is saved to Drive first. Type IMPORT to confirm.`,
      ) !== 'IMPORT'
    )
      return msg('Import cancelled.');
    msg('Importing...');
    try {
      const r = await itCall({ action: 'it-import', data });
      await reseedTeam();
      toast(`Imported. Undo file in Drive: ${r.undo}`, { duration: 10000 });
      openIT('maint');
    } catch (err) {
      msg(err.message, true);
    }
  };
  $('#yr_go').onclick = async () => {
    if ($('#yr_confirm').value.trim().toUpperCase() !== 'NEW YEAR')
      return msg('Type NEW YEAR in the box to confirm.', true);
    msg('Saving a year-end backup and clearing...');
    try {
      const r = await itCall({ action: 'it-year-reset', keepRosters: $('#yr_keep').checked });
      await reseedTeam();
      toast(`New school year started. Last year is saved in Drive: ${r.saved}`, { duration: 12000 });
      openIT('maint');
    } catch (err) {
      msg(err.message, true);
    }
  };
  $$('#modal [data-itrm]').forEach((b) => {
    b.onclick = async () => {
      const n = b.closest('[data-itn]').dataset.itn;
      if (!confirm(`Take ${n}'s synced students and pull-outs off the team Sheet?`)) return;
      try {
        const r = await syncCall({ action: 'it-remove-mentor', name: n });
        await reseedTeam();
        toast(`Removed ${n}: ${r.removed.Students} students, ${r.removed['Pull-outs']} pull-outs.`);
        openIT('maint');
      } catch (e) {
        msg(e.message, true);
      }
    };
  });
  $$('#modal [data-pldel]').forEach((b) => {
    b.onclick = async () => {
      const n = b.closest('[data-pln]').dataset.pln;
      if (!confirm(`Delete ${n}'s planner from the Sheet?`)) return;
      try {
        await syncCall({ action: 'it-planner-del', name: n });
        await reseedTeam();
        openIT('maint');
      } catch (e) {
        msg(e.message, true);
      }
    };
  });
  $('#it_uses_go').onclick = async () => {
    const n = $('#it_uses_name').value.trim(),
      of = $('#it_uses_of').value.trim();
    if (!n || !of) return msg('Type both names, like "Abel" works with "Daisy".', true);
    try {
      await syncCall({ action: 'it-planner-put', name: n, planner: { uses: of } });
      toast(`${n} now gets ${of}'s students when signing in.`);
      openIT('maint');
    } catch (e) {
      msg(e.message, true);
    }
  };
  $('#it_plfile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    msg('Reading ' + f.name + '...');
    try {
      const buf = await f.arrayBuffer();
      const a = /\.pdf$/i.test(f.name) ? analyzePdf(await readPdfPages(buf)) : analyzeXlsx(await readXlsxSheets(buf));
      const roster = a.rosterTSV ? parseRoster(a.rosterTSV) : [];
      roster.forEach((s) => {
        s.period = fixPeriod(s.period);
        const m = (s.notes || '').match(/^\s*([A-Z][a-z]+)['’]s\b\s*(?:·\s*)?(.*)$/);
        if (m) {
          s.mentor = m[1];
          s.notes = m[2];
        }
      });
      const name = (prompt('Whose planner is this? (their first name)', fileMentor(f.name) || '') || '').trim();
      if (!name) return msg('Cancelled.');
      const own = roster
        .filter((s) => !s.mentor || s.mentor.toLowerCase() === name.toLowerCase())
        .map((s) => ({ ...s, mentor: name }));
      const ck = planCheckins(
        a.lines,
        own.map((s) => s.name),
      );
      const keep = new Set(own.map((s) => s.name));
      const PER = { 1: '08:00', 2: '09:00', 3: '10:00', 4: '11:00', L: '12:00', 5: '12:30', 6: '13:00', 7: '14:00' };
      const checkins = ck.checkins
        .filter((c) => keep.has(c.name))
        .map((c) => ({ date: c.date, time: PER[c.period] || '12:00', name: c.name, outcome: c.outcome }));
      if (!own.length) return msg("Couldn't find a student list in that file.", true);
      const r = await syncCall({ action: 'it-planner-put', name, planner: { roster: own, checkins } });
      toast(`Saved ${r.name}'s planner: ${r.students} students, ${r.calls} pull-outs.`, { duration: 8000 });
      await reseedTeam();
      openIT('maint');
    } catch (err) {
      msg("Couldn't read that file: " + err.message, true);
    }
  };
  if ($('#it_nightly'))
    $('#it_nightly').onclick = async () => {
      try {
        await syncCall({ action: 'it-nightly-on' });
        toast('Nightly backup is on.');
        openIT('maint');
      } catch (e) {
        msg(
          "Couldn't turn it on from here (" +
            e.message +
            '). In the Apps Script editor, pick installNightlyBackup and press Run once.',
          true,
        );
      }
    };
  if ($('#it_bknow'))
    $('#it_bknow').onclick = async () => {
      msg('Saving a backup...');
      try {
        const r = await syncCall({ action: 'it-backup-now' });
        toast('Backup saved: ' + r.name, { duration: 8000 });
        openIT('maint');
      } catch (e) {
        msg(e.message, true);
      }
    };
  if ($('#it_bklist'))
    $('#it_bklist').onclick = async () => {
      const box = $('#it_bks');
      box.innerHTML = '<p class="muted sm">Loading backups...</p>';
      try {
        const r = await syncCall({ action: 'it-backups' });
        if (!r.backups.length) {
          box.innerHTML = '<p class="muted sm">No backups yet.</p>';
          return;
        }
        box.innerHTML = `<div class="an-list" style="margin-top:6px">${r.backups
          .map((b) => {
            const d = new Date(b.made);
            return `<div class="an-item" data-bk="${esc(b.id)}"><span><b>${fmtDateShort(d)} ${fmtTime(d)}</b> <span class="muted sm">${esc((b.name.match(/\(([^)]+)\)\.json$/) || [])[1] || 'nightly')} · ${Math.max(1, Math.round(b.size / 1024))} KB</span></span><button class="btn sm" data-bkgo>Restore</button></div>`;
          })
          .join('')}</div>`;
        $$('#it_bks [data-bkgo]').forEach((btn) => {
          btn.onclick = async () => {
            const row = btn.closest('[data-bk]'),
              when = row.querySelector('b').textContent;
            if (
              prompt(
                `Put the team Sheet back to how it was on ${when}?\n\nEverything synced since then is replaced (mentors' calendars send their latest again on their next sync). Type RESTORE to confirm.`,
              ) !== 'RESTORE'
            )
              return msg('Restore cancelled.');
            msg('Restoring...');
            try {
              const x = await syncCall({ action: 'it-restore', id: row.dataset.bk });
              await reseedTeam();
              toast(`Restored to ${x.from}. The old version was saved too.`, { duration: 10000 });
              openIT('maint');
            } catch (e) {
              msg(e.message, true);
            }
          };
        });
      } catch (e) {
        box.innerHTML = `<p class="sm" style="color:var(--red)">${esc(e.message)}</p>`;
      }
    };
  $('#it_backup').onclick = async () => {
    try {
      const r = await syncCall({ action: 'it-backup' });
      downloadText(`Reginald team backup ${ymd(new Date())}.json`, JSON.stringify(r, null, 1), 'application/json');
      msg('Backup downloaded.');
    } catch (e) {
      msg(e.message, true);
    }
  };
  $('#it_wipe').onclick = async () => {
    const what = $$('#modal .it-danger input[type=checkbox]:checked').map((x) => x.value);
    if (!what.length) return msg('Check what to clear first.', true);
    if ($('#it_confirm').value.trim() !== 'CLEAR') return msg('Type CLEAR in the box to confirm.', true);
    try {
      const r = await syncCall({ action: 'it-wipe', what });
      SY.annSig = null;
      await reseedTeam();
      toast(`Cleared: ${r.cleared.join(', ')}`, { duration: 8000 });
      openIT('maint');
    } catch (e) {
      msg(e.message, true);
    }
  };
}

// after cleaning the Sheet: rebuild this computer's team view from the planners, then load what's left on the Sheet
async function reseedTeam() {
  await api('POST', 'team-clear', {});
  SY.seen?.clear();
  SY.annSig = null;
  SY.planLoaded = new Set();
  SY.planners = null;
  _mOwn = { key: null, val: null };
  await reload();
  await syncNow(true);
  await reload();
}
