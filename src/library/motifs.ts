// Motifs for the Motif Stamp: embroidery and appliqué designs drawn in code,
// with transparent backgrounds. Original geometric designs in the general
// style of West, Central, East, Southern and North African ornament.

import { MotifDesign, MotifGenerator, Tile } from './types';
import { expand, svgDoc, circle, ring, rect, poly, line, starPts, petal, spiral, n } from './draw';

const S = 400;
const centred = (inner: string, w = S, h = S): Tile => ({ svg: svgDoc(w, h, inner, `${-w / 2} ${-h / 2} ${w} ${h}`), width: w, height: h });
// motifs use colours 1.. of a palette; colour 0 is the cloth ground they sit on
const ink = (cs: string[]) => expand(cs).slice(1);

const rosette: MotifGenerator = (cs, seed) => {
  const c = ink(cs);
  const petals = [8, 12, 16][seed % 3];
  let b = '';
  for (let k = 0; k < petals; k++) b += `<path d="${petal(170, 34)}" transform="rotate(${(360 * k) / petals})" fill="${c[0]}" stroke="${c[1]}" stroke-width="4"/>`;
  for (let k = 0; k < petals; k++) b += `<path d="${petal(110, 20)}" transform="rotate(${(360 * (k + 0.5)) / petals})" fill="${c[2]}"/>`;
  b += circle(0, 0, 54, c[1]) + ring(0, 0, 40, c[3], 6) + circle(0, 0, 16, c[0]);
  return centred(b);
};

const agbadaSpiral: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  // neckline opening hint at the top, embroidery hangs below it like an agbada or kaftan yoke
  for (const sx of [-1, 1]) {
    b += line(spiral(sx * 70, -40, 2.6, 60, sx, Math.PI), c[0], 9);
    b += line(spiral(sx * 70, 90, 2.2, 48, -sx, 0), c[0], 9);
    b += line([[sx * 24, -175], [sx * 150, -120], [sx * 160, 0], [sx * 150, 120], [sx * 24, 185]], c[1], 5, 'stroke-dasharray="2 14"');
    for (let k = 0; k < 3; k++) b += `<path d="${petal(40, 12)}" transform="translate(${sx * 150} ${-60 + k * 60}) rotate(${sx * 90})" fill="${c[2]}"/>`;
  }
  b += line([[0, -150], [0, 190]], c[1], 5);
  for (let k = 0; k < 7; k++) b += circle(0, -120 + k * 45, 9, c[2]);
  return centred(b);
};

const neckChevron: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  for (let k = 0; k < 5; k++) {
    const y = -150 + k * 50;
    const w = 170 - k * 26;
    b += line([[-w, y], [0, y + 70], [w, y]], c[k % 2], 12);
    b += line([[-w + 10, y + 16], [0, y + 80], [w - 10, y + 16]], c[2], 3, 'stroke-dasharray="6 8"');
  }
  b += poly(starPts(0, 140, 34, 14, 4), c[3]);
  return centred(b);
};

const doubleSpiral: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  b += line(spiral(-80, 30, 2.5, 80, -1, 0), c[0], 16);
  b += line(spiral(80, 30, 2.5, 80, 1, Math.PI), c[0], 16);
  b += line([[-160, 30], [-120, -110], [0, -150], [120, -110], [160, 30]], c[1], 14);
  b += line([[0, -150], [0, 160]], c[2], 12);
  return centred(b);
};

const lozenge: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  for (let k = 0; k < 5; k++) {
    const r = 190 - k * 38;
    b += poly([[0, -r], [r * 0.7, 0], [0, r], [-r * 0.7, 0]], c[k % 4]);
  }
  b += circle(0, 0, 14, c[0]);
  return centred(b);
};

const stepDiamond: MotifGenerator = (cs) => {
  const c = ink(cs);
  const outline = `stroke="${c[0]}" stroke-width="10" stroke-linejoin="miter"`;
  let b = '';
  for (let k = 0; k < 3; k++) {
    const s = 180 - k * 60;
    const t = s / 3;
    const pts: [number, number][] = [[-t, -s], [t, -s], [t, -2 * t], [2 * t, -2 * t], [2 * t, -t], [s, -t], [s, t], [2 * t, t], [2 * t, 2 * t], [t, 2 * t], [t, s], [-t, s], [-t, 2 * t], [-2 * t, 2 * t], [-2 * t, t], [-s, t], [-s, -t], [-2 * t, -t], [-2 * t, -2 * t], [-t, -2 * t]];
    b += poly(pts, c[1 + k], outline);
  }
  return centred(b);
};

