/* Uses YOUR auth system (css/supabase-client.js -> window.sb, css/auth-state.js -> authReady).
   Logged-out visitors are sent to auth.html and brought back afterwards. */
(function () {
  var page = location.pathname.split('/').pop() || 'vote-rankings.html';
  if (!window.sb) return;                       /* no connection: leave the page visible */
  document.documentElement.style.visibility = 'hidden';
  var ready = window.authReady || Promise.resolve();
  ready.then(function () { return window.sb.auth.getSession(); }).then(function (r) {
    if (r.data && r.data.session) { document.documentElement.style.visibility = ''; return; }
    location.replace('auth.html?next=' + encodeURIComponent(page) + '#login');
  }).catch(function () { document.documentElement.style.visibility = ''; });
  window.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') location.replace('auth.html#login'); });
})();
