/* admin-dock.js — powers the Admin Dock for confirmed admins.
   zones.js handles open/close/tab-switching; this file adds real data.
   Admin = a row in lcs_admins matching the logged-in user's id. */
(function () {
  var SB = window.sb; if (!SB) return;

  /* ── helpers ── */
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }
  function panel(id) { return document.querySelector('.dock__panel[data-panel="' + id + '"]'); }

  /* ── admin check: show gear only for admins ── */
  (window.authReady || Promise.resolve()).then(async function () {
    var r = await SB.rpc('lcs_is_admin');
    if (!r.data) return;                 /* not an admin — gear stays hidden */

    var gear = document.getElementById('dockGear');
    if (gear) gear.hidden = false;       /* override the #admin-hash requirement from zones.js */

    initPolls();
    initRankings();
    initTournament();
  });

  /* ════════════════════════════════════════════
     POLLS PANEL (t0)
     Lists recent matchups; vote totals for closed ones; confirm-winner buttons.
  ════════════════════════════════════════════ */
  var pollsLoaded = false;

  function initPolls() {
    var p = panel('t0'); if (!p) return;
    p.innerHTML = '<p class="mnote">Loading…</p>';
    loadPolls(p);

    /* event delegation — set once */
    p.addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-confirm]'); if (!btn || btn.disabled) return;
      if (!confirm('Confirm this winner? This cannot be undone.')) return;
      btn.disabled = true;
      var r = await SB.rpc('lcs_confirm_winner', {
        p_matchup: +btn.dataset.confirm,
        p_winner:  +btn.dataset.winner
      });
      if (r.error) { alert('Error: ' + r.error.message); btn.disabled = false; return; }
      loadPolls(p);   /* refresh the list */
    });
  }

  async function loadPolls(p) {
    var since = new Date(Date.now() - 30 * 864e5).toISOString();
    var r = await SB.from('lcs_matchups')
      .select('id,round,slot,closes_at,confirmed,char_a,char_b,' +
              'a:lcs_characters!lcs_matchups_char_a_fkey(id,name),' +
              'b:lcs_characters!lcs_matchups_char_b_fkey(id,name),' +
              'tournament:lcs_tournaments(generation)')
      .gte('closes_at', since)
      .order('closes_at', { ascending: false })
      .limit(20);

    if (r.error) { p.innerHTML = '<p class="mnote" style="color:#ff9a9a">Error: ' + esc(r.error.message) + '</p>'; return; }
    if (!r.data || !r.data.length) { p.innerHTML = '<p class="mnote">No matchups in the last 30 days.</p>'; return; }

    var now = new Date();
    var html = '<p class="mnote" style="margin-bottom:8px">Recent matchups</p>';

    r.data.forEach(function (m) {
      var open  = new Date(m.closes_at) > now;
      var aName = m.a ? m.a.name : '(TBD)';
      var bName = m.b ? m.b.name : '(TBD)';
      var statusTxt   = m.confirmed ? '✓ Confirmed' : open ? 'Open' : 'Awaiting confirm';
      var statusColor = m.confirmed ? '#9fe0b0'      : open ? 'var(--muted)' : 'var(--accent)';
      var gen = m.tournament ? 'Gen ' + m.tournament.generation : '?';

      html += '<div style="padding:8px 0;border-bottom:1px solid var(--line)">';
      html += '<div style="display:flex;justify-content:space-between;font-size:var(--fs-2xs);color:var(--muted)">';
      html += '<span>' + gen + ' · Rd ' + m.round + ' · Slot ' + m.slot + '</span>';
      html += '<span style="color:' + statusColor + '">' + statusTxt + '</span>';
      html += '</div>';
      html += '<div style="display:flex;gap:6px;align-items:center;margin:5px 0;font-size:var(--fs-sm)">';
      html += '<strong style="flex:1">' + esc(aName) + '</strong>';
      html += '<span style="color:var(--dim)">vs</span>';
      html += '<strong style="flex:1;text-align:right">' + esc(bName) + '</strong>';
      html += '</div>';

      /* vote totals + confirm buttons for closed, unconfirmed matchups */
      if (!open && !m.confirmed && m.a && m.b) {
        html += '<div id="dk-tot-' + m.id + '" style="font-size:var(--fs-xs);color:var(--muted);margin-bottom:5px">Loading votes…</div>';
        html += '<div style="display:flex;gap:6px">';
        html += '<button class="mbtn" style="font-size:12px;min-height:34px" data-confirm="' + m.id + '" data-winner="' + m.a.id + '">✓ ' + esc(aName) + '</button>';
        html += '<button class="mbtn" style="font-size:12px;min-height:34px" data-confirm="' + m.id + '" data-winner="' + m.b.id + '">✓ ' + esc(bName) + '</button>';
        html += '</div>';
        fetchTotals(m.id, m.a.id, aName, m.b.id, bName);
      }
      html += '</div>';
    });

    /* keep listener wrapper — just replace inner HTML */
    var old = p.querySelector('.dk-polls-inner');
    if (!old) {
      var wrap = document.createElement('div'); wrap.className = 'dk-polls-inner';
      wrap.innerHTML = html; p.innerHTML = ''; p.appendChild(wrap);
    } else {
      old.innerHTML = html;
    }
  }

  async function fetchTotals(mid, aId, aName, bId, bName) {
    var el = document.getElementById('dk-tot-' + mid); if (!el) return;
    var r = await SB.rpc('lcs_matchup_totals', { p_matchup: mid });
    if (r.error || !r.data || !r.data.length) { el.textContent = 'No votes cast.'; return; }
    var total = r.data.reduce(function (s, x) { return s + Number(x.votes); }, 0);
    function pct(id) {
      var row = r.data.find(function (x) { return x.choice === id; });
      return row ? Math.round(100 * row.votes / total) + '% (' + row.votes + ')' : '0%';
    }
    el.textContent = aName + ' ' + pct(aId) + '  vs  ' + bName + ' ' + pct(bId) + '  · ' + total + ' total';
  }

  /* ════════════════════════════════════════════
     RANKINGS PANEL (t4)
     Lists unpublished closed cycles; publish button per cycle.
  ════════════════════════════════════════════ */
  function initRankings() {
    var p = panel('t4'); if (!p) return;
    loadRankings(p);
    p.addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-publish]'); if (!btn || btn.disabled) return;
      if (!confirm('Publish this cycle? Scores become visible to everyone.')) return;
      btn.disabled = true;
      var r = await SB.rpc('lcs_publish_cycle', { p_cycle: +btn.dataset.publish });
      if (r.error) { alert('Error: ' + r.error.message); btn.disabled = false; return; }
      loadRankings(p);
    });
  }

  async function loadRankings(p) {
    var r = await SB.from('lcs_cycles')
      .select('id,category_slug,closes_at,published')
      .lt('closes_at', new Date().toISOString())
      .eq('published', false)
      .order('closes_at', { ascending: false })
      .limit(10);

    if (r.error) { p.innerHTML = '<p class="mnote" style="color:#ff9a9a">Error loading cycles.</p>'; return; }
    var rows = r.data || [];
    var html = '<p class="mnote" style="margin-bottom:8px">Unpublished closed cycles</p>';
    if (!rows.length) {
      html += '<p class="mnote">All cycles published ✓</p>';
    } else {
      rows.forEach(function (c) {
        html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">';
        html += '<span style="font-size:var(--fs-sm)">' + esc(c.category_slug) + '<br><small style="color:var(--muted)">' + new Date(c.closes_at).toLocaleDateString() + '</small></span>';
        html += '<button class="mbtn" style="min-height:32px;font-size:12px;flex:none" data-publish="' + c.id + '">Publish</button>';
        html += '</div>';
      });
    }
    p.innerHTML = html;
  }

  /* ════════════════════════════════════════════
     TOURNAMENT PANEL (t1)
     Form to create a new 16-character tournament.
  ════════════════════════════════════════════ */
  function initTournament() {
    var p = panel('t1'); if (!p) return;

    p.innerHTML = [
      '<p class="mnote" style="margin-bottom:8px">Enter 16 names in pair order — line 1 vs 2, 3 vs 4, … The bracket draw is random.</p>',
      '<div style="display:grid;gap:8px">',
        '<label style="font-size:var(--fs-xs);color:var(--muted)">Name',
        '<input id="dkTName" style="width:100%;margin-top:3px;padding:8px;border:1px solid var(--line);background:transparent;color:var(--white);font:inherit;font-size:var(--fs-sm)" placeholder="Gen 0 – November 2026">',
        '</label>',
        '<label style="font-size:var(--fs-xs);color:var(--muted)">Generation',
        '<select id="dkTGen" style="width:100%;margin-top:3px;padding:8px;border:1px solid var(--line);background:var(--solid);color:var(--white);font:inherit;font-size:var(--fs-sm)">',
          '<option value="0">Gen 0</option><option value="1">Gen 1</option><option value="2">Gen 2</option>',
        '</select></label>',
        '<label style="font-size:var(--fs-xs);color:var(--muted)">16 characters, one per line',
        '<textarea id="dkTChars" rows="16" style="width:100%;margin-top:3px;padding:8px;border:1px solid var(--line);background:transparent;color:var(--white);font:inherit;font-size:var(--fs-sm);resize:vertical" placeholder="Gapryong Kim&#10;Shingen Yamazaki&#10;Jinyoung Park&#10;Kenzo Yamazaki&#10;…"></textarea>',
        '</label>',
        '<label style="font-size:var(--fs-xs);color:var(--muted)">Round 1 closes',
        '<input id="dkTClose" type="datetime-local" style="width:100%;margin-top:3px;padding:8px;border:1px solid var(--line);background:transparent;color:var(--white);font:inherit;font-size:var(--fs-sm)">',
        '</label>',
        '<p class="mnote" id="dkTMsg" style="min-height:1.2em"></p>',
        '<button class="mbtn" id="dkTSubmit" style="min-height:40px">Create tournament</button>',
      '</div>'
    ].join('');

    document.getElementById('dkTSubmit').addEventListener('click', async function () {
      var name    = document.getElementById('dkTName').value.trim();
      var gen     = +document.getElementById('dkTGen').value;
      var chars   = document.getElementById('dkTChars').value.trim().split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      var closeAt = document.getElementById('dkTClose').value;
      var msgEl   = document.getElementById('dkTMsg');

      if (!name)           return void (msgEl.textContent = 'Enter a tournament name.');
      if (chars.length !== 16) return void (msgEl.textContent = 'Need exactly 16 names (got ' + chars.length + ').');
      if (!closeAt)        return void (msgEl.textContent = 'Set a closing date/time for round 1.');

      this.disabled = true; msgEl.textContent = 'Creating…';
      var r = await SB.rpc('lcs_create_tournament_by_names', {
        p_name:       name,
        p_generation: gen,
        p_names:      chars,
        p_closes:     new Date(closeAt).toISOString()
      });
      this.disabled = false;
      if (r.error) { msgEl.textContent = 'Error: ' + r.error.message; return; }
      msgEl.textContent = '✓ Tournament #' + r.data + ' created!';
      document.getElementById('dkTName').value  = '';
      document.getElementById('dkTChars').value = '';
      document.getElementById('dkTClose').value = '';
    });
  }
})();