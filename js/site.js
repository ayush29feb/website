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

  // A downwinder, seen from above. The page is open water between marsh
  // banks out in the margins, and the wind blows from the top left. A
  // kiteboarder starts near the top and rides down close to the right shore
  // as you scroll, the kite flying downwind at about 45 degrees, leaving a
  // foam wake that widens and fades behind. Each section number sits on a
  // small island, whitecaps twinkle on the water, and gusts drift through the
  // margins (one that passes near the kite shoves it). On phones only the
  // islands and the faint shorelines remain, so nothing crosses the text.
  // Everything is a function of page position, drawn on one fixed canvas, so
  // only what is on screen is drawn and scrolling back up retraces the run.
  var cv = document.createElement('canvas');
  var ctx = cv.getContext && cv.getContext('2d');
  if (ctx) {
    cv.className = 'windfield';
    cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);

    var TAU = Math.PI * 2;
    var W = 0, H = 0, dpr = 1, narrow = false, margin = 22, heroH = 0, navH = 64;
    var col = {}, dark = false;
    var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
    var hash = function (n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

    var readColors = function () {
      var cs = getComputedStyle(root);
      col.accent = cs.getPropertyValue('--accent').trim() || '#a65634';
      col.ink = cs.getPropertyValue('--ink').trim() || '#17191c';
      col.mute = cs.getPropertyValue('--ink-mute').trim() || '#6c7178';
      dark = root.getAttribute('data-theme') === 'dark';
      col.shadow = dark ? '#000000' : col.ink;
    };

    var resize = function () {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      narrow = W < 700;
      var wrap = document.querySelector('.wrap');
      var gutter = wrap ? parseFloat(getComputedStyle(wrap).paddingLeft) || 22 : 22;
      margin = (W - Math.min(W, 1180)) / 2 + gutter;
      var hero = document.querySelector('.hero'), nav = document.getElementById('nav');
      heroH = hero ? hero.offsetHeight : H;
      navH = nav ? nav.offsetHeight : 64;
      measure();
    };

    // ---- the water, as functions of page y ----
    // The shorelines sit out in the margins, so the content is open water.
    var bank = function (py, s) {   // s = -1 left, +1 right; a little ragged
      var A = Math.min(10, margin * 0.08);
      var x = margin * 0.3
        + A * (0.6 * Math.sin(py / 1300 * TAU + 1.1 + s) + 0.4 * Math.sin(py / 520 * TAU + 0.3 * s))
        + 2.5 * Math.sin(py * 0.031 + s) + 1.5 * Math.sin(py * 0.083 + 2 * s);
      return s > 0 ? W - x : x;
    };
    // the wind: one direction everywhere, from the top left, as an angle off
    // straight down toward the right
    var WIND = 0.62;
    // A tight margin (phones, small tablets) has no room for a lane: the rider
    // hugs the very edge there, smaller, and the kite hangs closer.
    var kiter = function () { return W > 0; };
    var tight = function () { return margin < 78; };
    var pageXY = function (el) {
      var x = 0, y = 0, n = el;
      while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      return { x: x, y: y };
    };

    // section numbers, each on a small island; measured from layout offsets,
    // not client rects, since the headings slide in as they reveal
    var islands = [];
    var islandOf = function (el, i) {
      var o = pageXY(el), w = el.offsetWidth, h = el.offsetHeight;
      var tw = w, th = h, dx = 0, dy = 0;               // the text's own box in the label
      try {
        var rg = document.createRange(); rg.selectNodeContents(el);
        var rr = rg.getBoundingClientRect(), er = el.getBoundingClientRect();
        tw = rr.width; th = rr.height; dx = rr.left - er.left; dy = rr.top - er.top;
      } catch (err) {}
      return { x: o.x + dx + tw / 2, py: o.y + dy + th / 2, w: tw, h: th, seed: i * 2.7 + 1.3 };
    };

    // ---- the rider's route ----
    // Down the right margin from the top; in the whitespace above each section
    // it crosses to the other margin. Arriving on the left, it carves a full
    // loop round that section's island first. The route is an SVG path,
    // sampled every STEP px; scrolling maps to a distance along it through
    // waypoints (page y, length), so loops take a little scroll of their own.
    var NS = 'http://www.w3.org/2000/svg';
    var meas = document.createElementNS(NS, 'svg');
    meas.setAttribute('aria-hidden', 'true');
    meas.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    var routeEl = document.createElementNS(NS, 'path');
    meas.appendChild(routeEl);
    document.body.appendChild(meas);
    var STEP = 4, xs = [], ys = [], wpY = [], wpL = [], total = 0, startY = 0;

    var measure = function () {
      var secs = [].slice.call(document.querySelectorAll('main section.sec'));
      islands = [];
      var byIndex = secs.map(function (sec, i) {
        var lab = sec.querySelector('.sec-head .label');
        var il = lab ? islandOf(lab, i) : null;
        if (il) islands.push(il);
        return il;
      });
      xs = []; ys = [];
      if (!kiter()) return;

      var f = function (n) { return n.toFixed(1); };
      var lx = tight() ? 10 : margin * 0.52;
      var xR = W - lx, xL = lx;
      var x = xR, y = startY = navH + 96;
      // down a lane in S-turns: whole half-waves, so it ends where it began
      var A = tight() ? 4 : clamp(margin * 0.22, 10, 40), HL = tight() ? 110 : 170;
      var d = 'M' + f(x) + ' ' + f(y);
      // waypoints: page y at the end of each segment, length so far, and
      // whether it is part of a crossing (slow) or a lane
      var wps = [{ y: y, L: 0, slow: false }];
      var add = function (seg, endY, slow) {
        d += seg;
        routeEl.setAttribute('d', d);
        wps.push({ y: endY, L: routeEl.getTotalLength(), slow: !!slow });
      };
      var laneTo = function (y1) {
        if (y1 <= y + 1) return;
        var n = Math.max(1, Math.round((y1 - y) / HL)), sg = x > W / 2 ? 1 : -1, seg = '';
        for (var yy = y + 8; yy < y1 - 4; yy += 8) {
          seg += ' L' + f(x + sg * A * Math.sin(Math.PI * n * (yy - y) / (y1 - y))) + ' ' + f(yy);
        }
        add(seg + ' L' + f(x) + ' ' + f(y1), y1);
        y = y1;
      };
      var hero = document.querySelector('.hero');
      var prev = hero ? pageXY(hero).y + hero.offsetHeight : y + 200;

      secs.forEach(function (sec, i) {
        var head = sec.querySelector('.sec-head') || sec;
        var top = pageXY(head).y;
        var gs = Math.max(y + 2, prev + 14), ge = Math.max(gs + 40, top - 12);
        var toLeft = x > W / 2;
        var il = byIndex[i];
        if (toLeft && il) {
          // across the gap to the top of a loop round the island, heading left
          var rx = tight() ? (il.w / 2 + 12) * 1.2 : (il.w / 2 + 22) * 1.45 + 10;
          var ry = tight() ? (il.h / 2 + 6) * 1.3 : (il.h / 2 + 11) * 1.55 + 9;
          var tx = clamp(il.x, rx + 4, W - rx - 4), ty = il.py - ry;
          gs = Math.max(y + 2, Math.min(gs, ty - 50));
          laneTo(gs);
          add(' C' + f(x) + ' ' + f(gs + (ty - gs) * 0.7) + ' ' + f(tx + 220) + ' ' + f(ty) + ' ' + f(tx) + ' ' + f(ty), ty, true);
          add(' A' + f(rx) + ' ' + f(ry) + ' 0 0 0 ' + f(tx) + ' ' + f(il.py + ry), il.py + ry, true);
          add(' A' + f(rx) + ' ' + f(ry) + ' 0 0 0 ' + f(tx) + ' ' + f(ty), ty, true);
          var ey = il.py + ry + 80;
          add(' C' + f(tx - 70) + ' ' + f(ty) + ' ' + f(xL) + ' ' + f(ey - 60) + ' ' + f(xL) + ' ' + f(ey), ey, true);
          x = xL; y = ey;
        } else {
          var nx = toLeft ? xL : xR, hh = ge - gs;
          laneTo(gs);
          add(' C' + f(x) + ' ' + f(gs + hh * 0.5) + ' ' + f(nx) + ' ' + f(ge - hh * 0.5) + ' ' + f(nx) + ' ' + f(ge), ge, true);
          x = nx; y = ge;
        }
        var pb = parseFloat(getComputedStyle(sec).paddingBottom) || 0;
        prev = pageXY(sec).y + sec.offsetHeight - pb;
      });
      var end = Math.max(y + 40, document.documentElement.scrollHeight - 30);
      laneTo(end);

      total = routeEl.getTotalLength();
      for (var L = 0; L <= total; L += STEP) {
        var pt = routeEl.getPointAtLength(L);
        xs.push(pt.x); ys.push(pt.y);
      }

      // The scroll budget. Along a lane the rider keeps pace with the scroll.
      // A crossing, with its loop, gets at least CROSS px of scroll per px of
      // route, so it is not rushed through the gap; the extra is borrowed
      // from the lanes before and after. So the rider rides up the screen with
      // the page as it crosses.
      var CROSS = 0.3, groups = [];
      for (var i = 1; i < wps.length; i++) {
        if (!wps[i].slow) continue;
        var last = groups[groups.length - 1];
        if (last && last.b === i - 1) last.b = i; else groups.push({ a: i - 1, b: i });
      }
      var sY = wps.map(function (w) { return w.y; });
      groups.forEach(function (g, gi) {
        var s0 = wps[g.a], s1 = wps[g.b];
        var before = s0.y - (gi ? wps[groups[gi - 1].b].y : wps[0].y);
        var after = (gi < groups.length - 1 ? wps[groups[gi + 1].a].y : wps[wps.length - 1].y) - s1.y;
        var half = ((s1.L - s0.L) * CROSS - (s1.y - s0.y)) / 2;
        half = clamp(half, 0, Math.min(H * 0.2, before * 0.25, after * 0.4));
        // more of it from before: the rider starts the crossing low on the
        // screen and ends it not far above where it rides
        var y0 = s0.y - half * 1.3, y1 = s1.y + half * 0.7;
        for (var j = g.a; j <= g.b; j++) sY[j] = y0 + (wps[j].L - s0.L) / Math.max(1, s1.L - s0.L) * (y1 - y0);
      });
      // and it is paid back within REC px of each crossing, back in step by
      // mid-lane (the lane's length is taken as even down it)
      var REC = 320, oy = [sY[0]], oL = [wps[0].L];
      for (var j2 = 1; j2 < wps.length; j2++) {
        var w0 = wps[j2 - 1], w1 = wps[j2];
        if (!w1.slow) {
          var dy = w1.y - w0.y, rr = Math.min(REC, dy / 2);
          if (rr > 20) {
            [w0.y + rr, w1.y - rr].forEach(function (py) {
              oy.push(py); oL.push(w0.L + (py - w0.y) / dy * (w1.L - w0.L));
            });
          }
        }
        oy.push(sY[j2]); oL.push(w1.L);
      }
      for (var m = 1; m < oy.length; m++) oy[m] = Math.max(oy[m], oy[m - 1] + 1);
      wpY = oy;
      wpL = oL;
    };

    // the distance along the route for a page y the rider should be at
    var lengthAt = function (Y) {
      if (!wpY.length || Y <= wpY[0]) return 0;
      for (var i = 1; i < wpY.length; i++) {
        if (Y < wpY[i]) return wpL[i - 1] + (Y - wpY[i - 1]) / Math.max(1, wpY[i] - wpY[i - 1]) * (wpL[i] - wpL[i - 1]);
      }
      return total;
    };
    // position and heading (radians, screen space) at a distance along it
    var routeAt = function (L) {
      var n = xs.length;
      var k = clamp(L / STEP, 0, n - 1), i = Math.min(n - 2, Math.floor(k)), t = k - i;
      var i0 = Math.max(0, i - 2), i1 = Math.min(n - 1, i + 3);
      return { x: xs[i] + (xs[i + 1] - xs[i]) * t, y: ys[i] + (ys[i + 1] - ys[i]) * t,
        a: Math.atan2(ys[i1] - ys[i0], xs[i1] - xs[i0]) };
    };

    // ---- gusts: thin wavy streaks drifting down the channel ----
    var gusts = [];
    var spawn = function (g, anywhere) {
      g.len = 50 + Math.random() * 110;
      g.x = Math.random() < 0.5 ? Math.random() * margin - g.len * 0.4 : W - Math.random() * margin - g.len * 0.4;
      g.y = anywhere ? Math.random() * H : -g.len - Math.random() * H * 0.4;
      var an = WIND + (Math.random() - 0.5) * 0.14;
      g.dx = Math.sin(an); g.dy = Math.cos(an);
      g.v = 36 + Math.random() * 60;
      g.amp = 1.5 + Math.random() * 4;
      g.k = 0.025 + Math.random() * 0.025;
      g.ph = Math.random() * TAU;
      g.a = 0.05 + Math.random() * 0.07;
      return g;
    };
    var gustCount = function () { return Math.round(clamp(margin / 24, 3, 12)); };

    // ---- the kite, from above: LE tube toward the rider, canopy downwind ----
    var KS = 12;                                    // half span
    var le = function (u) { return -5 * u * u; };   // wingtips curl back toward the rider
    var chord = function (u) { return 9.5 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 4))); };
    var kitePath = function () {
      var N = 20, i, u;
      ctx.beginPath();
      for (i = 0; i <= N; i++) { u = -1 + 2 * i / N; i ? ctx.lineTo(u * KS, le(u)) : ctx.moveTo(u * KS, le(u)); }
      for (i = N; i >= 0; i--) { u = -1 + 2 * i / N; ctx.lineTo(u * KS, le(u) + chord(u)); }
      ctx.closePath();
    };
    // local kite frame: +y away from the rider along the lines, +x across
    var kiteFrame = function (K, ang, size) {
      var ky = { x: Math.sin(ang), y: Math.cos(ang) }, kx = { x: Math.cos(ang), y: -Math.sin(ang) };
      return function (x, y) { return { x: K.x + size * (x * kx.x + y * ky.x), y: K.y + size * (x * kx.y + y * ky.y) }; };
    };
    var setFrame = function (K, ang, size) {
      var c = Math.cos(ang), s = Math.sin(ang);
      ctx.setTransform(dpr * c * size, -dpr * s * size, dpr * s * size, dpr * c * size, dpr * K.x, dpr * K.y);
    };
    var drawKite = function (K, ang, size, fade) {
      setFrame(K, ang, size);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      kitePath();
      ctx.fillStyle = col.accent;
      ctx.globalAlpha = 0.8 * fade;
      ctx.fill();
      ctx.strokeStyle = col.ink;
      ctx.lineWidth = 0.7;
      ctx.globalAlpha = 0.45 * fade;
      ctx.beginPath();
      [-0.66, -0.33, 0, 0.33, 0.66].forEach(function (u) {
        ctx.moveTo(u * KS, le(u)); ctx.lineTo(u * KS, le(u) + chord(u) * 0.86);
      });
      ctx.stroke();
      ctx.lineWidth = 1.9;
      ctx.globalAlpha = 0.85 * fade;
      ctx.beginPath();
      for (var i = 0; i <= 20; i++) { var u = -1 + i / 10; i ? ctx.lineTo(u * KS, le(u)) : ctx.moveTo(u * KS, le(u)); }
      ctx.stroke();
      // strut caps on the leading edge
      ctx.fillStyle = col.ink;
      [-0.66, -0.33, 0, 0.33, 0.66].forEach(function (u) {
        ctx.beginPath(); ctx.arc(u * KS, le(u) + 1.3, 0.9, 0, TAU); ctx.fill();
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    var drawShadow = function (K, ang, size, fade) {
      setFrame({ x: K.x + 16 * size, y: K.y + 24 * size }, ang, size);
      kitePath();
      ctx.fillStyle = col.shadow;
      ctx.globalAlpha = (dark ? 0.22 : 0.05) * fade;
      ctx.fill();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // ---- the rider, from above ----
    var drawRider = function (r, head, kd, size, fade) {
      var hx = Math.cos(head), hy = Math.sin(head);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = col.ink;
      ctx.fillStyle = col.ink;
      // the board, along the heading
      ctx.globalAlpha = 0.7 * fade;
      ctx.lineWidth = 4 * size;
      ctx.beginPath();
      ctx.moveTo(r.x - hx * 7 * size, r.y - hy * 7 * size);
      ctx.lineTo(r.x + hx * 7 * size, r.y + hy * 7 * size);
      ctx.stroke();
      // body hangs back, away from the kite; shoulders square to the lines
      var c = { x: r.x - kd.x * 2.2 * size, y: r.y - kd.y * 2.2 * size };
      var px = kd.y, py = -kd.x;
      var bar = { x: c.x + kd.x * 6 * size, y: c.y + kd.y * 6 * size };
      ctx.globalAlpha = 0.9 * fade;
      ctx.lineWidth = 1.3 * size;
      ctx.beginPath();
      ctx.moveTo(c.x + px * 2.6 * size, c.y + py * 2.6 * size); ctx.lineTo(bar.x + px * 2 * size, bar.y + py * 2 * size);
      ctx.moveTo(c.x - px * 2.6 * size, c.y - py * 2.6 * size); ctx.lineTo(bar.x - px * 2 * size, bar.y - py * 2 * size);
      ctx.stroke();
      ctx.lineWidth = 2.6 * size;
      ctx.beginPath();
      ctx.moveTo(c.x + px * 2.6 * size, c.y + py * 2.6 * size); ctx.lineTo(c.x - px * 2.6 * size, c.y - py * 2.6 * size);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(c.x, c.y, 2 * size, 0, TAU); ctx.fill();
      ctx.lineWidth = 1.2 * size;
      ctx.beginPath();
      ctx.moveTo(bar.x + px * 3.6 * size, bar.y + py * 3.6 * size); ctx.lineTo(bar.x - px * 3.6 * size, bar.y - py * 3.6 * size);
      ctx.stroke();
      ctx.restore();
      return { bar: bar, px: px, py: py };
    };

    // ---- the marsh ----
    var drawMarsh = function (sy, fade) {
      var p0 = Math.floor((sy - 40) / 8) * 8, p1 = sy + H + 40, s, py, x, j;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = col.mute;
      [-1, 1].forEach(function (s) {
        // the shoreline, and a fainter mud line just inside it
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.3 * fade;
        ctx.beginPath();
        for (py = p0; py <= p1; py += 8) { x = bank(py, s); py === p0 ? ctx.moveTo(x, py - sy) : ctx.lineTo(x, py - sy); }
        ctx.stroke();
        ctx.globalAlpha = 0.12 * fade;
        ctx.setLineDash([3, 7]);
        ctx.beginPath();
        for (py = p0; py <= p1; py += 8) { x = bank(py, s) - s * 7; py === p0 ? ctx.moveTo(x, py - sy) : ctx.lineTo(x, py - sy); }
        ctx.stroke();
        ctx.setLineDash([]);
      });
      // marsh tufts on the land, densest along the shore: a short base with
      // three blades, as on a map
      ctx.lineWidth = 0.9;
      var r0 = Math.floor((sy - 30) / 22), r1 = Math.ceil((sy + H + 30) / 22);
      for (var row = r0; row <= r1; row++) {
        for (s = -1; s <= 1; s += 2) {
          for (j = 0; j < 3; j++) {
            var hsh = hash(row * 7.13 + j * 3.7 + s * 1.9);
            var py2 = row * 22 + hash(row * 3.1 + j + s) * 22;
            var dist = 6 + Math.pow(hash(row * 5.7 + j * 1.3 - s), 1.6) * 160;
            if (hsh > 0.62 - 0.0025 * (160 - dist)) continue;
            x = bank(py2, s) + s * dist;
            if (x < -10 || x > W + 10) continue;
            var y = py2 - sy, w = 2.5 + hash(row + j * 9.1) * 2.5;
            ctx.globalAlpha = (0.34 - dist * 0.0011) * fade;
            ctx.beginPath();
            ctx.moveTo(x - w, y); ctx.lineTo(x + w, y);
            ctx.moveTo(x, y); ctx.lineTo(x, y - 3.6);
            ctx.moveTo(x - w * 0.6, y); ctx.lineTo(x - w * 0.9, y - 2.6);
            ctx.moveTo(x + w * 0.6, y); ctx.lineTo(x + w * 0.9, y - 2.6);
            ctx.stroke();
          }
        }
      }
      // now and then a small pool out in the marsh
      ctx.globalAlpha = 0.16 * fade;
      var q0 = Math.floor((sy - 60) / 340), q1 = Math.ceil((sy + H + 60) / 340);
      for (var q = q0; q <= q1; q++) {
        if (hash(q * 2.3) > 0.55) continue;
        s = hash(q * 4.1) > 0.5 ? 1 : -1;
        py = q * 340 + hash(q * 8.7) * 200;
        x = bank(py, s) + s * (28 + hash(q * 1.7) * 70);
        if (x < 8 || x > W - 8) continue;
        ctx.beginPath();
        ctx.ellipse(x, py - sy, 9 + hash(q) * 10, 3 + hash(q * 3.3) * 3, (hash(q * 6.1) - 0.5) * 0.5, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    };

    // ---- islands under the section numbers ----
    var tuft = function (x, y, w) {
      ctx.moveTo(x - w, y); ctx.lineTo(x + w, y);
      ctx.moveTo(x, y); ctx.lineTo(x, y - 3.4);
      ctx.moveTo(x - w * 0.6, y); ctx.lineTo(x - w * 0.9, y - 2.4);
      ctx.moveTo(x + w * 0.6, y); ctx.lineTo(x + w * 0.9, y - 2.4);
    };
    var drawIslands = function (sy, fade) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = col.mute;
      islands.forEach(function (il) {
        var cy = il.py - sy;
        if (cy < -80 || cy > H + 80) return;
        var rx = il.w / 2 + (narrow ? 16 : 22), ry = il.h / 2 + (narrow ? 7 : 11), k = il.seed;
        var shape = function (sc) {
          ctx.beginPath();
          for (var i = 0; i <= 48; i++) {
            var t = i / 48 * TAU;
            var m = sc * (1 + 0.13 * Math.sin(3 * t + k) + 0.08 * Math.sin(5 * t + 2 * k) + 0.04 * Math.sin(9 * t + 3 * k));
            var x = il.x + Math.cos(t) * rx * m, y = cy + Math.sin(t) * ry * m;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.closePath();
        };
        // a faint tint of land, the shore, and a dotted shoal around it
        shape(1);
        ctx.fillStyle = col.mute;
        ctx.globalAlpha = 0.045 * fade;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.36 * fade;
        ctx.stroke();
        shape(1.32);
        ctx.setLineDash([1.5, 4.5]);
        ctx.globalAlpha = 0.22 * fade;
        ctx.stroke();
        ctx.setLineDash([]);
        // marsh tufts round the rim, clear of the number
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.34 * fade;
        ctx.beginPath();
        for (var j = 0; j < 4; j++) {
          var t = (j / 4 + hash(k * 3.1 + j) * 0.18) * TAU + 0.5;
          tuft(il.x + Math.cos(t) * rx * 0.8, cy + Math.sin(t) * ry * 0.78 + 1.5, 2.6);
        }
        ctx.stroke();
      });
      ctx.restore();
    };

    // ---- whitecaps: tiny flecks of white water that come and go ----
    var drawSpecks = function (sy, fade) {
      var C = 40, r0 = Math.floor((sy - 10) / C), r1 = Math.ceil((sy + H + 10) / C);
      var cols = Math.ceil(W / C);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = dark ? col.ink : col.mute;
      ctx.lineWidth = 0.9;
      for (var row = r0; row <= r1; row++) {
        for (var c = 0; c <= cols; c++) {
          var h = hash(row * 91.7 + c * 13.3);
          var x = (c + hash(row * 3.3 + c * 7.1)) * C, py = (row + hash(row * 5.9 + c * 2.3)) * C;
          var inMargin = x < margin - 8 || x > W - margin + 8;
          if (h > (inMargin ? 0.16 : narrow ? 0 : 0.03)) continue;
          if (x < bank(py, -1) + 6 || x > bank(py, 1) - 6) continue;      // on the water only
          var tw = reduce ? 1 : 0.5 + 0.5 * Math.sin(clock * (0.6 + h * 3) + h * 40);
          ctx.globalAlpha = (dark ? 0.3 : 0.34) * fade * tw;
          var w = 1.2 + hash(row + c * 4.4) * 2;
          ctx.beginPath();
          ctx.moveTo(x - w, py - sy);
          ctx.quadraticCurveTo(x, py - sy + 1.3, x + w, py - sy);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    // ---- whitecaps: a sparse scatter of breaking crests on the open water,
    // each a short crest across the wind with a little foam blown off it,
    // coming and going. Thinner still over the content.
    var drawCaps = function (sy, fade) {
      var C = narrow ? 96 : 80, r0 = Math.floor((sy - 20) / C), r1 = Math.ceil((sy + H + 20) / C);
      var cols = Math.ceil(W / C), cx = Math.cos(WIND), cy = -Math.sin(WIND);   // along the crest
      var wx = Math.sin(WIND), wy = Math.cos(WIND);                             // downwind
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = ctx.fillStyle = dark ? col.ink : col.mute;
      for (var row = r0; row <= r1; row++) {
        for (var c = 0; c <= cols; c++) {
          var h = hash(row * 17.3 + c * 61.1 + 5);
          var x = (c + hash(row * 8.1 + c * 3.7)) * C, py = (row + hash(row * 2.9 + c * 9.4)) * C;
          var inMargin = x < margin - 6 || x > W - margin + 6;
          if (h > (inMargin ? 0.5 : narrow ? 0.05 : 0.08)) continue;
          if (x < bank(py, -1) + 10 || x > bank(py, 1) - 10) continue;
          var tw = reduce ? 0.8 : clamp(0.35 + Math.sin(clock * (0.25 + h * 0.6) + h * 50), 0, 1);
          if (tw <= 0.02) continue;
          var a = (inMargin ? 0.7 : 0.32) * fade * tw, w = 3.5 + hash(row + c * 2.2) * 4.5, y = py - sy;
          ctx.globalAlpha = a;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(x - cx * w, y - cy * w);
          ctx.quadraticCurveTo(x + wx * 2, y + wy * 2, x + cx * w, y + cy * w);
          ctx.stroke();
          ctx.globalAlpha = a * 0.7;
          for (var k = 1; k <= 2; k++) {
            ctx.beginPath();
            ctx.arc(x + wx * (2 + k * 3) + cx * (k - 1.5) * 2, y + wy * (2 + k * 3) + cy * (k - 1.5) * 2, 0.75, 0, TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    };

    // ---- the wake: a foam band behind the board, widening and fading ----
    var drawWake = function (Lr, sy, fade) {
      var len = H * 0.9;
      var i1 = Math.floor((Lr - 8) / STEP), i0 = Math.max(0, Math.ceil((Lr - len) / STEP));
      if (i1 - i0 < 3) return;
      var pts = [];
      for (var i = i1; i >= i0; i--) {
        var j0 = Math.max(0, i - 1), j1 = Math.min(xs.length - 1, i + 1);
        var tx = xs[j1] - xs[j0], ty = ys[j1] - ys[j0], tl = Math.sqrt(tx * tx + ty * ty) || 1;
        tx /= tl; ty /= tl;
        var dd = Lr - i * STEP;
        pts.push({ x: xs[i], y: ys[i] - sy, py: i * STEP, nx: -ty, ny: tx, tx: tx, ty: ty,
          sp: (1.4 + Math.min(9, dd * 0.028) + Math.sin(i * 0.2)) * (tight() ? 0.5 : 1),
          al: Math.pow(1 - dd / len, 1.7) * fade });
      }
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = col.ink;
      ctx.fillStyle = col.ink;
      // a faint wash for the churned water
      for (var i = 1; i < pts.length; i++) {
        var p = pts[i], q = pts[i - 1];
        ctx.globalAlpha = 0.07 * p.al;
        ctx.beginPath();
        ctx.moveTo(q.x - q.nx * q.sp, q.y - q.ny * q.sp);
        ctx.lineTo(p.x - p.nx * p.sp, p.y - p.ny * p.sp);
        ctx.lineTo(p.x + p.nx * p.sp, p.y + p.ny * p.sp);
        ctx.lineTo(q.x + q.nx * q.sp, q.y + q.ny * q.sp);
        ctx.fill();
      }
      ctx.lineWidth = 0.9;
      for (i = 1; i < pts.length; i++) {
        p = pts[i]; q = pts[i - 1];
        var k = Math.round(p.py / STEP);
        // broken foam edges
        for (var s2 = -1; s2 <= 1; s2 += 2) {
          if (hash(k * 1.37 + s2 * 9.1) < 0.28) continue;
          ctx.globalAlpha = 0.5 * p.al;
          ctx.beginPath();
          ctx.moveTo(q.x + s2 * q.nx * q.sp, q.y + s2 * q.ny * q.sp);
          ctx.lineTo(p.x + s2 * p.nx * p.sp, p.y + s2 * p.ny * p.sp);
          ctx.stroke();
        }
        // ribs: short chevrons across the band, pointing at the board
        if (hash(k * 0.71 + 4.2) < 0.22) {
          var w2 = p.sp * (0.3 + 0.6 * hash(k * 2.9)), back = Math.min(5, p.sp * 0.4) * hash(k * 5.3);
          var off = (hash(k * 8.1) - 0.5) * p.sp * 0.6;
          var cx2 = p.x + p.nx * off, cy2 = p.y + p.ny * off;
          ctx.globalAlpha = (0.15 + 0.2 * hash(k * 3.9)) * p.al;
          ctx.beginPath();
          ctx.moveTo(cx2 - p.nx * w2 - p.tx * back, cy2 - p.ny * w2 - p.ty * back);
          ctx.quadraticCurveTo(cx2, cy2, cx2 + p.nx * w2 - p.tx * back, cy2 + p.ny * w2 - p.ty * back);
          ctx.stroke();
        }
        // flecks of foam
        if (hash(k * 3.3) < 0.45) {
          var o = (hash(k * 1.9) * 2 - 1) * p.sp;
          ctx.globalAlpha = 0.35 * p.al;
          ctx.beginPath(); ctx.arc(p.x + p.nx * o, p.y + p.ny * o, 0.5 + hash(k * 7.7) * 0.8, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
    };

    // The kiter links to Instagram: a transparent link follows the rider and
    // kite, clipped to the margin so it never covers the content. It is out
    // of the tab order; the hero's own Instagram link is the accessible one.
    var kl = document.createElement('a');
    kl.className = 'kiter-link';
    // one of the kiting reels, picked at random on every click
    var REELS = ['https://www.instagram.com/reel/DaYlSQmhs5T/', 'https://www.instagram.com/reel/DTjCELJDFSZ/',
      'https://www.instagram.com/reel/C4AZZq5OEZO/'];
    var pickReel = function () { kl.href = REELS[Math.floor(Math.random() * REELS.length)]; };
    pickReel();
    kl.addEventListener('click', pickReel);
    kl.target = '_blank';
    kl.rel = 'noopener';
    kl.tabIndex = -1;
    kl.title = 'Kiting, on Instagram';
    kl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(kl);
    var klOn = false, klHot = false;
    kl.addEventListener('mouseenter', function () { klHot = true; });
    kl.addEventListener('mouseleave', function () { klHot = false; });
    var placeLink = function (x0, y0, x1, y1) {
      if (x1 - x0 < 18 || y1 - y0 < 18) {
        if (klOn) { kl.style.display = 'none'; klOn = false; klHot = false; }
        return;
      }
      kl.style.transform = 'translate(' + Math.round(x0) + 'px,' + Math.round(y0) + 'px)';
      kl.style.width = Math.round(x1 - x0) + 'px';
      kl.style.height = Math.round(y1 - y0) + 'px';
      if (!klOn) { kl.style.display = 'block'; klOn = true; }
    };

    var spray = [];
    var gust = 0, lastY = window.scrollY, lastT = performance.now(), clock = 0;
    var cur = -1, ko = 0, kv = 0, roll = 0, rv = 0, kprev = null, kAng = null;

    var frame = function (now) {
      var dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      clock += dt;
      var sy = window.scrollY;
      var speed = Math.abs(sy - lastY) / Math.max(dt, 0.001);
      gust = Math.max(gust * Math.pow(0.08, dt), Math.min(4, speed / 900));
      lastY = sy;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var fade = klHot ? 0.95 : 0.66;

      // the shore, fainter over the hero, then islands and whitecaps
      var mf = clamp(0.45 + (sy + H * 0.5 - heroH * 0.6) / heroH, 0.45, 1);
      drawMarsh(sy, mf);
      drawSpecks(sy, mf);
      drawCaps(sy, mf);
      drawIslands(sy, 1);

      var linked = false;
      if (kiter() && xs.length > 2) {
        // where the rider should be: near the top of the page at first (below
        // the hero's stats), settling to a third of the way down as you
        // scroll; that page y maps to a distance along the route
        var e = clamp(sy / (H * 0.8), 0, 1);
        e = e * e * (3 - 2 * e);
        var Lt = lengthAt(sy + startY + (H * 0.32 - startY) * e);
        // Loosely: the rider eases after the scroll, a little behind on a fast
        // flick and caught up within a moment; the speed cap grows with the
        // gap, so they never fall far back. Far off, they skip ahead.
        if (cur < 0 || reduce) cur = Lt;
        else {
          var lag = Lt - cur;
          if (Math.abs(lag) > H) { cur = Lt - (lag > 0 ? 1 : -1) * H * 0.5; lag = Lt - cur; }
          var vmax = (600 + Math.abs(lag) * 3) * dt;
          cur += clamp(lag * Math.min(1, dt * 5), -vmax, vmax);
        }
        var size = tight() ? 0.7 : 0.9;

        drawWake(cur, sy, fade * (tight() ? 0.6 : 1));

        // gusts, in the margins
        if (!reduce) {
          var want = tight() ? 0 : gustCount();
          while (gusts.length < want) gusts.push(spawn({}, true));
          gusts.length = want;
          ctx.lineCap = 'round';
          ctx.strokeStyle = col.mute;
          ctx.lineWidth = 1;
          gusts.forEach(function (g) {
            var sp = g.v * (1 + gust * 2) * dt;
            g.x += g.dx * sp; g.y += g.dy * sp;
            if (g.y > H + 20 || g.x > W + 20 || g.x < -g.len - 20) spawn(g, false);
            var mx = g.x + g.dx * g.len / 2;
            var into = Math.min(mx - margin, W - margin - mx);           // > 0 over the content
            var fd = Math.min(1, (g.y + g.len) / 100, (H - g.y) / 100, 1 - into / 40);
            if (fd <= 0) return;
            ctx.globalAlpha = g.a * fd * (0.8 + gust * 0.3);
            ctx.beginPath();
            for (var s = 0; s <= g.len; s += 8) {
              var wv = Math.sin((g.y + s) * g.k + g.ph + clock * 1.6) * g.amp * Math.sin(Math.PI * s / g.len);
              var px = g.x + g.dx * s + g.dy * wv, py = g.y + g.dy * s - g.dx * wv;
              s ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
            }
            ctx.stroke();
          });
          ctx.globalAlpha = 1;
        }

        // the rider, and their heading along the route
        var here = routeAt(cur);
        var rx = here.x, pyR = here.y, ry = pyR - sy, head = here.a;

        // The kite flies downwind at about 45 degrees out over the margin the
        // rider is in (down-right on the right, down-left on the left). Riding
        // across, it leads ahead of them instead, so it stays in the gap; it
        // swings between the two smoothly. A spring holds it, and a gust
        // passing close shoves it and rolls it.
        var push = 0;
        if (!reduce && kprev) {
          gusts.forEach(function (g) {
            var qx = kprev.x - g.x, qy = kprev.y - g.y;
            var t2 = clamp(qx * g.dx + qy * g.dy, 0, g.len);
            var ddx = qx - g.dx * t2, ddy = qy - g.dy * t2;
            var prox = Math.exp(-(ddx * ddx + ddy * ddy) / 3600);
            push += prox * g.a * (g.dx * Math.cos(kprev.ang) - g.dy * Math.sin(kprev.ang)) * 2 * (1 + gust);
          });
          kv += (-12 * ko - 3.2 * kv + push * 22) * dt;
          ko = clamp(ko + kv * dt, -0.3, 0.3);
          rv += (-38 * roll - 4.5 * rv + push * 40 + (Math.random() - 0.5) * gust * 24) * dt;
          roll = clamp(roll + rv * dt, -0.3, 0.3);
        }
        var sweep = reduce ? 0 : Math.sin(clock * 0.8) * 0.08 + Math.sin(clock * 2.3) * 0.03;
        var lane = clamp((rx - W / 2) / Math.max(1, W / 2 - margin * 0.52), -1, 1);
        // the same wind on both sides: down-right of the rider on the right,
        // and on the left parked down-left, near the edge of the wind window,
        // so it stays off the content
        var sideA = lane >= 0 ? WIND + 0.16 : WIND - 0.95;
        var across = Math.abs(Math.cos(head));               // 1 when riding sideways
        // leading the rider, but never out of the wind window
        var lead = clamp(Math.atan2(Math.cos(head), Math.sin(head)), WIND - 1.35, 1.25);
        var aimA = sideA + (lead - sideA) * clamp((across - 0.35) / 0.4, 0, 1);
        if (kAng === null || reduce) kAng = aimA;
        else kAng += (aimA - kAng) * Math.min(1, dt * 2.5);
        var ang = kAng + sweep + ko;
        var R = (tight() ? 30 : clamp(margin * 0.55, 56, 100)) + (reduce ? 0 : Math.sin(clock * 1.7) * 2 + Math.min(6, Math.abs(push) * 24));
        // keep the kite on screen
        var lim = 26 * size;                    // the kite clear of the edge
        for (var tries = 0; tries < 12; tries++) {
          var kx = rx + Math.sin(ang) * R;
          if (kx > W - lim) ang -= 0.1;
          else if (kx < lim) ang += 0.1;
          else if (!tight() && rx < margin && kx > margin - lim) ang -= 0.1;   // left lane: off the content
          else break;
        }
        var kd = { x: Math.sin(ang), y: Math.cos(ang) };

        // spray off the tail, left in the water
        if (!reduce) {
          var hx = Math.cos(head), hy = Math.sin(head);
          var rate = 8 + Math.min(50, speed * 0.05);
          for (var n = Math.random() * rate * dt * 2; n > 1 || Math.random() < n; n--) {
            var side = Math.random() < 0.5 ? -1 : 1;
            spray.push({ x: rx - hx * 7 * size, y: pyR - hy * 7 * size,
              vx: -hx * (8 + Math.random() * 18) + side * hy * (8 + Math.random() * 18),
              vy: -hy * (8 + Math.random() * 18) - side * hx * (8 + Math.random() * 18),
              t: 0, life: 0.5 + Math.random() * 0.5, r: 0.5 + Math.random() * 0.8 });
            if (spray.length > 60) spray.shift();
          }
          ctx.save();
          ctx.fillStyle = col.ink;
          spray = spray.filter(function (d) {
            d.t += dt;
            if (d.t > d.life) return false;
            d.vx *= Math.pow(0.2, dt); d.vy *= Math.pow(0.2, dt);
            d.x += d.vx * dt; d.y += d.vy * dt;
            ctx.globalAlpha = 0.35 * fade * (1 - d.t / d.life);
            ctx.beginPath(); ctx.arc(d.x, d.y - sy, d.r, 0, TAU); ctx.fill();
            return true;
          });
          ctx.restore();
        }

        var r = { x: rx, y: ry };
        var barPos = { x: rx + kd.x * 3.8 * size, y: ry + kd.y * 3.8 * size };
        var K = { x: barPos.x + kd.x * R, y: barPos.y + kd.y * R };
        kprev = { x: K.x, y: K.y, ang: ang };
        var ka = ang + roll;
        drawShadow(K, ka, size, fade);
        // four lines: back lines to the wingtips, front lines to the leading edge
        var at = kiteFrame(K, ka, size);
        var px2 = kd.y, py2 = -kd.x;
        ctx.save();
        ctx.strokeStyle = col.ink;
        ctx.globalAlpha = 0.26 * fade;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        [[-3.4, -0.96, 0.45], [3.4, 0.96, 0.45], [-0.7, -0.45, 0], [0.7, 0.45, 0]].forEach(function (l) {
          var b = { x: barPos.x - px2 * l[0] * size, y: barPos.y - py2 * l[0] * size };
          var u = l[1], t = at(u * KS, le(u) + chord(u) * l[2]);
          ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y);
        });
        ctx.stroke();
        ctx.restore();
        drawRider(r, head, kd, size, fade);
        drawKite(K, ka, size, fade);

        // the link's box: rider, lines and kite, kept to the margin they are in
        var lx0 = Math.min(r.x, K.x) - 16, lx1 = Math.max(r.x, K.x) + 16;
        var inset = tight() ? -12 : 6;          // a tight margin lets it reach a little in
        if (rx > W / 2) lx0 = Math.max(lx0, W - margin + inset); else lx1 = Math.min(lx1, margin - inset);
        placeLink(Math.max(0, lx0), Math.min(r.y, K.y) - 16, Math.min(W, lx1), Math.max(r.y, K.y) + 16);
        linked = true;
      }
      if (!linked) placeLink(0, 0, 0, 0);

      if (!reduce) requestAnimationFrame(frame);
    };

    var queued = false;
    var redraw = function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        resize();
        if (reduce) frame(performance.now());
      });
    };

    readColors();
    resize();
    if (reduce) window.addEventListener('scroll', function () { frame(performance.now()); }, { passive: true });
    window.addEventListener('resize', redraw, { passive: true });
    window.addEventListener('load', redraw);
    var mainEl = document.getElementById('main');
    if (mainEl && 'ResizeObserver' in window) new ResizeObserver(redraw).observe(mainEl);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
    window.addEventListener('themechange', function () {
      requestAnimationFrame(function () { readColors(); if (reduce) frame(performance.now()); });
    });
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
  // heights: dino 266@568 / 373@853, the others (explorer, run & gun, dungeon)
  // 437@588 / 446@853 — hence the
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

    // On phones the demo page can't be cropped reliably (its header wraps,
    // and its touch controls sit below the screen), so the game opens full
    // screen in a sheet over the page instead. Back, Esc or x closes it.
    var sheet = null, sheetFrame = null, sheetTitle = null, lastFocus = null;
    var closeSheet = function () {
      if (!sheet || sheet.hidden) return;
      sheet.hidden = true;
      sheetFrame.src = 'about:blank';               // stop the model, free the GPU
      root.classList.remove('play-open');
      if (lastFocus) lastFocus.focus();
    };
    var openSheet = function (btn) {
      if (!sheet) {
        sheet = document.createElement('div');
        sheet.className = 'play-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.innerHTML = '<div class="play-sheet-bar"><span></span>' +
          '<button type="button" class="play-sheet-close" aria-label="Close the game">&times;</button></div>' +
          '<iframe allow="fullscreen"></iframe>';
        document.body.appendChild(sheet);
        sheetTitle = sheet.querySelector('span');
        sheetFrame = sheet.querySelector('iframe');
        sheet.querySelector('button').addEventListener('click', function () {
          if (history.state && history.state.playSheet) history.back(); else closeSheet();
        });
        window.addEventListener('popstate', closeSheet);
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && !sheet.hidden) {
            if (history.state && history.state.playSheet) history.back(); else closeSheet();
          }
        });
      }
      var name = btn.firstChild.textContent.trim();
      lastFocus = document.activeElement;
      sheetTitle.textContent = name;
      sheet.setAttribute('aria-label', name + ', generated by the model');
      sheetFrame.title = name + ' — generated by the model';
      sheetFrame.src = btn.dataset.src;
      sheet.hidden = false;
      root.classList.add('play-open');
      try { history.pushState({ playSheet: true }, ''); } catch (err) {}
      sheet.querySelector('button').focus();
    };

    var load = function (btn) {
      picks.forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      if (window.innerWidth < 620) {
        openSheet(btn);
        return;
      }
      active = btn;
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

    // The models need a laptop or desktop GPU. On phones and tablets (a touch
    // screen as the main pointer, or a mobile browser) nothing can be loaded:
    // the start button becomes a plate saying so and the picks are disabled.
    var handheld = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    if (handheld) {
      var off = playFrame.querySelector('[data-play-off]');
      var startBtn = playFrame.querySelector('[data-play-start]');
      if (off) off.hidden = false;
      if (startBtn) startBtn.hidden = true;
      picks.forEach(function (b) { b.disabled = true; });
    }

    // The frame starts on whichever game is pre-selected, but waits for a click:
    // nobody should be handed a model download for scrolling past.
    var starter = playFrame.querySelector('[data-play-start]');
    if (starter && !handheld) {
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
