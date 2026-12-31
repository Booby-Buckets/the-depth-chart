/* tdc-glide.js — the "tap pill glide": in a row of toggle pills, the highlighted pill slides to the one you tap instead
 * of jumping. Drop the script on a page; it finds the rows itself and follows rows that are rebuilt or appear later.
 *
 * A row is any element matching ROWS below whose buttons/links mark the chosen one with .on, .active,
 * aria-pressed="true" or aria-selected="true". The script puts one absolutely positioned pill behind the row's items,
 * copies the chosen item's own background + corner radius onto it, makes the items' own backgrounds transparent and
 * moves the pill whenever the chosen item changes (class flip or the whole row re-rendered). Opt a row out with
 * data-noglide; opt any other row in with data-glide. Respects prefers-reduced-motion (the pill just jumps).
 */
(function () {
  'use strict';
  if (window.TDCGlide) return;
  var ROWS = '[data-glide],.filter-pills,.ix-level,.tdc-mode,.ui-seg,.seg,.statmode-row,.gl-seasons';
  var ON = '.on,.active,[aria-pressed="true"],[aria-selected="true"]';
  // last pill box per row id, so a row rebuilt by innerHTML (the conference pills) still glides from the old spot
  var keyOf = function (r) { return r.id ? '#' + r.id : null; };
  var lastByKey = {};

  var css = document.createElement('style');
  css.textContent =
    '.tdc-glide{position:relative;isolation:isolate;}' +
    '.tdc-glide>.tdc-gp{position:absolute;left:0;top:0;z-index:0;pointer-events:none;will-change:transform,width;' +
      'transition:transform .32s cubic-bezier(.3,1.25,.5,1),width .32s cubic-bezier(.3,1.25,.5,1),height .2s ease,opacity .15s;}' +
    '.tdc-glide>.tdc-gp.still{transition:none;}' +
    '.tdc-glide>:not(.tdc-gp){position:relative;z-index:1;background-color:transparent!important;background-image:none!important;transition:color .2s ease,transform .12s ease;}' +
    '.tdc-glide>:not(.tdc-gp):active{transform:scale(.95);}' +
    '@media (prefers-reduced-motion:reduce){html:not([data-motion="on"]) .tdc-glide>.tdc-gp{transition:transform .16s ease,width .16s ease,height .16s ease,opacity .1s;}html:not([data-motion="on"]) .tdc-glide>:not(.tdc-gp):active{transform:none;}}';
  (document.head || document.documentElement).appendChild(css);

  function items(row) { return Array.prototype.filter.call(row.children, function (c) { return !c.classList.contains('tdc-gp') && /^(BUTTON|A|LABEL|SPAN|DIV|LI)$/.test(c.tagName); }); }
  function chosen(row) { var it = items(row); for (var i = 0; i < it.length; i++) if (it[i].matches(ON)) return it[i]; return null; }

  // Items go see-through so the pill shows behind them. Inline !important, because pages style these buttons with
  // "#id .btn … !important" (the index conference row did), which beats any stylesheet rule and hid the pill.
  function clear(row) { items(row).forEach(function (c) { c.style.setProperty('background-color', 'transparent', 'important'); c.style.setProperty('background-image', 'none', 'important'); }); }
  // the chosen item's own look, read with the glide class and the inline clear off so its real background shows
  function look(row, el) {
    // transition off while reading: the buttons' own "background .18s" would otherwise hand back the half-faded value
    var tr = el.style.transition; el.style.setProperty('transition', 'none', 'important');
    row.classList.remove('tdc-glide'); el.style.removeProperty('background-color'); el.style.removeProperty('background-image');
    var cs = getComputedStyle(el), o = { bg: cs.backgroundColor, img: cs.backgroundImage, r: cs.borderRadius, sh: cs.boxShadow, bc: cs.borderTopColor, bw: cs.borderTopWidth };
    row.classList.add('tdc-glide'); clear(row);
    void el.offsetWidth; el.style.removeProperty('transition'); if (tr) el.style.transition = tr;
    return o;
  }

  function place(row, instant) {
    var el = chosen(row), pill = row.querySelector(':scope>.tdc-gp');
    if (!el || !el.offsetWidth) { if (pill) pill.style.opacity = '0'; return; }
    clear(row);
    if (!pill) {
      pill = document.createElement('span'); pill.className = 'tdc-gp still'; pill.setAttribute('aria-hidden', 'true');
      row.insertBefore(pill, row.firstChild);
      var prev = row.__gpLast || (keyOf(row) && lastByKey[keyOf(row)]);
      if (prev) { pill.style.transform = 'translate(' + prev.x + 'px,' + prev.y + 'px)'; pill.style.width = prev.w + 'px'; pill.style.height = prev.h + 'px'; instant = false; }
      void pill.offsetWidth;   // commit the start box before the transition is switched on
    }
    if (el !== row.__gpEl) {   // look only changes with the chosen item (or a theme flip, handled below)
      var L = look(row, el);
      var none = /rgba\(0, 0, 0, 0\)|transparent/.test(L.bg) && L.img === 'none';
      pill.style.background = none ? 'var(--bg3, rgba(127,127,127,.15))' : (L.img !== 'none' ? L.img : L.bg);
      pill.style.borderRadius = L.r; pill.style.boxShadow = L.sh === 'none' ? '' : L.sh;
      pill.style.border = parseFloat(L.bw) ? L.bw + ' solid ' + L.bc : '';
      pill.style.boxSizing = 'border-box';
      // a transparent read usually means the row's CSS isn't in yet (scripts that inject their styles on first render):
      // don't cache it, and look again shortly
      if (none) { if (!row.__gpWait && (row.__gpTries = (row.__gpTries || 0) + 1) <= 8) { row.__gpWait = 1; setTimeout(function () { row.__gpWait = 0; place(row, true); }, 250); } }
      else row.__gpEl = el;
    }
    var box = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    if (instant) pill.classList.add('still'); else pill.classList.remove('still');
    pill.style.opacity = '1';
    pill.style.transform = 'translate(' + box.x + 'px,' + box.y + 'px)'; pill.style.width = box.w + 'px'; pill.style.height = box.h + 'px';
    row.__gpLast = box; if (keyOf(row)) lastByKey[keyOf(row)] = box;
    if (instant) { void pill.offsetWidth; pill.classList.remove('still'); }
    // a scrolling row (the conference pills): bring the chosen pill into view
    if (!instant && row.scrollWidth > row.clientWidth + 2) {
      var l = el.offsetLeft, r = l + el.offsetWidth;
      if (l < row.scrollLeft || r > row.scrollLeft + row.clientWidth) row.scrollTo({ left: Math.max(0, l - (row.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' });
    }
  }

  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) { es.forEach(function (e) { place(e.target, true); }); }) : null;
  function adopt(row) {
    if (row.__gp || row.hasAttribute('data-noglide') || row.closest('[data-noglide]')) return;
    if (items(row).length < 2) return;
    row.__gp = true;
    var cs = getComputedStyle(row); if (cs.position === 'static') row.style.position = 'relative';
    row.classList.add('tdc-glide');
    place(row, !(keyOf(row) && lastByKey[keyOf(row)]));
    new MutationObserver(function (ms) {
      // ignore our own writes: the pill's class/style and the row's tdc-glide class flip in look()
      ms = ms.filter(function (m) { return m.target !== row && !(m.target.classList && m.target.classList.contains('tdc-gp')) &&
        !(m.type === 'childList' && Array.prototype.every.call(m.addedNodes, function (n) { return n.classList && n.classList.contains('tdc-gp'); }) && !m.removedNodes.length); });
      if (!ms.length) return;
      var rebuilt = ms.some(function (m) { return m.type === 'childList'; });
      if (rebuilt) row.__gpEl = null;
      place(row, false);
    }).observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-selected'] });
    if (ro) ro.observe(row);
  }

  function scan(root) { (root || document).querySelectorAll(ROWS).forEach(adopt); }
  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; scan(); }, 30); }   // a timer, not rAF: rAF never fires in a background tab
  new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { soon(); return; } }).observe(document.documentElement, { childList: true, subtree: true });
  // theme flips change the pill colour: re-read every row's look
  new MutationObserver(function () { document.querySelectorAll('.tdc-glide').forEach(function (r) { r.__gpEl = null; place(r, true); }); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); }); else scan();
  window.addEventListener('load', function () { document.querySelectorAll('.tdc-glide').forEach(function (r) { r.__gpEl = null; place(r, true); }); });
  window.TDCGlide = { scan: scan, refresh: function (row) { place(row, true); } };
})();
