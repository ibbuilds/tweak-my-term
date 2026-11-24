'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const C = require('../../kit/clock');

const strip = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-clk-'));
const run = (file, env) => spawnSync(process.execPath, [file], { encoding: 'utf8', env: { ...process.env, TMT_CLOCK_ONCE: '1', ...env } });
const CLI = path.join(__dirname, '..', '..', 'engine', 'cli.js');

test('the generated script is valid node and has no requires', () => {
  const dir = tmp(), file = path.join(dir, 'clock.js');
  const src = C.script({ stops: ['#f468c7', '#9b6bff', '#00dfe8'], dateColor: '#e9bf3d' });
  fs.writeFileSync(file, src);
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!/require\(/.test(src));
});

test('TMT_CLOCK_ONCE prints exactly one centered frame and exits', () => {
  const dir = tmp(), file = path.join(dir, 'clock.js');
  fs.writeFileSync(file, C.script({ stops: ['#ff0000', '#0000ff'], dateColor: '#e9bf3d' }));
  const r = run(file, { COLUMNS: '80', LINES: '24', TMT_CLOCK_NOW: '2026-11-24T09:41:00' });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = r.stdout;
  assert.ok(out.includes('\x1b[38;2;255;0;0m'), 'first stop used at the left edge');
  assert.ok(out.includes('\x1b[38;2;233;191;61m'), 'date in the date color');
  const lines = strip(out).split('\n');
  const digitRows = lines.filter((l) => l.includes('█'));
  assert.ok(digitRows.length >= 5, 'five digit rows or more');
  for (const l of digitRows) assert.ok(l.length <= 80, `row fits the pane: ${l.length}`);
  const left = Math.min(...digitRows.map((l) => l.search(/█/)));
  const right = Math.max(...digitRows.map((l) => l.replace(/\s+$/, '').length));
  assert.ok(Math.abs(left - (80 - right)) <= 2, `centered: left ${left}, right gap ${80 - right}`);
  assert.ok(strip(out).includes('ＴＵＥ'), 'date below, full-width');
  assert.ok(!out.includes('\x1b[?25l'), 'one-shot mode leaves the cursor alone');
});

test('digits scale up on a big pane and shrink to fit a small one', () => {
  const dir = tmp(), file = path.join(dir, 'clock.js');
  fs.writeFileSync(file, C.script({ stops: ['#ffffff'], dateColor: '#ffffff' }));
  const count = (cols, lines) => strip(run(file, { COLUMNS: cols, LINES: lines, TMT_CLOCK_NOW: '2026-11-24T10:10:00' }).stdout).split('\n').filter((l) => l.includes('█')).length;
  assert.ok(count('160', '50') > count('40', '10'));
  assert.strictEqual(count('40', '10'), 5);
});

test('bg paints the pane background', () => {
  const dir = tmp(), file = path.join(dir, 'clock.js');
  fs.writeFileSync(file, C.script({ stops: ['#ffffff'], dateColor: '#ffffff', bg: '#1c1432' }));
  const r = run(file, { COLUMNS: '60', LINES: '12', TMT_CLOCK_NOW: '2026-11-24T10:10:00' });
  assert.ok(r.stdout.includes('\x1b[48;2;28;20;50m'));
});

test('cli: tmt art clock writes a runnable script', () => {
  const dir = tmp();
  const r = spawnSync(process.execPath, [CLI, 'art', 'clock', 'sub/clock.js', '--stops', '#ff0000,#00ff00', '--date-color', '#e9bf3d', '--json'],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(fs.realpathSync(j.out), fs.realpathSync(path.join(dir, 'sub', 'clock.js')));
  const o = run(j.out, { COLUMNS: '70', LINES: '14' });
  assert.strictEqual(o.status, 0, o.stderr);
  assert.ok(o.stdout.includes('█'));
});

test('bad colors are rejected', () => {
  assert.throws(() => C.script({ stops: ['nope'] }), /#RRGGBB/);
  assert.throws(() => C.script({ stops: ['#ffffff'], dateColor: 'x' }), /#RRGGBB/);
});

test('redraws in place: one clear at start, then home + erase, never a trailing newline that scrolls', () => {
  const dir = tmp(), file = path.join(dir, 'clock.js');
  fs.writeFileSync(file, C.script({ stops: ['#ff0000', '#0000ff'], dateColor: '#e9bf3d' }));
  const r = spawnSync(process.execPath, [file], { encoding: 'utf8', env: { ...process.env, TMT_CLOCK_ONCE: '', TMT_CLOCK_FRAMES: '3', COLUMNS: '60', LINES: '14', TMT_CLOCK_NOW: '2026-11-24T09:41:00' } });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual((r.stdout.match(/\x1b\[2J/g) || []).length, 1, 'only the first draw clears the screen');
  const frames = r.stdout.split('\x1b[H').slice(1);
  assert.strictEqual(frames.length, 3);
  for (const f of frames) {
    assert.ok(!/\n(\x1b\[[0-9;]*m)*$/.test(f.replace(/\x1b\[\?25[hl]/g, '')), 'a frame must not end in a newline');
    assert.ok(f.includes('\x1b[K') && f.includes('\x1b[J'), 'lines erase to the end, then the rest of the screen');
  }
});
