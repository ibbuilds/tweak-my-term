'use strict';
// Sixel encoder: any image -> a DEC sixel string that Windows Terminal (1.22+), WezTerm,
// foot, mlterm and others draw inline. Used for real art in fetch panes and banners
// (fastfetch logo type "raw", or `cat art.six`).
//
//   encode(img, { colors = 128 }) -> string     img = { width, height, data: RGBA }
//
// Colors are reduced with median cut. Pixels with alpha < 128 stay unset (transparent,
// the terminal background shows through).

/** Median cut over opaque pixels -> up to n [r,g,b] colors. */
function palette(img, n) {
  const px = [];
  const d = img.data;
  const step = Math.max(1, Math.floor((img.width * img.height) / 60000)); // sample big images
  for (let i = 0; i < img.width * img.height; i += step) if (d[i * 4 + 3] >= 128) px.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
  if (!px.length) return [];
  let boxes = [px];
  while (boxes.length < n) {
    let bi = -1, bestRange = 0, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255, hi = 0;
        for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; }
        if (hi - lo > bestRange) { bestRange = hi - lo; bi = i; bestCh = c; }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((p, q) => p[bestCh] - q[bestCh]);
    const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes.map((b) => [0, 1, 2].map((c) => Math.round(b.reduce((s, p) => s + p[c], 0) / b.length)));
}

function nearest(pal, r, g, b, cache) {
  const key = (r << 16) | (g << 8) | b;
  let k = cache.get(key);
  if (k !== undefined) return k;
  let best = Infinity;
  for (let i = 0; i < pal.length; i++) {
    const p = pal[i];
    const dd = (p[0] - r) ** 2 * 2 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 3;
    if (dd < best) { best = dd; k = i; }
  }
  cache.set(key, k);
  return k;
}

const rle = (ch, n) => (n > 3 ? `!${n}${ch}` : ch.repeat(n));

function encode(img, { colors = 128 } = {}) {
  const { width: w, height: h, data: d } = img;
  const pal = palette(img, Math.max(2, Math.min(256, colors)));
  const idx = new Int16Array(w * h).fill(-1);
  const cache = new Map();
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 128) idx[i] = nearest(pal, d[i * 4], d[i * 4 + 1], d[i * 4 + 2], cache);

  let out = `\x1bP0;1;0q"1;1;${w};${h}`;
  pal.forEach((p, i) => { out += `#${i};2;${p.map((v) => Math.round((v * 100) / 255)).join(';')}`; });
  for (let y0 = 0; y0 < h; y0 += 6) {
    if (y0) out += '-';
    const used = new Set();
    for (let y = y0; y < Math.min(h, y0 + 6); y++) for (let x = 0; x < w; x++) if (idx[y * w + x] >= 0) used.add(idx[y * w + x]);
    let first = true;
    for (const c of used) {
      if (!first) out += '$';
      first = false;
      let line = '', prev = '', run = 0;
      for (let x = 0; x < w; x++) {
        let bits = 0;
        for (let k = 0; k < 6 && y0 + k < h; k++) if (idx[(y0 + k) * w + x] === c) bits |= 1 << k;
        const ch = String.fromCharCode(63 + bits);
        if (ch === prev) run++;
        else { if (run) line += rle(prev, run); prev = ch; run = 1; }
      }
      if (prev !== '?') line += rle(prev, run); // trailing empty columns need not be sent
      out += `#${c}${line}`;
    }
  }
  return out + '\x1b\\';
}

module.exports = { encode, palette };
