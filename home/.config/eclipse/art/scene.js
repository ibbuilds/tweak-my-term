// ECLIPSE scene: an original, procedurally painted wallpaper in the same mood as the
// terminal (blood moon top-right, a ridge of grass, a lone swordsman kneeling on the
// hill). It is the default starting image for build.ps1, so the repo ships no
// third-party artwork. Deterministic: same output every run.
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
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

const add = (x, y, c, a) => {            // blend colour c over pixel at alpha a
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const o = (y * W + x) * 3; a = Math.min(1, a);
  img[o] += (c[0] - img[o]) * a; img[o + 1] += (c[1] - img[o + 1]) * a; img[o + 2] += (c[2] - img[o + 2]) * a;
};

// ── geometry ──────────────────────────────────────────────────────────────────
const MOON = { x: 0.76 * W, y: 0.135 * H, r: 36 * K };
const FIG_U = 0.3;
const ridge = (x) => {                   // y of the hill's crest
  const u = x / W;
  return H * (0.585 + 0.235 * Math.pow(smooth(0.3, 1.02, u), 1.15)
    - 0.012 * Math.exp(-(((u - FIG_U) / 0.07) ** 2)) + 0.008 * (fbm(u * 9, 3.1, 4) - 0.5));
};
const R = new Float32Array(W); for (let x = 0; x < W; x++) R[x] = ridge(x);

// ── sky, moon, crest glow, ground ─────────────────────────────────────────────
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 3, ry = R[x];
  let r, g, b;
  if (y < ry) {
    const t = Math.pow(y / ry, 1.7);
    r = 4 + 44 * t; g = 0.4 + 3 * t; b = 1 + 6 * t;
    const cl = smooth(0.48, 0.8, fbm(x / (520 * K), y / (150 * K), 5));   // thin cloud bands
    r += 34 * cl * (0.25 + t); g += 2 * cl; b += 4 * cl;
    const dm = Math.hypot(x - MOON.x, y - MOON.y) - MOON.r;               // moon halo
    if (dm > 0) { const h = Math.exp(-dm / (110 * K)) * 0.6; r += 120 * h; g += 6 * h; b += 12 * h; }
    const dc = ry - y;                                                    // glow along the crest
    const cg = Math.exp(-dc / (55 * K)) * (0.45 + 0.35 * fbm(x / (240 * K), 9.7, 3));
    r += 165 * cg; g += 10 * cg; b += 16 * cg;
  } else {
    const d = (y - ry) / (H - ry + 1);
    r = 13 - 9 * d; g = 1; b = 2.4 - 1.4 * d;
    const rim = Math.exp(-(y - ry) / (16 * K));                           // lit edge of the crest
    r += 120 * rim; g += 7 * rim; b += 11 * rim;
    const swath = Math.exp(-(((y - ry - 0.09 * H * (1 - x / W)) / (70 * K)) ** 2)) * smooth(0.28, 0.6, x / W);
    r += 26 * swath * fbm(x / (90 * K), y / (40 * K), 3);                 // a faint lit swath down the slope
  }
  img[o] = r; img[o + 1] = g; img[o + 2] = b;
}
for (let y = Math.floor(MOON.y - MOON.r - 2); y <= MOON.y + MOON.r + 2; y++)
  for (let x = Math.floor(MOON.x - MOON.r - 2); x <= MOON.x + MOON.r + 2; x++) {
    const d = Math.hypot(x - MOON.x, y - MOON.y), cov = clamp(MOON.r - d + 0.5);
    if (cov <= 0) continue;
    const limb = 0.72 + 0.28 * Math.sqrt(clamp(1 - (d / MOON.r) ** 2));
    const mare = 0.78 + 0.22 * smooth(0.35, 0.7, fbm(x / (14 * K), y / (14 * K), 4));
    const k = limb * mare;
    add(x, y, [214 * k, 20 * k, 26 * k], cov);
  }

// ── brushes ───────────────────────────────────────────────────────────────────
const dot = (cx, cy, rad, c, a) => {
  for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++)
    for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++)
      add(x, y, c, a * clamp(rad - Math.hypot(x - cx, y - cy) + 0.5));
};
const stroke = (pts, w0, w1, c, a) => {  // tapered polyline
  let L = 0; const seg = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(seg[i - 1] / 0.7));
    for (let j = 0; j < n; j++) {
      const f = j / n, t = (s + seg[i - 1] * f) / L;
      dot(ax + (bx - ax) * f, ay + (by - ay) * f, (w0 + (w1 - w0) * t) / 2, c, a);
    }
    s += seg[i - 1];
  }
};
const blade = (x, y, len, lean, w) => {  // a curved grass blade from its root upward
  const pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([x + lean * len * t * t, y - len * t * (1 - 0.15 * t)]); }
  return pts;
};

