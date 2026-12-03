// Trims: braids, cords, lace edgings, fringes, beading and embroidered bands
// sewn along an edge (a neckline, hem, cuff or opening). Each is drawn in code
// as a strip that repeats along its length: y = 0 is the garment edge and y
// grows into the garment, so lace scallops and fringe tips sit on the edge.
// Colour 0 is the ribbon or thread colour of the trim itself, the rest are
// used in order. Original designs in the general style of each tradition.

import { Tile, TrimDesign, TrimGenerator } from './types';
import { expand, svgDoc, circle, ring, rect, poly, line, starPts, petal, n } from './draw';

/** Strip height in px; the tile is scaled to the trim width on the garment. */
const H = 80;
const strip = (w: number, inner: string, defs = ''): Tile => ({ svg: svgDoc(w, H, `${defs ? `<defs>${defs}</defs>` : ''}${inner}`), width: w, height: H });
const c6 = (cs: string[]) => expand(cs, 6);

/** Chevron braid on a ribbon, with gold edges (the classic kaftan neck braid). */
const chevronBraid: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 80;
  let b = rect(0, 0, W, H, c[0]) + rect(0, 6, W, 7, c[1]) + rect(0, H - 13, W, 7, c[1]);
  b += line([[-20, 40], [0, 20], [20, 40], [40, 60], [60, 40], [80, 20], [100, 40]], c[1], 7);
  b += circle(40, 40, 6, c[2]) + circle(0, 40, 6, c[2]) + circle(80, 40, 6, c[2]);
  return strip(W, b);
};

/** Two soutache cords looped round each other. */
const soutache: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 120;
  const wave = (ph: number) => {
    const pts: [number, number][] = [];
    for (let x = 0; x <= W; x += 3) pts.push([x, 40 + 24 * Math.sin((2 * Math.PI * x) / W + ph)]);
    return pts;
  };
  const b = line(wave(0), c[0], 11) + line(wave(0), c[2], 3) + line(wave(Math.PI), c[1], 11) + line(wave(Math.PI), c[3], 3);
  return strip(W, b);
};

/** Russia (scroll) braid: a flat cord turned into open loops. */
const scrollBraid: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 90;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = t * 2 * Math.PI;
    pts.push([t * W + 22 * Math.sin(a), 40 - 26 * Math.cos(a)]);
  }
  let b = line([[0, 66], [W, 66]], c[1], 6);
  b += line(pts, c[1], 9) + line(pts.map(([x, y]) => [x - W, y]), c[1], 9) + line(pts.map(([x, y]) => [x + W, y]), c[1], 9);
  return strip(W, b);
};

/** Ric-rac: a zig-zag woven tape. */
const ricRac: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 60;
  const pts: [number, number][] = [];
  for (let x = -W; x <= 2 * W; x += 2) pts.push([x, 40 + 26 * Math.sin((2 * Math.PI * x) / W)]);
  return strip(W, line(pts, c[1], 22) + line(pts, c[0], 14));
};

/** Piping: a covered cord set into the edge seam. */
const piping: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 40;
  const defs = `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="0.35" stop-color="#ffffff" stop-opacity="0.6"/><stop offset="0.5" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[3]}"/></linearGradient>`;
  let b = rect(0, 0, W, H, 'url(#g)');
  for (let x = 0; x < W; x += 10) b += line([[x, 8], [x + 10, H - 8]], c[3], 1.5, 'opacity="0.35"');
  return strip(W, b, defs);
};

/** Guipure-style lace edge: scallops on the edge, open rings and a corded heading. */
const scallopLace: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 80;
  let b = `<path d="M0,${H} L0,30 Q20,-6 40,30 Q60,-6 80,30 L80,${H} Z" fill="${c[0]}" opacity="0.92"/>`;
  b += ring(40, 34, 11, c[3], 3) + circle(40, 34, 6, c[3]) + ring(0, 52, 8, c[3], 3) + ring(80, 52, 8, c[3], 3);
  b += circle(20, 58, 5, c[3]) + circle(60, 58, 5, c[3]);
  b += line([[0, 72], [W, 72]], c[2], 4);
  for (let x = 4; x < W; x += 8) b += circle(x, 15 + Math.abs(x - 40) * 0.5 - (x > 20 && x < 60 ? 6 : 0), 2.4, c[0]);
  return strip(W, b);
};

/** Picot edge: a fine tape with small thread loops on the edge. */
const picotLace: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 40;
  let b = rect(0, 30, W, H - 30, c[0]);
  for (const x of [10, 30]) b += ring(x, 18, 10, c[0], 6);
  for (let x = 0; x < W; x += 10) b += ring(x + 5, 50, 4, c[3], 2.5);
  b += line([[0, 68], [W, 68]], c[3], 3, 'stroke-dasharray="5 4"');
  return strip(W, b);
};

