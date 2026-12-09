/* =====================================================================
   zones.js  -  Zones A, E and G of the Voting & Rankings page
     A  Monthly Tournament slider (8s autoplay, pause, prev/next, tabs)
     E  Suggestions list + form (switched off while "coming soon")
     G  Admin Dock (open/close/tabs)
   Zones B and D are plain HTML and need no script until voting is built.
   ===================================================================== */
(function () {

  /* ---------- A: draw the brackets ----------
     Each side is a tree. Round 1 slots pair up; each pair feeds one TBD box a column closer to the middle.
     16 characters = 8 slots per side (rounds: 16, quarter, semi, final).
     32 characters = 16 slots per side (one extra round). Left side is numbered first, right side continues. */
  var tournament = document.getElementById('tournament');
  var COMING = !tournament || tournament.getAttribute('data-coming-soon') !== 'false';
  if (tournament && !COMING) tournament.classList.add('is-live');

  var counter;                                                /* next slot number to hand out */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function slot() {
    var n = counter++;
    return '<span class="s s--slot d0" aria-label="Slot ' + pad(n) + ', character not set"><b>' + pad(n) + '</b><span class="nm ph">[Character]</span>' +
           '<i class="th"><img src="theimage.jpg" alt="" loading="lazy" onerror="this.remove()"></i></span>';
  }
  function node(d) {
    if (d === 0) return '<div class="node" style="--c:0">' + slot() + '</div>';
    var cls = d === 1 ? 'feeders feeders--m' : 'feeders';      /* a feeders box that holds two slots is one match */
    return '<div class="node" style="--c:' + d + '"><div class="' + cls + '">' + node(d - 1) + node(d - 1) + '</div><span class="s s--tbd d' + d + '">TBD</span></div>';
  }
  var TROPHY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6"/></svg>';
  var ROUNDS = { 16: ['Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'],
                 32: ['Round of 32', 'Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'] };

  [].forEach.call(document.querySelectorAll('.bsym'), function (el) {
    var size = el.getAttribute('data-size') === '32' ? 32 : 16, depth = size === 32 ? 4 : 3;
    counter = 1;
    if (size === 32) el.classList.add('bsym--32');
    el.innerHTML =
      '<div class="bside bside--l">' + node(depth) + '</div>' +
      '<div class="bmid"><span class="bmid__ln"><em>Final</em></span><div class="champ" aria-label="Champion, not decided"><span class="champ__top">' + TROPHY + 'Champion</span>?</div><span class="bmid__ln"><em>Final</em></span></div>' +
      '<div class="bside bside--r">' + node(depth) + '</div>';
    el.setAttribute('data-round', 0);
    el.setAttribute('data-rounds', ROUNDS[size].join('|'));
  });

  /* ---------- A: round tabs (one row inside every slide) ---------- */
  [].forEach.call(document.querySelectorAll('.tour__slide'), function (slide) {
    var rt = slide.querySelector('.rtabs'), br = slide.querySelector('.bsym'), wrap = slide.querySelector('.bsym-wrap');
    if (!rt || !br) return;
    var names = br.getAttribute('data-rounds').split('|'), cur = 0;
    var ink = document.createElement('span'); ink.className = 'rtabs__ink'; ink.setAttribute('aria-hidden', 'true');
    var btns = names.map(function (n, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rtab'; b.textContent = n; b.setAttribute('role', 'tab');
      b.addEventListener('click', function () { pick(i, true); });
      rt.appendChild(b); return b;
    });
    rt.appendChild(ink);
    function moveInk() { var b = btns[cur]; ink.style.width = b.offsetWidth + 'px'; ink.style.transform = 'translateX(' + b.offsetLeft + 'px)'; }
    function pick(i, byClick) {
      cur = i;
      if (byClick) br.setAttribute('data-focus', i);              /* dims the other rounds */
      btns.forEach(function (b, j) { b.classList.toggle('is-active', j === i); b.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
      br.setAttribute('data-round', i); moveInk();
      /* narrow screens: scroll the chosen round into view */
      var col = br.querySelector('.bside--l .d' + i);
      if (col && wrap.scrollWidth > wrap.clientWidth) wrap.scrollTo({ left: Math.max(0, col.getBoundingClientRect().left - wrap.getBoundingClientRect().left + wrap.scrollLeft - 12), behavior: 'smooth' });
      slide.dispatchEvent(new CustomEvent('roundchange', { bubbles: true, detail: names[i] }));
    }
    slide.addEventListener('showing', function () { moveInk(); });
    pick(0);
    window.addEventListener('resize', moveInk);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveInk);
  });

  /* ---------- A: tournament slider ---------- */
  var tour = document.getElementById('tour');
  if (tour) {
    var tabs = [].slice.call(tour.querySelectorAll('.tour__tab'));
    var track = tour.querySelector('.tour__track');
    var slides = tabs.length, current = 0;

    var view = tour.querySelector('.tour__view');
    function fit() { var sl = tour.querySelector('.tour__slide.is-current'); if (sl && view) view.style.height = sl.offsetHeight + 'px'; }
    window.addEventListener('resize', fit);
    var chipRound = document.getElementById('tourRound'), chipSize = document.getElementById('tourSize');
    function updateChips(sl) {
      var br = sl.querySelector('.bsym'), act = sl.querySelector('.rtab.is-active');
      if (chipRound && act) chipRound.textContent = act.textContent + ' \u00b7 Closes in [time]';
      if (chipSize && br) chipSize.textContent = br.getAttribute('data-size') + ' characters \u00b7 Single elim';
    }
    tour.addEventListener('roundchange', function (e) { if (e.target.classList.contains('is-current')) updateChips(e.target); });
    function show(i) {
      current = (i + slides) % slides;
      track.style.transform = 'translateX(-' + (current * 100) + '%)';
      [].forEach.call(tour.querySelectorAll('.tour__slide'), function (sl, j) {
        sl.classList.remove('is-current');
        if (j === current) { void sl.offsetWidth; sl.classList.add('is-current'); sl.dispatchEvent(new CustomEvent('showing')); updateChips(sl); fit(); }
      });
      tabs.forEach(function (t, j) {
        var on = j === current;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); tabs[current].focus(); }
        if (e.key === 'ArrowLeft')  { e.preventDefault(); show(i - 1); tabs[current].focus(); }
      });
    });
    document.getElementById('tourPrev').addEventListener('click', function () { show(current - 1); });
    document.getElementById('tourNext').addEventListener('click', function () { show(current + 1); });

    /* The CSS progress line lasts 8s; when it ends, move on .
       With reduced motion there is no animation, so there is no autoplay. */
    tour.addEventListener('animationend', function (e) {
      if (!e.target.classList.contains('tour__prog')) return;
      show(current + 1);
    });

    var pause = document.getElementById('tourPause');
    pause.addEventListener('click', function () {
      var on = pause.getAttribute('aria-pressed') !== 'true';
      pause.setAttribute('aria-pressed', on ? 'true' : 'false');
      pause.textContent = on ? 'Play' : 'Pause';
      tour.classList.toggle('is-paused', on);
    });
    tour.addEventListener('mouseenter', function () { tour.classList.add('is-hover'); });
    tour.addEventListener('mouseleave', function () { tour.classList.remove('is-hover'); });

    /* swipe on touch screens */
    var x0 = null;
    tour.addEventListener('touchstart', function (e) {
      var w = e.target.closest && e.target.closest('.bsym-wrap');
      x0 = (w && w.scrollWidth > w.clientWidth) ? null : e.touches[0].clientX;
    }, { passive: true });
    tour.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
    });
    show(0);
  }

  /* ---------- E: suggestions ---------- */
  var list = document.getElementById('suggList');
  if (list) {
    for (var n = 1; n <= 5; n++) {
      var li = document.createElement('li');
      if (n === 4) li.className = 'is-cut';          /* dashed line: only the top 3 go forward */
      if (n === 1) li.className = 'is-top';
      li.innerHTML = '<span class="mcard__n">0' + n + '</span><span class="ph">[Character A] vs [Character B]</span>' +
                     '<button type="button" class="mbtn" aria-label="Upvote suggestion ' + n + '" disabled>&#9650; &mdash;</button>';
      list.appendChild(li);
    }
    var cut = list.querySelector('.is-cut'); if (cut) cut.className = 'is-cut';
  }
  var dots = document.getElementById('sgDots');
  if (dots) dots.innerHTML = '<i class="on"></i><i class="on"></i><i class="on"></i>';
  var form = document.getElementById('suggForm');
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    document.getElementById('sgMsg').textContent = 'Suggestions are not active yet.';
  });

  /* ---------- G: admin dock ---------- */
  var gear = document.getElementById('dockGear'), dock = document.getElementById('dock');
  if (gear && dock) {
    /* Preview only: open the page with #admin on the end to show the gear.
       This is NOT security. Real owner-only access needs the login system (data phase). */
    if (location.hash === '#admin') gear.hidden = false;
    window.addEventListener('hashchange', function () { gear.hidden = location.hash !== '#admin'; });

    function open(on) {
      if (on) { dock.hidden = false; void dock.offsetWidth; }
      dock.classList.toggle('is-open', on);
      gear.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (!on) setTimeout(function () { if (!dock.classList.contains('is-open')) dock.hidden = true; }, 380);
    }
    gear.addEventListener('click', function () { open(!dock.classList.contains('is-open')); });
    document.getElementById('dockClose').addEventListener('click', function () { open(false); gear.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dock.classList.contains('is-open')) open(false); });

    var dtabs = [].slice.call(dock.querySelectorAll('.dock__tab'));
    dtabs.forEach(function (t) {
      t.addEventListener('click', function () {
        dtabs.forEach(function (o) { o.classList.toggle('is-active', o === t); o.setAttribute('aria-selected', o === t ? 'true' : 'false'); });
        [].forEach.call(dock.querySelectorAll('.dock__panel'), function (p) { p.hidden = p.getAttribute('data-panel') !== t.getAttribute('data-tab'); });
      });
    });
  }

  /* ---------- Jump bar: highlight the section you are looking at ---------- */
  var jump = document.getElementById('zoneJump');
  if (jump && 'IntersectionObserver' in window) {
    var links = [].slice.call(jump.querySelectorAll('a')), seen = {};
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
      var first = null;
      links.forEach(function (a) { var id = a.getAttribute('href').slice(1); if (!first && seen[id]) first = a; });
      links.forEach(function (a) { a.classList.toggle('is-spy', a === first); });
    }, { rootMargin: '-140px 0px -55% 0px' });
    links.forEach(function (a) { var t = document.getElementById(a.getAttribute('href').slice(1)); if (t) spy.observe(t); });
  }
})();
