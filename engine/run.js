'use strict';
// The run: one change to a user's terminal, from staged files to a verified, measured
// result, with a byte-for-byte undo. Every step checks the one before it.
//
//   open -> planned -> approved -> applied -> verified -> done
//                                       \-> failed            any applied run -> restored

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const paths = require('./paths');
const jsonc = require('./jsonc');
const blocks = require('./blocks');
const { diff } = require('./diff');
const installers = require('./installers');
const fonts = require('./fonts');
const sys = require('./sys');
const schema = require('./schema');
const text = require('./text');

const KINDS = ['write', 'block', 'merge-json'];
const OPEN = ['open', 'planned', 'approved'];

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const now = () => new Date().toISOString();

class GateError extends Error {}

// ---------- storage ----------
const runsDir = () => path.join(paths.stateRoot(), 'runs');
const runDir = (id) => path.join(runsDir(), id);
const pointer = () => path.join(paths.stateRoot(), 'current');

function save(st) {
  st.updated = now();
  fs.mkdirSync(runDir(st.id), { recursive: true });
  fs.writeFileSync(path.join(runDir(st.id), 'state.json'), JSON.stringify(st, null, 2) + '\n');
  return st;
}

function load(id) {
  const f = path.join(runDir(id), 'state.json');
  if (!fs.existsSync(f)) throw new GateError(`run ${id} not found`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function current() {
  try { return load(fs.readFileSync(pointer(), 'utf8').trim()); } catch { return null; }
}

function list() {
  if (!fs.existsSync(runsDir())) return [];
  return fs.readdirSync(runsDir()).sort().map((id) => { try { const s = load(id); return { id, status: s.status, created: s.created }; } catch { return null; } }).filter(Boolean);
}

const unfinished = (st) => st && (st.status === 'applied' || st.status === 'verified' || (st.status === 'failed' && st.applied));

function requireOpen() {
  const st = current();
  if (!st || !OPEN.includes(st.status)) throw new GateError('no open run: start one with `tmt new`');
  return st;
}

function invalidate(st) {
  if (st.status !== 'open') { st.status = 'open'; st.plan = null; st.approved = null; }
}

// ---------- new ----------
// What to do with a run that is applied but not finished, by where it stands.
function finishAdvice(cur) {
  const finish = cur.status === 'applied' ? 'run `tmt verify`, then `tmt measure`, to finish it' : cur.status === 'verified' ? 'run `tmt measure` to finish it' : null;
  return [finish, `\`tmt restore ${cur.id}\` to undo it`, '`tmt new --force` to abandon it (its changes stay applied)'].filter(Boolean).join('; or ');
}

// The design work a round hands to the next: the brief, what was looked at, the look, drafts and art.
const CARRIED = ['brief.md', 'refs', 'bg', 'files', 'look.json', 'detect.json', 'current.json', 'preview.png', 'preview.html', 'anchor.png', 'audit.md', 'audit.json'];

function newRun({ force = false, note = '', from = null } = {}) {
  const cur = current();
  if (unfinished(cur) && !force) {
    throw new GateError(`run ${cur.id} is applied but unfinished (${cur.status}). To go on: ${finishAdvice(cur)}.`);
  }
  let parent = null;
  if (from) {
    const id = from === 'last' ? (list().sort((x, y) => String(x.created).localeCompare(String(y.created))).map((r) => r.id).pop() || null) : from;
    if (!id) throw new GateError('--from last: no earlier run to start from');
    parent = load(id);
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const id = `${stamp}-${crypto.randomBytes(2).toString('hex')}`;
  const st = save({ id, created: now(), os: paths.platform(), status: 'open', note, from: parent ? parent.id : undefined, files: [], installs: [], fonts: [], checks: [], shells: [], look: null, plan: null, approved: null, applied: null });
  if (unfinished(cur)) st.abandoned = { id: cur.id, status: cur.status };
  else if (cur && OPEN.includes(cur.status) && cur.id !== (parent && parent.id)) st.setAside = { id: cur.id, status: cur.status };
  if (parent) carryOver(st, parent);
  save(st);
  fs.mkdirSync(paths.stateRoot(), { recursive: true });
  fs.writeFileSync(pointer(), id);
  return st;
}

// Copy the parent's design work into st and re-stage what it had staged. Files whose draft sits in the
// parent's run folder now point at the copy, so editing the draft is enough (plan re-reads it).
function carryOver(st, parent) {
  const from = runDir(parent.id), to = runDir(st.id);
  for (const name of CARRIED) if (fs.existsSync(path.join(from, name))) fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true });
  // drafts the agent kept elsewhere in the run folder (out/, cfg/ ...) come along too
  for (const f of parent.files) {
    if (!f.draft || fs.existsSync(path.join(to, f.draft)) || !fs.existsSync(path.join(from, f.draft))) continue;
    fs.mkdirSync(path.dirname(path.join(to, f.draft)), { recursive: true });
    fs.copyFileSync(path.join(from, f.draft), path.join(to, f.draft));
  }
  for (const f of parent.files) {
    const draft = f.draft && fs.existsSync(path.join(to, f.draft)) ? f.draft : null;
    const buf = fs.readFileSync(path.join(draft ? to : from, draft || f.source));
    fs.mkdirSync(path.join(to, 'staged'), { recursive: true });
    fs.writeFileSync(path.join(to, f.source), buf);
    st.files.push({ ...f });
  }
  if (!parent.applied) st.installs = parent.installs.map((i) => ({ ...i }));
  st.fonts = [...parent.fonts];
  st.checks = parent.checks.map((c) => [...c]);
  st.shells = [...parent.shells];
  if (parent.look && fs.existsSync(path.join(to, 'look.json'))) {
    try { attachLook(st, path.join(to, 'look.json')); } catch { st.look = parent.look; } // a spec the schema has outgrown stays as it was
  }
}

// ---------- stage ----------
// A string value mangled on its way through a shell: "\n" or "\b" from an unescaped Windows
// path, or a template placeholder that was never filled in.
function brokenString(v, at = '') {
  if (typeof v === 'string') {
    if (/[\u0000-\u001f]/.test(v)) return { at, value: v, why: 'a control character (an unescaped backslash?)' };
    const m = /\$\{[^}]*\}/.exec(v);
    if (m) return { at, value: v, why: `an unexpanded ${m[0]}` };
    return null;
  }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const r = brokenString(x, at ? (Array.isArray(v) ? `${at}[${k}]` : `${at}.${k}`) : k);
      if (r) return r;
    }
  }
  return null;
}

