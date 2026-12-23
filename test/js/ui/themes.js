/*
 * ui/themes.js
 * Color themes, seasonal decorations and the Theme button.
 */
'use strict';

/* ======================================================================== data helpers */
/* ======================================================================== color themes */
const THEMES = {
  iyt: {
    name: 'IYT',
    mode: 'latte',
    v: {
      base: '#ffffff',
      mantle: '#f5f5f7',
      crust: '#e6e6ee',
      s0: '#ececf2',
      s1: '#cfcfdc',
      s2: '#b1b1c4',
      o0: '#8a8aa2',
      o1: '#75758c',
      text: '#1b1b2e',
      sub: '#535369',
      sub1: '#33334b',
      blue: '#242667',
      red: '#c0392b',
      green: '#2e8b3a',
      peach: '#d9822b',
      yellow: '#c98a1e',
      mauve: '#6b4fa0',
      accent: '#242667',
      'on-accent': '#ffffff',
      topbar: '#242667',
      'topbar-text': '#ffffff',
      'today-bg': '#fff1da',
    },
  },
  classic: {
    name: 'Classic',
    mode: 'latte',
    v: {
      base: '#ffffff',
      mantle: '#f2f2f2',
      crust: '#e3e3e3',
      s0: '#e8e8e8',
      s1: '#c6c6c6',
      s2: '#a9a9a9',
      o0: '#8a8a8a',
      o1: '#777777',
      text: '#1f1f1f',
      sub: '#555555',
      sub1: '#333333',
      blue: '#2a6db0',
      red: '#c0392b',
      green: '#2e8b3a',
      peach: '#d9822b',
      yellow: '#b8860b',
      mauve: '#7b4fa0',
      'on-accent': '#ffffff',
      topbar: '#2f4a68',
      'topbar-text': '#ffffff',
      'today-bg': '#fff6cc',
    },
  },
  mocha: { name: 'Mocha (dark)', mode: 'mocha' },
  latte: { name: 'Latte (light)', mode: 'latte' },
  nord: {
    name: 'Nord (dark)',
    mode: 'mocha',
    v: {
      base: '#2e3440',
      mantle: '#292e39',
      crust: '#242933',
      s0: '#3b4252',
      s1: '#434c5e',
      s2: '#4c566a',
      o0: '#616e88',
      o1: '#7b88a1',
      text: '#eceff4',
      sub: '#d8dee9',
      sub1: '#e5e9f0',
      blue: '#88c0d0',
      red: '#bf616a',
      green: '#a3be8c',
      peach: '#d08770',
      yellow: '#ebcb8b',
      mauve: '#b48ead',
      'on-accent': '#2e3440',
    },
  },
  gruvbox: {
    name: 'Gruvbox (dark)',
    mode: 'mocha',
    v: {
      base: '#282828',
      mantle: '#1d2021',
      crust: '#141617',
      s0: '#3c3836',
      s1: '#504945',
      s2: '#665c54',
      o0: '#7c6f64',
      o1: '#928374',
      text: '#ebdbb2',
      sub: '#bdae93',
      sub1: '#d5c4a1',
      blue: '#83a598',
      red: '#fb4934',
      green: '#b8bb26',
      peach: '#fe8019',
      yellow: '#fabd2f',
      mauve: '#d3869b',
      'on-accent': '#282828',
    },
  },
  dracula: {
    name: 'Dracula (dark)',
    mode: 'mocha',
    v: {
      base: '#282a36',
      mantle: '#21222c',
      crust: '#191a21',
      s0: '#343746',
      s1: '#44475a',
      s2: '#565973',
      o0: '#6272a4',
      o1: '#7d8bb8',
      text: '#f8f8f2',
      sub: '#bfbfd0',
      sub1: '#dcdce6',
      blue: '#bd93f9',
      red: '#ff5555',
      green: '#50fa7b',
      peach: '#ffb86c',
      yellow: '#f1fa8c',
      mauve: '#ff79c6',
      'on-accent': '#282a36',
    },
  },
  solarized: {
    name: 'Solarized (light)',
    mode: 'latte',
    v: {
      base: '#fdf6e3',
      mantle: '#eee8d5',
      crust: '#e4ddc8',
      s0: '#e0dac6',
      s1: '#d3cbb4',
      s2: '#c5bda5',
      o0: '#93a1a1',
      o1: '#839496',
      text: '#586e75',
      sub: '#657b83',
      sub1: '#586e75',
      blue: '#268bd2',
      red: '#dc322f',
      green: '#859900',
      peach: '#cb4b16',
      yellow: '#b58900',
      mauve: '#6c71c4',
      'on-accent': '#ffffff',
    },
  },
  plain: {
    name: 'Plain (white)',
    mode: 'latte',
    v: {
      base: '#ffffff',
      mantle: '#f3f3f3',
      crust: '#e6e6e6',
      s0: '#e4e4e4',
      s1: '#cccccc',
      s2: '#b3b3b3',
      o0: '#999999',
      o1: '#888888',
      text: '#222222',
      sub: '#555555',
      sub1: '#333333',
      blue: '#2266cc',
      red: '#cc2222',
      green: '#228833',
      peach: '#dd6600',
      yellow: '#bb8800',
      mauve: '#7744aa',
      'on-accent': '#ffffff',
    },
  },
  auto: { name: 'Auto (match computer)', mode: 'auto' },
  christmas: {
    name: 'Christmas',
    season: true,
    mode: 'latte',
    v: {
      base: '#fffdf8',
      mantle: '#f6f1e7',
      crust: '#ebe3d2',
      s0: '#ece4d4',
      s1: '#d6cbb5',
      s2: '#bfb29a',
      o0: '#9a8f7b',
      o1: '#857a66',
      text: '#2b2118',
      sub: '#5c5044',
      sub1: '#3d3228',
      blue: '#1f6f43',
      red: '#c0392b',
      green: '#1f7a3a',
      peach: '#d9822b',
      yellow: '#c9a227',
      mauve: '#8e3b46',
      accent: '#c0392b',
      'on-accent': '#ffffff',
      topbar: '#1d4a2c',
      'topbar-text': '#ffffff',
      'today-bg': '#fde8e4',
    },
  },
  halloween: {
    name: 'Halloween',
    season: true,
    mode: 'mocha',
    v: {
      base: '#1c1622',
      mantle: '#16111b',
      crust: '#100c14',
      s0: '#2c2333',
      s1: '#3b2f44',
      s2: '#4c3d57',
      o0: '#6d5a7a',
      o1: '#857094',
      text: '#f3e9dc',
      sub: '#c9b8a6',
      sub1: '#e2d4c3',
      blue: '#ff8a1f',
      red: '#ff5a4d',
      green: '#9ccc4a',
      peach: '#ff8a1f',
      yellow: '#ffc94a',
      mauve: '#b07ae6',
      accent: '#ff8a1f',
      'on-accent': '#1c1622',
      topbar: '#2a1832',
      'topbar-text': '#ffd9b0',
      'today-bg': '#3a2416',
    },
  },
  spring: {
    name: 'Spring',
    season: true,
    mode: 'latte',
    v: {
      base: '#fbfff9',
      mantle: '#f1f8ee',
      crust: '#e3efdf',
      s0: '#e5efe1',
      s1: '#cddfc7',
      s2: '#b5ceae',
      o0: '#8fa889',
      o1: '#7a9374',
      text: '#24301f',
      sub: '#55654f',
      sub1: '#36432f',
      blue: '#4f9d69',
      red: '#d64f7a',
      green: '#4f9d69',
      peach: '#ee8a5c',
      yellow: '#c9a227',
      mauve: '#b06ab3',
      accent: '#d64f7a',
      'on-accent': '#ffffff',
      topbar: '#5a9e6f',
      'topbar-text': '#ffffff',
      'today-bg': '#fde6ef',
    },
  },
  summer: {
    name: 'Summer',
    season: true,
    mode: 'latte',
    v: {
      base: '#fffdf6',
      mantle: '#fdf5e2',
      crust: '#f6e9c9',
      s0: '#f3e8cd',
      s1: '#e3d3ac',
      s2: '#cdb98b',
      o0: '#a8946a',
      o1: '#937f57',
      text: '#1f2a33',
      sub: '#4d5a63',
      sub1: '#2f3b44',
      blue: '#0f86b3',
      red: '#e0533d',
      green: '#2f9e5b',
      peach: '#ff9f1c',
      yellow: '#e6a700',
      mauve: '#7a5cc7',
      accent: '#0f86b3',
      'on-accent': '#ffffff',
      topbar: '#0e7ea8',
      'topbar-text': '#ffffff',
      'today-bg': '#fff1c9',
    },
  },
  fall: {
    name: 'Fall',
    season: true,
    mode: 'latte',
    v: {
      base: '#fffaf3',
      mantle: '#f8eee0',
      crust: '#eedcc4',
      s0: '#efe2cf',
      s1: '#dcc8aa',
      s2: '#c6ad88',
      o0: '#a08866',
      o1: '#8a7253',
      text: '#2e2117',
      sub: '#5f4a38',
      sub1: '#3f2f22',
      blue: '#b5541c',
      red: '#b8331f',
      green: '#6b7f2a',
      peach: '#d9822b',
      yellow: '#c48a12',
      mauve: '#8e4b5e',
      accent: '#b5541c',
      'on-accent': '#ffffff',
      topbar: '#6e3418',
      'topbar-text': '#fff3e0',
      'today-bg': '#fde6cc',
    },
  },
  winter: {
    name: 'Winter',
    season: true,
    mode: 'latte',
    v: {
      base: '#f9fcff',
      mantle: '#eef4fa',
      crust: '#dfe8f2',
      s0: '#e2eaf3',
      s1: '#c7d4e3',
      s2: '#aebfd3',
      o0: '#8798ad',
      o1: '#728499',
      text: '#1c2733',
      sub: '#4b5a6b',
      sub1: '#2c3a4a',
      blue: '#2f6fae',
      red: '#c0392b',
      green: '#2e8b6a',
      peach: '#d9822b',
      yellow: '#b8860b',
      mauve: '#6d5bb5',
      accent: '#2f6fae',
      'on-accent': '#ffffff',
      topbar: '#24496f',
      'topbar-text': '#ffffff',
      'today-bg': '#e3f0fc',
    },
  },
  seasonal: { name: 'Seasonal (changes with the time of year)', mode: 'season' },
  // Abel's private theme: only offered (and only applied) when Abel is signed in, or on the IT page
  japan: {
    name: 'Japanese Horror (private)',
    priv: true,
    season: true,
    mode: 'mocha',
    v: {
      base: '#0f1213',
      mantle: '#0a0c0d',
      crust: '#060708',
      s0: '#1a1f20',
      s1: '#272d2e',
      s2: '#343c3d',
      o0: '#4f595a',
      o1: '#667170',
      text: '#cdd3cb',
      sub: '#8d978f',
      sub1: '#adb6ae',
      blue: '#5a8580',
      red: '#a31d1d',
      green: '#62804f',
      peach: '#a65b2a',
      yellow: '#9e8c4c',
      mauve: '#705b7a',
      accent: '#8f1515',
      'on-accent': '#ece5da',
      topbar: '#060808',
      'topbar-text': '#b7c0b8',
      'today-bg': '#1f0c0d',
    },
  },
};
// who gets the private themes: Abel's own sign-in, or the IT page (his)
function privThemeOK() {
  try {
    if (window.YES_ADMIN && window.YES_ADMIN.it) return true;
    const f = (x) =>
      String(x || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)[0];
    const L = typeof loginInfo === 'function' && loginInfo();
    if (L && !L.sample && f(L.name) === 'abel') return true;
    return !IS_ADMIN && f(syncCfg().name) === 'abel';
  } catch {
    return false;
  }
}
const themeOK = (k) => !!THEMES[k] && (!THEMES[k].priv || privThemeOK());
// which seasonal theme fits a date: winter Jan-Feb, spring Mar-May, summer Jun-Aug, fall Sep & Nov, Halloween in October, Christmas in December (through Jan 6)
function seasonFor(d = new Date()) {
  const m = d.getMonth() + 1,
    day = d.getDate();
  if (m === 12 || (m === 1 && day <= 6)) return 'christmas';
  if (m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  if (m === 10 || (m === 11 && day === 1)) return 'halloween';
  return 'fall'; // September and November
}
const themeKey = () =>
  S.settings.theme === 'seasonal' ? seasonFor() || 'iyt' : themeOK(S.settings.theme) ? S.settings.theme : 'mocha';
const THEME_VARS = [
  'topbar',
  'topbar-text',
  'today-bg',
  'base',
  'mantle',
  'crust',
  's0',
  's1',
  's2',
  'o0',
  'o1',
  'text',
  'sub',
  'sub1',
  'blue',
  'red',
  'green',
  'peach',
  'yellow',
  'mauve',
  'on-accent',
  'accent',
];
const CUSTOM_COLORS = [
  ['accent', 'Accent'],
  ['topbar', 'Top bar'],
  ['base', 'Background'],
  ['mantle', 'Sidebar'],
  ['s0', 'Buttons'],
  ['text', 'Text'],
];

function applyTheme() {
  if (S.settings.theme === 'classic' && !store.get('yes.iytSet.' + LS_KEY)) {
    S.settings.theme = 'iyt';
    setTimeout(() => saveSettings({ theme: 'iyt' }), 0);
  } // the old default moves to IYT once
  const key = themeKey(),
    t = THEMES[key] || THEMES.mocha,
    root = document.documentElement;
  let mode = t.mode;
  if (mode === 'auto') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'latte' : 'mocha';
  root.dataset.theme = mode;
  root.dataset.skin = key;
  root.dataset.season = t.season ? key : '';
  root.dataset.decor = S.settings.decor || 'animated';
  for (const k of THEME_VARS) root.style.removeProperty('--' + k);
  for (const [k, v] of Object.entries(t.v || {})) root.style.setProperty('--' + k, v);
  const c = S.settings.colors || {};
  for (const [k, v] of Object.entries(c)) if (/^#[0-9a-f]{6}$/i.test(v)) root.style.setProperty('--' + k, v);
  if (c.blue && !c.accent) root.style.setProperty('--accent', c.blue);
  const meta = $('meta[name=theme-color]');
  if (meta) meta.content = cssColorHex('--mantle');
  startDecor(t.season ? key : '', S.settings.decor || 'animated');
}

/* ---------- seasonal decorations: falling snow, leaves and bats, petals, summer bubbles (animated or still) ----------
 * The drawing runs in a background worker (OffscreenCanvas) when the browser has one, so syncing or drawing
 * the calendar can't make it stutter. Emoji are drawn once into small pictures and reused every frame.
 * decorEngine must not use anything outside itself: the same code runs in the worker and, as a fallback, here. */
const DECOR = { run: 0, kind: '', mode: '', light: null, eng: null, worker: null, cv: null };
function decorEngine(cv, o) {
  const ctx = cv.getContext('2d');
  let W = o.w,
    H = o.h,
    dpr = o.dpr,
    light = o.light,
    hidden = false,
    stopped = false,
    raf = 0;
  const R = (a, b) => a + Math.random() * (b - a),
    pick = (p) => p[Math.floor(Math.random() * p.length)];
  const frame =
    typeof requestAnimationFrame === 'function'
      ? (f) => requestAnimationFrame(f)
      : (f) => setTimeout(() => f(performance.now()), 16);
  const unframe = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout;
  const kinds = {
    christmas: {
      n: 55,
      make: () => ({
        t: Math.random() < 0.18 ? '❄' : 'dot',
        r: R(1.5, 3.6),
        vy: R(0.35, 1.1),
        vx: R(-0.3, 0.3),
        sway: R(0.4, 1.4),
        a: R(0.45, 0.9),
        s: R(12, 20),
      }),
    },
    halloween: {
      n: 16,
      make: () => ({
        t: Math.random() < 0.35 ? '🦇' : Math.random() < 0.5 ? '🍂' : '🎃',
        vy: R(0.25, 0.7),
        vx: R(-0.6, 0.6),
        sway: R(0.6, 1.8),
        a: R(0.35, 0.7),
        s: R(14, 22),
        rot: R(0, 6),
        vr: R(-0.02, 0.02),
      }),
    },
    spring: {
      n: 22,
      make: () => ({
        t: Math.random() < 0.8 ? '🌸' : '🦋',
        vy: R(0.3, 0.8),
        vx: R(0.1, 0.6),
        sway: R(0.6, 1.6),
        a: R(0.4, 0.75),
        s: R(12, 18),
        rot: R(0, 6),
        vr: R(-0.02, 0.02),
      }),
    },
    fall: {
      n: 22,
      make: () => ({
        t: pick(['🍂', '🍁']),
        vy: R(0.3, 0.8),
        vx: R(-0.4, 0.4),
        sway: R(0.8, 2),
        a: R(0.45, 0.8),
        s: R(13, 20),
        rot: R(0, 6),
        vr: R(-0.025, 0.025),
      }),
    },
    winter: {
      n: 60,
      make: () => ({
        t: Math.random() < 0.15 ? '❄' : 'dot',
        r: R(1.5, 3.4),
        vy: R(0.35, 1),
        vx: R(-0.3, 0.3),
        sway: R(0.4, 1.4),
        a: R(0.45, 0.9),
        s: R(12, 20),
      }),
    },
    japan: {
      n: 40,
      make: () => ({
        t: 'dot',
        r: R(0.6, 1.6),
        vy: R(0.08, 0.3),
        vx: R(-0.15, 0.15),
        sway: R(0.3, 1.2),
        a: R(0.08, 0.3),
        s: 12,
      }),
    }, // drifting dust in the dark
    summer: {
      n: 24,
      make: () => ({
        t: Math.random() < 0.12 ? '☀️' : 'bubble',
        r: R(3, 9),
        vy: -R(0.25, 0.7),
        vx: R(-0.2, 0.2),
        sway: R(0.4, 1.2),
        a: R(0.25, 0.5),
        s: R(14, 20),
      }),
    },
  };
  const K = kinds[o.kind];
  if (!K) return null;
  // emoji pictures, made once per emoji + size (+ light/dark for the snowflake)
  const sprites = new Map();
  const newCanvas = (w, h) => {
    if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  function sprite(t, s) {
    const key = t + '|' + s + '|' + (t === '❄' ? light : '') + '|' + dpr;
    let sp = sprites.get(key);
    if (sp) return sp;
    const px = Math.ceil(s * 1.5 * dpr),
      c = newCanvas(px, px),
      g = c.getContext('2d');
    g.font = `${s * dpr}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = t === '❄' && light ? '#7fb0dc' : '#fff';
    g.fillText(t, px / 2, px / 2);
    sp = { c, w: px / dpr };
    sprites.set(key, sp);
    return sp;
  }
  const ps = Array.from({ length: Math.round(K.n * Math.min(1.5, W / 1300)) }, () => {
    const p = { ...K.make(), x: R(0, W), y: R(0, H), ph: R(0, 6.28) };
    p.s = Math.round(p.s); // whole sizes so the pictures get reused
    return p;
  });
  function size() {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    const dot = light ? '#9fc3e3' : '#ffffff';
    for (const p of ps) {
      ctx.globalAlpha = p.a;
      if (p.t === 'dot') {
        ctx.fillStyle = dot;
        ctx.beginPath();
        ctx.arc(p.x + Math.sin(t / 900 + p.ph) * 6 * p.sway, p.y, p.r, 0, 6.28);
        ctx.fill();
      } else if (p.t === 'bubble') {
        ctx.strokeStyle = '#4fb3d9';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x + Math.sin(t / 1100 + p.ph) * 5 * p.sway, p.y, p.r, 0, 6.28);
        ctx.stroke();
      } else {
        const sp = sprite(p.t, p.s),
          x = p.x + Math.sin(t / 1000 + p.ph) * 8 * p.sway;
        if (p.rot != null) {
          ctx.save();
          ctx.translate(x, p.y);
          ctx.rotate(p.rot);
          ctx.drawImage(sp.c, -sp.w / 2, -sp.w / 2, sp.w, sp.w);
          ctx.restore();
        } else ctx.drawImage(sp.c, x - sp.w / 2, p.y - sp.w / 2, sp.w, sp.w);
      }
    }
    ctx.globalAlpha = 1;
  }
  let last = 0;
  function tick(now) {
    if (stopped) return;
    // move by the real time passed (so a slow frame doesn't slow the fall), but don't jump after a long pause
    const dt = last ? Math.min(2.5, (now - last) / 16.667) : 1;
    last = now;
    if (!hidden) {
      for (const p of ps) {
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.rot != null) p.rot += p.vr * dt;
        if (p.vy > 0 && p.y > H + 20) {
          p.y = -20;
          p.x = R(0, W);
        }
        if (p.vy < 0 && p.y < -20) {
          p.y = H + 20;
          p.x = R(0, W);
        }
        if (p.x > W + 30) p.x = -30;
        if (p.x < -30) p.x = W + 30;
      }
      draw(now);
    } else last = 0;
    raf = frame(tick);
  }
  size();
  if (o.mode === 'still') draw(0);
  else raf = frame(tick);
  return {
    resize(w, h, d) {
      W = w;
      H = h;
      if (d && d !== dpr) {
        dpr = d;
        sprites.clear();
      }
      size();
      if (o.mode === 'still') draw(0);
    },
    light(v) {
      light = v;
      if (o.mode === 'still') draw(0);
    },
    hidden(v) {
      hidden = v;
    },
    stop() {
      stopped = true;
      unframe(raf);
    },
  };
}
// the worker: runs decorEngine on the canvas handed to it
function decorWorker() {
  if (DECOR.worker !== null) return DECOR.worker;
  DECOR.worker = false;
  try {
    if (typeof OffscreenCanvas !== 'function' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false;
    const src = `'use strict';const decorEngine=${decorEngine.toString()};let eng=null;
      onmessage=(e)=>{const m=e.data;if(m.go){eng&&eng.stop();eng=decorEngine(m.canvas,m.o);return}
      if(!eng)return;if(m.resize)eng.resize(m.w,m.h,m.dpr);if('light' in m)eng.light(m.light);if('hidden' in m)eng.hidden(m.hidden);if(m.stop){eng.stop();eng=null}};`;
    DECOR.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  } catch {
    DECOR.worker = false;
  }
  return DECOR.worker;
}
const decorSend = (m) => {
  if (DECOR.eng === 'worker') DECOR.worker && DECOR.worker.postMessage(m);
  else if (DECOR.eng) {
    if (m.resize) DECOR.eng.resize(m.w, m.h, m.dpr);
    if ('light' in m) DECOR.eng.light(m.light);
    if ('hidden' in m) DECOR.eng.hidden(m.hidden);
  }
};
let decorListening = false;
function startDecor(kind, mode) {
  // "Animated" is the person's own pick in the Theme menu, so it animates even when the computer has animation effects turned off
  const light = document.documentElement.dataset.theme === 'latte';
  if (DECOR.kind === kind && DECOR.mode === mode && (kind ? DECOR.cv && DECOR.cv.isConnected : true)) {
    if (DECOR.light !== light) {
      DECOR.light = light;
      decorSend({ light });
    }
    return;
  }
  DECOR.kind = kind;
  DECOR.mode = mode;
  DECOR.light = light;
  // stop the old one; a canvas given to a worker can't be reused, so make a new one each time
  if (DECOR.eng === 'worker') DECOR.worker && DECOR.worker.postMessage({ stop: true });
  else if (DECOR.eng) DECOR.eng.stop();
  DECOR.eng = null;
  DECOR.cv?.remove();
  DECOR.cv = null;
  if (!kind || mode === 'off') return;
  const cv = document.createElement('canvas');
  cv.id = 'decor';
  cv.setAttribute('aria-hidden', 'true');
  cv.style.width = '100vw';
  cv.style.height = '100vh';
  document.body.appendChild(cv);
  DECOR.cv = cv;
  const o = { kind, mode, light, w: innerWidth, h: innerHeight, dpr: Math.min(2, devicePixelRatio || 1) },
    wk = decorWorker();
  if (wk) {
    try {
      const off = cv.transferControlToOffscreen();
      wk.postMessage({ go: true, canvas: off, o }, [off]);
      DECOR.eng = 'worker';
    } catch {
      DECOR.eng = null;
    }
  }
  if (!DECOR.eng) DECOR.eng = decorEngine(cv, o);
  if (!decorListening) {
    decorListening = true;
    addEventListener('resize', () =>
      decorSend({ resize: true, w: innerWidth, h: innerHeight, dpr: Math.min(2, devicePixelRatio || 1) }),
    );
    document.addEventListener('visibilitychange', () => decorSend({ hidden: document.hidden }));
  }
}

/* ---------- the Theme button: pick a look, and whether seasonal decorations move ---------- */
/* ---------- main color (the blue by default): a few picks plus any color ---------- */
const ACCENTS = [
  ['', 'Theme color'],
  ['#1e66f5', 'Blue'],
  ['#1f4e79', 'Navy'],
  ['#179299', 'Teal'],
  ['#40a02b', 'Green'],
  ['#8839ef', 'Purple'],
  ['#ea76cb', 'Pink'],
  ['#fe640b', 'Orange'],
  ['#d20f39', 'Red'],
  ['#df8e1d', 'Gold'],
  ['#5c5f77', 'Gray'],
];
function accentRowHTML() {
  const cur = (S.settings.colors || {}).accent || '';
  return `<div class="tp-acc">${ACCENTS.map(([c, l]) => `<button type="button" class="tp-dot ${cur === c ? 'on' : ''}" data-acc="${c}" title="${l}" style="${c ? `background:${c}` : ''}">${c ? '' : 'Theme'}</button>`).join('')}<label class="tp-dot tp-own ${cur && !ACCENTS.some((a) => a[0] === cur) ? 'on' : ''}" title="Pick any color"><input type="color" class="tp-acc-own" value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : cssColorHex('--accent')}">+</label></div>`;
}
async function setAccent(c) {
  const cols = { ...(S.settings.colors || {}) };
  if (c) {
    cols.accent = c;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    cols['on-accent'] = (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#1e1e2e' : '#ffffff';
  } else {
    delete cols.accent;
    delete cols['on-accent'];
  }
  await saveSettings({ colors: cols });
  $$('#modal [data-acc]').forEach((x) => x.classList.toggle('on', x.dataset.acc === (c || '')));
  $$('#modal .tp-own').forEach((x) => x.classList.toggle('on', !!c && !ACCENTS.some((a) => a[0] === c)));
  $$('#modal input[data-col="accent"]').forEach((x) => {
    x.value = cssColorHex('--accent');
  });
}
function bindAccentRow() {
  $$('#modal .tp-acc').forEach((row) => {
    row.onclick = (e) => {
      const b = e.target.closest('[data-acc]');
      if (b) setAccent(b.dataset.acc);
    };
  });
  $$('#modal .tp-acc-own').forEach((inp) => {
    inp.oninput = () => document.documentElement.style.setProperty('--accent', inp.value);
    inp.onchange = () => setAccent(inp.value);
  });
}
function openThemePicker() {
  const cur = S.settings.theme,
    list = [
      'iyt',
      'classic',
      'mocha',
      'latte',
      'seasonal',
      'christmas',
      'winter',
      'spring',
      'summer',
      'fall',
      'halloween',
      ...(privThemeOK() ? ['japan'] : []),
    ];
  const sw = (k) => {
    const v =
      (THEMES[k] && THEMES[k].v) ||
      (k === 'mocha'
        ? { topbar: '#181825', base: '#1e1e2e', accent: '#89b4fa' }
        : k === 'latte'
          ? { topbar: '#e6e9ef', base: '#eff1f5', accent: '#1e66f5' }
          : { topbar: '#888', base: '#ddd', accent: '#555' });
    return `<span class="tp-sw" style="--a:${v.topbar || v.mantle};--b:${v.base};--c:${v.accent || v.blue}"></span>`;
  };
  const label = (k) =>
    k === 'seasonal'
      ? `Seasonal <span class="muted sm">(now: ${THEMES[seasonFor() || 'iyt'].name})</span>`
      : esc(THEMES[k].name.replace(/ \(.*\)$/, '')) +
        (THEMES[k].priv ? ' <span class="muted sm">(just you)</span>' : '');
  openModal(
    `<div class="m-head"><h2>Theme</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <div class="tp-grid">${list.map((k) => `<button type="button" class="tp-item ${cur === k ? 'on' : ''}" data-tp="${k}">${k === 'seasonal' ? '<span class="tp-sw tp-mix"></span>' : sw(k)}<span>${label(k)}</span></button>`).join('')}</div>
    <div class="field"><span>Seasonal decorations (snow, leaves, petals...)</span>
      <div class="seg tp-decor">${[
        ['animated', 'Animated'],
        ['still', 'Still'],
        ['off', 'Off'],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" data-dec="${v}" class="${(S.settings.decor || 'animated') === v ? 'on' : ''}">${l}</button>`,
        )
        .join('')}</div></div>
    <div class="field"><span>Main color (buttons, today, highlights)</span>${accentRowHTML()}</div>
    <div class="muted sm">More colors are in Settings.</div>
  </div>
  <div class="m-foot"><button class="btn primary" data-x>Done</button></div>`,
    'sm',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  $('#modal .tp-grid').onclick = async (e) => {
    const b = e.target.closest('[data-tp]');
    if (!b) return;
    await saveSettings({ theme: b.dataset.tp });
    $$('#modal [data-tp]').forEach((x) => x.classList.toggle('on', x === b));
  };
  bindAccentRow();
  $('#modal .tp-decor').onclick = async (e) => {
    const b = e.target.closest('[data-dec]');
    if (!b) return;
    await saveSettings({ decor: b.dataset.dec });
    $$('#modal [data-dec]').forEach((x) => x.classList.toggle('on', x === b));
  };
}
function cssColorHex(v) {
  const el = document.createElement('div');
  el.style.color = `var(${v})`;
  el.style.display = 'none';
  document.body.appendChild(el);
  const m = getComputedStyle(el).color.match(/\d+/g) || [0, 0, 0];
  el.remove();
  return (
    '#' +
    m
      .slice(0, 3)
      .map((x) => (+x).toString(16).padStart(2, '0'))
      .join('')
  );
}
function colorRowsHTML() {
  const ci = [
    ['ciCame', 'Came in', S.settings.ciCame || '#a6e3a1'],
    ['ciNo', "Didn't come in", S.settings.ciNo || '#fab387'],
    ['ciNext', 'Next pull-outs', S.settings.ciNext || '#cdd6f4'],
    ['ciGrade', 'Grade check-ins', S.settings.ciGrade || '#f9e2af'],
  ];
  return (
    CUSTOM_COLORS.map(
      ([k, label]) =>
        `<div class="set-row"><span>${label}</span><input type="color" data-col="${k}" value="${cssColorHex('--' + k)}"></div>`,
    ).join('') +
    ci
      .map(
        ([k, label, v]) =>
          `<div class="set-row"><span>${label}</span><input type="color" data-cic="${k}" value="${v}"></div>`,
      )
      .join('') +
    `<div class="row"><button class="linkbtn sm" id="c_reset">reset colors</button></div>`
  );
}
function bindColorRows() {
  $$('#modal [data-col]').forEach((el) => {
    el.oninput = () => {
      S.settings.colors = { ...(S.settings.colors || {}), [el.dataset.col]: el.value };
      applyTheme();
    };
    el.onchange = () => saveSettings({ colors: { ...(S.settings.colors || {}), [el.dataset.col]: el.value } });
  });
  $$('#modal [data-cic]').forEach((el) => {
    el.onchange = () => saveSettings({ [el.dataset.cic]: el.value });
  });
  const sel = $('#modal [data-s="theme"]');
  if (sel)
    sel.addEventListener('change', () =>
      setTimeout(() => {
        if (!$('#modalWrap').hidden) openSettings();
      }, 50),
    );
  $('#c_reset').onclick = async () => {
    await saveSettings({
      colors: {},
      ciCame: '#a6e3a1',
      ciNo: '#fab387',
      ciDue: '#89b4fa',
      ciNext: '#cdd6f4',
      ciGrade: '#f9e2af',
    });
    openSettings();
  };
}
