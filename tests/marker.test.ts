import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject } from '../src/core/project';
import { DEFAULT_CHARTS, gradeProject } from '../src/core/grading';
import { makeMarker } from '../src/core/marker';
import { layoutOnFabric, loopArea } from '../src/core/fabricLayout';
import { pointInPolygon, bounds } from '../src/core/geometry';
import { fabricGroups } from '../src/core/quote';
import { cuttingOrderSheet, markerSheet, ticketSheets } from '../src/export/marker';
import { buildPdf } from '../src/export/pdf';
import { markerSizes, SAMPLE } from '../src/ui/app/CuttingRoom';

const tpl = (id: string) => newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === id)!, [], 'Ama');

/** No two pieces overlap: no vertex of one is well inside another. */
function overlaps(loops: { x: number; y: number }[][]): number {
  let n = 0;
  for (let i = 0; i < loops.length; i++)
    for (let j = 0; j < loops.length; j++) {
      if (i === j) continue;
      const bj = bounds(loops[j]);
      for (const p of loops[i]) {
        if (p.x < bj.minX || p.x > bj.maxX || p.y < bj.minY || p.y > bj.maxY) continue;
        // shrink-test: a point 1 mm inside both counts as an overlap
        if (pointInPolygon(p, loops[j]) && pointInPolygon({ x: p.x + 1, y: p.y + 1 }, loops[j]) && pointInPolygon({ x: p.x - 1, y: p.y - 1 }, loops[j])) n++;
      }
    }
  return n;
}

