/* Blocks logged-out visitors: hides the page and sends them to login.html, then back here afterwards. */
(function () {
  var SB = window.supabaseClient; if (!SB) return;
  document.documentElement.style.visibility = 'hidden';
  SB.auth.getSession().then(function (r) {
    if (r.data.session) { document.documentElement.style.visibility = ''; return; }
    location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.hash));
  });
  SB.auth.onAuthStateChange(function (e) { if (e === 'SIGNED_OUT') location.replace('login.html'); });
})();
