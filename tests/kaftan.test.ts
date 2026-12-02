import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN, printablePieces } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose, sewingLoop, cuttingLoop } from '../src/core/pattern';
import { bounds, signedArea } from '../src/core/geometry';

const pieceHeight = (pat: ReturnType<typeof draftKaftan>, id: string) => {
  const b = bounds(sewingLoop(pat.pieces.find((p) => p.id === id)!));
  return b.maxY - b.minY;
};

describe('kaftan draft', () => {
  it('has front, back and two sleeves with all seams paired and matching', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    expect(pat.pieces.map((p) => p.id)).toEqual(['front', 'back', 'sleeve#R', 'sleeve#L']);
    const d = diagnose(pat);
    expect(d.unpaired).toEqual([]);
    expect(d.problems).toEqual([]);
    expect(d.seams.length).toBe(10);
  });

  it('increasing garment length by 50 mm adds exactly 50 mm to front and back', () => {
    const a = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    const b = draftKaftan(DEFAULT_MEASUREMENTS, { ...DEFAULT_KAFTAN, length: DEFAULT_KAFTAN.length + 50 });
    expect(pieceHeight(b, 'front') - pieceHeight(a, 'front')).toBeCloseTo(50, 6);
    expect(pieceHeight(b, 'back') - pieceHeight(a, 'back')).toBeCloseTo(50, 6);
    expect(b.dimensions.length - a.dimensions.length).toBeCloseTo(50, 6);
  });

  it('keeps body measurement and ease separate: finished chest = body chest + ease', () => {
    const m = { ...DEFAULT_MEASUREMENTS, chest: 1100 };
    const pat = draftKaftan(m, DEFAULT_KAFTAN);
    expect(pat.dimensions.finishedChest).toBeCloseTo(1100 + DEFAULT_KAFTAN.chestEase, 6);
    const pat2 = draftKaftan(m, { ...DEFAULT_KAFTAN, chestEase: 100 });
    expect(pat2.dimensions.finishedChest).toBeCloseTo(1200, 6);
  });

  it('adds allowance outside the sewing line', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    for (const piece of pat.pieces) {
      const sew = sewingLoop(piece);
      const cut = cuttingLoop(piece);
      expect(Math.abs(signedArea(cut))).toBeGreaterThan(Math.abs(signedArea(sew)));
      const bs = bounds(sew);
      const bc = bounds(cut);
      expect(bc.maxY - bs.maxY).toBeCloseTo(DEFAULT_KAFTAN.hemAllowance, 0);
    }
  });

  it('diagnoses an incompatible seam', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    const back = pat.pieces.find((p) => p.id === 'back')!;
    const sh = back.edges.find((e) => e.id === 'shoulderR')!;
    sh.points = [sh.points[0], { x: sh.points[1].x + 30, y: sh.points[1].y }];
    const d = diagnose(pat);
    expect(d.problems.some((x) => x.includes('Right shoulder'))).toBe(true);
    pat.seams.find((s) => s.id === 'shoulderR')!.ease = 40;
    expect(diagnose(pat).problems.some((x) => x.includes('Right shoulder'))).toBe(false);
  });

  it('merges sleeve instances into one printable piece cut 2', () => {
    const pp = printablePieces(draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN));
    expect(pp.map((p) => `${p.id}:${p.cutQuantity}`)).toEqual(['front:1', 'back:1', 'sleeve:2']);
  });
});
