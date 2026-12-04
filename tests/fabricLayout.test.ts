import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';
import { layoutOnFabric, bestLayout, buyAmount, isSymmetric, nominalWidth, laidWidth, CELL_MM, SELVEDGE_MM, YARD_MM } from '../src/core/fabricLayout';
import { Pattern, PatternPiece, cuttingLoop } from '../src/core/pattern';
import { printablePieces } from '../src/core/kaftan';
import { bounds, pointInPolygon, v, Vec2 } from '../src/core/geometry';

const project = (id: string) => newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === id)!, BUNDLED_ASSETS);
const rectPiece = (id: string, w: number, h: number, cut = 1, mirror: PatternPiece['mirror'] = 'single'): PatternPiece => ({
  id,
  name: id,
  edges: [
    { id: 'a', kind: 'seam', points: [v(0, 0), v(w, 0)], allowance: 0 },
    { id: 'b', kind: 'seam', points: [v(w, 0), v(w, h)], allowance: 0 },
    { id: 'c', kind: 'seam', points: [v(w, h), v(0, h)], allowance: 0 },
    { id: 'd', kind: 'seam', points: [v(0, h), v(0, 0)], allowance: 0 },
  ],
  grainline: [v(w / 2, 20), v(w / 2, h - 20)],
  notches: [],
  cutQuantity: cut,
  mirror,
  labelAt: v(w / 2, h / 2),
});
const pat = (pieces: PatternPiece[]): Pattern => ({ pieces, seams: [], dimensions: {}, draftVersion: 1 }) as unknown as Pattern;

/** no two laid pieces overlap (tested on a grid inside each one) */
function overlaps(loops: Vec2[][]): boolean {
  for (let i = 0; i < loops.length; i++) {
    const b = bounds(loops[i]);
    for (let x = b.minX + 7; x < b.maxX; x += 23)
      for (let y = b.minY + 7; y < b.maxY; y += 23) {
        const p = v(x, y);
        if (!pointInPolygon(p, loops[i])) continue;
        for (let j = 0; j < loops.length; j++) if (j !== i && pointInPolygon(p, loops[j])) return true;
      }
  }
  return false;
}

