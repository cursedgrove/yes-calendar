/*
 * sync/problem-reports.js
 * Problem reports to IT (steps before a problem + a screenshot).
 */
'use strict';

/* ---------- problem reports: the steps right before a problem, plus a picture of the screen, sent to IT ---------- */
const STEPS = [];
function step(kind, what) {
  try {
    STEPS.push([
      new Date().toTimeString().slice(0, 8),
      kind,
      String(what || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120),
    ]);
    if (STEPS.length > 30) STEPS.shift();
  } catch {
    /* never get in the way */
  }
}
document.addEventListener(
  'click',
  (e) => {
    const el = e.target.closest && e.target.closest('button,a,summary,label,[data-view],[role=button],.ev,td');
    if (!el) return;
    const inM = el.closest('#modal') ? (($('#modal h2') || {}).textContent || 'window') + ' → ' : '';
    step(
      'click',
      inM + (el.getAttribute('aria-label') || el.title || el.textContent || el.tagName).trim().slice(0, 70),
    );
  },
  true,
);
document.addEventListener(
  'change',
  (e) => {
    const t = e.target;
    if (t && t.tagName === 'SELECT')
      step(
        'pick',
        (t.closest('label,.set-row,.field')?.firstElementChild?.textContent || t.id || 'list').trim().slice(0, 40) +
          ': ' +
          (t.selectedOptions[0]?.textContent || ''),
      );
  },
  true,
);
addEventListener(
  'keydown',
  (e) => {
    // shortcuts only: nothing typed into a box is ever kept
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) {
      if (e.key === 'Enter' || e.key === 'Escape') step('key', e.key);
      return;
    }
    if (e.key.length === 1 || /^(Enter|Escape|Arrow\w+|Delete)$/.test(e.key))
      step('key', [e.ctrlKey && 'Ctrl', e.metaKey && 'Cmd', e.altKey && 'Alt', e.key].filter(Boolean).join('+'));
  },
  true,
);
function pageInfo() {
  const m = !$('#modalWrap')?.hidden && $('#modal h2')?.textContent;
  return [
    location.pathname.split('/').pop() || 'index.html',
    S && S.view ? S.view + ' view' : '',
    m ? 'window: ' + m : '',
    innerWidth + '×' + innerHeight,
  ]
    .filter(Boolean)
    .join(' · ');
}
// a picture of what's on screen (typed text and passwords are left out); '' if the browser can't
async function screenShot() {
  try {
    const W = innerWidth,
      H = innerHeight,
      sc = Math.min(1, 1100 / W),
      live = document.documentElement,
      root = live.cloneNode(true);
    const A = [live, ...live.querySelectorAll('*')],
      B = [root, ...root.querySelectorAll('*')];
    A.forEach((el, i) => {
      const c = B[i];
      if (!c) return;
      if ((el.scrollTop || el.scrollLeft) && el !== live && el !== document.body)
        [...c.children].forEach((k) => {
          k.style.transform = `translate(${-el.scrollLeft}px,${-el.scrollTop}px)`;
        });
      if (el.tagName === 'CANVAS' && el.id !== 'decor') {
        try {
          const im = document.createElement('img');
          im.src = el.toDataURL();
          im.style.cssText = `width:${el.offsetWidth}px;height:${el.offsetHeight}px`;
          c.replaceWith(im);
        } catch {
          /* not drawable */
        }
      } else if (el.tagName === 'SELECT' && c.options && c.options[el.selectedIndex])
        c.options[el.selectedIndex].setAttribute('selected', '');
    });
    root.querySelectorAll('script,#decor,iframe,video,object,embed').forEach((x) => x.remove());
    root.querySelectorAll('input,textarea').forEach((x) => {
      if (x.type !== 'checkbox' && x.type !== 'radio') {
        x.removeAttribute('value');
        x.textContent = '';
      }
    });
    root.style.width = W + 'px';
    root.style.height = H + 'px';
    root.style.overflow = 'hidden';
    const body = root.querySelector('body');
    if (body && scrollY) body.style.marginTop = -scrollY + 'px';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * sc);
    cv.height = Math.round(H * sc);
    const g = cv.getContext('2d');
    g.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    let q = 0.6,
      out = cv.toDataURL('image/jpeg', q);
    while (out.length > 240000 && q > 0.2) {
      q -= 0.12;
      out = cv.toDataURL('image/jpeg', q);
    }
    return out.length <= 260000 ? out : '';
  } catch {
    return '';
  }
}
// "IT fixed the problem you reported": checked every few minutes (script v32+)
let REP_NEWS_AT = 0;
async function reportNewsCheck() {
  if (typeof syncOn !== 'function' || !syncOn() || Date.now() - REP_NEWS_AT < 180000) return;
  REP_NEWS_AT = Date.now();
  try {
    const j = await syncCall({ action: 'report-news' });
    for (const x of (j && j.news) || []) showFixedBanner(x);
  } catch {
    /* older script: nothing to check */
  }
}
// a green bar at the top that stays until they press Got it
function showFixedBanner(x) {
  step('message', 'fixed: ' + (x.what || ''));
  let box = $('#fixBars');
  if (!box) {
    box = document.createElement('div');
    box.id = 'fixBars';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'fix-bar';
  el.innerHTML = `<span class="fix-ic">✓</span><div class="fix-tx"><b>Your problem was fixed</b>${x.what ? `<div class="fix-what">"${esc(String(x.what).slice(0, 90))}"</div>` : ''}${x.note ? `<div>${esc(x.note)}</div>` : ''}</div><button class="btn">Got it</button>`;
  el.querySelector('button').onclick = () => el.remove();
  box.appendChild(el);
}
setInterval(reportNewsCheck, 60000);
setTimeout(reportNewsCheck, 20000);
let REP_LAST_SHOT = 0;
async function sendReport(o, withShot) {
  try {
    if (!syncOn()) return false;
    const shot = withShot && Date.now() - REP_LAST_SHOT > 120000 ? await screenShot() : ''; // a picture at most every 2 minutes
    if (shot) REP_LAST_SHOT = Date.now();
    await syncCall({
      action: 'report-add',
      kind: o.kind || 'auto',
      where: o.where || '',
      message: String(o.message || '').slice(0, 300),
      note: String(o.note || '').slice(0, 1000),
      steps: STEPS.slice(-25),
      shot,
      page: pageInfo(),
      build: YES_BUILD,
      device: deviceName() + ' · ' + (document.title.match(/OUR Calendar[^·]*$/) || [''])[0],
    });
    return true;
  } catch {
    return false;
  }
}
// "Report a problem": the picture is taken first, so it shows the screen as it was, not this window
async function openReportProblem() {
  if (!syncOn()) return toast('Sign in first, then report the problem.');
  const shot = await screenShot();
  openModal(
    `<div class="m-head"><h2>Report a problem</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <label class="field"><span>What happened? What were you trying to do?</span><textarea id="rp_note" rows="4" style="width:100%" placeholder="Ex: I clicked Came in for Maria and nothing happened" autofocus></textarea></label>
    ${shot ? `<label class="row" style="gap:6px;align-items:flex-start"><input type="checkbox" id="rp_shot" checked> <span>Include a picture of my screen<br><img src="${shot}" alt="" style="max-width:100%;max-height:160px;border:1px solid var(--s1);border-radius:6px;margin-top:4px"></span></label>` : ''}
    <div class="muted sm">I'll also see your last few clicks so I can figure out what went wrong.</div>
  </div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" id="rp_send">Send to IT</button></div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#rp_send').onclick = async () => {
    const note = $('#rp_note').value.trim();
    if (!note) return $('#rp_note').focus();
    const b = $('#rp_send');
    b.disabled = true;
    b.textContent = 'Sending...';
    try {
      await syncCall({
        action: 'report-add',
        kind: 'manual',
        where: 'reported',
        message: note.slice(0, 120),
        note,
        steps: STEPS.slice(-25),
        shot: $('#rp_shot')?.checked ? shot : '',
        page: pageInfo(),
        build: YES_BUILD,
        device: deviceName() + ' · ' + (document.title.match(/OUR Calendar[^·]*$/) || [''])[0],
      });
      closeModal();
      toast('Sent to IT. Thanks!');
    } catch (e) {
      b.disabled = false;
      b.textContent = 'Send to IT';
      toast("Couldn't send: " + e.message);
    }
  };
}
async function syncCall(body, cfg = syncCfg()) {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(cfg.url || ''))
    throw new Error("Couldn't connect right now. Try again in a minute.");
  let r;
  // the admin sends the admin code; a mentor sends their name + the device key from signing in
  const auth =
    cfg.role === 'boss'
      ? { code: cfg.code, dev: devId() + '|' + deviceName(), be: cfg.be || '' }
      : { name: cfg.name, token: cfg.token };
  // plain text body = no CORS preflight; a request that never answers gives up after 2 minutes so syncing can't get stuck
  const ac = typeof AbortController === 'function' ? new AbortController() : null,
    tm = ac && setTimeout(() => ac.abort(), 120000);
  try {
    r = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ ...auth, ...body }), signal: ac?.signal });
  } catch {
    throw new Error(
      navigator.onLine === false ? 'No internet right now' : "Couldn't connect. Check your internet and try again.",
    );
  } finally {
    if (tm) clearTimeout(tm);
  }
  let j;
  try {
    j = await r.json();
  } catch {
    throw new Error("Couldn't connect right now. Try again in a minute.");
  }
  const noKey =
    cfg.role !== 'boss' &&
    (j.signedOut || j.error === 'Please sign in' || j.error === 'Wrong code') &&
    body.action !== 'login';
  if (noKey && typeof kickedOut === 'function') kickedOut(!j.signedOut);
  const bossOut = cfg.role === 'boss' && j.signedOut; // IT signed this admin computer out
  if (bossOut && typeof adminKicked === 'function') adminKicked();
  if (j.error)
    throw new Error(
      noKey
        ? 'You were signed out. Sign in again with your password.'
        : bossOut
          ? 'IT signed this computer out. Sign in again with the admin code.'
          : j.error,
    );
  return j;
}
function syncStatus() {
  const c = syncCfg();
  if (!c.url) return '';
  if (c.on === false) return 'off';
  if (SY.err) return 'problem';
  return SY.last ? fmtTime(SY.last) : '...';
}
// what a mentor sends: their own students (not ones that came from the Sheet) and those students' pull-outs
const stuAny = (id) => Mall().students.find((s) => s.id === id); // any student, not just the ones on screen