function stageFile(kind, target, source, { os: osName } = {}) {
  const st = requireOpen();
  if (!KINDS.includes(kind)) throw new GateError(`unknown kind "${kind}" (use ${KINDS.join(', ')})`);
  const abs = paths.target(target, { os: osName || st.os });
  if (!fs.existsSync(source)) throw new GateError(`source file ${source} not found`);
  const buf = fs.readFileSync(source);
  if (kind === 'block') blocks.markerFor(abs);
  if (kind === 'merge-json') {
    let frag;
    try { frag = jsonc.parse(buf.toString('utf8')); } catch (e) { throw new GateError(`${source} is not valid JSON(C): ${e.message}`); }
    const bad = brokenString(frag);
    if (bad) throw new GateError(`${source}: ${bad.at} = ${JSON.stringify(bad.value)} has ${bad.why}; write the fragment with JSON.stringify (paths need \\ in JSON) instead of a shell heredoc`);
  }
  const dir = path.join(runDir(st.id), 'staged');
  fs.mkdirSync(dir, { recursive: true });
  const existing = st.files.findIndex((f) => f.target === target);
  const n = existing >= 0 ? existing : st.files.length;
  const name = `${String(n).padStart(3, '0')}-${path.basename(source)}`;
  fs.writeFileSync(path.join(dir, name), buf);
  const entry = { kind, target, source: `staged/${name}` };
  // a draft kept in the run folder: a later round copies it and plan re-reads it
  const rel = path.relative(runDir(st.id), path.resolve(source));
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !rel.split(path.sep)[0].startsWith('staged')) entry.draft = rel.split(path.sep).join('/');
  if (existing >= 0) st.files[existing] = entry; else st.files.push(entry);
  invalidate(st);
  return save(st);
}

function stageInstall(manager, id) {
  const st = requireOpen();
  installers.command(manager, id); // validates the manager
  if (!st.installs.some((i) => i.manager === manager && i.id === id)) st.installs.push({ manager, id });
  invalidate(st);
  return save(st);
}

function stageFont(name) {
  const st = requireOpen();
  if (!/^[A-Za-z0-9-]+$/.test(name)) throw new GateError(`"${name}" is not a Nerd Fonts release name (e.g. JetBrainsMono)`);
  if (!st.fonts.includes(name)) st.fonts.push(name);
  invalidate(st);
  return save(st);
}

function stageCheck(argv) {
  const st = requireOpen();
  if (!Array.isArray(argv) || !argv.length) throw new GateError('a check needs a command');
  if (argv.some((a) => String(a).includes('{file}'))) throw new GateError('the check has an unfilled {file}: name the file, or leave it out (verify already runs the catalog validator for each config it knows)');
  // verify runs from wherever the agent is then; pin relative file arguments to where they are now.
  st.checks.push(argv.map((a, n) => (n > 0 && !path.isAbsolute(a) && !a.startsWith('-') && !a.startsWith('~')
    && /[\\/.]/.test(a) && fs.existsSync(a) ? path.resolve(a) : a)));
  invalidate(st);
  return save(st);
}

function stageShell(id) {
  const st = requireOpen();
  if (!st.shells.includes(id)) st.shells.push(id);
  return save(st);
}

function setLook(file) {
  return save(attachLook(requireOpen(), file));
}

function attachLook(st, file) {
  const look = jsonc.parse(fs.readFileSync(file, 'utf8'));
  const errs = schema.check('look', look);
  if (errs.length) throw new GateError(`look spec is invalid:\n  ${errs.join('\n  ')}`);
  fs.writeFileSync(path.join(runDir(st.id), 'look.json'), JSON.stringify(look, null, 2) + '\n');
  st.look = 'look.json';
  if (!st.shells.length && look.shells) st.shells = look.shells.map((s) => s.id);
  return st;
}

function readLook(st) {
  if (!st.look) return null;
  try { return JSON.parse(fs.readFileSync(path.join(runDir(st.id), st.look), 'utf8')); } catch { return null; }
}

// ---------- plan ----------
function propose(kind, abs, before, staged) {
  if (kind === 'write') return staged;
  const cur = text.decode(before);
  const add = text.decode(staged).text;
  if (kind === 'block') {
    if (cur.text && !cur.text.includes('>>> tweak-my-term >>>') && blocks.alreadyPresent(cur.text, add, abs)) return before;
    return text.encode(blocks.applyBlock(cur.text, add, abs), before ? cur.enc : 'utf8');
  }
  const base = cur.text && cur.text.trim() ? jsonc.parse(cur.text) : {};
  const merged = jsonc.merge(base, jsonc.parse(add));
  // nothing to change: keep the user's bytes (and their formatting and comments)
  if (before && JSON.stringify(merged) === JSON.stringify(base)) return before;
  const eol = cur.text && cur.text.includes('\r\n') ? '\r\n' : '\n';
  const out = jsonc.stringify(merged, jsonc.styleOf(cur.text), jsonc.indentOf(cur.text)).replace(/\n/g, eol) + eol;
  return text.encode(out, before ? cur.enc : 'utf8');
}