describe('fabric layout', () => {
  it('lays rectangles side by side when they fit the width', () => {
    const p = pat([rectPiece('a', 500, 1000), rectPiece('b', 500, 1000)]);
    const open = layoutOnFabric(p, { widthMm: 1030 + 2 * SELVEDGE_MM, fold: 'open' });
    expect(open.lengthMm).toBe(1000);
    const narrow = layoutOnFabric(p, { widthMm: 990 + 2 * SELVEDGE_MM, fold: 'open' });
    expect(narrow.lengthMm).toBe(2000);
  });

  it('folded: a mirrored pair is laid once, a symmetric piece goes on the fold at half width', () => {
    const pair = pat([rectPiece('s', 400, 600, 2, 'mirror-pair')]);
    expect(layoutOnFabric(pair, { widthMm: 900, fold: 'folded' }).placed).toHaveLength(1);
    expect(layoutOnFabric(pair, { widthMm: 900, fold: 'open' }).placed).toHaveLength(2);
    const front = pat([rectPiece('front', 800, 1200)]);
    const f = layoutOnFabric(front, { widthMm: 900, fold: 'folded' });
    expect(f.placed[0].onFold).toBe(true);
    expect(bounds(f.placed[0].loop).maxX).toBeCloseTo(400, 0);
    expect(f.laidWidthMm).toBe((900 - 2 * SELVEDGE_MM) / 2);
    expect(f.lengthMm).toBe(1200);
  });

  it('a piece too wide for the cloth is turned across the grain, or joined from widths, with a warning', () => {
    const wide = pat([rectPiece('wrapper', 1800, 1000)]);
    const across = layoutOnFabric(wide, { widthMm: 1150, fold: 'open' });
    expect(across.placed[0].crossGrain).toBe(true);
    expect(across.lengthMm).toBe(1800);
    expect(across.warnings[0]).toMatch(/across the grain/);
    const huge = pat([rectPiece('agbada', 1800, 1400)]);
    const joined = layoutOnFabric(huge, { widthMm: 1150, fold: 'open' });
    expect(joined.placed).toHaveLength(2);
    expect(joined.placed.every((x) => x.join)).toBe(true);
    expect(joined.lengthMm).toBe(2800);
    expect(joined.warnings[0]).toMatch(/2 widths joined/);
  });

  it('every bundled garment lays out inside the cloth with no pieces overlapping', () => {
    for (const t of BUNDLED_TEMPLATES) {
      const pattern = draftProject(project(t.id));
      if (!pattern.pieces.length) continue;
      for (const widthMm of [1150, 1500])
        for (const fold of ['open', 'folded'] as const) {
          const l = layoutOnFabric(pattern, { widthMm, fold });
          const laid = laidWidth({ widthMm, fold });
          for (const p of l.placed) {
            const b = bounds(p.loop);
            expect(b.minX).toBeGreaterThanOrEqual(-0.01);
            expect(b.minY).toBeGreaterThanOrEqual(-0.01);
            if (!p.join) expect(b.maxX).toBeLessThanOrEqual(laid + 0.01);
            expect(b.maxY).toBeLessThanOrEqual(l.lengthMm + 0.01);
          }
          expect(overlaps(l.placed.filter((x) => !x.join).map((x) => x.loop))).toBe(false);
          expect(l.efficiency).toBeGreaterThan(0.3);
          expect(l.efficiency).toBeLessThanOrEqual(1);
        }
    }
  });

  it('the kaftan takes a believable length, and less on wider cloth', () => {
    const pattern = draftProject(project('kaftan-classic'));
    const narrow = buyAmount(bestLayout(pattern, 1150).best.lengthMm);
    const wide = buyAmount(bestLayout(pattern, 1500).best.lengthMm);
    // a long men's kaftan in 45" wax print is usually bought as 3.5 to 4.5 yards
    expect(narrow.yards).toBeGreaterThanOrEqual(3);
    expect(narrow.yards).toBeLessThanOrEqual(5);
    expect(wide.yards).toBeLessThan(narrow.yards);
    // never less cloth than the pieces' own area
    const area = printablePieces(pattern).reduce((s, p) => {
      const b = bounds(cuttingLoop(p));
      return s + 0.5 * (b.maxX - b.minX) * (b.maxY - b.minY) * p.cutQuantity;
    }, 0);
    expect(bestLayout(pattern, 1150).best.lengthMm * 1150).toBeGreaterThan(area);
  });

  it('a one-way print never turns a piece upside down', () => {
    const pattern = draftProject(project('kaftan-classic'));
    const l = bestLayout(pattern, 1150, true).best;
    expect(l.placed.some((p) => p.turned)).toBe(false);
  });

  it('knows a whole front from a shaped piece', () => {
    expect(isSymmetric(cuttingLoop(rectPiece('a', 400, 600)))).toBe(true);
    const sleeve = printablePieces(draftProject(project('kaftan-classic'))).find((p) => p.id === 'front')!;
    expect(isSymmetric(cuttingLoop(sleeve))).toBe(true);
  });

  it('rounds the length to buy up to 10 cm and a quarter yard, with shrinkage and ends', () => {
    const b = buyAmount(2000, { shrinkPct: 3, extraMm: 100 });
    expect(b.needMm).toBeCloseTo(2160, 6);
    expect(b.metres).toBe(2.2);
    expect(b.yards).toBe(2.5);
    expect(buyAmount(YARD_MM * 2 - 100, { shrinkPct: 0, extraMm: 100 }).yards).toBe(2);
    expect(CELL_MM).toBe(10);
    // a bolt measured at 112 cm is sold as 45"
    expect(nominalWidth(1120)).toBe(1143);
    expect(nominalWidth(1300)).toBe(1300);
  });
});
