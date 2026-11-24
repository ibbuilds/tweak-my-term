'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../../kit/sixel');

const img = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, a] = fn(x, y); data.set([r, g, b, a ?? 255], (y * w + x) * 4); }
  return { width: w, height: h, data };
};

test('encode wraps the image in a DCS sixel sequence with raster size', () => {
  const s = S.encode(img(4, 12, () => [255, 0, 0]));
  assert.ok(s.startsWith('\x1bP0;1;0q"1;1;4;12'), JSON.stringify(s.slice(0, 20)));
  assert.ok(s.endsWith('\x1b\\'));
  assert.match(s, /#0;2;100;0;0/);
  assert.strictEqual((s.match(/-/g) || []).length, 1, 'two bands of 6 rows -> one band separator');
});

test('a solid band of 6 rows is one full sixel (~) repeated with RLE', () => {
  const s = S.encode(img(10, 6, () => [0, 0, 255]));
  assert.match(s, /#0!10~/);
});

test('transparent pixels are left unset; two colors each draw their own rows', () => {
  const s = S.encode(img(1, 6, (x, y) => (y < 3 ? [255, 255, 255] : [0, 0, 0, 0])));
  assert.match(s, /#0;2;100;100;100/);
  assert.match(s, /#0F/, 'rows 0-2 set -> bits 0b000111 + 63 = F');
  assert.ok(!/#1/.test(s), 'no second color for transparent pixels');
});

test('quantize keeps at most the requested number of colors', () => {
  const s = S.encode(img(64, 12, (x, y) => [x * 4, y * 20, (x * y) % 256]), { colors: 16 });
  const defs = s.match(/#\d+;2;/g);
  assert.ok(defs.length <= 16, String(defs.length));
});

test('cli: tmt art sixel writes a sixel file at the requested width', () => {
  const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
  const png = require('../../kit/png');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-six-'));
  fs.writeFileSync(path.join(dir, 'a.png'), png.encode(img(40, 20, (x) => [x * 6, 100, 200])));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'engine', 'cli.js'), 'art', 'sixel', 'a.png', 'a.six', '--width', '20', '--json'],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepStrictEqual([j.width, j.height], [20, 10]);
  assert.ok(fs.readFileSync(path.join(dir, 'a.six'), 'latin1').startsWith('\x1bP0;1;0q"1;1;20;10'));
});