const isBinary = (b) => text.isBinary(b);

/** Windows Terminal start keys (defaultProfile, startupActions, launchMode...) a staged file changes. */
function startupChanges(files, dir) {
  const KEYS = ['defaultProfile', 'startupActions', 'launchMode', 'firstWindowPreference'];
  const out = new Set();
  for (const f of files) {
    if (!/WindowsTerminal[^\\/]*[\\/]LocalState[\\/]settings\.json$/i.test(f.abs) || f.change === 'unchanged') continue;
    const parse = (buf) => { try { return require('./jsonc').parse(text.decode(buf).text) || {}; } catch { return {}; } };
    const before = fs.existsSync(f.abs) ? parse(fs.readFileSync(f.abs)) : {};
    const after = parse(fs.readFileSync(path.join(dir, f.proposed)));
    for (const k of KEYS) if (JSON.stringify(before[k]) !== JSON.stringify(after[k]) && after[k] !== undefined) out.add(k);
  }
  return [...out];
}

function plan({ os: osName, startup = false } = {}) {
  const st = requireOpen();
  if (!st.files.length && !st.installs.length && !st.fonts.length) throw new GateError('nothing staged: use `tmt stage ...` first');
  const dir = runDir(st.id);
  const pdir = path.join(dir, 'proposed');
  fs.rmSync(pdir, { recursive: true, force: true });
  fs.mkdirSync(pdir, { recursive: true });
  for (const f of st.files) if (f.draft && fs.existsSync(path.join(dir, f.draft))) fs.copyFileSync(path.join(dir, f.draft), path.join(dir, f.source));
  const files = st.files.map((f, n) => {
    const abs = paths.target(f.target, { os: osName || st.os });
    const before = fs.existsSync(abs) ? fs.readFileSync(abs) : null;
    const staged = fs.readFileSync(path.join(dir, f.source));
    const after = propose(f.kind, abs, before, staged);
    const proposed = `proposed/${String(n).padStart(3, '0')}`;
    fs.writeFileSync(path.join(dir, proposed), after);
    const change = !before ? 'create' : before.equals(after) ? 'unchanged' : 'modify';
    const d = isBinary(before) || isBinary(after) ? (change === 'unchanged' ? '' : '(binary file)\n') : diff(text.decode(before).text, text.decode(after).text);
    return { kind: f.kind, target: f.target, abs, display: paths.pretty(abs), beforeHash: before ? sha(before) : null, afterHash: sha(after), proposed, change, diff: d };
  });
  const takeover = startup ? [] : startupChanges(files, dir);
  if (takeover.length) throw new GateError(`This look changes what Windows Terminal opens at start (${takeover.join(', ')}): every new window, the user's daily one included, would open the look instead of their shell. Put the look in its own profile instead; only if the user asked for it to open at start: tmt plan --startup`);
  const noFont = fontsMissing(dir, st);
  if (noFont.length) throw new GateError(noFont.map((m) => `The look uses the font "${m.family}" (${m.where}), which is not installed and not staged, so the terminal would fall back to another font and break text and icons. Stage it: tmt stage font ${m.release}`).join('\n'));
  const fontsNeeded = st.fonts.map((name) => ({ name, present: fonts.releaseInstalled(name, st.os).length > 0 }));
  const installs = st.installs.map((i) => ({ ...i, command: installers.display(i.manager, i.id), sudo: installers.needsSudo(i.manager) }));
  const hash = sha(JSON.stringify({ files: files.map((f) => [f.kind, f.abs, f.beforeHash, f.afterHash]), installs: st.installs, fonts: st.fonts, checks: st.checks }));
  const notCovered = uncovered(dir, files, osName || st.os);
  st.plan = { hash, at: now(), files: files.map(({ diff: _d, ...rest }) => rest), installs, fonts: fontsNeeded, checks: st.checks, uncovered: notCovered, undecided: undecided(dir), layoutSame: layoutSame(dir), toolsMissing: toolsMissing(dir, st), steps: designSteps(dir) };
  st.status = 'planned';
  st.approved = null;
  fs.writeFileSync(path.join(dir, 'plan.diff'), files.map((f) => `=== ${f.change.toUpperCase()} ${f.display} (${f.kind})\n${f.diff}`).join('\n'));
  save(st);
  return { id: st.id, hash, files, installs, fonts: fontsNeeded, checks: st.checks, steps: designSteps(dir), uncovered: notCovered, lookGaps: lookGaps(dir), undecided: undecided(dir), layoutSame: layoutSame(dir), toolsMissing: toolsMissing(dir, st) };
}

const readJson = (dir, name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { return null; } };
const leaves = (p) => (!p ? 1 : Array.isArray(p.panes) ? p.panes.reduce((n, c) => n + leaves(c), 0) : 1);

/**
 * The look keeps the layout the user has now: no more panes than today, no multiplexer, no
 * drop-down window. null without current.json (tmt capture) or look.json.
 */
function layoutSame(dir) {
  const cur = readJson(dir, 'current.json'), look = readJson(dir, 'look.json');
  if (!cur || !look) return null;
  const now = Math.max(1, ...Object.values(cur.terminals || {}).map((t) => (t && t.layout && t.layout.panes) || 1));
  const l = look.layout || {};
  if ((l.multiplexer && !['none', 'native'].includes(l.multiplexer)) || l.quake) return false;
  return leaves(l.arrangement) <= now;
}

