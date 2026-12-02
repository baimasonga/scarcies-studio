// Embroidery: designs worked in thread, drawn in code in a stitched look
// (satin fills, chain stitch, couched metallic cord, running stitch and French
// knots) so a client can see what the embroiderer will make. Each one says
// which stitches it uses and where it usually goes on a garment. Colour 0 of
// the palette is the cloth it sits on; the threads use the other colours.
// Original designs in the general style of each tradition, not copies.

import { EmbroideryDesign, MotifGenerator, Tile } from './types';
import { expand, svgDoc, circle, line, spiral, starPts, n } from './draw';

const S = 400;
const centred = (inner: string, defs: string, w = S, h = S): Tile => ({ svg: svgDoc(w, h, `<defs>${defs}</defs>${inner}`, `${-w / 2} ${-h / 2} ${w} ${h}`), width: w, height: h });
const thread = (cs: string[]) => expand(cs).slice(1);
type P = [number, number];

/**
 * Stitch kit for one design. Satin fills are a hatch pattern clipped to the
 * shape (a pattern per thread colour and angle), so the fill reads as rows of
 * thread rather than flat paint.
 */
function kit() {
  const defs: string[] = [];
  const pats = new Map<string, string>();
  const satinFill = (col: string, angle: number) => {
    const k = `${col}@${angle}`;
    if (!pats.has(k)) {
      const id = `s${pats.size}`;
      pats.set(k, id);
      defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(${angle})"><rect width="5" height="5" fill="${col}"/><line x1="0" y1="0" x2="0" y2="5" stroke="#000" stroke-opacity="0.22" stroke-width="1"/><line x1="2.5" y1="0" x2="2.5" y2="5" stroke="#fff" stroke-opacity="0.18" stroke-width="1"/></pattern>`);
    }
    return `url(#${pats.get(k)})`;
  };
  return {
    defs: () => defs.join(''),
    /** satin stitch over a closed path */
    satin: (d: string, col: string, angle = 45, extra = '') => `<path d="${d}" fill="${satinFill(col, angle)}"${extra ? ' ' + extra : ''}/>`,
    satinPoly: (pts: P[], col: string, angle = 45) => `<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${satinFill(col, angle)}"/>`,
    satinCircle: (x: number, y: number, r: number, col: string, angle = 45) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${satinFill(col, angle)}"/>`,
    /** chain stitch: small loops along a line */
    chain: (pts: P[], col: string, size = 7) => {
      let out = '';
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const L = Math.hypot(x1 - x0, y1 - y0);
        const a = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
        for (let s = acc; s < L; s += size * 1.6) {
          const x = x0 + ((x1 - x0) * s) / L;
          const y = y0 + ((y1 - y0) * s) / L;
          out += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(size)}" ry="${n(size * 0.5)}" transform="rotate(${n(a)} ${n(x)} ${n(y)})" fill="none" stroke="${col}" stroke-width="2.4"/>`;
        }
        acc = Math.max(0, acc - L + Math.ceil((L - acc) / (size * 1.6)) * size * 1.6);
      }
      return out;
    },
    /** couching: a thick metallic cord held down by small cross stitches */
    couch: (pts: P[], cord: string, tack: string, w = 9) => {
      let out = line(pts, cord, w) + line(pts, '#ffffff', w * 0.25, 'stroke-opacity="0.35"');
      for (let i = 2; i < pts.length - 1; i += 3) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i + 1];
        const L = Math.hypot(x1 - x0, y1 - y0) || 1;
        const nx = (-(y1 - y0) / L) * w * 0.8;
        const ny = ((x1 - x0) / L) * w * 0.8;
        const [x, y] = pts[i];
        out += line([[x - nx, y - ny], [x + nx, y + ny]], tack, 2);
      }
      return out;
    },
    /** running stitch */
    running: (pts: P[], col: string, w = 3) => line(pts, col, w, 'stroke-dasharray="9 6" stroke-linecap="butt"'),
    /** French knot */
    knot: (x: number, y: number, col: string, r = 6) => circle(x, y, r, col) + circle(x - r * 0.3, y - r * 0.3, r * 0.35, '#ffffff', 'opacity="0.4"'),
  };
}

