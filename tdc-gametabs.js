/* tdc-gametabs.js — the game recap layout shared by game.html and scrimmage.html (Oct 2026, owner: "a lot of text and
 * messy … we need more labels or pages in the page"). Two pieces:
 *
 *   TDCGameTabs.strip(cells)            the flat stat ribbon under the score band (last season's recap top);
 *                                       cells = [{v, k, s, tip}]  → HTML
 *   TDCGameTabs.mount(host, tabs, opt)  chip tabs (team page style) + one panel per tab;
 *                                       tabs = [{id, label, html, onShow(panel)}] — a tab with no html and no
 *                                       onShow is skipped. onShow runs the first time its panel is visible, so
 *                                       charts that measure their width (tdc-gameflow) draw at the right size.
 *                                       The open tab rides in the URL hash (#box) so a link opens that tab.
 *                                       Returns {show(id), panel(id), drop(id)}.
 */
(function () {
  var CSS =
    '.gm-strip{display:grid;grid-template-columns:repeat(var(--gm-n,5),minmax(0,1fr));border:1px solid var(--border);background:var(--bg);margin:12px 0 4px;}' +
    '.gm-strip .t{padding:14px 18px 13px;border-right:1px solid var(--border);min-width:0;}' +
    '.gm-strip .t:last-child{border-right:none;}' +
    '.gm-strip .v{font-family:Inter,system-ui,sans-serif;font-weight:800;font-size:22px;letter-spacing:-.01em;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;}' +
    '.gm-strip .k{font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--text3);margin-top:6px;white-space:nowrap;}' +
    '.gm-strip .s{font-size:11px;color:var(--text3);margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.gm-strip [title]{cursor:help;}' +
    '.gm-strip.few{display:inline-grid;grid-template-columns:repeat(var(--gm-n,1),minmax(190px,auto));}' +
    '@media(max-width:760px){.gm-strip{grid-template-columns:repeat(3,minmax(0,1fr));}.gm-strip .t{border-bottom:1px solid var(--border);padding:9px 10px;}.gm-strip .v{font-size:18px;}.gm-strip .s{display:none;}}' +
    '.gt-bar{display:flex;flex-wrap:wrap;gap:6px;margin:18px 0 4px;padding-bottom:14px;border-bottom:1px solid var(--border);}' +
    '.gt-tab{font-family:Inter,system-ui,sans-serif;background:var(--bg);border:1px solid var(--border2);border-radius:999px;color:var(--text2);padding:6px 13px;font-size:12px;font-weight:600;cursor:pointer;transition:border-color .12s,color .12s,background .12s;}' +
    '.gt-tab:hover{border-color:var(--text3);color:var(--text);}' +
    '.gt-tab.on{background:var(--text);color:var(--bg);border-color:var(--text);}' +
    '.gt-tab:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}' +
    '.gt-panel{display:none;}.gt-panel.on{display:block;}' +
    '.gt-panel>:first-child{margin-top:14px!important;}' +
    /* a labelled section inside a panel: small caps label + one-line hint, no paragraphs */
    '.gt-h{display:flex;align-items:baseline;gap:12px;margin:26px 0 10px;padding-bottom:7px;border-bottom:1px solid var(--border2);}' +
    '.gt-h h2{font-family:"Playfair Display",serif;font-size:19px;font-weight:800;margin:0;}' +
    '.gt-h .hint{margin-left:auto;font-size:11.5px;color:var(--text3);text-align:right;}' +
    '.gt-h img{width:22px;height:22px;object-fit:contain;align-self:center;}' +
    /* label : value rows (replaces the explanatory paragraphs) */
    '.gt-kv{display:grid;grid-template-columns:minmax(120px,max-content) 1fr;border:1px solid var(--border);background:var(--bg);margin:12px 0 4px;}' +
    '.gt-kv>div{padding:9px 14px;border-bottom:1px solid var(--border);font-size:13px;line-height:1.45;}' +
    '.gt-kv>div:nth-last-child(-n+2){border-bottom:none;}' +
    '.gt-kv .k{font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--text3);padding-top:12px;background:var(--bg2);}' +
    '.gt-kv .v{color:var(--text2);} .gt-kv .v b{color:var(--text);}' +
    '.gt-lead{width:100%!important;table-layout:fixed;} .gt-lead th:first-child{width:110px;} .gt-lead td a{color:var(--text);text-decoration:none;} .gt-lead td a:hover{color:var(--accent);}' +
    // fixed layout + the sheet kit's nowrap let a long "Akanmu, Binet" pair print over the next team's cell: wrap instead
    '.gt-lead th,.gt-lead td{white-space:normal!important;overflow-wrap:anywhere;} @media(max-width:640px){.gt-lead th:first-child{width:78px;}}' +
    '.ef-tbl{width:100%!important;max-width:720px;table-layout:fixed;} .ef-tbl th:first-child{width:38%;}' +
    '.ef-tbl td.sub{font-size:10px!important;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--text3);background:var(--bg2)!important;}' +
    '.ef-tbl td.c3{font-weight:800;}' +
    '@media(max-width:640px){ .ef-tbl td .dim{display:block;font-size:10.5px;} .ef-tbl th:first-child{width:34%;} .ef-tbl td,.ef-tbl th{font-size:12px!important;} }' +
    '.gt-dnp{font-size:12.5px;color:var(--text2);line-height:1.7;margin:10px 2px 0;} .gt-dnp b{color:var(--text);} .gt-dnp .none{color:var(--text3);}' +
    '.sheet .potg-tag{font-size:9px;font-weight:800;letter-spacing:.06em;color:var(--text3);margin-left:6px;}' +
    '.gt-list{margin:10px 0 0 18px;font-size:12.5px;color:var(--text2);line-height:1.7;} .gt-list b{color:var(--text);}' +
    /* summary cards (Oct 2026, owner: the summary looked like a text dump) — player of the game, a head-to-head
       leaders board, key-moment tiles; all inside the kit's panels (tdc-ui.css .ui-panel.pz) */
    '.gt-sumgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:18px;align-items:stretch;margin:14px 0 18px;}' +
    '.gt-pz .gt-tools{font-size:11.5px;font-weight:600;letter-spacing:0;text-transform:none;opacity:.7;}' +
    '.gt-sumgrid>.ui-panel{margin:0!important;}' +
    '.gt-pz .ui-panel-head h2{margin:0;}' +
    '.gt-potg .who{display:flex;align-items:center;gap:14px;}' +
    '.gt-potg .who img{width:44px;height:44px;object-fit:contain;flex:none;}' +
    '.gt-potg .who img.ph{width:64px;height:64px;border-radius:50%;object-fit:cover;object-position:top;background:var(--bg3);}' +
    '.gt-potg .nm{font-family:"Playfair Display",Georgia,serif;font-size:26px;font-weight:800;line-height:1.1;color:var(--text);text-decoration:none;display:block;}' +
    '.gt-potg a.nm:hover{color:var(--accent);}' +
    '.gt-potg .tm{font-size:12.5px;color:var(--text3);margin-top:3px;}' +
    '.gt-potg .rtg{margin-left:auto;flex:none;width:62px;height:62px;border-radius:50%;border:4px solid var(--tc,var(--accent));display:flex;flex-direction:column;align-items:center;justify-content:center;font:800 20px Inter,system-ui,sans-serif;line-height:1;}' +
    '.gt-potg .rtg small{font-size:8.5px;letter-spacing:.12em;color:var(--text3);margin-top:3px;}' +
    '.gt-potg .nums{display:grid;grid-template-columns:repeat(var(--n,4),1fr);margin-top:16px;border-top:1px solid var(--border);}' +
    '.gt-potg .nums div{padding:12px 4px 2px;text-align:center;border-left:1px solid var(--border);}.gt-potg .nums div:first-child{border-left:0;}' +
    '.gt-potg .nums b{display:block;font-family:Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;font-size:26px;font-weight:800;line-height:1;}' +
    '.gt-potg .nums span{display:block;font-size:9.5px;font-weight:800;letter-spacing:.12em;color:var(--text3);margin-top:5px;}' +
    '.gt-potg .note{margin:14px 0 0;font-size:13px;color:var(--text2);line-height:1.5;border-left:3px solid var(--accent);padding-left:10px;}' +
    '.gt-duel{width:100%;border-collapse:collapse;table-layout:fixed;}' +
    '.gt-duel th{font:800 12px Inter,system-ui,sans-serif;padding:0 0 10px;color:var(--text);}' +
    '.gt-duel th img{width:22px;height:22px;object-fit:contain;vertical-align:middle;margin:0 6px;}' +
    '.gt-duel th.a{text-align:left}.gt-duel th.h{text-align:right}' +
    '.gt-duel td{padding:9px 0;border-top:1px solid var(--border);font:600 13.5px Inter,system-ui,sans-serif;vertical-align:middle;}' +
    '.gt-duel td.c{width:76px;text-align:center;font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--text3);}' +
    '.gt-duel .side{display:flex;align-items:center;gap:10px;}.gt-duel td.h .side{flex-direction:row-reverse;}' +
    '.gt-duel .side .who{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600;}' +
    '.gt-duel td.h .who{text-align:right;} .gt-duel th.c{width:90px;} .gt-duel .pl{display:block;} .gt-duel .pl + .pl{margin-top:5px;} @media(max-width:640px){.gt-duel .tdc-pbio{display:none;} .gt-duel th.c{width:74px;}}' +
    '.gt-duel .side .who,.gt-duel .side .who a{font:600 13.5px/1.3 Inter,system-ui,sans-serif!important;letter-spacing:0!important;}' +
    '.gt-duel .who a{color:var(--text);text-decoration:none;}.gt-duel .who a:hover{color:var(--accent);}' +
    '.gt-duel .num{flex:none;font:800 18px Inter,system-ui,sans-serif;min-width:26px;text-align:center;font-variant-numeric:tabular-nums;}' +
    '.gt-duel td.a .num{order:2;}.gt-duel td.a .side{justify-content:space-between;}' +
    '.gt-duel td.lead .num{color:var(--text);}.gt-duel td.trail .num{color:var(--text3);}' +
    '.gt-mo{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));}' +
    '.gt-mo>div{padding:4px 18px;border-left:1px solid var(--border);min-width:0;}.gt-mo>div:first-child{border-left:0;padding-left:2px;}' +
    '.gt-mo .k{font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--text3);}' +
    '.gt-mo .v{font-family:Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;font-size:24px;font-weight:800;line-height:1.1;margin-top:6px;}' +
    '.gt-mo .s{font-size:12px;color:var(--text2);margin-top:4px;line-height:1.4;}' +
    /* navy and black school colours vanish on the dark panel: lift only the ones that are too dark */
    '@supports (color:oklch(from red l c h)){[data-theme="dark"] .gt-mo .split i{background:oklch(from var(--tc) max(l,.62) c h)!important;}[data-theme="dark"] .gt-potg .rtg{border-color:oklch(from var(--tc,var(--accent)) max(l,.62) c h);}}' +
    '.gt-mo .split{display:flex;height:10px;border-radius:5px;overflow:hidden;margin:14px 0 8px;background:var(--bg2);}' +
    /* Nov 2026 pass (owner didn't like the summary): light panel headers and plain numbers like the player page's Overview, no card inside a card */
    '.ui-panel.pz.gt-pz>.ui-panel-head{background:var(--bg2)!important;color:var(--text)!important;border-color:var(--border)!important;border-bottom:1px solid var(--border)!important;}' +
    '.ui-panel.pz.gt-pz>.ui-panel-head h2,.ui-panel.pz.gt-pz>.ui-panel-head .ui-panel-tools,.ui-panel.pz.gt-pz>.ui-panel-head .gt-tools{color:inherit!important;}' +
    /* Team comparison fills its row beside the taller column; a name never breaks mid-word */
    '.gt-sum2>.gt-flush{display:flex;flex-direction:column;}.gt-sum2>.gt-flush>.ui-panel-body{flex:1 1 auto;min-height:0;}.gt-sum2>.gt-flush .sheet-wrap,.gt-sum2>.gt-flush .gt-cmp{height:100%;}' +
    '.gt-duel th{white-space:nowrap;}.gt-duel .n-s{display:none;}' +
    '@media(max-width:640px){.gt-duel .n-f{display:none;}.gt-duel .n-s{display:inline;}.gt-duel .side{gap:6px;}.gt-duel .side .who,.gt-duel .side .who a{font-size:12.5px!important;overflow-wrap:normal;}.gt-duel td.c{width:60px;font-size:8.5px;letter-spacing:.05em;}}' +
    '.ui-panel.pz.gt-flush>.ui-panel-body{padding:0!important;}' +
    '.ui-panel.pz.gt-flush>.ui-panel-body>.sheet-wrap,.ui-panel.pz.gt-flush>.ui-panel-body>*>.sheet-wrap{margin:0!important;border:0!important;border-radius:0!important;}' +
    '.gt-flush .gt-kv{margin:0;border:0;}.gt-flush .sheet-wrap{border:0!important;border-radius:0!important;margin:0!important;}' +
    '.gt-cmp{width:100%!important;table-layout:fixed;}.gt-cmp th,.gt-cmp td{text-align:center!important;font-variant-numeric:tabular-nums;}' +
    '.gt-cmp th:nth-child(2),.gt-cmp td.c{width:30%;}.gt-cmp td.c{font-size:10px!important;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:var(--text3);}' +
    '.gt-cmp td.win{font-weight:800;color:var(--text);}.gt-cmp td .dim{font-weight:500;margin-left:5px;}' +
    '.gt-sum2{grid-template-columns:minmax(0,1fr) minmax(0,1fr);}' +
    '.gt-dash{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);}' +
    '.gt-eff .ef-tbl{max-width:none;}' +
    '@media(max-width:640px){.ef-tbl th{white-space:normal!important;font-size:9.5px!important;letter-spacing:.02em!important;line-height:1.2;}.gt-pz .gt-tools{display:none;}}' +
    '@media(min-width:901px){#gmEff{display:flex;}#gmEff>.gt-eff{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;margin:0!important;}#gmEff>.gt-eff>.ui-panel-body{flex:1 1 auto;}#gmEff .sheet-wrap,#gmEff .ef-tbl{height:100%;}}' +
    '.gt-seg{display:inline-flex;max-width:100%;border:1px solid var(--border2);border-radius:8px;overflow:hidden;margin:14px 0 2px;background:var(--bg);}' +
    '.gt-seg button{display:flex;align-items:center;gap:7px;border:0;border-left:1px solid var(--border2);background:none;font:700 13px Inter,system-ui,sans-serif;color:var(--text2);padding:8px 14px;cursor:pointer;white-space:nowrap;min-height:36px;}' +
    '.gt-seg button:first-child{border-left:0;}.gt-seg button img{width:18px;height:18px;object-fit:contain;}.gt-seg button b{font-weight:800;font-variant-numeric:tabular-nums;color:var(--text3);}' +
    '.gt-seg button.on{background:var(--text);color:var(--bg);}.gt-seg button.on b{color:inherit;}' +
    '.gt-seg button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;}' +
    '@media(max-width:640px){.gt-seg{display:flex;}.gt-seg button{flex:1 1 auto;justify-content:center;padding:8px 8px;font-size:12px;gap:5px;}}' +
    '.bs-team[hidden]{display:none;}.bs-team>.gt-h{margin-top:14px;}' +
    '.gt-sumcol{display:flex;flex-direction:column;gap:18px;min-width:0;}.gt-sumcol #gmMoments:empty{display:none;}.gt-sumcol .ui-panel{margin:0!important;}' +
    '.gt-sumcol .gt-mo{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:16px;}.gt-sumcol .gt-mo>div:nth-child(3){border-left:0;padding-left:2px;}' +
    '.gt-foot{font-size:11.5px;color:var(--text3);line-height:1.5;margin:2px 2px 0;}' +
    '@media(max-width:900px){.gt-sumgrid{grid-template-columns:1fr;}.gt-mo{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:16px;}.gt-mo>div:nth-child(3){border-left:0;padding-left:2px;}}' +
    '@media(max-width:620px){.gt-bar{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;}.gt-bar::-webkit-scrollbar{display:none;}.gt-tab{flex:0 0 auto;}.gt-kv{grid-template-columns:1fr;}.gt-kv .k{padding-bottom:0;border-bottom:none;}}';

  function css() {
    if (document.getElementById('gt-css')) return;
    var s = document.createElement('style'); s.id = 'gt-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  function strip(cells) {
    css();
    cells = (cells || []).filter(Boolean);
    return '<div class="gm-strip' + (cells.length < 3 ? ' few' : '') + '" style="--gm-n:' + cells.length + '">' + cells.map(function (c) {
      return '<div class="t"' + (c.tip ? ' title="' + esc(c.tip) + '"' : '') + '><div class="v">' + c.v + '</div><div class="k">' + c.k +
        '</div><div class="s">' + (c.s || '&nbsp;') + '</div></div>';
    }).join('') + '</div>';
  }

  // label : value rows — [[label, valueHtml], …]; empty values are dropped
  function kv(rows) {
    css();
    rows = (rows || []).filter(function (r) { return r && r[1]; });
    if (!rows.length) return '';
    return '<div class="gt-kv">' + rows.map(function (r) { return '<div class="k">' + r[0] + '</div><div class="v">' + r[1] + '</div>'; }).join('') + '</div>';
  }
  function head(title, hint, logo) {
    return '<div class="gt-h">' + (logo ? '<img src="' + esc(logo) + '" alt="">' : '') + '<h2>' + title + '</h2>' + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>';
  }

  // TEAM LEADERS — sides = [{name, players:[{name, href, pts, reb, ast, min}]}] (away first). Points / rebounds /
  // assists leader per team; two tied → both names, three+ → "3 tied".
  function leaders(sides) {
    css();
    sides = (sides || []).filter(function (s) { return s && (s.players || []).length; });
    if (!sides.length) return '';
    var cats = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists']];
    var nm = function (p) { return p.href ? '<a href="' + esc(p.href) + '">' + esc(p.name) + '</a>' : esc(p.name); };
    var cell = function (ps, k) {
      var pl = ps.filter(function (p) { return p[k] != null && (p.min == null || p.min > 0); });
      var top = Math.max.apply(null, pl.map(function (p) { return +p[k] || 0; }).concat([0]));
      if (!top) return '<td class="l dim">—</td>';
      var who = pl.filter(function (p) { return (+p[k] || 0) === top; });
      return '<td class="l">' + (who.length > 2 ? who.length + ' tied' : who.map(nm).join(', ')) + ' <b>' + top + '</b></td>';
    };
    return head('Team leaders') + '<div class="sheet-wrap" style="max-height:none;"><table class="sheet dense gt-lead"><thead><tr><th class="l"></th>' +
      sides.map(function (s) { return '<th class="l">' + esc(s.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      cats.map(function (c) { return '<tr><td class="l dim">' + c[1] + '</td>' + sides.map(function (s) { return cell(s.players, c[0]); }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div>';
  }

  // KEY MOMENTS from the play-by-play (tdc-gameflow parse + crunch): largest leads, the best run (with when it
  // happened), time leading, lead changes and ties. nm(team key) → display name.
  function momentsData(G, R, nm) {
    if (!G || !R || !R.flow || R.flow.length < 2) return null;
    var H = G.home, A = G.away, C = R.C || {}, F = R.flow;
    nm = nm || function (t) { return (G.T[t] && G.T[t].name) || t; };
    var clock = function (e) {   // elapsed seconds → "11:57 1st half"
      var per, left;
      if (e < 1200) { per = '1st half'; left = 1200 - e; } else if (e < 2400) { per = '2nd half'; left = 2400 - e; }
      else { var o = Math.floor((e - 2400) / 300); per = (o ? (o + 1) : '') + 'OT'; left = 300 - (e - 2400 - o * 300); }
      left = Math.max(0, Math.round(left));
      return { per: per, t: Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2) };
    };
    var mmss = function (s) { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
    // best run, with its start and end
    var best = null, cur = null;
    for (var i = 1; i < F.length; i++) {
      var d = F[i][1] - F[i - 1][1]; if (!d) continue;
      var tm = d > 0 ? H : A;
      if (cur && cur.t === tm) { cur.p += Math.abs(d); cur.e = F[i][0]; }
      else { cur = { t: tm, p: Math.abs(d), s: F[i - 1][0], e: F[i][0] }; }
      if (!best || cur.p > best.p) best = { t: cur.t, p: cur.p, s: cur.s, e: cur.e };
    }
    // lead changes + ties
    var sign = 0, changes = 0, ties = 0;
    F.forEach(function (f, j) { var s = f[1] > 0 ? 1 : f[1] < 0 ? -1 : 0;
      if (s && sign && s !== sign) changes++;
      if (!s && sign && j > 0) ties++;
      if (s) sign = s; });
    var when = null;
    if (best && best.p >= 4) { var a = clock(best.s), b = clock(best.e);
      when = a.t + (a.per !== b.per ? ' ' + a.per : '') + ' to ' + b.t + ' of the ' + b.per; }
    return { A: A, H: H, nm: nm, mmss: mmss, best: best && best.p >= 4 ? best : null, when: when, changes: changes, ties: ties,
      lead: [[A, (C[A] || {}).lead || 0], [H, (C[H] || {}).lead || 0]], led: [[A, (C[A] || {}).led || 0], [H, (C[H] || {}).led || 0]] };
  }
  function moments(G, R, nm) {
    var M = momentsData(G, R, nm); if (!M) return '';
    nm = M.nm; var mmss = M.mmss, changes = M.changes, ties = M.ties, led = M.led;
    var leads = M.lead.filter(function (x) { return x[1] > 0; }).map(function (x) { return '<b>' + esc(nm(x[0])) + ' by ' + x[1] + '</b>'; });
    var run = M.best ? '<b>' + M.best.p + '–0 ' + esc(nm(M.best.t)) + '</b> · ' + M.when : '';
    return head('Key moments', 'from the play-by-play') + kv([
      ['Largest lead', leads.join(' · ')],
      ['Best run', run],
      ['Time leading', led.map(function (x) { return esc(nm(x[0])) + ' ' + mmss(x[1]); }).join(' · ')],
      ['Lead changes', changes + (changes === 1 ? ' lead change' : ' lead changes') + ' · ' + ties + (ties === 1 ? ' tie' : ' ties')],
    ]);
  }

  function mount(host, tabs, opt) {
    css(); opt = opt || {};
    tabs = (tabs || []).filter(function (t) { return t && (t.html || t.onShow); });
    var shown = {};
    host.innerHTML = '<div class="gt-bar" role="tablist">' + tabs.map(function (t) {
      return '<button class="gt-tab" role="tab" data-t="' + t.id + '" aria-controls="gt-' + t.id + '">' + t.label + '</button>';
    }).join('') + '</div>' + tabs.map(function (t) {
      return '<div class="gt-panel" role="tabpanel" id="gt-' + t.id + '" data-t="' + t.id + '">' + (t.html || '') + '</div>';
    }).join('');
    var byId = {}; tabs.forEach(function (t) { byId[t.id] = t; });
    function panel(id) { return host.querySelector('.gt-panel[data-t="' + id + '"]'); }
    function show(id, fromHash) {
      if (!byId[id]) id = tabs.length ? tabs[0].id : null;
      if (!id) return;
      host.querySelectorAll('.gt-tab').forEach(function (b) { var on = b.getAttribute('data-t') === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      host.querySelectorAll('.gt-panel').forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-t') === id); });
      if (!shown[id] && byId[id].onShow) { shown[id] = 1; try { byId[id].onShow(panel(id)); } catch (e) { console.error(e); } }
      if (opt.onChange) try { opt.onChange(id); } catch (e) {}
      if (!fromHash) { try { history.replaceState(null, '', location.pathname + location.search + (id === tabs[0].id ? '' : '#' + id)); } catch (e) {} }
    }
    function drop(id) {
      var b = host.querySelector('.gt-tab[data-t="' + id + '"]'), p = panel(id);
      var wasOn = b && b.classList.contains('on');
      if (b) b.remove(); if (p) p.remove();
      tabs = tabs.filter(function (t) { return t.id !== id; }); delete byId[id];
      if (wasOn) show(tabs.length ? tabs[0].id : null);
    }
    host.querySelectorAll('.gt-tab').forEach(function (b) { b.onclick = function () { show(b.getAttribute('data-t')); }; });
    // arrow keys move between tabs
    host.querySelector('.gt-bar').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var bs = [].slice.call(host.querySelectorAll('.gt-tab')), i = bs.indexOf(document.activeElement);
      if (i < 0) return; var n = bs[(i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length];
      n.focus(); n.click(); e.preventDefault();
    });
    show((location.hash || '').slice(1) || opt.start || (tabs[0] && tabs[0].id), true);
    return { show: show, panel: panel, drop: drop };
  }

  // a kit panel: dark strip title, optional tools on the right
  function panel(title, body, tools, cls) {
    css();
    return '<section class="ui-panel pz gt-pz' + (cls ? ' ' + cls : '') + '"><div class="ui-panel-head"><h2>' + title + '</h2>' +
      (tools ? '<span class="ui-panel-tools">' + tools + '</span>' : '') + '</div><div class="ui-panel-body">' + body + '</div></section>';
  }
  // PLAYER OF THE GAME card — p = {name, href, team, logo, color, min, fg, pts, reb, ast, stl, blk, rtg, note}
  function potg(p) {
    if (!p) return '';
    var n = [['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST']].concat(+p.stl >= 2 ? [['stl', 'STL']] : []).concat(+p.blk >= 2 ? [['blk', 'BLK']] : []);
    var nm = p.href ? '<a class="nm" href="' + esc(p.href) + '">' + esc(p.name) + '</a>' : '<span class="nm">' + esc(p.name) + '</span>';
    var sub = [p.team, p.min != null ? p.min + ' min' : '', p.fg ? p.fg + ' FG' : ''].filter(Boolean).map(function (x) { return '<span style="white-space:nowrap">' + esc(x) + '</span>'; }).join(' · ');
    return panel('Player of the game', '<div class="gt-potg"><div class="who">' + (p.photo || p.logo ? '<img' + (p.photo ? ' class="ph"' : '') + ' src="' + esc(p.photo || p.logo) + '" data-l="' + esc(p.logo || '') + '" alt="" onerror="if(this.dataset.l&&this.className){this.className=\'\';this.src=this.dataset.l}">' : '') +
      '<div style="min-width:0">' + nm + '<div class="tm">' + sub + '</div></div>' +
      (p.rtg != null ? '<div class="rtg" style="--tc:' + esc(p.color || '') + '" title="0–10 game rating from the box score: 5 average · 6.5 strong · 8+ great">' + (+p.rtg).toFixed(1) + '<small>RTG</small></div>' : '') + '</div>' +
      '<div class="nums" style="--n:' + n.length + '">' + n.map(function (x) { return '<div><b>' + (p[x[0]] == null ? '—' : p[x[0]]) + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>' +
      (p.note ? '<p class="note">' + p.note + '</p>' : '') + '</div>');
  }
  // TEAM LEADERS head-to-head — sides = [away, home], each {name, logo, color, players:[{name, href, pts, reb, ast, min}]}
  function duel(sides) {
    if (!sides || sides.length !== 2 || !sides.every(function (s) { return (s.players || []).length; })) return '';
    var cats = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists']];
    var top = function (ps, k) {
      var pl = ps.filter(function (p) { return p[k] != null && (p.min == null || p.min > 0); });
      var v = Math.max.apply(null, pl.map(function (p) { return +p[k] || 0; }).concat([0]));
      var who = pl.filter(function (p) { return (+p[k] || 0) === v; });
      var sh = function (n) { var w = String(n || '').trim().split(/\s+/); return w.length < 2 ? String(n || '') : w[0][0] + '.\u00a0' + w.slice(1).join(' '); };
      var both = function (n) { return '<span class="n-f">' + esc(n) + '</span><span class="n-s">' + esc(sh(n)) + '</span>'; };
      var nm = function (p) { return p.href ? '<a href="' + esc(p.href) + '">' + both(p.name) + '</a>' : both(p.name); };
      return { v: v, who: !v ? '—' : who.length > 2 ? who.length + ' tied' : who.map(function (p) { return '<span class="pl">' + nm(p) + '</span>'; }).join('') };
    };
    var rows = cats.map(function (c) {
      var a = top(sides[0].players, c[0]), h = top(sides[1].players, c[0]);
      var cell = function (x, o, cls) { return '<td class="' + cls + (x.v > o.v ? ' lead' : x.v < o.v ? ' trail' : '') + '"><div class="side"><span class="who">' + x.who + '</span><span class="num">' + x.v + '</span></div></td>'; };
      return '<tr>' + cell(a, h, 'a') + '<td class="c">' + c[1] + '</td>' + cell(h, a, 'h') + '</tr>';
    }).join('');
    var th = function (s, cls) { var lg = s.logo ? '<img src="' + esc(s.logo) + '" alt="">' : ''; return '<th class="' + cls + '">' + (cls === 'a' ? lg + esc(s.name) : esc(s.name) + lg) + '</th>'; };
    return panel('Team leaders', '<table class="gt-duel"><thead><tr>' + th(sides[0], 'a') + '<th class="c"></th>' + th(sides[1], 'h') + '</tr></thead><tbody>' + rows + '</tbody></table>');
  }
  // TEAM COMPARISON from the box — sides = [away, home], each {name, players}; the better side of each row reads bold
  function compare(sides) {
    if (!sides || sides.length !== 2) return '';
    var A = teamNums({ players: sides[0].players }), H = teamNums({ players: sides[1].players });
    if (!A.fga || !H.fga) return '';
    var pct = function (m, a) { return a ? m / a : null; };
    var shot = function (m, a) { return function (x) { return x[m] + '-' + x[a] + '<span class="dim">' + (x[a] ? Math.round(100 * x[m] / x[a]) + '%' : '—') + '</span>'; }; };
    var num = function (k) { return function (x) { return x[k]; }; };
    var rows = [['Field goals', function (x) { return pct(x.fgm, x.fga); }, shot('fgm', 'fga'), 1], ['3-pointers', function (x) { return pct(x.tpm, x.tpa); }, shot('tpm', 'tpa'), 1],
      ['Free throws', function (x) { return pct(x.ftm, x.fta); }, shot('ftm', 'fta'), 1], ['Rebounds', function (x) { return x.oreb + x.dreb; }, function (x) { return x.oreb + x.dreb; }, 1],
      ['Off. rebounds', num('oreb'), num('oreb'), 1], ['Assists', num('ast'), num('ast'), 1], ['Steals', num('stl'), num('stl'), 1], ['Blocks', num('blk'), num('blk'), 1], ['Turnovers', num('tov'), num('tov'), -1]];
    var body = rows.map(function (r) {
      var a = r[1](A), h = r[1](H), w = (a == null || h == null || a === h) ? 0 : ((a > h) === (r[3] > 0) ? 1 : 2);
      return '<tr><td' + (w === 1 ? ' class="win"' : '') + '>' + r[2](A) + '</td><td class="c">' + r[0] + '</td><td' + (w === 2 ? ' class="win"' : '') + '>' + r[2](H) + '</td></tr>';
    }).join('');
    return panel('Team comparison', '<div class="sheet-wrap" style="max-height:none;"><table class="sheet dense gt-cmp"><thead><tr><th>' + esc(sides[0].name) + '</th><th></th><th>' + esc(sides[1].name) + '</th></tr></thead><tbody>' + body + '</tbody></table></div>', null, 'gt-flush');
  }
  // KEY MOMENTS as four tiles — col(team key) → team colour for the time-leading bar
  function momentTiles(G, R, nm, col) {
    var M = momentsData(G, R, nm); if (!M) return '';
    nm = M.nm; col = col || function () { return 'var(--text3)'; };
    var lead = M.lead.slice().sort(function (x, y) { return y[1] - x[1]; });
    var other = lead[1][1] > 0 ? esc(nm(lead[1][0])) + ' led by as many as ' + lead[1][1] : esc(nm(lead[1][0])) + ' never led';
    var tot = M.led[0][1] + M.led[1][1] || 1;
    var split = '<div class="split">' + M.led.map(function (x) { return '<i style="width:' + (100 * x[1] / tot) + '%;--tc:' + esc(col(x[0])) + ';background:' + esc(col(x[0])) + '"></i>'; }).join('') + '</div>';
    var tiles = [
      ['Largest lead', lead[0][1] > 0 ? lead[0][1] : '—', lead[0][1] > 0 ? '<b>' + esc(nm(lead[0][0])) + '</b> · ' + other : ''],
      ['Best run', M.best ? M.best.p + '–0' : '—', M.best ? '<b>' + esc(nm(M.best.t)) + '</b> · ' + M.when : ''],
      ['Time leading', null, split + M.led.map(function (x) { return '<b>' + esc(nm(x[0])) + '</b> ' + M.mmss(x[1]); }).join(' · ')],
      ['Lead changes', M.changes, M.ties + (M.ties === 1 ? ' tie' : ' ties')]
    ];
    return panel('Key moments', '<div class="gt-mo">' + tiles.map(function (t) {
      return '<div><div class="k">' + t[0] + '</div>' + (t[1] != null ? '<div class="v">' + t[1] + '</div>' : '') + '<div class="s">' + t[2] + '</div></div>'; }).join('') + '</div>', '<span class="gt-tools">from the play-by-play</span>');
  }

  // EFFICIENCY (scrimmage page, Oct 16 2026; shared with real games Nov 1 2026): shooting splits, possessions, points per
  // possession and the four factors for both teams, each next to the D-I average (team_pace_eff.json ffAvg). Box-score
  // only. box = {away:{players,totals?}, home:{…}} with fgm/fga/tpm/tpa/ftm/fta/tov/ast/stl/oreb/dreb/pts per player;
  // names = {away, home}. Returns the sheet (callers add their own heading), or '' without a usable box.
  // Possessions = FGA − OREB + TOV + 0.44·FTA, averaged over both teams.
  function teamNums(b) {
    var T = (b && b.totals) || {}, P = (b && b.players) || [];
    var sum = function (k) { return P.reduce(function (a, p) { return a + (+p[k] || 0); }, 0); };
    var n = function (k) { return T[k] != null ? +T[k] : sum(k); };
    return { pts: n('pts'), fgm: n('fgm'), fga: n('fga'), tpm: n('tpm'), tpa: n('tpa'), ftm: n('ftm'), fta: n('fta'), tov: n('tov'), ast: n('ast'),
      stl: n('stl'), blk: n('blk'), oreb: n('oreb'), dreb: n('dreb') };
  }
  function efficiency(box, names, ff) {
    css();
    if (!box || !box.home || !box.away) return '';
    var A = teamNums(box.away), H = teamNums(box.home);
    if (!A.fga || !H.fga) return '';
    var poss = function (x) { return x.fga - x.oreb + x.tov + 0.44 * x.fta; }, P = (poss(A) + poss(H)) / 2;
    var pc = function (m, a) { return a ? m / a : null; }, fmt = function (v, d) { return v == null ? '—' : (100 * v).toFixed(d == null ? 0 : d) + '%'; };
    var two = function (x) { return { m: x.fgm - x.tpm, a: x.fga - x.tpa }; };
    var ma = function (m, a) { return '<span class="dim">' + m + '-' + a + '</span>'; };
    // [label, away value, home value, display fn, higher is better?, D-I average (0-1), tooltip]
    var rows = [
      ['sec', 'Shooting'],
      ['Field goals', pc(A.fgm, A.fga), pc(H.fgm, H.fga), function (v, x) { return fmt(v) + ' ' + ma(x.fgm, x.fga); }, 1, null],
      ['2-pointers', pc(two(A).m, two(A).a), pc(two(H).m, two(H).a), function (v, x) { return fmt(v) + ' ' + ma(two(x).m, two(x).a); }, 1, null],
      ['3-pointers', pc(A.tpm, A.tpa), pc(H.tpm, H.tpa), function (v, x) { return fmt(v) + ' ' + ma(x.tpm, x.tpa); }, 1, null],
      ['Free throws', pc(A.ftm, A.fta), pc(H.ftm, H.fta), function (v, x) { return fmt(v) + ' ' + ma(x.ftm, x.fta); }, 1, null],
      ['3-point rate', pc(A.tpa, A.fga), pc(H.tpa, H.fga), function (v) { return fmt(v); }, 0, null, 'Share of shots taken from three'],
      ['sec', 'Four factors'],
      ['Effective FG%', pc(A.fgm + 0.5 * A.tpm, A.fga), pc(H.fgm + 0.5 * H.tpm, H.fga), function (v) { return fmt(v, 1); }, 1, ff && ff.oeFG / 100, 'FG% with threes worth 1.5 makes'],
      ['Turnover rate', A.tov / P, H.tov / P, function (v) { return fmt(v, 1); }, -1, ff && ff.oTOV / 100, 'Turnovers per possession'],
      ['Off. rebound rate', pc(A.oreb, A.oreb + H.dreb), pc(H.oreb, H.oreb + A.dreb), function (v) { return fmt(v, 1); }, 1, ff && ff.oORB / 100, 'Share of its own misses a team rebounded (player rebounds; team rebounds not counted)'],
      ['FT rate', pc(A.fta, A.fga), pc(H.fta, H.fga), function (v) { return v == null ? '—' : v.toFixed(2); }, 1, ff && ff.oFTr / 100, 'Free-throw attempts per field-goal attempt'],
      ['sec', 'Efficiency'],
      ['Possessions', P, P, function (v) { return Math.round(v); }, 0, null, 'FGA − OREB + TOV + 0.44 × FTA, averaged over both teams'],
      ['Points per possession', A.pts / P, H.pts / P, function (v) { return v.toFixed(2); }, 1, null],
      ['Assist rate', pc(A.ast, A.fgm), pc(H.ast, H.fgm), function (v) { return fmt(v); }, 1, null, 'Share of made baskets that were assisted'],
      ['Steal rate', A.stl / P, H.stl / P, function (v) { return fmt(v, 1); }, 1, null, 'Steals per opponent possession'],
    ];
    var body = rows.map(function (r) {
      if (r[0] === 'sec') return '<tr data-noheat><td class="l sub" colspan="4">' + r[1] + '</td></tr>';
      var lab = r[0], a = r[1], h = r[2], f = r[3], dir = r[4], avg = r[5], tip = r[6];
      var better = function (x, y) { return dir && x != null && y != null && Math.abs(x - y) > 1e-9 && (dir > 0 ? x > y : x < y); };
      var cell = function (v, x, w) { return '<td class="' + (w ? 'c3' : '') + '">' + (v == null ? '—' : f(v, x)) + '</td>'; };
      var avgTxt = avg == null || isNaN(avg) ? '' : (lab === 'FT rate' ? avg.toFixed(2) : (100 * avg).toFixed(1) + '%');
      return '<tr><td class="l"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + lab + '</td>' + cell(a, A, better(a, h)) + cell(h, H, better(h, a)) + '<td class="dim">' + avgTxt + '</td></tr>';
    }).join('');
    return '<div class="sheet-wrap" style="max-height:none;"><table class="sheet dense ef-tbl"><thead><tr><th class="l">Stat</th><th>' + esc(names.away) + '</th><th>' + esc(names.home) +
      '</th><th title="Division I average, 2025-26">D-I avg</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  window.TDCGameTabs = { strip: strip, kv: kv, head: head, leaders: leaders, moments: moments, mount: mount, css: css,
    panel: panel, potg: potg, duel: duel, compare: compare, momentTiles: momentTiles, efficiency: efficiency, teamNums: teamNums };
})();
