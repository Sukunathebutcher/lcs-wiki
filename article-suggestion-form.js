/* article-suggestion-form.js — "What should we talk about?" section
   Drop this after supabase-client.js and auth-state.js.
   Renders a suggestion box at the bottom of the articles page.
   Saves to lcs_article_suggestions and optionally pings the admin
   via CallMeBot WhatsApp — see CALLMEBOT_* constants below.

   REQUIRED MIGRATION (run once in Supabase SQL editor):
   -------------------------------------------------------
   create table if not exists lcs_article_suggestions (
     id         bigint generated always as identity primary key,
     text       text not null check (char_length(text) <= 280),
     created_at timestamptz not null default now(),
     status     text not null default 'new'
                check (status in ('new','seen','dismissed'))
   );
   alter table lcs_article_suggestions enable row level security;
   -- Anyone can submit
   create policy "insert suggestions" on lcs_article_suggestions
     for insert with check (true);
   -- Only admins can read them
   create policy "admin read" on lcs_article_suggestions
     for select using (lcs_is_admin());
   create policy "admin update" on lcs_article_suggestions
     for update using (lcs_is_admin());
   -------------------------------------------------------

   CALLMEBOT SETUP (one-time):
   1. Add +34 644 60 70 83 on WhatsApp as "CallMeBot"
   2. Send this message to that number:
      I allow callmebot to send me messages
   3. You'll receive your apikey in reply.
   4. Fill in CALLMEBOT_PHONE and CALLMEBOT_APIKEY below
      — keep them out of any public repo.
   ---------------------------------------------------------------- */

