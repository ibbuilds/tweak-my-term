'use strict';
// Mask a screenshot down to the terminal windows: everything outside the given rects becomes a flat
// neutral grey, so a judge or a metric never sees wallpaper, bars or launchers.
// Rects are {x, y, w, h} in image pixels. Optional `width` rescales the image first (rects follow), so a
// reference and a shot can be compared at the same scale.
const R = require('./raster');

const GREY = [128, 128, 128];

function parseRects(v) {
  const list = Array.isArray(v) ? v : v && Array.isArray(v.rects) ? v.rects : null;
  if (!list) throw new Error('rects must be a JSON array of {x, y, w, h} (or {"rects": [...]})');
  return list.map((r, i) => {
    const o = { x: r && r.x, y: r && r.y, w: r && r.w, h: r && r.h };
    for (const k of ['x', 'y', 'w', 'h']) {
      if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) throw new Error(`rect ${i}: x, y, w, h must be numbers (got ${JSON.stringify(r)})`);
    }
    if (o.w <= 0 || o.h <= 0) throw new Error(`rect ${i}: w and h must be positive (got ${o.w}x${o.h})`);
    return o;
  });
}

function mask(img, rects, { width, fill = GREY } = {}) {
  if (!Array.isArray(rects) || !rects.length) throw new Error('mask needs at least one rect');
  rects = parseRects(rects);
  let src = img, sx = 1, sy = 1;
  if (width !== undefined) {
    if (!Number.isFinite(width) || width < 8) throw new Error(`width must be a number of at least 8, got ${width}`);
    const w = Math.round(width), h = Math.max(1, Math.round((img.height * w) / img.width));
    if (w !== img.width || h !== img.height) { src = R.resize(img, w, h); sx = src.width / img.width; sy = src.height / img.height; }
  }
  const out = R.create(src.width, src.height, [fill[0], fill[1], fill[2], 255]);
  const kept = rects.map((r, i) => {
    const x0 = Math.max(0, Math.round(r.x * sx)), y0 = Math.max(0, Math.round(r.y * sy));
    const x1 = Math.min(src.width, Math.round((r.x + r.w) * sx)), y1 = Math.min(src.height, Math.round((r.y + r.h) * sy));
    if (x1 <= x0 || y1 <= y0) throw new Error(`rect ${i} (${r.x},${r.y} ${r.w}x${r.h}) is outside the ${img.width}x${img.height} image`);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * src.width + x) * 4, a = src.data[o + 3] / 255;
        for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(src.data[o + c] * a + fill[c] * (1 - a));
      }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });
  return { image: out, rects: kept };
}

module.exports = { mask, parseRects, GREY };
