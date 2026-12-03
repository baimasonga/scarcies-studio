import { describe, it, expect } from 'vitest';
import { draftParts, DEFAULT_PARTS } from '../src/core/parts';
import { OUTFITS, outfitDesign } from '../src/core/partsLibrary';
import { DEFAULT_MEASUREMENTS as m } from '../src/core/measurements';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, wornGarments } from '../src/core/project';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { dressLayers } from '../src/sim/ensemble';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { appliedPieces, appliedPositions, headwearShapes } from '../src/render/applied';

describe('pieces sewn flat onto the cloth, in 3D', () => {
  const body = buildBody(m);

  it('the senator pocket and placket, and a yoke, ride on the draped front a little off the surface', () => {
    const pat = draftParts(m, { ...outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === 'senator')!), yoke: 1 });
    const mesh = buildClothMesh(pat, 30);
    const layers = [{ prefix: '', pattern: pat }];
    const ap = appliedPieces(layers, mesh);
    expect(ap.map((a) => a.id).sort()).toEqual(['placket', 'pocket', 'yoke']);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    for (let f = 0; f < 200; f++) s.step();
    const front = mesh.pieces.find((r) => r.id === 'front')!;
    for (const a of ap) {
      // every point follows the front only
      for (const c of a.corners) expect(c >= front.start && c < front.start + front.count, a.id).toBe(true);
      const pos = appliedPositions(a, s.x, 2.5);
      for (let i = 0; i < a.weights.length / 3; i++) {
        const ia = 3 * a.corners[3 * i];
        const d = Math.hypot(pos[3 * i] - s.x[ia], pos[3 * i + 1] - s.x[ia + 1], pos[3 * i + 2] - s.x[ia + 2]);
        expect(d, a.id).toBeLessThan(70);
        // in front of the body (the front faces +z), below the shoulders
        if (pos[3 * i + 1] < body.landmarks.hpsY - 80) expect(pos[3 * i + 2], a.id).toBeGreaterThan(0);
      }
    }
    // the pocket sits on the wearer's left chest: its centre is on the +x side, between the shoulder and the waist
    const pk = ap.find((a) => a.id === 'pocket')!;
    const pp = appliedPositions(pk, s.x);
    const n = pp.length / 3;
    const cx = Array.from({ length: n }, (_, i) => pp[3 * i]).reduce((a, b) => a + b) / n;
    const cy = Array.from({ length: n }, (_, i) => pp[3 * i + 1]).reduce((a, b) => a + b) / n;
    expect(cx).toBeGreaterThan(40);
    expect(cy).toBeLessThan(body.landmarks.hpsY);
    expect(cy).toBeGreaterThan(body.landmarks.waistY);
  }, 120000);

  it('two hip pockets on a skirt; the agbada pocket in an ensemble, under its prefix', () => {
    const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, skirt: 1, pockets: 2 });
    const ap = appliedPieces([{ prefix: '', pattern: pat }], buildClothMesh(pat, 30));
    expect(ap.map((a) => a.id)).toEqual(['hipPocket@0', 'hipPocket@1']);
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'agbada-ensemble')!, [], 'Test');
    const layers = wornGarments(p).map((w) => ({ prefix: w.prefix, pattern: draftProject(w.view) }));
    const { mesh } = dressLayers(layers, body);
    expect(appliedPieces(layers, mesh).map((a) => a.id)).toContain('pocket');
  });

  it('a fila sits on the head at its size', () => {
    const fila = draftParts({ ...m, head: 580 }, { ...DEFAULT_PARTS, headwear: 2, filaHeight: 100 });
    const [band, crown] = headwearShapes([{ prefix: '', pattern: fila }], body);
    expect(band.id).toBe('filaBand');
    expect(crown.id).toBe('filaCrown');
    const ys = Array.from({ length: band.positions.length / 3 }, (_, i) => band.positions[3 * i + 1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(100, 3);
    // the band's lower edge is on the head, above its centre
    expect(Math.min(...ys)).toBeGreaterThan(body.head.c[1]);
    expect(Math.min(...ys)).toBeLessThan(body.head.c[1] + body.head.r);
    const r = Math.hypot(band.positions[0] - body.head.c[0], band.positions[2] - body.head.c[2]);
    expect(2 * Math.PI * r).toBeCloseTo(595, 0);
    expect(headwearShapes([{ prefix: '', pattern: draftParts(m, { ...DEFAULT_PARTS, headwear: 3 }) }], body).length).toBe(2);
  });

  it('a gele is shown tied: wrapped round the head above the eyes, its fan standing over the crown, printed from the gele piece', () => {
    const pat = draftParts(m, { ...DEFAULT_PARTS, headwear: 1, geleLength: 1900, geleWidth: 460 });
    const shapes = headwearShapes([{ prefix: 'x:', pattern: pat }], body);
    expect(shapes.map((x) => x.id)).toEqual(['x:gele']);
    const g = shapes[0];
    const { c, r } = body.head;
    let minR = Infinity, maxY = -Infinity, minY = Infinity;
    for (let i = 0; i < g.positions.length; i += 3) {
      const d = Math.hypot(g.positions[i] - c[0], g.positions[i + 1] - c[1], g.positions[i + 2] - c[2]);
      minR = Math.min(minR, d);
      maxY = Math.max(maxY, g.positions[i + 1]);
      minY = Math.min(minY, g.positions[i + 1]);
    }
    // it sits on the head, not inside it, from the brow up to a fan well above the crown
    expect(minR).toBeGreaterThan(r);
    expect(minY).toBeLessThan(c[1]);
    expect(maxY).toBeGreaterThan(c[1] + r + 120);
    // its texture coordinates lie on the cut piece (1900 by 460 mm, centred on x = 0)
    for (let i = 0; i < g.rest2D.length; i += 2) {
      expect(Math.abs(g.rest2D[i])).toBeLessThanOrEqual(950 + 1e-6);
      expect(g.rest2D[i + 1]).toBeGreaterThanOrEqual(-1e-6);
      expect(g.rest2D[i + 1]).toBeLessThanOrEqual(460 + 1e-6);
    }
    // a larger gele stands taller
    const big = headwearShapes([{ prefix: '', pattern: draftParts(m, { ...DEFAULT_PARTS, headwear: 1, geleLength: 2300, geleWidth: 560 }) }], body)[0];
    let bigY = -Infinity;
    for (let i = 1; i < big.positions.length; i += 3) bigY = Math.max(bigY, big.positions[i]);
    expect(bigY).toBeGreaterThan(maxY + 20);
  });
});