/** Points along a cubic Bezier. */
function bez(a: P, b: P, c: P, d: P, steps = 24): P[] {
  const out: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]);
  }
  return out;
}
const mirrorX = (pts: P[]): P[] => pts.map(([x, y]) => [-x, y]);
function petalAt(x: number, y: number, len: number, w: number, rot: number) {
  // a petal path in absolute coordinates, so it can be clipped and satin-filled
  const r = (rot * Math.PI) / 180;
  const T = ([px, py]: P): P => [x + px * Math.cos(r) - py * Math.sin(r), y + px * Math.sin(r) + py * Math.cos(r)];
  const p = (pt: P) => T(pt).map(n).join(',');
  return `M${p([0, 0])} C${p([w, -len * 0.3])} ${p([w * 0.6, -len * 0.8])} ${p([0, -len])} C${p([-w * 0.6, -len * 0.8])} ${p([-w, -len * 0.3])} ${p([0, 0])}Z`;
}

/** "Eight knives" yoke: blades fanning below the neck, in the style of the classic agbada and babban riga front. */
const eightKnives: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const j = i < 4 ? i : i - 4;
    const rot = side * (168 - j * 17);
    b += k.satin(petalAt(side * (22 + j * 4), -170 + j * 10, 130 + j * 12, 18, rot), c[j % 2 ? 1 : 0], side * 30);
  }
  b += k.couch([[0, -180], [0, 180]], c[2], c[1], 10);
  b += k.couch(bez([-160, -170], [-170, 0], [-60, 150], [0, 180]), c[2], c[1], 7);
  b += k.couch(mirrorX(bez([-160, -170], [-170, 0], [-60, 150], [0, 180])), c[2], c[1], 7);
  for (let i = 0; i < 6; i++) b += k.knot(0, -130 + i * 55, c[3], 8);
  return centred(b, k.defs());
};

/** Agbada front yoke: paired spirals and a dropped centre panel. */
const agbadaYoke: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (const sx of [-1, 1]) {
    b += k.couch(spiral(sx * 90, -60, 2.5, 70, sx, Math.PI), c[0], c[2], 9);
    b += k.couch(spiral(sx * 70, 100, 2, 50, -sx, 0), c[0], c[2], 8);
    b += k.chain(bez([sx * 20, -185], [sx * 190, -170], [sx * 190, 60], [sx * 30, 190]), c[1], 6);
    b += k.satin(petalAt(sx * 165, 20, 60, 16, sx * 100), c[3], 0);
  }
  b += k.satinPoly([[-26, -170], [26, -170], [16, 170], [0, 190], [-16, 170]], c[1], 90);
  for (let i = 0; i < 7; i++) b += k.knot(0, -140 + i * 48, c[2], 7);
  return centred(b, k.defs());
};

/** Agbada pocket panel: a square of interlace and spirals for the chest pocket. */
const pocketPanel: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = k.running([[-170, -170], [170, -170], [170, 170], [-170, 170], [-170, -170]], c[1], 4);
  b += k.couch([[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]], c[0], c[2], 8);
  b += `<rect x="-90" y="-90" width="180" height="180" rx="30" fill="none" stroke="${c[1]}" stroke-width="16"/><rect x="-90" y="-90" width="180" height="180" rx="30" transform="rotate(45)" fill="none" stroke="${c[3]}" stroke-width="16"/>`;
  for (const [x, y] of [[-110, -110], [110, -110], [110, 110], [-110, 110]] as P[]) b += k.couch(spiral(x, y, 1.6, 26, 1), c[0], c[2], 5);
  b += k.satinCircle(0, 0, 40, c[0], 0) + k.satinCircle(0, 0, 20, c[2], 90);
  return centred(b, k.defs());
};

/** Northern knot (dagi style): a looped interlace knot in satin stitch. */
const northernKnot: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (let i = 0; i < 4; i++) {
    const a = i * 90;
    b += `<g transform="rotate(${a})">${k.satin('M-30,-40 C-80,-180 80,-180 30,-40 L14,-50 C50,-150 -50,-150 -14,-50 Z', c[i % 2], 0)}</g>`;
  }
  b += `<rect x="-58" y="-58" width="116" height="116" rx="10" transform="rotate(45)" fill="none" stroke="${c[2]}" stroke-width="12"/>`;
  b += k.satinCircle(0, 0, 26, c[3], 45);
  return centred(b, k.defs());
};