(function () {
  'use strict';

  /* ── PRIVATE CONFIG ─────────────────────────────────────────
     Fill these in locally. Never commit real values to git.     */
  const CALLMEBOT_PHONE  = 'YOUR_WHATSAPP_NUMBER';   // e.g. '447700900000' (no + sign)
  const CALLMEBOT_APIKEY = 'YOUR_CALLMEBOT_APIKEY';  // given to you by CallMeBot
  const NOTIFY_ADMIN     = true;                      // set false to disable WA pings

  /* ── Helpers ─────────────────────────────────────────────── */
  const $ = (s, ctx = document) => ctx.querySelector(s);

  /* ── Styles ──────────────────────────────────────────────── */
  const style = document.createElement('style');
  style.textContent = `
    .suggest-section {
      margin-top: 56px;
      border-top: 1px solid var(--line, #2a2a32);
      padding-top: 32px;
    }
    .suggest-section .section-head {
      display: flex;
      align-items: baseline;
      gap: 12px;
      margin-bottom: 20px;
    }
    .suggest-section .section-head::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--line, #2a2a32);
    }
    .suggest-section .section-head__title {
      font-family: var(--f-display, 'Anton', sans-serif);
      font-size: 14px;
      font-weight: 400;
      letter-spacing: .1em;
      text-transform: uppercase;
      color: var(--muted, #7a7a8c);
      white-space: nowrap;
    }
    .suggest-blurb {
      font-size: 14px;
      color: var(--muted, #7a7a8c);
      max-width: 55ch;
      margin-bottom: 20px;
      line-height: 1.6;
    }
    .suggest-form {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 560px;
    }
    .suggest-form__textarea {
      width: 100%;
      background: var(--panel, #141417);
      border: 1px solid var(--line, #2a2a32);
      color: var(--bone, #c8c8d4);
      font-family: var(--f-body, 'DM Sans', system-ui, sans-serif);
      font-size: 14px;
      line-height: 1.6;
      padding: 12px 14px;
      resize: vertical;
      min-height: 90px;
      outline: none;
      transition: border-color .15s;
      box-sizing: border-box;
    }
    .suggest-form__textarea:focus {
      border-color: var(--accent, #e8c14a);
    }
    .suggest-form__textarea::placeholder {
      color: var(--dim, #4a4a58);
    }
    .suggest-form__footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .suggest-form__count {
      font-size: 11px;
      color: var(--dim, #4a4a58);
      letter-spacing: .04em;
    }
    .suggest-form__count.near { color: var(--muted, #7a7a8c); }
    .suggest-form__count.over { color: #c0392b; }
    .suggest-submit {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 20px;
      font-family: var(--f-body, 'DM Sans', system-ui, sans-serif);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
      background: var(--accent, #e8c14a);
      border: none;
      color: #0d0d0f;
      cursor: pointer;
      transition: background .15s, opacity .15s;
    }
    .suggest-submit:hover { background: #d4af3c; }
    .suggest-submit:disabled { opacity: .4; cursor: not-allowed; }
    .suggest-msg {
      font-size: 13px;
      padding: 10px 14px;
      border: 1px solid;
      max-width: 560px;
      display: none;
    }
    .suggest-msg.ok  { border-color: rgba(39,174,96,.4); color: #27ae60; background: rgba(39,174,96,.07); }
    .suggest-msg.err { border-color: rgba(192,57,43,.4); color: #c0392b; background: rgba(192,57,43,.07); }
  `;
  document.head.appendChild(style);

  /* ── Mount ───────────────────────────────────────────────── */
  function mount(container) {
    const section = document.createElement('section');
    section.className = 'suggest-section';
    section.innerHTML = `
      <div class="section-head">
        <span class="section-head__title">What should we talk about?</span>
      </div>
      <p class="suggest-blurb">
        Got a topic you want covered? A theory, a character breakdown, a matchup,
        anything — drop it here and it goes straight to S.thebutcher.
      </p>
      <form class="suggest-form" id="asg-form" novalidate>
        <textarea
          class="suggest-form__textarea"
          id="asg-text"
          maxlength="280"
          placeholder="Suggest a topic, ask a question, request a deep dive…"
          aria-label="Suggestion"
        ></textarea>
        <div class="suggest-form__footer">
          <span class="suggest-form__count" id="asg-count">0 / 280</span>
          <button class="suggest-submit" id="asg-submit" type="submit">Send suggestion</button>
        </div>
      </form>
      <p class="suggest-msg" id="asg-msg"></p>
    `;
    container.appendChild(section);

    // Character counter
    const textarea = $('#asg-text');
    const countEl  = $('#asg-count');
    const MAX = 280;
    textarea.addEventListener('input', () => {
      const n = textarea.value.length;
      countEl.textContent = `${n} / ${MAX}`;
      countEl.className = 'suggest-form__count' + (n >= MAX ? ' over' : n >= MAX * 0.85 ? ' near' : '');
    });

    // Submit
    const form   = $('#asg-form');
    const msgEl  = $('#asg-msg');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      await handleSubmit(textarea, msgEl);
    });
  }

  /* ── Submit handler ─────────────────────────────────────── */
  async function handleSubmit(textarea, msgEl) {
    const SB = window.sb;
    const text = textarea.value.trim();
    if (!text) return;

    const btn = $('#asg-submit');
    btn.disabled = true;
    btn.textContent = 'Sending…';

    // 1. Save to Supabase
    const { error } = await SB
      .from('lcs_article_suggestions')
      .insert([{ text }]);

    if (error) {
      showMsg(msgEl, 'Something went wrong. Try again?', 'err');
      btn.disabled = false;
      btn.textContent = 'Send suggestion';
      return;
    }

    // 2. Ping admin via CallMeBot (fire and forget — don't block on it)
    if (NOTIFY_ADMIN && CALLMEBOT_PHONE !== 'YOUR_WHATSAPP_NUMBER') {
      pingWhatsApp(text).catch(() => {/* silent — user experience unaffected */});
    }

    textarea.value = '';
    $('#asg-count').textContent = '0 / 280';
    showMsg(msgEl, 'Got it. Thanks for the suggestion!', 'ok');
    btn.disabled = false;
    btn.textContent = 'Send suggestion';
  }

  /* ── WhatsApp notify (CallMeBot) ─────────────────────────── */
  async function pingWhatsApp(text) {
    const preview = text.length > 100 ? text.slice(0, 97) + '…' : text;
    const msg = encodeURIComponent(`[LCSWiki] New article suggestion:\n"${preview}"`);
    const url = `https://api.callmebot.com/whatsapp.php?phone=${CALLMEBOT_PHONE}&text=${msg}&apikey=${CALLMEBOT_APIKEY}`;
    await fetch(url);
  }

  /* ── Show message ────────────────────────────────────────── */
  function showMsg(el, text, type) {
    el.textContent = text;
    el.className = `suggest-msg ${type}`;
    el.style.display = 'block';
    setTimeout(() => {
      el.style.display = 'none';
    }, 5000);
  }

  /* ── Init: wait for DOM then find mount point ────────────── */
  function init() {
    // Look for a container the page provides, or fall back to <main>
    const target = document.getElementById('suggest-mount') || document.querySelector('main') || document.querySelector('.article-card.is-visible') || document.body;
    mount(target);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
