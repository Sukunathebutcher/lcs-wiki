/* ================================================================
   admin-dock-articles.js  —  LCSWiki articles admin dock
   Self-contained IIFE. Renders only for admin + sub-admins.
   Admin sees: Articles | Suggestions | Comments | Approvals
   Sub-admin sees: Articles | Suggestions | Comments
   ================================================================

   REQUIRED MIGRATIONS (run sql/articles-migrations.sql first,
   then sql/subadmin-migrations.sql):
   - lcs_articles: body, tag, status columns
   - lcs_article_suggestions table
   - lcs_article_comments table
   - lcs_roles table
   - lcs_article_approvals table
   - lcs_presence table
   - lcs_invites table
   - lcs_is_sub_admin() function

   INVITE SETUP — two methods, both work independently:

   METHOD 1 — Email (Supabase Edge Function):
   Deploy edge-functions/invite-user/index.ts to your Supabase project:
     supabase functions deploy invite-user
   Then paste the function URL into INVITE_EDGE_FN_URL below.
   Format: https://<your-project-ref>.supabase.co/functions/v1/invite-user
   The invitee gets a magic-link email and lands on Articles.html on click.

   METHOD 2 — WhatsApp (CallMeBot):
   One-time setup (do this once from your own WhatsApp):
     1. Add +34 644 60 70 83 as a contact named "CallMeBot"
     2. Send it this exact message: I allow callmebot to send me messages
     3. You'll receive your API key in reply
     4. Fill in CALLMEBOT_PHONE + CALLMEBOT_APIKEY below (keep private, never commit)
   The invitee gets a WhatsApp message with a sign-up link they tap to join.
   The sign-up link points to your Articles page — they create an account,
   then you grant them sub-admin from the Approvals tab.

   Both methods log the invite in lcs_invites regardless.
   ================================================================ */

(function () {
  'use strict';

  /* ── CONFIG — fill these in, keep out of git ─────────────────

     Email invites (Edge Function):                               */
  const INVITE_EDGE_FN_URL = '';  // 'https://xxxx.supabase.co/functions/v1/invite-user'

  /* WhatsApp invites (CallMeBot) — YOUR details, never the invitee's: */
  const CALLMEBOT_PHONE  = '447927615982';  // e.g. '447700900000' (no + sign)
  const CALLMEBOT_APIKEY = '1245829'; // given to you by CallMeBot
  const WA_INVITE_ENABLED = false; // set true once you've filled in the two lines above

  /* Site URL — used in the WhatsApp invite message link:        */
  const SITE_URL = 'https://your-site.com'; // e.g. 'https://lcswiki.netlify.app'

  /* Presence ping interval (ms) — how often sub-admins broadcast "I'm here" */
  const PRESENCE_INTERVAL = 60_000;

  /* ── HELPERS ─────────────────────────────────────────────── */
  const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}) : '';
  const fmtTime = iso => iso ? new Date(iso).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '';
  const isOnline = iso => iso && (Date.now() - new Date(iso).getTime()) < 90_000;

  /* ── STATE ───────────────────────────────────────────────── */
  const ST = {
    open: false,
    tab: 'articles',
    isAdmin: false,
    isSubAdmin: false,
    user: null,
    articles: [],
    suggestions: [],
    comments: [],
    approvals: [],       // pending approval requests (admin only)
    users: [],           // presence list (admin only)
    suggFilter: 'all',
    editing: null,       // article being edited
    newBadge: 0,         // new suggestions badge
    pendBadge: 0,        // pending comments badge
    approvBadge: 0,      // pending approvals badge (admin)
  };
  let SB;
  let presenceTimer = null;

  /* ── INJECTED CSS ────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('adk-styles')) return;
    const s = document.createElement('style');
    s.id = 'adk-styles';
    s.textContent = `
/* ── gear button ── */
#adk-gear {
  position: fixed; bottom: 16px; right: 16px; z-index: 9000;
  width: 48px; height: 48px; border-radius: 50%;
  background: #C0694A; border: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  font-size: 20px; color: #fff;
  box-shadow: 0 2px 12px rgba(0,0,0,.55);
  transition: transform .2s, background .15s;
}
#adk-gear:hover { background: #a8573b; transform: rotate(30deg); }

/* badge on gear */
#adk-gear .adk-badge {
  position: absolute; top: 0; right: 0;
  background: #e8c14a; color: #0d0d0f;
  font-size: 10px; font-weight: 700;
  min-width: 16px; height: 16px; border-radius: 8px;
  padding: 0 4px;
  display: flex; align-items: center; justify-content: center;
  line-height: 1;
}

/* ── panel ── */
#adk-panel {
  position: fixed; top: 0; right: 0; bottom: 0;
  width: min(480px, 100vw);
  background: #1E1B17; border-left: 1px solid #3B352D;
  z-index: 8999;
  display: flex; flex-direction: column;
  transform: translateX(100%);
  transition: transform .28s cubic-bezier(.4,0,.2,1);
  box-shadow: -4px 0 32px rgba(0,0,0,.5);
}
#adk-panel.is-open { transform: translateX(0); }

