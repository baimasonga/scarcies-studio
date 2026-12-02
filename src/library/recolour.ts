// Colourways for images the library did not draw (fabric photos, imported
// motifs, the older bundled artwork): a gradient map. Each pixel's lightness
// picks a colour along the palette ordered dark to light, so the pattern and
// its shading stay and the colours change. Also: palette extraction from a
// photo (k-means), for "make a palette from this fabric".

import { hexToRgb, luminance, rgbToHex } from './palettes';

/** Palette colours ordered dark to light, as RGB. */
export function gradientStops(colors: string[]): [number, number, number][] {
  return [...colors].sort((a, b) => luminance(a) - luminance(b)).map(hexToRgb);
}

/** Recolour RGBA pixels in place. Alpha is kept. */
export function gradientMap(data: Uint8ClampedArray, colors: string[]): void {
  const stops = gradientStops(colors);
  if (stops.length === 0) return;
  // lookup table: 256 lightness levels
  const lut = new Uint8ClampedArray(256 * 3);
  for (let l = 0; l < 256; l++) {
    const t = (l / 255) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    const f = stops.length === 1 ? 0 : t - Math.max(i, 0);
    const a = stops[Math.max(i, 0)];
    const b = stops[Math.min(stops.length - 1, Math.max(i, 0) + 1)];
    for (let k = 0; k < 3; k++) lut[l * 3 + k] = a[k] + (b[k] - a[k]) * f;
  }
  for (let p = 0; p < data.length; p += 4) {
    const l = Math.round(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]);
    data[p] = lut[l * 3];
    data[p + 1] = lut[l * 3 + 1];
    data[p + 2] = lut[l * 3 + 2];
  }
}

/**
 * The main colours of an image: k-means on a sample of opaque pixels.
 * Returned largest cluster first, so the first colour is the ground.
 */
export function extractPalette(data: Uint8ClampedArray, k = 5, maxSamples = 6000): string[] {
  const px: number[][] = [];
  const total = data.length / 4;
  const step = Math.max(1, Math.floor(total / maxSamples));
  for (let i = 0; i < total; i += step) {
    if (data[i * 4 + 3] < 128) continue;
    px.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  }
  if (px.length === 0) return [];
  // deterministic start: spread over lightness
  const byL = [...px].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  let centres = Array.from({ length: Math.min(k, px.length) }, (_, i) => [...byL[Math.floor(((i + 0.5) / k) * byL.length)]]);
  let counts: number[] = [];
  for (let iter = 0; iter < 12; iter++) {
    const sums = centres.map(() => [0, 0, 0]);
    counts = centres.map(() => 0);
    for (const p of px) {
      let best = 0;
      let bd = Infinity;
      centres.forEach((c, j) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) (bd = d), (best = j);
      });
      sums[best][0] += p[0];
      sums[best][1] += p[1];
      sums[best][2] += p[2];
      counts[best]++;
    }
    centres = centres.map((c, j) => (counts[j] ? sums[j].map((s) => s / counts[j]) : c));
  }
  const out = centres.map((c, j) => ({ hex: rgbToHex(c), n: counts[j] })).filter((x) => x.n > 0);
  out.sort((a, b) => b.n - a.n);
  // drop near-duplicates
  const res: string[] = [];
  for (const o of out) {
    const [r, g, b] = hexToRgb(o.hex);
    if (res.every((h) => {
      const [r2, g2, b2] = hexToRgb(h);
      return Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2) > 30;
    })) res.push(o.hex);
  }
  return res;
}
