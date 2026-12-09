/* user-ranking.js — "My Lists": each visitor's own rankings, synced to their account.
 *
 * Lists: Gen 0, Gen 1, Gen 2, Overall, and the themed lists (Strongest by Arc, Highest Narrative,
 * Best Arsenal, Best Raw Feats). Themed lists each have Overall / Gen 0 / Gen 1 / Gen 2 versions.
 *
 * Storage
 *  - Always saved on this device (localStorage), so it works logged out.
 *  - If the visitor is logged in, lists are also saved to the Supabase table `user_rankings`
 *    (see user_rankings.sql) so they follow the visitor across devices. On login, device and
 *    account lists are merged, newest edit wins per list.
 *
 * Needs: the #vrDialog markup + vr-script.js from vote-rankings.html (fires "vr:change"),
 *        optional window.sb (Supabase client) and window.authReady (Promise).
 * Load as: <script src="js/user-ranking.js" defer></script>
 */
(function () {
  'use strict';

  var dlg    = document.getElementById('vrDialog');
  var my     = document.getElementById('vrMy');
  var catSel = document.getElementById('vrCat');
  if (!dlg || !my || !catSel) return;

  var STORE = 'ascend_my_rankings_v2';
  var OLD   = 'ascend_my_rankings_v1';
  var TABLE = 'user_rankings';

  /* ── Styles ──────────────────────────────────────────────────────────── */
  var st = document.createElement('style');
  st.textContent = [
    '#vrDialog .vr-my{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 20px 22px;scrollbar-width:thin}',
    '#vrDialog .vr-my-bar{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;padding-top:14px}',
    '#vrDialog .vr-btn{font:inherit;font-size:.74rem;letter-spacing:.1em;text-transform:uppercase;padding:9px 16px;border-radius:5px;cursor:pointer;border:1px solid var(--vr-line,rgba(255,255,255,.12));background:rgba(255,255,255,.04);color:var(--vr-text,#f5f0ea);transition:background .2s,border-color .2s,filter .2s}',
    '#vrDialog .vr-btn:hover{background:rgba(255,255,255,.09);border-color:rgba(255,255,255,.25)}',
    '#vrDialog .vr-btn--primary{background:var(--vr-accent,#C0694A);border-color:var(--vr-accent,#C0694A);color:#fff}',
    '#vrDialog .vr-btn--primary:hover{background:var(--vr-accent,#C0694A);filter:brightness(1.12)}',
    '#vrDialog .vr-btn:disabled{opacity:.35;cursor:not-allowed}',
    '#vrDialog .vr-btn--danger.is-armed{border-color:#d4574a;color:#ff9b90}',
    '#vrDialog .vr-back{display:inline-flex;align-items:center;background:none;border:none;padding:10px 0 4px;font:inherit;font-size:.78rem;letter-spacing:.06em;color:var(--vr-accent,#C0694A);cursor:pointer}',
    '#vrDialog .vr-back:hover{text-decoration:underline}',
    '#vrDialog .vr-empty{text-align:center;padding:34px 12px;display:flex;flex-direction:column;align-items:center;gap:14px;color:var(--vr-muted,#8a837c);font-size:.88rem;animation:vrRowIn .5s cubic-bezier(.2,.8,.2,1) both}',
    '#vrDialog .vr-empty p{margin:0}',
    '#vrDialog .vr-empty--sm{padding:14px 4px 6px;gap:10px;font-size:.82rem}',
    '#vrDialog .vr-sync{margin:16px 0 0;font-size:.72rem;letter-spacing:.04em;color:var(--vr-muted,#8a837c);text-align:center}',
    '#vrDialog .vr-sync.is-ok{color:#8fbf8f}',
    '#vrDialog .vr-sync.is-warn{color:#e0a15a}',
    '#vrDialog .vr-edit-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0 10px}',
    '#vrDialog .vr-edit-head strong{font-size:.95rem;letter-spacing:.02em}',
    '#vrDialog .vr-edit-count{font-size:.72rem;letter-spacing:.14em;color:var(--vr-muted,#8a837c)}',
    '#vrDialog .vr-edit-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;min-height:20px}',
    '#vrDialog .vr-edit-list .rank-row{cursor:grab;user-select:none}',
    '#vrDialog .vr-edit-list .rank-row:active{cursor:grabbing}',
    '#vrDialog .vr-edit-list .rank-row.is-dragging{opacity:.35}',
    '#vrDialog .vr-edit-list .rank-row.is-drag-over{outline:1px solid var(--vr-accent,#C0694A);outline-offset:-1px}',
    '#vrDialog .vr-edit-side{display:flex;gap:4px}',
    '#vrDialog .vr-mv-btn{background:none;border:1px solid var(--vr-line,rgba(255,255,255,.12));color:var(--vr-muted,#8a837c);font-size:.72rem;width:28px;height:28px;border-radius:4px;cursor:pointer;line-height:1}',
    '#vrDialog .vr-mv-btn:hover{color:var(--vr-text,#f5f0ea);border-color:rgba(255,255,255,.3)}',
    '#vrDialog .vr-mv-btn:disabled{opacity:.25;cursor:not-allowed}',
    '#vrDialog .vr-edit-add{display:flex;gap:8px;margin-top:14px}',
    '#vrDialog .vr-edit-add .vr-select{flex:1;min-width:0}',
    '#vrDialog .vr-arc__count{font-size:.68rem;letter-spacing:.1em;color:var(--vr-muted,#8a837c);font-variant-numeric:tabular-nums}',
    '#vrDialog .vr-arc__count.is-done{color:var(--vr-accent,#C0694A)}',
    '#vrDialog .vr-arc__body .vr-my-bar{padding-top:10px}'
  ].join('\n');
  document.head.appendChild(st);

  /* ── Local store: { v:2, lists: { key: { e:[{n,img}], t:ms } } } ──────── */
  var store = { v: 2, lists: {} };
  try {
    var raw = JSON.parse(localStorage.getItem(STORE));
    if (raw && raw.lists) store = raw;
    else {
      var old = JSON.parse(localStorage.getItem(OLD)) || {};      /* migrate v1 (key -> array) */
      Object.keys(old).forEach(function (k) { store.lists[k] = { e: old[k], t: 0 }; });
    }
  } catch (e) {}
  function persist() { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) {} }
  function getList(key) { return store.lists[key] ? store.lists[key].e.slice() : []; }

  /* ── Account sync ────────────────────────────────────────────────────── */
  var SB = null, user = null;
  var syncState = 'local';            /* local | ok | error */
  function syncLine() {
    var p = el('p', 'vr-sync');
    if (user && syncState === 'ok')  { p.className += ' is-ok';   p.textContent = '✓ Synced to your account — available on all your devices.'; }
    else if (user)                   { p.className += ' is-warn'; p.textContent = 'Saved on this device. Couldn’t reach your account — will retry on your next save.'; }
    else                             { p.textContent = 'Saved on this device. Log in to keep your lists on every device.'; }
    return p;
  }

  async function pushList(key) {
    if (!SB || !user) return;
    var rec = store.lists[key];
    try {
      var r = await SB.from(TABLE).upsert(
        { user_id: user.id, list_key: key, entries: rec.e, updated_at: new Date(rec.t || Date.now()).toISOString() },
        { onConflict: 'user_id,list_key' });
      syncState = r && r.error ? 'error' : 'ok';
    } catch (e) { syncState = 'error'; }
  }
  async function dropList(key) {
    if (!SB || !user) return;
    try {
      var r = await SB.from(TABLE).delete().eq('user_id', user.id).eq('list_key', key);
      syncState = r && r.error ? 'error' : 'ok';
    } catch (e) { syncState = 'error'; }
  }
  async function pullAndMerge() {
    if (!SB || !user) return;
    try {
      var r = await SB.from(TABLE).select('list_key, entries, updated_at').eq('user_id', user.id);
      if (r.error) { syncState = 'error'; return; }
      var remote = {};
      (r.data || []).forEach(function (row) { remote[row.list_key] = row; });
      var pushes = [];
      Object.keys(remote).forEach(function (k) {
        var rt = Date.parse(remote[k].updated_at) || 0;
        var lt = store.lists[k] ? store.lists[k].t : -1;
        if (lt < rt) store.lists[k] = { e: remote[k].entries || [], t: rt };
        else if (lt > rt) pushes.push(k);
      });
      Object.keys(store.lists).forEach(function (k) { if (!remote[k]) pushes.push(k); });
      persist();
      for (var i = 0; i < pushes.length; i++) await pushList(pushes[i]);
      syncState = 'ok';
    } catch (e) { syncState = 'error'; }
    if (dlg.open && !editing) render();
  }
  function setUser(u) {
    var was = user && user.id;
    user = u || null;
    syncState = user ? 'ok' : 'local';
    if (user && user.id !== was) pullAndMerge();
    else if (dlg.open && !editing) render();
  }
  function setupAuth() {
    SB = window.sb;
    if (!SB || !SB.auth) return;
    SB.auth.getSession().then(function (r) { setUser(r && r.data && r.data.session ? r.data.session.user : null); }).catch(function () {});
    SB.auth.onAuthStateChange(function (_e, session) { setUser(session ? session.user : null); });
  }
  if (window.authReady && typeof window.authReady.then === 'function') window.authReady.then(setupAuth).catch(setupAuth);
  else setupAuth();

  /* ── Character catalog, read from the Official Rankings panels on the page ── */
  var all = [], byKey = {}, pools = {};
  function addChar(name, img, poolId) {
    var key = name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!byKey[key]) { byKey[key] = { n: name.trim(), img: img || '' }; all.push(byKey[key]); }
    var c = byKey[key];
    if (!c.img && img) c.img = img;
    pools[poolId] = pools[poolId] || [];
    if (pools[poolId].indexOf(c) < 0) pools[poolId].push(c);
  }
  ['gen0', 'gen1', 'gen2', 'overall'].forEach(function (id) {
    var panel = document.getElementById('official-' + id);
    if (!panel) return;
    [].forEach.call(panel.querySelectorAll('.rank-row'), function (row) {
      var links = row.querySelectorAll('.char-link');
      var imgs  = row.querySelectorAll('.thumb img');
      [].forEach.call(links, function (a, i) {
        var n = (a.getAttribute('title') || a.textContent || '').trim();
        var im = imgs[i] ? imgs[i].getAttribute('src') : '';
        if (n) addChar(n, im, id);
      });
    });
  });
  pools.overall = all.slice();
  pools.all = all;

  /* ── Lists ───────────────────────────────────────────────────────────── */
  var LISTS = {
    gen0:      { label: 'Generation 0',                 pool: 'gen0',    max: 10 },
    gen1:      { label: 'Generation 1',                 pool: 'gen1',    max: 10 },
    gen2:      { label: 'Generation 2',                 pool: 'gen2',    max: 10 },
    overall:   { label: 'Overall (All Generations)',    pool: 'overall', max: 10 },
    arc:       { label: 'Strongest by Arc',             pool: 'all',     max: 5, arcs: true, split: true },
    narrative: { label: 'Highest Narrative Importance', pool: 'all',     max: 10, split: true },
    arsenal:   { label: 'Best Arsenal / Move Set',      pool: 'all',     max: 10, split: true },
    feats:     { label: 'Best Raw Feats',               pool: 'all',     max: 10, split: true }
  };
  var SCOPES = [['overall', 'Overall'], ['gen0', 'Gen 0'], ['gen1', 'Gen 1'], ['gen2', 'Gen 2']];
  var editing = false;

  function curScope() { return dlg.dataset.scope || 'overall'; }
  function scopeLabel() { return SCOPES.filter(function (x) { return x[0] === curScope(); })[0][1]; }
  /* Overall keeps the plain key; generations add a suffix */
  function keyFor(slug, L) { return (L.split && curScope() !== 'overall') ? slug + '::' + curScope() : slug; }
  function arcKey(name) { return 'arc::' + name + (curScope() !== 'overall' ? '::' + curScope() : ''); }
  function scoped(L) {
    if (!L.split) return L;
    var c = {}; for (var k in L) c[k] = L[k];
    c.pool = curScope() === 'overall' ? 'all' : curScope();
    c.label = L.label + ' — ' + scopeLabel();
    return c;
  }

  /* ── Helpers ─────────────────────────────────────────────────────────── */
  function esc(t) { var d = document.createElement('div'); d.textContent = String(t == null ? '' : t); return d.innerHTML; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function rowInner(c, i) {
    return '<span class="rank-row__n">' + pad(i + 1) + '</span>' +
      '<span class="thumb">' + (c.img ? '<img src="' + esc(c.img) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>' +
      '<span class="rank-row__main"><strong>' + esc(c.n) + '</strong></span>';
  }
  function readRows(entries) {
    return entries.map(function (c, i) {
      var li = el('li', 'rank-row', rowInner(c, i));
      li.style.setProperty('--i', i);
      return li;
    });
  }
  function button(text, cls, fn) {
    var b = el('button', 'vr-btn ' + (cls || ''), esc(text));
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function backBar(text, fn) {
    var b = el('button', 'vr-back', esc(text));
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  /* ── Save / clear ────────────────────────────────────────────────────── */
  async function saveList(key, entries) {
    store.lists[key] = { e: entries.slice(), t: Date.now() };
    persist();
    await pushList(key);
  }
  async function clearList(key) {
    delete store.lists[key];
    persist();
    await dropList(key);
  }

  /* ── Render ──────────────────────────────────────────────────────────── */
  function render(openArc) {
    editing = false;
    my.innerHTML = '';
    my.scrollTop = 0;
    var slug = catSel.value;
    var L = LISTS[slug];
    if (!L) { my.appendChild(el('div', 'vr-empty', 'Pick a list from the dropdown.')); return; }
    if (L.arcs) renderArcs(scoped(L), openArc);
    else renderSingle(scoped(L), keyFor(slug, L));
    my.appendChild(syncLine());
  }

  function renderSingle(L, key) {
    var entries = getList(key);
    if (!entries.length) {
      var empty = el('div', 'vr-empty', '<p>You haven’t ranked <strong>' + esc(L.label) + '</strong> yet.</p>');
      empty.appendChild(button('Start ranking', 'vr-btn--primary', function () { renderEditor(key, L, null); }));
      my.appendChild(empty);
      return;
    }
    var ol = el('ol', 'vr-list rank-list is-play');
    ol.appendChild(el('li', 'vr-list-label', 'My Top ' + entries.length + ' &mdash; ' + esc(L.label)));
    readRows(entries).forEach(function (r) { ol.appendChild(r); });
    my.appendChild(ol);

    var bar = el('div', 'vr-my-bar');
    bar.appendChild(clearButton(key, function () { render(); }));
    bar.appendChild(button('Edit my ranking', 'vr-btn--primary', function () { renderEditor(key, L, null); }));
    my.appendChild(bar);
  }

  function clearButton(key, after) {
    var b = button('Clear', 'vr-btn--danger', function () {
      if (!b.classList.contains('is-armed')) {
        b.classList.add('is-armed'); b.textContent = 'Tap again to confirm';
        setTimeout(function () { b.classList.remove('is-armed'); b.textContent = 'Clear'; }, 2500);
        return;
      }
      clearList(key);
      after();
    });
    return b;
  }

  function renderArcs(L, openArc) {
    var wrap = el('div', 'vr-list vr-arcs is-play');
    wrap.appendChild(el('p', 'vr-list-label', 'My Strongest by Arc &mdash; after God Dog' + (curScope() !== 'overall' ? ' &middot; ' + esc(scopeLabel()) : '')));
    (window.VR_ARCS || []).forEach(function (name, i) {
      var key = arcKey(name);
      var entries = getList(key);
      var d = el('details', 'vr-arc');
      d.style.setProperty('--i', i);
      if (openArc === name) d.open = true;
      d.innerHTML = '<summary><span class="vr-arc__n">' + pad(i + 1) + '</span><span class="vr-arc__t">' + esc(name) +
        '</span><span class="vr-arc__count' + (entries.length ? ' is-done' : '') + '">' + entries.length + '/' + L.max +
        '</span><span class="vr-arc__chev" aria-hidden="true"></span></summary>';
      var b = el('div', 'vr-arc__body');
      if (entries.length) {
        var ol = el('ol', 'rank-list vr-arc__list');
        readRows(entries).forEach(function (r) { ol.appendChild(r); });
        b.appendChild(ol);
        var bar = el('div', 'vr-my-bar');
        bar.appendChild(clearButton(key, function () { render(name); }));
        bar.appendChild(button('Edit', 'vr-btn--primary', function () { renderEditor(key, L, name); }));
        b.appendChild(bar);
      } else {
        var e = el('div', 'vr-empty vr-empty--sm', '<p>No fighters ranked for this arc yet.</p>');
        e.appendChild(button('Rank this arc', 'vr-btn--primary', function () { renderEditor(key, L, name); }));
        b.appendChild(e);
      }
      d.appendChild(b);
      wrap.appendChild(d);
    });
    my.appendChild(wrap);
  }

  /* ── Editor ──────────────────────────────────────────────────────────── */
  function renderEditor(key, L, arcName) {
    editing = true;
    var work = getList(key);
    var title = arcName ? ('Arc: ' + arcName + (curScope() !== 'overall' ? ' · ' + scopeLabel() : '')) : L.label;
    my.innerHTML = '';
    my.scrollTop = 0;
    my.appendChild(backBar('← Back to my list', function () { render(arcName); }));

    var head = el('div', 'vr-edit-head', '<strong>' + esc(title) + '</strong><span class="vr-edit-count" id="vrEditCount"></span>');
    var list = el('ol', 'vr-edit-list rank-list');
    var addBox = el('div', 'vr-edit-add');
    var hint = el('p', 'vr-empty vr-empty--sm', 'Order strongest at the top. Drag rows or use ↑ ↓.');
    hint.style.animation = 'none';
    var bar = el('div', 'vr-my-bar');

    var addSel = el('select', 'vr-select');
    addSel.setAttribute('aria-label', 'Character to add');
    addBox.appendChild(addSel);
    var addBtn = button('Add', '', function () { add(); });
    addBox.appendChild(addBtn);

    function pool() { return pools[L.pool] || []; }

    function refresh() {
      list.innerHTML = '';
      work.forEach(function (c, i) {
        var li = el('li', 'rank-row', rowInner(c, i) +
          '<span class="vr-edit-side">' +
            '<button class="vr-mv-btn" type="button" data-mv="-1" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button class="vr-mv-btn" type="button" data-mv="1" aria-label="Move down"' + (i === work.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button class="vr-mv-btn" type="button" data-rm="1" aria-label="Remove">✕</button>' +
          '</span>');
        li.draggable = true;
        li.dataset.i = i;
        list.appendChild(li);
      });
      document.getElementById('vrEditCount').textContent = work.length + ' / ' + L.max;
      var full = work.length >= L.max;
      var used = {};
      work.forEach(function (c) { used[c.n.toLowerCase()] = 1; });
      var opts = pool().filter(function (c) { return !used[c.n.toLowerCase()]; })
        .sort(function (a, b) { return a.n.localeCompare(b.n); });
      addSel.innerHTML = '<option value="">' + (opts.length ? 'Add a character…' : 'No more characters') + '</option>' +
        opts.map(function (c) { return '<option value="' + esc(c.n) + '">' + esc(c.n) + '</option>'; }).join('');
      addSel.disabled = full || !opts.length;
      addBtn.disabled = full;
      saveBtn.disabled = !work.length;
    }

    function add() {
      if (work.length >= L.max || !addSel.value) return;
      var c = byKey[addSel.value.toLowerCase().replace(/\s+/g, ' ').trim()];
      work.push({ n: c ? c.n : addSel.value, img: c ? c.img : '' });
      refresh();
    }

    var saveBtn = button('Save my ranking', 'vr-btn--primary', async function () {
      saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
      await saveList(key, work);
      render(arcName);
    });
    bar.appendChild(button('Cancel', '', function () { render(arcName); }));
    bar.appendChild(saveBtn);

    list.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || b.disabled) return;
      var i = parseInt(b.closest('li').dataset.i, 10);
      if (b.hasAttribute('data-rm')) work.splice(i, 1);
      else {
        var j = i + parseInt(b.dataset.mv, 10);
        if (j < 0 || j >= work.length) return;
        var t = work[i]; work[i] = work[j]; work[j] = t;
      }
      refresh();
    });

    var dragIdx = null;
    list.addEventListener('dragstart', function (e) {
      var li = e.target.closest('li.rank-row'); if (!li) return;
      dragIdx = parseInt(li.dataset.i, 10);
      li.classList.add('is-dragging');
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(dragIdx)); } catch (x) {} }
    });
    list.addEventListener('dragover', function (e) {
      e.preventDefault();
      var li = e.target.closest('li.rank-row');
      [].forEach.call(list.querySelectorAll('.is-drag-over'), function (n) { n.classList.remove('is-drag-over'); });
      if (li && dragIdx !== null && parseInt(li.dataset.i, 10) !== dragIdx) li.classList.add('is-drag-over');
    });
    list.addEventListener('drop', function (e) {
      e.preventDefault();
      var li = e.target.closest('li.rank-row');
      if (!li || dragIdx === null) return;
      var to = parseInt(li.dataset.i, 10);
      if (to !== dragIdx) { var m = work.splice(dragIdx, 1)[0]; work.splice(to, 0, m); }
      dragIdx = null; refresh();
    });
    list.addEventListener('dragend', function () {
      dragIdx = null;
      [].forEach.call(list.querySelectorAll('.is-dragging,.is-drag-over'), function (n) { n.classList.remove('is-dragging', 'is-drag-over'); });
    });

    my.appendChild(head);
    my.appendChild(list);
    my.appendChild(addBox);
    my.appendChild(hint);
    my.appendChild(bar);
    refresh();
  }

  /* ── Wiring ──────────────────────────────────────────────────────────── */
  dlg.addEventListener('vr:change', function () { render(); });
})();
