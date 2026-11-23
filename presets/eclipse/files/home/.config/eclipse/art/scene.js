// ECLIPSE scene: an original, procedurally painted wallpaper in an engraving style:
// black sky, a blood moon top-right, a hill of hatched grass whose crest catches red
// light in a long diagonal band, a fallen warrior curled on the crest, and tall hooked
// blades in the foreground. It is the default starting image for build.ps1, so the
// repo ships no third-party artwork. Deterministic: same output every run.
//
//   node scene.js out.bmp [width height]        (default 2560 x 1600, 24-bit BMP)
const fs = require('fs');
const out = process.argv[2];
if (!out) { console.error('usage: node scene.js out.bmp [width height]'); process.exit(1); }
const W = +process.argv[3] || 2560, H = +process.argv[4] || 1600, K = W / 2560;   // K scales px sizes

const img = new Float32Array(W * H * 3);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y, o = 5) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s / (1 - Math.pow(0.5, o)); };
let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

const RED = [206, 20, 26], INK = [3, 0, 1];
const add = (x, y, c, a) => {            // blend colour c over pixel at alpha a
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const o = (y * W + x) * 3; a = Math.min(1, a);
  img[o] += (c[0] - img[o]) * a; img[o + 1] += (c[1] - img[o + 1]) * a; img[o + 2] += (c[2] - img[o + 2]) * a;
};
const dot = (cx, cy, rad, c, a) => {
  if (rad < 0.75) { add(cx, cy, c, a * rad / 0.75); return; }
  for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++)
    for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++)
      add(x, y, c, a * clamp(rad - Math.hypot(x - cx, y - cy) + 0.5));
};
const stroke = (pts, w0, w1, c, a) => {  // tapered polyline
  let L = 0; const seg = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(seg[i - 1] / 0.8));
    for (let j = 0; j < n; j++) {
      const f = j / n, t = L ? (s + seg[i - 1] * f) / L : 0;
      dot(ax + (bx - ax) * f, ay + (by - ay) * f, (w0 + (w1 - w0) * t) / 2, c, a);
    }
    s += seg[i - 1];
  }
};
const bez = (p0, p1, p2, n = 8) => {     // quadratic curve as points
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
  return pts;
};

// ── geometry ──────────────────────────────────────────────────────────────────
const MOON = { x: 0.76 * W, y: 0.139 * H, r: 40 * K };
const FIG_U = 0.305;
const CREST = [[0, 0.588], [0.12, 0.598], [0.27, 0.618], [0.45, 0.655], [0.66, 0.728], [0.83, 0.79], [1.0, 0.885]];
const crestAt = (u) => {                 // y/H of the near hill's crest (smooth through CREST)
  let i = 0; while (i < CREST.length - 2 && u > CREST[i + 1][0]) i++;
  const [u0, y0] = CREST[i], [u1, y1] = CREST[i + 1], t = clamp((u - u0) / (u1 - u0));
  return y0 + (y1 - y0) * t * t * (3 - 2 * t) + 0.004 * (fbm(u * 14, 2.3, 3) - 0.5);
};
const R = new Float32Array(W);           // crest y per column (px)
for (let x = 0; x < W; x++) R[x] = H * crestAt(x / W);
const FAR = new Float32Array(W);         // the far meadow's horizon, seen right of the crest
for (let x = 0; x < W; x++) FAR[x] = H * (0.622 + 0.006 * (fbm(x / (400 * K), 5.5, 3) - 0.5));
const TOP = new Float32Array(W);         // where the ground starts in each column
for (let x = 0; x < W; x++) TOP[x] = Math.min(R[x], FAR[x]);
const bandW = (x) => (26 + 34 * (x / W)) * K;                  // lit band thickness
const light = (x, y) => {                // how much red light falls on the ground at (x, y), 0..1
  const xi = clamp(Math.floor(x), 0, W - 1), ry = R[xi], u = x / W;
  if (y >= ry) {                                               // near hill: the lit band under the crest
    const bw = bandW(x), off = (y - ry - 0.45 * bw) / bw;
    const band = Math.exp(-off * off * 1.6) * (0.62 + 0.38 * u)
      * (0.4 + 0.8 * smooth(0.35, 0.7, fbm(x / (70 * K), y / (22 * K), 4)));        // clumps of light and shade
    const mottle = 0.16 * smooth(0.55, 0.85, fbm(x / (160 * K), y / (60 * K), 4));
    return clamp(band + mottle * Math.exp(-(y - ry) / (260 * K)));
  }
  if (y >= FAR[xi]) {                                          // far meadow: sparse streaks, brighter near the band
    const near = Math.exp(-(ry - y) / (40 * K)) * 0.45;
    const patch = smooth(0.6, 0.82, fbm(x / (90 * K), y / (6 * K), 4)) * 0.42;
    return clamp((near + patch) * smooth(0.0, 25 * K, y - FAR[xi]));
  }
  return 0;
};

