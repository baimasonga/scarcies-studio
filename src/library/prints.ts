// Print designs, drawn in code from a palette. Each is an original design made
// for Scarcies Studio in the general style of a textile tradition (wax print,
// strip weave, resist dye, mud cloth...). None reproduces a manufacturer's
// named print or a registered cloth design.

import { PrintDesign, PrintGenerator, Tile } from './types';
import { expand, seamless, plain, circle, ring, rect, poly, line, starPts, petal, spiral, rng, n } from './draw';
import { mix, darkest, lightest } from './palettes';

// ---------- wax prints (Ankara) ----------

const waxRings: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 400;
  let b = '';
  for (const [x, y] of [[0, 0], [200, 200]] as const) {
    const rings = [150, 122, 96, 70, 46, 22];
    rings.forEach((rad, i) => (b += circle(x, y, rad, c[1 + (i % (c.length - 1))])));
    const dots = r.int(12, 18);
    for (let k = 0; k < dots; k++) {
      const a = (2 * Math.PI * k) / dots;
      b += circle(x + 58 * Math.cos(a), y + 58 * Math.sin(a), 6, c[0]);
    }
  }
  for (const [x, y] of [[200, 0], [0, 200]] as const) b += circle(x, y, 30, c[4]) + circle(x, y, 15, c[5 % c.length]);
  return seamless(W, W, c[0], b);
};

const waxLeaves: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 360;
  let b = '';
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = i * 90 + (j % 2) * 45 + r.range(-8, 8);
      const y = j * 90 + r.range(-8, 8);
      const rot = r.range(0, 360);
      const len = r.range(70, 95);
      const col = c[1 + ((i + j) % 3)];
      b += `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)})"><path d="${petal(len, len * 0.32)}" fill="${col}"/><path d="M0,-4 L0,${n(-len + 8)}" stroke="${c[4]}" stroke-width="3"/>`;
      for (let k = 1; k < 5; k++) b += `<path d="M0,${n(-len * k * 0.18)} l${n(len * 0.12)},${n(-len * 0.1)} M0,${n(-len * k * 0.18)} l${n(-len * 0.12)},${n(-len * 0.1)}" stroke="${c[4]}" stroke-width="2"/>`;
      b += '</g>';
    }
  for (let k = 0; k < 40; k++) b += circle(r.range(0, W), r.range(0, W), r.range(3, 7), c[5 % c.length]);
  return seamless(W, W, c[0], b);
};

const waxScales: PrintGenerator = (cs) => {
  const c = expand(cs);
  const R = 50;
  const W = 4 * R;
  const H = 2 * R;
  let b = '';
  for (let row = -1; row <= 2; row++) {
    const y = row * R;
    for (let k = -1; k <= 4; k++) {
      const x = k * 2 * R + (row % 2 ? R : 0);
      [R, R * 0.78, R * 0.56, R * 0.34, R * 0.14].forEach((rad, i) => (b += circle(x, y, rad, c[[1, 4, 2, 0, 3][i]])));
    }
  }
  return plain(W, H, c[0], b);
};

const waxCrackle: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 320;
  let b = '';
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const x = i * 80 + (j % 2) * 40;
      const y = j * 80;
      b += circle(x, y, 30, c[1]) + ring(x, y, 22, c[2], 5) + circle(x, y, 9, c[3]);
    }
  // dye crackle: thin wandering veins, the hallmark of wax-resist printing
  for (let k = 0; k < 26; k++) {
    let x = r.range(0, W);
    let y = r.range(0, W);
    const pts: [number, number][] = [[x, y]];
    let a = r.range(0, 2 * Math.PI);
    for (let s = 0; s < 8; s++) {
      a += r.range(-0.9, 0.9);
      x += 12 * Math.cos(a);
      y += 12 * Math.sin(a);
      pts.push([x, y]);
    }
    b += line(pts, c[4], 1.3, 'opacity="0.7"');
  }
  return seamless(W, W, c[0], b);
};

const waxDiamonds: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 240;
  const H = 240;
  let b = '';
  for (const [x, y] of [[0, 0], [120, 120], [240, 0], [0, 240], [240, 240]] as const) {
    b += poly([[x, y - 110], [x + 110, y], [x, y + 110], [x - 110, y]], c[1]);
    b += poly([[x, y - 80], [x + 80, y], [x, y + 80], [x - 80, y]], c[4]);
    b += poly([[x, y - 55], [x + 55, y], [x, y + 55], [x - 55, y]], c[2]);
    b += poly([[x - 55, y], [x, y - 55], [x, y]], c[3]) + poly([[x + 55, y], [x, y + 55], [x, y]], c[3]);
    b += circle(x, y, 12, c[0]);
  }
  for (const [x, y] of [[120, 0], [0, 120], [240, 120], [120, 240]] as const) b += circle(x, y, 10, c[5 % c.length]);
  return plain(W, H, c[0], b);
};

// ---------- strip weaves ----------

