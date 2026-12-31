/* tdc-motion.js — the site's motion, one small shared set (Dec 2026). Pairs with the MOTION section of tdc-shell.css.
 *
 * The rule: motion answers something (a tap, a sort, a new score). Nothing already painted is hidden and faded back in;
 * that read as flicker and was switched off site-wide in Sept 2026 (see tdc-anim.js).
 *
 *   tables     every table.sheet with a <tbody>: when its rows are redrawn in a new order they slide to their new places.
 *              Only rows on screen move. A row is known by its [data-key], else its first link. Opt out: data-nomotion.
 *   first rows the first time a table fills, its visible rows rise in, once
 *   numbers    <el data-tick> holding a whole number in <strong>: it counts from the old value to the new one
 *   edges      .sheet-wrap gets .sx / .sy while it is scrolled sideways / down, for the shadows by the frozen columns and header
 *   tab rows   <nav data-line="selector of the chosen tab">: one bar under the row slides to the chosen tab (a direct child of the row)
 *   pages      going from one shell page to another, the header and app tabs hold still and a team's logo travels with you (view transitions)
 *   row hover  --row-c on a row = that team's colour, for the edge bar
 *
 * On or off: <html data-motion="on|off">. It follows the device's "reduce motion" setting until someone uses the Motion
 * switch in the More menu; that choice is kept in localStorage tdc_motion and wins on this site only.
 * Load it in <head>, not deferred: the attribute has to be there before the first paint.
 */