/** Kaftan neck drop: a slim medallion chain hanging from the neckline. */
const kaftanDrop: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  b += k.couch(bez([-120, -190], [-110, -100], [-30, -60], [0, -40]), c[0], c[2], 7) + k.couch(mirrorX(bez([-120, -190], [-110, -100], [-30, -60], [0, -40])), c[0], c[2], 7);
  for (let i = 0; i < 3; i++) {
    const y = -10 + i * 72;
    const r = 36 - i * 7;
    for (let p = 0; p < 8; p++) b += k.satin(petalAt(0, y, r, r * 0.35, p * 45), c[p % 2 ? 1 : 3], p * 45);
    b += circle(0, y, r * 0.3, c[0]);
  }
  b += k.chain([[0, 180], [0, 196]], c[1], 5);
  return centred(b, k.defs(), 300, 400);
};

/** Senator placket: a vertical chain-stitch column with satin diamonds. */
const senatorPlacket: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = k.chain([[-40, -190], [-40, 190]], c[0], 5) + k.chain([[40, -190], [40, 190]], c[0], 5);
  for (let i = 0; i < 5; i++) {
    const y = -150 + i * 75;
    b += k.satinPoly([[0, y - 28], [26, y], [0, y + 28], [-26, y]], c[i % 2 ? 1 : 2], 0);
    b += k.knot(0, y + 38, c[3], 5);
  }
  return centred(b, k.defs(), 120, 400);
};

/** Grand boubou lattice: couched diamond lattice for a wide chest. */
const boubouLattice: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  const seg = (a: P, z: P): P[] => Array.from({ length: 21 }, (_, i) => [a[0] + ((z[0] - a[0]) * i) / 20, a[1] + ((z[1] - a[1]) * i) / 20] as P);
  for (let d = -3; d <= 3; d++) b += k.couch(seg([d * 65 - 200, -200], [d * 65 + 200, 200]), c[0], c[2], 5);
  for (let d = -3; d <= 3; d++) b += k.couch(seg([d * 65 + 200, -200], [d * 65 - 200, 200]), c[1], c[2], 5);
  b = `<g clip-path="url(#dia)">${b}</g>`;
  b += k.couch([[0, -190], [190, 0], [0, 190], [-190, 0], [0, -190]], c[0], c[2], 10);
  for (const [x, y] of [[0, -95], [95, 0], [0, 95], [-95, 0], [0, 0]] as P[]) b += k.satin(`M${x},${y - 22} L${x + 18},${y} L${x},${y + 22} L${x - 18},${y} Z`, c[3], 0);
  return centred(b, k.defs() + '<clipPath id="dia"><polygon points="0,-185 185,0 0,185 -185,0"/></clipPath>');
};

/** Back yoke sun: a couched disc with satin rays, for the back below the neck. */
const backSun: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (let i = 0; i < 16; i++) b += k.satin(petalAt(0, 0, i % 2 ? 150 : 185, 18, i * 22.5), c[i % 2 ? 1 : 0], i * 22.5);
  b += k.satinCircle(0, 0, 80, c[2], 0) + k.couch(spiral(0, 0, 3, 70, 1), c[0], c[3], 6);
  return centred(b, k.defs());
};

/** Cuff corner: a small spray for a sleeve end or cuff. */
const cuffSpray: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = k.chain(bez([0, 180], [10, 60], [-20, -40], [0, -170]), c[1], 6);
  for (let i = 0; i < 4; i++) {
    const y = 120 - i * 75;
    b += k.satin(petalAt(0, y, 90, 24, -55), c[0], 30) + k.satin(petalAt(0, y - 30, 90, 24, 55), c[i % 2 ? 2 : 0], -30);
  }
  b += k.knot(0, -175, c[3], 12);
  return centred(b, k.defs(), 260, 400);
};

