/* Session manager. Load after supabase-client.js.
   Gives every page: window.currentUser, getCurrentUser() (promise), authReady (promise), reloadCurrentUser().
   Also renders the navbar account box (#accountNav) and runs Supabase Presence.
   Add data-protected to <body> on any page that needs a login. */
(function () {
  window.currentUser = null;
  var ready = false;            /* false until the first session check finishes (prevents flashes of wrong info) */
  var presence = { channel: null, userId: null, state: 'off', others: {} };

  /* ---------- styles (injected so no CSS file needs editing) ---------- */
  (function injectStyles() {
    if (document.getElementById('accountNavStyles')) return;
    var s = document.createElement('style'); s.id = 'accountNavStyles';
    s.textContent =
      '.acct{display:flex;align-items:center;gap:.6rem;white-space:nowrap;flex:none;font-size:.95rem}' +
      '.acct[hidden]{display:none}' +
      '.acct a,.acct button{color:inherit;text-decoration:none;font:inherit}' +
      '.acct__user{display:inline-flex;align-items:center;gap:.45rem;font-weight:600}' +
      '.acct__user:hover{text-decoration:underline}' +
      '.acct__dot{width:.6rem;height:.6rem;border-radius:50%;background:#8a8f98;flex:none}' +
      '.acct__dot.is-online{background:#22c55e;box-shadow:0 0 0 2px rgba(34,197,94,.25)}' +
      '.acct__btn{background:none;border:1px solid currentColor;border-radius:6px;padding:.2rem .6rem;cursor:pointer;opacity:.85}' +
      '.acct__btn:hover{opacity:1}' +
      '.acct__sep{opacity:.4}';
    document.head.appendChild(s);
  })();

  /* ---------- session -> currentUser ---------- */
  function build(session) {
    if (!session) { window.currentUser = null; return; }
    var u = session.user, m = u.user_metadata || {}, prev = window.currentUser;
    var keep = prev && prev.id === u.id ? prev.username : null;   /* keep the profile username during refreshes */
    window.currentUser = { id: u.id, email: u.email, username: keep || m.username || (u.email || 'user').split('@')[0], created_at: u.created_at };
  }
  async function loadProfile() {
    var u = window.currentUser; if (!u || !window.sb) return;
    var id = u.id;
    var r = await sb.from('profiles').select('username').eq('id', id).maybeSingle();
    if (window.currentUser && window.currentUser.id === id && r.data && r.data.username) window.currentUser.username = r.data.username;
  }

  /* ---------- presence ---------- */
  /* The channel carries only a random-free minimal payload: the user's id as presence key and a timestamp.
     No username or email is broadcast. The dot is green only while this tab is connected to the channel. */
  function startPresence() {
    var u = window.currentUser; if (!u || !window.sb) return;
    if (presence.channel && presence.userId === u.id) return;
    stopPresence();
    presence.userId = u.id;
    var ch = sb.channel('ascend-presence', { config: { presence: { key: u.id } } });
    ch.on('presence', { event: 'sync' }, function () {
      presence.others = ch.presenceState();
      document.dispatchEvent(new CustomEvent('ascend:presence'));
    });
    ch.subscribe(async function (status) {
      if (status === 'SUBSCRIBED') {
        await ch.track({ at: Date.now() });
        presence.state = 'online';
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        presence.state = 'off';
      }
      paintDot();
    });
    presence.channel = ch;
  }
  function stopPresence() {
    if (presence.channel) { try { sb.removeChannel(presence.channel); } catch (e) {} }
    presence.channel = null; presence.userId = null; presence.state = 'off'; presence.others = {};
  }
  function paintDot() {
    var d = document.getElementById('accountDot'); if (!d) return;
    var on = presence.state === 'online';
    d.classList.toggle('is-online', on);
    d.title = on ? 'Online' : 'Connecting...';
  }
  /* For future features that show other users' status (uses real Presence, not "has an account"). */
  window.ascendPresence = {
    isOnline: function (userId) { return !!(presence.others && presence.others[userId]); },
    onlineIds: function () { return Object.keys(presence.others || {}); }
  };

  /* ---------- navbar ---------- */
  function mountPoint() { return document.querySelector('.header-row') || document.querySelector('.nav'); }
  function nav() {
    var host = mountPoint(); if (!host) return;
    var old = document.getElementById('authLink'); if (old) old.remove();   /* legacy single link */
    var box = document.getElementById('accountNav');
    if (!box) { box = document.createElement('div'); box.id = 'accountNav'; box.className = 'acct'; box.setAttribute('aria-label', 'Account'); host.appendChild(box); }
    if (!ready) { box.hidden = true; return; }
    box.hidden = false;
    var u = window.currentUser;
    box.textContent = '';
    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
    if (u) {
      var link = el('a', 'acct__user'); link.href = 'profile.html'; link.title = 'Open your profile';
      var dot = el('span', 'acct__dot'); dot.id = 'accountDot'; dot.setAttribute('aria-hidden', 'true');
      link.appendChild(dot); link.appendChild(el('span', '', u.username));   /* textContent: safe from HTML injection */
      var prof = el('a', '', 'Profile'); prof.href = 'profile.html';
      var out = el('button', 'acct__btn', 'Log out'); out.type = 'button';
      out.onclick = async function () { out.disabled = true; stopPresence(); await sb.auth.signOut(); };
      box.appendChild(link); box.appendChild(prof); box.appendChild(out);
      if (/profile\.html$/.test(location.pathname)) { link.setAttribute('aria-current', 'page'); }
      paintDot();
    } else {
      var li = el('a', '', 'Log In'); li.href = 'auth.html#login';
      var su = el('a', 'acct__btn', 'Sign Up'); su.href = 'auth.html';
      box.appendChild(li); box.appendChild(su);
    }
  }
  function render() {
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', render, { once: true }); return; }
    nav();
    if (window.currentUser) startPresence(); else stopPresence();
  }
  function guard() {
    if (document.body.hasAttribute('data-protected') && !window.currentUser)
      location.replace('auth.html?next=' + encodeURIComponent(location.pathname.split('/').pop()));
  }

  /* ---------- public API ---------- */
  window.reloadCurrentUser = async function () {
    if (!window.sb) return null;
    var r = await sb.auth.getSession(); build(r.data.session); await loadProfile(); ready = true; render();
    document.dispatchEvent(new CustomEvent('ascend:authchange'));
    return window.currentUser;
  };
  window.authReady = (async function () {
    if (!window.sb) { ready = true; render(); return; }
    await reloadCurrentUser(); guard();
  })();
  window.getCurrentUser = function () { return window.authReady.then(function () { return window.currentUser; }); };

  /* one listener only */
  if (window.sb) {
    sb.auth.onAuthStateChange(function (ev, session) {
      if (ev === 'INITIAL_SESSION' || ev === 'TOKEN_REFRESHED') return;  /* handled by authReady / no profile refetch needed */
      build(session);
      if (ev === 'SIGNED_OUT') { stopPresence(); ready = true; render(); guard(); return; }
      setTimeout(async function () { await loadProfile(); ready = true; render(); }, 0); /* avoid calling Supabase inside the callback */
    });
  }
})();