/** Kente-style: narrow strips sewn edge to edge, each with warp stripes and weft-faced blocks. */
const stripWeave: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const SW = 60;
  const strips = 4;
  const W = SW * strips;
  const H = 240;
  let b = '';
  for (let s = 0; s < strips; s++) {
    const x0 = s * SW;
    // warp-faced ground: fine stripes
    const ground = c[(s % 2) + 0];
    b += rect(x0, 0, SW, H, ground);
    const stripes = [c[1], c[2], c[3]];
    for (let k = 0; k < 5; k++) b += rect(x0 + 4 + k * 11, 0, 4, H, r.pick(stripes), 'opacity="0.85"');
    // weft blocks, alternating position strip to strip like the chequerboard of the real cloth
    for (let blk = 0; blk < 2; blk++) {
      const y0 = (blk * 120 + (s % 2) * 60) % H;
      b += rect(x0, y0, SW, 60, c[2 + ((s + blk) % 3)]);
      const motif = r.int(0, 2);
      if (motif === 0) for (let k = 0; k < 6; k++) b += rect(x0, y0 + 4 + k * 9, SW, 4, c[(k % 2) * 3 + 1]);
      else if (motif === 1) b += poly([[x0 + 30, y0 + 6], [x0 + 54, y0 + 30], [x0 + 30, y0 + 54], [x0 + 6, y0 + 30]], c[0]) + poly([[x0 + 30, y0 + 18], [x0 + 42, y0 + 30], [x0 + 30, y0 + 42], [x0 + 18, y0 + 30]], c[3]);
      else for (let k = 0; k < 4; k++) b += line([[x0, y0 + 8 + k * 14], [x0 + 15, y0 + 2 + k * 14], [x0 + 30, y0 + 8 + k * 14], [x0 + 45, y0 + 2 + k * 14], [x0 + 60, y0 + 8 + k * 14]], c[0], 3.5);
    }
    b += rect(x0 + SW - 1.5, 0, 1.5, H, '#00000033');
  }
  return plain(W, H, c[0], b);
};

const asoOkeStripe: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 160;
  const H = 40;
  let b = '';
  let x = 0;
  while (x < W) {
    const w = r.pick([2, 3, 6, 10, 16]);
    const col = r.next() < 0.2 ? c[3] : r.next() < 0.35 ? c[1] : c[2];
    b += rect(x, 0, Math.min(w, W - x), H, col, r.next() < 0.5 ? 'opacity="0.8"' : '');
    x += w + r.pick([4, 8, 12]);
  }
  // metallic lurex threads and a fine weft texture
  for (let k = 0; k < 6; k++) b += rect(r.range(0, W - 1), 0, 1, H, c[4]);
  for (let y = 0; y < H; y += 4) b += rect(0, y, W, 1, '#ffffff', 'opacity="0.10"');
  return plain(W, H, c[0], b);
};

const asoOkeOpenwork: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 120;
  const H = 120;
  let b = '';
  for (let x = 0; x < W; x += 30) b += rect(x + 12, 0, 6, H, c[1]);
  // openwork "eyelets": small gaps woven into aso-oke
  for (let x = 0; x < W; x += 30)
    for (let y = 0; y < H; y += 20) b += rect(x + 3, y + 7, 5, 5, mix(c[0], '#000000', 0.35)) + rect(x + 22, y + 17, 5, 5, mix(c[0], '#000000', 0.35));
  for (let y = 0; y < H; y += 3) b += rect(0, y, W, 1, c[3], 'opacity="0.18"');
  b += rect(0, 0, W, 2, c[4]) + rect(0, 60, W, 2, c[4]);
  return plain(W, H, c[0], b);
};

const handwovenStripe: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 240;
  const H = 60;
  let b = '';
  let x = 0;
  const pal = c.slice(1);
  while (x < W) {
    const w = r.pick([4, 8, 8, 14, 22, 30]);
    b += rect(x, 0, Math.min(w, W - x), H, r.pick(pal));
    x += w + r.pick([0, 4, 10, 18]);
  }
  for (let y = 0; y < H; y += 3) b += rect(0, y, W, 1.2, '#000000', 'opacity="0.06"');
  return plain(W, H, c[0], b);
};

const countryCloth: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 240;
  const H = 240;
  let b = '';
  for (let s = 0; s < 4; s++) {
    const x0 = s * 60;
    b += rect(x0 + 6, 0, 6, H, c[1]) + rect(x0 + 16, 0, 3, H, c[2]) + rect(x0 + 48, 0, 6, H, c[1]);
    // weft bands making checks in alternating strips
    for (let y = s % 2 ? 0 : 60; y < H; y += 120) {
      b += rect(x0, y, 60, 8, c[1]) + rect(x0, y + 14, 60, 3, c[2]) + rect(x0, y + 22, 60, 8, c[1]);
    }
    b += rect(x0 + 59, 0, 1, H, '#00000030');
  }
  for (let y = 0; y < H; y += 3) b += rect(0, y, W, 1, '#000000', 'opacity="0.05"');
  return plain(W, H, c[0], b);
};

const madrasCheck: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 240;
  const bands: [number, number, number][] = [
    [0, 50, 1],
    [60, 10, 2],
    [80, 30, 3],
    [120, 6, 4],
    [140, 50, 2],
    [200, 12, 1],
    [218, 6, 3],
  ];
  let b = '';
  for (const [p, w, k] of bands) b += rect(p, 0, w, W, c[k], 'opacity="0.55"') + rect(0, p, W, w, c[k], 'opacity="0.55"');
  for (let y = 0; y < W; y += 4) b += rect(0, y, W, 1, '#ffffff', 'opacity="0.08"');
  return plain(W, W, c[0], b);
};