/** Tassel fringe: a woven heading with tassels whose tips reach the edge. */
const tasselFringe: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 60;
  let b = rect(0, 58, W, 22, c[0]) + rect(0, 62, W, 3, c[1]) + rect(0, 73, W, 3, c[1]);
  for (const x of [15, 45]) {
    for (let k = -3; k <= 3; k++) b += line([[x + k * 1.6, 58], [x + k * 3, 4]], c[2], 2.4);
    b += rect(x - 6, 30, 12, 7, c[1]) + circle(x, 58, 5, c[1]);
  }
  return strip(W, b);
};

/** Bead fringe: strands of seed beads ending in a drop bead. */
const beadFringe: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 48;
  let b = rect(0, 62, W, 18, c[0]);
  for (let s = 0; s < 4; s++) {
    const x = 6 + s * 12;
    const len = s % 2 ? 44 : 54;
    for (let y = 60; y > 60 - len; y -= 6) b += circle(x, y, 2.6, c[1 + ((y / 6) % 2 ? 1 : 0)]);
    b += `<ellipse cx="${x}" cy="${n(60 - len - 3)}" rx="4" ry="6" fill="${c[3]}"/>`;
  }
  return strip(W, b);
};

/** Cowrie band: cowrie shells stitched on a ribbon between bead rows. */
const cowrieBand: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 60;
  let b = rect(0, 0, W, H, c[0]);
  for (let x = 3; x < W; x += 6) b += circle(x, 8, 2.6, c[2]) + circle(x, H - 8, 2.6, c[2]);
  b += `<ellipse cx="30" cy="40" rx="14" ry="22" fill="${c[1]}" stroke="${c[3]}" stroke-width="2"/>`;
  b += `<path d="M30,22 C26,34 34,46 30,58" fill="none" stroke="${c[3]}" stroke-width="3"/>`;
  for (let k = -3; k <= 3; k++) b += line([[27, 40 + k * 5], [22, 39 + k * 5]], c[3], 1.6) + line([[33, 40 + k * 5], [38, 39 + k * 5]], c[3], 1.6);
  return strip(W, b);
};

/** Sequin band: overlapping sequins on a narrow tape. */
const sequinBand: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 48;
  let b = rect(0, 10, W, 60, c[0]);
  for (let row = 0; row < 2; row++)
    for (let x = -12 + row * 12; x <= W + 12; x += 24) {
      const y = 26 + row * 28;
      b += circle(x, y, 13, c[1], `stroke="${c[3]}" stroke-width="1.5"`) + circle(x - 4, y - 4, 4, '#ffffff', 'opacity="0.55"') + circle(x, y, 2, c[3]);
    }
  return strip(W, b);
};

/** Woven ribbon in strip-weave blocks (kente style). */
const wovenBlocks: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 96;
  let b = rect(0, 0, W, H, c[0]);
  for (let k = 0; k < 4; k++) {
    const x = k * 24;
    if (k % 2) for (let y = 12; y < H - 12; y += 8) b += rect(x, y, 24, 4, c[1 + (k % 3)]);
    else {
      b += rect(x + 4, 14, 16, H - 28, c[1]);
      b += poly([[x + 12, 20], [x + 18, 40], [x + 12, 60], [x + 6, 40]], c[3]);
    }
  }
  b += rect(0, 4, W, 4, c[2]) + rect(0, H - 8, W, 4, c[2]);
  return strip(W, b);
};

/** Printed tape with mud-cloth marks. */
const mudTape: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 64;
  let b = rect(0, 0, W, H, c[0]) + line([[0, 10], [W, 10]], c[1], 3) + line([[0, 70], [W, 70]], c[1], 3);
  b += line([[6, 22], [26, 40], [6, 58]], c[1], 4) + line([[38, 22], [58, 40], [38, 58]], c[1], 4);
  for (const y of [24, 40, 56]) b += circle(32, y, 3, c[1]);
  return strip(W, b);
};

