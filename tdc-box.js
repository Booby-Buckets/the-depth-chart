/* tdc-box.js — THE box score, for live and finished games (owner, Dec 30 2026: "make the box score more readable").
   One look: photo + name, starters then bench, 13 number columns instead of 18. Rebounds carry off-def under them and
   each shooting column its percentage, so nothing was dropped. No red/green blocks: the game rating is the one coloured
   chip, the team high in points, rebounds and assists reads in the accent, zeros step back.
   TDCBox.render(host, teams, state)
     teams = [away, home] of {name, logo, pts, players, tot, dnp}
       players = [{id, name, starter, min, pts, reb, oreb, dreb, ast, stl, blk, tov, pf, fgm, fga, tpm, tpa, ftm, fta, rtg, pm, potg}]
       tot = the same numbers for the team (summed from the players when missing); dnp = [names] or null when unknown
     state = {sel: 0 | 1 | 'both', x: []}: which team shows and how far each table is scrolled sideways. Keep the same object
       between redraws (live games redraw every few seconds) and the reader's place holds. */
(function (g) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const N = v => v == null || !isFinite(+v) ? 0 : +v;
  const KEYS = ['min', 'pts', 'reb', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta'];
  const CSS = `
  .bx-seg{display:inline-flex;max-width:100%;gap:2px;margin:0 0 12px;padding:3px;border-radius:9px;background:var(--bg3);}
  .bx-seg button{appearance:none;display:inline-flex;align-items:center;gap:7px;border:0;border-radius:7px;background:none;padding:9px 14px;font:600 13px/1.2 var(--font);color:var(--text2);cursor:pointer;white-space:nowrap;}
  .bx-seg button.on{background:var(--accent);color:var(--accent-on);} .bx-seg button{min-width:0;} .bx-seg button[data-b="both"]{flex:none!important;} .bx-seg span{overflow:hidden;text-overflow:ellipsis;} .bx-seg :is(img,b){flex:none;} .bx-seg img{width:18px;height:18px;object-fit:contain;} .bx-seg b{font-weight:800;font-variant-numeric:tabular-nums;}
  .bx-t[hidden]{display:none;} .bx:not(.one) .bx-t + .bx-t{margin-top:22px;} .bx.one .bx-h{display:none;}
  .bx-h{display:flex;align-items:center;gap:8px;margin:0 0 9px;font:800 17px/1.3 var(--font);letter-spacing:-.02em;color:var(--text);} .bx-h img{width:22px;height:22px;object-fit:contain;} .bx-h b{font-weight:800;color:var(--text2);font-variant-numeric:tabular-nums;}
  .bx .sheet-wrap{--bg:var(--panel,var(--bg2));max-height:none;border-radius:var(--r,12px);}
  .bx table.sheet{font-size:14px;width:100%;} .bx .sheet thead th{font-size:11.5px;line-height:1.25;letter-spacing:.02em;padding:9px 11px;vertical-align:bottom;} .bx .sheet thead small{display:block;font-size:11px;font-weight:600;letter-spacing:0;text-transform:none;color:var(--text3);}
  .bx .sheet thead .s{display:none;}
  .bx .sheet tbody td{height:46px;padding:4px 11px;font-weight:500;line-height:1.25;} .bx .sheet tbody tr:nth-child(even) td{background:none;} .bx .sheet.freeze tbody tr:nth-child(even) td:first-child{background:var(--bg);}
  .bx .sheet td small{display:block;font-size:12px;font-weight:500;color:var(--text3);} .bx .sheet td.z{color:var(--text3);} .bx .sheet td.p{font-weight:800;font-size:15px;} .bx .sheet td.hi{color:var(--accent);font-weight:800;}
  .bx .sheet td.up{color:var(--green);font-weight:700;} .bx .sheet td.dn{color:var(--red);font-weight:700;}
  .bx .sheet tr.band td{height:auto;padding:6px 11px;border-right:0;background:var(--bg3)!important;font:700 12.5px/1.3 var(--font);color:var(--text2);text-align:left;}
  .bx .sheet tfoot td{padding:9px 11px;text-align:right;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.25;border-top:2px solid var(--border2);border-right:1px solid var(--border);background:var(--bg);white-space:nowrap;vertical-align:top;} .bx .sheet tfoot td:last-child{border-right:0;} .bx .sheet tfoot td.l{text-align:left;position:sticky;left:0;z-index:1;}
  .bx-pl{display:flex;align-items:center;gap:10px;min-width:0;} .bx-pl > div{min-width:0;} .bx-pl a{display:block;font-size:14px;font-weight:700;line-height:1.3;color:var(--text);text-decoration:none;white-space:nowrap;} .bx-pl .tdc-pbio{font-size:12px!important;font-weight:500!important;line-height:1.3;margin:0;} .bx-pl .i{display:none;}
  .bx-f{position:relative;flex:none;width:34px;height:34px;} .bx-f img{width:34px;height:34px;border-radius:50%;object-fit:cover;object-position:top;background:var(--bg3);display:block;} .bx-f img.nf{object-fit:contain;object-position:center;padding:5px;box-sizing:border-box;}
  .bx-f i{position:absolute;right:-4px;bottom:-3px;width:16px;height:16px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--bg);display:flex;align-items:center;justify-content:center;} .bx-f i svg{width:10px;height:10px;fill:var(--accent-on);display:block;}
  .bx-r{display:inline-block;min-width:38px;box-sizing:border-box;padding:4px 7px;border-radius:7px;background:var(--bg3);font-weight:700;text-align:center;color:var(--text);} .bx-r.g{background:color-mix(in srgb,var(--green) 22%,transparent);} .bx-r.gg{background:var(--accent);color:var(--accent-on);font-weight:800;} .bx-r.b{background:color-mix(in srgb,var(--red) 20%,transparent);}
  .bx-d{margin:10px 2px 0;font-size:13px;line-height:1.5;color:var(--text2);} .bx-d b{color:var(--text);font-weight:700;}
  @media(hover:hover){ .bx-pl a:hover{color:var(--accent);} }
  @media(min-width:641px) and (max-width:1000px){ .bx table.sheet{font-size:13px;} .bx .sheet thead th,.bx .sheet tbody td,.bx .sheet tfoot td{padding-left:5px;padding-right:6px;} .bx .sheet td.p{font-size:14px;} .bx .sheet :is(th,td).l{padding-left:11px!important;} .bx-pl{gap:8px;} .bx-pl a{font-size:13px;} .bx-f,.bx-f img{width:30px;height:30px;} .bx-r{min-width:34px;padding:4px 5px;} }
  @media(max-width:640px){
    .bx-seg{display:flex;} .bx-seg button{flex:1 1 auto;justify-content:center;padding:10px 8px;}
    .bx table.sheet{font-size:13.5px;} .bx .sheet thead th,.bx .sheet tbody td,.bx .sheet tfoot td{padding-left:6px;padding-right:6px;} .bx .sheet thead .w{display:none;} .bx .sheet thead .s{display:inline;} .bx .sheet :is(th,td).l{padding-left:9px!important;padding-right:7px!important;}
    .bx-pl{gap:7px;} .bx-pl > div{max-width:114px;} .bx-pl a{font-size:13px;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;} .bx-pl .tdc-pbio{font-size:11px!important;letter-spacing:-.01em;} .bx-pl .g{display:none;} .bx-pl .i{display:inline;} .bx-f,.bx-f img{width:26px;height:26px;} .bx-f img.nf{padding:3px;} .bx-f i{width:14px;height:14px;} .bx-f i svg{width:9px;height:9px;}
  }`;
  function css() { if (document.getElementById('bx-css')) return; const s = document.createElement('style'); s.id = 'bx-css'; s.textContent = CSS; document.head.appendChild(s); }

  // a photo that won't load becomes the team's logo
  g.bxNoFace = i => { const u = i.dataset.l; if (u && i.getAttribute('src') !== u) { i.classList.add('nf'); i.src = u; } else i.style.visibility = 'hidden'; };
  const shows = () => { try { return !g.tdcShowPhotos || g.tdcShowPhotos(); } catch (e) { return true; } };
  function photo(id, px) { return id != null && id !== '' && shows() ? `https://a.espncdn.com/combiner/i?img=/i/headshots/mens-college-basketball/players/full/${encodeURIComponent(id)}.png&w=${px}&h=${Math.round(px * .73)}&scale=crop&cquality=60` : ''; }
  const STAR = '<i title="Player of the game"><svg viewBox="0 0 24 24" aria-label="Player of the game"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg></i>';
  const face = (p, logo) => { const u = photo(p.id, 96) || logo; return `<span class="bx-f">${u ? `<img src="${esc(u)}" data-l="${esc(logo || '')}"${u === logo ? ' class="nf"' : ''} alt="" loading="lazy" onerror="bxNoFace(this)">` : ''}${p.potg ? STAR : ''}</span>`; };
  // phones get "B. Shrewsberry": first name and initial are both there, one of them hidden
  const name = n => { const w = String(n || '').trim().split(/\s+/); return w.length < 2 ? esc(n) : `<span class="g">${esc(w[0])}</span><span class="i">${esc(w[0][0])}.</span> <span>${esc(w.slice(1).join(' '))}</span>`; };

  const signed = v => v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : '0';
  const rtgCls = (r, min) => N(min) < 5 ? '' : r >= 8 ? ' gg' : r >= 6.5 ? ' g' : r < 4.5 ? ' b' : '';   // 5 is an average game, so the middle stays plain
  const shot = (m, a) => N(a) > 0 ? `<td>${N(m)}-${N(a)}<small>${Math.round(100 * N(m) / N(a))}%</small></td>` : '<td class="z">—</td>';
  const plain = v => `<td${N(v) ? '' : ' class="z"'}>${N(v)}</td>`;

  const on = p => N(p.min) > 0 || (p.min == null && KEYS.some(k => N(p[k]) > 0));   // old boxes can lack minutes: any other number means they played
  function row(p, o, foot) {
    const top = k => !foot && N(p[k]) > 0 && N(p[k]) === o.hi[k] ? ' hi' : '', z = v => N(v) ? '' : ' z';
    const who = foot ? '<td class="l">Team</td>' : `<td class="l nm"><div class="bx-pl">${face(p, o.logo)}<div><a href="player.html?${p.id != null ? 'espn=' + encodeURIComponent(p.id) + '&' : ''}name=${encodeURIComponent(p.name || '')}">${name(p.name)}</a></div></div></td>`;
    return `<tr>${who}<td>${foot ? '' : p.min == null ? '—' : N(p.min)}</td><td class="p${top('pts')}${z(p.pts)}">${N(p.pts)}</td><td class="${top('reb')}${z(p.reb)}">${N(p.reb)}<small>${N(p.oreb)}-${N(p.dreb)}</small></td><td class="${top('ast')}${z(p.ast)}">${N(p.ast)}</td>` +
      shot(p.fgm, p.fga) + shot(p.tpm, p.tpa) + shot(p.ftm, p.fta) + plain(p.stl) + plain(p.blk) + plain(p.tov) + plain(p.pf) +
      (o.pm ? foot || p.pm == null ? `<td class="z">${foot ? '' : '—'}</td>` : `<td class="${p.pm > 0 ? 'up' : p.pm < 0 ? 'dn' : 'z'}">${signed(p.pm)}</td>` : '') +
      `<td>${foot || p.rtg == null ? '' : `<span class="bx-r${rtgCls(p.rtg, p.min)}">${p.rtg.toFixed(1)}</span>`}</td></tr>`;
  }
  function table(t, pm) {
    const L = (t.players || []).filter(on).sort((a, b) => (b.starter ? 1 : 0) - (a.starter ? 1 : 0) || N(b.min) - N(a.min));
    if (!L.length) return '';
    const tot = t.tot || {}; if (!t.tot) KEYS.forEach(k => { tot[k] = t.players.reduce((s, p) => s + N(p[k]), 0); });
    const o = { pm, logo: t.logo, hi: {} }; ['pts', 'reb', 'ast'].forEach(k => { o.hi[k] = Math.max(...L.map(p => N(p[k]))); });
    const cols = pm ? 14 : 13, band = s => `<tr class="band"><td class="l">${s}</td><td colspan="${cols - 1}"></td></tr>`;
    const st = L.filter(p => p.starter), bn = L.filter(p => !p.starter), th = (l, tip, sub) => `<th${tip ? ` title="${tip}"` : ''}>${l}${sub ? `<small>${sub}</small>` : ''}</th>`;
    return `<div class="sheet-wrap" data-fit-keep tabindex="0" role="region" aria-label="${esc(t.name)} box score"><table class="sheet freeze"><thead><tr><th class="l">Player</th>${th('Min')}${th('Pts')}${th('Reb', 'Total rebounds, with offensive-defensive under it', '<span class="w">off-def</span><span class="s">o-d</span>')}${th('Ast')}${th('FG', 'Field goals made-attempted')}${th('3PT', 'Threes made-attempted')}${th('FT', 'Free throws made-attempted')}${th('Stl', 'Steals')}${th('Blk', 'Blocks')}${th('TO', 'Turnovers')}${th('PF', 'Personal fouls')}${pm ? th('+/−', 'Score margin while on the floor') : ''}${th('Rtg', 'Game rating, 0 to 10: 5 is an average game, 6.5 strong, 8 or more great')}</tr></thead><tbody>${
      st.length ? band('Starters') + st.map(p => row(p, o)).join('') + (bn.length ? band('Bench') : '') : ''}${bn.map(p => row(p, o)).join('')}</tbody><tfoot>${row(tot, o, true)}</tfoot></table></div>`;
  }

  function render(host, teams, state) {
    css();
    const S = state || {}; S.x = S.x || []; if (S.sel == null) S.sel = teams.length === 2 ? (N(teams[1].pts) >= N(teams[0].pts) ? 1 : 0) : 'both';
    const pm = teams.some(t => (t.players || []).some(p => p.pm != null)), T = teams.map(t => table(t, pm)); if (!T.some(Boolean)) { host.innerHTML = ''; return false; }
    const img = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : '', pts = t => t.pts != null ? ` <b>${esc(t.pts)}</b>` : '';
    host.innerHTML = `<div class="bx">${teams.length === 2 ? `<div class="bx-seg" role="group" aria-label="Which team">${teams.map((t, i) => `<button type="button" data-b="${i}">${img(t)}<span>${esc(t.name)}</span>${pts(t)}</button>`).join('')}<button type="button" data-b="both">Both</button></div>` : ''}${
      teams.map((t, i) => T[i] ? `<div class="bx-t" data-t="${i}"><div class="bx-h">${img(t)}<span>${esc(t.name)}${pts(t)}</span></div>${T[i]}${t.dnp && t.dnp.length ? `<p class="bx-d"><b>Did not play:</b> ${t.dnp.map(esc).join(', ')}</p>` : ''}</div>` : '').join('')}</div>`;
    const root = host.firstChild, wraps = root.querySelectorAll('.bx-t');
    const place = () => wraps.forEach(d => { const w = d.querySelector('.sheet-wrap'); if (S.x[d.dataset.t]) w.scrollLeft = S.x[d.dataset.t]; });
    const apply = () => { root.classList.toggle('one', S.sel !== 'both' && teams.length === 2); wraps.forEach(d => { d.hidden = teams.length === 2 && S.sel !== 'both' && String(S.sel) !== d.dataset.t; });
      root.querySelectorAll('.bx-seg button').forEach(b => { const on = b.dataset.b === String(S.sel); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); place(); };
    root.querySelectorAll('.bx-seg button').forEach(b => { b.onclick = () => { S.sel = b.dataset.b === 'both' ? 'both' : +b.dataset.b; apply(); }; });
    wraps.forEach(d => { const w = d.querySelector('.sheet-wrap'); w.addEventListener('scroll', () => { S.x[d.dataset.t] = w.scrollLeft; }, { passive: true }); });
    apply();
    return true;
  }
  g.TDCBox = { render, photo, played: on };
})(window);
