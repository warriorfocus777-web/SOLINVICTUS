/* IV · Chronicles of the Sun: the hourglass door.
   The frame and the glass were rendered in Blender as three layers: what stands behind the sand,
   the light the glass reflects, and the two front columns. The sand is computed here, pixel by
   pixel, from the same glass profile and the same camera, and it runs: a funnel opens in the top
   bulb, a cone builds in the lower one, and when the last grain falls the glass turns over. */
(() => {
'use strict';
const box = document.getElementById('hg'), cv = box && box.querySelector('canvas'), ctx = cv && cv.getContext('2d');
if (!ctx) return;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SRC = '/assets/hourglass/', V = '1';

/* the camera and the glass, as rendered */
const LW = 610, LH = 1200, SC = 2.2, L = .78, T = 7 * Math.PI / 180, CT = Math.cos(T), ST = Math.sin(T);
const PROF = [.011,.0141,.0181,.0228,.0284,.0357,.0446,.0546,.0653,.0761,.0866,.0964,.105,.1127,.1204,.1279,.1353,.1426,.1496,.1565,.1631,.1694,.1754,.1812,.1866,.1916,.1962,.2006,.2047,.2088,.2128,.2167,.2204,.2241,.2276,.231,.2343,.2374,.2404,.2432,.2459,.2485,.2509,.2531,.2551,.257,.2587,.2603,.262,.2636,.2653,.2668,.2684,.2699,.2713,.2727,.274,.2752,.2763,.2774,.2783,.2791,.2797,.2803,.2807,.2809,.281,.281,.2808,.2806,.2803,.2799,.2794,.2788,.2782,.2775,.2768,.276,.2751,.2742,.2732,.2722,.2711,.27,.2689,.2677,.2665,.2652,.2637,.2618,.2597,.2574,.2548,.252,.2489,.2456,.2421,.2384,.2346,.2306,.2264,.222,.2175,.2129,.2081,.2029,.1972,.191,.1842,.1767,.1686,.1597,.15,.1394,.128,.1138,.0958,.0747,.0511,.026,0];
const NP = PROF.length - 1, RMAX = .282;
const rad = z => { const u = Math.abs(z) / L * NP; if (u >= NP) return 0; const i = u | 0, f = u - i; return PROF[i] + (PROF[i + 1] - PROF[i]) * f; };

/* the sand: angle of repose, how full a bulb is, how long it runs */
const TANA = Math.tan(31 * Math.PI / 180), FILL = .7, DRAIN = 44, REST = 1.3, TURN = 1.9, SETTLE = .75, P0 = .42;
const NZ = 260, DZ = L / NZ;
function volTop(hf, zv) {                     // sand above the neck: a flat top with a funnel of vertex zv
  let v = 0;
  for (let i = 0; i < NZ; i++) {
    const a = i * DZ; if (a >= hf) break;
    const b = Math.min(a + DZ, hf), z = (a + b) / 2, r = rad(z), r2 = r * r;
    let q = z > zv ? (z - zv) / TANA : 0; q *= q;
    if (q < r2) v += (r2 - q) * (b - a);
  }
  return v;
}
function volBot(za) {                         // sand in the lower bulb: a cone whose peak is at za
  let v = 0;
  for (let i = 0; i < NZ; i++) {
    const a = -L + i * DZ; if (a >= za) break;
    const b = Math.min(a + DZ, za), z = (a + b) / 2, q = Math.min(rad(z), (za - z) / TANA);
    v += q * q * (b - a);
  }
  return v;
}
const VOL = volTop(FILL * L, 9);
const crater = p => { const x = Math.min(1, p / .14); return x * x * (3 - 2 * x); };
const NT = 320, HF = new Float32Array(NT + 1), ZV = new Float32Array(NT + 1), ZA = new Float32Array(NT + 1);
function tables() {
  for (let k = 0; k <= NT; k++) {
    const p = k / NT, vt = (1 - p) * VOL, vb = p * VOL, g = crater(p);
    let lo = 0, hi = L, zv = 9;
    for (let it = 0; it < 34; it++) {
      const h = (lo + hi) / 2, v = g > 0 ? h - g * rad(h) * TANA : 9;
      if (volTop(h, v) < vt) lo = h; else hi = h;
    }
    HF[k] = (lo + hi) / 2; ZV[k] = g > 0 ? HF[k] - g * rad(HF[k]) * TANA : 9;
    lo = -L; hi = 0;
    for (let it = 0; it < 34; it++) { const h = (lo + hi) / 2; if (volBot(h) < vb) lo = h; else hi = h; }
    ZA[k] = (lo + hi) / 2;
  }
}
const state = p => {
  const x = Math.max(0, Math.min(1, p)) * NT, i = Math.min(NT - 1, x | 0), f = x - i;
  return { hf: HF[i] + (HF[i + 1] - HF[i]) * f, zv: ZV[i] + (ZV[i + 1] - ZV[i]) * f, za: ZA[i] + (ZA[i + 1] - ZA[i]) * f, p };
};

/* light, as in the render: key from the front left, fill from the right, a little from above */
const nrm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const L1 = nrm(-2.6, -2.4, 1.2), L2 = nrm(2.6, -1.6, -.9), L3 = nrm(-.6, -1.2, 2.6);
const shadeN = (x, y, z) => .13 + .98 * Math.max(0, x * L1[0] + y * L1[1] + z * L1[2]) + .26 * Math.max(0, x * L2[0] + y * L2[1] + z * L2[2]) + .3 * Math.max(0, x * L3[0] + y * L3[1] + z * L3[2]);
const SAND = [224, 170, 104];
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const grainOf = h => h > .986 ? 1.42 : h < .02 ? .55 : .82 + .34 * h;
const tone = (s, h, o, R, G, B) => {           // each grain its own shade: some paler, some redder
  const v = (h * 7.13) % 1, r = SAND[0] * s * (.96 + .08 * v), g = SAND[1] * s * (.985 + .02 * v), b = SAND[2] * s * (1.06 - .14 * v);
  R[o] = r; G[o] = g; B[o] = b;
};

/* canvas, layers, and what can be computed once per size */
let Wb = 0, Hb = 0, CW = 0, OX = 0, K = 0, KC = 0, CX = 0, CY = 0, ROOM = 1e9;
let lay = null, img = null;
let bx0 = 0, by0 = 0, bw = 0, bh = 0, Z1, RW, AE, SR, SG, SB, sandC, sandX, sandD;
const off = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function size() {
  const r = box.getBoundingClientRect(); if (!r.height) return false;
  const dpr = Math.min(devicePixelRatio || 1, 3);
  const h = Math.min(LH, Math.round(r.height * dpr)), w = Math.round(h * LW / LH);
  const d = box.closest('.door'), dr = d ? d.getBoundingClientRect() : null, mid = r.left + r.width / 2;
  ROOM = dr ? (Math.min(mid - dr.left, dr.right - mid) - 4) * h / r.height : 1e9;   // how far the glass may swing sideways
  if (h === Hb && w === Wb) return false;
  Hb = h; Wb = w; CW = h; OX = (CW - Wb) / 2; cv.width = CW; cv.height = h;   // a square canvas: the glass turns within it
  K = Hb / SC; KC = K * CT; CX = CW / 2; CY = Hb / 2;
  if (img) scaleLayers();
  precompute();
  return true;
}
function scaleLayers() {
  lay = {};
  for (const k of ['back', 'refl', 'front']) {
    const c = off(Wb, Hb), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img[k], 0, 0, Wb, Hb); lay[k] = c;
  }
}
function precompute() {
  bx0 = Math.floor(CX - (RMAX + .004) * K); bw = Math.ceil(CX + (RMAX + .004) * K) - bx0;
  const ext = (L * CT + RMAX * ST + .004) * K;
  by0 = Math.floor(CY - ext); bh = Math.ceil(CY + ext) - by0;
  const n = bw * bh;
  Z1 = new Float32Array(n); RW = new Float32Array(n); AE = new Float32Array(n);
  SR = new Uint8ClampedArray(n); SG = new Uint8ClampedArray(n); SB = new Uint8ClampedArray(n);
  for (let j = 0; j < bh; j++) {
    const ys = (CY - (by0 + j + .5)) / K;
    for (let i = 0; i < bw; i++) {
      const X = (bx0 + i + .5 - CX) / K, o = j * bw + i;
      let z = ys / CT, r = rad(z);
      if (Math.abs(X) > r + .5 / K || r <= 0) { Z1[o] = NaN; continue; }
      let yw = -Math.sqrt(Math.max(0, r * r - X * X));
      for (let it = 0; it < 3; it++) { z = (ys - yw * ST) / CT; r = rad(z); yw = -Math.sqrt(Math.max(0, r * r - X * X)); }
      Z1[o] = z; RW[o] = r; AE[o] = Math.max(0, Math.min(1, (r - Math.abs(X)) * K + .5));
      const dr = (rad(z + .004) - rad(z - .004)) / .008, rr = Math.max(r, 1e-4);
      const [nx, ny, nz] = nrm(X / rr, yw / rr, -dr);
      const edge = .72 + .28 * Math.sqrt(Math.max(0, 1 - (X / rr) ** 2));   // a little less light through the glass at its edges
      const h = hash(bx0 + i, by0 + j), s = Math.pow(shadeN(nx, ny, nz) * edge, .95) * grainOf(h);
      tone(s, h, o, SR, SG, SB);
    }
  }
  sandC = off(bw, bh); sandX = sandC.getContext('2d'); sandD = sandX.createImageData(bw, bh);
}

/* the sand, pixel by pixel, for one state */
function surfaceTop(st, rho) { return Math.min(st.hf, st.zv + rho * TANA); }
const TR = [0], TG = [0], TB = [0];
function paintSand(st, t) {
  const d = sandD.data, hf = st.hf, zv = st.zv, za = st.za, G = K / 1.25;
  const topBand = (hf * CT + RMAX * ST) * K + 1, botBand = (za * CT + RMAX * ST) * K + 1;
  const flowIn = t * .045 * G, flowOut = t * .09 * G;
  for (let j = 0; j < bh; j++) {
    const ysPx = CY - (by0 + j + .5), ys = ysPx / K;
    for (let i = 0; i < bw; i++) {
      const o = j * bw + i, q = o * 4, z1 = Z1[o];
      if (z1 !== z1) { d[q + 3] = 0; continue; }
      const top = z1 >= 0;
      const hs = top ? Math.min(hf, zv + RW[o] * TANA) : za - RW[o] * TANA;
      const m = (hs - z1) * KC;                       // pixels of sand above the front wall point
      let a = 0, R = 0, Gc = 0, B = 0;
      if (m >= .5) { a = AE[o]; R = SR[o]; Gc = SG[o]; B = SB[o]; }
      else if (ysPx <= (top ? topBand : botBand) && (top ? hf > .002 : za > -L + .002)) {
        /* the ray passes over the front wall: find where it meets the sand surface */
        const X = (bx0 + i + .5 - CX) / K, r = RW[o];
        const y0 = -Math.sqrt(Math.max(0, r * r - X * X)), y1 = -y0;
        const zEnd = (ys - y1 * ST) / CT, smax = top ? hf : za;
        let hit = false, yh = 0, gmin = 9;
        if (zEnd <= smax + 1.5 / KC) {
          const N = 14, dy = (y1 - y0) / N; let yp = y0, gp = 1;
          for (let s = 0; s <= N; s++) {
            const y = y0 + s * dy, z = (ys - y * ST) / CT, rho = Math.hypot(X, y);
            const S = top ? surfaceTop(st, rho) : za - rho * TANA, g = z - S;
            if (g < gmin) gmin = g;
            if (g <= 0) {
              if (s === 0) { yh = y; hit = true; break; }
              let lo = yp, hi = y;
              for (let b = 0; b < 6; b++) { const ym = (lo + hi) / 2, zm = (ys - ym * ST) / CT, rm = Math.hypot(X, ym), gm = zm - (top ? surfaceTop(st, rm) : za - rm * TANA); if (gm > 0) lo = ym; else hi = ym; }
              yh = (lo + hi) / 2; hit = true; break;
            }
            yp = y; gp = g;
          }
          const cover = hit ? 1 : Math.max(0, Math.min(1, .5 - gmin * KC));
          if (cover > 0) {
            if (!hit) yh = 0;
            const rho = Math.hypot(X, yh), rr = Math.max(rho, 1e-5), cx = X / rr, cy = yh / rr;
            let nx = 0, ny = 0, nz = 1, flow = 0;
            if (top) { if (zv + rho * TANA < hf) { [nx, ny, nz] = nrm(-TANA * cx, -TANA * cy, 1); flow = flowIn; } }
            else { [nx, ny, nz] = nrm(TANA * cx, TANA * cy, 1); flow = -flowOut; }
            const ang = Math.atan2(yh, X);
            const h = hash(Math.floor(rho * G + flow), Math.floor(ang * Math.max(rho, .02) * G));
            const ao = top && nz < .99 ? .62 + .38 * Math.min(1, rho / .06) : 1;   // the funnel darkens toward its throat
            const s = Math.pow(shadeN(nx, ny, nz) * ao, .95) * grainOf(h);
            tone(s, h, 0, TR, TG, TB);
            const ae = AE[o] * cover;
            if (m > -.5) {                            // the rim, where the wall and the surface meet
              const w = m + .5;
              R = SR[o] * w + TR[0] * (1 - w); Gc = SG[o] * w + TG[0] * (1 - w); B = SB[o] * w + TB[0] * (1 - w); a = AE[o];
            } else { R = TR[0]; Gc = TG[0]; B = TB[0]; a = ae; }
          }
        }
      }
      d[q] = R; d[q + 1] = Gc; d[q + 2] = B; d[q + 3] = a * 255;
    }
  }
  sandX.putImageData(sandD, 0, 0);
}

/* the stream from the neck to the top of the cone, and the grains that roll down it */
const grains = [], drops = [];
function stream(c, st, t, alive) {
  if (!alive) return;
  const y0 = CY - .002 * K, y1 = CY - st.za * CT * K, len = y1 - y0; if (len <= 2) return;
  const w = Math.max(1.2, .0052 * K);
  const gr = c.createLinearGradient(CX - w, 0, CX + w, 0);
  gr.addColorStop(0, 'rgba(150,104,52,0)'); gr.addColorStop(.3, 'rgba(222,170,104,.92)'); gr.addColorStop(.5, 'rgba(252,222,170,1)'); gr.addColorStop(.75, 'rgba(176,124,66,.85)'); gr.addColorStop(1, 'rgba(110,76,38,0)');
  c.fillStyle = gr; c.fillRect(CX - w, y0, 2 * w, len);
  c.fillStyle = 'rgba(255,236,196,.85)';
  for (let s = 0; s < 26; s++) {                    // grains catching the light as they fall
    const u = ((s * .618034 + t * (1.1 + (s % 5) * .07)) % 1), yy = y0 + u * u * len;
    const xx = CX + (hash(s, Math.floor(t * 30)) - .5) * w * 1.2, sz = Math.max(.6, K * .0022);
    c.globalAlpha = .35 + .6 * hash(s, Math.floor(t * 24) + 7); c.fillRect(xx - sz / 2, yy, sz, sz * 1.8);
  }
  c.globalAlpha = 1;
}
function rolling(c, st, dt, alive) {
  if (alive && Math.random() < dt * 9) grains.push({ r: .004, ph: -Math.PI * (.12 + .76 * Math.random()), v: .07 + .1 * Math.random(), life: 1 });
  if (alive && Math.random() < dt * 14) drops.push({ x: (Math.random() - .5) * .006, y: 0, vx: (Math.random() - .5) * .25, vy: .18 + .2 * Math.random(), t: 0 });
  c.fillStyle = 'rgb(255,232,186)';
  const sz = Math.max(.7, K * .0024);
  for (let n = grains.length - 1; n >= 0; n--) {
    const g = grains[n]; g.r += g.v * dt; g.v *= Math.pow(.25, dt);
    const z = st.za - g.r * TANA, X = g.r * Math.cos(g.ph), y = g.r * Math.sin(g.ph);
    if (g.r > rad(z) * .96 || g.v < .01) { grains.splice(n, 1); continue; }
    c.globalAlpha = Math.min(1, g.v * 9) * .8;
    c.fillRect(CX + X * K - sz / 2, CY - (z * CT + y * ST) * K - sz / 2, sz, sz);
  }
  for (let n = drops.length - 1; n >= 0; n--) {      // a few grains bounce off the peak
    const g = drops[n]; g.t += dt; g.x += g.vx * dt; g.y += g.vy * dt; g.vy -= 2.6 * dt;
    if (g.t > .22) { drops.splice(n, 1); continue; }
    c.globalAlpha = .7 * (1 - g.t / .22);
    c.fillRect(CX + g.x * K - sz / 2, CY - (st.za * CT + g.y) * K - sz / 2, sz, sz);
  }
  c.globalAlpha = 1;
}

/* one frame of the whole instrument */
let lean = 0;
function compose(c, st, t, dt, alive, ang) {
  c.save();
  if (ang) {                                         // lifted a little as it turns, and kept inside the door
    const sn = Math.abs(Math.sin(ang)), ext = (.53 * Math.abs(Math.cos(ang)) + 1.0 * sn) * K;
    const sc = Math.min(1, ROOM / ext) * (1 - .05 * sn);
    c.translate(CX, CY); c.rotate(ang); c.scale(sc, sc); c.translate(-CX, -CY);
  }
  c.drawImage(lay.back, OX, 0);
  c.drawImage(sandC, bx0, by0);
  stream(c, st, t, alive);
  if (dt >= 0) rolling(c, st, dt, alive);
  c.globalCompositeOperation = 'lighter';
  c.drawImage(lay.refl, OX + lean * Wb * .006, 0);       // the glints slide a little as the glass leans
  c.globalCompositeOperation = 'source-over';
  c.drawImage(lay.front, OX, 0);
  c.restore();
}

/* the cycle: run, rest, turn over, settle, run again */
let phase = 'run', p = P0, clock = 0, phaseT = 0, last = 0, raf = 0, visible = false, ready = false, painted = -1, flip = 0;
let shotA = null, shotB = null;
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
function frame(now) {
  raf = 0;
  const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
  clock += dt; phaseT += dt;
  ctx.clearRect(0, 0, CW, Hb);
  if (phase === 'run') {
    p += dt / DRAIN;
    if (p >= 1) { p = 1; phase = 'rest'; phaseT = 0; }
    const st = state(p);
    if (Math.abs(p - painted) > .0004 || (clock * 24 | 0) !== flip) { paintSand(st, clock); painted = p; flip = clock * 24 | 0; }
    compose(ctx, st, clock, dt, p < .999, 0);
  } else if (phase === 'rest') {
    const st = state(1); compose(ctx, st, clock, dt, false, 0);
    if (phaseT > REST) { phase = 'turn'; phaseT = 0; }
  } else if (phase === 'turn') {
    const k = Math.min(1, phaseT / TURN), st = state(1);
    compose(ctx, st, clock, -1, false, ease(k) * Math.PI);
    if (k >= 1) {                                     // the turned glass, and the same glass upright, freshly filled
      shotA = off(CW, Hb); compose(shotA.getContext('2d'), st, clock, -1, false, Math.PI);
      p = 0; const s0 = state(0); paintSand(s0, clock); painted = 0;
      shotB = off(CW, Hb); compose(shotB.getContext('2d'), s0, clock, -1, false, 0);
      phase = 'settle'; phaseT = 0;
    }
  } else {
    const k = Math.min(1, phaseT / SETTLE), e = k * k * (3 - 2 * k);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 - e; ctx.drawImage(shotA, 0, 0);
    ctx.globalAlpha = e; ctx.drawImage(shotB, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (k >= 1) { shotA = shotB = null; phase = 'run'; phaseT = 0; }
  }
  if (visible && !document.hidden) raf = requestAnimationFrame(frame);
}
function still() {                                     // reduced motion: one quiet frame
  const st = state(P0); paintSand(st, 0); ctx.clearRect(0, 0, CW, Hb); compose(ctx, st, 0, -1, true, 0);
}
function go() {
  if (!ready) return;
  if (RM) { still(); return; }
  if (visible && !document.hidden && !raf) { last = 0; raf = requestAnimationFrame(frame); }
}
function redraw() {                                    // after a resize, paint at once
  if (!ready) return;
  if (RM) { still(); return; }
  if (phase === 'settle' || phase === 'turn') { phase = 'run'; p = 0; shotA = shotB = null; }
  const st = state(p); paintSand(st, clock); painted = p; ctx.clearRect(0, 0, CW, Hb); compose(ctx, st, clock, -1, phase === 'run' && p < .999, 0);
}

/* load the layers only when the door comes near */
function load() {
  const names = ['back', 'refl', 'front'];
  Promise.all(names.map(n => { const im = new Image(); im.decoding = 'async'; im.src = SRC + n + '-' + V + '.webp'; return im.decode().then(() => im); }))
    .then(ims => {
      img = {}; names.forEach((n, i) => img[n] = ims[i]);
      tables(); Wb = Hb = 0; size();
      if (!lay) { box.classList.add('off'); return; }
      ready = true; redraw(); box.classList.add('on'); go();
    })
    .catch(() => box.classList.add('off'));
}
let asked = false;
new IntersectionObserver(es => {
  for (const e of es) {
    visible = e.isIntersecting;
    if (!asked && e.isIntersecting) { asked = true; load(); }
    if (visible) go(); else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }
}, { rootMargin: '300px 0px' }).observe(box);
document.addEventListener('visibilitychange', () => { if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; } else go(); });
let rt = 0;
new ResizeObserver(() => { if (!ready) return; clearTimeout(rt); rt = setTimeout(() => { if (size()) redraw(); }, 120); }).observe(box);

/* the glass leans a little toward the pointer, like the sun above it */
const door = box.closest('.door');
if (door && !RM && matchMedia('(pointer:fine)').matches) {
  door.addEventListener('pointermove', e => {
    const b = box.getBoundingClientRect(), dx = (e.clientX - (b.left + b.width / 2)) / Math.max(400, innerWidth / 2), dy = (e.clientY - (b.top + b.height / 2)) / Math.max(300, innerHeight / 2);
    lean = Math.max(-1, Math.min(1, dx));
    box.style.setProperty('--ry', (lean * 9).toFixed(2) + 'deg'); box.style.setProperty('--rx', (-Math.max(-1, Math.min(1, dy)) * 5).toFixed(2) + 'deg');
  }, { passive: true });
  door.addEventListener('pointerleave', () => { lean = 0; box.style.setProperty('--ry', '0deg'); box.style.setProperty('--rx', '0deg'); });
}
})();
