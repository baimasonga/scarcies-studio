import { describe, it, expect } from 'vitest';
import { draftShirt, DEFAULT_SHIRT, autoShirtSleeve } from '../src/core/shirt';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose } from '../src/core/pattern';
import { polylineLength, bounds } from '../src/core/geometry';
import { printablePieces } from '../src/core/kaftan';
import { applyShapes, measureDimensions } from '../src/core/shape';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject, designParams } from '../src/core/project';
import { layoutPieces, pieceOps } from '../src/export/cutting';
import { techSheet } from '../src/export/techsheet';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { countCrossings } from '../src/sim/selfCollision';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const pat = draftShirt(m, DEFAULT_SHIRT);
const piece = (id: string) => pat.pieces.find((p) => p.id === id)!;
const edgeLen = (pc: string, e: string) => polylineLength(piece(pc).edges.find((x) => x.id === e)!.points);

describe('long-sleeve shirt draft', () => {
  it('has front, back, sleeves, cuffs, collar stand and placket, and every seam matches', () => {
    expect(pat.pieces.map((p) => p.id)).toEqual(['front', 'back', 'sleeve#R', 'sleeve#L', 'cuff#R', 'cuff#L', 'collar', 'placket']);
    const d = diagnose(pat);
    expect(d.problems).toEqual([]);
    expect(d.unpaired).toEqual([]);
  });

  it('cut list: two sleeves, four cuff pieces, two collar stands, two placket strips', () => {
    const cut = Object.fromEntries(printablePieces(pat).map((p) => [p.id, p.cutQuantity]));
    expect(cut).toEqual({ front: 1, back: 1, sleeve: 2, cuff: 4, collar: 2, placket: 2 });
  });

  it('fits from body plus ease, and the collar is the neckline round', () => {
    expect(pat.dimensions.finishedChest).toBeCloseTo(m.chest + DEFAULT_SHIRT.chestEase, 6);
    expect(pat.dimensions.finishedHip).toBeCloseTo(m.hip + DEFAULT_SHIRT.hipEase, 6);
    const neck = edgeLen('front', 'necklineL') + edgeLen('front', 'necklineR') + edgeLen('back', 'neckline');
    expect(pat.dimensions.collarLength).toBeCloseTo(neck, 6);
    expect(edgeLen('collar', 'neckFrontR') + edgeLen('collar', 'neckBack') + edgeLen('collar', 'neckFrontL')).toBeCloseTo(neck, 3);
    // the neck opening comes from the neck measurement, with room for a finger
    expect(neck - m.neck).toBeGreaterThan(5);
    expect(neck - m.neck).toBeLessThan(40);
    // the front neckline opens at the centre front, where the placket is
    const cf = piece('front').edges.find((e) => e.id === 'necklineR')!.points[0];
    expect(cf.x).toBeCloseTo(0, 6);
    expect(piece('front').marks?.[0]).toMatchObject({ kind: 'slash', pts: [{ x: 0, y: cf.y }, { x: 0, y: cf.y + DEFAULT_SHIRT.placketLength }] });
  });

  it('sleeve: head eased into the armhole, end pleated into the cuff, finished length from arm length', () => {
    const ease = DEFAULT_SHIRT.sleeveEase / 2;
    expect(edgeLen('sleeve#R', 'capFront') - edgeLen('front', 'armholeR')).toBeCloseTo(ease, 0);
    expect(edgeLen('sleeve#R', 'capBack') - edgeLen('back', 'armholeR')).toBeCloseTo(ease, 0);
    expect(edgeLen('sleeve#R', 'cuff') - edgeLen('cuff#R', 'top')).toBeCloseTo(DEFAULT_SHIRT.cuffPleats, 6);
    expect(edgeLen('cuff#R', 'top')).toBeCloseTo(DEFAULT_SHIRT.cuffWidth, 6);
    const b = bounds(piece('sleeve#R').edges.flatMap((e) => e.points));
    expect(b.maxY + DEFAULT_SHIRT.cuffDepth).toBeCloseTo(autoShirtSleeve(m), 6);
    expect(measureDimensions(applyShapes(pat, {})).sleeveFinishedFromShoulder).toBeCloseTo(autoShirtSleeve(m), 6);
    // a set sleeve length wins over the automatic one
    const set = draftShirt(m, { ...DEFAULT_SHIRT, sleeveLength: 600 });
    expect(set.dimensions.sleeveFinishedFromShoulder).toBeCloseTo(600, 6);
  });

  it('prints the placket slash and the buttons, and the tech sheet has shirt sewing notes', () => {
    const meta = { projectName: 'p', clientName: 'c', garment: 'Long-sleeve shirt', draftVersion: 1, date: '2026-12-02', units: 'cm' as const };
    const ops = pieceOps(printablePieces(pat).find((p) => p.id === 'front')!, meta);
    expect(ops.some((o) => o.t === 'text' && o.text === 'PLACKET SLASH')).toBe(true);
    const placketOps = pieceOps(printablePieces(pat).find((p) => p.id === 'placket')!, meta);
    expect(placketOps.filter((o) => o.t === 'path' && o.closed && o.pts.length === 16)).toHaveLength(DEFAULT_SHIRT.buttons);
    expect(layoutPieces(pat).pieces).toHaveLength(6);
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'shirt-classic')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    const sheet = techSheet({ project: p, pattern: draftProject(p), date: '2026-12-02' });
    const text = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text).join(' ');
    expect(text).toContain('collar stand');
    expect(text).toContain('Buttonholes: 4 on the placket');
    expect(text).not.toContain('NaN');
  });

  it('a project from the template drafts, saves and reopens as a shirt', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'shirt-classic')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    expect(p.template.garment).toBe('shirt');
    expect(draftProject(p).garment).toBe('shirt');
    const back = parseProject(serializeProject(p)).project;
    expect(draftProject(back).dimensions).toEqual(draftProject(p).dimensions);
  });

  it('drapes: collar round the neck, cuffs closed at the wrist, placket left flat, no cloth through cloth', () => {
    const mesh = buildClothMesh(pat, 30);
    expect(mesh.pieces.map((p) => p.id)).not.toContain('placket');
    const body = buildBody(m);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('linen'));
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBe(0);
    for (let f = 0; f < 330; f++) s.step();
    const st = s.stats();
    expect(st.phase).toBe('settled');
    expect(st.maxSeamGap).toBeLessThan(4);
    expect(st.maxPenetration).toBeLessThan(2);
    expect(st.meanStretch).toBeLessThan(0.02);
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBeLessThan(20);
    const L = body.landmarks;
    const range = (id: string) => {
      const p = mesh.pieces.find((q) => q.id === id)!;
      let lo = Infinity, hi = -Infinity;
      for (let i = p.start; i < p.start + p.count; i++) {
        lo = Math.min(lo, s.x[3 * i + 1]);
        hi = Math.max(hi, s.x[3 * i + 1]);
      }
      return [lo, hi];
    };
    // the collar stands round the neck, above the shoulders
    const [cLo, cHi] = range('collar');
    expect(cLo).toBeGreaterThan(L.hpsY - 80);
    expect(cHi).toBeLessThan(L.hpsY + 120);
    // the cuffs hang near the wrists, below the elbows
    const [, kHi] = range('cuff#R');
    expect(kHi).toBeLessThan(L.waistY + 150);
  });
}, 180000);

describe('automatic parameters', () => {
  it('a drag on an automatic sleeve length starts from the automatic length, not from 0', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'shirt-classic')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    expect(p.garment.sleeveLength).toBe(0);
    p.alterations = [{ id: 'a', name: 'Longer sleeve', visible: true, tool: 'manual', deltas: { sleeveLength: 50 } }];
    expect(designParams(p).sleeveLength).toBeCloseTo(autoShirtSleeve(m) + 50, 6);
    expect(draftProject(p).dimensions.sleeveFinishedFromShoulder).toBeCloseTo(autoShirtSleeve(m) + 50, 6);
    // hidden, the layer changes nothing and the sleeve follows the arm again
    p.alterations[0].visible = false;
    expect(designParams(p).sleeveLength).toBe(0);
  });
});
