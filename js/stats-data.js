/* stats-data.js: tier letters for every character. Starter file (empty). Replace it with the one downloaded from stat-assign.html.
   Upload to css/ next to characters-data.js and load it right AFTER characters-data.js on every page that shows stats.
   Format: slug: { ap, speed, end, tech }. Tiers: S, A+, A, B+, B, C+, C, D+, D, E+, E, F or Unknown. */
window.CHARACTER_STATS = {
};
(function () {
  if (typeof CHARACTERS === "undefined") return;
  CHARACTERS.forEach(function (c) {
    var s = window.CHARACTER_STATS[c.slug];
    if (s) c.stats = Object.assign({}, c.stats, s);
  });
})();
