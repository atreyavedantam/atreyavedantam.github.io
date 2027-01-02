/* =====================================================================
   Header drawing on the home page: contour lines of a loss landscape,
   with noisy gradient-descent paths trickling into its minima.
   Colours come from the CSS tokens, so it follows light / dark mode.
   Still (one drawn frame) when the visitor prefers reduced motion;
   paused when off-screen or in a background tab. Nothing to edit here.
   ===================================================================== */
(function () {
  var host = document.querySelector('.flow');
  if (!host || !host.getContext && !document.createElement('canvas').getContext) return;

  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var topo = document.createElement('canvas');
  var ink = document.createElement('canvas');
  host.appendChild(topo); host.appendChild(ink);
  var tctx = topo.getContext('2d'), ictx = ink.getContext('2d');
  var W = 0, H = 0, dpr = 1, accent = '#0c6b5f', faint = '#6e7e79';

  /* The landscape: a shallow bowl with a few Gaussian wells (seeded, so it
     is the same on every visit). Coordinates are in [-1.6, 1.6] x [-1, 1]. */
  var seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  var wells = [];
  for (var k = 0; k < 6; k++) {
    wells.push({ x: -1.4 + rand() * 2.8, y: -0.8 + rand() * 1.6, a: 0.35 + rand() * 0.55, s: 0.18 + rand() * 0.22 });
  }
  function f(x, y) {
    var v = 0.06 * (x * x + 1.8 * y * y);
    for (var i = 0; i < wells.length; i++) {
      var w = wells[i], dx = x - w.x, dy = y - w.y;
      v -= w.a * Math.exp(-(dx * dx + dy * dy) / (2 * w.s * w.s));
    }
    return v;
  }
  function grad(x, y) {
    var gx = 0.12 * x, gy = 0.216 * y;
    for (var i = 0; i < wells.length; i++) {
      var w = wells[i], dx = x - w.x, dy = y - w.y, s2 = w.s * w.s;
      var e = w.a * Math.exp(-(dx * dx + dy * dy) / (2 * s2)) / s2;
      gx += e * dx; gy += e * dy;
    }
    return [gx, gy];
  }
  /* world <-> screen */
  var SX = 1.6, SY = 1.0;
  function toX(x) { return (x / SX * 0.5 + 0.5) * W; }
  function toY(y) { return (y / SY * 0.5 + 0.5) * H; }

  function readColours() {
    var cs = getComputedStyle(document.documentElement);
    accent = (cs.getPropertyValue('--accent') || accent).trim();
    faint = (cs.getPropertyValue('--faint') || faint).trim();
  }

  /* Contours, by marching squares on a coarse grid. */
  function drawTopo() {
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.clearRect(0, 0, W, H);
    var step = 7, nx = Math.ceil(W / step) + 1, ny = Math.ceil(H / step) + 1;
    var g = new Float32Array(nx * ny), lo = Infinity, hi = -Infinity;
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var x = ((i * step) / W - 0.5) * 2 * SX, y = ((j * step) / H - 0.5) * 2 * SY;
      var v = f(x, y); g[j * nx + i] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    var levels = 16;
    tctx.lineWidth = 1;
    for (var L = 1; L < levels; L++) {
      var c = lo + (hi - lo) * Math.pow(L / levels, 1.35);
      tctx.strokeStyle = faint;
      tctx.globalAlpha = L % 4 === 0 ? 0.34 : 0.16;
      tctx.beginPath();
      for (var j2 = 0; j2 < ny - 1; j2++) for (var i2 = 0; i2 < nx - 1; i2++) {
        var a = g[j2 * nx + i2], b = g[j2 * nx + i2 + 1], d = g[(j2 + 1) * nx + i2], e = g[(j2 + 1) * nx + i2 + 1];
        var idx = (a > c ? 8 : 0) | (b > c ? 4 : 0) | (e > c ? 2 : 0) | (d > c ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        var x0 = i2 * step, y0 = j2 * step;
        var top = [x0 + step * (c - a) / (b - a), y0], right = [x0 + step, y0 + step * (c - b) / (e - b)];
        var bottom = [x0 + step * (c - d) / (e - d), y0 + step], left = [x0, y0 + step * (c - a) / (d - a)];
        var segs = {1:[left,bottom],2:[bottom,right],3:[left,right],4:[top,right],5:[top,left,bottom,right],6:[top,bottom],7:[top,left],
                    8:[top,left],9:[top,bottom],10:[top,right,left,bottom],11:[top,right],12:[left,right],13:[bottom,right],14:[left,bottom]}[idx];
        for (var s = 0; s < segs.length; s += 2) { tctx.moveTo(segs[s][0], segs[s][1]); tctx.lineTo(segs[s + 1][0], segs[s + 1][1]); }
      }
      tctx.stroke();
    }
    tctx.globalAlpha = 1;
  }

  /* Particles: noisy gradient descent, restarted once they settle. */
  var P = [], N = 0;
  function spawn(p) {
    p.x = (rand() * 2 - 1) * SX; p.y = (rand() * 2 - 1) * SY;
    p.age = 0; p.life = 260 + rand() * 260; return p;
  }
  function stepParticle(p) {
    var gr = grad(p.x, p.y), eta = 0.0065;
    var nx = p.x - eta * gr[0] + (rand() - 0.5) * 0.006;
    var ny = p.y - eta * gr[1] + (rand() - 0.5) * 0.006;
    var moved = Math.abs(nx - p.x) + Math.abs(ny - p.y);
    ictx.moveTo(toX(p.x), toY(p.y)); ictx.lineTo(toX(nx), toY(ny));
    p.x = nx; p.y = ny; p.age++;
    if (p.age > p.life || moved < 0.00025 || Math.abs(p.x) > SX || Math.abs(p.y) > SY) spawn(p);
  }

  function resize() {
    var r = host.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    [topo, ink].forEach(function (c) { c.width = W * dpr; c.height = H * dpr; });
    ictx.setTransform(dpr, 0, 0, dpr, 0, 0);
    N = Math.round(Math.min(160, Math.max(50, W * H / 7000)));
    P = []; for (var i = 0; i < N; i++) P.push(spawn({}));
    readColours(); drawTopo();
    if (still) drawStill();
  }

  function frame() {
    /* fade old ink, then add this step's segments */
    ictx.globalCompositeOperation = 'destination-out';
    ictx.fillStyle = 'rgba(0,0,0,0.045)';
    ictx.fillRect(0, 0, W, H);
    ictx.globalCompositeOperation = 'source-over';
    ictx.strokeStyle = accent; ictx.globalAlpha = 0.55; ictx.lineWidth = 1.1;
    ictx.beginPath();
    for (var i = 0; i < P.length; i++) stepParticle(P[i]);
    ictx.stroke(); ictx.globalAlpha = 1;
  }

  function drawStill() {
    ictx.clearRect(0, 0, W, H);
    ictx.strokeStyle = accent; ictx.globalAlpha = 0.35; ictx.lineWidth = 1;
    for (var i = 0; i < P.length; i++) {
      ictx.beginPath(); var p = P[i];
      for (var t = 0; t < 220 && p.age < p.life; t++) stepParticle(p);
      ictx.stroke();
    }
    ictx.globalAlpha = 1;
  }

  var running = false, visible = true, raf = 0;
  function loop() { if (!running) return; frame(); raf = requestAnimationFrame(loop); }
  function update() {
    var should = !still && visible && !document.hidden;
    if (should && !running) { running = true; raf = requestAnimationFrame(loop); }
    if (!should && running) { running = false; cancelAnimationFrame(raf); }
  }

  resize();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
  document.addEventListener('visibilitychange', update);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; update(); }).observe(host);
  }
  /* Re-colour when the theme changes. */
  new MutationObserver(function () { readColours(); drawTopo(); if (still) drawStill(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function () { readColours(); drawTopo(); if (still) drawStill(); });
  }
  update();
})();