describe('marker', () => {
  for (const id of ['kaftan-classic', 'shirt-classic', 'iro-buba']) {
    it(`${id}: every piece laid inside the cloth, none overlapping, no longer than the buying estimate`, () => {
      const pattern = draftProject(tpl(id));
      const m = makeMarker([{ size: 'M', pattern, ratio: 1 }], { widthMm: 1524, fold: 'open', oneWay: false, plies: 1 });
      const est = layoutOnFabric(pattern, { widthMm: 1524, fold: 'open' });
      expect(m.lengthMm).toBeLessThanOrEqual(est.lengthMm + 10);
      expect(m.placed.length).toBeGreaterThan(2);
      for (const p of m.placed) {
        const b = bounds(p.loop);
        expect(b.minX).toBeGreaterThanOrEqual(-0.01);
        expect(b.maxX).toBeLessThanOrEqual(m.laidWidthMm + 0.01);
        expect(b.minY).toBeGreaterThanOrEqual(-0.01);
        expect(b.maxY).toBeLessThanOrEqual(m.lengthMm + 0.01);
      }
      expect(overlaps(m.placed.map((p) => p.loop))).toBe(0);
      expect(m.efficiency).toBeGreaterThan(0.4);
      expect(m.efficiency).toBeLessThanOrEqual(1);
    });
  }

  it('lays a mirrored pair as a left and a right on open cloth', () => {
    const m = makeMarker([{ size: 'M', pattern: draftProject(tpl('kaftan-classic')), ratio: 1 }], { widthMm: 1524, fold: 'open', oneWay: false, plies: 1 });
    const sleeves = m.placed.filter((p) => p.name === 'Sleeve');
    expect(sleeves.length).toBe(2);
    expect(sleeves.filter((p) => p.flipped).length).toBe(1);
  });

  it('never turns a one-way print end for end', () => {
    const m = makeMarker([{ size: 'M', pattern: draftProject(tpl('shirt-classic')), ratio: 2 }], { widthMm: 1143, fold: 'open', oneWay: true, plies: 1 });
    expect(m.placed.every((p) => !p.turned)).toBe(true);
  });

  it('lays a run of sizes, counts garments through the layers, and ties bundles', () => {
    const p = tpl('kaftan-classic');
    const sizes = gradeProject(p, { chart: DEFAULT_CHARTS[1], sizes: ['S', 'M', 'L'], base: 'M', from: 'client' });
    const m = makeMarker(
      sizes.map((s, i) => ({ size: s.size, pattern: s.garments[0].pattern, ratio: i === 1 ? 2 : 1 })),
      { widthMm: 1524, fold: 'open', oneWay: false, plies: 25, bundlePlies: 10 },
    );
    expect(m.garments).toEqual({ S: 25, M: 50, L: 25 });
    // pieces in the marker: 4 garments x (front, back, 2 sleeves)
    expect(m.placed.length).toBe(16);
    expect(overlaps(m.placed.map((x) => x.loop))).toBe(0);
    // each size's piece in bundles of at most 10 layers: 3 bundles (10, 10, 5)
    const mFront = m.bundles.filter((b) => b.size === 'M' && b.piece === 'Front');
    expect(mFront.map((b) => b.plies)).toEqual([
      [1, 10],
      [11, 20],
      [21, 25],
    ]);
    expect(mFront.reduce((s, b) => s + b.qty, 0)).toBe(50);
    // bundles in size order
    expect(m.bundles[0].size).toBe('S');
    expect(m.spreadMm).toBeCloseTo(25 * (m.lengthMm + 40), 6);
    const area = m.placed.reduce((s, x) => s + loopArea(x.loop), 0);
    expect(area / (m.lengthMm * m.laidWidthMm)).toBeCloseTo(m.efficiency, 6);
  });

  it('carries notches, dart legs, drill holes and slashes onto the marker, moved with each piece', () => {
    const shirt = draftProject(tpl('shirt-classic'));
    const m = makeMarker([{ size: 'M', pattern: shirt, ratio: 1 }], { widthMm: 1524, fold: 'open', oneWay: false, plies: 1 });
    const placedLines = m.placed.reduce((n, p) => n + p.lines.length, 0);
    expect(placedLines).toBeGreaterThan(5);
    // every mark lies on or inside its own piece's cutting line
    for (const p of m.placed)
      for (const l of p.lines)
        for (const q of l) {
          const b = bounds(p.loop);
          expect(q.x).toBeGreaterThan(b.minX - 0.5);
          expect(q.x).toBeLessThan(b.maxX + 0.5);
          expect(q.y).toBeGreaterThan(b.minY - 0.5);
          expect(q.y).toBeLessThan(b.maxY + 0.5);
        }
    // the placket slash keeps its length
    const front = shirt.pieces.find((x) => (x.marks ?? []).some((mk) => mk.kind === 'slash'))!;
    const slash = front.marks!.find((mk) => mk.kind === 'slash')!.pts;
    const len = (pts: { x: number; y: number }[]) => pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
    const onMarker = m.placed.filter((p) => p.name === front.name).flatMap((p) => p.lines).filter((l) => Math.abs(len(l) - len(slash)) < 0.01);
    expect(onMarker.length).toBeGreaterThan(0);
    // on folded cloth a half keeps only the marks on its own half, inside it
    const folded = makeMarker([{ size: 'M', pattern: draftProject(tpl('kaftan-classic')), ratio: 1 }], { widthMm: 1524, fold: 'folded', oneWay: false, plies: 1 });
    for (const p of folded.placed.filter((x) => x.onFold)) for (const l of p.lines) for (const q of l) expect(q.x).toBeGreaterThanOrEqual(bounds(p.loop).minX - 0.5);
  });

  it('never turns a half on the fold across the grain: it would no longer unfold to the piece', () => {
    const p = tpl('iro-buba');
    p.garment = { ...p.garment, wrapperLength: 500 } as typeof p.garment;
    const m = makeMarker([{ size: 'M', pattern: draftProject(p), ratio: 1 }], { widthMm: 1143, fold: 'folded', oneWay: false, plies: 1 });
    expect(m.placed.filter((x) => x.onFold && x.crossGrain)).toHaveLength(0);
  });

  it('warns about a piece too wide for the cloth', () => {
    const m = makeMarker([{ size: 'M', pattern: draftProject(tpl('agbada')), ratio: 1 }], { widthMm: 1143, fold: 'open', oneWay: false, plies: 1 });
    expect(m.warnings.join(' ')).toMatch(/wider than the cloth/);
  });

  it('takes the client pattern and graded sizes for one cloth of an ensemble', () => {
    const p = tpl('agbada-ensemble');
    const groups = fabricGroups(p);
    const trousers = groups.find((g) => /sokoto/i.test(g.garment))!;
    const sizes = markerSizes(p, trousers, { [SAMPLE]: 1, L: 1 }, DEFAULT_CHARTS[1]);
    expect(sizes.map((s) => s.size)).toEqual(['Ama', 'L']);
    for (const s of sizes) expect(s.pattern.pieces.every((pc) => trousers.pieces.includes(pc.id.split('#')[0]))).toBe(true);
  });

  it('prints the marker, the cutting order and the tickets', () => {
    const p = tpl('kaftan-classic');
    const m = makeMarker([{ size: 'M', pattern: draftProject(p), ratio: 1 }], { widthMm: 1524, fold: 'open', oneWay: false, plies: 3 });
    const meta = { projectName: 'Kaftan', forWhom: 'For Ama', cloth: 'Wax print', date: '2026-12-05' };
    const sheet = markerSheet(m, meta);
    expect(sheet.widthMm).toBeGreaterThanOrEqual(m.laidWidthMm);
    expect(sheet.heightMm).toBeGreaterThan(m.lengthMm);
    const tickets = ticketSheets(m, meta);
    expect(tickets.length).toBe(1);
    const pdf = buildPdf([sheet, cuttingOrderSheet(m, meta), ...tickets], { title: 'cut' });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  });
});
