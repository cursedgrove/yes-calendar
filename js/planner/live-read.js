/*
 * planner/live-read.js
 * Reading the planner Sheet live (cells from the team script).
 */
'use strict';

/* ---------- the job's planner Sheet, read live: cells from the team script -> the same shape as an .xlsx planner ---------- */
const hexRgb = (h) =>
  /^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : null;
// a name written in green or red text (several names in one cell): green = came in, red = didn't
function textOutcomeColor(h) {
  const c = hexRgb(h);
  if (!c) return null;
  const [r, g, b] = c;
  if (g > r + 0.05 && g >= b) return [0.42, 0.66, 0.31];
  if (r > g + 0.1 && r > b) return [0.88, 0.4, 0.4];
  return null;
}
// a cell's fill from Google's palette: any green = came in, any red or pink = didn't (pale shades too); other colors as they are
function fillOutcomeColor(h) {
  const c = hexRgb(h);
  if (!c) return null;
  const [r, g, b] = c,
    mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn,
    l = (mx + mn) / 2,
    sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (sat < 0.2 || d < 0.08) return c;
  let hue = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (hue < 0) hue += 360;
  if (hue >= 75 && hue <= 165) return l < 0.3 ? c : [0.42, 0.66, 0.31]; // very dark green stays a day label (Minimum Day...)
  if (hue <= 12 || hue >= 330) return [0.88, 0.4, 0.4];
  return c;
}
function liveSheet(tab) {
  const cells = new Map();
  for (const [row, col, fill, text, parts] of tab.cells || []) {
    const cell = { row, col, text: String(text).replace(/\r/g, ''), color: fillOutcomeColor(fill) };
    if (parts) {
      // names written in different colors in one cell, even on the same line: each colored piece is its own line
      const segs = []; // [text, color]
      for (const [t, h] of parts) {
        const col2 = textOutcomeColor(h);
        String(t)
          .replace(/\r/g, '')
          .split('\n')
          .forEach((piece, i) => {
            const last = segs[segs.length - 1];
            if (i > 0 || !last) segs.push([piece, col2]);
            else if (!piece.trim() || !col2 || !last[1] || last[1].join() === col2.join()) {
              last[0] += piece;
              if (!last[1] && col2 && piece.trim()) last[1] = col2;
            } else segs.push([piece, col2]);
          });
      }
      const keep = segs.filter((x) => x[0].trim());
      cell.text = keep.map((x) => x[0].trim()).join('\n');
      cell.lineColors = keep.map((x) => x[1]);
    }
    cells.set(row + ',' + col, cell);
  }
  return { name: tab.name, cells };
}
// what the planner tabs say: pull-outs (name, date, period, outcome) and roster students not on this calendar yet
const COVER_FROM = '2026-11-30'; // covering sessions (another mentor's student on your planner) count from this day on
function liveCheckins(tabs, localNames, mentorOf) {
  // mentorOf: name -> whose student it is, so a look-alike name on another mentor's roster stays a new student
  const now = {},
    newStu = [],
    unknown = [],
    onRoster = new Set(),
    rosterInfo = new Map();
  const localMatch = makeMatcher(localNames),
    toLocal = (n) => {
      const k = plNorm(n),
        hit = localNames.find((x) => plNorm(x) === k);
      if (hit) return hit;
      const r = localMatch(n);
      return r.found.length === 1 ? r.found[0].name : null;
    };
  for (const tab of tabs) {
    const a = analyzeXlsx([liveSheet(tab)]);
    // IT's name fixes for this tab ("Eliah" means Elijah Lopez): written in before matching
    for (const fx of tab.aliases || []) {
      if (!fx.said || !fx.student) continue;
      const rx = new RegExp(`(^|[^A-Za-z])${fx.said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i');
      for (const l of a.lines) if (rx.test(l.text)) l.text = l.text.replace(rx, (m0, pre) => pre + fx.student);
    }
    const roster = a.rosterTSV ? parseRoster(a.rosterTSV) : [];
    for (const s of roster) {
      s.period = fixPeriod(s.period);
      const m = (s.notes || '').match(/^\s*([A-Z][a-z]+)['’]s\b\s*(?:·\s*)?(.*)$/);
      if (m) {
        s.mentor = m[1];
        s.notes = m[2];
      }
    }
    const theirs = new Set(
      roster.filter((s) => s.mentor && s.mentor.toLowerCase() !== tab.name.toLowerCase()).map((s) => plNorm(s.name)),
    ); // "Isabel's" students on Daisy's tab
    const rosterLocal = new Map();
    for (const s of roster) {
      if (theirs.has(plNorm(s.name))) continue;
      let l = toLocal(s.name);
      // "Angel Hernandez Cristoval" on Abel's roster is not Daisy's "Angel Hernandez": a close-but-not-equal name that belongs to someone else is a new student
      const lm = l && mentorOf ? mentorOf.get(plNorm(l)) : '';
      if (l && plNorm(l) !== plNorm(s.name) && lm && lm.toLowerCase() !== tab.name.toLowerCase()) l = null;
      if (l) rosterLocal.set(plNorm(s.name), l);
      else newStu.push({ ...s, mentor: tab.name });
      onRoster.add(plNorm(l || s.name));
      if (l) rosterInfo.set(plNorm(l), s);
    }
    // one spelling per student: the calendar's own when the roster's matches it, so the two don't cancel each other out
    const seenN = new Set(localNames.map(plNorm)),
      names = localNames.slice();
    for (const s of roster) {
      const k = plNorm(s.name);
      if (seenN.has(k) || rosterLocal.has(k)) continue;
      seenN.add(k);
      names.push(s.name);
    }
    for (const ck of planCheckins(a.lines, names).checkins) {
      if (ck.unknown) {
        unknown.push({ tab: tab.name, said: ck.name, date: ck.date, outcome: ck.outcome });
        continue;
      }
      if (theirs.has(plNorm(ck.name))) {
        // covering: a session with another mentor's student (Daisy saw Isabel's Elijah while Isabel was out) shows on this calendar,
        // and on the admin's it counts on the owner's list. Only from when this started; older marks were before students moved.
        if (ck.date < COVER_FROM) continue;
        const rs = roster.find((x) => plNorm(x.name) === plNorm(ck.name));
        if (!rs) continue;
        const nm = localNames.find((x) => plNorm(x) === plNorm(rs.name)) || rs.name;
        if (
          !localNames.some((x) => plNorm(x) === plNorm(rs.name)) &&
          !newStu.some((x) => plNorm(x.name) === plNorm(rs.name))
        )
          newStu.push({ ...rs, mentor: rs.mentor });
        now[[plNorm(nm), ck.date, ck.period || ''].join('|')] = {
          name: nm,
          date: ck.date,
          period: ck.period || '',
          outcome: ck.outcome,
          roster: true,
          site: tab.site || '',
          row: ck.row,
          col: ck.col,
          said: ck.said,
        };
        continue;
      }
      const isNew = newStu.some((x) => plNorm(x.name) === plNorm(ck.name)); // a brand-new roster student keeps their own name, not a look-alike's
      const name = rosterLocal.get(plNorm(ck.name)) || (isNew ? ck.name : toLocal(ck.name)) || ck.name;
      now[[plNorm(name), ck.date, ck.period || ''].join('|')] = {
        name,
        date: ck.date,
        period: ck.period || '',
        outcome: ck.outcome,
        site: tab.site || '',
        row: ck.row,
        col: ck.col,
        said: ck.said,
        roster: isNew || [...rosterLocal.values()].includes(name),
      };
    }
  }
  // one name read as two people ("Juan Diego Guzman 3rd" -> Diego Guzman and Juan Diego Lopez): same day and period, a shared word: keep the one on the roster
  const vals = Object.entries(now);
  for (const [k, v] of vals) {
    if (v.roster) continue;
    const words = new Set(plNorm(v.name).split(' '));
    if (
      vals.some(
        ([k2, w]) =>
          k2 !== k &&
          w.roster &&
          w.date === v.date &&
          (w.period === v.period || !v.period || !w.period) &&
          plNorm(w.name)
            .split(' ')
            .some((x) => words.has(x)),
      )
    )
      delete now[k];
  }
  for (const v of Object.values(now)) delete v.roster;
  return { now, newStu, unknown, onRoster: [...onRoster], rosterInfo };
}