const tibebBorder: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 120;
  const H = 400;
  let b = '';
  for (let y = 0; y < H; y += 3) b += rect(0, y, W, 0.8, '#000000', 'opacity="0.04"');
  const y0 = 40;
  b += rect(0, y0, W, 4, c[5 % c.length]) + rect(0, y0 + 76, W, 4, c[5 % c.length]);
  for (let k = 0; k < 4; k++) {
    const x = k * 30 + 15;
    b += poly([[x, y0 + 12], [x + 13, y0 + 40], [x, y0 + 68], [x - 13, y0 + 40]], c[1 + (k % 3)]);
    b += poly([[x, y0 + 26], [x + 6, y0 + 40], [x, y0 + 54], [x - 6, y0 + 40]], c[4]);
    b += rect(x + 13, y0 + 36, 4, 8, c[3]);
  }
  b += rect(0, y0 + 8, W, 2, c[1]) + rect(0, y0 + 70, W, 2, c[1]);
  return plain(W, H, c[0], b);
};

// ---------- resist dyes ----------

/** Adire eleko: starch-paste resist, a grid of hand-painted squares. */
const adireEleko: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const S = 100;
  const W = 3 * S;
  const ink = c[1];
  let b = '';
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const x = i * S;
      const y = j * S;
      const kind = (i + j * 3 + seed) % 6;
      b += rect(x + 3, y + 3, S - 6, S - 6, 'none', `stroke="${ink}" stroke-width="3"`);
      if (kind === 0) for (let k = 1; k < 5; k++) b += rect(x + k * 10, y + k * 10, S - k * 20, S - k * 20, 'none', `stroke="${ink}" stroke-width="2.5" transform="rotate(45 ${x + S / 2} ${y + S / 2})"`);
      else if (kind === 1) for (let a = 0; a < 5; a++) for (let d = 0; d < 5; d++) b += circle(x + 18 + a * 16, y + 18 + d * 16, 4, ink);
      else if (kind === 2) for (let k = 0; k < 7; k++) b += line([[x + 10, y + 14 + k * 12], [x + 30, y + 8 + k * 12], [x + 50, y + 14 + k * 12], [x + 70, y + 8 + k * 12], [x + 90, y + 14 + k * 12]], ink, 2.2);
      else if (kind === 3) for (let k = 0; k < 4; k++) b += ring(x + S / 2, y + S / 2, 10 + k * 10, ink, 2.5);
      else if (kind === 4) {
        b += line([[x + 10, y + 10], [x + 90, y + 90]], ink, 3) + line([[x + 90, y + 10], [x + 10, y + 90]], ink, 3);
        for (let k = 0; k < 8; k++) b += circle(x + r.range(15, 85), y + r.range(15, 85), 2.5, ink);
      } else for (let k = 0; k < 6; k++) b += line([[x + 14 + k * 14, y + 12], [x + 14 + k * 14, y + 88]], ink, 2.5, 'stroke-dasharray="6 5"');
    }
  return plain(W, W, c[0], b);
};

