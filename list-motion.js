/* =====================================================================
   list-motion.js  —  plays the list animation (see css/list-motion.css)
   Add to any page:   <link rel="stylesheet" href="css/list-motion.css">
                      <script src="js/list-motion.js" defer></script>
   It animates every <ul>/<ol> inside <main>, EXCEPT:
     - the ranking lists on vote-rankings.html (they have their own
       animation, tabs and Top 5/10/20 controls)
     - menus, tabs and chip rows
   A list that is hidden and later shown (e.g. a dropdown panel) plays
   again each time it opens.
   ===================================================================== */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var lists = [].slice.call(document.querySelectorAll('main ul, main ol')).filter(function (l) {
    if (l.closest('.rank-grid')) return false;
    if (l.closest('.tabs, .nav, .footer-nav') || l.matches('.chips')) return false;
    return l.children.length > 0 && l.children[0].tagName === 'LI';
  });

  lists.forEach(function (l) {
    l.classList.add('lm');
    [].forEach.call(l.children, function (child, i) { child.style.setProperty('--i', i); });
  });

  if (!('IntersectionObserver' in window)) {
    lists.forEach(function (l) { l.classList.add('lm-in'); });
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      var el = en.target;
      if (en.isIntersecting) el.classList.add('lm-in');
      else if (el.offsetParent === null) el.classList.remove('lm-in'); /* hidden again: replay next time */
    });
  }, { threshold: 0.1 });

  lists.forEach(function (l) { io.observe(l); });
})();