/* ── panel header ── */
.adk-header {
  display: flex; align-items: center; gap: 10px;
  padding: 16px 18px;
  border-bottom: 1px solid #3B352D;
  flex: none;
}
.adk-header__title {
  font-family: 'Anton','Arial Narrow',Impact,sans-serif;
  font-size: 17px; font-weight: 400; letter-spacing: .08em;
  text-transform: uppercase; color: #F5F1E9;
  flex: 1;
}
.adk-header__user {
  font-size: 12px; color: #9A917F;
  display: flex; align-items: center; gap: 6px;
}
.adk-dot { width: 7px; height: 7px; border-radius: 50%; background: #4caf50; }
.adk-close {
  width: 32px; height: 32px; border-radius: 4px;
  background: transparent; border: 1px solid #3B352D;
  color: #9A917F; font-size: 18px; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; transition: color .15s, border-color .15s;
}
.adk-close:hover { color: #F5F1E9; border-color: #9A917F; }

/* ── tabs ── */
.adk-tabs {
  display: flex; border-bottom: 1px solid #3B352D;
  flex: none; overflow-x: auto;
  scrollbar-width: none;
}
.adk-tabs::-webkit-scrollbar { display: none; }
.adk-tab {
  flex: 1; min-width: 0;
  padding: 11px 10px;
  background: none; border: none; border-bottom: 2px solid transparent;
  color: #9A917F; font-size: 12px; font-weight: 700;
  letter-spacing: .1em; text-transform: uppercase;
  cursor: pointer; white-space: nowrap;
  transition: color .15s;
  position: relative;
}
.adk-tab:hover { color: #DDD5C5; }
.adk-tab.is-active { color: #C0694A; border-bottom-color: #C0694A; }
.adk-tab .adk-badge {
  position: absolute; top: 6px; right: 6px;
  background: #C0694A; color: #fff;
  font-size: 9px; font-weight: 700;
  min-width: 14px; height: 14px; border-radius: 7px;
  padding: 0 3px;
  display: flex; align-items: center; justify-content: center;
}

/* ── body / scroll area ── */
.adk-body {
  flex: 1; overflow-y: auto; padding: 18px;
  display: flex; flex-direction: column; gap: 12px;
}
.adk-body::-webkit-scrollbar { width: 4px; }
.adk-body::-webkit-scrollbar-track { background: transparent; }
.adk-body::-webkit-scrollbar-thumb { background: #3B352D; border-radius: 2px; }

/* ── section heads inside panel ── */
.adk-sh {
  font-size: 11px; font-weight: 700; letter-spacing: .12em;
  text-transform: uppercase; color: #6F6759;
  border-bottom: 1px solid #3B352D; padding-bottom: 6px;
  margin-bottom: 8px;
}

/* ── article list ── */
.adk-art-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 10px; border: 1px solid #3B352D;
  background: #2A2520; cursor: pointer;
  transition: border-color .15s, background .15s;
}
.adk-art-row:hover { border-color: #9A917F; background: #332E28; }
.adk-art-row.is-editing { border-color: #C0694A; }
.adk-art-thumb {
  flex: none; width: 44px; height: 44px; overflow: hidden;
  background: repeating-linear-gradient(135deg,#1B1815 0 5px,#25211D 5px 6px);
  border: 1px solid #3B352D;
}
.adk-art-thumb img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 8%; }
.adk-art-main { flex: 1; min-width: 0; }
.adk-art-main strong { display: block; color: #F5F1E9; font-size: 13px; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.adk-art-main small { color: #9A917F; font-size: 11px; }
.adk-art-status {
  font-size: 10px; font-weight: 700; letter-spacing: .1em;
  text-transform: uppercase; padding: 2px 7px;
  border: 1px solid;
}
.adk-art-status.live  { color: #7ec887; border-color: rgba(126,200,135,.35); }
.adk-art-status.draft { color: #9A917F; border-color: #3B352D; }
.adk-art-status.pending { color: #e8c14a; border-color: rgba(232,193,74,.35); }

/* ── article editor ── */
.adk-editor { display: flex; flex-direction: column; gap: 12px; }
.adk-editor__title {
  font-family: 'Anton','Arial Narrow',Impact,sans-serif;
  font-size: 14px; letter-spacing: .06em; text-transform: uppercase;
  color: #9A917F; margin-bottom: 4px;
}
.adk-field { display: flex; flex-direction: column; gap: 5px; }
.adk-label { font-size: 11px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #6F6759; }
.adk-input, .adk-select, .adk-textarea {
  width: 100%; background: #151311; border: 1px solid #3B352D;
  color: #DDD5C5; font-family: 'DM Sans',system-ui,sans-serif;
  font-size: 13px; padding: 9px 11px; outline: none;
  transition: border-color .15s;
}
.adk-input:focus, .adk-select:focus, .adk-textarea:focus { border-color: #C0694A; }
.adk-textarea { resize: vertical; min-height: 180px; line-height: 1.6; }
.adk-textarea--lg { min-height: 320px; }
.adk-select { appearance: none; cursor: pointer; }
.adk-hint { font-size: 11px; color: #6F6759; }

/* ── editor actions ── */
.adk-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
.adk-btn {
  flex: 1; min-width: 80px;
  padding: 9px 14px; border: 1px solid #3B352D;
  background: #2A2520; color: #DDD5C5;
  font-size: 11px; font-weight: 700; letter-spacing: .1em;
  text-transform: uppercase; cursor: pointer;
  transition: background .15s, border-color .15s, color .15s;
}
.adk-btn:hover { background: #332E28; border-color: #9A917F; color: #F5F1E9; }
.adk-btn--accent { background: #C0694A; border-color: #C0694A; color: #fff; }
.adk-btn--accent:hover { background: #a8573b; border-color: #a8573b; }
.adk-btn--danger { color: #e07b7b; border-color: rgba(224,123,123,.3); }
.adk-btn--danger:hover { background: rgba(224,123,123,.1); border-color: #e07b7b; color: #e07b7b; }
.adk-btn--new { width: 100%; margin-bottom: 4px; }
.adk-btn:disabled { opacity: .4; cursor: not-allowed; }

/* ── toast / status line ── */
.adk-toast {
  padding: 9px 12px; border: 1px solid;
  font-size: 12px; line-height: 1.4;
  display: none;
}
.adk-toast.ok  { border-color: rgba(126,200,135,.4); color: #7ec887; background: rgba(126,200,135,.07); }
.adk-toast.err { border-color: rgba(224,123,123,.4); color: #e07b7b; background: rgba(224,123,123,.07); }
.adk-toast.info { border-color: rgba(154,145,127,.4); color: #9A917F; background: rgba(154,145,127,.07); }

/* ── suggestions ── */
.adk-filter { display: flex; gap: 4px; margin-bottom: 10px; flex-wrap: wrap; }
.adk-filter-btn {
  padding: 5px 12px; border: 1px solid #3B352D; background: transparent;
  color: #9A917F; font-size: 11px; font-weight: 700;
  letter-spacing: .08em; text-transform: uppercase; cursor: pointer;
  transition: color .15s, border-color .15s;
}
.adk-filter-btn:hover, .adk-filter-btn.is-active { color: #F5F1E9; border-color: #9A917F; }
.adk-sugg-row {
  padding: 10px 12px; border: 1px solid #3B352D; background: #2A2520;
}
.adk-sugg-row + .adk-sugg-row { margin-top: 6px; }
.adk-sugg-row__text { font-size: 13px; color: #DDD5C5; line-height: 1.5; margin-bottom: 8px; }
.adk-sugg-row__meta { font-size: 11px; color: #6F6759; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.adk-sugg-row__actions { display: flex; gap: 6px; margin-top: 8px; }

/* ── comments ── */
.adk-cmt-row {
  padding: 10px 12px; border: 1px solid #3B352D; background: #2A2520;
}
.adk-cmt-row + .adk-cmt-row { margin-top: 6px; }
.adk-cmt-row__head { font-size: 11px; color: #9A917F; margin-bottom: 6px; display: flex; gap: 8px; flex-wrap: wrap; }
.adk-cmt-row__user { color: #DDD5C5; font-weight: 700; }
.adk-cmt-row__body { font-size: 13px; color: #DDD5C5; line-height: 1.5; margin-bottom: 8px; }
.adk-cmt-row__actions { display: flex; gap: 6px; }

/* ── approvals ── */
.adk-appr-row {
  border: 1px solid #3B352D; background: #2A2520; padding: 12px;
}
.adk-appr-row + .adk-appr-row { margin-top: 8px; }
.adk-appr-row__head {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-bottom: 10px;
}
.adk-appr-action {
  font-size: 10px; font-weight: 700; letter-spacing: .12em;
  text-transform: uppercase; padding: 2px 8px; border: 1px solid;
}
.adk-appr-action.create { color: #7ec887; border-color: rgba(126,200,135,.4); }
.adk-appr-action.edit   { color: #e8c14a; border-color: rgba(232,193,74,.4); }
.adk-appr-action.delete { color: #e07b7b; border-color: rgba(224,123,123,.4); }
.adk-appr-row__sub { font-size: 12px; color: #9A917F; margin-left: auto; }
.adk-appr-row__time { font-size: 11px; color: #6F6759; }

/* diff table */
.adk-diff { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 12px; }
.adk-diff th { text-align: left; padding: 4px 8px; color: #6F6759; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; border-bottom: 1px solid #3B352D; }
.adk-diff td { padding: 6px 8px; vertical-align: top; border-bottom: 1px solid rgba(59,53,45,.5); color: #DDD5C5; line-height: 1.4; max-width: 160px; word-break: break-word; }
.adk-diff td.field { color: #9A917F; font-weight: 700; white-space: nowrap; }
.adk-diff td.old-val { color: #e07b7b; text-decoration: line-through; opacity: .8; }
.adk-diff td.new-val { color: #7ec887; }

.adk-appr-row__actions { display: flex; gap: 8px; margin-top: 8px; }
.adk-appr-row__note { margin-top: 8px; }
.adk-appr-row__note input { width: 100%; }

/* ── users / sub-admins ── */
.adk-user-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border: 1px solid #3B352D; background: #2A2520;
}
.adk-user-row + .adk-user-row { margin-top: 6px; }
.adk-user-dot { width: 8px; height: 8px; border-radius: 50%; background: #3B352D; flex: none; }
.adk-user-dot.online { background: #4caf50; }
.adk-user-name { flex: 1; color: #DDD5C5; font-size: 13px; font-weight: 700; }
.adk-user-role { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: #C0694A; }
.adk-user-last { font-size: 11px; color: #6F6759; margin-left: auto; }

/* ── invite form ── */
.adk-invite { display: flex; gap: 8px; }
.adk-invite .adk-input { flex: 1; }

/* ── empty state ── */
.adk-empty { color: #6F6759; font-size: 13px; font-style: italic; padding: 10px 0; text-align: center; }

/* ── sub-admin pending notice ── */
.adk-pending-notice {
  padding: 10px 13px; border: 1px solid rgba(232,193,74,.4);
  background: rgba(232,193,74,.06); color: #e8c14a;
  font-size: 12px; line-height: 1.5;
}
    `;
    document.head.appendChild(s);
  }

  /* ── BUILD DOM ───────────────────────────────────────────── */
  function buildDOM() {
    // Gear button
    const gear = document.createElement('button');
    gear.id = 'adk-gear';
    gear.setAttribute('aria-label', 'Open articles admin');
    gear.innerHTML = `⚙<span class="adk-badge" id="adkGearBadge" style="display:none"></span>`;
    gear.addEventListener('click', toggle);
    document.body.appendChild(gear);

    // Panel
    const panel = document.createElement('div');
    panel.id = 'adk-panel';
    panel.setAttribute('aria-label', 'Articles admin dock');
    panel.setAttribute('role', 'dialog');
    panel.innerHTML = `
      <div class="adk-header">
        <span class="adk-header__title">Articles Admin</span>
        <span class="adk-header__user">
          <span class="adk-dot"></span>
          <span id="adkUsername">${esc(ST.user?.user_metadata?.username || ST.user?.email || 'Admin')}</span>
          ${ST.isSubAdmin ? '<span style="color:#e8c14a;font-size:10px;letter-spacing:.08em;text-transform:uppercase;">Sub-admin</span>' : ''}
        </span>
        <button class="adk-close" id="adkClose" aria-label="Close admin dock">×</button>
      </div>
      <div class="adk-tabs" role="tablist">
        <button class="adk-tab is-active" data-tab="articles" role="tab">Articles</button>
        <button class="adk-tab" data-tab="suggestions" role="tab">Suggestions<span class="adk-badge" id="adkSuggBadge" style="display:none"></span></button>
        <button class="adk-tab" data-tab="comments" role="tab">Comments<span class="adk-badge" id="adkCmtBadge" style="display:none"></span></button>
        ${ST.isAdmin ? `<button class="adk-tab" data-tab="approvals" role="tab">Approvals<span class="adk-badge" id="adkApprBadge" style="display:none"></span></button>` : ''}
      </div>
      <div class="adk-body" id="adkBody">
        <p class="adk-empty">Loading…</p>
      </div>
    `;
    document.body.appendChild(panel);

    $('#adkClose').addEventListener('click', close);
    $$('.adk-tab', panel).forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));

    renderCurrentTab();
  }

  /* ── TOGGLE / OPEN / CLOSE ───────────────────────────────── */
  function toggle() { ST.open ? close() : open(); }
  function open() {
    ST.open = true;
    $('#adk-panel').classList.add('is-open');
    renderCurrentTab();
  }
  function close() {
    ST.open = false;
    $('#adk-panel').classList.remove('is-open');
  }

  /* ── TABS ────────────────────────────────────────────────── */
  function switchTab(tab) {
    ST.tab = tab;
    ST.editing = null;
    $$('.adk-tab').forEach(t => t.classList.toggle('is-active', t.dataset.tab === tab));
    renderCurrentTab();
  }
  function renderCurrentTab() {
    switch (ST.tab) {
      case 'articles':   renderArticles();   break;
      case 'suggestions':renderSuggestions();break;
      case 'comments':   renderComments();   break;
      case 'approvals':  renderApprovals();  break;
    }
  }

  /* ══════════════════════════════════════════════════════════
     TAB: ARTICLES
  ══════════════════════════════════════════════════════════ */
  async function renderArticles() {
    const body = $('#adkBody');
    body.innerHTML = '<p class="adk-empty">Loading…</p>';
    const { data, error } = await SB.from('lcs_articles')
      .select('id,title,image,tag,status,created_at')
      .order('created_at', { ascending: false });
    if (error) { body.innerHTML = `<p class="adk-toast err" style="display:block">Error: ${esc(error.message)}</p>`; return; }
    ST.articles = data || [];
    paintArticleList();
  }

  function paintArticleList() {
    const body = $('#adkBody');
    const rows = ST.articles.map(a => `
      <div class="adk-art-row${ST.editing?.id === a.id ? ' is-editing' : ''}" data-id="${a.id}" tabindex="0" role="button">
        <div class="adk-art-thumb">
          ${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
        </div>
        <div class="adk-art-main">
          <strong>${esc(a.title || '[Untitled]')}</strong>
          <small>${esc(a.tag || 'Analysis')} · ${fmtDate(a.created_at)}</small>
        </div>
        <span class="adk-art-status ${esc(a.status || 'live')}">${esc(a.status || 'live')}</span>
      </div>
    `).join('');

    body.innerHTML = `
      <button class="adk-btn adk-btn--new" id="adkNewArticle">+ New article</button>
      <div id="adkEditorMount"></div>
      <div class="adk-sh">All articles (${ST.articles.length})</div>
      ${rows || '<p class="adk-empty">No articles yet.</p>'}
    `;

    $('#adkNewArticle').addEventListener('click', () => openEditor(null));

    $$('.adk-art-row', body).forEach(row => {
      const handler = () => {
        const article = ST.articles.find(a => a.id == row.dataset.id);
        if (article) openEditor(article);
      };
      row.addEventListener('click', handler);
      row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') handler(); });
    });

    if (ST.editing) openEditor(ST.editing);
  }

  async function openEditor(article) {
    // Fetch full article (including body) if editing
    if (article?.id) {
      const { data } = await SB.from('lcs_articles').select('*').eq('id', article.id).single();
      if (data) article = data;
    }
    ST.editing = article;

    const mount = $('#adkEditorMount');
    if (!mount) return;

    const isNew = !article;
    const title  = article?.title   || '';
    const tag    = article?.tag     || 'Analysis';
    const summary= article?.summary || '';
    const body   = article?.body    || '';
    const image  = article?.image   || '';
    const status = article?.status  || 'live';

    const tags = ['Analysis','Theory','Breakdown','Matchup','Deep Dive','Rankings','Other'];

    // Sub-admins see a "submit for approval" notice instead of direct save
    const actionButtons = ST.isAdmin
      ? `
        <button class="adk-btn adk-btn--accent" data-action="live">Save Live</button>
        <button class="adk-btn" data-action="draft">Save Draft</button>
        ${!isNew ? `<button class="adk-btn adk-btn--danger" data-action="delete">Delete</button>` : ''}
        <button class="adk-btn" data-action="cancel">Cancel</button>
      `
      : `
        <div class="adk-pending-notice">Your changes will be sent to the admin for approval before going live.</div>
        <button class="adk-btn adk-btn--accent" data-action="submit">Submit for approval</button>
        <button class="adk-btn" data-action="cancel">Cancel</button>
      `;

    mount.innerHTML = `
      <div class="adk-editor" id="adkEditor">
        <div class="adk-editor__title">${isNew ? 'New article' : 'Edit article'}</div>
        <div id="adkEditorToast" class="adk-toast"></div>

        <div class="adk-field">
          <label class="adk-label" for="adkTitle">Title</label>
          <input class="adk-input" id="adkTitle" type="text" value="${esc(title)}" placeholder="Article title">
        </div>
        <div class="adk-field">
          <label class="adk-label" for="adkTag">Tag</label>
          <select class="adk-select" id="adkTag">
            ${tags.map(t => `<option value="${t}"${t===tag?' selected':''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="adk-field">
          <label class="adk-label" for="adkImage">Image URL</label>
          <input class="adk-input" id="adkImage" type="url" value="${esc(image)}" placeholder="https://…">
          <span class="adk-hint">Paste a direct image URL. Leave blank for the striped placeholder.</span>
        </div>
        <div class="adk-field">
          <label class="adk-label" for="adkSummary">Summary</label>
          <input class="adk-input" id="adkSummary" type="text" value="${esc(summary)}" placeholder="One-line summary shown in the article header">
        </div>
        <div class="adk-field">
          <label class="adk-label" for="adkBody">Body</label>
          <textarea class="adk-textarea adk-textarea--lg" id="adkBody" placeholder="Article body. Supports basic HTML: &lt;h2&gt;, &lt;p&gt;, &lt;strong&gt;, &lt;em&gt;, &lt;blockquote&gt;, &lt;ul&gt;/&lt;li&gt;.">${esc(body)}</textarea>
          <span class="adk-hint">HTML is supported. Paste or type. &lt;h2&gt; creates a section break.</span>
        </div>
        <div class="adk-actions">
          ${actionButtons}
        </div>
      </div>
    `;

    mount.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // Wire buttons
    $$('[data-action]', mount).forEach(btn => {
      btn.addEventListener('click', () => handleEditorAction(btn.dataset.action, article));
    });
  }

  async function handleEditorAction(action, original) {
    if (action === 'cancel') {
      ST.editing = null;
      paintArticleList();
      return;
    }

    const toast = $('#adkEditorToast');
    const fields = {
      title:   $('#adkTitle')?.value.trim(),
      tag:     $('#adkTag')?.value,
      image:   $('#adkImage')?.value.trim(),
      summary: $('#adkSummary')?.value.trim(),
      body:    $('#adkBody')?.value.trim(),
    };

    if (!fields.title) { showToast(toast, 'Title is required.', 'err'); return; }

    setEditorBusy(true);

    if (action === 'delete') {
      if (!confirm(`Delete "${original?.title}"? This cannot be undone.`)) { setEditorBusy(false); return; }
      const { error } = await SB.from('lcs_articles').delete().eq('id', original.id);
      if (error) { showToast(toast, error.message, 'err'); setEditorBusy(false); return; }
      ST.editing = null;
      showToast(toast, 'Article deleted.', 'ok');
      setTimeout(() => renderArticles(), 900);
      return;
    }

    // Sub-admin: submit for approval
    if (action === 'submit') {
      await submitApproval(original, fields, toast);
      setEditorBusy(false);
      return;
    }

    // Admin: direct save
    const payload = { ...fields, status: action === 'draft' ? 'draft' : 'live' };

    if (!original) {
      // Create
      const { error } = await SB.from('lcs_articles').insert([payload]);
      if (error) { showToast(toast, error.message, 'err'); setEditorBusy(false); return; }
      showToast(toast, 'Article created.', 'ok');
    } else {
      // Update
      const { error } = await SB.from('lcs_articles').update(payload).eq('id', original.id);
      if (error) { showToast(toast, error.message, 'err'); setEditorBusy(false); return; }
      showToast(toast, 'Article saved.', 'ok');
    }

    setEditorBusy(false);
    ST.editing = null;
    setTimeout(() => renderArticles(), 900);
  }

  function setEditorBusy(busy) {
    $$('[data-action]', $('#adkEditorMount') || document).forEach(b => b.disabled = busy);
  }

  /* ── Sub-admin: submit approval request ─────────────────── */
  async function submitApproval(original, fields, toast) {
    const username = ST.user?.user_metadata?.username || ST.user?.email || 'sub-admin';
    const isNew = !original;

    // Build diff: { field: { old, new } } for edits; { field: { new } } for creates
    const diff = {};
    const tracked = ['title','tag','image','summary','body'];
    for (const f of tracked) {
      if (isNew) {
        if (fields[f]) diff[f] = { new: fields[f] };
      } else {
        if (String(fields[f] ?? '') !== String(original[f] ?? '')) {
          diff[f] = { old: original[f] ?? '', new: fields[f] };
        }
      }
    }

    if (!isNew && Object.keys(diff).length === 0) {
      showToast(toast, 'No changes to submit.', 'info');
      return;
    }

    const payload = {
      article_id:     original?.id ?? null,
      action:         isNew ? 'create' : 'edit',
      diff:           diff,
      submitted_by:   ST.user.id,
      submitter_name: username,
    };

    const { error } = await SB.from('lcs_article_approvals').insert([payload]);
    if (error) { showToast(toast, error.message, 'err'); return; }
    showToast(toast, 'Submitted for admin approval.', 'ok');
    ST.editing = null;
    setTimeout(() => paintArticleList(), 1200);
  }

  /* ══════════════════════════════════════════════════════════
     TAB: SUGGESTIONS
  ══════════════════════════════════════════════════════════ */
  async function renderSuggestions() {
    const body = $('#adkBody');
    body.innerHTML = '<p class="adk-empty">Loading…</p>';
    const { data, error } = await SB.from('lcs_article_suggestions')
      .select('*').order('created_at', { ascending: false });
    if (error) { body.innerHTML = `<p class="adk-toast err" style="display:block">Error: ${esc(error.message)}</p>`; return; }
    ST.suggestions = data || [];
    paintSuggestions();
  }

  function paintSuggestions() {
    const body = $('#adkBody');
    const all  = ST.suggestions;
    const filtered = ST.suggFilter === 'all' ? all : all.filter(s => s.status === ST.suggFilter);
    const newCount = all.filter(s => s.status === 'new').length;
    updateBadge('adkSuggBadge', newCount);

    const rows = filtered.map(s => `
      <div class="adk-sugg-row" data-id="${s.id}">
        <div class="adk-sugg-row__text">${esc(s.text)}</div>
        <div class="adk-sugg-row__meta">
          <span>${fmtTime(s.created_at)}</span>
          <span class="adk-art-status ${esc(s.status)}">${esc(s.status)}</span>
        </div>
        ${s.status !== 'dismissed' ? `
        <div class="adk-sugg-row__actions">
          ${s.status === 'new' ? `<button class="adk-btn adk-btn--accent" data-sugg-action="seen" data-id="${s.id}">Mark seen</button>` : ''}
          <button class="adk-btn adk-btn--danger" data-sugg-action="dismissed" data-id="${s.id}">Dismiss</button>
        </div>` : ''}
      </div>
    `).join('');

    body.innerHTML = `
      <div class="adk-filter">
        ${['all','new','seen','dismissed'].map(f =>
          `<button class="adk-filter-btn${ST.suggFilter===f?' is-active':''}" data-filter="${f}">${f} ${f==='all'?`(${all.length})`:''}</button>`
        ).join('')}
      </div>
      ${rows || '<p class="adk-empty">Nothing here.</p>'}
    `;

    $$('.adk-filter-btn', body).forEach(b => b.addEventListener('click', () => {
      ST.suggFilter = b.dataset.filter;
      paintSuggestions();
    }));
    $$('[data-sugg-action]', body).forEach(b => b.addEventListener('click', () =>
      updateSuggestion(b.dataset.id, b.dataset.suggAction)
    ));
  }

  async function updateSuggestion(id, status) {
    await SB.from('lcs_article_suggestions').update({ status }).eq('id', id);
    const s = ST.suggestions.find(x => x.id == id);
    if (s) s.status = status;
    paintSuggestions();
  }

  /* ══════════════════════════════════════════════════════════
     TAB: COMMENTS
  ══════════════════════════════════════════════════════════ */
  async function renderComments() {
    const body = $('#adkBody');
    body.innerHTML = '<p class="adk-empty">Loading…</p>';
    const { data, error } = await SB.from('lcs_article_comments')
      .select('*, lcs_articles(title)')
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) { body.innerHTML = `<p class="adk-toast err" style="display:block">Error: ${esc(error.message)}</p>`; return; }
    ST.comments = data || [];
    paintComments();
  }

  function paintComments() {
    const body = $('#adkBody');
    const pending = ST.comments.filter(c => c.status === 'pending');
    updateBadge('adkCmtBadge', pending.length);

    const rows = ST.comments.map(c => `
      <div class="adk-cmt-row" data-id="${c.id}">
        <div class="adk-cmt-row__head">
          <span class="adk-cmt-row__user">${esc(c.username)}</span>
          <span>${esc(c.lcs_articles?.title || `Article #${c.article_id}`)}</span>
          <span style="margin-left:auto">${fmtTime(c.created_at)}</span>
          <span class="adk-art-status ${esc(c.status)}">${esc(c.status)}</span>
        </div>
        <div class="adk-cmt-row__body">${esc(c.body)}</div>
        ${c.status === 'pending' ? `
        <div class="adk-cmt-row__actions">
          <button class="adk-btn adk-btn--accent" data-cmt-action="approved" data-id="${c.id}">Approve</button>
          <button class="adk-btn adk-btn--danger" data-cmt-action="rejected" data-id="${c.id}">Reject</button>
        </div>` : ''}
      </div>
    `).join('');

    body.innerHTML = rows || '<p class="adk-empty">No comments yet.</p>';

    $$('[data-cmt-action]', body).forEach(b => b.addEventListener('click', () =>
      updateComment(b.dataset.id, b.dataset.cmtAction)
    ));
  }

  async function updateComment(id, status) {
    await SB.from('lcs_article_comments').update({ status }).eq('id', id);
    const c = ST.comments.find(x => x.id == id);
    if (c) c.status = status;
    paintComments();
  }

  /* ══════════════════════════════════════════════════════════
     TAB: APPROVALS  (admin only)
  ══════════════════════════════════════════════════════════ */
  async function renderApprovals() {
    if (!ST.isAdmin) return;
    const body = $('#adkBody');
    body.innerHTML = '<p class="adk-empty">Loading…</p>';

    // Load pending approvals + user presence in parallel
    const [apprRes, presRes, usersRes] = await Promise.all([
      SB.from('lcs_article_approvals')
        .select('*')
        .eq('status','pending')
        .order('submitted_at', { ascending: false }),
      SB.from('lcs_presence')
        .select('*')
        .order('last_seen', { ascending: false }),
      SB.from('lcs_roles')
        .select('*, auth_users:user_id(email)')
        .eq('role','sub_admin'),
    ]);

    ST.approvals = apprRes.data || [];
    const presence = presRes.data || [];
    const subAdmins = usersRes.data || [];

    updateBadge('adkApprBadge', ST.approvals.length);
    updateGearBadge();

    paintApprovals(ST.approvals, presence, subAdmins);
  }

  function paintApprovals(approvals, presence, subAdmins) {
    const body = $('#adkBody');

    /* Approval queue */
    const apprRows = approvals.map(ap => {
      const diff = ap.diff || {};
      const fields = Object.keys(diff);

      const diffRows = fields.map(f => {
        const { old: oldV, new: newV } = diff[f];
        return `<tr>
          <td class="field">${esc(f)}</td>
          ${oldV !== undefined ? `<td class="old-val">${esc(String(oldV).slice(0,120))}</td>` : '<td class="old-val">—</td>'}
          <td class="new-val">${esc(String(newV ?? '').slice(0,120))}</td>
        </tr>`;
      }).join('');

      return `
        <div class="adk-appr-row" data-appr-id="${ap.id}">
          <div class="adk-appr-row__head">
            <span class="adk-appr-action ${esc(ap.action)}">${esc(ap.action)}</span>
            <span style="font-size:13px;color:#DDD5C5;font-weight:700">
              ${ap.article_id ? `Article #${ap.article_id}` : 'New article'}
            </span>
            <span class="adk-appr-row__sub">${esc(ap.submitter_name)}</span>
            <span class="adk-appr-row__time">${fmtTime(ap.submitted_at)}</span>
          </div>
          ${fields.length ? `
          <table class="adk-diff">
            <thead><tr><th>Field</th><th>Old</th><th>New</th></tr></thead>
            <tbody>${diffRows}</tbody>
          </table>` : '<p style="font-size:12px;color:#9A917F;margin-bottom:8px">Delete request — no field changes.</p>'}
          <div class="adk-appr-row__note">
            <input class="adk-input" type="text" id="apprNote-${ap.id}" placeholder="Optional note to sub-admin…">
          </div>
          <div class="adk-appr-row__actions">
            <button class="adk-btn adk-btn--accent" data-appr-action="approve" data-id="${ap.id}">Approve</button>
            <button class="adk-btn adk-btn--danger" data-appr-action="reject"  data-id="${ap.id}">Reject</button>
          </div>
        </div>
      `;
    }).join('');

    /* Sub-admin users list */
    const userRows = subAdmins.map(u => {
      const pres = presence.find(p => p.user_id === u.user_id);
      const online = isOnline(pres?.last_seen);
      return `
        <div class="adk-user-row">
          <span class="adk-user-dot${online ? ' online' : ''}"></span>
          <span class="adk-user-name">${esc(u.username)}</span>
          <span class="adk-user-role">Sub-admin</span>
          <span class="adk-user-last">${pres ? fmtTime(pres.last_seen) : 'Never seen'}</span>
          <button class="adk-btn adk-btn--danger" style="flex:none;padding:5px 10px;font-size:10px;"
            data-revoke="${u.user_id}">Revoke</button>
        </div>
      `;
    }).join('');

    /* Invite form */
    const inviteSection = `
      <div class="adk-sh" style="margin-top:16px">Invite sub-admin</div>

      <div class="adk-field">
        <label class="adk-label" for="adkInviteEmail">Email address</label>
        <div class="adk-invite">
          <input class="adk-input" type="email" id="adkInviteEmail" placeholder="their@email.com">
        </div>
      </div>

      <div class="adk-field" style="margin-top:8px">
        <label class="adk-label" for="adkInviteWA">WhatsApp number <span style="color:#6F6759;font-size:10px;text-transform:none;letter-spacing:0">(optional — for WA invite)</span></label>
        <input class="adk-input" type="tel" id="adkInviteWA" placeholder="447700900000 (no + sign)">
        <span class="adk-hint">Include country code, no spaces or +. E.g. 447700900000 for a UK number.</span>
      </div>

      <div class="adk-actions" style="margin-top:10px">
        <button class="adk-btn adk-btn--accent" id="adkInviteEmail_btn">✉ Send email invite</button>
        <button class="adk-btn${WA_INVITE_ENABLED ? '' : ''}" id="adkInviteWA_btn" ${WA_INVITE_ENABLED ? '' : 'title="Fill in CALLMEBOT_PHONE and CALLMEBOT_APIKEY in the dock config first"'}>
          💬 Send WhatsApp${WA_INVITE_ENABLED ? '' : ' (not configured)'}
        </button>
      </div>
      <div id="adkInviteToast" class="adk-toast"></div>
    `;

    body.innerHTML = `
      <div class="adk-sh">Pending approvals (${approvals.length})</div>
      ${apprRows || '<p class="adk-empty">No pending requests.</p>'}

      <div class="adk-sh" style="margin-top:16px">Sub-admins (${subAdmins.length})</div>
      ${userRows || '<p class="adk-empty">No sub-admins yet.</p>'}

      ${inviteSection}
    `;

    // Wire approval buttons
    $$('[data-appr-action]', body).forEach(btn => {
      btn.addEventListener('click', () =>
        handleApproval(btn.dataset.id, btn.dataset.apprAction)
      );
    });

    // Wire revoke buttons
    $$('[data-revoke]', body).forEach(btn => {
      btn.addEventListener('click', () => revokeSubAdmin(btn.dataset.revoke));
    });

    // Wire invite buttons
    $('#adkInviteEmail_btn')?.addEventListener('click', () => sendInviteByEmail());
    $('#adkInviteWA_btn')?.addEventListener('click', () => sendInviteByWhatsApp());
  }

  async function handleApproval(id, action) {
    const approval = ST.approvals.find(a => a.id == id);
    if (!approval) return;

    const note = $(`#apprNote-${id}`)?.value.trim() || null;
    const isApprove = action === 'approve';

    if (isApprove) {
      // Apply the change to lcs_articles
      let dbError;
      if (approval.action === 'delete' && approval.article_id) {
        const { error } = await SB.from('lcs_articles').delete().eq('id', approval.article_id);
        dbError = error;
      } else if (approval.action === 'create') {
        const payload = {};
        for (const [f, v] of Object.entries(approval.diff)) payload[f] = v.new;
        payload.status = 'live';
        const { error } = await SB.from('lcs_articles').insert([payload]);
        dbError = error;
      } else if (approval.action === 'edit' && approval.article_id) {
        const payload = {};
        for (const [f, v] of Object.entries(approval.diff)) payload[f] = v.new;
        const { error } = await SB.from('lcs_articles').update(payload).eq('id', approval.article_id);
        dbError = error;
      }
      if (dbError) {
        alert('Error applying change: ' + dbError.message);
        return;
      }
    }

    // Mark approval as approved/rejected
    await SB.from('lcs_article_approvals').update({
      status:      isApprove ? 'approved' : 'rejected',
      reviewed_by: ST.user.id,
      reviewed_at: new Date().toISOString(),
      review_note: note,
    }).eq('id', id);

    ST.approvals = ST.approvals.filter(a => a.id != id);
    updateBadge('adkApprBadge', ST.approvals.length);
    updateGearBadge();

    // Refresh
    renderApprovals();
  }

  async function revokeSubAdmin(userId) {
    if (!confirm('Remove sub-admin access for this user?')) return;
    await SB.from('lcs_roles').delete().eq('user_id', userId);
    renderApprovals();
  }

  /* ── Invite by email (Edge Function or dashboard fallback) ── */
  async function sendInviteByEmail() {
    const emailInput = $('#adkInviteEmail');
    const toast      = $('#adkInviteToast');
    const email      = emailInput?.value.trim();
    if (!email) { showToast(toast, 'Enter an email address first.', 'err'); return; }

    const btn = $('#adkInviteEmail_btn');
    btn.disabled = true;
    btn.textContent = '✉ Sending…';

    // Always log it
    await SB.from('lcs_invites').insert([{ email, invited_by: ST.user.id }]);

    if (INVITE_EDGE_FN_URL) {
      try {
        const { data: { session } } = await SB.auth.getSession();
        const res = await fetch(INVITE_EDGE_FN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ email }),
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(body || `HTTP ${res.status}`);
        }
        showToast(toast, `✉ Invite sent to ${email}. They'll get a magic link to sign in.`, 'ok');
        emailInput.value = '';
      } catch (e) {
        showToast(toast,
          `Invite logged but email failed: ${e.message}. ` +
          `You can also invite manually: Supabase Dashboard → Authentication → Users → Invite user.`,
          'err'
        );
      }
    } else {
      showToast(toast,
        `Invite logged. No Edge Function configured — ` +
        `send manually from Supabase Dashboard → Authentication → Users → Invite user → paste: ${email}`,
        'info'
      );
    }

    btn.disabled = false;
    btn.textContent = '✉ Send email invite';
  }

  /* ── Invite by WhatsApp (CallMeBot) ──────────────────────── */
  async function sendInviteByWhatsApp() {
    const toast    = $('#adkInviteToast');
    const waInput  = $('#adkInviteWA');
    const email    = $('#adkInviteEmail')?.value.trim();
    const waNumber = waInput?.value.trim();

    if (!WA_INVITE_ENABLED) {
      showToast(toast,
        'WhatsApp invites not configured. ' +
        'Fill in CALLMEBOT_PHONE and CALLMEBOT_APIKEY at the top of admin-dock-articles.js and set WA_INVITE_ENABLED = true.',
        'err'
      );
      return;
    }
    if (!waNumber) {
      showToast(toast, 'Enter the invitee\'s WhatsApp number (with country code, no +).', 'err');
      return;
    }
    if (!/^\d{7,15}$/.test(waNumber)) {
      showToast(toast, 'Number format: digits only, no +, no spaces. E.g. 447700900000', 'err');
      return;
    }

    const btn = $('#adkInviteWA_btn');
    btn.disabled = true;
    btn.textContent = '💬 Sending…';

    // Log invite if email was provided too
    if (email) {
      await SB.from('lcs_invites').insert([{ email, invited_by: ST.user.id }]).maybeSingle();
    }

    // Build the message
    const signupLink = `${SITE_URL}/Articles.html`;
    const msgText = `Hey! You've been invited to contribute to LCSWiki as a sub-admin. Sign up or sign in here to get started: ${signupLink} — once you're in, your access will be granted by the admin.`;
    const encoded = encodeURIComponent(msgText);
    const url = `https://api.callmebot.com/whatsapp.php?phone=${waNumber}&text=${encoded}&apikey=${CALLMEBOT_APIKEY}`;

    try {
      const res = await fetch(url);
      // CallMeBot returns 200 even on some errors — check the text
      const text = await res.text();
      if (text.toLowerCase().includes('error') || text.toLowerCase().includes('wrong')) {
        throw new Error(text.slice(0, 120));
      }
      showToast(toast,
        `💬 WhatsApp invite sent to +${waNumber}. They'll receive a link to sign up.`,
        'ok'
      );
      waInput.value = '';
    } catch (e) {
      showToast(toast,
        `WhatsApp failed: ${e.message}. ` +
        `Check that CALLMEBOT_PHONE and CALLMEBOT_APIKEY are correct and that you've completed the CallMeBot opt-in.`,
        'err'
      );
    }

    btn.disabled = false;
    btn.textContent = `💬 Send WhatsApp${WA_INVITE_ENABLED ? '' : ' (not configured)'}`;
  }

  /* ── PRESENCE PING ───────────────────────────────────────── */
  async function pingPresence() {
    const username = ST.user?.user_metadata?.username || ST.user?.email || 'Unknown';
    await SB.from('lcs_presence').upsert({
      user_id:   ST.user.id,
      username,
      last_seen: new Date().toISOString(),
    }, { onConflict: 'user_id' });
  }

  /* ── BADGE HELPERS ───────────────────────────────────────── */
  function updateBadge(id, count) {
    const el = document.getElementById(id);
    if (!el) return;
    if (count > 0) { el.textContent = count; el.style.display = 'flex'; }
    else el.style.display = 'none';
  }
  function updateGearBadge() {
    const total = ST.approvBadge + ST.newBadge + ST.pendBadge;
    updateBadge('adkGearBadge', total);
  }

  /* ── TOAST ───────────────────────────────────────────────── */
  function showToast(el, msg, type) {
    if (!el) return;
    el.textContent = msg;
    el.className = `adk-toast ${type}`;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = 'none'; }, 5000);
  }

  /* ── INIT ────────────────────────────────────────────────── */
  async function init() {
    await window.authReady;
    if (!window.currentUser) return;
    SB = window.sb;
    ST.user = window.currentUser;

    // Check role
    const [adminRes, subAdminRes] = await Promise.all([
      SB.rpc('lcs_is_admin'),
      SB.rpc('lcs_is_sub_admin'),
    ]);
    ST.isAdmin    = !!adminRes.data;
    ST.isSubAdmin = !!subAdminRes.data;

    if (!ST.isAdmin && !ST.isSubAdmin) return; // silent — not for this user

    injectStyles();
    buildDOM();

    // Sub-admins ping presence on open
    if (ST.isSubAdmin) {
      pingPresence();
      presenceTimer = setInterval(pingPresence, PRESENCE_INTERVAL);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
