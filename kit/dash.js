'use strict';
// A card dashboard for one terminal pane (the bento look of tiling-WM rices, on any OS): script(cfg) returns the
// source of a node script that draws rounded, titled cards on a weighted grid with gaps, each hosting a widget:
//   fetch  user@host, os, kernel, uptime, shell, terminal, memory, cpu (+ an optional ascii logo)
//   clock  big pixel digits and the date        bonsai  a tree that grows above its pot
//   bars   live per-core cpu (or memory) bars    cmd     a command's output, refreshed every n seconds
//   swatch the terminal's 16 colors              text    fixed lines
// cfg: { accent, frame, fill, text, dim, gap, cols: [weights], rows: [weights], cards: [{ widget, at: [col, row],
// span: [cols, rows], title, ...widget options }] }. With fill set, cards are painted and the gaps show the
// terminal background (the wallpaper). It redraws in place every second, follows resizes (it also asks the
// terminal for its size, since ConPTY can report a stale one), and Ctrl+C restores the cursor.
// Test hooks: TMT_DASH_ONCE=1 prints one fully grown frame and exits; TMT_DASH_TIME fixes the clock;
// COLUMNS/LINES size the pane when stdout is not a tty.
const { parseColor } = require('./banner');
const { bonsaiTree } = require('./bonsai');

const WIDGETS = ['fetch', 'clock', 'bonsai', 'bars', 'cmd', 'swatch', 'text'];
const DEFAULTS = { accent: '#a6d189', frame: '#5c6670', fill: null, text: '#d8dee9', dim: '#7c8790', gap: 2 };

