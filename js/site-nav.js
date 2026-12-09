/* Shared by every page. Does two things:
   1. Shows "Profile" when signed in, "Log in" when signed out (nav) and swaps any [data-auth="in"] / [data-auth="out"] blocks.
   2. Makes the Log in link return to the page you were on (auth.html only accepts a plain page name for ?next). */
(function () {
  var page = location.pathname.split('/').pop() || 'index.html';

  function apply(signedIn) {
    document.querySelectorAll('#navProfile, [data-auth="in"]').forEach(function (el) { el.hidden = !signedIn; });
    document.querySelectorAll('#navLogin, [data-auth="out"]').forEach(function (el) { el.hidden = signedIn; });
  }

  /* Return to this page after logging in, but only for plain pages with no ?query (e.g. not character-profile.html?c=...) */
  document.querySelectorAll('a[data-login]').forEach(function (a) {
    if (/^[\w\-.]+\.html$/.test(page) && page !== 'auth.html' && !location.search) {
      a.href = 'auth.html?next=' + page + '#login';
    }
  });
  var navLogin = document.getElementById('navLogin');
  if (navLogin && /^[\w\-.]+\.html$/.test(page) && page !== 'auth.html' && !location.search) {
    navLogin.href = 'auth.html?next=' + page + '#login';
  }

  apply(false);
  (window.authReady || Promise.resolve()).then(function () {
    return window.sb && window.sb.auth.getSession();
  }).then(function (r) {
    apply(!!(r && r.data && r.data.session));
    if (window.sb && window.sb.auth.onAuthStateChange) {
      window.sb.auth.onAuthStateChange(function (ev, session) { apply(!!session); });
    }
  }).catch(function () {});
})();