const interlaceKnot: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  const sq = (rot: number, col: string) => `<rect x="-120" y="-120" width="240" height="240" rx="40" transform="rotate(${rot})" fill="none" stroke="${col}" stroke-width="34"/><rect x="-120" y="-120" width="240" height="240" rx="40" transform="rotate(${rot})" fill="none" stroke="${c[3]}" stroke-width="6"/>`;
  b += sq(0, c[0]) + sq(45, c[1]);
  // over-under: redraw two crossings of the first square on top
  b += `<g clip-path="url(#q)">${sq(0, c[0])}</g>`;
  b += circle(0, 0, 40, c[2]);
  const defs = '<clipPath id="q"><rect x="80" y="-170" width="90" height="120"/><rect x="-170" y="50" width="90" height="120"/></clipPath>';
  return centred(`<defs>${defs}</defs>${b}`);
};

const cowrie: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = `<ellipse cx="0" cy="0" rx="120" ry="180" fill="${c[0]}" stroke="${c[1]}" stroke-width="8"/>`;
  b += `<path d="M0,-150 C-26,-60 26,60 0,150" fill="none" stroke="${c[1]}" stroke-width="14"/>`;
  for (let k = -5; k <= 5; k++) {
    const y = k * 24;
    b += line([[-14, y], [-34, y - 4]], c[1], 6) + line([[14, y], [34, y - 4]], c[1], 6);
  }
  b += `<ellipse cx="-60" cy="-60" rx="26" ry="50" fill="#ffffff" opacity="0.25"/>`;
  return centred(b);
};

const eightStar: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = poly(starPts(0, 0, 190, 140, 8, 0), c[0]);
  b += poly(starPts(0, 0, 140, 105, 8, Math.PI / 8), c[1]);
  b += poly(starPts(0, 0, 90, 70, 8, 0), c[2]);
  b += circle(0, 0, 36, c[3]);
  return centred(b);
};

const sunDisc: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  for (let k = 0; k < 24; k++) {
    const a = (Math.PI * 2 * k) / 24;
    const a1 = a - 0.11;
    const a2 = a + 0.11;
    b += poly([[110 * Math.cos(a1), 110 * Math.sin(a1)], [195 * Math.cos(a), 195 * Math.sin(a)], [110 * Math.cos(a2), 110 * Math.sin(a2)]], c[k % 2]);
  }
  b += circle(0, 0, 112, c[2]) + ring(0, 0, 86, c[0], 10);
  for (let k = 0; k < 12; k++) b += circle(60 * Math.cos((Math.PI * k) / 6), 60 * Math.sin((Math.PI * k) / 6), 9, c[1]);
  b += circle(0, 0, 26, c[3]);
  return centred(b);
};

const palmFrond: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = `<path d="M0,190 C10,60 -10,-60 0,-190" fill="none" stroke="${c[1]}" stroke-width="10"/>`;
  for (let k = 0; k < 11; k++) {
    const y = 150 - k * 30;
    const len = 150 - Math.abs(k - 4) * 14;
    for (const s of [-1, 1]) b += `<path d="${petal(len, 16)}" transform="translate(0 ${y}) rotate(${s * (60 - k * 2)})" fill="${c[0]}"/>`;
  }
  return centred(b);
};

const seedCluster: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = circle(0, 0, 40, c[0]);
  for (let ringI = 1; ringI <= 4; ringI++) {
    const count = ringI * 8;
    for (let k = 0; k < count; k++) {
      const a = (Math.PI * 2 * k) / count + ringI * 0.2;
      b += circle(ringI * 42 * Math.cos(a), ringI * 42 * Math.sin(a), 13 - ringI * 1.5, c[ringI % 4]);
    }
  }
  return centred(b);
};

const crossCircle: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = ring(0, 0, 170, c[0], 20);
  b += rect(-30, -170, 60, 340, c[1]) + rect(-170, -30, 340, 60, c[1]);
  for (const [x, y] of [[-90, -90], [90, -90], [-90, 90], [90, 90]]) b += circle(x, y, 28, c[2]) + circle(x, y, 10, c[3]);
  b += poly([[0, -50], [50, 0], [0, 50], [-50, 0]], c[3]);
  return centred(b);
};

