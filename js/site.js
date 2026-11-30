/* site.js — theme, nav state, scroll reveals, the work index, lazy video. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;

  /* ---------------------------------------------------------------- theme */

  var btn = document.getElementById('theme-btn');
  if (btn) {
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
      window.dispatchEvent(new CustomEvent('themechange', { detail: next }));
    });
  }

  /* ------------------------------------------------------------------ nav */

  var nav = document.getElementById('nav');
  if (nav) {
    var stick = function () { nav.classList.toggle('is-stuck', window.scrollY > 10); };
    stick();
    window.addEventListener('scroll', stick, { passive: true });
  }

  /* -------------------------------------------------------------- reveals */

  var ups = document.querySelectorAll('.up');
  if (reduce || !hasIO) {
    Array.prototype.forEach.call(ups, function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    Array.prototype.forEach.call(ups, function (el, i) {
      el.style.transitionDelay = (i % 3) * 70 + 'ms';
      io.observe(el);
    });
  }

  /* ----------------------------------------------------------- side rail */

  var railLinks = document.querySelectorAll('.rail a');
  if (hasIO && railLinks.length) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var link = document.querySelector('.rail a[data-rail="' + en.target.id + '"]');
        if (link) link.classList.toggle('on', en.isIntersecting);
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    Array.prototype.forEach.call(railLinks, function (a) {
      var sec = document.getElementById(a.getAttribute('data-rail'));
      if (sec) ro.observe(sec);
    });
  }

  /* ----------------------------------------------------- project scatter */

  // The side projects keep the simple in-flow scatter: nearest to the middle
  // of the viewport comes forward.
  var scatter = document.querySelector('.scatter');
  if (scatter && !reduce) {
    var sheets = [].slice.call(scatter.querySelectorAll('.paper'));
    var hovering = null;
    var sTicking = false;
    var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    var apply = function (el) {
      scatter.classList.toggle('has-front', !!el);
      sheets.forEach(function (s) { s.classList.toggle('is-front', s === el); });
    };

    var pick = function () {
      sTicking = false;
      if (hovering) return;
      var mid = window.innerHeight / 2;
      var box = scatter.getBoundingClientRect();
      if (box.bottom < 80 || box.top > window.innerHeight - 80) {
        apply(null);
        return;
      }
      var best = null, bestD = Infinity;
      for (var i = 0; i < sheets.length; i++) {
        var r = sheets[i].getBoundingClientRect();
        var d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestD) { bestD = d; best = sheets[i]; }
      }
      apply(bestD < window.innerHeight * 0.42 ? best : null);
    };

    var onSScroll = function () {
      if (sTicking) return;
      sTicking = true;
      requestAnimationFrame(pick);
    };

    window.addEventListener('scroll', onSScroll, { passive: true });
    window.addEventListener('resize', onSScroll, { passive: true });

    if (canHover) {
      sheets.forEach(function (s) {
        s.addEventListener('mouseenter', function () { hovering = s; apply(s); });
        s.addEventListener('mouseleave', function () {
          if (hovering === s) hovering = null;
          onSScroll();
        });
      });
    }

    sheets.forEach(function (s) {
      s.addEventListener('focusin', function () { apply(s); });
    });

    pick();
  }

  /* --------------------------------------------------------- play frame */

  // Each demo page lays out the same way, but its game card's height depends on
  // the game (the dino's canvas is 128x48, the others 96x64). Measured card
  // heights: dino 266@568 / 373@853, the others 437@588 / 446@853 — hence the
  // per-game slope and intercept carried on each button.
  var playFrame = document.getElementById('play-frame');
  var picks = [].slice.call(document.querySelectorAll('.play-pick button'));

  if (playFrame && picks.length) {
    var active = null;

    var place = function () {
      if (!active) return;
      var w = playFrame.getBoundingClientRect().width;
      if (!w) return;
      var card = w;                                   // the page padding is cropped
      var top = Math.min(88, 80 + 0.0281 * (card - 568));
      var h = +active.dataset.ha * card + +active.dataset.hb;
      playFrame.style.setProperty('--crop-top', top.toFixed(1) + 'px');
      playFrame.style.height = Math.round(h + 6) + 'px';   // a little slack, never clip the card
    };

    var load = function (btn) {
      // Too narrow to crop reliably (the demo's own header wraps), and nobody
      // wants 113MB on a phone: send them to the game instead.
      if (window.__noEmbed || window.innerWidth < 620) {
        window.open(btn.dataset.src, '_blank', 'noopener');
        return;
      }
      active = btn;
      picks.forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      playFrame.style.aspectRatio = 'auto';
      playFrame.innerHTML = '';
      var f = document.createElement('iframe');
      f.src = btn.dataset.src;
      f.title = btn.textContent.trim() + ' — generated by the model';
      f.setAttribute('allow', 'fullscreen');
      f.setAttribute('scrolling', 'no');
      playFrame.appendChild(f);
      place();
    };

    picks.forEach(function (b) {
      b.addEventListener('click', function () { load(b); });
    });

    // The frame starts on whichever game is pre-selected, but waits for a click:
    // nobody should be handed 116MB for scrolling past.
    var starter = playFrame.querySelector('[data-play-start]');
    if (starter) {
      starter.addEventListener('click', function () {
        var chosen = picks.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })[0] || picks[0];
        load(chosen);
      });
    }

    window.addEventListener('resize', place, { passive: true });
  }

  /* -------------------------------------------------------- clip strips */

  // Every clip hangs at the same height, with its width coming from its own
  // aspect ratio. The height is solved from the container so the row fills
  // exactly; when that would make them too small, they keep the floor height
  // and wrap instead — still all the same height.
  var strips = [].slice.call(document.querySelectorAll('.strip-wrap .strip'));
  if (strips.length) {
    var fitStrip = function (strip) {
      var clips = [].slice.call(strip.querySelectorAll('.strip-clip'));
      if (!clips.length) return;
      var ratios = clips.map(function (c) {
        var v = c.querySelector('video');
        var w = v && +v.getAttribute('width');
        var hh = v && +v.getAttribute('height');
        return w && hh ? w / hh : 1.6;
      });
      var sum = ratios.reduce(function (a, b) { return a + b; }, 0);
      var gap = parseFloat(getComputedStyle(strip).columnGap) || 10;
      var avail = strip.clientWidth - gap * (clips.length - 1);
      // floor, and leave a pixel of slack: fractional widths round up and would
      // otherwise overflow the row by a hair and wrap it
      var h = Math.min(152, Math.max(96, Math.floor((avail - 2) / sum)));
      clips.forEach(function (c) { c.style.height = h + 'px'; });
    };
    var fitStrips = function () { strips.forEach(fitStrip); };
    fitStrips();
    window.addEventListener('resize', fitStrips, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStrips);
  }

  /* ---------------------------------------------------------- lazy video */

  var vids = document.querySelectorAll('video[data-lazy-video]');
  // On phones the poster frame is the visual: no point pulling tens of
  // megabytes of video over a cellular connection.
  var dataSaver = window.matchMedia('(max-width: 700px)').matches ||
    (navigator.connection && navigator.connection.saveData);

  if (dataSaver) {
    // The poster frame is the visual on a phone, and each sheet already links
    // to the project, so nothing is lost by never fetching the video.
    Array.prototype.forEach.call(vids, function (v) {
      v.removeAttribute('data-lazy-video');
    });
    vids = [];
  }

  if (hasIO) {
    var vo = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (en.isIntersecting) {
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { rootMargin: '220px 0px', threshold: 0.1 });
    Array.prototype.forEach.call(vids, function (v) { vo.observe(v); });
  } else {
    Array.prototype.forEach.call(vids, function (v) {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    });
  }
})();
