'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const B = require('../../kit/banner');

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const rows = (s) => s.replace(/\n$/, '').split('\n');
const colors = (s) => [...s.matchAll(/\x1b\[38;2;(\d+);(\d+);(\d+)m█/g)].map((m) => m.slice(1).map(Number));
const CLI = path.join(__dirname, '..', '..', 'engine', 'cli.js');

test('gradient starts on the first stop and ends on the last stop', () => {
  const c = colors(B.render('HH', { stops: ['#ff0000', '#00ff00', '#0000ff'] }));
  assert.deepStrictEqual(c[0], [255, 0, 0]);
  assert.deepStrictEqual(c[c.length - 1], [0, 0, 255]);
  assert.ok(c.some(([r, g, b]) => g > r && g > b), 'the middle stop shows up between the ends');
});

test('one stop gives a solid color', () => {
  const c = colors(B.render('HI', { stops: ['#123456'] }));
  assert.ok(c.length > 0 && c.every((p) => p.join() === '18,52,86'));
});

test('7 rows per text line without a shadow, plus one tagline line', () => {
  assert.strictEqual(rows(B.render('AB', { stops: ['#ffffff'] })).length, 7);
  assert.strictEqual(rows(B.render('AB\nCD', { stops: ['#ffffff'] })).length, 14);
  assert.strictEqual(rows(B.render('AB', { stops: ['#ffffff'], tagline: 'hello' })).length, 8);
  assert.strictEqual(rows(B.render('AB', { stops: ['#ffffff'], scale: 2 })).length, 14);
});

test('the shadow adds a dithered row below each text line in its own color', () => {
  const plain = B.render('AB', { stops: ['#ffffff'] });
  const shaded = B.render('AB', { stops: ['#ffffff'], shadow: '#5a3c8c' });
  assert.ok(!plain.includes('░'));
  assert.ok(shaded.includes('\x1b[38;2;90;60;140m░░'));
  assert.strictEqual(rows(shaded).length, 8);
  assert.ok(rows(shaded)[7].includes('░'), 'the last row holds the shadow of the bottom pixels');
});

test('tagline is the last line, indented, in the tagline color', () => {
  const out = B.render('A', { stops: ['#ffffff'], tagline: 'dream on', taglineColor: '#e9bf3d', indent: 3 });
  const last = rows(out).pop();
  assert.strictEqual(strip(last), '   dream on');
  assert.ok(last.includes('\x1b[38;2;233;191;61m'));
});

test('lowercase maps to capitals, unknown characters render blank, no throw', () => {
  assert.strictEqual(B.render('ab', { stops: ['#ffffff'] }), B.render('AB', { stops: ['#ffffff'] }));
  const blank = B.render('A~', { stops: ['#ffffff'] });
  assert.strictEqual(rows(blank).length, 7);
  assert.strictEqual(strip(blank), strip(B.render('A ', { stops: ['#ffffff'] })));
});

test('every supported character has a 5x7 glyph', () => {
  for (const ch of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?-:\'/']) {
    const g = B.FONT[ch];
    assert.ok(g && g.length === 7 && g.every((r) => /^[01]{5}$/.test(r)), ch);
  }
});

test('bad colors are rejected with a readable message', () => {
  assert.throws(() => B.render('A', { stops: ['red'] }), /#RRGGBB/);
});

test('cli: tmt art banner writes the file and reports it with --json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-ban-'));
  const r = spawnSync(process.execPath, [CLI, 'art', 'banner', 'NEON\\nSUN', 'b/banner.ans',
    '--stops', '#f468c7,#9b6bff,#00dfe8', '--shadow', '#5a3c8c', '--tagline', 'aesthetic terminal', '--tagline-color', '#e9bf3d', '--json'],
  { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  const text = fs.readFileSync(path.join(dir, 'b', 'banner.ans'), 'utf8');
  assert.strictEqual(j.lines, rows(text).length);
  assert.strictEqual(j.lines, 8 * 2 + 1);
  assert.ok(text.includes('aesthetic terminal') && text.includes('░'));
  assert.deepStrictEqual(colors(text)[0], [244, 104, 199]);
});

test('cli: a missing output is a usage error', () => {
  const r = spawnSync(process.execPath, [CLI, 'art', 'banner', 'X'], { encoding: 'utf8' });
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /usage: tmt art banner/);
});
