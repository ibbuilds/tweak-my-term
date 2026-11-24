'use strict';
// Deterministic similarity metrics between a reference and a result screenshot, both already masked to
// the terminal windows (kit/mask.js). Zero dependencies. See docs/redesign-plan.md section 6.4.
//
//   layout     count match + mean IoU of the window boxes. Boxes are normalized to each image's own frame
//              (x/width, y/height), paired by optimal assignment, and the sum of IoUs is divided by the
//              larger window count, so a missing or extra window costs.
//   palette    per paired window: k-means (k=5) in CIE Lab, then the share-weighted mean nearest-color
//              CIEDE2000 distance in both directions. The reported dE is the median over windows.
//   background per paired window: the median color (Lab), CIEDE2000 between the two. bgdE is the median.
//   structure  SSIM of each window as 128x128 grayscale, mean over windows. Informational only.
//
// Without rects the whole image is one window (mask-grey pixels are ignored) and layout is not computed.
const R = require('./raster');
const { srgbToLinear } = require('./color');

const MASK_GREY = 128;
const K = 5;
const MAX_SAMPLES = 4096;
const FLOORS = { iou: 0.7, dE: 12 };

// ---------------------------------------------------------------- color

function rgbToLab(r, g, b) {
  const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b);
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => ((r * 180) / Math.PI + 360) % 360;

// CIEDE2000 between two Lab colors [L, a, b] (Sharma, Wu, Dalal 2005).
function deltaE2000(l1, l2) {
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const Cb7 = Math.pow(Cb, 7), G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + Math.pow(25, 7))));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = C1p === 0 ? 0 : deg(Math.atan2(b1, a1p)), h2p = C2p === 0 ? 0 : deg(Math.atan2(b2, a2p));
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp;
  if (C1p * C2p === 0) hbp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
  else hbp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp)) + 0.32 * Math.cos(rad(3 * hbp + 6)) - 0.2 * Math.cos(rad(4 * hbp - 63));
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Cbp7 = Math.pow(Cbp, 7), Rc = 2 * Math.sqrt(Cbp7 / (Cbp7 + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  const x = dLp / Sl, y = dCp / Sc, z = dHp / Sh;
  return Math.sqrt(Math.max(0, x * x + y * y + z * z + Rt * y * z));
}

const d76 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ---------------------------------------------------------------- boxes

function iou(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (a.w * a.h + b.w * b.h - inter);
}

// Square assignment problem (Hungarian, O(n^3)); returns the column chosen for each row.
function hungarian(cost) {
  const n = cost.length;
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const col = new Array(n).fill(0);
  for (let j = 1; j <= n; j++) col[p[j] - 1] = j - 1;
  return col;
}

// Pairs ref boxes with shot boxes to maximize total IoU (ties broken by center distance).
// Returns min(n, m) pairs [{ref, shot, iou}] sorted by ref index.
function assign(refBoxes, shotBoxes) {
  const n = Math.max(refBoxes.length, shotBoxes.length);
  if (!n || !refBoxes.length || !shotBoxes.length) return [];
  const cost = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    if (i >= refBoxes.length || j >= shotBoxes.length) return 1;
    const a = refBoxes[i], b = shotBoxes[j];
    return 1 - iou(a, b) + 0.001 * Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
  }));
  const col = hungarian(cost);
  const pairs = [];
  for (let i = 0; i < refBoxes.length; i++) if (col[i] < shotBoxes.length) pairs.push({ ref: i, shot: col[i], iou: iou(refBoxes[i], shotBoxes[col[i]]) });
  return pairs;
}

const norm = (r, img) => ({ x: r.x / img.width, y: r.y / img.height, w: r.w / img.width, h: r.h / img.height });

function clampRect(r, img, label) {
  const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y));
  const x1 = Math.min(img.width, Math.round(r.x + r.w)), y1 = Math.min(img.height, Math.round(r.y + r.h));
  if (x1 <= x0 || y1 <= y0) throw new Error(`${label} rect (${r.x},${r.y} ${r.w}x${r.h}) is outside the ${img.width}x${img.height} image`);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------- window statistics

// Lab samples on a regular grid inside rect (at most MAX_SAMPLES). skipGrey drops mask-grey pixels.
function samples(img, rect, skipGrey) {
  const step = Math.max(1, Math.ceil(Math.sqrt((rect.w * rect.h) / MAX_SAMPLES)));
  const out = [];
  for (let y = rect.y; y < rect.y + rect.h; y += step) {
    for (let x = rect.x; x < rect.x + rect.w; x += step) {
      const o = (y * img.width + x) * 4, r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
      if (skipGrey && r === MASK_GREY && g === MASK_GREY && b === MASK_GREY) continue;
      out.push(rgbToLab(r, g, b));
    }
  }
  return out;
}

