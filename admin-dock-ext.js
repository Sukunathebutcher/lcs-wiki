/* admin-dock-ext.js: extra dock panels (official lists, content, online) + public feeds. Load AFTER admin-dock-global.js. */
(function () {
  'use strict';
  var SB = window.sb; if (!SB) return;
  var PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase().replace('.html', '') || 'index';
  var E = 'lcs_official_entries', LISTS = { 'official-gen0': 'Generation 0', 'official-gen1': 'Generation 1', 'official-gen2': 'Generation 2', 'official-overall': 'Overall' };
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }
  function $(s, r) { return (r || document).querySelector(s); }
  function slug(n) { return String(n || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function note(t) { return '<p class="adock-label" style="text-transform:none;letter-spacing:0">' + t + '</p>'; }
  var IN = 'width:100%;padding:7px;margin:3px 0 8px;border:1px solid var(--line,#3B352D);background:transparent;color:inherit;font:inherit;font-size:.8rem';

  /* ---------- public feeds ---------- */
  function th(s) { return '<span class="thumb" aria-hidden="true">' + (s ? '<img src="' + esc(s) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>'; }
  function nm(n, s) { return '<a href="character-stats.html#' + esc(s || slug(n)) + '" class="char-link"><strong>' + esc(n) + '</strong></a>'; }
  function row(e, i) {
    var tie = !!e.name2;
    return '<li class="rank-row' + (tie ? ' rank-row--tied' : '') + '" style="--i:' + i + '"><span class="rank-row__n">' + ('0' + (i + 1)).slice(-2) + '</span>' +
      (tie ? '<span class="thumb-pair">' + th(e.image) + th(e.image2) + '</span>' : th(e.image)) +
      '<span class="rank-row__main">' + (tie ? '<span class="tie-names">' + nm(e.name, e.slug) + '<span class="tie-eq"><span aria-hidden="true">/</span><span class="sr">tied with</span></span>' + nm(e.name2, e.slug2) + '</span>' : nm(e.name, e.slug)) +
      '<small' + (e.note ? '' : ' class="ph"') + '>' + esc(e.note || '[Short note]') + '</small></span><span class="rank-row__side"><span class="rank-row__metric ph">&mdash;</span></span></li>';
  }
  async function feedOfficial() {
    var r = await SB.from(E).select('*').order('pos'); if (r.error || !r.data) return;
    var by = {}; r.data.forEach(function (e) { (by[e.list_id] = by[e.list_id] || []).push(e); });
    Object.keys(by).forEach(function (id) { var ol = $('#' + id + ' .rank-list'); if (ol) ol.innerHTML = by[id].map(row).join(''); });
  }
  async function feedArticles() {
    var box = $('#articleFeed'), idx = $('#articles ul'); if (!box && !idx) return;
    var r = await SB.from('lcs_articles').select('*').order('created_at', { ascending: false }).limit(box ? 50 : 3);
    if (r.error || !r.data || !r.data.length) return;
    if (box) box.innerHTML = r.data.map(function (a) {
      return '<article class="panel art-card"><span class="thumb art-card__img" aria-hidden="true">' + (a.image ? '<img src="' + esc(a.image) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
        '<h2 class="art-card__t">' + esc(a.title) + '</h2><p class="label">' + esc([a.author, new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' \u00b7 ')) + '</p><p>' + esc(a.summary) + '</p></article>';
    }).join('');
    if (idx) idx.innerHTML = r.data.map(function (a) { return '<li class="mini">' + th(a.image) + '<a href="Articles.html"><strong>' + esc(a.title) + '</strong><small>' + esc(a.summary || '') + '</small></a></li>'; }).join('');
  }
  async function feedReviews() {
    var ul = $('#weekly ul.panel'); if (!ul) return;
    var r = await SB.from('lcs_chapter_reviews').select('*').order('created_at', { ascending: false }).limit(20);
    if (r.error || !r.data || !r.data.length) return;
    ul.innerHTML = r.data.map(function (v) {
      return '<li class="review-row"><span class="review-row__date">' + new Date(v.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</span><div><a class="review-row__title" href="#">' + esc(v.title) + '</a><p>' + esc([v.chapter, v.author].filter(Boolean).join(' \u00b7 ')) + '</p>' + (v.excerpt ? '<p>' + esc(v.excerpt) + '</p>' : '') + '</div><a class="review-row__link" href="#">Read review</a></li>';
    }).join('');
  }

  /* ---------- presence heartbeat (every signed-in visitor) ---------- */
  async function beat() {
    if (document.hidden) return;
    var s = await SB.auth.getSession(), u = s.data && s.data.session && s.data.session.user; if (!u) return;
    SB.from('lcs_presence').upsert({ user_id: u.id, name: (u.user_metadata && u.user_metadata.username) || (u.email || 'user').split('@')[0], page: PAGE, seen_at: new Date().toISOString() });
  }

  /* ---------- dock panel: official lists ---------- */
  var cur = 'official-gen0';
  async function official() {
    var p = $('#adp-official'); if (!p) return;
    var r = await SB.from(E).select('*').eq('list_id', cur).order('pos');
    if (r.error) { p.innerHTML = note('Run <code>sql/lcs-admin-setup.sql</code> in Supabase first. (' + esc(r.error.message) + ')'); return; }
    var rows = r.data || [];
    p._rows = rows;
    p.innerHTML = '<select data-act="list" style="' + IN + '">' + Object.keys(LISTS).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + LISTS[k] + '</option>'; }).join('') + '</select>' +
      (rows.length ? '' : note('This list is not in the database yet.') + (($('#' + cur + ' .rank-row')) ? '<button class="adock-btn adock-btn--accent" data-act="import">Import current list from this page</button>' : '')) +
      rows.map(function (e, i) {
        return '<div style="padding:7px 0;border-bottom:1px solid var(--line,#3B352D)"><div style="display:flex;gap:6px;align-items:center"><b style="width:22px">' + (i + 1) + '</b><span style="flex:1;font-size:.82rem">' + esc(e.name) + (e.name2 ? ' / ' + esc(e.name2) : '') + '</span>' +
          '<button class="adock-btn" data-act="up" data-i="' + i + '">\u2191</button><button class="adock-btn" data-act="dn" data-i="' + i + '">\u2193</button><button class="adock-btn adock-btn--danger" data-act="del" data-i="' + i + '">\u2715</button></div>' +
          '<input data-act="note" data-i="' + i + '" value="' + esc(e.note || '') + '" placeholder="Short note" style="' + IN + ';margin-bottom:0"></div>';
      }).join('') +
      '<p class="adock-label" style="margin-top:14px">Add a character (fill name 2 for a tie)</p>' +
      ['name:Name', 'image:Image path', 'name2:Name 2 (tie, optional)', 'image2:Image 2 path', 'note:Note', 'at:Position (blank = end)'].map(function (f) { f = f.split(':'); return '<input data-f="' + f[0] + '" placeholder="' + f[1] + '" style="' + IN + '">'; }).join('') +
      '<button class="adock-btn adock-btn--accent" data-act="add">Add to list</button><p class="adock-label" id="adoMsg"></p>';
    if (!p._wired) { p._wired = true; p.addEventListener('click', offClick); p.addEventListener('change', offChange); }
  }
  async function save(rows) { var r = await SB.from(E).upsert(rows.map(function (x, i) { x.pos = i + 1; return x; })); await feedOfficial(); return r; }
  async function offChange(e) {
    var t = e.target, p = $('#adp-official');
    if (t.dataset.act === 'list') { cur = t.value; return official(); }
    if (t.dataset.act === 'note') { await SB.from(E).update({ note: t.value }).eq('id', p._rows[+t.dataset.i].id); feedOfficial(); }
  }
  async function offClick(e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var p = $('#adp-official'), rows = p._rows.slice(), i = +b.dataset.i, a = b.dataset.act, msg = $('#adoMsg');
    if (a === 'up' && i > 0) { rows.splice(i - 1, 0, rows.splice(i, 1)[0]); await save(rows); }
    if (a === 'dn' && i < rows.length - 1) { rows.splice(i + 1, 0, rows.splice(i, 1)[0]); await save(rows); }
    if (a === 'del' && confirm('Remove this entry?')) { await SB.from(E).delete().eq('id', rows[i].id); rows.splice(i, 1); await save(rows); }
    if (a === 'import') {
      var dom = [].map.call(document.querySelectorAll('#' + cur + ' .rank-row'), function (li) {
        var n = [].map.call(li.querySelectorAll('strong'), function (s) { return s.textContent; }), im = [].map.call(li.querySelectorAll('.thumb img'), function (x) { return x.getAttribute('src'); }),
          sl = [].map.call(li.querySelectorAll('a.char-link'), function (x) { return (x.getAttribute('href') || '').split('#')[1] || ''; }), sm = li.querySelector('small');
        return { list_id: cur, name: n[0], name2: n[1] || null, image: im[0] || null, image2: im[1] || null, slug: sl[0] || slug(n[0]), slug2: sl[1] || null, note: sm && !sm.classList.contains('ph') ? sm.textContent : null };
      });
      var ins = await SB.from(E).insert(dom); if (ins.error) { alert(ins.error.message); return; } rows = [];
      var all = await SB.from(E).select('*').eq('list_id', cur).order('id'); await save(all.data || []);
    }
    if (a === 'add') {
      var f = {}; [].forEach.call(p.querySelectorAll('[data-f]'), function (x) { f[x.dataset.f] = x.value.trim(); });
      if (!f.name) { msg.textContent = 'Enter a name.'; return; }
      var ins2 = await SB.from(E).insert({ list_id: cur, pos: 999, name: f.name, image: f.image || null, name2: f.name2 || null, image2: f.image2 || null, slug: slug(f.name), slug2: f.name2 ? slug(f.name2) : null, note: f.note || null }).select().single();
      if (ins2.error) { msg.textContent = ins2.error.message; return; }
      var at = Math.min(Math.max((+f.at || rows.length + 1) - 1, 0), rows.length); rows.splice(at, 0, ins2.data); await save(rows);
    }
    official();
  }

  /* ---------- dock panel: content (articles, chapter reviews) ---------- */
  var FORMS = {
    articles: { table: 'lcs_articles', title: 'New article', fields: ['title:Title', 'author:Author', 'image:Image path', 'summary:Summary'], show: ['index', 'articles'] },
    reviews: { table: 'lcs_chapter_reviews', title: 'New chapter review', fields: ['title:Review title', 'chapter:Chapter number or range', 'author:Author', 'excerpt:Excerpt'], show: ['index', 'chapter-reviews'] }
  };
  async function content() {
    var p = $('#adp-content'); if (!p) return; var html = '';
    for (var k in FORMS) {
      var F = FORMS[k]; if (F.show.indexOf(PAGE) < 0) continue;
      var r = await SB.from(F.table).select('id,title').order('created_at', { ascending: false }).limit(8);
      if (r.error) { p.innerHTML = note('Run <code>sql/lcs-admin-setup.sql</code> in Supabase first. (' + esc(r.error.message) + ')'); return; }
      html += '<p class="adock-label">' + F.title + '</p>' + F.fields.map(function (f) { f = f.split(':'); return f[0] === 'summary' || f[0] === 'excerpt' ? '<textarea rows="3" data-k="' + k + '" data-f="' + f[0] + '" placeholder="' + f[1] + '" style="' + IN + '"></textarea>' : '<input data-k="' + k + '" data-f="' + f[0] + '" placeholder="' + f[1] + '" style="' + IN + '">'; }).join('') +
        '<button class="adock-btn adock-btn--accent" data-k="' + k + '" data-act="pub">Publish</button><p class="adock-label" data-msg="' + k + '"></p>' +
        (r.data || []).map(function (x) { return '<div style="display:flex;gap:6px;padding:5px 0;border-bottom:1px solid var(--line,#3B352D);font-size:.8rem"><span style="flex:1">' + esc(x.title) + '</span><button class="adock-btn adock-btn--danger" data-k="' + k + '" data-act="rm" data-id="' + x.id + '">\u2715</button></div>'; }).join('');
    }
    p.innerHTML = html || note('Nothing to add on this page.');
    if (!p._wired) { p._wired = true; p.addEventListener('click', async function (e) {
      var b = e.target.closest('button[data-act]'); if (!b) return; var F = FORMS[b.dataset.k];
      if (b.dataset.act === 'rm') { if (confirm('Delete this?')) await SB.from(F.table).delete().eq('id', +b.dataset.id); }
      else { var o = {}; [].forEach.call(p.querySelectorAll('[data-k="' + b.dataset.k + '"][data-f]'), function (x) { o[x.dataset.f] = x.value.trim() || null; });
        if (!o.title) { p.querySelector('[data-msg="' + b.dataset.k + '"]').textContent = 'Enter a title.'; return; }
        var r2 = await SB.from(F.table).insert(o); if (r2.error) { alert(r2.error.message); return; } }
      feedArticles(); feedReviews(); content();
    }); }
  }

  /* ---------- dock panel: who is online + recent logins ---------- */
  async function online() {
    var p = $('#adp-online'); if (!p) return;
    var since = new Date(Date.now() - 2 * 6e4).toISOString();
    var a = await SB.from('lcs_presence').select('name,page,seen_at').gte('seen_at', since).order('seen_at', { ascending: false });
    var l = await SB.rpc('lcs_recent_logins', { p_limit: 10 });
    if (a.error) { p.innerHTML = note('Run <code>sql/lcs-admin-setup.sql</code> in Supabase first. (' + esc(a.error.message) + ')'); return; }
    var ago = function (d) { var s = Math.max(0, Math.round((Date.now() - new Date(d)) / 1e3)); return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
    p.innerHTML = '<p class="adock-label">Online now (' + (a.data || []).length + ')</p>' + ((a.data || []).map(function (u) { return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line,#3B352D);font-size:.82rem"><span>\ud83d\udfe2 <strong>' + esc(u.name) + '</strong></span><span style="color:var(--muted,#9A917F)">' + esc(u.page) + '</span></div>'; }).join('') || note('Nobody signed in is on the site right now.')) +
      '<p class="adock-label" style="margin-top:14px">Recent logins</p>' + (l.error ? note('Missing <code>lcs_recent_logins</code> (in the SQL file).') : (l.data || []).map(function (u) { return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line,#3B352D);font-size:.82rem"><strong>' + esc(u.name) + '</strong><span style="color:var(--muted,#9A917F)">' + ago(u.last_sign_in_at) + '</span></div>'; }).join(''));
  }
  setInterval(function () { var p = $('#adp-online'); if (p && !p.hidden && !document.hidden) online(); }, 20000);

  window.AdminDockExt = { official: official, content: content, online: online };
  (window.authReady || Promise.resolve()).then(function () { feedOfficial(); feedArticles(); feedReviews(); beat(); setInterval(beat, 45000); });
})();
