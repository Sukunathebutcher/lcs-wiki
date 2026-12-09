/* admin-dock-characters.js: the character dock for character-stats.html and character-profile.html.
   Load after css/characters-live.js, supabase-client.js and auth-state.js (add it next to admin-dock-ext.js).
   Shown only to the owner and to granted admins (section 'characters'). If the page already has an element
   with id adp-characters (a tab panel made by admin-dock-global.js) the dock renders inside it; otherwise it
   makes its own gear and slide-in panel. */
(function () {
  'use strict';
  var SB = window.sb, CL = window.CharacterLive;
  if (!SB || !CL) return;

  var BUCKET = 'character-images';
  var TIERS = ['', 'Unknown'].concat((window.TIERS && window.TIERS.steps) || ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E+', 'E', 'E-', 'F']);
  var STATS = [['ap', 'Attack potency'], ['speed', 'Speed'], ['end', 'Endurance / durability'], ['tech', 'Technique']];
  var MCOL = { 'Strength': '#ff5252', 'Speed': '#4fa3ff', 'Technique': '#ff5caa', 'Endurance': '#5fe37c', 'Conviction/Overcome': '#b06bff' };
  var GENS = ['Gen 0', 'Gen 1', 'Gen 1.5', 'Gen 2', 'Unconfirmed'];
  var SECS = [['stats', 'Stat tiers'], ['masteries', 'Masteries'], ['skills', 'Unique skills'], ['summary', 'Summary'], ['feats', 'Feats & references'], ['battles', 'Battle history']];
  /* Actions a sub-admin can be granted, section "characters" only. */
  var ACTIONS = [['edit', 'Edit characters'], ['add', 'Add characters'], ['archive', 'Archive / restore'], ['images', 'Upload images'], ['sections', 'Manage sections']];
  var ST = {
    drag: null, curC: null, mim: {}, mimInit: '{}', rd: {}, groups: [], mi: {}, sk: [], skInit: '',
    ft: [], ftInit: '', owner: false, can: {}, list: [], changes: [], versions: [], notes: {},
    tab: 'chars', edit: null, q: '', gf: '', sf: '', pick: [], scan: { secs: [], ph: 0, noImg: 0 }, root: null,
    admins: [], adminsLoaded: false
  };

  /* ---------- small helpers ---------- */
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function can(a) { return ST.owner || !!ST.can[a]; }
  function slugify(n) { return String(n || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function find(slug) { return ST.list.filter(function (c) { return c.slug === slug; })[0]; }
  function lines(t) { return String(t || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function parts(l) { return l.split('|').map(function (x) { return x.trim(); }); }
  /* What a character still needs before it counts as live. The title is optional. */
  function missing(c) {
    var m = [], s = c.stats || {};
    if (!c.img) m.push('portrait');
    if (!(c.gang || c.affiliation)) m.push('gang');
    STATS.forEach(function (k) { if (!s[k[0]]) m.push(k[1] + ' tier'); });
    return m;
  }
  function complete(c) { return !!c.forceLive || !missing(c).length; }
  function state(c) { return c._status === 'archived' ? 'archived' : (complete(c) ? 'live' : 'incomplete'); }
  function pendingFor(slug) { return ST.changes.some(function (x) { return x.slug === slug && x.state === 'pending'; }); }
  function toast(t) {
    var e = $('#cdk-toast'); if (!e) { e = document.createElement('div'); e.id = 'cdk-toast'; document.body.appendChild(e); }
    e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = ''; }, 2800);
  }

  /* text <-> data for the multi-line fields that remain plain lists */
  function skillsOut(a) { return (a || []).map(function (s) { return [s.name].concat(s.imgs || []).join(' | '); }).join('\n'); }
  function skillsIn(t, known) {
    var m = {}; (known || []).forEach(function (s) { m[String(s.name).toLowerCase()] = s.masteries || []; });
    return lines(t).map(function (l) {
      var p = parts(l), o = { name: p[0] }, im = p.slice(1).filter(Boolean), ms = m[p[0].toLowerCase()];
      if (im.length) { o.imgs = im; o.img = im[0]; }
      if (ms && ms.length) o.masteries = ms;
      return o;
    });
  }
  function battlesOut(a) { return (a || []).map(function (b) { return [b.opponent, b.result, b.chapter || '', b.note || ''].join(' | ').replace(/( \| )+$/, ''); }).join('\n'); }
  function battlesIn(t) { return lines(t).map(function (l) { var p = parts(l), o = { opponent: p[0], result: p[1] || '' }; if (p[2]) o.chapter = p[2]; if (p[3]) o.note = p[3]; return o; }); }

  /* ---------- feats: a repeater, not a text box. Each feat has a title, a short description,
     an optional source and its own image. ---------- */
  function normFt(a) {
    return (a || []).map(function (f) {
      var o = { title: (f.title || '').trim(), desc: (f.desc || '').trim() };
      if (f.source) o.source = String(f.source).trim();
      if (f.img) o.img = f.img;
      return o;
    }).filter(function (f) { return f.title || f.desc || f.img; });
  }
  function openFeats(o) {
    ST.ft = JSON.parse(JSON.stringify((o && o.feats) || []));
    ST.ftInit = JSON.stringify(normFt(ST.ft));
  }
  /* Feats are only sent when changed, same pattern as skills/mastery images. */
  function featsSent(o) { return JSON.stringify(normFt(ST.ft)) === ST.ftInit ? ((o && ST.rd[o.slug] || {}).feats || []) : normFt(ST.ft); }
  function featsHTML() {
    if (!ST.ft.length) return '<p class="cdk-mute">No feats yet.</p><button class="cdk-btn" data-a="ftAdd">+ Add feat</button>';
    return ST.ft.map(function (f, i) {
      return '<div class="cdk-row" style="display:block">' +
        '<div class="cdk-r2"><input data-ftt="' + i + '" placeholder="Feat title" value="' + esc(f.title) + '">' +
        '<button class="cdk-btn dn" style="flex:0 0 auto" data-a="ftDel" data-i="' + i + '">Remove</button></div>' +
        '<textarea data-ftd="' + i + '" rows="2" placeholder="Short description / context" style="margin-bottom:6px">' + esc(f.desc) + '</textarea>' +
        '<input data-fts="' + i + '" placeholder="Source (chapter, link, etc.)" value="' + esc(f.source || '') + '" style="margin-bottom:6px">' +
        (f.img
          ? '<span style="position:relative;display:inline-block;margin-bottom:6px"><img class="cdk-th" style="width:72px;height:72px" src="' + esc(f.img) + '" alt="" title="' + esc(f.img) + '" onerror="this.style.outline=\'2px solid #ff8a8a\'"><button class="cdk-btn dn" style="position:absolute;top:-6px;right:-6px;padding:0 6px" data-a="ftImgDel" data-i="' + i + '">\u00d7</button></span>'
          : '') +
        (can('images') ? '<div><input type="file" accept="image/*" data-ftf="' + i + '"></div>' : '<small class="cdk-mute">No image access</small>') +
        '</div>';
    }).join('') + '<button class="cdk-btn" data-a="ftAdd">+ Add feat</button>';
  }

  /* ---------- styles (same tokens as the site) ---------- */
  function styles() {
    if ($('#cdk-styles')) return;
    var s = document.createElement('style'); s.id = 'cdk-styles';
    s.textContent =
      '.cdk-gear{position:fixed;left:86px;bottom:16px;width:56px;height:56px;border-radius:50%;border:0;background:var(--accent,#C0694A);color:#1A1612;font-size:26px;cursor:pointer;z-index:900;box-shadow:0 8px 22px rgba(0,0,0,.5);transition:transform .5s cubic-bezier(.2,.8,.2,1)}' +
      '.cdk-gear.open{transform:rotate(180deg)}' +
      '.cdk-panel{position:fixed;top:0;right:0;height:100%;width:min(480px,100%);background:var(--solid,#1E1B17);color:var(--bone,#DDD5C5);border-left:1px solid var(--line,#3B352D);transform:translateX(105%);transition:transform .5s cubic-bezier(.2,.8,.2,1);z-index:890;display:flex;flex-direction:column;font-size:14px}' +
      '.cdk-panel.open{transform:none;box-shadow:-20px 0 50px rgba(0,0,0,.5)}' +
      '.cdk-head{display:flex;justify-content:space-between;align-items:center;padding:14px;border-bottom:1px solid var(--line,#3B352D)}' +
      '.cdk-head b,.cdk-h{font-family:var(--f-display,"Anton",Impact,sans-serif);font-weight:400;letter-spacing:.06em;text-transform:uppercase;color:var(--white,#F5F1E9);font-size:1.15rem;margin:0}' +
      '.cdk-root{overflow:auto;flex:1;display:flex;flex-direction:column}' +
      '.cdk-tabs{display:flex;padding:0 8px;border-bottom:1px solid var(--line,#3B352D);overflow-x:auto;flex:none}' +
      '.cdk-tabs button{font:inherit;font-weight:700;background:none;border:0;border-bottom:2px solid transparent;color:var(--muted,#9A917F);padding:10px;cursor:pointer;white-space:nowrap}' +
      '.cdk-tabs button.on{color:var(--white,#F5F1E9);border-color:var(--accent,#C0694A)}' +
      '.cdk-body{padding:14px;overflow:auto}' +
      '.cdk-btn{font:inherit;font-weight:700;font-size:13px;padding:6px 10px;border:1px solid var(--line,#3B352D);background:var(--raise,#2A2520);color:var(--white,#F5F1E9);border-radius:6px;cursor:pointer;transition:border-color .2s}' +
      '.cdk-btn:hover{border-color:var(--accent,#C0694A)}.cdk-btn.pri{background:var(--accent,#C0694A);color:#1A1612;border-color:var(--accent,#C0694A)}.cdk-btn.dn{color:#ff8a8a}' +
      '.cdk-body input,.cdk-body select,.cdk-body textarea{font:inherit;font-size:14px;padding:7px;border:1px solid var(--line,#3B352D);border-radius:6px;background:transparent;color:var(--white,#F5F1E9);width:100%}' +
      '.cdk-body select option{background:var(--solid,#1E1B17)}.cdk-body input[type=checkbox]{width:auto}' +
      '.cdk-l{display:block;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#9A917F);margin:10px 0 3px}' +
      '.cdk-r2{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.cdk-r2>*{flex:1;min-width:100px}' +
      '.cdk-sum{display:flex;gap:14px;color:var(--muted,#9A917F);margin-bottom:10px}.cdk-sum b{color:var(--white,#F5F1E9);font-size:18px}' +
      '.cdk-row{display:flex;align-items:center;gap:8px;padding:9px;border:1px solid var(--line,#3B352D);border-radius:8px;margin-bottom:6px;animation:cdk-rise .15s ease both}' +
      '@keyframes cdk-rise{from{opacity:0;transform:translateY(4px)}}' +
      '.cdk-g{flex:1;min-width:0}.cdk-g small{display:block;color:var(--muted,#9A917F)}.cdk-a{display:flex;gap:4px;flex-wrap:wrap}' +
      '.cdk-th{width:34px;height:44px;border-radius:4px;object-fit:cover;background:var(--raise,#2A2520);flex:none}' +
      '.cdk-bd{font-size:11px;font-weight:700;padding:1px 6px;border:1px solid currentColor;border-radius:99px;margin-right:4px}' +
      '.cdk-bd.live{color:#8ef0a6}.cdk-bd.incomplete{color:#e8b64a}.cdk-bd.archived{color:var(--muted,#9A917F)}.cdk-bd.pend{color:var(--accent,#C0694A)}' +
      '.cdk-flag{color:var(--accent,#C0694A);font-weight:700}.cdk-mute{color:var(--muted,#9A917F)}' +
      '.cdk-sw{display:flex;justify-content:space-between;align-items:center;padding:5px 0}' +
      '.cdk-prev{display:flex;gap:10px;align-items:center;padding:10px;border:1px solid var(--line,#3B352D);border-radius:8px;margin:8px 0 4px;flex-wrap:wrap}' +
      '.cdk-sec{font-family:var(--f-display,"Anton",Impact,sans-serif);text-transform:uppercase;letter-spacing:.06em;color:var(--white,#F5F1E9);margin:14px 0 6px}' +
      '.cdk-grip{cursor:grab;color:var(--muted,#9A917F);padding:0 4px;user-select:none;font-size:18px}' +
      '.cdk-drag{opacity:.35}.cdk-over{outline:2px dashed var(--accent,#C0694A);outline-offset:-2px}' +
      '.cdk-rowmv{font-size:11px;padding:3px;max-width:112px;flex:none}' +
      '#cdk-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);background:var(--white,#F5F1E9);color:#1A1612;padding:8px 14px;border-radius:8px;font-weight:700;opacity:0;pointer-events:none;transition:.3s;z-index:2000}' +
      '#cdk-toast.on{opacity:1;transform:translate(-50%,0)}' +
      '@media(max-width:600px){.cdk-desk{display:none!important}.cdk-gear{left:80px}}' +
      '@media(prefers-reduced-motion:reduce){.cdk-panel,.cdk-gear,.cdk-row{transition:none!important;animation:none!important}}' +
      '@media print{.cdk-gear,.cdk-panel{display:none}}';
    document.head.appendChild(s);
  }

  /* ---------- data ---------- */
  async function load() {
    var q = [
      SB.from('lcs_character_profiles').select('slug,data,status,pos'),
      SB.from('lcs_character_changes').select('*').order('created_at', { ascending: false }).limit(60),
      SB.from('lcs_character_notes').select('slug,note'),
      ST.owner ? SB.from('lcs_character_versions').select('id,slug,kind,by_name,at').order('at', { ascending: false }).limit(60) : Promise.resolve({ data: [] }),
      SB.from('lcs_character_groups').select('key,label,pos'),
      SB.from('lcs_mastery_images').select('mastery,img')
    ];
    var res = await Promise.all(q), rows = res[0].data || [];
    ST.rd = {}; rows.forEach(function (x) { ST.rd[x.slug] = x.data || {}; });
    ST.groups = res[4].data || []; ST.mi = {}; (res[5].data || []).forEach(function (x) { ST.mi[x.mastery] = x.img; });
    CL.setGroups(ST.groups); CL.setMasteryImages(res[5].data || []);
    ST.list = CL.apply(JSON.parse(JSON.stringify(CL.base)), rows, { keepArchived: true });
    ST.changes = res[1].data || [];
    ST.notes = {}; (res[2].data || []).forEach(function (x) { ST.notes[x.slug] = x.note; });
    ST.versions = res[3].data || [];
  }
  async function refresh() { await load(); doScan(); render(); }

  async function submit(slug, kind, data, status) {
    var r = await SB.rpc('lcs_char_submit', { p_slug: slug, p_kind: kind, p_data: data || {}, p_status: status });
    if (r.error) { toast('Error: ' + r.error.message); return false; }
    return r.data;
  }

  /* ---------- page scan ---------- */
  function doScan() {
    var secs = $$('.profile-section').map(function (s) {
      var h = $('.section-head__title', s);
      return { id: s.id, label: h ? h.textContent.trim() : '' };
    });
    ST.scan = { secs: secs, ph: $$('main .ph').length, noImg: $$('.img-ph--portrait').length, groups: $$('.char-group').length };
  }
  function sectionList() {
    var found = ST.scan.secs.filter(function (s) { return s.id && s.label; }).map(function (s) { return [s.id, s.label]; });
    return found.length ? found : SECS;
  }

  /* ---------- views ---------- */
  function cnt(s) { return ST.list.filter(function (c) { return state(c) === s; }).length; }

  function secOptions(cur) {
    var gl = CL.groupList(ST.list);
    if (cur && !gl.some(function (g) { return g.key === cur; })) gl.push({ key: cur, label: cur });
    return gl.map(function (g) { return '<option value="' + esc(g.key) + '"' + (g.key === cur ? ' selected' : '') + '>' + esc(g.label) + '</option>'; }).join('');
  }
  function listView() {
    var gens = GENS.slice(); ST.list.forEach(function (c) { if (gens.indexOf(c.generation) < 0) gens.push(c.generation); });
    return '<div class="cdk-sum"><span><b>' + cnt('live') + '</b> live</span><span><b>' + cnt('incomplete') + '</b> incomplete</span><span><b>' + cnt('archived') + '</b> archived</span></div>' +
      '<div class="cdk-r2"><input id="cdk-q" placeholder="Search name" value="' + esc(ST.q) + '"><select id="cdk-gf"><option value="">All sections</option>' + secOptions(ST.gf) + '</select>' +
      '<select id="cdk-sf"><option value="">All statuses</option>' + ['live', 'incomplete', 'archived'].map(function (s) { return '<option' + (s === ST.sf ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div class="cdk-r2">' + (can('add') ? '<button class="cdk-btn pri" data-a="add">+ Add character</button>' : '') +
      (can('archive') ? '<button class="cdk-btn" data-a="bArc">Archive selected</button>' : '') + (can('restore') ? '<button class="cdk-btn" data-a="bRes">Restore selected</button>' : '') +
      (can('edit') ? '<select id="cdk-mv" style="flex:1;min-width:130px"><option value="">Move selected to…</option>' + secOptions('') + '</select><button class="cdk-btn" data-a="bMove">Move</button>' : '') +
      '<span class="cdk-desk"><button class="cdk-btn" data-a="csv">CSV</button> <button class="cdk-btn" data-a="pdf">PDF</button></span></div><div id="cdk-list"></div>';
  }
  function rowsHTML() {
    var q = ST.q.toLowerCase(), last = null, html = '';
    ST.list.filter(function (c) { return (!ST.gf || c.generation === ST.gf) && (!ST.sf || state(c) === ST.sf) && c.name.toLowerCase().indexOf(q) >= 0; }).forEach(function (c) {
      var s = state(c), arch = s === 'archived';
      if (c.generation !== last) { last = c.generation; html += '<div class="cdk-sec">' + esc(CL.label(c.generation)) + '</div>'; }
      html += '<div class="cdk-row" data-slug="' + esc(c.slug) + '"' + (ST.owner ? ' draggable="true"' : '') + '>' + (ST.owner ? '<span class="cdk-grip cdk-desk" title="Drag to reorder">\u2807</span>' : '') +
        '<input type="checkbox" data-pk="' + esc(c.slug) + '"' + (ST.pick.indexOf(c.slug) >= 0 ? ' checked' : '') + '>' +
        (c.img ? '<img class="cdk-th" src="' + esc(c.img) + '" alt="" loading="lazy" onerror="this.remove()">' : '<span class="cdk-th"></span>') +
        '<div class="cdk-g"><b>' + esc(c.name) + '</b><small>' + esc(CL.label(c.generation)) + ' · ' + esc(c.gang || c.affiliation || 'No affiliation') + '</small>' +
        '<span class="cdk-bd ' + s + '">' + s + '</span>' + (pendingFor(c.slug) ? '<span class="cdk-bd pend">awaiting approval</span>' : '') + '</div>' +
        (can('sections') ? '<select class="cdk-rowmv" data-rowmv="' + esc(c.slug) + '" title="Move to section">' + secOptions(c.generation) + '</select>' : '') +
        '<div class="cdk-a">' + (ST.owner ? '<span><button class="cdk-btn" data-a="up" data-s="' + esc(c.slug) + '">\u2191</button> <button class="cdk-btn" data-a="dn" data-s="' + esc(c.slug) + '">\u2193</button></span>' : '') +
        (can('edit') ? '<button class="cdk-btn" data-a="edit" data-s="' + esc(c.slug) + '">Edit</button>' : '') +
        (can(arch ? 'restore' : 'archive') ? '<button class="cdk-btn dn" data-a="tog" data-s="' + esc(c.slug) + '">' + (arch ? 'Restore' : 'Archive') + '</button>' : '') + '</div></div>';
    });
    return html || '<p class="cdk-mute">No characters match.</p>';
  }

  function editorView() {
    var o = ST.edit === 'new' ? null : find(ST.edit);
    var c = o || { name: '', title: '', generation: 'Gen 0', gang: '', img: '', stats: {}, statNotes: {}, masteries: [], despair: '', path: '', skills: [], arts: [], summary: '', feats: [], battles: [], sections: {} };
    var sec = c.sections || {}; ST.curC = c;
    var gens = GENS.slice(); if (gens.indexOf(c.generation) < 0) gens.push(c.generation);
    var ver = o && ST.owner ? ST.versions.filter(function (v) { return v.slug === o.slug; }) : [];
    return '<h3 class="cdk-h">' + (o ? esc(o.name) : 'New character') + '</h3><div class="cdk-prev" id="cdk-prev"></div>' +
      '<label class="cdk-l">Name</label><input id="cdk-n" value="' + esc(c.name) + '"><label class="cdk-l">Title</label><input id="cdk-t" value="' + esc(c.title) + '">' +
      '<div class="cdk-r2"><div><label class="cdk-l">Section</label><select id="cdk-g">' + secOptions(c.generation) + '</select></div>' +
      '<div><label class="cdk-l">Gang / affiliation</label><input id="cdk-gg" value="' + esc(c.gang || c.affiliation || '') + '"></div></div>' +
      '<label class="cdk-l">Portrait image (path or link)' + (can('images') ? '' : ' · no image access') + '</label><input id="cdk-img" value="' + esc(c.img || '') + '"' + (can('images') ? '' : ' disabled') + '>' +
      (can('images') ? '<input type="file" id="cdk-file" accept="image/*" style="margin-top:4px">' : '') +
      '<label class="cdk-l">Stat tiers: the tier, a note, and the bar</label>' + STATS.map(function (k) {
        var bv = (c.bars || {})[k[0]], hand = bv != null && bv !== '', shown = hand ? Number(bv) : tierPct((c.stats || {})[k[0]]);
        return '<div class="cdk-row" style="display:block"><div class="cdk-r2" style="margin-bottom:4px"><span style="flex:0 0 130px;align-self:center">' + k[1] + '</span><select id="cdk-t-' + k[0] + '" style="flex:0 0 90px;min-width:0">' + TIERS.map(function (t) { return '<option' + (t === ((c.stats || {})[k[0]] || '') ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>' +
          '<input id="cdk-n-' + k[0] + '" placeholder="note" value="' + esc((c.statNotes || {})[k[0]] || '') + '"></div>' +
          '<div class="cdk-r2" style="margin:0;align-items:center"><label class="cdk-sw" style="flex:0 0 150px"><span>Set bar by hand</span><input type="checkbox" id="cdk-ba-' + k[0] + '"' + (hand ? ' checked' : '') + '></label>' +
          '<input type="range" id="cdk-bv-' + k[0] + '" min="0" max="100" value="' + shown + '"' + (hand ? '' : ' disabled') + ' style="padding:0"><output id="cdk-bo-' + k[0] + '" style="flex:0 0 44px;text-align:right">' + shown + '%</output></div></div>';
      }).join('') +
      '<label class="cdk-l">Masteries</label><div>' + Object.keys(MCOL).map(function (m) { return '<label class="cdk-sw" style="display:inline-flex;gap:6px;margin-right:12px"><input type="checkbox" data-m="' + m + '"' + ((c.masteries || []).indexOf(m) >= 0 ? ' checked' : '') + '><i style="width:11px;height:11px;border-radius:50%;background:' + MCOL[m] + ';display:inline-block"></i>' + m + '</label>'; }).join('') + '</div>' +
      '<div class="cdk-r2" style="margin-top:8px"><select id="cdk-d"><option value="">Despair: none</option>' + ['Unconfirmed', 'Confirmed'].map(function (d) { return '<option' + (d === c.despair ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select><label class="cdk-sw"><span>∞ Path confirmed</span><input type="checkbox" id="cdk-p"' + (c.path === 'confirmed' ? ' checked' : '') + '></label></div>' +
      '<label class="cdk-l">Mastery images (they appear on the card and profile once added)</label><div id="cdk-mim">' + mimHTML() + '</div>' +
      '<label class="cdk-l">Unique skills</label><div id="cdk-skl">' + skillsHTML() + '</div>' +
      '<label class="cdk-l">Martial arts (one per line)</label><textarea id="cdk-ar" rows="2">' + esc((c.arts || []).join('\n')) + '</textarea>' +
      '<label class="cdk-l">Summary</label><textarea id="cdk-su" rows="3">' + esc(c.summary || '') + '</textarea>' +
      '<label class="cdk-l">Feats &amp; references</label><div id="cdk-feats">' + featsHTML() + '</div>' +
      '<label class="cdk-l">Battles (one per line: opponent | result | chapter | note)</label><textarea id="cdk-ba" rows="3">' + esc(battlesOut(c.battles)) + '</textarea>' +
      '<label class="cdk-l">Page sections (from the scan)</label>' + sectionList().map(function (s) { return '<label class="cdk-sw"><span>' + esc(s[1]) + '</span><input type="checkbox" data-sec="' + s[0] + '"' + (sec[s[0]] === false ? '' : ' checked') + (can('sections') ? '' : ' disabled') + '></label>'; }).join('') +
      '<label class="cdk-l">Private note (never shown to visitors)</label><textarea id="cdk-nt" rows="2">' + esc(ST.notes[o ? o.slug : ''] || '') + '</textarea>' +
      (ver.length ? '<label class="cdk-l">Earlier versions</label>' + ver.map(function (v) { return '<div class="cdk-row"><span class="cdk-g">' + new Date(v.at).toLocaleString() + '<small>' + esc(v.kind) + ' · ' + esc(v.by_name) + '</small></span><button class="cdk-btn" data-a="undo" data-id="' + v.id + '">Restore</button></div>'; }).join('') : '') +
      '<label class="cdk-sw"><span>Count as live even if something above is missing</span><input type="checkbox" id="cdk-fl"' + (c.forceLive ? ' checked' : '') + '></label>' +
      '<p><button class="cdk-btn pri" data-a="save">' + (ST.owner ? 'Save (goes live)' : 'Submit for approval') + '</button> <button class="cdk-btn" data-a="cancel">Cancel</button></p>';
  }
  /* Skills editor: each skill has a name, its masteries and any number of images. */
  function normSk(a) {
    return (a || []).map(function (s) {
      var imgs = (s.imgs || []).filter(Boolean), o = { name: (s.name || '').trim() };
      if (imgs.length) { o.imgs = imgs; o.img = imgs[0]; }
      if ((s.masteries || []).length) o.masteries = s.masteries;
      return o;
    }).filter(function (s) { return s.name; });
  }
  function openSkills(o) {
    ST.sk = JSON.parse(JSON.stringify(o ? CL.skillCards(o) : [])); ST.skInit = JSON.stringify(normSk(ST.sk));
    ST.mim = JSON.parse(JSON.stringify((o && o.masteryImgs) || {})); ST.mimInit = JSON.stringify(normMim(ST.mim));
  }
  function tierPct(t) { return window.TIERS && window.TIERS.pct ? window.TIERS.pct(t) : 0; }
  function normMim(m) { var o = {}; Object.keys(m || {}).forEach(function (k) { var a = (m[k] || []).filter(Boolean); if (a.length) o[k] = a; }); return o; }
  function mimSent(o) { return JSON.stringify(normMim(ST.mim)) === ST.mimInit ? ((o && ST.rd[o.slug] || {}).masteryImgs || {}) : normMim(ST.mim); }
  function curHave() {
    var h;
    if ($('#cdk-n')) { h = $$('[data-m]:checked').map(function (x) { return x.dataset.m; }); if ($('#cdk-d').value === 'Confirmed') h.push('Despair'); return h; }
    var c = ST.curC || {}; h = (c.masteries || []).slice(); if (c.despair === 'Confirmed') h.push('Despair'); return h;
  }
  /* One block per mastery the character has: its images, with a way to add more. */
  function mimHTML() {
    var have = curHave();
    if (!have.length) return '<p class="cdk-mute">Tick a mastery above to add images for it.</p>';
    return have.map(function (m) {
      return '<div class="cdk-row" style="display:block"><b>' + esc(m) + '</b><div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">' + (ST.mim[m] || []).map(function (u, j) {
        return '<span style="position:relative"><img class="cdk-th" style="width:56px;height:56px" src="' + esc(u) + '" alt="" title="' + esc(u) + '" onerror="this.style.outline=\'2px solid #ff8a8a\'"><button class="cdk-btn dn" style="position:absolute;top:-6px;right:-6px;padding:0 6px" data-a="miDel" data-m="' + esc(m) + '" data-j="' + j + '">\u00d7</button></span>';
      }).join('') + '</div>' + (can('images') ? '<input type="file" accept="image/*" data-mif="' + esc(m) + '">' : '<small class="cdk-mute">No image access</small>') + '</div>';
    }).join('');
  }
  function previewExtra(d) {
    var miss = missing(d);
    /* Each stat gets its own row: label on its own line, then the bar — fixes the label/bar overlap
       that happened when "Endurance / durability" wrapped onto the bar beneath it. */
    return '<div style="flex-basis:100%">' + STATS.map(function (k) {
      var b = d.bars && d.bars[k[0]] != null ? d.bars[k[0]] : tierPct(d.stats[k[0]]);
      return '<div style="margin-top:8px"><div style="font-size:11px;color:var(--muted,#9A917F);margin-bottom:3px">' + k[1] + '</div>' +
        '<span style="display:block;height:5px;background:var(--raise,#2A2520);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:' + b + '%;background:var(--accent,#C0694A)"></i></span></div>';
    }).join('') + '<div style="margin-top:10px;font-size:12px">' + (d.forceLive ? '<span class="cdk-mute">Counts as live (you chose that)</span>' : miss.length ? '<span class="cdk-flag">Still missing: ' + esc(miss.join(', ')) + '</span>' : '<span style="color:#8ef0a6">Complete: saves as live</span>') + '</div></div>';
  }
  /* Skills are only sent when changed, so later updates to unique-skills-data.js still show. */
  function skillsSent(o) { return JSON.stringify(normSk(ST.sk)) === ST.skInit ? ((o && ST.rd[o.slug] || {}).skills || []) : normSk(ST.sk); }
  function skillsHTML() {
    return ST.sk.map(function (s, i) {
      return '<div class="cdk-row" style="display:block"><div class="cdk-r2"><input data-sk="' + i + '" placeholder="Skill name" value="' + esc(s.name) + '"><button class="cdk-btn dn" style="flex:0 0 auto" data-a="skDel" data-i="' + i + '">Remove</button></div>' +
        '<div>' + Object.keys(MCOL).map(function (m) { return '<label class="cdk-sw" style="display:inline-flex;gap:5px;margin-right:10px"><input type="checkbox" data-skm="' + esc(m) + '" data-i="' + i + '"' + ((s.masteries || []).indexOf(m) >= 0 ? ' checked' : '') + '>' + esc(m) + '</label>'; }).join('') + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">' + (s.imgs || []).map(function (u, j) {
          return '<span style="position:relative"><img class="cdk-th" style="width:56px;height:56px" src="' + esc(u) + '" alt="" title="' + esc(u) + '" onerror="this.style.outline=\'2px solid #ff8a8a\'"><button class="cdk-btn dn" style="position:absolute;top:-6px;right:-6px;padding:0 6px" data-a="skImgDel" data-i="' + i + '" data-j="' + j + '">×</button></span>';
        }).join('') + '</div>' +
        (can('images') ? '<input type="file" accept="image/*" data-skf="' + i + '">' : '<small class="cdk-mute">No image access</small>') + '</div>';
    }).join('') + '<button class="cdk-btn" data-a="skAdd">+ Add skill</button>';
  }
  function collect(forPreview) {
    var o = ST.edit === 'new' ? null : find(ST.edit), typed = $('#cdk-img').value.trim();
    var d = {
      name: $('#cdk-n').value.trim() || 'Untitled', title: $('#cdk-t').value.trim(), generation: $('#cdk-g').value,
      gang: $('#cdk-gg').value.trim(), affiliation: $('#cdk-gg').value.trim(),
      img: forPreview ? typed : (typed !== (o ? (o.img || '') : '') ? typed : ((o && ST.rd[o.slug] || {}).img || '')), stats: {}, statNotes: {},
      masteries: $$('[data-m]:checked').map(function (x) { return x.dataset.m; }), despair: $('#cdk-d').value, path: $('#cdk-p').checked ? 'confirmed' : '',
      skills: skillsSent(o), arts: lines($('#cdk-ar').value), summary: $('#cdk-su').value.trim(),
      feats: featsSent(o), battles: battlesIn($('#cdk-ba').value), sections: {}, bars: {}, masteryImgs: mimSent(o), forceLive: $('#cdk-fl').checked
    };
    STATS.forEach(function (k) { d.stats[k[0]] = $('#cdk-t-' + k[0]).value; d.statNotes[k[0]] = $('#cdk-n-' + k[0]).value.trim(); });
    STATS.forEach(function (k) { if ($('#cdk-ba-' + k[0]).checked) d.bars[k[0]] = Number($('#cdk-bv-' + k[0]).value); });
    $$('[data-sec]').forEach(function (x) { if (!x.checked) d.sections[x.dataset.sec] = false; });
    return d;
  }
  function paintPreview() {
    var p = $('#cdk-prev'); if (!p || !$('#cdk-n')) return;
    var d = collect(true), lad = 'FEDCBAS', v = STATS.map(function (k) { var m = /^([FEDCBAS])([+-]?)$/.exec(d.stats[k[0]]); return m ? lad.indexOf(m[1]) + (m[2] === '+' ? .33 : m[2] === '-' ? -.33 : 0) : -1; }).filter(function (x) { return x >= 0; });
    var ov = v.length ? lad[Math.round(v.reduce(function (a, b) { return a + b; }) / v.length)] : '—';
    p.innerHTML = (d.img ? '<img class="cdk-th" src="' + esc(d.img) + '" alt="" onerror="this.remove()">' : '<span class="cdk-th"></span>') +
      '<div class="cdk-g"><b>' + esc(d.name) + '</b><small>' + esc(CL.label(d.generation)) + ' · ' + esc(d.gang || 'No affiliation') + '</small><small>' + (d.title ? esc(d.title) : '<span class="cdk-flag">No title yet</span>') + '</small></div><b class="cdk-h" style="color:var(--accent,#C0694A);font-size:2rem">' + ov + '</b>' + previewExtra(d);
  }

  function approvalsView() {
    var pend = ST.changes.filter(function (x) { return x.state === 'pending'; });
    return pend.length ? pend.map(function (x) {
      var c = find(x.slug), nm = (x.data && x.data.name) || (c && c.name) || x.slug;
      return '<div class="cdk-row"><div class="cdk-g"><b>' + esc(nm) + '</b><small>' + esc(x.kind) + ' · ' + esc(x.by_name) + ' · ' + new Date(x.created_at).toLocaleString() + '</small></div>' +
        (ST.owner ? '<button class="cdk-btn pri" data-a="approve" data-id="' + x.id + '">Approve</button><button class="cdk-btn dn" data-a="reject" data-id="' + x.id + '">Reject</button>' : '<small class="cdk-mute">awaiting owner</small>') + '</div>';
    }).join('') : '<p class="cdk-mute">No changes waiting.</p>';
  }
  function logView() {
    var h = '<label class="cdk-l" style="margin-top:0">' + (ST.owner ? 'Changes by granted admins' : 'Your changes') + '</label>' + (ST.changes.map(function (x) {
      return '<div class="cdk-row"><div class="cdk-g">' + esc(x.kind) + ': ' + esc((x.data && x.data.name) || x.slug) + '<small>' + esc(x.by_name) + ' · ' + new Date(x.created_at).toLocaleString() + '</small></div><span class="cdk-bd ' + (x.state === 'approved' ? 'live' : x.state === 'rejected' ? 'archived' : 'pend') + '">' + x.state + '</span></div>';
    }).join('') || '<p class="cdk-mute">Nothing yet.</p>');
    if (ST.owner) h += '<label class="cdk-l">Every saved change (undo restores the version before it)</label>' + (ST.versions.map(function (v) {
      var c = find(v.slug);
      return '<div class="cdk-row"><div class="cdk-g">' + esc(v.kind) + ': ' + esc(c ? c.name : v.slug) + '<small>' + esc(v.by_name) + ' · ' + new Date(v.at).toLocaleString() + '</small></div><button class="cdk-btn" data-a="undo" data-id="' + v.id + '">Undo</button></div>';
    }).join('') || '<p class="cdk-mute">Nothing yet.</p>');
    return h;
  }
  function scanView() {
    var s = ST.scan, unl = s.secs.filter(function (x) { return !x.label; }).length;
    var todo = ST.list.filter(function (c) { return c._status !== 'archived' && !complete(c); });
    var notAdded = ST.list.filter(function (c) { return c.generation === 'Not in character data'; });
    return '<p>' + (s.secs.length ? s.secs.length + ' page sections found, <span class="cdk-flag">' + unl + ' unlabelled</span>. ' : (s.groups || 0) + ' generation groups on this page. ') + s.ph + ' placeholders and ' + s.noImg + ' empty portraits showing. Labelled sections get switches in the editor.</p>' +
      '<p><button class="cdk-btn pri" data-a="rescan">Scan page now</button></p>' +
      s.secs.map(function (x) { return '<div class="cdk-row"><span class="cdk-g">' + (x.label ? esc(x.label) : '<span class="cdk-flag">Unlabelled section</span>') + '</span><small class="cdk-mute">' + esc(x.id || '') + '</small></div>'; }).join('') +
      '<label class="cdk-l">Incomplete characters (' + todo.length + ')</label>' + (todo.slice(0, 30).map(function (c) { return '<div class="cdk-row"><span class="cdk-g">' + esc(c.name) + '<small>' + esc(c.generation) + '</small></span>' + (can('edit') ? '<button class="cdk-btn" data-a="edit" data-s="' + esc(c.slug) + '">Edit</button>' : '') + '</div>'; }).join('') || '<p class="cdk-mute">None.</p>') +
      '<label class="cdk-l">Roster entries not in the character data yet (' + notAdded.length + ')</label>' + (notAdded.map(function (c) { return '<div class="cdk-row"><span class="cdk-g">' + esc(c.name) + '</span>' + (can('edit') ? '<button class="cdk-btn" data-a="edit" data-s="' + esc(c.slug) + '">Fill in</button>' : '') + '</div>'; }).join('') || '<p class="cdk-mute">None.</p>');
  }

  var MNAMES = ['Strength', 'Speed', 'Technique', 'Endurance', 'Conviction/Overcome', 'Despair'];
  function sectionsView() {
    var gl = CL.groupList(ST.list);
    return '<p class="cdk-mute">Sections are the headings characters are listed under on the stats page. Set a character\u2019s section with the dropdown next to it in the Characters tab, in its editor, or select several and use Move.</p>' +
      '<div class="cdk-r2"><input id="cdk-newsec" placeholder="New section name"><button class="cdk-btn pri" style="flex:0 0 auto" data-a="secAdd">Create section</button></div>' +
      gl.map(function (g) {
        return '<div class="cdk-row"><div class="cdk-g"><input data-sl="' + esc(g.key) + '" value="' + esc(g.label) + '"><small>' + g.count + ' character' + (g.count === 1 ? '' : 's') + (g.builtin ? ' · built in' : '') + '</small></div>' +
          '<div class="cdk-a"><button class="cdk-btn" data-a="secUp" data-k="' + esc(g.key) + '">↑</button><button class="cdk-btn" data-a="secDn" data-k="' + esc(g.key) + '">↓</button><button class="cdk-btn" data-a="secSave" data-k="' + esc(g.key) + '">Rename</button>' +
          (!g.count && !g.builtin ? '<button class="cdk-btn dn" data-a="secDel" data-k="' + esc(g.key) + '">Delete</button>' : '') + '</div></div>';
      }).join('');
  }
  function adminsView() {
    if (!ST.adminsLoaded) return '<p class="cdk-mute">Loading…</p>';
    return '<p class="cdk-mute">Grant trusted people the ability to work on characters. Whatever they can do here, their changes still land in your Approvals tab first — unless you switch on Auto-approve for them.</p>' +
      '<div class="cdk-r2"><input id="cdk-newadmin" placeholder="Their email"><button class="cdk-btn pri" style="flex:0 0 auto" data-a="admAdd">Add</button></div>' +
      '<p class="cdk-mute" id="cdk-admMsg" style="min-height:1.2em"></p>' +
      (ST.admins.length ? ST.admins.map(function (a) {
        return '<div class="cdk-row" style="display:block"><b>' + esc(a.email || a.user_id) + '</b>' +
          '<div style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px">' + ACTIONS.map(function (ac) {
            return '<label class="cdk-sw" style="display:inline-flex;gap:5px;padding:0"><input type="checkbox" data-admperm="' + esc(a.user_id) + '" data-act="' + ac[0] + '"' + ((a.actions || []).indexOf(ac[0]) >= 0 ? ' checked' : '') + '>' + ac[1] + '</label>';
          }).join('') + '</div>' +
          '<label class="cdk-sw" style="padding-top:8px"><span>Auto-approve their changes</span><input type="checkbox" data-admauto="' + esc(a.user_id) + '"' + (a.auto_approve ? ' checked' : '') + '></label>' +
          '<p><button class="cdk-btn dn" data-a="admRemove" data-id="' + esc(a.user_id) + '">Remove all access</button></p></div>';
      }).join('') : '<p class="cdk-mute">No sub-admins yet.</p>');
  }
  async function loadAdmins() {
    ST.adminsLoaded = false; render();
    var r = await SB.rpc('lcs_list_admins', { p_section: 'characters' });
    if (r.error) { toast('Error: ' + r.error.message); ST.admins = []; } else { ST.admins = r.data || []; }
    ST.adminsLoaded = true; render();
  }
  /* ---------- render and actions ---------- */
  function render() {
    if (!ST.root) return;
    var n = ST.changes.filter(function (x) { return x.state === 'pending'; }).length;
    var tabs = [['chars', 'Characters']].concat(ST.owner ? [['sect', 'Sections']] : []).concat([['appr', 'Approvals' + (n ? ' (' + n + ')' : '')], ['log', 'Log'], ['scan', 'Scan']]).concat(ST.owner ? [['admins', 'Admins']] : []);
    var body = ST.edit ? editorView() : ST.tab === 'chars' ? listView() : ST.tab === 'sect' ? sectionsView() : ST.tab === 'appr' ? approvalsView() : ST.tab === 'log' ? logView() : ST.tab === 'admins' ? adminsView() : scanView();
    ST.root.innerHTML = '<nav class="cdk-tabs">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === ST.tab && !ST.edit ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</nav><div class="cdk-body">' + body + '</div>';
    if (ST.edit) { paintPreview(); return; }
    if (ST.tab === 'chars') {
      $('#cdk-list').innerHTML = rowsHTML();
      $('#cdk-q').oninput = function (e) { ST.q = e.target.value; $('#cdk-list').innerHTML = rowsHTML(); };
      $('#cdk-gf').onchange = function (e) { ST.gf = e.target.value; $('#cdk-list').innerHTML = rowsHTML(); };
      $('#cdk-sf').onchange = function (e) { ST.sf = e.target.value; $('#cdk-list').innerHTML = rowsHTML(); };
      if (ST.owner) wireDrag();
    }
  }

  async function save() {
    var o = ST.edit === 'new' ? null : find(ST.edit), d = collect(), full = collect(true);
    var slug = o ? o.slug : slugify(d.name) || 'character';
    if (!o) { var base = slug, i = 2; while (find(slug)) slug = base + '-' + i++; }
    if (!o || o._new) d.isNew = true;
    var status = o && o._status === 'archived' ? 'archived' : (complete(full) ? 'live' : 'incomplete');
    var res = await submit(slug, o ? 'edit' : 'add', d, status); if (!res) return;
    var note = $('#cdk-nt').value; if (note || ST.notes[slug]) await SB.from('lcs_character_notes').upsert({ slug: slug, note: note, updated_at: new Date().toISOString() });
    toast(res === 'pending' ? 'Sent to the owner for approval' : 'Saved and live');
    ST.edit = null; await refresh();
  }
  async function toggle(slug) {
    var c = find(slug), arch = c._status === 'archived';
    var res = await submit(slug, arch ? 'restore' : 'archive', {}, arch ? (complete(c) ? 'live' : 'incomplete') : 'archived'); if (!res) return;
    toast(res === 'pending' ? 'Sent to the owner for approval' : (arch ? 'Restored' : 'Archived')); await refresh();
  }
  async function bulk(kind) {
    var ids = ST.pick.filter(function (s) { var c = find(s); return c && ((kind === 'archive') === (c._status !== 'archived')); });
    if (!ids.length) { toast('Nothing to ' + kind); return; }
    ST.pick = [];
    for (var i = 0; i < ids.length; i++) { var c = find(ids[i]); await submit(ids[i], kind, {}, kind === 'archive' ? 'archived' : (complete(c) ? 'live' : 'incomplete')); }
    toast(ids.length + (ST.owner ? ' done' : ' sent for approval')); await refresh();
  }
  /* Moving up/down: grouped by section only (not section + gang), matching drag-and-drop below,
     and skips the full refetch so the move feels instant. Only re-fetches if the save fails. */
  async function move(slug, d) {
    var l = ST.list, i = l.indexOf(find(slug)), c = l[i];
    function g(x) { return x.generation; }
    var j; for (j = i + d; j >= 0 && j < l.length; j += d) { if (g(l[j]) === g(c)) break; }
    if (j < 0 || j >= l.length || g(l[j]) !== g(c)) return;
    var t = l[j]; l[j] = c; l[i] = t;
    render();
    var r = await SB.rpc('lcs_char_reorder', { p_order: l.map(function (x) { return x.slug; }) });
    if (r.error) { toast('Error: ' + r.error.message); await refresh(); }
  }
  async function dropOn(src, tgt, after) {
    var l = ST.list, a = find(src), b = find(tgt);
    if (!a || !b || a === b) return;
    if (a.generation !== b.generation) { toast('Drag within the same section. Use the section dropdown to move it.'); return; }
    l.splice(l.indexOf(a), 1); l.splice(l.indexOf(b) + (after ? 1 : 0), 0, a);
    render();
    var r = await SB.rpc('lcs_char_reorder', { p_order: l.map(function (x) { return x.slug; }) });
    if (r.error) { toast('Error: ' + r.error.message); await refresh(); }
  }
  function wireDrag() {
    var list = $('#cdk-list'); if (!list) return;
    function rowOf(e) { return e.target && e.target.closest ? e.target.closest('.cdk-row[data-slug]') : null; }
    function clear() { $$('.cdk-over,.cdk-drag', list).forEach(function (x) { x.classList.remove('cdk-over', 'cdk-drag'); }); }
    list.addEventListener('dragstart', function (e) { var r = rowOf(e); if (!r) return; ST.drag = r.dataset.slug; r.classList.add('cdk-drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', ST.drag); } catch (x) {} });
    list.addEventListener('dragover', function (e) {
      var r = rowOf(e); if (!r || !ST.drag) return; var t = find(r.dataset.slug), s = find(ST.drag);
      if (t && s && t !== s && t.generation === s.generation) { e.preventDefault(); $$('.cdk-over', list).forEach(function (x) { x.classList.remove('cdk-over'); }); r.classList.add('cdk-over'); }
    });
    list.addEventListener('drop', function (e) {
      var r = rowOf(e); if (!r || !ST.drag) return; e.preventDefault();
      var box = r.getBoundingClientRect(), src = ST.drag; clear(); ST.drag = null; dropOn(src, r.dataset.slug, e.clientY > box.top + box.height / 2);
    });
    list.addEventListener('dragend', function () { clear(); ST.drag = null; });
  }
  /* Quick single-character move, used by the per-row section dropdown. */
  async function quickMove(slug, key) {
    var c = find(slug); if (!c || key === c.generation) return;
    var data = Object.assign({}, ST.rd[c.slug] || {}, { generation: key });
    var res = await submit(c.slug, 'edit', data, c._status === 'archived' ? 'archived' : (complete(c) ? 'live' : 'incomplete'));
    if (res) { toast(res === 'pending' ? 'Sent for approval' : 'Moved'); await refresh(); }
  }
  async function miUpload(m, file) {
    var u = await uploadTo('mastery/' + upSlug(), file); if (!u) return;
    (ST.mim[m] = ST.mim[m] || []).push(u); $('#cdk-mim').innerHTML = mimHTML(); toast('Image added. Save to apply it.');
  }
  async function uploadTo(folder, file) {
    var path = folder + '/' + Date.now() + '-' + file.name.replace(/[^a-z0-9.]+/gi, '-');
    var r = await SB.storage.from(BUCKET).upload(path, file, { contentType: file.type });
    if (r.error) { toast('Upload failed: ' + r.error.message); return null; }
    return SB.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  function upSlug() { return ST.edit === 'new' ? (slugify($('#cdk-n').value) || 'new') : ST.edit; }
  async function upload(file) {
    var u = await uploadTo(upSlug(), file); if (!u) return;
    $('#cdk-img').value = u; paintPreview(); toast('Image uploaded. Save to apply it.');
  }
  async function skUpload(i, file) {
    var u = await uploadTo('skills/' + upSlug(), file); if (!u) return;
    ST.sk[i].imgs = (ST.sk[i].imgs || []).concat(u); $('#cdk-skl').innerHTML = skillsHTML(); toast('Image added. Save to apply it.');
  }
  async function featUpload(i, file) {
    var u = await uploadTo('feats/' + upSlug(), file); if (!u) return;
    ST.ft[i].img = u; $('#cdk-feats').innerHTML = featsHTML(); toast('Image added. Save to apply it.');
  }
  async function writeGroups(list) {
    var r = await SB.from('lcs_character_groups').upsert(list.map(function (g, i) { return { key: g.key, label: g.label, pos: (i + 1) * 10 }; }));
    if (r.error) { toast('Error: ' + r.error.message); return false; }
    return true;
  }
  async function bulkMove() {
    var key = $('#cdk-mv').value; if (!key) { toast('Choose a section first'); return; }
    var ids = ST.pick.filter(function (s) { return find(s); }); if (!ids.length) { toast('Select characters first'); return; }
    ST.pick = [];
    for (var i = 0; i < ids.length; i++) {
      var c = find(ids[i]), data = Object.assign({}, ST.rd[c.slug] || {}, { generation: key });
      await submit(c.slug, 'edit', data, c._status === 'archived' ? 'archived' : (complete(c) ? 'live' : 'incomplete'));
    }
    toast(ids.length + (ST.owner ? ' moved' : ' sent for approval')); await refresh();
  }
  function csv() {
    var ids = ST.pick.length ? ST.pick : ST.list.filter(function (c) { return c._status !== 'archived'; }).map(function (c) { return c.slug; });
    var rows = [['Name', 'Generation', 'Gang', 'Status', 'Attack potency', 'Speed', 'Endurance', 'Technique']].concat(ids.map(find).filter(Boolean).map(function (c) { var s = c.stats || {}; return [c.name, CL.label(c.generation), c.gang || c.affiliation || '', state(c), s.ap, s.speed, s.end, s.tech]; }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(function (r) { return r.map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(','); }).join('\n')], { type: 'text/csv' })); a.download = 'characters.csv'; a.click();
  }

  async function act(a, el) {
    var s = el.dataset.s, id = +el.dataset.id;
    if (a === 'add') { ST.edit = 'new'; openSkills(null); openFeats(null); return render(); }
    if (a === 'edit') { ST.edit = s; openSkills(find(s)); openFeats(find(s)); return render(); }
    if (a === 'cancel') { ST.edit = null; return render(); }
    if (a === 'save') return save();
    if (a === 'tog') return toggle(s);
    if (a === 'up') return move(s, -1);
    if (a === 'dn') return move(s, 1);
    if (a === 'bArc') return bulk('archive');
    if (a === 'bRes') return bulk('restore');
    if (a === 'rescan') { doScan(); return render(); }
    if (a === 'csv') return csv();
    if (a === 'pdf') return window.print();
    if (a === 'bMove') return bulkMove();
    if (a === 'miDel') { ST.mim[el.dataset.m].splice(+el.dataset.j, 1); $('#cdk-mim').innerHTML = mimHTML(); return; }
    if (a === 'skAdd') { ST.sk.push({ name: '', imgs: [], masteries: [] }); $('#cdk-skl').innerHTML = skillsHTML(); return; }
    if (a === 'skDel') { ST.sk.splice(+el.dataset.i, 1); $('#cdk-skl').innerHTML = skillsHTML(); return; }
    if (a === 'skImgDel') { ST.sk[+el.dataset.i].imgs.splice(+el.dataset.j, 1); $('#cdk-skl').innerHTML = skillsHTML(); return; }
    if (a === 'ftAdd') { ST.ft.push({ title: '', desc: '', source: '' }); $('#cdk-feats').innerHTML = featsHTML(); return; }
    if (a === 'ftDel') { ST.ft.splice(+el.dataset.i, 1); $('#cdk-feats').innerHTML = featsHTML(); return; }
    if (a === 'ftImgDel') { delete ST.ft[+el.dataset.i].img; $('#cdk-feats').innerHTML = featsHTML(); return; }
    if (a === 'secAdd') {
      var nm = ($('#cdk-newsec').value || '').trim(); if (!nm) return toast('Type a name first');
      var gl = CL.groupList(ST.list); if (gl.some(function (g) { return g.key === nm || g.label === nm; })) return toast('That section already exists');
      gl.push({ key: nm, label: nm }); if (await writeGroups(gl)) { toast('Section created'); await refresh(); } return;
    }
    if (a === 'secSave') {
      var lab = ($('[data-sl="' + el.dataset.k + '"]').value || '').trim(); if (!lab) return toast('A section needs a name');
      var l2 = CL.groupList(ST.list); l2.forEach(function (g) { if (g.key === el.dataset.k) g.label = lab; });
      if (await writeGroups(l2)) { toast('Renamed'); await refresh(); } return;
    }
    if (a === 'secUp' || a === 'secDn') {
      var l3 = CL.groupList(ST.list), ix = -1; l3.forEach(function (g, n) { if (g.key === el.dataset.k) ix = n; });
      var jx = ix + (a === 'secUp' ? -1 : 1); if (ix < 0 || jx < 0 || jx >= l3.length) return;
      var tmp = l3[ix]; l3[ix] = l3[jx]; l3[jx] = tmp;
      if (await writeGroups(l3)) await refresh(); return;
    }
    if (a === 'secDel') {
      var key = el.dataset.k;
      if (ST.list.some(function (c) { return c.generation === key; })) return toast('Move its characters out first, including archived ones');
      if (!confirm('Delete this empty section?')) return;
      var dr = await SB.from('lcs_character_groups').delete().eq('key', key);
      if (dr.error) return toast('Error: ' + dr.error.message); toast('Section deleted'); return refresh();
    }
    if (a === 'approve' || a === 'reject') {
      var r = await SB.rpc('lcs_char_decide', { p_id: id, p_ok: a === 'approve' });
      if (r.error) return toast('Error: ' + r.error.message);
      toast(a === 'approve' ? 'Approved and live' : 'Rejected'); return refresh();
    }
    if (a === 'undo') {
      if (!confirm('Undo this change? The character goes back to how it was before.')) return;
      var u = await SB.rpc('lcs_char_undo', { p_version: id });
      if (u.error) return toast('Error: ' + u.error.message);
      toast('Undone'); ST.edit = null; return refresh();
    }
    if (a === 'admAdd') {
      var email = ($('#cdk-newadmin').value || '').trim(), msg = $('#cdk-admMsg');
      if (!email) { msg.textContent = 'Enter an email.'; return; }
      var ra = await SB.rpc('lcs_grant_perm', { p_email: email, p_section: 'characters', p_action: 'edit', p_grant: true });
      if (ra.error) { msg.textContent = 'Error: ' + ra.error.message; return; }
      msg.textContent = ''; $('#cdk-newadmin').value = ''; return loadAdmins();
    }
    if (a === 'admRemove') {
      if (!confirm('Remove all dock access for this person?')) return;
      var rr = await SB.rpc('lcs_revoke_all', { p_user_id: el.dataset.id, p_section: 'characters' });
      if (rr.error) return toast('Error: ' + rr.error.message);
      toast('Access removed'); return loadAdmins();
    }
  }

  /* ---------- mount ---------- */
  function mount() {
    styles();
    var host = document.getElementById('adp-characters');
    if (host) { ST.root = host; return; }
    var gear = document.createElement('button'); gear.className = 'cdk-gear'; gear.type = 'button'; gear.setAttribute('aria-label', 'Open character dock'); gear.textContent = '\u2699';
    var panel = document.createElement('aside'); panel.className = 'cdk-panel'; panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = '<div class="cdk-head"><b>Characters</b><button class="cdk-btn" data-close type="button">Close</button></div><div class="cdk-root"></div>';
    document.body.appendChild(gear); document.body.appendChild(panel);
    ST.root = $('.cdk-root', panel);
    function open(on) { panel.classList.toggle('open', on); gear.classList.toggle('open', on); panel.setAttribute('aria-hidden', String(!on)); if (on) refresh(); }
    gear.onclick = function () { open(!panel.classList.contains('open')); };
    $('[data-close]', panel).onclick = function () { open(false); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });
    window.CharacterDock = { open: function () { open(true); }, refresh: refresh };
  }
  function wire() {
    ST.root.addEventListener('click', function (e) {
      var t = e.target.closest('[data-t]'); if (t) { ST.tab = t.dataset.t; ST.edit = null; if (t.dataset.t === 'admins') return loadAdmins(); return render(); }
      var b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b);
    });
    ST.root.addEventListener('change', async function (e) {
      var t = e.target;
      if (t.dataset.pk) ST.pick = t.checked ? ST.pick.concat(t.dataset.pk) : ST.pick.filter(function (x) { return x !== t.dataset.pk; });
      if (t.dataset.rowmv) return quickMove(t.dataset.rowmv, t.value);
      if (t.id === 'cdk-file' && t.files[0]) upload(t.files[0]);
      if (t.dataset.skm !== undefined) { var sk = ST.sk[+t.dataset.i], mk = t.dataset.skm; sk.masteries = (sk.masteries || []).filter(function (x) { return x !== mk; }); if (t.checked) sk.masteries.push(mk); }
      if (t.dataset.skf !== undefined && t.files[0]) skUpload(+t.dataset.skf, t.files[0]);
      if (t.dataset.ftf !== undefined && t.files[0]) featUpload(+t.dataset.ftf, t.files[0]);
      if (t.dataset.mif !== undefined && t.files[0]) miUpload(t.dataset.mif, t.files[0]);
      if (t.dataset.m !== undefined || t.id === 'cdk-d') { var mm = $('#cdk-mim'); if (mm) mm.innerHTML = mimHTML(); }
      if (t.id && t.id.indexOf('cdk-t-') === 0) { var kt = t.id.slice(6), bx = $('#cdk-ba-' + kt); if (bx && !bx.checked) { var pv = tierPct(t.value); $('#cdk-bv-' + kt).value = pv; $('#cdk-bo-' + kt).textContent = pv + '%'; } }
      if (t.id && t.id.indexOf('cdk-ba-') === 0) { var kb = t.id.slice(7); $('#cdk-bv-' + kb).disabled = !t.checked; if (!t.checked) { var pb = tierPct($('#cdk-t-' + kb).value); $('#cdk-bv-' + kb).value = pb; $('#cdk-bo-' + kb).textContent = pb + '%'; } }
      if (t.dataset.admperm !== undefined) {
        var rp = await SB.rpc('lcs_grant_perm', { p_user_id: t.dataset.admperm, p_section: 'characters', p_action: t.dataset.act, p_grant: t.checked });
        if (rp.error) { toast('Error: ' + rp.error.message); t.checked = !t.checked; } return;
      }
      if (t.dataset.admauto !== undefined) {
        var raa = await SB.rpc('lcs_set_auto_approve', { p_user_id: t.dataset.admauto, p_section: 'characters', p_auto: t.checked });
        if (raa.error) { toast('Error: ' + raa.error.message); t.checked = !t.checked; } return;
      }
      if (ST.edit) paintPreview();
    });
    ST.root.addEventListener('input', function (e) {
      if (e.target.id && e.target.id.indexOf('cdk-bv-') === 0) $('#cdk-bo-' + e.target.id.slice(7)).textContent = e.target.value + '%';
      if (e.target.dataset.sk !== undefined && ST.sk[+e.target.dataset.sk]) { ST.sk[+e.target.dataset.sk].name = e.target.value; return; }
      if (e.target.dataset.ftt !== undefined && ST.ft[+e.target.dataset.ftt]) { ST.ft[+e.target.dataset.ftt].title = e.target.value; return; }
      if (e.target.dataset.ftd !== undefined && ST.ft[+e.target.dataset.ftd]) { ST.ft[+e.target.dataset.ftd].desc = e.target.value; return; }
      if (e.target.dataset.fts !== undefined && ST.ft[+e.target.dataset.fts]) { ST.ft[+e.target.dataset.fts].source = e.target.value; return; }
      if (ST.edit && e.target.id && e.target.id.indexOf('cdk-') === 0) paintPreview(); });
  }

  (async function init() {
    await (window.authReady || Promise.resolve());
    if (!window.currentUser) return;                           /* logged out: no requests at all */
    var chk = await Promise.all([SB.rpc('lcs_is_admin'), SB.rpc('lcs_my_perms')]);
    ST.owner = !!chk[0].data;
    (chk[1].data || []).forEach(function (x) { if (x.section === 'characters') ST.can[x.action] = true; });
    if (!ST.owner && !Object.keys(ST.can).length) return;      /* not staff: no gear, nothing rendered */
    mount(); wire(); await refresh();
  })();
})();