// Answers in brief.md's Asked section (where the user accepted tools to install).
function askedAnswers(dir) {
  let brief = '';
  try { brief = fs.readFileSync(path.join(dir, 'brief.md'), 'utf8'); } catch { return ''; }
  const lines = brief.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\**Asked\**:/i.test(l));
  if (start < 0) return '';
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#|^\**[A-Z][A-Za-z ]*\**:/.test(l)) break;
    const m = /\bA:\s*(.*)$/.exec(l);
    if (m) out.push(m[1]);
  }
  return out.join('\n').toLowerCase();
}

/**
 * Catalog tools that detect.json shows missing and no staged install provides: those look.json
 * uses, and those the user accepted in Asked that have an install on this OS.
 */
/**
 * Fonts the result needs that will not be there: look.font.family and every Windows Terminal
 * "face" in staged JSON, each neither installed nor provided by a staged Nerd Font.
 */
function fontsMissing(dir, st) {
  const want = [];
  const look = readJson(dir, 'look.json');
  if (look && look.font && look.font.family) want.push({ family: look.font.family, where: 'look.json font.family' });
  const faces = (o, out) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'face' && typeof v === 'string') out.push(v); else faces(v, out); } return out; };
  for (const f of st.files) {
    if (f.kind !== 'merge-json' && !/\.jsonc?$/i.test(f.target)) continue;
    let j; try { j = jsonc.parse(fs.readFileSync(path.join(dir, f.source), 'utf8')); } catch { continue; }
    for (const face of faces(j, [])) want.push({ family: face, where: `"face" in ${f.target}` });
  }
  const seen = new Set();
  return want.map((w) => ({ ...w, family: String(w.family).split(',')[0].trim().replace(/^['"]|['"]$/g, '') }))
    .filter((w) => w.family && !seen.has(w.family) && seen.add(w.family))
    .filter((w) => !fonts.familyInstalled(w.family, st.os) && !fonts.stagedProvides(st.fonts, w.family))
    .map((w) => ({ ...w, release: w.family.replace(/\s+(Nerd ?Font( Mono| Propo)?|NF[MP]?)$/i, '').replace(/\s+/g, '') }));
}

function toolsMissing(dir, st) {
  const look = readJson(dir, 'look.json'), d = readJson(dir, 'detect.json');
  if (!look || !d) return null;
  const catalog = require('./catalog');
  const installsOf = (t) => (t.os && t.os[st.os] && t.os[st.os].install) || [];
  const answers = askedAnswers(dir);
  const says = (id) => new RegExp('(^|[^\\w-])' + id.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + '($|[^\\w-])').test(answers);
  const named = answers ? catalog.tools().filter((t) => installsOf(t).length && says(t.id)).map((t) => t.id) : [];
  return [...new Set([...(look.tools || []), ...named])].filter((id) => {
    const t = catalog.get(id);
    if (!t) return false;
    const seen = (d.tools && d.tools[id]) || (d.terminals && d.terminals[id]);
    if (seen && seen.installed) return false;
    const list = installsOf(t);
    return !st.installs.some((i) => list.some((x) => x.manager === i.manager && x.id === i.id));
  });
}

/**
 * A look is the whole terminal: the user's shells and terminals (from the run's detect.json)
 * that no staged file touches. null when detect.json is missing, so coverage is unknown.
 */
function mineOf(dir) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(dir, 'detect.json'), 'utf8')); } catch { return null; }
  const kinds = new Set(['shell', 'terminal']);
  const byId = new Map(require('./catalog').tools().filter((t) => kinds.has(t.category)).map((t) => [t.id, t]));
  const on = (o) => Object.entries(o || {}).filter(([, v]) => v && v.installed).map(([k]) => k);
  return [...new Set([...on(d.tools), ...on(d.terminals), ...(d.configs || []).flatMap((c) => c.tools || [c.tool])])].filter((id) => byId.has(id)).map((id) => byId.get(id));
}

/**
 * Per detected shell and terminal, the elements (catalog/elements.json) look.json has not decided.
 * Decided = "keep", or { choice, why } with both filled: every choice traces back to a user need.
 * null when detect.json or look.json is missing.
 */
function undecided(dir) {
  const mine = mineOf(dir);
  let look;
  try { look = JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8')); } catch { return null; }
  if (!mine) return null;
  const all = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'catalog', 'elements.json'), 'utf8'));
  const el = look.elements || {};
  const restyle = all.restyle || {};
  const norm = (x) => String(x || '').trim().toLowerCase();
  const whyCount = {};
  for (const v of Object.values(el)) if (v && typeof v === 'object' && norm(v.why)) whyCount[norm(v.why)] = (whyCount[norm(v.why)] || 0) + 1;
  // "unchanged", "default", "current" ... on an element the look restyles is "keep" in other words
  const KEEPISH = /\b(keep|kept|unchanged|default|as[ -]is|current|existing|untouched|no change)\b/i;
  const ok = (v, cat, e) => {
    const must = (restyle[cat] || []).includes(e);
    if (v === 'keep') return !must;
    if (!v || typeof v !== 'object' || !norm(v.choice) || !norm(v.why)) return false;
    if (must && KEEPISH.test(v.choice)) return false;
    return whyCount[norm(v.why)] < 4; // one why pasted on many elements names no need
  };
  const out = {};
  for (const t of mine) {
    const omit = new Set(t.elementsOmit || []);
    const left = Object.keys(all[t.category] || {}).filter((e) => !omit.has(e) && !ok(el[`${t.id}.${e}`], t.category, e));
    if (left.length) out[t.id] = left;
  }
  return out;
}