// ── sky and moon ──────────────────────────────────────────────────────────────
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 3, dm = Math.hypot(x - MOON.x, y - MOON.y) - MOON.r;
  const halo = dm > 0 ? Math.exp(-dm / (14 * K)) * 0.12 : 0;
  img[o] = 2 + 200 * halo; img[o + 1] = 0.3 + 10 * halo; img[o + 2] = 0.8 + 14 * halo;
}
for (let y = Math.floor(MOON.y - MOON.r - 6 * K); y <= MOON.y + MOON.r + 6 * K; y++)
  for (let x = Math.floor(MOON.x - MOON.r - 6 * K); x <= MOON.x + MOON.r + 6 * K; x++) {
    const ang = Math.atan2(y - MOON.y, x - MOON.x);
    const d = Math.hypot(x - MOON.x, y - MOON.y);             // speckled, slightly soft rim
    const cov = clamp((MOON.r - d) / (2.5 * K) + 0.5 + 0.6 * (hash(x * 5 + 1, y * 3 + 2) - 0.5) * smooth(MOON.r - 4 * K, MOON.r + 3 * K, d) + 0.0 * ang);
    if (cov <= 0) continue;
    const grain = 0.82 + 0.18 * hash(x * 3, y * 7);
    const mare = 0.86 + 0.14 * smooth(0.4, 0.7, fbm(x / (12 * K), y / (12 * K), 4));
    const k = grain * mare;
    add(x, y, [RED[0] * k, RED[1] * k, RED[2] * k], cov);
  }

// ── ground: a red wash under the light, then hatching on top ──────────────────
for (let x = 0; x < W; x++) for (let y = Math.floor(TOP[x]); y < H; y++) {
  const L = light(x, y), o = (y * W + x) * 3;
  const wash = y < R[x] ? 0.2 : 0.42;
  img[o] = 4 + RED[0] * wash * L; img[o + 1] = 0.4 + RED[1] * wash * L; img[o + 2] = 1 + RED[2] * wash * L;
}
const NH = Math.round(340000 * K * K);
for (let i = 0; i < NH; i++) {                                 // fine hatching, short in the distance
  const x = rnd() * W, xi = Math.floor(x), y = TOP[xi] + rnd() * (H - TOP[xi]);
  const ry = R[xi], d = clamp((y - ry) / (H - ry)), far = y < ry;
  const len = (far ? 5 + 7 * rnd() : 6 + 34 * Math.pow(d, 1.2) + 8 * rnd()) * K;
  const lean = 0.4 + 0.3 * (fbm(x / (300 * K), y / (300 * K), 2) - 0.5) + (rnd() - 0.5) * 0.8, bend = (rnd() - 0.3) * 0.5;
  const pts = bez([x, y], [x + lean * len * 0.3, y - len * 0.6], [x + (lean + bend) * len, y - len * (1 - Math.abs(bend) * 0.4)], 5);
  const L = light(x, y), w = (0.9 + 2.0 * d) * K;
  if (L > 0.3) stroke(pts, w * 1.2, w * 0.3, rnd() < 0.36 ? INK : RED, (0.55 + 0.4 * rnd()) * (rnd() < 0.36 ? 1 : 0.55 + 0.6 * L));   // engrave the lit band
  else if (rnd() < L * 2.2 + 0.1 * (1 - d) + 0.07) stroke(pts, w * 0.8, w * 0.2, RED, (0.3 + 0.55 * rnd()) * (0.45 + L));
  else stroke(pts, w, w * 0.25, INK, 0.5);
}
for (let x = 0; x < W; x += 1.3 * K) {                         // grass tips breaking the crest line
  const ry = R[Math.floor(x)], len = (4 + 12 * rnd()) * K * (0.6 + 0.6 * (x / W));
  const lean = 0.35 + (rnd() - 0.5) * 0.5, L = light(x, ry + 3 * K);
  stroke([[x, ry + 3 * K], [x + lean * len, ry + 3 * K - len]], 1.1 * K, 0.3 * K, RED, (0.35 + 0.5 * rnd()) * L);
}

