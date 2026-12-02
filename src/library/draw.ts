// Small SVG drawing helpers shared by the print and motif generators.

import { mix, luminance } from './palettes';
import { Tile } from './types';

/** Deterministic random numbers, so a design looks the same every time it is drawn. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo: number, hi: number) => lo + (hi - lo) * next(),
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: <T,>(xs: T[]) => xs[Math.floor(next() * xs.length)],
  };
}

/** Number formatting for SVG attributes. */
export const n = (x: number) => (Math.round(x * 10) / 10).toString();

/**
 * At least `min` colours. Short palettes are extended with tints and shades of
 * their own colours, so a two-colour user palette still fills every role.
 */
export function expand(colors: string[], min = 6): string[] {
  const c = colors.filter(Boolean);
  if (c.length === 0) c.push('#f2ead6', '#1f1b16');
  if (c.length === 1) c.push(luminance(c[0]) > 0.4 ? '#1f1b16' : '#f7f4ea');
  const base = c.slice();
  let k = 0;
  while (c.length < min) {
    const a = base[k % base.length];
    const b = base[(k + 1) % base.length];
    c.push(mix(a, b, 0.5));
    k++;
  }
  return c;
}

export function svgDoc(w: number, h: number, inner: string, viewBox = `0 0 ${w} ${h}`): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${inner}</svg>`;
}

/**
 * A seamless tile: `body` is drawn nine times (the tile and its eight
 * neighbours) and clipped to the tile, so shapes crossing an edge continue on
 * the opposite edge.
 */
export function seamless(w: number, h: number, ground: string, body: string, defs = ''): Tile {
  const copies: string[] = [];
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) copies.push(`<use href="#t" x="${dx}" y="${dy}"/>`);
  return { svg: svgDoc(w, h, `<defs>${defs}<g id="t">${body}</g></defs><rect width="${w}" height="${h}" fill="${ground}"/>${copies.join('')}`), width: w, height: h };
}

/** A tile whose shapes already stay inside it (stripes, grids). */
export function plain(w: number, h: number, ground: string, body: string, defs = ''): Tile {
  return { svg: svgDoc(w, h, `${defs ? `<defs>${defs}</defs>` : ''}<rect width="${w}" height="${h}" fill="${ground}"/>${body}`), width: w, height: h };
}

export const circle = (x: number, y: number, r: number, fill: string, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
export const ring = (x: number, y: number, r: number, stroke: string, sw: number, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${stroke}" stroke-width="${n(sw)}"${extra ? ' ' + extra : ''}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
export const poly = (pts: [number, number][], fill: string, extra = '') => `<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
export const line = (pts: [number, number][], stroke: string, sw: number, extra = '') =>
  `<polyline points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${n(sw)}"${extra.includes('stroke-linecap') ? '' : ' stroke-linecap="round"'} stroke-linejoin="round"${extra ? ' ' + extra : ''}/>`;

/** Points of a regular star or polygon around (x, y). */
export function starPts(x: number, y: number, rOuter: number, rInner: number, points: number, rot = -Math.PI / 2): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? rInner : rOuter;
    const a = rot + (Math.PI * i) / points;
    out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return out;
}

/** Leaf / petal path from (0,0) to (0,-len), width w, for use inside a transform. */
export const petal = (len: number, w: number) => `M0,0 C${n(w)},${n(-len * 0.3)} ${n(w * 0.6)},${n(-len * 0.8)} 0,${n(-len)} C${n(-w * 0.6)},${n(-len * 0.8)} ${n(-w)},${n(-len * 0.3)} 0,0Z`;

/** Archimedean spiral as a polyline. */
export function spiral(x: number, y: number, turns: number, rMax: number, dir = 1, start = 0): [number, number][] {
  const pts: [number, number][] = [];
  const steps = Math.ceil(turns * 36);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + dir * t * turns * 2 * Math.PI;
    const r = rMax * t;
    pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return pts;
}