const calabash: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = circle(0, 0, 190, c[0]);
  for (let k = 0; k < 20; k++) {
    const a = (Math.PI * 2 * k) / 20;
    const a2 = (Math.PI * 2 * (k + 0.5)) / 20;
    b += poly([[150 * Math.cos(a), 150 * Math.sin(a)], [185 * Math.cos(a2), 185 * Math.sin(a2)], [150 * Math.cos(a + (Math.PI * 2) / 20), 150 * Math.sin(a + (Math.PI * 2) / 20)]], c[1]);
  }
  b += ring(0, 0, 140, c[1], 6) + ring(0, 0, 100, c[2], 14);
  for (let k = 0; k < 4; k++) b += `<path d="${petal(80, 26)}" transform="rotate(${k * 90 + 45})" fill="${c[3]}"/>`;
  b += circle(0, 0, 18, c[1]);
  return centred(b);
};

const chevronBand: MotifGenerator = (cs) => {
  const c = ink(cs);
  const W = 800;
  const H = 160;
  let b = rect(-W / 2, -H / 2, W, 14, c[0]) + rect(-W / 2, H / 2 - 14, W, 14, c[0]);
  for (let x = -W / 2; x < W / 2; x += 80) {
    b += poly([[x, 50], [x + 40, -40], [x + 80, 50]], c[1]);
    b += poly([[x + 20, 50], [x + 40, 6], [x + 60, 50]], c[2]);
    b += circle(x + 80, -40, 10, c[3]);
  }
  return centred(b, W, H);
};

const beadBand: MotifGenerator = (cs) => {
  const c = ink(cs);
  const W = 800;
  const H = 120;
  let b = '';
  const s = 20;
  for (let i = 0; i < W / s; i++)
    for (let j = 0; j < H / s; j++) {
      const x = -W / 2 + i * s;
      const y = -H / 2 + j * s;
      const k = Math.abs(((i % 12) - 6)) - Math.abs(j - 2.5);
      const col = k > 2 ? c[0] : k > 0 ? c[1] : k > -1.5 ? c[2] : c[3];
      b += rect(x + 1, y + 1, s - 2, s - 2, col, 'rx="5"');
    }
  return centred(b, W, H);
};

const kaftanMedallion: MotifGenerator = (cs) => {
  const c = ink(cs);
  let b = '';
  for (let k = 0; k < 24; k++) b += `<path d="M0,-60 C25,-110 15,-160 0,-190 C-15,-160 -25,-110 0,-60Z" transform="rotate(${n((360 * k) / 24)})" stroke="${c[0]}" stroke-width="5" fill="${c[0]}" fill-opacity="0.2"/>`;
  b += ring(0, 0, 55, c[0], 8) + ring(0, 0, 35, c[1], 5) + circle(0, 0, 12, c[0]);
  for (let k = 0; k < 12; k++) b += circle(45 * Math.cos((Math.PI * k) / 6), 45 * Math.sin((Math.PI * k) / 6), 4, c[0]);
  return centred(b);
};

export const MOTIF_GENERATORS: Record<string, MotifGenerator> = {
  rosette,
  agbadaSpiral,
  neckChevron,
  doubleSpiral,
  lozenge,
  stepDiamond,
  interlaceKnot,
  cowrie,
  eightStar,
  sunDisc,
  palmFrond,
  seedCluster,
  crossCircle,
  calabash,
  chevronBand,
  beadBand,
  kaftanMedallion,
};

const M = (id: string, name: string, family: string, region: MotifDesign['region'], generator: string, defaultPalette: string, widthMm: number, tags: string[], note: string, seed = 0): MotifDesign => ({
  id,
  name,
  family,
  region,
  generator,
  seed,
  defaultPalette,
  widthMm,
  tags,
  note,
});