// Deterministic k-means in Lab. Seeds come from the most populated coarse Lab bins that are far apart.
function kmeans(labs, k = K) {
  if (!labs.length) return [];
  const bins = new Map();
  for (const p of labs) {
    const key = `${Math.floor(p[0] / 8)},${Math.floor((p[1] + 128) / 8)},${Math.floor((p[2] + 128) / 8)}`;
    const e = bins.get(key) || { n: 0, s: [0, 0, 0] };
    e.n++; e.s[0] += p[0]; e.s[1] += p[1]; e.s[2] += p[2];
    bins.set(key, e);
  }
  const order = [...bins.entries()].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).map(([, e]) => e.s.map((v) => v / e.n));
  let centers = [];
  for (const c of order) {
    if (centers.length === k) break;
    if (centers.every((q) => d76(q, c) >= 10)) centers.push(c);
  }
  let counts = [];
  for (let it = 0; it < 12; it++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of labs) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < centers.length; i++) { const d = d76(p, centers[i]); if (d < bd) { bd = d; best = i; } }
      const s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    counts = sums.map((s) => s[3]);
    centers = sums.map((s, i) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[i]));
    if (it === 11) break;
  }
  const total = labs.length;
  return centers.map((lab, i) => ({ lab, share: counts[i] / total })).filter((c) => c.share > 0).sort((a, b) => b.share - a.share);
}

// Share-weighted mean distance from each color of one set to its nearest color in the other, both ways.
function paletteDistance(A, B) {
  if (!A.length || !B.length) return NaN;
  const one = (P, Q) => P.reduce((s, c) => s + c.share * Math.min(...Q.map((q) => deltaE2000(c.lab, q.lab))), 0) / P.reduce((s, c) => s + c.share, 0);
  return (one(A, B) + one(B, A)) / 2;
}

const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const medianLab = (labs) => [0, 1, 2].map((i) => median(labs.map((p) => p[i])));

function gray128(img, rect) {
  const crop = R.create(rect.w, rect.h);
  for (let r = 0; r < rect.h; r++) {
    const s = ((rect.y + r) * img.width + rect.x) * 4;
    crop.data.set(img.data.subarray(s, s + rect.w * 4), r * rect.w * 4);
  }
  const small = R.resize(crop, 128, 128);
  const g = new Float64Array(128 * 128);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * small.data[i * 4] + 0.587 * small.data[i * 4 + 1] + 0.114 * small.data[i * 4 + 2];
  return g;
}

// Mean SSIM over 8x8 windows (stride 4) of two 128x128 gray images.
function ssim(a, b, n = 128) {
  const C1 = Math.pow(0.01 * 255, 2), C2 = Math.pow(0.03 * 255, 2), W = 8;
  let sum = 0, cnt = 0;
  for (let y = 0; y + W <= n; y += 4) {
    for (let x = 0; x + W <= n; x += 4) {
      let ma = 0, mb = 0;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { ma += a[(y + j) * n + x + i]; mb += b[(y + j) * n + x + i]; }
      ma /= W * W; mb /= W * W;
      let va = 0, vb = 0, cov = 0;
      for (let j = 0; j < W; j++) {
        for (let i = 0; i < W; i++) {
          const da = a[(y + j) * n + x + i] - ma, db = b[(y + j) * n + x + i] - mb;
          va += da * da; vb += db * db; cov += da * db;
        }
      }
      va /= W * W - 1; vb /= W * W - 1; cov /= W * W - 1;
      sum += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      cnt++;
    }
  }
  return sum / cnt;
}

// ---------------------------------------------------------------- score

const r3 = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 1000) / 1000);

