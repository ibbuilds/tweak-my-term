'use strict';
// Per-user Nerd Font install, no admin: download the release zip, extract, copy the
// font files into the user font folder (and register them on Windows).

const fs = require('fs');
const os = require('os');
const path = require('path');
const paths = require('./paths');
const sys = require('./sys');

const URL = (name) => `https://github.com/ryanoasis/nerd-fonts/releases/latest/download/${name}.zip`;
const REG = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts';

function fontDir(osName = paths.platform()) {
  if (osName === 'windows') return path.join(paths.localAppData(), 'Microsoft', 'Windows', 'Fonts');
  if (osName === 'macos') return path.join(paths.home(), 'Library', 'Fonts');
  return path.join(paths.home(), '.local', 'share', 'fonts');
}

/** Font files already in the user or system font folders whose name starts with `name`. */
function installed(name, osName = paths.platform()) {
  const dirs = [fontDir(osName)];
  if (!paths.fake()) {
    if (osName === 'windows') dirs.push(path.join(process.env.SystemRoot || 'C:\\Windows', 'Fonts'));
    if (osName === 'macos') dirs.push('/Library/Fonts');
    if (osName === 'linux') dirs.push('/usr/share/fonts', '/usr/local/share/fonts');
  }
  const want = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const hits = [];
  const walk = (d, depth) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory() && depth < 3) walk(f, depth + 1);
      else if (/\.(ttf|otf)$/i.test(e.name) && e.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(want)) hits.push(f);
    }
  };
  dirs.forEach((d) => walk(d, 0));
  return hits;
}

/**
 * Files of a Nerd Font release that is already installed. Release "JetBrainsMono" ships
 * "JetBrainsMonoNerdFont-*.ttf" (older zips "... NF"); the plain "JetBrainsMono-*.ttf" does not count.
 */
function releaseInstalled(name, osName = paths.platform()) {
  const stem = name.replace(/^NerdFonts?SymbolsOnly$/i, 'Symbols');
  const nerd = (f) => /nerdfont|nf[mp]?[-_.]|nf$/i.test(path.parse(f).name.replace(/[^a-z0-9_.-]/gi, ''));
  return installed(stem, osName).filter(nerd);
}

/**
 * Install a Nerd Font release (e.g. "JetBrainsMono", "NerdFontsSymbolsOnly").
 * Returns { files: [created paths], registry: [value names] } for the restore manifest.
 */
function install(name, { exec = sys.exec, osName = paths.platform() } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-font-'));
  const zip = path.join(tmp, `${name}.zip`);
  const dl = exec('curl', ['-fsSL', '--retry', '2', '-o', zip, URL(name)], { timeout: 300000 });
  if (dl.status !== 0) throw new Error(`font download failed for ${name}: ${dl.stderr.trim()}`);
  const out = path.join(tmp, 'x');
  fs.mkdirSync(out);
  let ex = exec('tar', ['-xf', zip, '-C', out]);
  if (ex.status !== 0) ex = exec('unzip', ['-o', '-q', zip, '-d', out]);
  if (ex.status !== 0) throw new Error(`could not extract ${zip}: install unzip or bsdtar`);
  const dir = fontDir(osName);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  const registry = [];
  for (const f of fs.readdirSync(out)) {
    if (!/\.(ttf|otf)$/i.test(f)) continue;
    const dest = path.join(dir, f);
    if (fs.existsSync(dest)) continue;
    fs.copyFileSync(path.join(out, f), dest);
    files.push(dest);
    if (osName === 'windows' && !paths.fake()) {
      const value = `${path.parse(f).name} (TrueType)`;
      const r = exec('reg', ['add', REG, '/v', value, '/t', 'REG_SZ', '/d', dest, '/f']);
      if (r.status === 0) registry.push(value);
    }
  }
  if (osName === 'linux') exec('fc-cache', ['-f', dir]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { files, registry };
}

function uninstall({ files = [], registry = [] }, { exec = sys.exec } = {}) {
  for (const f of files) fs.rmSync(f, { force: true });
  for (const v of registry) exec('reg', ['delete', REG, '/v', v, '/f']);
}

const compact = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// Family names (name IDs 1 and 16) from a TTF/OTF name table, reading only the bytes needed.
function familyNames(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const rd = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
    const head = rd(0, 12);
    const n = head.readUInt16BE(4);
    if (n > 100) return [];
    const dir = rd(12, n * 16);
    let off = -1, len = 0;
    for (let i = 0; i < n; i++) if (dir.toString('latin1', i * 16, i * 16 + 4) === 'name') { off = dir.readUInt32BE(i * 16 + 8); len = dir.readUInt32BE(i * 16 + 12); }
    if (off < 0 || len > 1 << 20) return [];
    const t = rd(off, len);
    const count = t.readUInt16BE(2), strOff = t.readUInt16BE(4), out = new Set();
    for (let i = 0; i < count; i++) {
      const r = 6 + i * 12;
      const platform = t.readUInt16BE(r), id = t.readUInt16BE(r + 6), l = t.readUInt16BE(r + 8), o = t.readUInt16BE(r + 10);
      if (id !== 1 && id !== 16) continue;
      const s = t.subarray(strOff + o, strOff + o + l);
      out.add(platform === 3 || platform === 0 ? Buffer.from(s).swap16().toString('utf16le') : s.toString('latin1'));
    }
    return [...out];
  } catch { return []; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

let familyCache = null;
/** True when a font of this family is installed: by file name first, then by the fonts' own family names. */
function familyInstalled(family, osName = paths.platform()) {
  const want = compact(family);
  if (!want) return true;
  if (installed(family, osName).length) return true;
  if (paths.fake()) return false;
  if (!familyCache) {
    familyCache = new Set();
    const files = installed('', osName);
    for (const f of files) for (const name of familyNames(f)) familyCache.add(compact(name));
  }
  return familyCache.has(want);
}

/** A staged Nerd Fonts release ("JetBrainsMono") provides "JetBrainsMono Nerd Font", "... Mono" and "... Propo". */
// The release name and the family stem can differ (CascadiaCode -> "CaskaydiaCove NF"), so the catalog's family counts too.
function stagedProvides(staged, family) {
  if (!/nerd ?font|\bnf\b/i.test(family)) return false;
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'catalog', 'fonts', 'nerd-fonts', 'fonts.json'), 'utf8')); } catch { /* catalog optional */ }
  const stem = (s) => compact(String(s).replace(/\s+(nerd ?font( mono| propo)?|nf[mp]?)$/i, ''));
  const want = stem(family);
  return staged.some((n) => {
    const row = list.find((r) => r.name === n);
    return want === stem(n) || (row && want === stem(row.family));
  });
}

module.exports = { install, uninstall, installed, releaseInstalled, familyInstalled, stagedProvides, familyNames, fontDir, URL };
