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

  /* ----------------------------------------------------------------- menu */

  var menu = document.getElementById('menu');
  var menuBtn = document.getElementById('menu-btn');
  if (menu && menuBtn) {
    var items = [].slice.call(menu.querySelectorAll('.menu-list a'));
    var peek = menu.querySelector('.menu-peek');
    var peekImg = peek && peek.querySelector('img');
    var label = menuBtn.querySelector('.sr-only');
    var lastFocus = null;

    // Split each title into letters, each with its own scatter and delay, so
    // the titles assemble the way the hero's splats land.
    items.forEach(function (a, row) {
      var t = a.querySelector('.menu-t');
      var text = t.textContent;
      t.setAttribute('aria-label', text);
      t.textContent = '';
      // letters sit inside unbreakable words, so a long title wraps by word
      var word = null;
      text.split('').forEach(function (c, i) {
        if (c === ' ') { t.appendChild(document.createTextNode(' ')); word = null; return; }
        if (!word) { word = document.createElement('span'); word.className = 'wd'; t.appendChild(word); }
        var s = document.createElement('span');
        s.className = 'ch';
        s.setAttribute('aria-hidden', 'true');
        s.textContent = c;
        var ang = Math.random() * Math.PI * 2;
        var r = 40 + Math.random() * 120;
        s.style.setProperty('--dx', (Math.cos(ang) * r).toFixed(1) + 'px');
        s.style.setProperty('--dy', (Math.sin(ang) * r * 0.6 + 30).toFixed(1) + 'px');
        s.style.setProperty('--rot', ((Math.random() - 0.5) * 70).toFixed(1) + 'deg');
        s.style.setProperty('--d', (120 + row * 55 + i * 14 + Math.random() * 90).toFixed(0) + 'ms');
        word.appendChild(s);
      });
    });

    // the socials ride along in the menu's footer
    var heroSoc = document.querySelector('.hero .socials');
    var foot = menu.querySelector('.menu-foot');
    if (heroSoc && foot) {
      var soc = heroSoc.cloneNode(true);
      soc.removeAttribute('aria-label');
      foot.insertBefore(soc, foot.firstChild);
    }

    var isOpen = function () { return root.classList.contains('menu-open'); };

    var setOrigin = function () {
      var r = menuBtn.getBoundingClientRect();
      menu.style.setProperty('--mx', (r.left + r.width / 2) + 'px');
      menu.style.setProperty('--my', (r.top + r.height / 2) + 'px');
    };

    var openMenu = function () {
      setOrigin();
      lastFocus = document.activeElement;
      root.classList.add('menu-open');
      menu.removeAttribute('inert');
      menu.setAttribute('aria-hidden', 'false');
      menuBtn.setAttribute('aria-expanded', 'true');
      if (label) label.textContent = 'Close the section menu';
      var here = menu.querySelector('.is-here') || items[0];
      setTimeout(function () { if (isOpen()) here.focus({ preventScroll: true }); }, 60);
    };

    var closeMenu = function (keepFocus) {
      setOrigin();
      root.classList.remove('menu-open');
      menu.setAttribute('inert', '');
      menu.setAttribute('aria-hidden', 'true');
      menuBtn.setAttribute('aria-expanded', 'false');
      if (label) label.textContent = 'Open the section menu';
      if (peek) peek.classList.remove('is-on');
      if (!keepFocus && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    };

    menuBtn.addEventListener('click', function () {
      if (isOpen()) closeMenu(); else openMenu();
    });

    var go = function (a) {
      var id = a.getAttribute('href').slice(1);
      var target = document.getElementById(id);
      a.classList.add('is-poked');
      setTimeout(function () {
        closeMenu(true);
        if (!target) return;
        target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        try { history.replaceState(null, '', '#' + id); } catch (e) {}
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }, reduce ? 0 : 260);
    };

    items.forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); go(a); });
      a.addEventListener('animationend', function () { a.classList.remove('is-poked'); });
      // a tap jiggles the letters before the menu folds away
      a.addEventListener('touchstart', function () {
        a.classList.remove('is-poked');
        void a.offsetWidth;
        a.classList.add('is-poked');
      }, { passive: true });
    });

    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (isOpen()) {
        if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
        var n = parseInt(e.key, 10);
        if (n >= 1 && n <= items.length) { e.preventDefault(); go(items[n - 1]); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          var i = items.indexOf(document.activeElement);
          i = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
          items[i].focus();
          return;
        }
        // keep Tab inside the menu and its button
        if (e.key === 'Tab') {
          var stops = [menuBtn].concat(items, [].slice.call(menu.querySelectorAll('.menu-foot a')));
          var at = stops.indexOf(document.activeElement);
          e.preventDefault();
          at = e.shiftKey ? (at - 1 + stops.length) % stops.length : (at + 1) % stops.length;
          stops[at].focus();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        openMenu();
      }
    });

    window.addEventListener('resize', function () { if (isOpen()) setOrigin(); }, { passive: true });

    // A preview of the section trails the cursor on a spring, leaning into
    // its motion.
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (peek && fine) {
      var px = -999, py = -999, tx = -999, ty = -999, vx = 0, running = false;
      var tick = function () {
        var nx = px + (tx - px) * 0.16;
        var ny = py + (ty - py) * 0.16;
        vx = vx * 0.8 + (nx - px) * 0.2;
        px = nx; py = ny;
        var w = peek.offsetWidth, h = peek.offsetHeight;
        peek.style.setProperty('--px', (px + 28).toFixed(1) + 'px');
        peek.style.setProperty('--py', (py - h * 0.5).toFixed(1) + 'px');
        peek.style.setProperty('--pr', Math.max(-12, Math.min(12, vx * 0.6)).toFixed(2) + 'deg');
        var on = peek.classList.contains('is-on');
        peek.style.transform = 'translate3d(var(--px), var(--py), 0) rotate(var(--pr)) scale(' + (on ? 1 : 0.6) + ')';
        if (isOpen() && (Math.abs(tx - px) > 0.3 || Math.abs(ty - py) > 0.3 || Math.abs(vx) > 0.05)) {
          requestAnimationFrame(tick);
        } else {
          running = false;
        }
      };
      var kick = function () { if (!running) { running = true; requestAnimationFrame(tick); } };

      menu.addEventListener('pointermove', function (e) {
        tx = e.clientX; ty = e.clientY;
        if (px < -900) { px = tx; py = ty; }
        kick();
      });
      items.forEach(function (a) {
        a.addEventListener('pointerenter', function () {
          var src = a.getAttribute('data-shot');
          peek.classList.toggle('is-mark', !src);
          if (src && peekImg.getAttribute('src') !== src) peekImg.setAttribute('src', src);
          peek.classList.add('is-on');
          kick();
        });
        a.addEventListener('pointerleave', function () { peek.classList.remove('is-on'); kick(); });
      });
    }

    // mark the section being read
    if (hasIO) {
      var mo = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          items.forEach(function (a) {
            a.classList.toggle('is-here', a.getAttribute('href') === '#' + en.target.id);
          });
        });
      }, { rootMargin: '-45% 0px -45% 0px' });
      items.forEach(function (a) {
        var sec = document.getElementById(a.getAttribute('href').slice(1));
        if (sec) mo.observe(sec);
      });
    }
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