const tieDyeDefs = (id: string, inner: string, outer: string) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="${inner}"/><stop offset="0.35" stop-color="${inner}" stop-opacity="0.9"/><stop offset="0.55" stop-color="${outer}" stop-opacity="0"/><stop offset="0.72" stop-color="${inner}" stop-opacity="0.65"/><stop offset="0.82" stop-color="${outer}" stop-opacity="0"/><stop offset="0.92" stop-color="${inner}" stop-opacity="0.35"/><stop offset="1" stop-color="${outer}" stop-opacity="0"/></radialGradient>`;

/** Adire oniko / tie-dye: tied circles that resist the dye. */
const tieDye: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 300;
  let b = '';
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x = i * 100 + (j % 2) * 50 + r.range(-10, 10);
      const y = j * 100 + r.range(-10, 10);
      b += circle(x, y, r.range(38, 50), 'url(#g)');
    }
  return seamless(W, W, c[0], b, tieDyeDefs('g', c[1], c[0]));
};

/** Gara pleat-dye: cloth pleated and bound before dyeing, giving soft bands. */
const pleatDye: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 240;
  const H = 240;
  let b = '';
  for (let k = 0; k < 6; k++) {
    const y = k * 40 + 20;
    const pts: [number, number][] = [];
    for (let x = -20; x <= W + 20; x += 20) pts.push([x, y + r.range(-5, 5)]);
    b += line(pts, c[1], r.range(8, 16), 'opacity="0.85" filter="url(#blur)"');
    b += line(pts.map(([x, yy]) => [x, yy + 12] as [number, number]), c[2], 3, 'opacity="0.6" filter="url(#blur)"');
  }
  for (let k = 0; k < 4; k++) b += circle(r.range(0, W), r.range(0, H), 22, 'url(#g)');
  return seamless(W, H, c[0], b, `<filter id="blur" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter>${tieDyeDefs('g', c[1], c[0])}`);
};

/** Adire alabere: stitched resist, rows of small dashes. */
const stitchedResist: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 200;
  const H = 120;
  let b = '';
  for (let k = 0; k < 4; k++) {
    const y = k * 30 + 15;
    const pts: [number, number][] = [];
    for (let x = 0; x <= W; x += 10) pts.push([x, y + 6 * Math.sin((x / W) * 4 * Math.PI)]);
    b += line(pts, c[1], 4, 'stroke-dasharray="7 5"');
    if (k % 2) for (let x = 12; x < W; x += 25) b += `<ellipse cx="${x}" cy="${y - 13}" rx="6" ry="3" fill="${c[1]}" opacity="0.8"/>`;
  }
  return plain(W, H, c[0], b);
};

// ---------- painted and printed cotton ----------

/** Bogolan / mud cloth: bands of hand-painted marks. */
const mudCloth: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 280;
  const H = 280;
  const ink = c[1];
  const j = () => r.range(-1.5, 1.5);
  let b = '';
  // band 1: dots
  for (let x = 10; x < W; x += 20) b += circle(x + j(), 20 + j(), 4, ink) + circle(x + 10 + j(), 34 + j(), 4, ink);
  b += line([[0, 50], [W, 50]], ink, 3);
  // band 2: crosses in boxes
  for (let x = 0; x < W; x += 40) {
    b += rect(x + 6, 60, 28, 28, 'none', `stroke="${ink}" stroke-width="2.5"`);
    b += line([[x + 12 + j(), 66], [x + 28 + j(), 82]], ink, 2.5) + line([[x + 28 + j(), 66], [x + 12 + j(), 82]], ink, 2.5);
  }
  b += line([[0, 98], [W, 98]], ink, 3);
  // band 3: zigzag
  const zz: [number, number][] = [];
  for (let x = 0; x <= W; x += 20) zz.push([x, (x / 20) % 2 ? 108 : 132]);
  b += line(zz, ink, 4);
  b += line(zz.map(([x, y]) => [x, y + 14] as [number, number]), ink, 2);
  b += line([[0, 156], [W, 156]], ink, 3);
  // band 4: concentric diamonds on dark, filled ground
  b += rect(0, 164, W, 56, c[2], 'opacity="0.6"');
  for (let x = 20; x < W; x += 40) {
    b += poly([[x, 170], [x + 18, 192], [x, 214], [x - 18, 192]], 'none', `stroke="${ink}" stroke-width="2.5"`);
    b += circle(x, 192, 4, ink);
  }
  b += line([[0, 226], [W, 226]], ink, 3);
  // band 5: comb ticks
  for (let x = 4; x < W; x += 8) b += line([[x, 236], [x + j(), 256 + j()]], ink, 2.2);
  b += line([[0, 266], [W, 266]], ink, 2);
  return plain(W, H, c[0], b);
};

/** Shweshwe: fine discharge print, small repeating florets. */
const shweshweFloret: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 120;
  let b = '';
  for (const [x, y] of [[30, 30], [90, 90]] as const) {
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI * 2 * k) / 6;
      b += circle(x + 9 * Math.cos(a), y + 9 * Math.sin(a), 4, c[1]);
    }
    b += circle(x, y, 3.5, c[1]);
  }
  for (const [x, y] of [[90, 30], [30, 90]] as const) b += poly(starPts(x, y, 8, 3, 4), c[1]);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b += circle(i * 30 + 15, j * 30 + 15, 1.6, c[1]);
  return plain(W, W, c[0], b);
};

const shweshweStripe: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 120;
  const H = 60;
  let b = '';
  const zz: [number, number][] = [];
  for (let x = 0; x <= W; x += 10) zz.push([x, (x / 10) % 2 ? 6 : 16]);
  b += line(zz, c[1], 2);
  for (let x = 5; x < W; x += 10) b += circle(x, 26, 2, c[1]);
  b += rect(0, 34, W, 1.5, c[1]);
  for (let x = 0; x < W; x += 20) b += poly(starPts(x + 10, 47, 6, 2.4, 4), c[1]);
  b += rect(0, 57, W, 1.5, c[1]);
  return plain(W, H, c[0], b);
};

/** Kitenge: bold bands of large geometric shapes. */
const kitengeBands: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 360;
  const H = 360;
  let b = '';
  b += rect(0, 0, W, 120, c[1]);
  for (let x = 0; x < W; x += 120) b += circle(x + 60, 60, 46, c[2]) + circle(x + 60, 60, 30, c[0]) + circle(x + 60, 60, 14, c[3]);
  b += rect(0, 120, W, 12, c[3]);
  for (let x = 0; x < W; x += 40) b += poly([[x, 190], [x + 20, 140], [x + 40, 190]], c[2]) + poly([[x + 20, 140], [x + 40, 190], [x + 60, 140]], c[4]);
  b += rect(0, 190, W, 12, c[3]);
  b += rect(0, 202, W, 158, c[0]);
  for (let x = 0; x < W; x += 60) for (let y = 220; y < H; y += 46) b += poly(starPts(x + 30, y + 14, 18, 8, 4), c[1]) + circle(x + 30, y + 14, 4, c[3]);
  return plain(W, H, c[0], b);
};

// ---------- woven and raffia geometrics ----------

/** Kuba-style raffia: an interlocking maze of diagonals. */
const raffiaMaze: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const S = 30;
  const N = 8;
  const W = S * N;
  let b = '';
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = i * S;
      const y = j * S;
      const d = r.next() < 0.5;
      const pts: [number, number][] = d ? [[x, y], [x + S, y + S]] : [[x + S, y], [x, y + S]];
      b += line(pts, c[1], 9) + line(pts, c[2], 3);
    }
  for (let y = 0; y < W; y += 3) b += rect(0, y, W, 1, '#000000', 'opacity="0.05"');
  return plain(W, W, c[0], b);
};

/** Ndebele-style: bold geometry with black outlines. */
const ndebeleBlocks: PrintGenerator = (cs) => {
  const c = expand(cs);
  const ink = darkest(cs.length ? cs : c);
  const W = 240;
  const H = 240;
  const out = `stroke="${ink}" stroke-width="6" stroke-linejoin="miter"`;
  const col = c.filter((x) => x !== ink && x !== c[0]);
  let b = '';
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const x = i * 120;
      const y = j * 120;
      const k = i + j * 2;
      b += rect(x + 6, y + 6, 108, 108, col[k % col.length], out);
      if ((i + j) % 2 === 0) {
        // stepped diamond
        b += poly([[x + 60, y + 18], [x + 74, y + 18], [x + 74, y + 32], [x + 88, y + 32], [x + 88, y + 46], [x + 102, y + 46], [x + 102, y + 74], [x + 88, y + 74], [x + 88, y + 88], [x + 74, y + 88], [x + 74, y + 102], [x + 46, y + 102], [x + 46, y + 88], [x + 32, y + 88], [x + 32, y + 74], [x + 18, y + 74], [x + 18, y + 46], [x + 32, y + 46], [x + 32, y + 32], [x + 46, y + 32], [x + 46, y + 18]], c[0], out);
        b += rect(x + 50, y + 50, 20, 20, col[(k + 1) % col.length], out);
      } else {
        // chevrons
        for (let m = 0; m < 3; m++) b += line([[x + 18, y + 30 + m * 28], [x + 60, y + 12 + m * 28], [x + 102, y + 30 + m * 28]], ink, 7, 'stroke-linecap="square"') + line([[x + 22, y + 30 + m * 28], [x + 60, y + 14 + m * 28], [x + 98, y + 30 + m * 28]], c[0], 3);
      }
    }
  return plain(W, H, c[0], b);
};

const wovenLozenge: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 120;
  let b = '';
  for (let k = 0; k < 3; k++) {
    const w = 14 - k * 4;
    b += line([[0, 0], [60, 60], [120, 0]], c[1 + k], w) + line([[0, 120], [60, 60], [120, 120]], c[1 + k], w);
    b += line([[0, 60], [60, 0], [120, 60], [60, 120], [0, 60]], c[3 - k], w * 0.6);
  }
  b += circle(60, 60, 6, c[4]) + circle(0, 0, 6, c[4]) + circle(120, 0, 6, c[4]) + circle(0, 120, 6, c[4]) + circle(120, 120, 6, c[4]);
  return plain(W, W, c[0], b);
};

const zelligeStars: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 160;
  let b = '';
  for (const [x, y] of [[0, 0], [160, 0], [0, 160], [160, 160], [80, 80]] as const) {
    b += poly(starPts(x, y, 56, 40, 8, 0), c[1]);
    b += poly(starPts(x, y, 40, 28, 8, Math.PI / 8), c[4 % c.length]);
    b += poly(starPts(x, y, 22, 22 * Math.cos(Math.PI / 8), 8, 0), c[2]);
  }
  for (const [x, y] of [[80, 0], [0, 80], [160, 80], [80, 160]] as const) b += poly([[x, y - 18], [x + 18, y], [x, y + 18], [x - 18, y]], c[3]);
  return plain(W, W, c[0], b);
};

// ---------- luxury: damask, brocade, lace, velvet embroidery ----------

/** Bazin damask: the pattern is woven tone-on-tone and shows as sheen. */
const damask: PrintGenerator = (cs) => {
  const c = expand(cs);
  const sheen = mix(c[0], '#ffffff', 0.16);
  const shade = mix(c[0], '#000000', 0.12);
  const W = 240;
  const H = 300;
  const rosette = (x: number, y: number, s: number) => {
    let o = '';
    for (let k = 0; k < 8; k++) o += `<path d="${petal(48 * s, 16 * s)}" transform="translate(${x} ${y}) rotate(${k * 45})" fill="${sheen}"/>`;
    o += ring(x, y, 16 * s, shade, 3 * s) + circle(x, y, 8 * s, sheen);
    for (const sx of [-1, 1]) o += `<path d="M${x},${y + 52 * s} C${x + sx * 40 * s},${y + 70 * s} ${x + sx * 60 * s},${y + 40 * s} ${x + sx * 70 * s},${y + 70 * s}" fill="none" stroke="${sheen}" stroke-width="${6 * s}"/>`;
    return o;
  };
  let b = rosette(120, 150, 1);
  for (const [x, y] of [[0, 0], [240, 0], [0, 300], [240, 300]] as const) b += rosette(x, y, 0.8);
  for (let x = -300; x < 300; x += 12) b += line([[x, 0], [x + 300, 300]], '#ffffff', 2, 'opacity="0.05"');
  return plain(W, H, c[0], b);
};

/** Brocade: metallic ogee lattice with a flower in each cell. */
const brocadeOgee: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 200;
  const H = 280;
  const gold = c[1];
  const ogee = (x: number) => `M${x},0 C${x + 60},70 ${x - 60},210 ${x},280`;
  let b = '';
  for (const x of [0, 100, 200]) {
    b += `<path d="${ogee(x)}" fill="none" stroke="${gold}" stroke-width="5"/>`;
    b += `<path d="M${x},0 C${x - 60},70 ${x + 60},210 ${x},280" fill="none" stroke="${gold}" stroke-width="5"/>`;
  }
  for (const [x, y] of [[50, 140], [150, 0], [150, 280]] as const) {
    for (let k = 0; k < 6; k++) b += `<path d="${petal(26, 9)}" transform="translate(${x} ${y}) rotate(${k * 60})" fill="${c[2]}" stroke="${gold}" stroke-width="1.5"/>`;
    b += circle(x, y, 6, gold);
  }
  for (const [x, y] of [[150, 140], [50, 0], [50, 280]] as const) b += poly(starPts(x, y, 12, 5, 4), gold);
  return plain(W, H, c[0], b);
};

/** Cord (guipure) lace: connected flowers with open ground showing the lining. */
const guipureLace: PrintGenerator = (cs) => {
  const c = expand(cs);
  const lace = c[1];
  const W = 200;
  let b = '';
  const flower = (x: number, y: number, s: number) => {
    let o = '';
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI * 2 * k) / 6;
      o += ring(x + 22 * s * Math.cos(a), y + 22 * s * Math.sin(a), 11 * s, lace, 4.5 * s);
    }
    return o + ring(x, y, 9 * s, lace, 5 * s) + circle(x, y, 3 * s, lace);
  };
  for (const [x, y] of [[0, 0], [200, 0], [0, 200], [200, 200], [100, 100]] as const) b += flower(x, y, 1.2);
  for (const [x, y] of [[100, 0], [0, 100], [200, 100], [100, 200]] as const) b += flower(x, y, 0.6);
  // bars (brides) joining the motifs
  for (const [x1, y1, x2, y2] of [[38, 38, 62, 62], [162, 38, 138, 62], [38, 162, 62, 138], [162, 162, 138, 138], [100, 18, 100, 62], [100, 182, 100, 138], [18, 100, 62, 100], [182, 100, 138, 100]])
    b += line([[x1, y1], [x2, y2]], lace, 3);
  return plain(W, W, c[0], b);
};

/** Voile (Swiss) lace: fine fabric with embroidered eyelets. */
const eyeletLace: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 160;
  const fabric = c[1] === c[0] ? mix(c[0], '#ffffff', 0.3) : c[0];
  const thread = c[2];
  const hole = mix(fabric, '#000000', 0.3);
  let b = '';
  for (const [x, y] of [[40, 40], [120, 120]] as const) {
    for (let k = 0; k < 5; k++) {
      const a = (Math.PI * 2 * k) / 5 - Math.PI / 2;
      b += `<ellipse cx="${n(x + 14 * Math.cos(a))}" cy="${n(y + 14 * Math.sin(a))}" rx="8" ry="5" transform="rotate(${n((a * 180) / Math.PI)} ${n(x + 14 * Math.cos(a))} ${n(y + 14 * Math.sin(a))})" fill="${hole}" stroke="${thread}" stroke-width="2"/>`;
    }
    b += circle(x, y, 4, thread);
  }
  for (const [x, y] of [[120, 40], [40, 120]] as const) for (let k = 0; k < 6; k++) b += circle(x + 10 * Math.cos(k), y + 10 * Math.sin(k), 2, thread);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) b += circle(i * 40 + 20, j * 40 + 20, 3, hole, `stroke="${thread}" stroke-width="1"`);
  return plain(W, W, fabric, b);
};

/** Toghu: bright embroidery on black velvet. */
const velvetEmbroidery: PrintGenerator = (cs) => {
  const c = expand(cs);
  const W = 240;
  const H = 160;
  let b = '';
  const zz = (y: number, col: string) => {
    const pts: [number, number][] = [];
    for (let x = 0; x <= W; x += 15) pts.push([x, y + ((x / 15) % 2 ? 8 : -8)]);
    return line(pts, col, 4);
  };
  b += zz(20, c[1]) + zz(32, c[2]);
  for (let x = 30; x < W; x += 60) {
    for (let k = 0; k < 8; k++) b += `<path d="${petal(24, 8)}" transform="translate(${x} 80) rotate(${k * 45})" fill="${c[1 + (k % 4)]}"/>`;
    b += circle(x, 80, 6, c[4]);
  }
  b += zz(128, c[2]) + zz(140, c[1]);
  for (let y = 0; y < H; y += 2) b += rect(0, y, W, 1, '#ffffff', 'opacity="0.025"');
  return plain(W, H, c[0], b);
};

const spiralField: PrintGenerator = (cs, seed) => {
  const c = expand(cs);
  const r = rng(seed);
  const W = 240;
  let b = '';
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x = i * 80 + (j % 2) * 40;
      const y = j * 80;
      b += circle(x, y, 34, c[1 + ((i + j) % 2)]);
      b += line(spiral(x, y, 3, 28, r.next() < 0.5 ? 1 : -1), c[0], 4);
    }
  return seamless(W, W, c[0], b);
};

export const PRINT_GENERATORS: Record<string, PrintGenerator> = {
  waxRings,
  waxLeaves,
  waxScales,
  waxCrackle,
  waxDiamonds,
  stripWeave,
  asoOkeStripe,
  asoOkeOpenwork,
  handwovenStripe,
  countryCloth,
  madrasCheck,
  tibebBorder,
  adireEleko,
  tieDye,
  pleatDye,
  stitchedResist,
  mudCloth,
  shweshweFloret,
  shweshweStripe,
  kitengeBands,
  raffiaMaze,
  ndebeleBlocks,
  wovenLozenge,
  zelligeStars,
  damask,
  brocadeOgee,
  guipureLace,
  eyeletLace,
  velvetEmbroidery,
  spiralField,
};

const P = (id: string, name: string, family: string, region: PrintDesign['region'], generator: string, defaultPalette: string, repeatMm: number, tags: string[], note: string, seed = 7): PrintDesign => ({
  id,
  name,
  family,
  region,
  generator,
  seed,
  defaultPalette,
  repeatMm,
  tags,
  note,
});

export const PRINTS: PrintDesign[] = [
  P('wax-rings', 'Wax concentric rings', 'Wax print', 'West Africa', 'waxRings', 'ankara-sunset', 300, ['ankara', 'wax', 'circles', 'bold'], 'Large concentric circles with a ring of dots, a classic wax-print layout.'),
  P('wax-leaves', 'Wax scattered leaves', 'Wax print', 'West Africa', 'waxLeaves', 'ankara-lagoon', 280, ['ankara', 'wax', 'leaf', 'organic'], 'Tossed leaves with veins and seed dots.'),
  P('wax-scales', 'Wax fan scales', 'Wax print', 'West Africa', 'waxScales', 'ankara-plum', 160, ['ankara', 'wax', 'fan', 'scallop', 'shell'], 'Overlapping fans, small repeat.'),
  P('wax-crackle', 'Wax dots with crackle', 'Wax print', 'West Africa', 'waxCrackle', 'ankara-market', 240, ['ankara', 'wax', 'dots', 'crackle'], 'Polka rings with the fine dye veins of wax-resist printing.'),
  P('wax-diamonds', 'Wax diamonds', 'Wax print', 'West Africa', 'waxDiamonds', 'ankara-sunset', 220, ['ankara', 'wax', 'geometric', 'diamond'], 'Nested diamonds and triangles.'),
  P('kitenge-bands', 'Kitenge bands', 'Kitenge print', 'East Africa', 'kitengeBands', 'kitenge-tropic', 360, ['kitenge', 'chitenge', 'bands', 'bold', 'east africa'], 'Bold horizontal bands of circles, triangles and stars.'),
  P('spiral-field', 'Spiral field', 'Wax print', 'Pan-African', 'spiralField', 'ankara-lagoon', 200, ['spiral', 'circles', 'wax'], 'Discs carved with spirals.'),
  P('strip-weave', 'Strip weave (kente style)', 'Strip weave', 'West Africa', 'stripWeave', 'kente-gold', 240, ['kente', 'strip', 'woven', 'ghana', 'chequer'], 'Narrow strips with warp stripes and weft blocks, sewn edge to edge. Original block designs; not a named or registered kente pattern.'),
  P('strip-weave-ewe', 'Strip weave (Ewe style)', 'Strip weave', 'West Africa', 'stripWeave', 'kente-ewe', 240, ['kente', 'ewe', 'strip', 'woven'], 'The same construction in Ewe colours.', 21),
  P('asooke-stripe', 'Aso-oke stripe', 'Strip weave', 'West Africa', 'asoOkeStripe', 'asooke-wedding', 80, ['aso-oke', 'stripe', 'metallic', 'gele', 'fila'], 'Fine stripes with metallic threads, as woven for gele and fila.'),
  P('asooke-openwork', 'Aso-oke openwork', 'Strip weave', 'West Africa', 'asoOkeOpenwork', 'asooke-coral', 60, ['aso-oke', 'openwork', 'eyelet', 'woven'], 'Stripes with small woven openings.'),
  P('faso-stripe', 'Handwoven stripe', 'Strip weave', 'West Africa', 'handwovenStripe', 'faso-stripes', 160, ['faso dan fani', 'stripe', 'handwoven', 'burkina'], 'Random-width stripes in handwoven cotton.'),
  P('country-cloth', 'Country cloth check', 'Strip weave', 'West Africa', 'countryCloth', 'country-cloth', 240, ['country cloth', 'sierra leone', 'liberia', 'check', 'handwoven'], 'Natural cotton strips with indigo and brown stripes and checks.'),
  P('madras-check', 'George madras check', 'Check', 'West Africa', 'madrasCheck', 'george-madras', 200, ['george', 'madras', 'check', 'plaid', 'wrapper'], 'Overlapping bands, as worn for George wrappers.'),
  P('tibeb-border', 'Tibeb border', 'Border weave', 'East Africa', 'tibebBorder', 'habesha', 400, ['habesha', 'tibeb', 'border', 'ethiopia'], 'White cotton with a woven border band. Set the repeat so the band falls at the hem.'),
  P('adire-eleko', 'Adire eleko squares', 'Resist dye', 'West Africa', 'adireEleko', 'adire-indigo', 300, ['adire', 'eleko', 'indigo', 'yoruba', 'resist', 'squares'], 'Starch-resist grid of hand-painted squares.'),
  P('adire-oniko', 'Adire oniko tie-dye', 'Resist dye', 'West Africa', 'tieDye', 'adire-indigo', 260, ['adire', 'oniko', 'tie-dye', 'circles', 'indigo'], 'Tied circles that resisted the dye.'),
  P('adire-alabere', 'Adire alabere stitch', 'Resist dye', 'West Africa', 'stitchedResist', 'adire-indigo', 160, ['adire', 'alabere', 'stitched', 'indigo'], 'Stitched-resist wave lines.'),
  P('gara-pleat', 'Gara pleat-dye', 'Resist dye', 'West Africa', 'pleatDye', 'gara-kola', 240, ['gara', 'sierra leone', 'tie-dye', 'pleat', 'kola'], 'Pleated and bound before dyeing, giving soft bands and rings.'),
  P('gara-circles', 'Gara tie-dye circles', 'Resist dye', 'West Africa', 'tieDye', 'gara-indigo', 260, ['gara', 'sierra leone', 'tie-dye', 'indigo'], 'Indigo gara with tied circles.', 13),
  P('bogolan-bands', 'Bogolan bands', 'Mud cloth', 'West Africa', 'mudCloth', 'bogolan-earth', 280, ['bogolan', 'mud cloth', 'mali', 'painted', 'earth'], 'Bands of hand-painted dots, crosses, zigzags and diamonds.'),
  P('bogolan-rust', 'Bogolan bands, rust', 'Mud cloth', 'West Africa', 'mudCloth', 'bogolan-rust', 280, ['bogolan', 'mud cloth', 'rust'], 'The same marks on a rust ground.', 3),
  P('shweshwe-floret', 'Shweshwe florets', 'Discharge print', 'Southern Africa', 'shweshweFloret', 'shweshwe-indigo', 50, ['shweshwe', 'floret', 'small', 'indigo'], 'Small, dense florets as in discharge-printed cotton.'),
  P('shweshwe-stripe', 'Shweshwe stripe', 'Discharge print', 'Southern Africa', 'shweshweStripe', 'shweshwe-brown', 50, ['shweshwe', 'stripe', 'zigzag'], 'Fine zigzags, dots and stars in rows.'),
  P('raffia-maze', 'Raffia maze (Kuba style)', 'Raffia', 'Central Africa', 'raffiaMaze', 'kuba-raffia', 200, ['kuba', 'raffia', 'maze', 'congo', 'geometric'], 'Interlocking diagonals in the spirit of Kuba raffia cloth.'),
  P('ndebele-blocks', 'Ndebele-style blocks', 'Painted geometric', 'Southern Africa', 'ndebeleBlocks', 'ndebele-bright', 220, ['ndebele', 'geometric', 'outline', 'bright'], 'Bold blocks, stepped diamonds and chevrons with black outlines.'),
  P('woven-lozenge', 'Woven lozenge', 'Woven geometric', 'Pan-African', 'wovenLozenge', 'tuareg-indigo', 120, ['lozenge', 'diamond', 'woven', 'akwete'], 'Diamond lattice of layered lines.'),
  P('zellige-stars', 'Zellige stars', 'Tile geometric', 'North Africa', 'zelligeStars', 'zellige', 160, ['zellige', 'morocco', 'star', 'geometric'], 'Eight-point stars in the manner of Moroccan tilework.'),
  P('bazin-damask', 'Bazin damask', 'Damask', 'West Africa', 'damask', 'bazin-royal', 240, ['bazin', 'damask', 'shine', 'tone on tone', 'boubou'], 'Tone-on-tone rosettes that show as sheen on polished bazin.'),
  P('brocade-ogee', 'Brocade ogee', 'Brocade', 'Pan-African', 'brocadeOgee', 'bazin-wine', 200, ['brocade', 'jacquard', 'ogee', 'metallic', 'guinea'], 'Metallic ogee lattice with a flower in each cell.'),
  P('guipure-lace', 'Cord lace flowers', 'Lace', 'Pan-African', 'guipureLace', 'wedding-white', 160, ['lace', 'guipure', 'cord', 'wedding', 'flowers'], 'Connected cord-lace flowers. The ground colour is the lining that shows through.'),
  P('eyelet-lace', 'Voile eyelet lace', 'Lace', 'Pan-African', 'eyeletLace', 'owambe-pastel', 110, ['lace', 'voile', 'swiss', 'eyelet'], 'Fine voile with embroidered eyelet flowers.'),
  P('toghu', 'Velvet embroidery (toghu style)', 'Embroidered velvet', 'Central Africa', 'velvetEmbroidery', 'toghu-velvet', 240, ['toghu', 'cameroon', 'velvet', 'embroidery'], 'Bright satin-stitch rosettes and zigzags on black velvet.'),
];

/** Draw a library print in a palette. */
export function renderPrint(p: PrintDesign, colors: string[]): Tile {
  const g = p.generator && PRINT_GENERATORS[p.generator];
  if (!g) throw new Error(`Print ${p.id} has no generator`);
  return g(colors, p.seed);
}

export { lightest };