/** Embroidered vine band: satin-stitch leaves on a running stem. */
const vineBand: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 100;
  const stem: [number, number][] = [];
  for (let x = 0; x <= W; x += 4) stem.push([x, 40 + 10 * Math.sin((2 * Math.PI * x) / W)]);
  let b = rect(0, 0, W, H, c[0]) + line(stem, c[1], 4);
  const leaf = (x: number, y: number, rot: number, col: string) => `<path d="${petal(26, 9)}" transform="translate(${n(x)} ${n(y)}) rotate(${rot})" fill="${col}" stroke="${c[3]}" stroke-width="1"/>`;
  b += leaf(25, 50, 140, c[2]) + leaf(25, 50, 220, c[1]) + leaf(75, 30, -40, c[2]) + leaf(75, 30, 40, c[1]);
  b += circle(50, 40, 5, c[3]) + circle(0, 40, 5, c[3]) + circle(100, 40, 5, c[3]);
  b += line([[0, 6], [W, 6]], c[1], 2, 'stroke-dasharray="5 4"') + line([[0, 74], [W, 74]], c[1], 2, 'stroke-dasharray="5 4"');
  return strip(W, b);
};

/** Embroidered knot band: interlaced loops couched in metallic thread. */
const knotBand: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 80;
  let b = rect(0, 0, W, H, c[0]);
  const loop = (x: number, col: string) => `<rect x="${x - 22}" y="18" width="44" height="44" rx="12" transform="rotate(45 ${x} 40)" fill="none" stroke="${col}" stroke-width="6"/>`;
  b += loop(0, c[1]) + loop(40, c[2]) + loop(80, c[1]);
  b += line([[0, 40], [W, 40]], c[1], 3);
  b += poly(starPts(40, 40, 8, 3.5, 4), c[3]) + poly(starPts(0, 40, 8, 3.5, 4), c[3]) + poly(starPts(80, 40, 8, 3.5, 4), c[3]);
  return strip(W, b);
};

/** Chain-stitch scroll band: two scrolling lines in chain stitch. */
const chainScroll: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 120;
  let b = rect(0, 0, W, H, c[0]);
  const chain = (pts: [number, number][], col: string) => {
    let out = '';
    for (let i = 0; i < pts.length - 1; i += 2) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[Math.min(i + 2, pts.length - 1)];
      const a = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
      out += `<ellipse cx="${n((x0 + x1) / 2)}" cy="${n((y0 + y1) / 2)}" rx="4.4" ry="2.4" transform="rotate(${n(a)} ${n((x0 + x1) / 2)} ${n((y0 + y1) / 2)})" fill="none" stroke="${col}" stroke-width="1.8"/>`;
    }
    return out;
  };
  const s1: [number, number][] = [];
  const s2: [number, number][] = [];
  for (let x = -4; x <= W + 4; x += 3) {
    s1.push([x, 40 + 18 * Math.sin((2 * Math.PI * x) / W)]);
    s2.push([x, 40 - 18 * Math.sin((2 * Math.PI * x) / W)]);
  }
  b += chain(s1, c[1]) + chain(s2, c[2]);
  b += circle(30, 40, 5, c[3]) + circle(90, 40, 5, c[3]);
  return strip(W, b);
};

/** Tibeb-style woven border: bands of small diamonds and crosses. */
const tibebBorder: TrimGenerator = (cs) => {
  const c = c6(cs);
  const W = 48;
  let b = rect(0, 0, W, H, c[0]) + rect(0, 8, W, 6, c[1]) + rect(0, H - 14, W, 6, c[1]);
  b += poly([[12, 22], [22, 40], [12, 58], [2, 40]], c[2]) + poly([[36, 22], [46, 40], [36, 58], [26, 40]], c[3]);
  b += rect(10, 38, 4, 4, c[0]) + rect(34, 38, 4, 4, c[0]);
  b += rect(0, 64, W, 3, c[4]);
  return strip(W, b);
};

export const TRIM_GENERATORS: Record<string, TrimGenerator> = {
  chevronBraid, soutache, scrollBraid, ricRac, piping, scallopLace, picotLace, tasselFringe, beadFringe, cowrieBand, sequinBand, wovenBlocks, mudTape, vineBand, knotBand, chainScroll, tibebBorder,
};

const T = (id: string, name: string, family: string, region: TrimDesign['region'], generator: string, defaultPalette: string, widthMm: number, tags: string[], note: string): TrimDesign => ({
  id, name, family, region, generator, seed: 0, defaultPalette, widthMm, tags, note,
});

