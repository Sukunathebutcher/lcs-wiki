/* Bracket: fills the Gen 0/1/2 brackets from the newest ACTIVE tournament of that generation (lcs_tournaments + lcs_matchups).
   16 characters: the outer column is hidden; each matchup fills two boxes; confirmed winners move on automatically. */
(function () {
  var SB = window.sb; if (!SB) return;
  var NAMES = ['Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'];
  var st = document.createElement('style');
  st.textContent = '.tb-slide:not(.tb-slide--locked) .tb-half .tb-round:first-child{display:none}.tb-win{border-color:var(--accent,#c0694a)!important;box-shadow:0 0 0 1px var(--accent,#c0694a)}';
  document.head.appendChild(st);
  function box(s) { return document.querySelector('[data-slot="' + s + '"]'); }
  function put(el, c, win) {
    if (!el || !c) return;
    var nm = el.querySelector('.tb-name'), th = el.querySelector('.tb-thumb'), im = th && th.querySelector('img');
    el.classList.remove('tb-team--tbd'); nm.textContent = c.name;
    if (th && !im) { im = document.createElement('img'); im.alt = ''; th.appendChild(im); }
    if (im) { im.src = c.image_path || ''; im.onerror = function () { this.remove(); }; }
    el.classList.toggle('tb-win', !!win);
  }
  function slots(p, m) {
    if (m.round === 4) return [p + '-finalist-a', p + '-finalist-b'];
    var half = 8 / Math.pow(2, m.round - 1) / 2, side = m.slot <= half ? 'L' : 'R', j = ((m.slot - 1) % half) * 2 + 1, col = 'r' + (m.round + 1);
    return [p + '-' + side + '-' + col + '-' + j, p + '-' + side + '-' + col + '-' + (j + 1)];
  }
  function left(ms) { var m = Math.max(0, Math.floor(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? d + 'd ' + h + 'h' : h + 'h ' + (m % 60) + 'm'; }

  async function load() {
    var t = await SB.from('lcs_tournaments').select('id,generation').eq('status', 'active').order('id', { ascending: false });
    var pick = {}; (t.data || []).forEach(function (x) { if (!(x.generation in pick)) pick[x.generation] = x.id; });
    await Promise.all(Object.keys(pick).map(async function (g) {
      var r = await SB.from('lcs_matchups').select('round,slot,opens_at,closes_at,winner_id,confirmed,char_a,char_b,a:lcs_characters!lcs_matchups_char_a_fkey(name,image_path),b:lcs_characters!lcs_matchups_char_b_fkey(name,image_path)').eq('tournament_id', pick[g]);
      var p = 'g' + g, ms = r.data || [], cur = 4;
      ms.forEach(function (m) {
        var s = slots(p, m); put(box(s[0]), m.a, m.confirmed && m.winner_id === m.char_a); put(box(s[1]), m.b, m.confirmed && m.winner_id === m.char_b);
        if (!m.confirmed && m.round < cur) cur = m.round;
        if (m.round === 4 && m.confirmed) put(box(p + '-winner'), m.winner_id === m.char_a ? m.a : m.b, true);
      });
      var w = box(p + '-winner'), sl = w && w.closest('.tb-slide'); if (!sl) return;
      var open = ms.filter(function (m) { return m.round === cur && !m.confirmed && m.opens_at && new Date(m.closes_at) > new Date(); }).map(function (m) { return new Date(m.closes_at); }).sort(function (a, b) { return a - b; });
      sl.querySelector('.tb-label__t').textContent = 'Gen ' + g + ' \u00b7 ' + NAMES[cur - 1];
      sl.querySelector('.mchip').textContent = open.length ? 'Closes in ' + left(open[0] - new Date()) : 'Awaiting confirmation';
    }));
  }
  (window.authReady || Promise.resolve()).then(function () {
    load(); SB.channel('lcs-bracket').on('postgres_changes', { event: '*', schema: 'public', table: 'lcs_matchups' }, load).subscribe();
  });
})();
