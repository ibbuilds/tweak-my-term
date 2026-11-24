'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseRects } = require('../../kit/mask');

const ROOT = path.join(__dirname, '..', '..');
const bench = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'bench', 'bench.json'), 'utf8'));
const annotations = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'inspiration', 'annotations.json'), 'utf8'));

test('bench.json: 10 references, 7 dev and 3 holdout, unique ids known to the annotation set', () => {
  assert.strictEqual(bench.refs.length, 10);
  assert.strictEqual(bench.refs.filter((r) => r.split === 'dev').length, 7);
  assert.strictEqual(bench.refs.filter((r) => r.split === 'holdout').length, 3);
  const ids = bench.refs.map((r) => r.id);
  assert.strictEqual(new Set(ids).size, 10);
  for (const id of ids) assert.ok(annotations.entries.some((e) => e.id === id), `${id} is annotated`);
  assert.ok(bench.reserves.length >= 1 && bench.reserves.every((r) => !ids.includes(r.id)));
});

test('bench.json: every ref links its source and has measured rects or "todo"; facts only', () => {
  for (const r of bench.refs) {
    assert.strictEqual(r.source.reddit, `https://redd.it/${r.id}`);
    assert.ok(r.rects === 'todo' || parseRects(r.rects).length >= 1, `${r.id} rects`);
    assert.strictEqual(r.boxes.values.length, r.windows, `${r.id}: one annotated box per window`);
    for (const b of r.boxes.values) assert.ok(b.length === 4 && b.every((v) => v >= 0 && v <= 1), `${r.id} box ${b}`);
  }
  const text = fs.readFileSync(path.join(ROOT, 'catalog', 'bench', 'bench.json'), 'utf8');
  assert.ok(!/[A-Za-z]:\\|\/Users\/|\/home\//.test(text), 'no absolute local paths');
});

test('evals/bench/results.jsonl: every line is a JSON record with the documented keys', () => {
  const file = path.join(ROOT, 'evals', 'bench', 'results.jsonl');
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const keys = ['date', 'tmt_commit', 'mode', 'ref', 'split', 'os', 'terminal', 'iteration', 'scores', 'weighted', 'pass', 'metrics', 'judge', 'cost'];
  for (const line of lines) {
    const rec = JSON.parse(line);
    for (const k of keys) assert.ok(k in rec, `missing ${k}`);
    assert.ok(['dev', 'holdout'].includes(rec.split) || rec.split === 'other');
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'evals', 'bench', 'README.md')), 'format is documented');
});
