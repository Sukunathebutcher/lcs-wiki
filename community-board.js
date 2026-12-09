/* Community leaderboard: fills the four Community Rankings lists from the latest PUBLISHED weekly results.
   Reads lcs_cycles + lcs_results (public read via RLS). Official Rankings are never touched. */
(function () {
  var SB = window.sb; if (!SB) return;
  var MAP = { 'community-gen0': 'gen0', 'community-gen1': 'gen1', 'community-gen2': 'gen2', 'community-overall': 'overall' };
  var st = document.createElement('style');
  st.textContent = '.mv{font-weight:700;font-size:.8125rem;white-space:nowrap}.mv--up{color:#9fe0b0}.mv--down{color:#ff9a9a}.mv--same,.mv--new{opacity:.6}.pts{margin-right:10px}';
  document.head.appendChild(st);

  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML; }
  function slug(n) { return n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function move(m) {
    if (m === null || m === undefined) return '<span class="mv mv--new" title="New this week">NEW</span>';
    if (m > 0) return '<span class="mv mv--up" title="Up ' + m + '">&uarr; ' + m + '</span>';
    if (m < 0) return '<span class="mv mv--down" title="Down ' + (-m) + '">&darr; ' + (-m) + '</span>';
    return '<span class="mv mv--same" title="No change">&ndash;</span>';
  }

  async function fill(panelId, cat) {
    var panel = document.getElementById(panelId); if (!panel) return;
    var list = panel.querySelector('.rank-list'), foot = panel.querySelector('.rank-foot');
    var c = await SB.from('lcs_cycles').select('id,closes_at').eq('category_slug', cat).eq('published', true).order('closes_at', { ascending: false }).limit(1);
    if (c.error || !c.data || !c.data.length) { if (foot) foot.textContent = 'No weekly results published yet.'; return; }
    var cy = c.data[0];
    var r = await SB.from('lcs_results').select('position,points,movement,lcs_characters(name,image_path)').eq('cycle_id', cy.id).order('position').limit(20);
    if (r.error || !r.data.length) return;
    list.innerHTML = r.data.map(function (x, i) {
      var n = x.lcs_characters.name;
      return '<li class="rank-row" style="--i:' + i + '"><span class="rank-row__n">' + String(x.position).padStart(2, '0') + '</span>' +
        '<span class="thumb" aria-hidden="true"><img src="' + esc(x.lcs_characters.image_path || '') + '" alt="" loading="lazy" onerror="this.remove()"></span>' +
        '<span class="rank-row__main"><a href="character-stats.html#' + slug(n) + '" class="char-link"><strong>' + esc(n) + '</strong></a><small>' + x.points + ' pts</small></span>' +
        '<span class="rank-row__side"><span class="rank-row__metric">' + move(x.movement) + '</span></span></li>';
    }).join('');
    if (foot) foot.textContent = 'Week ending ' + new Date(cy.closes_at).toLocaleDateString() + ' \u00b7 Borda points';
  }

  (window.authReady || Promise.resolve()).then(function () {
    Object.keys(MAP).forEach(function (id) { fill(id, MAP[id]); });
  });
})();
