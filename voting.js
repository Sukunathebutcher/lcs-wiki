/* =====================================================================
   voting.js  -  Zone C: Weekly Matchups
   Draws the matchup cards into #weeklyGrid.
   - No names are invented: every card shows [bracketed] placeholders.
   - While the zone has data-coming-soon="true" the buttons stay switched off.
   - Set data-coming-soon="false" on #weekly-matchups to turn the buttons on.
     Until Supabase is connected, a pick is only remembered on this device.
   TO ADD REAL MATCHUPS: fill the MATCHUPS list below (name, image, ids).
   ===================================================================== */
(function () {
  var zone = document.getElementById('weekly-matchups');
  var grid = document.getElementById('weeklyGrid');
  if (!zone || !grid) return;

  var SHOWN = 6, TOTAL = 10;          /* cards shown first, cards in a full week */
  var STORE = 'ascendWeeklyPicks';

  /* One entry per matchup. Leave a name empty to keep the placeholder. */
  var MATCHUPS = [];
  for (var n = 1; n <= TOTAL; n++) MATCHUPS.push({ a: '', b: '', imgA: 'theimage.jpg', imgB: 'theimage.jpg' });

  var picks = {};
  try { picks = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) {}

  function live() { return zone.getAttribute('data-coming-soon') === 'false'; }

  function side(name, img, ph) {
    var label = name ? name : '[' + ph + ']';
    return '<div class="mside"><div class="mthumb"><img src="' + img + '" alt="" loading="lazy" onerror="this.remove()"></div>' +
           '<span class="mside__name' + (name ? '' : ' ph') + '">' + label + '</span></div>';
  }

  function card(m, i) {
    var num = (i + 1 < 10 ? '0' : '') + (i + 1);
    var el = document.createElement('article');
    el.className = 'mcard is-new';
    el.style.setProperty('--i', i);
    el.setAttribute('data-id', i);
    el.setAttribute('data-state', live() ? 'open' : 'draft');
    el.innerHTML =
      '<div class="mcard__top"><h3 class="mcard__n">' + num + '</h3><span class="mcard__chip">' + (live() ? 'Open' : 'Draft') + '</span></div>' +
      '<div class="mcard__duel">' + side(m.a, m.imgA, 'Character A') + '<span class="mcard__vs">VS</span>' + side(m.b, m.imgB, 'Character B') + '</div>' +
      '<div class="mbar mbar--locked" role="img" aria-label="Result hidden until the owner reveals it"></div>' +
      '<div class="mlabels"><span>&mdash;</span><span>&mdash;</span></div>' +
      '<div class="mactions"><button type="button" class="mbtn" data-pick="a">Vote A</button><button type="button" class="mbtn" data-pick="b">Vote B</button></div>' +
      '<p class="mnote" aria-live="polite">' + (live() ? 'Your pick is saved on this device only for now.' : 'Voting is not active yet.') + '</p>';
    return el;
  }

  function paint(el) {
    var id = el.getAttribute('data-id'), p = picks[id];
    [].forEach.call(el.querySelectorAll('.mbtn'), function (b) {
      var on = b.getAttribute('data-pick') === p;
      b.disabled = !live();
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.closest('.mcard').querySelectorAll('.mside')[b.getAttribute('data-pick') === 'a' ? 0 : 1].classList.toggle('is-picked', on);
    });
  }

  function render(from, to) {
    for (var i = from; i < to; i++) { var c = card(MATCHUPS[i], i); grid.appendChild(c); paint(c); }
    document.getElementById('weeklyCount').textContent = Math.min(to, TOTAL) + ' of ' + TOTAL + ' matchups';
    seen();
  }

  /* Cinematic reveal: the bar animates once the card is on screen */
  function seen() {
    var cards = grid.querySelectorAll('.mcard:not(.is-seen)');
    if (!('IntersectionObserver' in window)) { [].forEach.call(cards, function (c) { c.classList.add('is-seen'); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-seen'); io.unobserve(e.target); } });
    }, { threshold: 0.2 });
    [].forEach.call(cards, function (c) { io.observe(c); });
  }

  /* Snap: pick, change or un-pick (one pick per matchup) */
  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.mbtn'); if (!b || b.disabled || !live()) return;
    var el = b.closest('.mcard'), id = el.getAttribute('data-id'), v = b.getAttribute('data-pick');
    if (picks[id] === v) delete picks[id]; else picks[id] = v;
    try { localStorage.setItem(STORE, JSON.stringify(picks)); } catch (err) {}
    b.classList.remove('is-pop'); void b.offsetWidth; b.classList.add('is-pop');
    paint(el);
  });

  render(0, SHOWN);

  var more = document.getElementById('weeklyLoad');
  if (more) {
    more.hidden = false;
    more.addEventListener('click', function () { render(SHOWN, TOTAL); more.hidden = true; });
  }
})();
