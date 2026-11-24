'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const D = require('../../kit/dash');

const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-dash-'));
const CLI = path.join(__dirname, '..', '..', 'engine', 'cli.js');
const BENTO = {
  accent: '#a6d189', frame: '#59636e', fill: '#1b2023', text: '#d8dee9', dim: '#7c8790', gap: 2,
  cols: [3, 4, 3], rows: [2, 3, 2],
  cards: [
    { widget: 'fetch', at: [0, 0], title: 'sys' },
    { widget: 'clock', at: [0, 1] },
    { widget: 'bonsai', at: [1, 0], span: [1, 2], seed: 21 },
    { widget: 'bars', at: [2, 0], span: [1, 2] },
    { widget: 'cmd', at: [0, 2], span: [3, 1], title: 'log', cmd: 'node -e "console.log(\'line one\');console.log(\'line two\')"' },
  ],
};
const render = (cfg, cols = 120, rows = 40, env = {}) => {
  const file = path.join(tmp(), 'dash.js');
  fs.writeFileSync(file, D.script(cfg));
  const r = spawnSync(process.execPath, [file], { encoding: 'utf8', timeout: 60000, env: { ...process.env, TMT_DASH_ONCE: '1', TMT_DASH_TIME: '2021-10-02T17:40:00', COLUMNS: String(cols), LINES: String(rows), ...env } });
  assert.strictEqual(r.status, 0, r.stderr);
  return { raw: r.stdout, lines: strip(r.stdout).replace(/\n$/, '').split('\n') };
};

test('cards are rounded frames with gaps between them, and the frame fits the pane', () => {
  const { lines } = render(BENTO);
  assert.strictEqual(lines.length, 40);
  for (const l of lines) assert.ok([...l].length <= 119, `row fits: ${[...l].length}`);
  const tops = lines.map((l, y) => [y, (l.match(/╭/g) || []).length]).filter(([, n]) => n);
  assert.deepStrictEqual(tops.map(([y]) => y).slice(0, 1), [1], 'outer margin of one row');
  assert.strictEqual(tops[0][1], 3, 'three cards start on the first card row');
  assert.ok(lines.join('\n').split('╰').length - 1 === 5, 'five cards closed');
  const first = lines[1];
  const gap = first.indexOf('╭', first.indexOf('╮')) - first.indexOf('╮') - 1;
  assert.strictEqual(gap, 2, 'the gap between cards');
});

test('titles sit in the top border; fetch, clock, bonsai, bars and cmd all draw', () => {
  const { lines } = render(BENTO);
  const all = lines.join('\n');
  assert.match(lines[1], /╭─ sys ─/);
  assert.match(all, new RegExp(os.hostname().slice(0, 8).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'fetch shows the host');
  assert.match(all, /2021-10-02/, 'clock date');
  assert.ok((all.match(/█/g) || []).length > 40, 'big pixel digits and bars');
  assert.match(all, /&&&/, 'bonsai crown');
  assert.match(all, /\(_\)/, 'bonsai pot feet');
  assert.match(all, /line one[\s\S]*line two/, 'command output');
});

test('fill paints card cells and leaves the gaps on the terminal background', () => {
  const { raw } = render(BENTO);
  assert.ok(raw.includes('\x1b[48;2;27;32;35m'), 'card fill background');
  const row = raw.split('\n')[2];
  assert.match(row, /\x1b\[49m(\x1b\[[0-9;]*m)*│  │/, 'the gap and the frame line stay on the terminal background');
  assert.match(row, /│\x1b\[48;2;27;32;35m/, 'the inside is filled');
});

test('small panes still render every card without overflow', () => {
  for (const [c, r] of [[60, 20], [80, 24], [200, 60]]) {
    const { lines } = render(BENTO, c, r);
    assert.ok(lines.length <= r);
    for (const l of lines) assert.ok([...l].length <= c - 1, `${c}x${r} fits: ${[...l].length}`);
    assert.strictEqual(lines.join('\n').split('╰').length - 1, 5, `${c}x${r} has five cards`);
  }
});

test('script() rejects unknown widgets, cards outside the grid and overlapping cards', () => {
  assert.throws(() => D.script({ cols: [1], rows: [1], cards: [{ widget: 'nope', at: [0, 0] }] }), /widget/);
  assert.throws(() => D.script({ cols: [1], rows: [1], cards: [{ widget: 'clock', at: [1, 0] }] }), /outside/);
  assert.throws(() => D.script({ cols: [1, 1], rows: [1], cards: [{ widget: 'clock', at: [0, 0], span: [2, 1] }, { widget: 'fetch', at: [1, 0] }] }), /overlap/);
  assert.throws(() => D.script({ accent: 'green', cols: [1], rows: [1], cards: [{ widget: 'clock', at: [0, 0] }] }), /accent/);
  assert.throws(() => D.script({ cols: [1], rows: [1], cards: [{ widget: 'cmd', at: [0, 0] }] }), /cmd/);
});

test('cli: tmt art dash writes a runnable script from a config file', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'dash.json'), JSON.stringify(BENTO));
  const r = spawnSync(process.execPath, [CLI, 'art', 'dash', 'd.js', '--config', 'dash.json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(dir, 'd.js')));
  assert.notStrictEqual(spawnSync(process.execPath, [CLI, 'art', 'dash', 'd.js'], { cwd: dir, encoding: 'utf8', env: { ...process.env, TMT_HOME: dir } }).status, 0, 'needs --config');
});
