/*
 * planner/import.js
 * Import a planner (PDF or Excel), the Caseload tab, turning planner text into pull-outs.
 */
'use strict';

/* ======================================================================== import a mentor planner (PDF or Excel) */
// Reads the CD Mentor Planner layout: a roster table (First / Last / ID # / Period / Subject / Room / Teacher ...)
// and a month calendar where each pulled-out student sits in a green (came in) or red (didn't) cell.
const bellSet = (school) => {
  const x = String(school || '').toLowerCase();
  return /johansen/.test(x) ? BELLS.johansen : /twain|roosevelt|junior|middle/.test(x) ? BELLS.jh : BELLS.hs;
};
const studentSchool = (s) =>
  (s && (s.school || (s.mentor && typeof siteOf === 'function' && siteOf(s.mentor)))) ||
  (typeof mySchool === 'function' ? mySchool() : '');
// "P2", "2", "P1&2", "2nd", "P2 Math" -> "2"; "Lunch" -> "L"
function perKey(p) {
  const m = String(p == null ? '' : p)
    .trim()
    .toUpperCase()
    .match(/^(?:P(?:ER(?:IOD)?)?\.?\s*)?([0-8]|L)/);
  return m ? m[1] : '';
}
function perTime(p, school) {
  return bellSet(school)[perKey(p)] || '12:00';
}
// every time a pull-out for this period could have been saved at (any school's bells, the old guesses, the noon fallback)
function perAlts(p) {
  const k = perKey(p);
  return new Set([...Object.values(BELLS).map((b) => b[k]), OLD_PER[k], '12:00'].filter(Boolean));
}
const OLD_PER = { 1: '08:00', 2: '09:00', 3: '10:00', 4: '11:00', L: '12:00', 5: '12:30', 6: '13:00', 7: '14:00' }; // the times used before, so old pull-outs still match
const oldAt = (d, p) => `${d}T${OLD_PER[perKey(p)] || '12:00'}`;
const PER_TIME = new Proxy(
  {},
  { get: (_, k) => (typeof k === 'string' ? perTime(k, typeof mySchool === 'function' ? mySchool() : '') : undefined) },
);
const PL_DATE = /(?:^|\s)(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s|$)/;
const PL_WEEKDAY = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/g;
const PL_LABELS =
  /minimum day|holiday|break|rally|meeting|first day|back to school|open house|end of|finals|out\b|lockdown|fingerprint|5k|night|birthday|closed|no school/i;

function colorOutcome(c) {
  if (!c) return null;
  const [r, g, b] = c;
  if (r > 0.95 && g > 0.95 && b > 0.95) return null; // white = not marked
  if (b >= r && b >= g) return null; // light blue headers
  if (g > r + 0.08 && g > b) return g < 0.5 && r < 0.3 ? 'label' : 'reached'; // green (dark green = day label)
  if (r > g + 0.1) return b < g - 0.08 ? 'reached' : 'no-show'; // orange = came in (left early), red = didn't
  return null;
}
const plDate = (m) => {
  let y = +m[3];
  if (y < 100) y += 2000;
  return `${y}-${pad(+m[1])}-${pad(+m[2])}`;
};

