/* =====================================================================
   article.js — Article page (LCSWiki)
   Loads after: supabase-client.js, auth-state.js. Needs window.sb and
   window.authReady/window.currentUser from those two files.

   ---------------------------------------------------------------------
   DATABASE — run once in the Supabase SQL editor before this page
   will show full articles and accept comments.
   ---------------------------------------------------------------------

   1. lcs_articles already exists (id, title, author, image, summary,
      created_at — used by admin-dock-ext.js). It just needs a body
      column for the full article text/HTML:

        alter table lcs_articles add column if not exists body text;

      "author" is left in place but unused for display: every article
      is bylined "S.thebutcher" site-wide (see BYLINE below), not per
      article, so the admin dock's author field is just an internal
      note and this page never reads it.

   2. New table for comments — logged-in users only, 30 characters max,
      held for approval before anyone else can see them:

        create table if not exists lcs_article_comments (
          id          bigint generated always as identity primary key,
          article_id  bigint not null references lcs_articles(id) on delete cascade,
          user_id     uuid not null references auth.users(id) on delete cascade,
          username    text not null,
          body        text not null check (char_length(body) <= 30),
          status      text not null default 'pending' check (status in ('pending','approved','rejected')),
          created_at  timestamptz not null default now()
        );

        alter table lcs_article_comments enable row level security;

        -- everyone can read approved comments, plus their own pending ones
        create policy "read approved or own" on lcs_article_comments
          for select using (status = 'approved' or user_id = auth.uid());

        -- a logged-in user can only post as themselves
        create policy "insert own" on lcs_article_comments
          for insert with check (auth.uid() = user_id);

        -- admins approve / reject (reuses the lcs_is_admin() you already have)
        create policy "admin update" on lcs_article_comments
          for update using (lcs_is_admin());

   See admin-dock-functions.md for the admin-dock panels these two
   changes unlock (a body editor on articles, and a comment-moderation
   queue) — that file is written for your separate admin-dock project,
   on purpose not built here.
   ===================================================================== */