function score(ref, shot, { refRects, shotRects } = {}) {
  if (Boolean(refRects) !== Boolean(shotRects)) throw new Error('give both refRects and shotRects, or neither');
  const useRects = Boolean(refRects);
  if (useRects && (!refRects.length || !shotRects.length)) throw new Error('rects must list at least one window');
  const rr = useRects ? refRects.map((r) => clampRect(r, ref, 'reference')) : [{ x: 0, y: 0, w: ref.width, h: ref.height }];
  const sr = useRects ? shotRects.map((r) => clampRect(r, shot, 'result')) : [{ x: 0, y: 0, w: shot.width, h: shot.height }];

  let layout = null, pairs;
  if (useRects) {
    pairs = assign(rr.map((r) => norm(r, ref)), sr.map((r) => norm(r, shot)));
    const iouSum = pairs.reduce((s, p) => s + p.iou, 0);
    layout = {
      refCount: rr.length, shotCount: sr.length, countMatch: rr.length === sr.length,
      iou: r3(iouSum / Math.max(rr.length, sr.length)),
      pairs: pairs.map((p) => ({ ref: p.ref, shot: p.shot, iou: r3(p.iou) })),
    };
  } else pairs = [{ ref: 0, shot: 0, iou: null }];

  const pal = [], bg = [], st = [];
  for (const p of pairs) {
    let a = samples(ref, rr[p.ref], !useRects), b = samples(shot, sr[p.shot], !useRects);
    if (!a.length) a = samples(ref, rr[p.ref], false);
    if (!b.length) b = samples(shot, sr[p.shot], false);
    pal.push({ ref: p.ref, shot: p.shot, dE: r3(paletteDistance(kmeans(a), kmeans(b))) });
    bg.push({ ref: p.ref, shot: p.shot, dE: r3(deltaE2000(medianLab(a), medianLab(b))) });
    st.push({ ref: p.ref, shot: p.shot, ssim: r3(ssim(gray128(ref, rr[p.ref]), gray128(shot, sr[p.shot]))) });
  }
  const palDE = r3(median(pal.map((w) => w.dE))), bgDE = r3(median(bg.map((w) => w.dE)));
  const ss = r3(st.reduce((s, w) => s + w.ssim, 0) / st.length);
  const iouV = layout ? layout.iou : null;
  const floors = {
    iou: iouV === null ? null : iouV >= FLOORS.iou,
    paletteDE: palDE <= FLOORS.dE,
  };
  floors.ok = floors.iou === null ? null : floors.iou && floors.paletteDE;
  return {
    layout,
    palette: { dE: palDE, windows: pal },
    background: { dE: bgDE, windows: bg },
    structure: { ssim: ss, windows: st },
    metrics: { iou: iouV, dE: palDE, bgdE: bgDE, ssim: ss },
    floors,
  };
}

// ---------------------------------------------------------------- rubric arithmetic (section 6.3)

const WEIGHTS = { composition: 3, frame: 2, surface: 2, palette: 3, type: 2, content: 3, focal: 2, prompt: 1, gestalt: 3 };

// A score is a number or {score}; null, undefined or "na" means not applicable.
function scoreOf(v) {
  const s = v && typeof v === 'object' ? v.score : v;
  return typeof s === 'number' && Number.isFinite(s) ? s : null;
}

// Weighted mean over the applicable elements (an N/A element's weight is redistributed).
function weighted(scores) {
  let sum = 0, w = 0;
  for (const [k, wt] of Object.entries(WEIGHTS)) {
    const s = scoreOf(scores[k]);
    if (s === null) continue;
    sum += s * wt; w += wt;
  }
  return w ? Math.round((sum / w) * 1000) / 1000 : null;
}

// Pass: weighted >= 4.0, no element < 3, gestalt >= 4, layout IoU >= 0.70 and palette dE <= 12.
function verdict(scores, metrics = {}) {
  const wm = weighted(scores), reasons = [];
  if (wm === null || wm < 4) reasons.push(`weighted mean ${wm} < 4.0`);
  for (const k of Object.keys(WEIGHTS)) {
    const s = scoreOf(scores[k]);
    if (s !== null && s < 3) reasons.push(`${k} ${s} < 3`);
  }
  const g = scoreOf(scores.gestalt);
  if (g === null || g < 4) reasons.push(`gestalt ${g} < 4`);
  if (typeof metrics.iou !== 'number') reasons.push('layout IoU not measured');
  else if (metrics.iou < FLOORS.iou) reasons.push(`layout IoU ${metrics.iou} < ${FLOORS.iou}`);
  if (typeof metrics.dE !== 'number') reasons.push('palette dE not measured');
  else if (metrics.dE > FLOORS.dE) reasons.push(`palette dE ${metrics.dE} > ${FLOORS.dE}`);
  return { weighted: wm, pass: reasons.length === 0, reasons };
}

// Judge and metrics contradict each other: composition >= 4 with IoU < 0.5, or palette >= 4 with dE > 20.
function disagree(scores, metrics = {}) {
  const out = [];
  if (scoreOf(scores.composition) >= 4 && typeof metrics.iou === 'number' && metrics.iou < 0.5) out.push('composition');
  if (scoreOf(scores.palette) >= 4 && typeof metrics.dE === 'number' && metrics.dE > 20) out.push('palette');
  return out;
}

module.exports = { score, deltaE2000, rgbToLab, iou, assign, kmeans, ssim, WEIGHTS, FLOORS, weighted, verdict, disagree };
