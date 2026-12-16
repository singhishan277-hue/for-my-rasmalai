/* =====================================================================
   THE INVISIBLE STRING — Destined to Meet
   A single-canvas cinematic animation. No libraries.

   Story order:
   title → two independent lights → orbit & intertwine →
   the strings write KESHUU → pause → launch to the notch →
   two halves close a heart around her name → pulse + finale text.
   ===================================================================== */
(() => {
  'use strict';

  /* ─────────────────────────────  Utilities  ───────────────────────────── */

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function smoothstep(a, b, x) {
    if (a === b) return x < a ? 0 : 1;
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function smoother01(t) {
    t = clamp(t, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function easeInOutCubic(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cubicAt(ctl, t) {
    const p0 = ctl[0], p1 = ctl[1], p2 = ctl[2], p3 = ctl[3];
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return {
      x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
      y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    };
  }

  /* ─────────────────────────────  Timeline  ───────────────────────────── */

  const OPEN_END = 4.0;        // title has had its four seconds
  const INDIE_END = 11.0;      // seven seconds of independent travel
  const ORBIT_END = 18.2;      // seven seconds of orbit + intertwining + arrival
  const NAME_END = 26.8;       // 8.6 seconds of two strings writing KESHUU
  const PAUSE_END = 28.1;      // brief pause on the finished lettering
  const LAUNCH_END = 29.6;     // strings curve from the letter ends to the notch
  const HEART_END = 37.2;      // 7.6 seconds for both halves to close the heart
  const TITLE_OUT_AT = 3.25;
  const LINE1_AT = 40.7;       // hold the heart + KESHUU for a few seconds first
  const LINE2_AT = 42.5;
  const FADE_AT = 49.6;
  const LOOP_AT = 51.4;

  const HEARTBEAT_PERIOD = 1.7;
  const PULSE_DUR = 1.9;       // the pink-red pulse that runs around the heart

  // A few quiet ripples leaving the heart during the finale.
  const WAVES = [
    HEART_END + 0.15,
    LINE1_AT + 1.2,
    LINE1_AT + 3.9,
    LINE2_AT + 4.4,
  ];

  function heartbeat(x) {
    const p = (((x % HEARTBEAT_PERIOD) + HEARTBEAT_PERIOD) % HEARTBEAT_PERIOD) / HEARTBEAT_PERIOD;
    const g1 = Math.exp(-Math.pow((p - 0.05) / 0.04, 2));
    const g2 = 0.62 * Math.exp(-Math.pow((p - 0.21) / 0.065, 2));
    return Math.min(1.4, g1 + g2);
  }

  /* ─────────────────────────────  Cursive lettering  ─────────────────────────────
     The finished name is defined as two single-stroke SVG paths in index.html
     (namePathA = K-e-s, namePathB = h-u-u). Both paths share one local grid:
     1000 wide, baseline y = 0, x-height y = -100, ascender/cap y = -200.
     The SVG overlay draws them with stroke-dashoffset. Each path is sampled by
     arc length so the moving particles ride the same curves, with no opacity reveal.
  */

  // The word box is 26k wide and sits 1.9k above the heart's midpoint, where
  // the lobes give the lettering its widest, most comfortable cradle.
  const NAME_WORD_WIDTH = 26;
  const NAME_CENTER_UP = 1.9;

  // SVG viewBox padding around the lettering, in local units.
  const NAME_VB = { x: -30, y: -250, w: 1060, h: 290 };
  const NAME_PATH_POINTS = 420;   // arc-length samples per string

  const THETA_E = Math.PI / 3;        // where the first light joins the orbit
  const ORBIT_TURNS = 1.75;           // total revolutions during orbit + intertwine
  const MOD_AMP = 0.5;                // how strongly the circle blooms into loops
  const MOD_PSI = 0.2;

  /* ─────────────────────────────  DOM + canvases  ───────────────────────────── */

  const root = document.documentElement;
  const experience = document.getElementById('experience');
  const canvas = document.getElementById('canvas');
  const opening = document.getElementById('opening');
  const finaleMain = document.getElementById('finaleMain');
  const finaleSub = document.getElementById('finaleSub');
  const veil = document.getElementById('veil');
  const nameSvg = document.getElementById('nameSvg');
  const nameDefs = ['namePathA', 'namePathB'].map((id) => document.getElementById(id));
  const nameGroups = ['A', 'B'].map((k) => document.getElementById('nameDraw' + k));
  const nameUseEls = nameGroups.map((g) => Array.from(g.querySelectorAll('use')));
  const nameGlowEls = Array.from(nameSvg.querySelectorAll('.n-wide, .n-mid'));

  const ctx = canvas.getContext('2d', { alpha: false });
  const fx = document.createElement('canvas');
  const fctx = fx.getContext('2d');
  const bloom = document.createElement('canvas');
  const bctx = bloom.getContext('2d');

  let L = {};             // layout + cached geometry for the current viewport
  let stars = [];
  let sparks = [];
  let ripples = [];
  let spawnAcc = [0, 0];
  let nameAcc = 0;
  let heartAcc = 0;

  let started = false;
  let heartCacheBuilds = 0;
  let startTime = 0;
  let lastNow = performance.now();
  let replayLock = false;
  let cycleFlags = { titleOut: false, line1: false, line2: false, fade: false };

  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };

  /* ─────────────────────────────  Sprites  ───────────────────────────── */

  function makeSprite(size, stops) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    for (let i = 0; i < stops.length; i++) grd.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  const SPR = {
    wideA: makeSprite(256, [
      [0, 'rgba(255,246,251,0.98)'],
      [0.045, 'rgba(255,208,230,0.9)'],
      [0.11, 'rgba(255,92,158,0.6)'],
      [0.22, 'rgba(255,28,102,0.36)'],
      [0.4, 'rgba(232,4,70,0.16)'],
      [0.64, 'rgba(140,0,36,0.05)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    wideB: makeSprite(256, [
      [0, 'rgba(255,246,242,0.98)'],
      [0.045, 'rgba(255,208,206,0.9)'],
      [0.11, 'rgba(255,86,108,0.6)'],
      [0.22, 'rgba(255,26,62,0.38)'],
      [0.42, 'rgba(205,0,36,0.16)'],
      [0.68, 'rgba(110,0,20,0.045)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    mid: makeSprite(128, [
      [0, 'rgba(255,250,252,1)'],
      [0.14, 'rgba(255,226,239,0.92)'],
      [0.3, 'rgba(255,110,162,0.6)'],
      [0.52, 'rgba(255,32,96,0.25)'],
      [0.8, 'rgba(160,0,40,0.05)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    core: makeSprite(64, [
      [0, 'rgba(255,250,252,1)'],
      [0.22, 'rgba(255,225,240,0.96)'],
      [0.45, 'rgba(255,140,180,0.6)'],
      [0.72, 'rgba(255,40,105,0.16)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    pin: makeSprite(32, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,248,251,0.92)'],
      [0.7, 'rgba(255,196,218,0.35)'],
      [1, 'rgba(255,196,218,0)'],
    ]),
    centralWide: makeSprite(512, [
      [0, 'rgba(255,210,232,0.92)'],
      [0.035, 'rgba(255,120,180,0.7)'],
      [0.09, 'rgba(255,20,95,0.46)'],
      [0.2, 'rgba(235,0,70,0.22)'],
      [0.42, 'rgba(150,0,42,0.075)'],
      [0.7, 'rgba(70,0,20,0.02)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    ring: makeSprite(256, [
      [0, 'rgba(255,30,80,0)'],
      [0.38, 'rgba(255,30,80,0)'],
      [0.52, 'rgba(255,30,80,0.03)'],
      [0.64, 'rgba(255,40,95,0.09)'],
      [0.72, 'rgba(255,80,135,0.16)'],
      [0.77, 'rgba(255,130,175,0.18)'],
      [0.82, 'rgba(255,55,110,0.1)'],
      [0.9, 'rgba(255,20,70,0.02)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    hazeRuby: makeSprite(512, [
      [0, 'rgba(255,28,76,0.2)'],
      [0.3, 'rgba(190,5,52,0.1)'],
      [0.58, 'rgba(100,0,28,0.04)'],
      [0.82, 'rgba(40,0,12,0.012)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    hazePink: makeSprite(512, [
      [0, 'rgba(255,35,125,0.18)'],
      [0.3, 'rgba(190,10,85,0.085)'],
      [0.6, 'rgba(85,0,38,0.03)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    sparkPink: makeSprite(64, [
      [0, 'rgba(255,255,255,1)'],
      [0.18, 'rgba(255,220,236,0.95)'],
      [0.42, 'rgba(255,95,155,0.55)'],
      [0.72, 'rgba(255,20,90,0.14)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    sparkRuby: makeSprite(64, [
      [0, 'rgba(255,252,248,1)'],
      [0.18, 'rgba(255,220,208,0.95)'],
      [0.42, 'rgba(255,86,98,0.55)'],
      [0.72, 'rgba(235,16,42,0.14)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    sparkWhite: makeSprite(64, [
      [0, 'rgba(255,255,255,1)'],
      [0.22, 'rgba(255,244,248,0.9)'],
      [0.5, 'rgba(255,196,218,0.4)'],
      [0.8, 'rgba(255,100,145,0.08)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    starGlow: makeSprite(64, [
      [0, 'rgba(255,250,247,1)'],
      [0.2, 'rgba(255,220,225,0.6)'],
      [0.55, 'rgba(255,150,170,0.12)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
  };

  function drawSprite(c, img, x, y, size, alpha) {
    if (!(alpha > 0.002) || !(size > 0.2)) return;
    c.globalAlpha = alpha > 1 ? 1 : alpha;
    c.drawImage(img, x - size * 0.5, y - size * 0.5, size, size);
  }

  /* ─────────────────────────────  Path classes  ───────────────────────────── */

  class SplinePath {
    /**
     * A chain of C1-continuous cubic Bezier curves through the given points,
     * indexed by arc length so motion stays even through every curve.
     */
    constructor(points, endTangent) {
      const n = points.length;
      const first = points[0];
      const second = points[1];
      const last = points[n - 1];
      const beforeLast = points[n - 2];

      const before = { x: 2 * first.x - second.x, y: 2 * first.y - second.y };
      let after;
      if (endTangent) {
        const len = Math.max(1, Math.hypot(last.x - beforeLast.x, last.y - beforeLast.y));
        const tl = Math.hypot(endTangent.x, endTangent.y) || 1;
        after = {
          x: last.x + (endTangent.x / tl) * len,
          y: last.y + (endTangent.y / tl) * len,
        };
      } else {
        after = { x: 2 * last.x - beforeLast.x, y: 2 * last.y - beforeLast.y };
      }

      this.curves = [];
      for (let i = 0; i < n - 1; i++) {
        const p0 = i === 0 ? before : points[i - 1];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = i + 2 < n ? points[i + 2] : after;
        const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
        const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
        this.curves.push([p1, c1, c2, p2]);
      }

      this.ds = [0];
      this.xs = [first.x];
      this.ys = [first.y];
      const STEPS = 32;
      let dist = 0;
      let prev = first;
      for (let s = 0; s < this.curves.length; s++) {
        for (let k = 1; k <= STEPS; k++) {
          const p = cubicAt(this.curves[s], k / STEPS);
          dist += Math.hypot(p.x - prev.x, p.y - prev.y);
          this.ds.push(dist);
          this.xs.push(p.x);
          this.ys.push(p.y);
          prev = p;
        }
      }
      this.length = dist;
    }

    at(distance) {
      return lookupPath(this, distance);
    }
  }

  function lookupPath(path, distance) {
    const ds = path.ds;
    const total = path.length;
    if (distance <= 0) return { x: path.xs[0], y: path.ys[0] };
    if (distance >= total) return { x: path.xs[path.xs.length - 1], y: path.ys[path.ys.length - 1] };
    let lo = 0;
    let hi = ds.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (ds[mid] <= distance) lo = mid;
      else hi = mid;
    }
    const span = ds[hi] - ds[lo] || 1;
    const f = (distance - ds[lo]) / span;
    return {
      x: path.xs[lo] + (path.xs[hi] - path.xs[lo]) * f,
      y: path.ys[lo] + (path.ys[hi] - path.ys[lo]) * f,
    };
  }

  // Screen point on KESHUU string i (0 = K-e-s, 1 = h-u-u) at progress s in [0, 1].
  // Reads the arc-length tables sampled from the SVG paths during layout.
  function namePoint(i, s) {
    const lut = L.nameLuts[i];
    const f = clamp(s, 0, 1) * lut.n;
    const k0 = Math.floor(f);
    const k1 = Math.min(lut.n, k0 + 1);
    const u = f - k0;
    const lx = lut.xs[k0] + (lut.xs[k1] - lut.xs[k0]) * u;
    const ly = lut.ys[k0] + (lut.ys[k1] - lut.ys[k0]) * u;
    return {
      x: L.cx + (lx - 500) * L.wordScale,
      y: L.wordBaseline + ly * L.wordScale,
    };
  }

  /* ─────────────────────────────  Layout + geometry  ───────────────────────────── */

  function rebuildLayout() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const minDim = Math.min(w, h);
    const narrow = w / h < 0.8;
    const lowPower = minDim < 600;
    const dpr = Math.min(window.devicePixelRatio || 1, minDim < 600 ? 1.6 : 2);

    const cx = w * 0.5;
    const heartCY = h * (narrow ? 0.372 : 0.385);
    const k = Math.min((w * 0.78) / 32, (h * 0.47) / 28.9);
    const notch = { x: cx, y: heartCY - 7.5 * k };
    const heartTop = heartCY - 14.45 * k;
    const heartBottom = heartCY + 14.5 * k;

    const R = Math.min(w * 0.24, h * 0.2, k * 14);
    const C = { x: cx, y: heartCY };

    // The name sits inside the future heart: 26k wide, about 5.9k tall, lifted a
    // little above the midpoint so the widest part of the heart frames it.
    const wordScale = k * (NAME_WORD_WIDTH / 1000);
    const wordCenterY = heartCY - NAME_CENTER_UP * k;
    const wordBaseline = wordCenterY + 95 * wordScale;

    const L_ = {
      w, h, minDim, narrow, lowPower, dpr, cx, heartCY, k, notch, heartTop, heartBottom,
      R, C,
      glowScale: clamp(minDim / 900, 0.6, 1.55),
      lineScale: clamp(minDim / 900, 0.68, 1.5),
      speedScale: clamp(minDim / 900, 0.62, 1.4),
      waveMaxSize: Math.min(w * 1.0, h * 0.82),
      finaleTop: heartBottom + (narrow ? h * 0.075 : h * 0.075),
      wordScale,
      wordBaseline,
      wordCenter: { x: cx, y: wordCenterY },
      light: { x: cx, y: heartCY },
    };
    L = L_;

    // ── Cursive KESHUU. The SVG paths in index.html are the lettering geometry.
    //    Sample each one into an arc-length table so the particles ride the very
    //    same curves that their stroke-dashoffset draws. ──
    L.nameLuts = nameDefs.map((el) => {
      const total = el.getTotalLength();
      const n = NAME_PATH_POINTS;
      const xs = new Float64Array(n + 1);
      const ys = new Float64Array(n + 1);
      for (let s = 0; s <= n; s++) {
        const p = el.getPointAtLength((total * s) / n);
        xs[s] = p.x;
        ys[s] = p.y;
      }
      return { xs, ys, n, length: total };
    });
    L.nameStart = [namePoint(0, 0), namePoint(1, 0)];
    L.nameEnd = [namePoint(0, 1), namePoint(1, 1)];
    L.bottomTip = heartPos(Math.PI, 1);

    // Place the SVG overlay: local (500, 0) sits on the word centre and baseline.
    nameSvg.style.left = `${(cx - (500 - NAME_VB.x) * wordScale).toFixed(2)}px`;
    nameSvg.style.top = `${(wordBaseline + NAME_VB.y * wordScale).toFixed(2)}px`;
    nameSvg.style.width = `${(NAME_VB.w * wordScale).toFixed(2)}px`;
    nameSvg.style.height = `${(NAME_VB.h * wordScale).toFixed(2)}px`;
    for (let i = 0; i < 2; i++) {
      const len = L.nameLuts[i].length;
      for (let k = 0; k < nameUseEls[i].length; k++) {
        nameUseEls[i][k].style.strokeDasharray = `${len} ${len}`;
      }
    }

    // Two lights begin in opposite corners.
    L.start = [
      { x: w * 0.185, y: h * 0.27 },
      { x: w * 0.815, y: h * 0.73 },
    ];

    // Entry points of the orbit, and their matching tangent directions.
    const e0 = { x: C.x + R * Math.cos(THETA_E), y: C.y + R * Math.sin(THETA_E) };
    const e1 = { x: C.x - R * Math.cos(THETA_E), y: C.y - R * Math.sin(THETA_E) };
    const tan0 = { x: Math.sin(THETA_E), y: -Math.cos(THETA_E) };
    const tan1 = { x: -Math.sin(THETA_E), y: Math.cos(THETA_E) };

    // Curved, organic independent journeys.
    const pre0 = { x: e0.x - w * 0.075, y: e0.y + h * 0.085 };
    const pre1 = { x: e1.x + w * 0.075, y: e1.y - h * 0.085 };
    const way0 = [
      L.start[0],
      { x: w * 0.285, y: h * 0.14 },
      { x: w * 0.49, y: h * 0.14 },
      { x: w * 0.7, y: h * 0.25 },
      { x: w * 0.77, y: h * 0.44 },
      { x: w * 0.67, y: h * 0.64 },
      pre0,
      e0,
    ];
    const way1 = [
      L.start[1],
      { x: w * 0.735, y: h * 0.86 },
      { x: w * 0.53, y: h * 0.86 },
      { x: w * 0.32, y: h * 0.75 },
      { x: w * 0.225, y: h * 0.56 },
      { x: w * 0.3, y: h * 0.34 },
      pre1,
      e1,
    ];
    L.paths = [new SplinePath(way0, tan0), new SplinePath(way1, tan1)];

    // Where the orbit finishes, and how far each light travels to its name start.
    const thetaEnd = THETA_E - TAU * ORBIT_TURNS;
    const cosE = Math.cos(thetaEnd);
    const sinE = Math.sin(thetaEnd);
    const modEnd = MOD_AMP * Math.cos(2 * thetaEnd + MOD_PSI);
    L.homeDelta = [];
    L.roseEnd = [];
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? 1 : -1;
      const r = R * (1 + sgn * modEnd);
      const p = { x: C.x + sgn * r * cosE, y: C.y + sgn * r * sinE };
      L.roseEnd.push(p);
      L.homeDelta.push({ x: L.nameStart[i].x - p.x, y: L.nameStart[i].y - p.y });
    }

    // Launch: from the last letter strokes to the top notch of the future heart.
    // A leaves the end of S through the gap between S and H;
    // B sweeps outward around the right of her name before turning to the notch.
    const endA = L.nameEnd[0];
    const endB = L.nameEnd[1];
    L.launchCtl = [
      [
        endA,
        { x: endA.x + 0.15 * k, y: endA.y - 2.8 * k },
        { x: notch.x + 0.8 * k, y: notch.y + 1.5 * k },
        notch,
      ],
      [
        endB,
        { x: endB.x + 3.1 * k, y: endB.y - 1.0 * k },
        { x: notch.x + 5.4 * k, y: notch.y - 0.6 * k },
        notch,
      ],
    ];

    // Canvas sizes.
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    fx.width = canvas.width;
    fx.height = canvas.height;
    const div = lowPower ? 6 : 5;
    bloom.width = Math.max(1, Math.round(canvas.width / div));
    bloom.height = Math.max(1, Math.round(canvas.height / div));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';

    root.style.setProperty('--finale-top', `${Math.round(L.finaleTop)}px`);

    buildStars();
    buildHeartCache();
  }

  function buildStars() {
    const rnd = mulberry32(20260214);
    const count = Math.round(clamp((L.w * L.h) / 7800, 68, 190));
    stars = [];
    for (let i = 0; i < count; i++) {
      const big = rnd() < 0.06;
      const warm = rnd();
      let col;
      if (warm < 0.62) col = [255, 246, 240];
      else if (warm < 0.88) col = [255, 214, 226];
      else col = [255, 178, 198];
      stars.push({
        x: rnd(),
        y: rnd(),
        r: big ? 0.85 + rnd() * 0.55 : 0.32 + Math.pow(rnd(), 2.2) * 0.72,
        alpha: big ? 0.34 + rnd() * 0.34 : 0.1 + Math.pow(rnd(), 1.6) * 0.4,
        speed: 0.35 + rnd() * 1.55,
        phase: rnd() * TAU,
        depth: 0.25 + rnd() * 0.75,
        big,
        col,
      });
    }
    stars.sort((a, b) => a.depth - b.depth);
  }

  /* ─────────────────────────────  Core shapes  ───────────────────────────── */

  // Classic parametric heart: accurate cusp, full lobes, perfectly symmetric.
  // theta = 0 is the top notch; +theta walks the right lobe, -theta the left.
  function heartPos(theta, scale) {
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const hx = 16 * s * s * s;
    const hy =
      13 * c -
      5 * Math.cos(2 * theta) -
      2 * Math.cos(3 * theta) -
      Math.cos(4 * theta);
    const x = L.cx + L.k * hx;
    const y = L.heartCY - L.k * (hy + 2.5);
    const sc = scale === undefined ? 1 : scale;
    return {
      x: L.notch.x + (x - L.notch.x) * sc,
      y: L.notch.y + (y - L.notch.y) * sc,
    };
  }

  // Writing progress: gentle start and finish, alive through the middle.
  function nameProgress(t) {
    if (t <= ORBIT_END) return 0;
    if (t >= NAME_END) return 1;
    const u = (t - ORBIT_END) / (NAME_END - ORBIT_END);
    return clamp(u - 0.055 * Math.sin(TAU * u), 0, 1);
  }

  // Heart progress: 0 at the notch, 1 when both halves meet at the bottom tip.
  function heartTraceProgress(t) {
    if (t <= LAUNCH_END) return 0;
    if (t >= HEART_END) return 1;
    const u = (t - LAUNCH_END) / (HEART_END - LAUNCH_END);
    return clamp(u - 0.05 * Math.sin(TAU * u), 0, 1);
  }

  function heartbeatAmount(t) {
    if (t <= HEART_END - 0.9) return 0;
    const env = smoothstep(HEART_END - 0.9, HEART_END - 0.1, t);
    return heartbeat(t - HEART_END + 0.6) * env;
  }

  /* ─────────────────────────────  Particle paths  ───────────────────────────── */

  function openingPos(i, t) {
    const base = L.start[i];
    const env =
      smoothstep(0.35, 1.65, Math.max(t, 0)) *
      (1 - smoothstep(OPEN_END - 1.3, OPEN_END - 0.05, t));
    const dir = i === 0 ? 1 : -1;
    const ax = L.w * 0.013;
    const ay = L.minDim * 0.021;
    const dx = ax * Math.sin(t * 0.78 + i * 2.2) * dir;
    const dy = ay * Math.sin(t * 0.93 + 0.7 + i * 1.4) * dir;
    return { x: base.x + dx * env, y: base.y + dy * env };
  }

  function orbitPos(i, t) {
    const u = clamp((t - INDIE_END) / (ORBIT_END - INDIE_END), 0, 1);
    // Starts and ends at rest; peaks at twice the average angular speed.
    const e = u - Math.sin(TAU * u) / TAU;
    const theta = THETA_E - TAU * ORBIT_TURNS * e;
    const g = smoothstep(0.16, 0.66, u);
    const mod = MOD_AMP * g * Math.cos(2 * theta + MOD_PSI);
    const sgn = i === 0 ? 1 : -1;
    const r = L.R * (1 + sgn * mod);
    let x = L.C.x + sgn * r * Math.cos(theta);
    let y = L.C.y + sgn * r * Math.sin(theta);

    // Last stretch: draw smoothly toward the starting point of each name string.
    const w = smoothstep(ORBIT_END - 1.55, ORBIT_END, t);
    if (w > 0) {
      x += L.homeDelta[i].x * w;
      y += L.homeDelta[i].y * w;
      const arc = Math.sin(Math.PI * w);
      x += sgn * L.k * 0.85 * arc;
      y -= L.k * 0.65 * arc;
    }
    return { x, y };
  }

  function particlePos(i, t) {
    if (t <= OPEN_END) return openingPos(i, t);

    if (t <= INDIE_END) {
      const u = (t - OPEN_END) / (INDIE_END - OPEN_END);
      const e = smoother01(u);
      return L.paths[i].at(e * L.paths[i].length);
    }

    if (t <= ORBIT_END) return orbitPos(i, t);

    // Phase 1 — the two SVG strokes write KESHUU, and the lights ride their heads.
    if (t <= NAME_END) return namePoint(i, nameProgress(t));

    // Brief pause on the finished lettering.
    if (t <= PAUSE_END) return L.nameEnd[i];

    // Strings leave the lettering and curve toward the top notch.
    if (t <= LAUNCH_END) {
      const u = (t - PAUSE_END) / (LAUNCH_END - PAUSE_END);
      return cubicAt(L.launchCtl[i], easeInOutCubic(u));
    }

    // Phase 2 — first light closes the left half, second light the right half.
    if (t <= HEART_END) {
      const s = heartTraceProgress(t);
      return i === 0 ? heartPos(-Math.PI * s, 1) : heartPos(Math.PI * s, 1);
    }

    // Phase 3 — both lights rest together at the bottom tip of the heart.
    return L.bottomTip;
  }

  function particleOpacity(i, t) {
    if (t < OPEN_END) {
      const begin = 0.62 + i * 0.18;
      return smoothstep(begin, begin + 1.15, t);
    }
    return 1;
  }

  function trailWindow(t) {
    if (t <= OPEN_END) return 0.95;
    if (t <= INDIE_END) return lerp(0.95, 1.95, smoothstep(OPEN_END, INDIE_END, t));
    if (t <= ORBIT_END) return lerp(1.95, 2.5, smoothstep(INDIE_END, INDIE_END + 1.6, t));

    if (t <= NAME_END) {
      return lerp(2.5, 0.95, smoothstep(ORBIT_END, ORBIT_END + 0.6, t));
    }
    if (t <= PAUSE_END) return lerp(0.95, 0.55, smoothstep(NAME_END, NAME_END + 0.5, t));
    if (t <= LAUNCH_END) return lerp(0.55, 1.25, smoothstep(PAUSE_END, PAUSE_END + 0.4, t));
    if (t <= HEART_END) {
      const first = lerp(1.25, 0.9, smoothstep(LAUNCH_END, LAUNCH_END + 0.6, t));
      return lerp(first, 0.45, smoothstep(HEART_END - 0.7, HEART_END, t));
    }
    // After the heart closes, the short tails dissolve into the bottom tip.
    return lerp(0.45, 0, smoothstep(HEART_END, HEART_END + 0.35, t));
  }

  function trailAlpha(t) {
    if (t < OPEN_END) return lerp(0.45, 1, smoothstep(OPEN_END - 1.6, OPEN_END, t));
    if (t <= ORBIT_END) return 1;
    if (t <= NAME_END) return lerp(1, 0.75, smoothstep(ORBIT_END, ORBIT_END + 0.5, t));
    if (t <= PAUSE_END) return lerp(0.75, 0.35, smoothstep(NAME_END, NAME_END + 0.5, t));
    if (t <= LAUNCH_END) return lerp(0.35, 1, smoothstep(PAUSE_END, PAUSE_END + 0.3, t));
    if (t <= HEART_END) {
      return lerp(1, 0.6, smoothstep(LAUNCH_END, LAUNCH_END + 0.5, t));
    }
    if (t <= HEART_END + 0.35) return 0.6 * (1 - smoothstep(HEART_END, HEART_END + 0.35, t));
    return 0;
  }

  /* ─────────────────────────────  Drawing helpers  ───────────────────────────── */

  function strokeLayersOn(c, points, layers) {
    if (!points || points.length < 2) return;
    for (let j = 0; j < layers.length; j++) {
      const lay = layers[j];
      if (!(lay.alpha > 0.001)) continue;
      c.globalAlpha = lay.alpha > 1 ? 1 : lay.alpha;
      c.lineWidth = Math.max(0.1, lay.width);
      c.strokeStyle = lay.color;
      c.beginPath();
      c.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function strokeLayers(points, layers) {
    strokeLayersOn(fctx, points, layers);
  }

  function buildHeartCache() {
    heartCacheBuilds++;
    // Cache the finished heart so the long finale hold stays light on the
    // compositor. A single clean contour keeps the whole name inside it
    // without any inner line crossing the lettering.
    const pad = 50 * L.lineScale + 30;
    const originX = L.cx - 16 * L.k - pad;
    const originY = L.heartTop - pad;
    const cacheW = 32 * L.k + pad * 2;
    const cacheH = (L.heartBottom - L.heartTop) + pad * 2 + L.k * 0.6;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(cacheW * L.dpr));
    c.height = Math.max(1, Math.round(cacheH * L.dpr));
    const hc = c.getContext('2d');
    hc.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    hc.clearRect(0, 0, cacheW, cacheH);
    hc.globalCompositeOperation = 'lighter';
    hc.lineCap = 'round';
    hc.lineJoin = 'round';
    hc.translate(-originX, -originY);

    const ls = L.lineScale;
    const n = 200;
    const pts = new Array(n + 1);
    for (let k = 0; k <= n; k++) pts[k] = heartPos(TAU * (k / n), 1);
    strokeLayersOn(hc, pts, [
      { width: 30 * ls, color: 'rgb(255,12,70)', alpha: 0.085 },
      { width: 8.6 * ls, color: 'rgb(255,35,102)', alpha: 0.5 },
      { width: 3.0 * ls, color: 'rgb(255,120,165)', alpha: 0.62 },
      { width: 1.75 * ls, color: 'rgb(255,232,242)', alpha: 0.96 },
      { width: 0.8 * ls, color: 'rgb(255,255,255)', alpha: 0.75 },
    ]);

    L.heartCache = c;
    L.heartCacheInfo = { originX, originY, cacheW, cacheH };
  }

  function drawStars(clock) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const w = L.w, h = L.h;
    for (let i = 0; i < stars.length; i++) {
      const st = stars[i];
      const x = st.x * w - pointer.x * st.depth * 8;
      const y = st.y * h - pointer.y * st.depth * 6;
      if (x < -12 || x > w + 12 || y < -12 || y > h + 12) continue;
      const tw = 0.55 + 0.45 * Math.sin(clock * st.speed + st.phase);
      if (st.big) {
        const size = (14 + st.r * 12) * (0.9 + 0.16 * tw);
        ctx.globalAlpha = clamp(st.alpha * (0.55 + 0.45 * tw), 0, 1);
        ctx.drawImage(SPR.starGlow, x - size * 0.5, y - size * 0.5, size, size);
      } else {
        const a = st.alpha * (0.55 + 0.45 * tw);
        ctx.fillStyle = `rgba(${st.col[0]},${st.col[1]},${st.col[2]},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, st.r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  const TRAIL_LAYERS = [
    [
      { w: 44, color: 'rgb(255,8,55)', a: 0.045, pow: 2.4, minW: 0.3, taper: 0.5 },
      { w: 26, color: 'rgb(255,12,78)', a: 0.11, pow: 2.2, minW: 0.22, taper: 0.55 },
      { w: 6.2, color: 'rgb(255,50,118)', a: 0.44, pow: 1.85, minW: 0.25, taper: 0.65 },
      { w: 1.8, color: 'rgb(255,205,228)', a: 0.9, pow: 1.45, minW: 0.3, taper: 0.7 },
    ],
    [
      { w: 44, color: 'rgb(255,12,48)', a: 0.042, pow: 2.4, minW: 0.3, taper: 0.5 },
      { w: 26, color: 'rgb(255,18,58)', a: 0.105, pow: 2.2, minW: 0.22, taper: 0.55 },
      { w: 6.2, color: 'rgb(255,58,92)', a: 0.41, pow: 1.85, minW: 0.25, taper: 0.65 },
      { w: 1.8, color: 'rgb(255,214,214)', a: 0.86, pow: 1.45, minW: 0.3, taper: 0.7 },
    ],
  ];

  function drawCometTrail(i, t) {
    if (t >= HEART_END + 0.35) return;
    const alphaMul = trailAlpha(t);
    const win = trailWindow(t);
    if (alphaMul <= 0.01 || win <= 0.02) return;

    const N = L.lowPower ? 44 : 64;
    const dt = win / N;
    const xs = new Array(N + 1);
    const ys = new Array(N + 1);
    const valid = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const age = k * dt;
      if (age > t) {
        valid[k] = false;
      } else {
        const p = particlePos(i, t - age);
        xs[k] = p.x;
        ys[k] = p.y;
        valid[k] = true;
      }
    }

    const ls = L.lineScale;
    const layers = TRAIL_LAYERS[i];
    const chunks = L.lowPower ? 9 : 14;
    // Butt caps keep adjoining semi-transparent chunks from stacking into beads.
    fctx.lineCap = 'butt';
    for (let j = 0; j < layers.length; j++) {
      const lay = layers[j];
      fctx.strokeStyle = lay.color;
      for (let c = 0; c < chunks; c++) {
        const k0 = Math.floor((c * N) / chunks);
        const k1 = Math.floor(((c + 1) * N) / chunks);
        if (k1 <= k0) continue;
        let ok = true;
        for (let k = k0; k <= k1; k++) {
          if (!valid[k]) { ok = false; break; }
        }
        if (!ok) continue;
        const u = (k0 + k1) / (2 * N);
        const rem = 1 - u;
        const a = lay.a * alphaMul * Math.pow(rem, lay.pow);
        if (a <= 0.0025) continue;
        fctx.globalAlpha = a > 1 ? 1 : a;
        fctx.lineWidth = Math.max(0.25, lay.w * ls * (lay.minW + (1 - lay.minW) * Math.pow(rem, lay.taper)));
        fctx.beginPath();
        fctx.moveTo(xs[k0], ys[k0]);
        for (let k = k0 + 1; k <= k1; k++) fctx.lineTo(xs[k], ys[k]);
        fctx.stroke();
      }
    }
    fctx.globalAlpha = 1;
    fctx.lineCap = 'round';
  }

  function drawHaze(t) {
    const base = L.minDim;
    const app = 0.55 + 0.45 * smoothstep(0, 2.5, t);
    const a = 0.45 + 0.1 * Math.sin(t * 0.21);
    const b = 0.4 + 0.1 * Math.cos(t * 0.18);
    drawSprite(
      fctx, SPR.hazeRuby,
      L.w * 0.17 + Math.sin(t * 0.07) * L.w * 0.035,
      L.h * 0.23 + Math.cos(t * 0.09) * L.h * 0.03,
      base * 1.35, clamp(a * app, 0, 1)
    );
    drawSprite(
      fctx, SPR.hazePink,
      L.w * 0.83 + Math.cos(t * 0.08) * L.w * 0.035,
      L.h * 0.77 + Math.sin(t * 0.07) * L.h * 0.03,
      base * 1.45, clamp(b * app, 0, 1)
    );
  }

  function drawWaves(t) {
    const dur = 2.9;
    for (let i = 0; i < WAVES.length; i++) {
      const wt = WAVES[i];
      const age = t - wt;
      if (age <= 0 || age >= dur) continue;
      const u = age / dur;
      const e = 1 - Math.pow(1 - u, 2.3);
      const size = L.waveMaxSize * (0.08 + 0.92 * e);
      const strength = wt > HEART_END + 1 ? 0.75 : 1;
      const alpha = 0.5 * strength * Math.pow(1 - u, 2.1);
      drawSprite(fctx, SPR.ring, L.light.x, L.light.y, size, alpha);
    }
  }

  function drawString(t) {
    const a = smoothstep(7.0, 9.0, t) * (1 - smoothstep(ORBIT_END - 2.3, ORBIT_END - 0.9, t));
    if (a <= 0.002) return;
    const p1 = particlePos(0, t);
    const p2 = particlePos(1, t);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bow = len * (0.06 + 0.035 * Math.sin(t * 0.9));
    const ctl = [
      p1,
      { x: p1.x + dx * 0.33 + nx * bow, y: p1.y + dy * 0.33 + ny * bow },
      { x: p1.x + dx * 0.67 + nx * bow, y: p1.y + dy * 0.67 + ny * bow },
      p2,
    ];
    const N = 34;
    const pts = new Array(N + 1);
    for (let i = 0; i <= N; i++) pts[i] = cubicAt(ctl, i / N);
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.4);
    strokeLayers(pts, [
      { width: 5.5 * L.lineScale, color: 'rgb(255,25,85)', alpha: 0.065 * a },
      { width: 1.05 * L.lineScale, color: 'rgb(255,150,190)', alpha: 0.32 * a * pulse },
    ]);
  }

  /* ─────────────────────────────  Name: KESHUU  ───────────────────────────── */

  // The visible lettering is SVG. Each frame moves stroke-dashoffset along both
  // strings so the glowing strokes draw the letters, then breathe and brighten.
  function updateNameSvg(t, hb) {
    const prog = nameProgress(t);
    const on = prog > 0.0002;
    const vis = on ? 'visible' : 'hidden';
    if (nameSvg.style.visibility !== vis) nameSvg.style.visibility = vis;
    if (!on) return;

    const bright = smoothstep(HEART_END, HEART_END + 0.7, t);
    let level = 1 + 0.35 * bright + 0.08 * hb + 0.03 * Math.sin(t * 1.7);
    if (t > NAME_END && t < PAUSE_END) {
      level += 0.045 * Math.sin((t - NAME_END) * 3.2);
    }

    for (let k = 0; k < nameGlowEls.length; k++) {
      const el = nameGlowEls[k];
      el.style.opacity = (Number(el.dataset.alpha) * level).toFixed(3);
    }

    for (let i = 0; i < 2; i++) {
      const len = L.nameLuts[i].length;
      const off = (len * (1 - prog)).toFixed(2);
      const uses = nameUseEls[i];
      for (let k = 0; k < uses.length; k++) {
        uses[k].style.strokeDashoffset = off;
      }
    }
  }

  /* ─────────────────────────────  Heart  ───────────────────────────── */

  function drawCachedHeart(t, hb) {
    if (!L.heartCache || !L.heartCacheInfo) return;
    const info = L.heartCacheInfo;
    const level = 1.05 + 0.34 * hb;
    const pulseScale = 1 + 0.011 * hb + 0.003 * Math.sin(t * 0.8);
    fctx.save();
    fctx.translate(L.cx, L.heartCY);
    fctx.scale(pulseScale, pulseScale);
    fctx.translate(-L.cx, -L.heartCY);
    fctx.globalAlpha = 1;
    fctx.drawImage(L.heartCache, info.originX, info.originY, info.cacheW, info.cacheH);
    const extra = clamp(level - 1, 0, 0.45);
    if (extra > 0.01) {
      fctx.globalAlpha = extra;
      fctx.drawImage(L.heartCache, info.originX, info.originY, info.cacheW, info.cacheH);
    }
    fctx.restore();
    fctx.globalAlpha = 1;
  }

  // Build the heart contour as one continuous path:
  // left tip → up the left lobe → notch → down the right lobe → right tip.
  function heartContour(progress, scale, steps) {
    const n = Math.max(4, steps);
    const pts = [];
    for (let k = 0; k <= n; k++) {
      pts.push(heartPos(-Math.PI * progress * (1 - k / n), scale));
    }
    for (let k = 1; k <= n; k++) {
      pts.push(heartPos(Math.PI * progress * (k / n), scale));
    }
    return pts;
  }

  function drawHeart(t, hb) {
    if (t > HEART_END + 0.5) {
      drawCachedHeart(t, hb);
      return;
    }
    const prog = heartTraceProgress(t);
    if (prog <= 0.0002) return;

    const tracing = t < HEART_END;
    let level;
    if (tracing) {
      const u = (t - LAUNCH_END) / (HEART_END - LAUNCH_END);
      level = 1 + 0.03 * Math.sin(u * Math.PI * 8) + 0.1 * hb + 0.08 * smoothstep(0.92, 1, u);
    } else {
      level = 1.05 + 0.34 * hb;
    }
    if (t > HEART_END - 0.25) {
      level += 0.25 * Math.exp(-Math.pow((t - (HEART_END + 0.08)) / 0.36, 2));
    }
    const drawIn = smoothstep(0, 0.018, prog);
    const pulseScale = 1 + (tracing ? 0.003 : 0.011) * hb + 0.003 * Math.sin(t * 0.8);
    const ls = L.lineScale;

    fctx.save();
    fctx.translate(L.cx, L.heartCY);
    fctx.scale(pulseScale, pulseScale);
    fctx.translate(-L.cx, -L.heartCY);

    // Main heart: left half drawn by light A, right half by light B.
    const n = Math.max(4, Math.ceil(prog * 104));
    const pts = heartContour(prog, 1, n);
    strokeLayers(pts, [
      { width: 30 * ls, color: 'rgb(255,12,70)', alpha: 0.085 * level * drawIn },
      { width: 8.6 * ls, color: 'rgb(255,35,102)', alpha: 0.5 * level * drawIn },
      { width: 3.0 * ls, color: 'rgb(255,120,165)', alpha: 0.62 * level * drawIn },
      { width: 1.75 * ls, color: 'rgb(255,232,242)', alpha: 0.96 * drawIn },
      { width: 0.8 * ls, color: 'rgb(255,255,255)', alpha: 0.75 * drawIn },
    ]);

    fctx.restore();
  }

  // A soft pink-red pulse runs once around the whole heart after it closes.
  function drawHeartPulse(t) {
    const age = t - HEART_END;
    if (age <= 0 || age >= PULSE_DUR) return;
    const p = age / PULSE_DUR;
    const env = Math.sin(Math.PI * p);
    if (env <= 0.002) return;

    const span = 0.17;
    const N = 46;
    const pts = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      let u = p - span + (span * k) / N;
      if (u < 0) u += 1;
      if (u >= 1) u -= 1;
      pts[k] = heartPos(-Math.PI + TAU * u, 1);
    }
    const ls = L.lineScale;
    strokeLayers(pts, [
      { width: 24 * ls, color: 'rgb(255,70,135)', alpha: 0.09 * env },
      { width: 7.5 * ls, color: 'rgb(255,130,180)', alpha: 0.36 * env },
      { width: 2.3 * ls, color: 'rgb(255,242,249)', alpha: 0.9 * env },
    ]);
    const head = heartPos(-Math.PI + TAU * p, 1);
    drawSprite(fctx, SPR.core, head.x, head.y, 46 * L.glowScale, 0.85 * env);
  }

  // Soft pink bloom behind the name so the letters sit in light, not on black.
  function drawHeartAura(t, hb) {
    const start = NAME_END - 1.1;
    const visible = smoothstep(start, NAME_END + 0.7, t);
    if (visible <= 0.002) return;
    const bright = smoothstep(HEART_END, HEART_END + 0.7, t);
    const a = (0.22 + 0.1 * bright) * visible * (1 + 0.18 * hb);
    drawSprite(fctx, SPR.centralWide, L.wordCenter.x, L.wordCenter.y, L.minDim * 0.68, clamp(a, 0, 1));
  }

  /* ─────────────────────────────  Particles, sparks, ripples  ───────────────────────────── */

  function drawParticle(i, t, hb) {
    const op = particleOpacity(i, t);
    if (op <= 0.002) return;
    const pos = particlePos(i, t);

    let appear = 1;
    if (t < OPEN_END) appear = lerp(0.55, 1, smoothstep(0.6, 2.2, t));
    let lift = 1;
    if (t > ORBIT_END && t <= NAME_END) lift += 0.05;
    if (t > LAUNCH_END && t < HEART_END) lift += 0.06;
    if (t >= HEART_END) lift += 0.1;
    const shimmer = 1 + 0.07 * Math.sin(t * 5.1 + i * 2.3) + 0.03 * Math.sin(t * 8.7 + i * 1.7) + 0.06 * hb;
    const sc = shimmer * appear * lift;
    const gs = L.glowScale;

    drawSprite(fctx, i === 0 ? SPR.wideA : SPR.wideB, pos.x, pos.y, 210 * gs * sc, clamp(0.95 * op, 0, 1));
    drawSprite(fctx, SPR.mid, pos.x, pos.y, 86 * gs * sc, clamp(0.97 * op, 0, 1));
    drawSprite(fctx, SPR.core, pos.x, pos.y, 36 * gs * sc, op);
    drawSprite(fctx, SPR.pin, pos.x, pos.y, 11 * gs * sc, clamp(0.9 * op, 0, 1));
  }

  function drawRipples(t) {
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const age = t - rp.born;
      if (age < 0 || age >= rp.life) continue;
      const u = age / rp.life;
      const e = 1 - Math.pow(1 - u, 2.2);
      const size = lerp(rp.size0, rp.size1, e);
      drawSprite(fctx, SPR.ring, rp.x, rp.y, size, 0.44 * Math.pow(1 - u, 2));
    }
  }

  function drawSparks(t) {
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      const age = t - s.born;
      if (age < 0 || age >= s.life) continue;
      const u = age / s.life;
      const drag = (1 - Math.exp(-1.15 * age)) / 1.15;
      const x = s.x0 + s.vx * drag;
      const y = s.y0 + s.vy * drag + s.driftY * age;
      const size = s.size * (1 - 0.35 * u) * (0.86 + 0.14 * Math.sin(s.ph + age * 13));
      const a = s.alpha * Math.pow(1 - u, 1.75) * (0.72 + 0.28 * Math.sin(s.ph * 1.7 + age * 9.5));
      if (a <= 0.002) continue;
      drawSprite(fctx, SPR[s.sprite], x, y, size, a);
    }
  }

  function trimSparks() {
    const max = L.lowPower ? 115 : 230;
    if (sparks.length > max) sparks.splice(0, sparks.length - max);
  }

  function pickSparkSprite() {
    const r = Math.random();
    if (r < 0.56) return 'sparkPink';
    if (r < 0.85) return 'sparkRuby';
    return 'sparkWhite';
  }

  function emissionProfile(t) {
    if (t < OPEN_END) return { rate: 9, kind: 'open' };
    if (t < INDIE_END) return { rate: 35, kind: 'move' };
    if (t < ORBIT_END) {
      const u = (t - INDIE_END) / (ORBIT_END - INDIE_END);
      return { rate: lerp(35, 42, smoothstep(0, 0.3, u)), kind: 'move' };
    }
    if (t < NAME_END) return { rate: 27, kind: 'name' };
    if (t < PAUSE_END) return { rate: 11, kind: 'pause' };
    if (t < LAUNCH_END) return { rate: 25, kind: 'launch' };
    if (t < HEART_END) return { rate: 21, kind: 'heart' };
    return { rate: 0, kind: 'none' };
  }

  function spawnMotionSpark(i, pos, t, kind) {
    const ss = L.speedScale;
    const ls = L.lineScale;
    const prev = particlePos(i, Math.max(0, t - 0.032));
    const mvx = clamp((pos.x - prev.x) / 0.032, -900, 900);
    const mvy = clamp((pos.y - prev.y) / 0.032, -900, 900);
    const ang = Math.random() * TAU;
    const scatter = (10 + Math.random() * 38) * ss;
    let back = 0.09;
    if (kind === 'name') back = 0.045;
    else if (kind === 'pause') back = 0.05;
    else if (kind === 'launch') back = 0.075;
    else if (kind === 'heart') back = 0.035;

    sparks.push({
      x0: pos.x + (Math.random() - 0.5) * 7 * ls,
      y0: pos.y + (Math.random() - 0.5) * 7 * ls,
      vx: -mvx * (back + Math.random() * 0.1) + Math.cos(ang) * scatter,
      vy: -mvy * (back + Math.random() * 0.1) + Math.sin(ang) * scatter,
      driftY: -(4 + Math.random() * 10) * ss,
      born: t,
      life: (0.7 + Math.random() * 1.25) * (kind === 'open' ? 0.8 : 1),
      size: (6.5 + Math.random() * 8.5) * L.glowScale,
      alpha: 0.62 + Math.random() * 0.32,
      sprite: pickSparkSprite(),
      ph: Math.random() * TAU,
    });
  }

  function spawnNameEmber(t) {
    const ss = L.speedScale;
    const ls = L.lineScale;
    const useB = Math.random() < 0.54;
    const p = namePoint(useB ? 1 : 0, Math.random());
    sparks.push({
      x0: p.x + (Math.random() - 0.5) * 8 * ls,
      y0: p.y + (Math.random() - 0.5) * 8 * ls,
      vx: (Math.random() - 0.5) * 12 * ss,
      vy: -(4 + Math.random() * 12) * ss,
      driftY: -(4 + Math.random() * 6) * ss,
      born: t,
      life: 1.8 + Math.random() * 2.0,
      size: (4.5 + Math.random() * 6.5) * L.glowScale,
      alpha: 0.28 + Math.random() * 0.28,
      sprite: pickSparkSprite(),
      ph: Math.random() * TAU,
    });
  }

  function spawnHeartEmber(t) {
    const ss = L.speedScale;
    const ls = L.lineScale;
    const th = Math.random() * TAU;
    const p = heartPos(th, 1);
    sparks.push({
      x0: p.x + (Math.random() - 0.5) * 6 * ls,
      y0: p.y + (Math.random() - 0.5) * 6 * ls,
      vx: (Math.random() - 0.5) * 18 * ss,
      vy: -(6 + Math.random() * 18) * ss,
      driftY: -(5 + Math.random() * 7) * ss,
      born: t,
      life: 2.2 + Math.random() * 2.2,
      size: (5 + Math.random() * 7.5) * L.glowScale,
      alpha: 0.36 + Math.random() * 0.34,
      sprite: pickSparkSprite(),
      ph: Math.random() * TAU,
    });
  }

  function spawnDustAt(x, y, t) {
    const ss = L.speedScale;
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * TAU + Math.random() * 0.4;
      const sp = (18 + Math.random() * 66) * ss;
      sparks.push({
        x0: x,
        y0: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 6 * ss,
        driftY: -(6 + Math.random() * 6) * ss,
        born: t,
        life: 0.9 + Math.random() * 1.1,
        size: (5 + Math.random() * 8) * L.glowScale,
        alpha: 0.55 + Math.random() * 0.3,
        sprite: pickSparkSprite(),
        ph: Math.random() * TAU,
      });
    }
    trimSparks();
  }

  function updateSparks(t, dt) {
    // Remove finished sparks and ripples.
    if (sparks.length) {
      let w = 0;
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        const age = t - s.born;
        if (age >= 0 && age < s.life) sparks[w++] = s;
      }
      sparks.length = w;
    }
    if (ripples.length) {
      let w = 0;
      for (let i = 0; i < ripples.length; i++) {
        const r = ripples[i];
        const age = t - r.born;
        if (age >= 0 && age < r.life) ripples[w++] = r;
      }
      ripples.length = w;
    }

    const cap = L.lowPower ? 0.55 : 1;

    // Sparks shed by the moving lights themselves.
    const prof = emissionProfile(t);
    if (prof.rate > 0) {
      for (let i = 0; i < 2; i++) {
        const op = particleOpacity(i, t);
        if (op <= 0.15) {
          spawnAcc[i] = 0;
          continue;
        }
        spawnAcc[i] += dt * prof.rate * cap * (0.75 + 0.25 * op);
        let guard = 0;
        while (spawnAcc[i] >= 1 && guard++ < 3) {
          spawnAcc[i] -= 1;
          const pos = particlePos(i, t);
          spawnMotionSpark(i, pos, t, prof.kind);
        }
      }
    } else {
      spawnAcc[0] = 0;
      spawnAcc[1] = 0;
    }

    // Tiny sparkles around the written name.
    if (t > NAME_END - 0.35 && t < FADE_AT + 0.25) {
      nameAcc += dt * (L.lowPower ? 3.6 : 6.5);
      let guard = 0;
      while (nameAcc >= 1 && guard++ < 3) {
        nameAcc -= 1;
        spawnNameEmber(t);
      }
    } else {
      nameAcc = 0;
    }

    // Slow embers lifting off the finished heart.
    if (t > HEART_END - 0.45 && t < FADE_AT + 0.25) {
      heartAcc += dt * (L.lowPower ? 6 : 10);
      let guard = 0;
      while (heartAcc >= 1 && guard++ < 3) {
        heartAcc -= 1;
        spawnHeartEmber(t);
      }
    } else {
      heartAcc = 0;
    }

    trimSparks();
  }

  /* ─────────────────────────────  Frame composition  ───────────────────────────── */

  function drawIdle(clock) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    drawStars(clock);
  }

  function drawScene(t, clock) {
    const w = L.w, h = L.h, dpr = L.dpr;
    // After the sequence hands over, fade the whole stage out so only the
    // big lyrics stay on screen. Part 1 is untouched.
    if (t > LOOP_AT) sceneAlpha = Math.min(sceneAlpha, Math.max(0, 1 - (t - LOOP_AT) / 1.5));

    // 1. Black + tiny stars.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStars(clock);

    // 2. All light effects go to a separate transparent buffer.
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.globalCompositeOperation = 'source-over';
    fctx.globalAlpha = 1;
    fctx.clearRect(0, 0, fx.width, fx.height);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.globalCompositeOperation = 'lighter';
    fctx.lineCap = 'round';
    fctx.lineJoin = 'round';

    const hb = heartbeatAmount(t);

    drawHaze(t);
    drawWaves(t);
    drawString(t);
    drawCometTrail(0, t);
    drawCometTrail(1, t);
    drawHeart(t, hb);
    drawHeartPulse(t);
    drawHeartAura(t, hb);
    updateNameSvg(t, hb);
    drawRipples(t);
    drawSparks(t);
    drawParticle(0, t, hb);
    drawParticle(1, t, hb);

    fctx.globalAlpha = 1;
    fctx.globalCompositeOperation = 'source-over';

    // 3. Low-res blurred copy = real bloom, layered softly over the sharp buffer.
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.globalCompositeOperation = 'source-over';
    bctx.globalAlpha = 1;
    bctx.clearRect(0, 0, bloom.width, bloom.height);
    const canFilter = typeof bctx.filter === 'string';
    if (canFilter) bctx.filter = L.lowPower ? 'blur(2px)' : 'blur(2.4px)';
    bctx.drawImage(fx, 0, 0, bloom.width, bloom.height);
    if (canFilter) bctx.filter = 'none';

    const ox = pointer.x * 3.2;
    const oy = pointer.y * 2.4;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = sceneAlpha;
    ctx.drawImage(fx, ox, oy, w, h);
    ctx.globalAlpha = 0.7 * sceneAlpha;
    ctx.drawImage(bloom, ox, oy, w, h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ─────────────────────────────  Timeline / UI  ───────────────────────────── */

  function updateUI(t) {
    if (!cycleFlags.titleOut && t >= TITLE_OUT_AT) {
      cycleFlags.titleOut = true;
      opening.classList.add('out');
    }
    if (!cycleFlags.line1 && t >= LINE1_AT) {
      cycleFlags.line1 = true;
      finaleMain.classList.add('show');
    }
    if (!cycleFlags.line2 && t >= LINE2_AT) {
      cycleFlags.line2 = true;
      finaleSub.classList.add('show');
    }
    if (!cycleFlags.fade && t >= FADE_AT) {
      cycleFlags.fade = true;
      if (!replayLock && !firstPass) {
        veil.style.transitionDuration = '1.2s';
        veil.classList.add('is-on');
      }
    }
    const ready = t >= LINE1_AT + 0.6 && t < FADE_AT;
    if (ready !== experience.classList.contains('replay-ready')) {
      experience.classList.toggle('replay-ready', ready);
    }
  }

  function beginCycle(now) {
    startTime = now;
    lastNow = now;
    cycleFlags = { titleOut: false, line1: false, line2: false, fade: false };
    sparks.length = 0;
    ripples.length = 0;
    spawnAcc = [0, 0];
    nameAcc = 0;
    heartAcc = 0;

    opening.classList.remove('show', 'out');
    finaleMain.classList.remove('show');
    finaleSub.classList.remove('show');
    experience.classList.remove('replay-ready');
    // Force a style flush so every CSS animation restarts cleanly.
    void opening.offsetWidth;
    opening.classList.add('show');

    veil.style.transitionDuration = '1.25s';
    veil.classList.remove('is-on');
    updateUI(0);
  }

  function softReplay() {
    if (!started || replayLock) return;
    const t = (performance.now() - startTime) / 1000;
    if (t >= FADE_AT) return;
    replayLock = true;
    veil.style.transitionDuration = '0.5s';
    veil.classList.add('is-on');
    setTimeout(() => {
      beginCycle(performance.now());
      replayLock = false;
    }, 560);
  }

  function currentTime() {
    return Math.max(0, (performance.now() - startTime) / 1000);
  }

  function emitDustOnTap(x, y, t) {
    ripples.push({ x, y, born: t, life: 1.25, size0: 26, size1: 250 });
    spawnDustAt(x, y, t);
  }

  function onPointerDown(e) {
    if (!started || replayLock) return;
    const t = currentTime();
    if (t >= FADE_AT) return;
    if (t >= LINE1_AT + 0.6) {
      softReplay();
      return;
    }
    const x = e.clientX === undefined ? L.cx : e.clientX;
    const y = e.clientY === undefined ? L.h * 0.5 : e.clientY;
    emitDustOnTap(x, y, t);
  }

  function onKeyDown(e) {
    if (!started || e.repeat) return;
    const key = e.key;
    if (key === 'r' || key === 'R' || key === 'Enter' || key === ' ') {
      const t = currentTime();
      if (t < 0.8 || t >= FADE_AT) return;
      if (key === ' ' || key === 'Enter') e.preventDefault();
      softReplay();
    }
  }

  /* ─────────────────────────────  Resize  ───────────────────────────── */

  let resizeTimer = 0;

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (window.innerWidth < 2 || window.innerHeight < 2) return;
      rebuildLayout();
      sparks.length = 0;
      ripples.length = 0;
      spawnAcc = [0, 0];
      nameAcc = 0;
      heartAcc = 0;
    }, 110);
  }

  /* ─────────────────────────────  Main loop  ───────────────────────────── */

  function frame(now) {
    requestAnimationFrame(frame);

    if (!started) {
      drawIdle(now / 1000);
      return;
    }

    let dt = (now - lastNow) / 1000;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.05) dt = 0.05;
    lastNow = now;

    let t = (now - startTime) / 1000;
    if (t < 0) t = 0;
    // The sequence loops only for the first 51.4 s. After that it stays put.
    if (firstPass && t >= LOOP_AT) firstPassEnd();

    const pk = 1 - Math.exp(-dt * 2.6);
    pointer.x += (pointer.tx - pointer.x) * pk;
    pointer.y += (pointer.ty - pointer.y) * pk;
    root.style.setProperty('--px', pointer.x.toFixed(4));
    root.style.setProperty('--py', pointer.y.toFixed(4));

    updateUI(t);
    updateSparks(t, dt);
    drawScene(t, now / 1000);
  }

  /* ─────────────────────────────  Boot  ───────────────────────────── */

  function start() {
    if (started) return;
    started = true;
    beginCycle(performance.now());
  }

  function boot() {
    rebuildLayout();
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      pointer.tx = clamp((e.clientX / L.w) * 2 - 1, -1, 1);
      pointer.ty = clamp((e.clientY / L.h) * 2 - 1, -1, 1);
    }, { passive: true });

    window.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
    window.addEventListener('blur', () => { pointer.tx = 0; pointer.ty = 0; });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    requestAnimationFrame(frame);

    let booted = false;
    const startOnce = () => {
      if (booted) return;
      booted = true;
      start();
    };
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(startOnce).catch(startOnce);
      setTimeout(startOnce, 1300);
    } else {
      requestAnimationFrame(startOnce);
    }
  }

  /* Small hooks used to synchronise captures and to test individual phases. */
  /* ─────────────────────────  The song and the lyrics  ─────────────────────────
     Word timings come from the SRT file, line by line. Inside each line the
     words are spread evenly from the line start to the line end, so each word
     lights up as the line is sung. The visual loop stays on its own clock;
     the lyrics follow the audio clock. */

  const LYRICS_LINES = [
    [0, 6.160, [4.584, 6.160]],
    [1, 10.240, [6.160, 10.240]],
    [2, 14.719, [10.240, 14.719]],
    [3, 19.039, [14.719, 19.039]],
    [4, 23.039, [19.039, 23.039]],
    [5, 24.800, [23.039, 24.800]],
    [6, 28.165, [24.800, 28.165]],
    [7, 28.240, [28.165, 28.240]],
    [8, 34.160, [28.240, 34.160]],
    [9, 37.680, [34.160, 37.680]],
    [10, 41.320, [37.680, 41.320]],
    [11, 51.760, [49.780, 51.760]],
    [12, 55.440, [51.760, 55.440]],
    [13, 57.840, [55.440, 57.840]],
    [14, 61.440, [57.840, 61.440]],
    [15, 65.280, [61.440, 65.280]],
    [16, 68.799, [65.280, 68.799]],
    [17, 72.240, [68.799, 72.240]],
    [18, 76.635, [72.240, 76.635]],
    [19, 79.280, [76.635, 79.280]],
    [20, 83.759, [79.280, 83.759]],
    [21, 88.240, [83.759, 88.240]],
    [22, 91.060, [88.240, 91.060]],
    [23, 92.159, [91.060, 92.159]],
    [24, 97.596, [92.159, 97.596]],
    [25, 102.560, [97.596, 102.560]],
    [26, 106.640, [102.560, 106.640]],
    [27, 112.006, [106.640, 112.006]],
    [28, 117.200, [112.006, 117.200]],
    [29, 120.576, [117.200, 120.576]],
    [30, 127.126, [125.106, 127.126]],
    [31, 133.676, [131.656, 133.676]],
  ];

  // The lyric text, in the same order as LYRICS_LINES. A cue that is only
  // music ("[song]") or only vocals carries no words and is skipped.
  const LYRICS_TEXT = [
    '[song]',
    'मेरा दिल ये भर जाएगा। देखने से बात कर',
    'लेंगे तुमसे। बात कर लेंगे तुमसे।',
    'इजहार कर लेंगे तुमसे। तुम तो जान हो',
    'मेरी। तुम तो जान हो मेरी।',
    'मैं तेरे बिन हूं',
    'क्या? तुम हो प्यार आखरी।',
    '[song]',
    'तुम तो जान हो मेरी तुम तो जान हो मेरी',
    'मैं तेरे बिन हूं क्या तुम हो',
    'प्यार आखरी',
    '[song]',
    'कभी तो मुझे है लगे जैसे तू ही मेरे लिए',
    'दिल की है रोशनी',
    'पर देखता हूं जब तलक तुझे तू है',
    'किसी और की ऐसा तो कभी होगा ही के तुम',
    'हमको देखो और साथ रख लो हमें तेरी',
    'यादों ने है किया थोड़ा सा फिदा फिर भी',
    'काश होते कसम से तेरी है कमी यहां',
    'पे मेरे संग चलो ना',
    'आगे तुमको है पता कसम से के तुम',
    'होते संग सफर में तो हम मर ही जाते क्या',
    'तुमसे लड़ ना पाते हां तेरी',
    '[song]',
    'है कमी जो अब उसको भर भी पाते क्या कि तुम',
    'साथ हो मेरा तुमसे मेरी चांदनी',
    'मैं तेरे बिन क्या तुम हो प्यार',
    'आखरी तुम तो जान हो मेरी तुम तो जान',
    'हो मेरी मैं तेरे बिन क्या तुम',
    'प्यार आखरी',
    '[song]',
    '[song]',
  ];


  /* ─────────────────────────────  Song + word by word lyrics  ─────────────────────────────

     The SRT gives one timing window per lyric line. Inside a window the words
     are spread evenly, so each word lights up in turn as the line is sung.
     Music-only and vocals-only cues are skipped. The lyrics follow the audio
     clock; the visual loop keeps its own 51.4 s length and restarts with the
     song when the song restarts.

     [song] markers mean the cue carries no words (music or vocals only).     */

  const lyricLines = document.getElementById('lyrics');
  const lyricEls = [0, 1, 2, 3].map((n) => document.getElementById('lyricLine' + n));
  const songEl = document.getElementById('song');
  const gateEl = document.getElementById('gate');
  const gateButton = document.getElementById('gateButton');

  const HEART_LOCK_AT = 37.2;
  const HEART_RELEASE_AT = 41.4;

  const cues = [];
  LYRICS_LINES.forEach((cue, n) => {
    const text = (LYRICS_TEXT[n] || '').trim();
    if (!text || text === '[song]') return; // music-only or vocals-only cue
    cues.push({
      start: cue[2][0],
      end: cue[2][1],
      words: text.split(/[\s]+/).filter(Boolean),
      el: null,
      wordEls: [],
    });
  });

  let built = false;
  let currentCue = null;
  let firstPass = true;
  let bigMode = false;
  let sceneAlpha = 1;   // 0 once the visual sequence has handed over to the lyrics
  const BIG_START_AT = 51.4;   // the visual loop ends here; the words grow after it
  let locked = false;
  let syncRaf = 0;
  let lineEl = null;
  let wordEls = [];

  function buildLyrics() {
    if (built) return;
    built = true;
    // One line slot: only the line being sung is ever in the DOM.
    lineEl = document.getElementById('lyricLine0');
    lyricEls.forEach((el) => {
      if (el && el !== lineEl) el.textContent = '';
    });
    if (!lineEl) return;
    const frag = document.createDocumentFragment();
    cues.forEach((cue, ci) => {
      const span = document.createElement('span');
      span.className = 'lyrics-line';
      span.dataset.cue = String(ci);
      cue.words.forEach((word) => {
        const w = document.createElement('span');
        w.className = 'lyrics-word';
        w.textContent = word + ' ';
        span.appendChild(w);
      });
      frag.appendChild(span);
      cue.el = span;
      cue.wordEls = Array.prototype.slice.call(span.querySelectorAll('.lyrics-word'));
    });
    lineEl.appendChild(frag);
  }

  function paintCue(cue, t) {
    if (!cue) return;
    const span0 = cue.end - cue.start;
    const frac = cue.wordEls.length ? clamp((t - cue.start) / Math.max(0.001, span0), 0, 1) * cue.words.length : 0;
    cue.wordEls.forEach((w, wi) => {
      const on = frac > wi + 0.0001;
      w.classList.toggle('is-sung', on);
      w.classList.toggle('is-past', on);
    });
  }

  function setLyricsTime(t) {
    buildLyrics();
    if (!cues.length || !lineEl) return;
    if (t < cues[0].start || t > cues[cues.length - 1].end) {
      lyricLines.classList.remove('is-on');
      currentCue = null;
      if (lineEl && lineEl.firstChild) lineEl.textContent = '';
      return;
    }
    let cue = null;
    for (let i = 0; i < cues.length; i++) {
      if (t >= cues[i].start && t <= cues[i].end) { cue = cues[i]; break; }
      if (cues[i].start > t) { cue = cues[i - 1]; break; }
    }
    if (cue !== currentCue) {
      currentCue = cue;
      lyricEls.forEach((el) => { if (el) el.classList.remove('is-active'); });
      lyricLines.classList.add('is-on');
      // Rebuild in place so only the current line is shown and word spans
      // stay cheap to update every frame.
      lineEl.textContent = '';
      lineEl.appendChild(cue.el);
      cue.wordEls = Array.prototype.slice.call(cue.el.querySelectorAll('.lyrics-word'));
      cue.el.classList.add('is-active');
    }
    paintCue(cue, t);
  }

  function syncLyricsFrame() {
    if (!songEl) return;
    if (songEl.currentTime >= BIG_START_AT) setBigMode(true);
    setLyricsTime(songEl.currentTime);
    syncRaf = requestAnimationFrame(syncLyricsFrame);
  }

  // The lyrics are driven by the audio clock only: when the song starts or
  // restarts we re-run the loop from the current time, never from a cleared DOM.
  function syncLyricsFromAudio() {
    if (!songEl) return;
    setLyricsTime(songEl.currentTime);
    syncLyricsFrame();
  }

  function setLyricsLock(on) {
    if (!lyricLines) return;
    if (on === locked) return;
    locked = on;
    lyricLines.classList.toggle('is-locked', on);
  }

  function lockForHeart(t) {
    setLyricsLock(t >= HEART_LOCK_AT && t < HEART_RELEASE_AT);
  }

  // After the first 51.4 s the visual sequence is done. The words grow to
  // fill the screen and keep playing with the song until the song ends.
  function setBigMode(on) {
    if (!lyricLines) return;
    if (on === bigMode) return;
    bigMode = on;
    lyricLines.classList.toggle('is-big', on);
    if (!on) currentCue = null; // let the small line come back from the top
  }

  function resetLyrics() {
    currentCue = null;
    setLyricsLock(false);
    buildLyrics();
    lyricLines && lyricLines.classList.remove('is-locked');
    // Keep the cue spans: the next setLyricsTime call swaps in the right line.
    if (lineEl && lineEl.firstChild) lineEl.textContent = '';
    if (cues.length) {
      const first = cues[0];
      lineEl.appendChild(first.el);
      first.wordEls = Array.prototype.slice.call(first.el.querySelectorAll('.lyrics-word'));
      first.el.classList.add('is-active');
      currentCue = first;
    }
  }

  function firstPassEnd() {
    firstPass = false;
    setBigMode(true);
    // The canvas has faded by now. Clear the end-of-sequence veil so the
    // dark background shows through and the big words sit on it.
    veil.style.transitionDuration = '1s';
    veil.classList.remove('is-on');
    // Lettering and finale are DOM, not canvas, so hide them here.
    experience.classList.add('is-lyrics-only');
  }

  function startFromAudio() {
    if (!songEl) return;
    songEl.currentTime = 0;
    firstPass = true;
    setBigMode(false);
    songEl.play().catch(() => {});
    beginCycle(performance.now());
    resetLyrics();
    syncLyricsFrame();
  }

  if (songEl && gateButton) {
    gateButton.addEventListener('click', () => {
      if (!songEl) return;
      startFromAudio();
      if (gateEl) gateEl.classList.add('is-hidden');
    });
    songEl.addEventListener('ended', () => {
      // The song ends: stop looping it. Show the gate again so it can be
      // played from the start, and put the scene and the small lyrics back.
      firstPass = true;
      setBigMode(false);
      sceneAlpha = 1;
      experience.classList.remove('is-lyrics-only');
      resetLyrics();
      beginCycle(performance.now());
      syncLyricsFrame();
      if (gateEl) gateEl.classList.remove('is-hidden');
      if (gateButton) gateButton.focus();
    });
  }

  function syncAudioClock(t) {
    if (!songEl) return;
    lockForHeart(t);
  }

  function frame(now) {
    requestAnimationFrame(frame);

    if (!started) {
      drawIdle(now / 1000);
      return;
    }

    let dt = (now - lastNow) / 1000;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.05) dt = 0.05;
    lastNow = now;

    let t = (now - startTime) / 1000;
    if (t < 0) t = 0;
    // The sequence loops only for the first 51.4 s. After that it stays put.
    if (firstPass && t >= LOOP_AT) firstPassEnd();

    // The audio is the master clock. When it restarts (end, replay, new play)
    // the experience jumps back with it, so visuals and lyrics stay together.
    if (songEl) {
      const at = songEl.currentTime;
      if (at >= 0.15) {
        syncAudioClock(at);
        setLyricsTime(at);
      }
    }

    updateUI(t);
    updateSparks(t, dt);
    drawScene(t, now / 1000);
  }

  function boot() {
    if (boot.done) return;
    boot.done = true;
    rebuildLayout();

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      pointer.tx = clamp((e.clientX / L.w) * 2 - 1, -1, 1);
      pointer.ty = clamp((e.clientY / L.h) * 2 - 1, -1, 1);
    }, { passive: true });

    window.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
    window.addEventListener('blur', () => { pointer.tx = 0; pointer.ty = 0; });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    requestAnimationFrame(frame);

    let booted = false;
    const startOnce = () => {
      if (booted) return;
      booted = true;
      start();
    };
    if (document.readyState === 'complete') startOnce();
    else window.addEventListener('load', startOnce, { once: true });
    startOnce();
  }

  window.__invisibleString = {
    replay() {
      if (!started) start();
      const t = currentTime();
      if (t < FADE_AT) softReplay();
    },
    seek(seconds) {
      if (!started) start();
      const target = clamp(Number(seconds) || 0, 0, FADE_AT - 0.05);
      startTime = performance.now() - target * 1000;
      lastNow = performance.now();
      cycleFlags = {
        titleOut: target >= TITLE_OUT_AT,
        line1: target >= LINE1_AT,
        line2: target >= LINE2_AT,
        fade: false,
      };
      sparks.length = 0;
      ripples.length = 0;
      spawnAcc = [0, 0];
      nameAcc = 0;
      heartAcc = 0;
      opening.classList.remove('show', 'out');
      finaleMain.classList.remove('show');
      finaleSub.classList.remove('show');
      if (target < TITLE_OUT_AT + 1.3) {
        void opening.offsetWidth;
        opening.classList.add('show');
        if (cycleFlags.titleOut) opening.classList.add('out');
      }
      if (cycleFlags.line1) finaleMain.classList.add('show');
      if (cycleFlags.line2) finaleSub.classList.add('show');
      veil.classList.remove('is-on');
      resetLyrics();
    },
    stats() {
      return {
        audio: songEl ? { t: +songEl.currentTime.toFixed(3), paused: songEl.paused, duration: songEl.duration } : null,
        lyricsOn: lyricLines ? lyricLines.classList.contains('is-on') : null,
        locked: locked,
        cues: cues.length,
        sung: document.querySelectorAll('.lyrics-word.is-sung').length,
        big: bigMode,
        firstPass: firstPass,
      };
    },
    gate() {
      return gateEl ? !gateEl.classList.contains('is-hidden') : false;
    },
  };

  boot();
})();