/** Flower spray for a buba or blouse front, in chain stitch and satin petals. */
const flowerSpray: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  const stems: P[][] = [bez([0, 190], [0, 80], [-40, 0], [-90, -80]), bez([0, 190], [10, 60], [20, -40], [10, -150]), bez([0, 190], [10, 90], [70, 20], [110, -60])];
  for (const s of stems) b += k.chain(s, c[1], 6);
  for (const [x, y, col] of [[-90, -80, c[0]], [10, -150, c[2]], [110, -60, c[0]]] as [number, number, string][]) {
    for (let p = 0; p < 6; p++) b += k.satin(petalAt(x, y, 50, 18, p * 60), col, p * 60);
    b += k.knot(x, y, c[3], 10);
  }
  for (const [x, y, r] of [[-30, 70, -60], [40, 40, 60], [-60, -10, -40]] as [number, number, number][]) b += k.satin(petalAt(x, y, 60, 18, r), c[1], r + 90);
  return centred(b, k.defs());
};

/** Habesha-style cross: a stepped cross in satin blocks. */
const habeshaCross: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  const block = (x: number, y: number, s: number, col: string) => k.satinPoly([[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]], col, (x + y) % 2 ? 0 : 90);
  for (let i = -3; i <= 3; i++) {
    b += block(i * 40, 0, 18, c[Math.abs(i) % 3]);
    if (i) b += block(0, i * 40, 18, c[Math.abs(i) % 3]);
  }
  for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as P[]) b += block(x * 40, y * 40, 12, c[3]) + k.knot(x * 120, y * 120, c[2], 9);
  b += k.running([[-160, -160], [160, -160], [160, 160], [-160, 160], [-160, -160]], c[1], 4);
  return centred(b, k.defs());
};

/** Cowrie cluster: embroidered cowries with French-knot beading. */
const cowrieCluster: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 - 90) * (Math.PI / 180);
    const x = 110 * Math.cos(a);
    const y = 110 * Math.sin(a);
    b += `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(i * 72)})">${k.satin('M0,-48 C34,-40 34,40 0,48 C-34,40 -34,-40 0,-48 Z', c[0], 90)}${line(bez([0, -40], [-8, -10], [8, 10], [0, 40], 8), c[1], 4)}</g>`;
  }
  for (const p of starPts(0, 0, 50, 26, 5)) b += k.knot(p[0], p[1], c[2], 7);
  b += k.satinCircle(0, 0, 18, c[3], 0);
  return centred(b, k.defs());
};

/** Hem band motif: a row of arches for just above a hem. */
const hemArches: MotifGenerator = (cs) => {
  const c = thread(cs);
  const k = kit();
  let b = '';
  for (let i = -2; i <= 2; i++) {
    const x = i * 140;
    b += k.couch(bez([x - 60, 60], [x - 60, -50], [x + 60, -50], [x + 60, 60], 16), c[0], c[2], 7);
    b += k.satin(petalAt(x, 50, 70, 20, 0), c[1], 90) + k.knot(x, -40, c[3], 8);
  }
  b += k.chain([[-350, 80], [350, 80]], c[1], 6);
  return centred(b, k.defs(), 700, 200);
};

export const EMBROIDERY_GENERATORS: Record<string, MotifGenerator> = {
  eightKnives, agbadaYoke, pocketPanel, northernKnot, kaftanDrop, senatorPlacket, boubouLattice, backSun, cuffSpray, flowerSpray, habeshaCross, cowrieCluster, hemArches,
};

const E = (
  id: string, name: string, region: EmbroideryDesign['region'], generator: string, defaultPalette: string, widthMm: number,
  stitch: string, placement: EmbroideryDesign['placement'], tags: string[], note: string,
): EmbroideryDesign => ({ id, name, family: 'Embroidery', region, generator, seed: 0, defaultPalette, widthMm, stitch, placement, tags, note });