// ── the fallen warrior, curled on the crest (silhouette, rim-lit in red) ───────
const figure = () => {
  const fx = FIG_U * W, fy = R[Math.round(fx)] + 18 * K, s = K;
  const P = (pts) => pts.map(([x, y]) => [fx + x * s, fy + y * s]);
  const polys = [
    P([[-70, 0], [-66, -26], [-48, -48], [-16, -64], [22, -82], [52, -90], [74, -78], [86, -50], [88, -20], [84, 0]]),   // back, hunched under a cloak
    P([[-108, 0], [-114, -22], [-104, -40], [-84, -44], [-68, -32], [-66, -12], [-80, 2]]),                       // head, bowed into the grass
    P([[70, -10], [96, -40], [116, -30], [112, 2]]),                                                              // a knee drawn up
    P([[-92, -16], [-56, -8], [-20, -14], [-18, -4], [-58, 4], [-94, -2]]),                                       // an arm reaching past the head
  ];
  const xs = polys.flat().map(p => p[0]), ys = polys.flat().map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - 8, x1 = Math.ceil(Math.max(...xs)) + 8;
  const y0 = Math.floor(Math.min(...ys)) - 8, y1 = Math.ceil(Math.max(...ys)) + 8;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, SS = 3, cover = new Float32Array(bw * bh);
  const inside = (px, py, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    let n = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++)
      { const px = x0 + x + (i + 0.5) / SS, py = y0 + y + (j + 0.5) / SS;          // ragged, like cloth and hair
        const jx = 5 * K * (fbm(px / (9 * K), py / (9 * K), 3) - 0.5), jy = 5 * K * (fbm(px / (9 * K) + 7, py / (9 * K), 3) - 0.5);
        if (polys.some(p => inside(px + jx, py + jy, p))) n++; }
    cover[y * bw + x] = n / (SS * SS);
  }
  const rim = Math.max(2, Math.round(2.5 * K));
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const c = cover[y * bw + x]; if (!c) continue;
    let edge = 0;                                                // close to the outline (top and sides)?
    for (const [dx, dy] of [[rim, 0], [-rim, 0], [0, -rim], [rim, -rim], [-rim, -rim]]) {
      const nx = x + dx, ny = y + dy;
      edge = Math.max(edge, nx < 0 || ny < 0 || nx >= bw || ny >= bh ? 1 : 1 - cover[ny * bw + nx]);
    }
    add(x0 + x, y0 + y, INK, c);
    const brk = smooth(0.35, 0.6, fbm((x0 + x) / (14 * K), (y0 + y) / (14 * K), 3));           // the rim light breaks up
    if (edge > 0.3) add(x0 + x, y0 + y, RED, c * edge * brk * (0.5 + 0.45 * hash(x0 + x, y0 + y)));
  }
  for (let i = 0; i < 260; i++) {                                // folds of cloth, scratched in red
    const a = -Math.PI * (0.15 + 0.7 * rnd()), r0 = (20 + 50 * rnd()) * s, cx = fx - 4 * s, cy = fy - 6 * s;
    const p0 = [cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8];
    const p1 = [p0[0] + (8 + 14 * rnd()) * s * Math.cos(a + 1.4), p0[1] + (8 + 14 * rnd()) * s * Math.sin(a + 1.4) * 0.8];
    stroke([p0, p1], 0.9 * K, 0.3 * K, RED, (0.15 + 0.4 * rnd()) * smooth(0.3, 0.75, (p0[0] - fx) / (90 * s) + 0.5 - (p0[1] - fy) / (160 * s)));
  }
};
figure();
for (let x = (FIG_U - 0.05) * W; x < (FIG_U + 0.05) * W; x += 1.1 * K) {   // grass in front of the figure
  const ry = R[Math.floor(x)] + 14 * K, len = (8 + 22 * rnd()) * K, lean = 0.35 + (rnd() - 0.5) * 0.6;
  stroke([[x, ry], [x + lean * len * 0.5, ry - len * 0.55], [x + lean * len, ry - len]], 1.3 * K, 0.3 * K, rnd() < 0.5 ? INK : RED, 0.5 + 0.4 * rnd());
}

// ── foreground: tall hooked blades, dark with red edges ───────────────────────
const NC = Math.round(150 * K * K);
const fg = [];
for (let i = 0; i < NC; i++) {                                 // clumps of 4-10 leaves
  const cx = rnd() * W, cy = H * (0.76 + 0.3 * Math.pow(rnd(), 0.55)), n = 4 + Math.floor(rnd() * 7);
  for (let j = 0; j < n; j++) fg.push([cx + (rnd() - 0.5) * 40 * K, cy + (rnd() - 0.5) * 16 * K]);
}
fg.sort((a, b) => a[1] - b[1]);
for (const [x, y] of fg) {
  const d = clamp((y - 0.76 * H) / (0.24 * H)), len = (14 + 160 * d * d) * K * (0.5 + 0.6 * rnd());
  const dir = rnd() < 0.62 ? 1 : -1, w = (1.5 + 9 * d * d) * K;
  const p0 = [x, y], p1 = [x + dir * len * 0.15, y - len * 1.05], p2 = [x + dir * len * (0.55 + 0.3 * rnd()), y - len * (0.45 + 0.25 * rnd())];
  const pts = bez(p0, p1, p2, 10);
  stroke(pts, w, w * 0.25, INK, 0.95);
  const lit = (rnd() < 0.35 ? 0 : 0.3 + 0.55 * rnd()) * (0.35 + 0.65 * d);
  stroke(pts.slice(1).map(([px, py]) => [px + dir * 0.6 * w, py - 0.4 * w]), w * 0.42, w * 0.08, RED, lit * (0.5 + 0.5 * d));
}

// ── write a 24-bit BMP (bottom-up), with a little dither against banding ──────
const stride = (W * 3 + 3) & ~3, size = 54 + stride * H, buf = Buffer.alloc(size);
buf.write('BM', 0); buf.writeUInt32LE(size, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(stride * H, 34);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 3, p = 54 + (H - 1 - y) * stride + x * 3, n = (hash(x, y) - 0.5) * 1.6;
  buf[p] = clamp(Math.round(img[o + 2] + n), 0, 255); buf[p + 1] = clamp(Math.round(img[o + 1] + n), 0, 255); buf[p + 2] = clamp(Math.round(img[o] + n), 0, 255);
}
fs.writeFileSync(out, buf);
