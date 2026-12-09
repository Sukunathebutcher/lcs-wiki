/* Weekly Matchups: live voting cards from lcs_matchups. One vote per account, changeable until the deadline.
   Totals come from lcs_matchup_totals and only exist after a poll closes. */
(function () {
  var SB = window.sb, host = document.getElementById('lcsMatchups'); if (!host) return;
  if (!SB) { host.innerHTML = '<p class="mnote">Not connected to Supabase: css/supabase-client.js did not create window.sb. Press F12, open Console, and look for red errors.</p>'; return; }
  var user = null, rows = [], mine = {};
  var st = document.createElement('style');
  st.textContent = '.mside.is-picked .mthumb{outline:3px solid var(--accent,#c0694a)}.mthumb img{width:100%;height:100%;object-fit:cover;display:block}.mside[data-c]{cursor:pointer}.mbtn.is-picked{border-color:var(--accent,#c0694a);color:var(--accent,#c0694a)}';
  document.head.appendChild(st);
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML; }
  function left(ms) { if (ms <= 0) return 'Closed'; var m = Math.floor(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return 'Closes in ' + (d ? d + 'd ' : '') + (h || d ? h + 'h ' : '') + (m % 60) + 'm'; }
  function side(c, pick, open) { return '<div class="mside' + (pick ? ' is-picked' : '') + '"' + (open ? ' data-c="' + c.id + '" role="button" tabindex="0"' : '') + '><span class="mside__name">' + esc(c.name) + '</span><div class="mthumb"><img src="' + esc(c.image_path || '') + '" alt="" loading="lazy" onerror="this.remove()"></div></div>'; }

  async function load() {
    var now = new Date().toISOString(), since = new Date(Date.now() - 7 * 864e5).toISOString();
    var r = await SB.from('lcs_matchups').select('id,round,closes_at,winner_id,confirmed,char_a,char_b,a:lcs_characters!lcs_matchups_char_a_fkey(id,name,image_path),b:lcs_characters!lcs_matchups_char_b_fkey(id,name,image_path)')
      .not('char_a', 'is', null).not('char_b', 'is', null).lte('opens_at', now).gte('closes_at', since).order('closes_at');
    if (r.error) { host.innerHTML = '<p class="mnote">Could not load matchups: ' + esc(r.error.message) + '</p>'; return; }
    rows = r.data || [];
    var ids = rows.map(function (m) { return m.id; });
    mine = {};
    if (ids.length) { var v = await SB.from('lcs_matchup_votes').select('matchup_id,choice').in('matchup_id', ids); (v.data || []).forEach(function (x) { mine[x.matchup_id] = x.choice; }); }
    var tot = {};
    await Promise.all(rows.filter(function (m) { return new Date(m.closes_at) < new Date(); }).map(async function (m) { var t = await SB.rpc('lcs_matchup_totals', { p_matchup: m.id }); tot[m.id] = t.data || []; }));
    render(tot);
  }
  function render(tot) {
    var chip = document.getElementById('weeklyCount'); if (chip) chip.textContent = rows.length + ' matchup' + (rows.length === 1 ? '' : 's');
    if (!rows.length) {
      var ph = ''; for (var i = 1; i <= 8; i++) ph += '<div class="mcard"><div class="mcard__top"><h3 class="mcard__n">' + (i < 10 ? '0' : '') + i + '</h3><span class="mcard__chip">Draft</span></div><div class="mcard__duel"><div class="mside"><span class="mside__name ph">[Character A]</span><div class="mthumb"></div></div><span class="mcard__vs">VS</span><div class="mside"><span class="mside__name ph">[Character B]</span><div class="mthumb"></div></div></div><div class="mactions"><button class="mbtn" type="button" disabled>Vote A</button><button class="mbtn" type="button" disabled>Vote B</button></div></div>';
      host.innerHTML = ph + '<p class="mnote" style="grid-column:1/-1">No tournament is active yet. The 8 matchups you choose will appear here.</p>'; return;
    }
    host.innerHTML = rows.map(function (m) {
      var open = new Date(m.closes_at) > new Date(), p = mine[m.id], t = tot[m.id] || [], sum = t.reduce(function (s, x) { return s + Number(x.votes); }, 0);
      function pct(id) { var x = t.filter(function (y) { return y.choice === id; })[0]; return sum ? Math.round(100 * Number(x ? x.votes : 0) / sum) + '%' : '0%'; }
      var foot = open ? (p ? 'Your vote is saved. You can change it until the poll closes.' : 'Pick a winner.') : (sum ? m.a.name + ' ' + pct(m.a.id) + ' \u00b7 ' + m.b.name + ' ' + pct(m.b.id) + ' \u00b7 ' + sum + ' votes' : 'No votes were cast.') + (m.confirmed ? '' : ' \u00b7 Winner awaiting confirmation');
      return '<div class="mcard" data-m="' + m.id + '" data-close="' + m.closes_at + '"><div class="mcard__top"><h3 class="mcard__n">Round ' + m.round + '</h3><span class="mcard__chip cd">' + left(new Date(m.closes_at) - new Date()) + '</span></div>' +
        '<div class="mcard__duel">' + side(m.a, p === m.a.id, open) + '<span class="mcard__vs">VS</span>' + side(m.b, p === m.b.id, open) + '</div>' +
        '<div class="mactions"><button class="mbtn' + (p === m.a.id ? ' is-picked' : '') + '" type="button" data-c="' + m.a.id + '"' + (open ? '' : ' disabled') + '>' + esc(m.a.name) + '</button><button class="mbtn' + (p === m.b.id ? ' is-picked' : '') + '" type="button" data-c="' + m.b.id + '"' + (open ? '' : ' disabled') + '>' + esc(m.b.name) + '</button></div><p class="mnote">' + foot + '</p></div>';
    }).join('');
  }
  host.addEventListener('click', async function (e) {
    var b = e.target.closest('[data-c]'); if (!b || b.disabled) return;
    var card = b.closest('[data-m]'); b.disabled = true;
    var r = await SB.rpc('lcs_cast_vote', { p_matchup: +card.dataset.m, p_choice: +b.dataset.c });
    if (r.error) { card.querySelector('.mnote').textContent = 'Could not save your vote: ' + r.error.message; b.disabled = false; return; }
    load();
  });
  setInterval(function () { [].forEach.call(host.querySelectorAll('[data-close]'), function (c) { c.querySelector('.cd').textContent = left(new Date(c.dataset.close) - new Date()); }); }, 30000);
  (window.authReady || Promise.resolve()).then(function () { load(); SB.channel('lcs-matchup-cards').on('postgres_changes', { event: '*', schema: 'public', table: 'lcs_matchups' }, load).subscribe(); });
})();
