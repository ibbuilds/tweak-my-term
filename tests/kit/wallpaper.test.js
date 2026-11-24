'use strict';
const mkTmp = require('../_tmp');
// Wallpaper search and download. Never touch the network: every request goes through a fake fetch.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = require('../../kit/wallpaper');
const png = require('../../kit/png');

const fakeRes = (status, body, headers = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  arrayBuffer: async () => (Buffer.isBuffer(body) ? body : Buffer.from(String(body))),
});

const tinyPng = () => png.encode({ width: 2, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) });

const hit = (id, extra = {}) => ({
  id, url: `https://wallhaven.cc/w/${id}`, path: `https://w.wallhaven.cc/full/${id.slice(0, 2)}/wallhaven-${id}.png`,
  resolution: '3840x2160', dimension_x: 3840, dimension_y: 2160, ratio: '1.78', colors: ['#000000', '#663399'],
  favorites: 120, views: 5000, file_type: 'image/png', thumbs: { large: `https://th.wallhaven.cc/lg/${id.slice(0, 2)}/${id}.jpg` }, ...extra,
});

test('search: builds a safe-for-work Wallhaven query with resolution, ratio and color', async () => {
  let asked;
  const fetchImpl = async (url) => { asked = new URL(url); return fakeRes(200, { data: [hit('abc123')], meta: { total: 1 } }); };
  const r = await W.search('synthwave sunset', { min: '2560x1440', ratio: '16x9', color: '#663399', sort: 'toplist', fetchImpl });
  assert.strictEqual(asked.origin + asked.pathname, 'https://wallhaven.cc/api/v1/search');
  assert.strictEqual(asked.searchParams.get('q'), 'synthwave sunset');
  assert.strictEqual(asked.searchParams.get('purity'), '100');
  assert.strictEqual(asked.searchParams.get('atleast'), '2560x1440');
  assert.strictEqual(asked.searchParams.get('ratios'), '16x9');
  assert.strictEqual(asked.searchParams.get('colors'), '663399');
  assert.strictEqual(asked.searchParams.get('sorting'), 'toplist');
  assert.deepStrictEqual(r.results[0], {
    id: 'abc123', page: 'https://wallhaven.cc/w/abc123', image: 'https://w.wallhaven.cc/full/ab/wallhaven-abc123.png',
    thumb: 'https://th.wallhaven.cc/lg/ab/abc123.jpg', width: 3840, height: 2160, colors: ['#000000', '#663399'], favorites: 120,
  });
});

test('search: rejects a bad size and reports HTTP errors', async () => {
  await assert.rejects(W.search('x', { min: 'big', fetchImpl: async () => fakeRes(200, { data: [] }) }), /--min/);
  await assert.rejects(W.search('x', { fetchImpl: async () => fakeRes(429, 'slow down') }), /HTTP 429/);
});

test('search --thumbs saves each thumbnail so the agent can look at them', async () => {
  const dir = mkTmp('tmt-wp-');
  const fetchImpl = async (url) => (url.includes('/api/') ? fakeRes(200, { data: [hit('abc123'), hit('def456')] }) : fakeRes(200, tinyPng(), { 'content-type': 'image/jpeg' }));
  const r = await W.search('vaporwave', { thumbs: dir, fetchImpl });
  assert.deepStrictEqual(r.results.map((x) => path.basename(x.thumbFile)), ['1-abc123.jpg', '2-def456.jpg']);
  assert.ok(fs.existsSync(path.join(dir, '1-abc123.jpg')));
});

test('get: a Wallhaven id or page URL resolves to the full image and saves it as PNG', async () => {
  const dir = mkTmp('tmt-wp-');
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url === 'https://wallhaven.cc/api/v1/w/abc123') return fakeRes(200, { data: hit('abc123') });
    return fakeRes(200, tinyPng(), { 'content-type': 'image/png' });
  };
  for (const src of ['abc123', 'https://wallhaven.cc/w/abc123']) {
    const out = path.join(dir, `${src.length}.png`);
    const r = await W.get(src, out, { fetchImpl });
    assert.strictEqual(r.source, 'https://w.wallhaven.cc/full/ab/wallhaven-abc123.png');
    assert.deepStrictEqual([r.width, r.height], [2, 1]);
    assert.strictEqual(png.decode(fs.readFileSync(out)).width, 2);
  }
});

test('get: any direct image URL works; a page that is not an image is refused', async () => {
  const dir = mkTmp('tmt-wp-');
  const ok = async () => fakeRes(200, tinyPng(), { 'content-type': 'image/png' });
  const r = await W.get('https://example.org/walls/neon.png', path.join(dir, 'bg.png'), { fetchImpl: ok });
  assert.strictEqual(r.source, 'https://example.org/walls/neon.png');
  const html = async () => fakeRes(200, '<html></html>', { 'content-type': 'text/html' });
  await assert.rejects(W.get('https://example.org/page', path.join(dir, 'x.png'), { fetchImpl: html }), /not an image/);
});

test('get: the output must be a .png path', async () => {
  await assert.rejects(W.get('abc123', 'bg.jpg', { fetchImpl: async () => fakeRes(200, {}) }), /\.png/);
});
