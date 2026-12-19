/* tdc-searchx.js — "search expand": a page's filter search box starts as a round magnifier and, when tapped, stretches
 * open into the full box (the circle itself grows; the cursor goes straight in). Left empty, it shrinks back into the
 * circle on blur or Esc; a box with text stays open.
 *
 * Applies to text/search inputs whose placeholder starts with "Search" (or any input with data-sx), except in the top
 * nav, dialogs and anything under data-nosx. Nothing is added to the page: the input itself is the circle, so its id,
 * events and the page's own handlers are untouched.
 */
(function () {
  'use strict';
  if (window.TDCSearchX) return;
  var SEL = 'input[data-sx],input[type="search"][placeholder^="Search"],input[type="text"][placeholder^="Search"]';
  var SKIP = 'nav,header,.tdn-wrap,[role="dialog"],[data-nosx],.tdc-search,#tdcSearch';
  var ICON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238B929D' stroke-width='2.4' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='6.5'/%3E%3Cpath d='m20 20-4.2-4.2'/%3E%3C/svg%3E\")";
  var D = 36;   // the closed circle

  var css = document.createElement('style');
  css.textContent =
    'input.tdc-sx{box-sizing:border-box;background-image:' + ICON + '!important;background-repeat:no-repeat!important;background-size:16px 16px!important;' +
      'background-position:11px 50%!important;transition:max-width .38s cubic-bezier(.3,1.15,.5,1),border-radius .38s ease,padding .38s ease,color .2s ease;}' +
    'input.tdc-sx.shut{cursor:pointer;color:transparent!important;caret-color:transparent;}' +
    'input.tdc-sx.shut::placeholder{color:transparent!important;}' +
    'input.tdc-sx.shut:hover{border-color:var(--border2,var(--border))!important;}' +
    '@media (prefers-reduced-motion:reduce){input.tdc-sx{transition:max-width .16s ease,border-radius .16s ease,padding .16s ease;}}';
  (document.head || document.documentElement).appendChild(css);

  function adopt(inp) {
    if (inp.__sx || inp.closest(SKIP) || inp.type === 'hidden') return;
    var w = inp.offsetWidth; if (!w) return;          // not laid out yet: the observer tries again when it is
    inp.__sx = true;
    var r0 = getComputedStyle(inp).borderTopLeftRadius;
    inp.classList.add('tdc-sx');
    // inline !important so a page's own "#id … !important" padding/width can't hold the box open or shut
    var set = function (k, v) { inp.style.setProperty(k, v, 'important'); };
    function shut() {
      if (inp.value) return;
      inp.classList.add('shut');
      set('max-width', D + 'px'); set('min-width', D + 'px'); set('height', D + 'px');
      set('padding-left', '0'); set('padding-right', '0'); set('border-radius', D + 'px');
      inp.setAttribute('aria-expanded', 'false');
    }
    function open() {
      if (!inp.classList.contains('shut')) return;
      inp.classList.remove('shut');
      set('max-width', w + 'px'); set('min-width', D + 'px');
      set('padding-left', '34px'); set('padding-right', '12px'); set('border-radius', r0);
      inp.style.removeProperty('height');
      inp.setAttribute('aria-expanded', 'true');
    }
    inp.addEventListener('focus', open);
    inp.addEventListener('pointerdown', open);
    inp.addEventListener('blur', function () { setTimeout(shut, 120); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !inp.value) inp.blur(); });
    inp.addEventListener('input', function () { if (inp.value) open(); });
    // a box the page fills later (URL ?q=, saved filters) has to open without a keystroke
    var t = setInterval(function () { if (!inp.isConnected) return clearInterval(t); if (inp.value && inp.classList.contains('shut')) open(); }, 800);
    inp.classList.add('shut');   // first paint closed, with no animation from the full width
    var tr = inp.style.transition; inp.style.transition = 'none';
    shut(); if (inp.value || document.activeElement === inp) open();
    void inp.offsetWidth; inp.style.transition = tr;
  }

  function scan() { document.querySelectorAll(SEL).forEach(adopt); }
  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; scan(); }, 60); }
  new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { soon(); return; } }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  window.addEventListener('load', scan);
  window.TDCSearchX = { scan: scan };
})();
