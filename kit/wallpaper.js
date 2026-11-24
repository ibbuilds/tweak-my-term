'use strict';
// Real wallpapers for a look: search Wallhaven (free public API, safe-for-work only) or download
// any image URL the agent found on the web, and save it as PNG in the run folder.
// `tmt wallpaper search <words...>` / `tmt wallpaper get <url|wallhaven-id> <out.png>`.
const fs = require('fs');
const os = require('os');
const path = require('path');
const image = require('./image');

const API = 'https://wallhaven.cc/api/v1';
const UA = 'tweak-my-term-wallpaper';
const MAX_BYTES = 40 * 1024 * 1024;
const SORTS = ['relevance', 'toplist', 'favorites', 'views', 'date_added', 'random'];

const fetchOf = (opts) => {
  const f = opts.fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') throw new Error('this Node has no global fetch (need Node 20+)');
  return f;
};
const req = (f, url, opts) => f(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(opts.timeoutMs || 60000) });

function size(v, flag) {
  if (v === undefined) return undefined;
  if (!/^\d{1,5}x\d{1,5}$/.test(String(v))) throw new Error(`--${flag} must look like ${flag === 'ratio' ? '16x9' : '2560x1440'}, got "${v}"`);
  return String(v);
}

function shape(w) {
  return {
    id: w.id, page: w.url, image: w.path, thumb: (w.thumbs && (w.thumbs.large || w.thumbs.original)) || null,
    width: w.dimension_x, height: w.dimension_y, colors: w.colors || [], favorites: w.favorites || 0,
  };
}

