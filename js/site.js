/* site.js — theme, nav state, the section menu, scroll reveals, lazy video. */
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
        if (id === 'top') window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        else target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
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
        var byKey = items.filter(function (a) { return a.getAttribute('data-key') === e.key; })[0];
        if (byKey) { e.preventDefault(); go(byKey); return; }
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

  /* ---------------------------------------------------------- kite & wind */

  // Behind the page, the wind blows: a stream runs down the margins (with a
  // stop beside each section and a kite loop on every other leg) and gusts
  // drift across. A kite flies the stream as you scroll, towing a tiny rider,
  // and inks the stream where it has been. Everything is drawn on one fixed
  // canvas in viewport space, so only what is on screen is ever drawn.
  var main = document.getElementById('main');
  var sections = main ? [].slice.call(main.querySelectorAll('section.sec')) : [];
  var cv = document.createElement('canvas');
  var ctx = cv.getContext && cv.getContext('2d');
  if (main && sections.length && ctx) {
    var NS = 'http://www.w3.org/2000/svg';
    cv.className = 'windfield';
    cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);

    // a path to measure the route with (geometry needs it in the document)
    var meas = document.createElementNS(NS, 'svg');
    meas.setAttribute('class', 'windfield-measure');
    meas.setAttribute('aria-hidden', 'true');
    var route = document.createElementNS(NS, 'path');
    meas.appendChild(route);
    document.body.appendChild(meas);

    var STEP = 4;                         // route samples every STEP px
    var xs = [], ys = [], wy = [], wl = [], stopsXY = [], total = 0, narrow = false;
    var cur = 0, target = 0, W = 0, H = 0, dpr = 1;
    var col = {};

    var readColors = function () {
      var cs = getComputedStyle(root);
      col.accent = cs.getPropertyValue('--accent').trim() || '#b2603c';
      col.ink = cs.getPropertyValue('--ink').trim() || '#17191c';
      col.mute = cs.getPropertyValue('--ink-mute').trim() || '#8d9298';
      col.bg = cs.getPropertyValue('--bg').trim() || '#f7f6f3';
    };

    var build = function () {
      var w = main.clientWidth, h = main.offsetHeight;
      narrow = w < 700;
      var wrapW = Math.min(w, 1180);
      var gutter = parseFloat(getComputedStyle(document.querySelector('.wrap')).paddingLeft) || 22;
      var margin = (w - wrapW) / 2 + gutter;
      var lx = Math.max(10, margin * 0.45), rx = w - lx;
      var r = Math.max(18, Math.min(42, margin * 0.34));
      var mainTop = main.getBoundingClientRect().top + window.scrollY;
      var f = function (n) { return n.toFixed(1); };

      var pts = [{ x: lx, y: 0 }];
      var ends = [];                       // where each section's content stops
      sections.forEach(function (sec, i) {
        var label = sec.querySelector('.sec-head') || sec;
        pts.push({ x: i % 2 ? rx : lx, y: label.getBoundingClientRect().top + window.scrollY - mainTop + 14 });
        ends.push(sec.getBoundingClientRect().bottom + window.scrollY - mainTop - (parseFloat(getComputedStyle(sec).paddingBottom) || 0));
      });
      pts.push({ x: w * 0.5, y: h - 8 });

      var d = 'M' + f(pts[0].x) + ' ' + f(pts[0].y);
      var lens = [0];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i];
        var dy = b.y - a.y;
        // cross the page only in the whitespace between sections
        var prevEnd = i >= 2 ? ends[i - 2] + 10 : a.y + dy * 0.45;
        var cross = Math.max(a.y + 20, Math.min(b.y - 40, prevEnd));
        var hh = b.y - cross;
        if (i > 1 && cross - a.y > 4 * r + 80) {
          if (i % 2 === 0 && i < pts.length - 1) {                 // a kite loop, out into the page
            var ly = a.y + (cross - a.y) * 0.5;
            var s = a.x < w / 2 ? 1 : -1, sw = s > 0 ? 0 : 1;
            d += ' L' + f(a.x) + ' ' + f(ly);
            d += ' A' + r + ' ' + r + ' 0 0 ' + sw + ' ' + f(a.x + 2 * s * r) + ' ' + f(ly);
            d += ' A' + r + ' ' + r + ' 0 0 ' + sw + ' ' + f(a.x) + ' ' + f(ly);
          }
          d += ' L' + f(a.x) + ' ' + f(cross);
          d += ' C' + f(a.x) + ' ' + f(cross + hh * 0.55) + ' ' + f(b.x) + ' ' + f(b.y - hh * 0.55) + ' ' + f(b.x) + ' ' + f(b.y);
        } else {
          d += ' C' + f(a.x) + ' ' + f(a.y + dy * 0.5) + ' ' + f(b.x) + ' ' + f(b.y - dy * 0.5) + ' ' + f(b.x) + ' ' + f(b.y);
        }
        route.setAttribute('d', d);
        lens.push(route.getTotalLength());
      }
      total = lens[lens.length - 1];
      xs = []; ys = [];
      for (var at = 0; at <= total; at += STEP) {
        var p = route.getPointAtLength(at);
        xs.push(p.x); ys.push(p.y);
      }
      // let the stream meander a little, square to its run, but come back
      // exactly onto each stop
      var A = narrow ? 5 : Math.max(6, Math.min(26, lx * 0.5));
      var ox = xs.slice(), oy = ys.slice();
      for (var j = 0; j < xs.length; j++) {
        var L = j * STEP, dmin = Infinity;
        for (var q = 0; q < lens.length; q++) dmin = Math.min(dmin, Math.abs(L - lens[q]));
        var e = Math.min(1, dmin / 140), taper = e * e * (3 - 2 * e);
        var j0 = Math.max(0, j - 3), j1 = Math.min(xs.length - 1, j + 3);
        var tx = ox[j1] - ox[j0], ty = oy[j1] - oy[j0], tl = Math.sqrt(tx * tx + ty * ty) || 1;
        var off = A * taper * (0.55 * Math.sin(L * 0.009 + 0.7) + 0.3 * Math.sin(L * 0.023 + 2.1) + 0.15 * Math.sin(L * 0.051));
        xs[j] = ox[j] - ty / tl * off;
        ys[j] = oy[j] + tx / tl * off;
      }
      wy = pts.map(function (p) { return p.y; });
      wl = lens;
      stopsXY = pts.slice(1, -1);
      aim();
      cur = target;
    };

    var aim = function () {
      var y = window.innerHeight * 0.62 - main.getBoundingClientRect().top;
      if (!wy.length || y <= wy[0]) { target = 0; return; }
      for (var i = 1; i < wy.length; i++) {
        if (y < wy[i]) {
          target = wl[i - 1] + (y - wy[i - 1]) / Math.max(1, wy[i] - wy[i - 1]) * (wl[i] - wl[i - 1]);
          return;
        }
      }
      target = total;
    };

    // position and heading at a distance along the route
    var at = function (L) {
      var n = xs.length;
      if (!n) return { x: 0, y: 0, a: 0 };
      var k = Math.max(0, Math.min(n - 1, L / STEP));
      var i = Math.min(n - 2, Math.floor(k)), t = k - i;
      if (n < 2) return { x: xs[0], y: ys[0], a: Math.PI / 2 };
      var i0 = Math.max(0, i - 2), i1 = Math.min(n - 1, i + 3);
      return {
        x: xs[i] + (xs[i + 1] - xs[i]) * t,
        y: ys[i] + (ys[i + 1] - ys[i]) * t,
        a: Math.atan2(ys[i1] - ys[i0], xs[i1] - xs[i0])
      };
    };

    var resize = function () {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    };

    // gusts: thin wavy streaks blowing left to right
    var gusts = [];
    // the wind's direction drifts with where you are on the page, and slowly
    // over time, so different parts of the page blow a little differently
    var windAng = function (pageY) {
      return 0.32 * Math.sin(pageY * 0.0019 + clock * 0.11) + 0.14 * Math.sin(pageY * 0.0061 - clock * 0.23);
    };
    var spawn = function (g, anywhere) {
      g.len = 60 + Math.random() * 160;
      g.x = anywhere ? Math.random() * W : -g.len - Math.random() * W * 0.5;
      g.y = Math.random() * H;
      var an = windAng(g.y + window.scrollY) + (Math.random() - 0.5) * 0.16;
      g.dx = Math.cos(an); g.dy = Math.sin(an);
      g.v = 40 + Math.random() * 70;          // px per second
      g.amp = 2 + Math.random() * 5;
      g.k = 0.02 + Math.random() * 0.025;
      g.ph = Math.random() * 6.28;
      g.a = 0.1 + Math.random() * 0.16;
      return g;
    };
    var gustCount = function () { return Math.round(Math.min(18, Math.max(7, W / 90))); };

    var gust = 0, lastY = window.scrollY, lastT = performance.now(), clock = 0, side = 1;
    var ko = 0, kv = 0, roll = 0, rv = 0, kprev = null;   // the kite's spring

    var drawStream = function (oy, i0, i1, color, alpha, flow) {
      if (i1 <= i0) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.setLineDash([16, 12, 2, 12]);
      ctx.lineDashOffset = i0 * STEP - flow;   // same phase wherever we start
      ctx.beginPath();
      ctx.moveTo(xs[i0], ys[i0] + oy);
      for (var i = i0 + 1; i <= i1; i++) ctx.lineTo(xs[i], ys[i] + oy);
      ctx.stroke();
      ctx.restore();
    };

    // The kite, seen from behind: a deep C-shaped arc. A thick leading-edge
    // tube on the outside, the canopy inside it, ribs (struts) across, and
    // the wingtips curling down toward the rider. Drawn in its own frame,
    // with "up" (away from the rider) along -y, then rotated by phi.
    var KR = 28, KC = 10, KTH = 1.2;       // arc radius, centre (0, KC), half sweep
    var kpt = function (u, inset) {        // u in [-1, 1] along the span
      var al = u * KTH, rr = KR - inset;
      return { x: Math.sin(al) * rr, y: KC - Math.cos(al) * rr };
    };
    var depth = function (u) { return 7.5 * (1 - 0.6 * u * u); };
    var toScreen = function (k, phi, size, p) {
      var c = Math.cos(phi), s = Math.sin(phi);
      return { x: k.x + size * (p.x * c - p.y * s), y: k.y + size * (p.x * s + p.y * c) };
    };
    var drawKite = function (k, phi, size) {
      var u, p, N = 24, soft = narrow ? 0.6 : 1;   // on phones it flies over text
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(phi);
      ctx.scale(size, size);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // canopy
      ctx.beginPath();
      for (var i = 0; i <= N; i++) { u = -1 + 2 * i / N; p = kpt(u, 0); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      for (i = N; i >= 0; i--) { u = -1 + 2 * i / N; p = kpt(u, depth(u)); ctx.lineTo(p.x, p.y); }
      ctx.closePath();
      ctx.fillStyle = col.accent;
      ctx.globalAlpha = 0.95 * soft;
      ctx.fill();
      // a lighter panel along the trailing edge
      ctx.beginPath();
      for (i = 0; i <= N; i++) { u = -1 + 2 * i / N; p = kpt(u, depth(u) * 0.55); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      for (i = N; i >= 0; i--) { u = -1 + 2 * i / N; p = kpt(u, depth(u)); ctx.lineTo(p.x, p.y); }
      ctx.closePath();
      ctx.fillStyle = col.bg;
      ctx.globalAlpha = 0.28 * soft;
      ctx.fill();
      // struts
      ctx.strokeStyle = col.ink;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.5 * soft;
      ctx.beginPath();
      [-0.66, -0.33, 0, 0.33, 0.66].forEach(function (v) {
        var a = kpt(v, 0), b = kpt(v, depth(v) - 0.4);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      });
      ctx.stroke();
      // trailing edge
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = 0.4 * soft;
      ctx.beginPath();
      for (i = 0; i <= N; i++) { u = -1 + 2 * i / N; p = kpt(u, depth(u)); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      ctx.stroke();
      // leading-edge tube
      ctx.lineWidth = 3.2;
      ctx.globalAlpha = 0.92 * soft;
      ctx.beginPath();
      for (i = 0; i <= N; i++) { u = -1 + 2 * i / N; p = kpt(u, 0); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      ctx.stroke();
      ctx.restore();
    };

    // spray off the board's tail
    var spray = [];
    var bone = function (a, b, len, fwd) {   // the knee/elbow between a and b
      var vx = b.x - a.x, vy = b.y - a.y, d = Math.sqrt(vx * vx + vy * vy) || 1;
      var h = Math.sqrt(Math.max(0, len * len - d * d / 4));
      return { x: (a.x + b.x) / 2 + vy / d * h * fwd, y: (a.y + b.y) / 2 - vx / d * h * fwd };
    };

    // The rider, side on: hooked in at the waist, hanging back against the
    // kite with knees bent, front hand on the bar, back arm trailing toward
    // the water. dir is the way they ride (+1 right), lean in [0, 1].
    var drawRider = function (r, dir, lean, barC, n, size) {
      var L = function (x, y) { return { x: r.x + dir * x * size, y: r.y + y * size }; };
      var tilt = 0.12 + 0.55 * lean;
      var hip = { x: -1.5 - 4.5 * lean, y: -13 + 2.5 * lean };
      var sh = { x: hip.x - Math.sin(tilt) * 11, y: hip.y - Math.cos(tilt) * 11 };
      var hd = { x: hip.x - Math.sin(tilt) * 15.6, y: hip.y - Math.cos(tilt) * 15.6 };
      var ff = { x: 6.5, y: -1.4 }, bf = { x: -6, y: -0.6 };
      var kf = bone(hip, ff, 7.6, 1), kb = bone(hip, bf, 7.6, 1);
      var hand = { x: sh.x - 9 * Math.cos(0.45 + 0.3 * lean), y: sh.y + 9 * Math.sin(0.45 + 0.3 * lean) };
      var eb = { x: (sh.x + hand.x) / 2 - 0.5, y: (sh.y + hand.y) / 2 + 1 };
      var S = function (p) { return L(p.x, p.y); };
      var line = function (pts) {
        ctx.beginPath();
        pts.forEach(function (p, i) { p = S(p); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
        ctx.stroke();
      };
      ctx.save();
      ctx.strokeStyle = col.ink;
      ctx.fillStyle = col.ink;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.9;
      // the board, on its heel edge with the nose up a touch
      ctx.lineWidth = 2.6 * size;
      var b0 = L(-13, 0.4), bc = L(0, 1.6), b1 = L(13, -1.6);
      ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.quadraticCurveTo(bc.x, bc.y, b1.x, b1.y); ctx.stroke();
      ctx.lineWidth = 2.3 * size;
      line([ff, kf, hip]);
      line([bf, kb, hip]);
      ctx.lineWidth = 2.8 * size;
      line([hip, sh]);
      ctx.lineWidth = 1.7 * size;
      line([sh, eb, hand]);                    // back arm, trailing
      var shS = S(sh), elb = { x: (shS.x + barC.x) / 2, y: (shS.y + barC.y) / 2 + 1.5 * size };
      ctx.beginPath(); ctx.moveTo(shS.x, shS.y); ctx.lineTo(elb.x, elb.y); ctx.lineTo(barC.x, barC.y); ctx.stroke();
      var h = S(hd);
      ctx.beginPath(); ctx.arc(h.x, h.y, 3 * size, 0, 6.283); ctx.fill();
      // harness to bar (the chicken loop), and the bar across the lines
      var hk = S({ x: hip.x + 0.8, y: hip.y - 1.2 });
      ctx.lineWidth = 0.9 * size;
      ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.moveTo(hk.x, hk.y); ctx.lineTo(barC.x, barC.y); ctx.stroke();
      ctx.lineWidth = 1.7 * size;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(barC.x + n.x * 6 * size, barC.y + n.y * 6 * size);
      ctx.lineTo(barC.x - n.x * 6 * size, barC.y - n.y * 6 * size);
      ctx.stroke();
      ctx.restore();
      return { hook: hk, tail: L(-13, 0) };
    };

    var frame = function (now) {
      var dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      clock += dt;
      var y = window.scrollY;
      gust = Math.max(gust * Math.pow(0.08, dt), Math.min(4, Math.abs(y - lastY) / Math.max(dt, 0.001) / 900));
      lastY = y;

      if (!reduce) cur += (target - cur) * Math.min(1, dt * 6);
      else cur = target;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // gusts
      if (!reduce) {
        var want = gustCount();
        while (gusts.length < want) gusts.push(spawn({}, true));
        gusts.length = want;
        ctx.lineCap = 'round';
        ctx.strokeStyle = col.mute;
        ctx.lineWidth = 1.2;
        gusts.forEach(function (g) {
          var sp = g.v * (1 + gust * 2.2) * dt;
          g.x += g.dx * sp; g.y += g.dy * sp;
          if (g.x > W + 20 || g.y < -120 || g.y > H + 120) spawn(g, false);
          var fade = Math.min(1, (g.x + g.len) / 120, (W - g.x) / 120);
          ctx.globalAlpha = Math.max(0, g.a * fade * (0.8 + gust * 0.35));
          ctx.beginPath();
          for (var s = 0; s <= g.len; s += 8) {
            var wv = Math.sin((g.x + s) * g.k + g.ph + clock * 1.6) * g.amp * Math.sin(Math.PI * s / g.len);
            var px = g.x + g.dx * s - g.dy * wv;
            var py = g.y + g.dy * s + g.dx * wv;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      }

      if (xs.length) {
        var oy = main.getBoundingClientRect().top;
        // only the samples on screen
        var i0 = -1, i1 = -1;
        for (var i = 0; i < ys.length; i++) {
          var vy = ys[i] + oy;
          if (vy > -60 && vy < H + 60) { if (i0 < 0) i0 = i; i1 = i; }
        }
        var ic = Math.floor(cur / STEP);
        var flow = reduce ? 0 : clock * 38;
        if (i0 >= 0) {
          drawStream(oy, i0, Math.min(i1, ic), col.accent, 0.75, flow);
          drawStream(oy, Math.max(i0, ic), i1, col.mute, 0.45, flow);
        }

        // stops
        stopsXY.forEach(function (p, k) {
          var vy = p.y + oy;
          if (vy < -20 || vy > H + 20) return;
          var hit = cur >= wl[k + 1] - 1;
          ctx.beginPath();
          ctx.arc(p.x, vy, hit ? 5 : 4.5, 0, 6.283);
          ctx.fillStyle = hit ? col.accent : col.bg;
          ctx.globalAlpha = 1;
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = hit ? col.accent : col.mute;
          ctx.stroke();
        });

        // The rider surfs the stream with the kite up ahead of them on long
        // lines, 40-70 degrees above the water, sweeping a little to keep
        // power. Crossing the page they ride the way they cross; in a margin
        // they face into the page. Changing direction, the kite goes overhead
        // (side passes through 0), as it does in a real transition.
        var size = narrow ? 0.8 : 1.1;
        var rp = at(cur);
        rp.y += oy;
        rp.x = Math.max(20 * size, Math.min(W - 20 * size, rp.x));
        var cs = Math.cos(rp.a);
        var mid = rp.x > W * 0.3 && rp.x < W * 0.7;   // near an edge, always face into the page
        var want = mid && Math.abs(cs) > 0.35 ? (cs > 0 ? 1 : -1) : (rp.x > W / 2 ? -1 : 1);
        side += (want - side) * Math.min(1, dt * (reduce ? 60 : 2.5));
        var dir = side >= 0 ? 1 : -1;
        var sweep = reduce ? 0 : Math.sin(clock * 0.9) * 0.2 + Math.sin(clock * 2.1) * 0.05;
        // the kite rides a spring around its set angle: the local wind leans
        // it one way or the other, and a gust passing close shoves it along
        // and rolls it, then it settles back
        var push = 0;
        if (!reduce && kprev) {
          gusts.forEach(function (g) {
            var rx2 = kprev.x - g.x, ry2 = kprev.y - g.y;
            var t2 = Math.max(0, Math.min(g.len, rx2 * g.dx + ry2 * g.dy));
            var ddx = rx2 - g.dx * t2, ddy = ry2 - g.dy * t2;
            var prox = Math.exp(-(ddx * ddx + ddy * ddy) / 3600);
            push += prox * g.a * (g.dx * Math.cos(kprev.phi) + g.dy * Math.sin(kprev.phi)) * (1 + gust);
          });
          var local = windAng(rp.y + window.scrollY - 120) * 0.7;
          kv += (-12 * (ko - local) - 3.2 * kv + push * 22) * dt;
          ko = Math.max(-0.45, Math.min(0.45, ko + kv * dt));
          rv += (-38 * roll - 4.5 * rv + push * 40 + (Math.random() - 0.5) * gust * 30) * dt;
          roll = Math.max(-0.35, Math.min(0.35, roll + rv * dt));
        }
        var phi = side * (0.55 + sweep) + ko;  // the lines' angle from vertical
        phi = Math.max(-1, Math.min(1, phi));
        var lean = Math.min(1, Math.abs(phi) / 0.8);
        var ux = Math.sin(phi), uy = -Math.cos(phi), n = { x: Math.cos(phi), y: Math.sin(phi) };
        var reach = (narrow ? 100 : 158) + (reduce ? 0 : Math.sin(clock * 1.8) * 4);
        if (rp.y > -40 && rp.y - reach < H + 40 && cur > 2) {
          // the bar sits in front of the chest, out along the lines from the harness
          var hip = { x: rp.x + dir * (-1.5 - 4.5 * lean + 0.8) * size, y: rp.y + (-14.2 + 2.5 * lean) * size };
          var barC = { x: hip.x + ux * 11 * size, y: hip.y + uy * 11 * size };
          reach += reduce ? 0 : Math.min(10, Math.abs(push) * 40);   // a gust pulls the lines taut
          var kp = { x: barC.x + ux * reach, y: barC.y + uy * reach };
          kprev = { x: kp.x, y: kp.y, phi: phi };
          // spray
          if (!reduce) {
            var tl = { x: rp.x - dir * 13 * size, y: rp.y };
            var rate = 26 + Math.min(80, Math.abs(target - cur) * 0.6);
            for (var e = Math.random() * rate * dt * 2; e > 1 || Math.random() < e; e--) {
              spray.push({ x: tl.x, y: tl.y, vx: -dir * (20 + Math.random() * 50), vy: -(15 + Math.random() * 45), t: 0, life: 0.45 + Math.random() * 0.5, r: 0.6 + Math.random() * 1.1 });
              if (spray.length > 90) spray.shift();
            }
          }
          ctx.save();
          ctx.fillStyle = col.mute;
          spray = spray.filter(function (d) {
            d.t += dt;
            if (d.t > d.life) return false;
            d.vy += 150 * dt;
            d.x += d.vx * dt; d.y += d.vy * dt;
            ctx.globalAlpha = 0.55 * (1 - d.t / d.life);
            ctx.beginPath(); ctx.arc(d.x, d.y, d.r * size, 0, 6.283); ctx.fill();
            return true;
          });
          ctx.restore();
          // four lines: the back lines to the wingtips, the front lines to the leading edge
          var kr = phi + roll;
          var tips = [toScreen(kp, kr, size, kpt(-1, 0.5)), toScreen(kp, kr, size, kpt(1, 0.5))];
          var lead = [toScreen(kp, kr, size, kpt(-0.3, 0)), toScreen(kp, kr, size, kpt(0.3, 0))];
          ctx.save();
          ctx.strokeStyle = col.ink;
          ctx.globalAlpha = 0.38;
          ctx.lineWidth = 0.7;
          var sag = reduce ? 3 : Math.max(0.5, 4 + Math.sin(clock * 1.3) * 1.5 - Math.abs(push) * 30) * size;
          var cord = function (o, t) {
            var a = { x: barC.x + n.x * o * size, y: barC.y + n.y * o * size };
            ctx.moveTo(a.x, a.y);
            ctx.quadraticCurveTo((a.x + t.x) / 2, (a.y + t.y) / 2 + sag, t.x, t.y);
          };
          ctx.beginPath();
          cord(-5.5, tips[0]); cord(5.5, tips[1]); cord(-0.8, lead[0]); cord(0.8, lead[1]);
          ctx.stroke();
          ctx.restore();
          drawRider(rp, dir, lean, barC, n, size);
          drawKite(kp, phi + roll, size);
        } else {
          spray.length = 0;
        }
      }

      if (!reduce) requestAnimationFrame(frame);
    };

    var queued = false;
    var rebuild = function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        resize();
        build();
        if (reduce) frame(performance.now());
      });
    };

    readColors();
    resize();
    build();
    window.addEventListener('scroll', function () {
      aim();
      if (reduce) frame(performance.now());
    }, { passive: true });
    window.addEventListener('resize', rebuild, { passive: true });
    window.addEventListener('load', rebuild);
    window.addEventListener('themechange', function () { readColors(); if (reduce) frame(performance.now()); });
    if ('ResizeObserver' in window) new ResizeObserver(rebuild).observe(main);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(rebuild);
    requestAnimationFrame(frame);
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