/* ---------- PDF (pdf.js is bundled in this file and only loaded when needed) ---------- */
async function loadPdfjs() {
  if (window._pdfjs) return window._pdfjs;
  const lib = document.getElementById('pdfjs-lib'),
    wk = document.getElementById('pdfjs-worker');
  if (!lib || !wk) {
    // website copies: pdf.js is a separate file (lib/), downloaded only the first time a PDF is imported
    try {
      const mod = await import(new URL('lib/pdf.min.mjs', location.href).href);
      mod.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', location.href).href;
      window._pdfjs = mod;
      return mod;
    } catch (e) {
      throw new Error("Couldn't load the PDF reader. Open the calendar from its website link and try again.");
    }
  }
  const mod = await import(URL.createObjectURL(new Blob([lib.textContent], { type: 'text/javascript' })));
  mod.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([wk.textContent], { type: 'text/javascript' }));
  window._pdfjs = mod;
  return mod;
}
async function readPdfPages(buf) {
  const pdfjs = await loadPdfjs(),
    O = pdfjs.OPS;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages = [];
  const mul = (a, b) => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p),
      top = page.view[3];
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((i) => i.str && i.str.trim())
      .map((i) => {
        const fs = Math.hypot(i.transform[2], i.transform[3]) || i.height || 4,
          x = i.transform[4],
          yb = top - i.transform[5];
        return {
          text: i.str.replace(/\s+/g, ' ').trim(),
          x0: x,
          x1: x + i.width,
          top: yb - fs,
          bottom: yb,
          cx: x + i.width / 2,
          cy: yb - fs / 2,
        };
      });
    const ops = await page.getOperatorList(),
      rects = [],
      stack = [];
    let ctm = [1, 0, 0, 1, 0, 0],
      color = [0, 0, 0],
      path = null;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const f = ops.fnArray[i],
        a = ops.argsArray[i];
      if (f === O.save) stack.push(ctm);
      else if (f === O.restore) ctm = stack.pop() || ctm;
      else if (f === O.transform) ctm = mul(ctm, a);
      else if (f === O.setFillRGBColor) {
        if (typeof a[0] === 'string') {
          const h = a[0].replace('#', '');
          color = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
        } else color = [a[0], a[1], a[2]].map((v) => v / 255);
      } else if (f === O.constructPath) {
        const mm = a[2];
        if (mm && mm.length >= 4 && isFinite(mm[0])) {
          const pts = [ap(ctm, mm[0], mm[1]), ap(ctm, mm[2], mm[3]), ap(ctm, mm[0], mm[3]), ap(ctm, mm[2], mm[1])];
          const xs = pts.map((q) => q[0]),
            ys = pts.map((q) => q[1]);
          path = {
            x0: Math.min(...xs),
            x1: Math.max(...xs),
            top: top - Math.max(...ys),
            bottom: top - Math.min(...ys),
          };
        }
      } else if ((f === O.fill || f === O.eoFill) && path) {
        rects.push({ ...path, color });
        path = null;
      } else if (f === O.endPath) path = null;
    }
    pages.push({ items, rects });
  }
  return pages;
}
function analyzePdf(pages) {
  const out = { mentor: '', rosterTSV: '', lines: [] };
  const cellOf = (pg, it, maxW = 120) =>
    pg.rects
      .filter(
        (r) =>
          r.x0 - 0.5 <= it.cx &&
          it.cx <= r.x1 + 0.5 &&
          r.top - 0.5 <= it.cy &&
          it.cy <= r.bottom + 0.5 &&
          r.x1 - r.x0 < maxW,
      )
      .sort((a, b) => (a.x1 - a.x0) * (a.bottom - a.top) - (b.x1 - b.x0) * (b.bottom - b.top))[0];
  // mentor name: the value under the "Mentor" label
  for (const pg of pages) {
    const lab = pg.items.find((i) => /^mentor$/i.test(i.text));
    if (lab) {
      const v = pg.items
        .filter((i) => i.cy > lab.cy + 2 && i.cy < lab.cy + 30 && Math.abs(i.cx - lab.cx) < 25)
        .sort((a, b) => a.cy - b.cy)[0];
      if (v) out.mentor = v.text;
      break;
    }
  }
  // roster table
  let cols = null,
    startPage = -1;
  for (let p = 0; p < pages.length && !cols; p++) {
    const pg = pages[p],
      first = pg.items.find((i) => /^first( name)?$/i.test(i.text));
    if (!first) continue;
    const last = pg.items.find((i) => /^last( name)?$/i.test(i.text) && Math.abs(i.cy - first.cy) < 2);
    if (!last) continue;
    const hdr = pg.items
      .filter((i) => Math.abs(i.cy - first.cy) < 2.5 && i.cx > first.cx - 120)
      .sort((a, b) => a.cx - b.cx);
    const merged = [];
    for (const h of hdr) {
      const cell = cellOf(pg, h, 200);
      const prev = merged[merged.length - 1];
      if (prev && cell && prev.cell && prev.cell === cell) prev.text += ' ' + h.text;
      else merged.push({ text: h.text, cx: h.cx, cell });
    }
    cols = merged.map((h, i) => {
      const L = h.cell ? h.cell.x0 : i ? (merged[i - 1].cx + h.cx) / 2 : h.cx - 15,
        R = h.cell ? h.cell.x1 : i < merged.length - 1 ? (h.cx + merged[i + 1].cx) / 2 : h.cx + 15;
      return { name: h.text, x0: L, x1: R };
    });
    cols.headerBottom = Math.max(...hdr.map((h) => h.bottom));
    startPage = p;
  }
  if (cols) {
    const fc = cols.find((c) => /^first/i.test(c.name)),
      rows = [cols.map((c) => c.name)];
    for (let p = startPage; p < pages.length; p++) {
      const pg = pages[p],
        minTop = p === startPage ? cols.headerBottom : 0;
      const bands = [];
      for (const r of pg.rects
        .filter(
          (r) =>
            r.top >= minTop - 0.5 &&
            r.x0 <= (fc.x0 + fc.x1) / 2 &&
            r.x1 >= (fc.x0 + fc.x1) / 2 &&
            r.bottom - r.top > 2 &&
            r.bottom - r.top < 60,
        )
        .sort((a, b) => a.top - b.top)) {
        if (!bands.length || r.top >= bands[bands.length - 1].bottom - 0.5)
          bands.push({ top: r.top, bottom: r.bottom });
      }
      for (const b of bands) {
        const vals = cols.map((c) =>
          pg.items
            .filter((i) => i.cx >= c.x0 && i.cx <= c.x1 && i.cy >= b.top && i.cy <= b.bottom)
            .sort((a, b2) => a.cy - b2.cy || a.cx - b2.cx)
            .map((i) => i.text)
            .join(' ')
            .replace(/\t/g, ' '),
        );
        if (vals.some((v) => v)) rows.push(vals);
      }
    }
    out.rosterTSV = rows.map((r) => r.join('\t')).join('\n');
  }
  // calendar: every text item gets the date of the day-header above it and the color of its cell
  let prevCols = [],
    lastYear = 0,
    lastMonth = 0;
  pages.forEach((pg, pi) => {
    const heads = [];
    for (const it of pg.items) {
      const t = it.text.replace(PL_WEEKDAY, '').trim();
      const m = it.text.match(PL_DATE);
      if (m && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(t)) {
        heads.push({ cx: it.cx, top: it.top, date: plDate(m), it });
        lastYear = +plDate(m).slice(0, 4);
        lastMonth = +m[1];
        continue;
      }
      // a header written without the year ("9/13"): same school year as the dates around it
      const s = t.match(/^(\d{1,2})\/(\d{1,2})$/);
      if (s && lastYear && +s[1] >= 1 && +s[1] <= 12 && +s[2] >= 1 && +s[2] <= 31) {
        const y = lastMonth && +s[1] < lastMonth - 6 ? lastYear + 1 : lastYear;
        heads.push({ cx: it.cx, top: it.top, date: `${y}-${pad(+s[1])}-${pad(+s[2])}`, it });
      }
    }
    const hs = new Set(heads.map((h) => h.it));
    for (const it of pg.items) {
      if (hs.has(it)) continue;
      if (cols && pi >= startPage && it.cx >= cols[0].x0 - 2) continue; // skip the roster table side
      const cands = heads.filter((h) => h.top < it.cy && Math.abs(h.cx - it.cx) < 22);
      let date;
      if (cands.length) date = cands.reduce((a, b) => (b.top > a.top ? b : a)).date;
      else {
        const pc = prevCols.find((c) => Math.abs(c.cx - it.cx) < 22);
        if (!pc) continue;
        date = pc.date;
      }
      const cell = cellOf(pg, it);
      out.lines.push({ date, text: it.text, color: cell ? cell.color : null, x: it.cx, y: it.cy + pi * 10000 });
    }
    if (heads.length) {
      const lt = Math.max(...heads.map((h) => h.top));
      prevCols = heads.filter((h) => Math.abs(h.top - lt) < 3).map((h) => ({ cx: h.cx, date: h.date }));
    }
  });
  return out;
}

