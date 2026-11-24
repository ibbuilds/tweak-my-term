'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const B = require('../../kit/bonsai');

const strip = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-bon-'));
const run = (file, env) => spawnSync(process.execPath, [file], { encoding: 'utf8', timeout: 60000, env: { ...process.env, TMT_BONSAI_ONCE: '1', ...env } });
const CLI = path.join(__dirname, '..', '..', 'engine', 'cli.js');
const OPTS = { trunk: '#8b5a2b', leaves: ['#2e8b57', '#7fff00'], pot: '#c0392b', seed: 7 };
const write = (opts) => { const file = path.join(tmp(), 'bonsai.js'); fs.writeFileSync(file, B.script(opts)); return file; };
const visible = (out) => strip(out).split('\n').filter((l, i, a) => !(i === a.length - 1 && l === ''));

test('the generated script is valid node and has no requires', () => {
  const file = write(OPTS);
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!/require\(/.test(fs.readFileSync(file, 'utf8')));
});

test('TMT_BONSAI_ONCE prints the grown tree once, fits the pane and exits', () => {
  const r = run(write(OPTS), { COLUMNS: '60', LINES: '20' });
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = visible(r.stdout);
  assert.ok(lines.length <= 20, `rows ${lines.length}`);
  for (const l of lines) assert.ok([...l].length <= 60, `row fits: ${[...l].length}`);
  assert.ok(lines.filter((l) => l.trim()).length >= 10, 'a real tree, not a stub');
  assert.ok(!r.stdout.includes('\x1b[?25l'), 'one-shot mode leaves the cursor alone');
});

test('same seed, same tree; a different seed, a different tree', () => {
  const file = write({ ...OPTS, seed: undefined });
  const out = (seed) => run(file, { COLUMNS: '60', LINES: '20', TMT_BONSAI_SEED: String(seed) }).stdout;
  assert.strictEqual(out(3), out(3));
  assert.notStrictEqual(out(3), out(4));
  const baked = write({ ...OPTS, seed: 3 });
  assert.strictEqual(run(baked, { COLUMNS: '60', LINES: '20' }).stdout, out(3), 'the baked seed and the env seed agree');
  assert.strictEqual(run(baked, { COLUMNS: '60', LINES: '20', TMT_BONSAI_SEED: '4' }).stdout, out(4), 'the env seed wins');
});

test('trunk, leaf and pot colors are used as truecolor sequences', () => {
  const out = run(write(OPTS), { COLUMNS: '60', LINES: '20' }).stdout;
  assert.ok(out.includes('\x1b[38;2;139;90;43m'), 'trunk color');
  assert.ok(out.includes('\x1b[38;2;46;139;87m') || out.includes('\x1b[38;2;127;255;0m'), 'a leaf color');
  assert.ok(out.includes('\x1b[38;2;192;57;43m'), 'pot color');
  assert.ok(/[&*%@]/.test(strip(out)), 'leaf glyphs');
  assert.ok(/[\/\\|]/.test(strip(out)), 'branch glyphs');
});

test('the pot sits on the bottom rows, centered', () => {
  for (const [cols, rows] of [[60, 20], [61, 20], [120, 40]]) {
    const lines = visible(run(write(OPTS), { COLUMNS: String(cols), LINES: String(rows) }).stdout);
    assert.strictEqual(lines.length, rows, 'pot ends on the last row');
    const rim = lines[rows - 2], body = lines[rows - 1];
    assert.ok(rim.includes('╭') && rim.includes('╮'), `rim on row ${rows - 1}: "${rim}"`);
    assert.ok(body.includes('╰') && body.includes('╯') && body.includes('_'), `body on the last row: "${body}"`);
    const center = (rim.indexOf('╭') + rim.indexOf('╮')) / 2;
    assert.ok(Math.abs(center - (cols - 1) / 2) <= 1, `pot centered: ${center} vs ${(cols - 1) / 2}`);
  }
});

test('a message goes under the pot in dim grey, and control characters are dropped', () => {
  const file = write({ ...OPTS, message: 'keep growing\x1b[2J' });
  const r = run(file, { COLUMNS: '60', LINES: '20' });
  const lines = visible(r.stdout);
  assert.strictEqual(lines.length, 20);
  assert.ok(lines[19].includes('keep growing'), 'message on the last row');
  assert.ok(!r.stdout.includes('\x1b[2J'));
  assert.ok(r.stdout.includes('\x1b[38;2;110;110;110m'), 'dim grey');
  assert.ok(lines[17].includes('╭') && lines[18].includes('╰'), 'pot sits just above the message');
  const c = (lines[19].indexOf('k') + lines[19].lastIndexOf('J')) / 2;
  assert.ok(Math.abs(c - 29.5) <= 1.5, `message centered: ${c}`);
});

