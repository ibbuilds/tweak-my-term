'use strict';
// `tmt art ...`: scene, treat, palette, scheme, contrast, ascii, preview, icon, compare, sixel, banner, clock, bonsai, dash, mask, score. main(argv) gets the raw args after `art`.
// Errors are thrown as Error with a readable message; the caller prints them.
const fs = require('fs');
const path = require('path');
const image = require('./image');
const png = require('./png');
const scene = require('./scene');
const icon = require('./icon');
const treat = require('./treat');
const ascii = require('./ascii');
const preview = require('./preview');
const palette = require('./palette');
const contrast = require('./contrast');
const maskKit = require('./mask');
const scoreKit = require('./score');
const { ANSI_NAMES, BRIGHT_NAMES } = palette;

const HELP = `tmt art: build the visual anchor, the background and the palette

  tmt art scene <out.png> [--preset name] [--seed n] [--width w --height h] [--palette look.json|scheme-file]
      paint a generated scene (presets: ${Object.keys(scene.presets).join(', ')}); same seed, same pixels
  tmt art treat <in> <out.png> [--crop X,Y,W,H] [--fit WxH] [--mode cover|contain] [--align right,center] [--focus x,y] [--offset x,y] [--dim 0.6] [--blur r]
        [--vignette a] [--bloom a] [--pixelate n] [--scanlines s] [--ascii alpha] [--tint #hex|background --tint-amount a]
        [--quantize look.json] [--dither none|ordered|fs] [--for-text look.json --opacity 0.9 --zone terminal|full
        --strategy auto|local|global]
      make a background; --crop cuts the terminal out of a desktop screenshot first; --align, --focus (point of the
      source, 0..1, kept at the window center) and --offset (contain: where the image sits on the canvas) need --fit; --for-text reads the
      composition and adds the lightest fix (none, a local shade, or an even veil) that keeps the palette's text readable
  tmt art palette <image> [--mode dark|light] [--mono] [--accent #hex] [--out look-palette.json]
      extract colors, build a 16-color scheme, fix contrast (lightness only), print the result; --mono makes it
      black and white (grey ramp, near-neutral ANSI); --accent forces the cursor/accent color and the nearest ANSI slot
  tmt art scheme <file> [--format auto|base16|alacritty|iterm|windows-terminal|kitty|ghostty|xresources] [--out file.json]
      import an existing color scheme
  tmt art contrast <look.json> [--image bg.png --opacity 0.9]
      WCAG ratios for text, ANSI colors and (if there is a background image) text over the image
  tmt art ascii <image> [--cols 40] [--charset blocks|ascii|braille|halfblock] [--color none|ansi16|truecolor]
        [--palette look.json] [--out file]
      ASCII/ANSI art (fastfetch logo files, banners)
  tmt art icon <out.png|out.ico> --palette look.json [--motif ${icon.MOTIFS.join('|')}] [--size 256] [--accent #hex]
      a tab, profile or app icon from the palette (.ico holds 16-256 px for Windows shortcuts)
  tmt art preview <look.json> [--out preview.html] [--swatch swatch.png] [--png preview.png]
      mock terminal page with the real palette, font, background and prompt, for approval; --png renders it with a local Chromium-family browser
  tmt art mask <image> --rects rects.json --out masked.png [--width 1600] [--rects-out masked.rects.json]
      keep only the terminal-window rectangles ([{x,y,w,h}] in image pixels) and paint everything else flat #808080, so a
      reference and a result are compared without wallpaper, bars or launchers; --width rescales first (rects follow) so both
      images share one scale; --rects-out writes the rects in the masked image's pixels
  tmt art score <ref-masked.png> <shot-masked.png> [--ref-rects a.json --shot-rects b.json] [--json]
      deterministic similarity of two masked images; pass both rect files (or neither):
        layout IoU      windows paired by best overlap in each image's normalized frame; mean IoU over the larger window
                        count, so a missing or extra window costs (1 = same boxes; pass floor 0.70)
        palette dE      per window, the 5 dominant colors (k-means in Lab) compared as CIEDE2000, share-weighted and
                        symmetric, median over windows (0 = same colors; pass floor 12, above ~20 is a different palette)
        background dE   CIEDE2000 between the windows' median colors, median over windows
        ssim            structure on 128x128 grayscale per window, mean over windows (1 = same; informational)
      without rects the whole image is one window (grey mask pixels ignored) and layout is not computed

  tmt art compare <target.png> <shot.png> [--out side.png] [--height 900]
      the reference terminal and a screenshot of the real result side by side, to judge the result against its target

  tmt art sixel <image> <out.six> [--width px] [--colors 128]
      real art as a sixel file for Windows Terminal/WezTerm panes (cat it, or fastfetch logo type raw)

  tmt art banner "<text>" <out.ans> [--stops "#a,#b,#c"] [--shadow #hex] [--tagline "..."] [--tagline-color #hex] [--scale 1]
      pixel-font banner (A-Z 0-9 . , ! ? - : ' /; "\\n" starts a new line) with a horizontal gradient over the
      stops, an optional dithered shadow and a tagline; cat the file in a pane or from a bashrc
  tmt art clock <out.js> [--stops "#a,#b,#c"] [--date-color #hex] [--bg #hex]
      a standalone clock script (no dependencies): gradient block digits scaled and centered to the pane, the date
      below, redrawn every second; run it in a pane with: node <out.js>
  tmt art bonsai <out.js> [--trunk "#hex"] [--leaves "#a,#b"] [--pot "#hex"] [--seed n] [--message "text"]
      a standalone bonsai script (cbonsai for any OS, no dependencies): a seeded ASCII tree grows in the pane above
      a pot, sized to it, then stays and regrows after ten minutes; run it in a pane with: node <out.js>
  tmt art dash <out.js> --config dash.json
      a card dashboard for one pane (the bento look): rounded, titled cards on a weighted grid with gaps, each a
      widget (fetch, clock, bonsai, bars, cmd, swatch, text); with "fill" the gaps show the wallpaper. Config:
      { accent, frame, fill, text, dim, gap, cols: [3,4,3], rows: [2,3,2], cards: [{ widget, at: [col,row],
      span: [c,r], title, ... }] }; cmd cards take "cmd" and "every" (seconds); run it with: node <out.js>

Paths inside look.json are relative to the look file. Add --json for machine-readable output.`;