/* ---------- Excel .xlsx (read with the browser's built-in unzip) ---------- */
async function unzip(buf) {
  const u8 = new Uint8Array(buf),
    dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65600); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error("That doesn't look like an Excel file");
  const n = dv.getUint16(eocd + 10, true),
    files = {};
  let p = dv.getUint32(eocd + 16, true);
  for (let k = 0; k < n; k++) {
    const nlen = dv.getUint16(p + 28, true),
      elen = dv.getUint16(p + 30, true),
      clen = dv.getUint16(p + 32, true);
    files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen))] = {
      method: dv.getUint16(p + 10, true),
      size: dv.getUint32(p + 20, true),
      off: dv.getUint32(p + 42, true),
    };
    p += 46 + nlen + elen + clen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const s = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true),
      data = u8.subarray(s, s + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    const out = await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
    ).arrayBuffer();
    return new TextDecoder().decode(out);
  };
}
async function readXlsxSheets(buf) {
  const read = await unzip(buf),
    X = (s) => new DOMParser().parseFromString(s || '<x/>', 'application/xml');
  const tags = (node, t) => [...node.getElementsByTagName(t)];
  const strings = tags(X(await read('xl/sharedStrings.xml')), 'si').map((si) =>
    tags(si, 't')
      .map((t) => t.textContent)
      .join(''),
  );
  const st = X(await read('xl/styles.xml'));
  const fmts = Object.fromEntries(
    tags(st, 'numFmt').map((n) => [n.getAttribute('numFmtId'), n.getAttribute('formatCode')]),
  );
  const fills = tags(st, 'fill').map((f) => {
    const fg = f.getElementsByTagName('fgColor')[0],
      rgb = fg && fg.getAttribute('rgb');
    return rgb && /^[0-9a-f]{8}$/i.test(rgb) && rgb.slice(0, 2) !== '00'
      ? [2, 4, 6].map((k) => parseInt(rgb.slice(k, k + 2), 16) / 255)
      : null;
  });
  const xfsNode = st.getElementsByTagName('cellXfs')[0];
  const xfs = xfsNode
    ? tags(xfsNode, 'xf').map((x) => ({
        fill: fills[+x.getAttribute('fillId')] || null,
        fmt: x.getAttribute('numFmtId'),
      }))
    : [];
  const isDateFmt = (id) =>
    (+id >= 14 && +id <= 22) ||
    (+id >= 45 && +id <= 47) ||
    (fmts[id] && /[dy]/i.test(fmts[id].replace(/"[^"]*"|\[[^\]]*\]/g, '')));
  const wb = X(await read('xl/workbook.xml')),
    rels = X(await read('xl/_rels/workbook.xml.rels'));
  const relMap = Object.fromEntries(
    tags(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]),
  );
  const sheets = [];
  for (const s of tags(wb, 'sheet')) {
    const rid =
      s.getAttribute('r:id') ||
      s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = relMap[rid] || '';
    target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
    const doc = X(await read('xl/' + target));
    if (!doc) continue;
    const cells = new Map();
    for (const c of tags(doc, 'c')) {
      const ref = c.getAttribute('r'),
        m = ref && ref.match(/^([A-Z]+)(\d+)$/);
      if (!m) continue;
      const col = [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1,
        row = +m[2] - 1;
      const t = c.getAttribute('t'),
        v = c.getElementsByTagName('v')[0],
        xf = xfs[+c.getAttribute('s') || 0] || {};
      let text = '';
      if (t === 's') text = strings[+(v && v.textContent)] || '';
      else if (t === 'inlineStr')
        text = tags(c, 't')
          .map((x) => x.textContent)
          .join('');
      else if (v) {
        text = v.textContent;
        if ((!t || t === 'n') && isDateFmt(xf.fmt) && +text > 20000 && +text < 80000) {
          const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+text) * 86400000);
          text = `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
        }
      }
      text = String(text).replace(/\r/g, '');
      if (text.trim() || xf.fill) cells.set(row + ',' + col, { row, col, text, color: xf.fill });
    }
    sheets.push({ name: s.getAttribute('name'), cells });
  }
  return sheets;
}
/* ---------- a workbook's Caseload tab (the mentor's student list) ---------- */
const isCaseloadName = (n) => /case\s*-?\s*load/i.test(String(n || ''));
function sheetRows(sh) {
  // a tab as rows of text (tabs/newlines inside a cell become spaces)
  const all = [...sh.cells.values()];
  if (!all.length) return [];
  const maxR = Math.max(...all.map((c) => c.row)),
    maxC = Math.max(...all.map((c) => c.col));
  const rows = Array.from({ length: maxR + 1 }, () => Array(maxC + 1).fill(''));
  for (const c of all)
    rows[c.row][c.col] = String(c.text || '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim();
  return rows;
}
// the row with the column headers: within the first 20 rows, has a name-ish header and at least one more header
function rosterHeaderRow(rows) {
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const h = rows[r].map((x) =>
      String(x || '')
        .toLowerCase()
        .trim(),
    );
    const named = h.some((x) => /(^|\s)(student\s*)?(full\s*)?name|^student$|^first(\s*name)?$/.test(x));
    if (named && h.filter(Boolean).length >= 2) return r;
  }
  return -1;
}
function sheetRosterTSV(sh) {
  const rows = sheetRows(sh),
    hr = rosterHeaderRow(rows);
  if (hr < 0) return '';
  const used = rows[hr].map((x, i) => (x ? i : -1)).filter((i) => i >= 0),
    out = [used.map((i) => rows[hr][i])];
  let blanks = 0;
  for (let r = hr + 1; r < rows.length && blanks < 15; r++) {
    const vals = used.map((i) => rows[r][i] || '');
    if (vals.some(Boolean)) {
      blanks = 0;
      out.push(vals);
    } else blanks++;
  }
  return out.map((r) => r.join('\t')).join('\n');
}
const caseloadSheet = (sheets) => sheets.find((s) => isCaseloadName(s.name)) || null;
function analyzeXlsx(sheets) {
  const out = { mentor: '', rosterTSV: '', lines: [] };
  const cl = caseloadSheet(sheets); // a "Caseload" tab is the student list, whatever the other tabs have
  if (cl) {
    out.rosterTSV = sheetRosterTSV(cl);
    out.rosterSheet = cl.name;
  }
  for (const sh of sheets) {
    const all = [...sh.cells.values()],
      at = (r, c) => sh.cells.get(r + ',' + c);
    if (!out.mentor) {
      const lab = all.find((c) => /^mentor$/i.test(c.text.trim()));
      if (lab) {
        for (let r = lab.row + 1; r < lab.row + 4; r++) {
          const v = at(r, lab.col);
          if (v && v.text.trim()) {
            out.mentor = v.text.trim();
            break;
          }
        }
      }
    }
    // roster
    let rosterCols = null;
    const first = all.find(
      (c) =>
        /^first( name)?$/i.test(c.text.trim()) &&
        all.some((d) => d.row === c.row && /^last( name)?$/i.test(d.text.trim())),
    );
    if (first && (!out.rosterTSV || out.rosterSheet === sh.name)) {
      // the roster's own headers (Comments, #, First, Last...): not a month banner like "AUGUST" that shares the row
      const hdr = all
        .filter((c) => c.row === first.row && c.col >= first.col - 2 && c.text.trim())
        .sort((a, b) => a.col - b.col);
      rosterCols = [hdr[0].col, hdr[hdr.length - 1].col];
      const rows = [hdr.map((h) => h.text.trim())];
      let blanks = 0;
      const maxRow = Math.max(...all.map((c) => c.row));
      for (let r = first.row + 1; r <= maxRow && blanks < 15; r++) {
        const vals = hdr.map((h) => ((at(r, h.col) || {}).text || '').replace(/\s+/g, ' ').trim());
        if (vals.some((v) => v)) {
          blanks = 0;
          rows.push(vals);
        } else blanks++;
      }
      if (!out.rosterSheet) out.rosterTSV = rows.map((r) => r.join('\t')).join('\n');
      out.rosterRange = { row: first.row, cols: rosterCols };
    }
    // calendar: date cells, then the cells below them in the same column
    const dateCells = all.filter((c) => {
      const t = c.text.replace(PL_WEEKDAY, '').trim();
      return (
        /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(t) &&
        !(rosterCols && c.col >= rosterCols[0] && c.col <= rosterCols[1] && c.row > out.rosterRange.row)
      );
    });
    const byCol = new Map();
    for (const d of dateCells) {
      if (!byCol.has(d.col)) byCol.set(d.col, []);
      byCol.get(d.col).push(d);
    }
    for (const [col, ds] of byCol) {
      ds.sort((a, b) => a.row - b.row);
      // a week whose date row is missing: the gap to the next date row is about two weeks tall, so the lower half is a week later
      const gaps = ds
          .slice(1)
          .map((d, i) => d.row - ds[i].row)
          .sort((a, b) => a - b),
        H = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 11;
      ds.forEach((d, i) => {
        const date = plDate(d.text.match(PL_DATE) || d.text.replace(PL_WEEKDAY, ' ').match(PL_DATE)),
          end = i + 1 < ds.length ? ds[i + 1].row : d.row + 60;
        const k = i + 1 < ds.length ? Math.max(1, Math.round((end - d.row) / H)) : 1,
          size = (end - d.row) / k;
        const dateAt = (r) => {
          const w = Math.min(k - 1, Math.floor((r - d.row - 1) / size));
          if (!w) return date;
          const t = new Date(date + 'T12:00');
          t.setDate(t.getDate() + 7 * w);
          return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
        };
        for (let r = d.row + 1; r < end; r++) {
          const c = at(r, col);
          if (!c || !c.text.trim()) continue;
          if (/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)$/i.test(c.text.trim())) break;
          c.text.split('\n').forEach((part, i) => {
            if (part.trim())
              out.lines.push({
                date: dateAt(r),
                text: part.trim(),
                color: (c.lineColors && c.lineColors[i]) || c.color,
                x: col * 10,
                y: r * 10 + i + out.lines.length * 0.001,
                row: r,
                col,
              });
          });
        }
      });
    }
  }
  return out;
}

/* ---------- turn calendar text into check-ins, matching names to the roster ---------- */
const plFold = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, ''); // Piñeda -> Pineda
function plNorm(s) {
  return plFold(s)
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^a-z' ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function dice(a, b) {
  const bg = (s) => {
    const m = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const k = s.slice(i, i + 2);
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  };
  const A = bg(a),
    B = bg(b);
  let inter = 0,
    tot = 0;
  for (const [k, v] of A) {
    inter += Math.min(v, B.get(k) || 0);
    tot += v;
  }
  for (const v of B.values()) tot += v;
  return tot ? (2 * inter) / tot : 0;
}
// how alike two written names are: handles typos (Smiht/Smith), short forms (Alex/Alexander)
function editSim(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length, 1);
}
let LAST_COUNT = new Map();
function nameScore(cand, p) {
  if (cand.length < 2 || p.length < 2) return 0;
  const f = cand[0],
    pf = p[0],
    rest = p.slice(1);
  const fs =
    f === pf ? 1 : (f.length >= 3 && pf.startsWith(f)) || (pf.length >= 3 && f.startsWith(pf)) ? 0.95 : editSim(f, pf);
  const ls = Math.max(...cand.slice(1).map((w) => Math.max(...rest.map((r) => editSim(w, r)))));
  if (ls >= 0.8 && fs >= 0.7) return (fs + ls) / 2;
  if (ls === 1 && f[0] === pf[0] && cand.slice(1).some((w) => LAST_COUNT.get(w) === 1 && rest.includes(w))) return 0.8; // e.g. a nickname with a matching, unique last name
  return 0;
}
function makeMatcher(names) {
  LAST_COUNT = new Map();
  for (const nm of names)
    for (const w of plNorm(nm).split(' ').slice(1)) LAST_COUNT.set(w, (LAST_COUNT.get(w) || 0) + 1);
  const keys = new Map(),
    bad = new Set(),
    firsts = new Map(),
    lasts = new Map();
  const put = (k, n) => {
    if (!k || bad.has(k)) return;
    if (keys.has(k) && keys.get(k) !== n) {
      keys.delete(k);
      bad.add(k);
    } else keys.set(k, n);
  };
  for (const n of names) {
    const p = plNorm(n).split(' ').filter(Boolean);
    if (!p.length) continue;
    put(p.join(' '), n);
    if (p.length >= 2) {
      put(p[0] + ' ' + p[1], n);
      put(p[0] + ' ' + p[p.length - 1], n);
      put(p[0] + ' ' + p[1][0], n);
    }
    (firsts.get(p[0]) || firsts.set(p[0], new Set()).get(p[0])).add(n);
    for (const l of p.slice(1)) (lasts.get(l) || lasts.set(l, new Set()).get(l)).add(n);
  }
  const single = new Map();
  for (const [f, s] of firsts)
    if (s.size === 1 && f.length > 3 && !keys.has(f) && !bad.has(f)) single.set(f, [...s][0]);
  for (const [l, s] of lasts)
    if (s.size === 1 && l.length > 4 && !firsts.has(l) && !keys.has(l)) single.set(l, [...s][0]);
  const multi = [...keys.keys()].sort((a, b) => b.length - a.length);
  const FIRST = new Set(firsts.keys());
  const namey = (w) => w && /^[a-z']+$/.test(w) && w.length > 1 && !/^(st|nd|rd|th|lunch)$/.test(w);
  return function match(raw) {
    const n = ' ' + plNorm(raw) + ' ',
      used = new Array(n.length).fill(false),
      found = [];
    const take = (k, name, single1) => {
      const re = new RegExp('(?<= )' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?= )', 'g');
      let m;
      while ((m = re.exec(n))) {
        const s = m.index,
          e = s + k.length;
        if (used.slice(s, e).some(Boolean)) continue;
        if (single1) {
          const before = n.slice(0, s).trim().split(' '),
            after = n.slice(e).trim().split(' '),
            pb = before[before.length - 1],
            nb = after[0];
          if (namey(nb) && !FIRST.has(nb)) continue;
          if (namey(pb) && !FIRST.has(pb) && !used[s - 2]) continue;
        }
        for (let i = s; i < e; i++) used[i] = true;
        found.push({ s, e, name, key: k });
      }
    };
    for (const k of multi) take(k, keys.get(k), false);
    for (const [k, v] of single) take(k, v, true);
    // leftover capitalised names: try a fuzzy match (typos in a name), otherwise unknown student
    const unknown = [];
    const leftover = n
      .split('')
      .map((ch, i) => (used[i] ? ' ' : ch))
      .join('');
    for (const cm of plFold(raw).matchAll(/([A-Z][a-zA-Z'’]+(?:[ -][A-Za-z][a-zA-Z'’]+){1,3})/g)) {
      const cand = plNorm(cm[1])
        .split(' ')
        .filter((w) => namey(w));
      if (cand.length < 2 || !cand.every((w) => leftover.includes(' ' + w + ' ') || leftover.includes(' ' + w)))
        continue;
      let best = null,
        bs = 0;
      for (const nm of names) {
        const sc = nameScore(cand, plNorm(nm).split(' '));
        if (sc > bs) {
          bs = sc;
          best = nm;
        }
      }
      if (bs >= 0.8) found.push({ s: n.indexOf(cand[0]), e: 0, name: best, key: cand.join(' ') });
      else if (!PL_LABELS.test(cm[1]))
        unknown.push({
          name: cm[1]
            .replace(/\s+lunch$/i, '')
            .replace(/\s+/g, ' ')
            .trim(),
          key: cand.join(' '),
        });
    }
    const rawn =
      ' ' +
      plFold(raw)
        .toLowerCase()
        .replace(/[’`]/g, "'")
        .replace(/[^a-z0-9' ]/g, ' ') +
      ' ';
    const per = (k) => {
      const m = rawn.match(
        new RegExp(
          k
            .split(' ')
            .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('\\s+') + '\\s+(\\d)',
        ),
      );
      return m ? m[1] : new RegExp(k.replace(/ /g, '\\s+') + '\\s+lunch').test(rawn) ? 'L' : '';
    };
    return {
      found: found.map((f) => ({ name: f.name, period: per(f.key) })),
      unknown: unknown.map((u) => ({ name: u.name, period: per(u.key) })),
    };
  };
}
function planCheckins(lines, rosterNames) {
  const match = makeMatcher(rosterNames),
    byDate = new Map();
  for (const l of lines) {
    if (!byDate.has(l.date)) byDate.set(l.date, []);
    byDate.get(l.date).push(l);
  }
  const res = { checkins: [], unmarked: 0, unknownNames: new Map() };
  const firstWords = new Set(rosterNames.map((n) => plNorm(n).split(' ')[0]));
  for (const [date, ls] of [...byDate].sort()) {
    ls.sort((a, b) => a.y - b.y || a.x - b.x);
    const merged = [];
    for (let l of ls) {
      let t = l.text
        .replace(PL_WEEKDAY, '')
        .replace(/(\d)(st|nd|rd|th)?(?=[A-Z])/g, '$1$2 ')
        .replace(/([a-z])(\d)/g, '$1 $2')
        .trim();
      if (!t || PL_LABELS.test(t.replace(/\([^)]*\)?/g, ' ')) || /^[A-Z\s]{4,}$/.test(t)) continue; // a note like "(in a meeting)" isn't a day label
      const prev = merged[merged.length - 1];
      const cont =
        prev &&
        Math.abs(l.x - prev.x) < 25 &&
        colorOutcome(l.color) === colorOutcome(prev.color) &&
        (/^[(a-z]/.test(t) ||
          /^\d\s*(st|nd|rd|th)?\.?$/.test(t) ||
          /^Sierra\b/.test(t) ||
          prev.text.trim().endsWith('(') ||
          (!/\d/.test(prev.text) && /^[A-Z][a-z]+( \d\w*)?$/.test(t) && !firstWords.has(plNorm(t).split(' ')[0])));
      if (cont) prev.text += ' ' + t;
      else merged.push({ ...l, text: t });
    }
    for (const m of merged) {
      const txt = m.text.replace(/\([^)]*\)?/g, ' '),
        outcome = colorOutcome(m.color);
      if (outcome === 'label') continue;
      const r = match(txt);
      for (const f of r.found) {
        if (!outcome) {
          res.unmarked++;
          continue;
        }
        res.checkins.push({ date, name: f.name, period: f.period, outcome, row: m.row, col: m.col, said: m.text });
      }
      for (const u of r.unknown) {
        if (!outcome) {
          res.unmarked++;
          continue;
        }
        res.checkins.push({ date, name: u.name, period: u.period, outcome, unknown: true });
        res.unknownNames.set(u.name, (res.unknownNames.get(u.name) || 0) + 1);
      }
    }
  }
  const seen = new Set();
  res.checkins = res.checkins.filter((c) => {
    const k = [c.name, c.date, c.period, c.outcome].join('|');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return res;
}

/* ---------- the "Import planner" window ---------- */
function openPlannerImport() {
  openModal(
    `<div class="m-head"><h2>Import a mentor's planner</h2><button class="iconbtn" data-x>✕</button></div>
  <div class="m-body">
    <p class="muted sm" style="margin:0">Pick the planner file (in Google Sheets: <b>File → Download → Excel</b>). Green = came in, red = didn't.</p>
    <div class="row"><label class="btn primary">Choose planner file<input type="file" id="pl_file" accept=".xlsx,.pdf" hidden></label><span id="pl_status" class="muted sm"></span></div>
    <div id="pl_result"></div>
  </div>
  <div class="m-foot"><button class="btn" data-x>Cancel</button><button class="btn primary" id="pl_go" disabled>Import</button></div>`,
    'lg',
  );
  $$('#modal [data-x]').forEach((b) => {
    b.onclick = () => closeModal();
  });
  let plan = null;
  $('#pl_file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('#pl_status').textContent = 'Reading ' + f.name + '...';
    $('#pl_result').innerHTML = '';
    $('#pl_go').disabled = true;
    try {
      const buf = await f.arrayBuffer();
      const a = /\.pdf$/i.test(f.name) ? analyzePdf(await readPdfPages(buf)) : analyzeXlsx(await readXlsxSheets(buf));
      const roster = a.rosterTSV ? parseRoster(a.rosterTSV) : [];
      for (const s of roster) {
        s.period = fixPeriod(s.period);
      }
      for (const s of roster) {
        const m = (s.notes || '').match(/^\s*([A-Z][a-z]+)['’]s\b\s*(?:·\s*)?(.*)$/);
        if (m) {
          s.mentor = m[1];
          s.notes = m[2];
        }
      }
      const have = new Map(M().students.map((s) => [plNorm(s.name), s]));
      const names = [...new Set([...roster.map((s) => s.name), ...M().students.map((s) => s.name)])];
      let ck = planCheckins(a.lines, names);
      if (ck.unknownNames.size) {
        // second pass with the new names, so short forms of them match too (same result as importing twice)
        const ck2 = planCheckins(a.lines, [...names, ...ck.unknownNames.keys()]);
        ck2.unknownNames = new Map([
          ...ck2.unknownNames,
          ...[...ck.unknownNames].filter(([n]) => ck2.checkins.some((c) => c.name === n)),
        ]);
        ck2.checkins.forEach((c) => {
          if (ck.unknownNames.has(c.name)) c.unknown = true;
        });
        ck = ck2;
      }
      const newStu = roster.filter((s) => !have.has(plNorm(s.name)));
      const came = ck.checkins.filter((c) => c.outcome === 'reached').length,
        didnt = ck.checkins.length - came;
      const dates = ck.checkins.map((c) => c.date).sort();
      plan = { roster, newStu, ck };
      $('#pl_status').textContent = f.name;
      if (!roster.length && !ck.checkins.length) {
        $('#pl_result').innerHTML =
          '<p style="color:var(--red)">Couldn\'t find a student list or calendar in that file. Is it the mentor planner?</p>';
        return;
      }
      $('#pl_result').innerHTML = `
        <div class="set-row"><span>Mentor</span><input id="pl_mentor" value="${esc(fileMentor(f.name) || a.mentor)}" placeholder="mentor name"></div>
        <label class="set-row"><span><b>${roster.length}</b> students in the list (${newStu.length} new${roster.length - newStu.length ? `, ${roster.length - newStu.length} already here` : ''})</span><input type="checkbox" id="pl_r" ${newStu.length ? 'checked' : ''}></label>
        <label class="set-row"><span><b>${ck.checkins.length}</b> pull-outs: ${came} came in, ${didnt} didn't${dates.length ? ` (${fmtDateShort(parseD(dates[0]))} – ${fmtDateShort(parseD(dates[dates.length - 1]))})` : ''}</span><input type="checkbox" id="pl_c" ${ck.checkins.length ? 'checked' : ''}></label>
        ${ck.unmarked ? `<div class="muted sm">${ck.unmarked} not colored green or red, skipped.</div>` : ''}
        ${ck.unknownNames.size ? `<label class="set-row"><span>Also add the <b>${ck.unknownNames.size}</b> name${ck.unknownNames.size > 1 ? 's' : ''} that aren't on the student list (as inactive, ${ck.checkins.filter((c) => c.unknown).length} pull-outs)${ck.unknownNames.size > 10 ? ". <span style=\"color:var(--peach)\">That's a lot. This calendar may include another mentor's students, so it's off.</span>" : ''}<br><span class="muted sm">${[...ck.unknownNames.keys()].map(esc).join(', ')}</span></span><input type="checkbox" id="pl_u" ${ck.unknownNames.size <= 10 ? 'checked' : ''}></label>` : ''}
        <div class="muted sm">Importing twice won't make doubles.</div>`;
      $('#pl_go').disabled = false;
    } catch (err) {
      console.warn(err);
      $('#pl_status').textContent = '';
      $('#pl_result').innerHTML = `<p style="color:var(--red)">Couldn't read that file: ${esc(err.message)}</p>`;
    }
  };
  $('#pl_go').onclick = async () => {
    if (!plan) return;
    const mentor = $('#pl_mentor').value.trim();
    let nS = 0,
      nC = 0,
      nNew = 0;
    if ($('#pl_r').checked && plan.newStu.length) {
      const r = await api('POST', 'students-import', {
        rows: plan.newStu.map((s) => ({ school: M().students.at(-1)?.school || '', ...s, mentor: s.mentor || mentor })),
      });
      nS = r.imported;
    }
    const keepUnknown = !$('#pl_u') || $('#pl_u').checked;
    const rowsC = plan.ck.checkins.filter((c) => keepUnknown || !c.unknown);
    if ($('#pl_c').checked && rowsC.length) {
      const r = await api('POST', 'calls-import', {
        createMissing: true,
        rows: rowsC.map((c) => ({
          name: c.name,
          at: `${c.date}T${PER_TIME[c.period] || '12:00'}`,
          outcome: c.outcome,
        })),
      });
      nC = r.imported;
      nNew = r.created;
    }
    closeModal();
    await reload();
    setView('mentor');
    toast(`Imported ${nS} students and ${nC} pull-outs${nNew ? ` (${nNew} not on the list added as inactive)` : ''}`, {
      duration: 10000,
    });
  };
}

// Google Sheets turns periods like "1/3/6" into the date 1/3/2006; turn them back
function fixPeriod(p) {
  const m = String(p || '').match(/^(\d{1,2})\/(\d{1,2})\/(?:20)?0(\d)$/);
  return m ? `${m[1]}/${m[2]}/${m[3]}` : p;
}

// "CD_MENTOR_PLANNER_..._-_Isabel_-_Davis.pdf" -> "Isabel" (the planner's own Mentor box is often left as whoever made the template)
function fileMentor(name) {
  const m = String(name)
    .replace(/_/g, ' ')
    .match(/\s-\s+([A-Z][a-z]+)\s+-\s+[^-]+\.(pdf|xlsx)$/i);
  return m ? m[1] : '';
}