test('small and large panes render without overflow', () => {
  const file = write(OPTS);
  for (const [cols, rows] of [[30, 12], [30, 15], [20, 10], [120, 40], [200, 20], [40, 60]]) {
    const r = run(file, { COLUMNS: String(cols), LINES: String(rows) });
    assert.strictEqual(r.status, 0, r.stderr);
    const lines = visible(r.stdout);
    assert.ok(lines.length <= rows, `${cols}x${rows}: ${lines.length} rows`);
    for (const l of lines) assert.ok([...l].length <= cols - 1, `${cols}x${rows} row fits: ${[...l].length}`);
    assert.ok(/[&*%@]/.test(strip(r.stdout)), `${cols}x${rows} has leaves`);
  }
});

test('the tree grows from the pot and is not left-right symmetric', () => {
  const file = write(OPTS);
  const lines = visible(run(file, { COLUMNS: '80', LINES: '24' }).stdout);
  const rows = lines.slice(0, 21);
  const leaves = rows.map((l) => [...l]);
  let left = 0, right = 0;
  for (const l of leaves) l.forEach((ch, i) => { if (/[&*%@]/.test(ch)) { if (i < 40) left++; else right++; } });
  assert.ok(left > 5 && right > 5, `leaves on both sides: ${left}/${right}`);
  assert.notStrictEqual(left, right);
  const top = rows.findIndex((l) => l.trim());
  assert.ok(top <= 8, `tree reaches high into the pane: first row ${top}`);
});

test('the animation redraws in place: one clear at start, then home + erase, no trailing newline', () => {
  const file = write(OPTS);
  const r = spawnSync(process.execPath, [file], { encoding: 'utf8', timeout: 60000, env: { ...process.env, TMT_BONSAI_ONCE: '', TMT_BONSAI_FRAMES: '3', COLUMNS: '60', LINES: '16' } });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual((r.stdout.match(/\x1b\[2J/g) || []).length, 1, 'only the first draw clears the screen');
  assert.ok(r.stdout.includes('\x1b[?25l') && r.stdout.endsWith('\x1b[0m\x1b[?25h'), 'cursor hidden, then restored on exit');
  const frames = r.stdout.split('\x1b[H').slice(1);
  assert.ok(frames.length >= 3, `frames: ${frames.length}`);
  for (const f of frames) {
    const body = f.replace(/\x1b\[0m\x1b\[\?25h$/, '');
    assert.ok(!/\n(\x1b\[[0-9;]*m)*$/.test(body), 'a frame must not end in a newline');
    assert.ok(body.includes('\x1b[K') && body.endsWith('\x1b[J'), 'lines erase to the end, then the rest of the screen');
    assert.strictEqual(body.split('\n').length, 16, 'exactly one pane of rows');
  }
  const wood = (f) => (strip(f).match(/[\/\\|&*%@_]/g) || []).length;
  assert.ok(wood(frames[frames.length - 1]) > wood(frames[0]), 'the tree grows frame by frame');
});

test('cli: tmt art bonsai writes a runnable script and supports --json', () => {
  const dir = tmp();
  const r = spawnSync(process.execPath, [CLI, 'art', 'bonsai', 'sub/bonsai.js', '--trunk', '#8b5a2b', '--leaves', '#ff8fb3,#ffc0d6', '--pot', '#5b3a29', '--seed', '12', '--message', 'hello', '--json'],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(fs.realpathSync(j.out), fs.realpathSync(path.join(dir, 'sub', 'bonsai.js')));
  const o = run(j.out, { COLUMNS: '70', LINES: '18' });
  assert.strictEqual(o.status, 0, o.stderr);
  assert.ok(o.stdout.includes('\x1b[38;2;255;143;179m') || o.stdout.includes('\x1b[38;2;255;192;214m'));
  assert.ok(strip(o.stdout).includes('hello'));
  const again = run(j.out, { COLUMNS: '70', LINES: '18' });
  assert.strictEqual(again.stdout, o.stdout, 'the seed is baked in');
});

test('cli: defaults work, unknown options and bad values are rejected', () => {
  const dir = tmp();
  const cli = (...args) => spawnSync(process.execPath, [CLI, 'art', 'bonsai', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  const ok = cli('b.js');
  assert.strictEqual(ok.status, 0, ok.stderr);
  assert.ok(run(path.join(dir, 'b.js'), { COLUMNS: '60', LINES: '20' }).stdout.includes('╭'));
  assert.notStrictEqual(cli('b.js', '--bogus', '1').status, 0);
  assert.notStrictEqual(cli('b.js', '--trunk', 'nope').status, 0);
  assert.notStrictEqual(cli('b.js', '--seed', 'x').status, 0);
  assert.notStrictEqual(cli('b.js', '--seed', '1.5').status, 0);
  assert.notStrictEqual(cli().status, 0, 'needs an output path');
});

test('bad colors and seeds are rejected', () => {
  assert.throws(() => B.script({ trunk: 'nope' }), /#RRGGBB/);
  assert.throws(() => B.script({ leaves: ['#00ff00', 'x'] }), /#RRGGBB/);
  assert.throws(() => B.script({ pot: '12' }), /#RRGGBB/);
  assert.throws(() => B.script({ seed: 1.5 }), /seed/);
  assert.throws(() => B.script({ seed: -1 }), /seed/);
});