(function () {
  'use strict';
  if (!window.sb) return;
  var SB = window.sb;
  var TABLE = 'lcs_articles';
  var COMMENTS = 'lcs_article_comments';
  var MAXLEN = 30;
  var MORE_STEP = 10;

  function $(id) { return document.getElementById(id); }
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }
  function fmt(dt) { return dt ? new Date(dt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  function msg(id, text, type) {
    var el = $(id); if (!el) return;
    el.textContent = text || '';
    el.className = el.className.replace(/\s*\b(ok|err)\b/g, '') + (type ? ' ' + type : '');
  }

  function getId() {
    var p = new URLSearchParams(location.search), id = +p.get('id');
    return id > 0 ? id : null;
  }

  /* ---------- data ---------- */
  async function loadList() {
    var r = await SB.from(TABLE).select('id,title,summary,image,created_at').order('created_at', { ascending: false }).limit(200);
    if (r.error) { console.error(r.error); return []; }
    return r.data || [];
  }
  async function loadArticle(id) {
    var q = SB.from(TABLE).select('*');
    q = id ? q.eq('id', id) : q.order('created_at', { ascending: false });
    var r = await q.limit(1).maybeSingle();
    if (r.error) { console.error(r.error); return null; }
    return r.data;
  }

  /* ---------- render: hero + header + body ---------- */
  function renderHero(a) {
    var hero = $('articleHero'), img = $('articleImage');
    hero.classList.remove('is-missing');
    if (a.image) { img.src = a.image; img.alt = ''; }
    else { img.removeAttribute('src'); hero.classList.add('is-missing'); }
  }
  function renderArticle(a) {
    $('articleTitle').textContent = a.title || 'Untitled';
    $('articleSummary').textContent = a.summary || '';
    var d = $('articleDate'); d.textContent = fmt(a.created_at); d.setAttribute('datetime', a.created_at || '');
    renderHero(a);
    var body = $('articleBody'), html = (a.body || '').trim();
    body.innerHTML = html ? html : '<p class="ph">' + esc(a.summary || 'This article has no content yet.') + '</p>';
    document.title = (a.title || 'Article') + ' — LCSWiki';
  }
  function renderMissing() {
    $('articleTitle').textContent = 'Article not found';
    $('articleSummary').textContent = '';
    $('articleBody').innerHTML = '<p class="ph">This article doesn’t exist or hasn’t been published yet.</p>';
    $('articleHero').classList.add('is-missing');
  }

  /* ---------- render: sidebar + bottom list ---------- */
  function sideItemHtml(a, isCurrent) {
    return '<li class="article-side__item"><a class="article-side__link" href="article.html?id=' + a.id + '"' +
      (isCurrent ? ' aria-current="page"' : '') + '>' + esc(a.title) +
      '<time datetime="' + esc(a.created_at || '') + '">' + fmt(a.created_at) + '</time></a></li>';
  }
  function renderSide(list, currentId) {
    var ul = $('articleSideList');
    ul.innerHTML = list.length ? list.map(function (a) { return sideItemHtml(a, a.id === currentId); }).join('')
      : '<li class="article-side__item ph">No articles yet.</li>';
  }

  function moreItemHtml(a, isCurrent) {
    return '<li class="article__more-item"' + (isCurrent ? ' aria-current="page"' : '') + '>' +
      '<span class="article__more-thumb">' + (a.image ? '<img src="' + esc(a.image) + '" alt="" loading="lazy" onerror="this.parentNode.style.display=\'none\'">' : '') + '</span>' +
      '<a class="article__more-main" href="article.html?id=' + a.id + '"><strong>' + esc(a.title) + '</strong><small>' + fmt(a.created_at) + '</small></a></li>';
  }
  function renderMore(list, currentId) {
    var ul = $('articleMoreList'), btn = $('articleMoreBtn');
    if (!list.length) { ul.innerHTML = '<li class="ph">No articles yet.</li>'; btn.hidden = true; return; }
    function draw(n) {
      ul.innerHTML = list.slice(0, n).map(function (a) { return moreItemHtml(a, a.id === currentId); }).join('');
      btn.hidden = n >= list.length;
    }
    draw(Math.min(MORE_STEP, list.length));
    btn.onclick = function () { draw(list.length); };
  }

  /* ---------- mobile sidebar toggle ---------- */
  function wireSideToggle() {
    var btn = $('articleSideToggle'), panel = $('articleSidePanel');
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      panel.hidden = open;
    });
  }

  /* ---------- comments ---------- */
  function paintAuthUI() {
    var form = $('commentForm'), login = $('commentLogin'), u = window.currentUser;
    form.hidden = !u; login.hidden = !!u;
  }
  function commentItemHtml(c) {
    return '<li class="comments__item"><div class="comments__item-head"><span class="comments__user">' + esc(c.username) + '</span>' +
      (c.status === 'pending' ? '<span class="comments__pending">Pending</span>' : '') +
      '<span class="comments__time">' + fmt(c.created_at) + '</span></div>' +
      '<p class="comments__body">' + esc(c.body) + '</p></li>';
  }
  async function loadComments(articleId) {
    var list = $('commentList');
    var r = await SB.from(COMMENTS).select('*').eq('article_id', articleId).order('created_at', { ascending: false }).limit(100);
    if (r.error) { list.innerHTML = '<li class="ph">Comments unavailable right now.</li>'; return; }
    var rows = r.data || [];
    list.innerHTML = rows.length ? rows.map(commentItemHtml).join('') : '<li class="ph">No comments yet — be the first.</li>';
  }
  function wireComments(articleId) {
    var form = $('commentForm'), input = $('commentInput'), count = $('commentCount');
    function paintCount() { count.textContent = input.value.length + '/' + MAXLEN; }
    input.addEventListener('input', paintCount);
    paintCount();

    paintAuthUI();
    document.addEventListener('ascend:authchange', paintAuthUI);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var u = window.currentUser; if (!u) return;
      var text = input.value.trim();
      if (!text) { msg('commentMsg', 'Write something first.', 'err'); return; }
      if (text.length > MAXLEN) { msg('commentMsg', 'Keep it to ' + MAXLEN + ' characters.', 'err'); return; }
      var btn = form.querySelector('button[type="submit"]'); btn.disabled = true;
      var r = await SB.from(COMMENTS).insert({ article_id: articleId, user_id: u.id, username: u.username, body: text, status: 'pending' });
      btn.disabled = false;
      if (r.error) { msg('commentMsg', 'Error: ' + r.error.message, 'err'); return; }
      input.value = ''; paintCount();
      msg('commentMsg', 'Posted — visible once approved.', 'ok');
      loadComments(articleId);
    });
  }

  /* ---------- boot ---------- */
  async function init() {
    wireSideToggle();
    var id = getId();
    var article = await loadArticle(id);
    if (!article) { renderMissing(); return; }
    renderArticle(article);

    var list = await loadList();
    renderSide(list, article.id);
    renderMore(list, article.id);

    await (window.authReady || Promise.resolve());
    wireComments(article.id);
    loadComments(article.id);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();