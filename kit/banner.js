'use strict';
// Pixel-font banner as ANSI text: a 5x7 font, two columns per pixel, a horizontal truecolor
// gradient across N stops, an optional dithered shadow and a tagline line.
//   render('NEON\nSUNSET', { stops: ['#f468c7', '#9b6bff', '#00dfe8'], shadow: '#5a3c8c', tagline: 'aesthetic terminal' })
// Rows: 7 per text line (x scale), plus 1 per text line (x scale) when a shadow is drawn,
// since the shadow falls one pixel below the glyph; plus 1 for the tagline.

const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
  ',': ['00000', '00000', '00000', '00000', '00000', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ':': ['00000', '00100', '00000', '00000', '00000', '00100', '00000'],
  '\'': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '/': ['00001', '00001', '00010', '00100', '01000', '10000', '10000'],
};

function parseColor(c, what) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) throw new Error(`${what || 'color'} must be a #RRGGBB color, got "${c}"`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}

// t in 0..1 across the stops, linear between neighbours
function gradient(stops, t) {
  if (stops.length === 1) return stops[0];
  const s = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(s)), f = s - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}

const fg = ([r, g, b]) => `\x1b[38;2;${r};${g};${b}m`;
const RESET = '\x1b[0m';

function render(text, opts = {}) {
  const stops = (opts.stops && opts.stops.length ? opts.stops : ['#ffffff']).map((c) => parseColor(c, 'stop'));
  const shadow = opts.shadow ? parseColor(opts.shadow, 'shadow') : null;
  const scale = Math.max(1, Math.min(8, Math.floor(opts.scale) || 1));
  const pad = ' '.repeat(Math.max(0, opts.indent === undefined ? 2 : Math.floor(opts.indent)));
  const tag = opts.tagline ? String(opts.tagline) : null;
  const tagColor = opts.taglineColor ? parseColor(opts.taglineColor, 'tagline color') : stops[stops.length - 1];

  const lines = String(text).split('\n').map((l) => [...l.toUpperCase()]);
  const widthPx = Math.max(1, ...lines.map((l) => l.length * 6 - 1)); // glyph pixels, without the trailing gap
  const cell = 2 * scale;
  const out = [];

  for (const chars of lines) {
    const grid = Array.from({ length: 7 }, (_, y) => chars.map((c) => (FONT[c] || FONT[' '])[y] + '0').join(''));
    const cols = chars.length * 6;
    for (let y = 0; y < (shadow ? 8 : 7); y++) {
      let s = pad;
      for (let x = 0; x < cols; x++) {
        const on = y < 7 && grid[y][x] === '1';
        if (on) s += fg(gradient(stops, widthPx > 1 ? x / (widthPx - 1) : 0)) + '█'.repeat(cell);
        else if (shadow && y > 0 && x > 0 && grid[y - 1][x - 1] === '1') s += fg(shadow) + '░'.repeat(cell);
        else s += ' '.repeat(cell);
      }
      const row = s + RESET;
      for (let k = 0; k < scale; k++) out.push(row);
    }
  }
  if (tag !== null) out.push(`${pad}${fg(tagColor)}${tag}${RESET}`);
  return out.join('\n') + '\n';
}

module.exports = { render, FONT, parseColor, gradient };