export const TRIMS: TrimDesign[] = [
  T('chevron-braid', 'Chevron braid', 'Braid', 'Pan-African', 'chevronBraid', 'bazin-wine', 25, ['braid', 'gold', 'neck', 'kaftan', 'chevron'], 'Flat braid with gold edges, the usual finish for a kaftan or buba neckline.'),
  T('soutache', 'Soutache cords', 'Braid', 'North Africa', 'soutache', 'kaftan-jewel', 15, ['soutache', 'cord', 'kaftan', 'morocco', 'neck', 'placket'], 'Two narrow cords twisted round each other, as on embroidered kaftans and jalabiyas.'),
  T('scroll-braid', 'Scroll braid', 'Braid', 'West Africa', 'scrollBraid', 'bazin-ivory', 18, ['braid', 'scroll', 'loops', 'agbada', 'opening'], 'A flat cord turned into open loops; works on agbada arm openings and hems.'),
  T('ric-rac', 'Ric-rac', 'Braid', 'Pan-African', 'ricRac', 'ankara-market', 12, ['ric-rac', 'zigzag', 'children', 'hem', 'playful'], 'Zig-zag tape for hems and pockets.'),
  T('piping', 'Piping', 'Cord', 'Pan-African', 'piping', 'bazin-royal', 5, ['piping', 'cord', 'contrast', 'collar', 'cuff', 'seam'], 'A covered cord set into an edge. Sewn into the seam, so it adds a contrast line without width.'),
  T('scallop-lace', 'Scalloped lace edge', 'Lace', 'Pan-African', 'scallopLace', 'wedding-white', 40, ['lace', 'guipure', 'scallop', 'hem', 'sleeve', 'bridal'], 'Corded lace with scallops on the edge, for blouse sleeves, iro hems and bridal wear.'),
  T('picot-lace', 'Picot edging', 'Lace', 'Pan-African', 'picotLace', 'owambe-pastel', 12, ['lace', 'picot', 'fine', 'blouse', 'neck'], 'Fine tape with small thread loops on the edge.'),
  T('tassel-fringe', 'Tassel fringe', 'Fringe', 'Central Africa', 'tasselFringe', 'toghu-velvet', 45, ['fringe', 'tassel', 'hem', 'toghu'], 'Woven heading with tassels; the tips sit on the edge.'),
  T('bead-fringe', 'Bead fringe', 'Beading', 'Southern Africa', 'beadFringe', 'zulu-beads', 35, ['beads', 'fringe', 'zulu', 'hem', 'neck'], 'Strands of seed beads ending in drop beads.'),
  T('cowrie-band', 'Cowrie band', 'Beading', 'West Africa', 'cowrieBand', 'gara-kola', 30, ['cowrie', 'shell', 'beads', 'band', 'hem'], 'Cowrie shells stitched between rows of beads on a ribbon.'),
  T('sequin-band', 'Sequin band', 'Beading', 'Pan-African', 'sequinBand', 'asooke-wedding', 20, ['sequins', 'sparkle', 'party', 'owambe', 'neck'], 'Overlapping sequins on a tape, for party wear.'),
  T('woven-blocks', 'Strip-woven ribbon', 'Woven band', 'West Africa', 'wovenBlocks', 'kente-gold', 35, ['kente', 'woven', 'ribbon', 'stole', 'hem', 'cuff'], 'A narrow strip in kente-style blocks, for hems, cuffs and plackets.'),
  T('mud-tape', 'Mud-cloth tape', 'Printed tape', 'West Africa', 'mudTape', 'bogolan-earth', 30, ['bogolan', 'mud cloth', 'tape', 'hem'], 'Printed tape with bogolan-style marks.'),
  T('vine-band', 'Embroidered vine band', 'Embroidered band', 'Pan-African', 'vineBand', 'kaftan-jewel', 30, ['embroidery', 'vine', 'leaves', 'neck', 'cuff', 'hem'], 'Satin-stitch leaves on a running stem, worked as a band round a neckline or cuff.'),
  T('knot-band', 'Embroidered knot band', 'Embroidered band', 'West Africa', 'knotBand', 'bazin-royal', 35, ['embroidery', 'knot', 'interlace', 'agbada', 'senator', 'neck'], 'Interlaced loops couched in metallic thread, an agbada and senator neck border.'),
  T('chain-scroll', 'Chain-stitch scroll band', 'Embroidered band', 'West Africa', 'chainScroll', 'bazin-ivory', 30, ['embroidery', 'chain stitch', 'scroll', 'boubou', 'neck', 'hem'], 'Two scrolling lines in chain stitch, a grand boubou border.'),
  T('tibeb-border', 'Tibeb-style border', 'Woven band', 'East Africa', 'tibebBorder', 'habesha', 40, ['tibeb', 'habesha', 'ethiopia', 'border', 'hem', 'neck'], 'Woven border of diamonds and stripes in the style of habesha kemis hems.'),
];

export function renderTrim(t: TrimDesign, colors: string[]): Tile {
  const g = t.generator && TRIM_GENERATORS[t.generator];
  if (!g) throw new Error(`Trim ${t.id} has no generator`);
  return g(colors, t.seed);
}
