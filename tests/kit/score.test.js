'use strict';
const mkTmp = require('../_tmp');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const png = require('../../kit/png');
const H = require('./_helpers');
const S = require('../../kit/score');

const ROOT = path.join(__dirname, '..', '..');
const CLI = path.join(ROOT, 'engine', 'cli.js');
const tmp = mkTmp('tmt-score-');
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);

const RECTS = [{ x: 10, y: 10, w: 80, h: 80 }, { x: 110, y: 10, w: 80, h: 80 }];
// two windows on a grey desktop; `a` and `b` are the window colors
const scene = (a, b, rects = RECTS) => H.blocks(200, 100, [[rects[0].x, rects[0].y, rects[0].w, rects[0].h, a], [rects[1].x, rects[1].y, rects[1].w, rects[1].h, b]], '#808080');

test('deltaE2000 matches the published Sharma test pairs', () => {
  near(S.deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]), 2.0425, 1e-3);
  near(S.deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485]), 2.8615, 1e-3);
  near(S.deltaE2000([50, 2.5, 0], [73, 25, -18]), 27.1492, 1e-3);
  assert.strictEqual(S.deltaE2000([60, 10, 10], [60, 10, 10]), 0);
});

test('iou and the optimal assignment of boxes', () => {
  assert.strictEqual(S.iou({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }), 1);
  assert.strictEqual(S.iou({ x: 0, y: 0, w: 1, h: 1 }, { x: 2, y: 2, w: 1, h: 1 }), 0);
  near(S.iou({ x: 0, y: 0, w: 2, h: 1 }, { x: 1, y: 0, w: 2, h: 1 }), 1 / 3, 1e-9);
  // swapped order still pairs the right boxes
  const a = [{ x: 0, y: 0, w: 0.4, h: 1 }, { x: 0.6, y: 0, w: 0.4, h: 1 }];
  const b = [a[1], a[0]];
  const pairs = S.assign(a, b);
  assert.deepStrictEqual(pairs.map((p) => [p.ref, p.shot]).sort(), [[0, 1], [1, 0]]);
});

test('score: identical images are a perfect match', () => {
  const img = scene('#112233', '#aa5500');
  const m = S.score(img, img, { refRects: RECTS, shotRects: RECTS });
  assert.strictEqual(m.layout.iou, 1);
  assert.strictEqual(m.layout.countMatch, true);
  assert.strictEqual(m.metrics.dE, 0);
  assert.strictEqual(m.metrics.bgdE, 0);
  near(m.metrics.ssim, 1, 1e-9);
  assert.strictEqual(m.floors.ok, true);
});

test('score: layout IoU drops with a shifted window and with a missing one', () => {
  const ref = scene('#112233', '#aa5500');
  const shifted = [{ x: 30, y: 10, w: 80, h: 80 }, RECTS[1]];
  const s1 = S.score(ref, scene('#112233', '#aa5500', shifted), { refRects: RECTS, shotRects: shifted });
  assert.ok(s1.layout.iou < 0.9 && s1.layout.iou > 0.7, String(s1.layout.iou));
  const s2 = S.score(ref, scene('#112233', '#aa5500'), { refRects: RECTS, shotRects: [RECTS[0]] });
  assert.strictEqual(s2.layout.countMatch, false);
  near(s2.layout.iou, 0.5, 1e-9, 'one of two windows matched: mean over the larger count');
});

test('score: layout is compared in normalized frames, so scale does not matter', () => {
  const big = scene('#112233', '#aa5500');
  const small = H.blocks(100, 50, [[5, 5, 40, 40, '#112233'], [55, 5, 40, 40, '#aa5500']], '#808080');
  const m = S.score(big, small, { refRects: RECTS, shotRects: [{ x: 5, y: 5, w: 40, h: 40 }, { x: 55, y: 5, w: 40, h: 40 }] });
  near(m.layout.iou, 1, 1e-9);
});

test('score: palette and background distances grow with the color gap', () => {
  const ref = scene('#112233', '#aa5500');
  const close = S.score(ref, scene('#122334', '#a95601'), { refRects: RECTS, shotRects: RECTS });
  const far = S.score(ref, scene('#ffffff', '#00ff00'), { refRects: RECTS, shotRects: RECTS });
  assert.ok(close.metrics.dE < 3, String(close.metrics.dE));
  assert.ok(far.metrics.dE > 30, String(far.metrics.dE));
  assert.ok(far.metrics.bgdE > 30);
  assert.strictEqual(far.floors.paletteDE, false);
  assert.strictEqual(far.floors.ok, false);
});

