'use strict';
const mkTmp = require('../_tmp');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const png = require('../../kit/png');
const H = require('./_helpers');
const { mask, parseRects } = require('../../kit/mask');

const ROOT = path.join(__dirname, '..', '..');
const CLI = path.join(ROOT, 'engine', 'cli.js');
const tmp = mkTmp('tmt-mask-');
const px = (img, x, y) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

test('mask keeps only the rects and paints everything else flat #808080', () => {
  const img = H.blocks(100, 60, [[10, 10, 30, 20, '#112233'], [60, 30, 30, 20, '#445566']], '#ff0000');
  const r = mask(img, [{ x: 10, y: 10, w: 30, h: 20 }]);
  assert.deepStrictEqual([r.image.width, r.image.height], [100, 60]);
  assert.deepStrictEqual(px(r.image, 20, 20), [0x11, 0x22, 0x33, 255]);
  assert.deepStrictEqual(px(r.image, 5, 5), [128, 128, 128, 255]);
  assert.deepStrictEqual(px(r.image, 70, 40), [128, 128, 128, 255], 'a window that is not listed is greyed out');
  assert.deepStrictEqual(px(r.image, 40, 20), [128, 128, 128, 255], 'rect edge is exclusive');
  assert.deepStrictEqual(r.rects, [{ x: 10, y: 10, w: 30, h: 20 }]);
});

test('mask clamps rects to the image and flattens alpha over the grey', () => {
  const img = H.flat(40, 40, '#000000');
  img.data[(5 * 40 + 5) * 4 + 3] = 0; // transparent pixel inside the rect
  const r = mask(img, [{ x: 30, y: 30, w: 50, h: 50 }, { x: 0, y: 0, w: 10, h: 10 }]);
  assert.deepStrictEqual(r.rects[0], { x: 30, y: 30, w: 10, h: 10 });
  assert.deepStrictEqual(px(r.image, 5, 5), [128, 128, 128, 255]);
  assert.deepStrictEqual(px(r.image, 35, 35), [0, 0, 0, 255]);
});

test('mask --width normalizes scale and scales the rects with it', () => {
  const img = H.blocks(200, 100, [[100, 0, 100, 100, '#00ff00']], '#0000ff');
  const r = mask(img, [{ x: 100, y: 0, w: 100, h: 100 }], { width: 100 });
  assert.deepStrictEqual([r.image.width, r.image.height], [100, 50]);
  assert.deepStrictEqual(r.rects, [{ x: 50, y: 0, w: 50, h: 50 }]);
  assert.deepStrictEqual(px(r.image, 75, 25), [0, 255, 0, 255]);
  assert.deepStrictEqual(px(r.image, 10, 25), [128, 128, 128, 255]);
});

test('mask rejects bad rects with a readable message', () => {
  const img = H.flat(20, 20, '#000000');
  assert.throws(() => mask(img, []), /at least one rect/);
  assert.throws(() => mask(img, [{ x: 0, y: 0, w: 0, h: 5 }]), /w and h must be positive/);
  assert.throws(() => mask(img, [{ x: 50, y: 50, w: 5, h: 5 }]), /outside the 20x20 image/);
  assert.throws(() => parseRects([{ x: 'a', y: 0, w: 1, h: 1 }]), /x, y, w, h/);
  assert.deepStrictEqual(parseRects({ rects: [{ x: 1, y: 2, w: 3, h: 4 }] }), [{ x: 1, y: 2, w: 3, h: 4 }], 'accepts {rects:[...]}');
});

test('tmt art mask: writes the masked PNG and the rects in its own pixels', () => {
  fs.writeFileSync(path.join(tmp, 'in.png'), png.encode(H.blocks(200, 100, [[100, 0, 100, 100, '#00ff00']], '#0000ff')));
  fs.writeFileSync(path.join(tmp, 'rects.json'), JSON.stringify([{ x: 100, y: 0, w: 100, h: 100 }]));
  const r = spawnSync(process.execPath, [CLI, 'art', 'mask', 'in.png', '--rects', 'rects.json', '--out', 'm.png', '--width', '100', '--rects-out', 'm.rects.json', '--json'], { encoding: 'utf8', cwd: tmp });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepStrictEqual(out.rects, [{ x: 50, y: 0, w: 50, h: 50 }]);
  const img = png.decode(fs.readFileSync(path.join(tmp, 'm.png')));
  assert.deepStrictEqual([img.width, img.height], [100, 50]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'm.rects.json'), 'utf8')), out.rects);
  const bad = spawnSync(process.execPath, [CLI, 'art', 'mask', 'in.png', '--out', 'x.png'], { encoding: 'utf8', cwd: tmp });
  assert.notStrictEqual(bad.status, 0);
  assert.match(bad.stderr, /--rects/);
});