const ALLOWED = {
  scene: ['preset', 'seed', 'width', 'height', 'palette'],
  treat: ['crop', 'zone', 'strategy', 'fit', 'mode', 'align', 'focus', 'offset', 'dim', 'blur', 'vignette', 'bloom', 'pixelate', 'scanlines', 'ascii', 'tint', 'tint-amount', 'quantize', 'dither', 'for-text', 'opacity'],
  palette: ['mode', 'accent', 'mono', 'out'],
  scheme: ['format', 'out'],
  contrast: ['image', 'opacity'],
  ascii: ['cols', 'charset', 'color', 'palette', 'out', 'invert'],
  preview: ['out', 'swatch', 'png'],
  icon: ['motif', 'palette', 'size', 'accent'],
  compare: ['out', 'height'],
  sixel: ['width', 'colors'],
  banner: ['stops', 'shadow', 'tagline', 'tagline-color', 'scale'],
  clock: ['stops', 'date-color', 'bg'],
  bonsai: ['trunk', 'leaves', 'pot', 'seed', 'message'],
  dash: ['config'],
  mask: ['rects', 'out', 'width', 'rects-out'],
  score: ['ref-rects', 'shot-rects'],
};
const BOOLEAN = new Set(['json', 'invert', 'help', 'mono']);

function parseArgs(argv) {
  const flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--') && a.length > 2) {
      const eq = a.indexOf('=');
      if (eq > 0) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const k = a.slice(2), next = argv[i + 1];
      if (BOOLEAN.has(k)) flags[k] = true;
      else if (next !== undefined && !(next.startsWith('--') && next.length > 2)) { flags[k] = next; i++; } else flags[k] = true;
    } else pos.push(a);
  }
  return { flags, pos };
}

function checkFlags(cmd, flags) {
  for (const k of Object.keys(flags)) {
    if (k === 'json') continue;
    if (!ALLOWED[cmd].includes(k)) throw new Error(`tmt art ${cmd}: unknown option --${k} (allowed: ${ALLOWED[cmd].map((x) => '--' + x).join(' ')} --json)`);
  }
}

// --flag value as a string; true (flag without value) is an error unless `bare` is allowed.
function str(flags, k, { bare = false } = {}) {
  const v = flags[k];
  if (v === undefined) return undefined;
  if (v === true) { if (bare) return true; throw new Error(`--${k} needs a value`); }
  return v;
}
function num(flags, k, lo, hi) {
  const v = str(flags, k);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`--${k} must be a number from ${lo} to ${hi}, got "${v}"`);
  return n;
}
// "x,y" as two fractions from 0 to 1
function pair(flags, k) {
  const v = str(flags, k);
  if (v === undefined) return undefined;
  const m = /^\s*([\d.]+)\s*,\s*([\d.]+)\s*$/.exec(v);
  const p = m && [Number(m[1]), Number(m[2])];
  if (!p || !p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) throw new Error(`--${k} expects X,Y as fractions from 0 to 1 (e.g. 0.7,0.4), got "${v}"`);
  return p;
}
const need = (pos, n, usage) => { if (pos.length < n) throw new Error(`usage: ${usage}`); };

function readText(file, what) {
  try { return fs.readFileSync(file, 'utf8').replace(/^﻿/, ''); } catch (e) { throw new Error(`Cannot read ${what || 'file'} ${file}: ${e.code === 'ENOENT' ? 'not found' : e.message}`); }
}