export const MOTIFS: MotifDesign[] = [
  M('kaftan-medallion', 'Kaftan neck medallion', 'Embroidery', 'North Africa', 'kaftanMedallion', 'kaftan-jewel', 160, ['kaftan', 'neck', 'embroidery', 'medallion'], 'Petal medallion for the front neck of a kaftan or jalabiya.'),
  M('agbada-spiral', 'Agbada spiral yoke', 'Embroidery', 'West Africa', 'agbadaSpiral', 'bazin-ivory', 260, ['agbada', 'babariga', 'spiral', 'yoke', 'neck', 'embroidery'], 'Paired spirals and a centre line, sized for the front yoke of an agbada or grand boubou.'),
  M('neck-chevron', 'Senator neck chevrons', 'Embroidery', 'West Africa', 'neckChevron', 'bazin-royal', 180, ['senator', 'kaftan', 'chevron', 'neck', 'embroidery'], 'Stacked chevrons for a senator or kaftan placket.'),
  M('rosette-12', 'Rosette', 'Embroidery', 'Pan-African', 'rosette', 'bazin-wine', 140, ['rosette', 'flower', 'embroidery'], 'Twelve-petal rosette with an inner star of petals.', 1),
  M('rosette-8', 'Rosette, eight petals', 'Embroidery', 'Pan-African', 'rosette', 'owambe-pastel', 120, ['rosette', 'flower', 'appliqué'], 'Simpler rosette for appliqué.', 0),
  M('double-spiral', 'Double spiral', 'Symbol', 'West Africa', 'doubleSpiral', 'bogolan-earth', 140, ['spiral', 'horns', 'symbol'], 'Two spirals joined by an arch, a shape found in many West African stamped and carved designs.'),
  M('lozenge', 'Nested lozenge', 'Geometric', 'Pan-African', 'lozenge', 'kente-gold', 120, ['diamond', 'lozenge', 'geometric'], 'Concentric diamonds.'),
  M('step-diamond', 'Stepped diamond (Ndebele style)', 'Geometric', 'Southern Africa', 'stepDiamond', 'ndebele-bright', 140, ['ndebele', 'stepped', 'diamond', 'outline'], 'Stepped diamond with black outlines.'),
  M('interlace', 'Interlace knot', 'Geometric', 'Central Africa', 'interlaceKnot', 'kuba-raffia', 140, ['interlace', 'knot', 'kuba', 'raffia'], 'Two interlaced squares in the spirit of Kuba and Hausa knotwork.'),
  M('cowrie', 'Cowrie shell', 'Symbol', 'Pan-African', 'cowrie', 'wedding-white', 60, ['cowrie', 'shell', 'appliqué', 'beads'], 'Cowrie shell for appliqué or as a button guide.'),
  M('eight-star', 'Eight-point star', 'Geometric', 'North Africa', 'eightStar', 'zellige', 120, ['star', 'zellige', 'hausa', 'geometric'], 'Layered eight-point star.'),
  M('sun-disc', 'Sun disc', 'Symbol', 'Pan-African', 'sunDisc', 'ankara-sunset', 160, ['sun', 'rays', 'disc'], 'Ringed disc with rays.'),
  M('palm-frond', 'Palm frond', 'Nature', 'Pan-African', 'palmFrond', 'kitenge-tropic', 180, ['palm', 'leaf', 'nature'], 'Palm frond for appliqué or embroidery.'),
  M('seed-cluster', 'Seed cluster', 'Nature', 'Pan-African', 'seedCluster', 'ankara-lagoon', 120, ['seeds', 'dots', 'circle'], 'Rings of seeds around a centre.'),
  M('cross-circle', 'Four directions', 'Symbol', 'Pan-African', 'crossCircle', 'tuareg-indigo', 120, ['cross', 'circle', 'four', 'symbol'], 'Cross within a circle with four seeds.'),
  M('calabash', 'Carved calabash', 'Symbol', 'West Africa', 'calabash', 'gara-kola', 160, ['calabash', 'gourd', 'carved'], 'Circular design like a carved calabash lid.'),
  M('chevron-band', 'Chevron band', 'Border', 'Pan-African', 'chevronBand', 'kente-gold', 300, ['band', 'border', 'hem', 'chevron', 'trim'], 'Long band for hems, cuffs and plackets.'),
  M('bead-band', 'Beadwork band', 'Border', 'East Africa', 'beadBand', 'maasai-red', 300, ['beads', 'beadwork', 'maasai', 'zulu', 'band', 'border'], 'Band of bead squares in a diamond pattern.'),
];

export function renderMotif(m: MotifDesign, colors: string[]): Tile {
  const g = m.generator && MOTIF_GENERATORS[m.generator];
  if (!g) throw new Error(`Motif ${m.id} has no generator`);
  return g(colors, m.seed);
}
