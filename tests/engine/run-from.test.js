'use strict';
// tmt new --from: the next round of a look starts from the last round's design work.
const mkTmp = require('../_tmp');
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

function freshHome() {
  const h = mkTmp('tmt-from-');
  process.env.TMT_HOME = h;
  delete process.env.TMT_STATE;
  return h;
}
const run = require('../../engine/run');

function src(name, content) {
  const f = path.join(mkTmp('tmt-src-'), name);
  fs.writeFileSync(f, content);
  return f;
}
const read = (f) => fs.readFileSync(f, 'utf8');

function designedRun() {
  const st = run.newRun({ note: 'round one' });
  const dir = run.runDir(st.id);
  for (const d of ['files', 'refs', 'bg']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.md'), 'Asked:\n- Q: a A: b\n');
  for (const n of ['a.png', 'b.png', 'c.png']) fs.writeFileSync(path.join(dir, 'refs', n), 'img');
  fs.writeFileSync(path.join(dir, 'bg', 'bg.png'), 'bgimg');
  fs.writeFileSync(path.join(dir, 'files', 'x.txt'), 'one');
  fs.writeFileSync(path.join(dir, 'preview.png'), 'p');
  return { st, dir };
}

test('new --from copies the design work and re-stages the files', () => {
  freshHome();
  const { st: a, dir } = designedRun();
  run.stageFile('write', '~/x.txt', path.join(dir, 'files', 'x.txt'));
  run.stageFont('JetBrainsMono');
  run.stageCheck([process.execPath, '-e', '0']);
  run.stageShell('bash');
  const b = run.newRun({ from: a.id });
  const nd = run.runDir(b.id);
  assert.strictEqual(b.from, a.id);
  assert.strictEqual(run.status().from, a.id);
  for (const f of ['brief.md', 'refs/a.png', 'bg/bg.png', 'files/x.txt', 'preview.png']) assert.ok(fs.existsSync(path.join(nd, f)), f);
  assert.strictEqual(b.files.length, 1);
  assert.deepStrictEqual(b.fonts, ['JetBrainsMono']);
  assert.strictEqual(b.checks.length, 1);
  assert.deepStrictEqual(b.shells, ['bash']);
  // the plan reads the copied draft, so editing it is all a round needs
  fs.writeFileSync(path.join(nd, 'files', 'x.txt'), 'two');
  const p = run.plan();
  assert.strictEqual(read(path.join(nd, p.files[0].proposed)), 'two');
  assert.ok(p.steps.brief && p.steps.preview);
  assert.strictEqual(read(path.join(dir, 'files', 'x.txt')), 'one');
});

test('new --from re-attaches look.json as the run\'s look', () => {
  freshHome();
  const { st: a } = designedRun();
  run.setLook(path.join(__dirname, '..', 'kit', 'fixtures', 'look.json'));
  const b = run.newRun({ from: a.id });
  assert.ok(fs.existsSync(path.join(run.runDir(b.id), 'look.json')));
  assert.strictEqual(b.look, 'look.json');
  assert.ok(run.readLook(b));
});

test('new --from last picks the most recent run, and carries installs only until applied', () => {
  freshHome();
  const a = run.newRun();
  run.stageFile('write', '~/x.txt', src('x', 'x'));
  run.stageInstall('winget', 'Some.Tool');
  const b = run.newRun({ from: 'last' });
  assert.strictEqual(b.from, a.id);
  assert.strictEqual(b.installs.length, 1);
  run.approve(run.plan().hash);
  run.apply({ allowInstalls: true });
  assert.throws(() => run.newRun({ from: 'last' }), /unfinished/);
  const c = run.newRun({ from: 'last', force: true });
  assert.strictEqual(c.from, b.id);
  assert.strictEqual(c.installs.length, 0);
  assert.strictEqual(c.files.length, 1);
});

test('new --from names a missing run', () => {
  freshHome();
  assert.throws(() => run.newRun({ from: 'last' }), /no earlier run/);
  assert.throws(() => run.newRun({ from: 'nope' }), /not found/);
});

test('refusing a new run says what to do; --force says what it abandoned', () => {
  freshHome();
  const a = run.newRun();
  run.stageFile('write', '~/x.txt', src('x', 'x'));
  run.approve(run.plan().hash);
  run.apply();
  assert.throws(() => run.newRun(), (e) => /tmt measure/.test(e.message) && /tmt restore/.test(e.message) && /--force/.test(e.message));
  const b = run.newRun({ force: true });
  assert.strictEqual(b.abandoned.id, a.id);
});

test('a new run notes the open run it sets aside', () => {
  freshHome();
  const a = run.newRun();
  assert.strictEqual(run.newRun().setAside.id, a.id);
});

test('new --from carries drafts kept in any folder of the run, not only files/', () => {
  freshHome();
  const { st: a, dir } = designedRun();
  fs.mkdirSync(path.join(dir, 'out', 'cfg'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'out', 'cfg', 'w.lua'), 'round one');
  run.stageFile('write', '~/w.lua', path.join(dir, 'out', 'cfg', 'w.lua'));
  const b = run.newRun({ from: a.id, force: true });
  const draft = path.join(run.runDir(b.id), 'out', 'cfg', 'w.lua');
  assert.strictEqual(read(draft), 'round one', 'the draft is in the new run');
  fs.writeFileSync(draft, 'round two');
  const p = run.plan();
  assert.match(p.files[0].diff || '', /round two/, 'editing the carried draft changes the plan');
});
