'use strict';
// A standalone bonsai pane (cbonsai for any OS): script({ trunk, leaves, pot, seed, message }) returns the
// source of a zero-dependency node script. Write it to a file and run `node bonsai.js` in a pane: a seeded
// ASCII tree grows step by step above a pot, sized to the pane, then stays; after ten minutes it regrows
// with the next seed. It redraws in place (no scrolling), hides the cursor and re-centers on resize.
// Env hooks for tests: TMT_BONSAI_ONCE=1 prints the grown tree once and exits; TMT_BONSAI_SEED overrides the
// seed; TMT_BONSAI_FRAMES=n draws n growth frames and exits; COLUMNS/LINES size the pane when stdout is not a tty.
const { parseColor } = require('./banner');

const DEFAULTS = { trunk: '#9c6b3f', leaves: ['#3fa34d', '#7bd88f', '#b5e48c'], pot: '#a0522d' };

// A seeded tree for a cols x rows area: { stat: pot and message cells, plan: wood and leaf cells in growth order },
// each cell [x, y, char, escape]. Branches are random walks (trunk, left/right shoots, dying twigs, leaf tips).
// Self-contained, so generated scripts embed its source.
function bonsaiTree(cfg, cols, rows, seed) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fg = (c) => `\x1b[38;2;${c[0]};${c[1]};${c[2]}m`;
  const shade = (c, f) => c.map((v) => clamp(Math.round(v * f), 0, 255));
  const woodEsc = fg(cfg.trunk), potEsc = fg(cfg.pot), msgEsc = fg([110, 110, 110]);
  const leafEsc = cfg.leaves.map(fg), darkEsc = cfg.leaves.map((c) => fg(shade(c, 0.72))), lightEsc = cfg.leaves.map((c) => fg(shade(c, 1.18)));

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rnd = mulberry32(seed);
  const R = (n) => Math.floor(rnd() * n);
  const stat = [], plan = [];
  const msg = cfg.message ? [...cfg.message].slice(0, cols - 2) : [];
  const msgRows = msg.length ? 1 : 0;
  // the classic pot: a rim with a soil mound, a tapered bowl and two feet; it shrinks with the pane
  const potW = clamp(Math.round(cols * 0.62), 11, 33) - (clamp(Math.round(cols * 0.62), 11, 33) % 2 ? 0 : 1);
  const potLeft = Math.floor((cols - potW) / 2);
  const big = rows >= 14 && potW >= 19;
  const potRows = big ? 4 : 2;
  const potTop = rows - msgRows - potRows;
  const text = (x, y, s, esc) => [...s].forEach((ch, i) => { if (ch !== ' ') stat.push([x + i, y, ch, esc]); });
  const side = (potW - 7) / 2;
  text(potLeft, potTop, ':' + '_'.repeat(Math.floor(side) - 1) + './~~~\\.' + '_'.repeat(Math.ceil(side) - 1) + ':', potEsc);
  if (big) {
    text(potLeft + 1, potTop + 1, '\\' + ' '.repeat(potW - 4) + '/', potEsc);
    text(potLeft + 2, potTop + 2, '\\' + '_'.repeat(potW - 6) + '/', potEsc);
    text(potLeft + 2, potTop + 3, '(_)' + ' '.repeat(potW - 10) + '(_)', potEsc);
  } else {
    text(potLeft + 1, potTop + 1, '\\' + '_'.repeat(potW - 4) + '/', potEsc);
  }
  if (msg.length) text(Math.floor((cols - msg.length) / 2), rows - 1, msg.join(''), msgEsc);

  const baseY = potTop - 1, x0 = potLeft + Math.floor(potW / 2);
  const ok = (x, y) => x >= 0 && x < cols - 1 && y >= 0 && y <= baseY; // the last column stays empty: no autowrap
  const putWood = (x, y, str) => [...str].forEach((ch, i) => { if (ok(x + i, y)) plan.push([x + i, y, ch, woodEsc]); });
  const pickLeaf = () => {
    const i = R(leafEsc.length), r = rnd();
    return r < 0.55 ? leafEsc[i] : r < 0.8 ? darkEsc[i] : lightEsc[i];
  };
  const putLeaf = (x, y) => { if (ok(x, y)) plan.push([x, y, '&', pickLeaf()]); };

  const TRUNK = 0, LEFT = 1, RIGHT = 2, DYING = 3, DEAD = 4;
  const height = baseY + 1;
  const mult = clamp(Math.round(height / 6), 3, 8);
  const pick = (table) => { const r = rnd(); let a = 0; for (const [p, v] of table) { a += p; if (r < a) return v; } return table[table.length - 1][1]; };
  function dir(type, life, age) {
    switch (type) {
      case TRUNK:
        if (age <= 2 || life < 4) return [0, -1];
        if (age < mult * 3) return [pick([[0.25, -1], [0.5, 0], [0.25, 1]]), pick([[0.85, -1], [0.15, 0]])];
        return [pick([[0.3, -1], [0.4, 0], [0.3, 1]]), pick([[0.65, -1], [0.35, 0]])];
      case LEFT: return [pick([[0.45, -2], [0.4, -1], [0.15, 0]]), pick([[0.4, -1], [0.55, 0], [0.05, 1]])];
      case RIGHT: return [pick([[0.45, 2], [0.4, 1], [0.15, 0]]), pick([[0.4, -1], [0.55, 0], [0.05, 1]])];
      case DYING: return [pick([[0.2, -2], [0.2, -1], [0.2, 0], [0.2, 1], [0.2, 2]]), pick([[0.4, -1], [0.5, 0], [0.1, 1]])];
      default: return [pick([[0.33, -1], [0.34, 0], [0.33, 1]]), pick([[0.4, -1], [0.4, 0], [0.2, 1]])];
    }
  }
  function stroke(type, dx, dy, thick) {
    if (type === TRUNK) return dy === 0 ? '/~' : dx < 0 ? '\\|' : dx > 0 ? '|/' : thick ? '/|\\' : '|';
    if (type === LEFT) return dy < 0 ? '\\|' : dy === 0 ? '\\_' : '/';
    if (type === RIGHT) return dy < 0 ? '|/' : dy === 0 ? '_/' : '\\';
    return null;
  }
  let budget = 2400, shootSide = rnd() < 0.5 ? LEFT : RIGHT;
  function branch(x, y, type, life) {
    const total = life;
    while (life > 0 && budget-- > 0) {
      life--;
      const age = total - life;
      let [dx, dy] = dir(type, life, age);
      if (dy > 0 && y + dy > baseY - (type === TRUNK ? 0 : 1)) dy = 0;
      if (type !== TRUNK && y + dy < 1) dy = 0;
      if (type === TRUNK && life < 3) branch(x, y, DEAD, life + 1);
      else if (type === TRUNK && life < mult + 2) branch(x, y, DYING, life);
      else if ((type === LEFT || type === RIGHT) && life < mult + 2) branch(x, y, DYING, life);
      else if (type === TRUNK && (rnd() < 1 / 3 || life % mult === 0) && age > 3) {
        if (rnd() < 1 / 8) branch(x, y, TRUNK, life);
        else { branch(x, y, shootSide, life + R(mult) - 1); shootSide = shootSide === LEFT ? RIGHT : LEFT; }
      }
      x += dx; y += dy;
      if (x < 0 || x >= cols - 1 || y < 0) return;
      const s = stroke(type, dx, dy, type === TRUNK && age <= Math.max(3, Math.round(total * 0.3)));
      if (s) putWood(x - (s.length > 1 && type === TRUNK ? 1 : 0), y, s);
      else {
        putLeaf(x, y);
        if (type === DYING && rnd() < 0.45) branch(x, y, DEAD, 2 + R(mult));
        if (type === DEAD) for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0]]) if (rnd() < 0.55) putLeaf(x + ox, y + oy);
      }
    }
  }
  branch(x0, baseY + 1, TRUNK, clamp(Math.round(height * 0.9) + R(4), 6, 40));
  return { stat, plan, cols, rows };
}

// Runs in the generated script: it must not reference anything outside itself but bonsaiTree.
function bonsaiMain(cfg) {
  const once = process.env.TMT_BONSAI_ONCE === '1';

  const size = () => ({
    cols: Math.max(12, process.stdout.columns || Number(process.env.COLUMNS) || 60),
    rows: Math.max(6, process.stdout.rows || Number(process.env.LINES) || 20),
  });

  const build = (cols, rows, seed) => bonsaiTree(cfg, cols, rows, seed);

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
  return `'use strict';\n// Terminal bonsai pane (generated by tmt art bonsai): run it with \`node bonsai.js\`.\n${bonsaiTree.toString()}
(${bonsaiMain.toString()})(${JSON.stringify(cfg)});\n`;
}

module.exports = { script, bonsaiTree };
