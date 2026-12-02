/* =============================================================================
   splats.js — real-time 3D Gaussian Splatting, WebGL2, no dependencies.

   Each gaussian is defined by a mean, a 3D covariance (built from an
   orthonormal frame and per-axis scales), a color and an opacity. Per frame we
   - project the 3D covariance into screen space with the perspective Jacobian,
   - eigendecompose the resulting 2x2 covariance to get the major/minor axes,
   - expand one instanced quad per gaussian over its 3-sigma support,
   - and composite back-to-front with premultiplied alpha after a CPU
     counting-sort over view depth.

   The default scene is a real capture of Ayush (data/ayush.splat, converted
   from a 3DGS .ply by tools/ply_to_splat.py), streamed in so it resolves as it
   downloads. A second capture, a GTA-style render of the same figure
   (data/ayush-gta.splat), loads quietly afterwards; a tap or click then
   explodes the figure and it reassembles in the other style. Fallbacks, also
   reachable by ?scene=: a portrait built from a
   photo (photo) and a procedural floating island (island). A standard .splat
   file can be dropped on the canvas, or passed as ?splat=<url>.
   ========================================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('splat-canvas');
  if (!canvas) return;

  var gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance'
  });

  if (!gl) {
    document.documentElement.classList.add('no-webgl2');
    return;
  }
  document.documentElement.classList.add('has-webgl2');

  /* ---------------------------------------------------------------- math -- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y) {
    var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function noise2(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = smooth(xf), v = smooth(yf);
    var a = hash2(xi, yi), b = hash2(xi + 1, yi);
    var c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbm(x, y, octaves) {
    var sum = 0, amp = 0.5, norm = 0;
    for (var i = 0; i < octaves; i++) {
      sum += amp * noise2(x, y);
      norm += amp;
      amp *= 0.5;
      x *= 2.03; y *= 2.01;
    }
    return sum / norm;
  }

  function lookAt(out, ex, ey, ez, tx, ty, tz) {
    var zx = ex - tx, zy = ey - ty, zz = ez - tz;
    var zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    // up = (0,1,0)
    // x = normalize(cross(up, z)) with up = (0, 1, 0)
    var xx = zz, xy = 0, xz = -zx;
    var xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
    return out;
  }

  /* ------------------------------------------------------------- builder -- */

  // Accumulates gaussians, then packs them into the GPU layout:
  // texel 0: mean.xyz, opacity
  // texel 1: cov(0,0) cov(0,1) cov(0,2) revealOrder
  // texel 2: cov(1,1) cov(1,2) cov(2,2) unused
  // texel 3: color.rgb, unused
  function Builder(capacity, rng) {
    this.n = 0;
    this.cap = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.cov = new Float32Array(capacity * 6);
    this.col = new Float32Array(capacity * 3);
    this.alpha = new Float32Array(capacity);
    this.order = new Float32Array(capacity);
    this.rng = rng;
  }

  // frame: three orthonormal axes (a, b, c); sizes: std-dev along each axis
  Builder.prototype.push = function (px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, s0, s1, s2, r, g, b, a) {
    if (this.n >= this.cap) return;
    var i = this.n++;
    this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz;

    // Sigma = R diag(s^2) R^T, R = [a b c] as columns
    var q0 = s0 * s0, q1 = s1 * s1, q2 = s2 * s2;
    var c6 = i * 6;
    this.cov[c6 + 0] = ax * ax * q0 + bx * bx * q1 + cx * cx * q2;
    this.cov[c6 + 1] = ax * ay * q0 + bx * by * q1 + cx * cy * q2;
    this.cov[c6 + 2] = ax * az * q0 + bx * bz * q1 + cx * cz * q2;
    this.cov[c6 + 3] = ay * ay * q0 + by * by * q1 + cy * cy * q2;
    this.cov[c6 + 4] = ay * az * q0 + by * bz * q1 + cy * cz * q2;
    this.cov[c6 + 5] = az * az * q0 + bz * bz * q1 + cz * cz * q2;

    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.alpha[i] = a;
    this.order[i] = this.rng();
  };

  // Convenience: splat lying on a surface with normal n, isotropic in-plane
  Builder.prototype.surfel = function (px, py, pz, nx, ny, nz, radius, thickness, r, g, b, a) {
    var l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    var ux = 0, uy = 1, uz = 0;
    if (Math.abs(ny) > 0.95) { ux = 1; uy = 0; }
    var tx = uy * nz - uz * ny, ty = uz * nx - ux * nz, tz = ux * ny - uy * nx;
    var tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    var sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx;
    var e = 0.7 + this.rng() * 0.6; // anisotropy, like a real optimized splat
    this.push(px, py, pz, tx, ty, tz, sx, sy, sz, nx, ny, nz,
      radius * e, radius / e, thickness, r, g, b, a);
  };

  Builder.prototype.blob = function (px, py, pz, rad, r, g, b, a) {
    var e1 = 0.65 + this.rng() * 0.7, e2 = 0.65 + this.rng() * 0.7;
    var th = this.rng() * Math.PI, ph = this.rng() * Math.PI * 2;
    var ax = Math.sin(th) * Math.cos(ph), ay = Math.cos(th), az = Math.sin(th) * Math.sin(ph);
    var ux = 0, uy = 1, uz = 0;
    if (Math.abs(ay) > 0.95) { ux = 1; uy = 0; }
    var bx = uy * az - uz * ay, by = uz * ax - ux * az, bz = ux * ay - uy * ax;
    var bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    var cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    this.push(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz,
      rad * e1, rad * e2, rad / (e1 * e2), r, g, b, a);
  };

  var PER_ROW = 512;                   // 512 splats * 4 texels = 2048 px wide

  Builder.prototype.pack = function () {
    var n = this.n;
    var width = PER_ROW * 4;
    var height = Math.max(1, Math.ceil(n / PER_ROW));
    var data = new Float32Array(width * height * 4);
    this.packInto(data, 0, n);
    return { data: data, width: width, height: height, count: n, pos: this.pos.subarray(0, n * 3) };
  };

  // Write splats [i0, i1) into a texture-layout array (streaming fills it
  // a slice at a time).
  Builder.prototype.packInto = function (data, i0, i1) {
    var width = PER_ROW * 4;
    for (var i = i0; i < i1; i++) {
      var row = (i / PER_ROW) | 0;
      var col = (i % PER_ROW) * 4;
      var o = (row * width + col) * 4;
      var c6 = i * 6;
      data[o + 0] = this.pos[i * 3];
      data[o + 1] = this.pos[i * 3 + 1];
      data[o + 2] = this.pos[i * 3 + 2];
      data[o + 3] = this.alpha[i];
      data[o + 4] = this.cov[c6 + 0];
      data[o + 5] = this.cov[c6 + 1];
      data[o + 6] = this.cov[c6 + 2];
      data[o + 7] = this.order[i];
      data[o + 8] = this.cov[c6 + 3];
      data[o + 9] = this.cov[c6 + 4];
      data[o + 10] = this.cov[c6 + 5];
      data[o + 11] = 0;
      data[o + 12] = this.col[i * 3];
      data[o + 13] = this.col[i * 3 + 1];
      data[o + 14] = this.col[i * 3 + 2];
      data[o + 15] = 0;
    }
  };

  /* --------------------------------------------------------------- scene -- */

  function buildWorld(budget) {
    var rng = mulberry32(0x5eed29);
    var B = new Builder(budget + 2048, rng);

    var AMP = 0.30, LAKE = 0.022;
    var LX = 0.42, LY = 0.82, LZ = 0.38; // key light

    function height(x, z) {
      var r = Math.hypot(x, z);
      var fall = 1 - smooth(Math.min(1, Math.max(0, (r - 0.52) / 0.48)));
      var h = fbm(x * 2.1 + 10, z * 2.1 + 10, 5);
      h = Math.pow(h, 1.35);
      var ridge = Math.pow(Math.max(0, 1 - Math.abs(fbm(x * 1.1 - 4, z * 1.1 + 7, 3) - 0.5) * 2.6), 2);
      return (h * 0.82 + ridge * 0.28) * AMP * fall;
    }

    function shade(nx, ny, nz, r, g, b, ao) {
      var d = nx * LX + ny * LY + nz * LZ;
      var k = 0.42 + 0.72 * Math.max(0, d);
      k *= ao;
      // sky bounce on up-facing surfaces, warm bounce from below
      var sky = 0.10 * Math.max(0, ny);
      var warm = 0.05 * Math.max(0, -ny);
      return [
        Math.min(1, r * k + sky * 0.45 + warm * 0.9),
        Math.min(1, g * k + sky * 0.62 + warm * 0.55),
        Math.min(1, b * k + sky * 0.95 + warm * 0.3)
      ];
    }

    // ---- terrain shell -----------------------------------------------------
    var nTerrain = Math.round(budget * 0.60);
    var eps = 0.004;
    for (var i = 0; i < nTerrain; i++) {
      var ang = rng() * Math.PI * 2;
      var rad = Math.sqrt(rng()) * 1.0;
      var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      var h = height(x, z);
      if (h <= 0.0008 && rad > 0.55) continue;

      var hx = height(x + eps, z) - height(x - eps, z);
      var hz = height(x, z + eps) - height(x, z - eps);
      var nx = -hx / (2 * eps), nz = -hz / (2 * eps), ny = 1;
      var nl = Math.hypot(nx, ny, nz);
      nx /= nl; ny /= nl; nz /= nl;
      var slope = 1 - ny;

      var r, g, b;
      if (h < LAKE && rad < 0.78) {
        // lake bed
        r = 0.21; g = 0.27; b = 0.26;
      } else if (h > 0.235 && slope < 0.45) {
        var t = Math.min(1, (h - 0.235) / 0.05);
        r = 0.55 + 0.35 * t; g = 0.60 + 0.33 * t; b = 0.63 + 0.31 * t;
      } else if (slope > 0.42) {
        var v = noise2(x * 24, z * 24) * 0.14;
        r = 0.44 + v; g = 0.41 + v; b = 0.38 + v;
      } else if (h < 0.055) {
        var s = noise2(x * 30, z * 30) * 0.10;
        r = 0.70 + s; g = 0.63 + s; b = 0.48 + s;
      } else {
        var gv = noise2(x * 18 + 3, z * 18 - 2);
        r = 0.26 + gv * 0.14; g = 0.42 + gv * 0.20; b = 0.22 + gv * 0.10;
      }

      var ao = 0.78 + 0.22 * Math.min(1, h / 0.12) * (1 - slope * 0.5);
      var c = shade(nx, ny, nz, r, g, b, ao);
      var sz = 0.0105 + rng() * 0.0075;
      B.surfel(x, h, z, nx, ny, nz, sz, 0.0022 + rng() * 0.0016, c[0], c[1], c[2], 0.93);
    }

    // ---- underside: rock mass tapering to a point --------------------------
    var nUnder = Math.round(budget * 0.20);
    for (var j = 0; j < nUnder; j++) {
      var a2 = rng() * Math.PI * 2;
      var t2 = Math.pow(rng(), 0.75);          // 0 at rim, 1 at tip
      var rr = (1 - t2) * (0.62 + 0.34 * noise2(Math.cos(a2) * 3, Math.sin(a2) * 3));
      var warp = 0.78 + 0.5 * fbm(Math.cos(a2) * 2.6 + 30, t2 * 3.4 + 30, 4);
      var depth = -t2 * 0.92 * warp;
      var px = Math.cos(a2) * rr, pz = Math.sin(a2) * rr;
      var ny2 = -0.35 - 0.55 * t2;
      var nl2 = Math.hypot(px, ny2, pz) || 1;
      var shadeV = 0.62 + 0.38 * noise2(px * 16, depth * 16);
      var rb = 0.30 * shadeV, gb = 0.255 * shadeV, bb = 0.225 * shadeV;
      var c2 = shade(px / nl2, ny2 / nl2, pz / nl2, rb, gb, bb, 0.52 + 0.3 * (1 - t2));
      B.surfel(px, depth + 0.012, pz, px / nl2, ny2 / nl2, pz / nl2,
        0.014 + rng() * 0.012, 0.004 + rng() * 0.004, c2[0], c2[1], c2[2], 0.9);
    }

    // ---- lake surface ------------------------------------------------------
    var nWater = Math.round(budget * 0.045);
    for (var w = 0; w < nWater; w++) {
      var aw = rng() * Math.PI * 2, rw = Math.sqrt(rng()) * 0.78;
      var xw = Math.cos(aw) * rw, zw = Math.sin(aw) * rw;
      if (height(xw, zw) >= LAKE) continue;
      var dep = (LAKE - height(xw, zw)) / LAKE;
      B.surfel(xw, LAKE + 0.001, zw, 0, 1, 0, 0.016 + rng() * 0.012, 0.0012,
        0.30 - dep * 0.13, 0.56 - dep * 0.18, 0.63 - dep * 0.16, 0.42 + dep * 0.2);
    }

    // ---- trees -------------------------------------------------------------
    var trees = 0, guard = 0;
    var treeTarget = Math.max(14, Math.round(budget / 2600));
    while (trees < treeTarget && guard++ < treeTarget * 60) {
      var ta = rng() * Math.PI * 2, tr = Math.sqrt(rng()) * 0.86;
      var tx2 = Math.cos(ta) * tr, tz2 = Math.sin(ta) * tr;
      var th2 = height(tx2, tz2);
      if (th2 < 0.05 || th2 > 0.21) continue;
      var sx2 = (height(tx2 + eps, tz2) - height(tx2 - eps, tz2)) / (2 * eps);
      var sz2 = (height(tx2, tz2 + eps) - height(tx2, tz2 - eps)) / (2 * eps);
      if (Math.hypot(sx2, sz2) > 0.85) continue;
      trees++;
      var hgt = 0.055 + rng() * 0.05;
      for (var k = 0; k < 10; k++) {
        var f = k / 10;
        B.blob(tx2 + (rng() - 0.5) * 0.004, th2 + f * hgt * 0.8, tz2 + (rng() - 0.5) * 0.004,
          0.0045, 0.21, 0.15, 0.11, 0.95);
      }
      var leaves = 42 + ((rng() * 26) | 0);
      var hue = rng();
      for (var l = 0; l < leaves; l++) {
        var u = rng(), vv = rng(), ww = rng();
        var ph2 = u * Math.PI * 2, cth = vv * 2 - 1, sth = Math.sqrt(1 - cth * cth);
        var rr2 = Math.pow(ww, 0.45) * (0.021 + rng() * 0.012);
        var lx = tx2 + sth * Math.cos(ph2) * rr2 * 1.25;
        var ly = th2 + hgt * 0.85 + cth * rr2 * 1.5 + rr2 * 0.4;
        var lz = tz2 + sth * Math.sin(ph2) * rr2 * 1.25;
        var lit = 0.55 + 0.45 * Math.max(0, (cth * 0.8 + 0.3));
        B.blob(lx, ly, lz, 0.0062 + rng() * 0.0045,
          (0.14 + hue * 0.10) * lit, (0.34 + hue * 0.12) * lit, (0.15 + hue * 0.05) * lit, 0.86);
      }
    }

    // ---- floaters: the haze and stray gaussians every real capture has ------
    var nFloat = Math.round(budget * 0.045);
    for (var f2 = 0; f2 < nFloat; f2++) {
      var fa = rng() * Math.PI * 2;
      var fr = 0.35 + rng() * 1.25;
      var fy = -0.75 + rng() * 1.25;
      B.blob(Math.cos(fa) * fr, fy, Math.sin(fa) * fr,
        0.014 + rng() * 0.032, 0.42, 0.50, 0.58, 0.018 + rng() * 0.035);
    }

    return B.pack();
  }

  /* ------------------------------------------------------------ portrait -- */

  // A cut-out photo becomes a splat portrait: one gaussian per sampled pixel,
  // lifted onto a smooth bust relief (dome + luminance micro-relief), oriented
  // to the relief normal, with a sparse darker shell behind so the silhouette
  // reads as volume rather than as a sheet of paper.
  function buildPortrait(img, budget) {
    var G = budget > 50000 ? 340 : 220;
    var c = document.createElement('canvas');
    c.width = c.height = G;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, G, G);
    var px = ctx.getImageData(0, 0, G, G).data;   // throws if the canvas is tainted

    var alpha = new Float32Array(G * G);
    var lum = new Float32Array(G * G);
    var opaque = 0, i, j;
    for (i = 0; i < G * G; i++) {
      var a = px[i * 4 + 3] / 255;
      alpha[i] = a;
      lum[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
      if (a > 0.5) opaque++;
    }
    if (opaque < 500) throw new Error('portrait: not enough opaque pixels');

    // Local alpha coverage, used to taper the relief at the silhouette.
    function cover(cx, cy) {
      var sum = 0, n = 0;
      for (var dy = -2; dy <= 2; dy++) {
        for (var dx = -2; dx <= 2; dx++) {
          var x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= G || y >= G) continue;
          sum += alpha[y * G + x]; n++;
        }
      }
      return n ? sum / n : 0;
    }

    var SCALE = 1.62;          // world height of the portrait
    var BULGE = 0.34;
    var CX = 0.0, CY = 0.03;   // relief centre in uv space
    var RX = 0.43, RY = 0.47;

    function relief(u, v, l) {
      var q = ((u - CX) / RX) * ((u - CX) / RX) + ((v - CY) / RY) * ((v - CY) / RY);
      var dome = q < 1 ? Math.sqrt(1 - q) : 0;
      return dome * BULGE + (l - 0.52) * 0.05;
    }

    var rng = mulberry32(0x5a17);
    var step = Math.max(1, Math.sqrt(opaque / (budget * 0.86)));
    var cap = Math.ceil(opaque / (step * step)) + 4096;
    var B = new Builder(cap, rng);

    var spacing = (SCALE / G) * step;
    var acc = 0;
    for (j = 0; j < G; j++) {
      for (i = 0; i < G; i++) {
        var id = j * G + i;
        if (alpha[id] <= 0.5) continue;
        acc += 1 / (step * step);
        if (acc < 1) continue;
        acc -= 1;

        var u = i / G - 0.5;
        var v = 0.5 - j / G;
        var cv = cover(i, j);
        var taper = Math.min(1, Math.max(0, (cv - 0.35) / 0.4));

        var z = relief(u, v, lum[id]) * taper;
        var e = 1 / G;
        var nx = -(relief(u + e, v, lum[Math.min(G - 1, i + 1) + j * G]) -
                   relief(u - e, v, lum[Math.max(0, i - 1) + j * G])) / (2 * e);
        var ny = -(relief(u, v + e, lum[i + Math.max(0, j - 1) * G]) -
                   relief(u, v - e, lum[i + Math.min(G - 1, j + 1) * G])) / (2 * e);
        var nl = Math.hypot(nx, ny, 1);

        var r = px[id * 4] / 255, g = px[id * 4 + 1] / 255, b = px[id * 4 + 2] / 255;
        var jit = (rng() - 0.5) * spacing * 0.6;

        B.surfel(
          u * SCALE + jit, v * SCALE + (rng() - 0.5) * spacing * 0.6, z * SCALE,
          nx / nl, ny / nl, 1 / nl,
          spacing * (0.52 + rng() * 0.2), spacing * 0.16,
          r, g, b, 0.96
        );

        // sparse shell behind, so the figure has depth from an angle
        if (rng() < 0.16) {
          B.surfel(
            u * SCALE, v * SCALE, -z * SCALE * 0.62 - 0.01,
            -nx / nl, -ny / nl, -1 / nl,
            spacing * 1.5, spacing * 0.3,
            r * 0.3, g * 0.3, b * 0.33, 0.9
          );
        }
      }
    }

    return B.pack();
  }

  /* ---------------------------------------------------- .splat file input -- */

  // Public captures run to millions of gaussians (the Mip-NeRF 360 scenes are
  // 5-6M, ~180MB). Past a budget we keep a uniform sample rather than trying to
  // hold the whole thing in a texture.
  var MAX_LOADED = 900000;

  // One .splat record (32 bytes) into the builder, transformed by
  // (p - c) * k. Shared by the file parser and the streaming loader.
  function pushRecord(B, f32, u8, src, cx, cy, cz, k) {
    var o = src * 8, bo = src * 32;
    var qw = (u8[bo + 28] - 128) / 128, qx = (u8[bo + 29] - 128) / 128;
    var qy = (u8[bo + 30] - 128) / 128, qz = (u8[bo + 31] - 128) / 128;
    var ql = Math.hypot(qw, qx, qy, qz) || 1;
    qw /= ql; qx /= ql; qy /= ql; qz /= ql;
    // rotation matrix columns
    var ax = 1 - 2 * (qy * qy + qz * qz), ay = 2 * (qx * qy + qw * qz), az = 2 * (qx * qz - qw * qy);
    var bx = 2 * (qx * qy - qw * qz), by = 1 - 2 * (qx * qx + qz * qz), bz = 2 * (qy * qz + qw * qx);
    var ccx = 2 * (qx * qz + qw * qy), ccy = 2 * (qy * qz - qw * qx), ccz = 1 - 2 * (qx * qx + qy * qy);
    B.push(
      (f32[o] - cx) * k, (f32[o + 1] - cy) * k, (f32[o + 2] - cz) * k,
      ax, ay, az, bx, by, bz, ccx, ccy, ccz,
      f32[o + 3] * k, f32[o + 4] * k, f32[o + 5] * k,
      u8[bo + 24] / 255, u8[bo + 25] / 255, u8[bo + 26] / 255, u8[bo + 27] / 255
    );
  }

  function parseSplatFile(buffer) {
    var ROW = 32;
    var total = Math.floor(buffer.byteLength / ROW);
    if (!total) return null;
    var stride = Math.max(1, Math.ceil(total / MAX_LOADED));
    var n = Math.floor(total / stride);
    var f32 = new Float32Array(buffer);
    var u8 = new Uint8Array(buffer);
    var rng = mulberry32(7);
    var B = new Builder(n + 1, rng);
    var cx = 0, cy = 0, cz = 0, i, k;
    for (i = 0; i < n; i++) {
      k = i * stride;
      cx += f32[k * 8 + 0]; cy += f32[k * 8 + 1]; cz += f32[k * 8 + 2];
    }
    cx /= n; cy /= n; cz /= n;

    // Robust extent: the 96th percentile of sampled radii, so a handful of
    // stray gaussians far from the scene do not shrink everything to a dot.
    var radii = [];
    for (var m = 0; m < n; m += Math.max(1, (n / 8192) | 0)) {
      k = m * stride;
      radii.push(Math.hypot(f32[k * 8] - cx, f32[k * 8 + 1] - cy, f32[k * 8 + 2] - cz));
    }
    radii.sort(function (a, b) { return a - b; });
    var spread = radii.length ? radii[Math.min(radii.length - 1, Math.floor(radii.length * 0.96))] : 1;
    var k = spread > 0 ? 1.0 / spread : 1;
    for (var sIdx = 0; sIdx < n; sIdx++) pushRecord(B, f32, u8, sIdx * stride, cx, cy, cz, k);
    return B.pack();
  }

  /* ------------------------------------------------------------- shaders -- */

  var VERT = [
    '#version 300 es',
    'precision highp float; precision highp int;',
    'layout(location=0) in vec2 aCorner;',
    'layout(location=1) in uint aIndex;',
    'uniform sampler2D uData;',
    'uniform mat4 uView;',
    'uniform vec2 uFocal;',
    'uniform vec2 uViewport;',
    'uniform vec2 uShift;',
    'uniform float uReveal;',
    'uniform vec4 uAxis;',              // figure base (x, y, z) and height
    'uniform vec3 uAsh;',               // colour of the dust before it settles
    'uniform int uMode;',
    'uniform vec3 uMouse;',             // press point, px from canvas centre; z = depth
    'uniform vec4 uRipple;',
    'uniform vec4 uTap;',               // tap point (px), age (s), on/off
    'uniform float uSwap;',             // 1 while a tap swaps styles: everything goes
    'uniform float uOpacity;',          // the crossfade between styles
    'uniform float uRadius;',           // reach of the press, px
    'uniform float uTime;',
    'out vec4 vColor;',
    'out vec2 vCorner;',
    'void main() {',
    '  int w = textureSize(uData, 0).x;',
    '  int base = int(aIndex) * 4;',
    '  ivec2 p0 = ivec2(base % w, base / w);',
    '  vec4 d0 = texelFetch(uData, p0, 0);',
    '  vec4 d1 = texelFetch(uData, p0 + ivec2(1,0), 0);',
    '  vec4 d2 = texelFetch(uData, p0 + ivec2(2,0), 0);',
    '  vec4 d3 = texelFetch(uData, p0 + ivec2(3,0), 0);',
    // Storm reveal: the figure assembles out of blown dust, like a reversed
    // disintegration. Each gaussian starts far off along the wind (from the
    // right, a little above and behind), is carried in on curling
    // turbulence and an eddy that swirls it around the figure, and lands as a
    // dark ash flake that takes on its own colour as it settles. Landing order
    // is patchy (low-frequency noise of the final position) and windward
    // first, so the body fills in in blotches rather than in rings.
    '  vec3 F = d0.xyz;',
    '  vec3 q = F - uAxis.xyz;',
    '  float h = d1.w, h2 = fract(h * 73.13), h3 = fract(h * 41.71 + 0.37);',
    '  float blot = 0.5 + 0.3 * sin(F.x * 7.0 + F.y * 5.0) * sin(F.y * 6.0 - F.z * 4.0 + 1.3)',
    '             + 0.2 * sin(F.x * 13.0 - F.y * 11.0 + F.z * 9.0);',
    '  float lee = clamp(0.5 - q.x * 1.4, 0.0, 1.0);',
    '  float t0 = 0.30 * blot + 0.16 * lee + 0.14 * h;',
    '  float p = clamp((uReveal * 1.2 - t0) / (0.46 + 0.12 * h2), 0.0, 1.0);',
    '  if (p <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }',
    '  vec3 P = F;',
    '  float settle = 1.0, pop = 0.0;',
    '  if (p < 1.0) {',
    '    float e = 1.0 - p;',
    '    settle = smoothstep(0.5, 0.9, p);',
    '    float uu = clamp((p - 0.55) / 0.45, 0.0, 1.0);',
    '    pop = sin(uu * 6.283) * (1.0 - uu) * (1.0 - uu) * 0.45;',
    '    vec3 wind = normalize(vec3(1.0, 0.25, -0.5));',
    '    vec3 from = wind * (0.9 + 1.3 * h) + (vec3(h2, h3, h) - 0.5) * vec3(0.5, 0.9, 0.5);',
    '    vec3 off = from * pow(e, 1.6);',
    '    vec3 s = F * 2.3 + off * 1.7;',
    '    float tt = uTime;',
    '    vec3 turb = vec3(sin(s.y * 1.7 + 1.5 * sin(s.z * 2.1 + tt * 0.9) + h * 6.0),',
    '                     sin(s.z * 1.9 + 1.5 * sin(s.x * 2.3 - tt * 0.7) + h2 * 6.0),',
    '                     sin(s.x * 1.6 + 1.5 * sin(s.y * 2.6 + tt * 1.1) + h3 * 6.0));',
    '    off += turb * (0.07 + 0.2 * e) * e;',
    // Elastic landing: the flake carries through its spot and springs back.
    '    float u = clamp((p - 0.5) / 0.5, 0.0, 1.0);',
    '    float wob = sin(u * 7.85) * (1.0 - u) * (1.0 - u);',
    '    off -= normalize(from) * wob * (0.05 + 0.06 * h2);',
    '    float ang = e * e * (0.5 + 1.1 * h2);',
    '    float ca = cos(ang), sa = sin(ang);',
    '    vec2 r = vec2(q.x + off.x, q.z + off.z);',
    '    r = vec2(ca * r.x - sa * r.y, sa * r.x + ca * r.y);',
    '    P = uAxis.xyz + vec3(r.x, q.y + off.y, r.y);',
    '  }',
    // Tap / click: an explosion. How far each gaussian is thrown falls off as
    // a wide gaussian of its screen distance from the tap (strongest right
    // under it), scaled by a spatially coherent noise and a per-gaussian
    // random so the burst is ragged rather than a clean disc. In flight each
    // one wanders on a few incommensurate sines (Brownian-looking), then
    // eases back in and lands with the reveal's elastic settle.
    '  if (uTap.w > 0.5) {',
    '    vec3 cf = (uView * vec4(F, 1.0)).xyz;',
    '    if (-cf.z > 0.15) {',
    '      vec2 sf = (2.0 * uFocal * cf.xy / -cf.z / uViewport + uShift) * 0.5 * uViewport;',
    '      vec2 to = sf - uTap.xy;',
    '      float w = exp(-dot(to, to) / (uRadius * uRadius * 6.0));',
    // a style swap throws every gaussian (hardest under the tap) and holds
    // them all out a moment
    '      w = max(w, 0.62 * uSwap);',
    '      if (w > 0.01) {',
    '        float ns = 0.5 + 0.3 * sin(F.x * 9.0 + F.y * 7.0 + 1.7) * sin(F.y * 11.0 - F.z * 5.0)',
    '                 + 0.2 * sin(F.x * 23.0 - F.y * 19.0 + F.z * 13.0);',
    '        float amt = w * (0.15 + 0.7 * h * h) * (0.45 + 1.1 * ns);',
    '        float tt = uTap.z;',
    '        float o = clamp((tt - 0.03 * h) / (0.2 + 0.1 * uSwap + 0.08 * h2), 0.0, 1.0);',
    '        float outK = 1.0 - pow(1.0 - o, 3.0);',
    '        float u = clamp((tt - 0.2 - 0.36 * uSwap - 0.12 * h2) / (0.6 + 0.15 * uSwap + 0.2 * h), 0.0, 1.0);',
    '        float backK = u * u * (3.0 - 2.0 * u);',
    '        float K = outK * (1.0 - backK);',
    '        vec2 sd = length(to) > 0.5 ? normalize(to) : vec2(cos(h * 6.283), sin(h * 6.283));',
    '        vec3 dc = normalize(vec3(sd + (vec2(h2, h3) - 0.5) * 1.4 + (ns - 0.5), -0.4 - 0.9 * h));',
    '        vec3 dw = transpose(mat3(uView)) * dc;',
    '        float t1 = tt + h * 9.0;',
    '        vec3 brown = vec3(sin(t1 * 1.9) + 0.5 * sin(t1 * 4.7 + h2 * 9.0) + 0.25 * sin(t1 * 11.3 + h3 * 7.0),',
    '                          sin(t1 * 2.3 + 1.3) + 0.5 * sin(t1 * 5.9 + h3 * 8.0) + 0.25 * sin(t1 * 12.7 + h * 5.0),',
    '                          sin(t1 * 1.6 + 2.1) + 0.5 * sin(t1 * 4.1 + h * 6.0) + 0.25 * sin(t1 * 10.1 + h2 * 4.0));',
    '        float wob = sin(u * 9.4) * (1.0 - u) * (1.0 - u) * step(0.001, u);',
    '        P += dw * (amt * K - 0.03 * wob * w) + brown * (0.1 * amt * K);',
    '        settle = min(settle, 1.0 - 0.85 * K * clamp(amt * 2.5, 0.0, 1.0));',
    '        pop += 0.35 * wob * w;',
    '      }',
    '    }',
    '  }',
    '  float grow = smoothstep(0.0, 0.12, p) * mix(0.38, 1.0, settle) * (1.0 + pop);',
    // Static: until the last flakes land, every gaussian, landed or not,
    // keeps a fine tremor, so early arrivals do not freeze while the rest are
    // still blowing in. It fades out as the reveal finishes.
    '  float buzz = (1.0 - smoothstep(0.72, 1.0, uReveal)) * (0.35 + 0.65 * settle);',
    '  P += buzz * 0.007 * vec3(sin(uTime * 23.0 + h * 61.0), sin(uTime * 19.0 + h2 * 47.0), sin(uTime * 29.0 + h3 * 53.0));',
    '  vec3 cam = (uView * vec4(P, 1.0)).xyz;',
    '  float z = -cam.z;',
    '  if (z < 0.15) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }',
    '  mat3 Sig = mat3(d1.x, d1.y, d1.z,',
    '                  d1.y, d2.x, d2.y,',
    '                  d1.z, d2.y, d2.z);',
    '  mat3 J = mat3(uFocal.x / z, 0.0, 0.0,',
    '                0.0, uFocal.y / z, 0.0,',
    '                uFocal.x * cam.x / (z * z), uFocal.y * cam.y / (z * z), 0.0);',
    '  mat3 T = J * mat3(uView);',
    '  mat3 C = T * Sig * transpose(T);',
    '  float a = C[0][0] + 0.3, b = C[1][0], c = C[1][1] + 0.3;',
    '  float mid = 0.5 * (a + c);',
    '  float disc = sqrt(max(0.0, mid * mid - (a * c - b * b)));',
    '  float l1 = mid + disc, l2 = max(mid - disc, 0.04);',
    '  if (l1 <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }',
    '  vec2 e1 = abs(b) < 1e-7 ? (a >= c ? vec2(1.0, 0.0) : vec2(0.0, 1.0))',
    '                          : normalize(vec2(b, l1 - a));',
    '  vec2 e2 = vec2(-e1.y, e1.x);',
    '  vec2 ndc = vec2(2.0 * uFocal.x * cam.x / z / uViewport.x,',
    '                  2.0 * uFocal.y * cam.y / z / uViewport.y);',
    // Press: the pointer agitates the particles under it rather than
    // warping them. Each splat stays where it is, shrinks a little (so gaps
    // open and the cloud shows its grain) and trembles; nothing is pushed
    // outward, which read as swelling. A click or touch sends one ring of
    // that agitation outward.
    '  float f = 0.0, g = 0.0; vec2 disp = vec2(0.0);',
    '  if (uMouse.z > 0.001 || uRipple.w > 0.001) {',
    '    vec2 c = (ndc + uShift) * 0.5 * uViewport;',
    '    vec2 off = c - uMouse.xy;',
    '    f = exp(-dot(off, off) / (uRadius * uRadius)) * uMouse.z;',
    '    float rd = length(c - uRipple.xy);',
    '    float ring = uRipple.z * uRadius * 3.2;',
    '    g = exp(-pow((rd - ring) / (uRadius * 0.3), 2.0)) * uRipple.w;',
    '    float a = f + 0.7 * g;',
    '    disp = vec2(sin(uTime * 17.0 + h * 61.0), cos(uTime * 13.0 + h2 * 47.0)) * a * uRadius * 0.03;',
    '  }',
    '  float shrink = 1.0 - 0.45 * min(1.0, f + 0.7 * g);',
    '  float rmax = mix(6.0, 0.45 * uViewport.x, settle * settle);',
    '  float r1 = min(3.0 * sqrt(l1), rmax) * grow * shrink;',
    '  float r2 = min(3.0 * sqrt(l2), rmax) * grow * shrink;',
    '  if (uMode == 2) { r1 = min(r1, 2.4); r2 = min(r2, 2.4); }',
    '  vec2 px = e1 * (aCorner.x * r1) + e2 * (aCorner.y * r2);',
    '  gl_Position = vec4(ndc + (px + disp) * 2.0 / uViewport + uShift, 0.0, 1.0);',
    '  vec3 rgb = mix(d3.rgb, uAsh, 0.7 * (1.0 - settle));',
    '  float alpha = mix(min(1.0, d0.w * 1.5), d0.w, settle) * smoothstep(0.0, 0.12, p);',
    '  alpha *= 1.0 - buzz * 0.35 * (0.5 + 0.5 * sin(uTime * 37.0 + h3 * 91.0));',
    '  alpha *= uOpacity;',
    '  vColor = vec4(rgb, alpha * (1.0 - 0.15 * f));',
    '  vCorner = aCorner;',
    '}'
  ].join('\n');

  var FRAG = [
    '#version 300 es',
    'precision highp float; precision highp int;',
    'in vec4 vColor;',
    'in vec2 vCorner;',
    'uniform int uMode;',
    'out vec4 frag;',
    'void main() {',
    '  float r2 = dot(vCorner, vCorner);',
    '  if (r2 > 1.0) discard;',
    '  float a;',
    '  if (uMode == 1) {',
    '    float d = abs(sqrt(r2) - 0.3333);',          // ring at 1 sigma
    '    a = min(1.0, vColor.a * 1.6) * smoothstep(0.05, 0.0, d);',
    '  } else if (uMode == 2) {',
    '    a = vColor.a * smoothstep(1.0, 0.25, sqrt(r2));',
    '  } else {',
    '    a = vColor.a * exp(-4.5 * r2);',
    '  }',
    '  if (a < 0.0025) discard;',
    '  frag = vec4(vColor.rgb * a, a);',
    '}'
  ].join('\n');

  var BG_VERT = [
    '#version 300 es',
    'layout(location=0) in vec2 aCorner;',
    'out vec2 vUv;',
    'void main() { vUv = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }'
  ].join('\n');

  var BG_FRAG = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vUv;',
    'uniform vec2 uAspect;',
    'uniform float uTheme;',            // 0 = light, 1 = dark
    'out vec4 frag;',
    'void main() {',
    '  vec2 p = (vUv - vec2(0.5, 0.46)) * uAspect;',
    '  float d = length(p);',
    '  vec3 lite = mix(vec3(0.976, 0.969, 0.957), vec3(0.906, 0.902, 0.890), smoothstep(0.05, 1.0, d));',
    '  lite += vec3(0.022, 0.016, 0.004) * exp(-d * 2.1);',
    '  lite -= vec3(0.010, 0.006, 0.000) * smoothstep(0.55, 0.0, vUv.y);',
    '  vec3 dark = mix(vec3(0.098, 0.102, 0.113), vec3(0.055, 0.057, 0.064), smoothstep(0.05, 1.0, d));',
    '  dark += vec3(0.030, 0.022, 0.014) * exp(-d * 2.1);',
    '  frag = vec4(mix(lite, dark, uTheme), 1.0);',
    '}'
  ].join('\n');

  function compile(src, type) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s), src);
      return null;
    }
    return s;
  }

  function program(vs, fs) {
    var p = gl.createProgram();
    var v = compile(vs, gl.VERTEX_SHADER), f = compile(fs, gl.FRAGMENT_SHADER);
    if (!v || !f) return null;
    gl.attachShader(p, v); gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  var prog = program(VERT, FRAG);
  var bgProg = program(BG_VERT, BG_FRAG);
  if (!prog || !bgProg) {
    document.documentElement.classList.remove('has-webgl2');
    document.documentElement.classList.add('no-webgl2');
    return;
  }

  var U = {
    data: gl.getUniformLocation(prog, 'uData'),
    view: gl.getUniformLocation(prog, 'uView'),
    focal: gl.getUniformLocation(prog, 'uFocal'),
    viewport: gl.getUniformLocation(prog, 'uViewport'),
    reveal: gl.getUniformLocation(prog, 'uReveal'),
    axis: gl.getUniformLocation(prog, 'uAxis'),
    ash: gl.getUniformLocation(prog, 'uAsh'),
    shift: gl.getUniformLocation(prog, 'uShift'),
    mode: gl.getUniformLocation(prog, 'uMode'),
    mouse: gl.getUniformLocation(prog, 'uMouse'),
    ripple: gl.getUniformLocation(prog, 'uRipple'),
    tap: gl.getUniformLocation(prog, 'uTap'),
    swap: gl.getUniformLocation(prog, 'uSwap'),
    opacity: gl.getUniformLocation(prog, 'uOpacity'),
    radius: gl.getUniformLocation(prog, 'uRadius'),
    time: gl.getUniformLocation(prog, 'uTime')
  };
  var BGU = {
    aspect: gl.getUniformLocation(bgProg, 'uAspect'),
    theme: gl.getUniformLocation(bgProg, 'uTheme')
  };

  /* --------------------------------------------------------------- state -- */

  var quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  var bgVao = gl.createVertexArray();
  gl.bindVertexArray(bgVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  var scene = null;
  var counts = new Uint32Array(65536);
  var starts = new Uint32Array(65536);
  var sortEpoch = 0;                  // bumped to make every scene re-sort
  var mode = 0;
  var revealStart = 0;
  var themeTarget = document.documentElement.getAttribute('data-theme') === 'dark' ? 1 : 0;
  var themeMix = themeTarget;

  window.addEventListener('themechange', function (e) {
    themeTarget = e.detail === 'dark' ? 1 : 0;
    sortEpoch++;
  });

  // Each scene keeps its own texture, sort order and vertex array, so two
  // can be drawn in one frame (the crossfade between styles). A streaming
  // scene reserves its full size.
  function prepareScene(s) {
    var cap = s.cap || s.count;
    s.order = new Uint32Array(cap);
    for (var i = 0; i < cap; i++) s.order[i] = i;
    s.depths = new Int32Array(cap);
    s.sortKey = null;
    s.idx = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, s.idx);
    gl.bufferData(gl.ARRAY_BUFFER, s.order, gl.DYNAMIC_DRAW);
    s.vao = gl.createVertexArray();
    gl.bindVertexArray(s.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, s.idx);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);

    s.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, s.width, s.height, 0, gl.RGBA, gl.FLOAT, s.data);
  }

  // Draw this scene from now on.
  function useScene(s) {
    scene = s;
    s.sortKey = null;
    if (hudCount) hudCount.textContent = formatCount(s.count);
  }

  function uploadScene(s) {
    prepareScene(s);
    useScene(s);
    revealStart = performance.now();
  }

  // More of a streaming scene has arrived: upload just the new texture rows.
  function growScene(s, count) {
    var r0 = Math.floor(s.count / PER_ROW), r1 = Math.ceil(count / PER_ROW);
    s.count = count;
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r0, s.width, r1 - r0, gl.RGBA, gl.FLOAT,
      s.data, r0 * s.width * 4);
    s.sortKey = null;
    if (s === scene && hudCount) hudCount.textContent = formatCount(count);
  }

  // counting sort over quantized view depth, farthest first
  function sortByDepth(s, view) {
    var n = s.count, pos = s.pos, depths = s.depths, order = s.order;
    var v2 = view[2], v6 = view[6], v10 = view[10], v14 = view[14];
    // Quantised so a slow sway re-sorts a few times a second, not every
    // frame: at 600k gaussians the sort is the frame's main CPU cost, and an
    // order a fraction of a degree stale is invisible.
    var key = (v2 * 200 | 0) + ',' + (v6 * 200 | 0) + ',' + (v10 * 200 | 0) + ',' + (v14 * 50 | 0) + ',' + sortEpoch;
    if (key === s.sortKey) return false;
    s.sortKey = key;

    var min = Infinity, max = -Infinity, i;
    for (i = 0; i < n; i++) {
      var d = v2 * pos[i * 3] + v6 * pos[i * 3 + 1] + v10 * pos[i * 3 + 2] + v14;
      depths[i] = d * 4096 | 0;
      if (depths[i] < min) min = depths[i];
      if (depths[i] > max) max = depths[i];
    }
    var scale = max > min ? 65535 / (max - min) : 0;
    counts.fill(0);
    for (i = 0; i < n; i++) {
      depths[i] = ((depths[i] - min) * scale) | 0;
      counts[depths[i]]++;
    }
    var acc = 0;
    for (i = 0; i < 65536; i++) { starts[i] = acc; acc += counts[i]; }
    for (i = 0; i < n; i++) order[starts[depths[i]]++] = i;

    gl.bindBuffer(gl.ARRAY_BUFFER, s.idx);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, order, 0, n);
    return true;
  }

  /* --------------------------------------------------------------- camera */

  var cam = {
    az: 0, el: 0.05, dist: 2.3,
    tAz: 0, tEl: 0.05, tDist: 2.3,
    targetX: 0, targetY: 0,
    shiftX: 0, shiftY: 0           // screen-space (NDC) offset of the image
  };
  // A photo relief or a frontal capture is only valid near-frontal, so the
  // portrait sways instead of orbiting all the way around, within limits set
  // per figure (FRAMES). A dropped capture gets free orbit.
  var portraitMode = true;
  var autoRotate = true;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var view = new Float32Array(16);

  function clampAz(a) {
    if (!portraitMode) return a;
    var lim = FRAMES[figure].azLimit;
    return Math.max(-lim, Math.min(lim, a));
  }
  function clampEl(e) {
    var r = portraitMode ? FRAMES[figure].el : [-0.55, 1.22];
    return Math.max(r[0], Math.min(r[1], e));
  }

  var dragging = false, lastX = 0, lastY = 0, pointerId = null;

  // Pressing on the cloud. Tracked on the window, not the canvas, because the
  // headline sits on top of the canvas. A hovering mouse presses lightly, a
  // held button or a finger presses fully; `press.depth` follows on a soft,
  // slightly underdamped spring so the cloud gives and then rebounds. Every
  // new touch or click also starts one ripple.
  var ptr = { x: 0, y: 0, hover: false, down: false };
  var press = { x: 0, y: 0, depth: 0, v: 0, rx: 0, ry: 0, rt: -1e9 };
  function toCanvas(cx, cy) {
    var r = canvas.getBoundingClientRect();
    var x = cx - r.left, y = cy - r.top;
    return { inside: x >= 0 && y >= 0 && x <= r.width && y <= r.height,
             x: (x - r.width / 2) * dpr, y: (r.height / 2 - y) * dpr };
  }
  function aim(p) {
    if (!ptr.hover && !ptr.down) { press.x = p.x; press.y = p.y; }
    ptr.x = p.x; ptr.y = p.y;
  }
  function ripple(p) { press.rx = p.x; press.ry = p.y; press.rt = performance.now(); }
  // Controls over the hero (nav, menu, mode buttons, links) and the open menu
  // never press or blast the cloud.
  function offCloud(e) {
    if (document.documentElement.classList.contains('menu-open')) return true;
    var el = e.target;
    return !!(el && el.closest && el.closest('.nav, .menu, a, button'));
  }
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var p = toCanvas(e.clientX, e.clientY);
    if (offCloud(e)) p.inside = false;
    if (p.inside) aim(p);
    ptr.hover = p.inside;
  }, { passive: true });
  window.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch' || offCloud(e)) return;
    var p = toCanvas(e.clientX, e.clientY);
    if (!p.inside) return;
    aim(p); ptr.down = true; ripple(p);
  }, { passive: true });
  var click0 = null;
  window.addEventListener('pointerdown', function (e) {
    click0 = e.pointerType !== 'touch' && !offCloud(e) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, { passive: true });
  window.addEventListener('pointerup', function (e) {
    ptr.down = false;
    if (!click0 || e.pointerType === 'touch') return;
    var still = Math.hypot(e.clientX - click0.x, e.clientY - click0.y) < 5;
    var quick = performance.now() - click0.t < 300;
    click0 = null;
    if (still && quick) blast(toCanvas(e.clientX, e.clientY));
  }, { passive: true });
  // Touch: a tap (short, nearly still) blows the splats around it away and
  // brings them back like the reveal. Scrolls and drags do nothing, so the
  // page still scrolls freely over the hero.
  var tap = { x: 0, y: 0, t: -1e9, swap: 0, from: null }, touch0 = null;
  window.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    touch0 = e.touches.length === 1 && !offCloud(e) ? { x: t.clientX, y: t.clientY, t: performance.now() } : null;
  }, { passive: true });
  window.addEventListener('touchend', function (e) {
    var t = e.changedTouches[0];
    if (!touch0 || !t) return;
    var moved = Math.hypot(t.clientX - touch0.x, t.clientY - touch0.y);
    var quick = performance.now() - touch0.t < 350;
    touch0 = null;
    if (moved > 12 || !quick) return;
    blast(toCanvas(t.clientX, t.clientY));
  }, { passive: true });
  // A tap is a style toggle once the other capture is in: both styles are
  // thrown together, one fading out as the other fades in, and the cloud comes
  // back together in the other style. Before that, it is a local burst (and
  // starts loading the other style). Under reduced motion it is a plain fade.
  function blast(p) {
    if (!p.inside) return;
    dismissHint();
    var age = (performance.now() - tap.t) / 1000;
    if (age < (tap.swap ? 1.7 : 1.2)) return;  // let the last one come back first
    var next = otherStyle();
    loadStyles();
    if (next) { tap.from = scene; useScene(next); }
    else if (reduceMotion) return;
    tap.swap = next ? 1 : 0;
    tap.x = p.x; tap.y = p.y; tap.t = performance.now();
  }
  window.addEventListener('touchcancel', function () { touch0 = null; }, { passive: true });
  document.addEventListener('pointerleave', function () { ptr.hover = false; ptr.down = false; });
  window.addEventListener('blur', function () { ptr.hover = false; ptr.down = false; });

  function stepPress(dt) {
    if (dt <= 0) return;
    var k = 1 - Math.pow(0.0004, dt);          // the dent glides after the pointer
    press.x += (ptr.x - press.x) * k;
    press.y += (ptr.y - press.y) * k;
    var target = reduceMotion ? 0 : ptr.down ? 1 : ptr.hover ? 0.4 : 0;
    press.v += ((target - press.depth) * 38 - press.v * 7.5) * dt;
    press.depth = Math.max(0, press.depth + press.v * dt);
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') return;
    dragging = true; pointerId = e.pointerId;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-grabbing');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging || e.pointerId !== pointerId) return;
    if (e.clientX === lastX && e.clientY === lastY) return;
    autoRotate = false;                        // a real drag takes over the camera
    cam.tAz = clampAz(cam.tAz - (e.clientX - lastX) * 0.0062);
    cam.tEl = clampEl(cam.tEl + (e.clientY - lastY) * 0.0052);
    lastX = e.clientX; lastY = e.clientY;
  });
  function endDrag(e) {
    if (e && pointerId !== null && e.pointerId !== pointerId) return;
    dragging = false; pointerId = null;
    canvas.classList.remove('is-grabbing');
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Scrolling over the hero must scroll the page. Zoom is ctrl/cmd + wheel,
  // which is also what a trackpad pinch sends.
  canvas.addEventListener('wheel', function (e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    cam.tDist = Math.max(1.35, Math.min(5.2, cam.tDist * (1 + e.deltaY * 0.0016)));
  }, { passive: false });

  // Touch: horizontal drags orbit, vertical drags scroll the page.
  var tStartX = 0, tStartY = 0, tMode = 0, tLastX = 0, tLastY = 0, pinch = 0;
  canvas.addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) {
      pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY);
      tMode = 2;
      return;
    }
    tStartX = tLastX = e.touches[0].clientX;
    tStartY = tLastY = e.touches[0].clientY;
    tMode = 0;
  }, { passive: true });

  canvas.addEventListener('touchmove', function (e) {
    if (tMode === 2 && e.touches.length === 2) {
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) cam.tDist = Math.max(1.35, Math.min(5.2, cam.tDist * pinch / d));
      pinch = d;
      e.preventDefault();
      return;
    }
    var x = e.touches[0].clientX, y = e.touches[0].clientY;
    if (tMode === 0) {
      var dx = Math.abs(x - tStartX), dy = Math.abs(y - tStartY);
      if (dx < 8 && dy < 8) { tLastX = x; tLastY = y; return; }
      tMode = dx > dy * 1.15 ? 1 : 3;     // 1 = orbit, 3 = let the page scroll
      if (tMode === 1) autoRotate = false;
    }
    if (tMode === 1) {
      cam.tAz = clampAz(cam.tAz - (x - tLastX) * 0.0075);
      cam.tEl = clampEl(cam.tEl + (y - tLastY) * 0.005);
      e.preventDefault();
    }
    tLastX = x; tLastY = y;
  }, { passive: false });

  canvas.addEventListener('touchend', function () { tMode = 0; pinch = 0; }, { passive: true });

  canvas.addEventListener('dblclick', function () {
    autoRotate = !autoRotate;
  });

  /* ------------------------------------------------------------------ UI -- */

  var hudCount = document.querySelector('[data-hud="count"]');
  var hudFps = document.querySelector('[data-hud="fps"]');

  // The tap hint (a curly arrow by the face). It draws on once the figure has
  // landed, follows the head through the drift, and goes for good after the
  // first tap. Taps toggle styles only on the capture, so it shows only there.
  var hint = document.querySelector('.tap-hint');
  var hintState = 0, heroStacked = false;                   // 0 waiting, 1 shown, 2 gone
  try { if (localStorage.getItem('tapHintSeen')) hintState = 2; } catch (e) {}
  if (hintState === 2 && hint) hint.remove();
  var hintV = new Float32Array(4);
  function placeHint(now) {
    if (!hint || hintState === 2) return;
    if (!portraitMode || figure !== 'capture') { hint.classList.remove('is-on'); return; }
    if (hintState === 0) {
      if (now - revealStart < REVEAL_MS + 500) return;
      hintState = 1;
      hint.classList.add('is-on');
    }
    // a point just off the cheek: left of the face side by side, right of it
    // when stacked, where the arrow comes in from the other side
    var r = canvas.getBoundingClientRect();
    var flip = heroStacked;
    var F = FRAMES.capture.center;
    var wx = F[0] + (flip ? 0.25 : -0.21), wy = 0.57;
    var m = view;
    var cx = m[0] * wx + m[4] * wy + m[12], cy = m[1] * wx + m[5] * wy + m[13], cz = m[2] * wx + m[6] * wy + m[14];
    if (cz > -0.15) return;
    var f = 0.5 * H / Math.tan(FOV * 0.5);
    var nx = 2 * f * cx / -cz / W + cam.shiftX, ny = 2 * f * cy / -cz / H + cam.shiftY;
    var sx = (nx * 0.5 + 0.5) * r.width, sy = (0.5 - ny * 0.5) * r.height;
    var s = r.width < 761 ? 0.78 : 1;
    // the tip sits at (104, 30) in the 120 x 80 drawing
    // (mirrored when stacked, so it comes in from the right)
    var tx = flip ? sx + 104 * s : sx - 104 * s, ty = sy - 30 * s;
    hint.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + (flip ? -s : s) + ',' + s + ')';
  }
  function dismissHint() {
    if (!hint || hintState === 2) return;
    hintState = 2;
    hint.classList.add('is-gone');
    try { localStorage.setItem('tapHintSeen', '1'); } catch (e) {}
    setTimeout(function () { hint.remove(); }, 400);
  }
  var hudMode = document.querySelector('[data-hud="mode"]');
  var MODE_NAMES = ['splats', 'ellipsoids', 'centers'];

  function formatCount(n) {
    return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-splat-mode]'), function (btn) {
    btn.addEventListener('click', function () {
      mode = parseInt(btn.getAttribute('data-splat-mode'), 10) || 0;
      Array.prototype.forEach.call(document.querySelectorAll('[data-splat-mode]'), function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      if (hudMode) hudMode.textContent = MODE_NAMES[mode];
    });
  });

  // Drop a .splat capture straight onto the canvas.
  var hero = canvas.closest('.hero') || canvas.parentNode;
  ['dragenter', 'dragover'].forEach(function (t) {
    hero.addEventListener(t, function (e) { e.preventDefault(); hero.classList.add('is-dropping'); });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    hero.addEventListener(t, function (e) { e.preventDefault(); hero.classList.remove('is-dropping'); });
  });
  hero.addEventListener('drop', function (e) {
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file || !/\.splat$/i.test(file.name)) return;
    file.arrayBuffer().then(function (buf) {
      var s = parseSplatFile(buf);
      if (s) {
        portraitMode = false;
        uploadScene(s);
        cam.targetX = 0; cam.targetY = 0;
        cam.shiftX = 0; cam.shiftY = 0;
        cam.tDist = 2.6; cam.tEl = 0.3;
      }
    });
  });

  /* ---------------------------------------------------------------- loop -- */

  var FOV = 0.82;                      // vertical field of view, radians
  var REVEAL_MS = 3400;                // the storm reveal (dust to figure) runs this long
  // Render resolution. The capture's eyes and lashes are only a few pixels
  // across, so a low fixed cap (it was 1.25) upscales them into smears on
  // retina screens and phones. Start at up to 2x, within a pixel budget so a
  // huge window does not balloon the fill, and let tuneDpr() step it down on
  // a device that cannot keep up. Never below the old 1.25.
  var DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
  var DPR_FLOOR = Math.min(1.25, DPR_MAX);
  var PIXEL_BUDGET = 5e6;
  var dpr = DPR_MAX;
  var tune = { scale: 1, prev: 1, low: 0, before: 0, wait: 0, done: false };
  function pickDpr(r) {
    var fit = Math.sqrt(PIXEL_BUDGET / Math.max(1, r.width * r.height));
    return Math.max(DPR_FLOOR, Math.min(DPR_MAX * tune.scale, fit));
  }
  // Once the reveal is over, if the frame rate stays under 40 for about two
  // seconds, render a step smaller. If a step does not make it faster, the
  // CPU depth sort is the bottleneck rather than fill: undo it and stop.
  function tuneDpr(fps, now) {
    if (tune.done || now - revealStart < REVEAL_MS + 1500) return;
    if (tune.wait) { tune.wait--; return; }
    if (tune.before) {
      if (fps < tune.before * 1.15) { tune.scale = tune.prev; tune.done = true; }
      tune.before = 0;
      return;
    }
    tune.low = fps < 40 ? tune.low + 1 : 0;
    if (tune.low < 3) return;
    if (dpr <= DPR_FLOOR + 0.01) { tune.done = true; return; }
    tune.prev = tune.scale;
    tune.scale *= 0.8;
    tune.before = fps;
    tune.low = 0;
    tune.wait = 1;                  // let the resize and its re-sort pass
  }
  var W = 1, H = 1;

  // Frame the subject from the canvas aspect, not from breakpoints: a narrow
  // canvas has a narrow horizontal field, so the camera has to pull back.
  // Wide screens push the subject right, clearing space for the headline;
  // narrow ones centre it and lift it above the copy.
  //
  // The camera always aims at the figure's own centre and orbits it; the
  // figure is placed on the page with a screen-space shift instead. Aiming
  // off to one side would make the figure slide across the screen during the
  // sway and be seen obliquely, which shears a shallow capture.
  //
  // Per figure: centre (world), then per band (narrow, mid, wide) the world
  // half-width that must fit across, the nearest the camera may come, where
  // the figure sits relative to the old aim point (x) and how far it is lifted
  // (NDC); then the sway (azimuth amplitude, elevation base and amplitude) and
  // the drag limits. The capture is a tall half-body with little depth, so it
  // sits further back and moves far less than the photo relief.
  var FRAMES = {
    photo: {
      center: [0.095, -0.012],
      halfW: [0.86, 0.86, 0.95], near: [2.2, 2.2, 2.2], x: [0, -0.3, -0.52], lift: [0.46, 0.2, 0.06],
      sway: [0.4, 0.05, 0.07], azLimit: 0.7, el: [-0.32, 0.42]
    },
    capture: {
      center: [0.095, -0.012],
      halfW: [0.8, 0.86, 0.95], near: [2.5, 3.0, 2.3], x: [0.095, -0.55, -0.64], lift: [0.0, 0.0, 0.04],
      sway: [0.17, 0.035, 0.055], azLimit: 0.26, el: [-0.08, 0.16]
    }
  };
  var figure = 'photo';

  function framing() {
    if (!portraitMode) return;
    var r = canvas.getBoundingClientRect();
    var w = r.width, h = Math.max(1, r.height);
    var tanY = Math.tan(FOV * 0.5);
    var tanX = tanY * (w / h);

    // stacked (phones): the canvas is a stage above the copy, so the figure is
    // centred; otherwise it sits right of the headline
    var stacked = getComputedStyle(canvas.parentElement).getPropertyValue('--stacked').trim() === '1';
    var band = stacked ? 0 : w >= 1000 ? 2 : 1;
    heroStacked = stacked;
    var F = FRAMES[figure];
    var dist = Math.max(F.near[band], Math.min(5.0, F.halfW[band] / Math.max(0.08, tanX)));

    // where the old off-centre aim put the figure, as a screen offset
    var aimX = F.x[band];
    var aimY = 0.08 - F.lift[band] * dist * tanY;
    cam.targetX = F.center[0];
    cam.targetY = F.center[1];
    cam.shiftX = (F.center[0] - aimX) / (dist * tanX);
    cam.shiftY = (F.center[1] - aimY) / (dist * tanY);
    cam.tDist = dist;
  }

  function resize() {
    var r = canvas.getBoundingClientRect();
    dpr = pickDpr(r);
    var w = Math.max(1, Math.round(r.width * dpr));
    var h = Math.max(1, Math.round(r.height * dpr));
    if (w !== W || h !== H) {
      W = canvas.width = w; H = canvas.height = h;
      framing();
      sortEpoch++;
    }
  }
  window.addEventListener('resize', function () { resize(); framing(); });
  window.addEventListener('orientationchange', function () { resize(); framing(); });

  var visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
    }, { rootMargin: '120px' }).observe(canvas);
  }

  var frames = 0, fpsClock = performance.now();
  var prev = performance.now();

  function smoothstep(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function drawScene(s, opacity) {
    if (opacity <= 0.002 || !s.count) return;
    gl.bindVertexArray(s.vao);
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.uniform1f(U.opacity, opacity);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.count);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    if (!scene || !visible || document.hidden) { frames = 0; fpsClock = now; return; }

    resize();

    if (autoRotate && !reduceMotion && !dragging) {
      if (portraitMode) {
        // A slow drifting move, as if filmed from a gliding camera: two
        // incommensurate orbits so the path never quite repeats, a bob, and a
        // gentle push in and out (dolly, below). Kept inside FRAMES limits,
        // since the capture is shallow and shears if seen far off-axis.
        var sw = FRAMES[figure].sway;
        cam.tAz = (Math.sin(now * 0.00047) * 0.75 + Math.sin(now * 0.000183 + 1.3) * 0.35) * sw[0];
        cam.tEl = sw[1] + (Math.sin(now * 0.00029 + 0.7) * 0.7 + Math.sin(now * 0.00011) * 0.3) * sw[2];
      } else {
        cam.tAz += dt * 0.085;
      }
    }
    var k = 1 - Math.pow(0.0025, dt);
    cam.az += (cam.tAz - cam.az) * k;
    cam.el += (cam.tEl - cam.el) * k;
    cam.dist += (cam.tDist - cam.dist) * k;

    var dollyT = autoRotate && portraitMode && !reduceMotion ? 1 + 0.05 * Math.sin(now * 0.00023 + 2.1) : 1;
    cam.dolly = (cam.dolly || 1) + (dollyT - (cam.dolly || 1)) * k;
    var dd = cam.dist * cam.dolly;
    var ce = Math.cos(cam.el), se = Math.sin(cam.el);
    lookAt(view,
      cam.targetX + Math.sin(cam.az) * ce * dd,
      cam.targetY + se * dd,
      Math.cos(cam.az) * ce * dd,
      cam.targetX, cam.targetY, 0);

    // a style toggle draws the outgoing style too, until the burst is over
    var tAge = (now - tap.t) / 1000;
    if (tap.from && tAge > 1.8) tap.from = null;
    if (tap.swap && tAge > 1.8) tap.swap = 0;
    if (tap.from) sortByDepth(tap.from, view);
    sortByDepth(scene, view);

    var fy = 0.5 * H / Math.tan(FOV * 0.5);
    var fx = fy;

    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);

    gl.useProgram(bgProg);
    gl.bindVertexArray(bgVao);
    themeMix += (themeTarget - themeMix) * (1 - Math.pow(0.004, dt));
    gl.uniform2f(BGU.aspect, Math.max(1, W / H), Math.max(1, H / W));
    gl.uniform1f(BGU.theme, themeMix);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(U.data, 0);
    gl.uniformMatrix4fv(U.view, false, view);
    gl.uniform2f(U.focal, fx, fy);
    gl.uniform2f(U.viewport, W, H);
    gl.uniform2f(U.shift, cam.shiftX, cam.shiftY);
    gl.uniform1f(U.reveal, reduceMotion ? 1 : Math.min(1, (now - revealStart) / REVEAL_MS));
    gl.uniform4f(U.axis, cam.targetX, cam.targetY - 0.8, 0, 1.6);
    gl.uniform3f(U.ash, 0.3 + 0.32 * themeMix, 0.26 + 0.3 * themeMix, 0.23 + 0.28 * themeMix);
    gl.uniform1i(U.mode, mode);
    stepPress(dt);
    var rAge = (now - press.rt) / 1000;
    gl.uniform3f(U.mouse, press.x, press.y, press.depth);
    gl.uniform4f(U.ripple, press.rx, press.ry, rAge, reduceMotion || rAge > 1.6 ? 0 : Math.exp(-rAge * 2.2));
    gl.uniform4f(U.tap, tap.x, tap.y, tAge, reduceMotion || tAge > (tap.swap ? 1.8 : 1.3) ? 0 : 1);
    gl.uniform1f(U.swap, tap.swap);
    gl.uniform1f(U.radius, Math.min(W, H) * 0.1 + 30 * dpr);
    gl.uniform1f(U.time, now / 1000);
    // the crossfade runs across the whole burst: the old style thins out as
    // it flies apart and the new one fills in as it lands
    var fadeIn = tap.from ? smoothstep(0.08, reduceMotion ? 0.6 : 1.05, tAge) : 1;
    if (tap.from) drawScene(tap.from, 1 - fadeIn);
    drawScene(scene, fadeIn);
    gl.bindVertexArray(null);
    placeHint(now);

    frames++;
    if (now - fpsClock > 600) {
      var fps = frames * 1000 / (now - fpsClock);
      if (hudFps) hudFps.textContent = Math.round(fps) + ' fps';
      frames = 0; fpsClock = now;
      tuneDpr(fps, now);
    }
  }

  /* --------------------------------------------------------------- start -- */

  var narrow = Math.min(window.innerWidth, window.innerHeight) < 700;
  var budget = narrow ? 34000 : 78000;

  var params = new URLSearchParams(location.search);
  var remote = params.get('splat');
  var wantScene = params.get('scene');
  var started = false;

  function start(s, isPortrait, fig) {
    if (started) return;
    started = true;
    portraitMode = !!isPortrait;
    figure = fig || 'photo';
    if (portraitMode) cam.el = cam.tEl = FRAMES[figure].sway[1];
    framing();
    cam.dist = cam.tDist;
    uploadScene(s);
    canvas.classList.add('is-ready');
    requestAnimationFrame(frame);
  }

  function startIsland() {
    cam.az = cam.tAz = -0.62;
    cam.el = cam.tEl = 0.34;
    cam.dist = cam.tDist = 2.75;
    cam.targetY = 0.02;
    start(buildWorld(budget), false);
  }

  function startPortrait() {
    var img = new Image();
    img.onload = function () {
      var s;
      try {
        s = buildPortrait(img, budget);
      } catch (err) {
        startIsland();
        return;
      }
      start(s, true);
    };
    img.onerror = startIsland;
    img.src = 'images/ayush.png';
  }

  // The featured captures (tools/ply_to_splat.py), already in portrait world
  // units: the real one, and the same figure in a GTA style. Records are
  // ordered most-important first, so a capture is uploaded as it streams in
  // and the figure resolves while the rest downloads. The GTA style is the
  // default for now (the real capture's eyes read oddly at low resolution);
  // ?style=real starts with the real one.
  var CAPTURES = ['data/ayush.splat', 'data/ayush-gta.splat'];
  var styles = [null, null], styleLoading = [false, false];
  var first = params.get('style') === 'real' ? 0 : 1;

  // The loaded style that is not on screen, if any.
  function otherStyle() {
    if (!portraitMode || figure !== 'capture') return null;
    for (var i = 0; i < styles.length; i++) {
      if (styles[i] && styles[i] !== scene && styles[i].count > 0) return styles[i];
    }
    return null;
  }

  // Stream one capture. onFirst(s) runs once a twentieth is in (the largest
  // gaussians come first, so that already reads as the figure); later chunks
  // are uploaded every 120 ms.
  function streamCapture(url, onFirst, onDone, onFail) {
    var begun = false;
    fetch(url).then(function (res) {
      if (!res.ok || !res.body) throw new Error('capture ' + res.status);
      var size = +res.headers.get('content-length') || 0;
      var total = Math.min(MAX_LOADED, size ? Math.floor(size / 32) : MAX_LOADED);
      var buf = new Uint8Array(size || 1 << 24);
      var got = 0, parsed = 0, last = 0;
      var B = new Builder(total, mulberry32(7));
      var height = Math.ceil(total / PER_ROW);
      var s = {
        data: new Float32Array(PER_ROW * 4 * height * 4),
        width: PER_ROW * 4, height: height,
        count: 0, cap: total, pos: B.pos
      };
      var reader = res.body.getReader();

      function flush() {
        var rows = Math.min(total, Math.floor(got / 32));
        if (rows <= parsed) return;
        var f32 = new Float32Array(buf.buffer, 0, rows * 8);
        for (var i = parsed; i < rows; i++) pushRecord(B, f32, buf, i, 0, 0, 0, 1);
        B.packInto(s.data, parsed, rows);
        if (!begun) { begun = true; s.count = rows; onFirst(s); }
        else growScene(s, rows);
        parsed = rows;
        last = performance.now();
      }

      // Hand the main thread back after each upload: on a fast connection
      // every read resolves immediately and would otherwise starve rendering
      // until the whole file is in.
      function nextFrame() {
        return new Promise(function (ok) {
          var t = setTimeout(ok, 60);
          requestAnimationFrame(function () { clearTimeout(t); ok(); });
        });
      }

      function pump() {
        return reader.read().then(function (r) {
          if (r.done) { flush(); if (onDone) onDone(s); return; }
          var chunk = r.value;
          if (got + chunk.length > buf.length) {        // no content-length
            var bigger = new Uint8Array(Math.max(buf.length * 2, got + chunk.length));
            bigger.set(buf.subarray(0, got));
            buf = bigger;
          }
          buf.set(chunk, got);
          got += chunk.length;
          var due = begun ? performance.now() - last > 120 : got >= total * 32 * 0.05;
          if (!due) return pump();
          flush();
          return nextFrame().then(pump);
        });
      }
      return pump();
    }).catch(function () {
      if (!begun && onFail) onFail();
    });
  }

  // The style not on screen loads quietly once the first is in, unless the
  // visitor asked to save data; a tap also starts it.
  function loadStyles() {
    styles.forEach(function (st, i) {
      if (st || styleLoading[i]) return;
      styleLoading[i] = true;
      streamCapture(CAPTURES[i], function (s) {
        prepareScene(s);
        styles[i] = s;
      }, null, function () { styleLoading[i] = false; });
    });
  }

  function startCapture() {
    if (hudCount) hudCount.textContent = '…';
    styleLoading[first] = true;
    streamCapture(CAPTURES[first], function (s) {
      styles[first] = s;
      start(s, true, 'capture');
    }, function () {
      var c = navigator.connection;
      if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
      setTimeout(loadStyles, 1200);
    }, function () {
      if (!started) startPortrait();
    });
  }

  if (remote && /^https?:\/\//.test(remote)) {
    if (hudCount) hudCount.textContent = '…';
    fetch(remote)
      .then(function (r) { return r.arrayBuffer(); })
      .then(function (b) {
        var s = parseSplatFile(b);
        if (s) start(s, false);
        else startPortrait();
      })
      .catch(startPortrait);
  } else if (wantScene === 'island') {
    startIsland();
  } else if (wantScene === 'photo') {
    startPortrait();
  } else {
    startCapture();
  }
})();