(function () {
  'use strict';
  if (window.TDCMotion) return;
  var root = document.documentElement, KEY = 'tdc_motion', mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function isOn() { return root.getAttribute('data-motion') === 'on'; }
  function apply() { var s = saved(); root.setAttribute('data-motion', s === 'on' || s === 'off' ? s : mq.matches ? 'off' : 'on'); }
  function set(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {} apply(); }
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);

  var EASE = 'cubic-bezier(.2,.8,.2,1)', MOVE = 420, RISE = 320, STEP = 12, MOST = 16, FAR = 140, NEAR = 24;

  /* ---------- tables ---------- */
  function keyOf(tr) { var k = tr.getAttribute('data-key'); if (k) return k; var a = tr.querySelector('a[href]'); return a ? a.getAttribute('href').split('&season=')[0] : ''; }
  function adopt(table) {
    var body = table.tBodies[0], wrap = table.closest('.sheet-wrap') || table.parentElement;
    if (!body || table.__tdm || table.hasAttribute('data-nomotion')) return;
    table.__tdm = true;
    var last = null, runs = {}, rose = 0, lift = [], down = 0;   // last = key -> row number at the previous draw; rose = when the table's first rows started rising
    // lift = the rows on screen during a slide: each gets an opaque backing, also the ones that stay put, or rows passing over them would be unreadable
    function drop() { clearTimeout(down); lift.forEach(function (tr) { tr.classList.remove('tdm-go', 'tdm-near'); }); lift = []; }

    function redraw() {
      var rows = body.rows, n = rows.length, now = {}, i, keys = new Array(n), any = false;
      for (i = 0; i < n; i++) { keys[i] = keyOf(rows[i]); if (keys[i]) { now[keys[i]] = i; any = true; } }
      var prev = last, was = runs; last = any ? now : null; runs = {}; drop();
      if (!any || !isOn() || document.hidden) return;
      // one read, before any write: row height and the slice of rows on screen
      var h = rows[0].offsetHeight || 1, head = table.tHead ? table.tHead.offsetHeight : 0, box = wrap.getBoundingClientRect(), t = performance.now();
      var top = wrap.scrollTop + Math.max(0, -box.top), seen = Math.min(box.height, window.innerHeight - Math.max(0, box.top));
      if (seen <= 0) return;
      var from = Math.max(0, Math.floor((top - head) / h)), to = Math.min(n - 1, Math.ceil((top + seen - head) / h));
      var first = !rose, rising = first || t - rose < RISE + MOST * STEP; prev = prev || {};
      if (first) rose = t;
      for (i = from; i <= to; i++) {
        var k = keys[i], tr = rows[i], old = k in prev ? prev[k] : -1, run = was[k];
        if (!k) continue;
        if (rising && (first || old === i)) {   // first fill; a redraw while it is still running carries on from the same moment
          var r = tr.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: RISE, delay: Math.min(i - from, MOST) * STEP, easing: EASE, fill: 'backwards' });
          if (!first) r.currentTime = t - rose;
          continue;
        }
        var dy = old < 0 ? NEAR : (old - i) * h, far = old < 0 || old < from - 1 || old > to + 1;
        if (run) { var p = run.a.effect && run.a.effect.getComputedTiming().progress; if (p != null) dy += run.dy * (1 - p); }   // caught mid-slide: start from where it looks to be
        if (run) run.a.cancel();
        lift.push(tr); tr.classList.add('tdm-go'); if (!far) tr.classList.add('tdm-near');
        if (Math.abs(dy) < 1) continue;
        if (far) dy = Math.max(-FAR, Math.min(FAR, dy));
        var a = tr.animate([{ transform: 'translateY(' + dy + 'px)', opacity: far ? 0 : 1 }, { transform: 'none', opacity: 1 }], { duration: MOVE, easing: EASE });
        runs[k] = { a: a, dy: dy };
      }
      if (Object.keys(runs).length) down = setTimeout(drop, MOVE + 40); else drop();
    }
    new MutationObserver(function (ms) { if (ms.some(function (m) { return m.target === body; })) redraw(); }).observe(body, { childList: true });
    if (body.rows.length && keyOf(body.rows[0])) { last = {}; Array.prototype.forEach.call(body.rows, function (tr, i) { var k = keyOf(tr); if (k) last[k] = i; }); }

    var sx = false, sy = false;
    function edges() { var x = wrap.scrollLeft > 2, y = wrap.scrollTop > 2; if (x !== sx) wrap.classList.toggle('sx', sx = x); if (y !== sy) wrap.classList.toggle('sy', sy = y); }
    wrap.addEventListener('scroll', edges, { passive: true }); edges();

    // the hovered row's edge bar takes its team's colour (tdc-shell.css lightens it on the dark theme)
    body.addEventListener('pointerover', function (e) {
      var tr = e.target.closest && e.target.closest('tr'); if (!tr || tr.__c || !window.tdcTeamColor) return; tr.__c = 1;
      var a = tr.querySelector('[data-tn],a[href*="team.html?team="]'); if (!a) return;
      var name = a.getAttribute('data-tn') || decodeURIComponent((/team=([^&]+)/.exec(a.getAttribute('href')) || [])[1] || ''), c = window.tdcTeamColor(name);
      if (c && c.c1) tr.style.setProperty('--row-c', c.c1);
    }, { passive: true });
  }

  /* ---------- numbers ---------- */
  function ticker(el) {
    if (el.__tdm) return; el.__tdm = true;
    var shown = null, raf = 0;
    function read() { var b = el.querySelector('strong'), v = b ? parseInt(b.textContent.replace(/,/g, ''), 10) : NaN; return isNaN(v) ? null : v; }
    function run() {
      var to = read(), from = shown; shown = to; cancelAnimationFrame(raf);
      if (to == null || from == null || to === from || !isOn() || document.hidden) return;
      var b = el.querySelector('strong'), t0 = 0;
      b.textContent = from;
      raf = requestAnimationFrame(function step(t) {
        if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 380), e = 1 - Math.pow(1 - p, 3);
        b.textContent = Math.round(from + (to - from) * e); if (p < 1) raf = requestAnimationFrame(step);
      });
    }
    new MutationObserver(run).observe(el, { childList: true }); shown = read();   // direct children only, so its own counting doesn't set it off
  }

  /* ---------- tab rows ---------- */
  function line(row) {
    if (row.__tdm) return; row.__tdm = true;
    var sel = row.getAttribute('data-line'), bar = document.createElement('i'), queued = false, was = null;
    bar.className = 'tdm-bar'; bar.setAttribute('aria-hidden', 'true'); row.appendChild(bar); row.classList.add('tdm-line');
    function place() {
      queued = false;
      var el = Array.prototype.filter.call(row.children, function (c) { return c.matches(sel); })[0], w = el ? el.offsetWidth : 0;
      if (!w) { bar.style.opacity = 0; was = null; return; }
      var cs = getComputedStyle(el), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0, y = el.offsetTop + el.offsetHeight - 3, x = el.offsetLeft + l;
      if (el.firstElementChild && el.children.length && el.firstElementChild.tagName === 'BUTTON') { cs = getComputedStyle(el.firstElementChild); l = parseFloat(cs.paddingLeft) || 0; r = parseFloat(cs.paddingRight) || 0; x = el.offsetLeft + l; }   // a menu tab: its button holds the padding
      bar.style.transition = was && was.y === y ? '' : 'none';   // slides along the row, never from nowhere or between two lines of tabs
      bar.style.transform = 'translate(' + x + 'px,' + y + 'px) scaleX(' + (w - l - r) / 100 + ')'; bar.style.opacity = 1; was = { y: y };
    }
    function soon() { if (!queued) { queued = true; requestAnimationFrame(place); } }
    new MutationObserver(function (ms) { if (ms.some(function (m) { return m.target !== bar; })) soon(); }).observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-current'] });
    if (window.ResizeObserver) new ResizeObserver(soon).observe(row);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(soon);
    soon();
  }

  /* ---------- pages ----------
     tdc-shell.css turns view transitions on; these events pair up the team logo and call it off when motion is off. */
  function teamOf(url) { try { var u = new URL(url); return /\/team(\.html)?$/.test(u.pathname) ? u.searchParams.get('team') : null; } catch (e) { return null; } }
  function logoFor(name) {   // the logo to pair: this page's own header, or the row that links to that team if it is on screen
    var hero = document.querySelector('.hero-dlogo'); if (hero) return hero;
    if (!name) return null;
    var a = Array.prototype.filter.call(document.querySelectorAll('a[data-tn]'), function (x) { return x.getAttribute('data-tn') === name || teamOf(x.href) === name; })[0];
    var im = a && a.querySelector('img'), b = im && im.getBoundingClientRect();
    return b && b.width && b.top > 60 && b.bottom < window.innerHeight - 60 ? im : null;
  }
  function pair(vt, name) { var im = logoFor(name); if (!im) return; im.style.viewTransitionName = 'tdc-team'; vt.finished.then(done, done); function done() { im.style.viewTransitionName = ''; } }
  window.addEventListener('pageswap', function (e) {
    if (!e.viewTransition) return; if (!isOn()) { e.viewTransition.skipTransition(); return; }
    var to = e.activation && e.activation.entry && e.activation.entry.url; if (teamOf(to) || teamOf(location.href)) pair(e.viewTransition, teamOf(to));
  });
  window.addEventListener('pagereveal', function (e) {
    if (!e.viewTransition) return; if (!isOn()) { e.viewTransition.skipTransition(); return; }
    var from = window.navigation && navigation.activation && navigation.activation.from && navigation.activation.from.url; pair(e.viewTransition, teamOf(from));
  });

  function scan() { document.querySelectorAll('table.sheet').forEach(adopt); document.querySelectorAll('[data-tick]').forEach(ticker); document.querySelectorAll('[data-line]').forEach(line); }
  var queued = false;
  new MutationObserver(function (ms) {   // tables that pages build later
    if (queued) return;
    for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) {
      var x = ms[i].addedNodes[j];
      if (x.nodeType === 1 && x.tagName !== 'TR' && (x.matches('table.sheet,[data-tick],[data-line]') || x.querySelector('table.sheet,[data-tick],[data-line]'))) { queued = true; Promise.resolve().then(function () { queued = false; scan(); }); return; }
    }
  }).observe(root, { childList: true, subtree: true });

  document.addEventListener('touchstart', function () {}, { passive: true });   // iPhone Safari only shows :active (the press) when a page listens for touches

  window.TDCMotion = { on: isOn, set: set, scan: scan };
})();