// Runs in the generated script: it must not reference anything outside itself but bonsaiTree.
function dashMain(cfg) {
  const os = require('os'), { execSync } = require('child_process');
  const once = process.env.TMT_DASH_ONCE === '1';
  const fg = (c) => `\x1b[38;2;${c[0]};${c[1]};${c[2]}m`;
  const ACC = fg(cfg.accent), FRAME = fg(cfg.frame), TEXT = fg(cfg.text), DIM = fg(cfg.dim);
  const FILL = cfg.fill ? `\x1b[48;2;${cfg.fill[0]};${cfg.fill[1]};${cfg.fill[2]}m` : '\x1b[49m';
  const BOLD_ACC = '\x1b[1m' + ACC;
  const now = () => (process.env.TMT_DASH_TIME ? new Date(process.env.TMT_DASH_TIME) : new Date());

  let asked = null; // the size the terminal reported to CSI 18t
  const size = () => ({
    cols: Math.max(30, (asked && asked.cols) || process.stdout.columns || Number(process.env.COLUMNS) || 100),
    rows: Math.max(10, (asked && asked.rows) || process.stdout.rows || Number(process.env.LINES) || 30),
  });

  // ---- grid: weights to cell ranges, with a margin and gaps
  function layout(cols, rows) {
    const gx = cfg.gap, gy = Math.max(1, Math.round(cfg.gap / 2));
    const split = (weights, start, total, g) => {
      const net = total - g * (weights.length - 1), sum = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      return weights.map((w, i) => {
        const a = start + Math.round((acc / sum) * net) + i * g;
        acc += w;
        return [a, start + Math.round((acc / sum) * net) + i * g - 1];
      });
    };
    const xs = split(cfg.cols, gx, cols - 1 - 2 * gx, gx), ys = split(cfg.rows, 1, rows - 2, gy);
    return cfg.cards.map((c) => {
      const [cx, cy] = c.at, [sx, sy] = c.span;
      return { card: c, x0: xs[cx][0], x1: xs[cx + sx - 1][1], y0: ys[cy][0], y1: ys[cy + sy - 1][1] };
    });
  }

  // ---- frame buffer: each cell [char, fg escape or '', inCard]
  let W = 0, H = 0, buf = [];
  const reset = (cols, rows) => { W = cols - 1; H = rows; buf = Array.from({ length: H }, () => Array.from({ length: W }, () => [' ', '', false])); };
  const put = (x, y, ch, esc) => { if (x >= 0 && x < W && y >= 0 && y < H) { buf[y][x][0] = ch; buf[y][x][1] = esc; } };
  const text = (x, y, s, esc, maxW) => { let i = 0; for (const ch of s) { if (maxW !== undefined && i >= maxW) break; put(x + i++, y, ch, esc); } return i; };
  const width = (s) => [...s].length;

  function frame(r) {
    for (let y = r.y0 + 1; y < r.y1; y++) for (let x = r.x0 + 1; x < r.x1; x++) if (buf[y] && buf[y][x]) buf[y][x][2] = true;
    for (let x = r.x0 + 1; x < r.x1; x++) { put(x, r.y0, '─', FRAME); put(x, r.y1, '─', FRAME); }
    for (let y = r.y0 + 1; y < r.y1; y++) { put(r.x0, y, '│', FRAME); put(r.x1, y, '│', FRAME); }
    put(r.x0, r.y0, '╭', FRAME); put(r.x1, r.y0, '╮', FRAME); put(r.x0, r.y1, '╰', FRAME); put(r.x1, r.y1, '╯', FRAME);
    const t = r.card.title ? ` ${r.card.title} ` : '';
    if (t && width(t) + 4 <= r.x1 - r.x0) text(r.x0 + 2, r.y0, t, BOLD_ACC);
  }

  // ---- widgets: each draws into its content box { x, y, w, h }
  const pad = (r, px, py) => {
    const w0 = r.x1 - r.x0 - 1, h0 = r.y1 - r.y0 - 1;
    const ppx = w0 > 24 ? px : Math.min(px, 1), ppy = h0 > 6 ? py : 0;
    return { x: r.x0 + 1 + ppx, y: r.y0 + 1 + ppy, w: Math.max(1, w0 - 2 * ppx), h: Math.max(1, h0 - 2 * ppy) };
  };

  const FONT = {
    0: ['111', '101', '101', '101', '111'], 1: ['110', '010', '010', '010', '010'], 2: ['111', '001', '111', '100', '111'],
    3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
    6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '001', '001', '001'], 8: ['111', '101', '111', '101', '111'],
    9: ['111', '101', '111', '001', '111'], ':': ['0', '1', '0', '1', '0'],
  };
  function clock(card, b) {
    const d = now(), p2 = (n) => String(n).padStart(2, '0');
    let hh = d.getHours();
    if (card.h12) hh = hh % 12 || 12;
    const s = `${p2(hh)}:${p2(d.getMinutes())}`;
    const date = card.date === false ? '' : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const glyphs = [...s].map((ch) => FONT[ch]);
    const pxW = glyphs.reduce((a, g) => a + g[0].length, 0) + glyphs.length - 1;
    const room = b.h - (date ? 2 : 0);
    let k = Math.min(Math.floor(b.w / pxW), Math.floor((room * 2) / 5));
    if (k < 1) {
      const y = b.y + Math.floor((b.h - (date ? 2 : 1)) / 2);
      text(b.x + Math.floor((b.w - s.length) / 2), y, s, BOLD_ACC);
      if (date && y + 2 < b.y + b.h) text(b.x + Math.floor((b.w - date.length) / 2), y + 2, date, ACC);
      return;
    }
    // pixels are k cols x k half-rows (square on screen): half blocks give twice the vertical resolution
    const rowsUsed = Math.ceil((5 * k) / 2), totalH = rowsUsed + (date ? 2 : 0);
    const x0 = b.x + Math.floor((b.w - pxW * k) / 2), y0 = b.y + Math.floor((b.h - totalH) / 2);
    const on = (px, half) => {
      let gx = 0;
      for (const g of glyphs) {
        const gw = g[0].length;
        if (px >= gx && px < gx + gw) return g[Math.floor(half / k)][px - gx] === '1';
        gx += gw + 1;
      }
      return false;
    };
    for (let ry = 0; ry < rowsUsed; ry++) {
      for (let cx = 0; cx < pxW * k; cx++) {
        const px = Math.floor(cx / k), top = 2 * ry, bot = 2 * ry + 1;
        const a = top < 5 * k && on(px, top), c = bot < 5 * k && on(px, bot);
        if (a || c) put(x0 + cx, y0 + ry, a && c ? '█' : a ? '▀' : '▄', ACC);
      }
    }
    if (date) text(b.x + Math.floor((b.w - date.length) / 2), y0 + rowsUsed + 1, date, ACC);
  }

  const LOGOS = {
    win32: ['████ ████', '████ ████', '', '████ ████', '████ ████'],
    darwin: ['     .:\'', ' __ :\'__', '/  `\'  `\\', '|       :', '\\  .--./', ' `\'    `'],
    linux: ['   .--.', '  |o_o |', '  |:_/ |', ' //   \\ \\', '(|     | )', '/\'\\_   _/`\\', '\\___)=(___/'],
  };
  function fetch(card, b) {
    const user = (() => { try { return os.userInfo().username; } catch { return 'user'; } })();
    const head = `${user}@${os.hostname()}`;
    const gib = (n) => (n / 1073741824).toFixed(1);
    const up = os.uptime(), upS = up >= 86400 ? `${Math.floor(up / 86400)}d ${Math.floor((up % 86400) / 3600)}h` : `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m`;
    const shell = card.shell || (process.env.SHELL || '').split(/[\\/]/).pop() || (process.platform === 'win32' ? 'pwsh' : 'sh');
    const term = card.term || process.env.TERM_PROGRAM || (process.env.WT_SESSION ? 'Windows Terminal' : '') || 'terminal';
    const osName = typeof os.version === 'function' ? os.version().replace(/^Darwin Kernel Version ([\d.]+).*/, 'macOS (Darwin $1)') : os.type();
    const all = {
      os: osName, kernel: os.release(), uptime: upS, shell, term,
      mem: `${gib(os.totalmem() - os.freemem())} / ${gib(os.totalmem())} GiB`,
      cpu: ((os.cpus()[0] || {}).model || '').replace(/\((R|TM)\)|CPU|@.*$|\s+Processor/gi, '').replace(/\s+/g, ' ').trim(),
    };
    const keys = card.keys || ['os', 'kernel', 'uptime', 'shell', 'term', 'mem'];
    const labelW = Math.max(...keys.map((k) => k.length));
    const logo = card.logo === false ? [] : card.logo || LOGOS[process.platform] || LOGOS.linux;
    const logoW = logo.length ? Math.max(...logo.map(width)) : 0;
    const showLogo = logoW && b.w >= logoW + 3 + labelW + 14;
    const tx = b.x + (showLogo ? logoW + 3 : 0), tw = b.x + b.w - tx;
    const lines = keys.length + 2;
    const y0 = b.y + Math.max(0, Math.floor((b.h - lines) / 2));
    if (showLogo) logo.forEach((l, i) => text(b.x, b.y + Math.max(0, Math.floor((b.h - logo.length) / 2)) + i, l, ACC));
    text(tx, y0, head, BOLD_ACC, tw);
    text(tx, y0 + 1, '─'.repeat(Math.min(width(head), tw)), DIM);
    keys.forEach((k, i) => {
      if (i + 2 >= b.h) return;
      const n = text(tx, y0 + 2 + i, k.padEnd(labelW + 2), ACC, tw);
      text(tx + n, y0 + 2 + i, String(all[k] !== undefined ? all[k] : ''), TEXT, tw - n);
    });
  }

  const trees = new Map();
  function bonsai(card, b, idx, t) {
    const key = `${idx}:${b.w}x${b.h}`;
    if (!trees.has(key)) trees.set(key, bonsaiTree(card.tree, b.w, b.h, card.seed));
    const tree = trees.get(key);
    for (const [x, y, ch, esc] of tree.stat) put(b.x + x, b.y + y, ch, esc);
    const n = once ? tree.plan.length : Math.min(tree.plan.length, Math.ceil((t / 6000) * tree.plan.length));
    for (let i = 0; i < n; i++) { const [x, y, ch, esc] = tree.plan[i]; put(b.x + x, b.y + y, ch, esc); }
    return n < tree.plan.length;
  }

  let prevCpu = null;
  const shown = new Map();
  function load() {
    const cpus = os.cpus().map((c) => ({ idle: c.times.idle, total: Object.values(c.times).reduce((a, v) => a + v, 0) }));
    const base = prevCpu || cpus.map(() => ({ idle: 0, total: 0 }));
    const out = cpus.map((c, i) => { const dt = c.total - base[i].total; return dt > 0 ? 1 - (c.idle - base[i].idle) / dt : 0; });
    prevCpu = cpus;
    return out;
  }
  let lastLoad = null;
  function bars(card, b, idx) {
    const target = card.source === 'mem' ? [1 - os.freemem() / os.totalmem()] : lastLoad || [];
    const minW = Math.min(card.width || 3, 3), maxN = Math.max(1, Math.floor((b.w + 1) / (minW + 1)));
    const want = Math.max(1, Math.min(card.count || target.length, maxN, target.length || 1));
    let vals = Array.from({ length: want }, (_, i) => {
      const grp = target.slice(Math.floor((i * target.length) / want), Math.floor(((i + 1) * target.length) / want));
      return grp.length ? grp.reduce((a, v) => a + v, 0) / grp.length : 0;
    });
    if (!vals.length) vals = [0];
    const prev = shown.get(idx) || vals;
    const cur = vals.map((v, i) => (once ? v : (prev[i] || 0) + (v - (prev[i] || 0)) * 0.4));
    shown.set(idx, cur);
    const n = cur.length, g = 1;
    const bw = Math.max(1, Math.min(card.width || 6, Math.floor((b.w - (n - 1) * g) / n)));
    const x0 = b.x + Math.floor((b.w - (n * bw + (n - 1) * g)) / 2);
    const EIGHTHS = ' ▁▂▃▄▅▆▇█';
    cur.forEach((v, i) => {
      const units = Math.max(1, Math.round(Math.max(0, Math.min(1, v)) * b.h * 8));
      for (let r = 0; r < b.h; r++) {
        const fill = Math.max(0, Math.min(8, units - r * 8));
        if (!fill) break;
        for (let c = 0; c < bw; c++) put(x0 + i * (bw + g) + c, b.y + b.h - 1 - r, EIGHTHS[fill], ACC);
      }
    });
  }

  // keep colors, bold, dim, italic and underline from a command; drop backgrounds and resets (the card owns them)
  function sgr(params) {
    const p = params === '' ? ['0'] : params.split(';'), out = [];
    for (let i = 0; i < p.length; i++) {
      const n = Number(p[i]);
      if (n === 38 && p[i + 1] === '5') { out.push(p.slice(i, i + 3).join(';')); i += 2; } else if (n === 38 && p[i + 1] === '2') { out.push(p.slice(i, i + 5).join(';')); i += 4; } else if (n === 48) i += p[i + 1] === '5' ? 2 : 4;
      else if (n === 0) out.push('22;23;24;39');
      else if ([1, 2, 3, 4, 22, 23, 24, 39].includes(n) || (n >= 30 && n <= 37) || (n >= 90 && n <= 97)) out.push(String(n));
    }
    return out.length ? `\x1b[${out.join(';')}m` : '';
  }
  const outputs = new Map();
  function cmd(card, b, idx) {
    const every = (card.every || 10) * 1000, got = outputs.get(idx);
    if (!got || Date.now() - got.at >= every) {
      let out;
      try { out = execSync(card.cmd, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'], shell: card.shell || true, windowsHide: true }); } catch (e) { out = String((e.stdout || '') + (e.stderr || e.message || '')); }
      outputs.set(idx, { at: Date.now(), lines: out.replace(/\r/g, '').replace(/\t/g, '    ').split('\n') });
    }
    const lines = outputs.get(idx).lines;
    for (let i = 0; i < Math.min(lines.length, b.h); i++) {
      let esc = TEXT, x = 0;
      const s = lines[i];
      for (let j = 0; j < s.length && x < b.w;) {
        if (s[j] === '\x1b') {
          const m = /^\x1b\[([0-9;]*)([A-Za-z])/.exec(s.slice(j));
          if (m) { if (m[2] === 'm') esc = TEXT + sgr(m[1]); j += m[0].length; continue; }
          j++; continue;
        }
        const ch = String.fromCodePoint(s.codePointAt(j));
        j += ch.length;
        if (ch >= ' ') put(b.x + x++, b.y + i, ch, esc);
      }
    }
  }

  function swatch(card, b) {
    const bw = Math.max(1, Math.floor(b.w / 8)), x0 = b.x + Math.floor((b.w - bw * 8) / 2);
    const rows = Math.max(1, Math.min(Math.floor(b.h / 2), 3)), y0 = b.y + Math.floor((b.h - rows * 2) / 2);
    for (let c = 0; c < 8; c++) {
      for (let r = 0; r < rows * 2; r++) {
        const esc = `\x1b[${r < rows ? 30 + c : 90 + c}m`;
        text(x0 + c * bw, y0 + r, '█'.repeat(bw), esc);
      }
    }
  }

  function textCard(card, b) {
    (card.lines || []).slice(0, b.h).forEach((l, i) => text(b.x, b.y + i, String(l), i === 0 && card.lines.length > 1 ? BOLD_ACC : TEXT, b.w));
  }

  // ---- draw
  const start = Date.now();
  function render() {
    const { cols, rows } = size();
    reset(cols, rows);
    let growing = false;
    layout(cols, rows).forEach((r, idx) => {
      if (r.y1 - r.y0 < 2 || r.x1 - r.x0 < 4) return;
      frame(r);
      const c = r.card;
      if (c.widget === 'clock') clock(c, pad(r, 2, 0));
      else if (c.widget === 'fetch') fetch(c, pad(r, 2, r.y1 - r.y0 - 1 >= (c.keys || [0, 0, 0, 0, 0, 0]).length + 4 ? 1 : 0));
      else if (c.widget === 'bonsai') growing = bonsai(c, pad(r, 1, 0), idx, Date.now() - start) || growing;
      else if (c.widget === 'bars') bars(c, pad(r, 2, 1), idx);
      else if (c.widget === 'cmd') cmd(c, pad(r, 2, 1), idx);
      else if (c.widget === 'swatch') swatch(c, pad(r, 2, 1));
      else if (c.widget === 'text') textCard(c, pad(r, 2, 1));
    });
    const lines = buf.map((row) => {
      let s = '', bg = null, cur = null;
      for (const [ch, esc, inCard] of row) {
        const want = inCard ? FILL : '\x1b[49m';
        if (want !== bg) { s += want; bg = want; }
        if (ch !== ' ' && esc !== cur) { s += '\x1b[22;23;24;39m' + esc; cur = esc; }
        s += ch;
      }
      return s + '\x1b[0m';
    });
    return { lines, growing };
  }

  lastLoad = load();
  if (once) {
    process.stdout.write(render().lines.join('\n') + '\n');
    return;
  }
  let timer = null;
  function tick() {
    lastLoad = load();
    const { lines, growing } = render();
    process.stdout.write('\x1b[H' + lines.map((l) => l + '\x1b[K').join('\n') + '\x1b[J');
    clearTimeout(timer);
    timer = setTimeout(tick, growing ? 60 : 1000);
  }
  const bye = () => { process.stdout.write('\x1b[0m\x1b[?25h\x1b[2J\x1b[H'); process.exit(0); };
  process.stdout.write('\x1b[?25l\x1b[2J');
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
  process.stdout.on('resize', () => { asked = null; process.stdout.write('\x1b[2J'); tick(); });
  if (process.stdin.isTTY) {
    // ConPTY can keep a stale size after a pane resize: ask the terminal (CSI 18t answers CSI 8;rows;cols t)
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (d) => {
      const s = d.toString('latin1');
      if (s.includes('\x03') || s === 'q') bye();
      const m = /\x1b\[8;(\d+);(\d+)t/.exec(s);
      if (m) {
        const next = { rows: Number(m[1]), cols: Number(m[2]) };
        if (!asked || next.rows !== asked.rows || next.cols !== asked.cols) { asked = next; process.stdout.write('\x1b[2J'); tick(); }
      }
    });
    setInterval(() => process.stdout.write('\x1b[18t'), 1500).unref();
    process.stdout.write('\x1b[18t');
  }
  tick();
}

function script(input = {}) {
  const c = { ...DEFAULTS, ...input };
  const cfg = {
    accent: parseColor(c.accent, 'accent color'), frame: parseColor(c.frame, 'frame color'), text: parseColor(c.text, 'text color'),
    dim: parseColor(c.dim, 'dim color'), fill: c.fill ? parseColor(c.fill, 'fill color') : null,
    gap: Number.isInteger(c.gap) && c.gap >= 0 && c.gap <= 8 ? c.gap : (() => { throw new Error(`gap must be a whole number from 0 to 8, got "${c.gap}"`); })(),
  };
  const weights = (w, what) => {
    if (!Array.isArray(w) || !w.length || w.some((n) => !(Number(n) > 0))) throw new Error(`${what} must be a list of positive weights, like [1, 2, 1]`);
    return w.map(Number);
  };
  cfg.cols = weights(c.cols, 'cols');
  cfg.rows = weights(c.rows, 'rows');
  if (!Array.isArray(c.cards) || !c.cards.length) throw new Error('cards must list at least one card');
  const taken = new Map();
  cfg.cards = c.cards.map((card, i) => {
    const name = `card ${i + 1} (${card.widget})`;
    if (!WIDGETS.includes(card.widget)) throw new Error(`card ${i + 1}: widget must be one of ${WIDGETS.join(', ')}, got "${card.widget}"`);
    const at = card.at || [0, 0], span = card.span || [1, 1];
    if (![...at, ...span].every(Number.isInteger) || span[0] < 1 || span[1] < 1 || at[0] < 0 || at[1] < 0 || at[0] + span[0] > cfg.cols.length || at[1] + span[1] > cfg.rows.length) {
      throw new Error(`${name} at [${at}] span [${span}] is outside the ${cfg.cols.length}x${cfg.rows.length} grid`);
    }
    for (let x = at[0]; x < at[0] + span[0]; x++) {
      for (let y = at[1]; y < at[1] + span[1]; y++) {
        if (taken.has(`${x},${y}`)) throw new Error(`${name} and ${taken.get(`${x},${y}`)} overlap at cell [${x},${y}]`);
        taken.set(`${x},${y}`, name);
      }
    }
    const out = { widget: card.widget, at, span, title: card.title ? String(card.title).replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, 40) : '' };
    if (card.widget === 'cmd') {
      if (!card.cmd || typeof card.cmd !== 'string') throw new Error(`${name}: a cmd card needs "cmd", the command whose output it shows`);
      Object.assign(out, { cmd: card.cmd, every: Number(card.every) > 0 ? Number(card.every) : 10, shell: card.shell });
    }
    if (card.widget === 'clock') Object.assign(out, { h12: Boolean(card.h12), date: card.date !== false });
    if (card.widget === 'fetch') Object.assign(out, { keys: card.keys, logo: card.logo, shell: card.shell, term: card.term });
    if (card.widget === 'bars') Object.assign(out, { source: card.source === 'mem' ? 'mem' : 'cpu', count: card.count, width: card.width });
    if (card.widget === 'text') out.lines = [].concat(card.lines || []).map(String);
    if (card.widget === 'bonsai') {
      const lighten = (rgb, f) => rgb.map((v) => Math.round(v + (255 - v) * f));
      out.seed = Number.isInteger(card.seed) ? card.seed : Math.floor(Math.random() * 1e6);
      out.tree = {
        trunk: parseColor(card.trunk || '#d4a65a', 'trunk color'),
        leaves: card.leaves ? [].concat(card.leaves).map((l) => parseColor(l, 'leaf color')) : [cfg.accent, lighten(cfg.accent, 0.3)],
        pot: parseColor(card.pot || c.dim, 'pot color'),
        message: '',
      };
    }
    return out;
  });
  return `'use strict';\n// Terminal card dashboard (generated by tmt art dash): run it with \`node dash.js\` (q or Ctrl+C quits).\n${bonsaiTree.toString()}\n(${dashMain.toString()})(${JSON.stringify(cfg)});\n`;
}

module.exports = { script, WIDGETS };
