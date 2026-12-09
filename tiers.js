/* tiers.js: the site's tier scale (F to S) used for every stat. Load it before any script that calls TIERS.
   Write a tier as a letter, optionally with + or -  (examples: "C", "A+", "B-"). Anything else shows as unrated. */
(function () {
  var ORDER = ['F', 'E', 'D', 'C', 'B', 'A', 'S'];   /* the seven letters: used for bars and averages */
  /* STEPS is the full ladder shown in the key and offered in the dock, highest first. Edit this one line to change it. */
  var STEPS = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E+', 'E', 'E-', 'F'];
  var INFO = {
    F: ['Negligible', 'Negligible'],
    E: ['Weak', 'Weak'],
    D: ['Below average', 'Below average'],
    C: ['Competent', 'Competent'],
    B: ['Above average', 'Above average'],
    A: ['Top tier', 'Top tier'],
    S: ['Peak', 'Peak']
  };
  /* "Unknown" (or "?") is a deliberate rating: the stat has not been shown. Empty/null means not entered yet. */
  function isUnknown(t) { return /^(unknown|\?)$/i.test(String(t == null ? '' : t).trim()); }
  function parse(t) { var m = /^([FEDCBAS])([+-]?)$/i.exec(String(t == null ? '' : t).trim()); return m ? { l: m[1].toUpperCase(), m: m[2] } : null; }
  function value(t) { var p = parse(t); return p ? ORDER.indexOf(p.l) + (p.m === '+' ? 0.33 : p.m === '-' ? -0.33 : 0) : -1; }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  var T = window.TIERS = {
    order: ORDER, steps: STEPS, info: INFO,
    pct: function (t) { var v = value(t); return v < 0 ? 0 : Math.max(8, Math.min(100, Math.round((v + 1) / 7 * 100))); },
    name: function (t) { var p = parse(t); return p ? INFO[p.l][0] : (isUnknown(t) ? 'Unknown' : 'Unrated'); },
    badge: function (t) {
      var p = parse(t); if (!p) return '<span class="tier-badge tier-badge--none">' + (isUnknown(t) ? 'Unknown' : '\u2014') + '</span>';
      return '<span class="tier-badge">' + p.l + p.m + '</span>';
    },
    overall: function (stats) {
      var v = [], k; for (k in (stats || {})) { var x = value(stats[k]); if (x >= 0) v.push(x); }
      return v.length ? ORDER[Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length)] : '\u2014';
    },
    legend: function () {
      return '<ul class="tier-legend" aria-label="Stat tiers">' + STEPS.map(function (l) {
        return '<li>' + l + '</li>';
      }).join('') + '</ul>';
    }
  };
  var s = document.createElement('style');
  s.textContent = '.tier-badge{display:inline;padding:0;font:inherit;font-weight:700;letter-spacing:.04em;color:inherit;background:none;border:0}' +
    '.tier-legend{display:flex;flex-wrap:wrap;gap:4px;margin:14px 0;padding:0;list-style:none}' +
    '.tier-legend li{padding:1px 7px;font-size:10px;line-height:1.5;letter-spacing:.08em;text-transform:uppercase;color:inherit;background:rgba(127,127,127,.1);border:0;border-radius:3px}' +
    '.stat__bar i{background:var(--accent,#c0694a)}';
  document.head.appendChild(s);
})();
