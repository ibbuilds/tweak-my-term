'use strict';
// A standalone bonsai pane (cbonsai for any OS): script({ trunk, leaves, pot, seed, message }) returns the
// source of a zero-dependency node script. Write it to a file and run `node bonsai.js` in a pane: a seeded
// ASCII tree grows step by step above a pot, sized to the pane, then stays; after ten minutes it regrows
// with the next seed. It redraws in place (no scrolling), hides the cursor and re-centers on resize.
// Env hooks for tests: TMT_BONSAI_ONCE=1 prints the grown tree once and exits; TMT_BONSAI_SEED overrides the
// seed; TMT_BONSAI_FRAMES=n draws n growth frames and exits; COLUMNS/LINES size the pane when stdout is not a tty.
const { parseColor } = require('./banner');

const DEFAULTS = { trunk: '#9c6b3f', leaves: ['#3fa34d', '#7bd88f', '#b5e48c'], pot: '#a0522d' };

// Runs in the generated script: it must not reference anything outside itself.
function bonsaiMain(cfg) {
  const once = process.env.TMT_BONSAI_ONCE === '1';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fg = (c) => `\x1b[38;2;${c[0]};${c[1]};${c[2]}m`;
  const shade = (c, f) => c.map((v) => clamp(Math.round(v * f), 0, 255));
  const woodEsc = fg(cfg.trunk), potEsc = fg(cfg.pot), msgEsc = fg([110, 110, 110]);
  const leafEsc = cfg.leaves.map(fg), darkEsc = cfg.leaves.map((c) => fg(shade(c, 0.72))), lightEsc = cfg.leaves.map((c) => fg(shade(c, 1.18)));
  const LEAF = '&&&&&&**%%@';

  const size = () => ({
    cols: Math.max(12, process.stdout.columns || Number(process.env.COLUMNS) || 60),
    rows: Math.max(6, process.stdout.rows || Number(process.env.LINES) || 20),
  });

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // The pot and message (stat) and the growth order of every wood and leaf cell (plan), for one pane size and seed.
  function build(cols, rows, seed) {
    const rnd = mulberry32(seed);
    const R = (n) => Math.floor(rnd() * n);
    const stat = [], plan = [];
    const msg = cfg.message ? [...cfg.message].slice(0, cols - 2) : [];
    const msgRows = msg.length ? 1 : 0;
    let potW = clamp(Math.floor(cols / 4), 7, 15);
    if ((cols - potW) % 2) potW -= 1;
    const potLeft = Math.floor((cols - potW) / 2), potTop = rows - msgRows - 2, baseY = potTop - 1;
    const x0 = potLeft + Math.floor(potW / 2);
    const text = (x, y, s, esc) => [...s].forEach((ch, i) => { if (ch !== ' ') stat.push([x + i, y, ch, esc]); });
    text(potLeft, potTop, '╭' + '─'.repeat(potW - 2) + '╮', potEsc);
    text(potLeft + 1, potTop + 1, '╰' + '_'.repeat(potW - 4) + '╯', potEsc);
    if (msg.length) text(Math.floor((cols - msg.length) / 2), rows - 1, msg.join(''), msgEsc);

    const wood = new Set();
    const inTree = (x, y) => x >= 1 && x <= cols - 2 && y >= 0 && y <= baseY;
    const putWood = (x, y, ch) => { if (inTree(x, y)) { wood.add(y * cols + x); plan.push([x, y, ch, woodEsc]); } };
    const pickLeaf = () => {
      const i = R(leafEsc.length), r = rnd();
      return r < 0.62 ? leafEsc[i] : r < 0.82 ? darkEsc[i] : lightEsc[i];
    };
    const putLeaf = (x, y) => {
      if (!inTree(x, y) || wood.has(y * cols + x)) return;
      plan.push([x, y, LEAF[R(LEAF.length)], pickLeaf()]);
    };

    const S = Math.min(baseY + 1, Math.floor(cols * 0.5));
    const L0 = Math.max(4, Math.round(S * 0.7));
    const baseRx = clamp(Math.round(S / 9) + 1, 2, 5);
    const cluster = (x, y, rx) => {
      const ry = Math.max(1, Math.round(rx / 2));
      const cy = ry >= 2 ? y - 1 : y;
      for (let oy = -ry; oy <= ry; oy++) {
        for (let ox = -rx; ox <= rx; ox++) {
          const d = (ox * ox) / (rx * rx) + (oy * oy) / (ry * ry);
          if (d <= 1.05 + (rnd() - 0.5) * 0.6 && rnd() < 0.86) putLeaf(x + ox, cy + oy);
        }
      }
    };
    const sprinkle = (x, y) => {
      for (const [ox, oy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]]) if (rnd() < 0.45) putLeaf(x + ox, y + oy);
    };
    const glyph = (dx, dy) => (dy < 0 ? (dx < 0 ? '\\' : dx > 0 ? '/' : '|') : dx === 0 ? '|' : '_');

    // thick base: roots flare out, then the trunk narrows as it climbs
    putWood(x0 - 2, baseY, '_'); putWood(x0 - 1, baseY, '/'); putWood(x0, baseY, '|'); putWood(x0 + 1, baseY, '\\'); putWood(x0 + 2, baseY, '_');

    let lean = rnd() < 0.5 ? -1 : 1, flipped = false, lastDir = -lean, count = 1, crowned = false;
    const maxB = clamp(Math.round(S * 0.6) + 6, 8, 30);
    let branches = [{ x: x0, y: baseY, life: L0, max: L0, t: 0, dir: lean, age: 0, since: 0 }];
    const spawn = (next, b, t, dir, life) => {
      const room = dir < 0 ? b.x - 2 : cols - 3 - b.x;
      life = Math.min(life, Math.floor(room / 1.4));
      if (life < 3 || count >= maxB) return false;
      count++;
      next.push({ x: b.x, y: b.y, life, max: life, t, dir, age: 0, since: 0 });
      return true;
    };

    for (let tick = 0; tick < 600 && branches.length; tick++) {
      const next = [];
      for (const b of branches) {
        let dx, dy = -1;
        if (b.t === 0) {
          if (!flipped && b.age >= Math.round(L0 * 0.5)) { flipped = true; if (rnd() < 0.55) lean = -lean; }
          const r = rnd();
          if (b.age < 2) dx = 0;
          else if (r < 0.45) dx = 0;
          else if (r < 0.78) dx = lean;
          else if (r < 0.86) dx = 2 * lean;
          else if (r < 0.96) dx = -lean;
          else { dx = 2 * lean; dy = 0; }
          if (b.x + dx < 5 || b.x + dx > cols - 6) { dx = 0; lean = -lean; }
        } else if (b.t === 1) {
          dx = b.dir * (rnd() < 0.5 ? 2 : 1);
          dy = rnd() < (b.life < b.max * 0.5 ? 0.7 : 0.4) ? -1 : 0;
        } else {
          dx = rnd() < 0.5 ? 0 : b.dir;
        }
        const nx = b.x + dx, ny = b.y + dy;
        if (nx < 1 || nx > cols - 2 || ny < 1) { cluster(b.x, b.y, baseRx); continue; }
        const ch = glyph(dx, dy);
        if (Math.abs(dx) === 2) putWood(b.x + dx / 2, ny, '_');
        putWood(nx, ny, ch);
        if (b.t === 0) {
          const th = b.age < L0 * 0.16 ? 3 : b.age < L0 * 0.36 ? 2 : 1;
          if (th >= 2) putWood(nx + 1, ny, ch === '_' ? '|' : ch);
          if (th >= 3) putWood(nx - 1, ny, ch === '_' ? '|' : ch);
        } else if (b.life <= 3) sprinkle(nx, ny);
        b.x = nx; b.y = ny; b.life--; b.age++; b.since++;

        if (b.life <= 0) { cluster(b.x, b.y, baseRx + (b.t === 0 ? 1 : 0)); continue; }
        if (b.t === 0) {
          if (!crowned && b.life <= 2) {
            crowned = true;
            spawn(next, b, 1, -1, 3 + R(3)); spawn(next, b, 1, 1, 3 + R(3));
          } else if (b.age >= 2 && b.since >= 2 && b.life > 3 && rnd() < 0.5) {
            const dir = rnd() < 0.7 ? -lastDir : lastDir;
            if (spawn(next, b, 1, dir, Math.round(b.life * (0.5 + 0.35 * rnd())))) { lastDir = dir; b.since = 0; }
          }
        } else if (b.life > 3) {
          const r = rnd();
          if (r < 0.12) spawn(next, b, 2, b.dir, Math.floor(b.life * 0.6));
          else if (b.t === 1 && r < 0.2) spawn(next, b, 1, b.dir, Math.floor(b.life * 0.6));
        }
        next.push(b);
      }
      branches = next;
    }
    return { stat, plan, cols, rows };
  }

  let seed = cfg.seed !== null ? cfg.seed : Math.floor(Math.random() * 1e6);
  const envSeed = process.env.TMT_BONSAI_SEED;
  if (envSeed !== undefined && envSeed !== '' && Number.isFinite(Number(envSeed))) seed = Math.floor(Number(envSeed));

  let tree = null, grid = null, shown = 0, timer = null;

  function layout() {
    const { cols, rows } = size();
    tree = build(cols, rows, seed);
    grid = Array.from({ length: rows }, () => new Array(cols).fill(null));
    for (const [x, y, ch, esc] of tree.stat) grid[y][x] = [ch, esc];
    shown = 0;
  }
  function reveal(n) {
    const to = Math.min(tree.plan.length, shown + n);
    for (; shown < to; shown++) { const [x, y, ch, esc] = tree.plan[shown]; grid[y][x] = [ch, esc]; }
  }
  function lines() {
    return grid.map((row) => {
      let s = '', cur = '', end = row.length;
      while (end > 0 && !row[end - 1]) end--;
      for (let x = 0; x < end; x++) {
        const c = row[x];
        if (!c) { s += ' '; continue; }
        if (c[1] !== cur) { s += c[1]; cur = c[1]; }
        s += c[0];
      }
      return cur ? s + '\x1b[0m' : s;
    });
  }
  function draw() {
    // redraw in place: home, erase each line to its end, erase below; never end on a newline (it scrolls the pane)
    process.stdout.write('\x1b[H' + lines().map((l) => l + '\x1b[K').join('\n') + '\x1b[J');
  }

  if (once) {
    layout(); reveal(Infinity);
    process.stdout.write(lines().join('\n') + '\n');
    return;
  }

  // about 8 seconds of growth at ~30 ms a step, however big the tree
  const perFrame = () => Math.max(1, Math.ceil(tree.plan.length / 260));
  function grow() {
    reveal(perFrame());
    draw();
    clearTimeout(timer);
    if (shown < tree.plan.length) timer = setTimeout(grow, 30);
    else timer = setTimeout(() => { seed += 1; layout(); process.stdout.write('\x1b[2J'); grow(); }, 600000);
  }

  process.stdout.write('\x1b[?25l\x1b[2J');
  process.on('exit', () => process.stdout.write('\x1b[0m\x1b[?25h'));
  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));
  layout();
  const frames = Number(process.env.TMT_BONSAI_FRAMES) || 0; // tests: draw n frames, then exit
  if (frames) { for (let i = 0; i < frames; i++) { reveal(perFrame()); draw(); } return; }
  grow();
  process.stdout.on('resize', () => {
    clearTimeout(timer);
    layout(); reveal(Infinity);
    process.stdout.write('\x1b[2J');
    draw();
    timer = setTimeout(() => { seed += 1; layout(); process.stdout.write('\x1b[2J'); grow(); }, 600000);
  });
}

function script(opts = {}) {
  const leafList = opts.leaves === undefined ? DEFAULTS.leaves : [].concat(opts.leaves);
  if (!leafList.length) throw new Error('leaves must be at least one #RRGGBB color');
  let seed = null;
  if (opts.seed !== undefined && opts.seed !== null) {
    const n = Number(opts.seed);
    if (!Number.isInteger(n) || n < 0 || n > 4294967295) throw new Error(`seed must be an integer from 0 to 4294967295, got "${opts.seed}"`);
    seed = n;
  }
  const cfg = {
    trunk: parseColor(opts.trunk || DEFAULTS.trunk, 'trunk color'),
    leaves: leafList.map((c) => parseColor(c, 'leaf color')),
    pot: parseColor(opts.pot || DEFAULTS.pot, 'pot color'),
    seed,
    message: opts.message ? String(opts.message).replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, 80) : '',
  };
  return `'use strict';\n// Terminal bonsai pane (generated by tmt art bonsai): run it with \`node bonsai.js\`.\n(${bonsaiMain.toString()})(${JSON.stringify(cfg)});\n`;
}

module.exports = { script };