function uncovered(dir, files, osName) {
  const tools = mineOf(dir);
  if (!tools) return null;
  const catalog = require('./catalog');
  const mine = tools.map((t) => t.id);
  const norm = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  const touched = files.map((f) => norm(f.abs));
  const known = catalog.configPaths(osName);
  return mine.filter((id) => {
    const cfg = known.filter((c) => c.tool === id).map((c) => norm(c.abs));
    if (!cfg.length) return false; // nothing the catalog knows to style here
    return !touched.some((t) => cfg.some((c) => t === c || t.startsWith(c + path.sep)));
  });
}

/** Which setup-skill design steps left their file in the run folder (skipped steps show). */
// The parts of a whole terminal a look must decide (an explicit "none" counts as decided).
const WHOLE = ['prompt', 'onStart', 'tools', 'layout', 'window'];
/** Whole-terminal parts look.json leaves undecided, or null without a look.json. */
function lookGaps(dir) {
  let look;
  try { look = JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8')); } catch { return null; }
  return WHOLE.filter((k) => look[k] === undefined || look[k] === null);
}

// The interview happened: an "Asked:" section in brief.md with 3+ "Q: ... A: ..." lines in the user's words.
function asked(brief) {
  const lines = brief.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\**Asked\**:/i.test(l));
  if (start < 0) return false;
  let n = 0;
  for (const l of lines.slice(start + 1)) {
    if (/^#|^\**[A-Z][A-Za-z ]*\**:/.test(l)) break;
    if (/\bQ:\s*\S.*\bA:\s*\S/.test(l)) n++;
  }
  return n >= 3;
}

function designSteps(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  let brief = '';
  try { brief = fs.readFileSync(path.join(dir, 'brief.md'), 'utf8'); } catch { /* no brief */ }
  return { brief: Boolean(brief), asked: asked(brief), references: references(brief) && savedRefs(dir) >= 3, parts: /^\**Parts\**:/im.test(brief), look: has('look.json'), preview: has('preview.png') };
}

// Curated inspiration: a "References:" section in brief.md with 3+ links, each saying what it gives ("take: ...").
function references(brief) {
  const lines = brief.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\**References\**:/i.test(l));
  if (start < 0) return false;
  const refs = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#|^\**[A-Z][A-Za-z ]*\**:/.test(l)) break; // next section
    if (/https?:\/\//.test(l)) refs.push(l);
  }
  return refs.length >= 3 && refs.every((l) => /\btake:\s*\S/i.test(l));
}

// The references were looked at, not just linked: 3+ screenshots saved in the run's refs/ (tmt inspire --save).
function savedRefs(dir) {
  try { return fs.readdirSync(path.join(dir, 'refs')).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)).length; } catch { return 0; }
}

function approve(hash) {
  const st = requireOpen();
  if (!st.plan) throw new GateError('no plan to approve: run `tmt plan`');
  if (!hash || hash.length < 8 || !st.plan.hash.startsWith(hash.toLowerCase())) {
    throw new GateError(`hash ${hash || '(none)'} does not match the current plan (${st.plan.hash.slice(0, 12)}); show the plan to the user and approve its hash`);
  }
  st.status = 'approved';
  st.approved = st.plan.hash;
  return save(st);
}

// ---------- apply ----------
const WINGET_ALREADY = new Set([-1978335189, 2316632107, -1978335135, 2316632161]);

function runInstalls(st, { allowInstalls, exec }) {
  if (!st.installs.length) return [];
  if (!allowInstalls) throw new GateError('installs are not allowed: rerun with --allow-installs (or set allow_installs in the plugin options) after the user agrees');
  const manual = [];
  const done = [];
  for (const i of st.installs) {
    // A simulated home (TMT_HOME: tests, agent rehearsals) must never install on the real machine.
    if (paths.fake() && exec === sys.exec) { done.push({ ...i, simulated: true }); continue; }
    const [cmd, args] = installers.command(i.manager, i.id);
    if (installers.needsSudo(i.manager)) {
      if (exec('sudo', ['-n', 'true']).status !== 0) { manual.push(installers.display(i.manager, i.id)); continue; }
      const r = exec('sudo', ['-n', cmd, ...args], { timeout: 900000 });
      if (r.status !== 0) return failInstall(st, i, r);
    } else {
      const r = exec(cmd, args, { timeout: 900000 });
      const already = i.manager === 'winget' && (WINGET_ALREADY.has(r.status) || /already installed/i.test(r.stdout));
      if (r.status !== 0 && !already) return failInstall(st, i, r);
    }
    done.push(i);
  }
  if (manual.length) {
    throw new GateError(`these installs need sudo; ask the user to run them, then run \`tmt apply\` again:\n  ${manual.join('\n  ')}`);
  }
  return done;
}

function failInstall(st, i, r) {
  st.status = 'failed';
  st.error = `install failed: ${i.manager} ${i.id}: ${(r.stderr || r.stdout).trim().slice(0, 500)}`;
  save(st);
  throw new GateError(st.error);
}

// The catalog tool an install provides, and whether its command now resolves: some installers
// (cava's MSI on Windows) put the program in a folder that is not on PATH.
function withTool(i, osName) {
  const t = require('./catalog').tools().find((x) => ((x.os && x.os[osName] && x.os[osName].install) || []).some((y) => y.manager === i.manager && y.id === i.id));
  const det = t && t.os[osName].detect;
  const cmd = det && det[0];
  return { manager: i.manager, id: i.id, tool: t ? t.id : null, command: cmd || null, onPath: cmd ? Boolean(sys.resolveCmd(cmd)) : null };
}