function readJson(file, what) {
  const text = readText(file, what);
  try { return JSON.parse(text); } catch (e) {
    try { return JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')); } catch (_) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  }
}

function readLook(file) {
  const look = readJson(file, 'look file');
  if (!look || typeof look !== 'object' || !look.palette) throw new Error(`${file} is not a look spec (no "palette")`);
  return { look, dir: path.dirname(path.resolve(file)) };
}

// ---------------------------------------------------------------- scheme import

function confToScheme(text) {
  const idx = {}, named = {};
  const hex = (v) => '#' + v.replace(/^#|^0x/i, '');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#' || line[0] === '!' || line.startsWith('//')) continue;
    let m = /^(?:[\w*.]*[*.])?color(\d{1,2})\s*[:=\s]\s*(#?[0-9a-f]{6})\b/i.exec(line); // kitty, xresources
    if (m) { idx[+m[1]] = hex(m[2]); continue; }
    m = /^palette\s*=\s*(\d{1,2})\s*=\s*(#?[0-9a-f]{6})\b/i.exec(line); // ghostty
    if (m) { idx[+m[1]] = hex(m[2]); continue; }
    m = /^(?:[\w*.]*[*.])?(background|foreground|cursor|cursor[_-]color|cursorColor|selection[_-]background)\s*[:=\s]\s*(#?[0-9a-f]{6})\b/i.exec(line);
    if (m) named[m[1].toLowerCase().replace(/[_-]/g, '')] = hex(m[2]);
  }
  if (Object.keys(idx).length < 8 || !named.background || !named.foreground) throw new Error('no color0..color15 plus background/foreground found; is this a kitty, ghostty or Xresources color file?');
  const wt = { background: named.background, foreground: named.foreground, cursorColor: named.cursorcolor || named.cursor, selectionBackground: named.selectionbackground };
  ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white'].forEach((n, i) => {
    if (idx[i]) wt[n] = idx[i];
    if (idx[i + 8]) wt['bright' + n[0].toUpperCase() + n.slice(1)] = idx[i + 8];
  });
  return wt;
}

function importScheme(text, format) {
  const f = format && format !== 'auto' ? String(format).toLowerCase() : null;
  if (f === 'kitty' || f === 'ghostty' || f === 'xresources') return palette.fromScheme(confToScheme(text), 'windows-terminal');
  if (!f && (/^\s*color\d+\s+#?[0-9a-f]{6}/im.test(text) || /^\s*palette\s*=\s*\d+\s*=/im.test(text) || /color\d+\s*:\s*#?[0-9a-f]{6}/i.test(text))) {
    return palette.fromScheme(confToScheme(text), 'windows-terminal');
  }
  // palette.fromScheme sniffs a leading "[" as JSON, which misreads an Alacritty TOML that starts with "[colors.primary]"
  if (!f && /^\s*\[colors[.\]]/m.test(text) && !/^\s*[{[]\s*["{]/.test(text)) return palette.fromScheme(text, 'alacritty');
  return palette.fromScheme(text, f || undefined);
}

// look.json (palette inside), a bare palette json, or any scheme file
function loadPalette(file) {
  const text = readText(file, 'palette file');
  let obj = null;
  try { obj = JSON.parse(text); } catch (_) { /* not JSON */ }
  if (obj && obj.palette && obj.palette.ansi) return treat.normalizePalette(obj.palette);
  if (obj && obj.ansi && obj.background) return treat.normalizePalette(obj);
  return treat.normalizePalette(importScheme(text));
}

// ---------------------------------------------------------------- output

function emit(json, data, text) {
  process.stdout.write((json ? JSON.stringify(data, null, 2) : text) + '\n');
  return data;
}

function paletteText(p) {
  const lines = [
    `background ${p.background}  foreground ${p.foreground}  cursor ${p.cursor}  selection ${p.selectionBackground}  accent ${p.accent}`,
    ...[ANSI_NAMES, BRIGHT_NAMES].map((names) => names.map((n) => `${n} ${p.ansi[n]}`).join('  ')),
  ];
  return lines.join('\n');
}

function reportText(rows) {
  const w = Math.max(...rows.map((r) => r.pair.length));
  const lines = rows.map((r) => `${r.ok ? 'ok ' : 'LOW'} ${r.pair.padEnd(w)}  ${r.ratio.toFixed(2).padStart(5)}:1  (needs ${r.min}:1)`);
  return `${lines.join('\n')}\n${rows.filter((r) => r.ok).length} of ${rows.length} pairs pass`;
}

// ---------------------------------------------------------------- commands

function cmdScene(pos, flags, json) {
  need(pos, 1, 'tmt art scene <out.png> [--preset name] [--seed n] [--width w --height h] [--palette file]');
  const presetName = str(flags, 'preset') || 'minimal-gradient';
  if (!scene.presets[presetName]) throw new Error(`unknown preset "${presetName}" (${Object.keys(scene.presets).join(', ')})`);
  const width = num(flags, 'width', 16, 8192) ?? 1920, height = num(flags, 'height', 16, 8192) ?? 1200;
  const seedRaw = str(flags, 'seed') ?? '1';
  const seed = /^-?\d+$/.test(seedRaw) ? Number(seedRaw) : seedRaw;
  const pal = flags.palette !== undefined ? loadPalette(str(flags, 'palette')) : undefined;
  const t0 = Date.now();
  const img = scene.paint({ preset: presetName, width, height, seed, palette: pal });
  image.save(img, pos[0]);
  const data = { file: path.resolve(pos[0]), width, height, preset: presetName, seed, bytes: fs.statSync(pos[0]).size, ms: Date.now() - t0 };
  return emit(json, data, `Painted ${presetName} ${width}x${height} (seed ${seed}) in ${data.ms} ms -> ${pos[0]} (${data.bytes} bytes)`);
}

// Real art as sixel: resize to --width pixels (aspect kept), reduce colors, write the escape string.
function cmdSixel(pos, flags, json) {
  need(pos, 2, 'tmt art sixel <image> <out.six> [--width px] [--colors 128]');
  const R = require('./raster');
  let img = image.load(pos[0]);
  const width = num(flags, 'width', 8, 4000);
  if (width && width !== img.width) img = R.resize(img, width, Math.max(1, Math.round(img.height * width / img.width)));
  const text = require('./sixel').encode(img, { colors: num(flags, 'colors', 2, 256) || 128 });
  fs.mkdirSync(path.dirname(path.resolve(pos[1])), { recursive: true });
  fs.writeFileSync(pos[1], text, 'latin1');
  return emit(json, { out: path.resolve(pos[1]), width: img.width, height: img.height, bytes: text.length },
    `Wrote ${path.resolve(pos[1])} (${img.width}x${img.height} px sixel, ${text.length} bytes). Show it: cat it in the pane, or fastfetch "logo": {"type": "raw", "source": <file>, "width": <cols>, "height": <rows>}.`);
}

const stopList = (flags) => (flags.stops === undefined ? undefined : str(flags, 'stops').split(',').map((s) => s.trim()).filter(Boolean));

function cmdBanner(pos, flags, json) {
  need(pos, 2, 'tmt art banner "<text>" <out.ans> [--stops "#a,#b,#c"] [--shadow #hex] [--tagline "..."] [--tagline-color #hex] [--scale 1]');
  const text = require('./banner').render(pos[0].replace(/\\n/g, '\n'), {
    stops: stopList(flags), shadow: str(flags, 'shadow'), tagline: str(flags, 'tagline'), taglineColor: str(flags, 'tagline-color'), scale: num(flags, 'scale', 1, 8),
  });
  fs.mkdirSync(path.dirname(path.resolve(pos[1])), { recursive: true });
  fs.writeFileSync(pos[1], text);
  const plain = text.replace(/\x1b\[[0-9;]*m/g, '').replace(/\n$/, '').split('\n');
  const data = { out: path.resolve(pos[1]), lines: plain.length, columns: Math.max(...plain.map((l) => [...l].length)), bytes: Buffer.byteLength(text) };
  return emit(json, data, `Wrote ${data.out} (${data.columns} columns x ${data.lines} rows). Show it: cat it in the pane, or from the shell rc at startup.`);
}

function cmdBonsai(pos, flags, json) {
  const usage = 'tmt art bonsai <out.js> [--trunk #hex] [--leaves "#a,#b"] [--pot #hex] [--seed n] [--message "text"]';
  need(pos, 1, usage);
  const seed = num(flags, 'seed', 0, 4294967295);
  if (seed !== undefined && !Number.isInteger(seed)) throw new Error(`--seed must be a whole number, got "${flags.seed}"`);
  const src = require('./bonsai').script({ trunk: str(flags, 'trunk'), leaves: flags.leaves === undefined ? undefined : str(flags, 'leaves').split(',').map((s) => s.trim()).filter(Boolean), pot: str(flags, 'pot'), seed, message: str(flags, 'message') });
  fs.mkdirSync(path.dirname(path.resolve(pos[0])), { recursive: true });
  fs.writeFileSync(pos[0], src);
  const data = { out: path.resolve(pos[0]), bytes: Buffer.byteLength(src) };
  return emit(json, data, `Wrote ${data.out} (${data.bytes} bytes). Run it in a pane: node ${pos[0]} (Ctrl+C to stop; TMT_BONSAI_ONCE=1 prints the grown tree once).`);
}

function cmdDash(pos, flags, json) {
  const usage = 'tmt art dash <out.js> --config dash.json';
  need(pos, 1, usage);
  if (!flags.config) throw new Error(`--config is required: ${usage}`);
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(str(flags, 'config'), 'utf8')); } catch (e) { throw new Error(`--config: ${e.message}`); }
  const src = require('./dash').script(cfg);
  fs.mkdirSync(path.dirname(path.resolve(pos[0])), { recursive: true });
  fs.writeFileSync(pos[0], src);
  const data = { out: path.resolve(pos[0]), bytes: Buffer.byteLength(src) };
  return emit(json, data, `Wrote ${data.out} (${data.bytes} bytes). Run it in a pane: node ${pos[0]} (q or Ctrl+C quits; TMT_DASH_ONCE=1 prints one frame).`);
}

function cmdClock(pos, flags, json) {
  need(pos, 1, 'tmt art clock <out.js> [--stops "#a,#b,#c"] [--date-color #hex] [--bg #hex]');
  const src = require('./clock').script({ stops: stopList(flags), dateColor: str(flags, 'date-color'), bg: str(flags, 'bg') });
  fs.mkdirSync(path.dirname(path.resolve(pos[0])), { recursive: true });
  fs.writeFileSync(pos[0], src);
  const data = { out: path.resolve(pos[0]), bytes: Buffer.byteLength(src) };
  return emit(json, data, `Wrote ${data.out} (${data.bytes} bytes). Run it in a pane: node ${pos[0]} (Ctrl+C to stop; TMT_CLOCK_ONCE=1 prints one frame).`);
}

// The target (reference terminal) left, the real screenshot right, same height, for judging the result.
function cmdCompare(pos, flags, json) {
  need(pos, 2, 'tmt art compare <target.png> <shot.png> --out side.png [--height 900]');
  const R = require('./raster');
  const out = str(flags, 'out') || 'compare.png';
  const height = num(flags, 'height', 50, 4000) || 900;
  const gap = 16, label = 6;
  const imgs = pos.slice(0, 2).map((p) => image.load(p)).map((im) => R.resize(im, Math.max(1, Math.round(im.width * height / im.height)), height));
  const canvas = R.create(imgs[0].width + gap + imgs[1].width, height + label, '#808080');
  R.fillRect(canvas, 0, 0, imgs[0].width, label, '#2dd4bf');
  R.fillRect(canvas, imgs[0].width + gap, 0, imgs[1].width, label, '#f472b6');
  R.composite(canvas, imgs[0], { x: 0, y: label });
  R.composite(canvas, imgs[1], { x: imgs[0].width + gap, y: label });
  image.save(canvas, out);
  return emit(json, { out: path.resolve(out), width: canvas.width, height: canvas.height, gap, label }, `Wrote ${path.resolve(out)} (target left, teal bar; result right, pink bar)
Next: Read it. Go element by element (background, font, padding, colors, prompt, panes, extras): where the right side falls short of the left, fix it in a new run.`);
}

function cmdIcon(pos, flags, json) {
  need(pos, 1, 'tmt art icon <out.png|out.ico> --palette look.json [--motif name] [--size 256] [--accent #hex]');
  if (flags.palette === undefined) throw new Error('--palette look.json is required');
  const pal = loadPalette(str(flags, 'palette'));
  const motif = str(flags, 'motif') || 'prompt';
  const accent = str(flags, 'accent');
  const out = pos[0];
  if (/.ico$/i.test(out)) {
    fs.writeFileSync(out, icon.toIco([16, 24, 32, 48, 64, 256].map((size) => icon.icon({ motif, palette: pal, size, accent }))));
  } else {
    const size = num(flags, 'size', 16, 1024) ?? 256;
    image.save(icon.icon({ motif, palette: pal, size, accent }), out);
  }
  const data = { file: path.resolve(out), motif, bytes: fs.statSync(out).size };
  return emit(json, data, `Drew ${motif} icon -> ${out} (${data.bytes} bytes)`);
}

function cmdTreat(pos, flags, json) {
  need(pos, 2, 'tmt art treat <in> <out.png> [--fit WxH] [--dim 0.6] [--blur r] [--vignette a] [--quantize look.json] [--for-text look.json]');
  let img = image.load(pos[0]);
  if (flags.crop !== undefined) {
    const m = /^(\d+),(\d+),(\d+),(\d+)$/.exec(String(flags.crop));
    if (!m) throw new Error(`--crop expects X,Y,W,H in pixels, got "${flags.crop}"`);
    const [x, y, w, h] = m.slice(1).map(Number);
    if (x + w > img.width || y + h > img.height || !w || !h) throw new Error(`--crop ${flags.crop} is outside the ${img.width}x${img.height} image`);
    img = treat.crop(img, x, y, w, h);
  }
  const forTextFile = str(flags, 'for-text'), quantFile = str(flags, 'quantize'), tintArg = str(flags, 'tint', { bare: true });
  const ctx = {};
  const palFile = forTextFile || quantFile;
  if (palFile) ctx.palette = loadPalette(palFile);
  const step = (op, key, flag, lo, hi) => {
    const v = str(flags, flag, { bare: true });
    if (v === undefined) return [];
    if (v === true) return [{ op }];
    return [{ op, [key]: num(flags, flag, lo, hi) }];
  };
  const steps = [];
  const notes = [];
  if (flags.fit === undefined) {
    for (const k of ['mode', 'align', 'focus', 'offset']) if (flags[k] !== undefined) throw new Error(`--${k} needs --fit WxH (it only shapes the fitted image)`);
  } else {
    const m = /^(\d+)x(\d+)$/i.exec(str(flags, 'fit'));
    if (!m) throw new Error(`--fit expects WIDTHxHEIGHT, got "${flags.fit}"`);
    const mode = str(flags, 'mode'), focus = pair(flags, 'focus'), offset = pair(flags, 'offset');
    if (offset && (mode || 'cover') !== 'contain') throw new Error('--offset only applies to --mode contain (use --align or --focus with cover)');
    if (focus && mode === 'contain') throw new Error('--focus only applies to --mode cover (use --offset with contain)');
    const fitStep = { op: 'fit', width: +m[1], height: +m[2], mode, align: str(flags, 'align') };
    if (focus) fitStep.focus = focus;
    if (offset) fitStep.offset = offset;
    steps.push(fitStep);
    if ((mode || 'cover') === 'cover' && (flags.align !== undefined || focus) && Math.abs(img.width / img.height - +m[1] / +m[2]) < 0.005) {
      notes.push(`the source (${img.width}x${img.height}) already has the --fit aspect, so --${focus ? 'focus' : 'align'} has nothing to move; crop in first (--crop X,Y,W,H) to reframe the subject`);
    }
  }
  steps.push(...step('pixelate', 'size', 'pixelate', 1, 1000));
  if (quantFile) steps.push({ op: 'quantize', dither: str(flags, 'dither') || 'none' });
  steps.push(...step('blur', 'radius', 'blur', 0, 500));
  steps.push(...step('bloom', 'amount', 'bloom', 0, 1));
  steps.push(...step('ascii', 'alpha', 'ascii', 0, 255));
  steps.push(...step('scanlines', 'strength', 'scanlines', 0, 1));
  if (tintArg !== undefined) steps.push({ op: 'tint', color: tintArg === true ? 'background' : tintArg, amount: num(flags, 'tint-amount', 0, 1) ?? 0.3 });
  steps.push(...step('vignette', 'amount', 'vignette', 0, 1));
  steps.push(...step('dim', 'amount', 'dim', 0, 1));
  img = treat.apply(img, steps, ctx);
  const data = { in: path.resolve(pos[0]), out: path.resolve(pos[1]), steps };
  let extra = '';
  if (forTextFile) {
    const lookOpacity = (() => { try { const j = JSON.parse(readText(forTextFile)); return j.background && j.background.opacity; } catch (_) { return undefined; } })();
    const opacity = num(flags, 'opacity', 0, 1) ?? lookOpacity ?? 1;
    const zone = str(flags, 'zone') || 'terminal';
    const r = treat.forText(img, ctx.palette, { opacity, zone, strategy: str(flags, 'strategy') || 'auto' });
    img = r.image;
    data.forText = { opacity, zone, strategy: r.strategy, dim: r.dim, blur: r.blur, coverage: r.coverage, ok: r.ok, failing: r.failing, composition: r.composition, report: r.report };
    steps.push(...r.steps);
    extra = `\nfor-text at opacity ${opacity} (zone ${zone}): ${r.strategy}${r.strategy === 'none' ? '' : `, strongest veil ${r.dim}, blur ${r.blur}px, ${Math.round(r.coverage * 100)}% of the image changed`}, ${r.ok ? 'text is readable' : `STILL LOW for ${r.failing.map((f) => f.color).join(', ')} (use a darker image, lower opacity, or fix the palette)`}\nsubject at x ${r.composition.focal.x}, y ${r.composition.focal.y}${r.composition.notes.map((n) => `\n  ${n}`).join('')}`;
  }
  image.save(img, pos[1]);
  if (notes.length) { data.notes = notes; extra += notes.map((n) => `\nnote: ${n}`).join(''); }
  data.width = img.width; data.height = img.height;
  return emit(json, data, `Treated ${pos[0]} -> ${pos[1]} (${img.width}x${img.height}) with ${steps.length ? steps.map((s) => s.op + (s.amount !== undefined ? ':' + s.amount : s.radius !== undefined ? ':' + s.radius : s.op === 'scrim' ? ':' + s.opacity : '')).join(', ') : 'no steps'}${extra}`);
}

function cmdPalette(pos, flags, json) {
  need(pos, 1, 'tmt art palette <image> [--mode dark|light] [--mono] [--accent #hex] [--out file.json]');
  if (flags.mono !== undefined && flags.mono !== true) throw new Error('--mono takes no value (use --mono or leave it out)');
  const mode = str(flags, 'mode') || 'dark';
  if (mode !== 'dark' && mode !== 'light') throw new Error(`--mode must be dark or light, got "${mode}"`);
  let accent = str(flags, 'accent');
  if (accent && /^[0-9a-f]{6}$/i.test(accent)) accent = '#' + accent;
  if (accent && !/^#[0-9a-f]{6}$/i.test(accent)) throw new Error(`--accent must be a #RRGGBB color, got "${accent}"`);
  const img = image.load(pos[0]);
  const swatches = palette.extract(img, 12);
  if (!swatches.length) throw new Error(`${pos[0]} has no opaque pixels to extract colors from`);
  const fixed = contrast.fix(palette.scheme(swatches, { mode, accent, mono: flags.mono === true }));
  const pal = { source: `extracted from ${path.basename(pos[0])}`, ...fixed.palette };
  const rows = contrast.report(fixed.palette);
  if (flags.out !== undefined) {
    const out = str(flags, 'out');
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ palette: pal }, null, 2) + '\n');
  }
  const data = { palette: pal, swatches: swatches.map((s) => ({ hex: s.hex, share: Math.round(s.share * 1000) / 1000 })), changes: fixed.changes, report: rows, out: flags.out ? path.resolve(flags.out) : undefined };
  return emit(json, data, `${paletteText(pal)}\n\n${reportText(rows)}${fixed.changes.length ? `\nContrast fix moved lightness of: ${fixed.changes.map((c) => c.key).join(', ')}` : ''}${data.out ? `\nWrote ${flags.out}` : ''}`);
}

function cmdScheme(pos, flags, json) {
  need(pos, 1, 'tmt art scheme <file> [--format auto] [--out file.json]');
  const pal = treat.normalizePalette(importScheme(readText(pos[0], 'scheme file'), str(flags, 'format') || 'auto'));
  pal.source = `imported from ${path.basename(pos[0])}`;
  const rows = contrast.report(pal);
  if (flags.out !== undefined) {
    const out = str(flags, 'out');
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ palette: pal }, null, 2) + '\n');
  }
  return emit(json, { palette: pal, report: rows }, `${paletteText(pal)}\n\n${reportText(rows)}${flags.out ? `\nWrote ${flags.out}` : ''}`);
}

function lookBackground(look, dir) {
  const rel = look.background && look.background.image;
  return rel ? path.resolve(dir, rel) : null;
}

function cmdContrast(pos, flags, json) {
  need(pos, 1, 'tmt art contrast <look.json> [--image bg.png --opacity 0.9]');
  const { look, dir } = readLook(pos[0]);
  const pal = treat.normalizePalette(look.palette);
  let file = flags.image !== undefined ? path.resolve(str(flags, 'image')) : lookBackground(look, dir);
  let note = '';
  if (file && !fs.existsSync(file)) {
    if (flags.image !== undefined) throw new Error(`image not found: ${file}`);
    note = `\n(background image ${file} not found, text over image not checked)`;
    file = null;
  }
  const opacity = num(flags, 'opacity', 0, 1) ?? (look.background && look.background.opacity) ?? 1;
  const rows = contrast.report(pal, file ? { image: image.load(file), opacity } : {});
  const failing = rows.filter((r) => !r.ok);
  return emit(json, { ok: failing.length === 0, image: file || undefined, opacity: file ? opacity : undefined, rows }, `${file ? `Background ${file} at opacity ${opacity}\n` : ''}${reportText(rows)}${note}`);
}

function cmdAscii(pos, flags, json) {
  need(pos, 1, 'tmt art ascii <image> [--cols 40] [--charset blocks] [--color truecolor] [--out file]');
  const img = image.load(pos[0]);
  const cols = num(flags, 'cols', 1, 1000) ?? 40;
  const text = ascii.toAscii(img, {
    cols, charset: str(flags, 'charset') || 'blocks', color: str(flags, 'color') || 'none',
    palette: flags.palette !== undefined ? loadPalette(str(flags, 'palette')) : undefined, invert: flags.invert === true,
  });
  const rows = text.split('\n').length;
  if (flags.out !== undefined) {
    const out = str(flags, 'out');
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, text + '\n');
    return emit(json, { out: path.resolve(out), cols, rows }, `Wrote ${cols}x${rows} ${flags.charset || 'blocks'} art to ${out}`);
  }
  return emit(json, { cols, rows, text }, text);
}

function cmdPreview(pos, flags, json) {
  need(pos, 1, 'tmt art preview <look.json> [--out preview.html] [--swatch swatch.png] [--png preview.png]');
  const { look, dir } = readLook(pos[0]);
  const file = lookBackground(look, dir);
  if (file && !fs.existsSync(file)) throw new Error(`background image not found: ${file} (paths in the look are relative to ${dir}). Create it first, or remove background.image from the look.`);
  const out = str(flags, 'out') || 'preview.html';
  const page = preview.html({ look, background: file ? { image: image.load(file) } : undefined });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, page);
  const data = { out: path.resolve(out), bytes: Buffer.byteLength(page) };
  if (flags.swatch !== undefined) {
    const sw = str(flags, 'swatch');
    fs.mkdirSync(path.dirname(path.resolve(sw)), { recursive: true });
    const img = preview.swatch(look.palette);
    fs.writeFileSync(sw, png.encode(img));
    data.swatch = path.resolve(sw);
  }
  let shotNote = '';
  if (flags.png !== undefined) {
    const p = str(flags, 'png');
    fs.mkdirSync(path.dirname(path.resolve(p)), { recursive: true });
    const r = preview.screenshot(out, p);
    if (r.ok) { data.png = r.out; shotNote = `\nWrote ${path.resolve(p)}\nNext: Read that image yourself now (it is the page as the user will see it) and fix contrast, clipped text, empty panes or an off-mood background before showing the user.`; } else { data.pngError = r.error; shotNote = `\nNo image: ${r.error}`; }
  }
  return emit(json, data, `Wrote ${out} (${data.bytes} bytes)${data.swatch ? `\nWrote ${flags.swatch}` : ''}${shotNote}\nOpen it in a browser and approve the look before anything is applied.`);
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function cmdMask(pos, flags, json) {
  need(pos, 1, 'tmt art mask <image> --rects rects.json --out masked.png [--width 1600] [--rects-out file.json]');
  if (flags.rects === undefined) throw new Error('--rects rects.json is required (a JSON array of {x, y, w, h} in image pixels)');
  if (flags.out === undefined) throw new Error('--out masked.png is required');
  const rects = maskKit.parseRects(readJson(str(flags, 'rects'), 'rects file'));
  const img = image.load(pos[0]);
  const r = maskKit.mask(img, rects, { width: num(flags, 'width', 8, 16384) });
  image.save(r.image, str(flags, 'out'));
  const data = { file: path.resolve(str(flags, 'out')), width: r.image.width, height: r.image.height, rects: r.rects };
  if (flags['rects-out'] !== undefined) { writeJson(str(flags, 'rects-out'), r.rects); data.rectsFile = path.resolve(str(flags, 'rects-out')); }
  return emit(json, data, `Masked ${r.rects.length} window${r.rects.length === 1 ? '' : 's'} of ${img.width}x${img.height} -> ${flags.out} (${r.image.width}x${r.image.height})${data.rectsFile ? `\nWrote scaled rects ${flags['rects-out']}` : ''}`);
}

function scoreText(m) {
  const f = (v, d = 3) => (v === null ? 'n/a' : v.toFixed(d));
  const lines = [];
  if (m.layout) lines.push(`layout IoU     ${f(m.metrics.iou)}   windows ${m.layout.refCount} vs ${m.layout.shotCount}${m.layout.countMatch ? '' : ' (COUNT DIFFERS)'}  floor >= ${scoreKit.FLOORS.iou}  ${m.floors.iou ? 'ok' : 'LOW'}`);
  else lines.push('layout IoU     n/a (no rects given)');
  lines.push(`palette dE     ${f(m.metrics.dE, 1)}   median over windows, floor <= ${scoreKit.FLOORS.dE}  ${m.floors.paletteDE ? 'ok' : 'HIGH'}`);
  lines.push(`background dE  ${f(m.metrics.bgdE, 1)}`);
  lines.push(`ssim           ${f(m.metrics.ssim)}   (informational)`);
  if (m.floors.ok !== null) lines.push(`metric floors ${m.floors.ok ? 'met' : 'NOT met'}`);
  return lines.join('\n');
}

function cmdScore(pos, flags, json) {
  need(pos, 2, 'tmt art score <ref-masked.png> <shot-masked.png> [--ref-rects a.json --shot-rects b.json]');
  if ((flags['ref-rects'] === undefined) !== (flags['shot-rects'] === undefined)) throw new Error('--ref-rects and --shot-rects go together: give both (layout and per-window metrics) or neither');
  const opts = {};
  if (flags['ref-rects'] !== undefined) {
    opts.refRects = maskKit.parseRects(readJson(str(flags, 'ref-rects'), 'reference rects file'));
    opts.shotRects = maskKit.parseRects(readJson(str(flags, 'shot-rects'), 'result rects file'));
  }
  const m = scoreKit.score(image.load(pos[0]), image.load(pos[1]), opts);
  return emit(json, m, scoreText(m));
}

const COMMANDS = { mask: cmdMask, score: cmdScore, scene: cmdScene, treat: cmdTreat, palette: cmdPalette, scheme: cmdScheme, contrast: cmdContrast, ascii: cmdAscii, preview: cmdPreview, icon: cmdIcon, compare: cmdCompare, sixel: cmdSixel, banner: cmdBanner, clock: cmdClock, bonsai: cmdBonsai, dash: cmdDash };

function main(argv = []) {
  const { flags, pos } = parseArgs(argv);
  const cmd = pos.shift();
  const json = flags.json === true;
  if (!cmd || cmd === 'help' || flags.help === true || flags.h === true) {
    process.stdout.write(HELP + '\n');
    return { help: true };
  }
  const fn = COMMANDS[cmd];
  if (!fn) throw new Error(`unknown art command "${cmd}". Commands: ${Object.keys(COMMANDS).join(', ')}, help`);
  checkFlags(cmd, flags);
  return fn(pos, flags, json);
}

module.exports = { main, parseArgs, importScheme, loadPalette };
