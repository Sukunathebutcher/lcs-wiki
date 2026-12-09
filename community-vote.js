/* Vote & Rank: login gate, drag-and-drop ordering, one submission per category per weekly cycle.
   Expects the Supabase client on window.supabaseClient (adjust SB below to match css/supabase-client.js).

   NOTE: The old inline #vrTabs / #vrList / #vrStatus / #vrSubmit elements were removed when
   the Vote & Rank section was converted to the floating modal (#vrDialog).
   The community voting UI is now handled entirely by js/user-ranking.js.
   This file is kept for reference; it exits immediately if its elements are not found. */
(function () {
  var SB = window.sb;
  if (!SB) return;
  var cats = ['gen0', 'gen1', 'gen2', 'overall'], labels = { gen0: 'Generation 0', gen1: 'Generation 1', gen2: 'Generation 2', overall: 'Overall' };
  var tabs = document.getElementById('vrTabs'), list = document.getElementById('vrList'),
      status = document.getElementById('vrStatus'), btn = document.getElementById('vrSubmit');

  /* Guard: these elements no longer exist in the current page — exit cleanly. */
  if (!tabs || !list || !status || !btn) return;

  var user = null, cur = 'gen0', cycle = null, drag = null;

  function esc(t) { var d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
  function numbers() { [].forEach.call(list.children, function (li, i) { li.querySelector('.rank-row__n').textContent = String(i + 1).padStart(2, '0'); }); }

  async function load() {
    list.innerHTML = ''; btn.disabled = true;
    if (!user) { status.textContent = 'Log in to vote.'; return; }
    var c = await SB.rpc('lcs_current_cycle', { cat: cur });
    cycle = c.data && c.data[0];
    if (!cycle) { status.textContent = 'No open voting cycle for this category.'; return; }
    var done = await SB.from('lcs_submissions').select('id').eq('cycle_id', cycle.id).eq('user_id', user.id);
    if (done.data && done.data.length) { status.textContent = 'You already ranked ' + labels[cur] + ' this week.'; return; }
    var ch = await SB.from('lcs_category_characters').select('character_id, lcs_characters(name,image_path)').eq('category_slug', cur).order('character_id');
    (ch.data || []).forEach(function (r) {
      var li = document.createElement('li'); li.className = 'rank-row'; li.draggable = true; li.dataset.id = r.character_id;
      li.innerHTML = '<span class="rank-row__n"></span><span class="thumb"><img src="' + esc(r.lcs_characters.image_path || '') + '" alt="" onerror="this.remove()"></span><span class="rank-row__main"><strong>' + esc(r.lcs_characters.name) + '</strong></span><span class="rank-row__side"><button type="button" data-d="-1" aria-label="Move up">&uarr;</button><button type="button" data-d="1" aria-label="Move down">&darr;</button></span>';
      list.appendChild(li);
    });
    list.setAttribute('data-view', '20'); numbers();
    status.textContent = 'Closes ' + new Date(cycle.closes_at).toLocaleString() + '. Order strongest to weakest.'; btn.disabled = false;
  }

  list.addEventListener('dragstart', function (e) { drag = e.target.closest('li'); });
  list.addEventListener('dragover', function (e) {
    e.preventDefault(); var t = e.target.closest('li'); if (!drag || !t || t === drag) return;
    var r = t.getBoundingClientRect(); list.insertBefore(drag, e.clientY > r.top + r.height / 2 ? t.nextSibling : t); numbers();
  });
  list.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-d]'); if (!b) return; var li = b.closest('li');
    if (b.dataset.d === '-1' && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
    if (b.dataset.d === '1' && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
    numbers();
  });
  btn.addEventListener('click', async function () {
    btn.disabled = true;
    var ids = [].map.call(list.children, function (li) { return +li.dataset.id; });
    var r = await SB.rpc('lcs_submit_ranking', { p_cycle: cycle.id, p_order: ids });
    status.textContent = r.error ? 'Could not submit: ' + r.error.message : 'Ranking submitted. Thank you!';
    if (r.error) btn.disabled = false; else list.innerHTML = '';
  });
  cats.forEach(function (c) {
    var a = document.createElement('a'); a.href = '#'; a.textContent = labels[c];
    a.addEventListener('click', function (e) { e.preventDefault(); cur = c; load(); }); tabs.appendChild(a);
  });
  (window.authReady || Promise.resolve()).then(function () { return SB.auth.getSession(); }).then(function (r) { user = r.data.session && r.data.session.user; load(); });
  SB.auth.onAuthStateChange(function (_e, s) { user = s && s.user; load(); });
})();