export const EMBROIDERY: EmbroideryDesign[] = [
  E('eight-knives', 'Eight knives yoke', 'West Africa', 'eightKnives', 'bazin-wine', 280, 'satin stitch blades, couched metallic cord, French knots', ['neck', 'chest'], ['agbada', 'babban riga', 'knives', 'yoke', 'neck', 'hausa', 'yoruba'], 'Blades fanning below the neck with a couched centre line, in the style of the classic agbada and babban riga front.'),
  E('agbada-yoke', 'Spiral yoke', 'West Africa', 'agbadaYoke', 'bazin-royal', 300, 'couched cord spirals, chain stitch, satin centre panel', ['neck', 'chest'], ['agbada', 'grand boubou', 'spiral', 'yoke', 'neck'], 'Paired spirals and a dropped centre panel for the front of an agbada or grand boubou.'),
  E('pocket-panel', 'Pocket panel', 'West Africa', 'pocketPanel', 'bazin-wine', 200, 'couched cord frame, satin interlace, running stitch', ['pocket'], ['agbada', 'pocket', 'interlace', 'square'], 'A square of interlace and spirals sized for the agbada chest pocket.'),
  E('northern-knot', 'Northern knot (dagi style)', 'West Africa', 'northernKnot', 'kaftan-jewel', 140, 'satin stitch loops, couched square', ['chest', 'back', 'sleeve'], ['knot', 'dagi', 'hausa', 'interlace', 'kaftan'], 'A four-loop interlace knot in satin stitch, in the spirit of northern Nigerian knot designs.'),
  E('kaftan-drop', 'Kaftan neck drop', 'North Africa', 'kaftanDrop', 'kaftan-jewel', 150, 'couched cord, satin petals, chain stitch', ['neck'], ['kaftan', 'jalabiya', 'neck', 'medallion', 'drop'], 'Cords from the neckline meeting in a chain of petal medallions.'),
  E('senator-placket', 'Senator placket column', 'West Africa', 'senatorPlacket', 'monochrome', 50, 'chain stitch columns, satin diamonds, French knots', ['neck', 'chest'], ['senator', 'placket', 'column', 'shirt', 'kaftan'], 'A narrow column for a senator or kaftan placket, from the neck down.'),
  E('boubou-lattice', 'Boubou lattice', 'West Africa', 'boubouLattice', 'bazin-royal', 260, 'couched cord lattice, satin diamonds', ['neck', 'chest', 'back'], ['grand boubou', 'lattice', 'diamond', 'senegal', 'mali'], 'A couched diamond lattice for a wide boubou or agbada front or back.'),
  E('back-sun', 'Back yoke sun', 'Pan-African', 'backSun', 'asooke-wedding', 240, 'satin stitch rays, couched spiral', ['back', 'chest'], ['sun', 'back', 'yoke', 'rays'], 'A disc of satin rays for the back below the neck.'),
  E('cuff-spray', 'Cuff spray', 'Pan-African', 'cuffSpray', 'kaftan-jewel', 70, 'chain stitch stem, satin leaves, French knot', ['sleeve', 'hem'], ['cuff', 'sleeve', 'leaves', 'small'], 'A small spray for a sleeve end, a cuff or the top of a side slit.'),
  E('flower-spray', 'Flower spray', 'Pan-African', 'flowerSpray', 'owambe-pastel', 140, 'chain stitch stems, satin petals, French knots', ['chest', 'sleeve'], ['flower', 'buba', 'blouse', 'spray', 'floral'], 'Three flowers on chain-stitch stems for a buba or blouse front.'),
  E('habesha-cross', 'Habesha-style cross', 'East Africa', 'habeshaCross', 'habesha', 140, 'satin blocks, running stitch, French knots', ['neck', 'chest', 'hem'], ['habesha', 'tibeb', 'cross', 'ethiopia', 'eritrea'], 'A stepped cross in satin blocks, in the style of habesha kemis neck embroidery.'),
  E('cowrie-cluster', 'Cowrie cluster', 'West Africa', 'cowrieCluster', 'gara-kola', 120, 'satin cowries, French-knot beading', ['chest', 'back', 'sleeve'], ['cowrie', 'shell', 'beads', 'cluster'], 'Five embroidered cowries round a star of French knots.'),
  E('hem-arches', 'Hem arches', 'Pan-African', 'hemArches', 'bazin-ivory', 400, 'couched cord arches, satin petals, chain stitch', ['hem'], ['hem', 'border', 'arches', 'band'], 'A row of arches to work just above a hem or round a wrapper.'),
];

export function renderEmbroidery(e: EmbroideryDesign, colors: string[]): Tile {
  const g = e.generator && EMBROIDERY_GENERATORS[e.generator];
  if (!g) throw new Error(`Embroidery ${e.id} has no generator`);
  return g(colors, e.seed);
}
