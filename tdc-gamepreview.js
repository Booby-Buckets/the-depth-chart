/* tdc-gamepreview.js — the preview of a game that hasn't started. One preview everywhere (Dec 30 2026):
 *   game.html      any game ESPN lists as upcoming      TDCPreview.mount(host, game) -> {update(game)}   (tdc-livegame.js; game = TDC_LIVE.summary)
 *   preview.html   a team's schedule and scrimmages     TDCPreview.render(host, {team, opp, date})
 *
 * Free      teams, tip time, win chance, projected score, our line; season leaders and averages; rotations with last game's
 *           starters on top; injuries; last five games; past meetings; common opponents
 * Premium   each offense against the other defense (season so far, with D-I ranks), what stands out, ratings, projected team stats
 * Pro       every rotation player's projected line for THIS game:
 *   base line   his 2026-27 projection (stat_overall_projected.json, rebuilt nightly with real games; freshmen from tdc-freshman.js)
 *   pace        x expected possessions / the team's own tempo
 *   defense     scoring x how this offense prices against THIS defense (ORtg + oppDRtg - avg)/ORtg; assists half of that; FG% the square root
 *   blowout     starters lose minutes once the spread passes ~12
 *   coherence   the roster's points are scaled so they add up to the projected team score
 * Season numbers come from tdc-reallines.js; a team with under 5 games uses its projected profile (team_pace_eff.json).
 * The styles need the app shell (tdc-shell.css) and tdc-sheets.css. */