async function search(query, opts = {}) {
  const f = fetchOf(opts);
  const sort = opts.sort || 'relevance';
  if (!SORTS.includes(sort)) throw new Error(`--sort must be one of ${SORTS.join(', ')}`);
  const u = new URL(`${API}/search`);
  u.searchParams.set('q', String(query || '').trim());
  u.searchParams.set('categories', '111');
  u.searchParams.set('purity', '100');
  u.searchParams.set('sorting', sort);
  if (sort === 'toplist') u.searchParams.set('topRange', '1y');
  const min = size(opts.min, 'min');
  if (min) u.searchParams.set('atleast', min);
  const ratio = size(opts.ratio, 'ratio');
  if (ratio) u.searchParams.set('ratios', ratio);
  if (opts.color) u.searchParams.set('colors', String(opts.color).replace(/^#/, '').toLowerCase());
  if (opts.page) u.searchParams.set('page', String(opts.page));
  const res = await req(f, u.toString(), opts);
  if (!res.ok) throw new Error(`Wallhaven search failed (HTTP ${res.status}). Retry in a minute, or find wallpapers by web search and use \`tmt wallpaper get <url>\`.`);
  const body = await res.json();
  const results = (body.data || []).slice(0, opts.limit || 12).map(shape);
  if (opts.thumbs) {
    fs.mkdirSync(path.resolve(opts.thumbs), { recursive: true });
    for (const [i, r] of results.entries()) {
      if (!r.thumb) continue;
      try {
        const t = await req(f, r.thumb, opts);
        if (!t.ok) continue;
        const file = path.join(path.resolve(opts.thumbs), `${i + 1}-${r.id}${path.extname(new URL(r.thumb).pathname) || '.jpg'}`);
        fs.writeFileSync(file, Buffer.from(await t.arrayBuffer()));
        r.thumbFile = file;
      } catch (_) { /* a missing thumbnail is not fatal */ }
    }
  }
  return { query, results, total: (body.meta && body.meta.total) || results.length };
}

// A Wallhaven id or page URL -> its full-size image URL; anything else is used as given.
async function resolve(src, f, opts) {
  const m = /^(?:https?:\/\/(?:www\.)?wallhaven\.cc\/w\/)?([a-z0-9]{6})$/i.exec(String(src).trim());
  if (!m) return String(src).trim();
  const res = await req(f, `${API}/w/${m[1].toLowerCase()}`, opts);
  if (!res.ok) throw new Error(`Wallhaven has no wallpaper ${m[1]} (HTTP ${res.status})`);
  return (await res.json()).data.path;
}

async function get(src, out, opts = {}) {
  if (path.extname(String(out)).toLowerCase() !== '.png') throw new Error(`the output must be a .png path, got "${out}"`);
  const f = fetchOf(opts);
  const url = await resolve(src, f, opts);
  if (!/^https?:\/\//i.test(url)) throw new Error(`not a URL or Wallhaven id: "${src}"`);
  const res = await req(f, url, opts);
  if (!res.ok) throw new Error(`download failed (HTTP ${res.status}): ${url}`);
  const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const buf = Buffer.from(await res.arrayBuffer());
  if ((type && !type.startsWith('image/')) || image.sniff(buf) === 'unknown') throw new Error(`that link is not an image (${type || 'unknown type'}): ${url}. Open the page and use the direct image link.`);
  if (buf.length > MAX_BYTES) throw new Error('the image is larger than 40 MB');
  const dest = path.resolve(out);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let img;
  if (image.sniff(buf) === 'png') {
    fs.writeFileSync(dest, buf);
    img = image.load(dest);
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmt-wp-'));
    try {
      const tmp = path.join(tmpDir, `in.${image.sniff(buf)}`);
      fs.writeFileSync(tmp, buf);
      img = image.load(tmp);
      image.save(img, dest);
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
  }
  return { file: dest, source: url, width: img.width, height: img.height };
}

// ---- CLI --------------------------------------------------------------------------------------

const USAGE = `Usage:
  tmt wallpaper search <words...> [--min 2560x1440] [--ratio 16x9] [--color #663399] [--sort relevance|toplist|favorites|views|random]
                                  [--limit 12] [--page n] [--thumbs <dir>] [--json]
      Wallhaven (safe-for-work). --thumbs saves a preview of each hit: Read them and pick by eye.
  tmt wallpaper get <url|wallhaven-id|wallhaven-page> <out.png>
      download any image (a Wallhaven hit, or a direct image link found by web search) as PNG.
Any site works for get: search the web for "<mood> wallpaper 4k", open the page, take the direct image link.`;

function parse(argv) {
  const flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (k === 'json' || k === 'help') flags[k] = true; else flags[k] = argv[++i];
    } else pos.push(a);
  }
  return { flags, pos };
}

async function main(argv = []) {
  const { flags, pos } = parse(argv);
  const sub = pos.shift();
  const out = (s) => process.stdout.write(`${s}\n`);
  if (!sub || flags.help || !['search', 'get'].includes(sub)) { out(USAGE); return 0; }
  if (sub === 'get') {
    if (pos.length < 2) throw new Error('usage: tmt wallpaper get <url|wallhaven-id> <out.png>');
    const r = await get(pos[0], pos[1]);
    out(flags.json ? JSON.stringify(r, null, 2) : `Saved ${r.file} (${r.width}x${r.height}) from ${r.source}\nNext: Read it and check it against the request before building on it.`);
    return 0;
  }
  if (!pos.length) throw new Error('usage: tmt wallpaper search <words...>');
  const r = await search(pos.join(' '), { min: flags.min, ratio: flags.ratio, color: flags.color, sort: flags.sort, limit: flags.limit ? Number(flags.limit) : undefined, page: flags.page, thumbs: flags.thumbs });
  if (flags.json) { out(JSON.stringify(r, null, 2)); return 0; }
  if (!r.results.length) { out(`No Wallhaven results for "${r.query}". Try other words, drop --min/--color, or search the web and use tmt wallpaper get <url>.`); return 0; }
  out(r.results.map((x, i) => `${String(i + 1).padStart(2)}. ${x.id}  ${x.width}x${x.height}  ★${x.favorites}  ${x.colors.join(' ')}\n    ${x.page}${x.thumbFile ? `\n    thumb: ${x.thumbFile}` : ''}`).join('\n'));
  out(`${r.total} matches. Get one: tmt wallpaper get <id> <run>/wallpaper.png`);
  return 0;
}

module.exports = { search, get, main };