// ── the swordsman (filled mask, rim-lit from the moon side) ───────────────────
const figure = () => {
  const fx = FIG_U * W, fy = R[Math.round(fx)] + 6 * K, s = 1.0 * K;
  const P = (pts) => pts.map(([x, y]) => [fx + x * s, fy + y * s]);
  const polys = [
    P([[-60, 8], [-56, -30], [-44, -72], [-22, -102], [2, -112], [26, -104], [42, -80], [54, -40], [62, -6], [66, 8]]),   // cloak
    P([[-14, -112], [-8, -138], [6, -146], [18, -136], [20, -114], [6, -108]]),                                          // hood
    P([[14, -112], [44, -116], [52, -96], [36, -84], [16, -92]]),                                                        // pauldron
    P([[34, -100], [76, -138], [85, -128], [44, -88]]),                                                                  // arm on the hilt
    P([[75, 14], [89, 14], [93, -116], [69, -116]]),                                                                     // greatsword, planted
    P([[54, -114], [108, -121], [108, -113], [54, -107]]),                                                               // cross-guard
    P([[77, -118], [85, -118], [85, -150], [77, -150]]),                                                                 // grip
    P([[-10, -58], [-62, -46], [-112, -34], [-162, -26], [-136, -46], [-100, -70], [-58, -92], [-10, -106]]),             // cape, torn by the wind
    P([[-112, -36], [-146, -18], [-126, -40]]),                                                                          // ...a loose shred
  ];
  const xs = polys.flat().map(p => p[0]), ys = polys.flat().map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - 6, x1 = Math.ceil(Math.max(...xs)) + 6;
  const y0 = Math.floor(Math.min(...ys)) - 6, y1 = Math.ceil(Math.max(...ys)) + 6;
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
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const px = x0 + x + (i + 0.5) / SS, py = y0 + y + (j + 0.5) / SS;
      if (polys.some(p => inside(px, py, p))) n++;
    }
    cover[y * bw + x] = n / (SS * SS);
  }
  dot(fx + 81 * s, fy - 154 * s, 5 * s, [5, 0, 1], 1);                       // pommel
  const lx = Math.round(3 * K), ly = Math.round(-4 * K);                     // light comes from the moon (up-right)
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const c = cover[y * bw + x]; if (!c) continue;
    const nx = x + lx, ny = y + ly;
    const outN = nx < 0 || ny < 0 || nx >= bw || ny >= bh ? 1 : 1 - cover[ny * bw + nx];
    add(x0 + x, y0 + y, [5, 0, 1], c);
    if (outN > 0.3) add(x0 + x, y0 + y, [196, 18, 24], c * outN * 0.85);
  }
};

// ── grass, far to near; the figure is drawn when the roots pass its feet ───────
const roots = [];
for (let x = 0; x < W; x += 1.6 * K) {                                        // crest silhouette: dense, short
  const n = 1 + (rnd() < 0.5);
  for (let k = 0; k < n; k++) roots.push([x + rnd() * 2 * K, R[Math.floor(x)] + rnd() * 10 * K]);
}
const N = Math.round(26000 * K * K);
for (let i = 0; i < N; i++) {                                                  // slope: denser toward the viewer
  const x = rnd() * W, ry = R[Math.floor(x)], d = Math.pow(rnd(), 0.75);
  roots.push([x, ry + 8 * K + d * (H - ry + 60 * K)]);
}
roots.sort((a, b) => a[1] - b[1]);
const footY = R[Math.round(FIG_U * W)] + 1 * K;
let drawn = false;
for (const [x, y] of roots) {
  if (!drawn && y > footY) { figure(); drawn = true; }
  const ry = R[Math.min(W - 1, Math.max(0, Math.floor(x)))], d = clamp((y - ry) / (H - ry));
  const wind = -0.22 - 0.25 * fbm(x / (300 * K), y / (300 * K), 3) + (rnd() - 0.5) * 0.25;
  const len = (9 + 95 * Math.pow(d, 1.35)) * K * (0.6 + 0.8 * rnd());
  const w = (1.1 + 3.2 * d) * K;
  const pts = blade(x, y, len, wind, w);
  stroke(pts, w, w * 0.2, [3 + 6 * (1 - d), 0, 1], 0.95);
  const lit = d < 0.04 ? 0.9 : (rnd() < 0.42 ? 0.25 + 0.55 * rnd() : 0);        // red rim light on a share of blades
  if (lit) stroke(pts.slice(2).map(([px, py]) => [px + 0.8 * K, py - 0.4 * K]), w * 0.45, w * 0.1, [150 + 60 * (1 - d), 11, 18], lit * (0.55 + 0.45 * (1 - d)));
}
if (!drawn) figure();

// ── write a 24-bit BMP (bottom-up), with a little dither against banding ──────
const stride = (W * 3 + 3) & ~3, size = 54 + stride * H, buf = Buffer.alloc(size);
buf.write('BM', 0); buf.writeUInt32LE(size, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(stride * H, 34);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 3, p = 54 + (H - 1 - y) * stride + x * 3, n = (hash(x, y) - 0.5) * 1.6;
  buf[p] = clamp(Math.round(img[o + 2] + n), 0, 255); buf[p + 1] = clamp(Math.round(img[o + 1] + n), 0, 255); buf[p + 2] = clamp(Math.round(img[o] + n), 0, 255);
}
fs.writeFileSync(out, buf);