(function (g) {
  const SB = 'https://izlqhnxowdhtdofkwrho.supabase.co', KEY = 'sb_publishable_XQKr9A5ZP79pe0ac1RKYvA_-0dAx9Ye';
  const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
  const enc = encodeURIComponent, esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // a dropped request is asked again twice before its section is left out
  const get = (p, n = 2) => fetch(`${SB}/rest/v1/${p}`, { headers: H }).then(r => { if (!r.ok) throw r.status; return r.json(); }).catch(() => n ? new Promise(f => setTimeout(f, 700)).then(() => get(p, n - 1)) : []);
  const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
  const f1 = v => v == null || !isFinite(v) ? '—' : (+v).toFixed(1);
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const pctTxt = v => v >= 99.5 ? 'over 99%' : v < .5 ? 'under 1%' : Math.round(v) + '%';   // same words as the Scores cards
  let BY = {}, _eff = null, _proj = null, _effP = null, _projP = null;

  function loadEff() { return _effP || (_effP = fetch('scripts/data/team_pace_eff.json?v=8').then(r => r.ok ? r.json() : null).then(j => (_eff = j)).catch(() => null)); }
  function loadProj() { return _projP || (_projP = fetch('scripts/data/stat_overall_projected.json?v=96').then(r => r.ok ? r.json() : null).then(j => (_proj = j)).catch(() => null)); }
  const roster = full => get(`players?team=eq.${enc(sheetName(full))}&name=neq.%E2%80%94&select=name,team,position,class_year,height,espn_id,tdc_grade,ppg,rpg,apg,mpg,fg_pct,tp_pct,three_pct,ft_pct,stl,blk,tovs,fga,fgm,tpa,tpm,is_injured,hometown,yr,starter,depth_order&order=depth_order.asc.nullslast,id.asc`);

  // ── teams: names, logos, colours, faces (as on Scores and Daily Recap) ─────
  const sheetName = full => (BY[full] && BY[full].team) || (g.tdcShortSchool ? g.tdcShortSchool(full) : full) || full;
  const sn = full => { const t = BY[full], s = (t && t.team) || (g.TDCTeamName && g.TDCTeamName.stripMascot ? g.TDCTeamName.stripMascot(full) : full) || ''; try { return (g.tdcShortSchool && g.tdcShortSchool(s)) || s; } catch (e) { return s; } };
  const rankOf = full => (BY[full] || {}).rank || null;
  const tcol = full => { try { return (g.tdcTeamColor && (g.tdcTeamColor(sheetName(full)) || g.tdcTeamColor(full))) || null; } catch (e) { return null; } };
  // a team's colour that shows on this page: its own; on dark, its second colour when the first is too dark (Notre Dame's
  // navy -> gold), else lifted; on light, a pale one darkened (tdcTeamInk)
  const rgb = h => { const n = parseInt(String(h || '').slice(1), 16); return isNaN(n) ? null : [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lum = k => { const f = k.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const onDark = h => { const k = rgb(h); return !!k && (lum(k) + .05) / .0594 >= 3; };   // .0594: the panel's own luminance + .05
  const grey = h => { const k = rgb(h); return !k || Math.max(...k) - Math.min(...k) < 40; };
  function shades(full) {
    const c = tcol(full) || {}, a = rgb(c.c1) ? c.c1 : '#8a8577'; let d = a;
    if (!onDark(a)) { if (onDark(c.c2) && !grey(c.c2)) d = c.c2; else { let k = rgb(a); for (let i = 0; i < 40 && (lum(k) + .05) / .0594 < 3.4; i++) k = k.map(v => Math.round(v + (255 - v) * .06)); d = '#' + k.map(v => ('0' + v.toString(16)).slice(-2)).join(''); } }
    return { d, l: g.tdcTeamInk ? g.tdcTeamInk(a) : a };
  }
  const tcs = full => { const x = shades(full); return `--tcd:${x.d};--tcl:${x.l}`; };
  const crestUrl = (full, px) => { const c = tcol(full); return c && c.logo ? (g.tdcLogoSmall ? g.tdcLogoSmall(c.logo, px || 40) : c.logo) : ''; };
  const letter = (full, cls) => `<span class="pv-nl ${cls}" aria-hidden="true">${esc(sn(full).charAt(0))}</span>`;
  g.pvNoLogo = i => { i.outerHTML = letter(i.dataset.t, i.className); };
  const crest = (full, cls, px) => { const u = crestUrl(full, px); return u ? `<img class="${cls}" src="${esc(u)}" data-t="${esc(full)}" alt="" onerror="pvNoLogo(this)">` : letter(full, cls); };
  const photos = () => { try { return !g.tdcShowPhotos || g.tdcShowPhotos(); } catch (e) { return true; } };
  g.pvNoFace = i => { const u = i.dataset.l; if (u && i.src !== u) { i.classList.add('nf'); i.src = u; } else i.style.visibility = 'hidden'; };
  const face = (id, full, cls, px) => { const l = crestUrl(full, 96), ph = id != null && photos(); if (!ph && !l) return `<span class="${cls}"></span>`;
    return `<img class="${cls}${ph ? '' : ' nf'}" src="${esc(ph ? `https://a.espncdn.com/combiner/i?img=/i/headshots/mens-college-basketball/players/full/${enc(id)}.png&w=${px}&h=${Math.round(px * .73)}&scale=crop&cquality=60` : l)}" data-l="${esc(l)}" alt="" loading="lazy" onerror="pvNoFace(this)">`; };
  const two = n => { const w = String(n || '').trim().split(/\s+/), sh = w.length < 2 ? n : w[0][0] + '. ' + w.slice(1).join(' '); return `<span class="nf">${esc(n)}</span><span class="ns">${esc(sh)}</span>`; };   // phones get the short one
  const yr = c => /^unk/i.test(c || '') ? '' : String(c || '').replace(/\.$/, '');
  const teamHref = full => BY[full] ? `team.html?team=${enc(sheetName(full))}` : '';
  const teamA = (full, inner) => teamHref(full) ? `<a href="${teamHref(full)}">${inner}</a>` : inner;
  const playerHref = (p, full) => 'player.html?' + (p.id != null ? `espn=${enc(p.id)}&` : '') + `name=${enc(p.n)}&team=${enc(sheetName(full))}`;

  // ── player lines ──────────────────────────────────────────────────────────
  function baseLine(p) {
    const P = _proj && _proj.players;
    const mk = (src, q, ovr) => {
      const n = k => (q[k] == null || q[k] === '' ? null : +q[k]);
      const b = { src, ovr, mpg: n('mpg'), ppg: n('ppg'), rpg: n('rpg'), apg: n('apg'), fg: n('fg_pct'), tp: n('tp_pct') != null ? n('tp_pct') : n('three_pct'), ft: n('ft_pct'),
        stl: n('stl') || 0, blk: n('blk') || 0, tov: n('tovs') || 0, fga: n('fga'), fgm: n('fgm'), tpa: n('tpa'), tpm: n('tpm'), fta: n('fta'), ftm: n('ftm'), oreb: n('oreb'), dreb: n('dreb') };
      // fill shot components when a line only carries the headline numbers
      if (b.fga == null && b.ppg != null) { const pct = (b.fg || 44) / 100; b.fga = b.ppg * 0.42 / Math.max(0.3, pct) * 0.9; b.fgm = b.fga * pct; }
      if (b.tpa == null) { b.tpa = (b.fga || 0) * 0.36; b.tpm = b.tpa * ((b.tp || 33) / 100); }
      if (b.fta == null) { b.fta = (b.fga || 0) * 0.3; b.ftm = b.fta * ((b.ft || 70) / 100); }
      if (b.oreb == null && b.rpg != null) { b.oreb = b.rpg * 0.28; b.dreb = b.rpg - b.oreb; }
      // the shot components must reproduce the headline points (a hand-set freshman line's ppg and
      // its fga/fg% are set independently) — scale attempts + makes so 2·twos + 3·threes + FTs = ppg
      const cp = 2 * ((b.fgm || 0) - (b.tpm || 0)) + 3 * (b.tpm || 0) + (b.ftm || 0);
      if (b.ppg > 0 && cp > 0 && Math.abs(cp - b.ppg) / b.ppg > 0.03) { const k = b.ppg / cp; ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm'].forEach(k2 => { b[k2] = (b[k2] || 0) * k; }); }
      return b;
    };
    // a player with last-year stats but no projection (a transfer the build couldn't key) still gets
    // the team-fitted role the build left him
    const fitLast = b => { const f = g.TDCFresh && g.TDCFresh.fitFor && g.TDCFresh.fitFor(p); if (!f || !f.mpg || !b.mpg) return b;
      const km = Math.max(0.4, Math.min(1.6, f.mpg / b.mpg)), kp = Math.max(0.4, Math.min(1.6, (f.ppg || 0) / Math.max(0.1, b.ppg || 0.1)));
      ['rpg', 'apg', 'oreb', 'dreb', 'stl', 'blk', 'tov'].forEach(k => { b[k] = (b[k] || 0) * km; }); ['ppg', 'fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm'].forEach(k => { b[k] = (b[k] || 0) * kp; }); b.mpg = f.mpg; b.src = 'lastfit'; return b; };
    if (P && p.espn_id && P[String(p.espn_id)]) { const q = P[String(p.espn_id)];
      // displayed OVR = gradeSolo (the one number every page shows); raw JSON ovr only as a fallback
      let ov = q.ovr; try { if (g.TDCProjGrade && g.TDCProjGrade.gradeSolo) { const gs = g.TDCProjGrade.gradeSolo(p); if (gs != null && isFinite(gs)) ov = Math.round(gs); } } catch (e) {}
      return mk('proj', q, ov); }
    if (g.TDCFresh && g.TDCFresh.isFreshman && g.TDCFresh.isFreshman(p)) {
      try { const l = g.TDCFresh.line(p, g.TDCFresh.profileFor(p)); if (l && l.mpg) return mk('fresh', l, l._frOvr || p.tdc_grade); } catch (e) {}
    }
    const real = g.TDCReal && g.TDCReal.of(p);   // no projection on file but he has played: this season's own line beats last year's
    if (real && real.gp >= 4 && real.mpg) return mk('real', real, p.tdc_grade);
    if (p.mpg && p.ppg != null) return fitLast(mk('last', p, p.tdc_grade));
    return null;
  }

  // one team's lines for this game. E = pace/eff record for the team, O = for the opponent
  function teamLines(players, E, O, ctx) {
    const avgD = _eff ? _eff.avgD : 102.7;
    const paceK = ctx.pace && E && E.t ? ctx.pace / E.t : 1;
    const offK = E && O ? (E.o + O.d - avgD) / E.o : 1;            // this offense vs this defense, relative to its norm
    // rotation vs the spread: a season line is an average of tight games and cupcakes. In a close
    // game the starters go 32-36 (×1.22 at a pick'em, ×1.08 at a 10-point line, ×1.0 near 16); in a blowout
    // they sit and the bench spreads out (×0.8 past ~27). Whatever the starters take, the bench
    // gives back so the team still plays 200.
    const spread = Math.abs(ctx.margin || 0), starterK = Math.max(0.8, Math.min(1.22, 1.22 - 0.014 * spread));
    // rebounds / turnovers vs THIS opponent: their defensive-board and turnover-forcing rates against the D-I norm
    const ff = _eff && _eff.ffAvg || {}, of = O && O.ff || {};
    const orbK = of.dDRB != null && ff.dDRB ? (100 - of.dDRB) / (100 - ff.dDRB) : 1;      // opp's DREB% leaves fewer/more offensive boards
    const drbK = of.oORB != null && ff.oORB ? (100 - of.oORB) / (100 - ff.oORB) : 1;      // opp's OREB% eats into our defensive boards
    const tovK = of.dTOV != null && ff.dTOV ? of.dTOV / ff.dTOV : 1;                        // opp forces turnovers above/below the norm
    const out = p => p.is_injured || (g.TDCInjury && g.TDCInjury.isOut(p));
    let rows = players.filter(p => !out(p)).map(p => ({ p, b: baseLine(p) })).filter(x => x.b && x.b.mpg >= 6 && ((x.b.ppg || 0) > 0 || (x.b.fga || 0) > 0));
    rows.sort((a, b) => b.b.mpg - a.b.mpg);
    rows = rows.slice(0, 11);
    // a game has 200 minutes; season projections drawn up independently add to a little more or less. Far below it the
    // rotation is missing players, so the minutes stay as they are
    const rawMin = rows.reduce((s, x) => s + x.b.mpg, 0), fitK = rawMin > 185 ? 200 / rawMin : 1;
    // starters first, then the bench absorbs the difference so minutes sum to (about) 200
    const stMin = rows.slice(0, 5).reduce((s, x) => s + Math.min(38, x.b.mpg * fitK * starterK), 0);
    const bnRaw = rows.slice(5).reduce((s, x) => s + x.b.mpg * fitK, 0);
    const benchK = bnRaw > 0 ? Math.max(0.6, Math.min(1.5, (Math.min(200, rawMin * fitK) - stMin) / bnRaw)) : 1;
    // a short bench can't absorb it all: then everyone comes down a little, never above 200
    const mins = rows.map((x, i) => Math.min(i < 5 ? 38 : 34, x.b.mpg * (i < 5 ? starterK : benchK) * fitK)), allMin = mins.reduce((s, m) => s + m, 0), downK = allMin > 200 ? 200 / allMin : 1;
    rows.forEach((x, i) => {
      const b = x.b, min = mins[i] * downK, vol = paceK * (min / Math.max(0.1, b.mpg));
      const fgp = Math.min(75, (b.fg || 44) * Math.sqrt(offK)), tpp = Math.min(60, (b.tp || 33) * Math.sqrt(offK)), ftp = b.ft || 70;
      const fga = (b.fga || 0) * vol, tpa = Math.min(fga, (b.tpa || 0) * vol), fta = (b.fta || 0) * vol;
      // makes from the matchup-adjusted percentages; twos and threes keep their own rates
      const tpm = tpa * tpp / 100, twoA = fga - tpa, twoP = fga > 0 && b.fgm != null && b.tpm != null && twoA > 0 ? Math.min(0.8, Math.max(0.3, (b.fgm - b.tpm) / Math.max(0.1, (b.fga - b.tpa)))) * Math.sqrt(offK) : fgp / 100;
      const fgm = tpm + twoA * twoP, ftm = fta * ftp / 100;
      const oreb = (b.oreb || 0) * vol * orbK, dreb = (b.dreb || 0) * vol * drbK;
      x.l = { min, fga, fgm, tpa, tpm, fta, ftm, oreb, dreb, reb: oreb + dreb, ast: (b.apg || 0) * vol * Math.sqrt(offK),
        stl: b.stl * vol, blk: b.blk * vol, tov: b.tov * vol * tovK, pts: 2 * (fgm - tpm) + 3 * tpm + ftm };
    });
    // 0-10 projected game rating: Hollinger game score on the projected line, on the same scale
    // as the game reports (5.0 + 0.135·GS), so a preview reads like the box score it predicts
    const gs = l => l.pts + 0.4 * l.fgm - 0.7 * l.fga - 0.4 * (l.fta - l.ftm) + 0.7 * l.oreb + 0.3 * l.dreb + l.stl + 0.7 * l.ast + 0.7 * l.blk - l.tov;
    rows.forEach(x => { x.l.gs = gs(x.l); x.l.rtg = Math.max(2, Math.min(10, Math.round((5 + 0.135 * x.l.gs) * 10) / 10)); });
    // coherence: the rotation's points add up to the projected team score (only when the roster is
    // reasonably complete — a missing star would otherwise inflate everyone else)
    const sumMin = rows.reduce((s, x) => s + x.l.min, 0), sumPts = rows.reduce((s, x) => s + x.l.pts, 0);
    let scaleK = 1;
    if (ctx.score && sumMin >= 170 && sumPts > 0) scaleK = Math.max(0.8, Math.min(1.25, ctx.score / sumPts));
    rows.forEach(x => { ['pts', 'fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm'].forEach(k => { x.l[k] *= scaleK; }); });
    // "vs avg": the matchup's effect only. Season projections are drawn up player by player, so a
    // roster of scorers can add to more points than the team will score in a typical game; the
    // baseline is each player's season number scaled to the team's own projected points per game,
    // and the delta is what THIS pace / defense / spread does on top of that.
    const seasonPts = E && E.o && E.t ? E.o * E.t / 100 : null, sumPpg = rows.reduce((s, x) => s + (x.b.ppg || 0), 0);
    const rosterK = seasonPts && sumPpg > 0 ? Math.max(0.7, Math.min(1.3, seasonPts / sumPpg)) : 1;
    rows.forEach(x => { x.l.base = (x.b.ppg || 0) * rosterK; x.l.dPts = x.l.pts - x.l.base; });
    // re-grade after the score scaling
    rows.forEach(x => { x.l.gs = gs(x.l); x.l.rtg = Math.max(2, Math.min(10, Math.round((5 + 0.135 * x.l.gs) * 10) / 10)); });
    return { rows, paceK, offK, starterK, scaleK, sumMin, rosterK, seasonPts, sumPpg };
  }

  // ── the season so far, both ends, against the rest of D-I ─────────────────
  const MIN_G = 5;
  // hi: 1 = more is better for the offense, -1 = less is. `out`: [what the offense is doing, how it reads]
  const MET = [
    { k: 'pp', l: 'Points per 100', hi: 1, tip: 'Points per 100 possessions, adjusted for opponents and venue' },
    { k: 'efg', l: 'Effective FG%', hi: 1, tip: 'Field-goal percentage with threes counted 1.5 times' },
    { k: 'p2', l: '2-point %', hi: 1, tip: 'Two-point shooting', out: ['inside the arc', (a, b, x, y) => `${a} makes ${x} of its twos. ${b} allows ${y}.`] },
    { k: 'p3', l: '3-point %', hi: 1, tip: 'Three-point shooting', out: ['from three', (a, b, x, y) => `${a} makes ${x} of its threes. ${b} allows ${y}.`] },
    { k: 'to', l: 'Turnover %', hi: -1, tip: 'Turnovers per 100 possessions', out: ['holding on to the ball', (a, b, x, y) => `${a} turns it over on ${x} of its possessions. ${b} forces one on ${y}.`] },
    { k: 'or', l: 'Off. rebound %', hi: 1, tip: 'Share of missed shots the offense gets back', out: ['on the offensive glass', (a, b, x, y) => `${a} gets back ${x} of its misses. ${b} gives up ${y}.`] },
    { k: 'ft', l: 'Free throw rate', hi: 1, tip: 'Free throws tried per 100 shots', raw: 1, out: ['getting to the line', (a, b, x, y) => `${a} shoots ${x} free throws per 100 shots. ${b} allows ${y}.`] }];
  function realNums(full) {
    const T = g.TDCReal && g.TDCReal.teamRaw(full); if (!T || !T.opp || !(T.g >= MIN_G)) return null;
    const o = T.opp, a = T.adj || {}, poss = x => x.fga - x.oreb + x.tov + .475 * x.fta, pc = (x, y) => y > 0 ? 100 * x / y : null;
    const side = (x, reb, pp) => ({ pp: pp == null ? null : +pp, efg: pc(x.fgm + .5 * x.tpm, x.fga), p2: pc(x.fgm - x.tpm, x.fga - x.tpa), p3: pc(x.tpm, x.tpa), to: pc(x.tov, poss(x)), or: pc(x.oreb, x.oreb + reb), ft: pc(x.fta, x.fga) });
    return { o: side(T, o.dreb, a.o), d: side(o, T.dreb, a.d), t: a.t == null ? null : +a.t };
  }
  function projNums(full) {
    const E = _eff && _eff.teams && _eff.teams[full]; if (!E) return null; const f = E.ff || {};
    return { o: { pp: E.o, efg: f.oeFG, to: f.oTOV, or: f.oORB, ft: f.oFTr }, d: { pp: E.d, efg: f.deFG, to: f.dTOV, or: f.dDRB != null ? 100 - f.dDRB : null }, t: E.t };
  }
  function pool(real) {
    const P = (real ? Object.keys(BY) : Object.keys(_eff && _eff.teams || {})).map(real ? realNums : projNums).filter(Boolean), memo = {};
    const dist = (end, k) => memo[end + k] || (memo[end + k] = (() => { const v = P.map(x => end === 't' ? x.t : x[end][k]).filter(x => x != null && isFinite(x)), m = v.reduce((s, x) => s + x, 0) / (v.length || 1);
      return { v, m, sd: Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length || 1)) || 1 }; })());
    return { n: P.length, dist, rank: (end, k, x, hi) => 1 + dist(end, k).v.filter(y => hi > 0 ? y > x + 1e-9 : y < x - 1e-9).length };   // 1 = best in D-I at that end's job
  }
  const heat = (r, n) => { const p = r / n; return p <= .1 ? 'c4' : p <= .3 ? 'c3' : p <= .5 ? 'c2' : p <= .8 ? 'c1' : 'c0'; };
  // X's offense against Y's defense, one row per stat
  function clash(PL, X, Y, nx, ny) {
    return MET.map(m => { const a = nx.o[m.k], b = ny.d[m.k]; if (a == null || b == null || !isFinite(a) || !isFinite(b)) return null;
      const O = PL.dist('o', m.k), Df = PL.dist('d', m.k);
      return { m, X, Y, a, b, ra: PL.rank('o', m.k, a, m.hi), rb: PL.rank('d', m.k, b, -m.hi), avg: O.m, edge: m.hi * ((a - O.m) / O.sd + (b - Df.m) / Df.sd) }; }).filter(Boolean);
  }
  const show = (m, v) => m.k === 'pp' || m.raw ? f1(v) : f1(v) + '%';
  function clashTable(R, X, Y, n) {
    const c = (v, r) => `<td class="${heat(r, n)}">${v}<small>${ord(r)}</small></td>`;
    const edge = r => Math.abs(r.edge) < .75 ? '<span class="ev">Even</span>' : crest(r.edge > 0 ? X : Y, 'pv-l', 40) + `<span class="en">${esc(sn(r.edge > 0 ? X : Y))}</span>`;
    return `<div><h3>${crest(X, 'pv-l', 40)}When ${esc(sn(X))} has the ball</h3><div class="sheet-wrap"><table class="sheet pv-c"><thead><tr><th class="l">Stat</th><th>${esc(sn(X))} offense</th><th>${esc(sn(Y))} defense</th><th title="Division I average">D-I avg</th><th class="l">Edge</th></tr></thead><tbody>${
      R.map(r => `<tr><td class="l" title="${esc(r.m.tip)}">${r.m.l}</td>${c(show(r.m, r.a), r.ra)}${c(show(r.m, r.b), r.rb)}<td class="dim">${show(r.m, r.avg)}</td><td class="l"><span class="pv-e">${edge(r)}</span></td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function standouts(rows) {
    return rows.filter(r => r.m.out && Math.abs(r.edge) >= .75).sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge)).slice(0, 3).map(r => { const T = r.edge > 0 ? r.X : r.Y;
      return `<li>${crest(T, 'pv-lg', 64)}<div><b>${esc(sn(r.X))} ${r.m.out[0]}</b><span><em>${esc(sn(T))} has the edge.</em> ${esc(r.m.out[1](sn(r.X), sn(r.Y), `${show(r.m, r.a)} (${ord(r.ra)})`, `${show(r.m, r.b)} (${ord(r.rb)})`))}</span></div></li>`; }).join('');
  }

  // ── the price: line, win chance and total from the schedule engine (the Scores card's numbers) ──
  async function priceOf(G) {
    if (G.price) return G.price;
    if (!g.TDCSched || !g.TDCSched.lineFor) return null;
    return g.TDCSched.lineFor({ id: G.id, date: G.day, home: G.home.name, away: G.away.name, neutral: G.neutral }).catch(() => null);
  }
  function scoreOf(P) {
    if (!P || P.total == null) return null;
    let h = Math.round((P.total + P.margin) / 2), a = Math.round((P.total - P.margin) / 2); if (h === a) { if (P.margin >= 0) h++; else a++; }
    return { h, a };
  }

  // ── page ──────────────────────────────────────────────────────────────────
  const CSS = `
  .pv{font:500 14px/1.4 var(--font);color:var(--text);} .pv *{box-sizing:border-box;} .pv a{color:inherit;text-decoration:none;}
  .pv .tcx{--tcr:var(--tcl);} [data-theme="dark"] .pv .tcx{--tcr:var(--tcd);}
  .pv-nl{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--bg3);border:1px solid var(--border2);font:700 12px/1 var(--font);color:var(--text3);}
  .pv-p,.pv .sheet-wrap{background:var(--panel);border:1px solid var(--border);border-radius:var(--r);}
  .pv-hd{overflow:hidden;} .pv-tp{display:flex;height:4px;} .pv-tp i{flex:1;background:var(--tcr);} .pv-b{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;}
  .pv-t{display:flex;align-items:center;gap:18px;padding:24px 28px 22px;min-width:0;height:100%;} .pv-t.h{flex-direction:row-reverse;text-align:right;}
  .pv-t .big{width:72px;height:72px;object-fit:contain;flex-shrink:0;} .pv-t .big.pv-nl{font-size:28px;} .pv-t > div{min-width:0;}
  .pv-t .nm{font:800 27px/1.15 var(--font);letter-spacing:-.03em;} .pv-t .rk{font:700 15px/1 var(--font);letter-spacing:0;color:var(--text3);margin-right:7px;vertical-align:3px;} .pv-t .sub{font-size:13.5px;color:var(--text2);margin-top:4px;}
  .pv-m{text-align:center;padding:14px 10px;} .pv-m b{display:block;font:800 21px/1.2 var(--font);letter-spacing:-.02em;white-space:nowrap;} .pv-m span{display:block;font-size:13px;line-height:1.45;color:var(--text3);} .pv-m span.d{color:var(--text2);font-weight:600;}
  .pv-w{padding:0 28px 18px;} .pv-w .lb{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--text2);margin-bottom:6px;} .pv-w .lb b{font-weight:800;color:var(--text);font-variant-numeric:tabular-nums;} .pv-w .lb span:nth-child(2){color:var(--text3);}
  .pv-w .br{display:flex;gap:3px;height:9px;} .pv-w .br i{display:block;border-radius:3px;background:var(--tcr);min-width:4px;}
  .pv-n{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--border);border-top:1px solid var(--border);} .pv-n div{background:var(--panel);padding:12px 18px 13px;min-width:0;}
  .pv-n b{display:block;font:800 20px/1.2 var(--font);letter-spacing:-.02em;font-variant-numeric:tabular-nums;} .pv-n .l{display:block;font-size:12.5px;font-weight:600;color:var(--text2);margin-top:1px;} .pv-n .s{display:block;font-size:12.5px;line-height:1.4;color:var(--text3);margin-top:2px;}
  .pv-s{display:flex;align-items:baseline;justify-content:space-between;gap:4px 14px;flex-wrap:wrap;margin:26px 0 10px;} .pv-s h2{font:800 17px/1.3 var(--font)!important;letter-spacing:-.02em;color:var(--text);margin:0;} .pv-s span{font-size:12.5px;color:var(--text3);}
  .pv h3{display:flex;align-items:center;gap:7px;font:700 14px/1.3 var(--font);color:var(--text2);margin:0 0 8px;} .pv h3 small{font:500 12.5px/1.3 var(--font);color:var(--text3);margin-left:auto;}
  .pv-l{width:20px;height:20px;object-fit:contain;flex-shrink:0;} .pv-l.pv-nl{font-size:10px;} .pv-lg{width:30px;height:30px;object-fit:contain;flex-shrink:0;}
  .pv-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;} .pv-2 > *{min-width:0;} .pv-2 > :only-child{grid-column:1 / -1;} .pv b.pos{color:var(--green);} .pv b.neg{color:var(--red);} .pv-2 + .pv-2{margin-top:16px;} .pv-2 .pv-s{margin-top:0;} .pv-2.top{margin-top:26px;}
  /* season leaders, face to face */
  .pv-v{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px;padding:9px 14px;} .pv-v + .pv-v{border-top:1px solid var(--border);} .pv-v .k{font-size:12.5px;color:var(--text3);text-align:center;min-width:64px;}
  .pv-v .x{display:flex;align-items:center;gap:10px;min-width:0;} .pv-v .x.h{flex-direction:row-reverse;text-align:right;} .pv-v .x > span:last-child{min-width:0;} .pv-v .x b{display:block;font:800 18px/1.2 var(--font);letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--text3);} .pv-v .x.up b{color:var(--text);}
  .pv-v .x em{display:block;font:600 13px/1.3 var(--font);color:var(--text2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} .pv-f{width:44px;height:44px;border-radius:50%;object-fit:cover;object-position:top;background:var(--bg3);border:2px solid var(--tcr,var(--border2));flex-shrink:0;} .pv-f.nf{object-fit:contain;object-position:center;padding:6px;}
  .pv-a{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 16px;height:36px;font-variant-numeric:tabular-nums;} .pv-a + .pv-a{border-top:1px solid var(--border);} .pv-a.hd{height:42px;font-weight:700;font-size:13.5px;} .pv-a.hd span{display:flex;align-items:center;gap:7px;min-width:0;} .pv-a.hd > span:last-child{justify-content:flex-end;} .pv-a.hd .pv-nl{justify-content:center;}
  .pv-a > :last-child{text-align:right;} .pv-a .k{font-size:13px;color:var(--text3);text-align:center;} .pv-a .n{font-size:14.5px;font-weight:500;color:var(--text3);} .pv-a .n.rec{font-weight:600;color:var(--text);} .pv-a .n.up{font-weight:800;color:var(--text);}
  .pv-a.one{grid-template-columns:1fr auto;} .pv-a.one .k{text-align:left;color:var(--text2);}
  .pv .pv-1{display:flex;align-items:center;gap:11px;padding:8px 16px 8px 13px;} .pv-1 + .pv-1{border-top:1px solid var(--border);} .pv-1 > span{flex:1;min-width:0;} .pv-1 em{display:block;font:600 14px/1.3 var(--font);} .pv-1 small{display:block;font-size:12.5px;color:var(--text3);} .pv-1 b{font:800 18px/1.2 var(--font);letter-spacing:-.02em;font-variant-numeric:tabular-nums;}
  /* tables */
  .pv .sheet-wrap{--bg:var(--panel);max-height:none;overflow:auto;} .pv .sheet{font-size:13px;width:100%;} .pv .sheet thead th{font-size:11.5px;padding:9px 8px;white-space:nowrap;} .pv .sheet tbody td{padding:7px 8px;white-space:nowrap;} .pv .sheet tbody tr:last-child td{border-bottom:0;} .pv .sheet :is(th,td).l{padding-left:12px;}
  .pv .sheet td small{font-size:11.5px;font-weight:500;color:var(--text3);margin-left:6px;} .pv .sheet td:is(.c0,.c1,.c2,.c3,.c4) small{color:var(--text2);} .pv .sheet tfoot td{padding:9px 8px;font-weight:800;text-align:right;background:var(--panel);border-top:1px solid var(--border2);white-space:nowrap;} .pv .sheet tfoot td.l{text-align:left;}
  .pv .pv-rt{font-size:13.5px;} .pv .pv-rt tbody tr:nth-child(even) td{background:none;} .pv .pv-rt.freeze tbody tr:nth-child(even) td:first-child{background:var(--bg);} .pv .pv-rt td.hi{color:var(--accent);font-weight:800;} .pv .pv-rt tr.band td{padding:6px 8px;border-right:0;background:var(--bg3)!important;font:700 12.5px/1.3 var(--font);color:var(--text2);}
  .pv .pv-rt :is(th,td){padding-left:6px!important;padding-right:6px!important;} .pv .pv-rt :is(th,td).l{padding-left:12px!important;} .pv-rt .pv-pl{gap:8px;} .pv-rt .pv-pl .pv-f{width:30px;height:30px;} .pv .pv-rt .pv-pl a{font-size:13px;} .pv-rt .pv-pl > div{max-width:154px;}
  .pv .pv-c thead th:not(.l){white-space:normal;line-height:1.3;} .pv .pv-c :is(th,td){padding-left:7px;padding-right:7px;}
  .pv-e{display:flex;align-items:center;gap:6px;font-weight:600;} .pv-e .ev{font-weight:500;color:var(--text3);} .pv-r td.up{font-weight:800;color:var(--text);}
  .pv-pl{display:flex;align-items:center;gap:9px;min-width:0;} .pv-pl .pv-f{width:32px;height:32px;} .pv-pl .pv-f.nf{padding:4px;} .pv-pl > div{min-width:0;} .pv .sheet .pv-pl a{display:block;font-weight:700;font-size:13.5px;line-height:1.3;color:var(--text);overflow:hidden;text-overflow:ellipsis;} .pv-pl span.b{display:block;font-size:12px;line-height:1.35;color:var(--text3);font-weight:500;}
  .pv .sheet tr.bench td{border-top:2px solid var(--border2);} .pv .sheet td.pos{color:var(--green);} .pv .sheet td.neg{color:var(--red);}
  .pv-i{font-size:13px;line-height:1.45;color:var(--text2);margin-top:9px;} .pv-i b{color:var(--text);} .pv-i .o{color:var(--red);font-weight:700;}
  .pv-o{list-style:none;margin:0 0 16px;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;} .pv-o em{font-style:normal;font-weight:600;color:var(--text);} .pv-o li{display:flex;gap:12px;padding:13px 15px;background:var(--panel);border:1px solid var(--border);border-radius:var(--r);} .pv-o b{display:block;font-size:14px;line-height:1.35;} .pv-o span:not(.pv-nl){display:block;font-size:13px;line-height:1.45;color:var(--text2);margin-top:3px;}
  /* lists of games */
  .pv-g{display:grid;grid-template-columns:22px 66px minmax(0,1fr) auto;align-items:center;gap:10px;padding:9px 14px;font-variant-numeric:tabular-nums;} .pv-g + .pv-g{border-top:1px solid var(--border);} .pv-g .w{font-weight:800;color:var(--green);} .pv-g .w.x{color:var(--red);} .pv-g .sc{font-weight:700;} .pv-g .op{display:flex;align-items:center;gap:7px;min-width:0;} .pv-g .op em{font:500 13px/1 var(--font);color:var(--text3);width:15px;flex-shrink:0;} .pv-g .op span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} .pv-g small,.pv-x small{font-size:12.5px;color:var(--text3);white-space:nowrap;}
  .pv-x{display:grid;grid-template-columns:22px minmax(0,1fr) auto;align-items:center;gap:10px;padding:9px 14px;font-variant-numeric:tabular-nums;} .pv-x + .pv-x{border-top:1px solid var(--border);} .pv-x span{color:var(--text3);} .pv-x span b{font-weight:700;color:var(--text);}
  .pv-seg{display:inline-flex;gap:2px;padding:3px;border-radius:9px;background:var(--bg3);} .pv-seg button{appearance:none;border:0;border-radius:7px;background:none;padding:8px 13px;font:600 12.5px/1 var(--font);color:var(--text2);cursor:pointer;} .pv-seg button.on{background:var(--accent);color:var(--accent-on);}
  .pv .ns{display:none;} .pv-lk{display:flex;justify-content:center;padding:20px 16px;} .pv-lk .tdc-gate-card{max-width:440px;text-align:center;border:0;background:none;padding:6px;} .pv-0{padding:26px 18px;text-align:center;color:var(--text3);}
  @media(hover:hover){ .pv a:hover,.pv .sheet .pv-pl a:hover{color:var(--accent);} a.pv-g:hover,a.pv-x:hover{background:var(--bg3);color:inherit;} }
  @media(max-width:1000px){ .pv-g{grid-template-columns:18px 58px minmax(0,1fr) auto;gap:8px;padding:9px 12px;font-size:13.5px;} .pv-g .op span:last-child{white-space:normal;line-height:1.25;} .pv-2:not(.k){grid-template-columns:minmax(0,1fr);} .pv-2:not(.k) .pv-s{margin-top:8px;} .pv-o{grid-template-columns:minmax(0,1fr);gap:8px;} }
  @media(max-width:640px){
    .pv .nf{display:none;} .pv .ns{display:inline;} .pv-2.k{grid-template-columns:minmax(0,1fr);} .pv-b{grid-template-columns:minmax(0,1fr) minmax(0,1fr);} .pv-m{grid-column:1 / -1;grid-row:2;padding:0 12px 14px;} .pv-m b{font-size:18px;} .pv-m b,.pv-m span{display:inline;} .pv-m span::before{content:" · ";} .pv-m b{font:700 13.5px/1.5 var(--font);letter-spacing:0;} .pv-m span{font-size:13px;line-height:1.5;}
    .pv-t{flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:9px;padding:17px 14px 12px;} .pv-t.h{flex-direction:column;align-items:flex-end;} .pv-t .big{width:52px;height:52px;} .pv-t .nm{font-size:19px;} .pv-t .rk{font-size:12.5px;margin-right:5px;vertical-align:2px;} .pv-t .sub{font-size:12.5px;margin-top:2px;}
    .pv-w{padding:0 14px 14px;} .pv-n{grid-template-columns:1.2fr .86fr 1.14fr;} .pv-n div{padding:9px 5px 10px 11px;} .pv-n b{font-size:17px;} .pv-n .l,.pv-n .s{font-size:12px;} .pv-s{margin:22px 0 8px;} .pv-2.top{margin-top:22px;} .pv-v{padding:8px;gap:4px;} .pv-v .k{min-width:54px;font-size:12px;} .pv-v .x{gap:7px;} .pv-v .x b{font-size:16px;} .pv-v .x em{font-size:12.5px;letter-spacing:-.025em;} .pv-f{width:34px;height:34px;}
    .pv .sheet{font-size:12.5px;} .pv .sheet :is(th,td).l{padding-left:10px;} .pv .sheet thead th,.pv .sheet tbody td,.pv .sheet tfoot td{padding-left:6px;padding-right:6px;} .pv-c .en{display:none;} .pv :is(.pv-c,.pv-r) td small{display:block;margin:0;} .pv .pv-c :is(th,td){padding-left:4px!important;padding-right:4px!important;} .pv .pv-c :is(th,td).l:first-child{padding-left:9px!important;} .pv .pv-c :is(th,td):last-child{padding-right:8px!important;} .pv .pv-c thead th{letter-spacing:0;font-size:11px;} .pv-x{padding:9px 11px;gap:8px;font-size:13.5px;}
    .pv-pl .pv-f{width:28px;height:28px;} .pv-pl > div{max-width:134px;} .pv-seg button{padding:9px 12px;}
  }`;
  function css() { if (document.getElementById('pv-css')) return; const s = document.createElement('style'); s.id = 'pv-css'; s.textContent = CSS; document.head.appendChild(s); }

  const ET = 'America/New_York', dayOf = d => new Date(d).toLocaleDateString('en-CA', { timeZone: ET }), noon = d => new Date(d + 'T12:00:00');
  const md = d => noon(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), mdy = d => noon(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  function whenOf(G) {
    const t = dayOf(Date.now()), n = Math.round((noon(G.day) - noon(t)) / 864e5), wd = noon(G.day).toLocaleDateString('en-US', { weekday: 'short' });
    const off = /postpon|cancel|delay|suspend/i.test(G.detail || ''), at = G.date && new Date(G.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ET });
    const time = off ? G.detail : G.time || (at && at !== '12:00 AM' && !/TB[DA]/.test(G.detail || '') ? at + ' ET' : 'Time TBA');   // ESPN stores midnight when no time is set
    return { time, day: (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : wd) + ', ' + md(G.day) };
  }
  // what ESPN's summary calls a game -> what the page needs
  const norm = x => ({ id: x.id, date: x.date, day: dayOf(x.date), detail: x.detail, neutral: x.neutral, conf: x.conf, venue: x.venue, tv: x.tv, note: x.note, home: { name: x.home.name, rec: x.home.record }, away: { name: x.away.name, rec: x.away.record } });

  function mount(host, game) {
    css();
    let G = game.day ? game : norm(game), PR = null, SEASON_G = [];
    const S = k => host.querySelector(`[data-s="${k}"]`), put = (k, html) => { const e = S(k); if (e) { e.innerHTML = html; e.hidden = !html; } };
    host.innerHTML = `<div class="pv" data-nobio data-fit-keep>${['head', 'top', 'match', 'rot', 'form', 'met', 'lines'].map(k => `<div data-s="${k}"${k === 'head' ? '' : ' hidden'}></div>`).join('')}</div>`;
    const title = () => { document.title = `${sn(G.away.name)} ${G.neutral ? 'vs' : 'at'} ${sn(G.home.name)}: Preview — The Depth Chart`; };

    const recOf = t => { if (t.rec) return t.rec; const F = finals(t.name); return F.length ? `${F.filter(x => x.won).length}-${F.filter(x => !x.won).length}` : ''; };
    function head() {
      const w = whenOf(G), H_ = G.home.name, A_ = G.away.name, sc = scoreOf(PR), fav = PR && (PR.margin >= 0 ? H_ : A_);
      const side = (t, c) => { const r = BY[t.name], rk = r && r.rank; return `<div class="pv-t ${c}">${crest(t.name, 'big', 160)}<div><div class="nm">${rk ? `<span class="rk" title="Our power ranking">${rk}</span>` : ''}${teamA(t.name, esc(sn(t.name)))}</div><div class="sub">${[recOf(t), r && r.conf].filter(Boolean).map(esc).join(' · ')}</div></div></div>`; };
      const where = [G.note || G.event, G.tv, G.venue || (G.neutral ? 'Neutral site' : `at ${sn(H_)}`)].filter(Boolean);
      const ph = PR ? 100 * PR.p : null;
      put('head', `<section class="pv-p pv-hd"><h1 class="pv-sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);">${esc(sn(A_))} ${G.neutral ? 'vs' : 'at'} ${esc(sn(H_))}</h1>
        <div class="pv-tp" aria-hidden="true"><i class="tcx" style="${tcs(A_)}"></i><i class="tcx" style="${tcs(H_)}"></i></div><div class="pv-b">${side(G.away, 'a')}<div class="pv-m"><b>${esc(w.time)}</b><span class="d">${esc(w.day)}</span>${where.map(x => `<span>${esc(x)}</span>`).join('')}</div>${side(G.home, 'h')}</div>
        ${PR ? `<div class="pv-w"><div class="lb"><b>${pctTxt(100 - ph)}</b><span>Win chance</span><b>${pctTxt(ph)}</b></div><div class="br" role="img" aria-label="${esc(sn(H_))} ${pctTxt(ph)} to win, ${esc(sn(A_))} ${pctTxt(100 - ph)}"><i class="tcx" style="${tcs(A_)};width:${100 - ph}%"></i><i class="tcx" style="${tcs(H_)};width:${ph}%"></i></div></div>
        <div class="pv-n"><div><b>${sc ? `${sc.a}–${sc.h}` : '—'}</b><span class="l">Projected score</span><span class="s">${sc ? `${esc(sn(fav))} by ${Math.abs(sc.h - sc.a)}` : ''}</span></div>
          <div><b>${Math.abs(PR.margin) < .05 ? 'Even' : '−' + Math.abs(PR.margin).toFixed(1)}</b><span class="l">Our line</span><span class="s">${esc(sn(fav))}</span></div>
          <div><b>${PR.total != null ? PR.total.toFixed(1) : '—'}</b><span class="l">Total points</span><span class="s">${PR.pace ? Math.round(PR.pace) + ' possessions' : ''}</span></div></div>` : ''}</section>`);
      title();
    }

    // a team's finished games this season, newest first
    function finals(full) {
      return SEASON_G.filter(x => x.status === 'STATUS_FINAL' && x.home_score != null && (x.home === full || x.away === full) && +x.home_score !== +x.away_score).map(x => { const h = x.home === full;
        return { id: x.id, date: x.date, opp: h ? x.away : x.home, me: h ? +x.home_score : +x.away_score, them: h ? +x.away_score : +x.home_score, won: h ? +x.home_score > +x.away_score : +x.away_score > +x.home_score, at: x.neutral || h ? 'vs' : 'at', where: x.neutral ? 'N' : h ? 'H' : 'A' }; });
    }
    const rk = n => { const r = rankOf(n); return r && r <= 100 ? `${r} ` : ''; };

    function top(LN, OUT) {
      const [A, B] = [G.away.name, G.home.name], ta = g.TDCReal && g.TDCReal.team(A), tb = g.TDCReal && g.TDCReal.team(B), box = [];
      const lead = (full, k) => { const T = g.TDCReal.team(full), L = (LN[full] || []).filter(p => p.gp >= Math.max(2, T.gp * .5) && p[k] != null && !OUT.has(String(p.id))); return L.sort((x, y) => y[k] - x[k] || y.mpg - x.mpg)[0] || null; };
      const KEY = [['ppg', 'Points'], ['rpg', 'Rebounds'], ['apg', 'Assists'], ['tpm', 'Threes'], ['stl', 'Steals'], ['blk', 'Blocks']], hd = full => `<h3>${crest(full, 'pv-l', 40)}${esc(sn(full))}</h3>`;
      const solo = full => { const rows = KEY.map(([k, l]) => { const p = lead(full, k); return p ? `<a class="pv-1 tcx" style="${tcs(full)}" href="${esc(playerHref(p, full))}">${face(p.id, full, 'pv-f', 120)}<span><em>${two(p.n)}</em><small>${l}</small></span><b>${p[k].toFixed(1)}</b></a>` : ''; }).join('');
        if (rows) box.push(`<div><div class="pv-s"><h2>Season leaders</h2><span>per game</span></div>${hd(full)}<div class="pv-p">${rows}</div></div>`); };
      if (ta && tb) {
        const rows = KEY.map(([k, l]) => { const a = lead(A, k), b = lead(B, k); if (!a || !b) return '';
          const x = (p, full, c, up) => `<a class="x ${c}${up ? ' up' : ''} tcx" style="${tcs(full)}" href="${esc(playerHref(p, full))}">${face(p.id, full, 'pv-f', 120)}<span><b>${p[k].toFixed(1)}</b><em>${two(p.n)}</em></span></a>`;
          return `<div class="pv-v">${x(a, A, 'a', a[k] >= b[k])}<span class="k">${l}</span>${x(b, B, 'h', b[k] >= a[k])}</div>`; }).join('');
        if (rows) box.push(`<div><div class="pv-s"><h2>Season leaders</h2><span>per game</span></div><div class="pv-p">${rows}</div></div>`); else solo((LN[A] || []).length ? A : B);
        const av = [['ppg', 'Points', 1], ['opp_ppg', 'Points allowed', -1], ['fg_pct', 'Field goal %', 1, 1], ['tp_pct', 'Three-point %', 1, 1], ['ft_pct', 'Free throw %', 1, 1], ['rpg', 'Rebounds', 1], ['apg', 'Assists', 1], ['tovs', 'Turnovers', -1], ['stl', 'Steals', 1], ['blk', 'Blocks', 1]].map(([k, l, hi, pc]) => { const a = ta[k], b = tb[k]; if (a == null || b == null) return '';
          const c = (v, o) => `<span class="n${hi * (v - o) >= 0 ? ' up' : ''}">${v.toFixed(1)}${pc ? '%' : ''}</span>`; return `<div class="pv-a">${c(a, b)}<span class="k">${l}</span>${c(b, a)}</div>`; }).join('');
        box.push(`<div><div class="pv-s"><h2>Season averages</h2><span>per game</span></div><div class="pv-p"><div class="pv-a hd"><span>${crest(A, 'pv-l', 40)}${esc(sn(A))}</span><span></span><span>${esc(sn(B))}${crest(B, 'pv-l', 40)}</span></div>${av}</div></div>`);
      }
      // a school outside Division I has no numbers here: the other side's leaders and averages stand on their own
      else if (ta || tb) {
        const full = ta ? A : B, T = ta || tb; solo(full);
        const av = [['ppg', 'Points'], ['opp_ppg', 'Points allowed'], ['fg_pct', 'Field goal %', 1], ['tp_pct', 'Three-point %', 1], ['ft_pct', 'Free throw %', 1], ['rpg', 'Rebounds'], ['apg', 'Assists'], ['tovs', 'Turnovers'], ['stl', 'Steals'], ['blk', 'Blocks']].map(([k, l, pc]) => T[k] == null ? '' : `<div class="pv-a one"><span class="k">${l}</span><span class="n rec">${T[k].toFixed(1)}${pc ? '%' : ''}</span></div>`).join('');
        if (av) box.push(`<div><div class="pv-s"><h2>Season averages</h2><span>per game</span></div>${hd(full)}<div class="pv-p">${av}</div></div>`);
      }
      put('top', box.length ? `<div class="pv-2 top">${box.join('')}</div>` : '');
    }

    // who plays: last game's starters on top, then the bench by minutes
    function rotation(LN, ST, RO, OUT) {
      const col = full => { const L = LN[full] || []; if (!L.length) return ''; const T = g.TDCReal.team(full), st = ST[full] || [], order = p => { const i = st.indexOf(String(p.id)); return i < 0 ? 9 : 0; };
        const bio = {}; (RO[full] || []).forEach(p => { const b = [p.position, p.height, yr(p.class_year)].filter(Boolean).join(' · '); if (p.espn_id != null) bio[p.espn_id] = b; bio[nk(p.name)] = b; });
        const rows = L.filter(p => !OUT.has(String(p.id)) && (st.includes(String(p.id)) || (p.mpg >= 8 && p.gp >= T.gp * .3))).sort((a, b) => order(a) - order(b) || b.mpg - a.mpg).slice(0, 10), nS = rows.filter(p => order(p) === 0).length;
        const n = v => v == null ? '—' : v.toFixed(1), band = t => `<tr class="band"><td class="l">${t}</td><td colspan="9"></td></tr>`;
        const hi = {}; ['ppg', 'rpg', 'apg'].forEach(k => { hi[k] = Math.max(...rows.map(p => +n(p[k]) || 0)); }); const top = (p, k) => +n(p[k]) > 0 && +n(p[k]) === hi[k] ? ' class="hi"' : '';
        return `<div><h3>${crest(full, 'pv-l', 40)}${esc(sn(full))}</h3><div class="sheet-wrap"><table class="sheet freeze pv-rt"><thead><tr><th class="l">Player</th><th title="Games played">G</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>Stl</th><th>Blk</th><th>FG%</th><th>3P%</th></tr></thead><tbody>${
          rows.map((p, i) => `${nS && !i ? band('Last game’s starters') : nS && i === nS ? band('Bench') : ''}<tr><td class="l nm"><div class="pv-pl tcx" style="${tcs(full)}">${face(p.id, full, 'pv-f', 96)}<div><a href="${esc(playerHref(p, full))}">${two(p.n)}</a><span class="b">${esc(bio[p.id] || bio[nk(p.n)] || '')}</span></div></div></td><td class="dim">${p.gp}</td><td>${n(p.mpg)}</td><td${top(p, 'ppg')}>${n(p.ppg)}</td><td${top(p, 'rpg')}>${n(p.rpg)}</td><td${top(p, 'apg')}>${n(p.apg)}</td><td>${n(p.stl)}</td><td>${n(p.blk)}</td><td>${n(p.fg_pct)}</td><td>${p.tpa * p.gp >= 1 ? n(p.tp_pct) : '—'}</td></tr>`).join('')}</tbody></table></div>${injuries(full, RO[full])}</div>`; };
      const a = col(G.away.name), b = col(G.home.name), st = [G.away.name, G.home.name].some(t => (ST[t] || []).length);
      put('rot', a || b ? `<div class="pv-s"><h2>Rotations</h2><span>season averages</span></div><div class="pv-2">${a}${b}</div>` : '');
    }
    const isOut = p => !!p.is_injured || /^(injured|out)$/i.test(p.hometown || '') || !!(g.TDCInjury && g.TDCInjury.isOut(p));
    function injuries(full, players) {
      const I = g.TDCInjury, L = players || [], tag = p => { const r = I && I.get(p); return `<b>${esc(p.name)}</b>${r ? ` (${esc(I.statusLabel(r).replace(' · ', ', ').toLowerCase())})` : ''}`; };
      const out = L.filter(isOut), hurt = L.filter(p => !isOut(p) && I && I.get(p));
      return (out.length ? `<p class="pv-i"><span class="o">Out:</span> ${out.map(tag).join(', ')}</p>` : '') + (hurt.length ? `<p class="pv-i"><span>Playing hurt:</span> ${hurt.map(tag).join(', ')}</p>` : '');
    }

    function form() {
      const col = full => { const F = finals(full); if (!F.length) return ''; let n = 1; while (n < F.length && F[n].won === F[0].won) n++;
        return `<div><h3>${crest(full, 'pv-l', 40)}${esc(sn(full))}<small>${n > 1 ? `${F[0].won ? 'Won' : 'Lost'} ${n} straight` : ''}</small></h3><div class="pv-p">${F.slice(0, 5).map(x => `<a class="pv-g" href="game.html?id=${enc(x.id)}"><span class="w${x.won ? '' : ' x'}">${x.won ? 'W' : 'L'}</span><span class="sc">${x.me}-${x.them}</span><span class="op"><em>${x.at}</em>${crest(x.opp, 'pv-l', 40)}<span>${rk(x.opp)}${esc(sn(x.opp))}</span></span><small>${md(x.date)}</small></a>`).join('')}</div></div>`; };
      const a = col(G.away.name), b = col(G.home.name);
      put('form', a || b ? `<div class="pv-s"><h2>Last five games</h2></div><div class="pv-2 k">${a}${b}</div>` : '');
    }
    function meetings(MT) {
      const [A, B] = [G.away.name, G.home.name], M = MT.filter(x => x.status === 'STATUS_FINAL' && x.home_score != null && +x.home_score !== +x.away_score && String(x.id) !== String(G.id)), box = []; let common = '';
      if (M.length) {
        const won = t => M.filter(x => (+x.home_score > +x.away_score ? x.home : x.away) === t).length, a = won(A), b = won(B), y = M[M.length - 1].season_year;
        const lead = a === b ? `Tied ${a}-${b}` : `${sn(a > b ? A : B)} ${M.length === 1 ? 'won it' : `leads ${Math.max(a, b)}-${Math.min(a, b)}`}`;
        box.push(`<div><div class="pv-s"><h2>Past meetings</h2><span>${esc(lead)}${M.length > 1 ? ` since ${y - 1}-${String(y).slice(2)}` : ''}</span></div><div class="pv-p">${M.slice(0, 6).map(x => { const hw = +x.home_score > +x.away_score, W = hw ? x.home : x.away, L = hw ? x.away : x.home;
          return `<a class="pv-x" href="game.html?id=${enc(x.id)}">${crest(W, 'pv-l', 40)}<span><b>${esc(sn(W))} ${Math.max(x.home_score, x.away_score)}</b>, ${esc(sn(L))} ${Math.min(x.home_score, x.away_score)}</span><small>${mdy(x.date)}</small></a>`; }).join('')}</div></div>`);
      }
      const fa = finals(A), fb = finals(B), rec = splits(fa, fb); if (rec) box.unshift(rec);
      const both = [...new Set(fa.map(x => x.opp))].filter(o => o !== B && fb.some(x => x.opp === o));
      if (both.length) {
        const res = (F, o) => F.filter(x => x.opp === o).map(x => `<a href="game.html?id=${enc(x.id)}"><b class="${x.won ? 'pos' : 'neg'}">${x.won ? 'W' : 'L'}</b> ${x.me}-${x.them}</a>`).join(', ');
        common = `<div><div class="pv-s"><h2>Common opponents</h2></div><div class="sheet-wrap"><table class="sheet pv-co"><thead><tr><th class="l">Opponent</th><th>${esc(sn(A))}</th><th>${esc(sn(B))}</th></tr></thead><tbody>${both.slice(0, 8).map(o => `<tr><td class="l"><span class="pv-e">${crest(o, 'pv-l', 40)}${rk(o)}${esc(sn(o))}</span></td><td>${res(fa, o)}</td><td>${res(fb, o)}</td></tr>`).join('')}</tbody></table></div></div>`;
      }
      if (common && box.length < 2) { box.push(common); common = ''; }
      put('met', (box.length ? `<div class="pv-2 k top">${box.join('')}</div>` : '') + common);
    }
    // where each team's wins and losses came from
    function splits(fa, fb) {
      if (!fa.length || !fb.length) return '';
      const wl = (F, t) => { const L = F.filter(t); return L.length ? `${L.filter(x => x.won).length}-${L.filter(x => !x.won).length}` : '—'; };
      const top = n => x => rankOf(x.opp) && rankOf(x.opp) <= n, R = [['Home', x => x.where === 'H'], ['Away', x => x.where === 'A'], ['Neutral site', x => x.where === 'N'], ['Against our top 50', top(50)], ['Against our top 100', top(100)], ['Decided by 5 or less', x => Math.abs(x.me - x.them) <= 5]];
      const rows = R.map(([l, t]) => { const a = wl(fa, t), b = wl(fb, t); return a === '—' && b === '—' ? '' : `<div class="pv-a"><span class="n rec">${a}</span><span class="k">${l}</span><span class="n rec">${b}</span></div>`; }).join('');
      return `<div><div class="pv-s"><h2>Records</h2></div><div class="pv-p"><div class="pv-a hd"><span>${crest(G.away.name, 'pv-l', 40)}${esc(sn(G.away.name))}</span><span></span><span>${esc(sn(G.home.name))}${crest(G.home.name, 'pv-l', 40)}</span></div>${rows}</div></div>`;
    }

    // ── paid ──
    function lock(k, title, o) {
      put(k, `<div class="pv-s"><h2>${title}</h2></div><div class="pv-p pv-lk"></div>`); S(k).querySelector('.pv-lk').appendChild(g.TDCGate.cardEl(o));
    }
    const allowed = async t => { if (!g.TDCGate) return true; if (!g.TDCGate.resolved()) await g.TDCGate.ready; return g.TDCGate.has(t); };
    function matchup(TL) {
      const [A, B] = [G.away.name, G.home.name], real = !!(realNums(A) && realNums(B)), nA = real ? realNums(A) : projNums(A), nB = real ? realNums(B) : projNums(B);
      if (!nA || !nB) return put('match', '');
      const PL = pool(real), r1 = clash(PL, A, B, nA, nB), r2 = clash(PL, B, A, nB, nA), out = standouts(r1.concat(r2)), RA = BY[A], RB = BY[B];
      const row = (l, a, b, up, tip) => a == null && b == null ? '' : `<tr><td class="l"${tip ? ` title="${tip}"` : ''}>${l}</td><td class="${up > 0 ? 'up' : ''}">${a == null ? '—' : a}</td><td class="${up < 0 ? 'up' : ''}">${b == null ? '—' : b}</td></tr>`;
      const cmp = (l, a, b, f, hi, end, k, tip) => a == null || b == null ? '' : row(l, f(a) + (k ? `<small>${ord(PL.rank(end, k, a, hi))}</small>` : ''), f(b) + (k ? `<small>${ord(PL.rank(end, k, b, hi))}</small>` : ''), hi ? Math.sign(hi * (a - b)) : 0, tip);
      const rest = d => d == null ? null : d <= 1 ? 'Played yesterday' : d + ' days', L = PR || {};
      const tbl = (title, rows) => rows ? `<div><h3>${title}</h3><div class="sheet-wrap"><table class="sheet pv-r"><thead><tr><th class="l">Stat</th><th>${esc(sn(A))}</th><th>${esc(sn(B))}</th></tr></thead><tbody>${rows}</tbody></table></div></div>` : '';
      const ratings = (RA && RB ? row('Power Rating', sg(RA.rating) + `<small>${ord(RA.rank)}</small>`, sg(RB.rating) + `<small>${ord(RB.rank)}</small>`, Math.sign(RA.rating - RB.rating), 'Points better than an average D-I team') : '') +
        cmp('Offense per 100', nA.o.pp, nB.o.pp, f1, 1, 'o', 'pp', 'Points scored per 100 possessions, adjusted for opponents') + cmp('Defense per 100', nA.d.pp, nB.d.pp, f1, -1, 'd', 'pp', 'Points allowed per 100 possessions, adjusted for opponents') + cmp('Tempo', nA.t, nB.t, f1, 0, 't', '', 'Possessions per 40 minutes') +
        row('Time since last game', rest(L.restA), rest(L.restH), 0) + (L.venue ? row('Home court', '', sg(L.venue) + ' points', 0, 'What playing at home is worth in our line') : '');
      const t = T => T && T.rows.length ? T.rows.reduce((s, x) => { Object.keys(s).forEach(k => { s[k] += x.l[k] || 0; }); return s; }, { fga: 0, fgm: 0, tpa: 0, tpm: 0, fta: 0, ftm: 0, oreb: 0, dreb: 0, tov: 0, ast: 0 }) : null, a = t(TL && TL.A), b = t(TL && TL.B);
      const ma = (m, n) => `${m.toFixed(1)} of ${n.toFixed(1)}<small>${n > 0 ? Math.round(100 * m / n) : 0}%</small>`;
      const box = a && b ? [['Threes', x => ma(x.tpm, x.tpa), x => x.tpm, 1], ['Twos', x => ma(x.fgm - x.tpm, x.fga - x.tpa), x => x.fgm - x.tpm, 1], ['Free throws', x => ma(x.ftm, x.fta), x => x.ftm, 1], ['Shots from three', x => Math.round(100 * x.tpa / (x.fga || 1)) + '%', x => 0, 0], ['Offensive rebounds', x => f1(x.oreb), x => x.oreb, 1], ['Defensive rebounds', x => f1(x.dreb), x => x.dreb, 1], ['Assists', x => f1(x.ast), x => x.ast, 1], ['Turnovers', x => f1(x.tov), x => x.tov, -1]]
        .map(([l, f, v, hi]) => row(l, f(a), f(b), Math.sign(hi * (v(a) - v(b))))).join('') : '';
      put('match', `<div class="pv-s"><h2>How they match up</h2><span>${real ? 'this season, with D-I ranks' : 'projected season, with D-I ranks'}</span></div>${out ? `<ul class="pv-o">${out}</ul>` : ''}<div class="pv-2">${clashTable(r1, A, B, PL.n)}${clashTable(r2, B, A, PL.n)}</div><div class="pv-2">${tbl('Ratings', ratings)}${tbl('Projected team stats', box)}</div>`);
    }
    function lines(TL) {
      const best = [...TL.A.rows, ...TL.B.rows].reduce((m, x) => !m || x.l.gs > m.l.gs ? x : m, null); if (!best) return put('lines', '');
      const ma = (m, a) => `${m.toFixed(1)}-${a.toFixed(1)}`, K = ['min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'tov'];
      const tbl = (T, full, i) => { if (!T.rows.length) return `<div class="pv-p pv-0" data-tm="${i}">No projected lines for ${esc(sn(full))} yet.</div>`; const s = Object.fromEntries(K.map(k => [k, T.rows.reduce((z, x) => z + (x.l[k] || 0), 0)]));
        return `<div class="sheet-wrap" data-tm="${i}"><table class="sheet freeze pv-pt"><thead><tr><th class="l">Player</th><th data-heat="1" title="Projected 0-10 game rating, the same scale as a finished box score">Rtg</th><th>Min</th><th data-heat="1">Pts</th><th title="Field goals made-attempted">FG</th><th title="Threes made-attempted">3P</th><th title="Free throws made-attempted">FT</th><th title="Offensive rebounds">OR</th><th title="Defensive rebounds">DR</th><th data-heat="1">Reb</th><th data-heat="1">Ast</th><th data-heat="-1">TO</th><th title="Points in this game against his usual game: what this pace and this defense do to him">vs usual</th></tr></thead><tbody>${T.rows.map(x => { const p = x.p, l = x.l, d = l.dPts;
          return `<tr><td class="l nm"><div class="pv-pl tcx" style="${tcs(full)}">${face(p.espn_id, full, 'pv-f', 96)}<div><a href="${esc(playerHref({ id: p.espn_id, n: p.name }, full))}">${two(p.name)}</a><span class="b">${x === best ? 'Best projected game' : esc([p.position, yr(p.class_year), x.b.src === 'last' || x.b.src === 'lastfit' ? 'from last season' : ''].filter(Boolean).join(' · '))}</span></div></div></td><td class="strong">${l.rtg.toFixed(1)}</td><td>${l.min.toFixed(0)}</td><td class="strong">${l.pts.toFixed(1)}</td><td>${ma(l.fgm, l.fga)}</td><td>${ma(l.tpm, l.tpa)}</td><td>${ma(l.ftm, l.fta)}</td><td>${l.oreb.toFixed(1)}</td><td>${l.dreb.toFixed(1)}</td><td>${l.reb.toFixed(1)}</td><td>${l.ast.toFixed(1)}</td><td>${l.tov.toFixed(1)}</td><td class="${d >= .5 ? 'pos' : d <= -.5 ? 'neg' : 'dim'}">${sg(+d.toFixed(1))}</td></tr>`; }).join('')}</tbody><tfoot><tr><td class="l">Team</td><td></td><td>${s.min.toFixed(0)}</td><td>${s.pts.toFixed(0)}</td><td>${ma(s.fgm, s.fga)}</td><td>${ma(s.tpm, s.tpa)}</td><td>${ma(s.ftm, s.fta)}</td><td>${s.oreb.toFixed(1)}</td><td>${s.dreb.toFixed(1)}</td><td>${s.reb.toFixed(1)}</td><td>${s.ast.toFixed(1)}</td><td>${s.tov.toFixed(1)}</td><td></td></tr></tfoot></table></div>`; };
      const [A, B] = [G.away.name, G.home.name];
      put('lines', `<div class="pv-s"><h2>Projected player lines</h2><div class="pv-seg" role="group" aria-label="Team"><button type="button" data-i="0">${esc(sn(A))}</button><button type="button" data-i="1">${esc(sn(B))}</button></div></div>${tbl(TL.A, A, 0)}${tbl(TL.B, B, 1)}`);
      const E = S('lines'), pick = i => { E.querySelectorAll('[data-tm]').forEach(x => { x.hidden = x.dataset.tm !== i; }); E.querySelectorAll('[data-i]').forEach(b => { const on = b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
      if (g.tdcSheetHeat) E.querySelectorAll('table').forEach(t => g.tdcSheetHeat(t));
      E.onclick = e => { const b = e.target.closest('[data-i]'); if (b) pick(b.dataset.i); }; pick(PR && PR.margin < 0 ? '0' : '1');   // opens on the favourite
    }

    async function fill() {
      const A = G.away.name, B = G.home.name, two = enc(`"${A}","${B}"`), q = n => enc(`"${n}"`);
      const D = g.TDC_RATINGS ? await g.TDC_RATINGS.get().catch(() => null) : null; (D && D.teams || []).forEach(t => { BY[t.full] = t; }); head();
      const season = get(`games?season_year=eq.2027&or=(home.in.(${two}),away.in.(${two}))&select=id,date,home,away,home_score,away_score,neutral,status&order=date.desc,id.desc&limit=120`);
      const past = get(`games?or=(and(home.eq.${q(A)},away.eq.${q(B)}),and(home.eq.${q(B)},away.eq.${q(A)}))&select=id,date,season_year,home,away,home_score,away_score,neutral,status&order=date.desc,id.desc&limit=100`);
      const five = get(`box_scores?team=in.(${two})&season_year=eq.2027&starter=is.true&select=game_id,team,espn_id&order=game_id.desc,espn_id.asc&limit=80`);
      const known = n => BY[n] ? roster(n) : Promise.resolve([]), rosters = Promise.all([known(A), known(B)]);
      priceOf(G).then(p => { PR = p; head(); });
      const fresh = g.TDCFresh && g.TDCFresh.load ? g.TDCFresh.load().catch(() => null) : null;
      SEASON_G = await season; head(); form(); past.then(meetings);
      const [ST_, RO_] = [await five, await rosters]; await (g.TDCReal ? g.TDCReal.ready : null); await fresh;
      const RO = { [A]: RO_[0], [B]: RO_[1] }, when = {}; SEASON_G.forEach(x => { when[x.id] = x.date; });
      const ST = {}, LN = {}; [A, B].forEach(t => { const L = ST_.filter(x => x.team === t && when[x.game_id]).sort((x, y) => when[y.game_id].localeCompare(when[x.game_id]) || y.game_id - x.game_id); ST[t] = L.filter(x => x.game_id === L[0].game_id).map(x => String(x.espn_id)); LN[t] = g.TDCReal && g.TDCReal.playersOf ? g.TDCReal.playersOf(t) : []; });
      const OUT = new Set([...RO[A], ...RO[B]].filter(isOut).map(p => String(p.espn_id)));
      top(LN, OUT); rotation(LN, ST, RO, OUT);
      // paid sections are worked out only for members: nothing hidden sits in the page for anyone else
      const [prem, pro] = [await allowed('premium'), await allowed('pro')];
      if (!PR) PR = await priceOf(G);
      if (!BY[A] || !BY[B] || !PR) return;   // a school outside Division I: nothing to compare or project, so nothing to sell either
      let TL = null;
      if (prem || pro) {
        await Promise.all([loadEff(), loadProj()]);
        const EA = _eff && _eff.teams[A] || null, EB = _eff && _eff.teams[B] || null, sc = scoreOf(PR) || {}, m = PR.margin, pace = PR.pace;
        TL = { A: teamLines(RO[A], EA, EB, { pace, score: sc.a, margin: -m }), B: teamLines(RO[B], EB, EA, { pace, score: sc.h, margin: m }) };
      }
      if (prem) matchup(TL); else lock('match', 'How they match up', { tier: 'premium', label: 'the matchup', blurb: 'See each offense against the other defense with national ranks, the biggest edges on both sides, and projected team stats.' });
      if (pro) lines(TL); else lock('lines', 'Projected player lines', { tier: 'pro', label: 'projected player lines', blurb: 'See the minutes, points, rebounds, assists and shooting we project for every rotation player in this game.' });
    }
    const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    head(); fill().catch(e => { console.error(e); });
    return { update(x) { const n = x.day ? x : norm(x); if (JSON.stringify([n.date, n.detail, n.venue, n.tv, n.home.rec, n.away.rec]) === JSON.stringify([G.date, G.detail, G.venue, G.tv, G.home.rec, G.away.rec])) return; G = Object.assign({}, n, { price: G.price }); head(); } };
  }

  // preview.html: a game named by its two teams and a day, from the season schedule or the preseason scrimmages
  async function render(host, o) {
    css(); host.innerHTML = '<div class="pv-p pv-0">Loading the preview…</div>';
    const D = g.TDC_RATINGS ? await g.TDC_RATINGS.get().catch(() => null) : null; (D && D.teams || []).forEach(t => { BY[t.full] = t; });
    if (g.TDCSched) await g.TDCSched.load().catch(() => null);
    const pair = x => (x.home === o.team && x.away === o.opp) || (x.away === o.team && x.home === o.opp);
    const L = g.TDCSched ? g.TDCSched.gamesFor(o.team).filter(pair) : [], x = L.find(v => v.date === o.date);
    let G = null;
    const make = v => ({ id: v.id, day: v.date, time: clock(v.time), neutral: v.neutral, tv: v.tv, home: { name: v.home }, away: { name: v.away } });
    if (x) G = make(x);
    else if (g.TDCScrim) {
      const S = await g.TDCScrim.load(), v = S.games.find(y => y.date === o.date && pair(y)), P = v && g.TDCScrim.price(v, BY, S.eff);
      if (v) G = Object.assign(make(v), { event: 'Scrimmage, unofficial', price: P ? { margin: P.m, p: P.probH / 100, total: P.tot, pace: P.pace } : null });
    }
    if (!G && L[0]) G = make(L[0]);   // the date moved since the link was made
    if (!G) { host.innerHTML = `<div class="pv-p pv-0">We don’t have a game between ${esc(sn(o.team))} and ${esc(sn(o.opp))} on ${esc(md(o.date))}. <a href="today.html" style="color:var(--accent)">See today’s games</a></div>`; return null; }
    return mount(host, G);
  }
  // "14:00" (Eastern, as the schedule stores it) or "7:00 PM" -> "2:00 PM ET"
  function clock(t) { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); if (!m) return t ? t + ' ET' : 'Time TBA'; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'} ET`; }

  g.TDCPreview = { mount, render };
})(window);
