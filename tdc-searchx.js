/* tdc-searchx.js — "search expand": a page's filter search box starts as a round magnifier button and opens into the
 * full box when tapped (focus goes straight in). It closes again when you leave it empty (blur or Esc); a box that has
 * text, or that the page fills from the URL, stays open.
 *
 * Applies to text/search inputs whose placeholder starts with "Search" (or any input with data-sx), except in the top
 * nav, dialogs and anything under data-nosx. Input events, ids and the page's own handlers are untouched: only a
 * button is added before the input and a class toggled on it.
 */
(function () {
  'use strict';
  if (window.TDCSearchX) return;
  var SEL = 'input[data-sx],input[type="search"][placeholder^="Search"],input[type="text"][placeholder^="Search"]';
  var SKIP = 'nav,header,.tdn-wrap,[role="dialog"],[data-nosx],.tdc-search,#tdcSearch';
  var ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>';

  var css = document.createElement('style');
  css.textContent =
    '.tdc-sxb{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:36px;height:36px;padding:0;margin:0;border:1px solid var(--border);border-radius:999px;' +
      'background:var(--bg);color:var(--text2);cursor:pointer;vertical-align:middle;transition:transform .12s ease,background .15s,color .15s,width .25s ease,opacity .2s,border-color .2s;}' +
    '.tdc-sxb:hover{color:var(--text);border-color:var(--border2,var(--border));}' +
    '.tdc-sxb:active{transform:scale(.92);}' +
    '.tdc-sxb:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}' +
    '.tdc-sxb.open{width:0;opacity:0;border-width:0;pointer-events:none;overflow:hidden;}' +
    'input.tdc-sx{transition:max-width .3s cubic-bezier(.3,1.1,.5,1),opacity .2s ease,padding .3s ease,border-width .3s;box-sizing:border-box;}' +
    'input.tdc-sx.shut{max-width:0!important;min-width:0!important;opacity:0;padding-left:0!important;padding-right:0!important;border-width:0!important;margin:0!important;}' +
    '@media (prefers-reduced-motion:reduce){.tdc-sxb,input.tdc-sx{transition:none;}}';
  (document.head || document.documentElement).appendChild(css);

  function adopt(inp) {
    if (inp.__sx || inp.closest(SKIP) || inp.type === 'hidden') return;
    var w = inp.offsetWidth; if (!w) return;          // not laid out yet: the observer tries again when it is
    inp.__sx = true;
    inp.classList.add('tdc-sx');
    inp.style.maxWidth = w + 'px';                    // the box's own width is where it opens to
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tdc-sxb'; b.innerHTML = ICON;
    b.setAttribute('aria-label', inp.getAttribute('placeholder') || 'Search');
    inp.parentNode.insertBefore(b, inp);
    // closed: inline !important, so a page's own #id … !important padding can't hold a sliver of the box open
    var SHUT = { 'max-width': '0', 'min-width': '0', 'padding-left': '0', 'padding-right': '0', 'border-width': '0', 'margin-left': '0', 'margin-right': '0' };
    function setShut(on) { Object.keys(SHUT).forEach(function (k) { if (on) inp.style.setProperty(k, SHUT[k], 'important'); else inp.style.removeProperty(k); }); if (!on) inp.style.maxWidth = w + 'px'; }
    function open(focus) { setShut(false); inp.classList.remove('shut'); b.classList.add('open'); b.setAttribute('aria-expanded', 'true'); if (focus) setTimeout(function () { inp.focus(); }, 30); }
    function shut() { if (inp.value) return; setShut(true); inp.classList.add('shut'); b.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', function () { open(true); });
    inp.addEventListener('blur', function () { setTimeout(shut, 120); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !inp.value) { inp.blur(); b.focus(); } });
    // a page that fills the box later (URL ?q=, a "clear" button) keeps it in the right state
    inp.addEventListener('input', function () { if (inp.value) open(false); });
    if (inp.value || document.activeElement === inp) open(false); else shut();
  }

  function scan() { document.querySelectorAll(SEL).forEach(adopt); }
  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; scan(); }, 60); }
  new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { soon(); return; } }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  window.addEventListener('load', scan);
  window.TDCSearchX = { scan: scan };
})();