function apply({ allowInstalls = false, exec = sys.exec, fontInstaller = fonts.install } = {}) {
  const st = current();
  if (!st || st.status !== 'approved' || !st.plan || st.approved !== st.plan.hash) {
    throw new GateError('plan not approved: run `tmt plan`, show it to the user, then `tmt approve <hash>`');
  }
  const dir = runDir(st.id);
  for (const f of st.plan.files) {
    const nowHash = fs.existsSync(f.abs) ? sha(fs.readFileSync(f.abs)) : null;
    if (nowHash !== f.beforeHash) throw new GateError(`${f.display} changed since the plan was made; run \`tmt plan\` again and get a new approval`);
  }
  const installed = runInstalls(st, { allowInstalls, exec }).map((i) => withTool(i, st.os));

  const manifest = { files: [], fonts: [], dirs: [] };
  const bdir = path.join(dir, 'backup');
  fs.mkdirSync(bdir, { recursive: true });
  st.plan.files.forEach((f, n) => {
    const entry = { target: f.abs, display: f.display, existed: fs.existsSync(f.abs), backup: null, afterHash: f.afterHash };
    if (entry.existed) { entry.backup = `backup/${String(n).padStart(3, '0')}`; fs.copyFileSync(f.abs, path.join(dir, entry.backup)); }
    manifest.files.push(entry);
  });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  try {
    for (const name of st.fonts) {
      if (fonts.releaseInstalled(name, st.os).length) continue;
      manifest.fonts.push({ name, ...fontInstaller(name, { exec, osName: st.os }) });
    }
    for (const f of st.plan.files) {
      if (f.change === 'unchanged') continue;
      // Remember the folders this write creates, so restore can take them away again.
      for (let d = path.dirname(f.abs); !fs.existsSync(d); d = path.dirname(d)) {
        if (!manifest.dirs.includes(d)) manifest.dirs.push(d);
        if (path.dirname(d) === d) break;
      }
      fs.mkdirSync(path.dirname(f.abs), { recursive: true });
      fs.writeFileSync(f.abs, fs.readFileSync(path.join(dir, f.proposed)));
    }
  } catch (e) {
    st.status = 'failed';
    st.applied = { at: now(), partial: true };
    st.error = `apply failed: ${e.message}; undo with \`tmt restore\``;
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    save(st);
    throw new GateError(st.error);
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  st.status = 'applied';
  st.applied = { at: now() };
  save(st);
  return { id: st.id, written: st.plan.files.filter((f) => f.change !== 'unchanged').map((f) => f.display), fonts: manifest.fonts.map((f) => f.name), installed };
}

// ---------- verify ----------
function autoCheck(abs) {
  const base = path.basename(abs).toLowerCase();
  const ext = path.extname(base);
  const fwd = abs.replace(/\\/g, '/');
  if (ext === '.json' || ext === '.jsonc') return { name: `JSON parses: ${paths.pretty(abs)}`, internal: 'json', file: abs };
  if (['.bashrc', '.bash_profile', '.profile', '.bash_logout'].includes(base) || ext === '.bash' || ext === '.sh') return { name: `bash -n ${paths.pretty(abs)}`, argv: ['bash', '-n', fwd] };
  if (['.zshrc', '.zprofile', '.zshenv'].includes(base) || ext === '.zsh') return { name: `zsh -n ${paths.pretty(abs)}`, argv: ['zsh', '-n', fwd] };
  if (ext === '.fish') return { name: `fish -n ${paths.pretty(abs)}`, argv: ['fish', '--no-execute', fwd] };
  if (ext === '.ps1') {
    const ps = sys.WIN ? 'powershell' : 'pwsh';
    return { name: `PowerShell parses: ${paths.pretty(abs)}`, argv: [ps, '-NoProfile', '-Command', `$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('${abs.replace(/'/g, "''")}',[ref]$null,[ref]$e);if($e){$e|%{$_.ToString()};exit 1}`] };
  }
  return null;
}

function expandArg(a) {
  if (/^~([\\/]|$)/.test(a) || /\{[a-z-]+\}/.test(a)) { try { return paths.expand(a); } catch { return a; } }
  return a;
}

// Commands that Windows Terminal startupActions run in a tab or pane: the first word after
// new-tab/split-pane and their flags. A pane whose program is missing opens as an error.
const WT_VALUE_FLAGS = new Set(['-p', '--profile', '-d', '--startingDirectory', '--title', '--tabColor', '--colorScheme', '-s', '--size']);
function wtWords(cmd) {
  return (cmd.match(/"[^"]*"|\S+/g) || []).map((w) => w.replace(/^"|"$/g, ''));
}
// The program each startup pane runs: its own command, or else the commandline of its -p profile
// (by name or guid). Profiles without a commandline (dynamic ones like PowerShell) are skipped.
function startupCommands(sa, profiles = []) {
  const out = [];
  const expand = (x) => x.replace(/%([^%]+)%/g, (m, k) => process.env[k] || m);
  for (const part of sa.split(/(?<!\\);/)) {
    const w = wtWords(part.trim());
    if (!['new-tab', 'nt', 'split-pane', 'sp'].includes(w[0])) continue;
    let cmd = null, profile = null;
    for (let i = 1; i < w.length; i++) {
      if (w[i] === '-p' || w[i] === '--profile') { profile = w[++i]; continue; }
      if (WT_VALUE_FLAGS.has(w[i])) { i++; continue; }
      if (w[i].startsWith('-')) continue;
      cmd = w[i];
      break;
    }
    if (cmd) { out.push(cmd); continue; }
    const key = String(profile || '').toLowerCase();
    const p = profile && profiles.find((x) => x && (String(x.name || '').toLowerCase() === key || String(x.guid || '').toLowerCase() === key));
    if (p && typeof p.commandline === 'string' && p.commandline.trim()) out.push({ cmd: expand(wtWords(p.commandline.trim())[0]), profile: p.name || p.guid });
  }
  return out;
}

// Some tools (WezTerm) print config errors to stderr and still exit 0. An error line is one that
// starts with an optional timestamp then ERROR or "Error:", or that says "syntax error".
const ERROR_LINE = /^[\s\d:.T+\-Z[\]]*(?:ERROR\b|Error:)|syntax error/;
function errorLine(text) {
  const l = String(text || '').split(/\r?\n/).find((x) => ERROR_LINE.test(x));
  return l ? l.trim() : null;
}

function verify({ exec = sys.exec } = {}) {
  const st = current();
  if (!st || !st.applied || st.status === 'restored') throw new GateError('nothing applied to verify: run `tmt apply` first');
  const checks = [];
  for (const f of st.plan.files) {
    const c = autoCheck(f.abs);
    if (c) checks.push(c);
    // The tool's own validator from the catalog, so a check never depends on the agent.
    const v = require('./catalog').validatorFor(f.abs, st.os || paths.platform());
    const same = (argv) => argv && argv.join(' ') === v.argv.join(' ');
    if (v && !st.checks.some(same) && !checks.some((x) => same(x.argv))) {
      checks.push({ name: v.argv.join(' ').split(f.abs.replace(/\\/g, '/')).join(paths.pretty(f.abs)), argv: v.argv });
    }
  }
  for (const f of st.plan.files) {
    let sa = null, profiles = [];
    try {
      const j = /.jsonc?$/i.test(f.abs) ? jsonc.parse(fs.readFileSync(f.abs, 'utf8')) : null;
      sa = j && j.startupActions;
      profiles = (j && j.profiles && Array.isArray(j.profiles.list) && j.profiles.list) || (j && Array.isArray(j.profiles) && j.profiles) || [];
    } catch { /* the JSON check reports it */ }
    if (typeof sa === 'string') checks.push({ name: `startup panes start installed programs: ${paths.pretty(f.abs)}`, internal: 'panes', commands: startupCommands(sa, profiles) });
  }
  for (const argv of st.checks) checks.push({ name: argv.join(' '), argv: argv.map(expandArg) });
  const results = checks.map((c) => {
    if (c.internal === 'json') {
      try { jsonc.parse(fs.readFileSync(c.file, 'utf8')); return { name: c.name, status: 0 }; } catch (e) { return { name: c.name, status: 1, output: e.message }; }
    }
    if (c.internal === 'panes') {
      const missing = c.commands.filter((x) => { const cmd = typeof x === 'string' ? x : x.cmd; return !sys.resolveCmd(cmd) && !fs.existsSync(cmd); })
        .map((x) => (typeof x === 'string' ? x : `${x.cmd} (profile ${x.profile})`));
      return missing.length ? { name: c.name, status: 1, output: `not installed or not on PATH: ${missing.join(', ')}` } : { name: c.name, status: 0 };
    }
    if (!sys.findTool(c.argv[0]) && !fs.existsSync(c.argv[0])) return { name: c.name, status: 0, skipped: `${c.argv[0]} not installed` };
    // In a simulated home, the tools must read that home (zellij layouts, includes, themes).
    // Not USERPROFILE: Windows tools (delta) then fail to find their known folders.
    const env = paths.fake() ? { ...process.env, HOME: paths.home(), XDG_CONFIG_HOME: path.join(paths.home(), '.config') } : undefined;
    const r = exec(c.argv[0], c.argv.slice(1), { timeout: 60000, env });
    const all = `${r.stdout}\n${r.stderr}`;
    const bad = r.status === 0 ? errorLine(all) : null;
    // The error line leads the output so the report names it first.
    return { name: c.name, status: bad ? 1 : r.status, output: (bad ? `${bad}\n${all}` : (r.stdout + r.stderr)).trim().slice(0, 2000) };
  });
  const ok = results.every((r) => r.status === 0);
  st.verify = { at: now(), ok, results };
  st.status = ok ? 'verified' : 'failed';
  if (!ok) st.error = 'verify failed: fix the files in a new run, or undo with `tmt restore`';
  save(st);
  return { id: st.id, ok, checks: results };
}

// ---------- measure ----------
function shellCommand(id) {
  switch (id) {
    case 'bash': return [sys.gitBash() || 'bash', ['-i', '-c', 'exit']];
    case 'zsh': return ['zsh', ['-i', '-c', 'exit']];
    case 'fish': return ['fish', ['-i', '-c', 'exit']];
    case 'powershell': return ['powershell', ['-NoLogo', '-Command', 'exit']];
    case 'pwsh': return ['pwsh', ['-NoLogo', '-Command', 'exit']];
    case 'nu': case 'nushell': return ['nu', ['-c', 'exit']];
    default: return null;
  }
}

function defaultShells(osName) {
  if (osName === 'windows') return ['powershell'].concat(sys.gitBash() ? ['bash'] : []);
  return osName === 'macos' ? ['zsh'] : ['bash'];
}

function budgetFor(st) {
  const env = Number(process.env.CLAUDE_PLUGIN_OPTION_STARTUP_BUDGET_MS || process.env.TMT_BUDGET_MS);
  if (env > 0) return env;
  const look = st && st.id ? readLook(st) : null;
  return (look && look.budget && look.budget.shellStartMs) || 500;
}

function timeShell(id, runs, exec) {
  const c = shellCommand(id);
  if (!c || (!sys.resolveCmd(c[0]) && !fs.existsSync(c[0]))) return { shell: id, skipped: 'not installed' };
  const env = { ...process.env };
  if (paths.fake()) { env.HOME = paths.home(); env.USERPROFILE = paths.home(); }
  const times = [];
  let lastErr = '';
  for (let i = 0; i < runs; i++) {
    const t0 = process.hrtime.bigint();
    const r = exec(c[0], c[1], { timeout: 30000, env });
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    if (r.status !== 0) lastErr = (r.stderr || r.stdout).trim().slice(0, 300);
  }
  times.sort((a, b) => a - b);
  return { shell: id, runs, medianMs: Math.round(times[Math.floor(times.length / 2)]), minMs: Math.round(times[0]), error: lastErr || undefined };
}

function measure({ before = false, runs = 5, shells, exec = sys.exec } = {}) {
  let st = current();
  if (st && before && ['done', 'restored'].includes(st.status)) st = null;
  if (!st) {
    if (!before) throw new GateError('no run: start one with `tmt new` (or use `tmt measure --before` to just time the shells)');
    // diagnosis outside a run: time the shells, record nothing
    const os = paths.platform();
    const budget = budgetFor({ os, look: null, id: null });
    const results = (shells && shells.length ? shells : defaultShells(os)).map((s) => timeShell(s, runs, exec));
    return { id: null, budgetMs: budget, results, before: null, overBudget: results.filter((r) => r.medianMs > budget).map((r) => r.shell) };
  }
  if (!before && !['verified', 'done'].includes(st.status)) throw new GateError(`measure comes after verify (run is ${st.status})`);
  const list = shells && shells.length ? shells : st.shells.length ? st.shells : defaultShells(st.os);
  const budget = budgetFor(st);
  const results = list.map((s) => timeShell(s, runs, exec));
  const over = results.filter((r) => r.medianMs > budget);
  const key = before ? 'measureBefore' : 'measure';
  st[key] = { at: now(), budgetMs: budget, results };
  if (!before) st.status = 'done';
  save(st);
  const prev = st.measureBefore && !before ? st.measureBefore.results : null;
  return { id: st.id, budgetMs: budget, results, before: prev, overBudget: over.map((r) => r.shell) };
}

// ---------- restore ----------
function restore(id, { exec = sys.exec } = {}) {
  const st = id ? load(id) : current();
  if (!st) throw new GateError('no run to restore');
  const dir = runDir(st.id);
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) throw new GateError(`run ${st.id} has nothing applied to restore`);
  if (st.status === 'restored') throw new GateError(`run ${st.id} is already restored`);
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  // keep whatever is there now, in case the user changed it after the apply
  const keep = path.join(dir, 'pre-restore');
  fs.mkdirSync(keep, { recursive: true });
  const changedSince = [];
  manifest.files.forEach((e, n) => {
    if (fs.existsSync(e.target)) {
      const buf = fs.readFileSync(e.target);
      fs.writeFileSync(path.join(keep, String(n).padStart(3, '0')), buf);
      if (e.afterHash && sha(buf) !== e.afterHash) changedSince.push(e.display);
    }
  });
  for (const e of [...manifest.files].reverse()) {
    if (e.existed) { fs.mkdirSync(path.dirname(e.target), { recursive: true }); fs.copyFileSync(path.join(dir, e.backup), e.target); } else fs.rmSync(e.target, { force: true });
  }
  // Folders apply created, deepest first; only empty ones (anything the user added since stays).
  for (const d of [...(manifest.dirs || [])].sort((a, b) => b.length - a.length)) {
    try { fs.rmdirSync(d); } catch { /* not empty or already gone: keep it */ }
  }
  for (const f of manifest.fonts || []) fonts.uninstall(f, { exec });
  st.status = 'restored';
  st.restored = { at: now(), changedSince };
  save(st);
  return { id: st.id, restored: manifest.files.map((e) => e.display), changedSince };
}

// ---------- status ----------
function status() {
  const st = current();
  if (!st) return { status: 'none', next: 'start a run: `tmt new`' };
  const staged = st.files.length + st.installs.length + st.fonts.length;
  const next = {
    open: staged ? 'review what is staged, then `tmt plan`' : 'stage files with `tmt stage ...`, then `tmt plan`',
    planned: `show the plan to the user; if they agree: \`tmt approve ${st.plan ? st.plan.hash.slice(0, 12) : '<hash>'}\``,
    approved: '`tmt apply`',
    applied: '`tmt verify`',
    verified: '`tmt measure`',
    done: 'finished: take a screenshot (`tmt shot`) to polish, `tmt new` for another change, or `tmt restore` to undo',
    failed: st.applied ? 'fix it in a new run (`tmt new --from last --force`) or undo with `tmt restore`' : 'fix the cause, then `tmt plan` again',
    restored: 'restored: `tmt new` to start again',
  }[st.status];
  return { id: st.id, status: st.status, from: st.from, next, staged: { files: st.files.length, installs: st.installs.length, fonts: st.fonts.length, checks: st.checks.length }, error: st.status === 'failed' ? st.error : undefined, dir: runDir(st.id) };
}

module.exports = {
  GateError, newRun, current, load, list, runDir, stageFile, stageInstall, stageFont, stageCheck, stageShell, setLook, readLook,
  plan, approve, apply, verify, measure, restore, status, shellCommand, errorLine,
};
