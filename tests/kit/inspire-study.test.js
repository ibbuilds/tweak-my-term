'use strict';
// The design study (catalog/inspiration/design-study.json) joins rices as `study` and lifts the best ones.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const I = require('../../kit/inspire');

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rices-sample.json'), 'utf8'));
const base = () => Object.values(raw).map(I.normalize);
const st = (id, quality, mood, extra = {}) => ({ id, quality, mood, whyItWorks: `why ${id}`, build: `build ${id}`, elements: { art: 'figlet banner' }, ...extra });

test('withStudy attaches the study note, or null', () => {
  const e = I.withStudy(base(), [st('fx0001', 5, ['vaporwave'])]);
  assert.strictEqual(e.find((x) => x.id === 'fx0001').study.quality, 5);
  assert.strictEqual(e.find((x) => x.id === 'fx0002').study, null);
});

test('study moods are searchable and a higher study quality ranks first', () => {
  const ids = base().map((e) => e.id);
  const [a, b] = [ids[2], ids[3]];
  const e = I.withStudy(base(), [st(a, 3, ['zorblax']), st(b, 5, ['zorblax'])]);
  const r = I.rank(e, 'zorblax', { limit: 5, sort: 'relevance', diverse: false });
  assert.deepStrictEqual(r.results.map((x) => x.id).slice(0, 2), [b, a]);
});

test('formatResults prints why the studied setup works and how to build it', () => {
  const e = I.withStudy(base(), [st('fx0001', 5, ['zorblax'])]);
  const text = I.formatResults(I.rank(e, 'zorblax', { limit: 3 }));
  assert.match(text, /study: 5\/5/);
  assert.match(text, /why fx0001/);
  assert.match(text, /build fx0001/);
});

test('the shipped design study loads and every entry has a quality and a build note', () => {
  const list = I.loadStudy();
  assert.ok(list.length > 100);
  for (const s of list) { assert.ok(s.quality >= 1 && s.quality <= 5, s.id); assert.strictEqual(typeof s.build, 'string', s.id); }
});
