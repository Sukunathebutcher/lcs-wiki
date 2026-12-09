/* characters-live.js: merges what the dock saved over the static roster, for both pages and the dock.
   Load right AFTER characters-data.js (and unique-skills-data.js) and BEFORE any page script.
   Saved rows: { slug, data (jsonb), status: live | incomplete | archived, pos (order) }.
   Sections ("groups") are the headings characters are listed under. A character's generation field holds its section key.
   setGroups([{ key, label, pos }]) names and orders the sections; setMasteryImages([{ mastery, img }]) sets the mastery icons. */
(function () {
  var base = [];
  try { base = JSON.parse(JSON.stringify(window.CHARACTERS || [])); } catch (e) {}
  var srank = {}, sn = 0;
  base.forEach(function (c) { if (!(c.generation in srank)) srank[c.generation] = (++sn) * 10; });   /* the built-in section order */
  var G = {}, MI = {};
  function gpos(k) { var g = G[k]; if (g && g.pos != null) return g.pos; return k in srank ? srank[k] : 1e6; }

  window.CharacterLive = {
    base: base,   /* a pristine copy of the static roster (the dock builds its own list from this) */
    setGroups: function (rows) { G = {}; (rows || []).forEach(function (r) { if (r && r.key != null) G[r.key] = { label: r.label, pos: r.pos }; }); },
    setMasteryImages: function (rows) { MI = {}; (rows || []).forEach(function (r) { if (r && r.mastery && r.img) MI[r.mastery] = r.img; }); },
    label: function (k) { return (G[k] && G[k].label) || k; },
    masteryImg: function (n) { return MI[n] || ''; },

    /* Stat bar fill set by hand in the dock (0 to 100), or null to follow the tier letter. */
    barPct: function (c, k) {
      var v = c && c.bars ? c.bars[k] : null;
      if (v == null || v === '') return null;
      v = Number(v);
      return isNaN(v) ? null : Math.max(0, Math.min(100, v));
    },
    /* Images of a character using each mastery it has: [{ name, imgs }]. Masteries without images are left out. */
    masteryShots: function (c) {
      var have = (c.masteries || []).slice(), mi = c.masteryImgs || {};
      if (c.despair === 'Confirmed') have.push('Despair');
      return have.map(function (m) { return { name: m, imgs: (mi[m] || []).filter(Boolean) }; }).filter(function (x) { return x.imgs.length; });
    },

    /* Every section in display order: [{ key, label, pos, count, builtin }]. Empty custom sections are included. */
    groupList: function (roster) {
      var seen = {}, out = [], extra = 0;
      function add(k) {
        if (k == null || seen[k]) return; seen[k] = 1;
        var p = gpos(k);
        out.push({ key: k, label: window.CharacterLive.label(k), pos: p >= 1e6 ? p + extra++ : p, count: 0, builtin: k in srank });
      }
      (roster || []).forEach(function (c) { add(c.generation); });
      Object.keys(G).forEach(add);
      (roster || []).forEach(function (c) { if (c._status === 'archived') return; out.forEach(function (g) { if (g.key === c.generation) g.count++; }); });
      return out.sort(function (a, b) { return a.pos - b.pos; });
    },

    /* Unique skill cards for one character: [{ name, imgs: [...], masteries: [...] }].
       Skills saved through the dock win; otherwise the entries in unique-skills-data.js; otherwise the roster's plain names.
       Images and masteries are looked up by skill name in unique-skills-data.js when a skill has none of its own. */
    skillCards: function (c) {
      var file = (window.UNIQUE_SKILLS || {})[c.slug] || [], by = {};
      file.forEach(function (s) { by[String(s.name).toLowerCase()] = s; });
      var list = c._skillsSaved ? (c.skills || []) : (file.length ? file : (c.skills || []));
      return list.map(function (s) {
        var name = typeof s === 'string' ? s : s.name, f = by[String(name || '').toLowerCase()] || {};
        var imgs = [].concat((s && s.imgs) || [], (s && s.img) ? [s.img] : []).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
        if (!imgs.length) imgs = (f.imgs || []).slice();
        return { name: name, imgs: imgs, masteries: (s && s.masteries && s.masteries.length) ? s.masteries : (f.masteries || []) };
      }).filter(function (x) { return x.name; });
    },

    /* Edits the roster array in place: saved data merged in, archived characters removed (unless keepArchived),
       dock-only characters appended, everything ordered by section, then saved position. */
    apply: function (roster, rows, opts) {
      var keep = !!(opts && opts.keepArchived), by = {}, inRoster = {}, extra = {}, ne = 0;
      (rows || []).forEach(function (r) { by[r.slug] = r; });
      roster.forEach(function (c) { inRoster[c.slug] = 1; });

      (rows || []).forEach(function (r) {
        var d = r.data || {};
        if (!inRoster[r.slug] && d.isNew) roster.push(Object.assign({ slug: r.slug, stats: {}, masteries: [], skills: [], arts: [], feats: [], _new: true }, d));
      });

      roster.forEach(function (c, i) {
        var r = by[c.slug];
        c._status = r ? r.status : 'live';
        c._pos = r && r.pos != null ? r.pos : (c._new ? 1e9 : (i + 1) * 10);
        if (!r) return;
        var d = r.data || {};
        Object.keys(d).forEach(function (k) {
          var v = d[k];
          if (k === 'stats' || v == null || v === '' || (Array.isArray(v) && !v.length)) return;   /* empty saved values never blank the roster */
          c[k] = v;
          if (k === 'skills') c._skillsSaved = true;
        });
        c.stats = Object.assign({}, c.stats, d.stats || {});
      });

      if (!keep) for (var i = roster.length - 1; i >= 0; i--) if (roster[i]._status === 'archived') roster.splice(i, 1);
      function gr(c) { var p = gpos(c.generation); if (p >= 1e6) { if (!(c.generation in extra)) extra[c.generation] = ne++; p += extra[c.generation]; } return p; }
      roster.sort(function (a, b) { return gr(a) - gr(b) || a._pos - b._pos; });
      return roster;
    }
  };
})();
