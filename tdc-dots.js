/* tdc-dots.js — "Against every player": one dot per Division I player on one stat, with this player lit up (Jan 2027).
 * Tap or hover a dot to see who it is; the arrows step to the next player up or down.
 *
 *   var c = TDCDots.mount(host, { me: {id, name, team}, roster: [players rows], conf: function(team){…} });
 *   c.season('2027' | 'proj' | '2026' …)   the page's season picker calls this; that season's players load when the chart is near the screen
 *
 * Who counts: 10+ minutes a game and 40% of his team's games (10 games in a finished season), the floors the Stats page uses.
 * A shooting % also needs the attempts Social Studio asks for (3 shots, 1.5 threes or 1.5 free throws a game).
 *
 * The chart is a count made of dots: every column covers the same slice of the stat (a whole number of tenths, because the
 * lines are rounded to tenths, or some columns would hold twice the values of their neighbours). Height is how many players
 * are there; left to right is always lowest to highest, inside a column too.
 */
(function () {
  'use strict';
  if (window.TDCDots) return;

  var STATS = [
    { k: 'ppg', l: 'Points', u: 'points a game' }, { k: 'rpg', l: 'Rebounds', u: 'rebounds a game' }, { k: 'apg', l: 'Assists', u: 'assists a game' },
    { k: 'stl', l: 'Steals', u: 'steals a game' }, { k: 'blk', l: 'Blocks', u: 'blocks a game' },
    { k: 'fg_pct', l: 'FG%', u: 'field goal %', pct: 1, need: 'fga', min: 3, what: 'shots' },
    { k: 'tp_pct', l: '3P%', u: 'three-point %', pct: 1, need: 'tpa', min: 1.5, what: 'threes' },
    { k: 'ft_pct', l: 'FT%', u: 'free throw %', pct: 1, need: 'fta', min: 1.5, what: 'free throws' },
    { k: 'ts', l: 'TS%', u: 'true shooting %', pct: 1, need: 'fga', min: 3, what: 'shots' },
    { k: 'tovs', l: 'Turnovers', u: 'turnovers a game', inv: 1 }, { k: 'mpg', l: 'Minutes', u: 'minutes a game' }
  ];
  var GROUP = { G: 'Guards', W: 'Wings', B: 'Bigs' }, MIN_MPG = 10, SAVE = 'tdcDots';
  var TOP = 46, FOOT = 46, SIDE = 9;   // room over the dots for the two names, under them for the scale, and at the sides for a whole dot

  function num(v) { if (v == null || v === '') return null; v = +v; return isFinite(v) ? v : null; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function nk(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''); }
  function ord(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n.toLocaleString('en-US') + (s[(v - 20) % 10] || s[v] || s[0]); }
  function show(v, st) { return v == null ? '—' : v.toFixed(1) + (st.pct ? '%' : ''); }
  function through() {   // "Dec 31": the last day the real lines count
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec((window.TDCReal && TDCReal.through && TDCReal.through()) || ''); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[2] - 1] + ' ' + +m[3] : '';
  }
  function seasonName(s) { return s === '2027' ? '2026-27 ' + (through() ? 'through ' + through() : 'so far') : s === 'proj' ? '2026-27 projected' : (+s - 1) + '-' + String(s).slice(2); }
  function still() {   // the site's own Motion switch wins (tdc-motion.js), else the device setting
    var a = document.documentElement.getAttribute('data-motion'); if (a) return a !== 'on';
    try { var k = localStorage.getItem('tdc_motion'); if (k) return k !== 'on'; } catch (e) {}
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ---------- colour: the team's own, moved only as far from the panel as text needs (4.5:1) ---------- */
  function rgb(c) { var m = /^#?([0-9a-f]{6})$/i.exec(c || ''); if (m) { var n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } m = /rgba?\(([^)]+)\)/.exec(c || ''); return m ? m[1].split(',').slice(0, 3).map(Number) : null; }
  function lum(c) { var v = c.map(function (x) { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }
  function ratio(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  function ink(hex, panel, text) {
    var c = rgb(hex), to = lum(panel) > .4 ? 0 : 255; if (!c) return text;
    for (var t = 0; t < 1; t += .05) { var m = c.map(function (v) { return Math.round(v + (to - v) * t); }); if (ratio(m, panel) >= 4.5) return m; }
    return text;
  }

  /* ---------- the players ---------- */
  var cache = {};
  function roster(list) {
    var id = {}, nm = {};
    (list || []).forEach(function (p) { if (p.espn_id != null && p.espn_id !== '') id[String(p.espn_id)] = p; nm[nk(p.name) + '|' + p.team] = p; });
    return function (i, n, t) { return (i && id[i]) || nm[nk(n) + '|' + t] || null; };
  }
  function row(id, name, team, pos, L, ok) {
    var v = {}; STATS.forEach(function (s) { var x = num(L[s.k]), n = s.need ? num(L[s.need]) : null; v[s.k] = x == null || (s.need && !(n >= s.min)) ? null : r1(x); });
    return { id: id ? String(id) : null, n: name, t: team, g: pos && window.tdcPosGroup ? tdcPosGroup(pos) : null, ok: ok && num(L.mpg) >= MIN_MPG, L: L, v: v };
  }
  function ts(L) { var d = 2 * ((num(L.fga) || 0) + .44 * (num(L.fta) || 0)); return d > 0 && num(L.ppg) != null ? 100 * L.ppg / d : null; }
  function load(season, list) {   // the promise is kept, so two calls share one download; a failed one is forgotten, so it can be tried again
    return cache[season] || (cache[season] = build(season, list).catch(function (e) { delete cache[season]; throw e; }));
  }
  async function build(season, list) {
    var find = roster(list), out = [];
    if (season === '2027') {
      await TDCReal.ready;
      TDCReal.d1().forEach(function (L) { var p = find(L.id, L.n, L.t) || {}; out.push(row(L.id || p.espn_id, L.n, L.t, p.position, L, L.gp >= .4 * L.team_g)); });
    } else if (season === 'proj') {
      await TDCProjGrade.ready; var seen = {};
      (list || []).forEach(function (p) {
        var k = p.espn_id || nk(p.name) + '|' + p.team, L = !seen[k] && TDCProjGrade.lineOf(p); if (!L) return; seen[k] = 1;
        out.push(row(p.espn_id, p.name, p.team, p.position, Object.assign({}, L, { ts: ts(L) }), true));
      });
    } else {
      var past = await TDCOwnedSeasons.bySeason(season, { all: true });
      if (past.partial) throw new Error('season ' + season + ' came back incomplete');   // half a season would give everyone a wrong rank
      past.forEach(function (r) {
        var g = r.pergame || {}, pc = function (x) { x = num(x); return x == null ? null : 100 * x; };
        out.push(row(r.espn_id, r.player, r.school, r.pos, { gp: num(g.games), mpg: g.mp_per_g, ppg: g.pts_per_g, rpg: g.trb_per_g, apg: g.ast_per_g, stl: g.stl_per_g, blk: g.blk_per_g, tovs: g.tov_per_g,
          fga: g.fga_per_g, tpa: g.fg3a_per_g, fta: g.fta_per_g, fg_pct: pc(g.fg_pct), tp_pct: pc(g.fg3_pct), ft_pct: pc(g.ft_pct), ts: pc((r.advanced || {}).ts_pct) || ts({ ppg: g.pts_per_g, fga: g.fga_per_g, fta: g.fta_per_g }) }, num(g.games) >= 10));
      });
    }
    out = out.filter(function (r) { return r.n; });
    if (!out.length) throw new Error('no players for ' + season);
    return out;
  }

  /* ---------- where every dot goes ---------- */
  var STEPS = [1, 2, 5, 10, 20, 50];   // column widths, in tenths
  function plan(rows, k, W, H, most) {
    W -= 2 * SIDE;
    var q = rows.map(function (r) { return Math.round(r.v[k] * 10); }), lo = Math.min.apply(null, q), hi = Math.max.apply(null, q);
    var want = Math.max(12, Math.min(W / 13, 10 + Math.sqrt(rows.length) * 1.15)), step = STEPS[STEPS.length - 1], i;
    for (i = 0; i < STEPS.length; i++) if ((hi - lo) / STEPS[i] + 1 <= want) { step = STEPS[i]; break; }
    var a = Math.floor(lo / step), n = Math.floor(hi / step) - a + 1, B = W / n, count = new Array(n).fill(0);
    q.forEach(function (x) { count[Math.floor(x / step) - a]++; });
    var top = Math.max.apply(null, count), d, per = 1;
    for (d = most; d > 1.05; d -= .1) { per = Math.floor(B / d + 1e-6); if (per >= 1 && Math.ceil(top / per) * d <= H) break; }
    per = Math.max(1, per);
    var up = Math.min(d, H / Math.ceil(top / per));   // the smallest phones: rows close up rather than run off the top
    return { step: step, a: a, n: n, B: B, d: d, up: up, per: per, x: function (v) { return SIDE + ((Math.round(v * 10) + .5) / step - a) * B; } };   // the middle of that tenth
  }

  function css() {
    if (document.getElementById('tdc-dots-css')) return;
    var s = document.createElement('style'); s.id = 'tdc-dots-css';
    s.textContent =
      '.dots{font-family:Inter,system-ui,sans-serif}' +
      '.dots-bar{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}' +
      '.dots-stats{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;min-width:0;max-width:100%;padding:2px 0}.dots-stats::-webkit-scrollbar{display:none}' +
      '.dots-stats button{appearance:none;flex:0 0 auto;border:1px solid var(--border);background:transparent;color:var(--text2);border-radius:999px;padding:5px 11px;font:600 12.5px/1.25 Inter,system-ui,sans-serif;cursor:pointer}' +
      '.dots-stats button:hover{border-color:var(--border2);color:var(--text)}.dots-stats button[aria-pressed=true]{background:var(--text);border-color:var(--text);color:var(--bg)}' +
      '.dots-plot{position:relative;margin-top:6px}.dots-plot canvas{display:block;width:100%;height:290px;touch-action:pan-y pinch-zoom;cursor:crosshair;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}' +
      '.dots-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;text-align:center;padding:0 24px;font:500 13px/1.5 Inter,system-ui,sans-serif;color:var(--text3)}.dots-msg:empty{display:none}.dots-msg button{appearance:none;min-height:34px;padding:6px 14px;border:1px solid var(--border2);border-radius:8px;background:transparent;color:var(--text);font:600 13px/1.2 Inter,system-ui,sans-serif;cursor:pointer}' +
      '.dots.wait :is(canvas,.dots-read,.dots-key){opacity:.25}.dots.bad :is(canvas,.dots-bar,.dots-read,.dots-key){visibility:hidden}' +
      '.dots-read{margin-top:8px;border:1px solid var(--border);border-radius:8px;overflow:hidden}' +
      '.dots-row{display:grid;grid-template-columns:14px minmax(0,1fr) auto 64px 118px;align-items:center;gap:10px;min-height:44px;padding:0 12px;box-sizing:border-box}.dots-row+.dots-row{border-top:1px solid var(--border)}' +
      '.dots-row i{width:12px;height:12px;border-radius:50%;box-sizing:border-box}.dots-row i.pick{border:2.5px solid var(--text)}.dots-row i.none{border:2px dashed var(--border2)}' +
      '.dots-who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;color:var(--text3)}.dots-who b,.dots-who a{font-weight:700;color:var(--text);text-decoration:none}.dots-who a:hover{text-decoration:underline}.dots-who span{margin-left:7px}' +
      '.dots-val{text-align:right;font-size:14.5px;font-weight:800;color:var(--text);font-variant-numeric:tabular-nums}.dots-rank{text-align:right;font-size:12.5px;color:var(--text2);font-variant-numeric:tabular-nums;white-space:nowrap}' +
      '.dots-step{display:flex;gap:4px}.dots-step button{appearance:none;width:34px;height:32px;border:1px solid var(--border);border-radius:8px;background:transparent;color:var(--text);font:700 15px/1 Inter,system-ui,sans-serif;cursor:pointer}.dots-step button:hover{border-color:var(--border2)}.dots-step button[aria-disabled=true]{opacity:.35;cursor:default}' +
      '.dots-key{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:11.5px;line-height:1.5;color:var(--text3)}.dots-key i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}' +
      '.dots :is(button,a):focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.dots-step button:focus-visible,.dots-msg button:focus-visible{outline-offset:2px}' +
      '.dots .ui-seg[hidden]{display:none!important}.dots-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}' +
      '@media(max-width:640px){.dots-plot canvas{height:250px}.dots-bar{flex-direction:column-reverse;flex-wrap:nowrap;align-items:stretch}.dots-stats{margin:0 -14px;padding:2px 14px;max-width:none}.dots-stats button{min-height:34px;padding:6px 13px}' +
      '.dots .ui-seg:not([hidden]){display:flex!important}.dots .ui-seg button{flex:1 1 0;min-height:34px;padding:6px 4px}' +
      '.dots-row{grid-template-columns:12px minmax(0,1fr) auto auto;gap:0 8px;min-height:54px;padding:6px 10px}.dots-row i{grid-row:1/3}.dots-who span{display:block;margin:2px 0 0;font-size:12px;overflow:hidden;text-overflow:ellipsis}.dots-who{grid-row:1/3}' +
      '.dots-row[data-r=pick]{grid-template-columns:12px minmax(0,1fr) auto 50px}.dots-row[data-r=pick] .of{display:none}.dots-step{grid-row:1/3;grid-column:3}.dots-step button{width:36px;height:40px}.dots-val{grid-column:4;align-self:end}.dots-rank{grid-column:4;align-self:start;font-size:11.5px;margin-top:1px}}';
    document.head.appendChild(s);
  }

  function mount(host, o) {
    css();
    var me = o.me, want = null, season = null, rows = [], dots = [], order = [], P = null, pick = null, hover = null, near = false, turn = 0, raf = 0, W = 0, H = 0, C = null, M = null;   // M = his row this season
    var keep = {}; try { keep = JSON.parse(sessionStorage.getItem(SAVE) || '{}') || {}; } catch (e) {}
    var stat = STATS.filter(function (s) { return s.k === keep.stat; })[0] || STATS[0], like = keep.who || 'all', who = like;   // like = what the visitor picked; a past season shows everyone and the pick comes back after

    host.innerHTML = '<div class="dots wait"><div class="dots-bar"><div class="dots-stats" role="group" aria-label="Stat"></div><div class="ui-seg" role="group" aria-label="Compare with"></div></div>' +
      '<div class="dots-plot"><canvas role="img"></canvas><div class="dots-msg" role="status">Loading…</div></div>' +
      '<div class="dots-read"><div class="dots-row" data-r="me"></div><div class="dots-row" data-r="pick"></div></div><div class="dots-key"></div><div class="dots-say" aria-live="polite"></div></div>';
    var el = function (q) { return host.querySelector(q); };
    var root = el('.dots'), live = el('.dots-say'), chips = el('.dots-stats'), seg = el('.ui-seg'), cv = el('canvas'), g = cv.getContext('2d'), msg = el('.dots-msg'), key = el('.dots-key'), rMe = el('[data-r=me]'), rPick = el('[data-r=pick]');
    rPick.innerHTML = '<i></i><div class="dots-who"></div><div class="dots-step"><button type="button" data-d="1" aria-label="Next lower">‹</button><button type="button" data-d="-1" aria-label="Next higher">›</button></div><div class="dots-val"></div><div class="dots-rank"></div>';
    var steps = rPick.querySelectorAll('.dots-step button');

    function save() { try { sessionStorage.setItem(SAVE, JSON.stringify({ stat: stat.k, who: like })); } catch (e) {} }
    function isMe(r) { return me.id ? r.id === String(me.id) : nk(r.n) === nk(me.name) && r.t === me.team; }
    function mine() { return M; }
    // this season only: leagues have changed members since, and old rosters list wings as guards or forwards
    function now() { return +season >= 2027 || season === 'proj'; }
    function myConf() { var m = mine(); return now() ? o.conf((m && m.t) || me.team) : null; }
    function field() {
      var c = who === 'conf' ? myConf() : null, m = mine(), grp = who === 'pos' ? m && m.g : null;
      return rows.filter(function (r) { return r.ok && r.v[stat.k] != null && (!c || o.conf(r.t) === c) && (!grp || r.g === grp); });
    }

    /* ---------- the controls ---------- */
    function controls() {
      var has = STATS.filter(function (s) { return rows.filter(function (r) { return r.ok && r.v[s.k] != null; }).length > 50; });
      if (has.indexOf(stat) < 0) stat = has[0] || STATS[0];
      chips.innerHTML = has.map(function (s) { return '<button type="button" data-k="' + s.k + '" aria-pressed="' + (s === stat) + '">' + s.l + '</button>'; }).join('');
      var m = mine(), c = myConf(), opts = [['all', 'All D-I']]; if (c) opts.push(['conf', c]); if (now() && m && m.g) opts.push(['pos', GROUP[m.g]]);
      who = opts.some(function (x) { return x[0] === like; }) ? like : 'all';
      seg.innerHTML = opts.map(function (x) { return '<button type="button" data-w="' + x[0] + '" class="' + (x[0] === who ? 'on' : '') + '" aria-pressed="' + (x[0] === who) + '">' + esc(x[1]) + '</button>'; }).join('');
      seg.hidden = opts.length < 2;
    }
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      stat = STATS.filter(function (s) { return s.k === b.getAttribute('data-k'); })[0]; save();
      [].forEach.call(chips.children, function (x) { x.setAttribute('aria-pressed', x === b); });
      chips.scrollTo({ left: b.offsetLeft - chips.offsetLeft - (chips.clientWidth - b.offsetWidth) / 2, behavior: still() ? 'auto' : 'smooth' });
      draw(true);
    });
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; who = like = b.getAttribute('data-w'); save();
      [].forEach.call(seg.children, function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      draw(true);
    });

    /* ---------- layout ---------- */
    function draw(move) {
      if (!rows.length) return;
      W = cv.clientWidth; if (!W) return;
      H = cv.clientHeight;
      var dpr = Math.min(3, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var F = field(), m = mine(), k = stat.k;
      if (!F.length) return;
      var mePut = m && number(m) != null && F.indexOf(m) < 0 ? m : null;   // he has a number but doesn't qualify: shown hollow, not counted
      P = plan(F, k, W, H - TOP - FOOT, W < 560 ? 11 : 13);
      order = F.slice().sort(function (a, b) { return b.v[k] - a.v[k] || (a.n < b.n ? -1 : 1); });
      if (stat.inv) order.reverse();
      order.forEach(function (r, i) { r.rank = i && order[i - 1].v[k] === r.v[k] ? order[i - 1].rank : i + 1; });
      var bins = []; (stat.inv ? order : order.slice().reverse()).forEach(function (r) { var b = Math.floor(Math.round(r.v[k] * 10) / P.step) - P.a; (bins[b] = bins[b] || []).push(r); });   // lowest first
      var base = H - FOOT, used = {};
      bins.forEach(function (b, i) {
        var x0 = SIDE + i * P.B + (P.B - P.per * P.d) / 2, j = 0;
        for (var c = 0; c < P.per; c++) {   // one thin stack at a time, left to right
          var high = Math.ceil((b.length - c) / P.per), top = b[j + high - 1];
          for (var up = 0; up < high; up++, j++) { b[j].tx = x0 + (c + .5) * P.d; b[j].ty = base - (up + .5) * P.up; b[j].ta = 1; if (b[j] === m) { b[j].ty = base - (high - .5) * P.up; if (top !== m) top.low = base - (up + .5) * P.up; } }
          if (top && top.low != null) { top.ty = top.low; top.low = null; }   // he trades places with the top of his stack, so nothing sits on him
        }
      });
      if (mePut) { mePut.tx = Math.max(SIDE, Math.min(W - SIDE, P.x(number(mePut)))); mePut.ty = base - P.d * .5; mePut.ta = 1; }
      var old = dots; dots = mePut ? F.concat([mePut]) : F.slice(); dots.forEach(function (r) { used[r.id || r.n + r.t] = 1; });
      var fresh = !old.length;
      dots.forEach(function (r) { if (r.x == null || r.gone) { r.x = r.tx; r.y = fresh ? base + 4 : r.ty; r.a = 0; } r.gone = false; });
      old.forEach(function (r) { if (!used[r.id || r.n + r.t]) { r.tx = r.x; r.ty = r.y; r.ta = 0; r.gone = true; dots.push(r); } });
      if (pick && order.indexOf(pick) < 0) pick = null;
      hover = null; say(); cancelAnimationFrame(raf);
      if (!move || still()) { settle(); paint(); return; }
      dots.forEach(function (r) { r.fx = r.x; r.fy = r.y; r.fa = r.a; });
      var t0 = performance.now(), T = 620, LAG = 180, my = ++turn;
      (function tick(now) {
        if (my !== turn) return;
        var t = Math.max(0, now - t0), done = t >= T + LAG;
        dots.forEach(function (r) { var u = Math.max(0, Math.min(1, (t - LAG * r.tx / W) / T)); u = 1 - Math.pow(1 - u, 3); r.x = r.fx + (r.tx - r.fx) * u; r.y = r.fy + (r.ty - r.fy) * u; r.a = r.fa + (r.ta - r.fa) * u; });
        if (done) settle(); paint(); if (!done) raf = requestAnimationFrame(tick);
      })(t0);
    }
    function settle() { turn++; dots = dots.filter(function (r) { if (r.gone) { r.x = null; return false; } r.x = r.tx; r.y = r.ty; r.a = 1; return true; }); }

    /* ---------- drawing ---------- */
    function colors() {
      var s = getComputedStyle(host), box = host, bg = null;
      while (box && !bg) { var b = getComputedStyle(box).backgroundColor; if (b && !/rgba\(.*, 0\)|transparent/.test(b)) bg = rgb(b); box = box.parentElement; }
      var v = function (n) { return s.getPropertyValue(n).trim(); }, panel = bg || [255, 255, 255], text = rgb(v('--text')) || [0, 0, 0], m = mine(), T = window.tdcTeamColor && tdcTeamColor((m && m.t) || me.team);
      C = { panel: panel, text: text, dim: rgb(v('--text3')) || [130, 130, 130], line: rgb(v('--border2')) || [200, 200, 200], team: ink(T && T.c1, panel, text), dark: lum(panel) < .4 };
    }
    function put(list, r, color, a) { if (!list.length) return; g.fillStyle = 'rgba(' + color.join(',') + ',' + a + ')'; g.beginPath(); list.forEach(function (d) { g.moveTo(d.x + r, d.y); g.arc(d.x, d.y, r, 0, 6.2832); }); g.fill(); }
    function stem(r, y, color) { g.strokeStyle = 'rgba(' + color.join(',') + ',.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x, r.y - 6); g.lineTo(r.x, y + 5); g.stroke(); }
    function label(r, text, y, color) {
      g.font = '700 12px Inter,system-ui,sans-serif'; var w = g.measureText(text).width, x = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, r.x));
      g.fillStyle = 'rgb(' + C.panel.join(',') + ')'; g.fillRect(x - w / 2 - 3, y - 11, w + 6, 15);
      g.fillStyle = 'rgb(' + color.join(',') + ')'; g.textAlign = 'center'; g.fillText(text, x, y);
    }
    function paint() {
      if (!P) return; if (!C) colors();
      g.clearRect(0, 0, W, H);
      var base = H - FOOT, r = Math.max(.55, P.d * .44), m = mine(), mate = [], rest = [], ghost = [], sel = hover || pick, css = function (c, a) { return 'rgba(' + c.join(',') + ',' + a + ')'; };
      dots.forEach(function (d) { if (d === m) return; if (d.a < .98) ghost.push(d); else (m && d.t === m.t ? mate : rest).push(d); });
      var gray = C.dark ? .36 : .46, rm = Math.max(r * 1.3, 1.9);
      put(rest, r, C.dim, gray); ghost.forEach(function (d) { var own = m && d.t === m.t; put([d], own ? rm : r, own ? C.team : C.dim, (own ? .9 : gray) * d.a); }); put(mate, rm, C.team, .9);
      // the scale
      g.fillStyle = css(C.line, 1); g.fillRect(0, base + 1, W, 1); g.font = '600 11px Inter,system-ui,sans-serif'; g.textAlign = 'center';
      var lo = P.a * P.step / 10, hi = (P.a + P.n) * P.step / 10, gap = [.5, 1, 2, 5, 10, 20].filter(function (x) { return (hi - lo) / x <= (W < 560 ? 7 : 12); })[0] || 50;
      for (var t = Math.ceil(lo / gap - 1e-9) * gap; t <= hi + 1e-9; t += gap) { var x = P.x(t); if (x < 8 || x > W - 10) continue; g.fillStyle = css(C.line, 1); g.fillRect(x, base + 1, 1, 5); g.fillStyle = css(C.dim, 1); g.fillText((gap < 1 ? t.toFixed(1) : Math.round(t)) + (stat.pct ? '%' : ''), x, base + 18); }
      if (order.length) {   // the player in the middle of the field
        var mid = order[Math.floor(order.length / 2)].v[stat.k], cx = P.x(mid), mx = Math.max(52, Math.min(W - 52, cx));
        g.fillStyle = css(C.dim, 1); g.beginPath(); g.moveTo(cx, base + 22); g.lineTo(cx - 4, base + 28); g.lineTo(cx + 4, base + 28); g.fill();
        g.fillText('middle player ' + show(mid, stat), mx, base + 39);
      }
      var on = m && m.x != null && dots.indexOf(m) >= 0; if (sel === m) sel = null;
      if (on && m.a > .9) stem(m, 14, C.team); if (sel) stem(sel, 34, C.text);
      if (sel) { label(sel, sel.n + ' ' + show(sel.v[stat.k], stat), 34, C.text); g.lineWidth = 2; g.strokeStyle = css(C.text, 1); g.fillStyle = css(C.panel, 1); g.beginPath(); g.arc(sel.x, sel.y, Math.max(r + 1.5, 5), 0, 6.2832); g.fill(); g.stroke(); }
      if (on) {
        var R = Math.max(r * 1.25, 6), open = order.indexOf(m) < 0; if (m.a > .9) label(m, m.n + ' ' + show(number(m), stat), 14, C.team);
        g.beginPath(); g.arc(m.x, m.y, R + 2, 0, 6.2832); g.fillStyle = css(C.panel, 1); g.fill();
        g.beginPath(); g.arc(m.x, m.y, R - (open ? 1 : 0), 0, 6.2832); g.globalAlpha = m.a; if (open) { g.lineWidth = 2; g.strokeStyle = css(C.team, 1); g.stroke(); } else { g.fillStyle = css(C.team, 1); g.fill(); } g.globalAlpha = 1;
      }
    }

    /* ---------- the two lines under the chart ---------- */
    function number(r) { return r.v[stat.k] == null ? num(r.L[stat.k]) : r.v[stat.k]; }   // his number even when it isn't ranked
    function gap(r) { return num(r.L[stat.need || stat.k]) == null; }   // never written down that season
    function place(r) { return ord(r.rank) + '<span class="of"> of ' + order.length.toLocaleString('en-US') + '</span>'; }
    function say() {
      var m = mine(), k = stat.k, team = 'rgb(' + ((C || (colors(), C)).team).join(',') + ')', inn = m && order.indexOf(m) >= 0, why = '';
      if (m && !inn) why = gap(m) ? (stat.need && number(m) != null ? 'Shot attempts' : 'Number') + ' not on file' : m.v[k] == null && stat.need && num(m.L[stat.need]) < stat.min ? 'Takes under ' + stat.min + ' ' + stat.what + ' a game' : num(m.L.mpg) < MIN_MPG ? 'Under ' + MIN_MPG + ' minutes a game' : !m.ok ? 'Too few games' : 'No number';
      rMe.innerHTML = '<i style="background:' + (inn ? team : 'none;border:2px solid ' + team) + '"></i><div class="dots-who"><b>' + esc(m ? m.n : me.name) + '</b> <span>' + esc(m ? m.t : me.team || '') + '</span></div><div></div><div class="dots-val">' + (m ? show(number(m), stat) : '—') + '</div><div class="dots-rank">' + (inn ? place(m) : why ? 'not ranked' : 'not on file') + '</div>';
      picked();
      cv.setAttribute('aria-label', 'Dot chart of ' + stat.u + ' for ' + order.length.toLocaleString('en-US') + ' players, ' + seasonName(season) + '. ' + (m ? m.n + ': ' + show(number(m), stat) + ', ' + (inn ? ord(m.rank) : 'not ranked') + '.' : ''));
      var lost = rows.filter(function (r) { return r.ok && gap(r); }).length, nog = who === 'pos' ? rows.filter(function (r) { return r.ok && !r.g && r.v[k] != null; }).length : 0;
      key.innerHTML = (m ? '<span><i style="background:' + team + '"></i>' + esc(m.t) + '</span>' : '') + '<span>' + (why ? why + ', so not ranked. ' : '') + 'One dot per player at ' + MIN_MPG + '+ minutes' + (stat.need ? ' and ' + stat.min + '+ ' + stat.what : '') + ' a game' + (stat.inv ? ' · fewest ranks 1st' : '') + (lost ? ' · ' + lost + ' more not on file' : '') + (nog ? ' · ' + nog + ' with no listed position left out' : '') + '</span>';
      if (o.sub) o.sub(seasonName(season));
    }
    function picked() {
      var r = hover || pick, at = r ? order.indexOf(r) : order.indexOf(mine());
      rPick.querySelector('i').className = r ? 'pick' : 'none';
      rPick.querySelector('.dots-who').innerHTML = r ? '<a data-nobio href="player.html?' + (r.id ? 'espn=' + encodeURIComponent(r.id) : 'name=' + encodeURIComponent(r.n) + '&team=' + encodeURIComponent(r.t || '')) + '">' + esc(r.n) + '</a> <span>' + esc(r.t) + '</span>' : (window.matchMedia && matchMedia('(hover:hover)').matches ? 'Point at' : 'Tap') + ' any dot';
      rPick.querySelector('.dots-val').textContent = r ? show(r.v[stat.k], stat) : ''; rPick.querySelector('.dots-rank').innerHTML = r ? place(r) : '';
      var last = at >= order.length - 1, first = at === 0;   // left on the chart is always the lower number
      steps[0].setAttribute('aria-disabled', !!(stat.inv ? first : last)); steps[1].setAttribute('aria-disabled', !!(stat.inv ? last : first));   // not disabled: that would drop the keyboard's place
    }
    function speak() { live.textContent = pick ? pick.n + ', ' + pick.t + ', ' + show(pick.v[stat.k], stat) + ' ' + stat.u.replace(/ %$/, '') + ', ' + ord(pick.rank) + ' of ' + order.length : ''; }
    rPick.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.getAttribute('aria-disabled') === 'true' || !order.length) return; var at = pick ? order.indexOf(pick) : order.indexOf(mine());
      pick = order[Math.max(0, Math.min(order.length - 1, at + (at < 0 ? 1 : b.getAttribute('data-d') * (stat.inv ? -1 : 1))))]; hover = null; picked(); speak(); paint();
    });

    /* ---------- pointing at dots ---------- */
    function at(e, reach) {
      var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = null, far = reach * reach;
      order.forEach(function (r) { var q = (r.x - x) * (r.x - x) + (r.y - y) * (r.y - y); if (q < far) { far = q; best = r; } });
      return best;
    }
    var down = null;   // a finger: wait to see if it is a tap or a sideways drag, because an upward one is the page scrolling
    cv.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'mouse') { var h = at(e, 22); if (h === mine()) h = null; if (h !== hover) { hover = h; picked(); paint(); } }
      else if (e.isPrimary && down && (down.drag || Math.abs(e.clientX - down.x) > 8)) { down.drag = true; choose(e); }
    });
    cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && hover) { hover = null; picked(); paint(); } });
    cv.addEventListener('pointerdown', function (e) { if (!e.isPrimary) return; if (e.pointerType === 'mouse') choose(e); else down = { x: e.clientX, was: pick }; });
    cv.addEventListener('pointerup', function (e) { if (!e.isPrimary) return; if (down && !down.drag) choose(e); down = null; speak(); });
    cv.addEventListener('pointercancel', function () { if (down && pick !== down.was) { pick = down.was; picked(); paint(); } down = null; });
    function choose(e) { var r = at(e, e.pointerType === 'mouse' ? 22 : 90); if (!r || r === mine()) r = null; if (r !== pick) { pick = r; hover = null; picked(); paint(); } }

    /* ---------- seasons: fetched only when the chart is near the screen ---------- */
    function fail(s) {
      cancelAnimationFrame(raf); turn++; rows = []; dots = []; order = []; P = M = pick = hover = null; season = s; root.className = 'dots bad';
      msg.innerHTML = 'Couldn’t load ' + esc(seasonName(s)) + '.<button type="button">Try again</button>'; if (o.sub) o.sub(seasonName(s));
    }
    msg.addEventListener('click', function (e) { if (e.target.closest('button')) go(); });
    // his line on the page already counts a game that ended tonight; the file everyone else comes from is rebuilt each morning
    function tonight(list) {
      var L = o.live && o.live(), had = list.filter(isMe)[0]; if (!L || !(L.gp > 0) || had && had.L.gp > L.gp) return list;
      var T = window.TDCReal && TDCReal.teamRaw && TDCReal.teamRaw((had && had.t) || me.team), x = Object.assign({}, had && had.L, L, { ts: ts(L) });
      if (L._advanced && num(L._advanced.ts_pct) != null) x.ts = 100 * L._advanced.ts_pct;
      var r = row(me.id, had ? had.n : me.name, had ? had.t : me.team, me.pos, x, L.gp >= .4 * ((T && T.g) || L.gp)); if (had && had.g) r.g = had.g;
      return list.filter(function (q) { return q !== had; }).concat([r]);
    }
    async function go() {
      if (!near || !want) return;
      if (want === season && rows.length) { msg.textContent = ''; root.className = 'dots'; return; }   // back to the one already drawn
      var s = want; msg.textContent = 'Loading ' + seasonName(s) + '…'; root.className = 'dots wait';
      var got; try { got = await load(s, o.roster); } catch (e) { if (s === want) fail(s); return; }
      if (s !== want || s === season && rows.length) return;
      if (s === '2027') got = tonight(got);
      root.className = 'dots'; var first = !rows.length, swap = season !== s; msg.textContent = ''; season = s; rows = got; C = null; M = got.filter(isMe)[0] || null;
      if (swap) { dots = []; got.forEach(function (r) { r.x = null; }); pick = null; }
      controls(); draw(first || swap);
    }
    if (window.IntersectionObserver) { var io = new IntersectionObserver(function (en) { if (en.some(function (x) { return x.isIntersecting; })) { near = true; go(); } else near = false; }, { rootMargin: '200px 0px' }); io.observe(host); } else near = true;
    if (window.ResizeObserver) new ResizeObserver(function () { if (rows.length && cv.clientWidth && cv.clientWidth !== W) draw(false); }).observe(cv);
    var mo = new MutationObserver(function () { if (!host.isConnected || !host.contains(root)) return mo.disconnect(); C = null; if (rows.length) { say(); paint(); } }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (rows.length) paint(); });

    return { season: function (s) { want = String(s); go(); }, _state: function () { return { season: season, stat: stat.k, who: who, order: order, me: mine(), plan: P, pick: pick }; } };
  }

  window.TDCDots = { mount: mount, load: load };
})();