test('score: palette finds a window\'s accent colors, not just its average', () => {
  // ref window: dark bg with a bright green band; shot: same bg, band missing
  const mk = (band) => H.blocks(100, 100, [[0, 0, 100, 100, '#101820'], ...(band ? [[0, 40, 100, 25, '#00ff66']] : [])], '#808080');
  const m = S.score(mk(true), mk(false), { refRects: [{ x: 0, y: 0, w: 100, h: 100 }], shotRects: [{ x: 0, y: 0, w: 100, h: 100 }] });
  assert.ok(m.metrics.dE > 10, `missing accent should cost palette distance, got ${m.metrics.dE}`);
  assert.ok(m.metrics.bgdE < 1, 'background (median) is the same');
});

test('score: without rects it compares the non-grey content and leaves layout out', () => {
  const m = S.score(scene('#112233', '#aa5500'), scene('#112233', '#aa5500'), {});
  assert.strictEqual(m.layout, null);
  assert.strictEqual(m.metrics.iou, null);
  assert.strictEqual(m.metrics.dE, 0);
  assert.throws(() => S.score(scene('#112233', '#aa5500'), scene('#112233', '#aa5500'), { refRects: RECTS }), /both/);
});

test('weighted score, pass rule and the disagree flag follow the rubric', () => {
  const all = (v) => Object.fromEntries(Object.keys(S.WEIGHTS).map((k) => [k, v]));
  assert.strictEqual(S.weighted(all(4)), 4);
  assert.strictEqual(S.weighted({ ...all(4), composition: { score: 5 } }) > 4, true, 'accepts {score} objects');
  assert.strictEqual(S.weighted({ ...all(4), prompt: null }), 4, 'N/A prompt redistributes its weight');
  const good = { iou: 0.8, dE: 8 };
  assert.strictEqual(S.verdict(all(4), good).pass, true);
  assert.strictEqual(S.verdict({ ...all(4), type: 2 }, good).pass, false, 'no element below 3');
  assert.strictEqual(S.verdict({ ...all(5), gestalt: 3 }, good).pass, false, 'gestalt must be >= 4');
  assert.strictEqual(S.verdict(all(4.5), { iou: 0.6, dE: 8 }).pass, false, 'metric floor: iou');
  assert.strictEqual(S.verdict(all(4.5), { iou: 0.8, dE: 15 }).pass, false, 'metric floor: dE');
  assert.deepStrictEqual(S.disagree({ ...all(3), composition: 4 }, { iou: 0.4, dE: 5 }), ['composition']);
  assert.deepStrictEqual(S.disagree({ ...all(3), palette: 5 }, { iou: 0.9, dE: 25 }), ['palette']);
  assert.deepStrictEqual(S.disagree(all(4), { iou: 0.9, dE: 5 }), []);
});

test('tmt art score: prints the metrics as json and reads rect files', () => {
  const img = scene('#112233', '#aa5500');
  fs.writeFileSync(path.join(tmp, 'ref.png'), png.encode(img));
  fs.writeFileSync(path.join(tmp, 'shot.png'), png.encode(scene('#122334', '#aa5500')));
  fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(RECTS));
  const run = (...a) => spawnSync(process.execPath, [CLI, 'art', 'score', ...a], { encoding: 'utf8', cwd: tmp });
  const r = run('ref.png', 'shot.png', '--ref-rects', 'r.json', '--shot-rects', 'r.json', '--json');
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.strictEqual(out.metrics.iou, 1);
  assert.ok(out.metrics.dE < 3);
  const text = run('ref.png', 'shot.png', '--ref-rects', 'r.json', '--shot-rects', 'r.json');
  assert.strictEqual(text.status, 0);
  assert.match(text.stdout, /layout IoU/);
  const bad = run('ref.png', 'shot.png', '--ref-rects', 'r.json');
  assert.notStrictEqual(bad.status, 0);
  assert.match(bad.stderr, /--shot-rects/);
});
