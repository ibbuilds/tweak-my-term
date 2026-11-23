// ECLIPSE profile icons: one stroke style for every shell (bone line art, round
// caps, transparent), so the tab bar reads as one set with the cross.
//
//   node icons.js <name> > icon.pam ; ffmpeg -i icon.pam icon-<name>.png
//   names: powershell, cmd, devcmd, devps        (build-icons.sh does all of them)
const N = 64, T = 3.4, COL = [236, 229, 224];      // size px, half stroke width px, bone

// shapes are polylines in a 0..64 box
const ICONS = {
  // >_
  powershell: [[[12, 18], [28, 32], [12, 46]], [[34, 46], [52, 46]]],
  // terminal window with a prompt
  cmd: [[[8, 12], [56, 12], [56, 52], [8, 52], [8, 12]], [[8, 21], [56, 21]], [[16, 29], [24, 36], [16, 43]], [[29, 43], [40, 43]]],
  // </>
  devcmd: [[[22, 16], [6, 32], [22, 48]], [[42, 16], [58, 32], [42, 48]], [[37, 12], [27, 52]]],
  // [ >_ ]
  devps: [[[16, 10], [8, 10], [8, 54], [16, 54]], [[48, 10], [56, 10], [56, 54], [48, 54]], [[20, 22], [31, 32], [20, 42]], [[35, 42], [45, 42]]],
};

const seg = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const name = process.argv[2], lines = ICONS[name];
if (!lines) { console.error('unknown icon: ' + name); process.exit(1); }
const dist = (x, y) => {
  let m = 1e9;
  for (const pl of lines) for (let i = 0; i + 1 < pl.length; i++) m = Math.min(m, seg(x, y, pl[i], pl[i + 1]));
  return m;
};
const buf = Buffer.alloc(N * N * 4);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let a = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (dist(x + (i + 0.5) / 4, y + (j + 0.5) / 4) <= T) a++;
  const o = (y * N + x) * 4;
  buf[o] = COL[0]; buf[o + 1] = COL[1]; buf[o + 2] = COL[2]; buf[o + 3] = Math.round(a / 16 * 255);
}
process.stdout.write(Buffer.concat([Buffer.from(`P7\nWIDTH ${N}\nHEIGHT ${N}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), buf]));
