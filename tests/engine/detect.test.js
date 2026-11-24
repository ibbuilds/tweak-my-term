'use strict';
const mkTmp = require('../_tmp');
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const home = mkTmp('tmt-detect-');
process.env.TMT_HOME = home;
const paths = require('../../engine/paths');
const sys = require('../../engine/sys');
const catalog = require('../../engine/catalog');
const detect = require('../../engine/detect');

const touch = (...p) => { const f = path.join(home, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };

test('exeCandidates expands %LOCALAPPDATA%, ~ and * against the home', () => {
  const zel = touch('AppData', 'Local', 'Zellij', 'zellij.exe');
  const shim = touch('scoop', 'shims', 'fastfetch.exe');
  const pkg = touch('AppData', 'Local', 'Microsoft', 'WinGet', 'Packages', 'Foo.Bar_abc', 'bar.exe');
  assert.deepStrictEqual(paths.exeCandidates(['%LOCALAPPDATA%\\Zellij\\zellij.exe']), [zel]);
  assert.deepStrictEqual(paths.exeCandidates(['~/scoop/shims/fastfetch.exe']), [shim]);
  assert.deepStrictEqual(paths.exeCandidates(['%LOCALAPPDATA%/Microsoft/WinGet/Packages/Foo.*/bar.exe']), [pkg]);
});

test('exeCandidates skips an unset variable and a folder that is not there', () => {
  delete process.env.TMT_TEST_UNSET;
  assert.deepStrictEqual(paths.exeCandidates(['%TMT_TEST_UNSET%/x.exe', '~/nope/x.exe', '%LOCALAPPDATA%/Nope/*/x.exe']), []);
});

test('%ProgramFiles% comes from the environment', () => {
  const pf = path.join(home, 'PF');
  const prev = process.env.ProgramFiles; process.env.ProgramFiles = pf;
  try {
    const f = touch('PF', 'WezTerm', 'wezterm.exe');
    assert.deepStrictEqual(paths.exeCandidates(['%ProgramFiles%/WezTerm/wezterm.exe']), [f]);
  } finally { if (prev === undefined) delete process.env.ProgramFiles; else process.env.ProgramFiles = prev; }
});

test('findTool falls back to known paths; resolveCmd stays PATH-only', () => {
  const f = touch('AppData', 'Local', 'Zellij', 'zellij.exe');
  assert.strictEqual(sys.resolveCmd('tmt-no-such-tool'), null);
  assert.strictEqual(sys.findTool('tmt-no-such-tool', []), null);
  assert.strictEqual(sys.findTool('tmt-no-such-tool', ['%LOCALAPPDATA%/Zellij/zellij.exe']), f);
});

test('probe reports an installed tool found off PATH, with its path', async () => {
  const tool = { id: 'fake', category: 'tool', os: { windows: { supported: true, detect: ['tmt-no-such-tool', '--version'], paths: [process.execPath] } } };
  const r = await detect.probe(tool, 'windows');
  assert.strictEqual(r.installed, true);
  assert.strictEqual(r.path, process.execPath);
  assert.strictEqual(r.onPath, false);
  assert.match(r.version, /^\d+\.\d+/);
});

test('probe says not installed when neither PATH nor known paths have it', async () => {
  const tool = { id: 'fake', category: 'tool', os: { windows: { supported: true, detect: ['tmt-no-such-tool', '--version'], paths: ['~/nope/x.exe'] } } };
  assert.deepStrictEqual(await detect.probe(tool, 'windows'), { installed: false });
});

test('the catalog lists known install paths for wezterm and zellij on Windows', () => {
  assert.ok(catalog.knownPaths('wezterm', 'windows').some((p) => /WezTerm/i.test(p)));
  assert.ok(catalog.knownPaths('zellij', 'windows').some((p) => /Zellij/i.test(p)));
  assert.deepStrictEqual(catalog.knownPaths('tmt-no-such-tool', 'windows'), []);
});
