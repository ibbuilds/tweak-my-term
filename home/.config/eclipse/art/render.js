// ECLIPSE ASCII art. Called by build.ps1; never touches the original wallpaper.
//
//   node render.js cross [cols rows]        > sigil.txt    Templar cross pattée, coloured ASCII (dossier logo)
//   node render.js wall in.bmp cols rows    > wall.json    the wallpaper as an ASCII character grid
//                                                         (build.ps1 draws it into eclipse-wall.png)
//
// Same look for both: a density ramp of plain ASCII, coloured along a blood-red ramp.
const fs = require('fs');

const CHARS = " .'`,:;-~=+*x%#@";                   // density ramp, sparse -> dense
const ramp = (stops) => (t) => {
  t = Math.max(0, Math.min(1, t)); let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [t0, c0] = stops[i], [t1, c1] = stops[i + 1], f = (t - t0) / (t1 - t0);
  return c0.map((v, j) => Math.round(v + (c1[j] - v) * f));
};
// blood red, maroon -> crimson -> blood -> ember (still red, never pink/orange)
const EMBER = ramp([[0, [34, 2, 5]], [0.35, [104, 7, 13]], [0.65, [176, 13, 21]], [0.88, [220, 26, 31]], [1, [246, 54, 50]]]);
// deterministic per-cell noise in [0,1)
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const readBmp = (f) => {
  const b = fs.readFileSync(f), off = b.readUInt32LE(10), W = b.readInt32LE(18), H0 = b.readInt32LE(22), H = Math.abs(H0);
  const stride = (W * 3 + 3) & ~3, lum = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = off + (H0 > 0 ? H - 1 - y : y) * stride + x * 3;
    lum[y * W + x] = Math.max(b[o], b[o + 1], b[o + 2]) / 255;
  }
  return { W, H, lum };
};

const mode = process.argv[2];
if (mode === 'cross') {
  // Cross pattée, same silhouette as the tab icon: flared arms, narrow neck.
  // 24 x 12 cells: the height of the dossier text, about square in the terminal.
  // All blood red: a bright outline lit from the top-left, darker enamel in a few
  // tones that get denser toward each arm's spine, a bright core.
  const cols = +process.argv[3] || 24, rows = +process.argv[4] || 12;
  const NECK = 0.26, AW = (a) => NECK + (0.66 - NECK) * Math.pow(a, 1.8);
  const sdf = (x, y) => {                             // >0 inside, ~distance to the edge
    const ax = Math.abs(x), ay = Math.abs(y), a = Math.max(ax, ay), b = Math.min(ax, ay);
    return Math.min(0.97 - a, AW(a) - b);
  };
  // pass 1: shape -> glyph + colour per cell
  const G = Array.from({ length: rows }, () => Array(cols + 1).fill(null));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let cov = 0, dsum = 0, lx = 0, ly = 0;            // 4x4 supersampling per cell
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = ((c + (i + 0.5) / 4) / cols) * 2 - 1, y = ((r + (j + 0.5) / 4) / rows) * 2 - 1;
      const d = sdf(x * 1.02, y * 1.02);
      if (d > 0) { cov++; dsum += d; lx += x; ly += y; }
    }
    const f = cov / 16;
    if (f < 0.3) continue;
    const d = dsum / cov, x = lx / cov, y = ly / cov;
    const lit = Math.max(0, Math.min(1, 0.5 - 0.45 * (x + y)));   // light from the top-left
    const rc = Math.hypot(x, y);
    const n = hash(Math.abs(2 * c - cols + 1), Math.abs(2 * r - rows + 1)) - 0.5;   // symmetric noise
    const top = 1 - (y + 1) / 2;                      // light also falls from above
    let g, t;
    if (f < 1 || d < 0.075) {                         // rim: bright lit edge, deep shadow edge
      g = f > 0.7 ? '#' : f > 0.45 ? '*' : '+'; t = 0.74 + 0.2 * lit + 0.06 * top;
    } else if (rc < 0.11) { g = '@'; t = 1; }         // core
    else if (rc < 0.2) { g = 'O'; t = 0.86; }         // ring
    else if (rc < 0.26) { g = '-'; t = 0.16; }         // dark collar around the medallion
    else {                                            // enamel: one smooth gradient, darker at the rim
      const v = Math.min(1, Math.max(0, (d - 0.075) * 3.4));
      g = v < 0.25 ? '-' : v < 0.5 ? ':' : v < 0.78 ? '+' : 'x';
      t = 0.14 + 0.46 * v + 0.1 * lit + 0.06 * top + 0.03 * n;
    }
    G[r][c] = [g, 0.93 * Math.min(1, t)];   // 0.93: a touch below full glow
  }
  let out = '';
  for (let r = 0; r < rows; r++) {
    let line = '', last = '';
    for (let c = 0; c <= cols; c++) {
      if (!G[r][c]) { line += ' '; continue; }
      const code = `\x1b[38;2;${EMBER(G[r][c][1]).join(';')}m`;
      if (code !== last) { line += code; last = code; }
      line += G[r][c][0];
    }
    out += line.replace(/ +$/, '') + '\x1b[0m\n';
  }
  process.stdout.write(out);
} else if (mode === 'wall') {
  const { W, H, lum } = readBmp(process.argv[3]), cols = +process.argv[4], rows = +process.argv[5];
  const cw = W / cols, chh = H / rows, cell = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let sum = 0, mx = 0, n = 0;
    for (let y = Math.floor(r * chh); y < Math.floor((r + 1) * chh); y++)
      for (let x = Math.floor(c * cw); x < Math.floor((c + 1) * cw); x++) { const v = lum[y * W + x]; sum += v; n++; if (v > mx) mx = v; }
    cell[r * cols + c] = 0.5 * sum / n + 0.5 * mx;
  }
  const sorted = Array.from(cell).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.06)], hi = sorted[Math.floor(sorted.length * 0.995)];
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const v = Math.pow(Math.max(0, Math.min(1, (cell[r * cols + c] - lo) / (hi - lo))), 0.7);
      const k = Math.floor(v * CHARS.length);
      if (k < 1) { row.push(null); continue; }
      // colour: brightness picks maroon -> ember, plus a little per-glyph variation
      // so large areas shimmer instead of looking flat
      const t = Math.max(0, Math.min(1, 0.2 + 0.6 * v + 0.12 * (hash(c, r) - 0.5)));
      row.push([CHARS[Math.min(CHARS.length - 1, k)], ...EMBER(t), +v.toFixed(2)]);
    }
    lines.push(row);
  }
  process.stdout.write(JSON.stringify(lines));
}
